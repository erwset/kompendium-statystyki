/**
 * Katalog testów, część 8.D: więcej niż dwie grupy (oraz Levene / Brown–Forsythe z części 8.B).
 * Chi² niezależności, trend Cochrana–Armitage'a i mediana Mooda — w htest-tables.ts.
 *
 * SPIS FUNKCJI
 *   oneWayAnova(groups)                        analiza wariancji: rozrzut „między grupami" kontra „wewnątrz grup" (F)
 *   welchAnova(groups)                         analiza wariancji Welcha: jw. przy różnych rozrzutach
 *   kruskalWallis(groups)                      Kruskala–Wallisa: analiza wariancji na rangach
 *   tukeyHSD(groups, level?)                   porównania po fakcie Tukeya (rozstęp studentyzowany, wspólna wariancja)
 *   gamesHowell(groups, level?)                porównania po fakcie Gamesa–Howella (różne rozrzuty)
 *   dunnTest(groups, adjust?)                  porównania po fakcie Dunna (na rangach, z poprawką na wielokrotność)
 *   twoWayAnova(values, factorA, factorB)      dwuczynnikowa z interakcją (sumy kwadratów typu II, przez regresję)
 *   repeatedMeasuresAnova(rows)                z powtarzanymi pomiarami (jednostki × warunki) + poprawka Greenhouse'a–Geissera
 *   friedmanTest(rows)                         Friedmana: rangi w obrębie każdej jednostki
 *   cochranQ(rows)                             Q Cochrana: tak/nie w wielu warunkach u tych samych jednostek
 *   leveneTest(groups, center?)                Levene'a (center='mean') / Browna–Forsythe'a (center='median'): czy rozrzuty się różnią
 *   kGroupPermutationTest(groups, options)     permutacyjny odpowiednik analizy wariancji (tasowanie etykiet grup)
 *   groupMeanIntervals(groups, level?)         średnia każdej grupy z przedziałem t (do wykresu obok analizy wariancji)
 *   tieSizes(xs)                               rozmiary grup remisów w danych
 *
 * ZGODNOŚĆ: oneWayAnova = scipy.stats.f_oneway; kruskalWallis = scipy.stats.kruskal; tukeyHSD = scipy.stats.tukey_hsd
 * (UWAGA kierunek: u nas różnica = średnia grupy j − średnia grupy i dla pary (i, j), i < j; scipy statistic[i, j] = i − j);
 * friedmanTest = scipy.stats.friedmanchisquare; leveneTest = scipy.stats.levene.
 * welchAnova, gamesHowell, dunnTest, twoWayAnova, repeatedMeasuresAnova, cochranQ — statsmodels/pingouin brak w środowisku:
 * wzorce policzone wzorami w numpy/scipy (studentized_range, f, chi2, lstsq) w generate_htest.py.
 */

import { fSf, chi2Sf, tQuantile } from './dist';
import { median } from './describe';
import type { Rng } from './rng';
import {
  emptyResult, leastSquares, makeResult, meanAndVariance, step, studentizedRangeQuantile, studentizedRangeSf, tieCorrectionSum, tieGroups,
  toArray, pValueNormal, type TestResult, type TestStep,
} from './htest-core';
import { etaSquared, omegaSquared, sumsOfSquares } from './htest-effect';
import { adjustPValues, type AdjustMethod } from './htest-multiple';

type Groups = readonly ArrayLike<number>[];

function checkGroups(groups: Groups, where: string, minSize = 1): string | null {
  if (groups.length < 2) return 'Potrzeba co najmniej 2 grup.';
  for (const g of groups) {
    toArray(g, where);
    if (g.length < minSize) return `Każda grupa potrzebuje co najmniej ${minSize} wartości.`;
  }
  return null;
}

// ═════════════════════════════ analiza wariancji ═════════════════════════════

/**
 * Jednoczynnikowa analiza wariancji (scipy.stats.f_oneway):
 *   SS między = suma po grupach: liczebność × (średnia grupy − średnia ogólna)²,
 *   SS wewnątrz = suma po grupach: suma kwadratów odchyleń od średniej grupy,
 *   F = (SS między / (k − 1)) / (SS wewnątrz / (N − k)).
 * Duże F = grupy różnią się bardziej, niż wynikałoby z rozrzutu wewnątrz nich.
 */
export function oneWayAnova(groups: Groups): TestResult {
  const problem = checkGroups(groups, 'oneWayAnova');
  if (problem) return emptyResult('anova', 'analiza wariancji', 'F', problem);
  const ss = sumsOfSquares(groups);
  const df1 = ss.k - 1;
  const df2 = ss.n - ss.k;
  if (df2 < 1) return emptyResult('anova', 'analiza wariancji', 'F', 'Za mało danych: liczba wszystkich wartości musi przekraczać liczbę grup.');
  const msb = ss.between / df1;
  const msw = ss.within / df2;
  const F = msb / msw;
  const variances = groups.map((g) => meanAndVariance(g).variance).filter((v) => !Number.isNaN(v));
  const warnings: string[] = [];
  if (variances.length > 1 && Math.max(...variances) > 4 * Math.min(...variances)) warnings.push('Wariancje grup różnią się ponad 4-krotnie — użyj analizy wariancji Welcha.');
  return makeResult({
    test: 'anova', name: 'analiza wariancji (jednoczynnikowa)', statistic: F, statisticName: 'F', df: df1, df2, pValue: fSf(F, df1, df2), method: 'exact',
    effects: [etaSquared(groups), omegaSquared(groups)], warnings,
    steps: [
      step('groupMeans', 'średnie grup', groups.map((g) => meanAndVariance(g).mean)),
      step('ssBetween', 'suma kwadratów między grupami', ss.between, 'suma: liczebność grupy × (średnia grupy − średnia ogólna)²'),
      step('ssWithin', 'suma kwadratów wewnątrz grup', ss.within, 'suma: (wartość − średnia jej grupy)²'),
      step('ssTotal', 'całkowita suma kwadratów', ss.total, 'między + wewnątrz'),
      step('msBetween', 'średni kwadrat między', msb, 'SS między / (grupy − 1)'), step('msWithin', 'średni kwadrat wewnątrz', msw, 'SS wewnątrz / (N − grupy)'),
      step('F', 'F', F, 'średni kwadrat między / średni kwadrat wewnątrz'),
    ],
  });
}

/**
 * Analiza wariancji Welcha (Welch 1951) — nie zakłada równych rozrzutów:
 *   waga grupy w = liczebność / wariancja,  średnia ważona = suma(w × średnia) / suma(w),
 *   A = suma w × (średnia − średnia ważona)² / (k − 1),
 *   pomocnicze h = suma (1 − w / suma w)² / (liczebność − 1),
 *   F = A / (1 + 2(k − 2) / (k² − 1) × h),  df = (k − 1, (k² − 1) / (3h)).
 */
export function welchAnova(groups: Groups): TestResult {
  const problem = checkGroups(groups, 'welchAnova', 2);
  if (problem) return emptyResult('welch-anova', 'analiza wariancji Welcha', 'F', problem);
  const k = groups.length;
  const stats = groups.map((g) => meanAndVariance(g));
  if (stats.some((s) => !(s.variance > 0))) return emptyResult('welch-anova', 'analiza wariancji Welcha', 'F', 'Któraś grupa ma zerowy rozrzut.');
  const w = stats.map((s) => s.n / s.variance);
  const W = w.reduce((x, y) => x + y, 0);
  const weightedMean = stats.reduce((acc, s, i) => acc + w[i] * s.mean, 0) / W;
  const A = stats.reduce((acc, s, i) => acc + w[i] * (s.mean - weightedMean) ** 2, 0) / (k - 1);
  const h = stats.reduce((acc, s, i) => acc + (1 - w[i] / W) ** 2 / (s.n - 1), 0);
  const B = 1 + ((2 * (k - 2)) / (k * k - 1)) * h;
  const F = A / B;
  const df1 = k - 1;
  const df2 = (k * k - 1) / (3 * h);
  return makeResult({
    test: 'welch-anova', name: 'analiza wariancji Welcha', statistic: F, statisticName: 'F', df: df1, df2, pValue: fSf(F, df1, df2), method: 'asymptotic',
    effects: [etaSquared(groups)],
    steps: [
      step('weights', 'wagi grup', w, 'liczebność / wariancja'), step('weightedMean', 'średnia ważona', weightedMean, 'suma(waga × średnia) / suma wag'),
      step('A', 'rozrzut średnich (ważony)', A, 'suma waga × (średnia − średnia ważona)² / (k − 1)'), step('h', 'składnik poprawki', h, 'suma (1 − waga / suma wag)² / (n − 1)'),
      step('F', 'F', F, 'A / (1 + 2(k − 2)/(k² − 1) × h)'), step('df2', 'stopnie swobody mianownika', df2, '(k² − 1) / (3h)'),
    ],
  });
}

/** Rangi wszystkich wartości ze wszystkich grup razem (średnie przy remisach), z podziałem na grupy. */
function pooledRanks(groups: Groups): { ranks: Float64Array[]; ties: number[]; N: number } {
  const all: { v: number; g: number; i: number }[] = [];
  groups.forEach((g, gi) => {
    for (let i = 0; i < g.length; i++) all.push({ v: g[i], g: gi, i });
  });
  all.sort((x, y) => x.v - y.v);
  const ranks = groups.map((g) => new Float64Array(g.length));
  const ties: number[] = [];
  let start = 0;
  while (start < all.length) {
    let end = start + 1;
    while (end < all.length && all[end].v === all[start].v) end++;
    if (end - start > 1) ties.push(end - start);
    for (let k = start; k < end; k++) ranks[all[k].g][all[k].i] = (start + 1 + end) / 2;
    start = end;
  }
  return { ranks, ties, N: all.length };
}

/**
 * Test Kruskala–Wallisa (scipy.stats.kruskal): analiza wariancji na rangach.
 *   1. rangi wszystkich wartości razem,  2. suma rang R w każdej grupie,
 *   3. H = 12 / (N(N + 1)) × suma(R² / liczebność) − 3(N + 1),
 *   4. poprawka na remisy: H / (1 − suma(t³ − t) / (N³ − N)); rozkład chi² o k − 1 stopniach.
 * Wielkość efektu: eta²_H = (H − k + 1) / (N − k).
 */
export function kruskalWallis(groups: Groups): TestResult {
  const problem = checkGroups(groups, 'kruskalWallis');
  if (problem) return emptyResult('kruskal', 'Kruskala–Wallisa', 'H', problem);
  const { ranks, ties, N } = pooledRanks(groups);
  const k = groups.length;
  const rankSums = ranks.map((r) => r.reduce((a, b) => a + b, 0));
  let H = 0;
  rankSums.forEach((R, i) => (H += (R * R) / groups[i].length));
  H = (12 / (N * (N + 1))) * H - 3 * (N + 1);
  const correction = 1 - tieCorrectionSum(ties) / (N ** 3 - N);
  if (correction <= 0) return emptyResult('kruskal', 'Kruskala–Wallisa', 'H', 'Wszystkie wartości są równe.');
  H /= correction;
  const warnings: string[] = [];
  if (groups.some((g) => g.length < 5)) warnings.push('Grupa poniżej 5 wartości — przybliżenie chi² bywa niedokładne; porównaj z wersją permutacyjną.');
  return makeResult({
    test: 'kruskal', name: 'Kruskala–Wallisa', statistic: H, statisticName: 'H', df: k - 1, pValue: chi2Sf(H, k - 1), method: 'asymptotic', warnings,
    effects: [{ key: 'etaSquaredH', name: 'eta-kwadrat z H', value: (H - k + 1) / (N - k) }],
    steps: [
      step('rankSums', 'sumy rang w grupach', rankSums), step('meanRanks', 'średnie rangi', rankSums.map((R, i) => R / groups[i].length)),
      step('tieCorrection', 'poprawka na remisy', correction, '1 − suma(t³ − t) / (N³ − N)'),
      step('H', 'H', H, '[12 / (N(N + 1)) × suma(R² / n) − 3(N + 1)] / poprawka'),
    ],
  });
}

// ═════════════════════════════ porównania po fakcie ═════════════════════════════

export interface PairComparison {
  /** Numery grup (od 0); różnica liczona jako grupa b − grupa a. */
  a: number;
  b: number;
  difference: number;
  standardError: number;
  statistic: number;
  df?: number;
  pValue: number;
  lower?: number;
  upper?: number;
  rejected?: boolean;
}

export interface PostHocResult {
  test: string;
  name: string;
  pairs: PairComparison[];
  level?: number;
  steps: TestStep[];
  warnings: string[];
}

/**
 * Porównania po fakcie Tukeya (HSD, wersja Tukeya–Kramera dla nierównych grup; scipy.stats.tukey_hsd):
 *   wspólna wariancja = średni kwadrat wewnątrz grup (z analizy wariancji), df = N − k,
 *   dla pary: błąd = pierwiastek(wspólna wariancja / 2 × (1/nA + 1/nB)),  q = |różnica średnich| / błąd,
 *   wartość p = szansa, że rozstęp studentyzowany k średnich przekroczy q (to już poprawka na wielokrotność),
 *   przedział: różnica ± kwantyl rozstępu × błąd.
 */
export function tukeyHSD(groups: Groups, level = 0.95): PostHocResult {
  const problem = checkGroups(groups, 'tukeyHSD');
  const k = groups.length;
  const ss = problem ? null : sumsOfSquares(groups);
  if (problem || !ss || ss.n - k < 1) return { test: 'tukey', name: 'Tukey HSD', pairs: [], steps: [], warnings: [problem ?? 'Za mało danych.'] };
  const df = ss.n - k;
  const msw = ss.within / df;
  const qCrit = studentizedRangeQuantile(level, k, df);
  const means = groups.map((g) => meanAndVariance(g).mean);
  const pairs: PairComparison[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const difference = means[j] - means[i];
      const se = Math.sqrt((msw / 2) * (1 / groups[i].length + 1 / groups[j].length));
      const q = Math.abs(difference) / se;
      const pValue = studentizedRangeSf(q, k, df);
      pairs.push({ a: i, b: j, difference, standardError: se, statistic: q, df, pValue, lower: difference - qCrit * se, upper: difference + qCrit * se, rejected: pValue <= 1 - level });
    }
  }
  return {
    test: 'tukey', name: 'Tukey HSD', pairs, level, warnings: [],
    steps: [step('means', 'średnie grup', means), step('msWithin', 'wspólna wariancja (średni kwadrat wewnątrz)', msw), step('df', 'stopnie swobody', df, 'N − k'),
      step('qCritical', 'kwantyl rozstępu studentyzowanego', qCrit)],
  };
}

/**
 * Porównania po fakcie Gamesa–Howella (różne rozrzuty i liczebności):
 *   dla pary: błąd = pierwiastek((wariancja a / nA + wariancja b / nB) / 2),  q = |różnica| / błąd,
 *   stopnie swobody Welcha dla tej pary; wartość p z rozstępu studentyzowanego (k grup, df pary).
 */
export function gamesHowell(groups: Groups, level = 0.95): PostHocResult {
  const problem = checkGroups(groups, 'gamesHowell', 2);
  if (problem) return { test: 'games-howell', name: 'Games–Howell', pairs: [], steps: [], warnings: [problem] };
  const k = groups.length;
  const stats = groups.map((g) => meanAndVariance(g));
  const pairs: PairComparison[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const vi = stats[i].variance / stats[i].n;
      const vj = stats[j].variance / stats[j].n;
      const difference = stats[j].mean - stats[i].mean;
      const se = Math.sqrt((vi + vj) / 2);
      const df = (vi + vj) ** 2 / (vi * vi / (stats[i].n - 1) + vj * vj / (stats[j].n - 1));
      const q = Math.abs(difference) / se;
      const pValue = studentizedRangeSf(q, k, df);
      const qCrit = studentizedRangeQuantile(level, k, df);
      pairs.push({ a: i, b: j, difference, standardError: se, statistic: q, df, pValue, lower: difference - qCrit * se, upper: difference + qCrit * se, rejected: pValue <= 1 - level });
    }
  }
  return { test: 'games-howell', name: 'Games–Howell', pairs, level, warnings: [], steps: [step('means', 'średnie grup', stats.map((s) => s.mean)), step('variances', 'wariancje grup', stats.map((s) => s.variance))] };
}

/**
 * Porównania po fakcie Dunna (po teście Kruskala–Wallisa):
 *   średnie rangi grup (rangi wspólne), składnik rozrzutu S = N(N + 1)/12 − suma(t³ − t) / (12(N − 1)),
 *   z = (średnia ranga b − średnia ranga a) / pierwiastek(S × (1/nA + 1/nB)),  p dwustronne, potem poprawka (domyślnie Holm).
 */
export function dunnTest(groups: Groups, adjust: AdjustMethod = 'holm', alpha = 0.05): PostHocResult {
  const problem = checkGroups(groups, 'dunnTest');
  if (problem) return { test: 'dunn', name: 'Dunn', pairs: [], steps: [], warnings: [problem] };
  const { ranks, ties, N } = pooledRanks(groups);
  const meanRanks = ranks.map((r) => r.reduce((a, b) => a + b, 0) / r.length);
  const S = (N * (N + 1)) / 12 - tieCorrectionSum(ties) / (12 * (N - 1));
  const pairs: PairComparison[] = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const difference = meanRanks[j] - meanRanks[i];
      const se = Math.sqrt(S * (1 / groups[i].length + 1 / groups[j].length));
      const z = difference / se;
      pairs.push({ a: i, b: j, difference, standardError: se, statistic: z, pValue: pValueNormal(z, 'two-sided') });
    }
  }
  const adjusted = adjustPValues(pairs.map((p) => p.pValue), adjust, alpha);
  pairs.forEach((p, i) => {
    p.pValue = adjusted.adjusted[i];
    p.rejected = adjusted.rejected[i];
  });
  return {
    test: 'dunn', name: `Dunn (poprawka: ${adjust})`, pairs, warnings: [],
    steps: [step('meanRanks', 'średnie rangi grup', meanRanks), step('S', 'składnik rozrzutu rang', S, 'N(N + 1)/12 − suma(t³ − t) / (12(N − 1))')],
  };
}

// ═════════════════════════════ dwuczynnikowa ═════════════════════════════

export interface AnovaTableRow {
  source: string;
  ss: number;
  df: number;
  ms: number;
  F: number;
  pValue: number;
  /** Cząstkowe eta-kwadrat = SS efektu / (SS efektu + SS reszt). */
  partialEtaSquared: number;
}

export interface TwoWayAnovaResult {
  test: 'two-way-anova';
  name: string;
  rows: AnovaTableRow[];
  residual: { ss: number; df: number; ms: number };
  levelsA: (string | number)[];
  levelsB: (string | number)[];
  /** Średnie komórek: cellMeans[i][j] dla poziomu i czynnika A i j czynnika B (NaN dla pustej komórki). */
  cellMeans: number[][];
  steps: TestStep[];
  warnings: string[];
}

/**
 * Dwuczynnikowa analiza wariancji z interakcją, sumy kwadratów typu II, przez regresję z kodowaniem zero-jedynkowym:
 *   SS(A) = RSS(model tylko B) − RSS(A + B),   SS(B) = RSS(tylko A) − RSS(A + B),
 *   SS(A×B) = RSS(A + B) − RSS(A + B + A×B),   reszty = RSS pełnego modelu,  F = (SS / df) / (RSS / df reszt).
 * Interakcja = efekt jednego czynnika zależy od drugiego (nierównoległe linie średnich).
 * Przy równych liczebnościach komórek typy I, II i III dają to samo. Puste komórki → ostrzeżenie, interakcja nieoceniana.
 */
export function twoWayAnova(values: ArrayLike<number>, factorA: ArrayLike<string | number>, factorB: ArrayLike<string | number>): TwoWayAnovaResult {
  const y = toArray(values, 'twoWayAnova');
  const n = y.length;
  if (factorA.length !== n || factorB.length !== n) throw new Error('twoWayAnova: wartości i oba czynniki muszą mieć tę samą długość');
  const levelsA = [...new Set(Array.from(factorA))];
  const levelsB = [...new Set(Array.from(factorB))];
  const ia = Array.from(factorA, (v) => levelsA.indexOf(v));
  const ib = Array.from(factorB, (v) => levelsB.indexOf(v));
  const la = levelsA.length;
  const lb = levelsB.length;
  const sums = Array.from({ length: la }, () => new Array<number>(lb).fill(0));
  const counts = Array.from({ length: la }, () => new Array<number>(lb).fill(0));
  for (let r = 0; r < n; r++) {
    sums[ia[r]][ib[r]] += y[r];
    counts[ia[r]][ib[r]]++;
  }
  const cellMeans = sums.map((row, i) => row.map((s, j) => (counts[i][j] ? s / counts[i][j] : NaN)));
  const warnings: string[] = [];
  const emptyCells = counts.flat().filter((c) => c === 0).length;
  const design = (useA: boolean, useB: boolean, useAB: boolean) =>
    Array.from({ length: n }, (_, r) => {
      const row = [1];
      if (useA) for (let i = 1; i < la; i++) row.push(ia[r] === i ? 1 : 0);
      if (useB) for (let j = 1; j < lb; j++) row.push(ib[r] === j ? 1 : 0);
      if (useAB) for (let i = 1; i < la; i++) for (let j = 1; j < lb; j++) row.push(ia[r] === i && ib[r] === j ? 1 : 0);
      return row;
    });
  const rss = (useA: boolean, useB: boolean, useAB: boolean) => leastSquares(design(useA, useB, useAB), y)?.rss ?? NaN;
  const rssAB = rss(true, true, false);
  const rssA = rss(true, false, false);
  const rssB = rss(false, true, false);
  const fitInteraction = emptyCells === 0;
  if (!fitInteraction) warnings.push(`${emptyCells} pustych komórek — interakcji nie da się ocenić.`);
  const rssFull = fitInteraction ? rss(true, true, true) : rssAB;
  const dfResid = n - (fitInteraction ? la * lb : la + lb - 1);
  if (dfResid < 1) warnings.push('Brak stopni swobody reszt — potrzeba więcej niż jednej obserwacji w komórce.');
  const msResid = rssFull / dfResid;
  const row = (source: string, ss: number, df: number): AnovaTableRow => {
    const F = ss / df / msResid;
    return { source, ss, df, ms: ss / df, F, pValue: fSf(F, df, dfResid), partialEtaSquared: ss / (ss + rssFull) };
  };
  const rows = [row('A', rssB - rssAB, la - 1), row('B', rssA - rssAB, lb - 1)];
  if (fitInteraction) rows.push(row('A×B', rssAB - rssFull, (la - 1) * (lb - 1)));
  const balanced = new Set(counts.flat()).size === 1;
  if (!balanced) warnings.push('Nierówne liczebności komórek — wynik zależy od typu sum kwadratów (tu: typ II).');
  return {
    test: 'two-way-anova', name: 'dwuczynnikowa analiza wariancji', rows, residual: { ss: rssFull, df: dfResid, ms: msResid }, levelsA, levelsB, cellMeans, warnings,
    steps: [
      step('rssA', 'reszty: model tylko A', rssA), step('rssB', 'reszty: model tylko B', rssB), step('rssAB', 'reszty: A + B', rssAB),
      step('rssFull', 'reszty: A + B + A×B', rssFull), step('cellMeans', 'średnie komórek (wierszami: poziomy A)', cellMeans.flat()),
    ],
  };
}

// ═════════════════════════════ powtarzane pomiary ═════════════════════════════

function checkMatrix(rows: readonly ArrayLike<number>[], where: string): { n: number; k: number } {
  const n = rows.length;
  const k = n > 0 ? rows[0].length : 0;
  for (const r of rows) {
    if (r.length !== k) throw new Error(`${where}: każda jednostka musi mieć pomiar w każdym warunku (wiersze równej długości)`);
    toArray(r, where);
  }
  return { n, k };
}

/**
 * Analiza wariancji z powtarzanymi pomiarami (wiersz = jednostka, kolumna = warunek):
 *   SS warunków = liczba jednostek × suma (średnia warunku − średnia ogólna)²,
 *   SS jednostek = liczba warunków × suma (średnia jednostki − średnia ogólna)²   (tę zmienność USUWAMY),
 *   SS błędu = SS całkowita − SS warunków − SS jednostek,
 *   F = (SS warunków / (k − 1)) / (SS błędu / ((k − 1)(n − 1))).
 * Poprawka Greenhouse'a–Geissera ε (sferyczność): stopnie swobody × ε; ε = 1 — założenie spełnione.
 */
export function repeatedMeasuresAnova(rows: readonly ArrayLike<number>[]): TestResult {
  const { n, k } = checkMatrix(rows, 'repeatedMeasuresAnova');
  if (n < 2 || k < 2) return emptyResult('rm-anova', 'analiza wariancji z powtarzanymi pomiarami', 'F', 'Potrzeba co najmniej 2 jednostek i 2 warunków.');
  let grand = 0;
  for (const r of rows) for (let j = 0; j < k; j++) grand += r[j];
  grand /= n * k;
  const condMeans = Array.from({ length: k }, (_, j) => rows.reduce((acc, r) => acc + r[j], 0) / n);
  const subjMeans = rows.map((r) => Array.from(r).reduce((a, b) => a + b, 0) / k);
  let ssTotal = 0;
  for (const r of rows) for (let j = 0; j < k; j++) ssTotal += (r[j] - grand) ** 2;
  const ssCond = n * condMeans.reduce((acc, m) => acc + (m - grand) ** 2, 0);
  const ssSubj = k * subjMeans.reduce((acc, m) => acc + (m - grand) ** 2, 0);
  const ssErr = ssTotal - ssCond - ssSubj;
  const df1 = k - 1;
  const df2 = (k - 1) * (n - 1);
  const F = ssCond / df1 / (ssErr / df2);
  // Greenhouse–Geisser: macierz kowariancji warunków, podwójnie wycentrowana
  const cov = Array.from({ length: k }, (_, a) =>
    Array.from({ length: k }, (_, b) => rows.reduce((acc, r) => acc + (r[a] - condMeans[a]) * (r[b] - condMeans[b]), 0) / (n - 1)),
  );
  const rowMean = cov.map((r) => r.reduce((x, y) => x + y, 0) / k);
  const allMean = rowMean.reduce((x, y) => x + y, 0) / k;
  let trace = 0;
  let squares = 0;
  for (let a = 0; a < k; a++) {
    for (let b = 0; b < k; b++) {
      const c = cov[a][b] - rowMean[a] - rowMean[b] + allMean;
      if (a === b) trace += c;
      squares += c * c;
    }
  }
  const epsilon = Math.min(1, (trace * trace) / ((k - 1) * squares));
  return makeResult({
    test: 'rm-anova', name: 'analiza wariancji z powtarzanymi pomiarami', statistic: F, statisticName: 'F', df: df1, df2, pValue: fSf(F, df1, df2), method: 'exact',
    effects: [{ key: 'partialEtaSquared', name: 'cząstkowe eta-kwadrat', value: ssCond / (ssCond + ssErr) }],
    warnings: epsilon < 0.75 ? ['Sferyczność wyraźnie złamana (ε < 0,75) — odczytuj wartość p z poprawką Greenhouse’a–Geissera.'] : [],
    steps: [
      step('conditionMeans', 'średnie warunków', condMeans), step('ssConditions', 'SS warunków', ssCond, 'jednostki × suma (średnia warunku − ogólna)²'),
      step('ssSubjects', 'SS jednostek (usunięta)', ssSubj, 'warunki × suma (średnia jednostki − ogólna)²'),
      step('ssError', 'SS błędu', ssErr, 'całkowita − warunki − jednostki'), step('F', 'F', F, '(SS warunków / (k − 1)) / (SS błędu / ((k − 1)(n − 1)))'),
      step('epsilon', 'ε Greenhouse’a–Geissera', epsilon),
    ],
    details: { epsilon, pValueGreenhouseGeisser: fSf(F, epsilon * df1, epsilon * df2) },
  });
}

/**
 * Test Friedmana (scipy.stats.friedmanchisquare): wiersz = jednostka, kolumna = warunek.
 *   1. w każdym wierszu rangi 1…k (średnie przy remisach),  2. R = suma rang w każdej kolumnie,
 *   3. chi² = 12 / (n·k(k + 1)) × suma R² − 3n(k + 1),  4. poprawka na remisy: / (1 − suma(t³ − t) / (n·k(k² − 1))).
 * Wielkość efektu: W Kendalla = chi² / (n(k − 1)) (zgodność jednostek co do kolejności warunków).
 */
export function friedmanTest(rows: readonly ArrayLike<number>[]): TestResult {
  const { n, k } = checkMatrix(rows, 'friedmanTest');
  if (n < 2 || k < 3) return emptyResult('friedman', 'Friedmana', 'chi²', 'Potrzeba co najmniej 2 jednostek i 3 warunków (dla 2 — test Wilcoxona dla par).');
  const rankSums = new Array<number>(k).fill(0);
  let tieSum = 0;
  for (const r of rows) {
    const order = Array.from({ length: k }, (_, j) => j).sort((x, y) => r[x] - r[y]);
    let start = 0;
    while (start < k) {
      let end = start + 1;
      while (end < k && r[order[end]] === r[order[start]]) end++;
      const t = end - start;
      if (t > 1) tieSum += t ** 3 - t;
      for (let q = start; q < end; q++) rankSums[order[q]] += (start + 1 + end) / 2;
      start = end;
    }
  }
  let stat = (12 / (n * k * (k + 1))) * rankSums.reduce((a, R) => a + R * R, 0) - 3 * n * (k + 1);
  const correction = 1 - tieSum / (n * k * (k * k - 1));
  stat /= correction;
  return makeResult({
    test: 'friedman', name: 'Friedmana', statistic: stat, statisticName: 'chi²', df: k - 1, pValue: chi2Sf(stat, k - 1), method: 'asymptotic',
    effects: [{ key: 'kendallW', name: 'W Kendalla', value: stat / (n * (k - 1)) }],
    warnings: n < 10 ? ['Mniej niż 10 jednostek — przybliżenie chi² niedokładne.'] : [],
    steps: [step('rankSums', 'sumy rang warunków', rankSums), step('tieCorrection', 'poprawka na remisy', correction),
      step('chi2', 'chi²', stat, '[12 / (n·k(k + 1)) × suma R² − 3n(k + 1)] / poprawka')],
  });
}

/**
 * Q Cochrana: tak/nie (1/0) u tych samych jednostek w k warunkach.
 *   C = liczba „tak" w każdym warunku, R = liczba „tak" każdej jednostki, N = wszystkie „tak",
 *   Q = (k − 1) × (k × suma C² − N²) / (k × N − suma R²);  chi² o k − 1 stopniach. Dla k = 2 to McNemar bez poprawki.
 */
export function cochranQ(rows: readonly ArrayLike<number>[]): TestResult {
  const { n, k } = checkMatrix(rows, 'cochranQ');
  for (const r of rows) for (let j = 0; j < k; j++) if (r[j] !== 0 && r[j] !== 1) throw new Error('cochranQ: wartości muszą być 0 albo 1');
  if (n < 1 || k < 2) return emptyResult('cochran-q', 'Q Cochrana', 'Q', 'Potrzeba co najmniej 1 jednostki i 2 warunków.');
  const C = Array.from({ length: k }, (_, j) => rows.reduce((acc, r) => acc + r[j], 0));
  const R = rows.map((r) => Array.from(r).reduce((a, b) => a + b, 0));
  const N = R.reduce((a, b) => a + b, 0);
  const denominator = k * N - R.reduce((a, b) => a + b * b, 0);
  if (denominator === 0) return emptyResult('cochran-q', 'Q Cochrana', 'Q', 'Żadna jednostka nie zmieniała odpowiedzi między warunkami.');
  const Q = ((k - 1) * (k * C.reduce((a, b) => a + b * b, 0) - N * N)) / denominator;
  return makeResult({
    test: 'cochran-q', name: 'Q Cochrana', statistic: Q, statisticName: 'Q', df: k - 1, pValue: chi2Sf(Q, k - 1), method: 'asymptotic',
    effects: [{ key: 'proportions', name: 'odsetek „tak" w pierwszym warunku', value: C[0] / n }],
    steps: [step('columnTotals', '„tak" w warunkach', C), step('rowTotals', '„tak" jednostek', R), step('total', 'wszystkie „tak"', N),
      step('Q', 'Q', Q, '(k − 1)(k·suma C² − N²) / (k·N − suma R²)')],
  });
}

// ═════════════════════════════ rozrzuty ═════════════════════════════

/**
 * Test Levene'a (center='mean') i Browna–Forsythe'a (center='median', domyślnie — odporny) (scipy.stats.levene):
 *   1. w każdej grupie odległości |wartość − środek grupy|,
 *   2. analiza wariancji na tych odległościach: czy przeciętna odległość różni się między grupami?
 * Stabilność czasu klatki jako osobna metryka: czy po zmianie klatki „skaczą" bardziej?
 */
export function leveneTest(groups: Groups, center: 'mean' | 'median' = 'median'): TestResult {
  const problem = checkGroups(groups, 'leveneTest', 2);
  const id = center === 'median' ? 'brown-forsythe' : 'levene';
  const name = center === 'median' ? 'Browna–Forsythe’a' : 'Levene’a';
  if (problem) return emptyResult(id, name, 'W', problem);
  const deviations = groups.map((g) => {
    const c = center === 'median' ? median(g) : meanAndVariance(g).mean;
    return Array.from(g, (v) => Math.abs(v - c));
  });
  const inner = oneWayAnova(deviations);
  return {
    ...inner, test: id, name, statisticName: 'W', effects: [],
    steps: [step('meanDeviations', `średnie odległości od ${center === 'median' ? 'mediany' : 'średniej'} grupy`, deviations.map((d) => meanAndVariance(d).mean)), ...inner.steps.slice(1)],
  };
}

// ═════════════════════════════ symulacyjny odpowiednik ═════════════════════════════

export interface KGroupPermutationOptions {
  rng: Rng;
  resamples?: number;
  /** Miara: 'F' (domyślnie), 'welch' (F Welcha), 'kruskal' (H) albo własna funkcja grup. */
  statistic?: 'F' | 'welch' | 'kruskal' | ((groups: Float64Array[]) => number);
}

/** F jednoczynnikowej analizy wariancji — szybko, na gotowych tablicach (używane tysiące razy). */
function fastF(groups: Float64Array[]): number {
  let n = 0;
  let grand = 0;
  for (const g of groups) {
    for (let i = 0; i < g.length; i++) grand += g[i];
    n += g.length;
  }
  grand /= n;
  let between = 0;
  let within = 0;
  for (const g of groups) {
    let m = 0;
    for (let i = 0; i < g.length; i++) m += g[i];
    m /= g.length;
    between += g.length * (m - grand) ** 2;
    for (let i = 0; i < g.length; i++) within += (g[i] - m) ** 2;
  }
  return (between / (groups.length - 1)) / (within / (n - groups.length));
}

/**
 * Permutacyjny odpowiednik analizy wariancji: sceptyk mówi „podział na grupy nic nie znaczy", więc tasujemy
 * wszystkie wartości między grupami (liczebności zostają) i liczymy miarę od nowa.
 * Wartość p = (tasowania z miarą ≥ zaobserwowanej + 1) / (tasowania + 1).
 */
export function kGroupPermutationTest(groups: Groups, options: KGroupPermutationOptions): TestResult {
  const problem = checkGroups(groups, 'kGroupPermutationTest');
  if (problem) return emptyResult('anova-permutation', 'permutacyjny dla wielu grup', 'F', problem);
  const choice = options.statistic ?? 'F';
  const measure =
    typeof choice === 'function' ? choice
    : choice === 'welch' ? (g: Float64Array[]) => welchAnova(g).statistic
    : choice === 'kruskal' ? (g: Float64Array[]) => kruskalWallis(g).statistic
    : fastF;
  const sizes = groups.map((g) => g.length);
  const pool = new Float64Array(sizes.reduce((a, b) => a + b, 0));
  let offset = 0;
  for (const g of groups) {
    pool.set(Float64Array.from(g), offset);
    offset += g.length;
  }
  const views = (arr: Float64Array) => {
    const out: Float64Array[] = [];
    let o = 0;
    for (const s of sizes) {
      out.push(arr.subarray(o, o + s));
      o += s;
    }
    return out;
  };
  const observed = measure(views(Float64Array.from(pool)));
  const resamples = options.resamples ?? 10000;
  const distribution = new Float64Array(resamples);
  const work = Float64Array.from(pool);
  const workViews = views(work);
  let extreme = 0;
  const threshold = observed - 100 * Number.EPSILON * Math.abs(observed);
  for (let r = 0; r < resamples; r++) {
    for (let i = work.length - 1; i > 0; i--) {
      const j = options.rng.int(0, i);
      const t = work[i];
      work[i] = work[j];
      work[j] = t;
    }
    distribution[r] = measure(workViews);
    if (distribution[r] >= threshold) extreme++;
  }
  return makeResult({
    test: 'anova-permutation', name: 'permutacyjny dla wielu grup', statistic: observed, statisticName: typeof choice === 'string' ? choice : 'miara',
    pValue: (extreme + 1) / (resamples + 1), method: 'monte-carlo',
    steps: [step('observed', 'miara zaobserwowana', observed), step('resamples', 'tasowania', resamples), step('extreme', 'co najmniej tak duże', extreme)],
    details: { distribution },
  });
}

/** Kwantyl t — używany przez lekcje do przedziałów średnich grup obok analizy wariancji. */
export function groupMeanIntervals(groups: Groups, level = 0.95): { mean: number; lower: number; upper: number }[] {
  return groups.map((g) => {
    const { n, mean, variance } = meanAndVariance(g);
    const half = tQuantile((1 + level) / 2, n - 1) * Math.sqrt(variance / n);
    return { mean, lower: mean - half, upper: mean + half };
  });
}

/** Rozmiary grup remisów w danych (pomocnicze dla lekcji o rangach). */
export function tieSizes(xs: ArrayLike<number>): number[] {
  return tieGroups(Float64Array.from(xs).sort());
}
