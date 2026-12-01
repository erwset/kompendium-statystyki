/**
 * Dane kierunkowe (część 12.9 planu i tabela 8.H): kąty na płaszczyźnie (np. kurs ruchu, odchylenie głowy „yaw")
 * i wektory jednostkowe w 3D (kierunek patrzenia). Średnia z kątów 350° i 10° to 0°, nie 180° — dlatego
 * kierunki uśredniamy jako STRZAŁKI (wektory), a nie jako liczby.
 *
 * SPIS FUNKCJI
 *   Kąty i zamiany
 *     toRadians(deg) / toDegrees(rad)        stopnie ↔ radiany
 *     wrapAngle(rad)                          kąt sprowadzony do przedziału (−π, π]
 *     wrapAnglePositive(rad)                  kąt sprowadzony do przedziału [0, 2π)
 *     angularDifference(a, b)                 najkrótszy obrót od b do a ze znakiem, w (−π, π]
 *     angleToVector(rad) / vectorToAngle(v)   kąt ↔ strzałka długości 1 na płaszczyźnie
 *     yawPitchToVector(yaw, pitch)            kierunek patrzenia z odchylenia i pochylenia → wektor 3D [x, y, z] (y w górę)
 *     vectorToYawPitch(v)                     wektor 3D → odchylenie i pochylenie
 *     angleBetweenVectors(u, v)               kąt między dwoma kierunkami 3D (0…π)
 *   Średni kierunek i rozrzut
 *     naiveMeanAngle(angles)                  ZŁA średnia: zwykła średnia liczb (pułapka 350° i 10°) — do porównania
 *     resultant(directions, weights?)         wypadkowa: suma strzałek, jej długość, R̄ = długość / n i średni kierunek (2D i 3D)
 *     circularMean(angles)                    średni kierunek kątów (przez uśrednienie strzałek), w (−π, π]
 *     meanResultantLength(directions)         R̄ — skupienie kierunków: 1 = wszystkie tak samo, 0 = rozproszone
 *     circularVariance(angles)                wariancja kołowa = 1 − R̄
 *     circularStd(angles)                     odchylenie kołowe = pierwiastek(−2 × ln R̄)
 *     angularDeviation(angles)                odchylenie kątowe = pierwiastek(2 × (1 − R̄))
 *     sphericalMean(vectors)                  średni kierunek wektorów 3D i R̄ (jak scipy.stats.directional_stats)
 *     sphericalConcentration(vectors)         skupienie κ rozkładu Fishera na sferze ≈ (n − 1) / (n − długość wypadkowej)
 *     meanDirectionCI(angles, level?)         przedział ufności średniego kierunku (przybliżenie dla dużych prób, Fisher 1993)
 *     circularHistogram(angles, bins)         liczebności w wycinkach koła (diagram róży)
 *   Testy
 *     rayleighTest(directions)                (z htest-spatial) Rayleigha: czy kierunki mają wyróżniony zwrot
 *     watsonWilliamsTest(a, b)                Watsona–Williamsa: czy dwie grupy mają ten sam średni kierunek (2D i 3D)
 *     directionPermutationTest(a, b, opts)    to samo pytanie testem permutacyjnym (bez założeń o rozkładzie)
 *   Rozkład von Misesa (kołowy odpowiednik rozkładu normalnego)
 *     besselI0Scaled(x) / besselRatio(x)      I₀(x)·e^(−x) i A(x) = I₁(x) / I₀(x) — pomocnicze funkcje Bessela
 *     vonMisesPdf(theta, mu, kappa)           gęstość
 *     vonMisesCdf(theta, mu, kappa)           pole pod gęstością od μ − π do theta
 *     vonMisesSample(mu, kappa, rng)          jeden losowy kąt (algorytm Besta–Fishera)
 *     vonMisesSamples(n, mu, kappa, rng)      n losowych kątów
 *     vonMisesKappaFromR(Rbar)                skupienie κ z R̄ (największa wiarygodność: A(κ) = R̄)
 *     vonMisesFit(angles)                     μ i κ z danych (największa wiarygodność)
 *   (Losowe kierunki 3D o rozkładzie von Misesa–Fishera: src/world/space.ts → randomVonMisesFisher.)
 *
 * KONWENCJE (różnice względem scipy):
 *   - Kąty w RADIANACH. circularMean zwraca kąt w (−π, π]; scipy.stats.circmean domyślnie w [0, 2π) — różnią się o 2π.
 *   - circularVariance = 1 − R̄ (tak jak scipy ≥ 1.8); circularStd = pierwiastek(−2 ln R̄) (tak jak scipy.stats.circstd).
 *   - vonMisesCdf liczy pole od μ − π (jedno okrążenie); scipy.stats.vonmises.cdf dla kątów spoza [μ − π, μ + π]
 *     dodaje całe okrążenia — w tym przedziale wyniki są równe. Dla κ ≥ 50 scipy używa przybliżenia normalnego
 *     (błąd rzędu 1e-8); tu szereg jest dokładny także dla dużych κ (wzorzec: całka numeryczna gęstości).
 *   - Kąt i strzałka 2D: kąt 0 = oś x, rośnie przeciwnie do ruchu wskazówek zegara (cos, sin), jak Math.atan2.
 *   - yaw/pitch: yaw = 0 patrzy w −z (do przodu w Three.js), rośnie w lewo (w stronę −x); pitch > 0 = w górę.
 */

import { fSf, normalQuantile } from './dist';
import type { Rng } from './rng';
import { emptyResult, makeResult, step, type TestResult } from './htest-core';

export { rayleighTest } from './htest-spatial';

type Direction = number | ArrayLike<number>;

const TWO_PI = 2 * Math.PI;

// ═════════════════════════════ kąty i zamiany ═════════════════════════════

/** Stopnie → radiany: kąt × π / 180. */
export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Radiany → stopnie: kąt × 180 / π. */
export function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

/** Kąt sprowadzony do (−π, π]: dodajemy albo odejmujemy pełne okrążenia (2π), aż wpadnie w przedział. */
export function wrapAngle(radians: number): number {
  if (!Number.isFinite(radians)) return NaN;
  let a = radians - TWO_PI * Math.floor((radians + Math.PI) / TWO_PI); // teraz w [−π, π)
  if (a <= -Math.PI) a += TWO_PI;
  return a;
}

/** Kąt sprowadzony do [0, 2π). */
export function wrapAnglePositive(radians: number): number {
  if (!Number.isFinite(radians)) return NaN;
  const a = radians - TWO_PI * Math.floor(radians / TWO_PI);
  return a >= TWO_PI ? 0 : a;
}

/**
 * Najkrótszy obrót od b do a, ze znakiem: różnica a − b sprowadzona do (−π, π].
 * Przykład: a = 10°, b = 350° → +20° (nie −340°).
 */
export function angularDifference(a: number, b: number): number {
  return wrapAngle(a - b);
}

/** Kąt → strzałka długości 1: [cos kąta, sin kąta]. */
export function angleToVector(radians: number): [number, number] {
  return [Math.cos(radians), Math.sin(radians)];
}

/** Strzałka 2D → kąt w (−π, π] (atan2). Strzałka zerowa → NaN. */
export function vectorToAngle(v: ArrayLike<number>): number {
  if (v[0] === 0 && v[1] === 0) return NaN;
  return Math.atan2(v[1], v[0]);
}

/**
 * Kierunek patrzenia z dwóch kątów (układ sceny: y w górę, „do przodu" = −z):
 *   x = −sin(yaw) × cos(pitch),  y = sin(pitch),  z = −cos(yaw) × cos(pitch).
 */
export function yawPitchToVector(yaw: number, pitch: number): [number, number, number] {
  return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
}

/** Odwrotność yawPitchToVector: yaw = atan2(−x, −z), pitch = asin(y / długość). */
export function vectorToYawPitch(v: ArrayLike<number>): { yaw: number; pitch: number } {
  const length = Math.hypot(v[0], v[1], v[2]);
  if (!(length > 0)) return { yaw: NaN, pitch: NaN };
  const pitch = Math.asin(Math.max(-1, Math.min(1, v[1] / length)));
  const yaw = v[0] === 0 && v[2] === 0 ? 0 : Math.atan2(-v[0], -v[2]);
  return { yaw, pitch };
}

/** Kąt między dwoma kierunkami 3D (0…π) = atan2(długość iloczynu wektorowego, iloczyn skalarny) — stabilne także dla małych kątów. */
export function angleBetweenVectors(u: ArrayLike<number>, v: ArrayLike<number>): number {
  const cx = u[1] * v[2] - u[2] * v[1];
  const cy = u[2] * v[0] - u[0] * v[2];
  const cz = u[0] * v[1] - u[1] * v[0];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (Math.hypot(...Array.from(u)) === 0 || Math.hypot(...Array.from(v)) === 0) return NaN;
  return Math.atan2(Math.hypot(cx, cy, cz), dot);
}

// ═════════════════════════════ średni kierunek i rozrzut ═════════════════════════════

/** ZŁA średnia kątów: suma / liczba, jak dla zwykłych liczb. Dla 350° i 10° daje 180°. Tylko do pokazania pułapki. */
export function naiveMeanAngle(angles: ArrayLike<number>): number {
  if (angles.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < angles.length; i++) s += angles[i];
  return s / angles.length;
}

export interface Resultant {
  /** Wymiar: 2 (kąty) albo 3 (wektory). */
  dim: number;
  /** Liczba kierunków (albo suma wag). */
  n: number;
  /** Suma strzałek (każda o długości 1, pomnożona przez wagę). */
  sum: number[];
  /** Długość sumy. */
  length: number;
  /** R̄ = długość sumy / n: 1 = wszystkie w tę samą stronę, 0 = znoszą się. */
  meanResultantLength: number;
  /** Średni kierunek jako strzałka długości 1 (NaN, gdy suma jest zerowa). */
  meanVector: number[];
  /** Średni kierunek jako kąt (tylko 2D), w (−π, π]. */
  meanAngle: number;
}

function toUnitVectors(directions: ArrayLike<Direction>, where: string): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < directions.length; i++) {
    const d = directions[i];
    if (typeof d === 'number') {
      out.push([Math.cos(d), Math.sin(d)]);
      continue;
    }
    const v = Array.from(d);
    const length = Math.hypot(...v);
    if (!(length > 0)) throw new Error(`${where}: kierunek o zerowej długości`);
    out.push(v.map((c) => c / length));
  }
  const dim = out.length ? out[0].length : 2;
  if (dim !== 2 && dim !== 3) throw new Error(`${where}: kierunki to kąty albo wektory 2D/3D`);
  if (out.some((v) => v.length !== dim)) throw new Error(`${where}: wszystkie kierunki muszą mieć ten sam wymiar`);
  return out;
}

/**
 * Wypadkowa kierunków:
 *   1. każdy kierunek zamieniamy na strzałkę długości 1 (kąt → [cos, sin]; wektor dzielimy przez jego długość),
 *   2. sumujemy strzałki (opcjonalnie z wagami, np. czasem patrzenia),
 *   3. R̄ = długość sumy / n (suma wag), średni kierunek = suma / długość sumy.
 */
export function resultant(directions: ArrayLike<Direction>, weights?: ArrayLike<number>): Resultant {
  const vectors = toUnitVectors(directions, 'resultant');
  if (weights && weights.length !== vectors.length) throw new Error('resultant: wagi i kierunki mają różne długości');
  const dim = vectors.length ? vectors[0].length : typeof directions[0] === 'number' || directions.length === 0 ? 2 : 3;
  const sum = new Array<number>(dim).fill(0);
  let n = 0;
  vectors.forEach((v, i) => {
    const w = weights ? weights[i] : 1;
    for (let d = 0; d < dim; d++) sum[d] += w * v[d];
    n += w;
  });
  const length = Math.hypot(...sum);
  const meanVector = length > 1e-12 * Math.max(1, n) ? sum.map((c) => c / length) : sum.map(() => NaN);
  return {
    dim, n, sum, length,
    meanResultantLength: n > 0 ? length / n : NaN,
    meanVector,
    meanAngle: dim === 2 && !Number.isNaN(meanVector[0]) ? Math.atan2(sum[1], sum[0]) : NaN,
  };
}

/** Średni kierunek kątów = kąt sumy strzałek [suma cos, suma sin], w (−π, π]. Pusta lista albo strzałki znoszące się → NaN. */
export function circularMean(angles: ArrayLike<number>): number {
  return resultant(angles).meanAngle;
}

/** R̄ = długość średniej strzałki (kąty albo wektory 3D). */
export function meanResultantLength(directions: ArrayLike<Direction>): number {
  return resultant(directions).meanResultantLength;
}

/** Wariancja kołowa = 1 − R̄ (0 = wszystkie tak samo, 1 = całkiem rozproszone). Jak scipy.stats.circvar. */
export function circularVariance(angles: ArrayLike<number>): number {
  return 1 - meanResultantLength(angles);
}

/**
 * Odchylenie kołowe = pierwiastek(−2 × ln R̄) (w radianach). Dla małego rozrzutu ≈ zwykłe odchylenie standardowe kątów;
 * gdy R̄ → 0, rośnie do nieskończoności. Jak scipy.stats.circstd.
 */
export function circularStd(angles: ArrayLike<number>): number {
  const R = meanResultantLength(angles);
  return Math.sqrt(-2 * Math.log(R));
}

/** Odchylenie kątowe = pierwiastek(2 × (1 − R̄)) — inna, ograniczona (≤ √2) miara rozrzutu. */
export function angularDeviation(angles: ArrayLike<number>): number {
  return Math.sqrt(2 * (1 - meanResultantLength(angles)));
}

/** Średni kierunek wektorów 3D (strzałka długości 1) i R̄. Jak scipy.stats.directional_stats(normalize=True). */
export function sphericalMean(vectors: readonly ArrayLike<number>[]): { meanVector: number[]; meanResultantLength: number } {
  const r = resultant(vectors);
  return { meanVector: r.meanVector, meanResultantLength: r.meanResultantLength };
}

/**
 * Skupienie κ rozkładu Fishera (von Misesa–Fishera w 3D), przybliżenie dla dużego κ:
 *   κ ≈ (n − 1) / (n − długość wypadkowej)   (Fisher, Lewis i Embleton 1987).
 * Im większe, tym ciaśniej kierunki trzymają się średniej; κ = 0 — całkiem losowo.
 */
export function sphericalConcentration(vectors: readonly ArrayLike<number>[]): number {
  const r = resultant(vectors);
  if (r.n < 2) return NaN;
  return (r.n - 1) / (r.n - r.length);
}

export interface DirectionInterval {
  meanAngle: number;
  /** Granice jako kąty w (−π, π]; dolna może być „większa" od górnej, gdy przedział przechodzi przez ±π. */
  lower: number;
  upper: number;
  /** Połowa szerokości przedziału (radiany); NaN, gdy próba jest zbyt rozproszona. */
  halfWidth: number;
  level: number;
}

/**
 * Przedział ufności średniego kierunku (przybliżenie dla dużych prób; Fisher 1993, wzór 4.21):
 *   m₂ = średnia z cos(2 × (kąt − średni kierunek)),
 *   δ = (1 − m₂) / (2 × R̄²)  — „rozrzut kołowy",
 *   błąd σ = pierwiastek(δ / n),  połowa szerokości = arcsin(z × σ)  (z = 1,96 dla 95%).
 * Gdy z × σ > 1 — dane zbyt rozproszone, by mówić o średnim kierunku: halfWidth = NaN.
 */
export function meanDirectionCI(angles: ArrayLike<number>, level = 0.95): DirectionInterval {
  const n = angles.length;
  const r = resultant(angles);
  const mean = r.meanAngle;
  if (n < 2 || Number.isNaN(mean)) return { meanAngle: mean, lower: NaN, upper: NaN, halfWidth: NaN, level };
  let m2 = 0;
  for (let i = 0; i < n; i++) m2 += Math.cos(2 * (angles[i] - mean)) / n;
  const Rbar = r.meanResultantLength;
  const delta = (1 - m2) / (2 * Rbar * Rbar);
  const sigma = Math.sqrt(delta / n);
  const zs = normalQuantile((1 + level) / 2) * sigma;
  const halfWidth = zs <= 1 ? Math.asin(zs) : NaN;
  return { meanAngle: mean, lower: wrapAngle(mean - halfWidth), upper: wrapAngle(mean + halfWidth), halfWidth, level };
}

/**
 * Diagram róży: koło dzielimy na `bins` równych wycinków, zaczynając od kąta `start` (domyślnie −π),
 * i liczymy kąty w każdym wycinku. Wycinek obejmuje swój początek, a koniec już nie.
 */
export function circularHistogram(angles: ArrayLike<number>, bins: number, start = -Math.PI): { edges: number[]; counts: number[] } {
  if (!Number.isInteger(bins) || bins < 1) throw new Error('circularHistogram: liczba wycinków musi być dodatnią liczbą całkowitą');
  const width = TWO_PI / bins;
  const counts = new Array<number>(bins).fill(0);
  for (let i = 0; i < angles.length; i++) {
    if (!Number.isFinite(angles[i])) continue;
    const k = Math.min(bins - 1, Math.floor(wrapAnglePositive(angles[i] - start) / width));
    counts[k]++;
  }
  const edges = Array.from({ length: bins + 1 }, (_, k) => start + k * width);
  return { edges, counts };
}

// ═════════════════════════════ testy ═════════════════════════════

/**
 * Test Watsona–Williamsa: czy dwie grupy kierunków mają ten sam średni kierunek?
 *   R₁, R₂ = długości wypadkowych w grupach, R = długość wypadkowej wszystkich razem, n = n₁ + n₂.
 *   Gdy średnie są zgodne, R ≈ R₁ + R₂ (strzałki grup dodają się wprost); różnica R₁ + R₂ − R mierzy rozbieżność.
 *   2D: F = K × (n − 2) × (R₁ + R₂ − R) / (n − R₁ − R₂), df = (1, n − 2),
 *       K = 1 + 3 / (8κ) — poprawka, κ szacowane z R̄ wspólnego dla grup ((R₁ + R₂) / n).
 *   3D: F = (n − 2) × (R₁ + R₂ − R) / (n − R₁ − R₂), df = (2, 2(n − 2))  (Mardia i Jupp 2000, 10.4.1).
 * Zakłada rozkład von Misesa (Fishera) o tym samym skupieniu w obu grupach i niezbyt mały rozrzut (R̄ > ~0,45).
 */
export function watsonWilliamsTest(a: ArrayLike<Direction>, b: ArrayLike<Direction>): TestResult {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) return emptyResult('watson-williams', 'Watsona–Williamsa', 'F', 'Każda grupa potrzebuje co najmniej 2 kierunków.');
  const ra = resultant(a);
  const rb = resultant(b);
  if (ra.dim !== rb.dim) throw new Error('watsonWilliamsTest: obie grupy muszą mieć ten sam wymiar');
  const all = resultant([...toUnitVectors(a, 'watsonWilliamsTest'), ...toUnitVectors(b, 'watsonWilliamsTest')]);
  const n = n1 + n2;
  const R1 = ra.length;
  const R2 = rb.length;
  const R = all.length;
  const pooledRbar = (R1 + R2) / n;
  const warnings: string[] = [];
  if (pooledRbar < 0.45) warnings.push('Kierunki bardzo rozproszone (R̄ < 0,45) — przybliżenie F słabe; użyj directionPermutationTest.');
  let F: number;
  let df1: number;
  let df2: number;
  let kappa = NaN;
  let correction = 1;
  if (ra.dim === 2) {
    kappa = vonMisesKappaFromR(pooledRbar);
    correction = 1 + 3 / (8 * kappa);
    F = (correction * (n - 2) * (R1 + R2 - R)) / (n - R1 - R2);
    df1 = 1;
    df2 = n - 2;
  } else {
    F = ((n - 2) * (R1 + R2 - R)) / (n - R1 - R2);
    df1 = 2;
    df2 = 2 * (n - 2);
  }
  const between = ra.dim === 2 ? Math.abs(angularDifference(rb.meanAngle, ra.meanAngle)) : angleBetweenVectors(ra.meanVector, rb.meanVector);
  return makeResult({
    test: 'watson-williams', name: 'Watsona–Williamsa', statistic: F, statisticName: 'F', df: df1, df2, pValue: fSf(F, df1, df2), method: 'asymptotic',
    estimate: between,
    effects: [{ key: 'angleBetweenMeans', name: 'kąt między średnimi kierunkami (rad)', value: between }],
    warnings,
    steps: [
      step('R1', 'długość wypadkowej grupy 1', R1), step('R2', 'długość wypadkowej grupy 2', R2), step('R', 'długość wypadkowej razem', R),
      step('gap', 'R₁ + R₂ − R', R1 + R2 - R, 'ile „gubimy", sklejając grupy'),
      ...(ra.dim === 2 ? [step('kappa', 'skupienie κ', kappa, 'z R̄ = (R₁ + R₂) / n'), step('K', 'poprawka K', correction, '1 + 3 / (8κ)')] : []),
      step('F', 'F', F, ra.dim === 2 ? 'K × (n − 2) × (R₁ + R₂ − R) / (n − R₁ − R₂)' : '(n − 2) × (R₁ + R₂ − R) / (n − R₁ − R₂)'),
    ],
    details: { meanA: ra.dim === 2 ? ra.meanAngle : ra.meanVector, meanB: rb.dim === 2 ? rb.meanAngle : rb.meanVector },
  });
}

export interface DirectionPermutationOptions {
  rng: Rng;
  /** Liczba tasowań (domyślnie 2000). */
  permutations?: number;
}

/**
 * Test permutacyjny dla dwóch średnich kierunków:
 *   miara = R₁ + R₂ − R (ile długości wypadkowej „gubimy" po sklejeniu grup; 0, gdy średnie są identyczne),
 *   tasujemy przynależność kierunków do grup (liczebności zostają), liczymy miarę ponownie,
 *   p = (tasowania z miarą ≥ zaobserwowanej + 1) / (tasowania + 1).
 * Bez założeń o kształcie rozkładu i skupieniu — ale kierunki muszą być niezależne (jeden na sesję, nie na klatkę!).
 */
export function directionPermutationTest(a: ArrayLike<Direction>, b: ArrayLike<Direction>, options: DirectionPermutationOptions): TestResult {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 1 || n2 < 1) return emptyResult('direction-permutation', 'permutacyjny dla kierunków', 'R₁ + R₂ − R', 'Każda grupa potrzebuje co najmniej 1 kierunku.', 'greater');
  const vectors = [...toUnitVectors(a, 'directionPermutationTest'), ...toUnitVectors(b, 'directionPermutationTest')];
  const dim = vectors[0].length;
  const n = vectors.length;
  const total = new Array<number>(dim).fill(0);
  for (const v of vectors) for (let d = 0; d < dim; d++) total[d] += v[d];
  const R = Math.hypot(...total);
  // miara dla danego podziału: wystarczy suma strzałek grupy 1 (grupa 2 = całość − grupa 1)
  const gapFor = (order: Int32Array): number => {
    const s1 = new Array<number>(dim).fill(0);
    for (let k = 0; k < n1; k++) for (let d = 0; d < dim; d++) s1[d] += vectors[order[k]][d];
    const s2 = total.map((t, d) => t - s1[d]);
    return Math.hypot(...s1) + Math.hypot(...s2) - R;
  };
  const order = Int32Array.from({ length: n }, (_, i) => i);
  const observed = gapFor(order);
  const permutations = options.permutations ?? 2000;
  let extreme = 0;
  const tolerance = 1e-12 * n;
  for (let p = 0; p < permutations; p++) {
    for (let i = n - 1; i > 0; i--) {
      const j = options.rng.int(0, i);
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    if (gapFor(order) >= observed - tolerance) extreme++;
  }
  return makeResult({
    test: 'direction-permutation', name: 'permutacyjny dla kierunków', statistic: observed, statisticName: 'R₁ + R₂ − R',
    pValue: (extreme + 1) / (permutations + 1), alternative: 'greater', method: 'monte-carlo',
    steps: [step('gap', 'R₁ + R₂ − R', observed), step('extreme', 'tasowania co najmniej tak skrajne', extreme), step('permutations', 'tasowania', permutations)],
  });
}

// ═════════════════════════════ funkcje Bessela (pomocnicze) ═════════════════════════════

/**
 * I₀(x) × e^(−x) — zmodyfikowana funkcja Bessela pierwszego rodzaju rzędu 0, przeskalowana, żeby nie przepełnić liczb.
 *   x ≤ 50: szereg  I₀(x) = suma po k od 0 (x² / 4)^k / (k!)²  (każdy wyraz = poprzedni × (x/2)² / k²), liczony od razu z e^(−x),
 *   x > 50: rozwinięcie asymptotyczne  I₀(x) e^(−x) ≈ 1 / pierwiastek(2πx) × (1 + 1/(8x) + 9/(2(8x)²) + …).
 * Jak scipy.special.i0e. Działa dla x ≥ 0 (dla x < 0 funkcja jest parzysta: I₀(−x) = I₀(x), ale skalowanie e^(−|x|)).
 */
export function besselI0Scaled(x: number): number {
  const ax = Math.abs(x);
  if (Number.isNaN(ax)) return NaN;
  if (ax <= 50) {
    let term = Math.exp(-ax);
    let sum = term;
    const quarterSquare = (ax * ax) / 4;
    for (let k = 1; k < 500; k++) {
      term *= quarterSquare / (k * k);
      sum += term;
      if (term < 1e-17 * sum) break;
    }
    return sum;
  }
  // a_k = a_(k−1) × (2k − 1)² / (8 k x)
  let term = 1;
  let sum = 1;
  for (let k = 1; k < 60; k++) {
    term *= ((2 * k - 1) * (2 * k - 1)) / (8 * k * ax);
    sum += term;
    if (term < 1e-17 * sum) break;
  }
  return sum / Math.sqrt(TWO_PI * ax);
}

/**
 * Ilorazy I_j(x) / I₀(x) dla j = 0…count (metoda Millera: rekurencja wstecz od dużego rzędu,
 *   I_(j−1) = I_(j+1) + (2j / x) × I_j, a na końcu dzielimy wszystko przez I₀). Bez przepełnień dla dowolnego x > 0.
 */
function besselRatios(x: number, count: number): Float64Array {
  const out = new Float64Array(count + 1);
  out[0] = 1;
  if (x === 0) return out;
  const start = Math.ceil(count + 30 + 12 * Math.sqrt(x));
  // values[j] ∝ I_j(x); zaczynamy od „I_(start+1) = 0, I_start = bardzo mało" — błąd startu zanika przy schodzeniu w dół
  const values = new Float64Array(start + 2);
  values[start] = 1e-300;
  for (let j = start; j >= 1; j--) {
    values[j - 1] = values[j + 1] + ((2 * j) / x) * values[j];
    if (values[j - 1] > 1e250) {
      // przeskalowanie wszystkich dotąd policzonych: ilorazy się nie zmieniają
      for (let k = j - 1; k <= start; k++) values[k] /= 1e250;
    }
  }
  for (let j = 1; j <= count; j++) out[j] = values[j] / values[0];
  return out;
}

/** A(x) = I₁(x) / I₀(x) — oczekiwana długość średniej strzałki R̄ dla rozkładu von Misesa o skupieniu x. */
export function besselRatio(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x < 0) return -besselRatio(-x);
  if (x === Infinity) return 1;
  return besselRatios(x, 1)[1];
}

// ═════════════════════════════ rozkład von Misesa ═════════════════════════════

function checkKappa(kappa: number, where: string): void {
  if (!(kappa >= 0) || kappa === Infinity) throw new Error(`${where}: skupienie κ musi być nieujemną skończoną liczbą`);
}

/**
 * Gęstość rozkładu von Misesa:  e^(κ × cos(kąt − μ)) / (2π × I₀(κ)).
 * κ = 0 → jednostajny na okręgu (1 / 2π); duże κ → wąski dzwon o odchyleniu ≈ 1 / pierwiastek(κ).
 * Liczone jako e^(κ × (cos − 1)) / (2π × I₀(κ)e^(−κ)), żeby nie przepełnić liczb przy dużym κ.
 */
export function vonMisesPdf(theta: number, mu: number, kappa: number): number {
  checkKappa(kappa, 'vonMisesPdf');
  return Math.exp(kappa * (Math.cos(theta - mu) - 1)) / (TWO_PI * besselI0Scaled(kappa));
}

/**
 * Dystrybuanta: pole pod gęstością od μ − π do theta (kąty spoza [μ − π, μ + π] najpierw sprowadzamy do tego przedziału).
 * Szereg Fouriera gęstości scałkowany wyraz po wyrazie (x = theta − μ w [−π, π]):
 *   F = (x + π) / (2π) + (1 / π) × suma po j ≥ 1 (I_j(κ) / I₀(κ)) × sin(j x) / j.
 */
export function vonMisesCdf(theta: number, mu: number, kappa: number): number {
  checkKappa(kappa, 'vonMisesCdf');
  if (!Number.isFinite(theta)) return NaN;
  let x = theta - mu;
  if (x < -Math.PI || x > Math.PI) x = wrapAngle(x);
  if (x === Math.PI) return 1;
  if (kappa === 0) return (x + Math.PI) / TWO_PI;
  const terms = Math.ceil(20 + 10 * Math.sqrt(kappa) + 0.1 * kappa);
  const ratios = besselRatios(kappa, terms);
  let series = 0;
  for (let j = 1; j <= terms; j++) {
    const t = (ratios[j] * Math.sin(j * x)) / j;
    series += t;
    if (ratios[j] < 1e-18) break;
  }
  const F = (x + Math.PI) / TWO_PI + series / Math.PI;
  return Math.min(1, Math.max(0, F));
}

/**
 * Jeden kąt z rozkładu von Misesa (algorytm Besta i Fishera 1979, metoda odrzucania; zwykle 1–2 próby):
 *   τ = 1 + pierwiastek(1 + 4κ²),  ρ = (τ − pierwiastek(2τ)) / (2κ),  r = (1 + ρ²) / (2ρ),
 *   powtarzaj: u₁, u₂, u₃ losowe; z = cos(π u₁), f = (1 + r z) / (r + z), c = κ (r − f);
 *     przyjmij, gdy c(2 − c) − u₂ > 0 albo ln(c / u₂) + 1 − c ≥ 0;
 *   kąt = μ ± arccos(f) (znak z u₃), sprowadzony do (−π, π].
 * κ = 0: kąt jednostajny. Bardzo duże κ (> 1e6): rozkład normalny o odchyleniu 1 / pierwiastek(κ).
 */
export function vonMisesSample(mu: number, kappa: number, rng: Rng): number {
  checkKappa(kappa, 'vonMisesSample');
  if (kappa === 0) return wrapAngle(mu + Math.PI * (2 * rng.float() - 1));
  if (kappa > 1e6) {
    // Box–Muller
    const u1 = 1 - rng.float();
    const u2 = rng.float();
    return wrapAngle(mu + (Math.sqrt(-2 * Math.log(u1)) * Math.cos(TWO_PI * u2)) / Math.sqrt(kappa));
  }
  const tau = 1 + Math.sqrt(1 + 4 * kappa * kappa);
  const rho = (tau - Math.sqrt(2 * tau)) / (2 * kappa);
  const r = (1 + rho * rho) / (2 * rho);
  for (;;) {
    const u1 = rng.float();
    const u2 = 1 - rng.float(); // (0, 1] — bez dzielenia przez zero w logarytmie
    const z = Math.cos(Math.PI * u1);
    const f = (1 + r * z) / (r + z);
    const c = kappa * (r - f);
    if (c * (2 - c) - u2 > 0 || Math.log(c / u2) + 1 - c >= 0) {
      const sign = rng.float() < 0.5 ? -1 : 1;
      return wrapAngle(mu + sign * Math.acos(Math.max(-1, Math.min(1, f))));
    }
  }
}

/** n kątów z rozkładu von Misesa. */
export function vonMisesSamples(n: number, mu: number, kappa: number, rng: Rng): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = vonMisesSample(mu, kappa, rng);
  return out;
}

/**
 * Skupienie κ, przy którym oczekiwane R̄ równa się zaobserwowanemu: rozwiązujemy A(κ) = R̄ (A = I₁ / I₀)
 * metodą połowienia na skali logarytmicznej — to estymator największej wiarygodności (jak scipy.stats.vonmises.fit).
 * R̄ = 0 → κ = 0;  R̄ = 1 → κ = ∞.
 */
export function vonMisesKappaFromR(Rbar: number): number {
  if (!(Rbar >= 0 && Rbar <= 1)) return NaN;
  if (Rbar === 0) return 0;
  if (Rbar === 1) return Infinity;
  let lo = 0;
  let hi = 1;
  while (besselRatio(hi) < Rbar) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (besselRatio(mid) < Rbar) lo = mid;
    else hi = mid;
    if (hi - lo <= 1e-14 * hi) break;
  }
  return (lo + hi) / 2;
}

/** Dopasowanie rozkładu von Misesa do kątów: μ = średni kierunek, κ = vonMisesKappaFromR(R̄) (największa wiarygodność, bez poprawki na małą próbę). */
export function vonMisesFit(angles: ArrayLike<number>): { mu: number; kappa: number; meanResultantLength: number } {
  const r = resultant(angles);
  return { mu: r.meanAngle, kappa: vonMisesKappaFromR(r.meanResultantLength), meanResultantLength: r.meanResultantLength };
}
