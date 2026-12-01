/**
 * LEKCJA 8.H1 „Test zliczeń w komórkach” — model: stałe dane kroków (126 kolizji w 63 wokselach Areny),
 * czyste rachunki (wskaźnik rozproszenia, chi-kwadrat, test w warstwach) i generatory światów
 * do symulacji, pułapek i zadań. Bez tekstów. Specyfikacja: docs/specs/8.H1.md.
 */
import type { Rng } from '../../stats/rng';
import { chi2Quantile, chi2Sf } from '../../stats/dist';
import { quadratCountTest, type TestResult } from '../../stats/htest';
import { countInVoxels, makeVoxelGrid, randomPointInBox, voxelBox, zoneBox, type Box3, type Vec3, type VoxelGrid } from '../../world';

export const ARENA: Box3 = zoneBox('arena');
export const VOXEL_M = 2;
/** Siatka 7 × 3 × 3 wokseli po 2 m; numer woksela = ix + 7 × (iy + 3 × iz) (jak w 8.H4, 8.H5). */
export const GRID: VoxelGrid = makeVoxelGrid(VOXEL_M, { bounds: ARENA });
export const [NX, NY, NZ] = GRID.dims;
export const CELLS = GRID.count;
export const ALPHA = 0.05;
export const DEFAULT_SEED_H1 = 1;
/** Wejście z Tunelu (środek otworu w ścianie z = −4). */
export const ENTRANCE: Vec3 = [0, 0, ARENA.max[2]];

export const STREAM_DATA = 1;
export const STREAM_SANDBOX = 2;
export const STREAM_SANDBOX_SIM = 3;
export const STREAM_BOT = 4;
export const STREAM_SIZE = 5;
export const STREAM_TRAFFIC = 6;

export const SIM_RESAMPLES = 1000;
export const SANDBOX_RESAMPLES = 1000;
/** Woksel „wyróżniony” na scenie: co najmniej tyle kolizji. */
export const HIGHLIGHT_MIN = 5;

/** Liczby kolizji warstwami od podłogi; w warstwie wiersze z od −10 do −4, w wierszu kolumny x od −4 do 10. */
export const LAYERS: number[][] = [
  [1, 2, 2, 3, 4, 7, 6, 2, 1, 3, 2, 3, 5, 7, 3, 4, 4, 2, 1, 2, 3],
  [0, 1, 1, 2, 3, 4, 5, 1, 0, 2, 1, 2, 4, 3, 2, 3, 3, 4, 0, 1, 2],
  [2, 0, 1, 0, 1, 2, 1, 0, 3, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 1, 0],
];

export const voxelNo = (ix: number, iy: number, iz: number): number => ix + NX * (iy + NY * iz);
export const layerOfVoxel = (v: number): number => Math.floor(v / NX) % NY;

/** Liczebności w kolejności wokseli siatki. */
export const COUNTS: number[] = (() => {
  const out = new Array<number>(CELLS).fill(0);
  LAYERS.forEach((layer, iy) => layer.forEach((n, j) => (out[voxelNo(j % NX, iy, Math.floor(j / NX))] = n)));
  return out;
})();

export interface Data {
  counts: number[];
  /** Położenia kolizji (losowane jednostajnie w wokselu — tylko wygląd). */
  points: Vec3[];
}

export function lessonData(rng: Rng): Data {
  const points: Vec3[] = [];
  COUNTS.forEach((n, v) => {
    const box = voxelBox(GRID, v);
    for (let i = 0; i < n; i++) points.push(randomPointInBox(box, rng));
  });
  return { counts: [...COUNTS], points };
}

/** Test na stronę „skupianie” (wskaźnik większy niż przy przypadku). */
export const quadrat = (d: Data): TestResult => quadratCountTest(d.counts, 'greater');

export interface Summary {
  cells: number;
  total: number;
  mean: number;
  ss: number;
  variance: number;
  vmr: number;
  chi2: number;
  df: number;
}

export function summary(counts: ArrayLike<number>): Summary {
  const k = counts.length;
  let total = 0;
  for (let i = 0; i < k; i++) total += counts[i];
  const mean = total / k;
  let ss = 0;
  for (let i = 0; i < k; i++) ss += (counts[i] - mean) ** 2;
  const variance = ss / (k - 1);
  const vmr = mean > 0 ? variance / mean : NaN;
  return { cells: k, total, mean, ss, variance, vmr, chi2: mean > 0 ? ss / mean : NaN, df: k - 1 };
}

export const vmrOf = (counts: ArrayLike<number>): number => summary(counts).vmr;

/** Granica wskaźnika dla testu jednostronnego „skupianie” na poziomie ALPHA przy danej liczbie komórek. */
export const upperCritical = (cells: number, alpha = ALPHA): number => chi2Quantile(1 - alpha, cells - 1) / (cells - 1);
export const lowerCritical = (cells: number, alpha = ALPHA): number => chi2Quantile(alpha, cells - 1) / (cells - 1);

/** Ile wokseli ma k kolizji (k = 0…max). */
export function countHistogram(counts: readonly number[]): number[] {
  const max = Math.max(...counts);
  const h = new Array<number>(max + 1).fill(0);
  for (const c of counts) h[c]++;
  return h;
}

export interface LayerTest {
  mean: number;
  vmr: number;
  chi2: number;
  df: number;
}

/** Test osobno w warstwach wysokości (y) dowolnej siatki: suma chi-kwadrat i stopni swobody. */
export function layeredTest(counts: ArrayLike<number>, dims: [number, number, number]): { layers: LayerTest[]; chi2: number; df: number; p: number } {
  const [nx, ny, nz] = dims;
  const layers: LayerTest[] = [];
  for (let iy = 0; iy < ny; iy++) {
    const cells: number[] = [];
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) cells.push(counts[ix + nx * (iy + ny * iz)]);
    const s = summary(cells);
    layers.push({ mean: s.mean, vmr: s.vmr, chi2: s.mean > 0 ? s.chi2 : 0, df: s.mean > 0 ? s.df : 0 });
  }
  const chi2 = layers.reduce((a, l) => a + l.chi2, 0);
  const df = layers.reduce((a, l) => a + l.df, 0);
  return { layers, chi2, df, p: df > 0 ? chi2Sf(chi2, df) : NaN };
}

export const lessonLayers = (counts: ArrayLike<number>) => layeredTest(counts, GRID.dims);

// ───────────────────────────── rozsiewanie zdarzeń ─────────────────────────────

/** Wskaźnik po rozsianiu n zdarzeń w `cells` równych komórkach (jedno losowanie; bufor wielokrotnego użytku). */
export function uniformScatter(n: number, cells: number): (rng: Rng) => number {
  const buf = new Float64Array(cells);
  return (rng) => {
    buf.fill(0);
    for (let i = 0; i < n; i++) buf[rng.int(0, cells - 1)]++;
    return vmrOf(buf);
  };
}

/** Rozmiar komórki w piaskownicy i pułapce 2: bok woksela w metrach albo „plastry” 2 × 6 × 6 m. */
export type CellSize = 0.5 | 1 | 2 | 'plastry';
export const CELL_SIZES: CellSize[] = [0.5, 1, 2, 'plastry'];

export interface CellGrid {
  dims: [number, number, number];
  cells: number;
  index(p: Vec3): number;
}

const gridCache = new Map<CellSize, CellGrid>();
export function cellGrid(size: CellSize): CellGrid {
  let g = gridCache.get(size);
  if (!g) {
    if (size === 'plastry') {
      const nx = Math.round((ARENA.max[0] - ARENA.min[0]) / VOXEL_M);
      g = { dims: [nx, 1, 1], cells: nx, index: (p) => Math.min(nx - 1, Math.max(0, Math.floor((p[0] - ARENA.min[0]) / VOXEL_M))) };
    } else {
      const vg = makeVoxelGrid(size, { bounds: ARENA });
      g = { dims: vg.dims, cells: vg.count, index: (p) => countIndex(vg, p) };
    }
    gridCache.set(size, g);
  }
  return g;
}

function countIndex(vg: VoxelGrid, p: Vec3): number {
  let index = 0;
  let stride = 1;
  for (let k = 0; k < 3; k++) {
    const i = Math.min(vg.dims[k] - 1, Math.max(0, Math.floor((p[k] - vg.origin[k]) / vg.size)));
    index += i * stride;
    stride *= vg.dims[k];
  }
  return index;
}

export function countCells(points: readonly Vec3[], size: CellSize): Float64Array {
  if (size !== 'plastry') return countInVoxels(makeVoxelGridCached(size), points);
  const g = cellGrid(size);
  const out = new Float64Array(g.cells);
  for (const p of points) out[g.index(p)]++;
  return out;
}

const vgCache = new Map<number, VoxelGrid>();
function makeVoxelGridCached(size: number): VoxelGrid {
  let g = vgCache.get(size);
  if (!g) {
    g = makeVoxelGrid(size, { bounds: ARENA });
    vgCache.set(size, g);
  }
  return g;
}

const inside = (p: Vec3): boolean => p[0] >= ARENA.min[0] && p[0] < ARENA.max[0] && p[1] >= ARENA.min[1] && p[1] < ARENA.max[1] && p[2] >= ARENA.min[2] && p[2] < ARENA.max[2];

/** Skupiska o stałej liczbie zdarzeń: ośrodki jednostajnie w Arenie, wokół każdego `per` zdarzeń (dzwon o odchyleniu `spread` na osi); poza Areną — losujemy ponownie. */
export function clusteredPoints(n: number, per: number, spread: number, rng: Rng): Vec3[] {
  const out: Vec3[] = [];
  let center: Vec3 = ARENA.min;
  for (let i = 0; i < n; i++) {
    if (i % per === 0) center = randomPointInBox(ARENA, rng);
    let p: Vec3 = [NaN, NaN, NaN];
    for (let tries = 0; tries < 60; tries++) {
      p = [rng.normal(center[0], spread), rng.normal(center[1], spread), rng.normal(center[2], spread)];
      if (inside(p)) break;
    }
    out.push(inside(p) ? p : center);
  }
  return out;
}

/** Zdarzenia o intensywności `weight(p)` (≤ maxWeight): metoda odrzucania, stała liczba zdarzeń. */
export function weightedPoints(n: number, weight: (p: Vec3) => number, maxWeight: number, rng: Rng): Vec3[] {
  const out: Vec3[] = [];
  while (out.length < n) {
    const p = randomPointInBox(ARENA, rng);
    if (rng.float() * maxWeight < weight(p)) out.push(p);
  }
  return out;
}

/** Układ regularny: kolejne zdarzenie nie bliżej niż `minDist` od poprzednich (najwyżej 40 prób, potem bez warunku). */
export function regularPoints(n: number, rng: Rng): Vec3[] {
  const vol = (ARENA.max[0] - ARENA.min[0]) * (ARENA.max[1] - ARENA.min[1]) * (ARENA.max[2] - ARENA.min[2]);
  const minDist = 0.75 * Math.cbrt(vol / n);
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    let p = randomPointInBox(ARENA, rng);
    for (let tries = 0; tries < 40; tries++) {
      let ok = true;
      for (const q of out) if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < minDist * minDist) { ok = false; break; }
      if (ok) break;
      p = randomPointInBox(ARENA, rng);
    }
    out.push(p);
  }
  return out;
}

const FAR = Math.max(...[ARENA.min[0], ARENA.max[0]].flatMap((x) => [ARENA.min[2], ARENA.max[2]].map((z) => Math.hypot(x - ENTRANCE[0], z - ENTRANCE[2]))));
/** Intensywność stała w każdej warstwie wokseli, malejąca geometrycznie od podłogi (×s) do sufitu (×1): stosunek średnich warstwy dolnej i górnej = s. */
export const heightWeight = (s: number) => (p: Vec3): number => {
  const iy = Math.min(NY - 1, Math.max(0, Math.floor((p[1] - ARENA.min[1]) / VOXEL_M)));
  return NY > 1 ? s ** ((NY - 1 - iy) / (NY - 1)) : 1;
};
/** Intensywność malejąca liniowo z odległością od wejścia z Tunelu (×s przy wejściu, ×1 w najdalszym narożniku). */
export const entranceWeight = (s: number) => (p: Vec3): number => 1 + (s - 1) * (1 - Math.hypot(p[0] - ENTRANCE[0], p[2] - ENTRANCE[2]) / FAR);

// ───────────────────────────── pułapka 1: sesja-bot ─────────────────────────────

export const BOT_EVENTS = 20;
export const BOT_OTHERS = 106;
export const BOT_WORLDS = 2000;

export interface BotWorlds {
  /** Wskaźnik w każdym świecie: [bez bota, z botem — kolizje, z botem — sesje]. */
  vmr: [Float64Array, Float64Array, Float64Array];
  /** Pierwszy świat do pokazania: kolizje innych sesji i punkt bota. */
  example: { others: Vec3[]; bot: Vec3[] };
}

export function botWorlds(rng: Rng, worlds = BOT_WORLDS): BotWorlds {
  const vmr: BotWorlds['vmr'] = [new Float64Array(worlds), new Float64Array(worlds), new Float64Array(worlds)];
  const counts = new Float64Array(CELLS);
  let example: BotWorlds['example'] = { others: [], bot: [] };
  for (let w = 0; w < worlds; w++) {
    counts.fill(0);
    const others: Vec3[] = [];
    for (let i = 0; i < BOT_OTHERS; i++) {
      const p = randomPointInBox(ARENA, rng);
      counts[countIndex(GRID, p)]++;
      if (w === 0) others.push(p);
    }
    const b = rng.int(0, CELLS - 1);
    vmr[0][w] = vmrOf(counts);
    counts[b] += 1;
    vmr[2][w] = vmrOf(counts);
    counts[b] += BOT_EVENTS - 1;
    vmr[1][w] = vmrOf(counts);
    if (w === 0) {
      const box = voxelBox(GRID, b);
      const c = box.min.map((m, k) => (m + box.max[k]) / 2);
      const bot = Array.from({ length: BOT_EVENTS }, () => c.map((x) => x + (rng.float() - 0.5) * 0.5) as Vec3);
      example = { others, bot };
    }
  }
  return { vmr, example };
}

// ───────────────────────────── pułapka 2: rozmiar woksela ─────────────────────────────

export const CLUSTER_COUNT = 18;
export const CLUSTER_SIZE = 7;
export const CLUSTER_SPREAD = 1;
export const SIZE_WORLDS = 300;
export const EVENTS = CLUSTER_COUNT * CLUSTER_SIZE;

export interface SizeWorlds {
  /** Odsetek światów ze skupiskami, w których test (jednostronnie, ALPHA) alarmuje — dla każdego rozmiaru z CELL_SIZES. */
  detect: number[];
  /** To samo w światach bez skupisk. */
  falseAlarm: number[];
  /** Średnio zdarzeń na komórkę przy każdym rozmiarze. */
  meanPerCell: number[];
}

export function sizeWorlds(rng: Rng, worlds = SIZE_WORLDS): SizeWorlds {
  const crit = CELL_SIZES.map((s) => upperCritical(cellGrid(s).cells));
  const detect = CELL_SIZES.map(() => 0);
  const falseAlarm = CELL_SIZES.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    const clustered = clusteredPoints(EVENTS, CLUSTER_SIZE, CLUSTER_SPREAD, rng);
    const uniform = Array.from({ length: EVENTS }, () => randomPointInBox(ARENA, rng));
    CELL_SIZES.forEach((s, i) => {
      if (vmrOf(countCells(clustered, s)) > crit[i]) detect[i]++;
      if (vmrOf(countCells(uniform, s)) > crit[i]) falseAlarm[i]++;
    });
  }
  return { detect: detect.map((d) => d / worlds), falseAlarm: falseAlarm.map((d) => d / worlds), meanPerCell: CELL_SIZES.map((s) => EVENTS / cellGrid(s).cells) };
}

// ───────────────────────────── zadanie 3: ruch maleje w głąb Areny ─────────────────────────────

export const TRAFFIC_VALUES = [1, 2, 3, 4, 6];
export const TRAFFIC_WORLDS = 2000;
export const TRAFFIC_THRESHOLD = 0.25;

/** Szansa każdego woksela: ruch maleje liniowo wzdłuż x — w pierwszej kolumnie wokseli `ratio` razy większy niż w ostatniej. */
export function trafficProbs(ratio: number): Float64Array {
  const w = new Float64Array(CELLS);
  let total = 0;
  for (let v = 0; v < CELLS; v++) {
    const ix = v % NX;
    w[v] = ratio - ((ratio - 1) * ix) / (NX - 1);
    total += w[v];
  }
  for (let v = 0; v < CELLS; v++) w[v] /= total;
  return w;
}

/** Odsetek fałszywych alarmów (jednostronnie, ALPHA) przy każdym ustawieniu — te same liczby losowe dla wszystkich ustawień. */
export function trafficRates(rng: Rng, worlds = TRAFFIC_WORLDS, n = EVENTS): number[] {
  const crit = upperCritical(CELLS);
  const cdfs = TRAFFIC_VALUES.map((r) => {
    const p = trafficProbs(r);
    const c = new Float64Array(CELLS);
    let acc = 0;
    for (let v = 0; v < CELLS; v++) c[v] = acc += p[v];
    c[CELLS - 1] = 1;
    return c;
  });
  const alarms = TRAFFIC_VALUES.map(() => 0);
  const u = new Float64Array(n);
  const counts = new Float64Array(CELLS);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < n; i++) u[i] = rng.float();
    cdfs.forEach((cdf, s) => {
      counts.fill(0);
      for (let i = 0; i < n; i++) {
        let lo = 0;
        let hi = CELLS - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (cdf[mid] > u[i]) hi = mid;
          else lo = mid + 1;
        }
        counts[lo]++;
      }
      if (vmrOf(counts) > crit) alarms[s]++;
    });
  }
  return alarms.map((a) => a / worlds);
}

// ───────────────────────────── zadanie 4: woksele 1 m ─────────────────────────────

export const FINE_M = 1;
export const fineCounts = (points: readonly Vec3[]): Float64Array => countCells(points, FINE_M);
