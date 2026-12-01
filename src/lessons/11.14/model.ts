/**
 * Lekcja 11.14 — stałe i czyste obliczenia (bez tekstów).
 * Arena: stała tablica z 11.2 / 11.7 (kopia — lekcja nie importuje cudzych folderów), build 1.6 od dnia 35.
 * Model jak w 11.7: przerwany szereg z rytmem tygodnia, skok i zmiana nachylenia, poprawka „z r”
 * (błąd × √((1 + r) / (1 − r))). Szybka ścieżka `fit`: macierz planu liczona raz na kształt (symulacje 100 światów).
 * Szeregi placebo (czas ładowania, liczba sesji, Hol) z `generateSeries` — zależą od ziarna.
 */
import { makeEnv } from '../../engine/env';
import type { Env } from '../../engine/types';
import { doseResponse, windowSensitivity } from '../../stats/causal';
import { tQuantile } from '../../stats/dist';
import { linearRegression } from '../../stats/models';
import { generateSeries } from '../../world';

type Rng = ReturnType<Env['rng']>;
export const BUILD = '1.6', BUILD_DOSE = '1.7';
export const DAYS = 56, DEPLOY = 35, WEEK = 7, LEVEL = 0.95, K_DEFAULT = 2;
/** Zaokrąglenie jak w sprawdzaniu działań w tekstach (wyniki liczymy z pokazanych liczb). */
export const rnd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;

export const OBSERVED: readonly number[] = [
  20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7,
  20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
  19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2,
  18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0,
];
const CF_AFTER = [19.1, 19.2, 19.0, 19.5, 19.8, 20.9, 21.4, 19.8, 19.5, 19.3, 19.3, 19.2, 20.6, 20.8, 19.1, 19.4, 19.6, 18.8, 18.9, 20.1, 20.2];
/** Arena bez buildu (prawda z generatora 11.2): obserwowane = ten szereg + skok −1,2 od dnia 35. */
export const NO_CHANGE: readonly number[] = [...OBSERVED.slice(0, DEPLOY), ...CF_AFTER];
export const TRUE_EFFECT = -1.2;

// ── szybki przerwany szereg (rytm tygodnia; ze zmianą nachylenia albo sam skok) ──
const rFactor = (r: number): number => (r > 0 ? Math.sqrt((1 + r) / (1 - r)) : 1);
interface Design { n: number; k: number; X: number[][]; XtXi: number[][]; P: Float64Array[]; tq: number; slope: boolean }
const DESIGNS = new Map<string, Design>();
function design(n: number, t0: number, slope: boolean): Design {
  const key = `${n}/${t0}/${slope ? 1 : 0}`;
  const hit = DESIGNS.get(key);
  if (hit) return hit;
  const cols: Float64Array[] = [Float64Array.from({ length: n }, (_, t) => t), Float64Array.from({ length: n }, (_, t) => (t >= t0 ? 1 : 0))];
  if (slope) cols.push(Float64Array.from({ length: n }, (_, t) => (t >= t0 ? t - t0 : 0)));
  for (let p = 1; p < WEEK; p++) cols.push(Float64Array.from({ length: n }, (_, t) => (t % WEEK === p ? 1 : 0)));
  const f = linearRegression(cols, Float64Array.from({ length: n }, (_, t) => Math.sin(t)));
  const P = f.unscaledCovariance.map((row) => Float64Array.from({ length: n }, (_, t) => { let s = 0; for (let j = 0; j < f.k; j++) s += row[j] * f.X[t][j]; return s; }));
  const d: Design = { n, k: f.k, X: f.X, XtXi: f.unscaledCovariance, P, tq: tQuantile(0.5 + LEVEL / 2, n - f.k), slope };
  DESIGNS.set(key, d);
  return d;
}
export interface Fit {
  level: number; se: number; r: number; factor: number; seAdj: number; tq: number; lo: number; hi: number;
  cf: Float64Array; band: Float64Array;   // przedłużona linia „przed” i połowa pasa (2 błędy linii z poprawką), gdy band = true
}
/** Przerwany szereg z rytmem: skok poziomu w t0, błąd zwykły i z poprawką „z r”, przedział 95% z poprawką. */
export function fit(y: ArrayLike<number>, t0: number, slope = true, band = false): Fit {
  const d = design(y.length, t0, slope);
  const b = d.P.map((row) => { let s = 0; for (let t = 0; t < d.n; t++) s += row[t] * y[t]; return s; });
  const resid = new Float64Array(d.n), cf = new Float64Array(d.n), half = new Float64Array(d.n);
  let rss = 0, num = 0;
  const off = slope ? 4 : 3;
  for (let t = 0; t < d.n; t++) {
    let f = 0; for (let j = 0; j < d.k; j++) f += d.X[t][j] * b[j];
    resid[t] = y[t] - f; rss += resid[t] ** 2;
    if (t > 0) num += resid[t] * resid[t - 1];
    cf[t] = b[0] + b[1] * t + (t % WEEK > 0 ? b[off + (t % WEEK) - 1] : 0);
  }
  const s2 = rss / (d.n - d.k), r = rss > 0 ? num / rss : 0, factor = rFactor(r);
  const se = Math.sqrt(s2 * d.XtXi[2][2]), seAdj = se * factor, level = b[2];
  if (band) for (let t = 0; t < d.n; t++) {
    const c = new Array<number>(d.k).fill(0); c[0] = 1; c[1] = t; if (t % WEEK > 0) c[off + (t % WEEK) - 1] = 1;
    let v = 0; for (let a = 0; a < d.k; a++) if (c[a]) for (let q = 0; q < d.k; q++) v += c[a] * d.XtXi[a][q] * c[q];
    half[t] = 2 * factor * Math.sqrt(Math.max(0, s2 * v));
  }
  return { level, se, r, factor, seAdj, tq: d.tq, lo: level - d.tq * seAdj, hi: level + d.tq * seAdj, cf, band: half };
}

// ── wynik główny z 11.7 i liczby pokazywane (zaokrąglone raz) ──
export const MAIN = fit(OBSERVED, DEPLOY, true, true);
export const SHOWN = (() => {
  const LVL = rnd(MAIN.level, 2), SE = rnd(MAIN.seAdj, 2), TM = rnd(MAIN.tq, 2);
  return { LVL, SE, TM, LO: rnd(LVL - TM * SE, 2), HI: rnd(LVL + TM * SE, 2), THRESH: rnd(Math.abs(LVL) - TM * SE, 2) };
})();

// ── fałszywa data: dni 5 … t0 − 5 okresu „przed”, ten sam model ──
export interface Fake { dates: number[]; jumps: number[]; count: number; p: number }
export function fakeDates(y: ArrayLike<number>, actual: number): Fake {
  const pre = Array.from(y).slice(0, DEPLOY), dates: number[] = [], jumps: number[] = [];
  for (let d = 5; d <= DEPLOY - 5; d++) { dates.push(d); jumps.push(fit(pre, d).level); }
  const count = jumps.filter((j) => Math.abs(j) >= Math.abs(actual) - 1e-12).length;
  return { dates, jumps, count, p: (1 + count) / (1 + jumps.length) };
}
export const FAKE = fakeDates(OBSERVED, MAIN.level);
export const P_LIMIT = 0.05;
/** Najmniejsza liczba fałszywych dat ze skokiem ≥ efektu, przy której karta zawodzi: (1 + c) / (1 + n) > P_LIMIT. */
export function fakeFailCount(n: number): number {
  let c = 1;
  while ((1 + c) / (1 + n) <= P_LIMIT + 1e-12) c++;
  return c;
}

// ── wrażliwość na okno: model z rytmem, sam skok, poprawka z r ──
export const BEFORE_W = [14, 21, 28, 35] as const, AFTER_W = [7, 14, 21] as const;
export interface Cell { before: number; after: number; level: number; half: number; lo: number; hi: number; zero: boolean }
export function windowGrid(y: readonly number[]): Cell[] {
  const out: Cell[] = [];
  for (const b of BEFORE_W) for (const a of AFTER_W) {
    const f = fit(y.slice(DEPLOY - b, DEPLOY + a), b, false), half = f.tq * f.seAdj;
    out.push({ before: b, after: a, level: f.level, half, lo: f.level - half, hi: f.level + half, zero: f.level - half <= 0 && f.level + half >= 0 });
  }
  return out;
}
export const GRID = windowGrid(OBSERVED);
/** Naiwne „średnia po − średnia przed” dla okien ±7 / ±14 / ±21 dni. */
export const NAIVE: readonly number[] = windowSensitivity(OBSERVED, DEPLOY, [...AFTER_W]).map((e) => e.effect);
export const gridRange = (g: readonly Cell[]): [number, number] => [Math.max(...g.map((c) => c.level)), Math.min(...g.map((c) => c.level))];

// ── świat: szeregi placebo (ziarno) i przełączniki ──
export const STREAM_PLACEBO = 2, STREAM_WORLDS = 4, STREAM_TASK = 5;
type Cfg = { level: number; trendPerDay: number; weeklyAmplitude: number; noiseSd: number; noiseAutocorrelation: number };
export const LOAD_CFG: Cfg = { level: 6.5, trendPerDay: 0.01, weeklyAmplitude: 0, noiseSd: 0.15, noiseAutocorrelation: 0.5 };
export const SESS_CFG: Cfg = { level: 600, trendPerDay: 0, weeklyAmplitude: 50, noiseSd: 25, noiseAutocorrelation: 0.3 };
export const HOL_CFG: Cfg = { level: 12.5, trendPerDay: -0.02, weeklyAmplitude: 1, noiseSd: 0.4, noiseAutocorrelation: 0.5 };
export const ARENA_CFG: Cfg = { level: 20.6, trendPerDay: -0.02, weeklyAmplitude: 1, noiseSd: 0.4, noiseAutocorrelation: 0.5 };
const series = (cfg: Cfg, r: Rng): number[] => Array.from(generateSeries({ points: DAYS, ...cfg }, r).value);
export interface Base { load: number[]; sess: number[]; hol: number[] }
export const drawBase = (r: Rng): Base => ({ load: series(LOAD_CFG, r.fork()), sess: series(SESS_CFG, r.fork()), hol: series(HOL_CFG, r.fork()) });
const BASES = new Map<number, Base>();
export function baseOf(seed: number): Base {
  let b = BASES.get(seed);
  if (!b) { b = drawBase(makeEnv(seed, {}).rng(STREAM_PLACEBO)); BASES.set(seed, b); }
  return b;
}

export const DRIVERS = -0.8, MEASURE = 0.4, CAMPAIGN = 150;
export interface WorldCfg { effect: number; drivers: boolean; measure: boolean; campaign: boolean; strength: number; imbalance: number }
export const WORLD0: WorldCfg = { effect: TRUE_EFFECT, drivers: false, measure: false, campaign: false, strength: 0, imbalance: 0 };
/** Obciążenie od ukrytej cechy = siła [ms] × nierównowaga [punkty] / 100; przesuwa skok Areny w dół. */
export const biasOf = (c: WorldCfg): number => (c.strength * c.imbalance) / 100;
export const arenaStep = (c: WorldCfg): number => c.effect + (c.drivers ? DRIVERS : 0) - biasOf(c);
const addStep = (y: readonly number[], s: number): number[] => y.map((v, t) => (t >= DEPLOY ? v + s : v));
export interface World { arena: number[]; load: number[]; sess: number[]; hol: number[] }
export function worldOf(base: Base, arenaNoChange: readonly number[], c: WorldCfg): World {
  return {
    arena: addStep(arenaNoChange, arenaStep(c)), load: addStep(base.load, c.measure ? MEASURE : 0),
    sess: addStep(base.sess, c.campaign ? CAMPAIGN : 0), hol: addStep(base.hol, c.drivers ? DRIVERS : 0),
  };
}

// ── pięć sprawdzianów z progiem zapisanym z góry ──
export const CHECK_IDS = ['data', 'ladowanie', 'sesje', 'hol', 'okno'] as const;
export type CheckId = (typeof CHECK_IDS)[number];
export interface Checks { main: Fit; fake: Fake; load: Fit; sess: Fit; hol: Fit; grid: Cell[]; pass: Record<CheckId, boolean>; failed: number }
export const placeboPass = (f: Fit, k: number): boolean => Math.abs(f.level) <= k * f.seAdj;
export const windowPass = (g: readonly Cell[], main: Fit): boolean => g.every((c) => c.level >= main.lo && c.level <= main.hi);
export function runChecks(w: World, k: number, band = false): Checks {
  const main = fit(w.arena, DEPLOY, true, band), fake = fakeDates(w.arena, main.level);
  const load = fit(w.load, DEPLOY, true, band), sess = fit(w.sess, DEPLOY, true, band), hol = fit(w.hol, DEPLOY, true, band), grid = windowGrid(w.arena);
  const pass: Record<CheckId, boolean> = { data: fake.p <= P_LIMIT, ladowanie: placeboPass(load, k), sesje: placeboPass(sess, k), hol: placeboPass(hol, k), okno: windowPass(grid, main) };
  return { main, fake, load, sess, hol, grid, pass, failed: CHECK_IDS.filter((id) => !pass[id]).length };
}

// ── 100 światów: nowe szumy wszystkich szeregów, te same przełączniki ──
export const WORLDS = 100, WORLDS_CHUNK = 10;
export const INDEPENDENT_FAIL = 1 - (1 - P_LIMIT) ** CHECK_IDS.length;   // 1 − 0,95⁵
export interface Tally { done: number; fails: number[]; any: number; flags: boolean[] }
export const TALLY0: Tally = { done: 0, fails: CHECK_IDS.map(() => 0), any: 0, flags: [] };
export function tallyChunk(c: WorldCfg, k: number, r: Rng, acc: Tally, runs: number): Tally {
  const out: Tally = { done: acc.done, fails: [...acc.fails], any: acc.any, flags: [...acc.flags] };
  for (let i = 0; i < runs; i++) {
    const ch = runChecks(worldOf(drawBase(r.fork()), series(ARENA_CFG, r.fork()), c), k);
    CHECK_IDS.forEach((id, j) => { if (!ch.pass[id]) out.fails[j]++; });
    if (ch.failed > 0) out.any++;
    out.flags.push(ch.failed > 0);
    out.done++;
  }
  return out;
}

// ── ukryta cecha ──
export const ULTRA_MS = 3, TRAIT_MS = 1, MAP_IMB = 40, MAP_STR = 7;
export const needed = (strength: number): number => rnd((SHOWN.THRESH / strength) * 100, 0);   // punkty procentowe
export const NEED_ULTRA = needed(ULTRA_MS), NEED_1MS = needed(TRAIT_MS);
export const HW = { before: 25, after: 26, weakMs: 25, otherMs: 18.4 };
export const HW_GAP = rnd(HW.weakMs - HW.otherMs, 1), HW_SHIFT = rnd(HW.after - HW.before, 0);
export const HW_BIAS = rnd((HW_GAP * HW_SHIFT) / 100, 2);
export const CHOICES_1MS = [rnd(NEED_1MS / 10, 0), NEED_ULTRA, NEED_1MS] as const;
export const TRAP1 = { strength: 3, imbalance: 25 };
export const TRAP1_BIAS = (TRAP1.strength * TRAP1.imbalance) / 100;

// ── dawka–efekt: build 1.7 w Tarasie (stałe ze specyfikacji) ──
export const DOSES = [10, 25, 50, 75, 100] as const;
export const DOSE_EFFECTS = [-0.15, -0.28, -0.62, -0.88, -1.21] as const;
export const COUNTER_EFFECTS = [-0.9, -0.95, -1.0, -0.9, -1.05] as const;
export const DOSE_FIT = doseResponse(DOSES.map((d) => d / 100), DOSE_EFFECTS);
export const COUNTER_FIT = doseResponse(DOSES.map((d) => d / 100), COUNTER_EFFECTS);

// ── predykcje ──
export const BUILD_ONLY = rnd(SHOWN.LVL - DRIVERS, 2);   // −1,20 − (−0,8)
export function buildVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - BUILD_ONLY);
  if (d <= 0.05 + 1e-9) return 'trafione';
  if (Math.abs(g - SHOWN.LVL) <= d) return 'daleko';      // „build zrobił całe −1,2”
  return d <= 0.2 + 1e-9 ? 'blisko' : 'daleko';
}
export function loadVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= 0.15 + 1e-9 || Math.abs(g - MEASURE) <= 0.05 + 1e-9) return 'trafione';   // odczyt albo rachunek „sama zmiana zapisu”
  if (Math.abs(g) <= d) return 'daleko';                  // „metryka placebo pokaże 0”
  return d <= 0.3 + 1e-9 ? 'blisko' : 'daleko';
}

// ── pułapka 3: dziesięć metryk placebo w świecie ze sterownikami (stały szereg, własne ziarno) ──
export const TRAP3_SEED = 3;
export const METRICS10: ReadonlyArray<{ name: string; gpu: boolean }> = [
  { name: 'klatka w Holu', gpu: true }, { name: 'klatka w Galerii', gpu: true }, { name: 'klatka w Warsztacie', gpu: true },
  { name: 'klatka w Tarasie', gpu: true }, { name: 'klatka w Tunelu', gpu: true }, { name: 'obciążenie GPU', gpu: true },
  { name: 'temperatura GPU', gpu: true }, { name: 'czas ładowania', gpu: false }, { name: 'liczba sesji', gpu: false }, { name: 'długość sesji', gpu: false },
];
export const METRIC_CFG: Cfg = { level: 0, trendPerDay: 0, weeklyAmplitude: 0, noiseSd: 0.3, noiseAutocorrelation: 0.5 };
export function metrics10(seed: number): Array<{ name: string; gpu: boolean; z: number; pass: boolean }> {
  const r = makeEnv(seed, {}).rng(6);
  return METRICS10.map((m) => {
    const f = fit(addStep(series(METRIC_CFG, r.fork()), m.gpu ? DRIVERS : 0), DEPLOY);
    const z = f.level / f.seAdj;
    return { ...m, z, pass: Math.abs(z) <= K_DEFAULT };
  });
}
export const DEFAULT_SEED_X = 219;   // placebo: ładowanie +0,02 s, Hol −0,03 ms → ze sterownikami zawodzi; kryteria w teście (przebieg domyślny)
