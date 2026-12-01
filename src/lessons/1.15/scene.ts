/**
 * Lekcja 1.15 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Arena to szkielet pudła z linii, podłoga i półprzezroczysta płyta balkonu nad wejściem z Tunelu.
 * Próbka = mała niebieska kulka; środek ciężkości = kulka `accent` z przerywaną kreską do podłogi.
 * Każdy obraz ma ten sam komplet aktorów (puste, gdy niepotrzebne) — przejścia i animacje kroków
 * nie gubią niczego skokiem.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import {
  ARENA,
  ARENA_SIZE,
  BALCONY_PLATE,
  DIMS2,
  ENTRANCE,
  GRID,
  GRID_STEP,
  PROFILE_Y,
  SHOW_SHARE,
  node2,
  node3,
  type CloudSummary,
  type V3,
  type VoxelSummary,
} from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** „1,2 m". */
export const m = (x: number, d = 1): string => `${fmtFixed(x, d)} m`;
/** Pozycja „(0,62; 2,80; −5,42)" — te same miejsca po przecinku w każdej współrzędnej. */
export const pos3 = (p: ArrayLike<number>, d = 2): string => `(${fmtFixed(p[0], d)}; ${fmtFixed(p[1], d)}; ${fmtFixed(p[2], d)})`;
export const probek = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
/** Średnia liczba próbek z odmianą: „13,5 próbki”, ale „14 próbek”. */
export function probekAvg(x: number, d = 1): string {
  const text = fmtNum(x, d);
  return text.includes(',') ? `${text} próbki` : probek(Math.round(x));
}
export const wokseli = (n: number): string => fmtCount(n, 'woksel', 'woksele', 'wokseli');
export const skupisk = (n: number): string => fmtCount(n, 'skupisko', 'skupiska', 'skupisk');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

// ───────────────────────────── kamery ─────────────────────────────

const TARGET: Vec3 = [3, 2.4, -7];
/** Widok z ukosa: z przodu, z prawej i z góry — widać wysokość i balkon. */
export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [12.5, 10.5, 9], target: TARGET, fov: 32, viewWidth: 17.5, orbit: true };
/** Widok z góry (pionowo w dół); „góra" ekranu to tylna ściana Areny. */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [3, 25, -7], target: [3, 0, -7], fov: 32, viewWidth: 16.5, orbit: true };

/** Kamera obrócona wokół pionu przez środek kadru o kąt `turn` (pełny obrót = 1). */
export function orbitCamera(turn: number): CameraSpec {
  const a = turn * 2 * Math.PI;
  const dx = CAM_MAIN.position[0] - TARGET[0];
  const dz = CAM_MAIN.position[2] - TARGET[2];
  return {
    ...CAM_MAIN,
    position: [TARGET[0] + dx * Math.cos(a) - dz * Math.sin(a), CAM_MAIN.position[1], TARGET[2] + dx * Math.sin(a) + dz * Math.cos(a)],
  };
}

// ───────────────────────────── Arena ─────────────────────────────

function arenaEdges(): LineSeries[] {
  const [x0, y0, z0] = ARENA.min;
  const [x1, y1, z1] = ARENA.max;
  const c = (x: number, y: number, z: number): Vec3 => [x, y, z];
  const edges: Array<[Vec3, Vec3]> = [
    [c(x0, y1, z0), c(x1, y1, z0)],
    [c(x0, y1, z1), c(x1, y1, z1)],
    [c(x0, y1, z0), c(x0, y1, z1)],
    [c(x1, y1, z0), c(x1, y1, z1)],
    [c(x0, y0, z0), c(x0, y1, z0)],
    [c(x1, y0, z0), c(x1, y1, z0)],
    [c(x0, y0, z1), c(x0, y1, z1)],
    [c(x1, y0, z1), c(x1, y1, z1)],
  ];
  const out: LineSeries[] = edges.map(([a, b], k) => ({ key: `k${k}`, points: [a, b], color: 'grid', width: 1.5 }));
  // wylot Tunelu: otwór w przedniej ścianie
  const t = 1;
  out.push({
    key: 'tunel',
    points: [c(ENTRANCE[0] - t, 0, z1), c(ENTRANCE[0] - t, 2, z1), c(ENTRANCE[0] + t, 2, z1), c(ENTRANCE[0] + t, 0, z1)],
    color: 'ink',
    width: 2,
  });
  return out;
}

/** Podłoga, płyta balkonu i krawędzie Areny. `balcony` — wysokość podłogi balkonu. */
export function arenaActors(balcony: number, plateOpacity = 0.28): ActorSpec[] {
  const [bx0, bx1] = BALCONY_PLATE.x;
  const [bz0, bz1] = BALCONY_PLATE.z;
  return [
    {
      kind: 'plane',
      id: 'podloga',
      center: [(ARENA.min[0] + ARENA.max[0]) / 2, 0, (ARENA.min[2] + ARENA.max[2]) / 2],
      size: [ARENA_SIZE[0], ARENA_SIZE[2]],
      normal: 'y',
      color: 'floor',
    },
    { kind: 'plane', id: 'balkon', center: [(bx0 + bx1) / 2, balcony, (bz0 + bz1) / 2], size: [bx1 - bx0, bz1 - bz0], normal: 'y', color: 'neutral', opacity: plateOpacity, outline: true, tags: ['balkon'] },
    { kind: 'lines', id: 'arena', series: arenaEdges() },
  ];
}

// ───────────────────────────── próbki i środek ─────────────────────────────

export const SAMPLE_SIZE = 0.12;

/** Kulki próbek. `split` — wysokość podłogi balkonu (podział na tagi „podłoga" / „balkon"). */
export function sampleItems(flat: ArrayLike<number>, split: number, opacity = 1, drop = 0): BlockItem[] {
  const n = flat.length / 3;
  const out: BlockItem[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const y = flat[i * 3 + 1];
    out[i] = {
      key: i,
      pos: [flat[i * 3], y + drop, flat[i * 3 + 2]],
      size: SAMPLE_SIZE,
      color: 'blue',
      opacity,
      tags: ['probki', y > split ? 'balkon' : 'podloga'],
    };
  }
  return out;
}

export function centroidItems(c: ArrayLike<number> | null, opacity = 1): { ball: BlockItem[]; line: LineSeries[] } {
  if (!c) return { ball: [], line: [] };
  return {
    ball: [{ key: 'srodek', pos: [c[0], c[1], c[2]], size: 0.32, color: 'accent', opacity, tags: ['srodek'], info: `środek ciężkości ${pos3(c)}` }],
    line: [{ key: 'pion', points: [[c[0], c[1], c[2]], [c[0], 0, c[2]]], color: 'accent', dashed: true, width: 2, opacity, tags: ['srodek'] }],
  };
}

// ───────────────────────────── elipsoida ─────────────────────────────

/** Ile odchyleń sięgają elipsy (półosie elipsoidy). */
export const ELLIPSOID_SD = 2;
const RING = 64;

/** Odcinek osi: środek ± długość × kierunek. */
export function axisSegment(key: string, c: ArrayLike<number>, dir: V3, len: number, opacity = 1): LineSeries {
  return {
    key,
    points: [
      [c[0] - dir[0] * len, c[1] - dir[1] * len, c[2] - dir[2] * len],
      [c[0] + dir[0] * len, c[1] + dir[1] * len, c[2] + dir[2] * len],
    ],
    color: 'ink',
    width: 3,
    opacity,
    tags: ['os'],
  };
}

/** Trzy elipsy (przekroje elipsoidy „2 odchylenia" w płaszczyznach osi głównych). */
export function ellipseSeries(s: CloudSummary, opacity = 1): LineSeries[] {
  const pairs: Array<[number, number]> = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  return pairs.map(([i, j]) => {
    const a = s.axes[i];
    const b = s.axes[j];
    const pts: Vec3[] = [];
    for (let k = 0; k <= RING; k++) {
      const th = (k / RING) * 2 * Math.PI;
      const ca = ELLIPSOID_SD * a.sd * Math.cos(th);
      const cb = ELLIPSOID_SD * b.sd * Math.sin(th);
      pts.push([0, 1, 2].map((d) => s.center[d] + ca * a.dir[d] + cb * b.dir[d]) as Vec3);
    }
    return { key: `elipsa-${i}${j}`, points: pts, color: 'blue', width: 2, opacity, tags: ['elipsoida'] };
  });
}

// ───────────────────────────── woksele i gęstość ─────────────────────────────

/** Klocki wokseli: odcień i krycie rosną z liczbą próbek; puste woksele niewidoczne. */
export function voxelItems(v: VoxelSummary, opacity = 1): BlockItem[] {
  return v.cells.map((c) => {
    const share = c.count / v.max;
    return {
      key: `${v.size}:${c.index.join(',')}`,
      pos: [c.center[0], c.center[1], c.center[2]],
      size: v.size * 0.94,
      color: share >= 0.5 ? 'blue' : 'blueSoft',
      opacity: opacity * (0.12 + 0.7 * share),
      tags: c.count === 1 ? ['woksele', 'pojedyncze'] : ['woksele'],
      info: `woksel: ${probek(c.count)}`,
    };
  });
}

function maxOf(a: ArrayLike<number>): number {
  let top = 0;
  for (let k = 0; k < a.length; k++) if (a[k] > top) top = a[k];
  return top;
}

/** Klocki gęstości 3D: węzły powyżej SHOW_SHARE najwyższej gęstości. */
export function densityItems(d: ArrayLike<number>, opacity = 1): BlockItem[] {
  const top = maxOf(d);
  const out: BlockItem[] = [];
  if (!(top > 0)) return out;
  for (let k = 0; k < d.length; k++) {
    const share = d[k] / top;
    if (share <= SHOW_SHARE) continue;
    out.push({
      key: k,
      pos: node3(k),
      size: [GRID_STEP[0] * 0.92, GRID_STEP[1] * 0.92, GRID_STEP[2] * 0.92],
      color: share >= 0.6 ? 'blue' : 'blueSoft',
      opacity: opacity * (0.06 + 0.5 * share),
      tags: ['gestosc'],
    });
  }
  return out;
}

/** Płytki mapy „z góry" na podłodze. */
export function mapItems(d: ArrayLike<number>, opacity = 1): BlockItem[] {
  const top = maxOf(d);
  const out: BlockItem[] = [];
  if (!(top > 0)) return out;
  for (let k = 0; k < d.length; k++) {
    const share = d[k] / top;
    if (share <= 0.03) continue;
    const p = node2(k);
    out.push({
      key: k,
      pos: [p[0], 0.03, p[2]],
      size: [GRID_STEP[0] * 0.96, 0.04, GRID_STEP[2] * 0.96],
      color: share >= 0.5 ? 'blue' : 'blueSoft',
      opacity: opacity * (0.1 + 0.85 * share),
      tags: ['mapa'],
    });
  }
  return out;
}

/** Znaczniki skupisk (pomarańczowe kulki) w podanych punktach. */
export function peakItems(points: V3[], opacity = 1): BlockItem[] {
  return points.map((p, k) => ({ key: `s${k}`, pos: p, size: 0.34, color: 'orange', opacity, tags: ['szczyt'], info: `skupisko ${k + 1}` }));
}

export const peakPoints3 = (idx: number[]): V3[] => idx.map(node3);
export const peakPoints2 = (idx: number[]): V3[] => idx.map((k) => {
  const p = node2(k);
  return [p[0], 0.15, p[2]] as V3;
});
export const MAP_DIMS = DIMS2;

// ───────────────────────────── profil wysokości na tylnej ścianie ─────────────────────────────

/** Wykres profilu: oś pionowa (wysokość) w x = X0, gęstość rośnie w prawo do X0 + W; na tylnej ścianie. */
export const PROFILE = { x0: 5.2, w: 2.7, z: ARENA.min[2] + 0.02 };

/** Punkt wykresu: wysokość y, gęstość d (skala: dMax → pełna szerokość). */
export const profilePoint = (y: number, d: number, dMax: number): Vec3 => [PROFILE.x0 + (dMax > 0 ? d / dMax : 0) * PROFILE.w, y, PROFILE.z];

export function profileSeries(key: string, values: ArrayLike<number>, dMax: number, opts: Partial<LineSeries> = {}): LineSeries {
  return { key, points: PROFILE_Y.map((y, k) => profilePoint(y, values[k], dMax)), color: 'blue', width: 3, tags: ['profil'], ...opts };
}

export function profileAxes(opacity: number): AxisSpec[] {
  const ticks = [0, 1, 2, 3, 4, 5, 6].map((v) => ({ t: v / ARENA_SIZE[1], label: v % 2 === 0 ? `${fmtInt(v)} m` : undefined }));
  return [
    { kind: 'axis', id: 'os-wysokosc', from: [PROFILE.x0, 0, PROFILE.z], to: [PROFILE.x0, ARENA_SIZE[1], PROFILE.z], ticks, tickDir: [-1, 0, 0], opacity },
    { kind: 'axis', id: 'os-gestosc', from: [PROFILE.x0, 0, PROFILE.z], to: [PROFILE.x0 + PROFILE.w, 0, PROFILE.z], ticks: [], opacity },
  ];
}

// ───────────────────────────── cały obraz ─────────────────────────────

export interface SceneParts {
  camera: CameraSpec;
  balcony: number;
  plateOpacity?: number;
  samples?: BlockItem[];
  centroid?: { ball: BlockItem[]; line: LineSeries[] };
  axes?: LineSeries[];
  voxels?: BlockItem[];
  density?: BlockItem[];
  map?: BlockItem[];
  peaks?: BlockItem[];
  profile?: LineSeries[];
  profileOpacity?: number;
  labels?: LabelItem[];
  caption: string;
}

/** Komplet aktorów zawsze o tych samych id. */
export function buildScene(p: SceneParts): SceneSpec {
  const c = p.centroid ?? { ball: [], line: [] };
  return {
    camera: p.camera,
    actors: [
      ...arenaActors(p.balcony, p.plateOpacity),
      { kind: 'blocks', id: 'probki', shape: 'sphere', items: p.samples ?? [] },
      { kind: 'blocks', id: 'woksele', shape: 'box', items: p.voxels ?? [] },
      { kind: 'blocks', id: 'gestosc', shape: 'box', items: p.density ?? [] },
      { kind: 'blocks', id: 'mapa', shape: 'box', items: p.map ?? [] },
      { kind: 'blocks', id: 'szczyty', shape: 'sphere', items: p.peaks ?? [] },
      { kind: 'blocks', id: 'srodek', shape: 'sphere', items: c.ball },
      { kind: 'lines', id: 'kreski', series: [...c.line, ...(p.axes ?? [])] },
      { kind: 'lines', id: 'profil', series: p.profile ?? [] },
      ...profileAxes(p.profileOpacity ?? 0),
      { kind: 'labels', id: 'podpisy', items: p.labels ?? [] },
    ],
    caption: p.caption,
  };
}

// ───────────────────────────── podpisy ─────────────────────────────

export function label(key: string, at: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos: at, text, style: 'normal', ...extra };
}

/** Stałe podpisy Areny: wylot Tunelu i balkon. */
export function arenaLabels(balcony: number): LabelItem[] {
  return [
    label('tunel', [ENTRANCE[0], 2.25, ARENA.max[2]], 'wylot Tunelu', { style: 'muted', anchor: 'bottom' }),
    label('balkon', [BALCONY_PLATE.x[1], balcony, BALCONY_PLATE.z[1]], `balkon (${m(balcony)} nad podłogą)`, { style: 'muted', anchor: 'left', tags: ['balkon'] }),
  ];
}

/** Podpis profilu: tytuły osi. */
export function profileLabels(opacity: number): LabelItem[] {
  return [
    label('prof-wys', [PROFILE.x0 + 0.15, ARENA_SIZE[1] + 0.2, PROFILE.z], 'wysokość ↑', { style: 'muted', anchor: 'left', opacity }),
    label('prof-gest', [PROFILE.x0 + PROFILE.w, -0.45, PROFILE.z], 'gęstość →', { style: 'muted', anchor: 'right', opacity }),
  ];
}

/** Wartość z jednym miejscem po przecinku. */
export const one = (x: number): string => fmtNum(x, 1);
export { GRID };
