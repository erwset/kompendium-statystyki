/**
 * Lekcja 5.18 — model: warstwa Areny, przycięcia (tło + skupisko A), woksele, typowe maksimum tła.
 * Czyste obliczenia, bez tekstów.
 */
import type { Env, Vec3 } from '../../engine/types';
import { poissonCdf, poissonSf } from '../../stats/dist';
import type { Box3, VoxelGrid } from '../../world';
import { boxIntersectionVolume, countInVoxels, makeVoxelGrid, randomPointInBall, randomPointInBox, voxelBox, voxelCenter, voxelIndex } from '../../world';

/** Warstwa dostępna dla graczy: x −4…10, y 0…2, z −10…−4. */
export const LAYER: Box3 = { min: [-4, 0, -10], max: [10, 2, -4] };
export const LAYER_DIMS: Vec3 = [14, 2, 6];
export const VOLUME = LAYER_DIMS[0] * LAYER_DIMS[1] * LAYER_DIMS[2]; // 168 m³
export const BG_COUNT = 336;
export const A_COUNT = 40;
export const A_RADIUS = 0.5;
export const A_CENTER: Vec3 = [6, 0.5, -7];
/** B szukamy w odległości ponad tyle metrów od środka A. */
export const B_MIN_DIST = 2;
/** Liczba w wokselu B, o której mówi pytanie (16 razy średnia przy 0,5 m). */
export const B_TARGET = 4;
export const SIZES = [0.5, 1, 2] as const;
export const SMALL = 0.5;
export const MID = 1;
export const BIG = 2;
/** Próg z predykcji kroku 2: „co najmniej 3 przycięcia”. */
export const K_PRED = 3;
export const STREAM_BG = 1;
export const STREAM_A = 2;
export const DEFAULT_SEED_X = 248;

export const STEP_ORDER = ['zdarzenia', 'male', 'metr', 'przesuniecie', 'duze', 'brzeg', 'trwalosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface World {
  bg: Vec3[];
  a: Vec3[];
}

const inside = (p: Vec3, b: Box3 = LAYER): boolean => p.every((v, k) => v >= b.min[k] && v <= b.max[k]);

/** Tło: jednostajnie w warstwie (strumień 1). Skupisko A: jednostajnie w kuli (strumień 2), tylko część wewnątrz warstwy. */
export function drawWorld(env: Env, bgCount: number = BG_COUNT, aCount: number = A_COUNT, aRadius: number = A_RADIUS): World {
  const rb = env.rng(STREAM_BG);
  const bg = Array.from({ length: bgCount }, () => randomPointInBox(LAYER, rb));
  const ra = env.rng(STREAM_A);
  const a: Vec3[] = [];
  for (let i = 0, tries = 0; i < aCount && tries < aCount * 50; tries++) {
    const p = randomPointInBall(A_CENTER, aRadius, ra);
    if (inside(p)) { a.push(p); i++; }
  }
  return { bg, a };
}

export const allPoints = (w: World): Vec3[] => [...w.bg, ...w.a];

/** Siatka o boku `size`, przesunięta o sx w x i sz w z; w pionie zawsze od podłogi. */
export const gridOf = (size: number, sx = 0, sz = 0): VoxelGrid => makeVoxelGrid(size, { bounds: LAYER, offset: [sx, 0, sz] });

/** Tło na m³ (znane z konstrukcji: liczba przycięć tła / objętość warstwy). */
export const bgPerM3 = (bgCount: number = BG_COUNT): number => bgCount / VOLUME;
/** Średnio w wokselu = przycięcia tła na m³ × objętość woksela. */
export const meanPerVoxel = (size: number, bgCount: number = BG_COUNT): number => bgPerM3(bgCount) * size ** 3;
/** Liczba pełnych wokseli w warstwie = objętość warstwy / objętość woksela. */
export const fullVoxels = (size: number): number => VOLUME / size ** 3;

/** Szansa, że największy z n wokseli ma co najmniej k = 1 − (szansa, że woksel ma najwyżej k − 1)^n. */
export const probMaxAtLeast = (k: number, mean: number, n: number): number => 1 - poissonCdf(k - 1, mean) ** n;

export interface TypicalMax {
  n: number;
  mean: number;
  /** Mediana maksimum: najmniejsze k, przy którym szansa(maks. ≤ k) ≥ 50%. */
  median: number;
  /** Najmniejsze k, przy którym szansa(maks. ≤ k) ≥ 95%. */
  q95: number;
}

/** Typowe maksimum samego tła przy wokselu o boku `size`. */
export function typicalMax(size: number, bgCount: number = BG_COUNT): TypicalMax {
  const mean = meanPerVoxel(size, bgCount);
  const n = fullVoxels(size);
  let median = -1;
  for (let k = 0; k < 100_000; k++) {
    const p = poissonCdf(k, mean) ** n;
    if (median < 0 && p >= 0.5) median = k;
    if (p >= 0.95) return { n, mean, median, q95: k };
  }
  return { n, mean, median, q95: median };
}

/** Szansa, że jeden woksel ma co najmniej k przycięć. */
export const probAtLeast = (k: number, mean: number): number => poissonSf(k - 1, mean);

/** Najgorętszy woksel spośród tych, w które wpada któryś z punktów `pts` (remis — mniejszy numer). */
export function hotAt(grid: VoxelGrid, counts: ArrayLike<number>, pts: readonly Vec3[]): { voxel: number; count: number } {
  let best = { voxel: -1, count: -1 };
  for (const p of pts) {
    const v = voxelIndex(grid, p);
    if (v < 0) continue;
    if (counts[v] > best.count || (counts[v] === best.count && v < best.voxel)) best = { voxel: v, count: counts[v] };
  }
  return best;
}

/** Najgorętszy woksel, którego środek leży dalej niż `minDist` od środka A (remis — mniejszy numer). */
export function hottestFar(grid: VoxelGrid, counts: ArrayLike<number>, minDist: number = B_MIN_DIST): { voxel: number; count: number } {
  let best = { voxel: -1, count: -1 };
  for (let v = 0; v < counts.length; v++) {
    const c = voxelCenter(grid, v);
    if (Math.hypot(c[0] - A_CENTER[0], c[1] - A_CENTER[1], c[2] - A_CENTER[2]) <= minDist) continue;
    if (counts[v] > best.count) best = { voxel: v, count: counts[v] };
  }
  return best;
}

/** B: najgorętszy woksel 0,5 m (bez przesunięcia) z dala od A i punkty tła, które w nim leżą. */
export function findB(w: World): { voxel: number; count: number; pts: Vec3[] } {
  const g = gridOf(SMALL);
  const hit = hottestFar(g, countInVoxels(g, allPoints(w)));
  return { ...hit, pts: w.bg.filter((p) => voxelIndex(g, p) === hit.voxel) };
}

/** Ile wokseli 0,5 m (bez przesunięcia) ma co najmniej k przycięć samego tła. */
export function bgVoxelsAtLeast(w: World, k: number = K_PRED, size: number = SMALL): number {
  const c = countInVoxels(gridOf(size), w.bg);
  let n = 0;
  for (const x of c) if (x >= k) n++;
  return n;
}

/** Ułamek objętości woksela wewnątrz warstwy. */
export function insideFractions(grid: VoxelGrid): Float64Array {
  const out = new Float64Array(grid.count);
  const vol = grid.size ** 3;
  for (let v = 0; v < grid.count; v++) out[v] = boxIntersectionVolume(voxelBox(grid, v), LAYER) / vol;
  return out;
}

export interface Setting {
  size: number;
  sx: number;
  sz: number;
}

export interface MapStats {
  setting: Setting;
  grid: VoxelGrid;
  counts: Float64Array;
  tmax: TypicalMax;
  a: { voxel: number; count: number };
  b: { voxel: number; count: number };
}

/** Mapa przy danym ustawieniu: zliczenia, typowe maksimum, A i B. */
export function mapStats(w: World, bPts: readonly Vec3[], s: Setting, bgCount: number = BG_COUNT): MapStats {
  const grid = gridOf(s.size, s.sx, s.sz);
  const counts = countInVoxels(grid, allPoints(w));
  return { setting: s, grid, counts, tmax: typicalMax(s.size, bgCount), a: hotAt(grid, counts, w.a.length ? w.a : [A_CENTER]), b: hotAt(grid, counts, bPts) };
}

/** Świeci = więcej niż typowe maksimum (mediana maksimum samego tła). */
export const isHot = (count: number, t: TypicalMax): boolean => count > t.median;

/** Sześć ustawień testu trwałości: rozmiar × (bez przesunięcia, pół woksela w x i z). */
export const DURABILITY: Setting[] = SIZES.flatMap((size) => [{ size, sx: 0, sz: 0 }, { size, sx: size / 2, sz: size / 2 }]);

/** Średnie liczby przycięć tła w wokselach 1 m przesuniętych o 0,5 m, osobno dla pełnych, połówkowych i ćwiartkowych. */
export function edgeStats(w: World): Array<{ frac: number; voxels: number; mean: number }> {
  const g = gridOf(MID, MID / 2, MID / 2);
  const c = countInVoxels(g, w.bg);
  const f = insideFractions(g);
  return [1, 0.5, 0.25].map((frac) => {
    let n = 0, s = 0;
    for (let v = 0; v < g.count; v++) if (Math.abs(f[v] - frac) < 1e-9) { n++; s += c[v]; }
    return { frac, voxels: n, mean: n ? s / n : 0 };
  });
}

/** Ocena predykcji kroku 2 (wybór). */
export type PredOption = 'zero' | 'jeden' | 'kilka';
export function predVerdict(o: string): 'trafione' | 'blisko' | 'daleko' {
  if (o === 'kilka') return 'trafione';
  if (o === 'jeden') return 'blisko';
  return 'daleko';
}

/** Ocena predykcji zadania 3 (woksel w 25% wewnątrz). */
export const EDGE_FRAC = 0.25;
export function edgeVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = bgPerM3() * EDGE_FRAC * MID ** 3;
  const d = Math.abs(g - truth);
  if (d <= 0.05) return 'trafione';
  if (Math.abs(g - bgPerM3()) <= 0.05 || Math.abs(g - bgPerM3() / 2) <= 0.05) return 'daleko';
  return d <= 0.25 ? 'blisko' : 'daleko';
}
