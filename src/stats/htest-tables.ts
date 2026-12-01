/**
 * Katalog testów: tabele liczebności (części 8.B i 8.D) — odsetki, chi-kwadrat, Fisher, mediana Mooda, trend.
 *
 * SPIS FUNKCJI
 *   twoProportionZTest(eventsA, nA, eventsB, nB, alternative?, level?)  dwóch odsetków: czy odsetek awarii się zmienił (b − a)
 *   chiSquareIndependence(table, options?)        chi² niezależności / 2×2: suma (zaobserwowane − oczekiwane)² / oczekiwane
 *   fisherExact(table, alternative?)              Fishera dokładny 2×2: wszystkie tabele o tych samych sumach
 *   moodMedianTest(groups, options?)              mediany Mooda: tabela powyżej/poniżej wspólnej mediany
 *   cochranArmitageTrend(events, totals, scores?, alternative?)  trend Cochrana–Armitage'a: czy odsetek rośnie z poziomem
 *   contingencyPermutationTest(table, options)    permutacyjny odpowiednik chi²: tasowanie etykiet kolumn
 *
 * KONWENCJE: tabela = tablica wierszy liczebności. Dla 2×2: wiersze = grupy, kolumny = (zdarzenie, brak).
 * fisherExact zachowuje stronę scipy: 'greater' = iloraz szans wiersza 1 względem wiersza 2 > 1.
 * twoProportionZTest — jak w całym katalogu: 'greater' = odsetek w b większy.
 * ZGODNOŚĆ: chiSquareIndependence = scipy.stats.chi2_contingency (poprawka Yatesa tylko przy 1 stopniu swobody);
 * fisherExact = scipy.stats.fisher_exact; moodMedianTest = scipy.stats.median_test (ties='below');
 * twoProportionZTest: z² = chi2_contingency(correction=False). Cochran–Armitage — wzór (scipy go nie ma).
 */

import { median } from './describe';
import { diffProportionsCI } from './estimate';
import { chi2Sf } from './dist';
import { logChoose } from './special';
import type { Rng } from './rng';
import { checkAlternative, emptyResult, makeResult, pValueFromTails, pValueNormal, step, type Alternative, type TestResult } from './htest-core';
import { cohensH, cramersV, expectedCounts, oddsRatio, phiCoefficient, relativeRisk, riskDifference, type Table2x2 } from './htest-effect';

function checkCounts(k: number, n: number, where: string): void {
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(k) || k < 0 || k > n) throw new Error(`${where}: zdarzenia muszą być całkowite z zakresu 0…liczebność`);
}

/**
 * Test dwóch odsetków (z, wspólny odsetek):
 *   odsetek a = zdarzenia a / nA,  odsetek b = zdarzenia b / nB,  wspólny = wszystkie zdarzenia / wszyscy,
 *   błąd = pierwiastek(wspólny × (1 − wspólny) × (1/nA + 1/nB)),  z = (odsetek b − odsetek a) / błąd.
 * Przedział różnicy: Newcombe'a. Obok: różnica ryzyk, ryzyko względne, iloraz szans (b względem a), h Cohena.
 */
export function twoProportionZTest(eventsA: number, nA: number, eventsB: number, nB: number, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkCounts(eventsA, nA, 'twoProportionZTest');
  checkCounts(eventsB, nB, 'twoProportionZTest');
  checkAlternative(alternative, 'twoProportionZTest');
  const pA = eventsA / nA;
  const pB = eventsB / nB;
  const pooled = (eventsA + eventsB) / (nA + nB);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  const z = (pB - pA) / se;
  const ci = diffProportionsCI(eventsA, nA, eventsB, nB, level, 'newcombe');
  const warnings: string[] = [];
  const minExpected = Math.min(nA * pooled, nA * (1 - pooled), nB * pooled, nB * (1 - pooled));
  if (minExpected < 5) warnings.push('Któraś oczekiwana liczebność < 5 — przybliżenie dzwonem słabe; użyj testu Fishera.');
  const table: Table2x2 = [[eventsB, nB - eventsB], [eventsA, nA - eventsA]];
  return makeResult({
    test: 'two-proportions', name: 'dwóch odsetków', statistic: z, statisticName: 'z', pValue: se > 0 ? pValueNormal(z, alternative) : NaN, alternative,
    estimate: pB - pA, ci: { lower: ci.lower, upper: ci.upper, level }, method: 'asymptotic', warnings,
    effects: [riskDifference(eventsA, nA, eventsB, nB, level), relativeRisk(eventsA, nA, eventsB, nB, level), { ...oddsRatio(table, level), name: 'iloraz szans (b / a)' }, cohensH(pA, pB)],
    steps: [
      step('proportionA', 'odsetek a', pA, 'zdarzenia a / nA'), step('proportionB', 'odsetek b', pB, 'zdarzenia b / nB'),
      step('pooled', 'wspólny odsetek', pooled, 'wszystkie zdarzenia / wszyscy'),
      step('standardError', 'błąd różnicy (bez efektu)', se, 'pierwiastek(wspólny × (1 − wspólny) × (1/nA + 1/nB))'),
      step('z', 'z', z, '(odsetek b − odsetek a) / błąd'),
    ],
  });
}

export interface ChiSquareOptions {
  /** Poprawka Yatesa dla tabel o 1 stopniu swobody (domyślnie true, jak scipy). */
  correction?: boolean;
}

/**
 * Chi-kwadrat niezależności (scipy.stats.chi2_contingency):
 *   1. tabela oczekiwana „gdyby nie było związku": suma wiersza × suma kolumny / całość,
 *   2. dla każdej komórki (zaobserwowane − oczekiwane)² / oczekiwane — wkład komórki,
 *   3. chi² = suma wkładów;  stopnie swobody = (wiersze − 1) × (kolumny − 1).
 * Poprawka Yatesa (tylko 1 stopień swobody): |zaobserwowane − oczekiwane| zmniejszamy o ½ (nie poniżej 0).
 * Siła związku: V Craméra (z chi² bez poprawki). Ostrzeżenie, gdy oczekiwane liczebności są małe.
 */
export function chiSquareIndependence(table: ArrayLike<ArrayLike<number>>, options: ChiSquareOptions = {}): TestResult {
  const rows = table.length;
  const cols = rows > 0 ? table[0].length : 0;
  if (rows < 2 || cols < 2) return emptyResult('chi2-independence', 'chi² niezależności', 'chi²', 'Tabela musi mieć co najmniej 2 wiersze i 2 kolumny.');
  const expected = expectedCounts(table);
  const df = (rows - 1) * (cols - 1);
  const yates = (options.correction ?? true) && df === 1;
  let stat = 0;
  const contributions: number[] = [];
  const residuals: number[] = [];
  let small = 0;
  let zeroExpected = false;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const e = expected[i][j];
      if (e === 0) zeroExpected = true;
      if (e < 5) small++;
      let gap = Math.abs(table[i][j] - e);
      if (yates) gap = Math.max(0, gap - 0.5);
      const c = (gap * gap) / e;
      contributions.push(c);
      residuals.push((table[i][j] - e) / Math.sqrt(e));
      stat += c;
    }
  }
  if (zeroExpected) return emptyResult('chi2-independence', 'chi² niezależności', 'chi²', 'Cały wiersz albo kolumna jest pusta — oczekiwana liczebność 0.');
  const warnings: string[] = [];
  if (small > 0) warnings.push(`${small} z ${rows * cols} oczekiwanych liczebności < 5 — przybliżenie chi² słabe${rows === 2 && cols === 2 ? '; użyj testu Fishera' : '; połącz kategorie albo użyj wersji permutacyjnej'}.`);
  const effects = [cramersV(table)];
  if (rows === 2 && cols === 2) effects.push(phiCoefficient(table as unknown as Table2x2), oddsRatio(table as unknown as Table2x2));
  return makeResult({
    test: 'chi2-independence', name: 'chi² niezależności', statistic: stat, statisticName: 'chi²', df, pValue: chi2Sf(stat, df), method: 'asymptotic',
    effects, warnings,
    steps: [
      step('expected', 'oczekiwane (wierszami)', expected.flat(), 'suma wiersza × suma kolumny / całość'),
      step('contributions', 'wkłady komórek', contributions, yates ? '(|zaobs. − oczek.| − ½)² / oczek.' : '(zaobs. − oczek.)² / oczek.'),
      step('chi2', 'chi²', stat, 'suma wkładów'), step('df', 'stopnie swobody', df, '(wiersze − 1) × (kolumny − 1)'),
    ],
    details: { expected, residuals, yates },
  });
}

/**
 * Test dokładny Fishera dla tabeli 2×2 [[a, b], [c, d]] (scipy.stats.fisher_exact):
 *   przy ustalonych sumach wierszy i kolumn liczba a ma rozkład hipergeometryczny —
 *   szansa(a) = (C(suma kol. 1, a) × C(reszta, suma wiersza 1 − a)) / C(całość, suma wiersza 1).
 *   'greater': szansa a lub więcej (iloraz szans > 1),  'less': a lub mniej,
 *   'two-sided': suma szans tabel nie bardziej prawdopodobnych niż zaobserwowana (tolerancja 1e-7).
 * Miara: iloraz szans z próby (a·d)/(b·c) z przedziałem Woolfa.
 */
export function fisherExact(table: Table2x2, alternative: Alternative = 'two-sided'): TestResult {
  checkAlternative(alternative, 'fisherExact');
  const [[a, b], [c, d]] = table;
  for (const v of [a, b, c, d]) if (!Number.isInteger(v) || v < 0) throw new Error('fisherExact: liczebności muszą być całkowite i nieujemne');
  const row1 = a + b;
  const col1 = a + c;
  const N = a + b + c + d;
  const lo = Math.max(0, row1 + col1 - N);
  const hi = Math.min(row1, col1);
  const logTotal = logChoose(N, row1);
  const pmf = (x: number) => Math.exp(logChoose(col1, x) + logChoose(N - col1, row1 - x) - logTotal);
  let lower = 0;
  let upper = 0;
  let twoSided = 0;
  const observed = pmf(a);
  for (let x = lo; x <= hi; x++) {
    const p = pmf(x);
    if (x <= a) lower += p;
    if (x >= a) upper += p;
    if (p <= observed * (1 + 1e-7)) twoSided += p;
  }
  const pValue = N === 0 || row1 === 0 || col1 === 0 || row1 === N || col1 === N ? 1 : alternative === 'two-sided' ? Math.min(1, twoSided) : pValueFromTails(lower, upper, alternative);
  const or = oddsRatio(table);
  return makeResult({
    test: 'fisher', name: 'Fishera dokładny', statistic: or.value, statisticName: 'iloraz szans', pValue, alternative, estimate: or.value,
    ci: or.lower !== undefined ? { lower: or.lower, upper: or.upper!, level: 0.95 } : undefined, method: 'exact', effects: [or],
    steps: [
      step('row1', 'suma wiersza 1', row1), step('col1', 'suma kolumny 1', col1), step('total', 'całość', N),
      step('range', 'możliwe wartości komórki a', [lo, hi]), step('observedProbability', 'szansa zaobserwowanej tabeli', observed),
      step('lowerTail', 'szansa a lub mniej', lower), step('upperTail', 'szansa a lub więcej', upper),
    ],
  });
}

export interface MoodOptions {
  /** Poprawka Yatesa dla dwóch grup (domyślnie true, jak scipy). */
  correction?: boolean;
}

/**
 * Test mediany Mooda (scipy.stats.median_test, ties='below'):
 *   1. wspólna mediana wszystkich danych,
 *   2. w każdej grupie: ile wartości POWYŻEJ wspólnej mediany, ile co najwyżej jej (równe liczymy „poniżej"),
 *   3. chi² niezależności tej tabeli 2 × liczba grup.
 * Słaby (wyrzuca informację o odległościach), ale pyta dokładnie o mediany.
 */
export function moodMedianTest(groups: readonly ArrayLike<number>[], options: MoodOptions = {}): TestResult {
  if (groups.length < 2 || groups.some((g) => g.length === 0)) return emptyResult('mood-median', 'mediany Mooda', 'chi²', 'Potrzeba co najmniej 2 niepustych grup.');
  const all: number[] = [];
  for (const g of groups) for (let i = 0; i < g.length; i++) all.push(g[i]);
  const grand = median(all);
  const above = groups.map((g) => Array.from(g).filter((v) => v > grand).length);
  const below = groups.map((g, i) => g.length - above[i]);
  const inner = chiSquareIndependence([above, below], { correction: options.correction ?? true });
  return {
    ...inner, test: 'mood-median', name: 'mediany Mooda',
    steps: [step('grandMedian', 'wspólna mediana', grand), step('above', 'powyżej mediany (w grupach)', above), step('below', 'co najwyżej mediana (w grupach)', below), ...inner.steps],
    details: { ...inner.details, table: [above, below], grandMedian: grand },
  };
}

/**
 * Test trendu Cochrana–Armitage'a: czy odsetek zdarzeń rośnie (maleje) wraz z poziomem (np. jakość grafiki 1, 2, 3)?
 *   wspólny odsetek p = wszystkie zdarzenia / wszyscy,
 *   T = suma po poziomach: wynik poziomu × (zdarzenia − liczebność × p),
 *   wariancja = p(1 − p) × [suma liczebność × wynik² − (suma liczebność × wynik)² / wszyscy],
 *   z = T / pierwiastek(wariancja).  'greater' = odsetek rośnie z wynikiem.
 * Wyniki poziomów domyślnie 0, 1, 2, …
 */
export function cochranArmitageTrend(events: ArrayLike<number>, totals: ArrayLike<number>, scores?: ArrayLike<number>, alternative: Alternative = 'two-sided'): TestResult {
  checkAlternative(alternative, 'cochranArmitageTrend');
  const k = events.length;
  if (totals.length !== k || (scores && scores.length !== k)) throw new Error('cochranArmitageTrend: tablice muszą mieć tę samą długość');
  if (k < 2) return emptyResult('cochran-armitage', 'trend Cochrana–Armitage’a', 'z', 'Potrzeba co najmniej 2 poziomów.', alternative);
  let N = 0;
  let E = 0;
  for (let i = 0; i < k; i++) {
    checkCounts(events[i], totals[i], 'cochranArmitageTrend');
    N += totals[i];
    E += events[i];
  }
  const p = E / N;
  const s = (i: number) => (scores ? scores[i] : i);
  let T = 0;
  let sumNS = 0;
  let sumNS2 = 0;
  for (let i = 0; i < k; i++) {
    T += s(i) * (events[i] - totals[i] * p);
    sumNS += totals[i] * s(i);
    sumNS2 += totals[i] * s(i) * s(i);
  }
  const variance = p * (1 - p) * (sumNS2 - (sumNS * sumNS) / N);
  const z = T / Math.sqrt(variance);
  return makeResult({
    test: 'cochran-armitage', name: 'trend Cochrana–Armitage’a', statistic: z, statisticName: 'z', pValue: variance > 0 ? pValueNormal(z, alternative) : NaN, alternative,
    method: 'asymptotic',
    effects: [{ key: 'proportions', name: 'odsetki na poziomach (pierwszy)', value: events[0] / totals[0] }],
    steps: [
      step('proportions', 'odsetki na poziomach', Array.from({ length: k }, (_, i) => events[i] / totals[i])), step('pooled', 'wspólny odsetek', p),
      step('T', 'T', T, 'suma wynik × (zdarzenia − liczebność × wspólny odsetek)'),
      step('variance', 'wariancja T', variance, 'p(1 − p) × [suma n·wynik² − (suma n·wynik)² / wszyscy]'), step('z', 'z', z, 'T / pierwiastek(wariancja)'),
    ],
  });
}

export interface ContingencyPermutationOptions {
  rng: Rng;
  resamples?: number;
}

/**
 * Permutacyjny odpowiednik chi²: rozpisujemy tabelę na pojedyncze jednostki (wiersz, kolumna), tasujemy etykiety kolumn
 * (sumy wierszy i kolumn zostają) i liczymy chi² (bez poprawki) od nowa. Wartość p = (skrajne + 1) / (tasowania + 1).
 * Działa także przy małych liczebnościach oczekiwanych.
 */
export function contingencyPermutationTest(table: ArrayLike<ArrayLike<number>>, options: ContingencyPermutationOptions): TestResult {
  const rows = table.length;
  const cols = rows > 0 ? table[0].length : 0;
  const observed = chiSquareIndependence(table, { correction: false });
  if (Number.isNaN(observed.statistic)) return { ...observed, test: 'chi2-permutation', name: 'permutacyjny chi²' };
  const rowLabels: number[] = [];
  const colLabels: number[] = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) for (let c = 0; c < table[i][j]; c++) {
    rowLabels.push(i);
    colLabels.push(j);
  }
  const expected = expectedCounts(table);
  const resamples = options.resamples ?? 10000;
  const counts = new Float64Array(rows * cols);
  const labels = Int32Array.from(colLabels);
  const distribution = new Float64Array(resamples);
  let extreme = 0;
  const threshold = observed.statistic * (1 - 1e-12);
  for (let r = 0; r < resamples; r++) {
    for (let i = labels.length - 1; i > 0; i--) {
      const j = options.rng.int(0, i);
      const t = labels[i];
      labels[i] = labels[j];
      labels[j] = t;
    }
    counts.fill(0);
    for (let u = 0; u < labels.length; u++) counts[rowLabels[u] * cols + labels[u]]++;
    let stat = 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) stat += (counts[i * cols + j] - expected[i][j]) ** 2 / expected[i][j];
    distribution[r] = stat;
    if (stat >= threshold) extreme++;
  }
  return makeResult({
    test: 'chi2-permutation', name: 'permutacyjny chi²', statistic: observed.statistic, statisticName: 'chi²', pValue: (extreme + 1) / (resamples + 1),
    method: 'monte-carlo', effects: observed.effects,
    steps: [step('chi2', 'chi² zaobserwowane', observed.statistic), step('resamples', 'tasowania', resamples), step('extreme', 'co najmniej tak duże', extreme)],
    details: { distribution },
  });
}
