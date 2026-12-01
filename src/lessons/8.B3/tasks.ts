/**
 * Lekcja 8.B3 — zadania: trzy stałe (fabryki szablonu karty) + predykcja i wybór.
 * Liczby z danych zadań liczone tutaj z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, tCritical, type FixedTasks } from '../../engine/testCard';
import { normalQuantile } from '../../stats/dist';
import type { ChoiceTask, Env, PredictTask, Task } from '../../engine/types';
import { welchTTest } from '../../stats/htest';
import { ALPHA, MEAN_AFTER, MEAN_BEFORE, N_AFTER, N_BEFORE, SD_AFTER, SD_BEFORE, STREAM_TAIL, TAIL_AFTER_VALUES, TAIL_BEFORE, TAIL_THRESHOLD, TAIL_WORLDS, tailWorlds, type TailWorlds } from './model';
import { triangle } from './scene';

const list = (xs: number[]): string => xs.map((x) => fmtNum(x, 1)).join('; ');
const meanVar = (xs: number[]): [number, number, number] => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const ss = xs.reduce((a, b) => a + (b - m) ** 2, 0);
  return [m, ss / (xs.length - 1), ss / xs.length];
};

// ───────────────────────────── stałe 1: policz t ręcznie ─────────────────────────────

const T1_BEFORE = [21.0, 23.5, 19.0, 24.5, 22.0];
const T1_AFTER = [18.5, 20.0, 17.0, 21.5, 18.0];
const t1 = welchTTest(T1_BEFORE, T1_AFTER);
const [t1mA, t1vA, t1pA] = meanVar(T1_BEFORE);
const [t1mB, t1vB, t1pB] = meanVar(T1_AFTER);
const t1n = T1_BEFORE.length;
const t1diff = t1mB - t1mA;
const t1se = Math.sqrt(t1vA / t1n + t1vB / t1n);

const byHand = byHandTask({
  id: '8.B3-z1',
  prompt: `Przed: ${list(T1_BEFORE)} ms. Po: ${list(T1_AFTER)} ms. Ile wynosi t Welcha (po − przed)?`,
  result: t1,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `Średnie: przed ${fmtNum(t1mA, 1)}, po ${fmtNum(t1mB, 1)}; różnica ${fmtNum(t1diff, 1)}.`,
    `Wariancje (dzielone przez liczbę sesji − 1): ${fmtFixed(t1vA, 3)} i ${fmtFixed(t1vB, 3)}.`,
    `Błąd standardowy różnicy = pierwiastek z (${fmtFixed(t1vA, 3)} / ${fmtInt(t1n)} + ${fmtFixed(t1vB, 3)} / ${fmtInt(t1n)}) = pierwiastek z ${fmtFixed(t1vA / t1n + t1vB / t1n, 2)} = ${fmtFixed(t1se, 3)}.`,
    `t = ${fmtNum(t1diff, 1)} / ${fmtFixed(t1se, 3)} = ${fmtFixed(t1diff / t1se, 2)}.`,
  ],
  mistakes: [
    { value: t1diff / Math.sqrt(t1vA + t1vB), message: 'Wariancje trzeba najpierw podzielić przez liczbę sesji w grupie — szum średniej jest mniejszy niż rozrzut sesji.' },
    { value: t1diff / Math.sqrt(t1pA / t1n + t1pB / t1n), message: 'Wariancję z próby liczymy, dzieląc przez (liczba sesji − 1), a nie przez liczbę sesji.' },
    { value: t1diff / Math.sqrt(t1vA / t1n), message: 'To szum jednej średniej („przed”). Różnica ma dwa źródła szumu — dodaj wariancje obu grup.' },
  ],
  hints: [
    'Policz obie wariancje, dzieląc przez (liczba sesji − 1).',
    `Każdą wariancję podziel przez ${fmtInt(t1n)} i dodaj; z sumy weź pierwiastek.`,
    `Różnica średnich ${fmtNum(t1diff, 1)} podzielona przez pierwiastek z ${fmtFixed(t1vA / t1n + t1vB / t1n, 2)}.`,
  ],
  explanation: `Stopnie swobody Welcha wychodzą ${fmtNum(t1.df ?? NaN, 1)}, granica ${fmtPct(ALPHA)} to ok. ${fmtFixed(tCritical(t1.df ?? NaN), 2)}, p = ${fmtFixed(t1.pValue, 3)}. Przy tak małych grupach rozkład t wyraźnie różni się od dzwonu (z dzwonu granica byłaby ${fmtFixed(normalQuantile(0.975), 2)}).`,
});



// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_N = 60;
const E_SD_A = 3.0;
const E_SD_B = 5.0;
const eVa = E_SD_A ** 2 / E_N;
const eVb = E_SD_B ** 2 / E_N;
const eDf = (eVa + eVb) ** 2 / (eVa ** 2 / (E_N - 1) + eVb ** 2 / (E_N - 1));

const findError = findErrorTask({
  id: '8.B3-z3',
  context: 'Notatka analityka po porównaniu dwóch buildów w Holu (czas klatki sesji).',
  segments: [
    { text: `Przed ${fmtInt(E_N)} sesji (odchylenie ${fmtNum(E_SD_A, 1)}), po ${fmtInt(E_N)} (odchylenie ${fmtNum(E_SD_B, 1)}); test Welcha, bo rozrzuty różne.`, isError: false, why: 'Dobrze: przy różnych rozrzutach Welch jest właściwym wyborem (a i tak jest dobrym domyślnym).' },
    {
      text: `Błąd standardowy różnicy = ${fmtNum(E_SD_A, 1)} / pierwiastek z ${fmtInt(E_N)} + ${fmtNum(E_SD_B, 1)} / pierwiastek z ${fmtInt(E_N)} = ${fmtFixed(E_SD_A / Math.sqrt(E_N) + E_SD_B / Math.sqrt(E_N), 2)}.`,
      isError: true,
      why: `Dodaje się wariancje, nie szumy: pierwiastek z (${fmtNum(E_SD_A ** 2)} / ${fmtInt(E_N)} + ${fmtNum(E_SD_B ** 2)} / ${fmtInt(E_N)}) = ${fmtFixed(Math.sqrt(eVa + eVb), 2)}.`,
    },
    { text: `Stopnie swobody = ${fmtInt(E_N)} + ${fmtInt(E_N)} − 2 = ${fmtInt(2 * E_N - 2)}.`, isError: true, why: `To stopnie testu Studenta (8.B4). Welch liczy je z wariancji i liczebności: ok. ${fmtInt(eDf)}.` },
    { text: 'Obok wartości p podaję różnicę z przedziałem i d Cohena.', isError: false, why: 'Dobrze: p nie mówi, jak duża jest zmiana.' },
  ],
  correctReasoning: `Błąd standardowy różnicy = pierwiastek z (${fmtNum(E_SD_A ** 2)} / ${fmtInt(E_N)} + ${fmtNum(E_SD_B ** 2)} / ${fmtInt(E_N)}) = ${fmtFixed(Math.sqrt(eVa + eVb), 2)}; stopnie swobody Welcha ok. ${fmtInt(eDf)}; reszta notatki jest poprawna.`,
  hints: ['Co się dodaje pod pierwiastkiem: odchylenia czy wariancje?', 'Który test ma stopnie swobody „suma liczebności − 2”?', 'Błędne są zdania o błędzie standardowym i o stopniach swobody.'],
  explanation: 'Dwa typowe skróty: dodawanie szumów zamiast wariancji (zawyża szum) i stopnie Studenta zamiast Welcha.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const tailMemo = new Map<number, TailWorlds>();
function tailFor(env: Env): TailWorlds {
  let w = tailMemo.get(env.seed);
  if (!w) {
    w = tailWorlds(env.rng(STREAM_TAIL), TAIL_WORLDS);
    tailMemo.set(env.seed, w);
  }
  return w;
}

const sessionsPo = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

const breakAssumption = breakAssumptionTask({
  id: '8.B3-z4',
  prompt: `Długość sesji ma długi ogon (log-normalna), efektu nie ma, przed jest ${fmtInt(TAIL_BEFORE)} sesji. Znajdź **największą** liczebność grupy „po”, przy której Welch wciąż alarmuje w ponad ${fmtPct(TAIL_THRESHOLD)} światów.`,
  param: { id: 'nPo', label: 'sesji po', values: TAIL_AFTER_VALUES, format: sessionsPo },
  rates: (env) => tailFor(env).alarm,
  threshold: TAIL_THRESHOLD,
  pick: 'largest',
  expected: 10,
  worlds: TAIL_WORLDS,
  rateName: 'fałszywe alarmy',
  readouts: (value, env) => {
    const w = tailFor(env);
    const k = TAIL_AFTER_VALUES.indexOf(value);
    return [{ label: 'w tym alarmy „po krótsze”', text: fmtPct(w.low[k], 1), value: w.low[k] }];
  },
  hints: [
    `Przy ${fmtInt(TAIL_BEFORE)} + ${fmtInt(TAIL_BEFORE)} sesjach odsetek jest bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Im mniejsza grupa z długim ogonem, tym gorzej: jej średnia rzadko łapie długie sesje.',
    `Przejście przez próg leży między ${fmtInt(TAIL_AFTER_VALUES[2])} a ${fmtInt(TAIL_AFTER_VALUES[3])} sesjami.`,
  ],
  explanation:
    'Mała grupa z długim ogonem zwykle nie ma żadnej bardzo długiej sesji — jej średnia i rozrzut wychodzą za małe, więc t ucieka w jedną stronę. Prawie wszystkie alarmy to „po krótsze”. Przy kilkudziesięciu sesjach w obu grupach problem znika.',
});

// ───────────────────────────── predykcja: rozrzut się nie zmienia ─────────────────────────────

const P_DIFF = MEAN_AFTER - MEAN_BEFORE;
const pSe = Math.sqrt(SD_BEFORE ** 2 / N_BEFORE + SD_BEFORE ** 2 / N_AFTER);
const pTruth = P_DIFF / pSe;
const pOld = P_DIFF / Math.sqrt(SD_BEFORE ** 2 / N_BEFORE + SD_AFTER ** 2 / N_AFTER);

const predictSpread: PredictTask = {
  kind: 'predykcja',
  id: '8.B3-z2',
  title: 'Rozrzut po buildzie się nie zmienia',
  prompt: `Gdyby rozrzut po buildzie został taki jak przed (${fmtNum(SD_BEFORE, 1)} ms zamiast ${fmtNum(SD_AFTER, 1)} ms), a różnica nadal wynosiła ${fmtNum(P_DIFF, 1)} ms, ile wyniosłoby t?`,
  input: { type: 'number', min: -10, max: 10, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: ['Zmienia się tylko jeden składnik pod pierwiastkiem: szum średniej „po”.', 'Nowy składnik „po” jest taki sam jak „przed”.', `Różnica ${fmtNum(P_DIFF, 1)} podzielona przez pierwiastek z dwóch jednakowych składników.`],
  explanation: `Szum różnicy = pierwiastek z (${fmtFixed(SD_BEFORE ** 2 / N_BEFORE, 3)} + ${fmtFixed(SD_BEFORE ** 2 / N_AFTER, 3)}) = ${fmtFixed(pSe, 4)}; t = ${fmtNum(P_DIFF, 1)} / ${fmtFixed(pSe, 4)} = ${fmtFixed(pTruth, 2)}. Mniejszy rozrzut to mniejszy szum, więc ten sam sygnał daje większe t.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const off = Math.abs(Math.abs(a) - Math.abs(pTruth));
    const verdict = off <= 0.1 ? 'trafione' : off <= 0.3 ? 'blisko' : 'daleko';
    const comment =
      Math.abs(Math.abs(a) - Math.abs(pOld)) <= 0.05
        ? `To t z obecnym rozrzutem (${fmtFixed(pOld, 2)}). Rozrzut wchodzi do szumu: mniejszy rozrzut „po” skraca drugi odcinek trójkąta, więc t rośnie.`
        : `Krótszy odcinek szumu „po” skraca przeciwprostokątną do ${fmtFixed(pSe, 4)} — ten sam sygnał mieści więcej szumów.`;
    return { truthText: fmtFixed(pTruth, 2), verdict, comment };
  },
  demo: {
    params: [],
    init: () => ({ se1: SD_BEFORE / Math.sqrt(N_BEFORE), se2: SD_BEFORE / Math.sqrt(N_AFTER), signal: P_DIFF }),
    view: (s: { se1: number; se2: number; signal: number }) => ({
      camera: flatCamera(20, 7, [0, 0, 0]),
      actors: triangle(s, { fold: 1, hyp: 1, signal: 1, count: 1, seDigits: 4, band: { x0: -9.6, x1: 9.6, y0: -2.6, y1: 2.6 } }),
      caption: 'Trójkąt szumów, gdy rozrzut „po” spada do rozrzutu „przed”: krótszy odcinek pomarańczowy.',
    }),
  },
  samples: { correct: Math.round(pTruth * 100) / 100, wrong: Math.round(pOld * 100) / 100 },
};

// ───────────────────────────── wybór ─────────────────────────────

const vBefore = SD_BEFORE ** 2 / N_BEFORE;
const vAfter = SD_AFTER ** 2 / N_AFTER;

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.B3-z5',
  title: 'Co zmniejszy szum różnicy?',
  prompt: 'Co zmniejszy błąd standardowy różnicy w tym badaniu najbardziej (przy tej samej liczbie dodatkowych sesji)?',
  options: [
    { id: 'po', text: 'więcej sesji w grupie „po” (tej z większym rozrzutem)', correct: true, why: `Tak: składnik „po” (${fmtFixed(vAfter, 3)}) jest większy niż „przed” (${fmtFixed(vBefore, 3)}), więc dzielenie go przez większą liczbę sesji zbija sumę najmocniej.` },
    { id: 'przed', text: 'więcej sesji w grupie „przed”', correct: false, why: `Kusi, bo każda sesja pomaga. Ale składnik „przed” (${fmtFixed(vBefore, 3)}) i tak jest mniejszy — zysk będzie mniejszy.` },
    { id: 'klatki', text: 'liczenie po klatkach zamiast po sesjach', correct: false, why: 'Kusi, bo błąd spada. Ale fałszywie: klatki jednej sesji nie są niezależne (pseudoreplikacja), więc taki błąd standardowy kłamie.' },
    { id: 'student', text: 'użycie testu Studenta', correct: false, why: `Kusi, bo to inny test. Ale przy równych grupach (${fmtInt(N_BEFORE)} + ${fmtInt(N_AFTER)}) Student liczy dokładnie ten sam błąd standardowy różnicy co Welch (${fmtFixed(Math.sqrt(vBefore + vAfter), 3)} ms); różnią się tylko stopnie swobody (zob. 8.B4). Zmiana testu nie dokłada danych, więc szumu nie zmniejszy.` },
  ],
  hints: ['Który składnik pod pierwiastkiem jest większy?', 'Dodatkowe sesje dzielą składnik swojej grupy.', 'Zbij większy składnik — ten z grupy o większym rozrzucie.'],
  explanation: 'Szum różnicy to pierwiastek z sumy dwóch składników „wariancja / liczba sesji”. Najwięcej daje zmniejszenie większego z nich.',
  samples: { correct: ['po'], wrong: ['przed'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictSpread, choice];
export const TASK_ORDER = ['8.B3-z1', '8.B3-z2', '8.B3-z3', '8.B3-z4', '8.B3-z5'];
