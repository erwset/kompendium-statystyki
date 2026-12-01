/**
 * Lekcja 8.F4 — zadania: trzy stałe (fabryki szablonu karty) + zadanie z przeliczaniem t na korelację.
 * Liczby z danych zadań liczone tutaj z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, stepOf, type FixedTasks } from '../../engine/testCard';
import type { Env, NumericTask, Task } from '../../engine/types';
import { mean } from '../../stats/describe';
import { cohensD, pointBiserialTest } from '../../stats/htest';
import {
  ALPHA, BREAK_EXPECTED, BREAK_FAIL, BREAK_MULTS, BREAK_OK, BREAK_SD_MS, BREAK_THRESHOLD, BREAK_WORLDS, STREAM_BREAK, Z1_FAIL, Z1_OK, Z4_DF, Z4_T,
  breakWorlds, dFromR, lessonData, pbTest, rFromD, rFromT, sdN, studentOf, type BreakRates,
} from './model';

const ms1 = (xs: number[]): string => fmtList(xs.map((x) => `${fmtFixed(x, 1)} ms`));
const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

// ───────────────────────────── stałe 1: policz korelację ręcznie ─────────────────────────────

const z1 = pointBiserialTest([...Z1_FAIL, ...Z1_OK], [...Z1_FAIL.map(() => 1), ...Z1_OK.map(() => 0)]);
const z1All = [...Z1_FAIL, ...Z1_OK];
const z1n = z1All.length;
const z1m1 = mean(Z1_FAIL);
const z1m0 = mean(Z1_OK);
const z1diff = z1m1 - z1m0;
const z1sd = sdN(z1All);
const z1var = z1sd * z1sd;
const z1p1 = Z1_FAIL.length / z1n;
const z1p0 = Z1_OK.length / z1n;
const z1root = Math.sqrt(z1p1 * z1p0);
const z1base = z1diff / z1sd;

const byHand = byHandTask({
  id: '8.F4-z1',
  prompt: `${fmtCount(z1n, 'sesja', 'sesje', 'sesji')} na Tarasie. Z awarią: ${ms1(Z1_FAIL)}. Bez awarii: ${ms1(Z1_OK)}. Odchylenie wszystkich sesji (dzielone przez liczbę sesji) wynosi ${fmtFixed(z1sd, 3)} ms. Policz korelację punktowo-dwuseryjną (awaria = 1).`,
  result: z1,
  digits: 3,
  tolerance: 0.01,
  solution: [
    `Średnie grup: z awarią ${fmtNum(z1m1, 3)} ms, bez awarii ${fmtNum(z1m0, 3)} ms; różnica ${fmtNum(z1m1, 3)} − ${fmtNum(z1m0, 3)} = ${fmtNum(z1diff, 3)} ms.`,
    `Udziały grup: z awarią ${fmtInt(Z1_FAIL.length)} z ${fmtInt(z1n)}, bez awarii ${fmtInt(Z1_OK.length)} z ${fmtInt(z1n)}; pierwiastek z iloczynu udziałów = ${fmtFixed(z1root, 4)}.`,
    `korelacja = różnica / odchylenie wszystkich × pierwiastek z udziałów = ${fmtNum(z1diff, 3)} / ${fmtFixed(z1sd, 3)} × ${fmtFixed(z1root, 4)} = ${fmtFixed(z1.statistic, 3)}.`,
  ],
  mistakes: [
    { value: z1base, message: 'Brakuje czynnika z udziałami grup: różnicę dzielimy przez odchylenie, a potem mnożymy przez pierwiastek z (udział awarii × udział bez awarii).' },
    { value: z1base * Math.sqrt(z1p1), message: 'Pod pierwiastkiem stoi iloczyn obu udziałów (z awarią i bez awarii), a nie sam udział jednej grupy.' },
    { value: (z1diff / z1var) * z1root, message: 'Dzielimy przez odchylenie wszystkich sesji, nie przez jego kwadrat (wariancję).' },
  ],
  hints: [
    'Zacznij od średniego czasu klatki w każdej z dwóch grup.',
    `Średnie grup to ${fmtNum(z1m1, 3)} ms i ${fmtNum(z1m0, 3)} ms. Udziały grup to ${fmtInt(Z1_FAIL.length)} z ${fmtInt(z1n)} i ${fmtInt(Z1_OK.length)} z ${fmtInt(z1n)} sesji, a pierwiastek z ich iloczynu wynosi ${fmtFixed(z1root, 4)}.`,
    `korelacja = ${fmtNum(z1diff, 3)} / ${fmtFixed(z1sd, 3)} × ${fmtFixed(z1root, 4)} = ${fmtFixed(z1.statistic, 3)}`,
  ],
  explanation: `Test na tych sesjach daje t = ${fmtFixed(stepOf(z1, 't'), 2)} przy ${fmtInt(stepOf(z1, 'df'))} stopniach swobody i p = ${fmtP(z1.pValue)}, czyli powyżej ${fmtPct(ALPHA)}. Korelacja ${fmtFixed(z1.statistic, 3)} wygląda na silną, a przy tak małej liczbie sesji wciąż mieści się w zasięgu przypadku.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const L = lessonData();
const lessonR = pbTest(L);
const lessonStudent = studentOf(L);
const lessonT = stepOf(lessonR, 't');
const lessonDiff = mean(L.fail) - mean(L.ok);
const SERVER_SHARE = 0.03;
/** d Cohena na Tarasie (różnica / odchylenie łączne, jak w kroku „Wielkość efektu”). */
const tarasD = cohensD(L.ok, L.fail).value;
/** Korelacja, jaką przy 3% awarii daje ten sam efekt co na Tarasie — wniosek „związek słabszy” jest wtedy fałszywy. */
const SERVER_R = Number(rFromD(tarasD, SERVER_SHARE).toFixed(2));
const serverD = dFromR(SERVER_R, SERVER_SHARE);

const findError = findErrorTask({
  id: '8.F4-z2',
  context: 'Notatka analityka po sprawdzeniu awarii na Tarasie.',
  segments: [
    {
      text: `Korelacja awarii z czasem klatki wyszła ${fmtFixed(lessonR.statistic, 3)} (p = ${fmtP(lessonR.pValue)}), a niezależnie test t dał p = ${fmtP(lessonStudent.pValue)} — to dwa dowody, że awarie idą z wolną klatką.`,
      isError: true,
      why: `To ten sam test zapisany dwa razy: t z korelacji i t Studenta to ${fmtFixed(lessonT, 2)} w obu, więc p też jest to samo. Drugi wynik niczego nie potwierdza.`,
    },
    { text: 'Awarię zakodowałem jako jedynkę, brak awarii jako zero.', isError: false, why: 'Dobrze: zamiana kodów zmieniłaby tylko znak korelacji, a t i p zostałyby takie same, więc warto napisać, jakiego kodowania użyto.' },
    {
      text: `Na drugim serwerze awarii jest ${fmtPct(SERVER_SHARE)}, korelacja wyszła ${fmtFixed(SERVER_R, 2)}, więc tam związek jest ${krotnie(lessonR.statistic / SERVER_R)} słabszy niż na Tarasie.`,
      isError: true,
      why: `Niski udział awarii sam obniża korelację. Przy ${fmtPct(SERVER_SHARE)} awarii korelacja ${fmtFixed(SERVER_R, 2)} odpowiada d Cohena ≈ ${fmtFixed(serverD, 2)}, czyli praktycznie tyle samo co na Tarasie (${fmtFixed(tarasD, 2)}). Porównuj różnicę w ms albo d.`,
    },
    { text: `Obok podałem różnicę średnich ${fmtNum(lessonDiff, 1)} ms.`, isError: false, why: 'Dobrze: różnica w ms mówi, jak duży jest efekt, a korelacja zależy jeszcze od udziału awarii.' },
  ],
  correctReasoning: `Korelacja i test t dają to samo t (${fmtFixed(lessonT, 2)}) i to samo p (${fmtP(lessonR.pValue)}), więc to jeden dowód. Przy ${fmtPct(SERVER_SHARE)} awarii korelacja ${fmtFixed(SERVER_R, 2)} odpowiada d ≈ ${fmtFixed(serverD, 2)}, praktycznie tyle samo co na Tarasie (${fmtFixed(tarasD, 2)}), więc związek na drugim serwerze wcale nie jest słabszy. Reszta notatki jest poprawna.`,
  hints: [
    'Zastanów się, ile różnych testów stoi za dwoma wynikami z notatki.',
    'Od czego zależy korelacja, gdy jedna z kolumn to tak/nie?',
    'Błędne są zdania o dwóch dowodach i o słabszym związku na drugim serwerze.',
  ],
  explanation: 'Dwa typowe skróty: liczenie korelacji z kolumną 0/1 i testu t jako dwóch niezależnych dowodów oraz porównywanie korelacji przy różnym udziale awarii zamiast różnicy w ms.',
});

// ───────────────────────────── stałe 3: złam równość rozrzutów ─────────────────────────────

const breakMemo = new Map<number, BreakRates>();
function ratesFor(env: Env): BreakRates {
  let r = breakMemo.get(env.seed);
  if (!r) {
    r = breakWorlds(env.rng(STREAM_BREAK), BREAK_WORLDS);
    breakMemo.set(env.seed, r);
  }
  return r;
}
const multText = (v: number): string => `×${fmtNum(v, 1)}`;

const breakAssumption = breakAssumptionTask({
  id: '8.F4-z3',
  prompt: `Na Tarasie jest ${sessions(BREAK_OK)} bez awarii (rozrzut ${fmtNum(BREAK_SD_MS, 1)} ms) i ${sessions(BREAK_FAIL)} z awarią. Obie grupy mają tę samą prawdziwą średnią, więc związku nie ma. Suwak „rozrzut w sesjach z awarią” mnoży rozrzut małej grupy. Znajdź **najmniejsze** ustawienie, przy którym test korelacji daje fałszywy alarm w więcej niż ${fmtPct(BREAK_THRESHOLD)} światów.`,
  param: { id: 'mnoznik', label: 'rozrzut w sesjach z awarią', values: BREAK_MULTS, format: multText },
  rates: (env) => ratesFor(env).corr,
  threshold: BREAK_THRESHOLD,
  pick: 'smallest',
  expected: BREAK_EXPECTED,
  worlds: BREAK_WORLDS,
  rateName: 'fałszywe alarmy testu korelacji',
  readouts: (value, env) => {
    const k = BREAK_MULTS.indexOf(value);
    const w = ratesFor(env).welch[k];
    return [{ label: 'fałszywe alarmy testu Welcha (te same światy)', text: fmtPct(w, 1), value: w }];
  },
  hints: [
    `Przy rozrzucie ${multText(BREAK_MULTS[0])} odsetek jest bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Test korelacji to test t ze wspólnym rozrzutem obu grup, a mała grupa z większym rozrzutem go oszukuje.',
    `Odsetek przekracza próg między ustawieniami ${multText(BREAK_MULTS[1])} i ${multText(BREAK_MULTS[2])}.`,
  ],
  explanation: `Test korelacji, tak jak test t Studenta, zakłada jeden wspólny rozrzut. Gdy mała grupa jest bardziej rozrzucona, jej średnia jest mniej pewna, niż test sądzi, i t zbyt często przekracza granicę. Test Welcha liczy rozrzut osobno dla każdej grupy i alarmuje blisko nominalnych ${fmtPct(ALPHA)} przy każdym ustawieniu (odczyt pod suwakiem).`,
});

// ───────────────────────────── dodatkowe: z t na korelację ─────────────────────────────

const z4r = rFromT(Z4_T, Z4_DF);
const z4root = Math.sqrt(Z4_T * Z4_T + Z4_DF);

const fromT: NumericTask = {
  kind: 'liczbowe',
  id: '8.F4-z4',
  title: 'Z t na korelację',
  prompt: `Raport porównuje dwie grupy sesji (${fmtInt(Z4_DF + 2)} sesji razem) testem t Studenta i podaje t = ${fmtFixed(Z4_T, 2)}. Ile wynosi korelacja punktowo-dwuseryjna tych samych danych?`,
  answer: z4r,
  tolerance: 0.005,
  answerText: fmtFixed(z4r, 3),
  mistakes: [
    { value: Z4_T / Math.sqrt(Z4_DF), message: 'Pod pierwiastkiem brakuje t do kwadratu: stoi tam suma t do kwadratu i stopni swobody.' },
    { value: Z4_T / (Z4_T * Z4_T + Z4_DF), message: 'Pierwiastek wokół sumy jest potrzebny: dzielimy przez pierwiastek z sumy, nie przez samą sumę.' },
  ],
  hints: [
    'Wzór na t z korelacji da się odwrócić.',
    'Korelacja = t podzielone przez pierwiastek z sumy: t do kwadratu plus stopnie swobody (liczba sesji − 2).',
    `korelacja = ${fmtFixed(Z4_T, 2)} / pierwiastek z (${fmtNum(Z4_T * Z4_T, 2)} + ${fmtInt(Z4_DF)}) = ${fmtFixed(Z4_T, 2)} / ${fmtFixed(z4root, 4)} = ${fmtFixed(z4r, 3)}`,
  ],
  solution: [
    `Stopnie swobody: ${fmtInt(Z4_DF + 2)} − 2 = ${fmtInt(Z4_DF)}.`,
    `korelacja = t / pierwiastek z (t² + stopnie swobody) = ${fmtFixed(Z4_T, 2)} / pierwiastek z (${fmtNum(Z4_T * Z4_T, 2)} + ${fmtInt(Z4_DF)}) = ${fmtFixed(Z4_T, 2)} / ${fmtFixed(z4root, 4)} = ${fmtFixed(z4r, 3)}.`,
  ],
  explanation: 'Ta sama relacja pozwala odczytać korelację z cudzego raportu testu t, o ile znamy liczbę sesji. Korelacja i t niosą tę samą informację.',
  samples: { correct: fmtFixed(z4r, 3), wrong: fmtFixed(Z4_T / Math.sqrt(Z4_DF), 3) },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [fromT];
export const TASK_ORDER = ['8.F4-z1', '8.F4-z2', '8.F4-z3', '8.F4-z4'];
