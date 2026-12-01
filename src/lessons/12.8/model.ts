/**
 * Lekcja 12.8 — model: przelot testowy (trzy odcinki bez drgania), minuta Areny z przycięciami,
 * warstwy sprzętu przed i po buildzie. Bez tekstów.
 */
import type { Env } from '../../engine/types';
import {
  HARDWARE_SHARES,
  THREE_SEGMENTS,
  ZONES,
  fpsBySegment,
  frameStats,
  generateFrameSeries,
  zoneFrameMs,
  type FrameSegment,
  type HardwareIndex,
  type PerHardware,
  type ZoneId,
} from '../../world';

export const STREAM_FLIGHT = 1, STREAM_ARENA = 2;
export const DEFAULT_SEED_12_8 = 1;
export const MEDIUM: HardwareIndex = 1;
/** Przycięcie: szansa na klatkę, o ile dłuższa klatka, próg zliczania. */
export const STUTTER_CHANCE = 0.01, STUTTER_MS = 100, THRESHOLD_MS = 50, ARENA_SECONDS = 60, ARENA_JITTER = 0.1;
/** Zadanie 3: szansa przycięcia po zmianie. */
export const STUTTER_CHANCE_2 = 0.02;
export const SEGMENTS: readonly FrameSegment[] = THREE_SEGMENTS;
/** Przelot bez losowania: FPS odcinków, klatki, czas i obie średnie (do treści predykcji). */
export const SEG_FPS = SEGMENTS.map((s) => 1000 / zoneFrameMs(s.zone, 1));
export const FLIGHT_SECONDS = SEGMENTS.reduce((a, s) => a + s.seconds, 0);
export const FLIGHT_FRAMES = SEGMENTS.reduce((a, s, k) => a + s.seconds * SEG_FPS[k], 0);
export const FLIGHT_FPS = FLIGHT_FRAMES / FLIGHT_SECONDS;
export const FLIGHT_SEG_MEAN = SEG_FPS.reduce((a, b) => a + b, 0) / SEG_FPS.length;

export const STEP_ORDER = ['odcinki', 'srednia-odcinkow', 'klatki-czas', 'czasy-klatek', 'chwilowe', 'ogon', 'przyciecia', 'warstwy', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
export const zoneName = (id: ZoneId): string => ZONES.find((z) => z.id === id)!.name;
export const sum = (xs: ArrayLike<number>): number => { let s = 0; for (let i = 0; i < xs.length; i++) s += xs[i]; return s; };

// ───────────── przelot ─────────────

export interface Series { ms: Float64Array; seg: Uint16Array; seconds: number[]; zones: ZoneId[] }

export interface SeriesConfig { segments: readonly FrameSegment[]; hardware: HardwareIndex; jitter: number; chance: number; stutterMs: number }

export function makeSeries(cfg: SeriesConfig, env: Env, stream = STREAM_FLIGHT): Series {
  const s = generateFrameSeries({ hardware: cfg.hardware, segments: cfg.segments.map((x) => ({ ...x })), jitter: cfg.jitter, stutterChance: cfg.chance, stutterMs: cfg.stutterMs }, env.rng(stream));
  return { ms: s.frameMs, seg: s.segment, seconds: cfg.segments.map((x) => x.seconds), zones: cfg.segments.map((x) => x.zone) };
}

export const FLIGHT_CFG: SeriesConfig = { segments: SEGMENTS, hardware: MEDIUM, jitter: 0, chance: 0, stutterMs: STUTTER_MS };

/** Przelot kroków 1–5 nie zależy od ziarna (drganie 0, bez przycięć) — liczony raz. */
let flightCache: Series | null = null;
export function flight(env: Env): Series {
  if (!flightCache) flightCache = makeSeries(FLIGHT_CFG, env);
  return flightCache;
}

export interface SegmentRow { zone: ZoneId; seconds: number; frames: number; fps: number }
export interface Methods { rows: SegmentRow[]; frames: number; seconds: number; totalMs: number; segMean: number; overall: number; instant: number; meanMs: number }

/** Trzy średnie FPS. Czas odcinka = zadana długość (ostatnia klatka może wystawać o ułamek klatki). */
export function methods(s: Series): Methods {
  const by = fpsBySegment(s.ms, s.seg), st = frameStats(s.ms);
  const rows = s.zones.map((zone, k) => ({ zone, seconds: s.seconds[k], frames: by.perSegment[k]?.frames ?? 0, fps: by.perSegment[k]?.fps ?? 0 }));
  return { rows, frames: st.frames, seconds: st.totalMs / 1000, totalMs: st.totalMs, segMean: by.meanOfSegmentFps, overall: st.fps, instant: st.fpsMeanOfInstant, meanMs: st.meanFrameMs };
}

// ───────────── minuta Areny ─────────────

export interface Arena { ms: number[]; smooth: number[] }

export function arenaMinute(env: Env, chance = STUTTER_CHANCE, stutterMs = STUTTER_MS): Arena {
  const s = generateFrameSeries({ hardware: MEDIUM, segments: [{ zone: 'arena', seconds: ARENA_SECONDS }], jitter: ARENA_JITTER, stutterChance: chance, stutterMs }, env.rng(STREAM_ARENA));
  return { ms: Array.from(s.frameMs), smooth: Array.from(s.smoothMs) };
}

export const countAbove = (ms: ArrayLike<number>, thr: number): number => { let c = 0; for (let i = 0; i < ms.length; i++) if (ms[i] > thr) c++; return c; };

/** Podsumowanie płynności: liczby zaokrąglone tak, jak je pokazujemy; FPS liczone z pokazanych liczb. */
export interface Smooth { frames: number; seconds: number; fps: number; meanMs: number; median: number; p95: number; p99: number; worstMs: number; worstCount: number; low: number }
export function smoothness(ms: ArrayLike<number>): Smooth {
  const st = frameStats(ms);
  const seconds = round(st.totalMs / 1000, 2), worstMs = round(st.worstOnePercentMs, 1);
  return { frames: st.frames, seconds, fps: st.frames / seconds, meanMs: round(st.meanFrameMs, 2), median: round(st.medianMs, 1), p95: round(st.p95Ms, 1), p99: round(st.p99Ms, 1), worstMs, worstCount: Math.ceil(st.frames / 100), low: 1000 / worstMs };
}

/** Oczekiwany średni czas klatki z przycięciami i oczekiwany spadek średniego FPS. */
export const expectedMs = (baseMs: number, chance: number, stutterMs: number): number => baseMs + chance * stutterMs;
export const ARENA_MS = zoneFrameMs('arena', MEDIUM);
export const EXPECTED_DROP = 1 - ARENA_MS / expectedMs(ARENA_MS, STUTTER_CHANCE, STUTTER_MS);

/** Predykcja kroku 6: która opcja opisuje spadek średniego FPS. */
export type DropOption = 'piec-procent' | 'polowa' | 'piec-razy';
export function dropOption(drop: number): DropOption {
  if (drop < 0.25) return 'piec-procent';
  return drop < 0.7 ? 'polowa' : 'piec-razy';
}

/** Przycięcia na minutę przy tej samej szansie na klatkę (bez losowania). */
export const perMinuteNaive = (baseMs: number, chance: number): number => chance * 60000 / baseMs;
export const perMinute = (baseMs: number, chance: number, stutterMs: number): number => chance * 60000 / expectedMs(baseMs, chance, stutterMs);
export const TARAS_MS = zoneFrameMs('taras', MEDIUM);

// ───────────── warstwy ─────────────

export const CLASS_FPS: PerHardware = [0, 1, 2].map((k) => 1000 / zoneFrameMs('arena', k as HardwareIndex)) as PerHardware;
export const CLASS_MS: PerHardware = [0, 1, 2].map((k) => zoneFrameMs('arena', k as HardwareIndex)) as PerHardware;
export const IMPROVE_FPS = 2;
export const SHARES_BEFORE: PerHardware = [...HARDWARE_SHARES] as PerHardware;
export const SHARES_AFTER: PerHardware = [0.4, 0.4, 0.2];
export const weighted = (shares: readonly number[], fps: readonly number[]): number => shares.reduce((a, s, k) => a + s * fps[k], 0);
export const plus = (fps: readonly number[], d: number): PerHardware => fps.map((f) => f + d) as PerHardware;

export interface Layers { before: PerHardware; after: PerHardware; fpsBefore: PerHardware; fpsAfter: PerHardware; mBefore: number; mAfter: number; mFixed: number; scaled: boolean }
/** Udziały słabego i mocnego (średni = reszta); suma ponad 100% → słaby i mocny przeskalowane. */
export function sharesOf(weak: number, strong: number): { shares: PerHardware; scaled: boolean } {
  const t = weak + strong;
  if (t > 1) return { shares: [weak / t, 0, strong / t], scaled: true };
  return { shares: [weak, 1 - t, strong], scaled: false };
}
export function layers(before: PerHardware, after: PerHardware, improve: number, scaled = false): Layers {
  const fpsAfter = plus(CLASS_FPS, improve);
  return { before, after, fpsBefore: CLASS_FPS, fpsAfter, mBefore: weighted(before, CLASS_FPS), mAfter: weighted(after, fpsAfter), mFixed: weighted(before, fpsAfter), scaled };
}
export const LAYERS: Layers = layers(SHARES_BEFORE, SHARES_AFTER, IMPROVE_FPS);

/** Predykcja kroku 2. Nazwane pomyłki: średnia odcinków i średnia chwilowych FPS — zawsze „daleko”. */
export function guessVerdict(g: number, m: Methods): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - m.overall);
  if (d <= 0.5) return 'trafione';
  if (Math.abs(g - m.segMean) <= 1.5 || Math.abs(g - m.instant) <= 1.5) return 'daleko';
  return d <= 3 ? 'blisko' : 'daleko';
}

/** Zadanie 3: trafione ±1,5 FPS; nazwana pomyłka („dwa razy mniej FPS”) — daleko. */
export const TASK3_TOL = 1.5;
