/**
 * Lekcja 8.C1 — zadania: trzy stałe (fabryki szablonu karty) + predykcja i wybór.
 * Liczby z danych zadań liczone tutaj z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, tCritical } from '../../engine/testCard';
import type { ChoiceTask, PredictTask, Task } from '../../engine/types';
import { pairedTTest, welchTTest } from '../../stats/htest';
import type { FixedTasks } from '../../engine/testCard';
import { ALPHA, DIFFS, N, PS_PLAYERS, PS_SESSION_SD, PS_THRESHOLD, PS_WOBBLE_SD, PS_WORLDS, SESSION_VALUES, AFTER, BEFORE, meanOf, pairedT, lessonData, sdOf, sessionPairRates } from './model';
import { diffStrip } from './scene';

const list = (xs: number[]): string => xs.map((x) => fmtFixed(x, 1)).join('; ');

// ───────────────────────────── stałe 1: policz t ręcznie ─────────────────────────────

export const T1_BEFORE = [18.0, 21.5, 16.4, 24.0, 19.6];
export const T1_AFTER = [17.2, 20.9, 16.1, 22.8, 19.0];
const t1 = pairedTTest(T1_BEFORE, T1_AFTER);
const t1d = T1_AFTER.map((a, i) => Math.round((a - T1_BEFORE[i]) * 10) / 10);
const t1n = t1d.length;
const t1m = meanOf(t1d);
const t1sq = t1d.map((d) => Math.round((d - t1m) ** 2 * 100) / 100);
const t1ss = t1sq.reduce((a, b) => a + b, 0);
const t1sd = sdOf(t1d, 1);
const t1se = t1sd / Math.sqrt(t1n);

const byHand = byHandTask({
  id: '8.C1-z1',
  title: 'Policz t dla par ręcznie',
  prompt: `${fmtInt(t1n)} graczy, przed: ${list(T1_BEFORE)} ms; po (w tej samej kolejności graczy): ${list(T1_AFTER)} ms. Ile wynosi t dla par (różnice po − przed)?`,
  result: t1,
  digits: 2,
  tolerance: 0.05,
  solution: [
    `Różnice po − przed: ${list(t1d)}; średnia różnic = ${fmtNum(t1d.reduce((a, b) => a + b, 0), 1)} / ${fmtInt(t1n)} = ${fmtNum(t1m, 1)}.`,
    `Kwadraty odchyleń od średniej: suma = ${t1sq.map((v) => fmtFixed(v, 2)).join(' + ')} = ${fmtFixed(t1ss, 2)}; ${fmtFixed(t1ss, 2)} / ${fmtInt(t1n - 1)} = ${fmtFixed(t1ss / (t1n - 1), 2)}; odchylenie różnic = pierwiastek z ${fmtFixed(t1ss / (t1n - 1), 2)}, czyli ${fmtFixed(t1sd, 4)}.`,
    `Błąd standardowy = odchylenie różnic / pierwiastek z liczby par = ${fmtFixed(t1sd, 4)} / ${fmtFixed(Math.sqrt(t1n), 4)} = ${fmtFixed(t1se, 4)}.`,
    `t = ${fmtNum(t1m, 1)} / ${fmtFixed(t1se, 4)} = ${fmtFixed(t1.statistic, 2)}.`,
  ],
  mistakes: [
    { value: welchTTest(T1_BEFORE, T1_AFTER).statistic, message: 'To t Welcha dla dwóch grup. Ci sami gracze tworzą pary — liczymy na różnicach, a szum z różnic jest dużo mniejszy niż rozrzut graczy.' },
    { value: t1m / t1sd, message: 'Średnia podzielona przez odchylenie różnic to d dla różnic, nie t. Szum średniej to odchylenie podzielone jeszcze przez pierwiastek z liczby par.' },
    { value: t1m / (sdOf(t1d, 0) / Math.sqrt(t1n)), message: 'Odchylenie z próby liczymy, dzieląc sumę kwadratów przez (liczba par − 1), a nie przez liczbę par.' },
    { value: -t1.statistic, tolerance: 0.05, message: 'Znak: różnice po − przed są ujemne (czas klatki spadł), więc t też jest ujemne.' },
  ],
  hints: [
    'Najpierw policz pięć różnic po − przed, każdą dla jednego gracza.',
    `Średnia różnic wynosi ${fmtNum(t1m, 1)}, odchylenie różnic (przez liczbę par − 1) ${fmtFixed(t1sd, 4)}.`,
    `t = ${fmtNum(t1m, 1)} / (${fmtFixed(t1sd, 4)} / pierwiastek z ${fmtInt(t1n)}).`,
  ],
  explanation: `Przy ${fmtInt(t1.df ?? NaN)} stopniach swobody p = ${fmtFixed(t1.pValue, 3)}. Test Welcha na tych samych liczbach (jak na dwóch grupach) daje p = ${fmtFixed(welchTTest(T1_BEFORE, T1_AFTER).pValue, 2)}: rozrzut graczy przykrywa zmianę, którą różnice widzą wyraźnie.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_N = 15;

const findError = findErrorTask({
  id: '8.C1-z2',
  context: 'Notatka analityka po zmianie oświetlenia w Tarasie.',
  segments: [
    { text: `Sparowałem ${fmtInt(E_N)} graczy Tarasu: średni czas klatki każdego przed zmianą oświetlenia i po niej.`, isError: false, why: 'Dobrze: te same jednostki w obu pomiarach, jedna para na gracza.' },
    { text: `Graczy wybrałem jako ${fmtInt(E_N)} najwolniejszych w poprzednim miesiącu.`, isError: true, why: 'Wybór według wyniku „przed” zbiera graczy z pechowym miesiącem; w następnym wracają w stronę swojego poziomu bez żadnej zmiany (pułapka 1, regresja do średniej).' },
    { text: `Stopnie swobody: ${fmtInt(E_N)} + ${fmtInt(E_N)} − 2 = ${fmtInt(2 * E_N - 2)}.`, isError: true, why: `To stopnie testu dla dwóch grup. Test par liczy na ${fmtInt(E_N)} różnicach: ${fmtInt(E_N)} − 1 = ${fmtInt(E_N - 1)}.` },
    { text: 'Podaję średnią zmianę w ms z przedziałem.', isError: false, why: 'Dobrze: wielkość zmiany i jej niepewność mówią więcej niż samo p.' },
  ],
  correctReasoning: `Graczy trzeba wybrać niezależnie od wyniku „przed” (np. wszystkich obecnych w obu okresach albo losowo); stopnie swobody = liczba par − 1 = ${fmtInt(E_N - 1)}. Reszta notatki jest poprawna.`,
  hints: ['Jak wybrano graczy do porównania?', 'Ile liczb naprawdę wchodzi do testu par?', 'Błędne są zdania o wyborze graczy i o stopniach swobody.'],
  explanation: 'Dwa błędy typowe dla par: dobór jednostek według pomiaru „przed” i stopnie swobody pożyczone z testu dla dwóch grup.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

const breakAssumption = breakAssumptionTask({
  id: '8.C1-z3',
  prompt: `Efektu nie ma. ${fmtInt(PS_PLAYERS)} graczy, wahanie gracza z tygodnia na tydzień ma odchylenie ${fmtNum(PS_WOBBLE_SD, 1)} ms, szum sesji ${fmtNum(PS_SESSION_SD, 1)} ms. Analityk paruje kolejno sesje „przed” z sesjami „po” i robi test par na wszystkich parach sesji. Znajdź **najmniejszą** liczbę sesji na gracza, przy której odsetek fałszywych alarmów przekracza ${fmtPct(PS_THRESHOLD)}.`,
  param: { id: 'sesje', label: 'sesji na gracza w tygodniu (parowanych kolejno)', values: SESSION_VALUES, format: sessions },
  rates: (env) => sessionPairRates(env.rng(41)),
  threshold: PS_THRESHOLD,
  pick: 'smallest',
  expected: 5,
  worlds: PS_WORLDS,
  rateName: 'fałszywe alarmy',
  hints: [
    'Przy jednej sesji na gracza para sesji jest po prostu parą graczy.',
    'Im więcej sesji jednego gracza, tym bardziej liczy się wspólne wahanie jego tygodnia, którego test nie widzi.',
    `Przejście przez próg leży między ${fmtInt(SESSION_VALUES[1])} a ${fmtInt(SESSION_VALUES[2])} sesjami.`,
  ],
  explanation:
    'Szum sesji maleje, gdy sesji przybywa, ale wahanie tygodnia gracza zostaje — jest wspólne dla wszystkich jego par. Test liczy pary sesji jak niezależne, więc jego szum wychodzi za mały, tym bardziej, im więcej sesji. Poprawnie: najpierw średnia gracza w każdym tygodniu, potem test na różnicach graczy.',
});

// ───────────────────────────── predykcja: dwa razy większe wahanie zmiany ─────────────────────────────

const REF = pairedT(lessonData());
const P_MEAN = meanOf(DIFFS);
const P_SD = sdOf(DIFFS, 1);
const P_SE2 = (2 * P_SD) / Math.sqrt(N);
const P_TRUTH = P_MEAN / P_SE2;
const P_P = pairedTTest(BEFORE, BEFORE.map((b, i) => b + P_MEAN + 2 * (DIFFS[i] - P_MEAN))).pValue;

const predictWide: PredictTask = {
  kind: 'predykcja',
  id: '8.C1-z4',
  title: 'Dwa razy większe wahanie zmiany',
  prompt: `Gdyby zmiany graczy były dwa razy bardziej rozrzucone (odchylenie różnic ${fmtFixed(2 * P_SD, 4)} zamiast ${fmtFixed(P_SD, 4)} ms), a średnia zmiana została ${fmtNum(P_MEAN, 1)} ms, ile wyniosłoby t dla ${fmtInt(N)} par?`,
  input: { type: 'number', min: -10, max: 10, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Średnia się nie zmienia; zmienia się szum.',
    'Błąd standardowy rośnie tyle razy, ile odchylenie różnic.',
    `t = ${fmtNum(P_MEAN, 1)} / (${fmtFixed(2 * P_SD, 4)} / pierwiastek z ${fmtInt(N)}).`,
  ],
  explanation: `Błąd standardowy = ${fmtFixed(2 * P_SD, 4)} / ${fmtFixed(Math.sqrt(N), 4)} = ${fmtFixed(P_SE2, 4)}; t = ${fmtNum(P_MEAN, 1)} / ${fmtFixed(P_SE2, 4)} = ${fmtFixed(P_TRUTH, 2)}. Dwa razy większy szum — dwa razy mniejsze t; p wzrosłoby do ok. ${fmtFixed(P_P, 3)}, tuż nad progiem ${fmtPct(ALPHA)}.`,
  reveal: (answer) => {
    const a = Math.abs(typeof answer === 'number' ? answer : Number(answer));
    const truth = Math.abs(P_TRUTH);
    const sameT = Math.abs(a - Math.abs(REF.statistic)) <= 0.1;
    const off = Math.abs(a - truth);
    const verdict = sameT ? 'daleko' : off <= 0.05 ? 'trafione' : off <= 0.3 ? 'blisko' : 'daleko';
    const comment = sameT
      ? `To t z obecnych danych (${fmtFixed(REF.statistic, 2)}). Średnia ta sama, ale szum dwa razy większy — t spada o połowę, do ${fmtFixed(P_TRUTH, 2)}.`
      : `t = ${fmtFixed(P_TRUTH, 2)}: wynik blisko granicy ${fmtFixed(-tCritical(N - 1), 3)}, p ok. ${fmtFixed(P_P, 3)}. Ten sam sygnał przy większym szumie przestaje być wyraźny.`;
    return { truthText: fmtFixed(P_TRUTH, 2), verdict, comment };
  },
  demo: {
    params: [],
    init: () => ({ now: DIFFS.slice(), wide: DIFFS.map((d) => P_MEAN + 2 * (d - P_MEAN)) }),
    view: (s: { now: number[]; wide: number[] }) => {
      const domain: [number, number] = [Math.floor(Math.min(...s.wide)), Math.ceil(Math.max(...s.wide))];
      return {
        camera: flatCamera(20, 15, [0, 0, 0]),
        actors: [
          ...diffStrip(s.now, { band: { x0: -9, x1: 9, y0: 1, y1: 5.6 }, domain, id: 'z4a', show: 1, mean: 1, se: 0, ci: 0, summary: `teraz: odchylenie ${fmtFixed(P_SD, 4)} ms` }),
          ...diffStrip(s.wide, { band: { x0: -9, x1: 9, y0: -5.6, y1: -1 }, domain, id: 'z4b', show: 1, mean: 1, se: 0, ci: 0, summary: `dwa razy szerzej: ${fmtFixed(2 * P_SD, 4)} ms` }),
        ],
        caption: 'Te same zmiany graczy i wersja dwa razy bardziej rozrzucona wokół tej samej średniej.',
      };
    },
  },
  samples: { correct: Math.round(P_TRUTH * 100) / 100, wrong: Math.round(REF.statistic * 100) / 100 },
};

// ───────────────────────────── wybór: co do raportu ─────────────────────────────

const sdPlayers = (sdOf(BEFORE, 1) + sdOf(AFTER, 1)) / 2;
const k = { lo: REF.ci!.lower, hi: REF.ci!.upper, dz: P_MEAN / P_SD, dP: P_MEAN / sdPlayers, before: meanOf(BEFORE) };

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.C1-z5',
  title: 'Co raportujesz obok p?',
  prompt: `Test t dla par dał p = ${fmtFixed(REF.pValue, 4)}. Co raportujesz obok tej liczby?`,
  options: [
    { id: 'a', text: `${fmtNum(P_MEAN, 1)} ms (przedział ${fmtFixed(k.lo, 2)} … ${fmtFixed(k.hi, 2)} ms) i d Cohena w skali graczy ${fmtFixed(k.dP, 2)}`, correct: true, why: 'Tak: zmiana w jednostkach, które rozumie zespół, jej niepewność i wielkość wobec różnic między graczami.' },
    { id: 'b', text: `tylko d dla różnic = ${fmtFixed(k.dz, 2)} jako „duży efekt”`, correct: false, why: 'Kusi, bo wygląda imponująco. Ale d dla różnic mówi o tym, jak stała jest zmiana u graczy, a nie jak duża jest dla gracza.' },
    { id: 'c', text: `„poprawa o ${fmtFixed(Math.abs(REF.statistic), 2)}”`, correct: false, why: 'Kusi, bo to największa liczba na karcie. Ale t nie ma jednostki: to liczba błędów standardowych, nie milisekund.' },
    { id: 'd', text: `„poprawa o ${fmtPct(Math.abs(P_MEAN) / k.before, 0)}” bez przedziału`, correct: false, why: `Kusi prostotą. Ale ${fmtNum(Math.abs(P_MEAN), 1)} / ${fmtNum(k.before, 1)} = ${fmtPct(Math.abs(P_MEAN) / k.before, 1)} bez niepewności to połowa informacji.` },
  ],
  hints: ['Co z tych liczb ma jednostkę ms?', 'Raport potrzebuje wielkości zmiany, jej niepewności i skali, w której ją ocenić.', 'Zmiana w ms z przedziałem i d w skali graczy.'],
  explanation: 'Do raportu idzie zmiana w ms z przedziałem; d w skali graczy pokazuje, że zmiana jest mała wobec różnic sprzętu. t i d dla różnic opisują pewność i stałość zmiany, nie jej wielkość.',
  samples: { correct: ['a'], wrong: ['b'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictWide, choice];
export const TASK_ORDER = ['8.C1-z1', '8.C1-z2', '8.C1-z3', '8.C1-z4', '8.C1-z5'];
