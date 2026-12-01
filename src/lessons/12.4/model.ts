/**
 * Lekcja 12.4 — model: pozycje głowy w Arenie z pięciu składników czasu sesji (podłoga, balkon, schody, stara i nowa tablica),
 * udziały składników w sesji ~ Dirichlet wokół średnich (skupienie 20). Porównanie map: różnica, iloraz, tasowanie CAŁYCH sesji,
 * poprawka maksimum i skupiskowa — ten sam algorytm co compareDensityMaps (src/stats/spatial.ts), ale na rzadkich mapach sesji
 * i z zapamiętanymi tasowaniami, żeby suwak progu skupiska nie liczył tasowań od nowa (test lekcji porównuje wyniki co do bitu).
 */
import { sampleDirichlet } from '../../stats/dist';
import { Rng } from '../../stats/rng';
import { cellCenter, cellIndexOf, gridClusters, makeGrid, type Grid } from '../../stats/spatial';
import { zoneBox } from '../../world';

export const BOX = zoneBox('arena');
export const X0 = BOX.min[0], X1 = BOX.max[0], Y1 = BOX.max[1], Z0 = BOX.min[2], Z1 = BOX.max[2];
export const CELL = 0.5;
export const PER_GROUP = 40, SAMPLES = 300, SAMPLE_EVERY_S = 2, PERMS = 199, CONCENTRATION = 20;
/** Prawdziwe przesunięcie: 10 punktów czasu ze starej tablicy na nową. */
export const SHIFT = 0.1;
export const CLUSTER_THR = 0.002, PRESENCE = 0.0005, ALPHA = 0.05, SHOW_MIN = 0.001, MAX_CUBES = 300;
/** Ilu wokseli z danymi oczekujemy (dwie warstwy głów na podłodze, dwie na balkonie, schody) — kotwica tekstów. */
export const APPROX_ACTIVE = 800;
export const STREAM_DATA = 1, STREAM_PERM = 2, STREAM_NULL = 3, STREAM_NULL_PERM = 4;
/** Ziarno domyślne (skrypt): oba skupiska p < 0,01, innych z p < 0,2 brak, w kącie podłogi iloraz ≥ 5 przy udziale przed < 0,03%. */
export const DEFAULT_SEED_124 = 15;

/** Składniki czasu sesji: podłoga, balkon, schody, stara tablica, nowa tablica. */
export const COMPONENTS = ['podłoga', 'balkon', 'schody', 'stara tablica', 'nowa tablica'] as const;
export const MEAN_BEFORE = [0.56, 0.2, 0.06, 0.16, 0.02] as const;
export const meanAfter = (shift: number): number[] => [0.56, 0.2, 0.06, 0.16 - shift, 0.02 + shift];
export const BALCONY = { x: [-3.6, 2.6], z: [-9.8, -8.2], y: [4.4, 4.8], floorY: 2.9 } as const;
export const FLOOR_HEAD = [1.4, 1.8] as const;
export const OLD_BOARD = [8.5, 1.6, -6.5] as const;
export const NEW_BOARD = [0, 4.6, -9] as const;
/** Schody: od podłogi przy x = 6 w górę do balkonu przy x = 3, wzdłuż z ≈ −9,3. */
export const STAIRS = { xLow: 6, xHigh: 3, z: -9.3 } as const;

export const STEP_ORDER = ['mapy', 'roznica', 'iloraz', 'test', 'maksimum', 'skupiska', 'zbiorczo', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

export interface Session { cells: Int32Array; counts: Uint16Array }
export interface World { cell: number; samples: number; before: Session[]; after: Session[] }
export interface WorldOptions { perGroup?: number; samples?: number; shift?: number; cell?: number }

const gridCache = new Map<number, Grid>();
export function gridOf(cell: number): Grid {
  let g = gridCache.get(cell);
  if (!g) gridCache.set(cell, (g = makeGrid(BOX, cell)));
  return g;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Jedna próbka pozycji głowy ze składnika k. */
export function samplePoint(rng: Rng, k: number): [number, number, number] {
  const tri = (): number => (rng.float() + rng.float()) / 2; // podłoga: przy ścianach i w kątach gracze bywają rzadziej
  const uni = (a: number, b: number): number => a + (b - a) * rng.float();
  let p: [number, number, number];
  if (k === 0) p = [X0 + (X1 - X0) * tri(), uni(FLOOR_HEAD[0], FLOOR_HEAD[1]), Z0 + (Z1 - Z0) * tri()];
  else if (k === 1) p = [uni(BALCONY.x[0], BALCONY.x[1]), uni(BALCONY.y[0], BALCONY.y[1]), uni(BALCONY.z[0], BALCONY.z[1])];
  else if (k === 2) {
    const t = rng.float();
    p = [STAIRS.xLow + (STAIRS.xHigh - STAIRS.xLow) * t, FLOOR_HEAD[0] + 0.2 + 3 * t, STAIRS.z + rng.normal(0, 0.15)];
  } else if (k === 3) p = [OLD_BOARD[0] + rng.normal(0, 0.5), uni(FLOOR_HEAD[0], FLOOR_HEAD[1]), OLD_BOARD[2] + rng.normal(0, 0.5)];
  else p = [NEW_BOARD[0] + rng.normal(0, 0.5), uni(BALCONY.y[0], BALCONY.y[1]), NEW_BOARD[2] + rng.normal(0, 0.2)];
  return [clamp(p[0], X0, X1), clamp(p[1], 0, Y1), clamp(p[2], Z0, Z1)];
}

function drawSession(rng: Rng, means: readonly number[], samples: number, grid: Grid): Session {
  const w = sampleDirichlet(rng, means.map((m) => m * CONCENTRATION));
  const map = new Map<number, number>();
  for (let i = 0; i < samples; i++) {
    let u = rng.float(), k = 0;
    while (k < w.length - 1 && u >= w[k]) u -= w[k++];
    const c = cellIndexOf(grid, samplePoint(rng, k));
    map.set(c, (map.get(c) ?? 0) + 1);
  }
  const cells = Int32Array.from([...map.keys()].sort((a, b) => a - b));
  return { cells, counts: Uint16Array.from(cells, (c) => map.get(c)!) };
}

/** Świat: sesje „przed” (średnie MEAN_BEFORE) i „po” (przesunięcie shift ze starej tablicy na nową). */
export function drawWorld(rng: Rng, o: WorldOptions = {}): World {
  const n = o.perGroup ?? PER_GROUP, samples = o.samples ?? SAMPLES, cell = o.cell ?? CELL, grid = gridOf(cell);
  const after = meanAfter(o.shift ?? SHIFT);
  return {
    cell, samples,
    before: Array.from({ length: n }, () => drawSession(rng, MEAN_BEFORE, samples, grid)),
    after: Array.from({ length: n }, () => drawSession(rng, after, samples, grid)),
  };
}

/** Pełna mapa liczby próbek sesji (do porównania z compareDensityMaps). */
export function denseCounts(s: Session, cells: number): Float64Array {
  const out = new Float64Array(cells);
  s.cells.forEach((c, i) => (out[c] = s.counts[i]));
  return out;
}

// ───────────────────────────── porównanie ─────────────────────────────

export interface Cluster { cells: number[]; sign: number; mass: number; p: number }
export interface ClusterResult { clusters: Cluster[]; permLargest: Float64Array }

export interface Analysis {
  grid: Grid;
  /** Próbki grupy w komórce (sumy po sesjach) — udział = próbki / (sesje × próbki na sesję). */
  countB: Float64Array; countA: Float64Array;
  before: Float64Array; after: Float64Array; diff: Float64Array;
  active: Int32Array;
  pUnc: Float64Array; pMax: Float64Array; permMax: Float64Array;
  perms: number; groupSamples: number;
  clustersAt(thr: number): ClusterResult;
}

const cache = new WeakMap<World, Map<string, Analysis>>();

/**
 * Tasowanie całych sesji między „przed” i „po” (kolejne tasowania tej samej tablicy, jak compareDensityMaps):
 *   p woksela = (tasowania z |różnicą| ≥ zaobserwowanej + 1) / (tasowania + 1),
 *   p maksimum = (tasowania z największą |różnicą| na mapie ≥ |różnica woksela| + 1) / (tasowania + 1),
 *   p skupiska = (tasowania z największą masą skupiska ≥ masa + 1) / (tasowania + 1).
 * Woksele bez danych w obu grupach nie są testowane (p = 1).
 */
export function analyze(world: World, perms: number, seed: number, stream: number, keepPerms = true): Analysis {
  const key = `${perms}|${seed}|${stream}|${keepPerms}`;
  let byKey = cache.get(world);
  if (!byKey) cache.set(world, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  const grid = gridOf(world.cell), C = grid.cellCount;
  const all = [...world.before, ...world.after], S = all.length, nA = world.before.length, nB = world.after.length;
  const countB = new Float64Array(C), countA = new Float64Array(C);
  all.forEach((s, k) => s.cells.forEach((c, i) => ((k < nA ? countB : countA)[c] += s.counts[i])));
  const active = Int32Array.from({ length: C }, (_, c) => c).filter((c) => countB[c] + countA[c] > 0);
  const A = active.length, pos = new Int32Array(C).fill(-1);
  active.forEach((c, a) => (pos[c] = a));
  const sessPos = all.map((s) => Int32Array.from(s.cells, (c) => pos[c]));
  const sessShare = all.map((s) => Float64Array.from(s.counts, (v) => v / world.samples));
  const diffFor = (order: Int32Array, out: Float64Array): void => {
    out.fill(0);
    for (let k = 0; k < S; k++) {
      const s = order[k], f = k < nA ? -1 / nA : 1 / nB, ps = sessPos[s], sh = sessShare[s];
      for (let i = 0; i < ps.length; i++) out[ps[i]] += f * sh[i];
    }
  };
  const order = Int32Array.from({ length: S }, (_, i) => i);
  const obs = new Float64Array(A);
  diffFor(order, obs);
  const rng = new Rng(seed, stream), tol = 1e-12;
  const exCell = new Float64Array(A), permMax = new Float64Array(perms);
  const permDiffs = keepPerms ? new Float64Array(perms * A) : new Float64Array(0);
  const work = new Float64Array(A);
  for (let p = 0; p < perms; p++) {
    rng.shuffle(order);
    diffFor(order, work);
    let mx = 0;
    for (let a = 0; a < A; a++) {
      const v = Math.abs(work[a]);
      if (v > mx) mx = v;
      if (v >= Math.abs(obs[a]) - tol) exCell[a]++;
    }
    permMax[p] = mx;
    if (keepPerms) permDiffs.set(work, p * A);
  }
  const diff = new Float64Array(C), pUnc = new Float64Array(C).fill(1), pMax = new Float64Array(C).fill(1);
  const sortedMax = Float64Array.from(permMax).sort();
  active.forEach((c, a) => {
    diff[c] = obs[a];
    pUnc[c] = (exCell[a] + 1) / (perms + 1);
    pMax[c] = (countAtLeast(sortedMax, Math.abs(obs[a]) - tol) + 1) / (perms + 1);
  });
  const groupB = nA * world.samples, groupA = nB * world.samples;
  const clusterCache = new Map<number, ClusterResult>();
  const res: Analysis = {
    grid, countB, countA, active, pUnc, pMax, permMax, perms, groupSamples: groupB, diff,
    before: Float64Array.from(countB, (v) => v / groupB), after: Float64Array.from(countA, (v) => v / groupA),
    clustersAt(thr: number): ClusterResult {
      const kept = clusterCache.get(thr);
      if (kept) return kept;
      const observed = gridClusters(grid, diff, thr);
      const permLargest = new Float64Array(perms), buf = new Float64Array(C);
      if (keepPerms) for (let p = 0; p < perms; p++) {
        for (let a = 0; a < A; a++) buf[active[a]] = permDiffs[p * A + a];
        permLargest[p] = gridClusters(grid, buf, thr)[0]?.mass ?? 0;
      }
      const sorted = Float64Array.from(permLargest).sort();
      const out = { permLargest, clusters: observed.map((cl) => ({ ...cl, p: (countAtLeast(sorted, cl.mass - tol) + 1) / (perms + 1) })) };
      clusterCache.set(thr, out);
      return out;
    },
  };
  byKey.set(key, res);
  return res;
}

/** Ile wartości posortowanej tablicy jest ≥ v (wyszukiwanie binarne). */
function countAtLeast(sorted: Float64Array, v: number): number {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] >= v) hi = mid; else lo = mid + 1;
  }
  return sorted.length - lo;
}

// ───────────────────────────── odczyty ─────────────────────────────

export const countBelow = (a: Analysis, p: Float64Array, alpha = ALPHA): number => {
  let k = 0;
  for (const c of a.active) if (p[c] < alpha) k++;
  return k;
};
/** Przesunięty ruch = połowa sumy |różnic| wszystkich komórek. */
export function shiftedTraffic(diff: ArrayLike<number>): number {
  let s = 0;
  for (let c = 0; c < diff.length; c++) s += Math.abs(diff[c]);
  return s / 2;
}

/** Strefy do miary zbiorczej: podłoga, balkon, schody, okolice starej i nowej tablicy (po środku woksela). */
export const REGIONS = ['podłoga', 'balkon', 'schody', 'okolice starej tablicy', 'okolice nowej tablicy'] as const;
export function regionOf(grid: Grid, c: number): number {
  const [x, y, z] = cellCenter(grid, c);
  if (y < BALCONY.floorY) return Math.hypot(x - OLD_BOARD[0], z - OLD_BOARD[2]) <= 1.25 ? 3 : 0;
  if (y >= 4 && x <= 3 && z <= -8) return Math.abs(x - NEW_BOARD[0]) <= 1.25 ? 4 : 1;
  return 2;
}
export function regionShift(a: Analysis): { before: number[]; after: number[]; tv: number } {
  const before = REGIONS.map(() => 0), after = REGIONS.map(() => 0);
  for (const c of a.active) {
    const r = regionOf(a.grid, c);
    before[r] += a.before[c];
    after[r] += a.after[c];
  }
  return { before, after, tv: before.reduce((s, b, r) => s + Math.abs(after[r] - b), 0) / 2 };
}

/** Kąt podłogi: woksel na wysokości głów na podłodze, do 1,5 m od obu ścian narożnika. */
export function isFloorCorner(grid: Grid, c: number): boolean {
  const [x, y, z] = cellCenter(grid, c);
  return y < BALCONY.floorY && Math.min(x - X0, X1 - x) <= 1.5 && Math.min(z - Z0, Z1 - z) <= 1.5;
}
export const nearNewBoard = (grid: Grid, c: number): boolean => regionOf(grid, c) === 4;
export const nearOldBoard = (grid: Grid, c: number): boolean => regionOf(grid, c) === 3;

/** Skupisko „balkonu”: dodatnie, zawiera woksel przy nowej tablicy. Skupisko „starej tablicy”: ujemne, przy starej. */
export const isBalconyCluster = (grid: Grid, cl: Cluster): boolean => cl.sign > 0 && cl.cells.some((c) => nearNewBoard(grid, c));
export const isOldBoardCluster = (grid: Grid, cl: Cluster): boolean => cl.sign < 0 && cl.cells.some((c) => nearOldBoard(grid, c));

/** Najwyższy iloraz w kątach podłogi przy udziale przed poniżej progu obecności (w próbkach — obie grupy mają ich tyle samo). */
export function cornerRatio(a: Analysis): { cell: number; before: number; after: number } | null {
  let best: { cell: number; before: number; after: number } | null = null;
  for (const c of a.active) {
    const b = a.countB[c], f = a.countA[c];
    if (b <= 0 || a.before[c] >= PRESENCE || !isFloorCorner(a.grid, c)) continue;
    if (!best || f / b > best.after / best.before || (f / b === best.after / best.before && f > best.after)) best = { cell: c, before: b, after: f };
  }
  return best;
}

export interface RatioStats { above3: number; infinite: number; above3Rare: number; presentAbove3: number }
/** Ilorazy > 3: wszystkie, „nieskończone” (przed = 0), w rzadkich wokselach (przed < próg obecności), i wśród obecnych w obu mapach. */
export function ratioStats(a: Analysis, presence = PRESENCE): RatioStats {
  const s = { above3: 0, infinite: 0, above3Rare: 0, presentAbove3: 0 };
  for (const c of a.active) {
    const b = a.before[c], f = a.after[c];
    if (!(b === 0 ? f > 0 : f / b > 3)) continue;
    s.above3++;
    if (b === 0) s.infinite++;
    if (b < presence) s.above3Rare++;
    if (b >= presence && f >= presence) s.presentAbove3++;
  }
  return s;
}

/** Najwyższy iloraz wśród wokseli obecnych w obu mapach (≥ próg obecności). */
export function bestPresentRatio(a: Analysis, presence = PRESENCE): { cell: number; ratio: number } | null {
  let best: { cell: number; ratio: number } | null = null;
  for (const c of a.active) {
    if (a.before[c] < presence || a.after[c] < presence) continue;
    const r = a.countA[c] / a.countB[c];
    if (!best || r > best.ratio) best = { cell: c, ratio: r };
  }
  return best;
}
