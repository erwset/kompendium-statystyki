// Lekcja 10.3 — model: szereg pulpitu, wygładzanie, spokój, opóźnienie (bez tekstów).
import type { Env } from '../../engine/types';
import { exponentialSmoothing, movingAverage, percentile, sd } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { simulateAR1, smoothingDelay, smoothingNoiseRatio, stepResponseDelay, type SmootherKind } from '../../stats/timeseries';

export const N_MIN = 240, PRE = 64, LEVEL = 20, NOISE_SD = 1, JUMP = 1.5, JUMP_AT = 120;
export const W = 16, ALPHA = 2 / (W + 1), W_MAX = 64, K_SIGMA = 3, TARGET_SD = 0.25, DEADLINE_90 = 16;
export const SD_FROM = 20, SD_TO = 110;            // minuty do odczytu rozrzutu linii z danych (przed skokiem)
export const Y_DOMAIN: [number, number] = [16, 25];
export const STREAM_DATA = 1, SIM_RUNS = 2000, SIM_SEED = 1003;
export const DEFAULT_SEED_103 = 118;
export const STEP_ORDER = ['pytanie', 'spokoj', 'skok', 'wykladnicze', 'kompromis', 'widac', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
export type Kind = 'ma' | 'ew';
const KIND: Record<Kind, SmootherKind> = { ma: 'moving-average', ew: 'exponential' };

export interface SeriesOpts { sd?: number; phi?: number; jump?: number; at?: number }
/** Surowe minuty: PRE minut historii (niewidocznej) + N_MIN minut pulpitu; skok od minuty `at` pulpitu. */
export function drawRaw(env: Env, o: SeriesOpts = {}): number[] {
  const sdN = o.sd ?? NOISE_SD, phi = o.phi ?? 0, jump = o.jump ?? JUMP, at = o.at ?? JUMP_AT;
  const noise = simulateAR1(PRE + N_MIN, phi, sdN * Math.sqrt(1 - phi * phi), env.rng(STREAM_DATA));
  return Array.from(noise, (v, i) => LEVEL + v + (i - PRE >= at ? jump : 0));
}
/** Linia wygładzona na minutach pulpitu (historia pozwala liczyć ją od minuty 0). */
export function smoothLine(raw: readonly number[], kind: Kind, param: number): number[] {
  const s = kind === 'ma' ? movingAverage(raw, param, 'trailing') : exponentialSmoothing(raw, param);
  return Array.from(s.subarray(PRE));
}
export const shown = (raw: readonly number[]): number[] => raw.slice(PRE);

export const calm = (kind: Kind, p: number): number => smoothingNoiseRatio(KIND[kind], p);
export const meanLag = (kind: Kind, p: number): number => smoothingDelay(KIND[kind], p);
export const delayTo = (kind: Kind, p: number, frac: number): number => stepResponseDelay(KIND[kind], p, frac);
/** Część skoku pokazana po x minutach od minuty skoku (x ≥ 0; dla x całkowitych dokładnie jak wygładzanie). */
export function response(kind: Kind, p: number, x: number): number {
  if (x < 0) return 0;
  return kind === 'ma' ? Math.min(1, (x + 1) / p) : 1 - (1 - p) ** (x + 1);
}
/** Krzywa kompromisu (jednakowa dla obu metod): średnie opóźnienie przy danym spokoju. */
export const lagForCalm = (s: number): number => (1 / (s * s) - 1) / 2;
export const alphaForWindow = (w: number): number => 2 / (w + 1);

/** Spokój przy szumie z pamięcią φ (odchylenie linii przy odchyleniu surowym 1). */
export function calmWithMemory(kind: Kind, p: number, phi: number): number {
  if (kind === 'ew') { const b = (1 - p) * phi; return Math.sqrt((p / (2 - p)) * ((1 + b) / (1 - b))); }
  let v = 1;
  for (let k = 1; k < p; k++) v += 2 * (1 - k / p) * phi ** k;
  return Math.sqrt(v / p);
}
/** Najmniejsze okno średniej kroczącej z odchyleniem linii ≤ cel przy pamięci φ (null — powyżej limitu). */
export function windowForCalm(phi: number, target = TARGET_SD, limit = 5000): number | null {
  let pw = 1, sumA = 0, sumB = 0;     // sumA = Σ φ^k, sumB = Σ k φ^k dla k < w
  for (let w = 1; w <= limit; w++) {
    if (w > 1) { pw *= phi; sumA += pw; sumB += (w - 1) * pw; }
    const v = (1 + 2 * (sumA - sumB / w)) / w;
    if (Math.sqrt(v) <= target + 1e-12) return w;
  }
  return null;
}

/** Odchylenie (przez liczbę wartości) linii w minutach [od, do]. */
export const lineSd = (line: readonly number[], from = SD_FROM, to = SD_TO): number => sd(line.slice(from, to + 1), 0);

export interface Crossing { delay: number | null; minute: number | null; falseBefore: number }
/** Pierwsza minuta od skoku, w której linia przekracza próg (w stronę skoku), i liczba wcześniejszych wyjść poza próg. */
export function crossing(line: readonly number[], threshold: number, at: number, up = true): Crossing {
  const over = (v: number): boolean => (up ? v > threshold : v < threshold);
  let falseBefore = 0;
  for (let t = 0; t < Math.min(at, line.length); t++) if (over(line[t]) && (t === 0 || !over(line[t - 1]))) falseBefore++;
  for (let t = at; t < line.length; t++) if (over(line[t])) return { delay: t - at, minute: t, falseBefore };
  return { delay: null, minute: null, falseBefore };
}
/** Ile razy linia przecina poziom (zmiana strony). */
export function levelCrossings(line: readonly number[], level = LEVEL): number {
  let c = 0;
  for (let t = 1; t < line.length; t++) if ((line[t] - level) * (line[t - 1] - level) < 0) c++;
  return c;
}
export const rangeOf = (xs: readonly number[]): number => Math.max(...xs) - Math.min(...xs);

/** Pułapka 1: 2 000 przebiegów czystego szumu, średnia krocząca z okna w; rozstęp linii i przecięcia poziomu. */
export interface NoiseSim { lo: number; med: number; hi: number; crossings: number }
const simCache = new Map<number, NoiseSim>();
export function noiseSim(w: number): NoiseSim {
  let r = simCache.get(w);
  if (r) return r;
  const rng = new Rng(SIM_SEED, w), ranges: number[] = [];
  let cross = 0;
  const raw = new Float64Array(PRE + N_MIN);
  for (let i = 0; i < SIM_RUNS; i++) {
    for (let t = 0; t < raw.length; t++) raw[t] = LEVEL + rng.normal(0, NOISE_SD);
    const line = Array.from(movingAverage(raw, w, 'trailing').subarray(PRE));
    ranges.push(rangeOf(line)); cross += levelCrossings(line);
  }
  r = { lo: percentile(ranges, 5), med: percentile(ranges, 50), hi: percentile(ranges, 95), crossings: cross / SIM_RUNS };
  simCache.set(w, r);
  return r;
}
