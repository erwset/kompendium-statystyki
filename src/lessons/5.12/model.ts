/**
 * Lekcja 5.12 — model: „Dzień Stacji” (10 000 sesji: sprzęt, awarie, długość, chwila startu) i siedem
 * mechanizmów doboru z src/world/selection.ts. Bez tekstów. Kotwice (wartości oczekiwane) liczone z rozkładu
 * długości na siatce — nie zależą od ziarna.
 */
import type { Env } from '../../engine/types';
import { normalCdf } from '../../stats/prob';
import {
  CRASH_CHANCE,
  DEFAULT_BEFORE_AFTER,
  DEFAULT_CRASH_LOG_LOSS,
  DEFAULT_SELF_SELECTION,
  HARDWARE_SHARES,
  HW_STRONG,
  ZONE_ROUTE,
  censorAtCutoff,
  convenienceSample,
  crashLogLoss,
  drawSessionDurations,
  generateSessions,
  inspectionSample,
  lengthBiasedMean,
  logistic,
  logit,
  meanDuration,
  selfSelection,
  survivorship,
} from '../../world';

// ───────── stałe świata i mechanizmów ─────────
export const N = 10_000;
export const DEFAULT_SEED = 39;
export const MEDIAN_MIN = DEFAULT_BEFORE_AFTER.durationMedianMin; // 12
export const SIGMA = DEFAULT_BEFORE_AFTER.durationSigma; // 0,9
export const LOSS = DEFAULT_CRASH_LOG_LOSS.lossChanceIfCrash; // 0,8
export const ARENA_MIN = ZONE_ROUTE.find((r) => r.zone === 'arena')!.reachMin; // 15
/** Chwila odniesienia (landmark) w naprawie przeżywalności: po progu wejścia, by grupa „w Arenie” nie była pusta. */
export const LANDMARK_MIN = 2 * ARENA_MIN; // 30
export const BASE_CHANCE = DEFAULT_SELF_SELECTION.baseChance; // 0,2
export const TILT = DEFAULT_SELF_SELECTION.tilt; // 1
export const EXPORT_MIN = 60;
export const EXPORT_LATE = 600;
export const PICKS = 24 * 60; // co minutę przez dobę
export const QA_CLASS = HW_STRONG;
export const CRASHES = Math.round(N * HARDWARE_SHARES.reduce((a, s, k) => a + s * CRASH_CHANCE[k], 0)); // 1 515
export const BIN_MIN = 6;
export const BINS = 13; // ostatni koszyk: 72 min i więcej
export const HIST_MAX = BIN_MIN * (BINS - 1);

const S_SESS = 1, S_DUR = 2, S_START = 3, S_LOSS = 4, S_SELF = 5, S_INSP = 6;
export const S_TRAP = 7;

export const STEP_ORDER = ['prawda', 'logi', 'przezywalnosc', 'samodobor', 'obciecie', 'inspekcja', 'wygodna', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type MechId = 'brak' | 'logi' | 'przezywalnosc' | 'samodobor' | 'obciecie' | 'cenzura' | 'inspekcja' | 'wygodna';
export const MECHS: MechId[] = ['logi', 'przezywalnosc', 'samodobor', 'obciecie', 'cenzura', 'inspekcja', 'wygodna'];
export const isCrashMech = (m: MechId): boolean => m === 'logi' || m === 'wygodna';

export interface Settings {
  loss: number; // szansa utraty logu sesji z awarią
  reach: number; // minuta dotarcia
  tilt: number; // nachylenie samodoboru
  exportMin: number; // eksport tyle minut po premierze
  picks: number; // liczba chwil inspekcji
  hwClass: 0 | 1 | 2; // klasa sprzętu w nagraniach
  combo: boolean; // dołożona utrata logów
}
export const DEFAULTS: Settings = { loss: LOSS, reach: ARENA_MIN, tilt: TILT, exportMin: EXPORT_MIN, picks: PICKS, hwClass: QA_CLASS, combo: false };

// ───────── dane dnia ─────────
export interface Day {
  dur: Float64Array; // długość sesji [min]
  crash: Uint8Array;
  hw: Uint8Array;
  startFrac: Float64Array; // chwila startu jako ułamek okna od premiery do eksportu
}

const dayCache = new Map<number, Day>();
export function drawDay(env: Env): Day {
  const hit = dayCache.get(env.seed);
  if (hit) return hit;
  const t = generateSessions({ sessions: N, hardwareShares: HARDWARE_SHARES, mode: 'exact' }, env.rng(S_SESS));
  const r = env.rng(S_START);
  const day: Day = { dur: drawSessionDurations(N, env.rng(S_DUR)), crash: t.crash, hw: t.hardware, startFrac: Float64Array.from({ length: N }, () => r.float()) };
  if (dayCache.size >= 6) dayCache.delete(dayCache.keys().next().value!);
  dayCache.set(env.seed, day);
  return day;
}

/** Średnia pokazywana: zaokrąglona suma / liczba — tak, żeby wzór „suma / liczba” zgadzał się z pokazanym wynikiem. */
export const shownMean = (sum: number, n: number): number => (n > 0 ? Math.round(sum) / n : NaN);

// ───────── wynik mechanizmu ─────────
export interface Outcome {
  mech: MechId;
  crashMode: boolean;
  /** 1 = sesja trafiła do tabeli (przy inspekcji: trafiona choć raz). */
  kept: ArrayLike<number>;
  keptCount: number;
  /** wartości w tabeli: długości (min) albo flagi awarii 0/1; przy inspekcji jedna wartość na chwilę. */
  values: number[];
  /** przy cenzurowaniu: 1 = długość ucięta */
  cut: number[];
  cutCount: number;
  /** licznik i mianownik obrazu: suma długości / liczba albo awarie / sesje */
  num: number;
  den: number;
  seen: number;
  truth: number;
  truthNum: number;
}

const outCache = new Map<string, Outcome>();
export function outcome(day: Day, mech: MechId, set: Settings, env: Env): Outcome {
  const key = `${env.seed}|${mech}|${set.loss}|${set.reach}|${set.tilt}|${set.exportMin}|${set.picks}|${set.hwClass}|${set.combo}`;
  const hit = outCache.get(key);
  if (hit) return hit;
  const o = computeOutcome(day, mech, set, env);
  if (outCache.size >= 80) outCache.delete(outCache.keys().next().value!);
  outCache.set(key, o);
  return o;
}

function computeOutcome(day: Day, mech: MechId, set: Settings, env: Env): Outcome {
  const { dur, crash } = day;
  let kept: Uint8Array = new Uint8Array(N).fill(1);
  let durSeen: ArrayLike<number> = dur;
  let cutFlags: ArrayLike<number> | null = null;
  let picked: Uint32Array | null = null;
  if (mech === 'logi') kept = crashLogLoss(crash, { lossChanceIfCrash: set.loss, lossChanceOtherwise: 0 }, env.rng(S_LOSS)).kept;
  else if (mech === 'przezywalnosc') kept = survivorship(dur, set.reach).kept;
  else if (mech === 'samodobor') kept = selfSelection(dur, { baseChance: BASE_CHANCE, tilt: set.tilt }, env.rng(S_SELF)).kept;
  else if (mech === 'obciecie' || mech === 'cenzura') {
    const start = Float64Array.from(day.startFrac, (u) => u * set.exportMin);
    const c = censorAtCutoff(start, dur, set.exportMin, 0);
    if (mech === 'obciecie') kept = Uint8Array.from(c.censored, (x) => 1 - x);
    else { durSeen = c.observedDurationMin; cutFlags = c.censored; }
  } else if (mech === 'inspekcja') {
    picked = inspectionSample(dur, set.picks, env.rng(S_INSP)).picked;
    kept = new Uint8Array(N);
    for (const i of picked) kept[i] = 1;
  } else if (mech === 'wygodna') {
    kept = convenienceSample(Float64Array.from(day.hw, (h) => (h === set.hwClass ? 0 : 1)), day.hw.filter((h) => h === set.hwClass).length).kept;
  }
  if (set.combo && mech !== 'logi' && mech !== 'brak') {
    const loss = crashLogLoss(crash, { lossChanceIfCrash: set.loss, lossChanceOtherwise: 0 }, env.rng(S_LOSS)).kept;
    kept = Uint8Array.from(kept, (k, i) => k & loss[i]);
  }
  const crashMode = isCrashMech(mech);
  const values: number[] = [], cut: number[] = [];
  if (picked) { for (const i of picked) if (kept[i]) values.push(dur[i]); }
  else for (let i = 0; i < N; i++) if (kept[i]) { values.push(crashMode ? crash[i] : durSeen[i]); cut.push(cutFlags ? cutFlags[i] : 0); }
  let keptCount = 0;
  for (let i = 0; i < N; i++) keptCount += kept[i];
  let num = 0, cutCount = 0;
  for (const v of values) num += v;
  for (const c of cut) cutCount += c;
  let truthNum = 0;
  for (let i = 0; i < N; i++) truthNum += crashMode ? crash[i] : dur[i];
  const den = values.length;
  return {
    mech, crashMode, kept, keptCount, values, cut, cutCount, num, den,
    seen: crashMode ? (den > 0 ? num / den : NaN) : shownMean(num, den),
    truth: crashMode ? truthNum / N : shownMean(truthNum, N),
    truthNum,
  };
}

/** Suma długości i suma kwadratów długości (wzór paradoksu inspekcji, cała populacja dnia). */
export function lengthSums(day: Day): { sum: number; squares: number; ratio: number } {
  let sum = 0, squares = 0;
  for (const d of day.dur) { sum += d; squares += d * d; }
  return { sum, squares, ratio: Math.round(squares) / Math.round(sum) };
}
export const lengthBiasedTrue = (day: Day): number => lengthBiasedMean(day.dur);

// ───────── histogramy ─────────
const binOf = (d: number): number => Math.min(BINS - 1, Math.max(0, Math.floor(d / BIN_MIN)));
/** Lewy histogram: udział (z wszystkich N) sesji w koszyku — zachowanych i odrzuconych. */
const binMemo = new WeakMap<Outcome, unknown>();
function memo<T>(o: Outcome, f: () => T): T {
  if (!binMemo.has(o)) binMemo.set(o, f());
  return binMemo.get(o) as T;
}
export function truthBins(day: Day, o: Outcome): { kept: number[]; dropped: number[] } {
  return memo(o, () => truthBinsRaw(day, o));
}
function truthBinsRaw(day: Day, o: Outcome): { kept: number[]; dropped: number[] } {
  const kept = new Array<number>(BINS).fill(0), dropped = new Array<number>(BINS).fill(0);
  for (let i = 0; i < N; i++) (o.kept[i] ? kept : dropped)[binOf(day.dur[i])] += 1 / N;
  return { kept, dropped };
}
/** Prawy histogram: udział (z wartości w tabeli) w koszyku — pełne i ucięte. */
export function seenBins(o: Outcome): { full: number[]; cut: number[] } {
  const full = new Array<number>(BINS).fill(0), cut = new Array<number>(BINS).fill(0);
  const n = o.values.length;
  o.values.forEach((v, j) => ((o.cut[j] ? cut : full)[binOf(v)] += 1 / n));
  return { full, cut };
}
/** Słupki awarii: [bez awarii, awaria] — lewy z podziałem zachowane/odrzucone (udział z N), prawy udział w tabeli. */
export function crashBars(day: Day, o: Outcome): { kept: [number, number]; dropped: [number, number]; seen: [number, number] } {
  return memo(o, () => crashBarsRaw(day, o));
}
function crashBarsRaw(day: Day, o: Outcome): { kept: [number, number]; dropped: [number, number]; seen: [number, number] } {
  const kept: [number, number] = [0, 0], dropped: [number, number] = [0, 0];
  for (let i = 0; i < N; i++) (o.kept[i] ? kept : dropped)[day.crash[i]] += 1 / N;
  return { kept, dropped, seen: [1 - o.seen, o.seen] };
}

// ───────── kotwice z rozkładu (bez losowania) ─────────
const GRID: { d: number; w: number }[] = [];
for (let z = -8; z <= 8.0001; z += 0.005) GRID.push({ d: MEDIAN_MIN * Math.exp(SIGMA * z), w: Math.exp((-z * z) / 2) });
const W_SUM = GRID.reduce((a, g) => a + g.w, 0);
const expect = (f: (d: number) => number): number => GRID.reduce((a, g) => a + g.w * f(g.d), 0) / W_SUM;

export const TRUE_MEAN = meanDuration(); // 18,0
const TRUE_SD = TRUE_MEAN * Math.sqrt(Math.exp(SIGMA * SIGMA) - 1);
export const TRUE_CRASH = CRASHES / N;
export function anchorLogLoss(loss: number = LOSS): number {
  const keptCr = CRASHES * (1 - loss);
  return keptCr / (N - CRASHES + keptCr);
}
/** Wzór zamknięty: odsetek = 1 − Φ(ln(minuta / mediana) / σ); średnia = średnia dnia × (1 − Φ(ln(minuta / mediana) / σ − σ)) / odsetek. */
export function anchorSurvivor(reach: number = ARENA_MIN): { share: number; mean: number } {
  const z = Math.log(reach / MEDIAN_MIN) / SIGMA;
  const share = 1 - normalCdf(z);
  return { share, mean: (TRUE_MEAN * (1 - normalCdf(z - SIGMA))) / share };
}
export function anchorSelf(tilt: number = TILT): { share: number; mean: number } {
  const ch = (d: number): number => logistic(logit(BASE_CHANCE) + (tilt * (d - TRUE_MEAN)) / TRUE_SD);
  const share = expect(ch);
  return { share, mean: expect((d) => d * ch(d)) / share };
}
/** Start jednostajnie w oknie T min, eksport na końcu: obcięcie zostawia d ≤ T − start; cenzurowanie: min(d, T − start). */
export function anchorCutoff(T: number = EXPORT_MIN): { keptShare: number; truncMean: number; censMean: number } {
  const keep = (d: number): number => Math.max(0, 1 - d / T);
  const keptShare = expect(keep);
  return { keptShare, truncMean: expect((d) => d * keep(d)) / keptShare, censMean: expect((d) => (d >= T ? T / 2 : d - (d * d) / (2 * T))) };
}
export const anchorInspection = (): number => MEDIAN_MIN * Math.exp(1.5 * SIGMA * SIGMA); // 40,4
export const anchorConvenience = (k: 0 | 1 | 2 = QA_CLASS): number => CRASH_CHANCE[k];

// ───────── predykcje ─────────
export type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Predykcja kroku 3: nazwana pomyłka „jak zwykła średnia” (prawda ± 2 min) zawsze „daleko”. */
export function survivorVerdict(g: number, seen: number, truth: number): Verdict {
  const d = Math.abs(g - seen);
  if (d <= 1.5) return 'trafione';
  if (Math.abs(g - truth) <= 2 || Math.abs(g - truth) < d) return 'daleko';
  return d <= 5 ? 'blisko' : 'daleko';
}
/** Zadanie: eksport 600 min — „jak przy 60 min” (pomyłka) zawsze „daleko”. */
export function lateExportVerdict(g: number, seen: number, seenEarly: number): Verdict {
  const d = Math.abs(g - seen);
  if (d <= 0.5) return 'trafione';
  if (Math.abs(g - seenEarly) <= 1 || Math.abs(g - seenEarly) < d) return 'daleko';
  return d <= 1.5 ? 'blisko' : 'daleko';
}
