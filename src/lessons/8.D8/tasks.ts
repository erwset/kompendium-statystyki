/**
 * Lekcja 8.D8 — zadania: trzy stałe (policz chi-kwadrat ręcznie dla tabeli 3 × 2, znajdź błąd, awarii na gracza)
 * + predykcja liczebności oczekiwanej + dobierz metodę. Liczby liczone ze stałych.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { MethodTask, PredictTask, Task } from '../../engine/types';
import { chi2Sf } from '../../stats/dist';
import { chiSquareIndependence } from '../../stats/htest';
import {
  ALPHA,
  LOAD_EXITS,
  MIN_EXPECTED,
  LOAD_N,
  PER_PLAYER_VALUES,
  TABLE,
  TASK_N,
  TASK_RHO,
  TASK_THRESHOLD,
  TASK_WORLDS,
  alarmRates,
  bonferroniZ,
  cellsOf,
  cramer,
  loadTable,
  sumsOf,
} from './model';
import { COL_NAMES, FLAT_CAM, ROW_NAMES, shareBars, tableOverlay } from './scene';

// ───────────────────────────── stałe 1: policz chi-kwadrat ręcznie ─────────────────────────────

const ZONES1 = ['Hol', 'Tunel', 'Arena'];
const T1 = loadTable();
const r1 = chiSquareIndependence(T1, { correction: false });
const s1 = sumsOf(T1);
const c1 = cellsOf(T1);
const share1 = s1.cols[0] / s1.total;
const yesOnly = c1.filter((c) => c.j === 0).reduce((a, c) => a + c.contrib, 0);
const allByYes = c1.reduce((a, c) => a + (c.obs - c.exp) ** 2 / c1[0].exp, 0);
const sq = (c: (typeof c1)[number]): string => fmtInt((c.obs - c.exp) ** 2);

const byHand = byHandTask({
  id: '8.D8-z1',
  title: 'Wyjścia w trakcie ładowania',
  prompt: `Sesje kończące się wyjściem w trakcie ładowania: ${ZONES1.map((z, i) => `${z} ${fmtInt(LOAD_EXITS[i])} z ${fmtInt(LOAD_N)}`).join(', ')}. Policz chi-kwadrat niezależności dla tabeli strefa × wyjście (tak / nie), bez poprawki.`,
  result: r1,
  digits: 2,
  tolerance: 0.05,
  solution: [
    `Wspólny odsetek wyjść: ${fmtInt(s1.cols[0])} / ${fmtInt(s1.total)} = ${fmtNum(share1)}. Oczekiwane w każdym wierszu: tak = ${fmtInt(LOAD_N)} × ${fmtNum(share1)} = ${fmtInt(c1[0].exp)}, nie = ${fmtInt(LOAD_N)} − ${fmtInt(c1[0].exp)} = ${fmtInt(c1[1].exp)}.`,
    `Wkłady: ${c1.map((c) => `${sq(c)} / ${fmtInt(c.exp)} = ${fmtNum(c.contrib, 3)}`).join('; ')}.`,
    `Suma wkładów: ${c1.map((c) => fmtNum(c.contrib, 3)).join(' + ')} = ${fmtFixed(r1.statistic, 2)}.`,
    `Stopnie swobody: (${fmtInt(T1.length)} − 1) × (2 − 1) = ${fmtInt(r1.df ?? NaN)}, p = ${fmtFixed(r1.pValue, 3)}; V Craméra = √(${fmtFixed(r1.statistic, 2)} / ${fmtInt(s1.total)}) = ${fmtFixed(cramer(T1), 2)}.`,
  ],
  mistakes: [
    { value: allByYes, message: 'Wszystkie wkłady podzielone przez oczekiwane „tak”. Kolumna „nie” ma własne, większe oczekiwane.' },
    { value: yesOnly, message: 'Policzona tylko kolumna „tak”. Kolumna „nie” też dokłada wkłady.' },
  ],
  hints: [
    'Najpierw policz wspólny odsetek wyjść we wszystkich trzech strefach.',
    `Oczekiwane w każdym wierszu: ${fmtInt(c1[0].exp)} wyjść i ${fmtInt(c1[1].exp)} sesji bez wyjścia.`,
    `${c1.map((c) => `${sq(c)} / ${fmtInt(c.exp)}`).join(' + ')} = ${fmtFixed(r1.statistic, 2)}`,
  ],
  explanation: `Oczekiwane liczymy z sum: ${fmtInt(c1[0].exp)} wyjść w każdej strefie, nie ${fmtInt(c1[1].exp)}. Tabela ${fmtInt(T1.length)} × 2 ma ${fmtInt(r1.df ?? NaN)} stopnie swobody, więc p = ${fmtFixed(r1.pValue, 3)}, a V Craméra = ${fmtFixed(cramer(T1), 2)}.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const Z2 = { builds: 4, ends: 3, n: 8000, chi: 22.1, resid: 2.1 };
const df2 = (Z2.builds - 1) * (Z2.ends - 1);
const cells2 = Z2.builds * Z2.ends;
const v2 = Math.sqrt(Z2.chi / (Z2.n * (Math.min(Z2.builds, Z2.ends) - 1)));
const BUILD2 = '1.6';
const SMALL_GROUP = 10;

const findError = findErrorTask({
  id: '8.D8-z2',
  context: 'Notatka analityka po teście chi-kwadrat niezależności.',
  segments: [
    { text: `Tabela: build (${fmtInt(Z2.builds)}) × rodzaj zakończenia sesji (${fmtInt(Z2.ends)}), ${fmtInt(Z2.n)} sesji, każda innego gracza.`, isError: false, why: 'Dobrze: jednostką jest sesja, jedna na gracza — sesje są niezależne.' },
    { text: `Chi-kwadrat ${fmtNum(Z2.chi, 1)}, ${fmtInt(df2)} stopni swobody, p = ${fmtFixed(chi2Sf(Z2.chi, df2), 3)}.`, isError: false, why: `Dobrze: (${fmtInt(Z2.builds)} − 1) × (${fmtInt(Z2.ends)} − 1) = ${fmtInt(df2)}.` },
    { text: 'Ponieważ p jest bardzo małe, build silnie wpływa na zakończenie sesji.', isError: true, why: `p nie mierzy siły. Przy ${fmtInt(Z2.n)} sesjach V Craméra = √(${fmtNum(Z2.chi, 1)} / ${fmtInt(Z2.n * (Math.min(Z2.builds, Z2.ends) - 1))}) = ${fmtFixed(v2, 2)} — związek bardzo słaby; potrzebne też odsetki z wiersza.` },
    { text: `Komórka build ${BUILD2} / awaria ma resztę skorygowaną ${fmtNum(Z2.resid, 1)}, więc to ten build ma problem.`, isError: true, why: `Komórek jest ${fmtInt(cells2)}; próg z poprawką na ${fmtInt(cells2)} komórek to ok. ${fmtFixed(bonferroniZ(cells2), 2)}, a ${fmtNum(Z2.resid, 1)} go nie przekracza.` },
  ],
  correctReasoning: `Związek jest (p = ${fmtFixed(chi2Sf(Z2.chi, df2), 3)}), ale bardzo słaby: V Craméra = ${fmtFixed(v2, 2)}. Żadna komórka nie przekracza progu ${fmtFixed(bonferroniZ(cells2), 2)}, więc nie wiadomo jeszcze, gdzie siedzi.`,
  hints: ['Co mówi p, a co V Craméra?', `Ile komórek przejrzano, szukając reszty powyżej 2?`, `V Craméra = √(${fmtNum(Z2.chi, 1)} / (${fmtInt(Z2.n)} × ${fmtInt(Math.min(Z2.builds, Z2.ends) - 1)})) = ${fmtFixed(v2, 2)}`],
  explanation: 'Dwa skróty: małe p czytane jako silny związek i pojedyncza reszta bez poprawki na liczbę komórek czytana jako odkrycie.',
});

// ───────────────────────────── stałe 3: awarii na gracza ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.D8-z3',
  title: 'Złam założenie: wiele awarii jednego gracza',
  prompt: `Świat bez związku: ${fmtInt(TASK_N)} awarii, ale gracze mają własne skłonności do rodzajów awarii (korelacja wewnątrz gracza ${fmtNum(TASK_RHO)}). Suwak ustawia, ile awarii daje jeden gracz; łącznie zawsze ${fmtInt(TASK_N)}. **Znajdź najmniejszą liczbę awarii na gracza, przy której test alarmuje (p < ${fmtNum(ALPHA)}) w ponad ${fmtPct(TASK_THRESHOLD)} światów.**`,
  param: { id: 'naGracza', label: 'awarii na gracza', values: PER_PLAYER_VALUES, format: (v) => fmtInt(v) },
  rates: (env) => alarmRates(env),
  threshold: TASK_THRESHOLD,
  pick: 'smallest',
  expected: 5,
  worlds: TASK_WORLDS,
  rateName: `alarmy testu (p < ${fmtNum(ALPHA)})`,
  hints: [
    `Przy jednej awarii na gracza test alarmuje w ok. ${fmtPct(ALPHA)} światów — tak, jak powinien.`,
    'Awarie jednego gracza są do siebie podobne: im więcej ich daje, tym mniej niezależnych informacji w tabeli.',
    `Przejście leży między ${fmtInt(PER_PLAYER_VALUES[1])} a ${fmtInt(PER_PLAYER_VALUES[2])} awariami na gracza.`,
  ],
  explanation: `Test liczy każdą awarię jak osobną informację. Gdy gracz daje ich kilka podobnych, tabela skacze bardziej, niż przewiduje rozkład chi-kwadrat, i test widzi związek, którego nie ma. Licz jedną awarię na gracza (np. pierwszą).`,
});

// ───────────────────────────── predykcja: oczekiwane na scenie ─────────────────────────────

/** Sprzęt × strefa startowa, 300 sesji (osobne dane — tabela lekcji odsłania oczekiwane już w kroku 2). */
export const Z4_TABLE: readonly (readonly number[])[] = [
  [50, 35, 35],
  [45, 40, 35],
  [25, 15, 20],
];
const Z4_ZONES = ['Hol', 'Galeria', 'Taras'];
const Z4 = Z4_TABLE.map((r) => [...r]);
const Z4S = sumsOf(Z4);
const Z4_ROW = Z4.length - 1;
const Z4_COL = Z4_ZONES.length - 1;
const PC = cellsOf(Z4)[Z4_ROW * Z4_ZONES.length + Z4_COL];
/** Pomyłki: po równo na 9 komórek, wiersz mocnego po równo na 3 strefy, Taras po równo na 3 klasy. */
const MISTAKES4 = [Z4S.total / (Z4.length * Z4_ZONES.length), Z4S.rows[Z4_ROW] / Z4_ZONES.length, Z4S.cols[Z4_COL] / Z4.length];
const Z4_SHARE = Z4S.cols[Z4_COL] / Z4S.total;
const predict: PredictTask = {
  kind: 'predykcja',
  id: '8.D8-z4',
  title: 'Taras na mocnym sprzęcie',
  prompt: `Sprzęt × strefa startowa, ${fmtInt(Z4S.total)} sesji: słaby ${fmtInt(Z4S.rows[0])}, średni ${fmtInt(Z4S.rows[1])}, mocny ${fmtInt(Z4S.rows[Z4_ROW])} sesji; na Tarasie startowało ${fmtInt(Z4S.cols[Z4_COL])} z ${fmtInt(Z4S.total)} sesji. **Ile startów na Tarasie oczekujemy u mocnego sprzętu, gdyby strefa startu nie zależała od sprzętu?**`,
  input: { type: 'number', min: 0, max: Z4S.rows[Z4_ROW], step: 0.1 },
  hints: ['Jaką część wszystkich startów stanowi Taras?', `Taras to ${fmtInt(Z4S.cols[Z4_COL])} / ${fmtInt(Z4S.total)} = ${fmtNum(Z4_SHARE)} wszystkich startów.`, `${fmtNum(Z4_SHARE)} × ${fmtInt(Z4S.rows[Z4_ROW])} = ${fmtNum(PC.exp)}`],
  explanation: `Oczekiwane = suma wiersza × suma kolumny / całość = ${fmtInt(Z4S.rows[Z4_ROW])} × ${fmtInt(Z4S.cols[Z4_COL])} / ${fmtInt(Z4S.total)} = ${fmtNum(PC.exp)}.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const hit = Math.abs(a - PC.exp) <= 0.5;
    const named = MISTAKES4.findIndex((m) => Math.abs(a - m) <= 0.5);
    const verdict = hit ? 'trafione' : named < 0 && Math.abs(a - PC.exp) <= 3 ? 'blisko' : 'daleko';
    let comment = `Taras to ${fmtNum(Z4_SHARE)} wszystkich startów, więc bez związku także ${fmtNum(Z4_SHARE)} startów mocnego sprzętu. W tych danych zaobserwowano ${fmtInt(PC.obs)} (wkład do chi-kwadrat ${fmtNum(PC.contrib, 2)}).`;
    if (named === 0) comment = 'To podział wszystkich sesji po równo na dziewięć komórek. Wiersze i kolumny mają różne sumy, więc oczekiwane też się różnią.';
    else if (named === 1) comment = 'To podział sesji mocnego sprzętu po równo na trzy strefy. Strefy nie są jednakowo popularne: liczy się udział Tarasu w całej tabeli.';
    else if (named === 2) comment = 'To podział startów na Tarasie po równo na trzy klasy sprzętu. Mocny sprzęt ma mniej sesji niż pozostałe, więc dostaje mniejszą część.';
    return { truthText: `${fmtNum(PC.exp)} startów`, verdict, comment };
  },
  demo: {
    params: [],
    init: () => ({ table: Z4_TABLE.map((r) => [...r]) }),
    view: (s: { table: number[][] }) => ({
      camera: FLAT_CAM,
      actors: shareBars(s.table, { x0: -9.6, x1: -2.2, y0: -4.8, y1: 4.8 }, Z4_ZONES),
      overlays: [tableOverlay(s.table, Z4_ZONES)],
      caption: 'Sprzęt × strefa startowa: zaobserwowane, w nawiasie oczekiwane.',
    }),
  },
  samples: { correct: PC.exp, wrong: MISTAKES4[0] },
};

const LS = sumsOf(TABLE);

// ───────────────────────────── dobierz metodę ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.D8-z5',
  title: 'Który test do tabeli?',
  prompt: 'Dla każdej sytuacji wybierz test.',
  options: [
    { id: 'chi', label: 'test chi-kwadrat niezależności' },
    { id: 'fisher', label: 'test dokładny Fishera (zob. 8.B12)' },
    { id: 'trend', label: 'test trendu Cochrana–Armitage’a (zob. 8.D9)' },
    { id: 'mcnemar', label: 'test McNemara (zob. 8.C5)' },
  ],
  scenarios: [
    { id: 'a', text: `Sprzęt (${fmtInt(ROW_NAMES.length)} klasy) × rodzaj awarii (${fmtInt(COL_NAMES.length)}), ${fmtInt(LS.total)} sesji, każda innego gracza.`, correct: 'chi', why: 'Dwie cechy bez kolejności, duże liczebności, niezależne sesje — klasyczna tabela dowolna.' },
    { id: 'b', text: `Build A / B × awaria tak / nie, po ${fmtInt(SMALL_GROUP)} sesji w grupie.`, correct: 'fisher', why: `Przy kilku awariach oczekiwane spadają poniżej ${fmtInt(MIN_EXPECTED)} i krzywa chi-kwadrat zawodzi; Fisher liczy dokładnie.` },
    { id: 'c', text: 'Poziom grafiki niski / średni / wysoki / ultra × awaria tak / nie; pytanie: czy odsetek awarii rośnie z poziomem?', correct: 'trend', why: 'Poziomy mają kolejność, a pytanie dotyczy kierunku. Test chi-kwadrat niezależności nie widzi kolejności i traci moc.' },
    { id: 'd', text: 'Ci sami gracze: awaria tak / nie w tygodniu przed i po buildzie.', correct: 'mcnemar', why: 'Każdy gracz występuje dwa razy, więc sesje nie są niezależne; liczą się tylko gracze, którym się zmieniło.' },
  ],
  hints: ['Czy te same jednostki występują w tabeli więcej niż raz?', 'Czy kategorie mają kolejność, a pytanie dotyczy kierunku?', 'Czy liczebności oczekiwane są małe?'],
  explanation: 'Test chi-kwadrat niezależności pasuje do niezależnych jednostek, kategorii bez kolejności i dużych liczebności. Gdy któryś warunek pada, jest test dopasowany do sytuacji.',
  samples: { correct: { a: 'chi', b: 'fisher', c: 'trend', d: 'mcnemar' }, wrong: { a: 'chi', b: 'chi', c: 'chi', d: 'chi' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predict, method];
export const TASK_ORDER = ['8.D8-z1', '8.D8-z2', '8.D8-z3', '8.D8-z4', '8.D8-z5'];
