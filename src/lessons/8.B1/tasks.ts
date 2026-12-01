/**
 * Lekcja 8.B1 — zadania: trzy stałe (fabryki szablonu karty) + najmniejsze możliwe p i kolejność kroków karty.
 * Wszystkie liczby liczone tutaj z tych samych stałych i funkcji co karta.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, NumericTask, OrderTask, Task } from '../../engine/types';
import { choose } from '../../stats/prob';
import {
  AFTER,
  ALPHA,
  BEFORE,
  MEAN_RESULT,
  MEDIAN_RESULT,
  SPREAD_EQUAL,
  SPREAD_EQUAL_WORLDS,
  SPREAD_N_AFTER,
  SPREAD_N_BEFORE,
  SPREAD_RATIOS,
  SPREAD_SHUFFLES,
  SPREAD_THRESHOLD,
  SPREAD_WORLDS,
  STREAM_SPREAD,
  detailsOf,
  exactTest,
  minExactP,
  spreadRates,
  statOf,
} from './model';

const list = (xs: readonly number[]): string => xs.map((x) => fmtNum(x, 1)).join('; ');
const sorted = (xs: readonly number[]): number[] => [...xs].sort((a, b) => a - b);
const midPair = (xs: readonly number[]): [number, number] => {
  const s = sorted(xs);
  return [s[s.length / 2 - 1], s[s.length / 2]];
};

// ───────────────────────────── stałe 1: policz miarę jednego podziału ─────────────────────────────

export const Z1_AFTER = [19.4, 17.3, 21.5, 33.0, 18.9, 22.8, 20.1, 17.9];
export const Z1_BEFORE = [...BEFORE, ...AFTER].filter((v) => !Z1_AFTER.includes(v));
const z1 = exactTest(Z1_BEFORE, Z1_AFTER, 'mediana');
const z1MedA = statOf(Z1_AFTER, 'mediana');
const z1MedB = statOf(Z1_BEFORE, 'mediana');
const [a4, a5] = midPair(Z1_AFTER);
const [b4, b5] = midPair(Z1_BEFORE);

const byHand = byHandTask({
  id: '8.B1-z1',
  title: 'Różnica median w jednym podziale',
  prompt: `Jedno tasowanie ${fmtInt(BEFORE.length + AFTER.length)} sesji Warsztatu przydzieliło do „po” sesje ${list(Z1_AFTER)} ms, a do „przed” pozostałe: ${list(Z1_BEFORE)} ms. Ile wynosi różnica median po − przed w tym podziale (ms)?`,
  result: z1,
  digits: 2,
  tolerance: 0.01,
  unit: 'ms',
  solution: [
    `Po w szeregu: ${list(sorted(Z1_AFTER))}; mediana = (${fmtNum(a4, 1)} + ${fmtNum(a5, 1)}) / 2 = ${fmtFixed(z1MedA, 2)}.`,
    `Przed w szeregu: ${list(sorted(Z1_BEFORE))}; mediana = (${fmtNum(b4, 1)} + ${fmtNum(b5, 1)}) / 2 = ${fmtFixed(z1MedB, 2)}.`,
    `różnica = mediana po − mediana przed = ${fmtFixed(z1MedA, 2)} − ${fmtFixed(z1MedB, 2)} = ${fmtFixed(z1MedA - z1MedB, 2)} ms.`,
  ],
  mistakes: [
    { value: z1MedB - z1MedA, message: 'Odwrotna kolejność: liczymy „po − przed”, a nie „przed − po”.' },
    { value: MEAN_RESULT.statistic, message: 'To różnica średnich z prawdziwego podziału. Zadanie pyta o medianę w nowym podziale.' },
    { value: z1MedA, message: 'To sama mediana grupy „po”. Brakuje odjęcia mediany „przed”.' },
  ],
  hints: [
    'Najpierw ustaw każdą grupę w szereg od najmniejszej.',
    `Przy ${fmtInt(Z1_AFTER.length)} wartościach mediana to średnia ${fmtInt(Z1_AFTER.length / 2)}. i ${fmtInt(Z1_AFTER.length / 2 + 1)}. wartości w szeregu.`,
    `mediana po − mediana przed = ${fmtFixed(z1MedA, 2)} − ${fmtFixed(z1MedB, 2)} = ${fmtFixed(z1MedA - z1MedB, 2)} ms`,
  ],
  explanation: 'W tym podziale sesje szybkie i wolne wymieszały się w obu grupach, więc różnica median jest mała. Takich podziałów jest najwięcej — dlatego rozkład permutacyjny skupia się wokół zera.',
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const MED = detailsOf(MEDIAN_RESULT);
const FRAMES = 120_000;
const plusOne = (MED.extreme + 1) / (MED.total + 1);

const findError = findErrorTask({
  id: '8.B1-z4',
  context: `Notatka analityka po teście permutacyjnym dla Warsztatu (${fmtInt(BEFORE.length)} + ${fmtInt(AFTER.length)} sesji przed i po buildzie).`,
  segments: [
    { text: `${fmtInt(BEFORE.length)} + ${fmtInt(AFTER.length)} sesji, miara: mediana, ustalona w planie analizy.`, isError: false, why: 'Dobrze: miara wybrana przed danymi, z pytania o typową sesję.' },
    {
      text: `p = (${fmtInt(MED.extreme)} + 1) / (${fmtInt(MED.total)} + 1) = ${fmtFixed(plusOne, 4)}.`,
      isError: true,
      why: `Przy wyliczeniu wszystkich podziałów prawdziwy podział już jest w mianowniku: p = ${fmtInt(MED.extreme)} / ${fmtInt(MED.total)} = ${fmtFixed(MEDIAN_RESULT.pValue, 4)}. „+1” dotyczy losowych tasowań — liczba prawie ta sama, ale zapis zdradza pomylenie trybów.`,
    },
    { text: `Przetasowałem ${fmtInt(FRAMES)} klatek z tych ${fmtInt(BEFORE.length + AFTER.length)} sesji, żeby p było dokładniejsze.`, isError: true, why: 'Jednostką są sesje (zob. 7.1). Klatki jednej sesji nie są niezależne, więc tasowanie klatek udaje dużo więcej danych, niż jest — p wychodzi fałszywie małe.' },
    { text: `Średnia dała p = ${fmtFixed(MEAN_RESULT.pValue, 2)}, mediana ${fmtFixed(MEDIAN_RESULT.pValue, 3)} — raportuję medianę, bo tak było w planie, i podaję obie liczby.`, isError: false, why: 'Dobrze: miara z planu, a druga liczba podana jawnie — czytelnik widzi obie.' },
  ],
  correctReasoning: `p = ${fmtInt(MED.extreme)} / ${fmtInt(MED.total)} = ${fmtFixed(MEDIAN_RESULT.pValue, 4)} (bez „+1”, bo wyliczyliśmy wszystkie podziały); tasujemy całe sesje, nie klatki. Reszta notatki jest poprawna.`,
  hints: ['Czym różni się wyliczenie wszystkich podziałów od losowania tasowań?', 'Co jest jednostką, którą wolno tasować?', 'Błędne są zdania o „+1” i o tasowaniu klatek.'],
  explanation: '„+1” należy do wersji losowej (prawdziwy podział dokładamy do wylosowanych). Tasowanie klatek zamiast sesji to pseudoreplikacja.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const spreadMemo = new Map<number, { unequal: number[]; equal: number[] }>();
export function spreadFor(env: Env): { unequal: number[]; equal: number[] } {
  let r = spreadMemo.get(env.seed);
  if (!r) {
    r = { unequal: spreadRates(env.rng(STREAM_SPREAD), SPREAD_N_BEFORE, SPREAD_N_AFTER), equal: spreadRates(env.rng(STREAM_SPREAD + 1), SPREAD_EQUAL, SPREAD_EQUAL, SPREAD_EQUAL_WORLDS) };
    spreadMemo.set(env.seed, r);
  }
  return r;
}

const breakAssumption = breakAssumptionTask({
  id: '8.B1-z3',
  prompt: `Świat bez efektu: ${fmtCount(SPREAD_N_BEFORE, 'sesja', 'sesje', 'sesji')} „przed” (odchylenie 1 ms) i ${fmtInt(SPREAD_N_AFTER)} „po”, miara średnia, test permutacyjny z ${fmtInt(SPREAD_SHUFFLES)} tasowaniami. Znajdź **najmniejszy** stosunek rozrzutów „po / przed”, przy którym test alarmuje w ponad ${fmtPct(SPREAD_THRESHOLD)} światów.`,
  param: { id: 'ratio', label: 'rozrzut po / rozrzut przed', values: SPREAD_RATIOS, format: (v) => fmtNum(v, 1) },
  rates: (env) => spreadFor(env).unequal,
  threshold: SPREAD_THRESHOLD,
  pick: 'smallest',
  expected: 2,
  worlds: SPREAD_WORLDS,
  rateName: 'fałszywe alarmy',
  readouts: (value, env) => {
    const k = SPREAD_RATIOS.indexOf(value);
    const e = spreadFor(env).equal[k];
    return [{ label: `to samo przy równych grupach ${fmtInt(SPREAD_EQUAL)} + ${fmtInt(SPREAD_EQUAL)}`, text: fmtPct(e, 1), value: e }];
  },
  hints: [
    `Przy stosunku 1 wymienialność zachodzi — odsetek jest bliski nominalnych ${fmtPct(ALPHA)}.`,
    'Najgorszy przypadek: mała grupa z dużym rozrzutem.',
    `Przejście przez próg leży między ${fmtNum(SPREAD_RATIOS[1], 1)} a ${fmtNum(SPREAD_RATIOS[2], 1)}.`,
  ],
  explanation: `Tasowanie przenosi duży rozrzut małej grupy na dużą — rozkład permutacyjny wychodzi za wąski i wynik częściej wypada w ogonie. Przy równych grupach (odczyt obok) odsetek zostaje blisko ${fmtPct(ALPHA)}: tasowanie miesza rozrzuty po równo.`,
});

// ───────────────────────────── najmniejsze możliwe p ─────────────────────────────

const Z2_N = 4;
const z2Parts = choose(2 * Z2_N, Z2_N);
const z2Num = Array.from({ length: Z2_N }, (_, i) => 2 * Z2_N - i);
const z2Den = Array.from({ length: Z2_N }, (_, i) => Z2_N - i);
const prod = (xs: number[]): number => xs.reduce((a, b) => a * b, 1);
const z2Answer = minExactP(Z2_N, Z2_N);

const minP: NumericTask = {
  kind: 'liczbowe',
  id: '8.B1-z2',
  title: 'Najmniejsze możliwe p',
  prompt: `Dwie grupy po ${fmtInt(Z2_N)} sesje. Ile wynosi **najmniejsza możliwa** wartość p dwustronnego testu permutacyjnego, który wylicza wszystkie podziały? Podaj trzy miejsca po przecinku.`,
  answer: z2Answer,
  tolerance: 0.001,
  answerText: fmtFixed(z2Answer, 3),
  mistakes: [
    { value: 1 / z2Parts, tolerance: 0.001, message: 'To jedna strona. Dwustronnie skrajne są dwa podziały: wszystkie szybkie sesje w jednej grupie albo w drugiej.' },
    { value: 1 / 2 ** (2 * Z2_N), tolerance: 0.0005, message: `Liczba 2 do potęgi ${fmtInt(2 * Z2_N)} liczy wszystkie przydziały etykiet, także takie, w których jedna grupa jest pusta. Liczebności grup zostają: ${fmtInt(Z2_N)} + ${fmtInt(Z2_N)}.` },
  ],
  hints: [
    `Najpierw policz podziały ${fmtInt(2 * Z2_N)} sesji na ${fmtInt(Z2_N)} + ${fmtInt(Z2_N)} (zob. 2.8).`,
    'Ile podziałów jest najbardziej skrajnych, gdy liczą się obie strony?',
    `p = 2 / ${fmtInt(z2Parts)} = ${fmtFixed(z2Answer, 3)}`,
  ],
  solution: [
    `liczba podziałów = liczba wyborów ${fmtInt(Z2_N)} z ${fmtInt(2 * Z2_N)} = (${z2Num.map((v) => fmtInt(v)).join(' × ')}) / (${z2Den.map((v) => fmtInt(v)).join(' × ')}) = ${fmtInt(prod(z2Num))} / ${fmtInt(prod(z2Den))} = ${fmtInt(z2Parts)}`,
    'Najbardziej skrajne są dwa podziały: wszystkie szybkie sesje w „po” albo wszystkie szybkie sesje w „przed”.',
    `najmniejsze p = 2 / ${fmtInt(z2Parts)} = ${fmtFixed(z2Answer, 3)}`,
  ],
  explanation: `Nawet przy ogromnej różnicy test ${fmtInt(Z2_N)} + ${fmtInt(Z2_N)} nie zejdzie poniżej ${fmtFixed(z2Answer, 3)}. Przy ${fmtInt(Z2_N - 1)} + ${fmtInt(Z2_N - 1)} granica to ${fmtFixed(minExactP(Z2_N - 1, Z2_N - 1), 3)} — powyżej ${fmtPct(ALPHA)}, więc taki test nigdy nie zaalarmuje.`,
  samples: { correct: fmtFixed(z2Answer, 3), wrong: fmtFixed(1 / z2Parts, 3) },
};

// ───────────────────────────── kolejność kroków karty ─────────────────────────────

const order: OrderTask = {
  kind: 'kolejnosc',
  id: '8.B1-z5',
  title: 'Kroki karty testu permutacyjnego',
  prompt: 'Ułóż kroki karty testu permutacyjnego w kolejności.',
  items: [
    { id: 'miara', text: 'Ustal miarę i stronę testu, zanim zobaczysz dane.', why: 'Miara wybrana po wyniku to ogród rozwidlających się ścieżek: p traci znaczenie.' },
    { id: 'wynik', text: 'Policz miarę na prawdziwym podziale.', why: 'To liczba, którą porównamy ze światem bez efektu.' },
    { id: 'podzialy', text: 'Wypisz wszystkie podziały jednostek na grupy (albo wylosuj tysiące).', why: 'Każdy podział to jeden możliwy świat, w którym etykiety nic nie znaczą.' },
    { id: 'rozklad', text: 'Policz miarę dla każdego podziału — to rozkład permutacyjny.', why: 'Rozkład pokazuje, jakie różnice daje sam przypadek podziału.' },
    { id: 'p', text: 'Policz odsetek podziałów co najmniej tak skrajnych jak prawdziwy.', why: 'To wartość p: jak często przypadek daje taki wynik.' },
    { id: 'efekt', text: 'Podaj wielkość efektu z przedziałem.', why: 'Wartość p nie mówi, ile się zmieniło.' },
  ],
  hints: ['Pierwszy krok dzieje się przed spojrzeniem w dane.', 'Rozkład permutacyjny powstaje z podziałów, a wartość p — z rozkładu.', 'miara → wynik → podziały → rozkład → p → efekt.'],
  explanation: 'Typowa pomyłka to wybór miary dopiero po policzeniu p — wtedy pierwszy krok ląduje na końcu i test traci sens.',
  samples: { correct: ['miara', 'wynik', 'podzialy', 'rozklad', 'p', 'efekt'], wrong: ['wynik', 'podzialy', 'rozklad', 'p', 'miara', 'efekt'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [minP, order];
export const TASK_ORDER = ['8.B1-z1', '8.B1-z2', '8.B1-z3', '8.B1-z4', '8.B1-z5'];
