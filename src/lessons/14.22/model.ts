/**
 * Model 14.22: prognoza „trend × rytm tygodniowy” z sum tygodniowych, pas z przedziału predykcji regresji,
 * mnożniki dni tygodnia, porównanie z prognozą naiwną sezonową i Holtem–Wintersem, pasy serwerów.
 * Liczby pokazywane razem w jednym działaniu liczone są z ZAOKRĄGLONYCH składników (tak jak na ekranie).
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { tQuantile } from '../../stats/dist';
import { fitHoltWinters, trendSeasonRegression } from '../../stats/forecast';
import { linearRegression, predictLinear, simpleRegression } from '../../stats/models';
import { DEFAULT_SERVER_LOAD, drawServerLoad, type ServerLoadConfig } from '../../world/players';

export const STREAM_LOAD = 1, STREAM_TRAP = 2;
export const WEEK = 7, HIST_WEEKS = 20, HIST_DAYS = HIST_WEEKS * WEEK, HORIZON = 4, MAX_HORIZON = 8;
/** Dni świata: historia 20 tygodni + najdłuższy horyzont piaskownicy (8 tygodni). Jeden świat dla kroków, piaskownicy i „odsłoń przyszłość”. */
export const DAYS_ALL = HIST_DAYS + MAX_HORIZON * WEEK;
export const SERVERS = DEFAULT_SERVER_LOAD.servers, LEVEL = 0.95, SAT = 5, SUN = 6;
export const RHYTHM = DEFAULT_SERVER_LOAD.weekly;
export const DEFAULT_SEED_X = 366;
export const DOW = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'] as const;
export const DOW_SHORT = ['pn', 'wt', 'śr', 'czw', 'pt', 'sb', 'nd'] as const;

export const STEP_ORDER = ['historia', 'tygodnie', 'trend', 'pas', 'naiwna', 'dni', 'serwery', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const rnd = (x: number, d = 0): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────── kotwice ze specyfikacji (wartości oczekiwane, stałe zadań i predykcji) ─────────────
/** Typowe odchylenie reszt sum tygodniowych i pas jednego serwera z przykładów. */
export const A_SD = 160, A_SERVER_HALF = 160;
export const A_SUM_OF_HALVES = SERVERS * A_SERVER_HALF;
export const A_HALF_OF_SUM = rnd(Math.sqrt(SERVERS * A_SERVER_HALF ** 2));

// ───────────────────────────── świat ─────────────────────────────

export interface World {
  /** Suma serwerów w każdym dniu (DAYS_ALL dni) i sesje serwerów [serwer][dzień]. */
  total: number[];
  servers: number[][];
  /** Prawdziwa średnia sumy (bez szumu). */
  expected: number[];
}

export function drawWorld(rng: Rng, cfg: Partial<ServerLoadConfig> = {}, days = DAYS_ALL): World {
  const L = drawServerLoad({ ...cfg, days }, rng);
  const expected = Array.from({ length: days }, (_, d) => L.expected.reduce((a, s) => a + s[d], 0));
  return { total: Array.from(L.total), servers: L.sessions.map((s) => Array.from(s)), expected };
}
export const worldOf = (env: Env, cfg: Partial<ServerLoadConfig> = {}): World => drawWorld(env.rng(STREAM_LOAD), cfg);

export const weeklySums = (daily: readonly number[]): number[] =>
  Array.from({ length: Math.floor(daily.length / WEEK) }, (_, w) => daily.slice(w * WEEK, w * WEEK + WEEK).reduce((a, b) => a + b, 0));

// ───────────────────────────── analiza sum tygodniowych ─────────────────────────────

export interface Analysis {
  /** Numer pierwszego tygodnia historii, liczba tygodni, sumy tygodniowe i ich numery. */
  first: number;
  n: number;
  weekly: number[];
  weeks: number[];
  meanWeek: number;
  /** Suma kwadratów odchyleń numerów tygodni od średniej. */
  sxx: number;
  df: number;
  level: number;
  /** Pokazane (zaokrąglone) składniki: t (2 miejsca), poziom w tygodniu 0, nachylenie (1 miejsce), odchylenie reszt (całe). */
  t: number;
  levelR: number;
  slopeR: number;
  sdR: number;
  /** Prognozowane tygodnie, prognozy (całe), pierwiastki (3 miejsca), połowy pasu (całe). */
  fWeeks: number[];
  fc: number[];
  root: number[];
  half: number[];
  /** Prognoza naiwna sezonowa: suma ostatniego tygodnia; niedobór = prognoza trendu − naiwna. */
  naive: number;
  short: number[];
  /** Suma prognoz wszystkich tygodni horyzontu i jej połowa pasu. */
  sumFc: number;
  sumRoot: number;
  sumHalf: number;
  /** Suma odchyleń prognozowanych tygodni od średniego tygodnia (do wzoru pasu sumy). */
  sumDev: number;
  /** Mnożniki dni tygodnia (3 miejsca) i prognoza soboty pierwszego tygodnia horyzontu. */
  mult: number[];
  sat: number;
}

/** Linia trendu z pokazanych współczynników. */
export const trendAt = (a: Analysis, w: number): number => a.levelR + a.slopeR * w;

export function dayMultipliers(daily: readonly number[]): number[] {
  const n = Math.floor(daily.length / WEEK), acc = new Array<number>(WEEK).fill(0);
  for (let w = 0; w < n; w++) {
    const m = daily.slice(w * WEEK, w * WEEK + WEEK).reduce((a, b) => a + b, 0) / WEEK;
    for (let d = 0; d < WEEK; d++) acc[d] += m > 0 ? daily[w * WEEK + d] / m : 1;
  }
  return acc.map((v) => rnd(v / n, 3));
}

/** Analiza historii (pełne tygodnie, pierwszy dzień = poniedziałek tygodnia `first`). */
export function analyze(daily: readonly number[], first = 0, horizon = HORIZON, level = LEVEL): Analysis {
  const weekly = weeklySums(daily), n = weekly.length;
  const weeks = weekly.map((_, i) => first + i);
  const reg = simpleRegression(weeks, weekly);
  const meanWeek = first + (n - 1) / 2, sxx = (n * (n * n - 1)) / 12, df = n - 2;
  const t = rnd(tQuantile(1 - (1 - level) / 2, df), 2);
  const levelR = rnd(reg.intercept), slopeR = rnd(reg.slope, 1), sdR = rnd(reg.residualSd);
  const end = first + n;
  const fWeeks = Array.from({ length: horizon }, (_, i) => end + i);
  const fc = fWeeks.map((w) => rnd(levelR + slopeR * w));
  const root = fWeeks.map((w) => rnd(Math.sqrt(1 + 1 / n + (w - meanWeek) ** 2 / sxx), 3));
  const half = root.map((r) => rnd(t * sdR * r));
  const naive = weekly[n - 1];
  const sumDev = fWeeks.reduce((a, w) => a + (w - meanWeek), 0);
  const sumRoot = rnd(Math.sqrt(horizon + (horizon * horizon) / n + sumDev ** 2 / sxx), 3);
  const mult = dayMultipliers(daily);
  return {
    first, n, weekly, weeks, meanWeek, sxx, df, level, t, levelR, slopeR, sdR, fWeeks, fc, root, half,
    naive, short: fc.map((f) => f - naive), sumFc: fc.reduce((a, b) => a + b, 0), sumRoot, sumHalf: rnd(t * sdR * sumRoot), sumDev,
    mult, sat: rnd((fc[0] / WEEK) * mult[SAT]),
  };
}

/** Prognoza dzienna: prognoza tygodnia / 7 × mnożnik dnia. */
export const dailyForecast = (a: Analysis): number[] =>
  a.fc.flatMap((f) => a.mult.map((m) => (f / WEEK) * m));

/**
 * Pas dzienny: względna szerokość z regresji „trend + dzień tygodnia” na logarytmie (przedział nowej obserwacji),
 * nałożona na prognozę dzienną z tygodni. Zwraca dolny i górny koniec.
 */
export function dailyBand(daily: readonly number[], a: Analysis): { lower: number[]; upper: number[] } {
  const f = trendSeasonRegression(daily.map((v) => Math.log(Math.max(1, v))), WEEK, a.fc.length * WEEK, a.level).forecast;
  const mean = dailyForecast(a);
  return {
    lower: mean.map((m, i) => m * Math.exp(f.lower[i] - f.mean[i])),
    upper: mean.map((m, i) => m * Math.exp(f.upper[i] - f.mean[i])),
  };
}

export const naiveDaily = (daily: readonly number[], horizonWeeks: number): number[] =>
  Array.from({ length: horizonWeeks * WEEK }, (_, i) => daily[daily.length - WEEK + (i % WEEK)]);

export function hwDaily(daily: readonly number[], horizonWeeks: number, level = LEVEL): { mean: number[]; lower: number[]; upper: number[] } {
  const f = fitHoltWinters(daily, WEEK, horizonWeeks * WEEK, level).forecast;
  return { mean: Array.from(f.mean), lower: Array.from(f.lower), upper: Array.from(f.upper) };
}

/** Holt–Winters wobec modelu z tygodni: sumy horyzontu i różnica względna (HW / nasz − 1). */
export function hwVsTrend(daily: readonly number[], a: Analysis): { hwSum: number; rel: number } {
  const hwSum = rnd(hwDaily(daily, a.fc.length).mean.reduce((s, v) => s + v, 0));
  return { hwSum, rel: hwSum / a.sumFc - 1 };
}

// ───────────────────────────── serwery ─────────────────────────────

export interface ServerPart {
  /** Sumy tygodniowe serwerów [serwer][tydzień], prognozy pierwszego tygodnia horyzontu, odchylenia reszt i połowy pasu. */
  weekly: number[][];
  /** Prognozy serwerów na wszystkie tygodnie horyzontu (do rysowania). */
  line: number[][];
  fc: number[];
  sd: number[];
  half: number[];
  /** Suma pasów i pas sumy (pierwiastek z sumy kwadratów pasów). */
  sumOfHalves: number;
  halfOfSum: number;
}

export function serverPart(serversDaily: readonly (readonly number[])[], a: Analysis): ServerPart {
  const weekly = serversDaily.map((s) => weeklySums(s));
  const regs = weekly.map((w) => simpleRegression(a.weeks, w));
  const line = regs.map((r) => a.fWeeks.map((w) => r.intercept + r.slope * w));
  const fc = line.map((l) => rnd(l[0]));
  const sd = regs.map((r) => rnd(r.residualSd));
  const half = sd.map((s) => rnd(a.t * s * a.root[0]));
  return { weekly, line, fc, sd, half, sumOfHalves: half.reduce((x, y) => x + y, 0), halfOfSum: rnd(Math.sqrt(half.reduce((x, y) => x + y * y, 0))) };
}

// ───────────────────────────── cały przebieg kroków ─────────────────────────────

export interface Full {
  a: Analysis;
  day: number[];
  band: { lower: number[]; upper: number[] };
  naiveDay: number[];
  hw: number[];
  hwSum: number;
  hwRel: number;
  srv: ServerPart;
}

/** Wszystko, co kroki pokazują, z historii (20 tygodni sumy i serwerów). */
export function fullAnalysis(total: readonly number[], servers: readonly (readonly number[])[]): Full {
  const a = analyze(total);
  const hw = hwDaily(total, HORIZON).mean;
  const hwSum = rnd(hw.reduce((s, v) => s + v, 0));
  return {
    a, day: dailyForecast(a), band: dailyBand(total, a), naiveDay: naiveDaily(total, HORIZON), hw, hwSum, hwRel: hwSum / a.sumFc - 1,
    srv: serverPart(servers, a),
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

export type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Krok 5: o ile naiwna zaniży ostatni tydzień. Nazwane pomyłki: „jeden tydzień trendu” i „zero”. */
export const NAIVE_HIT = 150, NAIVE_NEAR = 450;
export function naiveVerdict(g: number, truth: number, slope: number): Verdict {
  const d = Math.abs(g - truth);
  if (d <= NAIVE_HIT) return 'trafione';
  if (Math.abs(g - slope) < d || Math.abs(g) < d) return 'daleko';
  return d <= NAIVE_NEAR ? 'blisko' : 'daleko';
}

/** Zadanie 4: ile razy szerszy pas ostatniego tygodnia horyzontu przy krótkiej historii (to samo odchylenie reszt). */
export const SHORT_WEEKS = 6;
export function bandFactor(nWeeks: number, week: number, level = LEVEL): { t: number; root: number; mult: number } {
  const first = HIST_WEEKS - nWeeks, mean = first + (nWeeks - 1) / 2, sxx = (nWeeks * (nWeeks * nWeeks - 1)) / 12;
  const t = rnd(tQuantile(1 - (1 - level) / 2, nWeeks - 2), 2), root = rnd(Math.sqrt(1 + 1 / nWeeks + (week - mean) ** 2 / sxx), 3);
  return { t, root, mult: rnd(t * root, 2) };
}
export const LAST_WEEK = HIST_WEEKS + HORIZON - 1;
export const F_SHORT = bandFactor(SHORT_WEEKS, LAST_WEEK), F_LONG = bandFactor(HIST_WEEKS, LAST_WEEK);
export const BAND_RATIO = rnd(F_SHORT.mult / F_LONG.mult, 2);
/** Pomyłka: pierwiastek z (20 / 6) — „mniej danych, więc pas szerszy jak błąd średniej”. */
export const BAND_RATIO_SQRT = rnd(Math.sqrt(HIST_WEEKS / SHORT_WEEKS), 2);

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 2: trzy sposoby na trend sum tygodniowych. */
export type TrendKind = 'prosta' | 'wielomian' | 'ostatnie';
export const LAST_FEW = 3, POLY_DEG = 4;
export function trendFit(weekly: readonly number[], kind: TrendKind, horizon = HORIZON): { fitted: number[]; from: number; forecast: number[]; rmse: number } {
  const n = weekly.length, fWeeks = Array.from({ length: horizon }, (_, i) => n + i);
  if (kind === 'wielomian') {
    const u = (w: number): number => (w - (n - 1) / 2) / 10;
    const cols = (ws: readonly number[]): Float64Array[] => Array.from({ length: POLY_DEG }, (_, p) => Float64Array.from(ws, (w) => u(w) ** (p + 1)));
    const ws = weekly.map((_, i) => i);
    const fit = linearRegression(cols(ws), weekly);
    const pred = predictLinear(fit, cols(fWeeks));
    return { fitted: Array.from(fit.fitted), from: 0, forecast: Array.from(pred.mean), rmse: Math.sqrt(fit.residuals.reduce((s, r) => s + r * r, 0) / n) };
  }
  const from = kind === 'ostatnie' ? n - LAST_FEW : 0;
  const ws = Array.from({ length: n - from }, (_, i) => from + i), ys = weekly.slice(from);
  const reg = simpleRegression(ws, ys);
  const fitted = ws.map((w) => reg.intercept + reg.slope * w);
  return { fitted, from, forecast: fWeeks.map((w) => reg.intercept + reg.slope * w), rmse: Math.sqrt(ys.reduce((s, y, i) => s + (y - fitted[i]) ** 2, 0) / ys.length) };
}

/** Pułapka 3: model z różnicą (addytywny) albo z mnożnikiem (jak w kroku 6: trend z sum tygodniowych / 7 × mnożnik dnia); reszty historii i prognoza. */
export type RhythmKind = 'roznica' | 'mnoznik';
export function rhythmFit(daily: readonly number[], kind: RhythmKind, horizonDays = WEEK): { residuals: number[]; forecast: number[] } {
  if (kind === 'roznica') {
    const f = trendSeasonRegression(daily, WEEK, horizonDays);
    return { residuals: Array.from(f.residuals), forecast: Array.from(f.forecast.mean) };
  }
  // tak jak krok 6: trend z sum tygodniowych / 7 × mnożnik dnia tygodnia
  const a = analyze(daily, 0, Math.ceil(horizonDays / WEEK));
  const fitted = daily.map((_, i) => ((a.levelR + a.slopeR * Math.floor(i / WEEK)) / WEEK) * a.mult[i % WEEK]);
  return { residuals: daily.map((v, i) => v - fitted[i]), forecast: dailyForecast(a).slice(0, horizonDays) };
}

/** Pułapka 1: wiele światów — czy prawdziwa suma Stacji w tygodniu 20 wpada w ± pas sumy i ± suma pasów. */
export interface Coverage { runs: number; inSum: number; inSumOfHalves: number }
export function coverageRun(rng: Rng, runs: number, prev: Coverage = { runs: 0, inSum: 0, inSumOfHalves: 0 }): Coverage {
  let { inSum, inSumOfHalves } = prev;
  for (let r = 0; r < runs; r++) {
    const w = drawWorld(rng.fork(), {}, HIST_DAYS + WEEK);
    const a = analyze(w.total.slice(0, HIST_DAYS), 0, 1);
    const srv = serverPart(w.servers.map((s) => s.slice(0, HIST_DAYS)), a);
    const actual = w.total.slice(HIST_DAYS).reduce((x, y) => x + y, 0);
    const fcSum = srv.fc.reduce((x, y) => x + y, 0), err = Math.abs(actual - fcSum);
    if (err <= srv.halfOfSum) inSum++;
    if (err <= srv.sumOfHalves) inSumOfHalves++;
  }
  return { runs: prev.runs + runs, inSum, inSumOfHalves };
}
