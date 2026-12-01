/**
 * Lekcja 6.14 — zadania:
 *   1. dobierz metodę (główne zadanie planu): cztery sytuacje, cztery przedziały,
 *   2. studium: górna granica tolerancji 95/95 (liczbowe) i wniosek o wymaganiu (wybór),
 *   3. manipulacja: najmniejsza liczebność, przy której granica tolerancji spada do wymagania,
 *   4. studium bez dzwonu: najmniejsza próba dla „największej” (liczbowe) i numer pomiaru dla 100 sesji (wybór).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, Env, LiveFormula, ManipulationTask, MethodTask, NumericTask, Readout, SceneSpec, Task } from '../../engine/types';
import { binomialAtMost } from '../../stats/prob';
import { ABOVE_SHARE, COV, FIX_M, FIX_S, LEVEL, N, POS_N_VALUES, REQ_MS, STRONG_DIST, TRIALS, Z95, allBelow, boundsOf, minPosN, roundTo, smallestN, stepNo, tolFine } from './model';
import { L_SMALL, f1, f2, f3, pct0, pct1, scene, sesji, sesjach, sesjiGen, term, type Flag } from './scene';

/** Zadanie 2: nowa próba (inne dane niż w pytaniu lekcji i w krokach). */
const Z2 = { n: 59, m: 16.5, s: 1.8 } as const;
const B = boundsOf(Z2.m, Z2.s, Z2.n);
/** Zadanie 3: zaostrzone wymaganie (średnia i odchylenie z kroków zostają). */
const T3_REQ = 19.9;
/** Zadanie 4a: ufność 90% zamiast 95% z kroków. */
const Z4_LEVEL = 0.9;
const MIN_Z4 = minPosN(COV, Z4_LEVEL);
const K4 = (n: number): string => fmtFixed(tolFine(FIX_M, FIX_S, n).k, 4);
const sto = (x: number): number => Math.round(x * 100);
/** Czas ładowania z długim ogonem — w zadaniach (d) i 4. */
const TAIL_N = 120;
const MIN59 = minPosN();
/** Próg z lekcji 6.7: przedział dla p95 ma dwie granice, po 2,5% ryzyka w każdym ogonie. */
const TWO_SIDED_N = Math.ceil(Math.log(0.025) / Math.log(COV) - 1e-9);

// ───────────────────────────── 1. dobierz metodę ─────────────────────────────

const z1: MethodTask = {
  kind: 'dobierz-metode',
  id: '6.14-z1',
  title: 'Który przedział do którego pytania',
  prompt: 'Do każdej sytuacji dobierz przedział, który odpowiada na zadane w niej pytanie.',
  options: [
    { id: 'ufnosc', label: 'przedział ufności średniej' },
    { id: 'predykcja', label: 'przedział predykcji' },
    { id: 'tol-dzwon', label: 'przedział tolerancji z dzwonu' },
    { id: 'tol-poz', label: 'przedział tolerancji z pozycji' },
  ],
  scenarios: [
    {
      id: 'a',
      text: `Wymaganie do specyfikacji: 95% sesji na mocnym sprzęcie ma mieć czas klatki poniżej X. Masz ${sesji(N)}, czasy układają się w dzwon.`,
      correct: 'tol-dzwon',
      why: `Pytanie dotyczy odsetka wszystkich sesji, a dane są dzwonem, więc tolerancja ze wzoru z mnożnikiem k. Predykcja kusi, bo „95% i jedna sesja to to samo”. Ale granica predykcji stoi nad prawdziwym p95 zwykle tylko w ok. ${fmtInt(sto(ABOVE_SHARE.pred))} próbach na ${fmtInt(TRIALS)} (krok ${fmtInt(stepNo('populacja'))}). Granica ufności opisuje średnią, nie sesje.`,
    },
    {
      id: 'b',
      text: 'QA odpala jutro jedną sesję testową i chce progu alarmu, który w 95% przebiegów nie zawyje bez powodu.',
      correct: 'predykcja',
      why: 'Pytanie dotyczy jednej następnej sesji, więc przedział predykcji: dolicza rozrzut samej sesji do niepewności średniej. Fałszywy alarm zdarza się średnio w 5% przebiegów. Tolerancja byłaby tu zbędnie ostrożna, a ufność za niska.',
    },
    {
      id: 'c',
      text: 'Raport tygodniowy: jaki był średni czas klatki mocnego sprzętu w Arenie?',
      correct: 'ufnosc',
      why: 'Pytanie dotyczy średniej, więc przedział ufności. Sesje nie mieszczą się w tym przedziale — to zakres dla średniej, nie dla pojedynczych sesji.',
    },
    {
      id: 'd',
      text: `Wymaganie: czas ładowania poniżej X dla 95% sesji. Masz ${sesji(TAIL_N)}, czasy ładowania mają długi ogon.`,
      correct: 'tol-poz',
      why: `Pytanie dotyczy odsetka sesji, ale dane nie są dzwonem, a mnożnik k zakłada dzwon (pułapka 2). Granica z pozycji nie zakłada kształtu, a ${sesji(TAIL_N)} to więcej niż minimum ${fmtInt(MIN59)}.`,
    },
  ],
  hints: [
    'Najpierw ustal, czy pytanie dotyczy średniej, jednej sesji, czy odsetka wszystkich sesji.',
    'Jeśli odsetka wszystkich sesji: czy dane układają się w dzwon, czy mają długi ogon?',
    '(a) odsetek sesji, dzwon → tolerancja z dzwonu; (b) jedna następna sesja → predykcja; (c) średnia → ufność; (d) odsetek sesji, długi ogon → tolerancja z pozycji.',
  ],
  explanation: 'Trzy pytania — o średnią, o jedną sesję, o odsetek wszystkich sesji — dają trzy różne granice. Dla odsetka wszystkich sesji wybór między dzwonem a pozycją zależy od kształtu danych.',
  samples: {
    correct: { a: 'tol-dzwon', b: 'predykcja', c: 'ufnosc', d: 'tol-poz' },
    wrong: { a: 'predykcja', b: 'ufnosc', c: 'tol-poz', d: 'tol-dzwon' },
  },
};

// ───────────────────────────── 2. studium: granica 95/95 ─────────────────────────────

const z2a: NumericTask = {
  kind: 'liczbowe',
  id: '6.14-z2a',
  title: 'Górna granica tolerancji',
  unit: 'ms',
  prompt: `${sesji(Z2.n)} mocnego sprzętu: średnia ${f1(B.m)} ms, odchylenie ${f1(B.s)} ms, mnożnik k = ${f3(B.k)} (z tabeli). **Ile wynosi górna granica tolerancji** (95% sesji, ufność 95%)?`,
  answer: B.tol,
  tolerance: 0.02,
  answerText: `${f2(B.tol)} ms`,
  mistakes: [
    { value: B.naive, tolerance: 0.02, message: `Użyto mnożnika ${f3(Z95)}, czyli szacunku p95 bez zapasu. Tu podano mnożnik k z tabeli, który dokłada zapas na niepewność szacunku.` },
    { value: B.pred, tolerance: 0.02, message: 'To granica predykcji, odpowiedź dla następnej sesji. Pytanie dotyczy 95% wszystkich sesji z ufnością 95%.' },
    { value: B.ci, tolerance: 0.02, message: 'To granica ufności średniej. Tu chodzi o sesje, nie o średnią.' },
    { value: roundTo(B.m + B.k * B.se, 2), tolerance: 0.02, message: `Mnożnik k mnoży odchylenie sesji (${f1(B.s)} ms), a nie błąd standardowy średniej.` },
  ],
  hints: [
    'Granica tolerancji mnoży odchylenie sesji, nie błąd standardowy.',
    `Mnożnik razy odchylenie: ${f3(B.k)} × ${f1(B.s)} = ${f2(B.tolGap)} ms.`,
    `granica tolerancji = średnia + k × odchylenie = ${f1(B.m)} + ${f3(B.k)} × ${f1(B.s)} = ${f1(B.m)} + ${f2(B.tolGap)} = ${f2(B.tol)} ms`,
  ],
  solution: [
    `granica tolerancji = średnia + k × odchylenie = ${f1(B.m)} + ${f3(B.k)} × ${f1(B.s)}`,
    `${f3(B.k)} × ${f1(B.s)} = ${f2(B.tolGap)}, więc granica = ${f1(B.m)} + ${f2(B.tolGap)} = ${f2(B.tol)} ms`,
  ],
  explanation: `Granica tolerancji = średnia + k × odchylenie = ${f2(B.tol)} ms. To szacunek p95 (${f2(B.naive)} ms) plus zapas ${f2(B.margin)} ms na jego niepewność.`,
  samples: { correct: f2(B.tol), wrong: f2(B.naive) },
};

const z2b: ChoiceTask = {
  kind: 'wybor',
  id: '6.14-z2b',
  title: 'Czy to potwierdza wymaganie',
  prompt: `Granica tolerancji z poprzedniego zadania to ${f2(B.tol)} ms. Produkt narzuca wymaganie „95% sesji poniżej ${fmtInt(REQ_MS)} ms”. **Czy ${sesji(Z2.n)} potwierdza, że wymaganie jest spełnione?**`,
  options: [
    { id: 'tak-srednia', text: `Tak, bo średnia ${f1(B.m)} ms jest daleko od ${fmtInt(REQ_MS)} ms.`, correct: false, why: `Kusi, bo ${f1(B.m)} wygląda na duży zapas. Ale wymaganie dotyczy 95% sesji, nie średniej, a sesje rozrzucone wokół średniej sięgają znacznie wyżej.` },
    { id: 'nie', text: `Nie: ${f2(B.tol)} ms jest nad ${fmtInt(REQ_MS)} ms.`, correct: true, why: `Granica tolerancji ${f2(B.tol)} ms leży nad wymaganiem ${fmtInt(REQ_MS)} ms. Dane nie wykluczają, że prawdziwe p95 leży między ${fmtInt(REQ_MS)} a ${f2(B.tol)} ms.` },
    { id: 'tak-szacunek', text: `Tak, bo szacunek p95 = ${f2(B.naive)} ms jest poniżej ${fmtInt(REQ_MS)} ms.`, correct: false, why: `Kusi, bo to rachunek ze wzoru dla p95 dzwonu. Ale to szacunek bez zapasu: w ok. ${fmtInt(sto(1 - ABOVE_SHARE.naive))} próbach na 100 wychodzi za niski, więc nie gwarantuje niczego.` },
    { id: 'tak-ufnosc', text: `Tak, bo granica ufności ${f2(B.ci)} ms jest poniżej ${fmtInt(REQ_MS)} ms.`, correct: false, why: 'Kusi, bo to pierwsza liczba, którą daje przedział ufności. Ale przedział ufności opisuje średnią; o odsetku sesji pod granicą nic nie mówi.' },
  ],
  hints: [
    'Porównaj z wymaganiem tę granicę, która odpowiada na pytanie o 95% sesji.',
    'Granica tolerancji ma być nie wyższa niż wymaganie. Jeśli jest wyższa, dane nie rozstrzygają.',
    `${f2(B.tol)} > ${fmtInt(REQ_MS)}, więc ${sesji(Z2.n)} nie potwierdza wymagania, choć prawdziwe p95 może je spełniać.`,
  ],
  explanation: `Granica tolerancji ${f2(B.tol)} ms jest nad ${fmtInt(REQ_MS)} ms, więc ${sesji(Z2.n)} nie potwierdza wymagania. Nie znaczy to, że wymaganie jest niespełnione, tylko że danych jest za mało.`,
  samples: { correct: ['nie'], wrong: ['tak-srednia'] },
};

const task2: CaseStudyTask = {
  kind: 'studium',
  id: '6.14-z2',
  title: `Czy ${sesji(Z2.n)} potwierdza wymaganie`,
  intro: `Wymaganie brzmi „95% sesji na mocnym sprzęcie poniżej ${fmtInt(REQ_MS)} ms”. Masz nową próbę, ${sesji(Z2.n)}: średnia ${f1(B.m)} ms, odchylenie ${f1(B.s)} ms, czasy układają się w dzwon.`,
  prompt: 'Policz granicę tolerancji i zdecyduj, czy próba potwierdza wymaganie.',
  hints: ['Najpierw granica tolerancji, potem porównanie z wymaganiem.', 'Granica tolerancji = średnia + k × odchylenie.', `Granica: ${f2(B.tol)} ms, nad wymaganiem.`],
  explanation: `Granica tolerancji ${f2(B.tol)} ms przekracza ${fmtInt(REQ_MS)} ms, więc próba nie potwierdza wymagania.`,
  stages: [z2a, z2b],
};

// ───────────────────────────── 3. manipulacja ─────────────────────────────

const T3_RANGE = { min: 10, max: 300, step: 1 };
const T3_ANSWER = smallestN(FIX_M, FIX_S, T3_REQ);
const T3_NEED_K = (T3_REQ - FIX_M) / FIX_S;

interface T3State {
  n: number;
}

function t3Scene(s: T3State): SceneSpec {
  const b = boundsOf(FIX_M, FIX_S, s.n);
  const t = tolFine(FIX_M, FIX_S, s.n);
  const flags: Flag[] = [
    { kind: 'ci', value: b.ci, text: `ufność: ${f2(b.ci)} ms`, row: 0 },
    { kind: 'pred', value: b.pred, text: `predykcja: ${f2(b.pred)} ms`, row: 1 },
    { kind: 'tol', value: t.tol, text: `tolerancja: ${f3(t.tol)} ms`, row: 2 },
  ];
  const p95 = STRONG_DIST.quantile(COV);
  return scene(L_SMALL, {
    domain: [10, 26],
    tick: 1,
    labelEvery: 2,
    axisTitle: 'czas klatki sesji (ms)',
    popCurve: (v) => STRONG_DIST.density(v),
    popOpacity: 0.6,
    truth: { value: p95, text: `prawdziwe p95: ${f2(p95)} ms` },
    req: { value: T3_REQ, text: `wymaganie ${f1(T3_REQ)} ms` },
    dots: null,
    flags,
    caption: `Średnia ${f1(FIX_M)} ms i odchylenie ${f1(FIX_S)} ms zostają stałe, zmienia się liczba sesji (teraz ${sesji(s.n)}). Linia w kolorze akcentu: wymaganie.`,
  });
}

const t3Demo: Demo<T3State> = {
  params: [{ id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N, min: T3_RANGE.min, max: T3_RANGE.max, step: T3_RANGE.step, format: (v) => sesji(v) }],
  init: (env: Env) => {
    const v = Math.round(Number(env.params.n));
    return { n: Number.isFinite(v) ? Math.min(T3_RANGE.max, Math.max(T3_RANGE.min, v)) : N };
  },
  view: (s) => t3Scene(s),
  formulas(s): LiveFormula[] {
    const t = tolFine(FIX_M, FIX_S, s.n);
    return [{ result: term('granica tolerancji (ms)', t.tol, fmtFixed(t.tol, 3), 'flaga-tol'), expr: [term('średnia', FIX_M, f1(FIX_M)), '+', term('mnożnik k', t.k, fmtFixed(t.k, 4)), '×', term('odchylenie', FIX_S, f1(FIX_S))] }];
  },
  readouts(s): Readout[] {
    const t = tolFine(FIX_M, FIX_S, s.n);
    return [
      { label: 'mnożnik k', text: fmtFixed(t.k, 4), value: t.k },
      { label: 'granica tolerancji (ms)', text: fmtFixed(t.tol, 3), value: t.tol, tag: 'flaga-tol', strong: true },
      { label: 'wymaganie (ms)', text: f1(T3_REQ), value: T3_REQ },
    ];
  },
};

export function t3Check(s: T3State): { ok: boolean; status: string } {
  const t = tolFine(FIX_M, FIX_S, s.n);
  const head = `${sesji(s.n)}: k = ${fmtFixed(t.k, 4)}, granica tolerancji ${fmtFixed(t.tol, 3)} ms`;
  if (t.tol > T3_REQ) return { ok: false, status: `${head} — nad wymaganiem ${f1(T3_REQ)} ms. Za mało sesji.` };
  const lessOk = s.n > T3_RANGE.min && tolFine(FIX_M, FIX_S, s.n - 1).tol <= T3_REQ;
  if (lessOk) return { ok: false, status: `${head} — wymaganie spełnione, ale spełnia je też mniejsza liczba sesji.` };
  return { ok: true, status: `${head} — wymaganie spełnione, a przy jednej sesji mniej już nie.` };
}

const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '6.14-z3',
  title: 'Ile sesji potwierdzi wymaganie',
  prompt: `Wydawca zaostrza wymaganie do ${f1(T3_REQ)} ms; średnia ${f1(FIX_M)} ms i odchylenie ${f1(FIX_S)} ms zostają. **Ustaw najmniejszą liczbę sesji, przy której granica tolerancji 95/95 spadnie do ${f1(T3_REQ)} ms lub niżej.**`,
  demo: t3Demo,
  check: (state) => t3Check(state as T3State),
  hints: [
    `Potrzebny jest mnożnik k nie większy niż (${f1(T3_REQ)} − ${f1(FIX_M)}) / ${f1(FIX_S)} = ${f2(T3_NEED_K)}.`,
    `W tabeli k z kroku ${fmtInt(stepNo('populacja'))}: ${fmtInt(100)} sesji → ${f3(tolFine(FIX_M, FIX_S, 100).k)}, ${fmtInt(1000)} sesji → ${f3(tolFine(FIX_M, FIX_S, 1000).k)}. Szukaj między nimi, bliżej mniejszej liczby.`,
    `Przy ${sesjach(T3_ANSWER)} k = ${K4(T3_ANSWER)}, granica = ${f1(FIX_M)} + ${K4(T3_ANSWER)} × ${f1(FIX_S)} = ${fmtFixed(tolFine(FIX_M, FIX_S, T3_ANSWER).tol, 3)} ms. Przy ${sesjach(T3_ANSWER - 1)} jest ${fmtFixed(tolFine(FIX_M, FIX_S, T3_ANSWER - 1).tol, 3)} ms, za dużo.`,
  ],
  explanation: `Przy ${sesjach(T3_ANSWER)} granica tolerancji jest pierwszy raz nie wyższa niż ${f1(T3_REQ)} ms. Prawdziwe p95 mieści się w wymaganiu od początku. Ta liczba sesji to cena za pewność 95/95.`,
  samples: { correct: { n: T3_ANSWER }, wrong: { n: N } },
};

// ───────────────────────────── 4. studium bez dzwonu ─────────────────────────────

const z4a: NumericTask = {
  kind: 'liczbowe',
  id: '6.14-z4a',
  title: 'Najmniejsza próba dla największego pomiaru',
  prompt: `Czasy ładowania mają długi ogon, więc wzoru z dzwonu użyć nie można. **Ile sesji co najmniej trzeba, żeby największa z nich była górną granicą dla 95% sesji z ufnością ${pct0(Z4_LEVEL)}?**`,
  answer: MIN_Z4,
  tolerance: 0,
  answerText: `${fmtInt(MIN_Z4)} sesji`,
  mistakes: [
    { value: Math.round(1 / (1 - COV)), message: 'To odwrotność 5% (1 / 0,05), czyli liczba sesji, przy której średnio jedna sesja leży nad p95. Pytanie dotyczy szansy, że wszystkie sesje leżą pod nim.' },
    { value: TWO_SIDED_N, message: 'To próg z lekcji 6.7 dla przedziału p95 z dwiema granicami. Tu potrzebna jest jedna górna granica i inny warunek.' },
    { value: MIN59, message: `To próg dla ufności ${pct0(LEVEL)}. Tu wystarcza ufność ${pct0(Z4_LEVEL)}, więc szansa, że wszystkie sesje leżą pod p95, może wynosić do ${fmtFixed(1 - Z4_LEVEL, 2)}.` },
    { value: N, message: `Tyle sesji miała próba z kroku 1. Największa z nich daje ufność tylko ${pct0(1 - allBelow(N))}, a potrzeba ${pct0(Z4_LEVEL)}.` },
  ],
  hints: [
    'Kiedy największa sesja próby leży poniżej prawdziwego p95? Wtedy, gdy wszystkie sesje próby leżą poniżej (lekcja 2.6).',
    `Szansa, że wszystkie sesje próby leżą poniżej prawdziwego p95, to ${fmtFixed(COV, 2)} do potęgi równej liczbie sesji. Ma być nie większa niż ${fmtFixed(1 - Z4_LEVEL, 2)}.`,
    `${fmtFixed(COV, 2)}^${fmtInt(MIN_Z4 - 1)} = ${f3(allBelow(MIN_Z4 - 1))} (za dużo), ${fmtFixed(COV, 2)}^${fmtInt(MIN_Z4)} = ${f3(allBelow(MIN_Z4))}, więc ${fmtInt(MIN_Z4)} sesji.`,
  ],
  solution: [
    `szansa, że wszystkie sesje próby leżą pod prawdziwym p95 = ${fmtFixed(COV, 2)} do potęgi liczby sesji; ma być nie większa niż 1 − ${fmtFixed(Z4_LEVEL, 2)} = ${fmtFixed(1 - Z4_LEVEL, 2)}`,
    `${fmtFixed(COV, 2)} do potęgi ${fmtInt(MIN_Z4 - 1)} = ${f3(allBelow(MIN_Z4 - 1))} (za dużo), ${fmtFixed(COV, 2)} do potęgi ${fmtInt(MIN_Z4)} = ${f3(allBelow(MIN_Z4))}, więc ${fmtInt(MIN_Z4)} sesji`,
  ],
  explanation: `Przy ${sesjach(MIN_Z4)} szansa, że wszystkie leżą pod prawdziwym p95, to ${f3(allBelow(MIN_Z4))}, czyli poniżej ${fmtFixed(1 - Z4_LEVEL, 2)}. Największa z ${sesjiGen(MIN_Z4)} jest więc granicą dla 95% sesji z ufnością ${pct0(Z4_LEVEL)}. Przy mniejszej próbie ufność jest niższa; dla ufności ${pct0(LEVEL)} trzeba ${sesjiGen(MIN59)}.`,
  samples: { correct: fmtInt(MIN_Z4), wrong: fmtInt(MIN59) },
};

const HUNDRED = POS_N_VALUES[2];
const conf = (r: number): number => binomialAtMost(r - 1, HUNDRED, COV);

const z4b: ChoiceTask = {
  kind: 'wybor',
  id: '6.14-z4b',
  title: 'Który pomiar jest granicą',
  prompt: `Masz ${sesji(HUNDRED)} czasu ładowania, ustawione od najmniejszego do największego. **Który pomiar, licząc od góry, jest najniższą granicą dla 95% sesji z ufnością 95%?**`,
  options: [
    { id: 'najwiekszy', text: 'Największy', correct: false, why: `Kusi, bo przy ${sesjach(MIN59)} to właśnie największy. Ale przy ${sesjach(HUNDRED)} daje ufność ${pct1(conf(HUNDRED))}, więcej niż trzeba, a granica stoi wyżej, niż musi.` },
    { id: 'drugi', text: 'Drugi największy', correct: true, why: `To pomiar nr ${fmtInt(HUNDRED - 1)} z ${fmtInt(HUNDRED)}. Ufność wynosi ${pct1(conf(HUNDRED - 1))}, czyli ponad ${pct0(LEVEL)}. Trzeci od góry dałby już tylko ${pct1(conf(HUNDRED - 2))}.` },
    { id: 'piaty', text: 'Piąty największy', correct: false, why: `Kusi, bo przy ${sesjach(200)} piąty od góry wystarcza. Ale przy ${sesjach(HUNDRED)} daje ufność tylko ${pct0(conf(HUNDRED - 4))}.` },
    { id: 'p95', text: 'p95 z próby (pomiar nr 95)', correct: false, why: `Kusi, bo to szacunek p95. Ale to szacunek bez zapasu: ufność tylko ${pct0(conf(95))}, a granica tolerancji ma mieć ${pct0(LEVEL)}.` },
  ],
  hints: [
    'Im wyżej w szeregu pomiar, tym większa ufność, że leży nad prawdziwym p95. Pytanie, jak wysoko trzeba sięgnąć.',
    'Pomiar o danym numerze jest granicą, gdy szansa, że pod prawdziwym p95 leży mniej pomiarów niż jego numer, wynosi co najmniej 95% (rozkład dwumianowy).',
    `Dla ${fmtInt(HUNDRED)} sesji: pomiar nr ${fmtInt(HUNDRED)} daje ${pct1(conf(HUNDRED))}, nr ${fmtInt(HUNDRED - 1)} daje ${pct1(conf(HUNDRED - 1))}, nr ${fmtInt(HUNDRED - 2)} daje ${pct1(conf(HUNDRED - 2))}. Najniższy z wystarczających to nr ${fmtInt(HUNDRED - 1)}.`,
  ],
  explanation: `Granicą jest drugi największy pomiar, nr ${fmtInt(HUNDRED - 1)} z ${fmtInt(HUNDRED)} (ufność ${pct1(conf(HUNDRED - 1))}).`,
  samples: { correct: ['drugi'], wrong: ['najwiekszy'] },
};

const task4: CaseStudyTask = {
  kind: 'studium',
  id: '6.14-z4',
  title: 'Granica z pozycji dla czasu ładowania',
  intro: 'Wymaganie dotyczy czasu ładowania, a ten ma długi ogon. Liczysz granicę tolerancji z pozycji, bez założenia o kształcie danych.',
  prompt: 'Najpierw policz, ile sesji trzeba w ogóle, potem wskaż pomiar dla konkretnej próby.',
  hints: ['Granica z pozycji liczy, ile pomiarów leży pod prawdziwym p95.', 'Szansa, że wszystkie sesje próby leżą pod p95, to 0,95 do potęgi równej liczbie sesji.', `Minimum przy ufności ${pct0(Z4_LEVEL)} to ${fmtInt(MIN_Z4)} sesji, a przy ${sesjach(HUNDRED)} granicą 95/95 jest drugi największy pomiar.`],
  explanation: `Granica z pozycji potrzebuje co najmniej ${sesjiGen(MIN_Z4)} przy ufności ${pct0(Z4_LEVEL)} (i ${sesjiGen(MIN59)} przy ${pct0(LEVEL)}). Przy ${sesjach(HUNDRED)} wystarcza drugi największy pomiar.`,
  stages: [z4a, z4b],
};

export const tasks: Task[] = [z1, task2, z3, task4];
