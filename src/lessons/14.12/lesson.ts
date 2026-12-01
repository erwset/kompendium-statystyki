/**
 * 14.12 — Krzywa ROC i AUC (rdzeń, scena płaska).
 */
import { ease, phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { rocCurve } from '../../stats/predict';
import {
  AP_HIGH, AP_LOW, AUC20, AUC_POP, CHURNED, COLUMNS, D_POP, DEFAULT_SEED_X, FPR_POP, N0, N1, PAIRS, PLAYERS, PREV_HIGH, PREV_LOW, RECALL_POP, ROC20, SCORES,
  T_STEP1, WINS, WINS_TOTAL, aucOfShift, bellsAveragePrecision, bellsCurve, callsAt, countsAt, fprAtRecall, precisionAt, randomScores, stepNo, thresholdForRecall,
  type Calls, type Curve,
} from './model';
import { ROC_BIG, ROC_SMALL, bellsLeft, callsTable, countsTable, fr, ft, plotScene, prCurve, uOf, type Extra } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza kroku i wyniki „modelu losowego” z kroku 3 (losowane z ziarna). */
export interface State { phase: number; random: number[] }
export const PARAM_RANDOM = 'losowy', PARAM_IDEAL = 'idealny', PARAM_PREV = 'odsetek';
export const PREDICT_SHAPE = '14.12-p-ksztalt', PREDICT_PAIRS = '14.12-p-pary';
export const PREV_VALUES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3];

const N = SCORES.length;
const graczy = (n: number): string => fmtCount(n, 'gracza', 'graczy', 'graczy');
const POP = { mu: D_POP, sd: 1 };
const POP_LEFT = bellsLeft(POP);
const H = callsAt(PREV_HIGH), L = callsAt(PREV_LOW);
const prevOf = (s: State, env: Env): number => (s.phase === 6 || s.phase === 7 ? Number(env.params[PARAM_PREV]) : PREV_LOW);

// ── obraz: dwudziestu graczy (fazy 0–5) ──
/** Krzywa ROC narysowana do punktu `upTo` (stała liczba punktów: reszta zebrana w ostatnim punkcie). */
function partialRoc(upTo: number): Curve {
  const k = Math.max(0, Math.min(ROC20.fpr.length - 1, upTo));
  return { fpr: ROC20.fpr.map((v, i) => (i <= k ? v : ROC20.fpr[k])), tpr: ROC20.tpr.map((v, i) => (i <= k ? v : ROC20.tpr[k])) };
}
const pointsAbove = (u: number): number => SCORES.filter((s) => s >= u - 1e-12).length;

function smallScene(ph: number, env: Env, random: readonly number[], u: number = T_STEP1, drawn: number = ROC20.fpr.length - 1): SceneSpec {
  const left = { kind: 'blocks' as const };
  if (ph === 0) {
    return plotScene({ left, roc: { box: ROC_BIG }, caption: `${fmtInt(N)} graczy z lekcji 14.11: pomarańczowi odeszli, niebiescy zostali. Wysokość klocka to wynik modelu.` });
  }
  const c = countsAt(u);
  const extra: Extra[] = [];
  const labels: LabelItem[] = [];
  if (ph === 3) {
    labels.push({ key: 'przek', pos: [0.97, 0.2, 0], text: 'przekątna: model zgadujący', style: 'muted', anchor: 'right' });
    if (env.params[PARAM_RANDOM] === true) {
      const r = rocCurve(CHURNED, random);
      extra.push({ key: 'losowy', curve: { fpr: Array.from(r.fpr), tpr: Array.from(r.tpr) }, color: 'neutral' });
      labels.push({ key: 'los', pos: [0.97, 0.12, 0], text: 'szary: model losowy', style: 'muted', anchor: 'right' });
    }
    if (env.params[PARAM_IDEAL] === true) {
      extra.push({ key: 'idealny', curve: { fpr: [0, 0, 1], tpr: [0, 1, 1] }, color: 'blue', dashed: true });
      labels.push({ key: 'ideal', pos: [0.97, 0.04, 0], text: 'niebieski: model idealny', style: 'muted', anchor: 'right' });
    }
  }
  if (ph >= 4) labels.push({ key: 'auc', pos: [0.6, 0.45, 0], text: `AUC = ${fmtInt(WINS_TOTAL)} / ${fmtInt(PAIRS)} = ${fr(AUC20)}`, style: 'value', color: 'orange' });
  if (ph >= 5) labels.push({ key: 'pary', pos: [0.6, 0.35, 0], text: `pary wygrane: ${fmtInt(WINS_TOTAL)} z ${fmtInt(PAIRS)}`, style: 'normal' });
  const captions: Record<number, string> = {
    1: 'Gracze nad linią progu są wskazani. Kropka to para liczb: odsetek fałszywych alarmów (w poziomie) i czułość (w pionie).',
    2: 'Schodki: każdy próg to jeden punkt krzywej. Próg wrócił na swoje miejsce.',
    3: 'Przerywana przekątna: model, który zgaduje.',
    4: 'Zamalowane pole pod schodkami: kolumna na każdego zostającego.',
    5: 'Linie łączą pary: pomarańczowa, gdy odchodzący ma wyższy wynik, szara, gdy niższy.',
  };
  return plotScene({
    left, threshold: { u, label: `próg ${ft(u)}` }, pairs: ph === 5,
    roc: { box: ROC_BIG, curve: ph >= 2 ? partialRoc(drawn) : undefined, dot: [c.fp / N0, c.tp / N1], fill: ph >= 4, extra, labels },
    table: countsTable(c, u, ph >= 4 ? AUC20 : undefined), caption: captions[ph] ?? captions[1],
  });
}

// ── obraz: populacja (fazy 6–8) ──
function popScene(ph: number, prev: number, prShare = 1): SceneSpec {
  const calls = callsAt(prev);
  const roc = bellsCurve(POP);
  const pr = prCurve(roc, (t, f) => precisionAt(prev, t, f));
  const k = Math.round(prShare * (pr.fpr.length - 1));
  const prShown: Curve = { fpr: pr.fpr.map((_, i) => pr.fpr[Math.min(i, k)]), tpr: pr.tpr.map((_, i) => pr.tpr[Math.min(i, k)]) };
  const withPr = ph >= 7;
  return plotScene({
    left: POP_LEFT, threshold: { u: uOf(POP_LEFT, thresholdForRecall(POP, RECALL_POP)), label: 'próg' },
    roc: { box: ROC_SMALL, curve: roc, dot: [fprAtRecall(POP, RECALL_POP), RECALL_POP] },
    pr: withPr ? { curve: prShown, dot: [RECALL_POP, calls.precision], base: prev } : undefined,
    table: callsTable(calls, fmtPct(prev), aucOfShift(D_POP), withPr ? bellsAveragePrecision(POP, prev) : undefined),
    caption: withPr ? 'Po prawej krzywa precyzja–czułość; przerywana linia to model zgadujący (precyzja równa częstości odchodzących).'
      : 'Dwa dzwony wyniku, każdy narysowany w swojej skali. Krzywa ROC nie zależy od odsetka odchodzących.',
  });
}

function view(s: State, env: Env): SceneSpec {
  return s.phase <= 5 ? smallScene(s.phase, env, s.random) : popScene(s.phase, prevOf(s, env));
}

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
function rateFormulas(): LiveFormula[] {
  const c = countsAt(T_STEP1);
  return [
    { result: term('czułość', c.tp / N1, fr(c.tp / N1), 'odeszli'), expr: [term('trafione', c.tp, fmtInt(c.tp)), '/', term('wszyscy odchodzący', N1, fmtInt(N1))] },
    { result: term('odsetek fałszywych alarmów', c.fp / N0, fr(c.fp / N0), 'zostali'), expr: [term('fałszywe alarmy', c.fp, fmtInt(c.fp)), '/', term('wszyscy zostający', N0, fmtInt(N0))] },
  ];
}
const aucFormula = (label: string): LiveFormula => ({
  result: term('AUC', AUC20, fr(AUC20), 'roc'), expr: [term(label, WINS_TOTAL, fmtInt(WINS_TOTAL)), '/', term('wszystkie pary (odchodzący × zostający)', PAIRS, fmtInt(PAIRS))],
});
function callFormulas(c: Calls, prev: number): LiveFormula[] {
  return [
    { result: term('odchodzący', c.leavers, fmtInt(c.leavers), 'odeszli'), expr: [term('gracze', PLAYERS, fmtInt(PLAYERS)), '×', term('odsetek odchodzących', prev, fmtFixed(prev, 2))] },
    { result: term('trafione', c.tp, fmtInt(c.tp), 'odeszli'), expr: [term('odchodzący', c.leavers, fmtInt(c.leavers)), '×', term('czułość', RECALL_POP, fmtNum(RECALL_POP))] },
    { result: term('fałszywe alarmy', c.fp, fmtInt(c.fp), 'zostali'), expr: [term('zostający', c.stayers, fmtInt(c.stayers)), '×', term('odsetek fałszywych alarmów', FPR_POP, fr(FPR_POP))] },
    { result: term('precyzja', c.precision, fr(c.precision), 'prog'), expr: [term('trafione', c.tp, fmtInt(c.tp)), '/', '(', term('trafione', c.tp, fmtInt(c.tp)), '+', term('fałszywe alarmy', c.fp, fmtInt(c.fp)), ')'] },
  ];
}

// ── predykcje ──
const SHAPE_OPTIONS = [
  { id: 'przekatna', text: 'przekątna od (0; 0) do (1; 1)' },
  { id: 'pozioma', text: 'pozioma linia na dole (czułość 0)' },
  { id: 'rog', text: 'róg w punkcie (0; 1)' },
];
const predictShape: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHAPE, title: 'krzywa modelu, który losuje',
  prompt: 'Model losuje wyniki, zupełnie niezależnie od tego, kto odejdzie. **Jak wygląda jego krzywa ROC?**',
  input: { type: 'choice', options: SHAPE_OPTIONS },
  hints: [
    'Pomyśl o jednym progu: jaką część odchodzących i jaką część zostających wskaże model, który losuje?',
    'Losowe wyniki nie odróżniają grup, więc nad progiem jest podobna część jednych i drugich.',
    'Czułość ≈ odsetek fałszywych alarmów przy każdym progu, czyli punkty leżą na linii, gdzie obie liczby są równe.',
  ],
  explanation: 'Losowe wyniki wskazują przy każdym progu tę samą część odchodzących i zostających, więc punkty leżą na przekątnej.',
  reveal: (answer) => {
    const ok = answer === 'przekatna';
    const comment = ok ? 'Tak: przy każdym progu czułość i odsetek fałszywych alarmów są (w przybliżeniu) równe. Włącz „model losowy” i zobacz, jak jego schodki krążą wokół przekątnej.'
      : answer === 'pozioma' ? 'Pozioma linia na zerze znaczyłaby, że model nigdy nikogo nie łapie. A przy progu 0 wskazuje wszystkich, więc czułość zawsze dochodzi do 1. Losowy model łapie odchodzących tak samo często jak zostających: przekątna.'
        : 'Róg w (0; 1) to model idealny: wszyscy odchodzący przed wszystkimi zostającymi. Losowy model łapie odchodzących tak samo często jak zostających: przekątna.';
    return { truthText: 'przekątna', verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'przekatna', wrong: 'pozioma' },
};

const RECALL_STEP1 = countsAt(T_STEP1).tp / N1;
/** Ocena zgadywania: nazwana pomyłka (czułość przy progu 0,5) zawsze „daleko”. */
export function pairsVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - AUC20);
  if (d <= 0.02) return 'trafione';
  if (Math.abs(g - RECALL_STEP1) < 0.04) return 'daleko';
  return d <= 0.08 ? 'blisko' : 'daleko';
}
const predictPairs: PredictTask = {
  kind: 'predykcja', id: PREDICT_PAIRS, title: 'jak często odchodzący jest wyżej',
  prompt: `Bierzemy losowego odchodzącego i losowego zostającego spośród ${fmtInt(N)} graczy. **Jak często odchodzący ma wyższy wynik modelu?** Ustaw ułamek od 0 do 1.`,
  input: { type: 'slider', min: 0, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Każdy odchodzący może trafić na każdego zostającego. Ile jest takich par?',
    `Par jest ${fmtInt(N1)} × ${fmtInt(N0)}. Dla każdego odchodzącego policz zostających z niższym wynikiem.`,
    `Wygrane odchodzących: ${WINS.map((w) => fmtInt(w)).join(' + ')} = ${fmtInt(WINS_TOTAL)}; ${fmtInt(WINS_TOTAL)} / ${fmtInt(PAIRS)} = ${fr(AUC20)}.`,
  ],
  explanation: 'Odsetek wygranych par to dokładnie pole pod krzywą ROC.',
  reveal: (answer) => {
    const g = Number(answer), verdict = pairsVerdict(g);
    const comment = verdict === 'trafione' ? 'Tak, i to ta sama liczba co pole pod krzywą z poprzedniego kroku.'
      : Math.abs(g - RECALL_STEP1) < 0.04 ? `To czułość przy progu ${ft(T_STEP1)}, czyli jeden punkt krzywej. Pytanie dotyczy par i nie zależy od żadnego progu.`
        : 'Policz pary: dla każdego odchodzącego zostających z niższym wynikiem. Wynik równa się polu pod krzywą.';
    return { truthText: `${fr(AUC20)} (${fmtInt(WINS_TOTAL)} z ${fmtInt(PAIRS)} par)`, verdict, comment };
  },
  samples: { correct: Math.round(AUC20 * 100) / 100, wrong: Math.round(RECALL_STEP1 * 100) / 100 },
};

// ── kroki ──
const C1 = countsAt(T_STEP1);
const steps: Array<Step<State>> = [
  {
    id: 'punkt', title: 'Jeden próg = jeden punkt',
    what: `Ustawiamy próg ${ft(T_STEP1)} na ${fmtInt(N)} graczach z lekcji 14.11. Wskazujemy ${graczy(C1.tp + C1.fp)}: ${fmtInt(C1.tp)} z ${fmtInt(N1)} odchodzących i ${fmtInt(C1.fp)} z ${fmtInt(N0)} zostających. Dwie liczby z tabeli pomyłek stają się współrzędnymi kropki: [[czułość]] (recall) w pionie i [[odsetek fałszywych alarmów]] (false positive rate) w poziomie.`,
    why: 'Tabela pomyłek ma cztery liczby i trudno ją porównać z inną. Czułość liczy wskazanych wśród odchodzących, odsetek fałszywych alarmów wśród zostających. Dwie takie liczby to punkt, który da się narysować obok punktów innych progów.',
    formulas: () => rateFormulas(),
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'schodki', title: 'Próg zjeżdża od 1 do 0',
    what: `Próg przesuwa się od 1 do 0. Każdy mijany odchodzący podnosi kropkę o 1 / ${fmtInt(N1)}, każdy mijany zostający przesuwa ją w prawo o 1 / ${fmtInt(N0)}. Ślad kropki to schodki od (0; 0) do (1; 1): [[krzywa ROC]] (ROC curve). Na koniec próg wraca na ${ft(T_STEP1)}.`,
    formulas: () => [
      { result: term('krok w górę', 1 / N1, fr(1 / N1), 'odeszli'), expr: [term('jeden odchodzący', 1, '1'), '/', term('wszyscy odchodzący', N1, fmtInt(N1))] },
      { result: term('krok w prawo', 1 / N0, fr(1 / N0), 'zostali'), expr: [term('jeden zostający', 1, '1'), '/', term('wszyscy zostający', N0, fmtInt(N0))] },
    ],
    why: 'Zamiast wybierać jeden próg, oglądamy wszystkie naraz. Krzywa opisuje model, czyli to, jak ustawia graczy w kolejności. Decyzję o progu podejmuje się osobno, z kosztów pomyłek (lekcja 14.11).',
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 4, lead: 'Próg zjeżdża od góry osi do dołu. Patrz, jaki ślad zostawia kropka.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const down = ease(phaseOf(t, 0, 0.8)), back = ease(phaseOf(t, 0.85, 1));
        const u = t < 0.85 ? 1 - down : back * T_STEP1;
        const drawn = t < 0.85 ? pointsAbove(u) : ROC20.fpr.length - 1;
        return smallScene(2, env, next.random, u, drawn);
      },
    },
  },
  {
    id: 'przekatna', title: 'Przekątna i model idealny', predict: predictShape, controls: [PARAM_RANDOM, PARAM_IDEAL],
    what: 'Przerywana przekątna to model, który zgaduje: przy każdym progu wskazuje tę samą część odchodzących i zostających, więc czułość równa się odsetkowi fałszywych alarmów. Model idealny daje wszystkim odchodzącym wyższe wyniki niż zostającym: jego krzywa idzie pionowo do (0; 1), a potem poziomo do (1; 1). Włącz przełączniki „model losowy” i „model idealny”.',
    why: 'To skala do oceny krzywej: im bliżej lewego górnego rogu, tym lepiej model rozdziela odchodzących i zostających. Krzywa pod przekątną oznaczałaby model gorszy od zgadywania, czyli z odwróconą kolejnością.',
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'pole', title: 'Pole pod krzywą',
    what: `Dzielimy obszar pod schodkami na ${fmtInt(N0)} kolumn, po jednej na każdego zostającego. Wysokość kolumny to liczba odchodzących z wynikiem wyższym niż ten zostający (każdy odchodzący to 1 / ${fmtInt(N1)} wysokości): ${COLUMNS.map((h) => fmtInt(h)).join(' + ')} = ${fmtInt(WINS_TOTAL)}. Całe pole kwadratu to ${fmtInt(N1)} × ${fmtInt(N0)} = ${fmtInt(PAIRS)} takich części, więc pole pod krzywą = ${fmtInt(WINS_TOTAL)} / ${fmtInt(PAIRS)} = ${fr(AUC20)}. To [[AUC]] (area under the ROC curve).`,
    why: `Jedna liczba streszcza całą krzywą: 1 to model idealny, ${fmtNum(0.5)} to przekątna. Pozwala porównać dwa modele bez wybierania progu.`,
    formulas: () => [aucFormula('suma wysokości kolumn')],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'pary', title: 'AUC jako odsetek wygranych par', predict: predictPairs,
    what: `Każda linia łączy jednego odchodzącego z jednym zostającym: ${fmtInt(N1)} × ${fmtInt(N0)} = ${fmtInt(PAIRS)} par. Linia jest pomarańczowa, gdy odchodzący ma wyższy wynik, i szara, gdy niższy. Wygrane kolejnych odchodzących: ${WINS.map((w) => fmtInt(w)).join(' + ')} = ${fmtInt(WINS_TOTAL)}. Odsetek wygranych par: ${fmtInt(WINS_TOTAL)} / ${fmtInt(PAIRS)} = ${fr(AUC20)}, dokładnie tyle co pole pod krzywą.`,
    why: 'To [[szansa przewagi]] z lekcji 7.5: szansa, że losowy odchodzący ma wyższy wynik niż losowy zostający. Na tej samej liczbie stoi test Manna–Whitneya (lekcja 8.B5). AUC ma więc prosty sens bez całek: jak często model ustawia parę we właściwej kolejności.',
    formulas: () => [aucFormula('pary wygrane przez odchodzącego')],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'rzadkie', title: 'Rzadkie odejścia: ta sama krzywa, inna rzeczywistość', controls: [PARAM_PREV],
    what: `Przechodzimy do dużej populacji. Wynik modelu ma u zostających i u odchodzących kształt dzwonu; dzwon odchodzących jest przesunięty o ${fmtFixed(D_POP, 2)} odchylenia, co daje AUC ${fr(aucOfShift(D_POP))}. Próg łapie połowę odchodzących (czułość ${fmtNum(RECALL_POP)}) i fałszywie alarmuje u ${fr(FPR_POP)} zostających. Przy ${fmtPct(PREV_HIGH)} odchodzących precyzja wynosi ${fr(H.precision)}, przy ${fmtPct(PREV_LOW)} tylko ${fr(L.precision)}. Przesuń suwak „odsetek odchodzących”: krzywa ROC stoi w miejscu, a tabela się zmienia.`,
    why: `Krzywa ROC liczy fałszywe alarmy jako odsetek zostających. Przy ${fmtPct(PREV_LOW)} odchodzących zostających jest ${krotnie(L.stayers / L.leavers, 0)} więcej, więc mały odsetek to tysiące telefonów: ${fmtInt(L.fp)} fałszywych alarmów na ${fmtInt(L.tp)} trafionych.`,
    formulas: (s, env) => { const p = prevOf(s, env); return callFormulas(callsAt(p), p); },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'pr', title: 'Krzywa precyzja–czułość', controls: [PARAM_PREV],
    what: `Ten sam próg zjeżdża od góry do dołu, ale rysujemy inną parę liczb: czułość w poziomie i precyzję w pionie. To [[krzywa precyzja–czułość]] (precision–recall curve). Pole pod nią to [[średnia precyzja]] (average precision): ${fr(AP_LOW)} przy ${fmtPct(PREV_LOW)} odchodzących i ${fr(AP_HIGH)} przy ${fmtPct(PREV_HIGH)}, przy tym samym AUC ${fr(AUC_POP)}. Przerywana linia na wysokości odsetka odchodzących to model zgadujący: jego precyzja równa się [[częstość bazowa|częstości bazowej]].`,
    why: 'Precyzja mówi, jaka część telefonów trafia do odchodzących. Na tej krzywej od razu widać koszt rzadkości: ile zbędnych telefonów przypada na jeden potrzebny przy każdej czułości.',
    formulas: (s, env) => { const p = prevOf(s, env); return callFormulas(callsAt(p), p).slice(1); },
    apply: (s) => ({ ...s, phase: 7 }),
    animate: {
      duration: 2.5, lead: 'Próg zjeżdża jeszcze raz, a po prawej rośnie nowa krzywa.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : popScene(7, prevOf(next, env), ease(t))),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `AUC ${fr(AUC_POP)} mówi: w ${fmtInt(AUC_POP * 10)} parach na 10 odchodzący ma wyższy wynik niż zostający. Nie mówi, ile wskazań trafi. Przy ${fmtPct(PREV_LOW)} odchodzących próg łapie połowę z nich (${fmtInt(L.tp)} z ${fmtInt(L.leavers)}), ale dzwonimy też do ${fmtInt(L.fp)} zostających. Precyzja: ${fmtInt(L.tp)} / (${fmtInt(L.tp)} + ${fmtInt(L.fp)}) = ${fr(L.precision)}. Zbędnych telefonów na jeden potrzebny: ${fmtInt(L.fp)} / ${fmtInt(L.tp)} = ${fmtFixed(L.fp / L.tp, 1)}, czyli około ${fmtInt(Math.round((8 * L.fp) / (L.tp + L.fp)))} z 8 telefonów trafia do graczy, którzy i tak by zostali.`,
    why: 'Przy rzadkim zdarzeniu oceniaj model krzywą precyzja–czułość i kosztem pomyłek z lekcji 14.11, a nie samym AUC. AUC zostaje miarą tego, jak model porządkuje graczy, niezależnie od częstości zdarzenia.',
    formulas: () => [
      callFormulas(L, PREV_LOW)[3],
      { result: term('telefony zbędne na 1 potrzebny', L.fp / L.tp, fmtFixed(L.fp / L.tp, 1), 'zostali'), expr: [term('fałszywe alarmy', L.fp, fmtInt(L.fp)), '/', term('trafione', L.tp, fmtInt(L.tp))] },
    ],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.12', title: `AUC ${fmtNum(AUC_POP)} — czyli model jest świetny?`, part: 14, level: 'rdzeń', requires: ['14.11', '7.5'], defaultSeed: DEFAULT_SEED_X,
  question: `Zespół analityczny chwali się modelem wykrywającym graczy, którzy odejdą po awarii serwera: „AUC ${fmtNum(AUC_POP)}” ([[auc|AUC]], area under the ROC curve; co dokładnie mierzy, wyjaśnimy w kroku ${stepNo('pole')}). Po awarii odchodzi ok. ${fmtPct(PREV_LOW)} graczy. Retencja chce dzwonić do wskazanych z przeprosinami. Jak ocenić model niezależnie od progu i czy AUC ${fmtNum(AUC_POP)} przy ${fmtPct(PREV_LOW)} odchodzących znaczy, że większość telefonów trafi do właściwych osób?`,
  params: [
    { id: PARAM_RANDOM, label: 'model losowy', help: 'Dorysowuje krzywą modelu z wynikami z losowania (zmień ziarno, by zobaczyć inne).', kind: 'toggle', default: false },
    { id: PARAM_IDEAL, label: 'model idealny', kind: 'toggle', default: false },
    { id: PARAM_PREV, label: 'odsetek odchodzących', kind: 'slider', default: PREV_LOW, min: PREV_VALUES[0], max: PREV_VALUES[PREV_VALUES.length - 1], values: PREV_VALUES, format: (v) => fmtPct(v) },
  ],
  setup: (env) => ({ phase: 0, random: randomScores(env) }), steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
