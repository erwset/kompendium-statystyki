/**
 * Lekcja 8.C5 — zadania: trzy stałe (fabryki szablonu karty) + wybór danych dla testu McNemara.
 * Liczby z danych zadań liczone tu z tych samych stałych i funkcji (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, Task } from '../../engine/types';
import { binomialCdf } from '../../stats/dist';
import { mcNemarTest } from '../../stats/htest';
import {
  ALPHA, DAYS_EXPECTED, DAYS_PLAYERS, DAYS_THRESHOLD, DAYS_VALUES, DAYS_WORLDS, GAMMA_SHAPE, HALF, STREAM_DAYS, WEEKLY_SHARE, WEEK_DAYS,
  arrangements, daysExactRate, daysRates,
} from './model';

// ───────────────────────────── stałe 1: policz wartość p ręcznie ─────────────────────────────

const Z1 = { both: 12, gone: 8, fresh: 1, neither: 9 };
const Z1_ALL = Z1.both + Z1.gone + Z1.fresh + Z1.neither;
const Z1_M = Z1.gone + Z1.fresh;
const z1 = mcNemarTest([[Z1.both, Z1.gone], [Z1.fresh, Z1.neither]], { exact: true });
const z1Total = 2 ** Z1_M;
const z1Ways = Array.from({ length: Z1.fresh + 1 }, (_, k) => arrangements(k, Z1_M));
const z1Tail = z1Ways.reduce((a, b) => a + b, 0);
const z1One = z1Tail / z1Total;
const z1OnlyZero = (2 * z1Ways[0]) / z1Total;
const z1AllPlayers = 2 * binomialCdf(Z1.fresh, Z1_ALL, HALF);

const byHand = byHandTask({
  id: '8.C5-z1',
  title: 'Policz wartość p ręcznie',
  prompt: `Tunel: ${fmtInt(Z1_ALL)} testerów sprawdza, czy przy wejściu zdarza się przycięcie (tak/nie), na starym i na nowym buildzie. Tabela zmian (wiersz = stary build, kolumna = nowy): tak → tak ${fmtInt(Z1.both)}, tak → nie ${fmtInt(Z1.gone)}, nie → tak ${fmtInt(Z1.fresh)}, nie → nie ${fmtInt(Z1.neither)}. Ile wynosi wartość p dokładna (dwustronna) testu McNemara?`,
  result: z1,
  answer: z1.pValue,
  digits: 3,
  tolerance: 0.002,
  solution: [
    `Zmian jest ${fmtInt(Z1.gone)} + ${fmtInt(Z1.fresh)} = ${fmtInt(Z1_M)}; pozostałych ${fmtInt(Z1.both)} + ${fmtInt(Z1.neither)} = ${fmtInt(Z1.both + Z1.neither)} testerów nie zmieniło stanu i nie liczy się.`,
    `Wszystkich układów kierunków ${fmtInt(Z1_M)} zmian jest ${fmtInt(2)} do potęgi ${fmtInt(Z1_M)} = ${fmtInt(z1Total)}.`,
    `Układów z ${fmtInt(0)} zmianami „nie → tak” jest ${fmtInt(z1Ways[0])}, z dokładnie ${fmtInt(1)} jest ${fmtInt(z1Ways[1])}, tyle co kombinacji ${fmtInt(Z1_M)} po ${fmtInt(1)} (zob. 2.8): ${fmtInt(z1Ways[0])} + ${fmtInt(z1Ways[1])} = ${fmtInt(z1Tail)} układów, czyli ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1One, 4)}.`,
    `p = ${fmtInt(2)} × ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1.pValue, 3)}.`,
  ],
  mistakes: [
    { value: z1AllPlayers, tolerance: 0.001, message: `Do rachunku trzeba brać tylko pary niezgodne, czyli zmiany, a nie wszystkich testerów. Liczba graczy bez zmiany stanu nie wpływa na wynik.` },
    { value: z1OnlyZero, tolerance: 0.0015, message: 'Policzono tylko układ, w którym żadna zmiana nie poszła w stronę „nie → tak”. W ogonie leżą też układy z dokładnie jedną taką zmianą.' },
    { value: z1One, tolerance: 0.002, message: 'To jeden ogon. Test dwustronny dokłada lustrzany ogon po drugiej stronie.' },
  ],
  hints: [
    'Test patrzy tylko na testerów, którzy zmienili stan. Ilu ich jest i w którą stronę poszli?',
    `Zlicz układy ${fmtInt(Z1_M)} zmian, w których „nie → tak” zdarza się ${fmtInt(0)} albo ${fmtInt(1)} raz. Wszystkich układów jest ${fmtInt(2)} do potęgi ${fmtInt(Z1_M)}.`,
    `p = ${fmtInt(2)} × (${z1Ways.map((w) => fmtInt(w)).join(' + ')}) / ${fmtInt(z1Total)} = ${fmtInt(2)} × ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1.pValue, 3)}`,
  ],
  explanation: `Dwa ogony po ${fmtFixed(z1One, 4)} dają ${fmtFixed(z1.pValue, 3)}. Zmian jest tylko ${fmtInt(Z1_M)}, więc nawet ${fmtInt(Z1.gone)} do ${fmtInt(Z1.fresh)} ledwie schodzi poniżej ${fmtFixed(ALPHA, 2)}: liczy się liczba zmian, nie liczba testerów (${fmtInt(Z1_ALL)}).`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E = { n: 1000, before: 410, after: 440 };

const findError = findErrorTask({
  id: '8.C5-z2',
  context: 'Notatka analityka o powrotach graczy.',
  segments: [
    { text: `Powrót następnego dnia: w tygodniu przed ${fmtPct(E.before / E.n)} graczy, po ${fmtPct(E.after / E.n)}; w obu tygodniach te same osoby (${fmtCount(E.n, 'gracz', 'graczy', 'graczy')}).`, isError: false, why: 'Dobrze: to dane sparowane (ci sami gracze, wynik tak/nie), więc potrzebna jest tabela zmian, a nie same odsetki.' },
    { text: `Test McNemara na liczbach ${fmtInt(E.before)} i ${fmtInt(E.after)}.`, isError: true, why: `Test potrzebuje zmian: ilu graczy przeszło z „wrócił” na „nie wrócił” i ilu odwrotnie. Liczby ${fmtInt(E.before)} i ${fmtInt(E.after)} to brzegi tabeli i nie pozwalają odtworzyć zmian.` },
    { text: 'Gracze, którzy wracali w obu tygodniach, potwierdzają, że build działa.', isError: true, why: 'Pary zgodne nie mówią nic o kierunku: gracz, który wracał w obu tygodniach, wracałby przy każdym buildzie.' },
    { text: 'Oba okna to pełne tygodnie od poniedziałku.', isError: false, why: 'Dobrze: okna jednakowej długości z tym samym układem dni to warunek porównania; inaczej liczba zmian zależałaby od okna, a nie od buildu.' },
  ],
  correctReasoning: 'Test McNemara liczy zmiany, nie brzegi: potrzebne są liczby graczy, którzy przeszli z „wrócił” na „nie wrócił” i odwrotnie. Gracze bez zmiany stanu (w obu tygodniach tak albo w obu nie) nie mówią nic o kierunku.',
  hints: [
    'Czego test potrzebuje na wejściu: sum wierszy i kolumn tabeli czy liczb w jej polach?',
    'Którzy gracze zachowywaliby się tak samo przy każdym buildzie?',
    'Błędne są zdania 2 i 3: test potrzebuje zmian (tak → nie oraz nie → tak), a gracze bez zmiany stanu nic nie mówią o kierunku.',
  ],
  explanation: 'Dwa skróty: test policzony na brzegach tabeli zamiast na zmianach oraz uznanie graczy bez zmiany stanu za dowód działania buildu.',
});

// ───────────────────────────── stałe 3: krótsze okno „po” ─────────────────────────────

const exactAt = (k: number): number => daysExactRate(k);
const windowDays = (missing: number): string => fmtCount(WEEK_DAYS - missing, 'dzień', 'dni', 'dni');

const breakAssumption = breakAssumptionTask({
  id: '8.C5-z3',
  title: 'Złam założenie: krótsze okno „po”',
  prompt: `${fmtCount(DAYS_PLAYERS, 'gracz', 'graczy', 'graczy')}, build niczego nie zmienia. Okno „przed” trwa ${fmtInt(WEEK_DAYS)} dni, a w oknie „po” brakuje kilku dni (dane jeszcze nie spłynęły). Gracze różnią się skłonnością do awarii: dzienne ryzyko każdego pochodzi z [[rozkład gamma|rozkładu gamma]] o kształcie ${fmtFixed(GAMMA_SHAPE, 1)}, a w pełnym tygodniu awarię ma ${fmtPct(WEEKLY_SHARE)} graczy. Suwak „brakujące dni w oknie po” przyjmuje wartości ${fmtList(DAYS_VALUES.map((v) => fmtInt(v)))}. Znajdź **najmniejszy** brak, przy którym test McNemara alarmuje w ponad ${fmtPct(DAYS_THRESHOLD)} światów bez efektu.`,
  param: { id: 'dni', label: 'brakujące dni w oknie po', values: DAYS_VALUES, format: (v) => fmtInt(v) },
  rates: (env: Env) => daysRates(env.rng(STREAM_DAYS), DAYS_WORLDS),
  threshold: DAYS_THRESHOLD,
  pick: 'smallest',
  expected: DAYS_EXPECTED,
  worlds: DAYS_WORLDS,
  rateName: 'fałszywe alarmy testu McNemara',
  readouts: (value) => [{ label: 'długość okna „po”', text: windowDays(value), value: WEEK_DAYS - value }],
  hints: [
    `Przy pełnym oknie test powinien alarmować rzadko, najwyżej około ${fmtPct(ALPHA)} światów.`,
    'Każdy brakujący dzień to mniej czasu na awarię w oknie „po”, więc odsetek graczy z awarią „po” spada bez udziału buildu, a test widzi to jako poprawę.',
    `Odsetek przekracza ${fmtPct(DAYS_THRESHOLD)} gdzieś między ${fmtInt(DAYS_VALUES[1])} a ${fmtInt(DAYS_VALUES[2])} brakującymi dniami: rachunek bez losowania daje ${fmtPct(exactAt(DAYS_VALUES[1]), 1)} przy ${fmtInt(DAYS_VALUES[1])} i ${fmtPct(exactAt(DAYS_VALUES[2]), 1)} przy ${fmtInt(DAYS_VALUES[2])} (słupki z ${fmtInt(DAYS_WORLDS)} światów różnią się od tego o kilka dziesiątych).`,
  ],
  explanation: `Krótsze okno „po” daje mniej czasu na awarię, więc odsetek graczy z awarią spada bez udziału buildu, a test McNemara widzi w tym „poprawę”. Przy pełnym oknie test naprawdę alarmuje w ${fmtPct(exactAt(DAYS_VALUES[0]), 1)} światów (poniżej ${fmtPct(ALPHA)}, bo test dokładny jest dyskretny), przy ${fmtInt(DAYS_EXPECTED)} brakujących dniach już w ${fmtPct(exactAt(DAYS_EXPECTED), 1)}, a przy ${fmtInt(DAYS_VALUES[DAYS_VALUES.length - 1])} w ${fmtPct(exactAt(DAYS_VALUES[DAYS_VALUES.length - 1]), 1)}; słupki z symulacji pokazują wartości bliskie tym. Okna „przed” i „po” muszą mieć tę samą długość (zob. 10.8).`,
});

// ───────────────────────────── wybór: które dane wymagają testu McNemara ─────────────────────────────

const M = { testers: 200, sessions: 500, players: 50, third: 10, builds: 3 };

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.C5-z4',
  title: 'Które dane wymagają testu McNemara?',
  prompt: 'Który z czterech zestawów danych trzeba przeliczyć testem McNemara?',
  options: [
    { id: 'a', text: `${fmtCount(M.testers, 'tester', 'testerzy', 'testerów')}, w obu buildach ci sami: każdy próbował ukończyć zadanie i wynik zapisano jako tak/nie, raz na buildzie 1.4 i raz na buildzie 1.5.`, correct: true, why: 'Ci sami ludzie, dwa warunki, wynik tak/nie: powstaje tabela zmian 2 × 2 i liczą się ci testerzy, którzy zmienili wynik.' },
    { id: 'b', text: `${fmtInt(M.sessions)} sesji przed buildem i ${fmtInt(M.sessions)} innych sesji po buildzie, w każdej awaria tak/nie.`, correct: false, why: 'Kusi, bo to „przed i po” z wynikiem tak/nie. Ale to różne sesje, które nie tworzą par, więc grupy są niezależne i wystarczy test dwóch odsetków albo chi-kwadrat 2 × 2 (8.B10, 8.B11).' },
    { id: 'c', text: `${fmtInt(M.players)} graczy, dla każdego średni czas klatki w ms przed buildem i po buildzie.`, correct: false, why: 'Kusi, bo to ci sami gracze przed i po. Ale wynik jest liczbą w ms, nie tak/nie. Dla par z liczbami służą test t dla par albo Wilcoxon (8.C1, 8.C2).' },
    { id: 'd', text: `${fmtInt(M.third)} testerów, każdy na ${fmtInt(M.builds)} buildach, w każdym awaria tak/nie.`, correct: false, why: 'Kusi, bo to ci sami testerzy i wynik tak/nie. Ale warunków jest więcej niż dwa, a McNemar porównuje dokładnie dwa. Dla wielu warunków służy test Q Cochrana (8.D7).' },
  ],
  hints: [
    'Zapytaj dwa razy: czy to ci sami ludzie w obu pomiarach i czy wynik to tak/nie?',
    'Test McNemara potrzebuje dokładnie dwóch warunków i wyniku tak/nie u tych samych jednostek.',
    'Tylko jeden zestaw spełnia wszystkie trzy wymagania naraz: te same osoby, dwa warunki, wynik tak/nie.',
  ],
  explanation: 'Test McNemara pasuje do tych samych jednostek zmierzonych dwa razy wynikiem tak/nie. Inne zestawy wyglądają podobnie, ale łamią jeden z warunków: pary (sesje), rodzaj wyniku (ms) albo liczbę warunków (trzy buildy).',
  samples: { correct: ['a'], wrong: ['b'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.C5-z1', '8.C5-z2', '8.C5-z3', '8.C5-z4'];
