/**
 * Lekcja 5.18 — budowa obrazu [3D]: warstwa Areny, przycięcia (niebieskie kropki — wszystkie zdarzenia),
 * woksele jako kostki o kryciu „liczba / średnia”, obwódka `accent` nad typowym maksimum tła,
 * podpisy A i B, kula prawdy (`ink`). Stały komplet aktorów, żeby przejścia nie migały.
 */
import { fmtCount, fmtCountCase, fmtNum } from '../../engine/format';
import type { BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { Box3, VoxelGrid } from '../../world';
import { voxelBox } from '../../world';
import type { MapStats, World } from './model';
import { A_CENTER, A_RADIUS, LAYER, LAYER_DIMS, insideFractions } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const przyciec = (n: number): string => fmtCount(n, 'przycięcie', 'przycięcia', 'przycięć');
/** Narzędnik: „z 4 przycięciami”. */
export const przycieciami = (n: number): string => fmtCountCase(n, 'przycięciem', 'przycięciami');
export const wokseli = (n: number): string => fmtCount(n, 'woksel', 'woksele', 'wokseli');
/** Dopełniacz: „z 1 344 wokseli”. */
export const wokseliGen = (n: number): string => fmtCountCase(n, 'woksela', 'wokseli');
/** Miejscownik: „przy 1 344 wokselach”. */
export const wokselach = (n: number): string => fmtCountCase(n, 'wokselu', 'wokselach');
/** „0,5 m” — rozmiar albo przesunięcie. */
export const m = (x: number): string => `${fmtNum(x, 2)} m`;
/** Średnio w wokselu: dokładna liczba bez zbędnych zer. */
export const avg = (x: number): string => fmtNum(x, 3);
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── kamery ─────────────────────────────

const TARGET: Vec3 = [3, 0.8, -7];
/** 40° z góry, od strony zachodu (−x) i od wejścia (+z). */
export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [-5.4, 13.7, 5.9], target: TARGET, fov: 32, viewWidth: 17.5, orbit: true };
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [3, 24, -7], target: [3, 0, -7], fov: 32, viewWidth: 16.5, orbit: true };

// ───────────────────────────── elementy ─────────────────────────────

const clip = (b: Box3): Box3 => ({
  min: [0, 1, 2].map((k) => Math.max(b.min[k], LAYER.min[k])) as Vec3,
  max: [0, 1, 2].map((k) => Math.min(b.max[k], LAYER.max[k])) as Vec3,
});

function boxEdges(b: Box3, key: string, color: LineSeries['color'], width: number, tags?: string[]): LineSeries[] {
  const [x0, y0, z0] = b.min;
  const [x1, y1, z1] = b.max;
  const lines: Vec3[][] = [
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y0, z0]],
    [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [x0, y1, z0]],
    [[x0, y0, z0], [x0, y1, z0]],
    [[x1, y0, z0], [x1, y1, z0]],
    [[x1, y0, z1], [x1, y1, z1]],
    [[x0, y0, z1], [x0, y1, z1]],
  ];
  return lines.map((points, k) => ({ key: `${key}-${k}`, points, color, width, ...(tags ? { tags } : {}) }));
}

/** Linie siatki na podłodze (granice wokseli w x i z), przycięte do warstwy. */
function floorGrid(g: VoxelGrid): LineSeries[] {
  const out: LineSeries[] = [];
  const y = 0.01;
  for (let i = 0; i <= g.dims[0]; i++) {
    const x = g.origin[0] + i * g.size;
    if (x > LAYER.min[0] + 1e-9 && x < LAYER.max[0] - 1e-9) out.push({ key: `gx${i}`, points: [[x, y, LAYER.min[2]], [x, y, LAYER.max[2]]], color: 'grid', width: 1, opacity: 0.7 });
  }
  for (let k = 0; k <= g.dims[2]; k++) {
    const z = g.origin[2] + k * g.size;
    if (z > LAYER.min[2] + 1e-9 && z < LAYER.max[2] - 1e-9) out.push({ key: `gz${k}`, points: [[LAYER.min[0], y, z], [LAYER.max[0], y, z]], color: 'grid', width: 1, opacity: 0.7 });
  }
  return out;
}

const RATIO_FULL = 16;
const MAX_VOXELS = 400;
const MAX_HOT = 60;

/** Kostki wokseli z liczbą powyżej średniej; krycie rośnie z liczbą / średnią (z poprawką: gęstość / średnia). */
function voxelItems(ms: MapStats, correction: boolean): BlockItem[] {
  const { grid, counts, tmax } = ms;
  const frac = correction ? insideFractions(grid) : null;
  const value = (v: number): number => (frac ? counts[v] / Math.max(frac[v], 1e-9) : counts[v]);
  const idx: number[] = [];
  for (let v = 0; v < grid.count; v++) if (counts[v] > 0 && value(v) > tmax.mean) idx.push(v);
  idx.sort((a, b) => value(b) - value(a) || a - b);
  return idx.slice(0, MAX_VOXELS).map((v) => {
    const b = clip(voxelBox(grid, v));
    const ratio = value(v) / tmax.mean;
    const size = [0, 1, 2].map((k) => Math.max(0.01, (b.max[k] - b.min[k]) * 0.96)) as Vec3;
    const pos = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) as Vec3;
    return { key: `v${v}`, pos, size, color: 'blue' as const, opacity: 0.05 + 0.45 * Math.min(1, ratio / RATIO_FULL), tags: ['mapa'], info: `woksel: ${przyciec(counts[v])}, ${fmtNum(ratio, 1)} × średnia` };
  });
}

function hotEdges(ms: MapStats): LineSeries[] {
  const out: LineSeries[] = [];
  for (let v = 0; v < ms.grid.count && out.length < MAX_HOT * 6; v++) if (ms.counts[v] > ms.tmax.median) out.push(...boxEdges(clip(voxelBox(ms.grid, v)), `h${v}`, 'accent', 2, ['goracy']));
  return out;
}

const centroid = (pts: readonly Vec3[]): Vec3 => [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / Math.max(1, pts.length)) as Vec3;

export interface Look {
  w: World;
  bPts: readonly Vec3[];
  map: MapStats | null;
  top?: boolean;
  truth?: boolean;
  /** Promień kuli prawdy (domyślnie promień A z lekcji). */
  truthRadius?: number;
  correction?: boolean;
  /** Pokaż A i B (litery albo liczby w ich najgorętszych wokselach). */
  marks?: boolean;
  overlay?: OverlaySpec;
  caption: string;
}

export function sceneOf(l: Look): SceneSpec {
  const ms = l.map;
  const labels: LabelItem[] = [];
  if (l.marks !== false) {
    const at = (voxel: number, fallback: Vec3): Vec3 => {
      if (!ms || voxel < 0) return [fallback[0], fallback[1] + 0.7, fallback[2]];
      const b = clip(voxelBox(ms.grid, voxel));
      return [(b.min[0] + b.max[0]) / 2, b.max[1] + 0.25, (b.min[2] + b.max[2]) / 2];
    };
    const aText = ms ? `A: ${fmtNum(ms.a.count, 0)}` : 'A';
    const bText = ms ? `B: ${fmtNum(ms.b.count, 0)}` : 'B';
    const pa = at(ms?.a.voxel ?? -1, A_CENTER);
    const pb = l.bPts.length ? at(ms?.b.voxel ?? -1, centroid(l.bPts)) : null;
    // A i B rozsuwamy w poziomie ekranu: podpis bliżej lewej strony kotwiczony z prawej i odwrotnie
    const sx = (p: Vec3): number => (l.top ? p[0] : 0.84 * p[0] + 0.55 * p[2]);
    const bRight = pb ? sx(pb) >= sx(pa) : true;
    labels.push({ key: 'A', pos: pa, text: aText, style: 'value', color: 'ink', anchor: bRight ? 'right' : 'left', tags: ['A'] });
    if (pb) labels.push({ key: 'B', pos: pb, text: bText, style: 'value', color: 'ink', anchor: bRight ? 'left' : 'right', tags: ['B'] });
  }
  const pts = [...l.w.bg, ...l.w.a];
  return {
    camera: l.top ? CAM_TOP : CAM_MAIN,
    actors: [
      { kind: 'plane', id: 'podloga', center: [(LAYER.min[0] + LAYER.max[0]) / 2, 0, (LAYER.min[2] + LAYER.max[2]) / 2], size: [LAYER_DIMS[0], LAYER_DIMS[2]], normal: 'y', color: 'floor' },
      { kind: 'lines', id: 'warstwa', series: boxEdges(LAYER, 'w', 'grid', 1.5) },
      { kind: 'lines', id: 'siatka', series: ms ? floorGrid(ms.grid) : [] },
      { kind: 'blocks', id: 'woksele', shape: 'box', items: ms ? voxelItems(ms, l.correction === true) : [] },
      { kind: 'lines', id: 'goracy', series: ms ? hotEdges(ms) : [] },
      { kind: 'blocks', id: 'przyciecia', shape: 'sphere', items: pts.map((p, i) => ({ key: `p${i}`, pos: p, size: 0.12, color: 'blue', tags: ['zdarzenia'] })) },
      { kind: 'blocks', id: 'prawda', shape: 'sphere', items: l.truth ? [{ key: 'kula', pos: A_CENTER, size: 2 * (l.truthRadius ?? A_RADIUS), color: 'ink', opacity: 0.2, tags: ['prawda'], info: 'prawdziwe skupisko A' }] : [] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    ...(l.overlay ? { overlays: [l.overlay] } : {}),
    caption: l.caption,
  };
}
