/**
 * 14.8 Wartość gracza w czasie (LTV): model świata i rachunki bez tekstów.
 *
 * Świat (własny, lekki generator zamiast `drawPlayerPopulation`, który ma losowe rozmiary kohort, mnożniki typów
 * i wiersze eksperymentu): `cohorts` kohort po `perDay` graczy; gracz jest aktywny w dniu 0 na pewno, a w dniu t ≥ 1
 * z szansą równą prawdziwej retencji (dni niezależnie — uproszczenie). Każdy gracz ma wylosowane dni aktywności
 * od 0 do DRAW_DAYS − 1; obserwacja (dziś) tylko je odsłania: gracz z kohorty c widać do dnia `dziś − 1 − c`.
 * Dzięki temu „ci sami gracze, ale 30 dni później” to ten sam świat z dłuższą obserwacją.
 */
import { percentileSorted } from '../../stats/describe';
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { fitRetentionCurve, type RetentionModel } from '../../stats/shrink';

export const STEP_ORDER = ['co', 'piec-dni', 'naiwnie', 'retencja', 'dopasowanie', 'przedluzenie', 'ksztalt', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const DEFAULT_SEED_X = 15;
export const STREAM_DATA = 1, STREAM_BOOT = 2, STREAM_LATER = 3;
export const PER_DAY = 20, COHORTS = 30, TODAY = 30, N = PER_DAY * COHORTS;
export const TRUE_A = 0.4, TRUE_B = 0.5, ARPDAU = 0.15, HORIZON = 90, YEAR = 365;
export const DRAW_DAYS = 90, RESAMPLES = 400, MIN_AT_RISK = 20, EXP_SCALE = 10, EXTRA_DAYS = 30;
export const MANUAL_DAYS = 5, YOUNG_LIMIT = 15, LOW_PCT = 2.5, HIGH_PCT = 97.5;

export type Shape = RetentionModel;
export interface WorldCfg { perDay: number; cohorts: number; shape: Shape; a: number; b: number }
export const STEP_CFG: WorldCfg = { perDay: PER_DAY, cohorts: COHORTS, shape: 'power', a: TRUE_A, b: TRUE_B };

export interface World {
  cfg: WorldCfg;
  n: number;
  /** Dni aktywności gracza i: ages[offset[i] … offset[i + 1] − 1], rosnąco, zawsze z dniem 0. */
  offset: Int32Array;
  ages: Int32Array;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const round3 = (x: number): number => Math.round(x * 1000) / 1000;

// ───────────────────────────── prawda ─────────────────────────────

/** Prawdziwa retencja dnia t (dzień 0 = 1). Wykładnicza: a × e^(−b × t / 10), czyli b liczone „na 10 dni”. */
export function truthRetention(cfg: Pick<WorldCfg, 'shape' | 'a' | 'b'>, t: number): number {
  if (t <= 0) return 1;
  return clamp01(cfg.shape === 'power' ? cfg.a * t ** -cfg.b : cfg.a * Math.exp((-cfg.b * t) / EXP_SCALE));
}

/** Oczekiwana liczba dni aktywnych w dniach 0 … horyzont − 1 (3 miejsca, jak wszędzie w lekcji). */
export function activeDaysOf(retentionAt: (t: number) => number, horizon: number): number {
  let sum = 1;
  for (let t = 1; t < horizon; t++) sum += clamp01(retentionAt(t));
  return round3(sum);
}
export const truthActiveDays = (cfg: Pick<WorldCfg, 'shape' | 'a' | 'b'>, horizon: number): number => activeDaysOf((t) => truthRetention(cfg, t), horizon);
export const truthLtv = (cfg: Pick<WorldCfg, 'shape' | 'a' | 'b'>, horizon: number, arpdau: number): number => arpdau * truthActiveDays(cfg, horizon);

/** Suma t^(−b) po t = 1 … n (do zadań i ściągi). */
export function powerSum(b: number, n: number): number {
  let s = 0;
  for (let t = 1; t <= n; t++) s += t ** -b;
  return s;
}

// ───────────────────────────── losowanie ─────────────────────────────

export function drawWorld(rng: Rng, cfg: WorldCfg): World {
  const n = cfg.perDay * cfg.cohorts;
  const p = Array.from({ length: DRAW_DAYS }, (_, t) => truthRetention(cfg, t));
  const offset = new Int32Array(n + 1);
  const flat: number[] = [];
  for (let i = 0; i < n; i++) {
    flat.push(0);
    for (let t = 1; t < DRAW_DAYS; t++) if (rng.float() < p[t]) flat.push(t);
    offset[i + 1] = flat.length;
  }
  return { cfg, n, offset, ages: Int32Array.from(flat) };
}

export const cohortOf = (w: World, i: number): number => Math.floor(i / w.cfg.perDay);
/** Do którego dnia od startu widać gracza i, gdy dziś = `today` dni danych (dzień startu kohorty c = c). */
export const obsOf = (w: World, i: number, today: number): number => today - 1 - cohortOf(w, i);

export interface Counts { atRisk: number[]; active: number[] }

/** Ilu graczy widać w dniu t (atRisk) i ilu z nich było aktywnych (active), t = 0 … dziś − 1. Ucięte kohorty liczone uczciwie. */
export function countsOf(w: World, today: number): Counts {
  const atRisk = new Array<number>(today).fill(0), active = new Array<number>(today).fill(0);
  for (let i = 0; i < w.n; i++) {
    const obs = obsOf(w, i, today);
    if (obs < 0) continue;
    for (let t = 0; t <= obs; t++) atRisk[t]++;
    for (let k = w.offset[i]; k < w.offset[i + 1] && w.ages[k] <= obs; k++) active[w.ages[k]]++;
  }
  return { atRisk, active };
}

/** Liczba aktywnych graczy kohorty c w dniu a (a ≤ obs): do rysowania trójkąta. */
export function cellActive(w: World, today: number): Int32Array {
  const m = new Int32Array(w.cfg.cohorts * today);
  for (let i = 0; i < w.n; i++) {
    const c = cohortOf(w, i), obs = obsOf(w, i, today);
    for (let k = w.offset[i]; k < w.offset[i + 1] && w.ages[k] <= obs; k++) m[c * today + w.ages[k]]++;
  }
  return m;
}

/** Średni „przychód do dziś”: dni aktywne widoczne w danych × przychód aktywnego / liczba graczy. */
export function naiveAverage(w: World, today: number, arpdau: number): { days: number; players: number; total: number; mean: number } {
  const { atRisk, active } = countsOf(w, today);
  const days = active.reduce((s, v) => s + v, 0), players = atRisk[0];
  return { days, players, total: arpdau * days, mean: players === 0 ? 0 : (arpdau * days) / players };
}

/** Średni przychód z pierwszych `window` dni, tylko graczy, których widać co najmniej tyle dni (dojrzałych). */
export function matureAverage(w: World, today: number, arpdau: number, window: number): { players: number; mean: number } {
  let players = 0, days = 0;
  for (let i = 0; i < w.n; i++) {
    if (obsOf(w, i, today) < window - 1) continue;
    players++;
    for (let k = w.offset[i]; k < w.offset[i + 1] && w.ages[k] < window; k++) days++;
  }
  return { players, mean: players === 0 ? NaN : (arpdau * days) / players };
}

/** Ilu graczy ma od startu mniej niż `limit` dni (obserwacja młodsza niż `limit`). */
export function youngPlayers(w: World, today: number, limit: number): number {
  let c = 0;
  for (let i = 0; i < w.n; i++) if (obsOf(w, i, today) < limit) c++;
  return c;
}

// ───────────────────────────── dopasowanie ─────────────────────────────

export interface Fit { model: Shape; a: number; b: number }

export function curveAt(f: Pick<Fit, 'model' | 'a' | 'b'>, t: number): number {
  if (t <= 0) return 1;
  return clamp01(f.model === 'power' ? f.a * t ** -f.b : f.a * Math.exp(-f.b * t));
}

export const ltvOf = (f: Fit, horizon: number, arpdau: number): number => arpdau * activeDaysOf((t) => curveAt(f, t), horizon);

/** Dopasowanie (MNK na logarytmach, wagi = liczba widocznych graczy dnia) do dni 1…, w których widać co najmniej MIN_AT_RISK graczy. */
export function fitFromCounts(atRisk: ArrayLike<number>, active: ArrayLike<number>, model: Shape): Fit | null {
  const ages: number[] = [], ret: number[] = [], w: number[] = [];
  for (let t = 1; t < atRisk.length; t++) {
    if (atRisk[t] < MIN_AT_RISK) continue;
    ages.push(t); ret.push(active[t] / atRisk[t]); w.push(atRisk[t]);
  }
  try {
    const f = fitRetentionCurve(ages, ret, model, w);
    return { model, a: f.a, b: f.b };
  } catch {
    return null;
  }
}

/** Dopasowanie do oczekiwanych odsetków (bez losowego szumu): liczby do podpowiedzi, niezależne od ziarna. */
export function expectedFit(model: Shape): Fit {
  const atRisk = Array.from({ length: TODAY }, (_, t) => PER_DAY * (TODAY - t));
  const active = atRisk.map((n, t) => n * truthRetention(STEP_CFG, t));
  return fitFromCounts(atRisk, active, model)!;
}

/** Średni odstęp krzywej od kropek w punktach procentowych (ważony liczbą graczy dnia), dni 1 … dziś − 1. */
export function fitGap(c: Counts, f: Fit): number {
  let s = 0, sw = 0;
  for (let t = 1; t < c.atRisk.length; t++) {
    if (c.atRisk[t] < MIN_AT_RISK) continue;
    s += c.atRisk[t] * Math.abs(curveAt(f, t) - c.active[t] / c.atRisk[t]);
    sw += c.atRisk[t];
  }
  return sw === 0 ? NaN : (100 * s) / sw;
}

// ───────────────────────────── bootstrap graczy ─────────────────────────────

export interface Params { a: number[]; b: number[] }
export interface Boot { power: Params; exp: Params }
export const emptyBoot = (): Boot => ({ power: { a: [], b: [] }, exp: { a: [], b: [] } });

/**
 * `count` prób bootstrapowych: losujemy GRACZY ze zwracaniem (n losowań na próbę, jak `bootstrapLifetimeValue`),
 * w każdej próbie liczymy retencję z uciętych kohort i dopasowujemy obie krzywe. Zapamiętujemy parametry.
 */
export function bootstrapChunk(w: World, today: number, rng: Rng, count: number, into: Boot = emptyBoot()): Boot {
  const out: Boot = { power: { a: [...into.power.a], b: [...into.power.b] }, exp: { a: [...into.exp.a], b: [...into.exp.b] } };
  const cnt = new Int32Array(today), active = new Array<number>(today), atRisk = new Array<number>(today);
  for (let r = 0; r < count; r++) {
    cnt.fill(0); active.fill(0);
    for (let i = 0; i < w.n; i++) {
      const p = rng.int(0, w.n - 1), obs = obsOf(w, p, today);
      if (obs < 0) continue;
      cnt[obs]++;
      for (let k = w.offset[p]; k < w.offset[p + 1] && w.ages[k] <= obs; k++) active[w.ages[k]]++;
    }
    let run = 0;
    for (let t = today - 1; t >= 0; t--) { run += cnt[t]; atRisk[t] = run; }
    const fp = fitFromCounts(atRisk, active, 'power'), fe = fitFromCounts(atRisk, active, 'exponential');
    out.power.a.push(fp ? fp.a : NaN); out.power.b.push(fp ? fp.b : NaN);
    out.exp.a.push(fe ? fe.a : NaN); out.exp.b.push(fe ? fe.b : NaN);
  }
  return out;
}

const finiteSorted = (xs: number[]): number[] => xs.filter((v) => Number.isFinite(v)).sort((x, y) => x - y);
export const interval95 = (xs: number[]): [number, number] => {
  const s = finiteSorted(xs);
  return s.length === 0 ? [NaN, NaN] : [percentileSorted(s, LOW_PCT), percentileSorted(s, HIGH_PCT)];
};

const memo = new WeakMap<object, Map<string, unknown>>();
function cached<T>(owner: object, key: string, make: () => T): T {
  let m = memo.get(owner);
  if (!m) { m = new Map(); memo.set(owner, m); }
  if (!m.has(key)) m.set(key, make());
  return m.get(key) as T;
}

/** LTV z każdej próby bootstrapowej dla horyzontu `h`. */
export function ltvSamples(params: Params, model: Shape, h: number, arpdau: number): number[] {
  return params.a.map((a, i) => (Number.isFinite(a) ? ltvOf({ model, a, b: params.b[i] }, h, arpdau) : NaN));
}

/** Przedział bootstrapowy LTV dla horyzontu `h` (środkowe 95% prób). */
export function ltvInterval(params: Params, model: Shape, h: number, arpdau: number): [number, number] {
  return cached(params, `ltv|${model}|${h}|${arpdau}`, () => interval95(ltvSamples(params, model, h, arpdau)));
}

/** Pas retencji: środkowe 95% krzywych z prób w danych dniach. */
export function retentionBand(params: Params, model: Shape, days: number[]): Array<[number, number]> {
  return cached(params, `band|${model}|${days.join(',')}`, () => days.map((d) => interval95(params.a.map((a, i) => (Number.isFinite(a) ? curveAt({ model, a, b: params.b[i] }, d) : NaN)))));
}

export interface Analysis { today: number; counts: Counts; power: Fit | null; exp: Fit | null; boot: Boot }

export function analyze(w: World, today: number, rng: Rng, resamples: number = RESAMPLES): Analysis {
  const counts = countsOf(w, today);
  return { today, counts, power: fitFromCounts(counts.atRisk, counts.active, 'power'), exp: fitFromCounts(counts.atRisk, counts.active, 'exponential'), boot: bootstrapChunk(w, today, rng, resamples) };
}

export const worldFor = (env: Env, cfg: WorldCfg = STEP_CFG): World => drawWorld(env.rng(STREAM_DATA), cfg);
export const analysisNow = (env: Env, w: World): Analysis => analyze(w, TODAY, env.rng(STREAM_BOOT));
/** Kroki 7–8 i zadanie 3: ten sam świat po dodatkowych dniach obserwacji. */
export const analysisLater = (env: Env, w: World): Analysis => analyze(w, TODAY + EXTRA_DAYS, env.rng(STREAM_LATER));

/** Pamięć podręczna dla pułapek, zadań i ściągi: ten sam świat i te same próby co w krokach przy danym ziarnie. */
const defaults = new Map<number, { world: World; now: Analysis; later: Analysis }>();
export function defaultRun(env: Env): { world: World; now: Analysis; later: Analysis } {
  let d = defaults.get(env.seed);
  if (!d) {
    const world = worldFor(env);
    d = { world, now: analysisNow(env, world), later: analysisLater(env, world) };
    defaults.clear();
    defaults.set(env.seed, d);
  }
  return d;
}

/** Wynik wspólny dla kroków i zadania: szerokość przedziału LTV(horyzont) dziś i po dodatkowych dniach. */
export function widthRatio(now: Analysis, later: Analysis, h: number = HORIZON, arpdau: number = ARPDAU): { before: number; after: number; ratio: number } {
  const [l0, u0] = ltvInterval(now.boot.power, 'power', h, arpdau), [l1, u1] = ltvInterval(later.boot.power, 'power', h, arpdau);
  return { before: u0 - l0, after: u1 - l1, ratio: (u1 - l1) / (u0 - l0) };
}

export type Choice3 = 'mniejsza' | 'podobna' | 'wieksza';
export const NAIVE_TRUTH = ((): number => {
  let s = 0;
  for (let k = 0; k < TODAY; k++) s += 1 + powerSum(TRUE_B, k) * TRUE_A;
  return (ARPDAU * s) / TODAY;
})();
