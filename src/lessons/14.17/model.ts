/**
 * Lekcja 14.17 — model: nagranie klatek z Tunelu (ciało + przycięcia), dopasowanie ogona, szanse przekroczenia,
 * poziomy „raz na N klatek", bootstrap i maksima z bloków. Bez tekstów (teksty są w scene.ts i lesson.ts).
 *
 * Nagranie nie trzyma 50 000 liczb. Klatki poniżej CUT ms (prawie samo ciało) są policzone w koszykach po 0,5 ms,
 * a klatki od CUT ms w górę (ogon ciała i przycięcia) leżą w tablicy z numerem pozycji w nagraniu.
 * To ten sam rozkład, jaki dałoby losowanie każdej klatki z osobna, ale kosztuje setki liczb zamiast milionów.
 */
import { percentileSorted } from '../../stats/describe';
import { logNormalDist, normalSf, openUniform, sampleBinomial } from '../../stats/dist';
import { fitGev, fitGpd, gevDistribution, gevReturnLevel, gpdDistribution, meanExcess } from '../../stats/extremes';
import type { Rng } from '../../stats/rng';

// ───────────────────────────── świat ─────────────────────────────

export const N_FRAMES = 50_000, FPS = 60;
/** Ciało: czas klatki logarytmiczno-normalny, mediana 16,4 ms (średnia ok. 16,7 ms), rozrzut logarytmu 0,2. */
export const BODY_MEDIAN_MS = 16.4, BODY_SIGMA = 0.2;
export const BODY = logNormalDist(Math.log(BODY_MEDIAN_MS), BODY_SIGMA);
/** Przycięcia: odsetek klatek, dolna granica i prawdziwy rozkład nadwyżek (uogólniony Pareto). */
export const TAIL_RATE = 0.005, STUTTER_FLOOR = 50, XI_TRUE = 0.2, SIGMA_TRUE = 15;
/** Próg w krokach, pytanie wydawcy, wymaganie (na milion klatek). */
export const THRESHOLD = 50, THRESHOLD_HIGH = 80, ASK_MS = 200, REQUIRED = 30, PER = 1_000_000;
/** Od tylu ms klatki leżą w tablicy; to najniższy dozwolony próg. */
export const CUT = 30, LOW_STEP = 0.5, HIST_MAX = 250, HIST_STEP = 5;
export const MIN_EXC = 20, MIN_BLOCKS = 8;
export const BLOCK = 1000, LEVELS = [10_000, 100_000, 1_000_000] as const;
export const GRID_EXCESS = [30, 40, 50, 60, 70, 80, 90, 100] as const;
export const STREAM_REC = 1, STREAM_BLOCKS = 2, STREAM_BOOT = 3, STREAM_REPS = 4, STREAM_BIG = 5;
/** Przedział z bootstrapu dla jednego nagrania z prawdziwymi ξ i σ (kotwica ze specyfikacji, symulacja 500 nagrań) — tylko do raportu w zadaniu „znajdź błąd”. */
export const REPORT_INTERVAL = [2, 51] as const;
export const DEFAULT_SEED_X = 513;

export const STEP_ORDER = ['brak', 'nadwyzki', 'prog', 'gpd', 'dzwon', 'poziom', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const r1 = (x: number): number => Math.round(x * 10) / 10;
/** Cztery cyfry znaczące — tyle pokazują składniki wzoru na poziom zwrotu. */
export const sig4 = (x: number): number => Number(x.toPrecision(4));

// ───────────────────────────── nagranie ─────────────────────────────

export interface Recording {
  n: number;
  /** Koszyki po LOW_STEP ms od 0 do CUT (klatki poniżej CUT). */
  low: number[];
  /** Klatki od CUT ms w górę, rosnąco, z dokładnością 0,1 ms. */
  high: number[];
  /** Numer pozycji w nagraniu (0…n − 1) każdej klatki z `high`. */
  pos: number[];
}

const LOW_BINS = Math.round(CUT / LOW_STEP);
const CUT_CDF = BODY.cdf(CUT), CUT_SF = BODY.sf(CUT);
const LOW_P: number[] = Array.from({ length: LOW_BINS }, (_, k) => (BODY.cdf((k + 1) * LOW_STEP) - (k === 0 ? 0 : BODY.cdf(k * LOW_STEP))) / CUT_CDF);

/** Nagranie n klatek: przycięcia to STUTTER_FLOOR + nadwyżka z uogólnionego Pareto (xi, sigma). */
export function generate(n: number, rng: Rng, xi: number, sigma: number): Recording {
  const stutters = sampleBinomial(rng, n, TAIL_RATE);
  const bodyN = n - stutters;
  const bodyHigh = sampleBinomial(rng, bodyN, CUT_SF);
  const tail = gpdDistribution(sigma, xi, STUTTER_FLOOR);
  const values: number[] = [];
  for (let i = 0; i < stutters; i++) values.push(r1(tail.sample(rng)));
  for (let i = 0; i < bodyHigh; i++) values.push(r1(Math.max(CUT, BODY.quantileUpper(CUT_SF * openUniform(rng)))));
  const order = values.map((v, i) => ({ v, p: rng.int(0, n - 1), i })).sort((a, b) => a.v - b.v || a.i - b.i);
  // klatki poniżej CUT: koszyki po kolei, każdy z częścią tego, co zostało
  const low: number[] = [];
  let left = bodyN - bodyHigh, mass = 1;
  for (let k = 0; k < LOW_BINS; k++) {
    const c = k === LOW_BINS - 1 ? left : sampleBinomial(rng, left, Math.min(1, LOW_P[k] / mass));
    low.push(c);
    left -= c;
    mass -= LOW_P[k];
  }
  return { n, low, high: order.map((o) => o.v), pos: order.map((o) => o.p) };
}

/** Ile klatek ma czas ściśle większy niż x ms (x ≥ CUT). */
export function countAbove(rec: Recording, x: number): number {
  let c = 0;
  for (let i = rec.high.length - 1; i >= 0 && rec.high[i] > x; i--) c++;
  return c;
}
export const longest = (rec: Recording): number => rec.high[rec.high.length - 1];

/** Średnia i odchylenie standardowe (przez liczbę klatek) wszystkich klatek — to, co dostaje dzwon. */
export function bellOf(rec: Recording): { mean: number; sd: number } {
  let s = 0, q = 0;
  rec.low.forEach((c, k) => { const m = (k + 0.5) * LOW_STEP; s += c * m; q += c * m * m; });
  for (const v of rec.high) { s += v; q += v * v; }
  const mean = s / rec.n;
  return { mean, sd: Math.sqrt(Math.max(0, q / rec.n - mean * mean)) };
}
export const bellPerMillion = (b: { mean: number; sd: number }, x: number): number => PER * normalSf(x, b.mean, b.sd);

/** Koszyki histogramu po HIST_STEP ms od 0 do HIST_MAX; klatki dalej: `beyond`. */
export function histogram(rec: Recording): { counts: number[]; beyond: number } {
  const bins = HIST_MAX / HIST_STEP, counts = new Array<number>(bins).fill(0);
  rec.low.forEach((c, k) => { counts[Math.floor((k * LOW_STEP) / HIST_STEP)] += c; });
  let beyond = 0;
  for (const v of rec.high) {
    const b = Math.floor(v / HIST_STEP);
    if (b < bins) counts[b]++; else beyond++;
  }
  return { counts, beyond };
}

/** Punkty wykresu „szansa przekroczenia": dla klatki od `from` ms: (czas, odsetek klatek nie krótszych). */
export function empiricalPoints(rec: Recording, from: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const h = rec.high.length;
  for (let i = 0; i < h; i++) if (rec.high[i] >= from) pts.push([rec.high[i], (h - i) / rec.n]);
  return pts;
}
/** Dolna część krzywej: odsetek klatek dłuższych niż x dla x co LOW_STEP do CUT. */
export function lowSurvival(rec: Recording): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let below = 0;
  rec.low.forEach((c, k) => { below += c; out.push([(k + 1) * LOW_STEP, (rec.n - below) / rec.n]); });
  return out;
}

// ───────────────────────────── ogon ─────────────────────────────

export interface TailFit {
  threshold: number;
  /** Kształt ξ (3 miejsca) i skala σ w ms (2 miejsca) — liczby, z których liczymy dalej. */
  xi: number;
  sigma: number;
  count: number;
  /** Udział klatek ponad próg = liczba przekroczeń / liczba klatek. */
  rate: number;
  n: number;
  /** Kowariancja oszacowań skali i kształtu: [σσ, σξ, ξξ] (NaN, gdy nie da się policzyć). */
  cov: [number, number, number];
}

export function fitTail(rec: Recording, threshold: number): TailFit | null {
  if (countAbove(rec, threshold) < MIN_EXC) return null;
  try {
    const f = fitGpd(rec.high, threshold);
    return { threshold, xi: round(f.shape, 3), sigma: round(f.scale, 2), count: f.count, rate: f.count / rec.n, n: rec.n, cov: [f.covariance[0][0], f.covariance[0][1], f.covariance[1][1]] };
  } catch {
    return null;
  }
}

/** Ile razy rzadziej niż próg zdarza się klatka dłuższa niż x: (1 + ξ × (x − próg) / σ)^(1 / ξ); Infinity poza końcem ogona. */
export function oddsOf(f: Pick<TailFit, 'threshold' | 'xi' | 'sigma'>, x: number): number {
  const z = (x - f.threshold) / f.sigma;
  if (Math.abs(f.xi) < 1e-9) return Math.exp(z);
  const base = 1 + f.xi * z;
  return base <= 0 ? Infinity : Math.pow(base, 1 / f.xi);
}
export interface OddsPieces { base: number; power: number; odds: number; exp: boolean }
/**
 * Składniki „ile razy rzadziej": podstawa = 1 + ξ × (x − próg) / σ (trzy miejsca), wykładnik = 1 / ξ (trzy miejsca), wynik = podstawa^wykładnik
 * (dwa miejsca) — dalszy rachunek idzie z pokazanych liczb. Dla ξ = 0 (ogon wykładniczy): podstawa = (x − próg) / σ jako wykładnik e, exp = true.
 * Wynik Infinity, gdy x leży za końcem ogona (ξ < 0).
 */
export function oddsPieces(f: Pick<TailFit, 'threshold' | 'xi' | 'sigma'>, x: number): OddsPieces {
  const z = (x - f.threshold) / f.sigma;
  if (f.xi === 0) { const zz = round(z, 3); return { base: zz, power: 0, odds: round(Math.exp(zz), 2), exp: true }; }
  const base = round(1 + f.xi * z, 3), power = round(1 / f.xi, 3);
  return { base, power, odds: base <= 0 ? Infinity : round(Math.pow(base, power), 2), exp: false };
}
export const oddsShown = (f: Pick<TailFit, 'threshold' | 'xi' | 'sigma'>, x: number): number => oddsPieces(f, x).odds;

/** Klatek ponad x na milion klatek, z modelu ogona: przekroczenia progu na milion / ile razy rzadziej. */
export function perMillion(f: TailFit, x: number): number {
  const o = oddsShown(f, x);
  return Number.isFinite(o) ? (f.rate * PER) / o : 0;
}
/** Prawda świata: ta sama wielkość z prawdziwych ξ i σ (dla x ≥ STUTTER_FLOOR; ciało dokłada znikomo). */
export function truePerMillion(xi: number, sigma: number, x: number): number {
  return PER * TAIL_RATE / oddsOf({ threshold: STUTTER_FLOOR, xi, sigma }, x);
}

export interface Level { level: number; a: number; b: number; udzialN: number; expForm: boolean }
/**
 * Poziom „raz na N klatek" = próg + σ / ξ × ((udział × N)^ξ − 1). Składniki σ / ξ i (udział × N)^ξ − 1 mają po cztery cyfry znaczące,
 * wynik liczymy z nich (jak na ekranie). Dla ξ prawie 0 wzór ma postać próg + σ × ln(udział × N) (expForm: a = σ, b = ln, trzy miejsca).
 * Null, gdy udział × N < 1 (poziom leżałby poniżej progu).
 */
export function levelOf(f: TailFit, N: number): Level | null {
  const udzialN = f.rate * N;
  if (!(udzialN >= 1)) return null;
  const expForm = Math.abs(f.xi) < 0.005;
  const a = expForm ? f.sigma : sig4(f.sigma / f.xi);
  const b = expForm ? round(Math.log(udzialN), 3) : sig4(Math.pow(udzialN, f.xi) - 1);
  return { level: r1(f.threshold + a * b), a, b, udzialN, expForm };
}

/** Ogon wykładniczy dopasowany do tych samych nadwyżek: skala = średnia nadwyżka. */
export function expSigma(rec: Recording, threshold: number): number {
  let s = 0, c = 0;
  for (let i = rec.high.length - 1; i >= 0 && rec.high[i] > threshold; i--) { s += rec.high[i] - threshold; c++; }
  return c === 0 ? NaN : round(s / c, 2);
}
/** Ile razy rzadziej niż próg zdarza się klatka dłuższa niż x przy ogonie wykładniczym (dwa miejsca, jak w uogólnionym Pareto). */
export const expOdds = (f: TailFit, sigma: number, x: number): number => round(Math.exp(round((x - f.threshold) / sigma, 3)), 2);
export const expPerMillion = (f: TailFit, sigma: number, x: number): number => (f.rate * PER) / expOdds(f, sigma, x);

// ───────────────────────────── wykres średniej nadwyżki ─────────────────────────────

export interface ExcessPoint { threshold: number; mean: number; lower: number; upper: number; count: number }
export function excessPoints(rec: Recording, thresholds: readonly number[]): ExcessPoint[] {
  return meanExcess(rec.high, thresholds).map((r) => ({ threshold: r.threshold, mean: r.meanExcess, lower: r.lower, upper: r.upper, count: r.count }));
}
/** Prosta z teorii dla prawdziwego ξ i σ: średnia nadwyżka ponad u = (σ + ξ × (u − 50)) / (1 − ξ), u ≥ 50. */
export const meanExcessTheory = (xi: number, sigma: number, u: number): number => (sigma + xi * (u - STUTTER_FLOOR)) / (1 - xi);

// ───────────────────────────── bootstrap ─────────────────────────────

export interface Boot {
  /** Na milion klatek ponad `x` — wynik każdego przelosowania, rosnąco. */
  samples: number[];
  lower: number;
  upper: number;
  x: number;
  /** Przelosowania: [udział, ξ, σ] po trzy liczby. */
  params: number[];
  resamples: number;
  /** Skąd przedział: przelosowania nadwyżek (bootstrap) albo przybliżenie normalne. */
  method: 'bootstrap' | 'normalne';
}
export const bootCount = (count: number): number => Math.max(30, Math.min(100, Math.round(25_000 / count)));

function perMillionRaw(rate: number, xi: number, sigma: number, threshold: number, x: number): number {
  const z = (x - threshold) / sigma;
  if (Math.abs(xi) < 1e-9) return rate * PER * Math.exp(-z);
  const base = 1 + xi * z;
  return base <= 0 ? 0 : rate * PER * Math.pow(base, -1 / xi);
}

/** Przelosowanie nadwyżek ze zwracaniem (z losową liczbą przekroczeń), nowe dopasowanie, nowa szansa; 95% środkowych wyników. */
export function bootstrapTail(rec: Recording, fit: TailFit, x: number, rng: Rng, resamples = bootCount(fit.count)): Boot {
  const exc: number[] = [];
  for (let i = rec.high.length - 1; i >= 0 && rec.high[i] > fit.threshold; i--) exc.push(rec.high[i] - fit.threshold);
  const params: number[] = [], samples: number[] = [];
  for (let b = 0; b < resamples; b++) {
    const k = sampleBinomial(rng, rec.n, fit.count / rec.n);
    if (k < MIN_EXC) continue;
    const vals: number[] = [];
    for (let i = 0; i < k; i++) vals.push(exc[rng.int(0, exc.length - 1)] + fit.threshold);
    try {
      const f = fitGpd(vals, fit.threshold);
      params.push(k / rec.n, f.shape, f.scale);
      samples.push(perMillionRaw(k / rec.n, f.shape, f.scale, fit.threshold, x));
    } catch { /* wszystkie nadwyżki równe — pomijamy */ }
  }
  samples.sort((a, b) => a - b);
  return { samples, lower: percentileSorted(samples, 2.5), upper: percentileSorted(samples, 97.5), x, params, resamples: samples.length, method: 'bootstrap' };
}

/** Gdy przekroczeń jest bardzo dużo, przelosowania zastępuje losowanie ξ i σ z przybliżenia normalnego (bez nowych dopasowań). */
export const BOOT_MAX_COUNT = 400;
export function normalApproxTail(rec: Recording, fit: TailFit, x: number, rng: Rng, resamples = 200): Boot {
  const [vss, vsx, vxx] = fit.cov;
  const l11 = Math.sqrt(Math.max(vss, 0)), l21 = l11 > 0 ? vsx / l11 : 0, l22 = Math.sqrt(Math.max(vxx - l21 * l21, 0));
  const params: number[] = [], samples: number[] = [];
  for (let b = 0; b < resamples; b++) {
    const z1 = rng.normal(0, 1), z2 = rng.normal(0, 1);
    const sigma = fit.sigma + l11 * z1, xi = fit.xi + l21 * z1 + l22 * z2, rate = sampleBinomial(rng, rec.n, fit.count / rec.n) / rec.n;
    if (!(sigma > 0) || !(rate > 0)) continue;
    params.push(rate, xi, sigma);
    samples.push(perMillionRaw(rate, xi, sigma, fit.threshold, x));
  }
  samples.sort((p, q) => p - q);
  return { samples, lower: percentileSorted(samples, 2.5), upper: percentileSorted(samples, 97.5), x, params, resamples: samples.length, method: 'normalne' };
}
/** Przedział dla „na milion": z przelosowań, a przy dużej liczbie przekroczeń z przybliżenia normalnego. */
export const intervalOf = (rec: Recording, fit: TailFit, x: number, rng: Rng): Boot =>
  fit.count <= BOOT_MAX_COUNT || !fit.cov.every(Number.isFinite) ? bootstrapTail(rec, fit, x, rng) : normalApproxTail(rec, fit, x, rng);

/** k-ta od góry klatka nagrania (1 = najdłuższa); null, gdy leży poniżej CUT albo k < 1. */
export function topRank(rec: Recording, k: number): number | null {
  return k >= 1 && k <= rec.high.length ? rec.high[rec.high.length - k] : null;
}

/** Pas 95% wokół krzywej: dla każdego czasu z siatki środkowe 95% szans z przelosowań. */
export function bandOf(boot: Boot, threshold: number, xs: readonly number[]): Array<[number, number]> {
  return xs.map((x) => {
    const v: number[] = [];
    for (let i = 0; i < boot.params.length; i += 3) v.push(perMillionRaw(boot.params[i], boot.params[i + 1], boot.params[i + 2], threshold, x) / PER);
    v.sort((a, b) => a - b);
    return [percentileSorted(v, 2.5), percentileSorted(v, 97.5)];
  });
}

// ───────────────────────────── maksima z bloków ─────────────────────────────

export interface BlockResult { maxima: number[]; blocks: number; loc: number; scale: number; shape: number; level: number; size: number }

/** Maksimum każdego bloku: największa klatka z `high` w bloku albo, gdy blok jej nie ma, największa z klatek ciała (losowana). */
export function blockMaximaOf(rec: Recording, size: number, rng: Rng): number[] {
  const blocks = Math.floor(rec.n / size), best = new Array<number>(blocks).fill(-Infinity);
  rec.high.forEach((v, i) => { const b = Math.floor(rec.pos[i] / size); if (b < blocks && v > best[b]) best[b] = v; });
  return best.map((v) => (v > -Infinity ? v : r1(BODY.quantile(CUT_CDF * Math.pow(openUniform(rng), 1 / size)))));
}

export function blockFit(rec: Recording, size: number, rng: Rng): BlockResult | null {
  const maxima = blockMaximaOf(rec, size, rng);
  if (maxima.length < MIN_BLOCKS) return null;
  try {
    const f = fitGev(maxima);
    const period = PER / size;
    return { maxima, blocks: maxima.length, loc: f.loc, scale: f.scale, shape: f.shape, level: r1(gevReturnLevel(f, period)), size };
  } catch {
    return null;
  }
}
/** Klatek ponad x na milion klatek wg GEV: bloków na milion klatek × szansa, że maksimum bloku przekroczy x. */
export function gevPerMillion(g: BlockResult, x: number): number {
  return (PER / g.size) * gevDistribution(g.loc, g.scale, g.shape).sf(x);
}
