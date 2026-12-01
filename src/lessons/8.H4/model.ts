/**
 * LEKCJA 8.H4 „I Morana” — model: stałe dane kroków (średni czas klatki w 63 wokselach Areny), sąsiedztwa siatki,
 * szybkie I Morana z wartością z (wariancja przy losowym przestawianiu wartości, jak moransI w src/stats),
 * generatory map do piaskownicy, pułapek i zadań. Bez tekstów. Specyfikacja: docs/specs/8.H4.md.
 * Dane kroków importuje też 8.H5 (te same wartości).
 */
import { normalSf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { gridAdjacencyWeights, makeGrid } from '../../stats/spatial';
import { hotspotField, linearField, zoneBox, type Box3, type Vec3 } from '../../world';

export const ARENA: Box3 = zoneBox('arena');
export const VOXEL_M = 2;
/** Siatka 7 × 3 × 3 wokseli po 2 m; numer woksela = ix + 7 × (iy + 3 × iz) (jak w 8.H1, 8.H5). */
export const GRID = makeGrid(ARENA, VOXEL_M);
export const [NX, NY, NZ] = GRID.shape;
export const CELLS = GRID.cellCount;
export const ALPHA = 0.05;
export const DEFAULT_SEED_H4 = 1;
export const RESAMPLES = 9999;
export const SANDBOX_RESAMPLES = 999;

export const STREAM_SANDBOX = 2;
export const STREAM_SANDBOX_PERM = 3;
export const STREAM_TREND = 4;
export const STREAM_DEFS = 5;
export const STREAM_SMOOTH = 6;

/** Średni czas klatki (ms) warstwami od podłogi; w warstwie wiersze z od −10 do −4, w wierszu kolumny x od −4 do 10. */
const LAYERS: number[][] = [
  [14.1, 13.4, 16.9, 17.3, 17.6, 17.4, 18.6, 15.6, 17.0, 16.7, 16.1, 17.3, 19.7, 20.3, 15.1, 15.9, 15.7, 14.8, 14.9, 17.9, 17.8],
  [14.8, 14.4, 16.4, 16.7, 16.6, 16.2, 16.1, 16.8, 15.4, 17.5, 15.9, 15.6, 17.8, 17.7, 15.8, 17.2, 16.7, 18.5, 16.6, 17.4, 17.0],
  [12.8, 14.7, 15.0, 15.7, 15.9, 15.4, 18.4, 12.9, 15.2, 16.6, 16.9, 15.8, 15.7, 18.7, 17.4, 15.9, 16.0, 16.1, 15.2, 16.3, 17.4],
];
export const DIGITS = 1;

export const voxelNo = (ix: number, iy: number, iz: number): number => ix + NX * (iy + NY * iz);
export const coordsOf = (v: number): [number, number, number] => [v % NX, Math.floor(v / NX) % NY, Math.floor(v / (NX * NY))];
export const centerOf = (v: number): Vec3 => {
  const [ix, iy, iz] = coordsOf(v);
  return [ARENA.min[0] + (ix + 0.5) * VOXEL_M, ARENA.min[1] + (iy + 0.5) * VOXEL_M, ARENA.min[2] + (iz + 0.5) * VOXEL_M];
};

/** Wartości w kolejności wokseli siatki. */
export const VALUES: readonly number[] = (() => {
  const out = new Array<number>(CELLS).fill(0);
  LAYERS.forEach((layer, iy) => layer.forEach((v, j) => (out[voxelNo(j % NX, iy, Math.floor(j / NX))] = v)));
  return out;
})();

/** Telebim na wschodniej ścianie (do opisu i piaskownicy) i szybki górny róg przy zachodniej ścianie. */
export const SCREEN: Vec3 = [9, 1, -7];
export const CORNER: Vec3 = [-3, 5, -9];
export const CORNER_RADIUS = 3;
export const BASE_MS = 16;

// ───────────────────────────── sąsiedztwa ─────────────────────────────

export type Hood = 'sciana' | 'krawedz' | 'wierzcholek' | 'dwa' | 'poziomo';
export const HOODS_FOUR: Hood[] = ['sciana', 'krawedz', 'wierzcholek', 'dwa'];

const isNeighbor = (a: number, b: number, hood: Hood): boolean => {
  if (a === b) return false;
  const p = coordsOf(a);
  const q = coordsOf(b);
  const d = [0, 1, 2].map((k) => Math.abs(p[k] - q[k]));
  const s = d[0] + d[1] + d[2];
  const m = Math.max(...d);
  switch (hood) {
    case 'sciana':
      return s === 1;
    case 'krawedz':
      return m === 1 && s <= 2;
    case 'wierzcholek':
      return m === 1;
    case 'dwa':
      return s <= 2;
    case 'poziomo':
      return s === 1 && d[1] === 0;
  }
};

export interface Neighbors {
  hood: Hood;
  /** Lista sąsiadów każdego woksela. */
  list: number[][];
  /** Stałe wariancji I przy wagach 1 / liczba sąsiadów (suma wag = liczba miejsc). */
  S1: number;
  S2: number;
}

const hoodCache = new Map<Hood, Neighbors>();
export function neighbors(hood: Hood): Neighbors {
  let h = hoodCache.get(hood);
  if (!h) {
    const list =
      hood === 'sciana'
        ? gridAdjacencyWeights(GRID).map((row) => row.flatMap((w, j) => (w > 0 ? [j] : [])))
        : Array.from({ length: CELLS }, (_, i) => Array.from({ length: CELLS }, (_, j) => j).filter((j) => isNeighbor(i, j, hood)));
    const w = (i: number, j: number): number => (list[i].includes(j) ? 1 / list[i].length : 0);
    let S1 = 0;
    let S2 = 0;
    for (let i = 0; i < CELLS; i++) {
      let col = 0;
      for (let j = 0; j < CELLS; j++) {
        S1 += (w(i, j) + w(j, i)) ** 2;
        col += w(j, i);
      }
      S2 += (1 + col) ** 2;
    }
    h = { hood, list, S1: S1 / 2, S2 };
    hoodCache.set(hood, h);
  }
  return h;
}

/** Macierz wag wierszowo znormalizowana (1 / liczba sąsiadów) — do moransI z src/stats. */
export function rowWeights(hood: Hood): number[][] {
  const { list } = neighbors(hood);
  return list.map((nb) => {
    const row = new Array<number>(CELLS).fill(0);
    for (const j of nb) row[j] = 1 / nb.length;
    return row;
  });
}

/** Pary sąsiadów (nieuporządkowane) i ile z nich leży nad sobą (różnica tylko w wysokości). */
export function pairCounts(hood: Hood): { total: number; vertical: number; alongX: number; alongZ: number } {
  const { list } = neighbors(hood);
  let total = 0;
  let vertical = 0;
  let alongX = 0;
  let alongZ = 0;
  list.forEach((nb, i) =>
    nb.forEach((j) => {
      if (j < i) return;
      total++;
      const a = coordsOf(i);
      const b = coordsOf(j);
      if (a[0] === b[0] && a[2] === b[2]) vertical++;
      if (a[1] === b[1] && a[2] === b[2]) alongX++;
      if (a[0] === b[0] && a[1] === b[1]) alongZ++;
    }),
  );
  return { total, vertical, alongX, alongZ };
}

// ───────────────────────────── I Morana ─────────────────────────────

export interface Moran {
  mean: number;
  /** Odchylenia od średniej i średnie odchylenia sąsiadów. */
  dev: number[];
  lag: number[];
  /** Suma kwadratów odchyleń i suma iloczynów „odchylenie × średnie odchylenie sąsiadów”. */
  ss: number;
  cross: number;
  I: number;
  expected: number;
  sd: number;
  z: number;
  /** Wartość p dwustronnie ze wzoru (dzwon wokół oczekiwanego I). */
  p: number;
}

export function moran(values: ArrayLike<number>, hood: Hood = 'sciana'): Moran {
  const nb = neighbors(hood);
  const n = values.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n;
  const dev = Array.from(values, (v) => v - mean);
  const lag = nb.list.map((l) => l.reduce((a, j) => a + dev[j], 0) / l.length);
  let ss = 0;
  let cross = 0;
  let m4 = 0;
  for (let i = 0; i < n; i++) {
    ss += dev[i] * dev[i];
    cross += dev[i] * lag[i];
    m4 += dev[i] ** 4;
  }
  const I = cross / ss;
  const expected = -1 / (n - 1);
  const S0 = n;
  const b2 = (n * m4) / (ss * ss);
  const variance =
    (n * ((n * n - 3 * n + 3) * nb.S1 - n * nb.S2 + 3 * S0 * S0) - b2 * ((n * n - n) * nb.S1 - 2 * n * nb.S2 + 6 * S0 * S0)) / ((n - 1) * (n - 2) * (n - 3) * S0 * S0) -
    expected * expected;
  const sd = Math.sqrt(variance);
  const z = (I - expected) / sd;
  return { mean, dev, lag, ss, cross, I, expected, sd, z, p: Math.min(1, 2 * normalSf(Math.abs(z))) };
}

/** Samo I (szybko, do tasowań): odchylenia `dev` już wyśrodkowane. */
export function moranOfDev(dev: ArrayLike<number>, list: number[][]): number {
  let ss = 0;
  let cross = 0;
  for (let i = 0; i < list.length; i++) {
    const l = list[i];
    let s = 0;
    for (let k = 0; k < l.length; k++) s += dev[l[k]];
    cross += (dev[i] * s) / l.length;
    ss += dev[i] * dev[i];
  }
  return cross / ss;
}

const devBuf = new Float64Array(4096);

/** Samo I i wartość p dwustronnie ze wzoru (szybko, do symulacji wielu map). */
export function moranP(values: ArrayLike<number>, hood: Hood = 'sciana'): { I: number; p: number } {
  const nb = neighbors(hood);
  const n = values.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n;
  for (let i = 0; i < n; i++) devBuf[i] = values[i] - mean;
  let ss = 0;
  let m4 = 0;
  for (let i = 0; i < n; i++) {
    const d2 = devBuf[i] * devBuf[i];
    ss += d2;
    m4 += d2 * d2;
  }
  const I = moranOfDev(devBuf, nb.list);
  const expected = -1 / (n - 1);
  const b2 = (n * m4) / (ss * ss);
  const variance =
    (n * ((n * n - 3 * n + 3) * nb.S1 - n * nb.S2 + 3 * n * n) - b2 * ((n * n - n) * nb.S1 - 2 * n * nb.S2 + 6 * n * n)) / ((n - 1) * (n - 2) * (n - 3) * n * n) - expected * expected;
  return { I, p: Math.min(1, 2 * normalSf(Math.abs((I - expected) / Math.sqrt(variance)))) };
}

/** Jedno tasowanie wartości między wokselami (sąsiedztwo zostaje) → I. */
export function shuffleDraw(values: ArrayLike<number>, hood: Hood = 'sciana'): (rng: Rng) => number {
  const m = moran(values, hood);
  const work = Float64Array.from(m.dev);
  const list = neighbors(hood).list;
  return (rng) => {
    for (let i = work.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = work[i];
      work[i] = work[j];
      work[j] = t;
    }
    return moranOfDev(work, list);
  };
}

/** Ćwiartki wykresu Morana: [wolny–wolni, szybki–szybcy, wolny–szybcy, szybki–wolni]. */
export function quadrants(m: Pick<Moran, 'dev' | 'lag'>): [number, number, number, number] {
  const q: [number, number, number, number] = [0, 0, 0, 0];
  m.dev.forEach((d, i) => {
    const l = m.lag[i];
    if (d > 0 && l > 0) q[0]++;
    else if (d < 0 && l < 0) q[1]++;
    else if (d > 0 && l < 0) q[2]++;
    else if (d < 0 && l > 0) q[3]++;
  });
  return q;
}

/** Górna granica efektywnej liczebności: n × (1 − I) / (1 + I) (skrót z lekcji 10.2 dla szeregu; na siatce 3D zawyża; bez przycinania). */
export const effectiveN = (n: number, I: number): number => (n * (1 - I)) / (1 + I);

// ───────────────────────────── przekształcenia map ─────────────────────────────

/** Szachownica 3D: w kolejności wokseli parzyste (suma numerów x + y + z) biorą najwolniejszą z pozostałych wartości, nieparzyste — najszybszą. */
export function checkerboard(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  let lo = 0;
  let hi = sorted.length - 1;
  return values.map((_, v) => {
    const [ix, iy, iz] = coordsOf(v);
    return (ix + iy + iz) % 2 === 0 ? sorted[hi--] : sorted[lo++];
  });
}

export const evenCount = (): number => Array.from({ length: CELLS }, (_, v) => coordsOf(v).reduce((a, b) => a + b, 0) % 2 === 0).filter(Boolean).length;

/** Wygładzanie przed testem: wartość' = (1 − a) × wartość + a × średnia sąsiadów (ściana). */
export function smooth(values: ArrayLike<number>, a: number): number[] {
  const list = neighbors('sciana').list;
  return list.map((l, i) => (1 - a) * values[i] + (a * l.reduce((s, j) => s + values[j], 0)) / l.length);
}

/** Odjęcie prostej wzdłuż x (najmniejsze kwadraty po numerze kolumny); średnia zostaje. */
export function detrendX(values: ArrayLike<number>): number[] {
  const n = values.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += coordsOf(i)[0];
    my += values[i];
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    const dx = coordsOf(i)[0] - mx;
    sxy += dx * (values[i] - my);
    sxx += dx * dx;
  }
  const b = sxy / sxx;
  return Array.from(values, (v, i) => v - b * (coordsOf(i)[0] - mx));
}

// ───────────────────────────── generator map (piaskownica, pułapki, zadanie 3) ─────────────────────────────

export interface MapSettings {
  /** Siła obszaru przy telebimie (ms w środku), promień (m), siła szybkiego rogu (ms), spadek wzdłuż x (ms na woksel), szum sondy (ms). */
  screen: number;
  radius: number;
  corner: number;
  trend: number;
  noise: number;
}

export const DEFAULT_MAP: MapSettings = { screen: 4, radius: 5, corner: 2.5, trend: 0, noise: 0.8 };

export function drawMap(s: MapSettings, rng: Rng): number[] {
  const hot = s.screen > 0 ? hotspotField({ center: SCREEN, radius: s.radius, peak: s.screen }) : () => 0;
  const cold = s.corner > 0 ? hotspotField({ center: CORNER, radius: CORNER_RADIUS, peak: s.corner }) : () => 0;
  const lin = linearField(BASE_MS, [s.trend / VOXEL_M, 0, 0]);
  return Array.from({ length: CELLS }, (_, v) => {
    const c = centerOf(v);
    return lin([c[0] - ARENA.min[0] - VOXEL_M / 2, 0, 0]) + hot(c) - cold(c) + rng.normal(0, s.noise);
  });
}

// ───────────────────────────── pułapka 1: spadek wzdłuż sali ─────────────────────────────

export const TREND_MS = 0.4;
export const TREND_WORLDS = 2000;

export interface TrendWorlds {
  /** Pierwszy świat (do pokazania) i jego wersja bez prostej. */
  example: number[];
  /** Średnie I i odsetek alarmów (dwustronnie, ALPHA): [surowe, po odjęciu prostej]. */
  meanI: [number, number];
  alarm: [number, number];
}

export function trendWorlds(rng: Rng, worlds = TREND_WORLDS): TrendWorlds {
  const s: MapSettings = { screen: 0, radius: 1, corner: 0, trend: TREND_MS, noise: DEFAULT_MAP.noise };
  let example: number[] = [];
  const sumI: [number, number] = [0, 0];
  const alarms: [number, number] = [0, 0];
  for (let w = 0; w < worlds; w++) {
    const raw = drawMap(s, rng);
    if (w === 0) example = raw;
    [raw, detrendX(raw)].forEach((v, k) => {
      const m = moranP(v);
      sumI[k] += m.I;
      if (m.p < ALPHA) alarms[k]++;
    });
  }
  return { example, meanI: [sumI[0] / worlds, sumI[1] / worlds], alarm: [alarms[0] / worlds, alarms[1] / worlds] };
}

// ───────────────────────────── pułapka 2: najlepsza z czterech definicji ─────────────────────────────

export const DEFS_BATCH = 100;

/** `count` map bez struktury: ile alarmów dla „ściana” i dla najlepszej z czterech definicji. */
export function defsBatch(rng: Rng, count = DEFS_BATCH): { maps: number; fixed: number; best: number } {
  let fixed = 0;
  let best = 0;
  for (let w = 0; w < count; w++) {
    const v = Array.from({ length: CELLS }, () => rng.normal(0, 1));
    const ps = HOODS_FOUR.map((h) => moranP(v, h).p);
    if (ps[0] < ALPHA) fixed++;
    if (Math.min(...ps) < ALPHA) best++;
  }
  return { maps: count, fixed, best };
}

// ───────────────────────────── zadanie 3: wygładzanie przed testem ─────────────────────────────

export const SMOOTH_VALUES = [0, 0.1, 0.2, 0.3, 0.5];
export const SMOOTH_WORLDS = 2000;
export const SMOOTH_THRESHOLD = 0.4;

/** Odsetek fałszywych alarmów (dwustronnie, ALPHA) przy każdym a — te same mapy dla wszystkich ustawień. */
export function smoothRates(rng: Rng, worlds = SMOOTH_WORLDS): number[] {
  const alarms = SMOOTH_VALUES.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    const v = Array.from({ length: CELLS }, () => rng.normal(0, 1));
    SMOOTH_VALUES.forEach((a, k) => {
      if (moranP(a === 0 ? v : smooth(v, a)).p < ALPHA) alarms[k]++;
    });
  }
  return alarms.map((a) => a / worlds);
}
