/**
 * Wspólne klocki katalogu testów (część 7 i 8 planu): kształt wyniku, wartości p z rozkładów,
 * rozkłady potrzebne tylko testom (rozstęp studentyzowany, niecentralny t, Kołmogorow) i mała algebra liniowa.
 * Lekcje zwykle importują wszystko z `src/stats/htest.ts` (tam jest pełny SPIS FUNKCJI całego katalogu).
 *
 * SPIS FUNKCJI
 *   TestResult, TestStep, EffectSize, Alternative   kształt wyniku każdego testu (patrz niżej)
 *   step(key, label, value, formula?)               jeden nazwany krok rachunku (do karty „algorytm krok po kroku")
 *   makeResult(fields)                              składa wynik z domyślnymi polami (pusta lista ostrzeżeń, kroków…)
 *   emptyResult(test, name, statisticName, why)     wynik „za mało danych": NaN zamiast liczb + ostrzeżenie (bez wyjątku)
 *   checkAlternative(alt, where)                    sprawdza, czy strona to 'two-sided' | 'less' | 'greater'
 *   toArray(xs, where)                              kopia danych jako Float64Array; wyjątek przy NaN/±∞
 *   pValueNormal(z, alt)                            wartość p z dzwonu standardowego dla wybranej strony
 *   pValueT(t, df, alt)                             wartość p z rozkładu t
 *   pValueTwoTailsFromCdf(cdf, sf)                  2 × mniejszy ogon (obcięte do 1) — dla rozkładów niesymetrycznych
 *   pValueFromTails(lower, upper, alt)              wartość p dla strony z dwóch ogonów P(≤ wynik) i P(≥ wynik)
 *   checkLevel(level, where)                        sprawdza poziom ufności z (0, 1)
 *   tieGroups(sortedValues)                         rozmiary grup remisów w posortowanych danych
 *   tieCorrectionSum(sizes, power)                  suma (t^power − t) po grupach remisów
 *   meanAndVariance(xs)                             średnia i wariancja (n − 1) w jednym przejściu
 *   chiScaleExpectation(df, g)                      średnia g(S) dla S = pierwiastek(chi² / df) — kwadratura Gaussa–Legendre'a
 *   studentizedRangeCdf(q, k, df), …Sf, …Quantile   rozkład rozstępu studentyzowanego (Tukey, Games–Howell)
 *   noncentralTCdf(t, df, shift), noncentralTSf     niecentralny t (moc testu t)
 *   kolmogorovSf(x)                                 graniczny rozkład Kołmogorowa: szansa, że pierwiastek(n)·D > x
 *   leastSquares(X, y)                              regresja metodą najmniejszych kwadratów: współczynniki, reszty, błędy
 *   invertMatrix(A)                                 odwrotność macierzy (eliminacja Gaussa–Jordana z wyborem wiersza)
 *
 * KONWENCJE wspólne dla całego katalogu testów:
 *   • Każdy test zwraca TestResult. `statistic` to miara testowa, `pValue` wartość p dla `alternative`.
 *   • Strona testu: 'two-sided' („inaczej"), 'less' („mniejsze"), 'greater' („większe").
 *     W testach dwóch grup (a, b) kierunek to „b względem a" — tak jak w permutation.ts „po − przed":
 *     'greater' = druga grupa ma większe wartości. W scipy kolejność argumentów bywa odwrotna — opisane przy funkcji.
 *   • Za mało danych → wynik z NaN i ostrzeżeniem (bez wyjątku). Złe parametry (np. odsetek 1,5) → wyjątek po polsku.
 *   • `steps` — nazwane wielkości pośrednie w kolejności algorytmu; `warnings` — słowne ostrzeżenia o założeniach.
 *   • `effects` — wielkości efektu do podania obok wyniku (z przedziałem, gdy jest standardowy).
 * Losowości tu nie ma.
 */

import { normalSf, tSf } from './dist';
import { erfc, logGamma } from './special';
import type { Alternative } from './permutation';

export type { Alternative };

// ═════════════════════════════ kształt wyniku ═════════════════════════════

/** Jeden krok rachunku: nazwana wielkość pośrednia (np. „różnica średnich = 3,2"). */
export interface TestStep {
  /** Klucz maszynowy (angielski), np. 'meanDiff'. */
  key: string;
  /** Nazwa po polsku do pokazania w lekcji, np. „różnica średnich". */
  label: string;
  /** Wartość liczbowa albo lista wartości (np. oczekiwane liczebności). */
  value: number | readonly number[];
  /** Wzór słowny, z którego ta wielkość powstaje, np. „średnia − wartość odniesienia". */
  formula?: string;
}

/** Wielkość efektu do podania obok wartości p. */
export interface EffectSize {
  key: string;
  name: string;
  value: number;
  /** Przedział (jeśli liczony), na poziomie `level`. */
  lower?: number;
  upper?: number;
  level?: number;
}

export interface TestResult {
  /** Identyfikator testu, np. 'welch-t'. */
  test: string;
  /** Nazwa po polsku. */
  name: string;
  /** Miara testowa. */
  statistic: number;
  /** Nazwa miary (np. „t", „U", „chi-kwadrat"). */
  statisticName: string;
  /** Stopnie swobody (jeśli są); dla F — licznik w `df`, mianownik w `df2`. */
  df?: number;
  df2?: number;
  pValue: number;
  alternative: Alternative;
  /** Oszacowanie wielkości, o którą pyta test (np. różnica średnich) i jej przedział. */
  estimate?: number;
  ci?: { lower: number; upper: number; level: number };
  effects: EffectSize[];
  steps: TestStep[];
  warnings: string[];
  /** Sposób liczenia wartości p, np. 'exact', 'asymptotic', 'monte-carlo'. */
  method?: string;
  /** Dodatkowe wyniki specyficzne dla testu (tabele, krzywe…). */
  details?: Record<string, unknown>;
}

export function step(key: string, label: string, value: number | readonly number[], formula?: string): TestStep {
  return formula === undefined ? { key, label, value } : { key, label, value, formula };
}

type ResultFields = Omit<TestResult, 'effects' | 'steps' | 'warnings' | 'alternative'> &
  Partial<Pick<TestResult, 'effects' | 'steps' | 'warnings' | 'alternative'>>;

export function makeResult(fields: ResultFields): TestResult {
  return { alternative: 'two-sided', effects: [], steps: [], warnings: [], ...fields };
}

/** Wynik, gdy danych jest za mało: NaN i ostrzeżenie zamiast wyjątku. */
export function emptyResult(test: string, name: string, statisticName: string, why: string, alternative: Alternative = 'two-sided'): TestResult {
  return makeResult({ test, name, statistic: NaN, statisticName, pValue: NaN, alternative, warnings: [why] });
}

export function checkAlternative(alternative: Alternative, where: string): void {
  if (alternative !== 'two-sided' && alternative !== 'less' && alternative !== 'greater') {
    throw new Error(`${where}: strona testu musi być 'two-sided', 'less' albo 'greater', dostałem ${String(alternative)}`);
  }
}

export function toArray(xs: ArrayLike<number>, where: string): Float64Array {
  const out = Float64Array.from(xs);
  for (let i = 0; i < out.length; i++) {
    if (!Number.isFinite(out[i])) throw new Error(`${where}: wartość nr ${i} nie jest skończoną liczbą (${out[i]})`);
  }
  return out;
}

export function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom ufności musi być ułamkiem z (0, 1), dostałem ${level}`);
}

// ═════════════════════════════ wartości p ═════════════════════════════

/**
 * Wartość p z dzwonu standardowego:
 *   'greater'   → szansa wyniku ≥ z,   'less' → szansa wyniku ≤ z,
 *   'two-sided' → 2 × szansa wyniku co najmniej tak daleko od zera jak |z|.
 */
export function pValueNormal(z: number, alternative: Alternative): number {
  if (Number.isNaN(z)) return NaN;
  if (alternative === 'greater') return normalSf(z);
  if (alternative === 'less') return normalSf(-z);
  return Math.min(1, 2 * normalSf(Math.abs(z)));
}

/** Wartość p z rozkładu t o df stopniach swobody (te same trzy strony co pValueNormal). */
export function pValueT(t: number, df: number, alternative: Alternative): number {
  if (Number.isNaN(t) || !(df > 0)) return NaN;
  if (df === Infinity) return pValueNormal(t, alternative);
  if (alternative === 'greater') return tSf(t, df);
  if (alternative === 'less') return tSf(-t, df);
  return Math.min(1, 2 * tSf(Math.abs(t), df));
}

/** Dwustronna wartość p dla rozkładu niesymetrycznego: 2 × mniejszy z dwóch ogonów, obcięte do 1 (konwencja scipy). */
export function pValueTwoTailsFromCdf(lowerTail: number, upperTail: number): number {
  return Math.min(1, 2 * Math.min(lowerTail, upperTail));
}

/** Wybiera wartość p dla strony testu z dwóch ogonów: lowerTail = P(wynik ≤ zaobserwowany), upperTail = P(wynik ≥ zaobserwowany). */
export function pValueFromTails(lowerTail: number, upperTail: number, alternative: Alternative): number {
  if (alternative === 'less') return Math.min(1, lowerTail);
  if (alternative === 'greater') return Math.min(1, upperTail);
  return pValueTwoTailsFromCdf(lowerTail, upperTail);
}

// ═════════════════════════════ remisy i drobne rachunki ═════════════════════════════

/** Rozmiary grup remisów (tylko grupy ≥ 2) w POSORTOWANYCH danych. */
export function tieGroups(sorted: ArrayLike<number>): number[] {
  const sizes: number[] = [];
  let start = 0;
  while (start < sorted.length) {
    let end = start + 1;
    while (end < sorted.length && sorted[end] === sorted[start]) end++;
    if (end - start > 1) sizes.push(end - start);
    start = end;
  }
  return sizes;
}

/** Suma (t^power − t) po grupach remisów — składnik poprawek na remisy (power = 3 w Manna–Whitneya, Kruskala–Wallisa). */
export function tieCorrectionSum(sizes: readonly number[], power = 3): number {
  let total = 0;
  for (const t of sizes) total += t ** power - t;
  return total;
}

/** Średnia i wariancja (dzielnik n − 1) — wariancja = suma kwadratów odchyleń od średniej / (liczba − 1). */
export function meanAndVariance(xs: ArrayLike<number>): { n: number; mean: number; variance: number } {
  const n = xs.length;
  let total = 0;
  for (let i = 0; i < n; i++) total += xs[i];
  const m = n > 0 ? total / n : NaN;
  let squares = 0;
  for (let i = 0; i < n; i++) squares += (xs[i] - m) ** 2;
  return { n, mean: m, variance: n > 1 ? squares / (n - 1) : NaN };
}

// ═════════════════════════════ kwadratura ═════════════════════════════

/** Węzły i wagi 8-punktowej kwadratury Gaussa–Legendre'a na odcinku (−1, 1). */
const GL_NODES = [
  -0.9602898564975363, -0.7966664774136267, -0.525532409916329, -0.1834346424956498, 0.1834346424956498, 0.525532409916329,
  0.7966664774136267, 0.9602898564975363,
];
const GL_WEIGHTS = [
  0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.362683783378362, 0.362683783378362, 0.3137066458778873,
  0.2223810344533745, 0.1012285362903763,
];

/** Całka z f na odcinku [a, b]: odcinek dzielimy na `panels` kawałków, na każdym 8 punktów Gaussa–Legendre'a. */
function integrate(f: (x: number) => number, a: number, b: number, panels: number): number {
  const width = (b - a) / panels;
  let total = 0;
  for (let p = 0; p < panels; p++) {
    const middle = a + (p + 0.5) * width;
    let part = 0;
    for (let i = 0; i < 8; i++) part += GL_WEIGHTS[i] * f(middle + 0.5 * width * GL_NODES[i]);
    total += 0.5 * width * part;
  }
  return total;
}

/**
 * Średnia wartość g(S), gdzie S = pierwiastek(chi² o df stopniach / df) — „szacowane odchylenie / prawdziwe".
 * Tak powstają rozkłady, w których rozrzut szacujemy z próby: t (niecentralny) i rozstęp studentyzowany.
 * Gęstość S: 2 × (df/2)^(df/2) / Γ(df/2) × s^(df − 1) × e^(−df·s²/2). Całkujemy tam, gdzie gęstość jest istotna.
 * df = ∞ → S = 1 dokładnie.
 */
export function chiScaleExpectation(df: number, g: (s: number) => number): number {
  if (df === Infinity) return g(1);
  const logConst = Math.LN2 + (df / 2) * Math.log(df / 2) - logGamma(df / 2);
  const spread = 1 / Math.sqrt(2 * df);
  const density = (s: number) => (s <= 0 ? 0 : Math.exp(logConst + (df - 1) * Math.log(s) - (df * s * s) / 2));
  if (df < 4) {
    // małe df: gęstość przy zerze zachowuje się jak s^(df − 1) — podstawienie s = u² wygładza ją (ds = 2u du)
    const hi = 1 + 14 * spread + 4;
    return integrate((u) => 2 * u * g(u * u) * density(u * u), 0, Math.sqrt(hi), 48);
  }
  const lo = Math.max(0, 1 - 12 * spread);
  const hi = 1 + 14 * spread;
  return integrate((s) => g(s) * density(s), lo, hi, 24);
}

function phi(z: number): number {
  return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
}

function bigPhi(z: number): number {
  return 0.5 * erfc(-z / Math.SQRT2);
}

// ═════════════════════════════ rozstęp studentyzowany ═════════════════════════════

/** Szansa, że rozstęp k niezależnych wyników z dzwonu standardowego jest ≤ w (rozrzut ZNANY). */
/** Węzły całki wewnętrznej (17 kawałków po 8 punktów na [−8,5; 8,5]) z gotowymi φ(z) i Φ(z) — liczone raz, bo nie zależą od w. */
const RANGE_NODES = (() => {
  const z: number[] = [];
  const weight: number[] = [];
  const panels = 17;
  const width = 17 / panels;
  for (let p = 0; p < panels; p++) {
    const middle = -8.5 + (p + 0.5) * width;
    for (let i = 0; i < 8; i++) {
      z.push(middle + 0.5 * width * GL_NODES[i]);
      weight.push(0.5 * width * GL_WEIGHTS[i]);
    }
  }
  return { z, weightedPhi: z.map((v, i) => weight[i] * phi(v)), Phi: z.map(bigPhi) };
})();

function rangeCdfKnownSpread(w: number, k: number): number {
  if (w <= 0) return 0;
  // k × całka z φ(z) × [Φ(z) − Φ(z − w)]^(k − 1): z to NAJWIĘKSZY z k wyników, pozostałe k − 1 leżą w (z − w, z]
  const { z, weightedPhi, Phi } = RANGE_NODES;
  let total = 0;
  for (let i = 0; i < z.length; i++) total += weightedPhi[i] * Math.pow(Phi[i] - bigPhi(z[i] - w), k - 1);
  return Math.min(1, k * total);
}

/**
 * Dystrybuanta rozkładu rozstępu studentyzowanego (scipy.stats.studentized_range.cdf(q, k, df)):
 * szansa, że (największa − najmniejsza z k średnich) / szacowany błąd ≤ q.
 * Liczona całką podwójną (kwadratura Gaussa–Legendre'a) — dokładność ok. 1e-8 bezwzględnie.
 */
export function studentizedRangeCdf(q: number, k: number, df: number): number {
  if (!(k >= 2) || !(df > 0) || Number.isNaN(q)) return NaN;
  if (q <= 0) return 0;
  if (q === Infinity) return 1;
  return Math.min(1, Math.max(0, chiScaleExpectation(df, (s) => rangeCdfKnownSpread(q * s, k))));
}

/** Szansa wyniku > q (wartość p w teście Tukeya). Liczona jako 1 − dystrybuanta: dokładna do ok. 1e-8 bezwzględnie. */
export function studentizedRangeSf(q: number, k: number, df: number): number {
  const c = studentizedRangeCdf(q, k, df);
  return Number.isNaN(c) ? NaN : Math.max(0, 1 - c);
}

/** Kwantyl rozstępu studentyzowanego: q, dla którego dystrybuanta = p (metoda siecznych z ochroną przedziału). */
export function studentizedRangeQuantile(p: number, k: number, df: number): number {
  if (!(p > 0 && p < 1) || !(k >= 2) || !(df > 0)) return NaN;
  let lo = 0;
  let hi = 4;
  while (studentizedRangeCdf(hi, k, df) < p) {
    lo = hi;
    hi *= 2;
    if (hi > 1e4) return NaN;
  }
  let fLo = -p;
  let fHi = studentizedRangeCdf(hi, k, df) - p;
  for (let it = 0; it < 100; it++) {
    // metoda Illinois: sieczna, a gdy jeden koniec stoi w miejscu — połowimy jego wartość
    const mid = hi - (fHi * (hi - lo)) / (fHi - fLo);
    const fMid = studentizedRangeCdf(mid, k, df) - p;
    if (Math.abs(fMid) < 1e-12 || hi - lo < 1e-10) return mid;
    if (fMid > 0) {
      hi = mid;
      fHi = fMid;
      fLo /= 2;
    } else {
      lo = mid;
      fLo = fMid;
      fHi /= 2;
    }
  }
  return 0.5 * (lo + hi);
}

// ═════════════════════════════ niecentralny t ═════════════════════════════

/**
 * Dystrybuanta niecentralnego rozkładu t (scipy.stats.nct.cdf(t, df, nc)):
 *   T = (Z + przesunięcie) / S, więc P(T ≤ t) = średnia po S z Φ(t·S − przesunięcie).
 * To rozkład miary t, gdy efekt ISTNIEJE — z niego liczymy moc testu t.
 */
export function noncentralTCdf(t: number, df: number, shift: number): number {
  if (!(df > 0) || Number.isNaN(t) || Number.isNaN(shift)) return NaN;
  return Math.min(1, Math.max(0, chiScaleExpectation(df, (s) => bigPhi(t * s - shift))));
}

/** Szansa wyniku > t w niecentralnym t (liczona wprost, bez odejmowania od 1). */
export function noncentralTSf(t: number, df: number, shift: number): number {
  if (!(df > 0) || Number.isNaN(t) || Number.isNaN(shift)) return NaN;
  return Math.min(1, Math.max(0, chiScaleExpectation(df, (s) => bigPhi(shift - t * s))));
}

// ═════════════════════════════ Kołmogorow ═════════════════════════════

/**
 * Graniczny rozkład Kołmogorowa (scipy.stats.kstwobign.sf): szansa, że pierwiastek(n) × D > x przy dużym n.
 *   szansa = 2 × suma po k = 1, 2, … z (−1)^(k−1) × e^(−2·k²·x²).
 * Dla małych x szereg zbiega wolno — wtedy wzór Jacobiego: 1 − pierwiastek(2π)/x × suma e^(−(2k−1)²π²/(8x²)).
 */
export function kolmogorovSf(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x <= 0) return 1;
  if (x < 1) {
    let total = 0;
    for (let k = 1; k <= 20; k++) total += Math.exp(-((2 * k - 1) ** 2) * Math.PI * Math.PI / (8 * x * x));
    return Math.min(1, Math.max(0, 1 - (Math.sqrt(2 * Math.PI) / x) * total));
  }
  let total = 0;
  for (let k = 1; k <= 100; k++) {
    const term = Math.exp(-2 * k * k * x * x);
    total += k % 2 === 1 ? term : -term;
    if (term < 1e-17) break;
  }
  return Math.min(1, Math.max(0, 2 * total));
}

// ═════════════════════════════ algebra liniowa ═════════════════════════════

/** Odwrotność macierzy kwadratowej (Gauss–Jordan z wyborem największego elementu w kolumnie). Macierz osobliwa → null. */
export function invertMatrix(matrix: ArrayLike<ArrayLike<number>>): number[][] | null {
  const n = matrix.length;
  const a = Array.from({ length: n }, (_, i) => {
    const row = new Array<number>(2 * n).fill(0);
    for (let j = 0; j < n; j++) row[j] = matrix[i][j];
    row[n + i] = 1;
    return row;
  });
  let scale = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) scale = Math.max(scale, Math.abs(a[i][j]));
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    if (Math.abs(a[pivot][col]) <= 1e-12 * (scale || 1)) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const p = a[col][col];
    for (let j = 0; j < 2 * n; j++) a[col][j] /= p;
    for (let r = 0; r < n; r++) {
      if (r === col || a[r][col] === 0) continue;
      const factor = a[r][col];
      for (let j = 0; j < 2 * n; j++) a[r][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row.slice(n));
}

export interface LeastSquaresFit {
  /** Współczynniki w kolejności kolumn X. */
  coefficients: number[];
  /** Błędy standardowe współczynników: pierwiastek z (wariancja reszt × przekątna (XᵀX)⁻¹). */
  standardErrors: number[];
  residuals: Float64Array;
  /** Suma kwadratów reszt. */
  rss: number;
  /** Stopnie swobody reszt = liczba wierszy − liczba kolumn. */
  dfResidual: number;
  /** (XᵀX)⁻¹ — potrzebne do testów na współczynnikach. */
  inverseXtX: number[][];
}

/**
 * Regresja metodą najmniejszych kwadratów: współczynniki b minimalizujące sumę kwadratów (y − X·b).
 * Rozwiązanie z równań normalnych: b = (XᵀX)⁻¹ Xᵀy. Kolumna stałej (same jedynki) musi być w X, jeśli ma być wyraz wolny.
 * Zwraca null, gdy kolumny X są liniowo zależne (np. pusta komórka w analizie wariancji).
 */
export function leastSquares(X: ArrayLike<ArrayLike<number>>, y: ArrayLike<number>): LeastSquaresFit | null {
  const n = y.length;
  const p = n > 0 ? X[0].length : 0;
  if (X.length !== n || p === 0) return null;
  const xtx = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const row = X[i];
    for (let a = 0; a < p; a++) {
      xty[a] += row[a] * y[i];
      for (let b = a; b < p; b++) xtx[a][b] += row[a] * row[b];
    }
  }
  for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) xtx[a][b] = xtx[b][a];
  const inverse = invertMatrix(xtx);
  if (inverse === null) return null;
  const coefficients = inverse.map((row) => row.reduce((acc, v, j) => acc + v * xty[j], 0));
  const residuals = new Float64Array(n);
  let rss = 0;
  for (let i = 0; i < n; i++) {
    let fitted = 0;
    for (let a = 0; a < p; a++) fitted += X[i][a] * coefficients[a];
    residuals[i] = y[i] - fitted;
    rss += residuals[i] ** 2;
  }
  const dfResidual = n - p;
  const sigma2 = dfResidual > 0 ? rss / dfResidual : NaN;
  const standardErrors = inverse.map((row, j) => Math.sqrt(sigma2 * row[j]));
  return { coefficients, standardErrors, residuals, rss, dfResidual, inverseXtX: inverse };
}
