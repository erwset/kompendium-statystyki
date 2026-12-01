/**
 * Katalog testów, część 8.B: dwie niezależne grupy (w tym „przed" i „po" na różnych sesjach).
 * Tabele 2×2 (dwa odsetki, chi², Fisher) i test mediany Mooda są w htest-tables.ts; Levene i Brown–Forsythe
 * (dowolna liczba grup) w htest-groups.ts.
 *
 * SPIS FUNKCJI
 *   welchTTest(a, b, alternative?, level?)            t Welcha: różnica średnich / błąd różnicy (rozrzuty mogą być różne)
 *   studentTTest(a, b, alternative?, level?)          t Studenta: to samo przy założeniu równych rozrzutów
 *   mannWhitneyU(a, b, options?)                      Manna–Whitneya: odsetek wygranych par „b > a"
 *   mannWhitneyExactCounts(m, n)                      rozkład dokładny U (liczby układów) dla grup m i n bez remisów
 *   brunnerMunzel(a, b, alternative?, level?)         Brunnera–Munzela: jw., odporny na różne kształty i rozrzuty
 *   ksTwoSample(a, b, options?)                       Kołmogorowa–Smirnowa (2 próby): największy odstęp schodków
 *   fTestVariances(a, b, alternative?, level?)        F dla dwóch wariancji (rozrzut b / rozrzut a)
 *   poissonRatioTest(eventsA, exposureA, eventsB, exposureB, alternative?, level?)  iloraz temp przy różnym czasie obserwacji
 *   twoSamplePermutation(a, b, options)               permutacyjny dla dowolnej miary (opakowanie permutation.ts w TestResult)
 *   twoSampleBootstrap(a, b, statistic, options)      bootstrap różnicy dowolnej miary: miara(b) − miara(a) z przedziałem
 *   percentileDiffTest(a, b, percent, options)        dla percentyli (p95/p99): bootstrap przedziału + permutacyjna wartość p
 *   hodgesLehmannShift(a, b)                          mediana wszystkich różnic b − a (oszacowanie przesunięcia)
 *
 * ODPOWIEDNIKI SYMULACYJNE: t Welcha / Studenta / Manna–Whitneya / F → twoSamplePermutation (tasowanie etykiet grup)
 * i twoSampleBootstrap (przedział różnicy) na tych samych danych.
 *
 * KIERUNEK: zawsze b względem a ('greater' = w b większe), różnica = b − a — jak „po − przed" w permutation.ts.
 * ZGODNOŚĆ ZE SCIPY: welch/student = scipy.stats.ttest_ind(b, a, equal_var=…); mannWhitneyU = mannwhitneyu(b, a)
 * (U liczone dla b); brunnerMunzel: statystyka = scipy brunnermunzel(a, b).statistic, ale wartość p dla NASZEJ strony
 * (scipy 'less' w brunnermunzel(a, b) to nasze 'greater'); ksTwoSample(a, b, alt) = ks_2samp(a, b, alt) (exact/asymp).
 * ODSTĘPSTWO KS: asymptotyczna wartość dwustronna z granicznego rozkładu Kołmogorowa (kstwobign) z n = m·n/(m + n);
 * scipy używa kstwo z zaokrąglonym n — różnica zwykle w trzeciej cyfrze; domyślnie i tak liczymy dokładnie.
 */

import { median, percentileSorted } from './describe';
import { fCdf, fQuantile, fSf, tQuantile } from './dist';
import { bootstrapInterval, proportionCI, resample, type BootstrapMethod } from './estimate';
import { permutationTest, type Statistic } from './permutation';
import { logChoose } from './special';
import type { Rng } from './rng';
import {
  checkAlternative, checkLevel, emptyResult, kolmogorovSf, makeResult, meanAndVariance, pValueFromTails, pValueNormal, pValueT, step,
  tieCorrectionSum, tieGroups, toArray, type Alternative, type TestResult,
} from './htest-core';
import { cohensD, hedgesG, pairsWonByB, probabilityOfSuperiority, rankBiserial } from './htest-effect';
import { binomialTest } from './htest-one';

// ═════════════════════════════ testy t ═════════════════════════════

function tTwoSample(aIn: ArrayLike<number>, bIn: ArrayLike<number>, alternative: Alternative, level: number, equalVariances: boolean): TestResult {
  const where = equalVariances ? 'studentTTest' : 'welchTTest';
  checkAlternative(alternative, where);
  checkLevel(level, where);
  const test = equalVariances ? 't-student' : 't-welch';
  const name = equalVariances ? 't Studenta' : 't Welcha';
  const a = toArray(aIn, where);
  const b = toArray(bIn, where);
  if (a.length < 2 || b.length < 2) return emptyResult(test, name, 't', 'Każda grupa potrzebuje co najmniej 2 wartości.', alternative);
  const A = meanAndVariance(a);
  const B = meanAndVariance(b);
  const diff = B.mean - A.mean;
  let se: number;
  let df: number;
  const steps = [
    step('meanA', 'średnia a', A.mean), step('meanB', 'średnia b', B.mean), step('difference', 'różnica średnich', diff, 'średnia b − średnia a'),
    step('varianceA', 'wariancja a', A.variance), step('varianceB', 'wariancja b', B.variance),
  ];
  if (equalVariances) {
    const pooled = ((A.n - 1) * A.variance + (B.n - 1) * B.variance) / (A.n + B.n - 2);
    se = Math.sqrt(pooled * (1 / A.n + 1 / B.n));
    df = A.n + B.n - 2;
    steps.push(step('pooledVariance', 'wspólna wariancja', pooled, '((nA − 1)·wariancja a + (nB − 1)·wariancja b) / (nA + nB − 2)'));
    steps.push(step('standardError', 'błąd różnicy', se, 'pierwiastek(wspólna wariancja × (1/nA + 1/nB))'));
    steps.push(step('df', 'stopnie swobody', df, 'nA + nB − 2'));
  } else {
    const va = A.variance / A.n;
    const vb = B.variance / B.n;
    se = Math.sqrt(va + vb);
    df = (va + vb) ** 2 / (va * va / (A.n - 1) + vb * vb / (B.n - 1));
    steps.push(step('standardError', 'błąd różnicy', se, 'pierwiastek(wariancja a / nA + wariancja b / nB)'));
    steps.push(step('df', 'stopnie swobody (Welch–Satterthwaite)', df, '(va + vb)² / (va²/(nA − 1) + vb²/(nB − 1)), v = wariancja / liczebność'));
  }
  const t = diff / se;
  steps.push(step('t', 't', t, 'różnica średnich / błąd różnicy — „sygnał przez szum"'));
  const q = tQuantile((1 + level) / 2, df);
  const warnings: string[] = [];
  if (A.n + B.n < 30) warnings.push('Małe grupy: t zakłada średnie o rozkładzie bliskim normalnemu — porównaj z testem permutacyjnym.');
  const ratio = Math.max(A.variance, B.variance) / Math.min(A.variance, B.variance);
  if (equalVariances && ratio > 2) warnings.push(`Wariancje różnią się ${ratio.toFixed(1)}-krotnie — test Studenta zakłada równe rozrzuty; użyj Welcha.`);
  return makeResult({
    test, name, statistic: t, statisticName: 't', df, pValue: pValueT(t, df, alternative), alternative, estimate: diff,
    ci: { lower: diff - q * se, upper: diff + q * se, level }, method: 'exact', effects: [cohensD(a, b, level), hedgesG(a, b, level)], steps, warnings,
  });
}

/**
 * t Welcha (scipy.stats.ttest_ind(b, a, equal_var=False)):
 *   błąd różnicy = pierwiastek(wariancja a / nA + wariancja b / nB),  t = (średnia b − średnia a) / błąd,
 *   stopnie swobody Welcha–Satterthwaite'a. Domyślny wybór: nie zakłada równych rozrzutów.
 */
export function welchTTest(a: ArrayLike<number>, b: ArrayLike<number>, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  return tTwoSample(a, b, alternative, level, false);
}

/** t Studenta (scipy.stats.ttest_ind(b, a)): jak Welch, ale z jedną wspólną wariancją i df = nA + nB − 2. */
export function studentTTest(a: ArrayLike<number>, b: ArrayLike<number>, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  return tTwoSample(a, b, alternative, level, true);
}

// ═════════════════════════════ Mann–Whitney ═════════════════════════════

/**
 * Rozkład dokładny U (bez remisów): counts[u] = liczba ułożeń grup (m, n) w szeregu, w których U = u.
 * Rekurencja (współczynniki dwumianowe Gaussa): G(i, j) = G(i − 1, j) + przesunięte o i G(i, j − 1).
 * Same dodawania — bez utraty cyfr.
 */
export function mannWhitneyExactCounts(m: number, n: number): Float64Array {
  // rows[i] = G(i, j) dla bieżącego j
  const rows: Float64Array[] = [];
  for (let i = 0; i <= m; i++) rows.push(Float64Array.of(1)); // G(i, 0) = 1
  for (let j = 1; j <= n; j++) {
    // G(0, j) = 1 bez zmian
    for (let i = 1; i <= m; i++) {
      const left = rows[i - 1]; // G(i − 1, j) — już policzone w tym j
      const prev = rows[i]; // G(i, j − 1)
      const next = new Float64Array(i * j + 1);
      for (let u = 0; u < left.length; u++) next[u] += left[u];
      for (let u = 0; u < prev.length; u++) next[u + i] += prev[u];
      rows[i] = next;
    }
  }
  return rows[m];
}

export interface MannWhitneyOptions {
  alternative?: Alternative;
  /** 'auto' (domyślnie: dokładnie, gdy któraś grupa ≤ 8 i brak remisów — jak scipy), 'exact', 'asymptotic'. */
  method?: 'auto' | 'exact' | 'asymptotic';
  /** Poprawka na ciągłość ±0,5 w wersji asymptotycznej (domyślnie tak, jak scipy). */
  continuity?: boolean;
}

/** Mediana wszystkich różnic b − a (estymator przesunięcia Hodgesa–Lehmanna). Dla > 4 mln par zwraca NaN. */
export function hodgesLehmannShift(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length * b.length > 4e6 || a.length === 0 || b.length === 0) return NaN;
  const diffs = new Float64Array(a.length * b.length);
  let k = 0;
  for (let j = 0; j < b.length; j++) for (let i = 0; i < a.length; i++) diffs[k++] = b[j] - a[i];
  return median(diffs);
}

/**
 * Test Manna–Whitneya (Wilcoxona dla dwóch grup):
 *   1. bierzemy WSZYSTKIE pary (jeden z a, jeden z b): U = liczba par, w których b > a, + ½ × remisy,
 *   2. bez efektu U ma średnią nA·nB/2; odchylenie = pierwiastek(nA·nB/12 × ((N + 1) − suma(t³ − t)/(N(N − 1)))),
 *   3. małe grupy bez remisów — rozkład dokładny; inaczej dzwon z poprawką na ciągłość.
 * U / (nA·nB) to szansa przewyższenia. UWAGA: to nie jest test median — pyta, czy wartości b są ZWYKLE większe.
 */
export function mannWhitneyU(aIn: ArrayLike<number>, bIn: ArrayLike<number>, options: MannWhitneyOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'mannWhitneyU');
  const a = toArray(aIn, 'mannWhitneyU');
  const b = toArray(bIn, 'mannWhitneyU');
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return emptyResult('mann-whitney', 'Manna–Whitneya', 'U', 'Każda grupa potrzebuje co najmniej 1 wartości.', alternative);
  const U = pairsWonByB(a, b);
  const all = new Float64Array(m + n);
  all.set(a);
  all.set(b, m);
  all.sort();
  const ties = tieGroups(all);
  const N = m + n;
  const meanU = (m * n) / 2;
  const sdU = Math.sqrt(((m * n) / 12) * (N + 1 - tieCorrectionSum(ties) / (N * (N - 1))));
  const method = options.method ?? 'auto';
  const exactPossible = ties.length === 0 && logChoose(N, Math.min(m, n)) < 690 && m * n * Math.min(m, n) < 5e7;
  const useExact = method === 'exact' ? exactPossible : method === 'auto' ? exactPossible && (m <= 8 || n <= 8) : false;
  const warnings: string[] = [];
  if (ties.length > 0) warnings.push('Remisy w danych — wartość p z przybliżenia dzwonem z poprawką na remisy.');
  if (method === 'exact' && !exactPossible) warnings.push('Rozkład dokładny niedostępny (remisy albo za duże grupy) — użyto przybliżenia.');
  let pValue: number;
  let zValue = NaN;
  if (useExact) {
    const counts = mannWhitneyExactCounts(m, n);
    const total = Math.exp(logChoose(N, m));
    let lower = 0;
    let upper = 0;
    for (let u = 0; u < counts.length; u++) {
      if (u <= U) lower += counts[u];
      if (u >= U) upper += counts[u];
    }
    pValue = pValueFromTails(lower / total, upper / total, alternative);
  } else {
    const c = options.continuity ?? true ? 0.5 : 0;
    if (alternative === 'greater') zValue = (U - meanU - c) / sdU;
    else if (alternative === 'less') zValue = (U - meanU + c) / sdU;
    else zValue = (Math.abs(U - meanU) - c) / sdU;
    pValue = alternative === 'two-sided' ? Math.min(1, pValueNormal(zValue, 'greater') * 2) : pValueNormal(zValue, alternative);
  }
  return makeResult({
    test: 'mann-whitney', name: 'Manna–Whitneya', statistic: U, statisticName: 'U (pary wygrane przez b)', pValue, alternative,
    estimate: hodgesLehmannShift(a, b), method: useExact ? 'exact' : 'asymptotic', warnings,
    effects: [probabilityOfSuperiority(a, b), rankBiserial(a, b)],
    steps: [
      step('pairs', 'wszystkie pary', m * n, 'nA × nB'), step('U', 'pary wygrane przez b', U, 'pary b > a + ½ × remisy'),
      step('share', 'odsetek wygranych', U / (m * n), 'U / wszystkie pary'), step('meanU', 'oczekiwane U bez efektu', meanU, 'nA × nB / 2'),
      step('sdU', 'odchylenie U bez efektu', sdU), ...(useExact ? [] : [step('z', 'z', zValue, '(U − oczekiwane ∓ 0,5) / odchylenie')]),
    ],
  });
}

// ═════════════════════════════ Brunner–Munzel ═════════════════════════════

function averageRanks(xs: ArrayLike<number>): Float64Array {
  const n = xs.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => xs[i] - xs[j]);
  const out = new Float64Array(n);
  let start = 0;
  while (start < n) {
    let end = start + 1;
    while (end < n && xs[order[end]] === xs[order[start]]) end++;
    for (let k = start; k < end; k++) out[order[k]] = (start + 1 + end) / 2;
    start = end;
  }
  return out;
}

/**
 * Test Brunnera–Munzela (scipy.stats.brunnermunzel(a, b), rozkład t): czy b zwykle przewyższa a, gdy kształty i rozrzuty grup
 * mogą się różnić (Mann–Whitney wtedy myli się częściej, niż obiecuje).
 *   1. rangi we wspólnym szeregu i osobno w każdej grupie,
 *   2. p̂ = szansa przewyższenia = (średnia ranga b we wspólnym szeregu − (nB + 1)/2) / nA,
 *   3. wariancje „rang zastępczych" S²a, S²b,  W = (p̂ − ½) × nA·nB / pierwiastek(nA·S²a + nB·S²b),
 *   4. W ma rozkład t ze stopniami swobody Welcha–Satterthwaite'a.
 * Przedział dla p̂: p̂ ± kwantyl t × pierwiastek(nA·S²a + nB·S²b) / (nA·nB).
 */
export function brunnerMunzel(aIn: ArrayLike<number>, bIn: ArrayLike<number>, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'brunnerMunzel');
  checkLevel(level, 'brunnerMunzel');
  const a = toArray(aIn, 'brunnerMunzel');
  const b = toArray(bIn, 'brunnerMunzel');
  const nx = a.length;
  const ny = b.length;
  if (nx < 2 || ny < 2) return emptyResult('brunner-munzel', 'Brunnera–Munzela', 'W', 'Każda grupa potrzebuje co najmniej 2 wartości.', alternative);
  const all = new Float64Array(nx + ny);
  all.set(a);
  all.set(b, nx);
  const rc = averageRanks(all);
  const rx = averageRanks(a);
  const ry = averageRanks(b);
  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < nx; i++) meanX += rc[i] / nx;
  for (let j = 0; j < ny; j++) meanY += rc[nx + j] / ny;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < nx; i++) sx += (rc[i] - rx[i] - meanX + (nx + 1) / 2) ** 2;
  for (let j = 0; j < ny; j++) sy += (rc[nx + j] - ry[j] - meanY + (ny + 1) / 2) ** 2;
  sx /= nx - 1;
  sy /= ny - 1;
  const spread = Math.sqrt(nx * sx + ny * sy);
  const W = (nx * ny * (meanY - meanX)) / ((nx + ny) * spread);
  const df = (nx * sx + ny * sy) ** 2 / ((nx * sx) ** 2 / (nx - 1) + (ny * sy) ** 2 / (ny - 1));
  const pHat = (meanY - (ny + 1) / 2) / nx;
  const se = spread / (nx * ny);
  const q = tQuantile((1 + level) / 2, df);
  if (!(spread > 0)) {
    return makeResult({ ...emptyResult('brunner-munzel', 'Brunnera–Munzela', 'W', 'Grupy całkowicie rozdzielone albo bez rozrzutu rang — wariancja rang zastępczych wynosi 0.', alternative), estimate: pHat });
  }
  return makeResult({
    test: 'brunner-munzel', name: 'Brunnera–Munzela', statistic: W, statisticName: 'W', df, pValue: pValueT(W, df, alternative), alternative,
    estimate: pHat, ci: { lower: pHat - q * se, upper: pHat + q * se, level }, method: 'asymptotic',
    effects: [{ key: 'probabilityOfSuperiority', name: 'szansa przewyższenia (b > a)', value: pHat, lower: pHat - q * se, upper: pHat + q * se, level }],
    warnings: nx < 10 || ny < 10 ? ['Grupy poniżej 10 — przybliżenie rozkładem t bywa niedokładne; rozważ wersję permutacyjną.'] : [],
    steps: [
      step('meanRankA', 'średnia ranga a (wspólny szereg)', meanX), step('meanRankB', 'średnia ranga b (wspólny szereg)', meanY),
      step('pHat', 'szansa przewyższenia', pHat, '(średnia ranga b − (nB + 1)/2) / nA'),
      step('varianceA', 'wariancja rang zastępczych a', sx), step('varianceB', 'wariancja rang zastępczych b', sy),
      step('W', 'W', W, '(p̂ − ½) × nA·nB / pierwiastek(nA·S²a + nB·S²b)'), step('df', 'stopnie swobody', df),
    ],
  });
}

// ═════════════════════════════ Kołmogorow–Smirnow (2 próby) ═════════════════════════════

/**
 * Dokładna szansa przekroczenia granicy przez losową ścieżkę (Hodges): ścieżka idzie z (0, 0) do (m, n),
 * krok w prawo = kolejna wartość z a, w górę = z b; w punkcie (i, j) odstęp schodków × m·n = i·n − j·m.
 * Masę prawdopodobieństwa, która dotknie granicy h, sumujemy od razu (dokładne także dla maleńkich p).
 */
function ksPathExceedProbability(m: number, n: number, h: number, twoSided: boolean): number {
  const outside = (i: number, j: number): boolean => {
    const gap = i * n - j * m;
    return twoSided ? Math.abs(gap) >= h : gap >= h;
  };
  let row = new Float64Array(n + 1); // prob[i][j] dla bieżącego i
  row[0] = 1;
  let exceeded = 0;
  for (let i = 0; i <= m; i++) {
    const next = new Float64Array(n + 1);
    for (let j = 0; j <= n; j++) {
      const p = row[j];
      if (p === 0) continue;
      const left = m - i + n - j;
      if (left === 0) continue;
      if (i < m) {
        const q = (p * (m - i)) / left;
        if (outside(i + 1, j)) exceeded += q;
        else next[j] += q;
      }
      if (j < n) {
        const q = (p * (n - j)) / left;
        if (outside(i, j + 1)) exceeded += q;
        else row[j + 1] += q;
      }
    }
    row = next;
  }
  return Math.min(1, exceeded);
}

export interface KsTwoSampleOptions {
  alternative?: Alternative;
  /** 'auto' (domyślnie: dokładnie, gdy nA·nB ≤ 1 000 000), 'exact', 'asymptotic'. */
  method?: 'auto' | 'exact' | 'asymptotic';
}

/**
 * Kołmogorow–Smirnow dla dwóch prób (scipy.stats.ks_2samp(a, b)): czy całe rozkłady się różnią?
 *   D = największy pionowy odstęp między schodkami (dystrybuantami empirycznymi) a i b.
 *   'greater': D+ = największe (schodki a − schodki b) — a leży niżej, czyli b ma większe wartości.
 *   'less':    D− = największe (schodki b − schodki a).
 * Wartość p dokładnie (ścieżki w kratce) albo asymptotycznie (rozkład Kołmogorowa / wzór wykładniczy dla jednej strony).
 */
export function ksTwoSample(aIn: ArrayLike<number>, bIn: ArrayLike<number>, options: KsTwoSampleOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'ksTwoSample');
  const a = toArray(aIn, 'ksTwoSample').sort();
  const b = toArray(bIn, 'ksTwoSample').sort();
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return emptyResult('ks-2samp', 'Kołmogorowa–Smirnowa (2 próby)', 'D', 'Każda grupa potrzebuje co najmniej 1 wartości.', alternative);
  // przechodzimy po wszystkich wartościach naraz, porównując schodki po każdej grupie równych wartości
  let i = 0;
  let j = 0;
  let dPlus = 0; // max (Fa − Fb)
  let dMinus = 0; // max (Fb − Fa)
  let where = a[0];
  while (i < m || j < n) {
    const x = j >= n || (i < m && a[i] <= b[j]) ? a[i] : b[j];
    while (i < m && a[i] === x) i++;
    while (j < n && b[j] === x) j++;
    const gap = i / m - j / n;
    if (gap > dPlus) dPlus = gap;
    if (-gap > dMinus) dMinus = -gap;
    if (Math.abs(gap) >= Math.max(dPlus, dMinus)) where = x;
  }
  const D = alternative === 'greater' ? dPlus : alternative === 'less' ? dMinus : Math.max(dPlus, dMinus);
  const method = options.method ?? 'auto';
  const useExact = method === 'exact' || (method === 'auto' && m * n <= 1e6);
  let pValue: number;
  const en = (m * n) / (m + n);
  if (useExact) {
    const h = Math.round(D * m * n);
    pValue = h === 0 ? 1 : alternative === 'less' ? ksPathExceedProbability(n, m, h, false) : ksPathExceedProbability(m, n, h, alternative === 'two-sided');
  } else if (alternative === 'two-sided') {
    pValue = kolmogorovSf(Math.sqrt(en) * D);
  } else {
    // wzór jednostronny Hodgesa z poprawką na skończone próby (jak scipy, method='asymp'):
    // p = e^(−2z² − 2z·(większa + 2·mniejsza) / (3·pierwiastek(większa·mniejsza·(większa + mniejsza)))),  z = pierwiastek(en)·D
    const z = Math.sqrt(en) * D;
    const big = Math.max(m, n);
    const small = Math.min(m, n);
    pValue = Math.min(1, Math.exp(-2 * z * z - (2 * z * (big + 2 * small)) / Math.sqrt(big * small * (big + small)) / 3));
  }
  const warnings: string[] = [];
  if (tieGroups(Float64Array.from([...a, ...b]).sort()).length > 0) warnings.push('Remisy w danych — dokładna wartość p zakłada dane ciągłe (bez remisów) i bywa wtedy zawyżona.');
  return makeResult({
    test: 'ks-2samp', name: 'Kołmogorowa–Smirnowa (2 próby)', statistic: D, statisticName: 'D', pValue, alternative,
    method: useExact ? 'exact' : 'asymptotic', warnings, effects: [{ key: 'D', name: 'największy odstęp schodków', value: D }],
    steps: [step('dPlus', 'największe (schodki a − schodki b)', dPlus), step('dMinus', 'największe (schodki b − schodki a)', dMinus),
      step('D', 'D', D), step('location', 'wartość, przy której odstęp jest największy', where), step('effectiveN', 'liczebność efektywna', en, 'nA·nB / (nA + nB)')],
  });
}

// ═════════════════════════════ wariancje, tempa ═════════════════════════════

/**
 * Test F dla dwóch wariancji: F = wariancja b / wariancja a, df = (nB − 1, nA − 1). 'greater' = b ma większy rozrzut.
 * Przedział ilorazu wariancji: [F / kwantyl F(1 − α/2), F / kwantyl F(α/2)].
 * BARDZO wrażliwy na nienormalność — zwykle lepszy Brown–Forsythe (leveneTest z center='median').
 */
export function fTestVariances(aIn: ArrayLike<number>, bIn: ArrayLike<number>, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'fTestVariances');
  checkLevel(level, 'fTestVariances');
  const A = meanAndVariance(toArray(aIn, 'fTestVariances'));
  const B = meanAndVariance(toArray(bIn, 'fTestVariances'));
  if (A.n < 2 || B.n < 2) return emptyResult('f-variances', 'F dla dwóch wariancji', 'F', 'Każda grupa potrzebuje co najmniej 2 wartości.', alternative);
  const F = B.variance / A.variance;
  const d1 = B.n - 1;
  const d2 = A.n - 1;
  const alpha = 1 - level;
  return makeResult({
    test: 'f-variances', name: 'F dla dwóch wariancji', statistic: F, statisticName: 'F', df: d1, df2: d2,
    pValue: pValueFromTails(fCdf(F, d1, d2), fSf(F, d1, d2), alternative), alternative, estimate: F,
    ci: { lower: F / fQuantile(1 - alpha / 2, d1, d2), upper: F / fQuantile(alpha / 2, d1, d2), level }, method: 'exact',
    effects: [{ key: 'varianceRatio', name: 'iloraz wariancji (b / a)', value: F }],
    warnings: ['Test F zakłada dane normalne; przy telemetrii (ciężkie ogony) lepszy Brown–Forsythe.'],
    steps: [step('varianceA', 'wariancja a', A.variance), step('varianceB', 'wariancja b', B.variance), step('F', 'F', F, 'wariancja b / wariancja a')],
  });
}

/**
 * Iloraz temp Poissona przy różnym czasie obserwacji: czy tempo błędów w b różni się od tempa w a?
 * Warunkowo na sumę zdarzeń: zdarzenia b ~ dwumianowy(suma, p0), p0 = ekspozycja b / (ekspozycja a + ekspozycja b)
 * (gdyby tempa były równe, zdarzenia dzielą się w proporcji czasu) → binomialTest.
 * Iloraz temp = (zdarzenia b / ekspozycja b) / (zdarzenia a / ekspozycja a); przedział z przedziału Cloppera–Pearsona dla p:
 * iloraz = p / (1 − p) × ekspozycja a / ekspozycja b.
 * ODSTĘPSTWO: scipy.stats.poisson_means_test to inny test (E-test Krishnamoorthy'ego); wzorzec: scipy.stats.binomtest.
 */
export function poissonRatioTest(eventsA: number, exposureA: number, eventsB: number, exposureB: number, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'poissonRatioTest');
  if (!(exposureA > 0 && exposureB > 0)) throw new Error('poissonRatioTest: ekspozycje muszą być dodatnie');
  for (const e of [eventsA, eventsB]) if (!Number.isInteger(e) || e < 0) throw new Error('poissonRatioTest: liczby zdarzeń muszą być całkowite i nieujemne');
  const total = eventsA + eventsB;
  if (total === 0) return emptyResult('poisson-ratio', 'iloraz temp Poissona', 'zdarzenia b', 'Brak zdarzeń w obu grupach.', alternative);
  const p0 = exposureB / (exposureA + exposureB);
  const inner = binomialTest(eventsB, total, p0, alternative, level);
  const ci = proportionCI(eventsB, total, level, 'clopper-pearson');
  const toRatio = (p: number) => (p / (1 - p)) * (exposureA / exposureB);
  const ratio = eventsB / exposureB / (eventsA / exposureA);
  return makeResult({
    test: 'poisson-ratio', name: 'iloraz temp Poissona', statistic: eventsB, statisticName: 'zdarzenia b (z sumy)', pValue: inner.pValue, alternative,
    estimate: ratio, ci: { lower: toRatio(ci.lower), upper: toRatio(ci.upper), level }, method: 'exact',
    effects: [{ key: 'rateRatio', name: 'iloraz temp (b / a)', value: ratio, lower: toRatio(ci.lower), upper: toRatio(ci.upper), level }],
    steps: [
      step('rateA', 'tempo a', eventsA / exposureA, 'zdarzenia a / ekspozycja a'), step('rateB', 'tempo b', eventsB / exposureB, 'zdarzenia b / ekspozycja b'),
      step('total', 'suma zdarzeń', total), step('p0', 'udział b, gdyby tempa były równe', p0, 'ekspozycja b / suma ekspozycji'),
      step('expectedB', 'oczekiwane zdarzenia b', total * p0, 'suma zdarzeń × udział'),
    ],
  });
}

// ═════════════════════════════ symulacyjne ═════════════════════════════

export interface TwoSamplePermutationOptions {
  rng: Rng;
  resamples?: number;
  statistic?: Statistic;
  alternative?: Alternative;
}

/**
 * Test permutacyjny dla dwóch grup (opakowanie `permutationTest` z permutation.ts w kształt TestResult):
 * różnica = miara(b) − miara(a); tasujemy etykiety grup. Rozkład różnic z tasowań w details.distribution.
 */
export function twoSamplePermutation(a: ArrayLike<number>, b: ArrayLike<number>, options: TwoSamplePermutationOptions): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'twoSamplePermutation');
  if (a.length === 0 || b.length === 0) return emptyResult('permutation-2samp', 'permutacyjny (2 grupy)', 'różnica miar', 'Każda grupa potrzebuje co najmniej 1 wartości.', alternative);
  const r = permutationTest(a, b, { rng: options.rng, resamples: options.resamples, statistic: options.statistic, alternative });
  return makeResult({
    test: 'permutation-2samp', name: 'permutacyjny (2 grupy)', statistic: r.observed, statisticName: 'różnica miar (b − a)', pValue: r.pValue, alternative,
    estimate: r.observed, method: 'monte-carlo',
    steps: [step('observed', 'różnica zaobserwowana', r.observed, 'miara(b) − miara(a)'), step('resamples', 'tasowania', r.resamples),
      step('extreme', 'co najmniej tak skrajne', r.extreme), step('pValue', 'wartość p', r.pValue, '(skrajne + 1) / (tasowania + 1)')],
    details: { distribution: r.diffs, extreme: r.extreme },
  });
}

export interface TwoSampleBootstrapOptions {
  rng: Rng;
  resamples?: number;
  level?: number;
  method?: BootstrapMethod;
}

export interface TwoSampleBootstrapResult {
  /** miara(b) − miara(a) na danych. */
  estimate: number;
  lower: number;
  upper: number;
  level: number;
  /** Różnice z kolejnych losowań. */
  distribution: Float64Array;
  standardError: number;
}

/**
 * Bootstrap różnicy dowolnej miary (karta „Bootstrapowy"):
 *   1. różnica = miara(b) − miara(a) na danych,
 *   2. losujemy ze zwracaniem OSOBNO z a i z b (każda grupa w swojej liczebności) i liczymy różnicę; powtarzamy,
 *   3. przedział z percentyli rozkładu różnic (albo 'basic'); błąd standardowy = odchylenie tego rozkładu.
 * Zero poza przedziałem ⇔ różnica „istotna" na poziomie 1 − poziom (lekcja 7.6).
 */
export function twoSampleBootstrap(a: ArrayLike<number>, b: ArrayLike<number>, statistic: (sample: Float64Array) => number, options: TwoSampleBootstrapOptions): TwoSampleBootstrapResult {
  if (a.length === 0 || b.length === 0) throw new Error('twoSampleBootstrap: każda grupa potrzebuje co najmniej 1 wartości');
  const resamples = options.resamples ?? 10000;
  const level = options.level ?? 0.95;
  checkLevel(level, 'twoSampleBootstrap');
  const estimate = statistic(Float64Array.from(b)) - statistic(Float64Array.from(a));
  const workA = new Float64Array(a.length);
  const workB = new Float64Array(b.length);
  const distribution = new Float64Array(resamples);
  for (let r = 0; r < resamples; r++) {
    const sa = statistic(resample(a, options.rng, workA));
    const sb = statistic(resample(b, options.rng, workB));
    distribution[r] = sb - sa;
  }
  const { lower, upper } = bootstrapInterval(distribution, estimate, level, options.method ?? 'percentile');
  return { estimate, lower, upper, level, distribution, standardError: Math.sqrt(meanAndVariance(distribution).variance) };
}

export interface PercentileDiffOptions {
  rng: Rng;
  resamples?: number;
  level?: number;
  alternative?: Alternative;
}

/**
 * Test dla percentyli (np. czy p95 czasu klatki się zmienił): miara = percentyl `percent` (0…100, interpolacja liniowa).
 *   przedział: twoSampleBootstrap różnicy percentyli,  wartość p: tasowanie etykiet (twoSamplePermutation).
 * Wysokie percentyle przy małych próbach są niestabilne — ostrzeżenie, gdy w ogonie jest < 10 obserwacji.
 */
export function percentileDiffTest(a: ArrayLike<number>, b: ArrayLike<number>, percent: number, options: PercentileDiffOptions): TestResult {
  if (!(percent >= 0 && percent <= 100)) throw new Error(`percentileDiffTest: percentyl musi leżeć w [0, 100], dostałem ${percent}`);
  const alternative = options.alternative ?? 'two-sided';
  const measure = (s: Float64Array) => percentileSorted(s.sort(), percent);
  const level = options.level ?? 0.95;
  const boot = twoSampleBootstrap(a, b, measure, { rng: options.rng, resamples: options.resamples, level });
  const perm = twoSamplePermutation(a, b, { rng: options.rng, resamples: options.resamples, statistic: measure, alternative });
  const tail = Math.min(a.length, b.length) * Math.min(percent, 100 - percent) / 100;
  return makeResult({
    test: 'percentile-diff', name: `różnica percentyla ${percent}`, statistic: boot.estimate, statisticName: `różnica p${percent} (b − a)`,
    pValue: perm.pValue, alternative, estimate: boot.estimate, ci: { lower: boot.lower, upper: boot.upper, level }, method: 'monte-carlo',
    warnings: tail < 10 ? ['W ogonie jest mniej niż 10 obserwacji — percentyl jest niestabilny, przedział może być za wąski.'] : [],
    steps: [step('percentileA', `p${percent} w a`, measure(Float64Array.from(a))), step('percentileB', `p${percent} w b`, measure(Float64Array.from(b))),
      step('difference', 'różnica', boot.estimate, 'percentyl b − percentyl a'), step('standardError', 'błąd z bootstrapu', boot.standardError)],
    details: { bootstrap: boot.distribution, permutation: perm.details?.distribution },
  });
}
