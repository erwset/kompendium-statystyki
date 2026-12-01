/**
 * Lekcja 14.19 — model: świat graczy z testem A/B (drawPlayerPopulation), efekt w każdym dniu ekspozycji i w każdym dniu
 * kalendarza testu, dopasowanie krzywej „trwały + nowość × 0,5^(dzień / półokres)", przedział trwałego efektu z bootstrapu
 * po graczach i grupa wstrzymana odtworzona z wariantu A. Bez tekstów.
 *
 * Dwa światy (oba z jednym typem gracza, żeby szum dziennych efektów był rzędu ±0,4 min, jak w specyfikacji):
 *  - 'segment'   — kroki 1–5: średni sprzęt, mnożniki efektu równe 1 (także dla nowych graczy), bez wzrostu aktywności w B;
 *  - 'populacja' — piaskownica: sprzęt 25/45/30%, nowi gracze ×1,5, udział nowych graczy z suwaka (przerzedzanie), wzrost aktywności z przełącznika.
 * Świat losujemy raz na ziarno; suwaki efektu (trwały, nowość, półokres) tylko przeliczają minuty wariantu B.
 */
import { fmtFixed, parseNumber } from '../../engine/format';
import type { Env } from '../../engine/types';
import { compareMeans, effectByExposureDay, fitNoveltyCurve } from '../../stats/experiments';
import { DEFAULT_PLAYER_EXPERIMENT, drawPlayerPopulation, experimentEffectTruth, type PlayerExperimentConfig } from '../../world/players';

export const STREAM_WORLD = 1, STREAM_KEYS = 2, STREAM_BOOT = 3;
export const START_DAY = DEFAULT_PLAYER_EXPERIMENT.startDay;
export const TEST_DAYS = 36;                          // długość testu w krokach: dni 0–35 (oś pozioma)
export const HOLD_FROM = 60, HOLD_TO = 90;            // okno pomiaru grupy wstrzymanej (dni ekspozycji)
export const WORLD_DAYS = START_DAY + HOLD_TO + 1;
export const SEGMENT_PLAYERS = 15000, SANDBOX_PLAYERS = 10000, BOOT_REPS = 100;
export const WEEK1: [number, number] = [0, 6], WEEK4: [number, number] = [21, 27];
export const DEFAULT_FIT_DAYS = 14;
export const HOLD_SHARE_DEFAULT = 0.05;
export const HALF_GRID = Array.from({ length: 40 }, (_, i) => (i + 1) * 0.5);   // półokresy 0,5…20 dni

export type Kind = 'segment' | 'populacja';
export interface Settings {
  kind: Kind;
  lift: boolean;        // wzrost aktywności wariantu B (+3%)
  sustained: number;    // efekt trwały [min]
  novelty: number;      // dodatek nowości w dniu 0 [min]
  half: number;         // półokres nowości [dni]
  length: number;       // długość testu: dni kalendarza
  newShare: number;     // udział nowych graczy (tylko 'populacja')
  holdShare: number;    // udział grupy wstrzymanej
}
export const SEGMENT: Settings = {
  kind: 'segment', lift: false, sustained: DEFAULT_PLAYER_EXPERIMENT.minutesEffect, novelty: DEFAULT_PLAYER_EXPERIMENT.noveltyEffect,
  half: DEFAULT_PLAYER_EXPERIMENT.noveltyHalfLife, length: TEST_DAYS, newShare: 0, holdShare: HOLD_SHARE_DEFAULT,
};

export interface DayPoint { day: number; effect: number; lower: number; upper: number; se: number; n: number }
export interface Curve { longRun: number; novelty: number; halfLife: number }
export interface Fit extends Curve { days: number; lower: number; upper: number }
export interface Hold { effect: number; lower: number; upper: number; nHold: number; nDeployed: number; players: number }
export interface Analysis { exposure: DayPoint[]; calendar: DayPoint[]; truth: number[]; truthLongRun: number; players: number; hold: Hold }

/** Efekt krzywej w dniu ekspozycji. */
export const curveAt = (c: Curve, day: number): number => c.longRun + c.novelty * Math.pow(0.5, day / c.halfLife);
/** Ułamek dodatku nowości, który został po `day` dniach: 0,5^(dzień / półokres). */
export const remaining = (day: number, half: number): number => Math.pow(0.5, day / half);
/** Średnia z efektów dni od–do (każdy dzień liczy się tak samo). */
export function weekMean(points: readonly { effect: number }[], range: readonly [number, number]): number {
  let s = 0, k = 0;
  for (let d = range[0]; d <= range[1]; d++) if (d < points.length && Number.isFinite(points[d].effect)) { s += points[d].effect; k++; }
  return k > 0 ? s / k : NaN;
}

function effectConfig(s: Settings): PlayerExperimentConfig {
  const cfg = { ...DEFAULT_PLAYER_EXPERIMENT, minutesEffect: s.sustained, noveltyEffect: s.novelty, noveltyHalfLife: s.half, activityLift: s.lift ? DEFAULT_PLAYER_EXPERIMENT.activityLift : 0 };
  return s.kind === 'segment' ? { ...cfg, hardwareMultiplier: [1, 1, 1], newPlayerMultiplier: 1 } : cfg;
}
/** Prawdziwy efekt bazowego segmentu w dniu ekspozycji (bez losowania). */
export const segmentTruth = (s: Settings, day: number): number => experimentEffectTruth(effectConfig(s), day, 1, false);

// ───────────────────────────── świat (losowany raz na ziarno) ─────────────────────────────
interface World {
  players: number;
  nRows: number;
  rowStart: Int32Array;       // wiersze gracza p: [rowStart[p], rowStart[p+1]) — wiersze są ułożone po graczach, rosnąco po dniu
  cal: Uint16Array; expo: Uint16Array; variant: Uint8Array; hw: Uint8Array; isNew: Uint8Array;
  base: Float64Array;         // minuty bez efektu zmiany
  playerVariant: Uint8Array; playerNew: Uint8Array; playerExposed: Uint8Array; firstCal: Int32Array;
  keyThin: Float64Array; keyHold: Float64Array;
  boot?: Uint8Array;          // bootstrap Poissona: liczba kopii gracza p w próbie r = boot[r × players + p]
}
interface Ctx {
  world: World; keep: Uint8Array; players: Int32Array; minutes: Float64Array; truthRow: Float64Array;
  win: { expo: Uint16Array; cal: Uint16Array; variant: Uint8Array; minutes: Float64Array; n: number };
  boot?: Map<number, { eff: Float64Array; wt: Float64Array }>;   // tabele bootstrapu dla dni ekspozycji 0 … klucz − 1
}
const worlds = new Map<string, World>();
const contexts = new Map<string, Ctx>();
const remember = <T>(m: Map<string, T>, key: string, make: () => T, limit: number): T => {
  const hit = m.get(key);
  if (hit) return hit;
  const v = make();
  if (m.size >= limit) m.delete(m.keys().next().value as string);
  m.set(key, v);
  return v;
};

function buildWorld(env: Env, kind: Kind, lift: boolean): World {
  const segment = kind === 'segment';
  const pop = drawPlayerPopulation({
    players: segment ? SEGMENT_PLAYERS : SANDBOX_PLAYERS, days: WORLD_DAYS, typeShares: [0, 0, 0, 1],
    ...(segment ? { hardwareShares: [0, 1, 0] as [number, number, number] } : {}),
    experiment: { ...DEFAULT_PLAYER_EXPERIMENT, activityLift: lift ? DEFAULT_PLAYER_EXPERIMENT.activityLift : 0, ...(segment ? { newPlayerMultiplier: 1 } : {}) },
  }, env.rng(STREAM_WORLD));
  const e = pop.experiment, n = e.player.length, P = pop.n;
  const rowStart = new Int32Array(P + 1);
  for (let r = 0; r < n; r++) rowStart[e.player[r] + 1]++;
  for (let p = 0; p < P; p++) rowStart[p + 1] += rowStart[p];
  const cal = new Uint16Array(n), hw = new Uint8Array(n), isNew = new Uint8Array(n), base = new Float64Array(n);
  for (let r = 0; r < n; r++) {
    cal[r] = e.day[r] - START_DAY;
    hw[r] = pop.hardware[e.player[r]];
    isNew[r] = pop.perPlayer.isNew[e.player[r]];
    base[r] = e.minutes[r] - (e.variant[r] === 1 ? e.trueEffect[r] : 0);
  }
  const rk = env.rng(STREAM_KEYS), keyThin = new Float64Array(P), keyHold = new Float64Array(P);
  for (let p = 0; p < P; p++) { keyThin[p] = rk.float(); keyHold[p] = rk.float(); }
  return {
    players: P, nRows: n, rowStart, cal, expo: e.exposureDay, variant: e.variant, hw, isNew, base,
    playerVariant: pop.variant, playerNew: pop.perPlayer.isNew, playerExposed: pop.perPlayer.exposed,
    firstCal: Int32Array.from(pop.perPlayer.firstExposureDay, (d) => (d < 0 ? -1 : d - START_DAY)), keyThin, keyHold,
  };
}

/** Które graczy zostawić: w populacji przerzedzamy nowych albo stałych tak, by nowi byli `newShare` graczy z pierwszych `length` dni. */
function keepMask(w: World, s: Settings): Uint8Array {
  const keep = new Uint8Array(w.players).fill(1);
  if (s.kind === 'segment') return keep;
  let nNew = 0, nOld = 0;
  for (let p = 0; p < w.players; p++) if (w.playerExposed[p] && w.firstCal[p] < s.length) { if (w.playerNew[p]) nNew++; else nOld++; }
  if (nNew + nOld === 0) return keep;
  const q = s.newShare, natural = nNew / (nNew + nOld);
  let fracNew = 1, fracOld = 1;
  if (q <= 0) fracNew = 0;
  else if (q >= natural) fracOld = nOld > 0 ? Math.min(1, (nNew * (1 - q)) / q / nOld) : 1;
  else fracNew = nNew > 0 ? (nOld * q) / (1 - q) / nNew : 1;
  for (let p = 0; p < w.players; p++) keep[p] = w.keyThin[p] < (w.playerNew[p] ? fracNew : fracOld) ? 1 : 0;
  return keep;
}

function context(env: Env, s: Settings): Ctx {
  const wKey = `${env.seed}|${s.kind}|${s.lift}`;
  const key = `${wKey}|${s.sustained}|${s.novelty}|${s.half}|${s.length}|${s.kind === 'segment' ? 0 : s.newShare}`;
  return remember(contexts, key, () => {
    const world = remember(worlds, wKey, () => buildWorld(env, s.kind, s.lift), 3);
    const keep = keepMask(world, s), cfg = effectConfig(s);
    const table = new Float64Array(3 * 2 * WORLD_DAYS);
    for (let d = 0; d < WORLD_DAYS; d++) for (let h = 0; h < 3; h++) for (let f = 0; f < 2; f++) table[(d * 3 + h) * 2 + f] = experimentEffectTruth(cfg, d, h, f === 1);
    const minutes = new Float64Array(world.nRows), truthRow = new Float64Array(world.nRows);
    for (let r = 0; r < world.nRows; r++) {
      truthRow[r] = table[(world.expo[r] * 3 + world.hw[r]) * 2 + world.isNew[r]];
      minutes[r] = world.base[r] + (world.variant[r] === 1 ? truthRow[r] : 0);
    }
    let k = 0;
    const inWin: number[] = [];
    for (let p = 0; p < world.players; p++) {
      if (!keep[p] || world.rowStart[p] === world.rowStart[p + 1] || world.cal[world.rowStart[p]] >= s.length) continue;
      inWin.push(p);
      for (let r = world.rowStart[p]; r < world.rowStart[p + 1] && world.cal[r] < s.length; r++) k++;
    }
    const win = { expo: new Uint16Array(k), cal: new Uint16Array(k), variant: new Uint8Array(k), minutes: new Float64Array(k), n: k };
    k = 0;
    for (const p of inWin) {
      for (let r = world.rowStart[p]; r < world.rowStart[p + 1] && world.cal[r] < s.length; r++) {
        win.expo[k] = world.expo[r]; win.cal[k] = world.cal[r]; win.variant[k] = world.variant[r]; win.minutes[k] = minutes[r]; k++;
      }
    }
    return { world, keep, players: Int32Array.from(inWin), minutes, truthRow, win };
  }, 3);
}

function points(day: Uint16Array, c: Ctx, length: number): DayPoint[] {
  const rows = effectByExposureDay(day, c.win.variant, c.win.minutes);
  return Array.from({ length }, (_, d) => {
    const r = rows[d];
    return r ? { day: d, effect: r.difference, lower: r.lower, upper: r.upper, se: r.standardError, n: r.nA + r.nB } : { day: d, effect: NaN, lower: NaN, upper: NaN, se: NaN, n: 0 };
  });
}

function holdout(c: Ctx, s: Settings): Hold {
  const w = c.world;
  let nB = 0;
  const cand: number[] = [];
  for (let p = 0; p < w.players; p++) {
    if (!c.keep[p] || !w.playerExposed[p]) continue;
    if (w.playerVariant[p] === 1) nB++; else cand.push(p);
  }
  cand.sort((a, b) => w.keyHold[a] - w.keyHold[b]);
  const nHold = Math.min(cand.length, Math.max(1, Math.round((nB * s.holdShare) / (1 - s.holdShare))));
  const inHold = new Uint8Array(w.players);
  for (let i = 0; i < nHold; i++) inHold[cand[i]] = 1;
  const a: number[] = [], b: number[] = [];
  for (let p = 0; p < w.players; p++) {
    if (!c.keep[p] || !w.playerExposed[p] || (w.playerVariant[p] === 0 && !inHold[p])) continue;
    for (let r = w.rowStart[p]; r < w.rowStart[p + 1]; r++) if (w.expo[r] >= HOLD_FROM && w.expo[r] <= HOLD_TO) (w.variant[r] === 0 ? a : b).push(c.minutes[r]);
  }
  if (a.length < 2 || b.length < 2) return { effect: NaN, lower: NaN, upper: NaN, nHold: a.length, nDeployed: b.length, players: nHold };
  const cmp = compareMeans(a, b);
  return { effect: cmp.difference, lower: cmp.lower, upper: cmp.upper, nHold: a.length, nDeployed: b.length, players: nHold };
}

/** Efekt w dniach ekspozycji i w dniach kalendarza testu, prawda i grupa wstrzymana. */
export function analyzeRaw(env: Env, s: Settings): Analysis {
  const c = context(env, s);
  let truth: number[];
  if (s.kind === 'segment') truth = Array.from({ length: s.length }, (_, d) => segmentTruth(s, d));
  else {
    const sum = new Float64Array(s.length), cnt = new Float64Array(s.length), w = c.world;
    for (let p = 0; p < w.players; p++) {
      if (!c.keep[p] || w.playerVariant[p] !== 1) continue;
      for (let r = w.rowStart[p]; r < w.rowStart[p + 1] && w.cal[r] < s.length; r++) { sum[w.expo[r]] += c.truthRow[r]; cnt[w.expo[r]]++; }
    }
    truth = Array.from(sum, (v, d) => (cnt[d] > 0 ? v / cnt[d] : segmentTruth(s, d)));
  }
  const exposure = points(c.win.expo, c, s.length), calendar = points(c.win.cal, c, s.length);
  return { exposure, calendar, truth, truthLongRun: truthLongRun(c, s), players: countPlayers(c, s.length), hold: holdout(c, s) };
}

function countPlayers(c: Ctx, length: number): number {
  const w = c.world;
  let k = 0;
  for (let p = 0; p < w.players; p++) if (c.keep[p] && w.playerExposed[p] && w.firstCal[p] < length) k++;
  return k;
}

// ───────────────────────────── dopasowanie krzywej i bootstrap po graczach ─────────────────────────────
/** Tabele efektów dni ekspozycji 0 … days − 1 w każdej próbie bootstrapu (tylko dni, które wchodzą do dopasowania). */
function bootTables(env: Env, c: Ctx, length: number, days: number): { eff: Float64Array; wt: Float64Array } {
  const w = c.world, P = w.players, D = days;
  if (!w.boot) {   // bootstrap Poissona: każdy gracz trafia do próby 0, 1, 2… razy (rozkład Poissona ze średnią 1), jedno losowanie na gracza i próbę
    const rng = env.rng(STREAM_BOOT), cum = [0.36788, 0.73576, 0.91970, 0.98101, 0.99634, 0.99941, 0.99992];
    w.boot = new Uint8Array(BOOT_REPS * P);
    for (let i = 0; i < w.boot.length; i++) { const u = rng.float(); let k = 0; while (k < cum.length && u >= cum[k]) k++; w.boot[i] = k; }
  }
  const eff = new Float64Array(BOOT_REPS * D).fill(NaN), wt = new Float64Array(BOOT_REPS * D);
  const n = [new Float64Array(D), new Float64Array(D)], sm = [new Float64Array(D), new Float64Array(D)], sq = [new Float64Array(D), new Float64Array(D)];
  for (let rep = 0; rep < BOOT_REPS; rep++) {
    for (let v = 0; v < 2; v++) { n[v].fill(0); sm[v].fill(0); sq[v].fill(0); }
    const off = rep * P;
    for (const p of c.players) {
      const m = w.boot[off + p];
      if (m === 0) continue;
      for (let r = w.rowStart[p]; r < w.rowStart[p + 1] && w.cal[r] < length && w.expo[r] < D; r++) {   // dni gracza rosną, więc i dni ekspozycji
        const v = w.variant[r], d = w.expo[r], x = c.minutes[r];
        n[v][d] += m; sm[v][d] += m * x; sq[v][d] += m * x * x;
      }
    }
    for (let d = 0; d < D; d++) {
      if (n[0][d] < 2 || n[1][d] < 2) continue;
      const mA = sm[0][d] / n[0][d], mB = sm[1][d] / n[1][d];
      const vA = Math.max(0, sq[0][d] - n[0][d] * mA * mA) / (n[0][d] - 1), vB = Math.max(0, sq[1][d] - n[1][d] * mB * mB) / (n[1][d] - 1);
      const se2 = vA / n[0][d] + vB / n[1][d];
      if (se2 > 0) { eff[rep * D + d] = mB - mA; wt[rep * D + d] = 1 / se2; }
    }
  }
  return { eff, wt };
}

const percentile = (sorted: number[], p: number): number => {
  const x = p * (sorted.length - 1), i = Math.floor(x);
  return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * (x - i);
};

/** Dopasowanie na dniach ekspozycji 0 … days − 1 (wagi = 1 / błąd²) i przedział 95% trwałego efektu z bootstrapu po graczach. */
function fitCurveRaw(env: Env, s: Settings, a: Analysis, days: number): Fit {
  const c = context(env, s), D = s.length, m = Math.min(days, D);
  const day = Array.from({ length: m }, (_, d) => d);
  const wt = a.exposure.slice(0, m).map((p) => 1 / (p.se * p.se));
  const fit = fitNoveltyCurve(day, a.exposure.slice(0, m).map((p) => p.effect), wt, HALF_GRID);
  c.boot ??= new Map();
  const tb = c.boot.get(m) ?? bootTables(env, c, D, m);
  c.boot.set(m, tb);
  const longRuns: number[] = [];
  for (let rep = 0; rep < BOOT_REPS; rep++) {
    try {
      longRuns.push(fitNoveltyCurve(day, Array.from(tb.eff.subarray(rep * m, rep * m + m)), Array.from(tb.wt.subarray(rep * m, rep * m + m)), HALF_GRID).longRun);
    } catch { /* za mało dni z danymi w tej próbie */ }
  }
  longRuns.sort((x, y) => x - y);
  const ok = longRuns.length >= 20;
  return { longRun: fit.longRun, novelty: fit.novelty, halfLife: fit.halfLife, days: m, lower: ok ? percentile(longRuns, 0.025) : NaN, upper: ok ? percentile(longRuns, 0.975) : NaN };
}

/** Prawdziwy efekt trwały w tej populacji: suwak × średni mnożnik (sprzęt, nowi gracze) wierszy wariantu B z dni ekspozycji ≥ 14 (gdy ich nie ma — ze wszystkich). */
function truthLongRun(c: Ctx, s: Settings): number {
  if (s.kind === 'segment') return s.sustained;
  const w = c.world, cfg = effectConfig(s);
  const sums = [0, 0], cnts = [0, 0];
  for (let p = 0; p < w.players; p++) {
    if (!c.keep[p] || w.playerVariant[p] !== 1) continue;
    for (let r = w.rowStart[p]; r < w.rowStart[p + 1] && w.cal[r] < s.length; r++) {
      const k = w.expo[r] >= 14 ? 1 : 0;
      sums[k] += cfg.hardwareMultiplier[w.hw[r]] * (w.isNew[r] ? cfg.newPlayerMultiplier : 1); cnts[k]++;
    }
  }
  const k = cnts[1] > 0 ? 1 : 0;
  return cnts[k] > 0 ? (s.sustained * sums[k]) / cnts[k] : s.sustained;
}

// ───────────────────────────── pamięć podręczna, liczby „po ludzku" i pomocniki lekcji ─────────────────────────────
export const DEFAULT_SEED_14_19 = 4;
export const STEP_ORDER = ['tydzien', 'os', 'predykcja', 'krzywa', 'wstrzymana', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const settingsKey = (s: Settings): string => `${s.kind}|${s.lift}|${s.sustained}|${s.novelty}|${s.half}|${s.length}|${s.newShare}|${s.holdShare}`;
const analyses = new Map<string, Analysis>(), fits = new Map<string, Fit>();
/** Analiza jednego świata i ustawień (wynik zapamiętany: ten sam obiekt przy tych samych danych wejściowych). */
export const analyze = (env: Env, s: Settings): Analysis => remember(analyses, `${env.seed}|${settingsKey(s)}`, () => analyzeRaw(env, s), 6);
/** Dopasowanie krzywej na dniach ekspozycji 0 … days − 1 z przedziałem trwałego efektu (zapamiętane). */
export const fitCurve = (env: Env, s: Settings, a: Analysis, days: number): Fit => remember(fits, `${env.seed}|${settingsKey(s)}|${days}`, () => fitCurveRaw(env, s, a, days), 12);

/** Liczba zaokrąglona tak, jak ją pokazujemy (fmtFixed): do liczenia z POKAZANYCH liczb. */
export const shown = (x: number, d = 2): number => {
  const v = parseNumber(fmtFixed(x, d));
  return v === null || !Number.isFinite(v) ? NaN : v + 0;
};
export interface WeekStat { values: number[]; days: number[]; sum: number; mean: number }
/** Efekty dni od–do (pokazane z dwoma miejscami), ich suma i średnia z pokazanych liczb. Dni bez wyniku pomijamy. */
export function weekStat(points: readonly { effect: number }[], range: readonly [number, number]): WeekStat {
  const values: number[] = [], days: number[] = [];
  for (let d = range[0]; d <= range[1]; d++) if (d < points.length && Number.isFinite(points[d].effect)) { values.push(shown(points[d].effect)); days.push(d); }
  const sum = shown(values.reduce((a, b) => a + b, 0));
  return { values, days, sum, mean: values.length > 0 ? sum / values.length : NaN };
}
/** Prawdziwa średnia efektu w dniach od–do (bazowy segment, bez losowania). */
export function truthWeek(s: Settings, range: readonly [number, number]): number {
  let t = 0;
  for (let d = range[0]; d <= range[1]; d++) t += segmentTruth(s, d);
  return t / (range[1] - range[0] + 1);
}
/** Średnia prawdziwego efektu po dniach ekspozycji 0 … n − 1: tak wyglądałby „dzień kalendarza", gdyby gracze byli rozłożeni równo. */
export const evenMixTruth = (s: Settings, n: number): number => truthWeek(s, [0, n - 1]);
/** Ile procent efektu z pierwszego tygodnia zostaje w czwartym (prawda bez losowania). */
export const keptShare = (s: Settings): number => truthWeek(s, WEEK4) / truthWeek(s, WEEK1);

/** Prosta najmniejszych kwadratów przez efekty dni od–do (do pokazu „przedłużamy trend z pierwszych dni"). */
export function trendLine(points: readonly { effect: number }[], from: number, to: number): { intercept: number; slope: number } {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let d = from; d <= to && d < points.length; d++) {
    const y = points[d].effect;
    if (!Number.isFinite(y)) continue;
    n++; sx += d; sy += y; sxx += d * d; sxy += d * y;
  }
  const den = n * sxx - sx * sx;
  const slope = n >= 2 && den > 0 ? (n * sxy - sx * sy) / den : 0;
  return { slope, intercept: n > 0 ? (sy - slope * sx) / n : 0 };
}
export const trendAt = (l: { intercept: number; slope: number }, day: number): number => l.intercept + l.slope * day;

export const EX_FIRST = 12, EX_OBS = 15;              // przykład dnia ekspozycji: pierwszy kontakt w dniu 12 testu, obserwacja w dniu 15
export const SHOW2 = 13;                              // krok 2 pokazuje dni 0–13, krok 3 dokłada resztę
export const EX_DAY = 6;                              // dzień przykładu rachunku krzywej (krok 4)
export const WEEK1_TRUTH = truthWeek(SEGMENT, WEEK1), WEEK4_TRUTH = truthWeek(SEGMENT, WEEK4);
export const PROBE_DAY = 28;                           // dzień „po miesiącu” w odczytach i domyślna długość testu w piaskownicy
export const LIFT = DEFAULT_PLAYER_EXPERIMENT.activityLift, NEW_MULTIPLIER = DEFAULT_PLAYER_EXPERIMENT.newPlayerMultiplier, NEW_TENURE_DAYS = 14;
export const LEARN_NOVELTY = -3;                      // pułapka 2: dodatek nowości ujemny (efekt oswajania się)

export type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Ocena odpowiedzi na „ile w 4. tygodniu": odległość od prawdy; nazwane pomyłki (efekt z tygodnia 1, zero) nigdy nie są „blisko". */
export function week4Verdict(guess: number, week1: number, truth4: number = WEEK4_TRUTH): Verdict {
  const d = Math.abs(guess - truth4);
  if (d <= 0.4) return 'trafione';
  if (guess <= 0.3 || Math.abs(guess - week1) < d) return 'daleko';
  return d <= 1 ? 'blisko' : 'daleko';
}
