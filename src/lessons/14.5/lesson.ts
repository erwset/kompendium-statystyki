import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CC, CHANCE_STRONG, CHANCE_WEAK, DEFAULT_SEED_145, DELTA_DEFAULT, DIGITS, EXAMPLE, EXAMPLE_ESTIMATES, EXAMPLE_STANDARD_ERROR, FRACTION_MISSING, IPW,
  M_EXAMPLE, M_STEPS, RATE_STRONG, RATE_WEAK, roundTo, MEAN_FILL, MEAN_FILLED, MEAN_IMP, MISSING_ROWS, MODEL_FILLED, MODEL_IMP, MS_MAX, N, N_MISSING, N_STRONG, N_VISIBLE, N_WEAK,
  PREDICT_STRONG, PREDICT_WEAK, REPRESENT_STRONG, REPRESENT_WEAK, SUM_VISIBLE, SUM_VISIBLE_STRONG, SUM_VISIBLE_WEAK, TARGET, TRUTH,
  VISIBLE_STRONG, VISIBLE_WEAK, WEAK, WEEKS, WEIGHT_STRONG, WEIGHT_WEAK, Z95, binCounts, drawMi, intervalOfPooled, miFirstValues, pooledOf, stepNo,
  type Interval, type MiDraw,
} from './model';
import { mixScenes, niceCeil, sceneOf, ms, intervalText, type HistData, type Layout, type RowSpec } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Numer wykonanego kroku 0…8 oraz wylosowane wielokrotne uzupełnianie (potrzebne od kroku 4). */
export interface State { phase: number; mi: MiDraw }

const setup = (env: Env): State => ({ phase: 0, mi: drawMi(env) });
export const PREDICT_CENTER = 'x-p-srodek';
const MISS_WEAK = N_WEAK - VISIBLE_WEAK, MISS_STRONG = N_STRONG - VISIBLE_STRONG;
const iv = (i: Interval): string => intervalText(i.lo, i.hi);
const deltaOf = (env: Env): number => Number(env.params.delta ?? DELTA_DEFAULT);
const miInterval = (s: State): Interval => intervalOfPooled(pooledOf(s.mi));
const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

// ───────────────────────────── obraz ─────────────────────────────

const ZEROS = new Array<number>(MS_MAX).fill(0);
const VIS_BINS = binCounts(TARGET, null, MS_MAX);
const MEAN_BINS = binCounts(MEAN_FILLED, MISSING_ROWS, MS_MAX), MODEL_BINS = binCounts(MODEL_FILLED, MISSING_ROWS, MS_MAX);
const WEIGHTED_BINS = binCounts(TARGET, null, MS_MAX, 0, WEAK.map((w) => (w ? WEIGHT_WEAK : WEIGHT_STRONG)));
/** Oś pionowa stała w całej lekcji: najwyższy słupek to wstawiona średnia na wierzchu słupka widocznych. */
const Y_MAX = niceCeil(Math.max(...VIS_BINS.map((v, b) => v + MEAN_BINS[b])));

const hist = (s: State, env: Env): HistData => {
  const base = { visible: VIS_BINS, imputed: ZEROS, pocket: 0, msMax: MS_MAX, yMax: Y_MAX };
  switch (s.phase) {
    case 0: case 1: return { ...base, pocket: N_MISSING };
    case 2: return { ...base, imputed: MEAN_BINS, marks: [{ key: 'srednia', ms: MEAN_FILL, text: ms(MEAN_FILL) }] };
    case 3: return { ...base, imputed: MODEL_BINS, marks: [{ key: 'slaby', ms: PREDICT_WEAK, text: ms(PREDICT_WEAK) }, { key: 'mocny', ms: PREDICT_STRONG, text: ms(PREDICT_STRONG) }] };
    case 6: return { ...base, visible: WEIGHTED_BINS, yTitle: 'sesje z wagami' };
    case 7: return { ...base, imputed: binCounts(miFirstValues(s.mi), MISSING_ROWS, MS_MAX, deltaOf(env)) };
    default: return { ...base, imputed: binCounts(miFirstValues(s.mi), MISSING_ROWS, MS_MAX) };
  }
};

const CAPTIONS = [
  'Niebieskie słupki to sesje z czasem klatki. Pomarańczowy słupek z prawej to puste miejsca.',
  'Pełne wiersze: przedział stoi na lewo od prawdy.',
  'Pomarańczowy słupek to wstawiona średnia.',
  'Pomarańczowe słupki to wartości wstawione z modelu.',
  'Pomarańczowe słupki to jedna z wersji danych: wstawione wartości są rozsypane.',
  'Każdy pasek to wynik jednej wersji danych; na dole wynik połączony.',
  'Słupki słabego sprzętu urosły o wagę. Kropka na drabinie to średnia ważona.',
  'Pomarańczowe słupki przesunięte o wybraną liczbę milisekund.',
  'Drabina przedziałów: porównaj je z prawdą.',
];
const row = (key: string, name: string, i: Interval, color: RowSpec['color'] = 'orange'): RowSpec => ({ key, name, est: i.est, lo: i.lo, hi: i.hi, color });
export const ROW_NAMES = { cc: 'pełne wiersze', mean: 'wstawienie średniej', model: 'wstawienie z modelu', mi: 'wielokrotne uzupełnianie', ipw: 'wagi' } as const;

function layoutOf(s: State, env: Env): Layout {
  const mi = miInterval(s), caption = CAPTIONS[s.phase];
  if (s.phase === 5) {
    return { hist: null, strips: { estimates: EXAMPLE_ESTIMATES, se: EXAMPLE_STANDARD_ERROR }, truth: TRUTH, caption,
      rows: [row('przyklad', `łącznie z ${fmtInt(M_EXAMPLE)} wersji`, { est: EXAMPLE.mean, lo: EXAMPLE.lo, hi: EXAMPLE.hi, sd: NaN })] };
  }
  const rows: RowSpec[] = [];
  if (s.phase >= 1) rows.push(row('cc', ROW_NAMES.cc, CC, 'blue'));
  if (s.phase >= 2) rows.push(row('mean', ROW_NAMES.mean, MEAN_IMP));
  if (s.phase >= 3) rows.push(row('model', ROW_NAMES.model, MODEL_IMP));
  if (s.phase >= 4) rows.push(row('mi', ROW_NAMES.mi, mi));
  if (s.phase >= 6) rows.push({ key: 'ipw', name: ROW_NAMES.ipw, est: IPW, color: 'orange' });
  if (s.phase >= 7) {
    const d = deltaOf(env), shift = FRACTION_MISSING * d;
    rows.push(row('shift', `wielokrotne, brakujące +${fmtNum(d)} ms`, { est: mi.est + shift, lo: mi.lo + shift, hi: mi.hi + shift, sd: NaN }));
  }
  return { hist: hist(s, env), truth: s.phase >= 1 ? TRUTH : null, rows, caption };
}
const view = (s: State, env: Env): SceneSpec => sceneOf(layoutOf(s, env));
const morph = (prev: State, next: State, t: number, env: Env): SceneSpec => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : mixScenes(view(prev, env), view(next, env), ease(t)));

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, digits = DIGITS, tag?: string): FormulaTerm => ({ label, value, text: fmtFixed(value, digits), tag });
const count = (label: string, value: number): FormulaTerm => ({ label, value, text: fmtInt(value) });

function meanFormulas(): LiveFormula[] {
  return [{ result: term('średnia z pełnych wierszy', CC.est), expr: [count('suma czasów widocznych sesji', Math.round(SUM_VISIBLE)), '/', count('liczba widocznych sesji', N_VISIBLE)] }];
}
function fillFormulas(): LiveFormula[] {
  const total = sumOf(MEAN_FILLED);
  return [{ result: term('średnia po wstawieniu', MEAN_IMP.est), expr: [count('suma czasów po wstawieniu', Math.round(total)), '/', count('liczba sesji', N)] }];
}
function modelFormulas(): LiveFormula[] {
  return [
    { result: term('przewidywanie dla słabego sprzętu', PREDICT_WEAK), expr: [count('suma czasów widocznych słabych sesji', Math.round(SUM_VISIBLE_WEAK)), '/', count('liczba widocznych słabych sesji', VISIBLE_WEAK)] },
    { result: term('przewidywanie dla mocnego sprzętu', PREDICT_STRONG), expr: [count('suma czasów widocznych mocnych sesji', Math.round(SUM_VISIBLE_STRONG)), '/', count('liczba widocznych mocnych sesji', VISIBLE_STRONG)] },
    { result: term('średnia po wstawieniu z modelu', MODEL_IMP.est), expr: [count('suma czasów po wstawieniu', Math.round(sumOf(MODEL_FILLED))), '/', count('liczba sesji', N)] },
  ];
}
function rubinFormulas(): LiveFormula[] {
  const e = EXAMPLE, m = EXAMPLE_ESTIMATES.length;
  // pokazane liczby (4 miejsca) składają się w pokazany wynik: niepewność liczymy z zaokrąglonych składników
  const within4 = roundTo(e.within, 4), between4 = roundTo(e.between, 4), factor = 1 + 1 / m, total4 = roundTo(within4 + factor * between4, 4);
  const se3 = roundTo(e.se, 3);
  return [
    { result: term('wynik łączny', e.mean), expr: [term('suma wyników wersji', sumOf(EXAMPLE_ESTIMATES)), '/', count('liczba wersji', m)] },
    { result: term('rozrzut w wersji', e.within, 4), expr: [term('błąd standardowy w wersji', EXAMPLE_STANDARD_ERROR, 3), '×', term('błąd standardowy w wersji', EXAMPLE_STANDARD_ERROR, 3)], note: 'Błąd standardowy podniesiony do kwadratu.' },
    { result: term('rozrzut między wersjami', between4, 4), expr: [term('suma kwadratów odchyleń wyników od wyniku łącznego', e.sumSquares, 3), '/', '(', count('liczba wersji', m), '−', '1', ')'] },
    { result: term('niepewność łączna', total4, 4), expr: [term('rozrzut w wersji', within4, 4), '+', term('mnożnik (1 + 1 / liczba wersji)', factor, 1), '×', term('rozrzut między wersjami', between4, 4)] },
    { result: term('błąd standardowy łączny', se3, 3), expr: ['pierwiastek z', term('niepewności łącznej', total4, 4)] },
    { result: term('dolny koniec przedziału', e.lo), expr: [term('wynik łączny', e.mean), '−', term('mnożnik 95%', Z95, 2), '×', term('błąd standardowy łączny', se3, 3)] },
    { result: term('górny koniec przedziału', e.hi), expr: [term('wynik łączny', e.mean), '+', term('mnożnik 95%', Z95, 2), '×', term('błąd standardowy łączny', se3, 3)] },
  ];
}
function weightFormulas(): LiveFormula[] {
  const chance = (label: string, v: number): FormulaTerm => term(label, v, 1);
  return [
    { result: term('waga słabej sesji', WEIGHT_WEAK), expr: [count('jeden', 1), '/', chance('szansa, że słaba sesja ma wartość', CHANCE_WEAK)] },
    { result: term('waga mocnej sesji', WEIGHT_STRONG), expr: [count('jeden', 1), '/', chance('szansa, że mocna sesja ma wartość', CHANCE_STRONG)] },
    { result: count('sesje reprezentowane przez widoczne słabe', Math.round(REPRESENT_WEAK)), expr: [count('widoczne słabe sesje', VISIBLE_WEAK), '/', chance('szansa, że słaba sesja ma wartość', CHANCE_WEAK)] },
    { result: count('sesje reprezentowane przez widoczne mocne', Math.round(REPRESENT_STRONG)), expr: [count('widoczne mocne sesje', VISIBLE_STRONG), '/', chance('szansa, że mocna sesja ma wartość', CHANCE_STRONG)] },
    { result: count('suma (waga × czas)', Math.round(REPRESENT_WEAK * PREDICT_WEAK + REPRESENT_STRONG * PREDICT_STRONG)), expr: [count('sesje reprezentowane (słabe)', Math.round(REPRESENT_WEAK)), '×', term('średni czas widocznych słabych', PREDICT_WEAK), '+', count('sesje reprezentowane (mocne)', Math.round(REPRESENT_STRONG)), '×', term('średni czas widocznych mocnych', PREDICT_STRONG)] },
    { result: term('średnia ważona', IPW), expr: [count('suma (waga × czas)', Math.round(REPRESENT_WEAK * PREDICT_WEAK + REPRESENT_STRONG * PREDICT_STRONG)), '/', count('suma wag', Math.round(REPRESENT_WEAK + REPRESENT_STRONG))] },
  ];
}
function shiftFormulas(s: State, env: Env): LiveFormula[] {
  const base = miInterval(s).est, d = deltaOf(env), result = roundTo(base + FRACTION_MISSING * d, DIGITS);
  return [{
    result: term('średnia po przesunięciu', result),
    expr: [term('średnia z wielokrotnego uzupełniania', base), '+', term('braki / wszystkie sesje', FRACTION_MISSING), '×', { label: 'przesunięcie brakujących [ms]', value: d, text: fmtNum(d) }],
    note: 'Przesunięcie wstawionych wartości o tyle milisekund przesuwa średnią o udział braków razy to przesunięcie.',
  }];
}

// ───────────────────────────── predykcja ─────────────────────────────

const predictCenter: PredictTask = {
  kind: 'predykcja', id: PREDICT_CENTER, title: 'gdzie stanie środek po wstawieniu z modelu',
  prompt: 'Model przewidzi brakujący czas klatki z widocznej kolumny: z klasy sprzętu (słaby albo mocny). Braki dotykają głównie słabego sprzętu. **Gdzie wypadnie środek przedziału po takim wstawieniu?**',
  input: { type: 'choice', options: [{ id: 'poprawny', text: 'przy prawdzie, środek jest poprawny' }, { id: 'zanizony', text: 'nadal zaniżony, jak przy pełnych wierszach' }, { id: 'zawyzony', text: 'zawyżony, za wysoko' }] },
  hints: ['Zastanów się, które sesje mają najwięcej braków i jakie czasy model im wstawi.', 'Braki dotykają głównie słabego sprzętu, a słaby sprzęt ma wyższe czasy klatki niż mocny.',
    `Model wstawia słabym ${fmtNum(PREDICT_WEAK)} ms, mocnym ${fmtNum(PREDICT_STRONG)} ms. Brakuje ${fmtInt(MISS_WEAK)} słabych i ${fmtInt(MISS_STRONG)} mocnych sesji, więc suma rośnie o ${fmtInt(MISS_WEAK)} × ${fmtNum(PREDICT_WEAK)} + ${fmtInt(MISS_STRONG)} × ${fmtNum(PREDICT_STRONG)} i środek wraca do prawdy.`],
  explanation: 'Model zna sprzęt, więc wstawia słabym sesjom wyższe czasy niż mocnym. Dzięki temu środek wraca do prawdy, czego wstawienie jednej średniej nie potrafi.',
  reveal: (answer) => {
    const a = String(answer);
    return {
      truthText: `środek ${ms(MODEL_IMP.est)}, prawda ${ms(TRUTH)}`, verdict: a === 'poprawny' ? 'trafione' : 'daleko',
      comment: a === 'poprawny' ? 'Dobrze. Model wie, że brakuje głównie sesji ze słabego sprzętu, więc wstawia im wyższe czasy niż średnia.'
        : a === 'zanizony' ? `Tak dzieje się przy wstawieniu jednej średniej, bo ona nie zna sprzętu. Model wstawia słabym sesjom ${ms(PREDICT_WEAK)}, mocnym ${ms(PREDICT_STRONG)}.`
          : 'Nic w tej metodzie nie przesuwa środka w górę ponad prawdę: model wstawia średnie grup, a skład grup jest znany z widocznych sesji.',
    };
  },
  samples: { correct: 'poprawny', wrong: 'zanizony' },
};

// ───────────────────────────── kroki ─────────────────────────────

const exampleList = (): string => `${EXAMPLE_ESTIMATES.slice(0, -1).map((v) => fmtFixed(v, DIGITS)).join('; ')} i ${fmtFixed(EXAMPLE_ESTIMATES[EXAMPLE_ESTIMATES.length - 1], DIGITS)} ms`;
const steps: Array<Step<State>> = [
  { id: 'start', title: 'Punkt wyjścia',
    what: `W ${fmtCountCase(N_MISSING, 'sesji', 'sesjach')} z ${fmtInt(N)} brakuje czasu klatki (pomarańczowy słupek z prawej). Liczenie tylko z pełnych wierszy daje średnią ${ms(CC.est)} i [[przedział ufności]] 95% ${iv(CC)}, a prawda to ${ms(TRUTH)}, poza przedziałem. Pomysł: [[uzupełnianie braków]] (imputation), czyli wstawić wartości w puste miejsca i liczyć z ${fmtInt(N)} sesji.`,
    why: 'Przedział z pełnych wierszy stoi za nisko, bo brakuje głównie słabego sprzętu (jak w lekcji 14.4). Sprawdzimy, czy wypełnienie pustych miejsc naprawia środek, przedział, czy oba.',
    formulas: meanFormulas, apply: (s) => ({ ...s, phase: 1 }) },
  { id: 'srednia', title: 'Wstaw średnią',
    what: `Każda z ${fmtCount(N_MISSING, 'pustej sesji', 'pustych sesji', 'pustych sesji')} dostaje ${ms(MEAN_FILL)}, czyli średnią z widocznych. Średnia po wstawieniu nadal wynosi ${ms(MEAN_IMP.est)}, a odchylenie czasu klatki (liczone przez (liczba sesji − 1)) spada z ${ms(CC.sd)} do ${ms(MEAN_IMP.sd)}. Przedział robi się węższy: ${iv(MEAN_IMP)}.`,
    why: `Średnia z pełnych wierszy powielona ${fmtCount(N_MISSING, 'raz', 'razy', 'razy')} nie dodaje informacji, a obliczenie traktuje ją jak ${fmtCount(N_MISSING, 'nowy pomiar', 'nowe pomiary', 'nowych pomiarów')}. Środek zostaje za niski, a pewność rośnie.`,
    formulas: fillFormulas, apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 1.6, lead: 'Każdą pustą sesję wypełniamy jedną i tą samą liczbą.', frame: (prev, next, t, env) => morph(prev, next, t, env) } },
  { id: 'model', title: 'Wstaw z modelu', predict: predictCenter,
    what: `Model: czas klatki = średnia grupy sprzętu. Puste sesje słabego sprzętu (${fmtInt(MISS_WEAK)}) dostają ${ms(PREDICT_WEAK)}, mocnego (${fmtInt(MISS_STRONG)}) dostają ${ms(PREDICT_STRONG)}. Środek przedziału to ${ms(MODEL_IMP.est)}, przedział ${iv(MODEL_IMP)}, odchylenie ${ms(MODEL_IMP.sd)}.`,
    why: 'Wstawione wartości leżą idealnie na średnich grup, więc dane wyglądają na pewniejsze, niż są. Środek jest już dobry, ale przedział jest węższy, niż powinien; akcja „100 tygodni” w piaskownicy pokaże, jak często chybia.',
    formulas: modelFormulas, apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 1.6, lead: 'Puste sesje dostają przewidywanie z modelu, osobne dla każdego sprzętu.', frame: (prev, next, t, env) => morph(prev, next, t, env) } },
  { id: 'wielokrotne', title: 'Wielokrotne uzupełnianie',
    what: (s) => {
      const lo = Math.min(...s.mi.estimates), hi = Math.max(...s.mi.estimates), p = pooledOf(s.mi);
      return `Do przewidywania z modelu dodajemy losową resztę o rozrzucie oszacowanym z widocznych sesji (jeden rozrzut dla obu grup sprzętu) i losujemy też niepewność samego modelu. Robimy tak ${fmtCount(M_STEPS, 'raz', 'razy', 'razy')}: powstaje ${fmtCount(M_STEPS, 'pełna wersja', 'pełne wersje', 'pełnych wersji')} danych, każdą liczymy osobno. To [[wielokrotne uzupełnianie]] (multiple imputation). Średnie z wersji leżą od ${ms(lo)} do ${ms(hi)}, ich średnia to ${ms(p.estimate)}.`;
    },
    why: `Wersje różnią się tylko w miejscach, które były puste, więc różnice między nimi mierzą, ile nie wiemy o brakujących wartościach. W kroku ${stepNo('rubin')} zamienimy je na jedną niepewność.`,
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 1.8, lead: 'Wstawiamy przewidywanie z modelu razem z losowym rozrzutem.', frame: (prev, next, t, env) => morph(prev, next, t, env) } },
  { id: 'rubin', title: 'Reguły łączenia',
    what: `Przykład z ${fmtCount(M_EXAMPLE, 'wersją', 'wersjami', 'wersjami')}: wyniki ${exampleList()}. Wynik łączny to ich średnia. Niepewność ma dwie części: rozrzut w każdej wersji ([[błąd standardowy]] ${fmtFixed(EXAMPLE_STANDARD_ERROR, 3)} ms do kwadratu) i rozrzut między wersjami, liczony jak rozrzut próby (przez liczbę wersji − 1). To [[reguły Rubina]] (Rubin's rules). Przedział łączny: ${intervalText(EXAMPLE.lo, EXAMPLE.hi)}.`,
    why: 'Jedna liczba niepewności zbiera dwa źródła: szum pomiaru (ten sam co przy pełnych danych) i niewiedzę o brakach (różnice między wersjami). Dlatego przedział jest szerszy niż po jednym wstawieniu.',
    formulas: rubinFormulas, apply: (s) => ({ ...s, phase: 5 }) },
  { id: 'wagi', title: 'Wagi zamiast wypełniania',
    what: `Nic nie wstawiamy. Widoczne sesje słabego sprzętu to ${fmtInt(VISIBLE_WEAK)} z ${fmtInt(N_WEAK)}, więc szansa, że słaba sesja ma wartość, wynosi ${fmtNum(CHANCE_WEAK, 1)}; dla mocnego ${fmtNum(CHANCE_STRONG, 1)}. Waga = 1 / szansa, więc widoczna słaba sesja reprezentuje ${fmtFixed(WEIGHT_WEAK, 2)} sesji, mocna ${fmtFixed(WEIGHT_STRONG, 2)}. Średnia ważona to ${ms(IPW)}. To [[waga odwrotności szansy obserwacji]] (inverse probability weighting for missing data).`,
    why: 'Ten sam środek co po wypełnieniu, ale bez wymyślania wartości: słupki słabego sprzętu urosły do liczebności, jaka byłaby bez braków. Działa, gdy umiemy przewidzieć szansę braku. Tu liczymy sam środek; przedział wymaga osobnego rachunku.',
    formulas: weightFormulas, apply: (s) => ({ ...s, phase: 6 }) },
  { id: 'wrazliwosc', title: 'A jeśli brakujące są gorsze?', controls: ['delta'],
    what: (s, env) => {
      const d = deltaOf(env), est = miInterval(s).est;
      return `Metody z kroków ${stepNo('model')}–${stepNo('wagi')} zakładają, że braki zależą tylko od widocznej kolumny ([[braki zależne od widocznych danych]]). Gdy brak zależy od samej wartości ([[braki zależne od brakującej wartości]]), nie wiemy, o ile brakujące czasy są gorsze.\n\nPrzesuwamy więc wstawione wartości o ${fmtNum(d)} ms (suwak „Brakujące gorsze o”). Brakuje ${fmtPct(FRACTION_MISSING)} sesji, więc średnia rośnie z ${ms(est)} do ${ms(roundTo(est + FRACTION_MISSING * d, DIGITS))}. To [[analiza wrażliwości na braki]] (delta-adjusted sensitivity analysis).`;
    },
    why: 'Zamiast udawać pewność, pokazujemy, jak bardzo wniosek zależy od założenia. Nie szukamy jednego „poprawnego” przesunięcia, tylko podajemy wynik dla kilku.',
    formulas: shiftFormulas, apply: (s) => ({ ...s, phase: 7 }) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: (s, env) => {
      const mi = miInterval(s), d = deltaOf(env);
      return `Na drabinie stoją przedziały wszystkich metod. Trzy z pytania:\n\n${iv(MEAN_IMP)} to wstawienie średniej: zły środek i fałszywa precyzja.\n\n${iv(MODEL_IMP)} to wstawienie z modelu: dobry środek, ale zbyt wąsko; w akcji „100 tygodni” takie przedziały obejmują prawdę około 90 razy na 100 zamiast 95.\n\n${iv(mi)} to wielokrotne uzupełnianie: uczciwy, bo dolicza niewiedzę o brakach. Przy wielu setkach tygodni obejmuje prawdę około 93–94 razy na 100, wyraźnie bliżej obietnicy niż wstawienie z modelu. Do pełnych 95 brakuje, bo nasz model ma jeden rozrzut reszty dla obu grup sprzętu, a braki siedzą głównie w słabych sesjach, rozrzuconych bardziej; wstawione im wartości są za mało rozsypane. Model z osobnym rozrzutem dla każdej grupy (jak w kodzie Pythona ze ściągi) dochodzi do około 95. W samych ${fmtInt(WEEKS)} tygodniach liczba trafień waha się między ziarnami o kilka, więc wynik o kilka trafień niższy niż 95 jeszcze niczego nie przesądza.\n\nRaport (liczby do dziesiątych): „${fmtFixed(mi.est, 1)} ms [${fmtFixed(mi.lo, 1)}; ${fmtFixed(mi.hi, 1)}] przy założeniu, że braki zależą tylko od sprzętu; gdyby brakujące sesje były gorsze o ${fmtNum(d)} ms, ${fmtFixed(mi.est + FRACTION_MISSING * d, 1)} ms”.`;
    },
    why: 'Wynik z brakami zapisujemy tak, żeby czytelnik widział trzy rzeczy: środek, uczciwy przedział i założenie o brakach, od którego wszystko zależy.',
    apply: (s) => ({ ...s, phase: 8 }) },
];

const params: ParamDef[] = [{ id: 'delta', label: 'Brakujące gorsze o', kind: 'slider', default: DELTA_DEFAULT, min: 0, max: 15, step: 1, format: (v) => `${fmtNum(v)} ms` }];

const lesson: Lesson<State> = {
  id: '14.5', title: `Trzy sposoby uzupełnienia ${fmtInt(N_MISSING)} pustych wierszy — trzy różne przedziały. Któremu wierzyć?`,
  part: 14, level: 'pogłębienie', requires: ['14.4', '6.5'], defaultSeed: DEFAULT_SEED_145,
  question: (s) => `Ten sam tydzień co w lekcji 14.4: ${fmtInt(N)} sesji, w ${fmtInt(N_MISSING)} brakuje czasu klatki, a braki zależą od sprzętu (${fmtPct(RATE_WEAK)} sesji słabych i ${fmtPct(RATE_STRONG)} mocnych). Trzech analityków wypełnia puste miejsca na trzy sposoby i podaje trzy przedziały 95% dla średniego czasu klatki: ${iv(MEAN_IMP)}, ${iv(MODEL_IMP)} i ${iv(miInterval(s))}.\n\n**Który przedział jest uczciwy i dlaczego dwa pozostałe kłamią, każdy inaczej?**`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
