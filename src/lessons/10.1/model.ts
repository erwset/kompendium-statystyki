/**
 * Lekcja 10.1 — model: szereg godzinowy liczby sesji (generateSeries), prawda bez losowania
 * i rozkład dwurytmowy z kroków (trend 2 × 168 → rytm dobowy → rytm tygodniowy → reszta).
 * Bez tekstów; wartości „pokazane” liczone z zaokrąglonych składników, żeby wzory się sumowały.
 */
import type { Env } from '../../engine/types';
import { variance } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { classicalDecomposition } from '../../stats/timeseries';
import { DAILY_PATTERN, WEEKLY_PATTERN, generateHourlySessions, generateSeries, type SeriesConfig } from '../../world';

export const HOURS = 672, DAY_H = 24, WEEK_H = 168, HALF = 84, DAYS = 28, WEEK_D = 7;
/** Trend istnieje od godziny T0 do T1 włącznie (21 pełnych dób). */
export const T0 = HALF, T1 = HOURS - 1 - HALF;
export const WIN_HOURS = T1 - T0 + 1, WIN_DAYS = WIN_HOURS / DAY_H, PER_WEEKDAY = WIN_HOURS / WEEK_D;
export const STREAM = 1, DEFAULT_SEED_X = 279;   // kryteria: test „przebieg domyślny”
export const LEVEL = 100, SLOPE = 1, WEEKLY_AMP = 20, DAILY_AMP = 50, NOISE_SD = 8, NOISE_PHI = 0.3;
export const CFG: Partial<SeriesConfig> = {
  granularity: 'hour', points: HOURS, startWeekday: 0, level: LEVEL, trendPerDay: SLOPE, weeklyAmplitude: WEEKLY_AMP,
  dailyAmplitude: DAILY_AMP, noiseSd: NOISE_SD, noiseAutocorrelation: NOISE_PHI, label: 'sesje na godzinę', unit: 'sesji',
};
/** Przekroje: sobota dnia 26 o 20:00 (prawda), poniedziałek dnia 14 o północy (trend), sobota dnia 19 o 20:00 (rytmy). */
export const SAT = 5, MON = 0, PEAK_H = 20, LOW_H = 3;
export const CUT_TRUTH = 26 * DAY_H + PEAK_H, CUT_TREND = 14 * DAY_H, CUT_EST = 19 * DAY_H + PEAK_H;
export const STEP_ORDER = ['szereg', 'zloz-prawde', 'trend', 'odejmij', 'dobowy', 'tygodniowy', 'reszta', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const dayOf = (t: number): number => t / DAY_H;
export const hourOf = (t: number): number => t % DAY_H;
export const weekdayOf = (t: number): number => Math.floor(t / DAY_H) % WEEK_D;
export const r1 = (x: number): number => Math.round(x * 10) / 10;
export const r2 = (x: number): number => Math.round(x * 100) / 100;
export const inWindow = (t: number): boolean => t >= T0 && t <= T1;

export interface Truth { trend: number[]; weekly: number[]; daily: number[]; expected: number[] }
/** Prawda bez losowania (te same wzory co generator): trend = poziom + nachylenie × dzień (+ skok), rytmy z wzorów. */
export function truthParts(slope = SLOPE, weeklyAmp = WEEKLY_AMP, dailyAmp = DAILY_AMP, step: { at: number; size: number } | null = null): Truth {
  const trend: number[] = [], weekly: number[] = [], daily: number[] = [], expected: number[] = [];
  for (let t = 0; t < HOURS; t++) {
    trend.push(LEVEL + slope * dayOf(t) + (step && t >= step.at ? step.size : 0));
    weekly.push(weeklyAmp * WEEKLY_PATTERN[weekdayOf(t)]);
    daily.push(dailyAmp * DAILY_PATTERN[hourOf(t)]);
    expected.push(trend[t] + weekly[t] + daily[t]);
  }
  return { trend, weekly, daily, expected };
}
export const TRUTH = truthParts();

/** Szereg z kroków: 672 godziny, od ziarna zależy tylko szum. */
export function drawSeries(env: Env, cfg: Partial<SeriesConfig> = CFG): number[] {
  return Array.from(generateSeries(cfg, env.rng(STREAM)).value);
}
/** Ruch, w którym rytm mnoży się przez rosnący poziom (bez szumu albo z Poissonem). */
export function multiplicativeRate(growth: number): number[] {
  return Array.from(generateHourlySessions({ days: DAYS, sessionsPerDay: SESSIONS_PER_DAY, growthPerDay: growth }, new Rng(0)).rate);   // rate nie zależy od losowania
}
export function multiplicativeCounts(env: Env, growth: number): number[] {
  return Array.from(generateHourlySessions({ days: DAYS, sessionsPerDay: SESSIONS_PER_DAY, growthPerDay: growth }, env.rng(STREAM)).count);
}
export const SESSIONS_PER_DAY = 2400, TRAP_GROWTH = 0.03;

export interface Decomp {
  trend: number[]; dev: number[];                          // NaN poza oknem
  daily: number[]; weekly: number[];                       // wyśrodkowane rytmy (24 i 7 liczb)
  dailySum: number[]; dailyRawMean: number;                // suma odchyleń o godzinie h (21 dób) i średnia 24 surowych średnich
  weeklySum: number[]; weeklyRawMean: number;              // suma (odchylenie − rytm dobowy) w dniu tygodnia (72 godziny)
  resid: number[];                                         // NaN poza oknem
  slope: number;                                           // nachylenie trendu: sesje/h na dzień
}
const cache = new WeakMap<object, Decomp>();
/** Rozkład z kroków 3–7. */
export function decompose(y: readonly number[]): Decomp {
  const hit = cache.get(y);
  if (hit) return hit;
  const trend = Array.from(classicalDecomposition(y, WEEK_H).trend);
  const dev = y.map((v, t) => v - trend[t]);
  const dailySum = Array.from({ length: DAY_H }, () => 0), weeklySum = Array.from({ length: WEEK_D }, () => 0);
  for (let t = T0; t <= T1; t++) dailySum[hourOf(t)] += dev[t];
  const rawD = dailySum.map((s) => s / WIN_DAYS), dailyRawMean = rawD.reduce((a, b) => a + b, 0) / DAY_H;
  const daily = rawD.map((v) => v - dailyRawMean);
  for (let t = T0; t <= T1; t++) weeklySum[weekdayOf(t)] += dev[t] - daily[hourOf(t)];
  const rawW = weeklySum.map((s) => s / PER_WEEKDAY), weeklyRawMean = rawW.reduce((a, b) => a + b, 0) / WEEK_D;
  const weekly = rawW.map((v) => v - weeklyRawMean);
  const resid = y.map((v, t) => v - trend[t] - daily[hourOf(t)] - weekly[weekdayOf(t)]);
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let t = T0; t <= T1; t++) { const x = dayOf(t); sx += x; sy += trend[t]; sxx += x * x; sxy += x * trend[t]; }
  const slope = (WIN_HOURS * sxy - sx * sy) / (WIN_HOURS * sxx - sx * sx);
  const out = { trend, dev, daily, weekly, dailySum, dailyRawMean, weeklySum, weeklyRawMean, resid, slope };
  cache.set(y, out);
  return out;
}

/** Rytm dobowy o godzinie h tak, jak pokazuje wzór: suma (1 miejsce) / 21 − średnia surowych średnich (2 miejsca). */
export const dailyShown = (d: Decomp, h: number): number => r1(d.dailySum[h]) / WIN_DAYS - r2(d.dailyRawMean);
/** Rytm tygodniowy dnia k tak, jak pokazuje wzór: suma (1 miejsce) / 72 − średnia surowych średnich (2 miejsca). */
export const weeklyShown = (d: Decomp, k: number): number => r1(d.weeklySum[k]) / PER_WEEKDAY - r2(d.weeklyRawMean);
/** Składniki na przekroju t (pokazane, 1 miejsce) i reszta z nich: szereg − trend − dobowy − tygodniowy. */
export function cutShown(y: readonly number[], d: Decomp, t: number): { y: number; trend: number; daily: number; weekly: number; resid: number } {
  const yy = r1(y[t]), tr = r1(d.trend[t]), da = r1(dailyShown(d, hourOf(t))), we = r1(weeklyShown(d, weekdayOf(t)));
  return { y: yy, trend: tr, daily: da, weekly: we, resid: r1(yy - tr - da - we) };
}
/** Trend w godzinie t jako „suma z wagami / 168” (suma pokazana z 1 miejscem). */
export function trendSumAt(y: readonly number[], t: number): number {
  let s = 0;
  for (let j = -HALF; j <= HALF; j++) s += (Math.abs(j) === HALF ? 0.5 : 1) * y[t + j];
  return s;
}

export interface Spread { sd: number[]; varShown: number[]; total: number; shares: number[] }
/**
 * Rozrzut składników w 21 dobach, gdzie istnieje trend: [dobowy, tygodniowy, trend, reszta].
 * fromShown = true: udziały z pokazanych (całkowitych) wariancji, żeby tabela kroku sumowała się z ekranu;
 * false: z niezaokrąglonych (skala logarytmu, gdzie wszystkie wariancje są poniżej 0,5).
 */
function spreadOf(parts: number[][], extraVar: number | null = null, fromShown = true): Spread {
  const vars = parts.map((p) => variance(p, 0));
  if (extraVar !== null) vars.push(extraVar);
  const varShown = vars.map((v) => Math.round(v)), total = varShown.reduce((a, b) => a + b, 0);
  const base = fromShown ? varShown : vars, sum = base.reduce((a, b) => a + b, 0);
  return { sd: vars.map(Math.sqrt), varShown, total, shares: base.map((v) => (sum > 0 ? v / sum : 0)) };
}
const windowOf = (f: (t: number) => number): number[] => Array.from({ length: WIN_HOURS }, (_, i) => f(T0 + i));
export function spreadEstimated(d: Decomp, fromShown = true): Spread {
  return spreadOf([windowOf((t) => d.daily[hourOf(t)]), windowOf((t) => d.weekly[weekdayOf(t)]), windowOf((t) => d.trend[t]), windowOf((t) => d.resid[t])], null, fromShown);
}
export function spreadTruth(truth: Truth = TRUTH, noiseSd = NOISE_SD): Spread {
  return spreadOf([windowOf((t) => truth.daily[t]), windowOf((t) => truth.weekly[t]), windowOf((t) => truth.trend[t])], noiseSd * noiseSd);
}
export const TRUTH_SPREAD = spreadTruth();
/** Odsetek całkowity (jak w tabeli): udział × 100 zaokrąglony. */
export const pctOf = (share: number): number => Math.round(share * 100);
export const residSd = (d: Decomp): number => Math.sqrt(variance(windowOf((t) => d.resid[t]), 0));
export function maxTrendError(d: Decomp, truth: Truth = TRUTH): number {
  let m = 0;
  for (let t = T0; t <= T1; t++) m = Math.max(m, Math.abs(d.trend[t] - truth.trend[t]));
  return m;
}

/** Okno 2 × 24 na prawdzie: o ile linia odstaje od trendu (rytm tygodniowy zostaje). */
export const DAY_WINDOW_LEFT: [number, number] = (() => {
  const ma = classicalDecomposition(TRUTH.expected, DAY_H).trend;
  let lo = Infinity, hi = -Infinity;
  for (let t = DAY_H / 2; t < HOURS - DAY_H / 2; t++) { const e = ma[t] - TRUTH.trend[t]; lo = Math.min(lo, e); hi = Math.max(hi, e); }
  return [lo, hi];
})();

/** Pułapka 1: trend „dociągnięty” do końców średnią z dostępnych godzin (wagi ½ tylko tam, gdzie okno pełne z tej strony). */
export function partialTrend(y: readonly number[]): number[] {
  return y.map((_, t) => {
    const lo = Math.max(0, t - HALF), hi = Math.min(HOURS - 1, t + HALF);
    let s = 0, w = 0;
    for (let i = lo; i <= hi; i++) {
      const wi = (i === t - HALF || i === t + HALF) ? 0.5 : 1;
      s += wi * y[i]; w += wi;
    }
    return s / w;
  });
}

/** Średnia reszty o 20:00 w pierwszych i ostatnich 7 dobach okna. */
export function eveningResid(d: Decomp): [number, number] {
  let a = 0, na = 0, b = 0, nb = 0;
  for (let t = T0; t <= T1; t++) {
    if (hourOf(t) !== PEAK_H) continue;
    if (t < T0 + WEEK_H) { a += d.resid[t]; na++; }
    if (t > T1 - WEEK_H) { b += d.resid[t]; nb++; }
  }
  return [a / na, b / nb];
}
/** Warstwy do rysowania (po 672 liczby; NaN tam, gdzie składnika nie ma). */
export interface Layers { y: readonly number[]; d: Decomp; trend: number[]; weekly: number[]; daily: number[]; resid: number[]; dev: number[]; devNoDaily: number[]; truthResid: number[] }
const layerCache = new WeakMap<object, Layers>();
export function layersOf(y: readonly number[], truth: Truth = TRUTH): Layers {
  const hit = layerCache.get(y);
  if (hit && truth === TRUTH) return hit;
  const d = decompose(y);
  const daily = y.map((_, t) => d.daily[hourOf(t)]), weekly = y.map((_, t) => d.weekly[weekdayOf(t)]);
  const out: Layers = {
    y, d, trend: d.trend, weekly, daily, resid: d.resid, dev: d.dev, devNoDaily: d.dev.map((v, t) => v - daily[t]),
    truthResid: y.map((v, t) => v - truth.expected[t]),
  };
  if (truth === TRUTH) layerCache.set(y, out);
  return out;
}
export const maxAbsResid = (d: Decomp): number => {
  let m = 0;
  for (let t = T0; t <= T1; t++) m = Math.max(m, Math.abs(d.resid[t]));
  return m;
};
