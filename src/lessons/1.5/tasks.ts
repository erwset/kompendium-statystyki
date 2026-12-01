/**
 * Lekcja 1.5 — zadania: predykcja (dzielenie przez 10 przy 10 sesjach), liczbowe (wariancja przez n − 1
 * z pięciu sesji), manipulacja (najmniejsza liczba sesji z zaniżeniem ≤ 5%), wybór (12 serwerów — opis
 * czy szacowanie).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, ManipulationTask, NumericTask, PredictTask, Readout, SceneSpec } from '../../engine/types';
import { N_BASE, N_MAX, N_MIN, T1_N, T2, T3_LIMIT, T4_N, TRIALS, TRUE_VAR, factor, shownMean } from './model';
import { L_SMALL, fx, histActors, ms2, pctAuto, sesjach, sesji, topActors } from './scene';
import { experimentHist, experimentState, type SbState } from './sandbox';

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function experimentScene(s: SbState): SceneSpec {
  return {
    camera: L_SMALL.cam,
    actors: [
      ...topActors(L_SMALL, { cloud: { xs: s.cloud, jitter: s.jitter }, cloudOpacity: 0.5, sample: s.last, squares: false, sampleTitle: 'średnia ostatniej próby' }),
      ...histActors(L_SMALL, experimentHist(s)),
    ],
    caption: `${fmtInt(TRIALS)} prób po ${sesji(s.n)}. Pomarańczowe: wariancja dzielona przez liczbę, niebieskie: przez liczbę − 1.`,
  };
}

const simReadouts = (s: SbState): Readout[] => {
  const m = shownMean(s.orange);
  return [
    { label: 'średni wynik przez liczbę (ms²)', text: fmtFixed(m, 2), value: m, tag: 'przez-n', strong: true },
    { label: 'iloraz z symulacji: średni wynik / prawda', text: fmtFixed(m / TRUE_VAR, 3), value: m / TRUE_VAR },
  ];
};

// ───────────────────────────── 1. predykcja ─────────────────────────────

const T1_TRUE = TRUE_VAR * factor(T1_N);
const T1_UP = TRUE_VAR * (T1_N + 1) / T1_N;
const T1_HALF = TRUE_VAR / 2;

const t1Demo: Demo<SbState> = {
  params: [],
  init: (env) => experimentState(env, T1_N, TRIALS, 'bell', false),
  view: experimentScene,
  readouts: simReadouts,
  formulas: () => [
    {
      result: { label: 'średni wynik przez liczbę, bez losowania (ms²)', value: T1_TRUE, text: fx(T1_TRUE), tag: 'przez-n' },
      expr: [{ label: 'prawdziwa wariancja', value: TRUE_VAR, text: fx(TRUE_VAR) }, '×', '(', { label: 'liczba sesji', value: T1_N, text: fmtInt(T1_N) }, '−', '1', ')', '/', { label: 'liczba sesji', value: T1_N, text: fmtInt(T1_N) }],
    },
  ],
};

const T1_OPTS: Array<{ id: string; text: string }> = [
  { id: 'mniej', text: `za mało, średnio ${fx(T1_TRUE)}` },
  { id: 'trafnie', text: 'trafnie' },
  { id: 'wiecej', text: `za dużo, średnio ${fx(T1_UP)}` },
  { id: 'polowa', text: `za mało, średnio ${fx(T1_HALF)}` },
];

const task1: PredictTask = {
  kind: 'predykcja',
  id: '1.5-z1',
  title: 'Dziesięć sesji na próbę',
  prompt: `Każda próba ma ${sesji(T1_N)}, a wariancję dzielimy przez ${fmtInt(T1_N)}. Prawdziwa wariancja to ${ms2(TRUE_VAR)}.\n\n**W którą stronę i o ile średnio myli się ten wynik?**`,
  input: { type: 'choice', options: T1_OPTS },
  hints: [
    'Od której średniej liczymy odchylenia: prawdziwej czy z próby? Od której wychodzą mniejsze kwadraty?',
    'Dzielenie przez liczbę daje średnio prawdziwą wariancję razy pewien ułamek, który zależy tylko od liczby sesji.',
    `Średnio = prawdziwa wariancja × (liczba − 1) / liczba = ${fx(TRUE_VAR)} × (${fmtInt(T1_N)} − 1) / ${fmtInt(T1_N)} = ${fx(T1_TRUE)} ms².`,
  ],
  explanation: `Za mało, średnio ${ms2(T1_TRUE)}: ${fx(TRUE_VAR)} × (${fmtInt(T1_N)} − 1) / ${fmtInt(T1_N)}. Odchylenia liczone od średniej z próby są systematycznie mniejsze niż od prawdziwej średniej, bo średnia z próby stoi w środku swoich sesji. Przy ${sesjach(T1_N)} zaniżenie to ${pctAuto(1 - factor(T1_N))}, mniej niż ${pctAuto(1 - factor(N_BASE))} przy ${sesjach(N_BASE)}.`,
  demo: t1Demo,
  reveal(answer, state) {
    const s = state as SbState;
    const m = shownMean(s.orange);
    const truthText = `za mało, średnio ${ms2(T1_TRUE)} (w symulacji ${fmtInt(TRIALS)} prób: ${fmtFixed(m, 2)})`;
    const a = String(answer);
    if (a === 'mniej') return { truthText, verdict: 'trafione', comment: `Tak: ${fx(TRUE_VAR)} × (${fmtInt(T1_N)} − 1) / ${fmtInt(T1_N)} = ${fx(T1_TRUE)}. Symulacja na scenie daje ${fmtFixed(m, 2)}: ${fmtFixed(m, 2) === fmtFixed(T1_TRUE, 2) ? 'tyle co rachunek, z dokładnością do szumu losowania' : 'różnica to szum losowania'}.` };
    if (a === 'trafnie')
      return { truthText, verdict: 'daleko', comment: 'Odchylenia liczone od średniej z próby są systematycznie mniejsze niż od prawdziwej średniej: średnia z próby stoi w środku swoich sesji. Dlatego błąd nie znika po uśrednieniu.' };
    if (a === 'polowa')
      return { truthText, verdict: 'blisko', comment: `Kierunek dobry, ale to za dużo. Połowę prawdy daje dzielenie przez liczbę przy ${sesjach(2)}; przy ${sesjach(T1_N)} brakuje tylko jednej części z ${fmtInt(T1_N)}.` };
    return { truthText, verdict: 'daleko', comment: 'Odwrotnie: kwadraty od średniej z próby są mniejsze, nie większe, niż od prawdziwej średniej.' };
  },
  samples: { correct: 'mniej', wrong: 'trafnie' },
};

// ───────────────────────────── 2. liczbowe ─────────────────────────────

const T2_ANS = T2.ss / (T2.n - 1);
const list2 = T2.values.map((v) => fmtInt(v)).join(', ');

const task2: NumericTask = {
  kind: 'liczbowe',
  id: '1.5-z2',
  title: 'Wariancja przez liczbę − 1',
  prompt: `Pięć sesji z Areny na słabym sprzęcie ma średni czas klatki ${list2} ms. Chcesz oszacować rozrzut wszystkich takich sesji.\n\n**Ile wynosi wariancja z próby dzielona przez liczbę − 1 (w ms²)?**`,
  hints: [
    'Najpierw średnia z próby, potem odchylenie każdej sesji od niej i kwadrat tego odchylenia.',
    `Średnia = ${fmtInt(T2.sum)} / ${fmtInt(T2.n)} = ${fx(T2.mean)}. Kwadraty odchyleń: ${T2.squares.map((v) => fx(v)).join(', ')}, suma ${fx(T2.ss)}.`,
    `Średnia = ${fmtInt(T2.sum)} / ${fmtInt(T2.n)} = ${fx(T2.mean)}. Odchylenia: ${T2.devs.map((v) => fx(v)).join(', ')}. Kwadraty: ${T2.squares.map((v) => fx(v)).join(' + ')} = ${fx(T2.ss)}. Wariancja = suma kwadratów / (liczba − 1) = ${fx(T2.ss)} / ${fmtInt(T2.n - 1)} = ${fx(T2_ANS)} ms².`,
  ],
  answer: T2_ANS,
  tolerance: 0.05,
  answerText: `${fmtNum(T2_ANS, 2)} ms²`,
  unit: 'ms²',
  mistakes: [
    { value: T2.ss / T2.n, message: 'To wariancja dzielona przez liczbę sesji. Pytanie dotyczy szacowania rozrzutu wszystkich sesji, więc dzielnik jest o jeden mniejszy.' },
    { value: Math.sqrt(T2_ANS), tolerance: 0.02, message: 'To pierwiastek, czyli odchylenie standardowe w ms. Pytanie jest o wariancję w ms², bez pierwiastka.' },
    { value: Math.sqrt(T2.ss / T2.n), tolerance: 0.02, message: 'To pierwiastek z wariancji dzielonej przez liczbę. Potrzebna jest wariancja (bez pierwiastka), dzielona przez liczbę − 1.' },
    { value: T2.ss, tolerance: 0.5, message: 'To sama suma kwadratów odchyleń. Brakuje dzielenia.' },
  ],
  solution: [
    `Średnia z próby = suma / liczba = ${fmtInt(T2.sum)} / ${fmtInt(T2.n)} = ${fx(T2.mean)} ms.`,
    `Kwadraty odchyleń od średniej: ${T2.squares.map((v) => fx(v)).join(' + ')} = ${fx(T2.ss)} ms².`,
    `Wariancja z próby = suma kwadratów / (liczba − 1) = ${fx(T2.ss)} / ${fmtInt(T2.n - 1)} = ${fx(T2_ANS)} ms².`,
  ],
  explanation: `Dzielimy przez ${fmtInt(T2.n - 1)}, bo z ${fmtInt(T2.n)} odchyleń tylko ${fmtInt(T2.n - 1)} są swobodne: sumują się do zera. Przez liczbę wyszłoby ${fx(T2.ss / T2.n)} ms²: zawsze o ${pctAuto(1 - factor(T2.n))} mniej niż przez liczbę − 1, a średnio o ${pctAuto(1 - factor(T2.n))} mniej niż prawda.`,
  samples: { correct: fmtNum(T2_ANS, 2), wrong: fmtNum(T2.ss / T2.n, 2) },
};

// ───────────────────────────── 3. manipulacja ─────────────────────────────

const LIMIT_PCT = Math.round(T3_LIMIT * 100);
/** Zaniżenie (1 / n) mieści się w limicie: 100 ≤ n × limit w procentach (na liczbach całkowitych). */
export const withinLimit = (n: number): boolean => 100 <= n * LIMIT_PCT;
export const SMALLEST_N = (() => {
  for (let n = N_MIN; n <= N_MAX; n++) if (withinLimit(n)) return n;
  return N_MAX;
})();

const t3Demo: Demo<SbState> = {
  params: [{ id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N_BASE, min: N_MIN, max: N_MAX, step: 1, format: (v) => sesji(v) }],
  init: (env) => experimentState(env, Math.round(Math.min(N_MAX, Math.max(N_MIN, num(env.params.n, N_BASE)))), TRIALS, 'bell', false),
  view: experimentScene,
  readouts: (s) => [{ label: 'rachunek: (liczba − 1) / liczba', text: fmtNum(factor(s.n), 3), value: factor(s.n), strong: true }, ...simReadouts(s)],
};

const task3: ManipulationTask = {
  kind: 'manipulacja',
  id: '1.5-z3',
  title: 'Kiedy poprawka jest drobiazgiem',
  prompt: `Ustaw suwak tak, żeby znaleźć **najmniejszą liczbę sesji w próbie**, przy której dzielenie przez liczbę zaniża wariancję średnio o co najwyżej ${fmtPct(T3_LIMIT)}.`,
  hints: [
    'Średni wynik przez liczbę to prawda × (liczba − 1) / liczba. Zaniżenie to brakująca część: 1 − (liczba − 1) / liczba.',
    `1 − (liczba − 1) / liczba = 1 / liczba. Szukasz najmniejszej liczby, dla której 1 / liczba nie przekracza ${fmtNum(T3_LIMIT, 2)}.`,
    `1 / liczba ≤ ${fmtNum(T3_LIMIT, 2)}, więc liczba ≥ 1 / ${fmtNum(T3_LIMIT, 2)} = ${fmtInt(1 / T3_LIMIT)}. Sprawdzenie: (${fmtInt(SMALLEST_N)} − 1) / ${fmtInt(SMALLEST_N)} = ${fmtNum(factor(SMALLEST_N), 3)}, a przy ${fmtInt(SMALLEST_N - 1)}: ${fmtNum(factor(SMALLEST_N - 1), 3)}, za mało.`,
  ],
  explanation: `Przy ${sesjach(SMALLEST_N)} (liczba − 1) / liczba = ${fmtInt(SMALLEST_N - 1)} / ${fmtInt(SMALLEST_N)} = ${fmtNum(factor(SMALLEST_N), 3)}: brakuje dokładnie ${pctAuto(1 - factor(SMALLEST_N))}. Przy ${sesjach(SMALLEST_N - 1)} brakuje ${pctAuto(1 - factor(SMALLEST_N - 1))}. Symulacja na scenie daje podobny iloraz, ale ze szumem losowania, więc rozstrzyga rachunek.`,
  demo: t3Demo,
  check(state) {
    const s = state as SbState;
    const miss = 1 - factor(s.n);
    const sim = shownMean(s.orange) / TRUE_VAR;
    const head = `Przy ${sesjach(s.n)}: (liczba − 1) / liczba = ${fmtNum(factor(s.n), 3)}, zaniżenie ${pctAuto(miss)} (symulacja: iloraz ${fmtFixed(sim, 3)}).`;
    if (!withinLimit(s.n)) return { ok: false, status: `${head} To więcej niż ${fmtPct(T3_LIMIT)}: potrzeba więcej sesji.` };
    if (s.n > SMALLEST_N) return { ok: false, status: `${head} Mieści się w ${fmtPct(T3_LIMIT)}, ale szukasz najmniejszej takiej liczby: sprawdź mniejsze.` };
    return { ok: true, status: `${head} To najmniejsza liczba sesji, przy której zaniżenie nie przekracza ${fmtPct(T3_LIMIT)}.` };
  },
  samples: { correct: { n: SMALLEST_N }, wrong: { n: SMALLEST_N - 1 } },
};

// ───────────────────────────── 4. wybór ─────────────────────────────

const T4_RATIO = T4_N / (T4_N - 1);

const task4: ChoiceTask = {
  kind: 'wybor',
  id: '1.5-z4',
  title: 'Wszystkie serwery z wczoraj',
  prompt: `Masz średnie czasy klatki ze wszystkich ${fmtInt(T4_N)} serwerów Stacji z wczoraj i chcesz opisać ich rozrzut — tylko tych ${fmtInt(T4_N)} serwerów i tylko wczoraj. **Przez co dzielisz sumę kwadratów odchyleń?**`,
  options: [
    { id: 'n', text: `przez ${fmtInt(T4_N)}: opisuję dokładnie te dane, nic nie uogólniam`, correct: true, why: `Dobrze. Nie ma tu „całości” poza danymi: znasz wszystkie ${fmtInt(T4_N)} wartości, więc nie ma czego szacować i nie ma czego poprawiać.` },
    { id: 'n1', text: `przez ${fmtInt(T4_N - 1)}, bo zawsze tak trzeba`, correct: false, why: 'Kusi, bo tak robi pandas i większość podręczników. Ale poprawka naprawia błąd przenoszenia rozrzutu z próby na coś większego, czego nie widzisz. Zastanów się, czy tu jest coś poza danymi.' },
    { id: 'obojetne', text: 'obojętne, różnica jest pomijalna', correct: false, why: `Kusi, bo dzielniki różnią się tylko o jeden. Ale przy ${fmtInt(T4_N)} wartościach to ${fmtInt(T4_N)} / ${fmtInt(T4_N - 1)} = ${fmtNum(T4_RATIO, 2)}, czyli różnica ${fmtPct(T4_RATIO - 1)}. Przy tak małej liczbie wybór dzielnika widać w wyniku.` },
    { id: 'n2', text: `przez ${fmtInt(T4_N + 1)}`, correct: false, why: 'Kusi, jeśli pamiętasz, że „coś się dodaje albo odejmuje od liczby”. Ale żadna reguła nie każe dzielić przez więcej niż liczba wartości: to jeszcze bardziej zaniża rozrzut.' },
  ],
  hints: [
    `Czy te ${fmtInt(T4_N)} serwerów to próba z czegoś większego, o czym chcesz coś powiedzieć?`,
    'Poprawka przez liczbę − 1 naprawia błąd, który powstaje przy przenoszeniu rozrzutu z próby na całość.',
    `Pytanie dotyczy tylko tych ${fmtInt(T4_N)} serwerów i tylko wczoraj: nie ma „całości” poza danymi. Opisujesz je wprost, więc dzielisz przez liczbę: ${fmtInt(T4_N)}.`,
  ],
  explanation: `Gdy opisujesz dokładnie te dane, które masz, dzielisz przez liczbę (${fmtInt(T4_N)}). Przez liczbę − 1 dzieliłbyś, gdyby te serwery były próbą, z której szacujesz rozrzut czegoś większego, na przykład wszystkich dni.`,
  samples: { correct: ['n'], wrong: ['n1'] },
};

export const tasks = [task1, task2, task3, task4];
