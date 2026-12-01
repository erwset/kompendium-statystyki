/**
 * Katalog testów, część 8.F (zależność) i 8.G (kolejność, czas, losowość ciągu).
 *
 * SPIS FUNKCJI
 * ── F. Zależność ──
 *   pearsonTest(x, y, alternative?, level?)       korelacja Pearsona: t = r·pierwiastek((n − 2)/(1 − r²)); przedział Fishera
 *   spearmanTest(x, y, alternative?)              Spearmana: Pearson na rangach (rozkład t)
 *   kendallTest(x, y, options?)                   tau-b Kendalla: przewaga par zgodnych (dokładnie albo dzwonem z remisami)
 *   kendallExactDistribution(n)                   rozkład liczby par niezgodnych bez remisów (liczby Mahonowe, jako szanse)
 *   pointBiserialTest(values, groups01, alternative?)  punktowo-dwuseryjna: liczba kontra tak/nie (równoważna testowi t)
 *   correlationPermutationTest(x, y, options)     permutacyjny zależności: tasowanie jednej kolumny niszczy związek
 *   mantelTest(distA, distB, options)             Mantela: związek dwóch macierzy odległości (np. przestrzeń kontra wartości)
 * ── G. Kolejność i czas ──
 *   runsTest(xs, options?)                        serii Walda–Wolfowitza: liczba ciągów powyżej/poniżej progu
 *   autocorrelation(xs, maxLag)                   autokorelacje dla przesunięć 0…maxLag
 *   ljungBox(xs, lags, options?)                  Ljunga–Boxa (i Boxa–Pierce'a): czy sąsiednie pomiary są powiązane
 *   durbinWatson(residuals)                       Durbina–Watsona dla reszt regresji (+ przybliżona wartość p z autokorelacji)
 *   mannKendall(xs, alternative?)                 Manna–Kendalla: trend monotoniczny + nachylenie Sena
 *   adfTest(xs, options?)                         rozszerzony Dickeya–Fullera: pierwiastek jednostkowy (szereg „błądzi")
 *   kpssTest(xs, options?)                        KPSS: stacjonarność (odwrotna hipoteza niż ADF)
 *   cusumTest(xs, options?)                       CUSUM: skumulowane odchylenia od średniej — „daszek" w miejscu zmiany
 *   pettittTest(xs)                               Pettitta: czy i kiedy poziom się zmienił (na rangach)
 *   chowTest(x, y, breakIndex)                    Chowa: czy zależność y od x zmieniła się w znanym punkcie
 *
 * ZGODNOŚĆ: pearsonTest = scipy.stats.pearsonr (+ confidence_interval); spearmanTest = scipy.stats.spearmanr;
 * kendallTest = scipy.stats.kendalltau (method 'exact' / 'asymptotic'); pointBiserialTest = scipy.stats.pointbiserialr.
 * Ljung–Box, Durbin–Watson, ADF, KPSS, Mann–Kendall, Pettitt, Chow, serie — statsmodels brak w środowisku: wzorce ze wzorów
 * w numpy (generate_htest.py). ADF: wartości krytyczne z powierzchni odpowiedzi MacKinnona (2010) — sprawdzane w testach
 * symulacją błądzenia losowego; wartość p z symulacji (rng) albo interpolowana między wartościami krytycznymi 1–10%
 * (poza tym zakresem obcięta, z ostrzeżeniem). KPSS: wartość p interpolowana z tablicy Kwiatkowskiego i in. (jak statsmodels),
 * domyślne opóźnienia = ⌈12 × (n/100)^(1/4)⌉ (statsmodels nlags='legacy').
 */

import { pearson, ranks, median } from './describe';
import { normalQuantile, fSf } from './dist';
import { logChoose } from './special';
import type { Rng } from './rng';
import { chi2Sf } from './dist';
import {
  checkAlternative, checkLevel, emptyResult, kolmogorovSf, leastSquares, makeResult, meanAndVariance, pValueFromTails, pValueNormal, pValueT, step,
  toArray, type Alternative, type TestResult,
} from './htest-core';

function checkPairs(x: ArrayLike<number>, y: ArrayLike<number>, where: string): [Float64Array, Float64Array] {
  if (x.length !== y.length) throw new Error(`${where}: x i y muszą mieć tę samą długość`);
  return [toArray(x, where), toArray(y, where)];
}

// ═════════════════════════════ F. korelacje ═════════════════════════════

/**
 * Test korelacji Pearsona (scipy.stats.pearsonr):
 *   r = korelacja,  t = r × pierwiastek((n − 2) / (1 − r²)),  df = n − 2.
 * Przedział (przekształcenie Fishera): z = atanh(r), błąd = 1 / pierwiastek(n − 3), granice = tanh(z ± kwantyl × błąd).
 */
export function pearsonTest(xIn: ArrayLike<number>, yIn: ArrayLike<number>, alternative: Alternative = 'two-sided', level = 0.95): TestResult {
  checkAlternative(alternative, 'pearsonTest');
  checkLevel(level, 'pearsonTest');
  const [x, y] = checkPairs(xIn, yIn, 'pearsonTest');
  const n = x.length;
  if (n < 3) return emptyResult('pearson', 'korelacja Pearsona', 'r', 'Potrzeba co najmniej 3 par.', alternative);
  const r = pearson(x, y);
  if (Number.isNaN(r)) return emptyResult('pearson', 'korelacja Pearsona', 'r', 'Jedna z kolumn jest stała.', alternative);
  const df = n - 2;
  const t = Math.abs(r) === 1 ? Math.sign(r) * Infinity : r * Math.sqrt(df / (1 - r * r));
  let lower = NaN;
  let upper = NaN;
  if (n > 3) {
    const z = Math.atanh(r);
    const se = 1 / Math.sqrt(n - 3);
    if (alternative === 'two-sided') {
      const q = normalQuantile((1 + level) / 2);
      lower = Math.tanh(z - q * se);
      upper = Math.tanh(z + q * se);
    } else {
      const q = normalQuantile(level);
      lower = alternative === 'greater' ? Math.tanh(z - q * se) : -1;
      upper = alternative === 'less' ? Math.tanh(z + q * se) : 1;
    }
  }
  return makeResult({
    test: 'pearson', name: 'korelacja Pearsona', statistic: r, statisticName: 'r', df, pValue: pValueT(t, df, alternative), alternative, estimate: r,
    ci: { lower, upper, level }, method: 'exact', effects: [{ key: 'r', name: 'r', value: r, lower, upper, level }, { key: 'rSquared', name: 'r² (część wspólnej zmienności)', value: r * r }],
    steps: [step('n', 'liczba par', n), step('r', 'r', r), step('t', 't', t, 'r × pierwiastek((n − 2) / (1 − r²))'), step('df', 'stopnie swobody', df, 'n − 2')],
  });
}

/** Spearman (scipy.stats.spearmanr): korelacja Pearsona RANG, wartość p z rozkładu t o n − 2 stopniach. */
export function spearmanTest(xIn: ArrayLike<number>, yIn: ArrayLike<number>, alternative: Alternative = 'two-sided'): TestResult {
  checkAlternative(alternative, 'spearmanTest');
  const [x, y] = checkPairs(xIn, yIn, 'spearmanTest');
  const n = x.length;
  if (n < 3) return emptyResult('spearman', 'korelacja Spearmana', 'rho', 'Potrzeba co najmniej 3 par.', alternative);
  const rx = ranks(x);
  const ry = ranks(y);
  const rho = pearson(rx, ry);
  if (Number.isNaN(rho)) return emptyResult('spearman', 'korelacja Spearmana', 'rho', 'Jedna z kolumn jest stała.', alternative);
  const df = n - 2;
  const t = Math.abs(rho) === 1 ? Math.sign(rho) * Infinity : rho * Math.sqrt(df / (1 - rho * rho));
  return makeResult({
    test: 'spearman', name: 'korelacja Spearmana', statistic: rho, statisticName: 'rho', df, pValue: pValueT(t, df, alternative), alternative, estimate: rho,
    method: 'asymptotic', effects: [{ key: 'rho', name: 'rho Spearmana', value: rho }],
    warnings: n < 10 ? ['Mniej niż 10 par — przybliżenie t dla rho jest zgrubne; użyj wersji permutacyjnej.'] : [],
    steps: [step('ranksX', 'rangi x', Array.from(rx)), step('ranksY', 'rangi y', Array.from(ry)), step('rho', 'rho', rho, 'korelacja Pearsona rang'), step('t', 't', t)],
  });
}

/**
 * Rozkład liczby par niezgodnych przy n parach bez remisów i bez związku (każda kolejność równie możliwa):
 * dist[d] = szansa d par niezgodnych. Rekurencja: dokładamy k-ty element na jedno z k miejsc (dodaje 0…k − 1 niezgodnych).
 */
export function kendallExactDistribution(n: number): Float64Array {
  const maxD = (n * (n - 1)) / 2;
  let dist = new Float64Array(maxD + 1);
  dist[0] = 1;
  for (let k = 2; k <= n; k++) {
    const next = new Float64Array(maxD + 1);
    const reach = ((k - 1) * (k - 2)) / 2;
    let running = 0; // suma ruchoma dist[d − k + 1 … d]
    for (let d = 0; d <= reach + k - 1; d++) {
      if (d <= reach) running += dist[d];
      if (d - k >= 0) running -= dist[d - k];
      next[d] = running / k;
    }
    dist = next;
  }
  return dist;
}

function tieStats(sorted: Float64Array): { pairs: number; t0: number; t1: number } {
  let pairs = 0;
  let t0 = 0;
  let t1 = 0;
  let start = 0;
  while (start < sorted.length) {
    let end = start + 1;
    while (end < sorted.length && sorted[end] === sorted[start]) end++;
    const t = end - start;
    pairs += (t * (t - 1)) / 2;
    t0 += t * (t - 1) * (t - 2);
    t1 += t * (t - 1) * (2 * t + 5);
    start = end;
  }
  return { pairs, t0, t1 };
}

export interface KendallOptions {
  alternative?: Alternative;
  /** 'auto' (domyślnie: dokładnie przy braku remisów i n ≤ 33, jak scipy), 'exact', 'asymptotic'. */
  method?: 'auto' | 'exact' | 'asymptotic';
}

/**
 * tau-b Kendalla (scipy.stats.kendalltau):
 *   pary zgodne C (x i y rosną razem), niezgodne D; tau-b = (C − D) / pierwiastek(pary bez remisu w x × pary bez remisu w y).
 *   Dokładnie: rozkład D przy braku związku (bez remisów). Dzwonem: z = (C − D) / pierwiastek(wariancja z poprawkami na remisy).
 */
export function kendallTest(xIn: ArrayLike<number>, yIn: ArrayLike<number>, options: KendallOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'kendallTest');
  const [x, y] = checkPairs(xIn, yIn, 'kendallTest');
  const n = x.length;
  if (n < 2) return emptyResult('kendall', 'tau Kendalla', 'tau', 'Potrzeba co najmniej 2 par.', alternative);
  let C = 0;
  let D = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const s = (x[j] - x[i]) * (y[j] - y[i]);
      if (s > 0) C++;
      else if (s < 0) D++;
    }
  }
  const tx = tieStats(Float64Array.from(x).sort());
  const ty = tieStats(Float64Array.from(y).sort());
  const total = (n * (n - 1)) / 2;
  const tau = (C - D) / Math.sqrt((total - tx.pairs) * (total - ty.pairs));
  if (!Number.isFinite(tau)) return emptyResult('kendall', 'tau Kendalla', 'tau', 'Jedna z kolumn jest stała.', alternative);
  const noTies = tx.pairs === 0 && ty.pairs === 0;
  const method = options.method ?? 'auto';
  const exact = noTies && (method === 'exact' || (method === 'auto' && (n <= 33 || Math.min(D, total - D) <= 1)));
  let pValue: number;
  let z = NaN;
  if (exact) {
    const dist = kendallExactDistribution(n);
    let lowD = 0; // szansa ≤ D niezgodnych (silna zależność dodatnia)
    let highD = 0;
    for (let d = 0; d < dist.length; d++) {
      if (d <= D) lowD += dist[d];
      if (d >= D) highD += dist[d];
    }
    pValue = pValueFromTails(highD, lowD, alternative); // 'greater' (dodatnia zależność) = mało niezgodnych
  } else {
    const m = n * (n - 1);
    const variance = (m * (2 * n + 5) - tx.t1 - ty.t1) / 18 + (2 * tx.pairs * ty.pairs) / m + (n > 2 ? (tx.t0 * ty.t0) / (9 * m * (n - 2)) : 0);
    z = (C - D) / Math.sqrt(variance);
    pValue = pValueNormal(z, alternative);
  }
  return makeResult({
    test: 'kendall', name: 'tau Kendalla', statistic: tau, statisticName: 'tau-b', pValue, alternative, estimate: tau, method: exact ? 'exact' : 'asymptotic',
    effects: [{ key: 'tau', name: 'tau-b', value: tau }],
    steps: [step('concordant', 'pary zgodne', C), step('discordant', 'pary niezgodne', D), step('tiesX', 'pary z remisem w x', tx.pairs), step('tiesY', 'pary z remisem w y', ty.pairs),
      step('tau', 'tau-b', tau, '(zgodne − niezgodne) / pierwiastek(pary bez remisu w x × pary bez remisu w y)'), ...(exact ? [] : [step('z', 'z', z)])],
  });
}

/**
 * Korelacja punktowo-dwuseryjna (scipy.stats.pointbiserialr(groups01, values)): Pearson między liczbą a kodem 0/1.
 * Równoważna testowi t Studenta: r = t / pierwiastek(t² + df). 'greater' = w grupie 1 wartości większe.
 */
export function pointBiserialTest(values: ArrayLike<number>, groups01: ArrayLike<number>, alternative: Alternative = 'two-sided'): TestResult {
  for (let i = 0; i < groups01.length; i++) if (groups01[i] !== 0 && groups01[i] !== 1) throw new Error('pointBiserialTest: grupy muszą być kodowane 0/1');
  const inner = pearsonTest(groups01, values, alternative);
  return { ...inner, test: 'point-biserial', name: 'korelacja punktowo-dwuseryjna', statisticName: 'r_pb' };
}

export interface CorrelationPermutationOptions {
  rng: Rng;
  resamples?: number;
  method?: 'pearson' | 'spearman' | ((x: Float64Array, y: Float64Array) => number);
  alternative?: Alternative;
}

/**
 * Permutacyjny test zależności: miara związku na danych, potem tasujemy kolumnę y (niszczy każdy związek,
 * zostawia rozkłady obu kolumn) i liczymy miarę od nowa. p = (skrajne + 1) / (tasowania + 1).
 */
export function correlationPermutationTest(xIn: ArrayLike<number>, yIn: ArrayLike<number>, options: CorrelationPermutationOptions): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'correlationPermutationTest');
  let [x, y] = checkPairs(xIn, yIn, 'correlationPermutationTest');
  if (x.length < 3) return emptyResult('correlation-permutation', 'permutacyjny zależności', 'r', 'Potrzeba co najmniej 3 par.', alternative);
  const method = options.method ?? 'pearson';
  if (method === 'spearman') {
    x = ranks(x);
    y = ranks(y);
  }
  const measure = typeof method === 'function' ? method : (a: Float64Array, b: Float64Array) => pearson(a, b);
  const observed = measure(x, y);
  const resamples = options.resamples ?? 10000;
  const work = Float64Array.from(y);
  const distribution = new Float64Array(resamples);
  let extreme = 0;
  const tol = 1e-12 * Math.max(1, Math.abs(observed));
  for (let r = 0; r < resamples; r++) {
    for (let i = work.length - 1; i > 0; i--) {
      const j = options.rng.int(0, i);
      const t = work[i];
      work[i] = work[j];
      work[j] = t;
    }
    const v = measure(x, work);
    distribution[r] = v;
    if (alternative === 'greater' ? v >= observed - tol : alternative === 'less' ? v <= observed + tol : Math.abs(v) >= Math.abs(observed) - tol) extreme++;
  }
  return makeResult({
    test: 'correlation-permutation', name: 'permutacyjny zależności', statistic: observed, statisticName: typeof method === 'string' ? method : 'miara',
    pValue: (extreme + 1) / (resamples + 1), alternative, estimate: observed, method: 'monte-carlo',
    steps: [step('observed', 'miara zaobserwowana', observed), step('resamples', 'tasowania', resamples), step('extreme', 'co najmniej tak skrajne', extreme)],
    details: { distribution },
  });
}

export interface MantelOptions {
  rng: Rng;
  resamples?: number;
  method?: 'pearson' | 'spearman';
  alternative?: Alternative;
}

/**
 * Test Mantela: czy bliskość w przestrzeni (macierz odległości A) wiąże się z podobieństwem wartości (macierz B)?
 *   miara = korelacja elementów nad przekątną A i B,
 *   tasujemy jednostki w B (wiersze i kolumny razem — pary zostają spójne) i liczymy korelację od nowa.
 * 'greater' (domyślnie): bliskie w A są też bliskie w B.
 */
export function mantelTest(distA: readonly ArrayLike<number>[], distB: readonly ArrayLike<number>[], options: MantelOptions): TestResult {
  const n = distA.length;
  if (distB.length !== n || distA.some((r) => r.length !== n) || distB.some((r) => r.length !== n)) throw new Error('mantelTest: macierze muszą być kwadratowe i tego samego rozmiaru');
  const alternative = options.alternative ?? 'greater';
  if (n < 3) return emptyResult('mantel', 'Mantela', 'r', 'Potrzeba co najmniej 3 jednostek.', alternative);
  const m = (n * (n - 1)) / 2;
  const a = new Float64Array(m);
  const bFull = new Float64Array(m);
  let k = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    a[k] = distA[i][j];
    bFull[k++] = distB[i][j];
  }
  const spearmanMode = options.method === 'spearman';
  const aUse = spearmanMode ? ranks(a) : a;
  const measure = (b: Float64Array) => pearson(aUse, spearmanMode ? ranks(b) : b);
  const observed = measure(bFull);
  const order = Int32Array.from({ length: n }, (_, i) => i);
  const resamples = options.resamples ?? 5000;
  const b = new Float64Array(m);
  const distribution = new Float64Array(resamples);
  let extreme = 0;
  for (let r = 0; r < resamples; r++) {
    for (let i = n - 1; i > 0; i--) {
      const j = options.rng.int(0, i);
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    k = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) b[k++] = distB[order[i]][order[j]];
    const v = measure(b);
    distribution[r] = v;
    if (alternative === 'greater' ? v >= observed - 1e-12 : alternative === 'less' ? v <= observed + 1e-12 : Math.abs(v) >= Math.abs(observed) - 1e-12) extreme++;
  }
  return makeResult({
    test: 'mantel', name: 'Mantela', statistic: observed, statisticName: 'r', pValue: (extreme + 1) / (resamples + 1), alternative, method: 'monte-carlo',
    steps: [step('pairs', 'pary jednostek', m, 'n(n − 1)/2'), step('r', 'korelacja odległości', observed), step('extreme', 'co najmniej tak skrajne', extreme)],
    details: { distribution },
  });
}

// ═════════════════════════════ G. kolejność i czas ═════════════════════════════

export interface RunsOptions {
  /** Próg podziału (domyślnie mediana). Wartości równe progowi są pomijane. */
  threshold?: number;
  alternative?: Alternative;
  /** 'auto' (dokładnie dla n ≤ 50), 'exact', 'asymptotic'. */
  method?: 'auto' | 'exact' | 'asymptotic';
}

/** Szansa dokładnie r serii przy n1 „plusach" i n2 „minusach" ułożonych losowo. */
function runsProbability(r: number, n1: number, n2: number): number {
  const logTotal = logChoose(n1 + n2, n1);
  const c = (n: number, k: number) => (k < 0 || k > n ? -Infinity : logChoose(n, k));
  if (r % 2 === 0) {
    const k = r / 2;
    return 2 * Math.exp(c(n1 - 1, k - 1) + c(n2 - 1, k - 1) - logTotal);
  }
  const k = (r - 1) / 2;
  return Math.exp(c(n1 - 1, k - 1) + c(n2 - 1, k) - logTotal) + Math.exp(c(n1 - 1, k) + c(n2 - 1, k - 1) - logTotal);
}

/**
 * Test serii Walda–Wolfowitza: czy kolejność wygląda na losową?
 *   1. każda wartość dostaje „+" (powyżej progu) albo „−" (poniżej); równe progowi pomijamy,
 *   2. seria = ciąg tych samych znaków; R = liczba serii,
 *   3. bez porządku: średnia R = 2·n₊·n₋/N + 1, wariancja = 2n₊n₋(2n₊n₋ − N) / (N²(N − 1)).
 * Za mało serii ('less') = skupianie / trend; za dużo ('greater') = naprzemienność.
 */
export function runsTest(xs: ArrayLike<number>, options: RunsOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'runsTest');
  const data = toArray(xs, 'runsTest');
  if (data.length < 2) return emptyResult('runs', 'serii (Walda–Wolfowitza)', 'R', 'Potrzeba co najmniej 2 wartości.', alternative);
  const threshold = options.threshold ?? median(data);
  const signs = Array.from(data).filter((v) => v !== threshold).map((v) => v > threshold);
  const n1 = signs.filter(Boolean).length;
  const n2 = signs.length - n1;
  const N = n1 + n2;
  if (n1 === 0 || n2 === 0) return emptyResult('runs', 'serii (Walda–Wolfowitza)', 'R', 'Wszystkie wartości po jednej stronie progu.', alternative);
  let R = 1;
  for (let i = 1; i < N; i++) if (signs[i] !== signs[i - 1]) R++;
  const mean = (2 * n1 * n2) / N + 1;
  const variance = (2 * n1 * n2 * (2 * n1 * n2 - N)) / (N * N * (N - 1));
  const method = options.method ?? 'auto';
  const exact = method === 'exact' || (method === 'auto' && N <= 50);
  let pValue: number;
  let z = NaN;
  if (exact) {
    let lower = 0;
    let upper = 0;
    for (let r = 2; r <= N; r++) {
      const p = runsProbability(r, n1, n2);
      if (r <= R) lower += p;
      if (r >= R) upper += p;
    }
    pValue = pValueFromTails(lower, upper, alternative);
  } else {
    z = (R - mean) / Math.sqrt(variance);
    pValue = pValueNormal(z, alternative);
  }
  return makeResult({
    test: 'runs', name: 'serii (Walda–Wolfowitza)', statistic: R, statisticName: 'liczba serii', pValue, alternative, method: exact ? 'exact' : 'asymptotic',
    warnings: data.length - N > 0 ? [`Pominięto ${data.length - N} wartości równych progowi.`] : [],
    steps: [step('threshold', 'próg', threshold), step('above', 'powyżej progu', n1), step('below', 'poniżej progu', n2), step('runs', 'serie', R),
      step('expectedRuns', 'oczekiwane serie', mean, '2·n₊·n₋ / N + 1'), step('sdRuns', 'odchylenie liczby serii', Math.sqrt(variance)), ...(exact ? [] : [step('z', 'z', z)])],
  });
}

/**
 * Autokorelacje dla przesunięć 0…maxLag:
 *   autokorelacja(k) = suma (x_t − średnia)(x_(t+k) − średnia) / suma (x_t − średnia)²  (wspólny mianownik, jak statsmodels.acf).
 */
export function autocorrelation(xs: ArrayLike<number>, maxLag: number): Float64Array {
  const data = toArray(xs, 'autocorrelation');
  const n = data.length;
  const { mean } = meanAndVariance(data);
  let denominator = 0;
  for (let t = 0; t < n; t++) denominator += (data[t] - mean) ** 2;
  const out = new Float64Array(Math.min(maxLag, n - 1) + 1);
  for (let k = 0; k < out.length; k++) {
    let s = 0;
    for (let t = 0; t + k < n; t++) s += (data[t] - mean) * (data[t + k] - mean);
    out[k] = s / denominator;
  }
  return out;
}

export interface LjungBoxOptions {
  /** Liczba parametrów modelu dopasowanego wcześniej (np. ARMA), odejmowana od stopni swobody. */
  modelDf?: number;
  /** 'ljung-box' (domyślnie) albo 'box-pierce'. */
  variant?: 'ljung-box' | 'box-pierce';
}

/**
 * Test Ljunga–Boxa: czy autokorelacje do przesunięcia h są łącznie zerowe?
 *   Q = n(n + 2) × suma po k = 1…h z autokorelacja(k)² / (n − k),   chi² o h − modelDf stopniach.
 *   Box–Pierce: Q = n × suma autokorelacja(k)².
 * W telemetrii (kolejne klatki, kolejne sekundy) autokorelacja jest regułą — a łamie niezależność, którą zakłada większość testów.
 */
export function ljungBox(xs: ArrayLike<number>, lags: number, options: LjungBoxOptions = {}): TestResult {
  const n = xs.length;
  if (!Number.isInteger(lags) || lags < 1) throw new Error('ljungBox: liczba przesunięć musi być dodatnią liczbą całkowitą');
  if (n <= lags + 1) return emptyResult('ljung-box', 'Ljunga–Boxa', 'Q', 'Szereg za krótki dla tylu przesunięć.');
  const acf = autocorrelation(xs, lags);
  const variant = options.variant ?? 'ljung-box';
  const perLag: number[] = [];
  let Q = 0;
  for (let k = 1; k <= lags; k++) {
    Q += variant === 'ljung-box' ? (n * (n + 2) * acf[k] * acf[k]) / (n - k) : n * acf[k] * acf[k];
    perLag.push(Q);
  }
  const df = lags - (options.modelDf ?? 0);
  return makeResult({
    test: variant, name: variant === 'ljung-box' ? 'Ljunga–Boxa' : 'Boxa–Pierce’a', statistic: Q, statisticName: 'Q', df, pValue: chi2Sf(Q, df), method: 'asymptotic',
    effects: [{ key: 'acf1', name: 'autokorelacja przy przesunięciu 1', value: acf[1] }],
    steps: [step('acf', 'autokorelacje (1…h)', Array.from(acf.subarray(1))), step('cumulativeQ', 'Q narastająco', perLag),
      step('Q', 'Q', Q, variant === 'ljung-box' ? 'n(n + 2) × suma autokorelacja² / (n − k)' : 'n × suma autokorelacja²')],
    details: { acf, cumulativeQ: perLag },
  });
}

/**
 * Durbin–Watson dla reszt regresji (w kolejności czasu):
 *   DW = suma (reszta_t − reszta_(t−1))² / suma reszta²  ≈ 2 × (1 − autokorelacja przy przesunięciu 1).
 *   DW ≈ 2: brak autokorelacji; < 1,5 dodatnia; > 2,5 ujemna.
 * Dokładna wartość p zależy od macierzy X regresji — podajemy przybliżoną: z = autokorelacja(1) × pierwiastek(n).
 */
export function durbinWatson(residuals: ArrayLike<number>): TestResult {
  const e = toArray(residuals, 'durbinWatson');
  const n = e.length;
  if (n < 3) return emptyResult('durbin-watson', 'Durbina–Watsona', 'DW', 'Potrzeba co najmniej 3 reszt.');
  let num = 0;
  let den = 0;
  for (let t = 0; t < n; t++) {
    den += e[t] * e[t];
    if (t > 0) num += (e[t] - e[t - 1]) ** 2;
  }
  const DW = num / den;
  const r1 = autocorrelation(e, 1)[1];
  const z = r1 * Math.sqrt(n);
  return makeResult({
    test: 'durbin-watson', name: 'Durbina–Watsona', statistic: DW, statisticName: 'DW', pValue: pValueNormal(z, 'two-sided'), method: 'approximation',
    effects: [{ key: 'rho', name: 'autokorelacja reszt (≈ 1 − DW/2)', value: 1 - DW / 2 }],
    warnings: ['Wartość p przybliżona (autokorelacja przy przesunięciu 1 ~ dzwon o odchyleniu 1/pierwiastek(n)); dokładna zależy od X regresji.'],
    steps: [step('numerator', 'suma kwadratów różnic kolejnych reszt', num), step('denominator', 'suma kwadratów reszt', den), step('DW', 'DW', DW, 'licznik / mianownik'),
      step('acf1', 'autokorelacja reszt (1)', r1)],
  });
}

/**
 * Test Manna–Kendalla (trend monotoniczny):
 *   S = suma po wszystkich parach i < j z znak(x_j − x_i)  — pary „późniejszy większy" minus „późniejszy mniejszy",
 *   wariancja = [n(n − 1)(2n + 5) − suma t(t − 1)(2t + 5) po remisach] / 18,
 *   z = (S − 1)/odchylenie dla S > 0, (S + 1)/odchylenie dla S < 0 (poprawka na ciągłość), 0 dla S = 0.
 * Nachylenie Sena = mediana (x_j − x_i)/(j − i) — odporne tempo zmiany na krok czasu.
 */
export function mannKendall(xs: ArrayLike<number>, alternative: Alternative = 'two-sided'): TestResult {
  checkAlternative(alternative, 'mannKendall');
  const x = toArray(xs, 'mannKendall');
  const n = x.length;
  if (n < 3) return emptyResult('mann-kendall', 'Manna–Kendalla', 'S', 'Potrzeba co najmniej 3 wartości.', alternative);
  let S = 0;
  const slopes: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      S += Math.sign(x[j] - x[i]);
      slopes.push((x[j] - x[i]) / (j - i));
    }
  }
  const ties = tieStats(Float64Array.from(x).sort());
  const variance = (n * (n - 1) * (2 * n + 5) - ties.t1) / 18;
  const sdS = Math.sqrt(variance);
  const z = S > 0 ? (S - 1) / sdS : S < 0 ? (S + 1) / sdS : 0;
  const tau = S / ((n * (n - 1)) / 2);
  return makeResult({
    test: 'mann-kendall', name: 'Manna–Kendalla', statistic: S, statisticName: 'S', pValue: variance > 0 ? pValueNormal(z, alternative) : NaN, alternative,
    estimate: median(slopes), method: 'asymptotic',
    effects: [{ key: 'senSlope', name: 'nachylenie Sena (na krok)', value: median(slopes) }, { key: 'tau', name: 'tau Manna–Kendalla', value: tau }],
    warnings: n < 10 ? ['Mniej niż 10 punktów — przybliżenie dzwonem zgrubne.'] : [],
    steps: [step('S', 'S', S, 'pary „później większy" − pary „później mniejszy"'), step('variance', 'wariancja S', variance, '[n(n − 1)(2n + 5) − poprawka na remisy] / 18'),
      step('z', 'z', z, '(S ∓ 1) / odchylenie'), step('senSlope', 'nachylenie Sena', median(slopes), 'mediana (x_j − x_i)/(j − i)')],
  });
}

// ─────────── stacjonarność ───────────

/** Wartości krytyczne ADF (MacKinnon 2010): b0 + b1/T + b2/T² + b3/T³ dla 1%, 5%, 10%. */
const ADF_CRITICAL: Record<'c' | 'ct', number[][]> = {
  c: [[-3.43035, -6.5393, -16.786, -79.433], [-2.86154, -2.8903, -4.234, -40.04], [-2.56677, -1.5384, -2.809, 0]],
  ct: [[-3.95877, -9.0531, -28.428, -134.155], [-3.41049, -4.3904, -9.036, -45.374], [-3.12705, -2.5856, -3.925, -22.38]],
};

/** Statystyka tau ADF (bez wartości p) — używana też w symulacji. */
function adfStatistic(y: Float64Array, lags: number, regression: 'c' | 'ct'): { tau: number; gamma: number; nobs: number } {
  const n = y.length;
  const dy = new Float64Array(n - 1);
  for (let t = 1; t < n; t++) dy[t - 1] = y[t] - y[t - 1];
  const X: number[][] = [];
  const target: number[] = [];
  for (let t = lags; t < n - 1; t++) {
    // Δy_t (indeks t w dy to różnica y[t+1] − y[t]) objaśniamy przez y[t] i opóźnione różnice
    const row = [y[t], 1];
    if (regression === 'ct') row.push(t + 1);
    for (let l = 1; l <= lags; l++) row.push(dy[t - l]);
    X.push(row);
    target.push(dy[t]);
  }
  const fit = leastSquares(X, target);
  if (!fit) return { tau: NaN, gamma: NaN, nobs: target.length };
  return { tau: fit.coefficients[0] / fit.standardErrors[0], gamma: fit.coefficients[0], nobs: target.length };
}

export interface AdfOptions {
  /** Liczba opóźnionych różnic w regresji (domyślnie ⌊(n − 1)^(1/3)⌋). */
  lags?: number;
  /** 'c' — stała (domyślnie), 'ct' — stała i trend liniowy. */
  regression?: 'c' | 'ct';
  /** Gdy podany: wartość p z symulacji błądzenia losowego tej samej długości. */
  rng?: Rng;
  resamples?: number;
}

/**
 * Rozszerzony test Dickeya–Fullera (ADF): czy szereg ma „pierwiastek jednostkowy" (błądzi, nie wraca do poziomu)?
 *   regresja: zmiana_t = γ × poziom_(t−1) + stała (+ trend) + suma opóźnionych zmian,
 *   tau = γ / błąd γ. Hipoteza zerowa: γ = 0 (błądzenie). Bardzo ujemne tau → szereg wraca do poziomu (stacjonarny).
 * tau NIE ma rozkładu t — porównujemy z wartościami krytycznymi MacKinnona albo z symulacją (rng).
 */
export function adfTest(xs: ArrayLike<number>, options: AdfOptions = {}): TestResult {
  const y = toArray(xs, 'adfTest');
  const n = y.length;
  const regression = options.regression ?? 'c';
  const lags = options.lags ?? Math.floor(Math.cbrt(n - 1));
  if (n < lags + 10) return emptyResult('adf', 'Dickeya–Fullera (ADF)', 'tau', 'Szereg za krótki.', 'less');
  const { tau, gamma, nobs } = adfStatistic(y, lags, regression);
  const critical = ADF_CRITICAL[regression].map((b) => b[0] + b[1] / nobs + b[2] / nobs ** 2 + b[3] / nobs ** 3);
  const warnings: string[] = [];
  let pValue: number;
  let method: string;
  if (options.rng) {
    const resamples = options.resamples ?? 1000;
    const walk = new Float64Array(n);
    let extreme = 0;
    for (let r = 0; r < resamples; r++) {
      walk[0] = 0;
      for (let t = 1; t < n; t++) walk[t] = walk[t - 1] + options.rng.normal();
      if (adfStatistic(walk, lags, regression).tau <= tau) extreme++;
    }
    pValue = (extreme + 1) / (resamples + 1);
    method = 'monte-carlo';
  } else {
    // interpolacja liniowa wartości p między 1%, 5%, 10%
    const levels = [0.01, 0.05, 0.1];
    if (tau <= critical[0]) {
      pValue = 0.01;
      warnings.push('tau poniżej wartości krytycznej 1% — prawdziwe p < 0,01 (podaj rng, by policzyć dokładniej).');
    } else if (tau >= critical[2]) {
      pValue = 0.1;
      warnings.push('tau powyżej wartości krytycznej 10% — prawdziwe p > 0,10 (podaj rng, by policzyć dokładniej).');
    } else {
      const i = tau <= critical[1] ? 0 : 1;
      pValue = levels[i] + ((tau - critical[i]) / (critical[i + 1] - critical[i])) * (levels[i + 1] - levels[i]);
    }
    method = 'interpolation';
  }
  return makeResult({
    test: 'adf', name: 'Dickeya–Fullera (ADF)', statistic: tau, statisticName: 'tau', pValue, alternative: 'less', method, warnings,
    steps: [step('lags', 'opóźnione różnice', lags), step('nobs', 'obserwacje w regresji', nobs), step('gamma', 'γ (reakcja zmiany na poziom)', gamma),
      step('tau', 'tau', tau, 'γ / błąd γ'), step('critical', 'wartości krytyczne 1%, 5%, 10%', critical)],
    details: { critical },
  });
}

const KPSS_TABLE: Record<'c' | 'ct', number[]> = { c: [0.347, 0.463, 0.574, 0.739], ct: [0.119, 0.146, 0.176, 0.216] };
const KPSS_P = [0.1, 0.05, 0.025, 0.01];

export interface KpssOptions {
  regression?: 'c' | 'ct';
  /** Liczba opóźnień w długookresowej wariancji (domyślnie ⌈12 × (n/100)^(1/4)⌉). */
  lags?: number;
}

/**
 * Test KPSS: hipoteza zerowa = szereg JEST stacjonarny (odwrotnie niż ADF).
 *   1. reszty e z regresji na stałą (albo stałą i trend),  2. sumy narastające S_t reszt,
 *   3. wariancja długookresowa (Newey–West, wagi Bartletta 1 − l/(L + 1)),
 *   4. η = suma S_t² / (n² × wariancja długookresowa). Duże η → odrzucamy stacjonarność.
 * Wartość p interpolowana z tablicy (0,01…0,10), poza nią obcięta z ostrzeżeniem.
 */
export function kpssTest(xs: ArrayLike<number>, options: KpssOptions = {}): TestResult {
  const y = toArray(xs, 'kpssTest');
  const n = y.length;
  const regression = options.regression ?? 'c';
  const L = options.lags ?? Math.ceil(12 * (n / 100) ** 0.25);
  if (n < 10 || L >= n) return emptyResult('kpss', 'KPSS', 'η', 'Szereg za krótki.', 'greater');
  const X = Array.from({ length: n }, (_, t) => (regression === 'ct' ? [1, t + 1] : [1]));
  const fit = leastSquares(X, y)!;
  const e = fit.residuals;
  let S = 0;
  let sumS2 = 0;
  for (let t = 0; t < n; t++) {
    S += e[t];
    sumS2 += S * S;
  }
  let longRun = 0;
  for (let t = 0; t < n; t++) longRun += e[t] * e[t];
  for (let l = 1; l <= L; l++) {
    let c = 0;
    for (let t = l; t < n; t++) c += e[t] * e[t - l];
    longRun += 2 * (1 - l / (L + 1)) * c;
  }
  longRun /= n;
  const eta = sumS2 / (n * n * longRun);
  const crit = KPSS_TABLE[regression];
  const warnings: string[] = [];
  let pValue: number;
  if (eta <= crit[0]) {
    pValue = 0.1;
    warnings.push('η poniżej wartości dla 10% — prawdziwe p > 0,10.');
  } else if (eta >= crit[3]) {
    pValue = 0.01;
    warnings.push('η powyżej wartości dla 1% — prawdziwe p < 0,01.');
  } else {
    let i = 0;
    while (eta > crit[i + 1]) i++;
    pValue = KPSS_P[i] + ((eta - crit[i]) / (crit[i + 1] - crit[i])) * (KPSS_P[i + 1] - KPSS_P[i]);
  }
  return makeResult({
    test: 'kpss', name: 'KPSS', statistic: eta, statisticName: 'η', pValue, alternative: 'greater', method: 'interpolation', warnings,
    steps: [step('lags', 'opóźnienia', L), step('sumS2', 'suma kwadratów sum narastających', sumS2), step('longRunVariance', 'wariancja długookresowa', longRun),
      step('eta', 'η', eta, 'suma S² / (n² × wariancja długookresowa)'), step('critical', 'wartości krytyczne 10%, 5%, 2,5%, 1%', crit)],
  });
}

// ─────────── punkt zmiany ───────────

export interface CusumOptions {
  /** Gdy podany: wartość p z tasowania kolejności (bootstrap Taylora); bez niego — z rozkładu mostu Browna (Kołmogorow). */
  rng?: Rng;
  resamples?: number;
}

/**
 * CUSUM (skumulowane sumy): S_t = suma (x_i − średnia) dla i ≤ t.
 * Bez zmiany S błądzi wokół zera; przy skoku poziomu tworzy „daszek" z wierzchołkiem w miejscu zmiany.
 *   miejsce zmiany = t z największym |S_t|;  miara = max |S_t| / (odchylenie × pierwiastek(n)).
 * Wartość p: z tasowania kolejności (rng) albo z granicznego rozkładu Kołmogorowa (most Browna).
 */
export function cusumTest(xs: ArrayLike<number>, options: CusumOptions = {}): TestResult {
  const x = toArray(xs, 'cusumTest');
  const n = x.length;
  if (n < 3) return emptyResult('cusum', 'CUSUM', 'max |S|', 'Potrzeba co najmniej 3 wartości.');
  const { mean, variance } = meanAndVariance(x);
  const cusum = (arr: Float64Array) => {
    let s = 0;
    let best = 0;
    let at = 0;
    for (let t = 0; t < n; t++) {
      s += arr[t] - mean;
      if (Math.abs(s) > best) {
        best = Math.abs(s);
        at = t;
      }
    }
    return { best, at };
  };
  const S = new Float64Array(n);
  let s = 0;
  for (let t = 0; t < n; t++) {
    s += x[t] - mean;
    S[t] = s;
  }
  const { best, at } = cusum(x);
  const scaled = best / (Math.sqrt(variance) * Math.sqrt(n));
  let pValue: number;
  let method: string;
  if (options.rng) {
    const resamples = options.resamples ?? 2000;
    const work = Float64Array.from(x);
    let extreme = 0;
    for (let r = 0; r < resamples; r++) {
      for (let i = n - 1; i > 0; i--) {
        const j = options.rng.int(0, i);
        const t = work[i];
        work[i] = work[j];
        work[j] = t;
      }
      if (cusum(work).best >= best - 1e-12 * best) extreme++;
    }
    pValue = (extreme + 1) / (resamples + 1);
    method = 'monte-carlo';
  } else {
    pValue = kolmogorovSf(scaled);
    method = 'asymptotic';
  }
  return makeResult({
    test: 'cusum', name: 'CUSUM', statistic: scaled, statisticName: 'max |S| / (odchylenie × pierwiastek(n))', pValue, method,
    warnings: ['Zakłada niezależne pomiary; przy autokorelacji „daszki" pojawiają się bez zmiany — użyj bootstrapu blokowego.'],
    steps: [step('cusum', 'sumy narastające odchyleń', Array.from(S)), step('maxAbs', 'największe |S|', best), step('changeIndex', 'ostatni indeks przed zmianą', at)],
    details: { cusum: S, changeIndex: at },
  });
}

/**
 * Test Pettitta (punkt zmiany na rangach):
 *   U_t = suma po i ≤ t i j > t z znak(x_i − x_j) — porównanie „przed t" z „po t",
 *   K = max |U_t|,  miejsce zmiany = t z maksimum,  wartość p ≈ 2 × e^(−6K² / (n³ + n²)) (obcięte do 1).
 */
export function pettittTest(xs: ArrayLike<number>): TestResult {
  const x = toArray(xs, 'pettittTest');
  const n = x.length;
  if (n < 3) return emptyResult('pettitt', 'Pettitta', 'K', 'Potrzeba co najmniej 3 wartości.');
  const U = new Float64Array(n - 1);
  let u = 0;
  let K = 0;
  let at = 0;
  for (let t = 0; t < n - 1; t++) {
    // przesuwamy granicę: x_t przechodzi z „po" do „przed"
    let v = 0;
    for (let j = 0; j < n; j++) v += Math.sign(x[t] - x[j]);
    u += v;
    U[t] = u;
    if (Math.abs(u) > K) {
      K = Math.abs(u);
      at = t;
    }
  }
  const p = Math.min(1, 2 * Math.exp((-6 * K * K) / (n ** 3 + n ** 2)));
  return makeResult({
    test: 'pettitt', name: 'Pettitta', statistic: K, statisticName: 'K', pValue: p, method: 'approximation',
    effects: [{ key: 'shift', name: 'mediana po − mediana przed', value: median(x.subarray(at + 1)) - median(x.subarray(0, at + 1)) }],
    steps: [step('U', 'U_t', Array.from(U)), step('K', 'K', K, 'max |U_t|'), step('changeIndex', 'ostatni indeks przed zmianą', at)],
    details: { U, changeIndex: at },
  });
}

/**
 * Test Chowa: czy zależność y od x zmieniła się w ZNANYM punkcie (np. dacie wdrożenia)?
 *   RSS wspólnej prostej dla wszystkich danych kontra RSS₁ + RSS₂ dwóch osobnych prostych,
 *   F = ((RSS wspólna − RSS₁ − RSS₂) / k) / ((RSS₁ + RSS₂) / (n − 2k)), k = 2 (stała i nachylenie).
 * x = null → porównujemy tylko poziomy (k = 1).
 */
export function chowTest(x: ArrayLike<number> | null, y: ArrayLike<number>, breakIndex: number): TestResult {
  const yy = toArray(y, 'chowTest');
  const n = yy.length;
  if (x && x.length !== n) throw new Error('chowTest: x i y muszą mieć tę samą długość');
  const k = x ? 2 : 1;
  if (!Number.isInteger(breakIndex) || breakIndex < k + 1 || n - breakIndex < k + 1) return emptyResult('chow', 'Chowa', 'F', 'Za mało punktów po którejś stronie podziału.');
  const design = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => (x ? [1, x[from + i]] : [1]));
  const rss = (from: number, to: number) => leastSquares(design(from, to), yy.subarray(from, to))?.rss ?? NaN;
  const pooled = rss(0, n);
  const first = rss(0, breakIndex);
  const second = rss(breakIndex, n);
  const df2 = n - 2 * k;
  const F = ((pooled - first - second) / k) / ((first + second) / df2);
  return makeResult({
    test: 'chow', name: 'Chowa', statistic: F, statisticName: 'F', df: k, df2, pValue: fSf(F, k, df2), method: 'exact',
    steps: [step('rssPooled', 'RSS jednej prostej', pooled), step('rssBefore', 'RSS przed', first), step('rssAfter', 'RSS po', second),
      step('F', 'F', F, '((RSS wspólna − RSS₁ − RSS₂) / k) / ((RSS₁ + RSS₂) / (n − 2k))')],
  });
}
