/**
 * Lekcja 8.H1 — scena: Arena w rzucie 3D na płaską scenę karty (szablon ma stałą kamerę ortograficzną,
 * więc „obrót kamery” to obrót samej bryły przed rzutem), kostki wokseli, histogram liczebności.
 * Rzut: obrót wokół osi pionowej (yaw), pochylenie (pitch), rozsunięcie warstw wysokości (sep, m na warstwę).
 */
import { fmtCount, fmtInt } from '../../engine/format';
import { BANDS, bandFromPx, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { poissonPmf } from '../../stats/dist';
import { ARENA, ENTRANCE, HIGHLIGHT_MIN, NX, NY, VOXEL_M, countHistogram, summary, voxelNo } from './model';

export interface View3 {
  yaw: number;
  pitch: number;
  sep: number;
}

export const VIEW_OBLIQUE: View3 = { yaw: -0.45, pitch: 0.5, sep: 0 };
export const VIEW_SIDE: View3 = { yaw: 0, pitch: 0, sep: 1 };
export const mixView = (a: View3, b: View3, t: number): View3 => ({ yaw: a.yaw + (b.yaw - a.yaw) * t, pitch: a.pitch + (b.pitch - a.pitch) * t, sep: a.sep + (b.sep - a.sep) * t });

const CENTER: Vec3 = [0, 1, 2].map((k) => (ARENA.min[k] + ARENA.max[k]) / 2) as Vec3;
const LAYER_H = VOXEL_M;
export const layerOfY = (y: number): number => Math.min(NY - 1, Math.max(0, Math.floor((y - ARENA.min[1]) / LAYER_H)));

function rotate(p: Vec3, v: View3, layer: number): Vec3 {
  const x = p[0] - CENTER[0];
  const y = p[1] - CENTER[1] + v.sep * layer;
  const z = p[2] - CENTER[2];
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const x1 = x * c + z * s;
  const z1 = -x * s + z * c;
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
}

function corners(layer: number): Vec3[] {
  const y0 = ARENA.min[1] + layer * LAYER_H;
  const out: Vec3[] = [];
  for (const x of [ARENA.min[0], ARENA.max[0]]) for (const y of [y0, y0 + LAYER_H]) for (const z of [ARENA.min[2], ARENA.max[2]]) out.push([x, y, z]);
  return out;
}

function extent(v: View3): { u0: number; u1: number; v0: number; v1: number } {
  const pts = [0, 1, 2].flatMap((l) => corners(l).map((p) => rotate(p, v, l)));
  return { u0: Math.min(...pts.map((p) => p[0])), u1: Math.max(...pts.map((p) => p[0])), v0: Math.min(...pts.map((p) => p[1])), v1: Math.max(...pts.map((p) => p[1])) };
}

/** Skala (jednostki sceny na metr), przy której każdy z widoków mieści się w ramce. */
export function fitScale(frame: Band, views: View3[]): number {
  return Math.min(...views.map((v) => {
    const e = extent(v);
    return Math.min((frame.x1 - frame.x0) / (e.u1 - e.u0), (frame.y1 - frame.y0) / (e.v1 - e.v0));
  }));
}

export type Projector = (p: Vec3, layer: number) => Vec3;

/** Rzut punktu Areny do ramki: środek obrysu bryły w środku ramki. */
export function projector(frame: Band, view: View3, scale: number): Projector {
  const e = extent(view);
  const cu = (e.u0 + e.u1) / 2;
  const cv = (e.v0 + e.v1) / 2;
  const fx = (frame.x0 + frame.x1) / 2;
  const fy = (frame.y0 + frame.y1) / 2;
  return (p, layer) => {
    const r = rotate(p, view, layer);
    return [fx + scale * (r[0] - cu), fy + scale * (r[1] - cv), scale * r[2]];
  };
}

const EDGES: Array<[number, number]> = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
function boxEdges(min: Vec3, max: Vec3): Array<[Vec3, Vec3]> {
  const c: Vec3[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) c.push([x, y, z]);
  return EDGES.map(([a, b]) => [c[a], c[b]]);
}

export interface Cube {
  key: string;
  center: Vec3;
  count: number;
  side: number;
}

/** Kostki wokseli siatki 2 m z liczebności (kolejność wokseli siatki lekcji). */
export function lessonCubes(counts: readonly number[]): Cube[] {
  return counts.map((n, v) => {
    const ix = v % NX;
    const iy = Math.floor(v / NX) % NY;
    const iz = Math.floor(v / (NX * NY));
    return { key: `v${v}`, center: [ARENA.min[0] + (ix + 0.5) * VOXEL_M, ARENA.min[1] + (iy + 0.5) * VOXEL_M, ARENA.min[2] + (iz + 0.5) * VOXEL_M], count: n, side: VOXEL_M };
  });
}

export interface ArenaOpts {
  proj: Projector;
  scale: number;
  points: readonly Vec3[];
  /** Kolizje wyróżnione (np. sesja-bot) — pomarańczowe. */
  marked?: readonly Vec3[];
  cubes?: readonly Cube[];
  /** Krycie kostek i wyróżnień (0 — schowane, stałe klucze). */
  cubeOpacity?: number;
  /** Krok siatki na podłogach warstw (m) i wysokości podłóg z siatką. */
  gridStep?: number;
  gridPlanes?: number[];
  /** Obrys każdej warstwy 2 m osobno (do rozsuwania). */
  layerBoxes?: boolean;
  ballSize?: number;
  highlightMin?: number;
}

const cubeAlpha = (n: number, max: number): number => (n <= 0 ? 0 : 0.12 + 0.55 * Math.min(1, n / Math.max(1, max)));

/** Aktorzy Areny: obrys, siatka, kolizje, kostki wokseli i obrysy wokseli wyróżnionych. */
export function arenaActors(o: ArenaOpts): ActorSpec[] {
  const { proj, scale } = o;
  const seg = (a: Vec3, b: Vec3, layer: number): Vec3[] => [proj(a, layer), proj(b, layer)];
  const box: LineSeries[] = [];
  const layers = o.layerBoxes ? NY : 1;
  for (let l = 0; l < layers; l++) {
    const min: Vec3 = [ARENA.min[0], o.layerBoxes ? ARENA.min[1] + l * LAYER_H : ARENA.min[1], ARENA.min[2]];
    const max: Vec3 = [ARENA.max[0], o.layerBoxes ? min[1] + LAYER_H : ARENA.max[1], ARENA.max[2]];
    boxEdges(min, max).forEach(([a, b], i) => box.push({ key: `b${l}-${i}`, points: seg(a, b, l), color: 'ink', width: 1.5, opacity: 0.8 }));
  }
  const grid: LineSeries[] = [];
  const step = o.gridStep ?? VOXEL_M;
  for (const y of o.gridPlanes ?? [ARENA.min[1]]) {
    const l = o.layerBoxes ? layerOfY(y + 1e-9) : 0;
    for (let x = ARENA.min[0] + step; x < ARENA.max[0] - 1e-9; x += step) grid.push({ key: `gx${y}-${x}`, points: seg([x, y, ARENA.min[2]], [x, y, ARENA.max[2]], l), color: 'grid', width: 1, opacity: 0.7 });
    for (let z = ARENA.min[2] + step; z < ARENA.max[2] - 1e-9; z += step) grid.push({ key: `gz${y}-${z}`, points: seg([ARENA.min[0], y, z], [ARENA.max[0], y, z], l), color: 'grid', width: 1, opacity: 0.7 });
  }
  const ball = (o.ballSize ?? 0.25) * scale;
  const layerOf = (p: Vec3): number => (o.layerBoxes ? layerOfY(p[1]) : 0);
  const balls: BlockItem[] = o.points.map((p, i) => ({ key: `k${i}`, pos: proj(p, layerOf(p)), size: ball, color: 'blue', tags: ['kolizja'] }));
  (o.marked ?? []).forEach((p, i) => balls.push({ key: `m${i}`, pos: proj(p, layerOf(p)), size: ball, color: 'orange', tags: ['bot'] }));
  const op = o.cubeOpacity ?? 0;
  const cubes = o.cubes ?? [];
  const max = Math.max(1, ...cubes.map((c) => c.count));
  const hi = o.highlightMin ?? HIGHLIGHT_MIN;
  const cubeItems: BlockItem[] = cubes.map((c) => ({
    key: c.key,
    pos: proj(c.center, layerOf(c.center)),
    size: c.side * 0.8 * scale,
    color: 'blueSoft' as Color,
    opacity: cubeAlpha(c.count, max) * op,
    tags: c.count >= hi ? ['kostka', 'wyroznione'] : ['kostka'],
    info: `${fmtCount(c.count, 'kolizja', 'kolizje', 'kolizji')} w wokselu`,
  }));
  const marks: LineSeries[] = [];
  for (const c of cubes) {
    if (c.count < hi) continue;
    const h = c.side / 2;
    const l = layerOf(c.center);
    boxEdges([c.center[0] - h, c.center[1] - h, c.center[2] - h], [c.center[0] + h, c.center[1] + h, c.center[2] + h]).forEach(([a, b], i) =>
      marks.push({ key: `${c.key}-${i}`, points: seg(a, b, l), color: 'orange', width: 2.5, opacity: op, tags: ['wyroznione'] }),
    );
  }
  return [
    { kind: 'lines', id: 'arena-obrys', series: box },
    { kind: 'lines', id: 'arena-siatka', series: grid },
    { kind: 'blocks', id: 'kostki', shape: 'sphere', items: cubeItems },
    { kind: 'lines', id: 'wyroznione', series: marks },
    { kind: 'blocks', id: 'kolizje', shape: 'sphere', items: balls },
  ];
}

/** Punkt wejścia z Tunelu na scenie (do podpisu). */
export const entranceAt = (proj: Projector): Vec3 => proj(ENTRANCE, 0);

// ───────────────────────────── układ kroków karty ─────────────────────────────

/** Lewa kolumna kroków (pod nakładką nic nie rysujemy): ramka bryły i wiersze podpisów nad nią. */
export const STEP_FRAME: Band = bandFromPx(20, 362, 62, 316);
export const STEP_TITLE_Y = bandFromPx(0, 1, 20, 21).y1;
export const STEP_NOTE_Y = bandFromPx(0, 1, 40, 41).y1;
export const STEP_LEFT = bandFromPx(14, 15, 0, 1).x0;
export const STEP_SCALE = fitScale(STEP_FRAME, [VIEW_OBLIQUE, VIEW_SIDE]);

// ───────────────────────────── histogram liczebności (pas dolny, kroki 2–3) ─────────────────────────────

export interface HistNumbers {
  observed: number[];
  expected: number[];
}

export function histNumbers(counts: readonly number[]): HistNumbers {
  const observed = countHistogram(counts);
  const s = summary(counts);
  return { observed, expected: observed.map((_, k) => s.cells * poissonPmf(k, s.mean)) };
}

/** Słupki „ile wokseli ma k kolizji” i kreski oczekiwanych liczb przy czystym przypadku. */
export function histActors(counts: readonly number[], opacity: number, band: Band = BANDS.bottom): ActorSpec[] {
  const { observed, expected } = histNumbers(counts);
  const kMax = observed.length - 1;
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 1.3;
  const slot = (band.x1 - band.x0) / (kMax + 1);
  const xOf = (k: number): number => band.x0 + (k + 0.5) * slot;
  const peak = Math.max(...observed, ...expected);
  const h = (v: number): number => (v / peak) * (top - axisY);
  const bars: BlockItem[] = observed.map((n, k) => ({ key: `s${k}`, pos: [xOf(k), axisY + Math.max(h(n), 0.001) / 2, 0], size: [slot * 0.6, Math.max(h(n), 0.001), 0.05], color: 'blue', opacity: n > 0 ? opacity : 0, tags: ['histogram'], info: `${fmtCount(k, 'kolizja', 'kolizje', 'kolizji')} w wokselu: ${fmtCount(n, 'woksel', 'woksele', 'wokseli')}` }));
  const dashes: LineSeries[] = expected.map((e, k) => ({ key: `p${k}`, points: [[xOf(k) - slot * 0.42, axisY + h(e), 0.06], [xOf(k) + slot * 0.42, axisY + h(e), 0.06]], color: 'ink', width: 3, opacity, tags: ['poisson'] }));
  const labels: LabelItem[] = observed.map((n, k) => ({ key: `n${k}`, pos: [xOf(k), axisY + Math.max(h(n), h(expected[k])) + 0.4, 0], text: fmtInt(n), style: 'value', color: 'blue', anchor: 'center', opacity, tags: ['histogram'] }));
  labels.push({ key: 'leg', pos: [band.x0, band.y1, 0], text: 'liczba wokseli z daną liczbą kolizji; kreski: czysty przypadek (Poisson)', style: 'normal', anchor: 'left', opacity, keepLit: true });
  return [
    { kind: 'blocks', id: 'hist-slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'hist-poisson', series: dashes },
    { kind: 'axis', id: 'hist-os', from: [band.x0, axisY, 0], to: [band.x1, axisY, 0], ticks: observed.map((_, k) => ({ t: (k + 0.5) / (kMax + 1), label: fmtInt(k) })), title: 'kolizji w wokselu', opacity },
    { kind: 'labels', id: 'hist-podpisy', items: labels },
  ];
}

/** Woksele z co najmniej `HIGHLIGHT_MIN` kolizjami (numery). */
export const highlighted = (counts: readonly number[]): number[] => counts.flatMap((n, v) => (n >= HIGHLIGHT_MIN ? [v] : []));
export { voxelNo };
