/**
 * Katalog testów, część 8.H: przestrzeń 3D i kierunki. Punkty to tablice współrzędnych [x, y] albo [x, y, z].
 *
 * SPIS FUNKCJI
 *   quadratCountTest(counts, alternative?)        zliczeń w komórkach (wokselach): wariancja / średnia kontra Poisson (chi² rozproszenia)
 *   clarkEvans(points, volume, options?)          najbliższego sąsiada Clarka–Evansa: R < 1 skupione, ≈ 1 losowe, > 1 równomierne
 *   nearestNeighborDistances(points)              odległość każdego punktu do najbliższego sąsiada
 *   ripleyK(points, box, radii, options?)         funkcja K Ripleya (i L) z kopertą Monte Carlo dla losowego rozsiania
 *   knnWeights(points, k)                         macierz sąsiedztwa: 1 dla k najbliższych sąsiadów (do Morana i Getisa–Orda)
 *   distanceBandWeights(points, radius)           macierz sąsiedztwa: 1 dla sąsiadów w promieniu
 *   moransI(values, weights, options?)            I Morana: czy wartości sąsiadów są podobne (autokorelacja przestrzenna)
 *   getisOrdGiStar(values, weights, options?)     Gi* Getisa–Orda: gorące i zimne miejsca, z poprawką na wielokrotność
 *   densityMapComparison(before, after, options)  porównanie dwóch map gęstości: tasowanie SESJI między „przed" i „po"
 *   hotellingT2(a, b)                             T² Hotellinga: czy średnie położenia dwóch chmur punktów się różnią
 *   energyDistanceTest(a, b, options)             odległość energetyczna z testem permutacyjnym: czy chmury różnią się czymkolwiek
 *   rayleighTest(directions)                      Rayleigha: czy kierunki (kąty 2D albo wektory 3D) mają wyróżniony zwrot
 *
 * KONWENCJE: brak poprawek brzegowych w K Ripleya i Clarku–Evansie (punkty przy ścianach mają „mniej sąsiadów" —
 * ostrzeżenie w wynikach; koperta Monte Carlo w tym samym pudełku zawiera ten sam efekt brzegowy, więc porównanie z nią jest uczciwe).
 * Moran: wariancja przy założeniu losowego przestawiania wartości (randomizacja, jak PySAL esda.Moran p_rand / z_rand).
 * scipy nie ma tych testów: wzorce ze wzorów w numpy/scipy (generate_htest.py); odległość energetyczna 1D = scipy.stats.energy_distance².
 */

import { chi2Cdf, chi2Sf, fSf } from './dist';
import { logGamma } from './special';
import type { Rng } from './rng';
import { emptyResult, invertMatrix, makeResult, meanAndVariance, pValueFromTails, pValueNormal, step, type Alternative, type TestResult } from './htest-core';
import { adjustPValues, type AdjustMethod } from './htest-multiple';

type Point = ArrayLike<number>;
type Points = readonly Point[];

function distance(a: Point, b: Point): number {
  let s = 0;
  for (let d = 0; d < a.length; d++) s += (a[d] - b[d]) ** 2;
  return Math.sqrt(s);
}

function dimensionOf(points: Points, where: string): number {
  if (points.length === 0) return 0;
  const dim = points[0].length;
  if (dim !== 2 && dim !== 3) throw new Error(`${where}: punkty muszą mieć 2 albo 3 współrzędne`);
  for (const p of points) if (p.length !== dim) throw new Error(`${where}: wszystkie punkty muszą mieć tyle samo współrzędnych`);
  return dim;
}

/** Objętość kuli o promieniu 1: π w 2D (pole koła), 4π/3 w 3D. */
function unitBall(dim: number): number {
  return dim === 2 ? Math.PI : (4 * Math.PI) / 3;
}

// ═════════════════════════════ zliczenia w komórkach ═════════════════════════════

/**
 * Test zliczeń w komórkach (wskaźnik rozproszenia): przy czysto losowym rozsianiu liczba punktów w komórce ma rozkład Poissona,
 * w którym wariancja = średnia.
 *   wskaźnik = wariancja liczebności / średnia liczebność  (> 1 skupienia, < 1 równomierność),
 *   chi² = (komórki − 1) × wskaźnik,  stopnie swobody = komórki − 1.
 * 'greater' = skupione, 'less' = zbyt równomierne, 'two-sided' = 2 × mniejszy ogon.
 */
export function quadratCountTest(counts: ArrayLike<number>, alternative: Alternative = 'two-sided'): TestResult {
  const k = counts.length;
  if (k < 2) return emptyResult('quadrat', 'zliczeń w komórkach', 'chi²', 'Potrzeba co najmniej 2 komórek.', alternative);
  const { mean, variance } = meanAndVariance(counts);
  if (!(mean > 0)) return emptyResult('quadrat', 'zliczeń w komórkach', 'chi²', 'Brak punktów.', alternative);
  const vmr = variance / mean;
  const stat = (k - 1) * vmr;
  const df = k - 1;
  return makeResult({
    test: 'quadrat', name: 'zliczeń w komórkach', statistic: stat, statisticName: 'chi²', df, pValue: pValueFromTails(chi2Cdf(stat, df), chi2Sf(stat, df), alternative), alternative,
    method: 'asymptotic', effects: [{ key: 'varianceToMean', name: 'wariancja / średnia', value: vmr }],
    warnings: mean < 1 ? ['Średnio mniej niż 1 punkt na komórkę — przybliżenie chi² słabe; zwiększ komórki.'] : [],
    steps: [step('mean', 'średnia liczba punktów w komórce', mean), step('variance', 'wariancja liczby punktów', variance),
      step('vmr', 'wariancja / średnia', vmr, 'przy losowym rozsianiu ≈ 1'), step('chi2', 'chi²', stat, '(komórki − 1) × wariancja / średnia')],
  });
}

// ═════════════════════════════ najbliższy sąsiad ═════════════════════════════

/** Odległość każdego punktu do najbliższego innego punktu (wprost po wszystkich parach). */
export function nearestNeighborDistances(points: Points): Float64Array {
  const n = points.length;
  const out = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = distance(points[i], points[j]);
      if (d < out[i]) out[i] = d;
      if (d < out[j]) out[j] = d;
    }
  }
  return out;
}

export interface ClarkEvansOptions {
  alternative?: Alternative;
}

/**
 * Indeks Clarka–Evansa (2D i 3D):
 *   gęstość λ = punkty / objętość (pole w 2D),
 *   oczekiwana odległość do najbliższego sąsiada przy losowym rozsianiu:
 *     2D: 0,5 / pierwiastek(λ);  3D: Γ(4/3) × (4πλ/3)^(−1/3) ≈ 0,554 × λ^(−1/3),
 *   R = średnia zaobserwowana / oczekiwana;  z = (średnia − oczekiwana) / błąd, błąd = pierwiastek(wariancja odległości / n).
 * 'less' = skupione (sąsiedzi bliżej niż losowo), 'greater' = równomierne.
 */
export function clarkEvans(points: Points, volume: number, options: ClarkEvansOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  const dim = dimensionOf(points, 'clarkEvans');
  const n = points.length;
  if (!(volume > 0)) throw new Error('clarkEvans: objętość (pole) musi być dodatnia');
  if (n < 3) return emptyResult('clark-evans', 'najbliższego sąsiada (Clark–Evans)', 'R', 'Potrzeba co najmniej 3 punktów.', alternative);
  const nn = nearestNeighborDistances(points);
  const observed = meanAndVariance(nn).mean;
  const lambda = n / volume;
  // momenty odległości do najbliższego sąsiada w losowym rozsianiu: E[d^k] = Γ(1 + k/dim) × (λ × objętość kuli 1)^(−k/dim)
  const scale = lambda * unitBall(dim);
  const moment = (k: number) => Math.exp(logGamma(1 + k / dim)) * scale ** (-k / dim);
  const expected = moment(1);
  const sdNN = Math.sqrt(moment(2) - expected * expected);
  const se = sdNN / Math.sqrt(n);
  const R = observed / expected;
  const z = (observed - expected) / se;
  return makeResult({
    test: 'clark-evans', name: 'najbliższego sąsiada (Clark–Evans)', statistic: R, statisticName: 'R', pValue: pValueNormal(z, alternative), alternative,
    method: 'asymptotic', effects: [{ key: 'R', name: 'R (zaobserwowana / oczekiwana)', value: R }],
    warnings: ['Bez poprawki brzegowej: punkty przy ścianach mają dalszych sąsiadów, co lekko zawyża R.'],
    steps: [step('density', 'gęstość', lambda, 'punkty / objętość'), step('observedMean', 'średnia odległość do najbliższego sąsiada', observed),
      step('expectedMean', 'oczekiwana przy losowym rozsianiu', expected), step('standardError', 'błąd', se), step('R', 'R', R, 'zaobserwowana / oczekiwana'), step('z', 'z', z)],
    details: { distances: nn },
  });
}

// ═════════════════════════════ K Ripleya ═════════════════════════════

export interface Box {
  min: ArrayLike<number>;
  max: ArrayLike<number>;
}

export interface RipleyOptions {
  /** Generator do koperty Monte Carlo (losowe rozsiania w tym samym pudełku). */
  rng?: Rng;
  /** Liczba symulacji koperty (domyślnie 99 — koperta min/max ≈ test na poziomie 2% dla jednego promienia). */
  simulations?: number;
}

export interface RipleyResult {
  radii: number[];
  /** K(r) = objętość × liczba par bliżej niż r / (n(n − 1)) (każda para liczona dwa razy). */
  K: number[];
  /** L(r) = (K(r) / objętość kuli 1)^(1/wymiar) — przy losowym rozsianiu L(r) ≈ r. */
  L: number[];
  /** Koperta L z symulacji (min, max) — puste, gdy nie podano rng. */
  lower: number[];
  upper: number[];
  /** Promienie, przy których L wychodzi nad kopertę (skupianie) / pod kopertę (rozpraszanie). */
  clusteredAt: number[];
  regularAt: number[];
  warnings: string[];
}

function ripleyCurve(points: Points, volume: number, radii: readonly number[], dim: number): { K: number[]; L: number[] } {
  const n = points.length;
  const sorted = [...radii].map((r, i) => ({ r, i })).sort((a, b) => a.r - b.r);
  const pairCounts = new Array<number>(radii.length).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = distance(points[i], points[j]);
      for (const { r, i: idx } of sorted) if (d <= r) pairCounts[idx] += 2;
    }
  }
  const K = pairCounts.map((c) => (volume * c) / (n * (n - 1)));
  const L = K.map((k) => (k / unitBall(dim)) ** (1 / dim));
  return { K, L };
}

/**
 * Funkcja K Ripleya — w jakiej skali występuje skupianie?
 *   K(r) = objętość / (n(n − 1)) × liczba uporządkowanych par punktów bliżej niż r;  przy losowym rozsianiu K(r) = objętość kuli o promieniu r,
 *   L(r) = (K(r) / objętość kuli 1)^(1/wymiar) — prostuje krzywą: losowo L(r) ≈ r.
 * Koperta: tyle samo punktów rozsianych losowo w tym samym pudełku, `simulations` razy; L poza kopertą = odstępstwo w tej skali.
 */
export function ripleyK(points: Points, box: Box, radii: readonly number[], options: RipleyOptions = {}): RipleyResult {
  const dim = dimensionOf(points, 'ripleyK');
  if (box.min.length !== dim || box.max.length !== dim) throw new Error('ripleyK: pudełko musi mieć tyle wymiarów co punkty');
  let volume = 1;
  for (let d = 0; d < dim; d++) volume *= box.max[d] - box.min[d];
  if (!(volume > 0)) throw new Error('ripleyK: pudełko musi mieć dodatnią objętość');
  const n = points.length;
  const { K, L } = n < 2 ? { K: radii.map(() => NaN), L: radii.map(() => NaN) } : ripleyCurve(points, volume, radii, dim);
  const lower: number[] = [];
  const upper: number[] = [];
  if (options.rng && n >= 2) {
    const sims = options.simulations ?? 99;
    lower.push(...radii.map(() => Infinity));
    upper.push(...radii.map(() => -Infinity));
    for (let s = 0; s < sims; s++) {
      const fake = Array.from({ length: n }, () => Array.from({ length: dim }, (_, d) => box.min[d] + options.rng!.float() * (box.max[d] - box.min[d])));
      const sim = ripleyCurve(fake, volume, radii, dim).L;
      sim.forEach((v, i) => {
        lower[i] = Math.min(lower[i], v);
        upper[i] = Math.max(upper[i], v);
      });
    }
  }
  return {
    radii: [...radii], K, L, lower, upper,
    clusteredAt: lower.length ? radii.filter((_, i) => L[i] > upper[i]) : [],
    regularAt: lower.length ? radii.filter((_, i) => L[i] < lower[i]) : [],
    warnings: ['Bez poprawki brzegowej: dla promieni bliskich rozmiarowi pudełka K jest zaniżone (koperta ma ten sam efekt).'],
  };
}

// ═════════════════════════════ wagi sąsiedztwa ═════════════════════════════

/** Macierz wag: w[i][j] = 1, gdy j jest jednym z k najbliższych sąsiadów i (bez i). Niesymetryczna. */
export function knnWeights(points: Points, k: number): number[][] {
  const n = points.length;
  return points.map((p, i) => {
    const order = Array.from({ length: n }, (_, j) => j).filter((j) => j !== i).sort((a, b) => distance(p, points[a]) - distance(p, points[b]));
    const row = new Array<number>(n).fill(0);
    for (const j of order.slice(0, k)) row[j] = 1;
    return row;
  });
}

/** Macierz wag: w[i][j] = 1, gdy odległość i–j ≤ promień (i ≠ j). Symetryczna. */
export function distanceBandWeights(points: Points, radius: number): number[][] {
  return points.map((p, i) => points.map((q, j) => (i !== j && distance(p, q) <= radius ? 1 : 0)));
}

// ═════════════════════════════ Moran ═════════════════════════════

export interface MoranOptions {
  alternative?: Alternative;
  /** Gdy podany: także wartość p permutacyjna (przestawianie wartości między miejscami). */
  rng?: Rng;
  resamples?: number;
}

function moranStatistic(z: Float64Array, weights: readonly ArrayLike<number>[], S0: number): number {
  const n = z.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    den += z[i] * z[i];
    const row = weights[i];
    for (let j = 0; j < n; j++) if (row[j] !== 0) num += row[j] * z[i] * z[j];
  }
  return (n / S0) * (num / den);
}

/**
 * I Morana — czy wartości w sąsiednich strefach są do siebie podobne?
 *   z = wartość − średnia,  I = (n / suma wag) × suma_ij w_ij·z_i·z_j / suma z_i²   (≈ korelacja wartości z „średnią sąsiadów"),
 *   bez związku: średnia I = −1/(n − 1); wariancja przy losowym przestawianiu wartości (wzór Cliffa–Orda), z = (I − średnia) / odchylenie.
 * 'greater' = podobni sąsiedzi (skupiska wysokich i niskich wartości).
 */
export function moransI(values: ArrayLike<number>, weights: readonly ArrayLike<number>[], options: MoranOptions = {}): TestResult {
  const alternative = options.alternative ?? 'two-sided';
  const n = values.length;
  if (weights.length !== n || weights.some((r) => r.length !== n)) throw new Error('moransI: macierz wag musi być n × n');
  if (n < 4) return emptyResult('moran', 'I Morana', 'I', 'Potrzeba co najmniej 4 miejsc.', alternative);
  const { mean } = meanAndVariance(values);
  const z = Float64Array.from(values, (v) => v - mean);
  let S0 = 0;
  let S1 = 0;
  let S2 = 0;
  for (let i = 0; i < n; i++) {
    let rowSum = 0;
    let colSum = 0;
    for (let j = 0; j < n; j++) {
      S0 += weights[i][j];
      S1 += (weights[i][j] + weights[j][i]) ** 2;
      rowSum += weights[i][j];
      colSum += weights[j][i];
    }
    S2 += (rowSum + colSum) ** 2;
  }
  S1 /= 2;
  if (!(S0 > 0)) return emptyResult('moran', 'I Morana', 'I', 'Macierz wag jest pusta.', alternative);
  const I = moranStatistic(z, weights, S0);
  if (Number.isNaN(I)) return emptyResult('moran', 'I Morana', 'I', 'Wszystkie wartości równe.', alternative);
  const expected = -1 / (n - 1);
  let m2 = 0;
  let m4 = 0;
  for (const v of z) {
    m2 += v * v;
    m4 += v ** 4;
  }
  const b2 = (n * m4) / (m2 * m2);
  const variance =
    (n * ((n * n - 3 * n + 3) * S1 - n * S2 + 3 * S0 * S0) - b2 * ((n * n - n) * S1 - 2 * n * S2 + 6 * S0 * S0)) / ((n - 1) * (n - 2) * (n - 3) * S0 * S0) -
    expected * expected;
  const zScore = (I - expected) / Math.sqrt(variance);
  let pPermutation: number | undefined;
  let distribution: Float64Array | undefined;
  if (options.rng) {
    const resamples = options.resamples ?? 999;
    distribution = new Float64Array(resamples);
    const work = Float64Array.from(z);
    let extreme = 0;
    for (let r = 0; r < resamples; r++) {
      for (let i = n - 1; i > 0; i--) {
        const j = options.rng.int(0, i);
        const t = work[i];
        work[i] = work[j];
        work[j] = t;
      }
      const v = moranStatistic(work, weights, S0);
      distribution[r] = v;
      const tol = 1e-12;
      if (alternative === 'greater' ? v >= I - tol : alternative === 'less' ? v <= I + tol : Math.abs(v - expected) >= Math.abs(I - expected) - tol) extreme++;
    }
    pPermutation = (extreme + 1) / (resamples + 1);
  }
  return makeResult({
    test: 'moran', name: 'I Morana', statistic: I, statisticName: 'I', pValue: pValueNormal(zScore, alternative), alternative, method: 'asymptotic',
    effects: [{ key: 'I', name: 'I Morana', value: I }],
    steps: [step('S0', 'suma wag', S0), step('I', 'I', I, '(n / suma wag) × suma w·z_i·z_j / suma z²'), step('expected', 'oczekiwane I bez związku', expected, '−1 / (n − 1)'),
      step('variance', 'wariancja I (randomizacja)', variance), step('z', 'z', zScore, '(I − oczekiwane) / odchylenie')],
    details: { pValuePermutation: pPermutation, distribution },
  });
}

export interface GetisOrdOptions {
  /** Poprawka na wielokrotność dla map (domyślnie 'bh' — kontrola odsetka fałszywych odkryć). */
  adjust?: AdjustMethod;
  alpha?: number;
}

export interface GetisOrdResult {
  /** Gi* (jako z) dla każdego miejsca. */
  z: number[];
  pValues: number[];
  adjustedPValues: number[];
  /** 1 = gorące miejsce, −1 = zimne, 0 = nic istotnego (po poprawce). */
  classification: number[];
  steps: ReturnType<typeof step>[];
  warnings: string[];
}

/**
 * Gi* Getisa–Orda — GDZIE są gorące i zimne miejsca? Dla każdego miejsca i (wliczając je samo, waga własna = 1):
 *   suma ważona = suma_j w_ij × x_j,  W_i = suma_j w_ij,
 *   Gi* = (suma ważona − średnia × W_i) / (S × pierwiastek((n × suma w_ij² − W_i²) / (n − 1))),  S = odchylenie (dzielnik n),
 *   p dwustronne z dzwonu, potem poprawka na wielokrotność (testujemy każde miejsce!).
 */
export function getisOrdGiStar(values: ArrayLike<number>, weights: readonly ArrayLike<number>[], options: GetisOrdOptions = {}): GetisOrdResult {
  const n = values.length;
  if (weights.length !== n || weights.some((r) => r.length !== n)) throw new Error('getisOrdGiStar: macierz wag musi być n × n');
  if (n < 3) return { z: [], pValues: [], adjustedPValues: [], classification: [], steps: [], warnings: ['Potrzeba co najmniej 3 miejsc.'] };
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    sum += values[i];
    sumSq += values[i] ** 2;
  }
  const mean = sum / n;
  const S = Math.sqrt(sumSq / n - mean * mean);
  const z: number[] = [];
  for (let i = 0; i < n; i++) {
    let weighted = 0;
    let W = 0;
    let W2 = 0;
    for (let j = 0; j < n; j++) {
      const w = i === j ? 1 : weights[i][j];
      weighted += w * values[j];
      W += w;
      W2 += w * w;
    }
    z.push((weighted - mean * W) / (S * Math.sqrt((n * W2 - W * W) / (n - 1))));
  }
  const pValues = z.map((v) => pValueNormal(v, 'two-sided'));
  const adjusted = adjustPValues(pValues, options.adjust ?? 'bh', options.alpha ?? 0.05);
  return {
    z, pValues, adjustedPValues: adjusted.adjusted, classification: z.map((v, i) => (adjusted.rejected[i] ? Math.sign(v) : 0)),
    steps: [step('mean', 'średnia', mean), step('S', 'odchylenie (dzielnik n)', S), step('discoveries', 'istotne miejsca po poprawce', adjusted.discoveries)],
    warnings: S === 0 ? ['Wszystkie wartości równe.'] : [],
  };
}

// ═════════════════════════════ mapy gęstości ═════════════════════════════

export interface DensityComparisonOptions {
  rng: Rng;
  resamples?: number;
}

function totalVariation(sessions: readonly ArrayLike<number>[], labels: Uint8Array, cells: number): { tv: number; diff: Float64Array } {
  const before = new Float64Array(cells);
  const after = new Float64Array(cells);
  let nb = 0;
  let na = 0;
  sessions.forEach((s, i) => {
    const target = labels[i] ? after : before;
    for (let c = 0; c < cells; c++) {
      target[c] += s[c];
      if (labels[i]) na += s[c];
      else nb += s[c];
    }
  });
  const diff = new Float64Array(cells);
  let tv = 0;
  for (let c = 0; c < cells; c++) {
    diff[c] = after[c] / na - before[c] / nb;
    tv += Math.abs(diff[c]);
  }
  return { tv: tv / 2, diff };
}

/**
 * Porównanie dwóch map gęstości (np. ruch graczy przed i po zmianie poziomu). Każda sesja to wektor liczebności w tych samych komórkach.
 *   1. mapa = udział każdej komórki w całym ruchu grupy,
 *   2. miara = połowa sumy |udział po − udział przed| — odsetek ruchu, który „przeniósł się" gdzie indziej (0…1),
 *   3. tasujemy CAŁE SESJE między „przed" i „po" (próbki jednej sesji nie są niezależne — to poprawka skupiskowa).
 */
export function densityMapComparison(before: readonly ArrayLike<number>[], after: readonly ArrayLike<number>[], options: DensityComparisonOptions): TestResult {
  const sessions = [...before, ...after];
  if (before.length === 0 || after.length === 0) return emptyResult('density-maps', 'porównanie map gęstości', 'przesunięty ruch', 'Każda grupa potrzebuje co najmniej 1 sesji.');
  const cells = sessions[0].length;
  if (sessions.some((s) => s.length !== cells)) throw new Error('densityMapComparison: wszystkie sesje muszą mieć te same komórki');
  const labels = new Uint8Array(sessions.length);
  labels.fill(1, before.length);
  const observed = totalVariation(sessions, labels, cells);
  const resamples = options.resamples ?? 2000;
  const work = Uint8Array.from(labels);
  const distribution = new Float64Array(resamples);
  let extreme = 0;
  for (let r = 0; r < resamples; r++) {
    for (let i = work.length - 1; i > 0; i--) {
      const j = options.rng.int(0, i);
      const t = work[i];
      work[i] = work[j];
      work[j] = t;
    }
    distribution[r] = totalVariation(sessions, work, cells).tv;
    if (distribution[r] >= observed.tv - 1e-12) extreme++;
  }
  return makeResult({
    test: 'density-maps', name: 'porównanie map gęstości (tasowanie sesji)', statistic: observed.tv, statisticName: 'odsetek przesuniętego ruchu',
    pValue: (extreme + 1) / (resamples + 1), alternative: 'greater', method: 'monte-carlo',
    warnings: before.length + after.length < 10 ? ['Mało sesji — możliwych przetasowań jest niewiele, wartość p jest zgrubna.'] : [],
    steps: [step('sessions', 'sesje przed / po', [before.length, after.length]), step('shift', 'przesunięty ruch', observed.tv, '½ × suma |udział po − udział przed|'),
      step('extreme', 'tasowania co najmniej tak skrajne', extreme)],
    details: { cellDifference: observed.diff, distribution },
  });
}

// ═════════════════════════════ dwie chmury punktów ═════════════════════════════

function meanVector(points: Points, dim: number): number[] {
  const m = new Array<number>(dim).fill(0);
  for (const p of points) for (let d = 0; d < dim; d++) m[d] += p[d] / points.length;
  return m;
}

/**
 * T² Hotellinga dla dwóch chmur punktów (wielowymiarowy odpowiednik testu t Studenta):
 *   d = różnica średnich położeń (b − a),  S = wspólna macierz kowariancji,
 *   T² = nA·nB/(nA + nB) × dᵀ S⁻¹ d   (odległość Mahalanobisa średnich, w jednostkach rozrzutu),
 *   F = (nA + nB − p − 1) / (p(nA + nB − 2)) × T²,  df = (p, nA + nB − p − 1).
 * Zakłada normalność i równe macierze kowariancji; wersja bez założeń: energyDistanceTest.
 */
export function hotellingT2(a: Points, b: Points): TestResult {
  const dim = Math.max(dimensionOf(a, 'hotellingT2'), dimensionOf(b, 'hotellingT2'));
  const na = a.length;
  const nb = b.length;
  if (na + nb - dim - 1 < 1 || na < 2 || nb < 2) return emptyResult('hotelling', 'T² Hotellinga', 'T²', 'Za mało punktów względem liczby wymiarów.');
  const ma = meanVector(a, dim);
  const mb = meanVector(b, dim);
  const S = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  for (const [pts, m] of [[a, ma], [b, mb]] as const) {
    for (const p of pts) for (let r = 0; r < dim; r++) for (let c = 0; c < dim; c++) S[r][c] += (p[r] - m[r]) * (p[c] - m[c]);
  }
  for (let r = 0; r < dim; r++) for (let c = 0; c < dim; c++) S[r][c] /= na + nb - 2;
  const inv = invertMatrix(S);
  if (!inv) return emptyResult('hotelling', 'T² Hotellinga', 'T²', 'Macierz kowariancji osobliwa (punkty leżą na płaszczyźnie/prostej).');
  const d = mb.map((v, i) => v - ma[i]);
  let mahal2 = 0;
  for (let r = 0; r < dim; r++) for (let c = 0; c < dim; c++) mahal2 += d[r] * inv[r][c] * d[c];
  const T2 = ((na * nb) / (na + nb)) * mahal2;
  const df2 = na + nb - dim - 1;
  const F = (df2 / (dim * (na + nb - 2))) * T2;
  return makeResult({
    test: 'hotelling', name: 'T² Hotellinga', statistic: T2, statisticName: 'T²', df: dim, df2, pValue: fSf(F, dim, df2), method: 'exact',
    effects: [{ key: 'mahalanobis', name: 'odległość Mahalanobisa średnich', value: Math.sqrt(mahal2) }],
    steps: [step('meanA', 'średnie położenie a', ma), step('meanB', 'średnie położenie b', mb), step('difference', 'różnica średnich (b − a)', d),
      step('mahalanobis2', 'kwadrat odległości Mahalanobisa', mahal2, 'dᵀ S⁻¹ d'), step('T2', 'T²', T2, 'nA·nB/(nA + nB) × kwadrat odległości'),
      step('F', 'F', F, '(nA + nB − p − 1) / (p(nA + nB − 2)) × T²')],
  });
}

export interface EnergyOptions {
  rng: Rng;
  resamples?: number;
}

/**
 * Test odległości energetycznej (Székely–Rizzo) z permutacją:
 *   E = 2 × średnia odległość a–b − średnia odległość a–a − średnia odległość b–b  (średnie po WSZYSTKICH parach, także i = j),
 *   E = 0 dokładnie wtedy, gdy rozkłady są identyczne; miara testu = nA·nB/(nA + nB) × E,
 *   wartość p: tasowanie etykiet a/b. Wykrywa różnice położenia, rozrzutu i kształtu.
 */
export function energyDistanceTest(a: Points, b: Points, options: EnergyOptions): TestResult {
  const na = a.length;
  const nb = b.length;
  if (na === 0 || nb === 0) return emptyResult('energy', 'odległości energetycznej', 'E', 'Każda chmura potrzebuje co najmniej 1 punktu.');
  const all = [...a, ...b];
  const N = na + nb;
  const D = new Float64Array(N * N);
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) D[i * N + j] = D[j * N + i] = distance(all[i], all[j]);
  const energy = (label: Uint8Array) => {
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const d = D[i * N + j];
        if (label[i] !== label[j]) ab += d;
        else if (label[i] === 0) aa += d;
        else bb += d;
      }
    }
    return (2 * ab) / (na * nb) - (2 * aa) / (na * na) - (2 * bb) / (nb * nb);
  };
  const labels = new Uint8Array(N);
  labels.fill(1, na);
  const E = energy(labels);
  const factor = (na * nb) / N;
  const resamples = options.resamples ?? 999;
  const distribution = new Float64Array(resamples);
  let extreme = 0;
  for (let r = 0; r < resamples; r++) {
    for (let i = N - 1; i > 0; i--) {
      const j = options.rng.int(0, i);
      const t = labels[i];
      labels[i] = labels[j];
      labels[j] = t;
    }
    distribution[r] = factor * energy(labels);
    if (distribution[r] >= factor * E - 1e-12) extreme++;
  }
  return makeResult({
    test: 'energy', name: 'odległości energetycznej', statistic: factor * E, statisticName: 'nA·nB/(nA + nB) × E', pValue: (extreme + 1) / (resamples + 1),
    alternative: 'greater', method: 'monte-carlo', effects: [{ key: 'energyDistance', name: 'odległość energetyczna E', value: E }],
    steps: [step('E', 'E', E, '2 × śr. odległość a–b − śr. a–a − śr. b–b'), step('statistic', 'miara testu', factor * E), step('extreme', 'tasowania co najmniej tak skrajne', extreme)],
    details: { distribution },
  });
}

// ═════════════════════════════ kierunki ═════════════════════════════

/**
 * Test Rayleigha — czy kierunki (patrzenia, ruchu) mają wyróżniony zwrot?
 *   kierunki jako wektory jednostkowe (kąty w radianach dla 2D albo wektory [x, y, z] — normalizujemy),
 *   wypadkowa = suma wektorów, R̄ = długość wypadkowej / n (0 = rozproszone, 1 = wszystkie w jedną stronę),
 *   2D: Z = n·R̄², p = e^(pierwiastek(1 + 4n + 4(n² − (n·R̄)²)) − (1 + 2n))  (Zar 2010),
 *   3D: 3n·R̄² ma rozkład chi² o 3 stopniach.
 */
export function rayleighTest(directions: ArrayLike<number> | Points): TestResult {
  const items = Array.from(directions as ArrayLike<number | ArrayLike<number>>);
  const n = items.length;
  if (n < 2) return emptyResult('rayleigh', 'Rayleigha', 'R̄', 'Potrzeba co najmniej 2 kierunków.');
  const vectors = items.map((d) => {
    const v = typeof d === 'number' ? [Math.cos(d), Math.sin(d)] : Array.from(d);
    const len = Math.hypot(...v);
    if (!(len > 0)) throw new Error('rayleighTest: kierunek o zerowej długości');
    return v.map((c) => c / len);
  });
  const dim = vectors[0].length;
  if (vectors.some((v) => v.length !== dim) || (dim !== 2 && dim !== 3)) throw new Error('rayleighTest: kierunki muszą być kątami albo wektorami 2D/3D');
  const resultant = new Array<number>(dim).fill(0);
  for (const v of vectors) for (let d = 0; d < dim; d++) resultant[d] += v[d];
  const Rn = Math.hypot(...resultant);
  const Rbar = Rn / n;
  let stat: number;
  let p: number;
  if (dim === 2) {
    stat = n * Rbar * Rbar;
    p = Math.min(1, Math.exp(Math.sqrt(1 + 4 * n + 4 * (n * n - Rn * Rn)) - (1 + 2 * n)));
  } else {
    stat = 3 * n * Rbar * Rbar;
    p = chi2Sf(stat, 3);
  }
  const meanDirection = resultant.map((c) => c / Rn);
  return makeResult({
    test: 'rayleigh', name: 'Rayleigha', statistic: stat, statisticName: dim === 2 ? 'Z = n·R̄²' : '3n·R̄²', pValue: p, alternative: 'greater', method: 'asymptotic',
    effects: [{ key: 'meanResultantLength', name: 'R̄ (skupienie kierunków)', value: Rbar }],
    steps: [step('resultant', 'wektor wypadkowy', resultant), step('Rbar', 'R̄', Rbar, 'długość wypadkowej / n'), step('meanDirection', 'średni kierunek', meanDirection),
      step('statistic', 'miara', stat)],
    details: { meanDirection, meanAngle: dim === 2 ? Math.atan2(resultant[1], resultant[0]) : undefined },
  });
}
