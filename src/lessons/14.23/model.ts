/**
 * Model lekcji 14.23 — ocena prognoz na historii.
 * Świat: liczba sesji na godzinę serwera 4 (generateHourlySessions, 56 dób). Trzy prognozy:
 *   A — naiwna sezonowa (ta sama godzina wczoraj), B — Holt–Winters z rytmem godzin tygodnia (okres 168),
 *   C — „model zespołu”: prognoza B, w nocy (godziny 0–8) zastąpiona udziałem godziny w dobie z historii
 *       zaniżonym o jedną sesję, wieczorem (18–21) ściągnięta w dół, z pasem zwężonym mnożnikiem.
 * Kroki 3–8 używają stałych z raportu oceny (tabela sześciu godzin, porównanie dzień po dniu, pokrycie).
 */
import type { Env } from '../../engine/types';
import { tSf } from '../../stats/dist';
import {
  accuracyMeasures, bandCoverage, compareForecastErrors, fitHoltWinters, holtWintersForecaster, rollingOriginEvaluation,
  seasonalNaiveForecaster, type Forecaster, type PointForecast, type RollingEvaluation,
} from '../../stats/forecast';
import { generateHourlySessions } from '../../world';

export const DAYS = 56, EVAL_DAYS = 28, HOURS = 24, WEEK = 168, SESSIONS_PER_DAY = 1200, LEVEL = 0.95;
/** Górny koniec suwaka „mnożnik pasa C” (przesunięta prognoza C potrzebuje bardzo szerokiego pasa, żeby objąć 95%). */
export const C_MULT_MAX = 3;
export const C_BAND = 0.55, C_EVENING = 0.7, NIGHT_END = 8, EVENING_FROM = 18, EVENING_TO = 21;
export const STREAM_WORLD = 1, DEFAULT_SEED_X = 11;
export const EVAL_HOURS = EVAL_DAYS * HOURS;

export const STEP_ORDER = ['uczace', 'okno', 'mae', 'mape', 'male', 'naiwna', 'przypadek', 'pokrycie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type MethodId = 'A' | 'B' | 'C';
export const METHODS: readonly MethodId[] = ['A', 'B', 'C'];
export const METHOD_NAME: Record<MethodId, string> = { A: 'naiwna sezonowa', B: 'Holt–Winters', C: 'model zespołu' };

export const isNight = (hour: number): boolean => hour <= NIGHT_END;
export const isEvening = (hour: number): boolean => hour >= EVENING_FROM && hour <= EVENING_TO;
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ─────────────────────────── stałe z raportu oceny (kroki 3–8) ───────────────────────────

export const SIX_HOURS = [4, 7, 10, 14, 18, 20] as const;
export const SIX_TRUTH = [3, 8, 35, 55, 95, 120] as const;
export const SIX_FC: Record<MethodId, readonly number[]> = { A: [6, 5, 41, 48, 104, 109], B: [5, 10, 33, 57, 98, 117], C: [3, 8, 34, 64, 82, 104] };
/** Godziny „nocne” w tabeli: prawda poniżej tego progu. */
export const NIGHT_CUT = 30;
export const absErr6 = (m: MethodId): number[] => SIX_TRUTH.map((t, i) => Math.abs(t - SIX_FC[m][i]));
/** Błędy procentowe godzin zaokrąglone do 0,1 punktu — tak, jak je pokazujemy. */
export const pctErr6 = (m: MethodId): number[] => SIX_TRUTH.map((t, i) => round((Math.abs(t - SIX_FC[m][i]) / t) * 100, 1));
export const dayIdx6 = SIX_TRUTH.map((t, i) => (t >= NIGHT_CUT ? i : -1)).filter((i) => i >= 0);
export const mae6 = (m: MethodId): number => mean(absErr6(m));
export const mape6 = (m: MethodId, dayOnly = false): number => {
  const p = pctErr6(m), sel = dayOnly ? dayIdx6.map((i) => p[i]) : p;
  return pctSum6(m, dayOnly) / sel.length;
};
/** Suma pokazanych błędów procentowych (jedno miejsce, bez śmieci zmiennoprzecinkowych). */
export const pctSum6 = (m: MethodId, dayOnly = false): number => {
  const p = pctErr6(m);
  return round((dayOnly ? dayIdx6.map((i) => p[i]) : p).reduce((a, b) => a + b, 0), 1);
};
/** MAE z dwoma miejscami (jak w tabeli) i stosunek liczony z pokazanych liczb. */
export const mae6Shown = (m: MethodId): number => round(mae6(m), 2);
export const rel6 = (m: MethodId): number => mae6Shown(m) / mae6Shown('A');

/** Porównanie dzień po dniu (28 dób): średnia i odchylenie różnicy dziennego MAE (A − druga prognoza). */
export const DAILY_DIFF: Record<'B' | 'C', { mean: number; sd: number }> = { B: { mean: 3.8, sd: 1.9 }, C: { mean: 0.4, sd: 2.6 } };
export const SQRT_DAYS = round(Math.sqrt(EVAL_DAYS), 2);
/** Błąd średniej różnicy z dwoma miejscami; z liczone z pokazanych liczb (średnia / błąd). */
export const dmSe = (m: 'B' | 'C'): number => round(DAILY_DIFF[m].sd / SQRT_DAYS, 2);
export const dmZ = (m: 'B' | 'C'): number => DAILY_DIFF[m].mean / dmSe(m);
/** p z rozkładu t o (liczba dób − 1) stopniach swobody (test t dla par). */
export const dmP = (m: 'B' | 'C'): number => 2 * tSf(Math.abs(dmZ(m)), EVAL_DAYS - 1);
/** z pokazujemy z jednym miejscem po przecinku (B i C tak samo). */
export const DM_DIGITS = 1;

/** Pokrycie pasów 95% w raporcie: godziny w pasie z 672. */
export const COVER: Record<MethodId, { inside: number; below: number; above: number }> = {
  A: { inside: 640, below: 15, above: 17 }, B: { inside: 630, below: 19, above: 23 }, C: { inside: 482, below: 41, above: 149 },
};
export const coverShare = (m: MethodId): number => COVER[m].inside / EVAL_HOURS;
export const EXPECTED_IN = LEVEL * EVAL_HOURS;
export const HIT_SD = round(Math.sqrt(EVAL_HOURS * (1 - LEVEL) * LEVEL), 2);
/** Zasięg błędu (19 z 20) = dwa typowe rozrzuty (karta, rozdz. 7). */
export const HIT_K = 2;
export const HIT_MARGIN = round(HIT_K * HIT_SD, 1);

// ─────────────────────────── świat ───────────────────────────

export interface WorldOptions { spd: number; evalDays: number; horizon: number; cMult: number; hw: { alpha: number; beta: number; gamma: number } | null }
export const DEFAULT_OPTIONS: WorldOptions = { spd: SESSIONS_PER_DAY, evalDays: EVAL_DAYS, horizon: HOURS, cMult: C_BAND, hw: null };

/** „Model zespołu” jako Forecaster: B w nocy zastąpiony udziałem godziny z historii minus jedna sesja, wieczór ściągnięty w dół, pas zwężony. */
export function teamForecaster(alpha: number, beta: number, gamma: number, mult: number): Forecaster {
  const base = holtWintersForecaster(WEEK, alpha, beta, gamma);
  return (history, horizon, level): PointForecast => {
    const full = base(history, Math.max(horizon, HOURS), level);
    const n = history.length;
    const byHour = new Array<number>(HOURS).fill(0);
    let total = 0;
    for (let t = 0; t < n; t++) {
      byHour[t % HOURS] += history[t];
      total += history[t];
    }
    let day = 0;
    for (let j = 0; j < HOURS; j++) day += full.mean[j];
    const mean = new Float64Array(horizon), lower = new Float64Array(horizon), upper = new Float64Array(horizon);
    for (let j = 0; j < horizon; j++) {
      const hour = (n + j) % HOURS;
      let v = full.mean[j];
      if (isNight(hour)) v = Math.max(1, Math.round(total > 0 ? (byHour[hour] / total) * day : v) - 1);
      if (isEvening(hour)) v *= C_EVENING;
      const half = ((full.upper[j] - full.lower[j]) / 2) * mult;
      mean[j] = v;
      lower[j] = v - half;
      upper[j] = v + half;
    }
    return { mean, lower, upper };
  };
}

export interface Evaluation {
  y: number[];
  initial: number;
  alpha: number; beta: number; gamma: number;
  /** Dopasowanie B do pierwszego okna (prognozy jednokrokowe; NaN w pierwszym tygodniu). */
  fitted: Float64Array;
  ev: RollingEvaluation;
}

const cache = new Map<string, Evaluation>();
/** Ocena kroczącym oknem dla ziarna i ustawień (pamięć podręczna: ta sama para → ten sam wynik). */
export function worldEval(env: Env, opts: WorldOptions = DEFAULT_OPTIONS): Evaluation {
  const key = JSON.stringify([env.seed, opts]);
  const hit = cache.get(key);
  if (hit) return hit;
  const y = Array.from(generateHourlySessions({ days: DAYS, sessionsPerDay: opts.spd }, env.rng(STREAM_WORLD)).count);
  const initial = (DAYS - opts.evalDays) * HOURS;
  const fit = fitHoltWinters(y.slice(0, initial), WEEK, 1, LEVEL);
  const p = opts.hw ?? { alpha: fit.alpha, beta: fit.beta, gamma: fit.gamma };
  const ev = rollingOriginEvaluation(y, [
    { name: 'A', forecaster: seasonalNaiveForecaster(HOURS) },
    { name: 'B', forecaster: holtWintersForecaster(WEEK, p.alpha, p.beta, p.gamma) },
    { name: 'C', forecaster: teamForecaster(p.alpha, p.beta, p.gamma, opts.cMult) },
  ], { initial, horizon: opts.horizon, step: HOURS, period: HOURS, level: LEVEL });
  const out: Evaluation = { y, initial, ...p, fitted: fit.forecast.fitted, ev };
  if (cache.size > 60) cache.clear();
  cache.set(key, out);
  return out;
}

export const methodResult = (e: Evaluation, m: MethodId) => e.ev.methods[METHODS.indexOf(m)];

/** Numer doby oceny (0…) i godzina doby każdej pary oceny (te same dla wszystkich metod). */
export function pairDays(e: Evaluation): number[] {
  const r = e.ev.methods[0];
  return Array.from(r.origin, (o) => e.ev.origins.indexOf(o));
}
export function pairHours(e: Evaluation): number[] {
  const r = e.ev.methods[0];
  return Array.from(r.origin, (o, i) => (o + r.stepAhead[i] - 1) % HOURS);
}

/** Średni błąd bezwzględny każdej doby oceny. */
export function dailyMae(e: Evaluation, m: MethodId): number[] {
  const r = methodResult(e, m);
  const out: number[] = [];
  e.ev.origins.forEach((o) => {
    let s = 0, c = 0;
    for (let i = 0; i < r.actual.length; i++) if (r.origin[i] === o) { s += Math.abs(r.actual[i] - r.forecast[i]); c++; }
    out.push(c ? s / c : 0);
  });
  return out;
}

/** Miary na wybranych parach (maska: które pary brać). */
export function measuresOn(e: Evaluation, m: MethodId, keep: (i: number) => boolean) {
  const r = methodResult(e, m);
  const idx = Array.from({ length: r.actual.length }, (_, i) => i).filter(keep);
  const act = idx.map((i) => r.actual[i]), fc = idx.map((i) => r.forecast[i]);
  const acc = accuracyMeasures(act, fc);
  const cov = bandCoverage(act, idx.map((i) => r.lower[i]), idx.map((i) => r.upper[i]), LEVEL);
  return { acc, cov, errors: idx.map((i) => r.actual[i] - r.forecast[i]), n: idx.length };
}

export function compareWithNaive(e: Evaluation, m: 'B' | 'C', keep: (i: number) => boolean, horizon: number) {
  const a = measuresOn(e, 'A', keep).errors, b = measuresOn(e, m, keep).errors;
  return a.length >= 3 ? compareForecastErrors(a, b, { loss: 'absolute', horizon }) : null;
}

// ─────────────────────────── dane kroków (świat w stanie) ───────────────────────────

export interface WorldData {
  y: number[];
  initial: number;
  alpha: number; beta: number; gamma: number;
  /** Prognozy, pasy z oceny kroczącej (672 godziny, po kolei). */
  fc: Record<MethodId, number[]>;
  lo: Record<MethodId, number[]>;
  hi: Record<MethodId, number[]>;
  /** Dopasowanie do danych uczących dla godzin FIT_FROM … initial − 2. */
  fit: Record<MethodId, number[]>;
  daily: Record<MethodId, number[]>;
}
/** Pierwsza godzina, dla której wszystkie trzy dopasowania istnieją (B potrzebuje tygodnia historii). */
export const FIT_FROM = WEEK;

export function worldData(env: Env): WorldData {
  const e = worldEval(env);
  const { y, initial } = e;
  const rec = <T>(f: (m: MethodId) => T): Record<MethodId, T> => ({ A: f('A'), B: f('B'), C: f('C') });
  const fit = rec((m) => {
    const out: number[] = [];
    for (let t = FIT_FROM; t < initial - 1; t++) {
      out.push(m === 'A' ? y[t - HOURS] : m === 'B' ? e.fitted[t] : (y[t - 1] + y[t] + y[t + 1]) / 3);
    }
    return out;
  });
  return {
    y, initial, alpha: e.alpha, beta: e.beta, gamma: e.gamma,
    fc: rec((m) => Array.from(methodResult(e, m).forecast)),
    lo: rec((m) => Array.from(methodResult(e, m).lower)),
    hi: rec((m) => Array.from(methodResult(e, m).upper)),
    fit, daily: rec((m) => dailyMae(e, m)),
  };
}

/** Porównanie dzień po dniu w losowaniu ze sceny: różnica dobowego MAE A − m (odchylenie przez (liczba dób − 1)). */
export function worldDiff(w: WorldData, m: 'B' | 'C'): { mean: number; sd: number; z: number } {
  const d = w.daily.A.map((a, i) => a - w.daily[m][i]);
  const n = d.length, mean = d.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  return { mean, sd, z: mean / (sd / Math.sqrt(n)) };
}
/** Pokrycie pasa w losowaniu ze sceny (godziny oceny). */
export function worldCover(w: WorldData, m: MethodId) {
  return bandCoverage(w.y.slice(w.initial, w.initial + w.fc[m].length), w.lo[m], w.hi[m], LEVEL);
}

export function trainMae(w: WorldData, m: MethodId): number {
  let s = 0;
  w.fit[m].forEach((f, i) => (s += Math.abs(w.y[FIT_FROM + i] - f)));
  return s / w.fit[m].length;
}
export function evalMae(w: WorldData, m: MethodId): number {
  let s = 0;
  w.fc[m].forEach((f, i) => (s += Math.abs(w.y[w.initial + i] - f)));
  return s / w.fc[m].length;
}
export function evalMape(w: WorldData, m: MethodId): number {
  let s = 0, c = 0;
  w.fc[m].forEach((f, i) => {
    const t = w.y[w.initial + i];
    if (t > 0) { s += Math.abs(t - f) / t; c++; }
  });
  return (100 * s) / c;
}
/** Najlepsi (z remisami) według wartości: mniejsza = lepsza. */
export function bestOf(values: Record<MethodId, number>, digits: number): MethodId[] {
  const r = (m: MethodId) => round(values[m], digits);
  const min = Math.min(...METHODS.map(r));
  return METHODS.filter((m) => r(m) === min);
}
