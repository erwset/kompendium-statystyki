/**
 * Lekcja 8.E2 „Test Kołmogorowa–Smirnowa (1 próba)” — stałe i czyste obliczenia (bez tekstów).
 * Dane: 20 odstępów między zrzutami w Arenie (stałe ze specyfikacji); specyfikacja: rozkład wykładniczy ze średnią 30 s.
 * Generator odstępów (wykładniczy / jednostajny 10–50 s / mieszanka, z zaokrąglaniem) jest lokalny — w src/world go nie ma.
 */
import type { Env } from '../../engine/types';
import { mean } from '../../stats/describe';
import { kolmogorovExactCdf, ksOneSample, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

/** Odstępy między zrzutami z logu meczu (s), rosnąco. */
export const GAPS: readonly number[] = [12, 13, 16, 17, 19, 21, 22, 24, 26, 27, 29, 31, 33, 34, 36, 38, 41, 43, 46, 49];
export const N = GAPS.length;
/** Średni odstęp w specyfikacji (s). */
export const SPEC_MEAN = 30;
/** Mechanizm „regularny”: odstęp jednostajnie z przedziału (s) — ta sama średnia 30 s. */
export const UNIF: readonly [number, number] = [10, 50];
export const ALPHA = 0.05;
/** Stała przybliżenia granicy 5%: 1,36 / pierwiastek z n. */
export const APPROX_C = 1.36;
/** Mecze w odpowiedniku symulacyjnym (krok 4). */
export const RESAMPLES = 10_000;
/** Oś rozkładu D (pas dolny). */
export const NULL_DOMAIN: [number, number] = [0, 0.5];
/** Zadanie stałe 3: odstępy w meczu, mecze, zaokrąglenia. */
export const ROUND_N = 200;
export const ROUND_WORLDS = 2_000;
export const ROUND_VALUES = [0, 1, 2, 5, 10];
export const ROUND_THRESHOLD = 0.2;
/** Strumienie losowania. */
export const STREAM_SANDBOX = 3;
export const STREAM_SANDBOX_WORLDS = 4;
export const STREAM_TRAP1 = 5;
export const STREAM_TRAP2 = 6;
export const STREAM_ROUND = 7;
export const STREAM_WORLDS = 8;

export interface Data {
  gaps: number[];
}
export const lessonData = (): Data => ({ gaps: [...GAPS] });

/** Szansa odstępu ≤ x w rozkładzie wykładniczym o średniej m: 1 − e^(−x / m). */
export const expCdf = (m: number) => (x: number): number => (x <= 0 ? 0 : 1 - Math.exp(-x / m));

export const ksTest = (d: Data): TestResult => ksOneSample(d.gaps, expCdf(SPEC_MEAN), { method: 'exact' });

// ───────────────────────────── schodki kontra krzywa ─────────────────────────────

export interface Scan {
  xs: number[];
  /** Krzywa w punktach danych. */
  F: number[];
  /** Odstęp pod krzywą: F(x_i) − (i − 1) / n (schodek tuż przed skokiem). */
  below: number[];
  /** Odstęp nad krzywą: i / n − F(x_i) (schodek tuż po skoku). */
  above: number[];
  d: number;
  dPlus: number;
  dMinus: number;
  /** Indeks i strona największego odstępu (pierwszy przy remisie). */
  at: number;
  side: 'pod' | 'nad';
  /** Indeksy największego odstępu pod krzywą i nad krzywą. */
  atMinus: number;
  atPlus: number;
}

export function scan(values: ArrayLike<number>, m: number = SPEC_MEAN): Scan {
  const xs = Array.from(values).sort((a, b) => a - b);
  const n = xs.length;
  const cdf = expCdf(m);
  const F = xs.map(cdf);
  const below = F.map((f, i) => f - i / n);
  const above = F.map((f, i) => (i + 1) / n - f);
  let dMinus = -Infinity;
  let dPlus = -Infinity;
  let iMinus = 0;
  let iPlus = 0;
  for (let i = 0; i < n; i++) {
    if (below[i] > dMinus + 1e-12) { dMinus = below[i]; iMinus = i; }
    if (above[i] > dPlus + 1e-12) { dPlus = above[i]; iPlus = i; }
  }
  dMinus = Math.max(0, dMinus);
  dPlus = Math.max(0, dPlus);
  const side = dMinus >= dPlus ? 'pod' : 'nad';
  return { xs, F, below, above, d: Math.max(dMinus, dPlus), dPlus, dMinus, at: side === 'pod' ? iMinus : iPlus, side, atMinus: iMinus, atPlus: iPlus };
}

/** D na posortowanej tablicy (szybko, do symulacji). */
export function dSorted(xs: Float64Array, m: number): number {
  const n = xs.length;
  let d = 0;
  for (let i = 0; i < n; i++) {
    const f = xs[i] <= 0 ? 0 : 1 - Math.exp(-xs[i] / m);
    const a = (i + 1) / n - f;
    const b = f - i / n;
    if (a > d) d = a;
    if (b > d) d = b;
  }
  return d;
}

// ───────────────────────────── rozkład D w świecie zgodnym ze specyfikacją ─────────────────────────────

function bisect(fn: (d: number) => number, target: number): number {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (fn(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Szansa, że D (rozkład graniczny Kołmogorowa) przekroczy t / pierwiastek z n — szereg 2 × suma (−1)^(k−1) e^(−2k²t²). */
export function kolmogorovAsymptoticSf(t: number): number {
  if (t <= 0) return 1;
  let s = 0;
  for (let k = 1; k <= 100; k++) {
    const term = Math.exp(-2 * k * k * t * t);
    s += (k % 2 === 1 ? 1 : -1) * term;
    if (term < 1e-16) break;
  }
  return Math.min(1, Math.max(0, 2 * s));
}

/** Stała granicy 5% w rozkładzie granicznym (ok. 1,358). */
export const KOLMOGOROV_95 = bisect((t) => 1 - kolmogorovAsymptoticSf(t * 2), 0.95) * 2;

const CRIT = new Map<number, { d: number; exact: boolean }>();
/** Granica 5% dla n wartości: dokładnie dla n ≤ 200, dalej z rozkładu granicznego. */
export function critical(n: number): { d: number; exact: boolean } {
  let c = CRIT.get(n);
  if (!c) {
    c = n <= 200 ? { d: bisect((d) => kolmogorovExactCdf(n, d), 1 - ALPHA), exact: true } : { d: KOLMOGOROV_95 / Math.sqrt(n), exact: false };
    CRIT.set(n, c);
  }
  return c;
}

/** Mediana D dla n wartości (dokładnie, bez losowania). */
export const medianD = (n: number): number => bisect((d) => kolmogorovExactCdf(n, d), 0.5);

/** Gęstość D dla n = 20 z różnic dokładnej dystrybuanty na siatce (liczona raz). */
const GRID_STEP = 0.0025;
const PDF_GRID: number[] = (() => {
  const k = Math.round((NULL_DOMAIN[1] - NULL_DOMAIN[0]) / GRID_STEP);
  const cdf = Array.from({ length: k + 1 }, (_, i) => kolmogorovExactCdf(N, NULL_DOMAIN[0] + i * GRID_STEP));
  return Array.from({ length: k }, (_, i) => (cdf[i + 1] - cdf[i]) / GRID_STEP);
})();
export function nullPdf(d: number): number {
  const pos = (d - NULL_DOMAIN[0]) / GRID_STEP - 0.5;
  if (pos <= 0) return PDF_GRID[0];
  if (pos >= PDF_GRID.length - 1) return PDF_GRID[PDF_GRID.length - 1];
  const i = Math.floor(pos);
  return PDF_GRID[i] + (PDF_GRID[i + 1] - PDF_GRID[i]) * (pos - i);
}

// ───────────────────────────── generator odstępów ─────────────────────────────

export type Mechanism = 'wykladniczy' | 'jednostajny' | 'mieszanka';

/** Jeden odstęp z liczby jednostajnej u ∈ [0, 1) (i drugiej v do wyboru składnika mieszanki). */
export function gapFrom(u: number, mech: Mechanism, v = 0): number {
  const exp = -SPEC_MEAN * Math.log(1 - u);
  const unif = UNIF[0] + (UNIF[1] - UNIF[0]) * u;
  if (mech === 'wykladniczy') return exp;
  if (mech === 'jednostajny') return unif;
  return v < 0.5 ? exp : unif;
}

export const roundTo = (x: number, r: number): number => (r > 0 ? Math.round(x / r) * r : x);

export function drawGaps(rng: Rng, n: number, mech: Mechanism, round = 0): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const u = rng.float();
    const v = rng.float();
    out.push(roundTo(gapFrom(u, mech, v), round));
  }
  return out;
}

/** Jeden mecz zgodny ze specyfikacją: D z n odstępów (bufor podany z zewnątrz). */
export function drawNullD(rng: Rng, buf: Float64Array, fit = false): number {
  for (let i = 0; i < buf.length; i++) buf[i] = -SPEC_MEAN * Math.log(1 - rng.float());
  buf.sort();
  return dSorted(buf, fit ? mean(buf) : SPEC_MEAN);
}

/** Zadanie stałe 3: odsetek alarmów przy każdym zaokrągleniu, na tych samych meczach. */
export function roundingRates(env: Env): number[] {
  const rng = env.rng(STREAM_ROUND);
  const crit = critical(ROUND_N).d;
  const raw = new Float64Array(ROUND_N);
  const buf = new Float64Array(ROUND_N);
  const hits = ROUND_VALUES.map(() => 0);
  for (let w = 0; w < ROUND_WORLDS; w++) {
    for (let i = 0; i < ROUND_N; i++) raw[i] = -SPEC_MEAN * Math.log(1 - rng.float());
    ROUND_VALUES.forEach((r, k) => {
      for (let i = 0; i < ROUND_N; i++) buf[i] = roundTo(raw[i], r);
      buf.sort();
      if (dSorted(buf, SPEC_MEAN) >= crit - 1e-12) hits[k]++;
    });
  }
  return hits.map((h) => h / ROUND_WORLDS);
}

// ───────────────────────────── pułapka 1: mecz pokazu ─────────────────────────────

/** Średnie meczu pokazu mają leżeć w SPEC_MEAN ± TRAP1_MEAN_TOL s przy obu mechanizmach. */
export const TRAP1_MEAN_TOL = 3;
/** Ziarno pokazu pułapki 1 (stałe — mecz pokazu nie zależy od pola „Ziarno”). */
export const TRAP1_SEED = 1;
/**
 * Liczby losowe meczu pokazu pułapki 1: pierwszy zestaw ze stałego strumienia, w którym średnia odstępów
 * wykładniczych i jednostajnych (z tych samych liczb) leży w 30 ± 3 s. Dzięki temu jeden mecz pokazu nie alarmuje
 * w teście średniej przy danych zgodnych ze specyfikacją (wybór deterministyczny, nie zależy od ziarna).
 */
export function trap1Uniforms(rng: Rng, n: number, tries = 1000): number[] {
  let u: number[] = [];
  for (let k = 0; k < tries; k++) {
    u = Array.from({ length: n }, () => rng.float());
    const ok = (['wykladniczy', 'jednostajny'] as const).every((m) => Math.abs(mean(u.map((x) => gapFrom(x, m))) - SPEC_MEAN) <= TRAP1_MEAN_TOL);
    if (ok) return u;
  }
  return u;
}
