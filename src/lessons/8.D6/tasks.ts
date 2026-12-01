/**
 * Lekcja 8.D6 — zadania: trzy stałe (fabryki szablonu karty) + „dobierz metodę”.
 * Liczby w tekstach liczone z danych zadań i stałych modelu.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, Task } from '../../engine/types';
import { fSf } from '../../stats/dist';
import { friedmanTest } from '../../stats/htest';
import { BUILDS, EXTRA_N, EXTRA_THRESHOLD, EXTRA_VALUES, EXTRA_WORLDS, K, NOISE_BASE, STREAM_EXTRA, exactFriedmanP, extraRates, rankSums, type ExtraRates } from './model';

const fmtFactor = (n: number, k: number): number => 12 / (n * k * (k + 1));

// ───────────────────────────── stałe 1: policz Q ręcznie ─────────────────────────────

const R1 = [[3, 2, 1], [3, 2, 1], [3, 2, 1], [2, 3, 1]];
const n1 = R1.length;
const k1 = R1[0].length;
const sums1 = rankSums(R1);
const sq1 = sums1.reduce((a, s) => a + s * s, 0);
const f1 = fmtFactor(n1, k1);
const q1 = friedmanTest(R1);
const wrap = 3 * n1 * (k1 + 1);
const rowsText = R1.map((r) => `(${r.join(', ')})`).join(', ');

const byHand = byHandTask({
  id: '8.D6-z1',
  prompt: `${fmtCount(n1, 'tester', 'testerzy', 'testerów')}, ${fmtCount(k1, 'build', 'buildy', 'buildów')} (kolumny: ${BUILDS.slice(0, k1).map((b) => `build ${b}`).join(', ')}). Rangi czasu klatki w każdym wierszu, 1 = najkrótszy czas: ${rowsText}. Ile wynosi Q Friedmana (wzór z kroku o rangach)?`,
  result: q1,
  digits: 1,
  tolerance: 0.05,
  solution: [
    `Sumy rang w kolumnach: ${sums1.map((s) => fmtInt(s)).join(', ')}.`,
    `Suma kwadratów sum rang: ${sums1.map((s) => fmtInt(s * s)).join(' + ')} = ${fmtInt(sq1)}.`,
    `Współczynnik = 12 / (liczba testerów × liczba buildów × (liczba buildów + 1)) = 12 / (${fmtInt(n1)} × ${fmtInt(k1)} × (${fmtInt(k1)} + 1)) = ${fmtNum(f1, 2)}; wyraz wyrównujący = 3 × liczba testerów × (liczba buildów + 1) = 3 × ${fmtInt(n1)} × (${fmtInt(k1)} + 1) = ${fmtInt(wrap)}.`,
    `Q = współczynnik × suma kwadratów sum rang − wyraz wyrównujący = ${fmtNum(f1, 2)} × ${fmtInt(sq1)} − ${fmtInt(wrap)} = ${fmtNum(f1 * sq1 - wrap, 1)}.`,
  ],
  mistakes: [
    { value: f1 * sq1, message: 'Po wymnożeniu zostaje jeszcze wyraz wyrównujący, „3 × liczba testerów × (liczba buildów + 1)”. Bez niego wynik jest za duży o tyle, ile ten wyraz wynosi.' },
    { value: sq1 - wrap, message: 'Brakuje współczynnika 12 / (liczba testerów × liczba buildów × (liczba buildów + 1)) przed sumą kwadratów sum rang.' },
  ],
  hints: [
    'Zacznij od sum rang w każdej kolumnie osobno.',
    `Podnieś każdą sumę do kwadratu i dodaj; współczynnik przy sumie to 12 podzielone przez (liczba testerów × liczba buildów × (liczba buildów + 1)).`,
    `Q = ${fmtNum(f1, 2)} × ${fmtInt(sq1)} − ${fmtInt(wrap)}.`,
  ],
  explanation: `Rozkład chi-kwadrat o ${fmtInt(k1 - 1)} stopniach daje p = ${fmtP(q1.pValue)}. Dokładny rachunek na wszystkich ${fmtInt(6 ** n1)} układach rang daje p = ${fmtP(exactFriedmanP(sums1, n1))}. Przy ${fmtCount(n1, 'testerze', 'testerach', 'testerach')} rozkład chi-kwadrat jest tylko przybliżeniem.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_N = 12;
const E_K = 4;
const E_F = 1.08;
const E_P = fSf(E_F, E_K - 1, E_N * E_K - E_K);

const findError = findErrorTask({
  id: '8.D6-z2',
  context: 'Notatka analityka po porównaniu ustawień grafiki: czas klatki, każdy tester zagrał na każdym ustawieniu.',
  segments: [
    { text: `${fmtInt(E_N)} testerów, ${fmtInt(E_K)} ustawienia grafiki, czas klatki każdego testera w każdym ustawieniu.`, isError: false, why: 'Dobrze: to powtarzane pomiary, bo te same osoby zmierzono w więcej niż dwóch warunkach.' },
    {
      text: `Analiza wariancji jednoczynnikowa: F = ${fmtFixed(E_F, 2)}, p = ${fmtFixed(E_P, 2)}, więc ustawienia nie mają znaczenia.`,
      isError: true,
      why: `To analiza „dla grup”: traktuje ${fmtInt(E_N * E_K)} pomiarów jak od ${fmtInt(E_N * E_K)} osób, więc różnice między ${fmtInt(E_N)} testerami wpadają do szumu i przykrywają ustawienia. Tu trzeba analizy z powtarzanymi pomiarami, w której testerzy wychodzą z szumu.`,
    },
    {
      text: 'Kolejność ustawień: od najniższego do najwyższego u każdego testera.',
      isError: true,
      why: 'Stała kolejność miesza efekt ustawienia z uczeniem się i nagrzewaniem sprzętu. Kolejność trzeba losować osobno u każdego testera.',
    },
    { text: 'Jako sprawdzenie liczę jeszcze test Friedmana.', isError: false, why: 'Dobrze: Friedman liczy na rangach w wierszu i dużo słabiej reaguje na złamaną sferyczność; zgodność obu testów wzmacnia wniosek.' },
  ],
  correctReasoning: 'Analiza z powtarzanymi pomiarami (testerzy wycięci z szumu) z Friedmanem jako sprawdzeniem, a kolejność ustawień losowana osobno u każdego testera.',
  hints: ['Czy w każdym ustawieniu grają te same osoby, czy inne?', 'Zastanów się, co jeszcze zmienia się razem z kolejnością, w której tester gra.', 'Błędne są zdanie o analizie jednoczynnikowej i zdanie o kolejności ustawień.'],
  explanation: 'Dwa typowe skróty: test grup na danych, w których te same jednostki powtarzają się w każdym warunku, i stała kolejność warunków, która zamienia uczenie się w „efekt”.',
});

// ───────────────────────────── stałe 3: złam założenie (sferyczność) ─────────────────────────────

const extraMemo = new Map<number, ExtraRates>();
const extraFor = (env: Env): ExtraRates => {
  let r = extraMemo.get(env.seed);
  if (!r) {
    r = extraRates(env.rng(STREAM_EXTRA), EXTRA_WORLDS);
    extraMemo.set(env.seed, r);
  }
  return r;
};

const lastBuild = BUILDS[K - 1];
const breakAssumption = breakAssumptionTask({
  id: '8.D6-z3',
  prompt: `Świat bez efektu: ${fmtCount(EXTRA_N, 'tester', 'testerzy', 'testerów')}, ${fmtCount(K, 'build', 'buildy', 'buildów')}, szum podstawowy ${fmtNum(NOISE_BASE, 1)} ms. Suwak dodaje niezgodność testerów w buildzie ${lastBuild}: każdy tester reaguje na ten build po swojemu. Znajdź **najmniejszą** niezgodność, przy której F z powtarzanymi pomiarami alarmuje w ponad ${fmtPct(EXTRA_THRESHOLD)} światów.`,
  param: { id: 'extra', label: `dodatkowa niezgodność w buildzie ${lastBuild}`, values: EXTRA_VALUES, format: (v) => `${fmtNum(v, 1)} ms` },
  rates: (env) => extraFor(env).rm,
  threshold: EXTRA_THRESHOLD,
  pick: 'smallest',
  expected: 1,
  worlds: EXTRA_WORLDS,
  rateName: 'fałszywe alarmy F',
  readouts: (value, env) => {
    const k = EXTRA_VALUES.indexOf(value);
    const base = 2 * NOISE_BASE ** 2;
    const v = [base, base + value ** 2, base + value ** 2].map((x) => fmtFixed(x, 3)).join(' / ');
    return [
      { label: 'fałszywe alarmy Friedmana', text: fmtPct(extraFor(env).friedman[k], 1), value: extraFor(env).friedman[k] },
      { label: `wariancje różnic par: build ${BUILDS[0]} − build ${BUILDS[1]} / build ${BUILDS[0]} − build ${lastBuild} / build ${BUILDS[1]} − build ${lastBuild} (w modelu)`, text: v },
    ];
  },
  hints: [
    'Przy zerowej niezgodności różnice każdej pary buildów mają ten sam rozrzut.',
    'Niezgodność w jednym buildzie powiększa rozrzut różnic dwóch par z trzech, a trzeciej nie rusza.',
    `Przejście przez próg leży między ${fmtNum(EXTRA_VALUES[1], 1)} a ${fmtNum(EXTRA_VALUES[2], 1)} ms.`,
  ],
  explanation: 'Niezgodność w jednym buildzie łamie sferyczność: dwie z trzech par różnic mają większy rozrzut niż trzecia, a F, który zakłada jeden wspólny szum, alarmuje za często. Friedman słabiej reaguje na nierówne rozrzuty różnic i przy większej niezgodności myli się mniej.',
});

// ───────────────────────────── dobierz metodę ─────────────────────────────

const M_ZONES = 20;
const M_TIMES = 4;
const M_TESTERS = 15;
const M_BUILDS = 3;
const M_GROUP_BUILDS = 4;

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.D6-z4',
  title: 'Dobierz metodę do sytuacji',
  prompt: 'Do każdej sytuacji dobierz test: czy te same jednostki powtarzają się w warunkach, ile jest warunków i jakie są dane?',
  options: [
    { id: 'anova', label: 'analiza wariancji dla grup (8.D1)' },
    { id: 'rm', label: 'analiza wariancji z powtarzanymi pomiarami' },
    { id: 'friedman', label: 'test Friedmana' },
    { id: 'pary', label: 'test t dla par' },
  ],
  scenarios: [
    { id: 'a', text: `Te same ${fmtInt(M_ZONES)} stref Areny, czas klatki zmierzony w ${fmtCount(M_TIMES, 'porze', 'porach', 'porach')} dnia. Wartości mają kształt dzwonu.`, correct: 'rm', why: `Te same jednostki (strefy), więcej niż dwa warunki i dane ciągłe w kształcie dzwonu. Analiza dla grup potraktowałaby ${fmtInt(M_ZONES * M_TIMES)} pomiarów jak od ${fmtInt(M_ZONES * M_TIMES)} różnych stref.` },
    { id: 'b', text: `${fmtCount(M_TESTERS, 'tester', 'testerzy', 'testerów')} ocenia każdy z ${fmtCount(M_BUILDS, 'buildu', 'buildów', 'buildów')} w skali od 1 do 5.`, correct: 'friedman', why: 'Te same osoby w kilku warunkach, ale oceny są porządkowe: średnia z ocen nie ma sensu, liczy się tylko, który build dostał wyższe miejsce w ocenie danego testera.' },
    { id: 'c', text: `${fmtCount(M_GROUP_BUILDS, 'build', 'buildy', 'buildów')}, na każdym grali inni gracze (każdy gracz grał na jednym buildzie).`, correct: 'anova', why: 'Grupy są niezależne, jednostki się nie powtarzają: zwykła analiza wariancji z 8.D1.' },
    { id: 'd', text: 'Ci sami gracze zagrali na dwóch buildach.', correct: 'pary', why: 'Dwa warunki to dane sparowane. Analiza z powtarzanymi pomiarami dałaby ten sam rachunek (F = t²), więc wystarczy prostszy test t dla par z 8.C1.' },
  ],
  hints: ['Najpierw sprawdź, czy ktoś gra w więcej niż jednym warunku.', 'Gdy jednostki się powtarzają, policz warunki i zobacz, czy dane to czasy, czy oceny.', 'Powtarzane jednostki: ciągłe dane w kształcie dzwonu → analiza z powtarzanymi pomiarami; oceny → Friedman; dwa warunki → test t dla par; niepowtarzane → analiza dla grup.'],
  explanation: 'Trzy pytania wybierają test: czy jednostki się powtarzają, ile jest warunków i czy dane są ciągłe, czy porządkowe.',
  samples: { correct: { a: 'rm', b: 'friedman', c: 'anova', d: 'pary' }, wrong: { a: 'anova', b: 'anova', c: 'rm', d: 'rm' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [method];
export const TASK_ORDER = ['8.D6-z1', '8.D6-z2', '8.D6-z3', '8.D6-z4'];
