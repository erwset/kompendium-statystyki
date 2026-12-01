/**
 * Lekcja 9.3 — dane i czyste obliczenia (bez tekstów).
 * Taras: stała tablica 12 sesji (obiekty w setkach, czas klatki w ms), przepis 9 + 0,6 × obiekty + szum 2 ms.
 * Liczby kroków 4–7 są stałe; od ziarna zależy tylko bootstrap (krok 2–3, 5) oraz piaskownica, pułapki i zadanie 3.
 * „Pokazane” liczby (SHOWN) to zaokrąglenia, z których tekst liczy kolejne wyniki — wzór na ekranie zgadza się co do cyfry.
 */
import { binCounts } from '../../engine/scales';
import { mean, sd } from '../../stats/describe';
import { tQuantile } from '../../stats/dist';
import { bootstrapRegressionLines, simpleRegression, type SimpleRegression } from '../../stats/models';
import type { Rng } from '../../stats/rng';
import { generateClusteredSamples } from '../../world';

export const X: readonly number[] = [2, 3, 3, 4, 5, 5, 6, 7, 7, 8, 9, 10];
export const Y: readonly number[] = [11.8, 14.3, 8.5, 10.3, 10.4, 11.4, 12.8, 13.8, 9.7, 16.1, 14.2, 16.1];
export const N = X.length;
export const TRUE_A = 9, TRUE_B = 0.6, NOISE = 2;
export const X_PLAN = 9;
export const LEVEL = 0.95;
export const BOOT_N = 10000, BUNDLE = 200;
export const STREAM_ONE = 1, STREAM_BOOT = 2, STREAM_SIM = 3, STREAM_SIM_BOOT = 4, STREAM_EXP = 5, STREAM_TRAP = 6, STREAM_TASK = 7;
export const DEFAULT_SEED_93 = 2;
export const HIST: { lo: number; hi: number; bins: number } = { lo: -0.6, hi: 1.8, bins: 24 };

export const STEP_ORDER = ['prosta', 'jedna', 'wiazka', 'wzor', 'zero', 'srednia', 'sesja', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const round = (v: number, d: number): number => Math.round(v * 10 ** d) / 10 ** d;
export const FIT: SimpleRegression = simpleRegression(X, Y, LEVEL);
export const T_CRIT = tQuantile(0.5 + LEVEL / 2, N - 2);

/** Liczby tak, jak stoją w tekstach (trzy miejsca dla nachylenia, dwa dla ms), i wyniki liczone z nich. */
function shownNumbers() {
  const s = round(FIT.residualSd, 3), sByN = round(Math.sqrt(FIT.rss / N), 2), rss = round(FIT.rss, 2);
  const sqrtSxx = round(Math.sqrt(FIT.sxx), 3), se = round(s / sqrtSxx, 3), slope = round(FIT.slope, 3), t = round(T_CRIT, 3);
  const half = round(t * se, 3), lo = round(slope - half, 3), hi = round(slope + half, 3);
  const tStat = round(slope / se, 2), a = round(FIT.intercept, 2), yHat = round(a + slope * X_PLAN, 2);
  const dev = round((X_PLAN - FIT.meanX) ** 2, 4), devShare = round(dev / FIT.sxx, 3);
  const rootMean = round(Math.sqrt(1 / N + devShare), 3), rootPred = round(Math.sqrt(1 + 1 / N + devShare), 3);
  const meanSe = round(s * rootMean, 3), meanHalf = round(t * s * rootMean, 2), predHalf = round(t * s * rootPred, 2);
  const rootCenter = round(Math.sqrt(1 / N), 3), centerHalf = round(t * s * rootCenter, 2);
  return {
    s, sByN, rss, sxx: FIT.sxx, sqrtSxx, se, slope, t, half, lo, hi, tStat, p: FIT.pSlope, a, yHat, meanX: FIT.meanX, dev, devShare,
    rootMean, rootPred, meanSe, meanHalf, predHalf, rootCenter, centerHalf,
    meanLo: round(yHat - meanHalf, 2), meanHi: round(yHat + meanHalf, 2), predLo: round(yHat - predHalf, 2), predHi: round(yHat + predHalf, 2),
  };
}
export const SHOWN = shownNumbers();

/** Dopasowanie jako zwykłe liczby (stan dem musi się dać zamrozić i porównać). */
export interface FitSummary { n: number; a: number; b: number; s: number; se: number; sxx: number; meanX: number; t: number; lo: number; hi: number; tStat: number; p: number }
export function summarize(x: readonly number[], y: readonly number[]): FitSummary {
  const f = simpleRegression(x, y, LEVEL);
  return { n: f.n, a: f.intercept, b: f.slope, s: f.residualSd, se: f.seSlope, sxx: f.sxx, meanX: f.meanX, t: tQuantile(0.5 + LEVEL / 2, f.n - 2), lo: f.slopeCI[0], hi: f.slopeCI[1], tStat: f.tSlope, p: f.pSlope };
}
/** Przewidywanie przy x0 z połowami przedziałów: dla średniej (pas ufności) i dla jednej sesji (predykcja). */
export function bandAt(f: FitSummary, x0: number): { mean: number; meanHalf: number; predHalf: number; meanLower: number; meanUpper: number; predLower: number; predUpper: number } {
  const m = f.a + f.b * x0, r = (x0 - f.meanX) ** 2 / f.sxx;
  const meanHalf = f.t * f.s * Math.sqrt(1 / f.n + r), predHalf = f.t * f.s * Math.sqrt(1 + 1 / f.n + r);
  return { mean: m, meanHalf, predHalf, meanLower: m - meanHalf, meanUpper: m + meanHalf, predLower: m - predHalf, predUpper: m + predHalf };
}

// ───────────────────────────── bootstrap par ─────────────────────────────

export interface Line { a: number; b: number }
export interface OneResample extends Line { idx: number[]; times: number[] }

/** Jedna próba bootstrapowa: 12 numerów sesji ze zwracaniem (próbę z jednym x losujemy jeszcze raz). */
export function oneResample(x: readonly number[], y: readonly number[], rng: Rng): OneResample {
  const n = x.length;
  for (;;) {
    const idx = Array.from({ length: n }, () => rng.int(0, n - 1));
    const xs = idx.map((i) => x[i]);
    if (Math.max(...xs) === Math.min(...xs)) continue;
    const f = simpleRegression(xs, idx.map((i) => y[i]));
    const times = x.map((_, i) => idx.filter((j) => j === i).length);
    return { idx, times, a: f.intercept, b: f.slope };
  }
}

export interface BootSummary {
  lines: Line[];
  counts: number[];
  ci: [number, number];
  sd: number;
  mean: number;
  atMostZero: number;
  total: number;
}

/** Wiązka i histogram: `resamples` prób, pierwsze `bundle` prostych do rysowania, nachylenia w koszykach (skrajne do brzegów). */
export function bootSummary(x: readonly number[], y: readonly number[], rng: Rng, resamples = BOOT_N, bundle = BUNDLE, hist = HIST): BootSummary {
  const b = bootstrapRegressionLines(x, y, rng, { resamples, level: LEVEL });
  const w = (hist.hi - hist.lo) / hist.bins;
  const clamped = Array.from(b.slopes, (v) => Math.min(hist.hi - w / 2, Math.max(hist.lo + w / 2, v)));
  let atMostZero = 0;
  for (const v of b.slopes) if (v <= 0) atMostZero++;
  const lines: Line[] = [];
  for (let i = 0; i < Math.min(bundle, resamples); i++) lines.push({ a: b.intercepts[i], b: b.slopes[i] });
  return { lines, counts: binCounts(clamped, { min: hist.lo, max: hist.hi, bins: hist.bins }), ci: b.slopeCI, sd: sd(Array.from(b.slopes), 1), mean: mean(Array.from(b.slopes)), atMostZero, total: resamples };
}

/** Histogram z jednym nachyleniem (krok 2). */
export function singleCounts(slope: number, hist = HIST): number[] {
  const w = (hist.hi - hist.lo) / hist.bins;
  return binCounts([Math.min(hist.hi - w / 2, Math.max(hist.lo + w / 2, slope))], { min: hist.lo, max: hist.hi, bins: hist.bins });
}

/** Środek wiązki: x, przy którym pionowy rozrzut prostych jest najmniejszy (siatka co 0,25). */
export function narrowestX(lines: readonly Line[], lo: number, hi: number): number {
  let best = lo, bestSd = Infinity;
  for (let x0 = lo; x0 <= hi + 1e-9; x0 += 0.25) {
    const v = sd(lines.map((l) => l.a + l.b * x0), 1);
    if (v < bestSd - 1e-12) { bestSd = v; best = x0; }
  }
  return best;
}

// ───────────────────────────── generator Tarasu (piaskownica, pułapka 1) ─────────────────────────────

export const RANGES: Record<string, [number, number]> = { waski: [4, 7], szeroki: [2, 10], bardzo: [1, 15] };
export interface SimConfig { n: number; noise: number; range: [number, number]; slope: number }
export const TARAS_SIM: SimConfig = { n: N, noise: NOISE, range: RANGES.szeroki, slope: TRUE_B };

/** Nowe sesje z przepisu: obiekty równomiernie w zakresie, czas = 9 + nachylenie × obiekty + szum. */
export function drawSessions(cfg: SimConfig, rng: Rng): { x: number[]; y: number[] } {
  const [lo, hi] = cfg.range;
  const x: number[] = [], y: number[] = [];
  for (let i = 0; i < cfg.n; i++) {
    const xi = round(lo + (hi - lo) * rng.float(), 2);
    x.push(xi);
    y.push(TRUE_A + cfg.slope * xi + rng.normal(0, cfg.noise));
  }
  if (Math.max(...x) === Math.min(...x)) x[0] = lo === x[0] ? hi : lo; // nachylenie musi istnieć
  return { x, y };
}

export interface ExperimentTally { done: number; cover: number; notZero: number }
/** Jeden eksperyment: nowe sesje, przedział t nachylenia; czy obejmuje prawdę, czy wyklucza zero. */
export function experiment(cfg: SimConfig, rng: Rng): { cover: boolean; notZero: boolean } {
  const d = drawSessions(cfg, rng), f = simpleRegression(d.x, d.y, LEVEL);
  return { cover: f.slopeCI[0] <= cfg.slope && cfg.slope <= f.slopeCI[1], notZero: f.slopeCI[0] > 0 || f.slopeCI[1] < 0 };
}

/** Pułapka 1: udział nowych sesji przy x = 9 wewnątrz pasa ufności i pasa predykcji (`runs` losowań przy danej liczbie sesji). */
export function bandShares(n: number, runs: number, rng: Rng): { inMean: number; inPred: number } {
  const cfg = { ...TARAS_SIM, n };
  let inMean = 0, inPred = 0;
  for (let k = 0; k < runs; k++) {
    const d = drawSessions(cfg, rng), p = simpleRegression(d.x, d.y, LEVEL).predict(X_PLAN);
    const yNew = TRUE_A + TRUE_B * X_PLAN + rng.normal(0, NOISE);
    if (yNew >= p.meanLower && yNew <= p.meanUpper) inMean++;
    if (yNew >= p.predLower && yNew <= p.predUpper) inPred++;
  }
  return { inMean: inMean / runs, inPred: inPred / runs };
}

// ───────────────────────────── pułapka 2: 12 sesji × 60 próbek ─────────────────────────────

export const SAMPLES_PER = 60, SESSION_SD = 2, SAMPLE_SD = 1;
export interface Clustered { xs: number[]; ys: number[]; means: number[] }
export function drawClustered(rng: Rng): Clustered {
  const total = Math.sqrt(SESSION_SD ** 2 + SAMPLE_SD ** 2);
  const c = generateClusteredSamples({ sessions: N, samplesPerSession: SAMPLES_PER, mean: 0, totalSd: total, withinSessionCorrelation: SESSION_SD ** 2 / total ** 2 }, rng);
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < c.n; i++) {
    const x = X[c.session[i]];
    xs.push(x);
    ys.push(TRUE_A + TRUE_B * x + c.value[i]);
  }
  const means = X.map((_, s) => mean(ys.slice(s * SAMPLES_PER, (s + 1) * SAMPLES_PER)));
  return { xs, ys, means };
}

// ───────────────────────────── zadanie 3: szerszy zakres obiektów ─────────────────────────────

/** Te same reszty co na Tarasie, ale 12 sesji równo rozłożonych na 1–15 setek obiektów. */
export const X_WIDE: readonly number[] = X.map((_, i) => round(1 + (14 * i) / (N - 1), 4));
export const Y_WIDE: readonly number[] = X_WIDE.map((x, i) => round(TRUE_A + TRUE_B * x + (Y[i] - (TRUE_A + TRUE_B * X[i])), 4));
export const sxxOf = (xs: readonly number[]): number => { const m = mean(xs); return xs.reduce((s, v) => s + (v - m) ** 2, 0); };
