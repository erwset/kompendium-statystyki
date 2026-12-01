/**
 * Lekcja 11.7 — stałe i czyste obliczenia (bez tekstów).
 * Dane wspólne z 11.2 (kopia stałej tablicy — lekcja nie importuje cudzych folderów): dzienny średni czas klatki
 * w Arenie, 56 dni (dzień 0 = poniedziałek), build 1.6 od dnia 35. Liczby kroków: `interruptedTimeSeries` (causal.ts).
 * Piaskownica, pułapki i symulacje: szybka ścieżka `fastIts` (macierz planu liczona raz na kształt, potem mnożenie).
 */
import { makeEnv } from '../../engine/env';
import type { Env } from '../../engine/types';
import { interruptedTimeSeries, itsPlaceboDates } from '../../stats/causal';
import { tQuantile } from '../../stats/dist';
import { mean, sd } from '../../stats/describe';
import { linearRegression } from '../../stats/models';
import { generateSeries } from '../../world';

type Rng = ReturnType<Env['rng']>;
export const BUILD = '1.6';
export const DAYS = 56, DEPLOY = 35, WEEK = 7, HAC_LAG = 3, LEVEL = 0.95;
/** Zaokrąglenie jak w sprawdzaniu działań w tekstach (wyniki liczymy z pokazanych liczb). */
export const rnd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;

export const OBSERVED: readonly number[] = [
  20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7,
  20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
  19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2,
  18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0,
];
const CF_AFTER = [19.1, 19.2, 19.0, 19.5, 19.8, 20.9, 21.4, 19.8, 19.5, 19.3, 19.3, 19.2, 20.6, 20.8, 19.1, 19.4, 19.6, 18.8, 18.9, 20.1, 20.2];
/** Prawda z generatora (11.2): dni 0–34 jak obserwowane, dni 35–55 bez buildu — tylko w symulacji. */
export const NO_CHANGE: readonly number[] = [...OBSERVED.slice(0, DEPLOY), ...CF_AFTER];
export const PRE_MEAN = mean(OBSERVED.slice(0, DEPLOY)), POST_MEAN = mean(OBSERVED.slice(DEPLOY));
export const MEAN_SINCE = (DAYS - DEPLOY - 1) / 2;   // średnia liczba dni od wdrożenia w dniach 35–55

// ── model z rytmem (główny), wersja Newey–West i model bez rytmu ──
export const ITS = interruptedTimeSeries(OBSERVED, DEPLOY, { seasonPeriod: WEEK });
export const ITS_NW = interruptedTimeSeries(OBSERVED, DEPLOY, { seasonPeriod: WEEK, hacLag: HAC_LAG });
export const ITS_PLAIN = interruptedTimeSeries(OBSERVED, DEPLOY);
export const DF = ITS.fit.dfResidual;
export const T_MULT = tQuantile(0.5 + LEVEL / 2, DF);
/** Poprawki dni tygodnia względem poniedziałku (indeks 0 = poniedziałek = 0). */
export const DAY_FX: readonly number[] = [0, ...Array.from(ITS.fit.coefficients.slice(4, 10))];
/** Poprawka „z r”: błąd × √((1 + r) / (1 − r)); dla r ≤ 0 bez poprawki. */
export const rFactor = (r: number): number => (r > 0 ? Math.sqrt((1 + r) / (1 - r)) : 1);

/** Błąd linii świata bez zmiany w dniu t (zwykły) — z macierzy kowariancji współczynników. */
export function lineSe(cov: readonly (readonly number[])[], t: number, season: boolean): number {
  const c = new Array<number>(cov.length).fill(0);
  c[0] = 1; c[1] = t;
  if (season && t % WEEK > 0) c[3 + (t % WEEK)] = 1;
  let v = 0;
  for (let a = 0; a < c.length; a++) for (let b = 0; b < c.length; b++) v += c[a] * cov[a][b] * c[b];
  return Math.sqrt(Math.max(0, v));
}
export type Adjust = 'brak' | 'r' | 'nw';
export const ADJUSTS: readonly Adjust[] = ['brak', 'r', 'nw'];
/** Połowa pasa wokół przedłużonej linii: 2 błędy linii (z poprawką, jeśli wybrana). */
export function mainBand(adjust: Adjust): number[] {
  const k = adjust === 'brak' ? 1 : adjust === 'r' ? rFactor(ITS.residualLag1) : ITS_NW.levelChange.standardError / ITS.levelChange.standardError;
  return Array.from({ length: DAYS }, (_, t) => 2 * k * lineSe(ITS.fit.covariance, t, true));
}
/** Liczby przedziału w krokach: zaokrąglone raz, działania liczone z pokazanych liczb. */
export const SHOWN = (() => {
  const LVL = rnd(ITS.levelChange.estimate, 2), SE = rnd(ITS.levelChange.standardError, 3), TM = rnd(T_MULT, 3);
  const R = rnd(ITS.residualLag1, 2), FACT = rnd(rFactor(R), 3), SEA = rnd(SE * FACT, 3), NW = rnd(ITS_NW.levelChange.standardError, 3);
  return {
    LVL, SE, TM, R, FACT, SEA, NW, LO: rnd(LVL - TM * SE, 2), HI: rnd(LVL + TM * SE, 2),
    LOA: rnd(LVL - TM * SEA, 2), HIA: rnd(LVL + TM * SEA, 2), LON: rnd(LVL - TM * NW, 2), HIN: rnd(LVL + TM * NW, 2),
  };
})();
export const PLACEBO = itsPlaceboDates(OBSERVED, DEPLOY, { seasonPeriod: WEEK });
export const PLACEBO_JUMPS: readonly number[] = Array.from(PLACEBO.placeboLevelChanges);
export const PLACEBO_SD = sd(PLACEBO_JUMPS, 1);

// ── szybka ścieżka: ten sam model (z rytmem / bez, ze zmianą nachylenia / bez) dla dowolnego szeregu ──
export interface ItsOpts { season: boolean; slope: boolean }
interface Design { n: number; t0: number; k: number; X: number[][]; XtXi: number[][]; P: Float64Array[]; df: number; tq: number; meanSince: number; slope: boolean; season: boolean }
const DESIGNS = new Map<string, Design>();
function design(n: number, t0: number, o: ItsOpts): Design {
  const key = `${n}/${t0}/${o.season ? 1 : 0}${o.slope ? 1 : 0}`;
  const hit = DESIGNS.get(key);
  if (hit) return hit;
  const cols: Float64Array[] = [Float64Array.from({ length: n }, (_, t) => t), Float64Array.from({ length: n }, (_, t) => (t >= t0 ? 1 : 0))];
  if (o.slope) cols.push(Float64Array.from({ length: n }, (_, t) => (t >= t0 ? t - t0 : 0)));
  if (o.season) for (let p = 1; p < WEEK; p++) cols.push(Float64Array.from({ length: n }, (_, t) => (t % WEEK === p ? 1 : 0)));
  const fit = linearRegression(cols, Float64Array.from({ length: n }, (_, t) => Math.sin(t)));
  const { X, unscaledCovariance: XtXi, k } = fit;
  const P = XtXi.map((row) => Float64Array.from({ length: n }, (_, t) => { let s = 0; for (let j = 0; j < k; j++) s += row[j] * X[t][j]; return s; }));
  const d: Design = { n, t0, k, X, XtXi, P, df: n - k, tq: tQuantile(0.5 + LEVEL / 2, n - k), meanSince: (n - t0 - 1) / 2, slope: o.slope, season: o.season };
  DESIGNS.set(key, d);
  return d;
}
export interface FastFit {
  n: number; t0: number; k: number; df: number; tq: number; meanSince: number;
  level: number; slope: number; avg: number;                 // slope = 0, gdy zmiany nachylenia nie ma w modelu
  seLevel: number; seSlope: number; seAvg: number;           // z wybraną poprawką
  seLevelPlain: number; r: number; factor: number;
  cf: Float64Array; fitted: Float64Array; resid: Float64Array; bandHalf: Float64Array;
}
/** Wariancja kombinacji współczynników c: zwykła σ² × c'(X'X)⁻¹c albo Newey–West (te same wagi co neweyWestCovariance). */
function comboVar(d: Design, c: readonly number[], e: Float64Array, s2: number, adjust: Adjust, factor: number): number {
  if (adjust !== 'nw') {
    let v = 0;
    for (let a = 0; a < d.k; a++) if (c[a]) for (let b = 0; b < d.k; b++) v += c[a] * d.XtXi[a][b] * c[b];
    return s2 * v * (adjust === 'r' ? factor * factor : 1);
  }
  const u = new Float64Array(d.n);
  for (let t = 0; t < d.n; t++) { let g = 0; for (let a = 0; a < d.k; a++) if (c[a]) g += c[a] * d.P[a][t]; u[t] = g * e[t]; }
  let v = 0;
  for (let t = 0; t < d.n; t++) v += u[t] * u[t];
  for (let l = 1; l <= HAC_LAG; l++) { const w = 1 - l / (HAC_LAG + 1); for (let t = l; t < d.n; t++) v += 2 * w * u[t] * u[t - l]; }
  return (v * d.n) / (d.n - d.k);
}
function lineVec(d: Design, t: number): number[] {
  const c = new Array<number>(d.k).fill(0);
  c[0] = 1; c[1] = t;
  if (d.season && t % WEEK > 0) c[(d.slope ? 3 : 2) + (t % WEEK)] = 1;
  return c;
}
/** Dopasowanie szybkie. `band` = false pomija pas (symulacje). */
export function fastIts(y: ArrayLike<number>, t0: number, o: ItsOpts, adjust: Adjust = 'brak', band = true): FastFit {
  const d = design(y.length, t0, o);
  const b = d.P.map((row) => { let s = 0; for (let t = 0; t < d.n; t++) s += row[t] * y[t]; return s; });
  const fitted = new Float64Array(d.n), resid = new Float64Array(d.n), cf = new Float64Array(d.n);
  let rss = 0, num = 0;
  for (let t = 0; t < d.n; t++) {
    let f = 0; for (let j = 0; j < d.k; j++) f += d.X[t][j] * b[j];
    fitted[t] = f; resid[t] = y[t] - f; rss += resid[t] ** 2;
    if (t > 0) num += resid[t] * resid[t - 1];
    const c = lineVec(d, t); let v = 0; for (let j = 0; j < d.k; j++) v += c[j] * b[j]; cf[t] = v;
  }
  const s2 = rss / d.df, r = rss > 0 ? num / rss : 0, factor = rFactor(r);
  const cLevel = new Array<number>(d.k).fill(0); cLevel[2] = 1;
  const cSlope = new Array<number>(d.k).fill(0); if (d.slope) cSlope[3] = 1;
  const cAvg = [...cLevel]; if (d.slope) cAvg[3] = d.meanSince;
  const bandHalf = new Float64Array(d.n);
  if (band) for (let t = 0; t < d.n; t++) bandHalf[t] = 2 * Math.sqrt(comboVar(d, lineVec(d, t), resid, s2, adjust, factor));
  return {
    n: d.n, t0, k: d.k, df: d.df, tq: d.tq, meanSince: d.meanSince,
    level: b[2], slope: d.slope ? b[3] : 0, avg: b[2] + (d.slope ? b[3] * d.meanSince : 0),
    seLevel: Math.sqrt(comboVar(d, cLevel, resid, s2, adjust, factor)), seSlope: d.slope ? Math.sqrt(comboVar(d, cSlope, resid, s2, adjust, factor)) : 0,
    seAvg: Math.sqrt(comboVar(d, cAvg, resid, s2, adjust, factor)), seLevelPlain: Math.sqrt(comboVar(d, cLevel, resid, s2, 'brak', 1)), r, factor, cf, fitted, resid, bandHalf,
  };
}
/** Test fałszywej daty szybką ścieżką: dni 5 … t0 − 5 okresu „przed”, ten sam model. */
export function fastPlacebo(y: ArrayLike<number>, t0: number, o: ItsOpts, actual: number): { dates: number[]; jumps: number[]; count: number; p: number } {
  const pre = Array.from(y).slice(0, t0), dates: number[] = [], jumps: number[] = [];
  for (let d = 5; d <= t0 - 5; d++) {
    try { const level = fastIts(pre, d, o, 'brak', false).level; dates.push(d); jumps.push(level); } catch { /* krótki okres „przed”: model z tą datą nie do policzenia — data pominięta */ }
  }
  const count = jumps.filter((j) => Math.abs(j) >= Math.abs(actual) - 1e-12).length;
  return { dates, jumps, count, p: (1 + count) / (1 + jumps.length) };
}

// ── generator (piaskownica, pułapka 2, zadanie 3) ──
export const BASE_LEVEL = 20.6, STREAM_SERIES = 3, STREAM_AA = 4, STREAM_TASK = 5;
export interface WorldCfg { step: number; slope: number; trend: number; amp: number; sd: number; phi: number; deploy: number; post: number }
export const DEFAULT_WORLD: WorldCfg = { step: -1.2, slope: 0, trend: -0.02, amp: 1, sd: 0.4, phi: 0.5, deploy: DEPLOY, post: DAYS - DEPLOY };
export interface World { y: number[]; noChange: number[]; deploy: number; truthAvg: number }
export function drawWorld(cfg: WorldCfg, r: Rng): World {
  const n = cfg.deploy + cfg.post;
  const s = generateSeries({ points: n, level: BASE_LEVEL, trendPerDay: cfg.trend, weeklyAmplitude: cfg.amp, noiseSd: cfg.sd, noiseAutocorrelation: cfg.phi, stepAt: cfg.deploy, stepSize: cfg.step, slopeChangePerDay: cfg.slope }, r);
  const y = Array.from(s.value);
  return { y, noChange: y.map((v, t) => v - s.parts.step[t]), deploy: cfg.deploy, truthAvg: cfg.step + cfg.slope * (cfg.post - 1) / 2 };
}
/** Fałszywe alarmy w porcji szeregów bez skoku: liczba przedziałów 95% bez zera przy każdej poprawce. */
export interface AaCount { runs: number; brak: number; r: number; nw: number }
export const AA_ZERO: AaCount = { runs: 0, brak: 0, r: 0, nw: 0 };
export function aaChunk(cfg: WorldCfg, o: ItsOpts, r: Rng, runs: number, acc: AaCount = AA_ZERO): AaCount {
  const out = { ...acc };
  const nul = { ...cfg, step: 0, slope: 0 };
  for (let i = 0; i < runs; i++) {
    const w = drawWorld(nul, r);
    const plain = fastIts(w.y, w.deploy, o, 'brak', false);
    const nw = fastIts(w.y, w.deploy, o, 'nw', false);
    const lim = plain.tq * plain.seLevelPlain;
    if (Math.abs(plain.level) > lim) out.brak++;
    if (Math.abs(plain.level) > lim * plain.factor) out.r++;
    if (Math.abs(plain.level) > plain.tq * nw.seLevel) out.nw++;
    out.runs++;
  }
  return out;
}
/** Wyniki offline (4 000 szeregów po 56 dni, prawda bez skoku, φ = 0,5; numpy): odsetek „istotnych” skoków. */
export const AA_OFFLINE = { runs: 4000, phi: 0.5, brak: 0.22, nw: 0.19, r: 0.09, knownPhi: 0.04, brakPhi0: 0.05, brakPhi08: 0.44 };

// ── zadanie 3: skok 0, pamięć 0,8, rytm w modelu, zwykły przedział; 100 szeregów ──
export const TASK3_CFG: WorldCfg = { ...DEFAULT_WORLD, step: 0, phi: 0.8 };
export const TASK3_RUNS = 100;
export const task3World = (env: Env): World => drawWorld(TASK3_CFG, env.rng(STREAM_TASK));
export function task3Count(env: Env): number {
  return aaChunk(TASK3_CFG, { season: true, slope: true }, env.rng(STREAM_TASK), TASK3_RUNS).brak;
}
export const TASK3_HIT: [number, number] = [34, 54], TASK3_NEAR: [number, number] = [20, 65];
export function task3Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 10) return 'daleko';                                   // „5 na 100, jak obiecuje 95%”
  if (g >= TASK3_HIT[0] && g <= TASK3_HIT[1]) return 'trafione';
  return g >= TASK3_NEAR[0] && g <= TASK3_NEAR[1] ? 'blisko' : 'daleko';
}

// ── predykcja kroku 3: przedłużona linia w dniu 35 ──
export const CF_AT_DEPLOY = ITS.counterfactual[DEPLOY];
export function cfVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - CF_AT_DEPLOY);
  if (d <= 0.1) return 'trafione';
  if (Math.abs(g - PRE_MEAN) <= d) return 'daleko';              // „średnia przed”
  return d <= 0.3 ? 'blisko' : 'daleko';
}

// ── pułapka 3: 126 dni, trend wygasa w dniu 50, efekt stały −1,2; jeden ustalony szereg ──
export const LONG_DAYS = 126, TREND_STOP = 50, TRAP3_SEED = 11, STREAM_TRAP3 = 6, LONG_EFFECT = DEFAULT_WORLD.step;
export const LONG: { y: number[]; noChange: number[] } = (() => {
  const s = generateSeries({ points: LONG_DAYS, level: BASE_LEVEL, trendPerDay: 0, weeklyAmplitude: 1, noiseSd: 0.4, noiseAutocorrelation: 0.5, stepAt: DEPLOY, stepSize: LONG_EFFECT }, makeEnv(TRAP3_SEED, {}).rng(STREAM_TRAP3));
  const trend = (t: number): number => DEFAULT_WORLD.trend * Math.min(t, TREND_STOP);
  const y = Array.from(s.value, (v, t) => v + trend(t));
  return { y, noChange: y.map((v, t) => v - s.parts.step[t]) };
})();
export const LONG_FLAT = fastIts(LONG.y, DEPLOY, { season: true, slope: false });
export const LONG_SLOPE = fastIts(LONG.y, DEPLOY, { season: true, slope: true });

export const DEFAULT_SEED_X = 1;
