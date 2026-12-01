/**
 * Lekcja 9.1 — stałe i czyste obliczenia (bez tekstów).
 * Pięć sesji z 1.10, Tunel (zadanie 1), Taras (zadanie 2), Arena z awatarami (pułapka 2, tablica z 9.2 —
 * lekcja 9.2 jeszcze nie istnieje, więc kopia), 200 sesji z generatora `generateRelatedPair(DEFAULT_PAIR)`.
 * Oś x zawsze w setkach obiektów (UNIT = 100).
 */
import type { Env } from '../../engine/types';
import { mean } from '../../stats/describe';
import { errorBowl, simpleRegression, sumSquaredErrors } from '../../stats/models';
import { DEFAULT_PAIR, generateRelatedPair } from '../../world';

export const UNIT = 100;
export const X5: readonly number[] = [2, 4, 5, 6, 8];
export const Y5: readonly number[] = [15, 19, 17, 18, 21];
export const TUNEL_X: readonly number[] = [2, 4, 6, 8];
export const TUNEL_Y: readonly number[] = [12, 11, 14, 15];
export const TARAS_X: readonly number[] = [1, 3, 5, 7];
export const TARAS_Y: readonly number[] = [10, 13, 13, 16];
export const TARAS_AT = 6;
/** Arena: awatary 5, 8, …, 62 (20 sesji); prawda 10 + 0,004 × awatary² (tablica z 9.2). */
export const ARENA_AV: readonly number[] = Array.from({ length: 20 }, (_, i) => 5 + 3 * i);
export const ARENA_Y: readonly number[] = [9.4, 10.3, 11.2, 11.3, 11.0, 11.7, 12.3, 13.3, 13.7, 13.5, 14.4, 15.4, 16.4, 17.7, 17.9, 20.0, 21.5, 22.8, 23.7, 26.4];
export const ARENA_CUT = 32;
export const ARENA_BASE = 10, ARENA_CURVE = 0.004;
export const arenaTruth = (av: number): number => ARENA_BASE + ARENA_CURVE * av * av;
export const ARENA_FAR = ARENA_AV[ARENA_AV.length - 1];

export const STREAM_BIG = 1, STREAM_BOT = 2;
export const N_BIG = DEFAULT_PAIR.n, N_BOT = 30, BOT_MS = 60;
export const PRED_AT = 6; // 600 obiektów
export const DEFAULT_SEED_91 = 100;

/** Prawda generatora: nachylenie = korelacja × odchylenie y / odchylenie x (x w setkach). */
export const trueSlope = (strength: number): number => (strength * DEFAULT_PAIR.ySd) / (DEFAULT_PAIR.xSd / UNIT);
export const trueIntercept = (strength: number): number => DEFAULT_PAIR.yMean - trueSlope(strength) * (DEFAULT_PAIR.xMean / UNIT);

/** Zakresy suwaków w krokach (nachylenie, przesunięcie) — także zasięg siatki miski. */
export const SLOPE = { min: -0.5, max: 2, step: 0.05 } as const;
export const ICPT = { min: 6, max: 21, step: 0.05 } as const;
export const GRID = 31;

export const STEP_ORDER = ['dane', 'pozioma', 'kwadraty', 'suwaki', 'miska', 'dno', 'korelacja', 'duze', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface Pair { x: number[]; y: number[] }

/** Zaokrąglenie do setnych (suwaki co 0,05 dają szum zmiennoprzecinkowy). */
export const r2 = (v: number): number => Math.round(v * 100) / 100;

export function drawBig(env: Env, strength: number = DEFAULT_PAIR.strength, n: number = N_BIG, stream: number = STREAM_BIG): Pair {
  const p = generateRelatedPair({ ...DEFAULT_PAIR, strength, n }, env.rng(stream));
  return { x: Array.from(p.x, (v) => v / UNIT), y: Array.from(p.y) };
}
export const drawBot = (env: Env): Pair => drawBig(env, DEFAULT_PAIR.strength, N_BOT, STREAM_BOT);

export interface Fit { slope: number; intercept: number; meanX: number; meanY: number; sxy: number; sxx: number; syy: number; sse: number }
export function fit(x: readonly number[], y: readonly number[]): Fit {
  const f = simpleRegression(x, y);
  return { slope: f.slope, intercept: f.intercept, meanX: f.meanX, meanY: f.meanY, sxy: f.sxy, sxx: f.sxx, syy: f.tss, sse: f.rss };
}
export const sse = (x: readonly number[], y: readonly number[], a: number, b: number): number => sumSquaredErrors(x, y, a, b);
export const residuals = (x: readonly number[], y: readonly number[], a: number, b: number): number[] => x.map((v, i) => y[i] - (a + b * v));

/**
 * Prosta 200 sesji „z pokazanych liczb": nachylenie i średnie do setnych, przesunięcie liczone z nich
 * (żeby każde działanie na ekranie zgadzało się z wypisanymi liczbami).
 */
export interface ShownFit { slope: number; meanX: number; meanY: number; intercept: number; sxy: number; sxx: number; reverse: number }
export function shownFit(p: Pair): ShownFit {
  const f = fit(p.x, p.y);
  const slope = r2(f.slope), meanX = r2(f.meanX), meanY = r2(f.meanY);
  return { slope, meanX, meanY, intercept: r2(meanY - slope * meanX), sxy: f.sxy, sxx: f.sxx, reverse: r2(f.syy / f.sxy) };
}
export const shownPredict = (s: ShownFit, x: number): number => r2(s.intercept + s.slope * x);

/** Siatka miski: wiersz = przesunięcie, kolumna = nachylenie. `centered` — przesunięcie mierzone w średnim x. */
export const linspace = (lo: number, hi: number, n: number = GRID): number[] => Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));
export function bowl(x: readonly number[], y: readonly number[], a: readonly [number, number], b: readonly [number, number], centered = false): Float64Array[] {
  const m = mean(x);
  return errorBowl(centered ? x.map((v) => v - m) : x, y, linspace(a[0], a[1]), linspace(b[0], b[1]));
}

/** Predykcja liczbowa z kroku 8: nazwane pomyłki (średnia y, samo nachylenie × 6) zawsze „daleko". */
export function predictVerdict(g: number, truth: number, ruleAnswer: number, mistakes: readonly number[]): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= 0.5 || Math.abs(g - ruleAnswer) < 0.05) return 'trafione';
  if (mistakes.some((m) => Math.abs(g - m) < d)) return 'daleko';
  return d <= 1.5 ? 'blisko' : 'daleko';
}

/** Zadanie 1: wszystkie sumy siatki w dziesięciotysięcznych (liczby całkowite). */
export const T1_SLOPE = { min: 0, max: 1.5, step: 0.05 } as const;
export const T1_ICPT = { min: 6, max: 14, step: 0.05 } as const;
export const T1_TOL = 1; // procent powyżej dna
export function t1Grid(): { sums: number[][]; min: number } {
  const ns = Math.round((T1_SLOPE.max - T1_SLOPE.min) / T1_SLOPE.step) + 1;
  const na = Math.round((T1_ICPT.max - T1_ICPT.min) / T1_ICPT.step) + 1;
  const sums: number[][] = [];
  let min = Infinity;
  for (let i = 0; i < ns; i++) {
    const row: number[] = [];
    for (let j = 0; j < na; j++) {
      const v = Math.round(sse(TUNEL_X, TUNEL_Y, r2(T1_ICPT.min + j * T1_ICPT.step), r2(T1_SLOPE.min + i * T1_SLOPE.step)) * 10000);
      row.push(v);
      if (v < min) min = v;
    }
    sums.push(row);
  }
  return { sums, min };
}
/** „Najwyżej o 1% więcej od dna" na liczbach całkowitych: 100 × suma ≤ 101 × dno. */
export const t1Ok = (v: number, min: number): boolean => 100 * v <= (100 + T1_TOL) * min;
