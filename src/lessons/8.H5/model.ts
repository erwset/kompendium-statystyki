/**
 * LEKCJA 8.H5 „Test Getisa–Orda” — model: te same 63 wartości co w 8.H4 (kopia danych i siatki z testem zgodności w
 * tests/lessons/8.H5.test.ts), Gi* dla każdego woksela (szybko, na listach sąsiadów), poprawki na wielokrotność jako próg
 * na |Gi*| (bez sortowania i bez 63 wywołań erfc), mapy z samego szumu, minuty obecności i przycięcia (pułapka 2), rzadkie
 * zdarzenia (zadanie 3), mapy piaskownicy. Bez tekstów. Specyfikacja: docs/specs/8.H5.md.
 */
import { normalQuantileUpper, normalSf } from '../../stats/dist';
import { adjustPValues, getisOrdGiStar, makeResult, step, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { makeGrid } from '../../stats/spatial';
import { hotspotField, linearField, zoneBox, type Box3, type Vec3 } from '../../world';

// ───────────────────────────── siatka i dane (jak w 8.H4) ─────────────────────────────

export const ARENA: Box3 = zoneBox('arena');
export const VOXEL_M = 2;
/** Siatka 7 × 3 × 3 wokseli po 2 m; numer woksela = ix + 7 × (iy + 3 × iz) (jak w 8.H1, 8.H4). */
export const GRID = makeGrid(ARENA, VOXEL_M);
export const [NX, NY, NZ] = GRID.shape;
export const CELLS = GRID.cellCount;
export const ALPHA = 0.05;

/** Średni czas klatki (ms) warstwami od podłogi; w warstwie wiersze z od −10 do −4, w wierszu kolumny x od −4 do 10. */
const LAYERS: number[][] = [
  [14.1, 13.4, 16.9, 17.3, 17.6, 17.4, 18.6, 15.6, 17.0, 16.7, 16.1, 17.3, 19.7, 20.3, 15.1, 15.9, 15.7, 14.8, 14.9, 17.9, 17.8],
  [14.8, 14.4, 16.4, 16.7, 16.6, 16.2, 16.1, 16.8, 15.4, 17.5, 15.9, 15.6, 17.8, 17.7, 15.8, 17.2, 16.7, 18.5, 16.6, 17.4, 17.0],
  [12.8, 14.7, 15.0, 15.7, 15.9, 15.4, 18.4, 12.9, 15.2, 16.6, 16.9, 15.8, 15.7, 18.7, 17.4, 15.9, 16.0, 16.1, 15.2, 16.3, 17.4],
];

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

/** Telebim na wschodniej ścianie i szybki górny róg przy zachodniej ścianie (do map piaskownicy). */
export const SCREEN: Vec3 = [9, 1, -7];
export const CORNER: Vec3 = [-3, 5, -9];
export const CORNER_RADIUS = 3;
export const BASE_MS = 16;

export type Hood = 'sciana' | 'krawedz' | 'wierzcholek';

const isNeighbor = (a: number, b: number, hood: Hood): boolean => {
  if (a === b) return false;
  const p = coordsOf(a);
  const q = coordsOf(b);
  const d = [0, 1, 2].map((k) => Math.abs(p[k] - q[k]));
  const sum = d[0] + d[1] + d[2];
  const max = Math.max(...d);
  return hood === 'sciana' ? sum === 1 : hood === 'krawedz' ? max === 1 && sum <= 2 : max === 1;
};

const listCache = new Map<Hood, number[][]>();
/** Sąsiedzi każdego woksela (bez niego samego): wspólna ściana, krawędź albo wierzchołek. */
export function neighborList(hood: Hood): number[][] {
  let l = listCache.get(hood);
  if (!l) {
    l = Array.from({ length: CELLS }, (_, i) => Array.from({ length: CELLS }, (_, j) => j).filter((j) => isNeighbor(i, j, hood)));
    listCache.set(hood, l);
  }
  return l;
}

/** I Morana z wagami „średnia sąsiadów” (ściana) — tylko do zdania w pytaniu lekcji (liczone w 8.H4). */
export function moranI(values: ArrayLike<number>): number {
  const list = neighborList('sciana');
  const mean = Array.from(values).reduce((a, b) => a + b, 0) / values.length;
  let cross = 0;
  let ss = 0;
  list.forEach((nb, i) => {
    const d = values[i] - mean;
    cross += d * (nb.reduce((a, j) => a + values[j] - mean, 0) / nb.length);
    ss += d * d;
  });
  return cross / ss;
}

export interface MapSettings {
  /** Siła obszaru przy telebimie (ms w środku), promień (m), siła szybkiego rogu (ms), szum sondy (ms). */
  screen: number;
  radius: number;
  corner: number;
  noise: number;
}

export const DEFAULT_MAP: MapSettings = { screen: 4, radius: 5, corner: 2.5, noise: 0.8 };

/** Nowa mapa czasu klatki z mechanizmu: obszar przy telebimie, szybki róg, szum sondy (jak drawMap w 8.H4, bez spadku wzdłuż x). */
export function drawMap(s: MapSettings, rng: Rng): number[] {
  const hot = s.screen > 0 ? hotspotField({ center: SCREEN, radius: s.radius, peak: s.screen }) : () => 0;
  const cold = s.corner > 0 ? hotspotField({ center: CORNER, radius: CORNER_RADIUS, peak: s.corner }) : () => 0;
  const lin = linearField(BASE_MS, [0, 0, 0]);
  return Array.from({ length: CELLS }, (_, v) => {
    const c = centerOf(v);
    return lin([c[0] - ARENA.min[0] - VOXEL_M / 2, 0, 0]) + hot(c) - cold(c) + rng.normal(0, s.noise);
  });
}

export const DEFAULT_SEED_H5 = 1;
export const RESAMPLES = 9999;
export const SANDBOX_MAPS = 100;
export const NOISE_WORLDS = 3000;
export const PRESENCE_WORLDS = 3000;
export const RARE_WORLDS = 6000; // zadanie 3: różnica m = 1 od progu 6% to ok. 1,2 punktu procentowego, czyli ponad 3 błędy standardowe; init < 300 ms
export const STREAM_NOISE = 11;
export const STREAM_WORLDS = 12;
export const STREAM_PRESENCE = 13;
export const STREAM_SANDBOX = 14;
export const STREAM_SANDBOX_BATCH = 15;
export const STREAM_RARE = 16;

/** Woksel przy telebimie (przykład kroków 1–2): x 8–10, y 0–2, z −8…−6. */
export const EXAMPLE = voxelNo(Math.floor((SCREEN[0] - ARENA.min[0]) / VOXEL_M), Math.floor((SCREEN[1] - ARENA.min[1]) / VOXEL_M), Math.floor((SCREEN[2] - ARENA.min[2]) / VOXEL_M));

export type Correction = 'brak' | 'bonferroni' | 'bh';
export const CORRECTIONS: Array<{ value: Correction; label: string }> = [
  { value: 'brak', label: 'brak poprawki' },
  { value: 'bonferroni', label: 'Bonferroni' },
  { value: 'bh', label: 'Benjamini–Hochberg' },
];

// ───────────────────────────── Gi* ─────────────────────────────

interface HoodInfo {
  /** Sąsiedzi bez samego woksela. */
  list: number[][];
  /** Liczba wokseli w otoczeniu razem z samym wokselem. */
  k: Float64Array;
  /** pierwiastek z ((n × k − k²) / (n − 1)) — czynnik rozrzutu sumy. */
  f: Float64Array;
}

const infoCache = new Map<Hood, HoodInfo>();
export function hoodInfo(hood: Hood = 'sciana'): HoodInfo {
  let h = infoCache.get(hood);
  if (!h) {
    const list = neighborList(hood);
    const k = Float64Array.from(list, (l) => l.length + 1);
    const f = Float64Array.from(k, (v) => Math.sqrt((CELLS * v - v * v) / (CELLS - 1)));
    h = { list, k, f };
    infoCache.set(hood, h);
  }
  return h;
}

export interface GiMap {
  mean: number;
  /** Odchylenie mapy z dzielnikiem n (liczba wokseli). */
  sd: number;
  /** Suma wartości w otoczeniu (woksel i sąsiedzi). */
  sums: Float64Array;
  z: Float64Array;
}

/** Gi* dla wszystkich wokseli do przygotowanego bufora `z` (szybka droga symulacji); zwraca średnią i odchylenie. */
export function giInto(values: ArrayLike<number>, info: HoodInfo, z: Float64Array, sums?: Float64Array): { mean: number; sd: number } {
  const n = values.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    ss += d * d;
  }
  const sd = Math.sqrt(ss / n);
  for (let i = 0; i < n; i++) {
    const l = info.list[i];
    let s = values[i];
    for (let a = 0; a < l.length; a++) s += values[l[a]];
    if (sums) sums[i] = s;
    z[i] = sd > 0 ? (s - mean * info.k[i]) / (sd * info.f[i]) : 0;
  }
  return { mean, sd };
}

export function giStar(values: ArrayLike<number>, hood: Hood = 'sciana'): GiMap {
  const z = new Float64Array(values.length);
  const sums = new Float64Array(values.length);
  const { mean, sd } = giInto(values, hoodInfo(hood), z, sums);
  return { mean, sd, sums, z };
}

export const pTwoSided = (z: number): number => Math.min(1, 2 * normalSf(Math.abs(z)));

// ───────────────────────────── poprawki jako próg na |Gi*| ─────────────────────────────

/** ZQ[k] = |Gi*|, przy którym p = k × 0,05 / liczba wokseli (maleje z k). */
const ZQ = Float64Array.from({ length: CELLS + 1 }, (_, k) => (k === 0 ? Infinity : normalQuantileUpper((k * ALPHA) / (2 * CELLS))));
export const Z_RAW = normalQuantileUpper(ALPHA / 2);
const buckets = new Int32Array(CELLS + 2);

/**
 * Próg |Gi*|, od którego woksel „świeci” po wybranej poprawce (Infinity, gdy nic nie przechodzi).
 * BH: k-te p porównujemy z k × 0,05 / n; ogłaszamy wszystko do największego k, które przechodzi — tu bez sortowania:
 * każdy woksel trafia do „koszyka” k (najmniejsze k, dla którego jego p ≤ k × 0,05 / n).
 */
export function cutOf(method: Correction, absz: ArrayLike<number>): number {
  if (method === 'brak') return Z_RAW;
  if (method === 'bonferroni') return ZQ[1];
  buckets.fill(0);
  for (let i = 0; i < absz.length; i++) {
    if (absz[i] < Z_RAW) continue; // p ≥ 0,05: nie przejdzie żadnego progu k × 0,05 / n
    let lo = 1;
    let hi = CELLS + 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ZQ[mid] <= absz[i]) hi = mid;
      else lo = mid + 1;
    }
    buckets[lo]++;
  }
  let cum = 0;
  let best = 0;
  for (let k = 1; k <= CELLS; k++) {
    cum += buckets[k];
    if (cum >= k) best = k;
  }
  return best === 0 ? Infinity : ZQ[best];
}

const absBuf = new Float64Array(CELLS);
/** Które woksele świecą (|Gi*| co najmniej tak duże jak próg poprawki). */
export function litOf(z: ArrayLike<number>, method: Correction): boolean[] {
  for (let i = 0; i < z.length; i++) absBuf[i] = Math.abs(z[i]);
  const cut = cutOf(method, absBuf);
  return Array.from(z, (v) => Math.abs(v) >= cut);
}

/** Czy wśród świecących jest gorący punkt (Gi* > 0) po poprawce. */
function anyHot(z: ArrayLike<number>, method: Correction): boolean {
  for (let i = 0; i < z.length; i++) absBuf[i] = Math.abs(z[i]);
  const cut = cutOf(method, absBuf);
  for (let i = 0; i < z.length; i++) if (z[i] > 0 && absBuf[i] >= cut) return true;
  return false;
}

// ───────────────────────────── dane kroków ─────────────────────────────

export const MAIN = giStar(VALUES);
export const MAIN_P: number[] = Array.from(MAIN.z, pTwoSided);
export const MAIN_RAW = litOf(MAIN.z, 'brak');
export const MAIN_BH = litOf(MAIN.z, 'bh');
export const MAIN_BONF = litOf(MAIN.z, 'bonferroni');
const count = (xs: readonly boolean[]): number => xs.filter(Boolean).length;
export const RAW_COUNT = count(MAIN_RAW);
export const RAW_HOT = MAIN_RAW.filter((b, i) => b && MAIN.z[i] > 0).length;
export const RAW_COLD = RAW_COUNT - RAW_HOT;
export const BH_COUNT = count(MAIN_BH);
export const BH_HOT = MAIN_BH.filter((b, i) => b && MAIN.z[i] > 0).length;
export const BH_COLD = BH_COUNT - BH_HOT;
export const BONF_COUNT = count(MAIN_BONF);

export interface Hit {
  voxel: number;
  rank: number;
  z: number;
  p: number;
  /** Próg Benjaminiego–Hochberga: k × 0,05 / liczba wokseli. */
  threshold: number;
  passes: boolean;
}

/** Wszystkie woksele od najmniejszego p (wiersze procedury Benjaminiego–Hochberga). */
export function hitsOf(z: ArrayLike<number>): Hit[] {
  const p = Array.from(z, pTwoSided);
  return adjustPValues(p, 'bh', ALPHA).rows.map((r) => ({ voxel: r.index, rank: r.rank, z: z[r.index], p: r.pValue, threshold: (r.rank * ALPHA) / CELLS, passes: r.rejected }));
}
export const MAIN_HITS: Hit[] = hitsOf(MAIN.z);
/** 14 wokseli z p < 0,05, od najmniejszego p. */
export const RAW_HITS: Hit[] = MAIN_HITS.slice(0, RAW_COUNT);
/** Pierwszy woksel, który nie przeszedł poprawki BH (granica listy). */
export const FIRST_FAIL: Hit = MAIN_HITS[BH_COUNT];

/** Średnia otoczenia woksela (woksel i sąsiedzi) i jej różnica od średniej mapy. */
export function hoodMean(values: ArrayLike<number>, voxel: number, hood: Hood = 'sciana'): { sum: number; k: number; mean: number } {
  const { list } = hoodInfo(hood);
  const sum = list[voxel].reduce((a, j) => a + values[j], values[voxel]);
  return { sum, k: list[voxel].length + 1, mean: sum / (list[voxel].length + 1) };
}

/** Wartości otoczenia woksela: on sam, potem sąsiedzi od największej wartości (kolejność tekstów lekcji). */
export function hoodValues(values: ArrayLike<number>, voxel: number): number[] {
  return [values[voxel], ...hoodInfo('sciana').list[voxel].map((j) => values[j]).sort((a, b) => b - a)];
}

/** Opis położenia woksela w metrach: „x 8–10, y 0–2, z −8…−6”. */
export function voxelBox(v: number): { x: [number, number]; y: [number, number]; z: [number, number] } {
  const c = coordsOf(v);
  const r = (k: number): [number, number] => [ARENA.min[k] + c[k] * VOXEL_M, ARENA.min[k] + (c[k] + 1) * VOXEL_M];
  return { x: r(0), y: r(1), z: r(2) };
}

/** Test Gi* dla woksela `i` na liście sąsiadów `list` (funkcja z src/stats); wynik jak każdy test karty. */
export function giTest(values: readonly number[], list: readonly (readonly number[])[], i: number): TestResult {
  const n = values.length;
  const W = list.map((nb) => {
    const row = new Array<number>(n).fill(0);
    for (const j of nb) row[j] = 1;
    return row;
  });
  const r = getisOrdGiStar(values, W, { adjust: 'none' });
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const k = list[i].length + 1;
  const sum = list[i].reduce((a, j) => a + values[j], values[i]);
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const factor = Math.sqrt((n * k - k * k) / (n - 1));
  return makeResult({
    test: 'getis-ord-gi-star',
    name: 'Gi* Getisa–Orda',
    statistic: r.z[i],
    statisticName: 'Gi*',
    pValue: r.pValues[i],
    alternative: 'two-sided',
    estimate: sum / k - mean,
    effects: [{ key: 'neighbourhoodExcess', name: 'średnia otoczenia minus średnia mapy', value: sum / k - mean }],
    steps: [
      step('mean', 'średnia mapy', mean),
      step('S', 'odchylenie mapy (dzielnik n)', sd),
      step('k', 'liczba w otoczeniu', k),
      step('sum', 'suma otoczenia', sum),
      step('expected', 'oczekiwana suma', mean * k, 'średnia mapy × liczba w otoczeniu'),
      step('spread', 'rozrzut sumy', sd * factor, 'odchylenie mapy × pierwiastek z ((n × k − k²) / (n − 1))'),
    ],
    method: 'asymptotic',
  });
}

/** Jedno tasowanie wartości między wokselami → Gi* woksela przy telebimie (średnia i odchylenie nie zmieniają się przy tasowaniu). */
export function shuffleGi(values: ArrayLike<number>, voxel: number = EXAMPLE): (rng: Rng) => number {
  const work = Float64Array.from(values);
  const info = hoodInfo('sciana');
  const k = info.k[voxel];
  const n = work.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += work[i];
  mean /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (work[i] - mean) ** 2;
  const scale = Math.sqrt(ss / n) * info.f[voxel];
  return (rng) => {
    let s = 0;
    for (let t = 0; t < k; t++) {
      const j = t + rng.int(0, n - 1 - t);
      const tmp = work[t];
      work[t] = work[j];
      work[j] = tmp;
      s += work[t];
    }
    return (s - mean * k) / scale;
  };
}

// ───────────────────────────── mapy z samego szumu (krok 3, pułapka 1) ─────────────────────────────

/** Mapa bez żadnego obszaru: wartości z rozkładu normalnego o średniej i odchyleniu naszych danych. */
export const noiseMap = (rng: Rng): number[] => Array.from({ length: CELLS }, () => rng.normal(MAIN.mean, MAIN.sd));

export interface NoiseWorlds {
  maps: number;
  /** Odsetek map z co najmniej jednym świecącym wokselem: bez poprawki, po BH. */
  anyRaw: number;
  anyBh: number;
  /** Średnia liczba świecących wokseli: bez poprawki, po BH. */
  meanRaw: number;
  meanBh: number;
  /** Pierwsza mapa (do pokazania). */
  example: number[];
}

export function noiseWorlds(rng: Rng, maps = NOISE_WORLDS): NoiseWorlds {
  const info = hoodInfo('sciana');
  const z = new Float64Array(CELLS);
  const out: NoiseWorlds = { maps, anyRaw: 0, anyBh: 0, meanRaw: 0, meanBh: 0, example: [] };
  for (let w = 0; w < maps; w++) {
    const v = noiseMap(rng);
    if (w === 0) out.example = v;
    giInto(v, info, z);
    for (let i = 0; i < CELLS; i++) absBuf[i] = Math.abs(z[i]);
    const raw = absBuf.reduce((a, x) => a + (x >= Z_RAW ? 1 : 0), 0);
    const cut = cutOf('bh', absBuf);
    const bh = absBuf.reduce((a, x) => a + (x >= cut ? 1 : 0), 0);
    if (raw > 0) out.anyRaw++;
    if (bh > 0) out.anyBh++;
    out.meanRaw += raw;
    out.meanBh += bh;
  }
  return { ...out, anyRaw: out.anyRaw / maps, anyBh: out.anyBh / maps, meanRaw: out.meanRaw / maps, meanBh: out.meanBh / maps };
}

// ───────────────────────────── zdarzenia: Poisson z jednej liczby losowej ─────────────────────────────

/** Liczba z rozkładu Poissona o średniej `mean` z jednej liczby losowej u ∈ (0, 1) (odwracanie dystrybuanty; ta sama u dla różnych średnich daje wspólne liczby losowe). */
export function poissonInv(u: number, mean: number): number {
  let p = Math.exp(-mean);
  let cum = p;
  let k = 0;
  while (u > cum && k < 400) {
    k++;
    p *= mean / k;
    cum += p;
  }
  return k;
}

// ───────────────────────────── pułapka 2: obecność i przycięcia ─────────────────────────────

export const ENTRY: Vec3 = [1, 1, -5];
export const PRESENCE_BASE = 20;
export const PRESENCE_PEAK = 200;
export const PRESENCE_SPREAD = 3;
/** Tempo przycięć: na minutę obecności (stałe w całej Arenie). */
export const CLIP_RATE = 0.05;
/** Minuty obecności w każdym wokselu: 20 + 200 × exp(−odległość² / (2 × 3²)) od wejścia z Tunelu. */
export const PRESENCE: number[] = Array.from({ length: CELLS }, (_, v) => {
  const c = centerOf(v);
  const d2 = (c[0] - ENTRY[0]) ** 2 + (c[1] - ENTRY[1]) ** 2 + (c[2] - ENTRY[2]) ** 2;
  return PRESENCE_BASE + PRESENCE_PEAK * Math.exp(-d2 / (2 * PRESENCE_SPREAD * PRESENCE_SPREAD));
});
export const PRESENCE_MIN = Math.min(...PRESENCE);
export const PRESENCE_MAX = Math.max(...PRESENCE);
export const ENTRY_VOXEL = PRESENCE.indexOf(PRESENCE_MAX);

/** Przycięcia przy stałym tempie na minutę obecności i ich tempo (przycięcia na godzinę obecności). */
export function presenceMap(rng: Rng): { counts: number[]; rates: number[] } {
  const counts = PRESENCE.map((m) => poissonInv(rng.float(), CLIP_RATE * m));
  return { counts, rates: counts.map((c, i) => (c / PRESENCE[i]) * 60) };
}

export interface PresenceWorlds {
  maps: number;
  /** Odsetek światów z gorącym punktem po BH: [na liczbach przycięć, na tempie]. */
  alarm: [number, number];
  /** Średnia liczba wokseli ogłoszonych jako gorące po BH: [liczby, tempo]. */
  meanHot: [number, number];
  example: { counts: number[]; rates: number[] };
}

export function presenceWorlds(rng: Rng, maps = PRESENCE_WORLDS): PresenceWorlds {
  const info = hoodInfo('sciana');
  const z = new Float64Array(CELLS);
  const alarm: [number, number] = [0, 0];
  const meanHot: [number, number] = [0, 0];
  let example = { counts: [] as number[], rates: [] as number[] };
  for (let w = 0; w < maps; w++) {
    const m = presenceMap(rng);
    if (w === 0) example = m;
    [m.counts, m.rates].forEach((v, k) => {
      giInto(v, info, z);
      for (let i = 0; i < CELLS; i++) absBuf[i] = Math.abs(z[i]);
      const cut = cutOf('bh', absBuf);
      let hot = 0;
      for (let i = 0; i < CELLS; i++) if (z[i] > 0 && absBuf[i] >= cut) hot++;
      if (hot > 0) alarm[k]++;
      meanHot[k] += hot;
    });
  }
  return { maps, alarm: [alarm[0] / maps, alarm[1] / maps], meanHot: [meanHot[0] / maps, meanHot[1] / maps], example };
}

// ───────────────────────────── zadanie 3: rzadkie zdarzenia ─────────────────────────────

export const RARE_MEANS = [0.2, 0.5, 1, 2, 3, 5];
export const RARE_THRESHOLD = 0.06;

/** Odsetek map bez żadnej struktury (liczby zdarzeń z rozkładu Poissona o średniej m w każdym wokselu), na których po BH pojawia się fałszywy gorący punkt. Wspólne liczby losowe dla wszystkich m. */
export function rareRates(rng: Rng, maps = RARE_WORLDS): number[] {
  const info = hoodInfo('sciana');
  const z = new Float64Array(CELLS);
  const v = new Float64Array(CELLS);
  const hits = RARE_MEANS.map(() => 0);
  const u = new Float64Array(CELLS);
  for (let w = 0; w < maps; w++) {
    for (let i = 0; i < CELLS; i++) u[i] = rng.float();
    RARE_MEANS.forEach((m, k) => {
      for (let i = 0; i < CELLS; i++) v[i] = poissonInv(u[i], m);
      giInto(v, info, z);
      if (anyHot(z, 'bh')) hits[k]++;
    });
  }
  return hits.map((h) => h / maps);
}

// ───────────────────────────── piaskownica ─────────────────────────────

export type MapKind = 'czas' | 'liczby' | 'tempo';
export const MAP_KINDS: Array<{ value: MapKind; label: string }> = [
  { value: 'czas', label: 'czas klatki (ms)' },
  { value: 'liczby', label: 'liczba przycięć' },
  { value: 'tempo', label: 'tempo przycięć (na godzinę obecności)' },
];
export const HOOD_OPTIONS: Array<{ value: Hood; label: string }> = [
  { value: 'sciana', label: 'wspólna ściana' },
  { value: 'krawedz', label: 'wspólna krawędź' },
  { value: 'wierzcholek', label: 'wspólny wierzchołek' },
];

export interface MapParams {
  kind: MapKind;
  /** Siła obszaru przy telebimie (ms w środku; dla przycięć — wzrost tempa o połowę tej wartości w środku), promień (m), szum sondy (ms), średnio zdarzeń na woksel. */
  strength: number;
  radius: number;
  noise: number;
  events: number;
}

/**
 * Mapa piaskownicy. Czas klatki: jak w 8.H4 (obszar przy telebimie, szybki róg, szum sondy). Przycięcia: obecność jak w pułapce 2
 * (najwięcej przy wejściu), tempo na minutę wszędzie jednakowe, a przy telebimie zwiększone; stała skali tak, żeby średnio
 * wypadało `events` zdarzeń na woksel. „Tempo” = liczby podzielone przez godziny obecności.
 */
export function sandboxMap(p: MapParams, rng: Rng, withCorner = true): number[] {
  if (p.kind === 'czas') return drawMap({ screen: p.strength, radius: p.radius, corner: withCorner ? DEFAULT_MAP.corner : 0, noise: p.noise }, rng);
  const hot = p.strength > 0 ? hotspotField({ center: SCREEN, radius: p.radius, peak: p.strength }) : () => 0;
  const rel = PRESENCE.map((m, i) => m * (1 + hot(centerOf(i)) / 2));
  const scale = (p.events * CELLS) / rel.reduce((a, b) => a + b, 0);
  const counts = rel.map((r) => poissonInv(rng.float(), scale * r));
  return p.kind === 'liczby' ? counts : counts.map((c, i) => (c / PRESENCE[i]) * 60);
}

/** Liczba świecących wokseli bez poprawki i po wybranej poprawce na jednej mapie. */
export function litCounts(values: ArrayLike<number>, hood: Hood, method: Correction): { raw: number; adj: number } {
  const z = giStar(values, hood).z;
  return { raw: count(litOf(z, 'brak')), adj: count(litOf(z, method)) };
}

/** `maps` map z samego szumu (bez obszaru przy telebimie i bez rogu): liczby świecących bez poprawki i po poprawce. */
export function noiseBatch(p: MapParams, hood: Hood, method: Correction, rng: Rng, maps = SANDBOX_MAPS): Array<{ raw: number; adj: number }> {
  const quiet: MapParams = { ...p, strength: 0 };
  return Array.from({ length: maps }, () => litCounts(sandboxMap(quiet, rng, false), hood, method));
}
