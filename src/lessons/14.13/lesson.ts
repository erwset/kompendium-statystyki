/**
 * 14.13 — Kalibracja (pogłębienie, scena płaska): czy „70%” z modelu znaczy 70% w danych.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ANCHOR_N, BINS, BONUS, BRIER_P, BRIER_Y, D_AB, D_AUC, D_COST, D_LOGIT, D_SCORE, HAND_P, HAND_ROWS, K_CAL, K_OVER, K_UNDER, LOSS, MODEL_NAMES, N_EVAL,
  DEFAULT_SEED_X, PER, SAY, T_COST, anchorAuc, anchorOf, biggestBin, brierHand, brierTerms, buildModel, handTruth, logit, round, round5, sigmoid, truthOfScore,
  type Anchor, type ModelId, type Result,
} from './model';
import { TALL, calScene, fr, mixBins, modelTable, type CalSpec, type TableRowSpec } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza kroku (0 przed pierwszym krokiem, potem numer kroku) i poprawka Platta dopasowana na odłożonych graczach z tego losowania. */
export interface State { phase: number; a: number; b: number }
export const PARAM_MODEL = 'model', PARAM_PLATT = 'poprawka';
export const PREDICT_SHAPE = '14.13-p-ksztalt';
const SHOWN: readonly ModelId[] = ['kal', 'pewny', 'ostrozny'];

const graczy = (n: number): string => fmtCount(n, 'gracza', 'graczy', 'graczy');
const res = (env: Env, id: ModelId): Result => buildModel(env, id).result;
const f3 = (x: number): string => fmtFixed(x, D_SCORE);
const fc = (x: number): string => fmtFixed(x, D_COST);
const fa = (x: number): string => fmtFixed(x, D_AUC);
const fl = (x: number): string => fmtFixed(x, D_LOGIT);

/** Kotwice z dużej populacji (bez losowania odejść). */
/** Dopisek, gdy odsetek wskazanych i próg prawdziwej szansy wypadają z tymi samymi cyframi — to przypadek tej populacji, nie reguła. */
export const coincidence = (share: number, truth: number): string =>
  Math.round(share * 100) === Math.round(truth * 100) ? ` (to, że obie liczby to ${Math.round(truth * 100)}, jest przypadkiem tej populacji)` : '';

function anc(): { cal: Anchor; over: Anchor; under: Anchor; auc: number; lowSay: number; lowObs: number; highSay: number; highObs: number } {
  const cal = anchorOf(K_CAL), over = anchorOf(K_OVER), under = anchorOf(K_UNDER);
  let top = 0;
  over.bins.forEach((b, i) => { if (b.share >= 0.01) top = i; });
  return { cal, over, under, auc: anchorAuc(), lowSay: over.bins[0].x, lowObs: over.bins[0].y, highSay: over.bins[top].x, highObs: over.bins[top].y };
}

// ── obraz ──
function modelOf(s: State, env: Env): ModelId {
  if (s.phase <= 1) return 'kal';
  if (s.phase <= 3) {
    const v = String(env.params[PARAM_MODEL]);
    return SHOWN.includes(v as ModelId) ? (v as ModelId) : 'pewny';
  }
  if (s.phase <= 5) return 'pewny';
  return env.params[PARAM_PLATT] === false ? 'pewny' : 'platt';
}

const CAPTION: Record<ModelId, string> = {
  kal: 'Skalibrowany: kulki leżą blisko przekątnej, odchylenia to szum losowania (wąsy).',
  pewny: 'Zbyt pewny: kulki po lewej nad przekątną, po prawej pod nią.',
  ostrozny: 'Zbyt ostrożny: kulki po lewej pod przekątną, po prawej nad nią, czyli stromiej.',
  platt: 'Po poprawce: kulki wróciły w okolice przekątnej.',
};

function specOf(s: State, env: Env): CalSpec {
  const ph = s.phase, m = modelOf(s, env), b = buildModel(env, m);
  const ids: ModelId[] = ph >= 6 ? [...SHOWN, 'platt'] : [...SHOWN];
  const rows: TableRowSpec[] = ids.map((id) => ({ id, name: MODEL_NAMES[id], result: res(env, id), strong: id === m }));
  const caption = ph === 0 ? 'Oś pozioma: szansa odejścia według modelu. Oś pionowa: odsetek graczy, którzy naprawdę odeszli.'
    : ph >= 5 ? `${CAPTION[m]} Przerywana linia: próg ${fr(T_COST)}; kropka na niej to prawdziwa szansa gracza z takim wynikiem.` : CAPTION[m];
  return {
    layout: TALL, bins: b.result.bins, n: b.result.n, grow: ph === 0 ? 0 : 1,
    legend: ph >= 1 ? { model: MODEL_NAMES[m] } : undefined,
    threshold: ph >= 5 ? { t: T_COST, truth: truthOfScore(T_COST, b.slope, b.shift) } : undefined,
    table: ph >= 2 ? modelTable(rows, { ece: true, auc: ph >= 3, brier: ph >= 4, cost: ph >= 5 }, b.result.n) : undefined,
    caption,
  };
}
const view = (s: State, env: Env): SceneSpec => calScene(specOf(s, env));
const morph = (prev: State, next: State, t: number, env: Env): SceneSpec => {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const a = specOf(prev, env), b = specOf(next, env);
  return calScene({ ...b, bins: mixBins(a.bins, b.bins, ease(t)), grow: 1 });
};

// ── pomocnicze do wzorów ──
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
/** Koszt decyzji: łącznie i na gracza, z liczb pokazanych w tabeli. */
function costFormulas(r: Result, name: string): LiveFormula[] {
  const total = BONUS * r.flaggedCount + LOSS * r.missed;
  return [
    { result: term(`koszt łączny (${name})`, total, fmtInt(total)),
      expr: [term('bonus (zł)', BONUS, fmtInt(BONUS)), '×', term('wskazani', r.flaggedCount, fmtInt(r.flaggedCount)), '+', term('utrata gracza (zł)', LOSS, fmtInt(LOSS)), '×', term('oczekiwana liczba przeoczonych odchodzących', r.missed, fmtFixed(r.missed, 1))] },
    { result: term(`koszt na gracza (${name})`, r.cost, fc(r.cost)), expr: [term('koszt łączny', total, fmtInt(total)), '/', term('gracze', r.n, fmtInt(r.n))] },
  ];
}

// ── predykcja (krok 2) ──
const SHAPE_OPTIONS = [
  { id: 'rozjazd', text: 'po lewej nad przekątną, po prawej pod nią' },
  { id: 'nad', text: 'wszystkie nad przekątną' },
  { id: 'pod', text: 'wszystkie pod przekątną' },
];
const predictShape: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHAPE, title: 'kulki modelu, który przesadza',
  prompt: 'Model przesadza w obie strony: małe szanse podaje jeszcze mniejsze, niż są naprawdę, a duże jeszcze większe. **Gdzie względem przekątnej wylądują kulki jego koszyków?**',
  input: { type: 'choice', options: SHAPE_OPTIONS },
  hints: [
    'Zastanów się osobno nad koszykiem z małą szansą i osobno nad koszykiem z dużą: w którą stronę model się w każdym myli?',
    'Model, który małe szanse robi jeszcze mniejszymi, obiecuje mniej, niż się dzieje: w takim koszyku odchodzi więcej, niż model mówi.',
    `Model mówi ${fr(HAND_ROWS[3])}, a prawda to ${fr(handTruth(HAND_ROWS[3]))}: odchodzi więcej, kulka nad przekątną. Model mówi ${fr(HAND_P)}, a prawda to ${fr(handTruth(HAND_P))}: odchodzi mniej, kulka pod przekątną.`,
  ],
  explanation: 'Model, który przesadza, rozciąga szanse na boki, więc przy małych obiecuje za mało, a przy dużych za dużo: kulki po lewej leżą nad przekątną, po prawej pod nią.',
  reveal: (answer) => {
    const a = anc(), ok = answer === 'rozjazd';
    const truthText = `po lewej nad przekątną, po prawej pod nią (w dużej populacji: model mówi ${fr(a.lowSay)}, odchodzi ${fr(a.lowObs)}; model mówi ${fr(a.highSay)}, odchodzi ${fr(a.highObs)})`;
    const comment = ok ? 'Tak: małe szanse są zaniżone, duże zawyżone. Przełącz „model” na zbyt ostrożny i zobacz odwrotny kształt.'
      : answer === 'pod' ? 'Pod przekątną leżą tylko koszyki z dużymi szansami. W koszykach z małymi model obiecuje za mało, więc odchodzi więcej, niż mówi, i kulki leżą nad przekątną.'
        : 'Nad przekątną leżą tylko koszyki z małymi szansami. W koszykach z dużymi model obiecuje za dużo, więc odchodzi mniej, niż mówi, i kulki leżą pod przekątną.';
    return { truthText, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'rozjazd', wrong: 'pod' },
};

// ── kroki ──
const steps: Array<Step<State>> = [
  {
    id: 'koszyki', title: 'Koszyki: przewidywane kontra zaobserwowane',
    what: (_s, env) => {
      const r = res(env, 'kal'), b = r.bins[biggestBin(r.bins)];
      return `Dzielimy ${graczy(r.n)} na ${fmtInt(BINS)} koszyków według szansy odejścia z modelu: od 0 do ${fmtNum(1 / BINS, 1)}, od ${fmtNum(1 / BINS, 1)} do ${fmtNum(2 / BINS, 1)} i tak dalej. W każdym koszyku liczymy odsetek, który naprawdę odszedł: odsetek, który odszedł = odeszli w koszyku / gracze w koszyku. Przykład z najliczniejszego koszyka (${fr(b.x0)}–${fr(b.x1)}): ${fmtInt(b.pos)} / ${fmtInt(b.n)} = ${fr(b.y)}, a model mówił tu średnio ${fr(b.x)}.\n\nKażdy koszyk to jedna kulka: poziomo szansa z modelu, pionowo odsetek, który odszedł. To [[wykres kalibracji]] (calibration plot, reliability diagram). Gdy kulki leżą na przekątnej, model jest skalibrowany ([[kalibracja]], calibration): jego szanse znaczą to, co mówią. Ten pierwszy model jest wzorcowy, bo jego wynik to prawdziwa szansa odejścia gracza ze świata Stacji. Dwa następne to jej celowe zniekształcenia, a nie dopasowane modele.`;
    },
    why: `„${fmtPct(SAY)} szans na odejście” ma znaczyć: z ${fmtInt(PER)} takich graczy odejdzie około ${fmtInt(Math.round(SAY * PER))}. Wykres sprawdza to w każdym koszyku naraz. Wąsy to [[przedział Wilsona]] (lekcja 6.6): zakres, w którym mógł leżeć prawdziwy odsetek; im mniej graczy w koszyku, tym szerszy. Kulka jest tym większa, im więcej graczy w koszyku, a słupki pod spodem pokazują ich liczby.`,
    formulas: (_s, env) => {
      const b = res(env, 'kal').bins[biggestBin(res(env, 'kal').bins)];
      return [{ result: term('odsetek, który odszedł', b.y, fr(b.y), 'koszyk'), expr: [term('odeszli w koszyku', b.pos, fmtInt(b.pos), 'koszyk'), '/', term('gracze w koszyku', b.n, fmtInt(b.n), 'gracze')] }];
    },
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 2, lead: 'Gracze trafiają do koszyków, a nad każdym rośnie kulka.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : calScene({ ...specOf(next, env), grow: ease(t) })),
    },
  },
  {
    id: 'pewny', title: 'Model zbyt pewny', predict: predictShape, controls: [PARAM_MODEL],
    what: (_s, env) => {
      const a = anc(), lg = logit(HAND_P), others = HAND_ROWS.slice(1).map((p) => `${fr(p)} → ${fr(handTruth(p))}`);
      return `Przełączamy na [[model zbyt pewny]] (overconfident model): bierze prawdziwą szansę, zamienia ją na [[logarytm kursu]] (log-odds) i mnoży go przez ${fmtNum(K_OVER)}. Małe szanse robi przez to jeszcze mniejszymi, a duże jeszcze większymi; kolejność graczy zostaje.\n\nRachunek na jednej szansie: model mówi ${fr(HAND_P)}, jej logarytm kursu to ln(${fr(HAND_P)} / ${fr(1 - HAND_P)}) = ${fl(lg)}. Prawdziwy logarytm kursu jest ${fmtNum(K_OVER)} razy mniejszy, czyli ${fl(lg / K_OVER)}, a szansę z niego odtwarza [[krzywa logistyczna|krzywa S]]: krzywa S(${fl(lg / K_OVER)}) = ${fr(handTruth(HAND_P))}. Tak samo (model mówi → naprawdę): ${fmtList(others)}.\n\nKulki leżą teraz po lewej nad przekątną (odchodzi więcej, niż model mówi), po prawej pod nią (mniej). Przełącznik „model” pokazuje też [[model zbyt ostrożny]] (underconfident model), który mnoży logarytm kursu przez ${fmtNum(K_UNDER)}: jego kulki układają się stromiej niż przekątna.\n\nKształt zamieniamy na liczbę: [[średni błąd kalibracji]] (expected calibration error) = suma po koszykach (udział graczy w koszyku × |przewidywane − zaobserwowane|). W dużej populacji (${fmtInt(ANCHOR_N)} graczy, z prawdziwych szans bez losowania odejść): skalibrowany ${f3(a.cal.ece)}, zbyt pewny ${f3(a.over.ece)}, zbyt ostrożny ${f3(a.under.ece)}. W tabeli wartości z tego losowania ${fmtInt(res(env, 'kal').n)} graczy.`;
    },
    why: 'Kształt wykresu od razu mówi, w którą stronę model się myli: kulka nad przekątną znaczy „w tym koszyku odchodzi więcej, niż model obiecuje”, pod przekątną „mniej”. Model może więc porządkować graczy świetnie i mimo to podawać nieprawdziwe liczby.',
    formulas: () => [{ result: term('prawdziwa szansa', handTruth(HAND_P), fr(handTruth(HAND_P))), expr: ['krzywa S (', term('logarytm kursu modelu', logit(HAND_P), fl(logit(HAND_P))), '/', term('pewność modelu', K_OVER, fmtNum(K_OVER)), ')'] }],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 2.5, lead: 'Model zaczyna przesadzać: małe szanse maleją, duże rosną.',
      frame: (prev, next, t, env) => morph(prev, next, t, env),
    },
  },
  {
    id: 'auc', title: 'To samo AUC', controls: [PARAM_MODEL],
    what: (_s, env) => {
      const a = anc(), r = res(env, 'kal');
      return `Do tabeli dochodzi [[auc|AUC]] każdego modelu: w tym losowaniu ${fa(r.auc)} dla skalibrowanego, zbyt pewnego i zbyt ostrożnego (w dużej populacji ${fa(a.auc)}). Przełączaj „model”: kulki wędrują, a AUC stoi.\n\nAUC porównuje pary graczy i pyta tylko, czy odchodzący ma wyższą szansę niż zostający. Mnożenie logarytmu kursu przez dodatnią liczbę nie zmienia kolejności graczy, więc nie zmienia żadnej pary.`;
    },
    why: 'AUC mierzy kolejność, a kalibracja mierzy, czy liczby są prawdziwe. To dwie osobne właściwości modelu: dobre AUC nie wystarcza, żeby wierzyć szansom, więc kalibrację trzeba sprawdzać osobno.',
    formulas: (_s, env) => {
      const r = res(env, 'kal'), n1 = Math.round(r.bins.reduce((a, b) => a + b.pos, 0)), pairs = n1 * (r.n - n1), wins = Math.round(r.auc * pairs);
      return [{ result: term('AUC', wins / pairs, fa(wins / pairs)), expr: [term('pary, w których odchodzący ma wyższą szansę', wins, fmtInt(wins)), '/', term('wszystkie pary (odchodzący × zostający)', pairs, fmtInt(pairs))] }];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'brier', title: 'Wynik Briera',
    what: (_s, env) => {
      const a = anc(), cal = res(env, 'kal'), over = res(env, 'pewny'), t = brierTerms();
      return `[[wynik Briera]] (Brier score) ocenia same szanse jedną liczbą: dla każdego gracza bierzemy różnicę między szansą z modelu a tym, co się stało (1, gdy odszedł, 0, gdy został), podnosimy ją do kwadratu i uśredniamy. wynik Briera = średnia z (szansa − wynik)². Mniej znaczy lepiej.\n\nRęcznie, dla czterech graczy o szansach ${fmtList(BRIER_P.map((p) => fr(p)))}, z których odszedł tylko pierwszy: różnice to ${fmtList(BRIER_P.map((p, i) => fr(Math.abs(p - BRIER_Y[i]))))}, a ich kwadraty ${fmtList(t.map((v) => fr(v)))}. Suma: ${t.map((v) => fr(v)).join(' + ')} = ${fr(t.reduce((x, y) => x + y, 0))}, a ${fr(t.reduce((x, y) => x + y, 0))} / ${fmtInt(BRIER_P.length)} = ${fr(brierHand())}.\n\nNa ${graczy(cal.n)} z tego losowania: skalibrowany ${f3(cal.brier)}, zbyt pewny ${f3(over.brier)} (w dużej populacji ${f3(a.cal.brier)} i ${f3(a.over.brier)}). Zbyt pewny jest gorszy, choć jego AUC jest takie samo.`;
    },
    why: () => `Jedna liczba karze i złą kolejność, i złe szanse, w przeciwieństwie do AUC, które widzi tylko kolejność. Nawet model idealnie skalibrowany nie dostanie 0, bo o odejściu rozstrzyga też los: w dużej populacji skalibrowany ma ${f3(anc().cal.brier)}.`,
    formulas: () => {
      const t = brierTerms(), sum = t.reduce((x, y) => x + y, 0), expr: LiveFormula['expr'] = [];
      t.forEach((v, i) => { if (i > 0) expr.push('+'); expr.push(term(`kwadrat różnicy gracza ${fmtInt(i + 1)}`, v, fr(v))); });
      return [
        { result: term('suma kwadratów różnic', sum, fr(sum)), expr },
        { result: term('wynik Briera', brierHand(), fr(brierHand())), expr: [term('suma kwadratów różnic', sum, fr(sum)), '/', term('liczba graczy', BRIER_P.length, fmtInt(BRIER_P.length))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'decyzja', title: 'Skutek dla decyzji',
    what: (_s, env) => {
      const a = anc(), over = res(env, 'pewny'), lgT = logit(T_COST);
      return `Dział retencji wysyła bonus każdemu graczowi, którego szansa z modelu wynosi co najmniej ${fr(T_COST)}. Ten [[próg decyzyjny]] pochodzi z rachunku kosztów z lekcji 14.11: bonus ${fmtInt(BONUS)} zł / utrata gracza ${fmtInt(LOSS)} zł = ${fr(T_COST)}. Rachunek zakłada, że szanse są prawdziwe.\n\nCo znaczy próg w modelu zbyt pewnym: logarytm kursu progu to ${fl(lgT)}, jego połowa to ${fl(lgT / K_OVER)}, a krzywa S daje ${fr(truthOfScore(T_COST, K_OVER))}. Prawdziwa szansa gracza z wynikiem ${fr(T_COST)} wynosi więc ${fr(truthOfScore(T_COST, K_OVER))} (kropka na wykresie). Ten sam próg przepuszcza tylko graczy, których prawdziwa szansa wynosi co najmniej ${fr(truthOfScore(T_COST, K_OVER))}. Takich graczy jest ${fmtPct(a.over.flagged)}, a przy modelu skalibrowanym bonus dostaje ${fmtPct(a.cal.flagged)}${coincidence(a.over.flagged, truthOfScore(T_COST, K_OVER))}. [[koszt pomyłki|Koszt decyzji]] na gracza rośnie z ${fc(a.cal.cost)} zł do ${fc(a.over.cost)} zł (duża populacja). Model zbyt ostrożny wysyła bonus ${fmtPct(a.under.flagged)} graczy i kosztuje ${fc(a.under.cost)} zł.\n\nKoszt liczymy z prawdziwych szans graczy, bez losowania odejść: koszt łączny = bonus × wskazani + utrata × oczekiwana liczba przeoczonych odchodzących. W tym losowaniu, dla modelu zbyt pewnego: ${fmtInt(BONUS)} × ${fmtInt(over.flaggedCount)} + ${fmtInt(LOSS)} × ${fmtFixed(over.missed, 1)} = ${fmtInt(BONUS * over.flaggedCount + LOSS * over.missed)} zł, czyli ${fc(over.cost)} zł na gracza.`;
    },
    why: 'Próg z rachunku kosztów działa tylko na prawdziwych szansach. Model zbyt pewny przesuwa go w górę (ten sam próg przepuszcza mniej graczy), a model zbyt ostrożny w dół. Przed użyciem szansy do decyzji sprawdź jej kalibrację.',
    formulas: (_s, env) => [...costFormulas(res(env, 'kal'), 'skalibrowany'), ...costFormulas(res(env, 'pewny'), 'zbyt pewny')],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'platt', title: 'Poprawka Platta', controls: [PARAM_PLATT],
    what: (s, env) => {
      const a2 = round(s.a, D_AB), b2 = round(s.b, D_AB), lg = round(logit(HAND_P), D_LOGIT);
      const arg = round(a2 * lg + b2, D_LOGIT), sign = b2 < 0 ? '−' : '+', r = res(env, 'platt'), over = res(env, 'pewny');
      return `Szanse można poprawić jednym przekształceniem: [[skalowanie Platta]] (Platt scaling). poprawiona szansa = krzywa S(a × logarytm kursu szansy modelu + b). Liczby a i b dopasowuje [[regresja logistyczna]] (lekcja 9.8) z jednym wejściem, logarytmem kursu szansy modelu, na odłożonych graczach: ${graczy(N_EVAL)} innych niż na wykresie, których model nie widział.\n\nW tym losowaniu a = ${fmtFixed(a2, D_AB)}, b = ${fmtFixed(b2, D_AB)}. Prawda to a = ${fmtNum(1 / K_OVER)} i b = 0, czyli dokładne cofnięcie mnożenia przez ${fmtNum(K_OVER)}. Szansa ${fr(HAND_P)}: ${fmtFixed(a2, D_AB)} × ${fl(lg)} ${sign} ${fmtFixed(Math.abs(b2), D_AB)} = ${fl(arg)}, a krzywa S(${fl(arg)}) = ${fr(sigmoid(arg))}.\n\nKulki zjeżdżają na przekątną: błąd kalibracji spada z ${f3(over.ece)} do ${f3(r.ece)}, wynik Briera z ${f3(over.brier)} do ${f3(r.brier)}, a AUC zostaje ${fa(r.auc)}.`;
    },
    why: 'Kolejność graczy zostaje, więc AUC się nie zmienia, a liczby wracają do prawdy. Poprawka kosztuje dwie liczby, ale trzeba je dopasować na graczach, których model nie widział i na których nie oceniamy: na tych samych wyglądałaby lepiej, niż jest (lekcja 14.16).',
    formulas: (s) => {
      const a2 = round(s.a, D_AB), b2 = round(s.b, D_AB), lg = round(logit(HAND_P), D_LOGIT);
      const arg = round(a2 * lg + b2, D_LOGIT);
      return [{ result: term('poprawiona szansa', sigmoid(arg), fr(sigmoid(arg))),
        expr: ['krzywa S (', term('a', a2, fmtFixed(a2, D_AB)), '×', term('logarytm kursu szansy modelu', lg, fl(lg)), b2 < 0 ? '−' : '+', term('b', Math.abs(b2), fmtFixed(Math.abs(b2), D_AB)), ')'] }];
    },
    apply: (s) => ({ ...s, phase: 6 }),
    animate: {
      duration: 2.5, lead: 'Poprawka przesuwa szanse modelu z powrotem w stronę prawdy.',
      frame: (prev, next, t, env) => morph(prev, next, t, env),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: [PARAM_PLATT],
    what: (_s, env) => {
      const a = anc(), r = res(env, 'platt'), over = res(env, 'pewny'), b = buildModel(env, 'platt');
      return `Szansom nowego modelu nie można wierzyć wprost. Jest zbyt pewny: mówi ${fmtPct(round5(a.highSay))}, a odchodzi ${fmtPct(a.highObs)}; mówi ${fmtPct(round5(a.lowSay))}, a odchodzi ${fmtPct(a.lowObs)}. Porządkuje przy tym graczy tak samo dobrze jak model skalibrowany (AUC w dużej populacji ${fa(a.auc)}).\n\nZ progiem ${fr(T_COST)} wysyła bonus tylko ${fmtPct(a.over.flagged)} graczy zamiast ${fmtPct(a.cal.flagged)} i kosztuje ${fc(round(a.over.cost, D_COST) - round(a.cal.cost, D_COST))} zł na gracza więcej (${fc(a.over.cost)} zł zamiast ${fc(a.cal.cost)} zł).\n\nPo skalowaniu Platta, dopasowanym na odłożonych graczach, wykres wraca na przekątną (w tym losowaniu błąd kalibracji ${f3(over.ece)} → ${f3(r.ece)}), a próg ${fr(T_COST)} znowu znaczy mniej więcej to, co ma znaczyć: kropka z prawdą stoi na ${fr(truthOfScore(T_COST, b.slope, b.shift))}.`;
    },
    why: 'Kalibracja to osobny egzamin dla modelu: AUC mówi, czy gracze stoją w dobrej kolejce, kalibracja, czy liczby przy nich są prawdziwe. Gdy szansa wchodzi do decyzji (próg z kosztów, rozmowa z działem retencji), sprawdź wykres kalibracji na graczach, których model nie widział.',
    formulas: () => {
      const a = anc(), c = round(a.cal.cost, D_COST), o = round(a.over.cost, D_COST);
      return [{ result: term('dopłata za zbyt pewny model (zł na gracza)', o - c, fc(o - c)), expr: [term('koszt zbyt pewnego', o, fc(o)), '−', term('koszt skalibrowanego', c, fc(c))] }];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.13', title: `Model mówi „${fmtPct(SAY)} szans na odejście”. Czy odchodzi ${fmtInt(Math.round(SAY * PER))} na ${fmtInt(PER)} takich graczy?`,
  part: 14, level: 'pogłębienie', requires: ['14.11', '14.12', '9.8'], defaultSeed: DEFAULT_SEED_X,
  question: () => {
    const a = anc();
    return `Nowy model odejść ma to samo [[auc|AUC]] co stary (${fa(a.auc)}), ale jest „odważniejszy”: częściej daje ${fmtPct(round5(a.lowSay))} i ${fmtPct(round5(a.highSay))}. Dział retencji wysyła bonus graczom z szansą od ${fr(T_COST)} (próg z lekcji 14.11: bonus ${fmtInt(BONUS)} zł, utrata gracza ${fmtInt(LOSS)} zł). Wśród graczy, którym nowy model dał ok. ${fmtPct(round5(a.highSay))}, odeszło tylko ok. ${fmtPct(a.highObs)}; wśród tych z ok. ${fmtPct(round5(a.lowSay))} aż ${fmtPct(a.lowObs)}. Czy szansom z modelu można wierzyć, a jeśli nie, co to robi z decyzją o bonusie i jak to naprawić?`;
  },
  params: [
    { id: PARAM_MODEL, label: 'model', help: 'Który model pokazać: skalibrowany, zbyt pewny albo zbyt ostrożny.', kind: 'choice', default: 'pewny',
      options: SHOWN.map((id) => ({ value: id, label: MODEL_NAMES[id] })) },
    { id: PARAM_PLATT, label: 'po poprawce Platta', help: 'Wyłącz, żeby zobaczyć model sprzed poprawki.', kind: 'toggle', default: true },
  ],
  setup: (env) => { const fit = buildModel(env, 'platt').fit!; return { phase: 0, a: fit.a, b: fit.b }; }, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
