/**
 * Katalog testów, część 8.E: zgodność z rozkładem.
 *
 * SPIS FUNKCJI
 *   chiSquareGoodnessOfFit(observed, expected?, ddof?)     chi² zgodności: liczebności kontra oczekiwane (domyślnie równe)
 *   chiSquareGoodnessOfFitMonteCarlo(observed, expected, options)  to samo z wartością p z symulacji (małe liczebności)
 *   ksOneSample(xs, cdf, options?)                         Kołmogorowa–Smirnowa (1 próba): schodki kontra krzywa dystrybuanty
 *   kolmogorovExactCdf(n, d)                               dokładna szansa, że D z n wartości < d (Marsaglia–Tsang–Wang)
 *   smirnovOneSidedSf(n, d)                                dokładna szansa, że D+ ≥ d (wzór Smirnowa)
 *   andersonDarlingNormal(xs)                              Andersona–Darlinga dla normalności (czuły na ogony)
 *   shapiroWilk(xs)                                        Shapiro–Wilka (algorytm Roystona AS R94)
 *   lillieforsTest(xs, options?)                           Lillieforsa: KS z parametrami oszacowanymi z próby
 *
 * UWAGA (lekcja): przy dużej próbie testy normalności odrzucają ZAWSZE — ważniejsze, JAK BARDZO dane odbiegają (wykres QQ).
 * ZGODNOŚĆ: chiSquareGoodnessOfFit = scipy.stats.chisquare (z ddof); ksOneSample = scipy.stats.ks_1samp (exact/asymp);
 * shapiroWilk = scipy.stats.shapiro; andersonDarlingNormal.statistic i criticalValues = scipy.stats.anderson(xs, 'norm').
 * ODSTĘPSTWA: wartość p Andersona–Darlinga ze wzorów D'Agostino–Stephensa (A* = A²(1 + 0,75/n + 2,25/n²)), jak
 * statsmodels.normal_ad — scipy 1.17+ interpoluje z tablicy, wyniki zbliżone. Lilliefors: wartość p z symulacji (gdy podasz rng)
 * albo przybliżenie Dallala–Wilkinsona (statsmodels 'approx', wiarygodne tylko dla p < 0,1). Dokładne KS: 1 − dystrybuanta,
 * więc wartości p poniżej ok. 1e-12 są niedokładne (scipy liczy ogon wprost). Za to przy n ≈ 400 scipy.kstwo myli się o ok. 1e-7,
 * a nasz wynik zgadza się z rachunkiem mpmath (40 cyfr) — testy porównują z nim.
 */

import { normalQuantile, normalSf, chi2Sf } from './dist';
import { erfc, logChoose } from './special';
import type { Rng } from './rng';
import { checkAlternative, emptyResult, kolmogorovSf, makeResult, meanAndVariance, step, toArray, type Alternative, type TestResult } from './htest-core';
import { cohensW } from './htest-effect';

// ═════════════════════════════ chi² zgodności ═════════════════════════════

function expectedFrom(observed: ArrayLike<number>, expected?: ArrayLike<number>): number[] {
  const k = observed.length;
  let n = 0;
  for (let i = 0; i < k; i++) {
    if (!(observed[i] >= 0)) throw new Error('chiSquareGoodnessOfFit: liczebności muszą być nieujemne');
    n += observed[i];
  }
  if (!expected) return new Array<number>(k).fill(n / k);
  if (expected.length !== k) throw new Error('chiSquareGoodnessOfFit: oczekiwane muszą mieć tyle kategorii co zaobserwowane');
  let total = 0;
  for (let i = 0; i < k; i++) {
    if (!(expected[i] > 0)) throw new Error('chiSquareGoodnessOfFit: oczekiwane muszą być dodatnie');
    total += expected[i];
  }
  return Array.from(expected, (e) => (e / total) * n);
}

/**
 * Test chi² zgodności (scipy.stats.chisquare(observed, f_exp, ddof)):
 *   oczekiwane = całość × zakładany udział kategorii (podaj udziały albo liczebności — przeskalujemy do całości),
 *   chi² = suma (zaobserwowane − oczekiwane)² / oczekiwane,  stopnie swobody = kategorie − 1 − ddof
 *   (ddof = liczba parametrów oszacowanych z tych samych danych). Użycie: reprezentatywność próby, równomierność generatora.
 */
export function chiSquareGoodnessOfFit(observed: ArrayLike<number>, expected?: ArrayLike<number>, ddof = 0): TestResult {
  const k = observed.length;
  if (k < 2) return emptyResult('chi2-gof', 'chi² zgodności', 'chi²', 'Potrzeba co najmniej 2 kategorii.');
  const exp = expectedFrom(observed, expected);
  const contributions = exp.map((e, i) => (observed[i] - e) ** 2 / e);
  const stat = contributions.reduce((a, b) => a + b, 0);
  const df = k - 1 - ddof;
  if (df < 1) return emptyResult('chi2-gof', 'chi² zgodności', 'chi²', 'Brak stopni swobody (za dużo oszacowanych parametrów).');
  const small = exp.filter((e) => e < 5).length;
  return makeResult({
    test: 'chi2-gof', name: 'chi² zgodności', statistic: stat, statisticName: 'chi²', df, pValue: chi2Sf(stat, df), method: 'asymptotic',
    effects: [cohensW(observed, exp)],
    warnings: small > 0 ? [`${small} kategorii z oczekiwaną liczebnością < 5 — połącz kategorie albo użyj wersji symulacyjnej.`] : [],
    steps: [step('expected', 'oczekiwane liczebności', exp, 'całość × zakładany udział'),
      step('contributions', 'wkłady kategorii', contributions, '(zaobserwowane − oczekiwane)² / oczekiwane'),
      step('chi2', 'chi²', stat, 'suma wkładów'), step('df', 'stopnie swobody', df, 'kategorie − 1 − oszacowane parametry')],
  });
}

export interface MonteCarloOptions {
  rng: Rng;
  resamples?: number;
}

/**
 * chi² zgodności z wartością p z symulacji: losujemy wiele razy tyle samo jednostek z zakładanymi udziałami
 * (rozkład wielomianowy), liczymy chi² i sprawdzamy, jak często jest ≥ zaobserwowanego. Działa przy małych liczebnościach.
 */
export function chiSquareGoodnessOfFitMonteCarlo(observed: ArrayLike<number>, expected: ArrayLike<number> | undefined, options: MonteCarloOptions): TestResult {
  const base = chiSquareGoodnessOfFit(observed, expected);
  if (Number.isNaN(base.statistic)) return base;
  const exp = expectedFrom(observed, expected);
  const k = exp.length;
  const n = Math.round(exp.reduce((a, b) => a + b, 0));
  const cumulative = new Float64Array(k);
  let acc = 0;
  for (let i = 0; i < k; i++) {
    acc += exp[i] / n;
    cumulative[i] = acc;
  }
  const resamples = options.resamples ?? 10000;
  const counts = new Float64Array(k);
  const distribution = new Float64Array(resamples);
  let extreme = 0;
  const threshold = base.statistic * (1 - 1e-12);
  for (let r = 0; r < resamples; r++) {
    counts.fill(0);
    for (let u = 0; u < n; u++) {
      const x = options.rng.float() * acc;
      let lo = 0;
      let hi = k - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (cumulative[mid] > x) hi = mid;
        else lo = mid + 1;
      }
      counts[lo]++;
    }
    let stat = 0;
    for (let i = 0; i < k; i++) stat += (counts[i] - exp[i]) ** 2 / exp[i];
    distribution[r] = stat;
    if (stat >= threshold) extreme++;
  }
  return { ...base, test: 'chi2-gof-mc', name: 'chi² zgodności (symulacja)', pValue: (extreme + 1) / (resamples + 1), method: 'monte-carlo', warnings: [], details: { distribution } };
}

// ═════════════════════════════ Kołmogorow–Smirnow (1 próba) ═════════════════════════════

type Matrix = Float64Array[];

function multiply(A: Matrix, B: Matrix): Matrix {
  const m = A.length;
  const C = Array.from({ length: m }, () => new Float64Array(m));
  for (let i = 0; i < m; i++) {
    for (let k = 0; k < m; k++) {
      const a = A[i][k];
      if (a === 0) continue;
      for (let j = 0; j < m; j++) C[i][j] += a * B[k][j];
    }
  }
  return C;
}

/** Potęga macierzy z osobno trzymanym wykładnikiem dziesiętnym (żeby liczby się nie przepełniły). */
function matrixPower(A: Matrix, n: number): { M: Matrix; exponent: number } {
  if (n === 1) return { M: A, exponent: 0 };
  const half = matrixPower(A, Math.floor(n / 2));
  let M = multiply(half.M, half.M);
  let exponent = 2 * half.exponent;
  if (n % 2 === 1) M = multiply(A, M);
  const mid = Math.floor(A.length / 2);
  if (M[mid][mid] > 1e140) {
    for (const row of M) for (let j = 0; j < row.length; j++) row[j] *= 1e-140;
    exponent += 140;
  }
  return { M, exponent };
}

/**
 * Dokładna dystrybuanta statystyki KS dla jednej próby: szansa, że D (n wartości) < d.
 * Algorytm Marsaglii–Tsanga–Wanga (2003): potęga n pewnej macierzy m×m, m = 2·(⌊n·d⌋ + 1) − 1.
 */
export function kolmogorovExactCdf(n: number, d: number): number {
  if (!(n >= 1) || Number.isNaN(d)) return NaN;
  if (d <= 0) return 0;
  if (d >= 1) return 1;
  if (n * d * d > 18 || n > 2000) return 1 - kolmogorovSf(Math.sqrt(n) * d); // praktycznie 1 / za duża macierz
  const k = Math.floor(n * d) + 1;
  const m = 2 * k - 1;
  const h = k - n * d;
  const H: Matrix = Array.from({ length: m }, (_, i) => Float64Array.from({ length: m }, (_, j) => (i - j + 1 < 0 ? 0 : 1)));
  for (let i = 0; i < m; i++) {
    H[i][0] -= h ** (i + 1);
    H[m - 1][i] -= h ** (m - i);
  }
  H[m - 1][0] += 2 * h - 1 > 0 ? (2 * h - 1) ** m : 0;
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      if (i - j + 1 > 0) for (let g = 1; g <= i - j + 1; g++) H[i][j] /= g;
    }
  }
  const { M, exponent } = matrixPower(H, n);
  let s = M[k - 1][k - 1];
  let e = exponent;
  for (let i = 1; i <= n; i++) {
    s = (s * i) / n;
    if (s < 1e-140) {
      s *= 1e140;
      e -= 140;
    }
  }
  return Math.min(1, Math.max(0, s * 10 ** e));
}

/**
 * Dokładna szansa, że jednostronne D+ (n wartości) ≥ d — wzór Smirnowa (scipy.stats.ksone.sf):
 *   szansa = d × suma po j = 0 … ⌊n(1 − d)⌋ z C(n, j) × (1 − d − j/n)^(n − j) × (d + j/n)^(j − 1).
 */
export function smirnovOneSidedSf(n: number, d: number): number {
  if (!(n >= 1) || Number.isNaN(d)) return NaN;
  if (d <= 0) return 1;
  if (d >= 1) return 0;
  let total = 0;
  const last = Math.floor(n * (1 - d) + 1e-12);
  for (let j = 0; j <= last; j++) {
    const left = 1 - d - j / n;
    const logTerm = logChoose(n, j) + (n - j === 0 ? 0 : (n - j) * Math.log(Math.max(left, 0))) + (j - 1) * Math.log(d + j / n);
    total += Math.exp(logTerm);
  }
  return Math.min(1, Math.max(0, d * total));
}

export interface KsOneSampleOptions {
  alternative?: Alternative;
  /** 'auto' (domyślnie: dokładnie dla n ≤ 1000), 'exact', 'asymptotic'. */
  method?: 'auto' | 'exact' | 'asymptotic';
}

/**
 * Kołmogorow–Smirnow dla jednej próby (scipy.stats.ks_1samp(xs, cdf)): czy dane pochodzą z danego rozkładu?
 *   1. sortujemy dane; schodki empiryczne rosną o 1/n w każdej wartości,
 *   2. D+ = największe (i/n − F(x_i)) — schodki NAD krzywą,  D− = największe (F(x_i) − (i − 1)/n) — pod krzywą,
 *   3. D = większe z nich. 'greater' używa D+, 'less' — D−.
 * Rozkład F musi być ustalony Z GÓRY; jeśli średnią i odchylenie liczysz z tych samych danych — lillieforsTest.
 */
export function ksOneSample(xs: ArrayLike<number>, cdf: (x: number) => number, options: KsOneSampleOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  checkAlternative(alternative, 'ksOneSample');
  const data = toArray(xs, 'ksOneSample').sort();
  const n = data.length;
  if (n === 0) return emptyResult('ks-1samp', 'Kołmogorowa–Smirnowa (1 próba)', 'D', 'Brak danych.', alternative);
  let dPlus = 0;
  let dMinus = 0;
  let where = data[0];
  for (let i = 0; i < n; i++) {
    const F = cdf(data[i]);
    const up = (i + 1) / n - F;
    const down = F - i / n;
    if (up > dPlus) dPlus = up;
    if (down > dMinus) dMinus = down;
    if (Math.max(up, down) >= Math.max(dPlus, dMinus)) where = data[i];
  }
  const D = alternative === 'greater' ? dPlus : alternative === 'less' ? dMinus : Math.max(dPlus, dMinus);
  const method = options.method ?? 'auto';
  const exact = method === 'exact' || (method === 'auto' && n <= 1000);
  let pValue: number;
  if (alternative === 'two-sided') pValue = exact ? 1 - kolmogorovExactCdf(n, D) : kolmogorovSf(Math.sqrt(n) * D);
  else pValue = exact ? smirnovOneSidedSf(n, D) : Math.exp(-2 * n * D * D);
  return makeResult({
    test: 'ks-1samp', name: 'Kołmogorowa–Smirnowa (1 próba)', statistic: D, statisticName: 'D', pValue: Math.min(1, Math.max(0, pValue)), alternative,
    method: exact ? 'exact' : 'asymptotic', effects: [{ key: 'D', name: 'największy odstęp schodków od krzywej', value: D }],
    steps: [step('n', 'liczebność', n), step('dPlus', 'największe wyjście schodków nad krzywą', dPlus, 'i/n − F(x)'),
      step('dMinus', 'największe zejście schodków pod krzywą', dMinus, 'F(x) − (i − 1)/n'), step('D', 'D', D), step('location', 'gdzie odstęp największy', where)],
  });
}

// ═════════════════════════════ normalność ═════════════════════════════

function standardized(data: Float64Array): Float64Array {
  const { mean, variance } = meanAndVariance(data);
  const s = Math.sqrt(variance);
  return data.map((v) => (v - mean) / s);
}

/** Wartości krytyczne Andersona–Darlinga dla normalności (jak scipy.stats.anderson): bazowe / (1 + 0,75/n + 2,25/n²), poziomy 15, 10, 5, 2,5, 1%. */
const AD_NORMAL_BASE = [0.561, 0.631, 0.752, 0.873, 1.035];
const AD_LEVELS = [15, 10, 5, 2.5, 1];

/**
 * Test Andersona–Darlinga dla normalności (średnia i odchylenie z próby):
 *   z_i = dystrybuanta normalna standaryzowanej i-tej najmniejszej wartości,
 *   A² = −n − (1/n) × suma (2i − 1) × [ln z_i + ln(1 − z_(n+1−i))]  — ogony ważą więcej niż w KS.
 * Wartość p z poprawionej miary A* = A² × (1 + 0,75/n + 2,25/n²) (D'Agostino i Stephens 1986).
 */
export function andersonDarlingNormal(xs: ArrayLike<number>): TestResult {
  const data = toArray(xs, 'andersonDarlingNormal').sort();
  const n = data.length;
  if (n < 3) return emptyResult('anderson-darling', 'Andersona–Darlinga', 'A²', 'Potrzeba co najmniej 3 wartości.');
  const w = standardized(data);
  if (w.some((v) => !Number.isFinite(v))) return emptyResult('anderson-darling', 'Andersona–Darlinga', 'A²', 'Wszystkie wartości równe.');
  let total = 0;
  for (let i = 0; i < n; i++) {
    const logLower = Math.log(0.5 * erfc(-w[i] / Math.SQRT2)); // ln Φ(w_i)
    const logUpper = Math.log(0.5 * erfc(w[n - 1 - i] / Math.SQRT2)); // ln(1 − Φ(w_(n−1−i)))
    total += (2 * (i + 1) - 1) * (logLower + logUpper);
  }
  const A2 = -n - total / n;
  const aStar = A2 * (1 + 0.75 / n + 2.25 / (n * n));
  let p: number;
  if (aStar >= 0.6) p = Math.exp(1.2937 - 5.709 * aStar + 0.0186 * aStar * aStar);
  else if (aStar >= 0.34) p = Math.exp(0.9177 - 4.279 * aStar - 1.38 * aStar * aStar);
  else if (aStar >= 0.2) p = 1 - Math.exp(-8.318 + 42.796 * aStar - 59.938 * aStar * aStar);
  else p = 1 - Math.exp(-13.436 + 101.14 * aStar - 223.73 * aStar * aStar);
  const criticalValues = AD_NORMAL_BASE.map((v) => Math.round((v / (1 + 0.75 / n + 2.25 / (n * n))) * 1000) / 1000);
  return makeResult({
    test: 'anderson-darling', name: 'Andersona–Darlinga (normalność)', statistic: A2, statisticName: 'A²', pValue: Math.min(1, Math.max(0, p)), method: 'approximation',
    warnings: n > 5000 ? ['Bardzo duża próba: test odrzuci normalność przy najmniejszym odchyleniu — patrz na wykres QQ.'] : [],
    steps: [step('A2', 'A²', A2, '−n − (1/n) × suma (2i − 1)[ln z_i + ln(1 − z_(n+1−i))]'), step('aStar', 'A* (poprawka małej próby)', aStar, 'A² × (1 + 0,75/n + 2,25/n²)'),
      step('criticalValues', 'wartości krytyczne (15, 10, 5, 2,5, 1%)', criticalValues)],
    details: { criticalValues, significanceLevels: AD_LEVELS },
  });
}

function poly(coefficients: readonly number[], x: number): number {
  let result = 0;
  for (let i = coefficients.length - 1; i >= 0; i--) result = result * x + coefficients[i];
  return result;
}

/**
 * Test Shapiro–Wilka (scipy.stats.shapiro; algorytm Roystona 1995, AS R94), n od 3 do 5000:
 *   1. oczekiwane położenia m_i wartości w posortowanej próbie z rozkładu normalnego,
 *   2. wagi a_i z m_i (przybliżenie Roystona) — największe dla wartości skrajnych,
 *   3. W = (suma a_i × x_(i))² / suma (x − średnia)² — kwadrat korelacji danych z „idealnie normalnymi"; W = 1 to ideał,
 *   4. wartość p: ln(1 − W) ma w przybliżeniu rozkład normalny (wzory Roystona).
 */
export function shapiroWilk(xs: ArrayLike<number>): TestResult {
  const x = toArray(xs, 'shapiroWilk').sort();
  const n = x.length;
  if (n < 3) return emptyResult('shapiro-wilk', 'Shapiro–Wilka', 'W', 'Potrzeba co najmniej 3 wartości.');
  if (x[n - 1] - x[0] === 0) return emptyResult('shapiro-wilk', 'Shapiro–Wilka', 'W', 'Wszystkie wartości równe.');
  const half = Math.floor(n / 2);
  const a = new Float64Array(half);
  const m = new Float64Array(half);
  if (n === 3) {
    a[0] = Math.SQRT1_2;
  } else {
    let summ2 = 0;
    for (let i = 0; i < half; i++) {
      m[i] = normalQuantile((i + 1 - 0.375) / (n + 0.25)); // ujemne dla małych i
      summ2 += m[i] * m[i];
    }
    summ2 *= 2;
    const ssumm2 = Math.sqrt(summ2);
    const rsn = 1 / Math.sqrt(n);
    const a1 = poly([0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056], rsn) - m[0] / ssumm2;
    let start: number;
    let fac: number;
    if (n > 5) {
      start = 2;
      const a2 = -m[1] / ssumm2 + poly([0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633], rsn);
      fac = Math.sqrt((summ2 - 2 * m[0] ** 2 - 2 * m[1] ** 2) / (1 - 2 * a1 * a1 - 2 * a2 * a2));
      a[1] = a2;
    } else {
      start = 1;
      fac = Math.sqrt((summ2 - 2 * m[0] ** 2) / (1 - 2 * a1 * a1));
    }
    a[0] = a1;
    for (let i = start; i < half; i++) a[i] = -m[i] / fac;
  }
  const { mean } = meanAndVariance(x);
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (x[i] - mean) ** 2;
  let numerator = 0;
  for (let i = 0; i < half; i++) numerator += a[i] * (x[n - 1 - i] - x[i]);
  const W = Math.min(1, (numerator * numerator) / ss);
  let p: number;
  if (n === 3) {
    p = Math.max(0, (6 / Math.PI) * (Math.asin(Math.sqrt(W)) - Math.PI / 3));
  } else {
    const w1 = Math.log(1 - W);
    if (n <= 11) {
      const gamma = poly([-2.273, 0.459], n);
      if (w1 >= gamma) p = 1e-99;
      else {
        const y = -Math.log(gamma - w1);
        const mu = poly([0.544, -0.39978, 0.025054, -6.714e-4], n);
        const s = Math.exp(poly([1.3822, -0.77857, 0.062767, -0.0020322], n));
        p = normalSf((y - mu) / s);
      }
    } else {
      const lnN = Math.log(n);
      const mu = poly([-1.5861, -0.31082, -0.083751, 0.0038915], lnN);
      const s = Math.exp(poly([-0.4803, -0.082676, 0.0030302], lnN));
      p = normalSf((w1 - mu) / s);
    }
  }
  const warnings: string[] = [];
  if (n > 5000) warnings.push('n > 5000: wartość p Shapiro–Wilka może być niedokładna, a test odrzuci normalność przy znikomych odchyleniach.');
  return makeResult({
    test: 'shapiro-wilk', name: 'Shapiro–Wilka', statistic: W, statisticName: 'W', pValue: Math.min(1, p), method: 'approximation', warnings,
    steps: [step('weights', 'wagi a (od skrajnych do środka)', Array.from(a)), step('numerator', 'suma wag × różnic par skrajnych', numerator, 'suma a_i × (x_(n+1−i) − x_(i))'),
      step('ss', 'suma kwadratów odchyleń', ss), step('W', 'W', W, '(suma ważona)² / suma kwadratów odchyleń')],
  });
}

export interface LillieforsOptions {
  /** Gdy podany: wartość p z symulacji (dokładna idea testu). Bez niego: przybliżenie Dallala–Wilkinsona. */
  rng?: Rng;
  resamples?: number;
}

/** D (dwustronne) dla danych standaryzowanych średnią i odchyleniem z próby względem dzwonu standardowego. */
function lillieforsD(sorted: Float64Array): number {
  const n = sorted.length;
  const w = standardized(sorted);
  let D = 0;
  for (let i = 0; i < n; i++) {
    const F = 0.5 * erfc(-w[i] / Math.SQRT2);
    D = Math.max(D, (i + 1) / n - F, F - i / n);
  }
  return D;
}

/**
 * Test Lillieforsa: KS dla normalności, gdy średnią i odchylenie liczymy z TYCH SAMYCH danych.
 * Zwykłe tablice KS są wtedy za łagodne (krzywa „dopasowała się" do danych), więc rozkład D bierzemy z symulacji:
 * losujemy wiele prób normalnych tej samej wielkości, standaryzujemy je tak samo i liczymy D.
 * Bez rng: wzór Dallala–Wilkinsona (1986): p = e^(−7,01256·D²(n + 2,78) + 2,99587·D·pierwiastek(n + 2,78) − 0,122119
 * + 0,974598/pierwiastek(n) + 1,67997/n) (dla n > 100 D przeskalowane do n = 100); wiarygodny tylko dla p < 0,1.
 */
export function lillieforsTest(xs: ArrayLike<number>, options: LillieforsOptions = {}): TestResult {
  const data = toArray(xs, 'lillieforsTest').sort();
  const n = data.length;
  if (n < 4) return emptyResult('lilliefors', 'Lillieforsa', 'D', 'Potrzeba co najmniej 4 wartości.');
  const D = lillieforsD(data);
  if (Number.isNaN(D)) return emptyResult('lilliefors', 'Lillieforsa', 'D', 'Wszystkie wartości równe.');
  const warnings: string[] = [];
  let pValue: number;
  let method: string;
  let distribution: Float64Array | undefined;
  if (options.rng) {
    const resamples = options.resamples ?? 2000;
    distribution = new Float64Array(resamples);
    const sample = new Float64Array(n);
    let extreme = 0;
    for (let r = 0; r < resamples; r++) {
      for (let i = 0; i < n; i++) sample[i] = options.rng.normal();
      sample.sort();
      distribution[r] = lillieforsD(sample);
      if (distribution[r] >= D - 1e-12) extreme++;
    }
    pValue = (extreme + 1) / (resamples + 1);
    method = 'monte-carlo';
  } else {
    let d = D;
    let nn = n;
    if (n > 100) {
      d *= (n / 100) ** 0.49;
      nn = 100;
    }
    pValue = Math.exp(-7.01256 * d * d * (nn + 2.78019) + 2.99587 * d * Math.sqrt(nn + 2.78019) - 0.122119 + 0.974598 / Math.sqrt(nn) + 1.67997 / nn);
    method = 'approximation';
    if (pValue > 0.1) warnings.push('Przybliżenie Dallala–Wilkinsona jest wiarygodne tylko dla p < 0,1 — podaj rng, aby policzyć p z symulacji.');
    pValue = Math.min(1, pValue);
  }
  return makeResult({
    test: 'lilliefors', name: 'Lillieforsa', statistic: D, statisticName: 'D', pValue, method, warnings,
    steps: [step('n', 'liczebność', n), step('D', 'D (KS po standaryzacji średnią i odchyleniem z próby)', D)],
    details: distribution ? { distribution } : undefined,
  });
}
