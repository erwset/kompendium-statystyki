/**
 * Lekcja 8.A4 — zadania: trzy stałe (fabryki szablonu karty) + predykcja w formie wyboru.
 * Liczby z danych zadań liczone tutaj z tych samych funkcji co w karcie (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { Env, PredictTask, Task } from '../../engine/types';
import { ranks } from '../../stats/describe';
import { oneSampleTTest, wilcoxonSignedRank } from '../../stats/htest';
import {
  ALPHA,
  REFERENCE_MS,
  OUTLIER_BIG_MS,
  STREAM_TAIL,
  TAIL_MEDIAN_S,
  TAIL_N,
  TAIL_SIGMAS,
  TAIL_THRESHOLD,
  TAIL_WORLDS,
  byRank,
  lessonData,
  rankRows,
  rankSums,
  sampleSd,
  sessionMs,
  tailRates,
  withOutlier,
  type TailRates,
} from './model';
import { topBand } from './scene';

const listDev = (xs: readonly number[]): string => xs.map((x) => fmtSigned(x, 1)).join('; ');
const round1 = (x: number): number => Math.round(x * 10) / 10;

// ───────────────────────────── stałe 1: policz sumę rang ręcznie ─────────────────────────────

const E1 = [1.1, -0.4, 2.3, 0.8, -1.5, 1.9];
const e1 = wilcoxonSignedRank(E1, 0, { method: 'exact' });
const e1Sums = rankSums(E1);
const e1Rows = byRank(rankRows(E1));
const e1Neg = e1Rows.filter((r) => r.dev < 0);
const e1RawRanks = ranks(E1);
const e1RawNeg = E1.reduce((a, v, i) => a + (v < 0 ? e1RawRanks[i] : 0), 0);
const e1OrderNeg = E1.reduce((a, v, i) => a + (v < 0 ? i + 1 : 0), 0);
const e1NegDist = round1(e1Neg.reduce((a, r) => a + r.dist, 0));

const byHand = byHandTask({
  id: '8.A4-z1',
  title: 'Suma rang ujemnych ręcznie',
  prompt: `${fmtCount(E1.length, 'sesja', 'sesje', 'sesji')} po poprawce, odchylenia od normy: ${listDev(E1)} ms. Ile wynosi suma rang ujemnych?`,
  result: e1,
  answer: e1Sums.wMinus,
  digits: 0,
  tolerance: 0,
  solution: [
    `Odległości od normy od najmniejszej: ${e1Rows.map((r) => `${fmtFixed(r.dist, 1)} (ranga ${fmtNum(r.rank, 0)}${r.dev < 0 ? ', minus' : ''})`).join('; ')}.`,
    `Rangi z minusem: ${e1Neg.map((r) => fmtNum(r.rank, 0)).join(' i ')}.`,
    `suma rang ujemnych = ${e1Neg.map((r) => fmtNum(r.rank, 0)).join(' + ')} = ${fmtNum(e1Sums.wMinus, 0)}`,
  ],
  mistakes: [
    { value: e1Sums.wPlus, message: 'To suma rang dodatnich. Pytanie dotyczy rang z minusem.' },
    { value: e1NegDist, message: 'To suma samych odchyleń z minusem, bez rang. Test liczy miejsca w szeregu odległości, nie same wielkości.' },
    { value: e1RawNeg, message: 'Rangi nadano samym wartościom ze znakiem. Rangujemy odległości od normy, bez znaku; dopiero potem wraca znak.' },
    { value: e1OrderNeg, message: 'Rangi nadano w kolejności zapisu. Ranga to miejsce w szeregu od najmniejszej odległości, nie numer sesji.' },
  ],
  hints: [
    'Ustaw odległości od normy od najmniejszej do największej, nie patrząc na znak.',
    `Odległość ${fmtFixed(e1Neg[0].dist, 1)} jest najbliżej normy, więc dostaje rangę 1. Ustal, na którym miejscu stoi druga odległość z minusem.`,
    `suma rang ujemnych = ${e1Neg.map((r) => fmtNum(r.rank, 0)).join(' + ')} = ${fmtNum(e1Sums.wMinus, 0)}`,
  ],
  explanation: `Rangi z plusem dają ${fmtNum(e1Sums.wPlus, 0)} (razem ${fmtNum(e1Sums.total, 0)}). Przy ${fmtInt(E1.length)} sesjach wszystkich układów znaków jest ${fmtInt(2 ** E1.length)}, a wartość p wychodzi ${fmtP(e1.pValue)}: z tych sesji nie ma wniosku.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_SESSIONS = 12;
const E_ZEROS = 2;

const findError = findErrorTask({
  id: '8.A4-z2',
  context: 'Notatka analityka po aktualizacji sterownika w Holu (czas klatki sesji).',
  segments: [
    { text: `Odchylenia ${fmtInt(E_SESSIONS)} sesji zamieniłem na rangi odległości od normy.`, isError: false, why: 'Dobrze: test Wilcoxona liczy na rangach odległości, a znak wraca dopiero przy sumowaniu.' },
    {
      text: 'Dwie sesje dokładnie równe normie dostały rangi 1 i 2 z minusem.',
      isError: true,
      why: `Odchylenia równe zero usuwamy przed rangowaniem: nie mają znaku. Rangi dostaje ${fmtInt(E_SESSIONS - E_ZEROS)} pozostałych sesji.`,
    },
    { text: 'Odchylenia mają długi ogon w prawo, ale Wilcoxon jest nieparametryczny, więc testuje medianę.', isError: true, why: 'Test pyta o medianę tylko przy symetrycznych odchyleniach. Przy długim ogonie w prawo pyta o pseudomedianę, która leży nad medianą.' },
    { text: 'Jako wielkość efektu podaję pseudomedianę.', isError: false, why: 'Dobrze: pseudomediana wynika z tej samej logiki co test i jest odporna na skrajne sesje.' },
  ],
  correctReasoning: `Zera usuwamy przed rangowaniem (rangi dostaje ${fmtInt(E_SESSIONS - E_ZEROS)} sesji), a przy długim ogonie w prawo test dotyczy pseudomediany, nie mediany; reszta notatki jest poprawna.`,
  hints: [
    'Co robi test z odchyleniami równymi dokładnie zero?',
    'Jakie założenie zostaje przy rangach, choć test jest nieparametryczny?',
    'Błędne są zdania o sesjach równych normie i o długim ogonie.',
  ],
  explanation: 'Dwa typowe skróty: rangowanie zer (jakby miały znak) i wiara, że „nieparametryczny” znaczy „bez założeń”. Zostaje założenie o symetrii.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const tailMemo = new Map<number, TailRates>();
function tailFor(env: Env): TailRates {
  let w = tailMemo.get(env.seed);
  if (!w) {
    w = tailRates(env.rng(STREAM_TAIL), TAIL_N, TAIL_SIGMAS, TAIL_WORLDS);
    tailMemo.set(env.seed, w);
  }
  return w;
}

const EXPECTED_SIGMA = 0.5;
const sigmaIdx = TAIL_SIGMAS.indexOf(EXPECTED_SIGMA as (typeof TAIL_SIGMAS)[number]);

const breakAssumption = breakAssumptionTask({
  id: '8.A4-z3',
  prompt: `${fmtInt(TAIL_N)} sesji ładowania: czasy są log-normalne (logarytm czasu ma rozkład dzwonowy), a ich mediana wynosi dokładnie normę ${fmtNum(TAIL_MEDIAN_S, 1)} s, więc efektu nie ma. Test Wilcoxona liczymy na surowych czasach. Znajdź **najmniejszy** rozrzut logarytmu czasu, przy którym test alarmuje w ponad ${fmtPct(TAIL_THRESHOLD)} światów bez efektu.`,
  param: { id: 'sigma', label: 'rozrzut logarytmu czasu', values: [...TAIL_SIGMAS], format: (v) => fmtNum(v, 1) },
  rates: (env) => tailFor(env).raw,
  threshold: TAIL_THRESHOLD,
  pick: 'smallest',
  expected: EXPECTED_SIGMA,
  worlds: TAIL_WORLDS,
  rateName: 'fałszywe alarmy Wilcoxona',
  readouts: (_value, env) => [{ label: 'po zlogarytmowaniu czasów (te same światy)', text: fmtPct(tailFor(env).log, 1), value: tailFor(env).log }],
  hints: [
    'Przy rozrzucie bliskim zera rozkład czasów jest prawie symetryczny.',
    'Długi ogon w prawo przesuwa pseudomedianę nad medianę: test widzi przesunięcie, którego nie ma.',
    `Przejście przez próg leży między ${fmtNum(TAIL_SIGMAS[sigmaIdx - 1], 1)} a ${fmtNum(TAIL_SIGMAS[sigmaIdx], 1)}.`,
  ],
  explanation: `Im większy rozrzut logarytmu, tym dłuższy ogon w prawo i tym wyżej leży pseudomediana nad medianą, więc test „widzi” przesunięcie, którego nie ma. Po zlogarytmowaniu czasów odsetek wraca do ok. ${fmtPct(ALPHA)} przy każdym rozrzucie (zob. odczyt „po zlogarytmowaniu”).`,
});

// ───────────────────────────── predykcja (wybór): jedna sesja zamieniona na 90 ms ─────────────────────────────

const base = lessonData().deviations;
const maxDev = Math.max(...base);
const bigDevs = withOutlier(base, OUTLIER_BIG_MS);
const w0 = wilcoxonSignedRank(base, 0);
const w1 = wilcoxonSignedRank(bigDevs, 0);
const t0 = oneSampleTTest(base, 0);
const t1 = oneSampleTTest(bigDevs, 0);
const BIG_SESSION = sessionMs(OUTLIER_BIG_MS);

const predictBig: PredictTask = {
  kind: 'predykcja',
  id: '8.A4-z4',
  title: 'Najdalsza sesja jeszcze dalej',
  prompt: `Sesję ${fmtNum(sessionMs(maxDev), 1)} ms zastępujemy sesją ${fmtNum(BIG_SESSION, 1)} ms (odchylenie od normy ${fmtInt(OUTLIER_BIG_MS)} ms zamiast ${fmtFixed(maxDev, 1)} ms). Reszta danych bez zmian. Co stanie się z wartościami p testu Wilcoxona i testu t?`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'Wartość p Wilcoxona bez zmian, wartość p testu t rośnie' },
      { id: 'b', text: 'Obie wartości p spadną, bo efekt jest większy' },
      { id: 'c', text: 'Wartość p Wilcoxona spadnie, wartość p testu t bez zmian' },
      { id: 'd', text: 'Obie wartości p zostaną bez zmian' },
    ],
  },
  hints: [
    'Zastanów się, co test Wilcoxona robi z wielkością odchylenia.',
    'Sesja, która była najdalej od normy, jest nią nadal. Co to znaczy dla jej rangi? A co dla odchylenia z próby, które stoi w mianowniku testu t?',
    `Ranga najdalszej sesji nadal wynosi ${fmtNum(Math.max(...rankRows(bigDevs).map((r) => r.rank)), 0)}, więc suma rang się nie zmienia. W teście t odchylenie z próby rośnie z ${fmtFixed(sampleSd(base), 2)} do ${fmtFixed(sampleSd(bigDevs), 2)} ms, szybciej niż średnia.`,
  ],
  explanation: `Wilcoxon: p = ${fmtP(w0.pValue)} przed i ${fmtP(w1.pValue)} po zamianie, bo ranga najdalszej sesji się nie zmienia. Test t: p = ${fmtP(t0.pValue)} przed i ${fmtP(t1.pValue)} po zamianie, bo odchylenie z próby rośnie szybciej niż średnia.`,
  reveal: (answer) => {
    const a = String(answer);
    const truthText = `Wilcoxon: ${fmtP(w0.pValue)} → ${fmtP(w1.pValue)}; test t: ${fmtP(t0.pValue)} → ${fmtP(t1.pValue)}`;
    const comments: Record<string, string> = {
      a: 'Rangi nie widzą wielkości: najdalsza sesja ma rangę ostatnią w obu wersjach. Test t dzieli przez odchylenie, które urosło szybciej niż średnia, więc jego p rośnie.',
      b: 'Odchylenie od normy urosło, ale ranga najdalszej sesji nie. Test t ma w mianowniku odchylenie z próby, które rośnie szybciej niż średnia, więc jego p rośnie, nie spada.',
      c: 'Role są odwrócone: to Wilcoxon nie widzi wielkości, a test t liczy z wartości i dlatego się zmienia.',
      d: 'Test t liczy z wartości, więc zmiana jednej wartości go rusza. Bez zmian zostaje tylko Wilcoxon.',
    };
    return { truthText, verdict: a === 'a' ? 'trafione' : 'daleko', comment: comments[a] ?? comments.a };
  },
  demo: {
    params: [],
    init: () => ({ devs: base }),
    view: (s: { devs: number[] }) => ({
      camera: flatCamera(22, 12, [0, 0.5, 0]),
      actors: topBand(s.devs, `norma ${fmtNum(REFERENCE_MS, 1)} ms`, { marks: false, band: { x0: -10, x1: 10, y0: -1.6, y1: 6.2 }, id: 'z4' }),
      caption: `Sesje przed zamianą: największe odchylenie ${fmtFixed(maxDev, 1)} ms.`,
    }),
  },
  samples: { correct: 'a', wrong: 'c' },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictBig];
export const TASK_ORDER = ['8.A4-z1', '8.A4-z2', '8.A4-z3', '8.A4-z4'];
