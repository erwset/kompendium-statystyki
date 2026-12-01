/**
 * Lekcja 8.G5 — zadania: trzy stałe (policz γ ręcznie, znajdź błąd, złam „stały poziom” trendem).
 * Liczby z danych zadań liczone tu z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, Task } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { ALPHA, LEVEL, SERIES_A, SERIES_B, STREAM_TASK3, TASK3_DAYS, TASK3_MEMORY, TASK3_THRESHOLD, TASK3_WORLDS, TREND_VALUES, analyse, trendWorlds } from './model';
import { pAdfText, pKpssText } from './scene';

const sum = (xs: readonly number[]): number => xs.reduce((s, v) => s + v, 0);

// ───────────────────────────── stałe 1: policz γ ręcznie ─────────────────────────────

export const Z1 = [20, 22, 21, 20, 18, 19, 19];
const yesterday = Z1.slice(0, -1);
const change = Z1.slice(1).map((v, i) => v - Z1[i]);
const meanYesterday = sum(yesterday) / yesterday.length;
const dev = yesterday.map((v) => v - meanYesterday);
const products = dev.map((d, i) => d * change[i]);
const squares = dev.map((d) => d * d);
const gamma1 = sum(products) / sum(squares);
const list = (xs: readonly number[]): string => xs.map((v) => fmtNum(v)).join(', ');

const handResult: TestResult = { test: 'df-recznie', name: 'prosty Dickey–Fuller (γ)', statistic: gamma1, statisticName: 'γ', pValue: NaN, alternative: 'less', effects: [], steps: [], warnings: [] };

const byHand = byHandTask({
  id: '8.G5-z1',
  title: 'Policz γ ręcznie',
  prompt: `${fmtInt(Z1.length)} dni czasu klatki: ${Z1.map((v) => `${fmtNum(v)} ms`).join(', ')}. **Policz γ**: nachylenie prostej „zmiana dziś” względem „odchylenie poziomu wczoraj”. Zmiana dziś = dziś − wczoraj, odchylenie = poziom wczoraj − średnia poziomów wczoraj, a γ to suma iloczynów (odchylenie × zmiana) podzielona przez sumę kwadratów odchyleń.`,
  result: handResult,
  answer: gamma1,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `Poziomy wczoraj (${fmtInt(yesterday.length)} dni): ${list(yesterday)}; ich średnia = ${fmtNum(sum(yesterday))} / ${fmtInt(yesterday.length)} = ${fmtNum(meanYesterday)}.`,
    `Odchylenia wczoraj: ${list(dev)}. Zmiany dziś: ${list(change)}.`,
    `Iloczyny odchylenie × zmiana: ${list(products)}, suma ${fmtNum(sum(products))}. Kwadraty odchyleń: ${list(squares)}, suma ${fmtNum(sum(squares))}.`,
    `γ = suma iloczynów / suma kwadratów = ${fmtNum(sum(products))} / ${fmtNum(sum(squares))} = ${fmtNum(gamma1)}.`,
  ],
  mistakes: [
    { value: sum(products) / yesterday.length, message: 'Dzielnikiem jest suma kwadratów odchyleń, a nie liczba par. Odchylenia podnieś do kwadratu i dodaj.' },
    { value: -gamma1, message: 'Znak się zgubił. Dzień po wychyleniu w górę zmiana jest w dół, więc iloczyn takiej pary jest ujemny.' },
    { value: sum(products), message: 'To sam licznik. Brakuje dzielenia przez sumę kwadratów odchyleń.' },
  ],
  hints: [`Wypisz pary (poziom wczoraj, zmiana dziś): jest ich ${fmtInt(yesterday.length)}.`, `Średnia poziomów wczoraj to ${fmtNum(meanYesterday)}; od niej liczysz odchylenia.`, `γ = ${fmtNum(sum(products))} / ${fmtNum(sum(squares))} = ${fmtNum(gamma1)}`],
  explanation: `Odczyt: γ = ${fmtNum(gamma1)} znaczy, że ${fmtPct(-gamma1)} wychylenia wraca następnego dnia. Dalej jak w karcie: tau = γ / błąd γ i porównanie z tablicą Dickeya–Fullera.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const A = analyse(SERIES_A);
const B = analyse(SERIES_B);
const half = SERIES_B.length / 2;
const drop = sum(SERIES_B.slice(0, half)) / half - sum(SERIES_B.slice(half)) / half;

const findError = findErrorTask({
  id: '8.G5-z2',
  context: `Notatka analityka o dwóch szeregach z ${fmtInt(SERIES_B.length)} dni: liczbie aktywnych graczy (B) i czasie klatki w Arenie (A). Wdrożenie weszło po pierwszych ${fmtInt(half)} dniach.`,
  segments: [
    {
      text: `ADF na liczbie graczy: ${pAdfText(B)}, więc szereg na pewno błądzi.`,
      isError: true,
      why: 'Brak odrzucenia to brak dowodu (zob. 7.12), a nie dowód błądzenia. Trzeba jeszcze KPSS i wykresu; przy tak krótkim szeregu ADF jest słaby.',
    },
    {
      text: `KPSS na liczbie graczy odrzuca stały poziom (${pKpssText(B)}), a ADF nie odrzuca błądzenia — razem: liczba graczy nie ma stałego poziomu.`,
      isError: false,
      why: 'Dobrze: oba testy wskazują to samo z dwóch stron. ADF nie ma dowodu na powrót do poziomu, KPSS ma dowód na brak stałego poziomu. Czy to błądzenie, czy trend, para testów w wersji „ze stałą” nie rozstrzygnie, ale do porównania „przed” i „po” wystarczy wiedzieć, że stałego poziomu nie ma.',
    },
    {
      text: `Średnia graczy po wdrożeniu spadła o ${fmtFixed(drop, 0)}, więc wdrożenie odstraszyło graczy.`,
      isError: true,
      why: 'W szeregu bez stałego poziomu poziom dryfuje, więc różnica średnich dwóch połówek bywa duża bez żadnej przyczyny. Porównuj zmiany dzień do dnia albo użyj grupy kontrolnej.',
    },
    {
      text: `Czas klatki: ADF odrzuca (${pAdfText(A)}), KPSS nie (${pKpssText(A)}) — ma stały poziom.`,
      isError: false,
      why: 'Dobrze: ADF ma dowód powrotu do poziomu, a KPSS nie ma dowodu na jego brak.',
    },
  ],
  correctReasoning: 'Brak odrzucenia w ADF nie dowodzi błądzenia; dopiero zgodność z KPSS, który odrzuca stały poziom, każe uznać, że liczba graczy nie ma stałego poziomu. A spadek średniej takiego szeregu nie dowodzi, że to wdrożenie.',
  hints: ['W każdym zdaniu zapytaj: czy test odrzucił swoją hipotezę zerową i co wolno z tego wywnioskować?', 'Co robi błądzenie z różnicą średnich dwóch połówek szeregu?', 'Błędne są zdania pierwsze i trzecie: brak odrzucenia nie dowodzi błądzenia, a spadek średniej szeregu bez stałego poziomu nie dowodzi działania wdrożenia.'],
  explanation: 'Dwa typowe skróty: czytanie „ADF nie odrzucił” jako „szereg błądzi” oraz porównywanie średnich „przed” i „po” w szeregu, który nie ma poziomu.',
});

// ───────────────────────────── stałe 3: złam „stały poziom” ─────────────────────────────

const worldsMemo = new Map<number, ReturnType<typeof trendWorlds>>();
function worldsFor(env: Env): ReturnType<typeof trendWorlds> {
  let w = worldsMemo.get(env.seed);
  if (!w) {
    w = trendWorlds(env.rng(STREAM_TASK3));
    worldsMemo.set(env.seed, w);
  }
  return w;
}
const trendText = (v: number): string => fmtFixed(v, 2);

const breakAssumption = breakAssumptionTask({
  id: '8.G5-z3',
  title: 'Złam „stały poziom” trendem',
  prompt: `${fmtInt(TASK3_DAYS)} dni czasu klatki: szum z pamięcią ${fmtNum(TASK3_MEMORY)} wokół ${fmtInt(LEVEL)} ms **plus** powolny trend. Szereg nie błądzi: wraca do linii trendu. Znajdź **najmniejszy** trend (ms na dzień), przy którym test ADF w wersji ze stałą (bez trendu) w ponad ${fmtPct(TASK3_THRESHOLD)} szeregów nie odrzuca błądzenia, choć szereg nie błądzi.`,
  param: { id: 'trend', label: 'trend (ms na dzień)', values: TREND_VALUES, format: trendText, help: 'O tyle rośnie czas klatki z każdym dniem.' },
  rates: (env) => worldsFor(env).adfMisses,
  threshold: TASK3_THRESHOLD,
  pick: 'smallest',
  expected: 0.02,
  worlds: TASK3_WORLDS,
  rateName: 'ADF nie odrzuca błądzenia',
  readouts: (value, env) => {
    const k = TREND_VALUES.indexOf(value);
    const r = worldsFor(env).kpssRejects[k];
    return [{ label: 'KPSS ze stałym poziomem odrzuca w', text: fmtPct(r, 1), value: r }];
  },
  hints: [
    'Przy trendzie 0 ADF też bywa niepewny: spójrz, ile wynosi odsetek bez żadnego trendu.',
    'Trend odsuwa szereg od jednej średniej, więc wygląda, jakby nie wracał do poziomu.',
    `Przejście przez próg leży między ${trendText(TREND_VALUES[1])} a ${trendText(TREND_VALUES[2])}.`,
  ],
  explanation: `Trend odsuwa szereg od jednej średniej, więc ADF ze stałą bierze go za brak powrotu do poziomu: przy ${trendText(0.02)} ms na dzień szereg przez ${fmtInt(TASK3_DAYS)} dni przesuwa się o ${fmtNum(0.02 * TASK3_DAYS, 1)} ms. Odczyt pod słupkiem pokazuje, że KPSS ze stałym poziomem też coraz częściej odrzuca. Przy trendzie wybierz wersję testów „ze stałą i trendem” (próg ${fmtPct(ALPHA)}).`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [];
export const TASK_ORDER = ['8.G5-z1', '8.G5-z2', '8.G5-z3'];
