/**
 * Lekcja 1.15 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dane: próbki pozycji oczu awatarów w Arenie z jednego popołudnia. Mieszanka dwóch dzwonów 3D:
 * skupisko na podłodze przy wylocie Tunelu i skupisko na balkonie widokowym nad wejściem (3 m wyżej).
 * Geometria Areny i Tunelu pochodzi ze src/world (zoneBox); balkon istnieje tylko w scenie tej lekcji.
 * Pozycje losujemy osobno w każdej osi (rng.normal); wartość, która wypada poza Arenę (z odstępem od ścian),
 * losujemy ponownie — oczy nie wchodzą w ściany.
 *
 * Opis chmury korzysta ze src/stats/describe.ts (centroid, spreadEllipsoid, voxelCounts, kde1d, silvermanBandwidth).
 * Gęstość jądrowa 2D/3D na siatce jest liczona tutaj rozdzielnie (dzwon w każdej osi osobno, iloczyn) —
 * to ten sam wynik co kdeNd, tylko bez liczenia exp dla każdej pary (punkt siatki, próbka); zgodność sprawdza test.
 */
import { centroid, gaussianKernel, kde1d, pointsFromFlat, sd, silvermanBandwidth, spreadEllipsoid, voxelCounts } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { zoneBox } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

export type V3 = [number, number, number];

const box = zoneBox('arena');
/** Arena: x od −4 do 10 m, y (wysokość) od 0 do 6 m, z od −10 do −4 m. */
export const ARENA = { min: [box.min[0], box.min[1], box.min[2]] as V3, max: [box.max[0], box.max[1], box.max[2]] as V3 };
/** Długość, wysokość i szerokość Areny (m). */
export const ARENA_SIZE: V3 = [ARENA.max[0] - ARENA.min[0], ARENA.max[1] - ARENA.min[1], ARENA.max[2] - ARENA.min[2]];
const tunnel = zoneBox('tunel');
/** Wylot Tunelu w przedniej ścianie Areny (środek otworu na podłodze). */
export const ENTRANCE: V3 = [(tunnel.min[0] + tunnel.max[0]) / 2, 0, ARENA.max[2]];
/** Wysokość oczu stojącego awatara nad podłogą, na której stoi (m). */
export const EYE = 1.6;
/** Odstęp oczu od ścian Areny przy losowaniu (m). */
export const WALL_GAP = 0.05;

export interface Cluster {
  center: V3;
  sd: V3;
}
/** Skupisko A: podłoga przy wejściu z Tunelu. */
export const FLOOR_CLUSTER: Cluster = { center: [0, EYE, -5], sd: [0.8, 0.1, 0.6] };
/** Skupisko B: balkon widokowy nad wejściem. */
export const BALCONY_CLUSTER: Cluster = { center: [1.5, 4.6, -6], sd: [1.0, 0.1, 0.6] };
/** Podłoga balkonu (m): oczy graczy na balkonie − wysokość oczu. */
export const BALCONY_FLOOR = Math.round((BALCONY_CLUSTER.center[1] - EYE) * 1000) / 1000;
/** Płyta balkonu w scenie: zakres x i z (m). */
export const BALCONY_PLATE = { x: [-2.5, 5] as [number, number], z: [-8.5, ARENA.max[2]] as [number, number] };

/** Liczba próbek z popołudnia i udział próbek z balkonu. */
export const N = 500;
export const BALCONY_SHARE = 0.4;

export interface CloudConfig {
  n: number;
  /** Udział próbek z balkonu (0…1). */
  shareB: number;
  /** Wysokość podłogi balkonu (m); oczy na balkonie = podłoga + EYE. */
  balcony: number;
}
export const DEFAULT_CLOUD: CloudConfig = { n: N, shareB: BALCONY_SHARE, balcony: BALCONY_FLOOR };

/** Liczba próbek z balkonu przy danym udziale (zaokrąglona do całych). */
export const balconyCount = (cfg: CloudConfig): number => Math.round(cfg.n * cfg.shareB);

/** Środek skupiska B przy danej wysokości balkonu. */
export const balconyCenter = (balcony: number): V3 => [BALCONY_CLUSTER.center[0], balcony + EYE, BALCONY_CLUSTER.center[2]];

/** Prawda bez losowania: środek ciężkości mieszanki = udział A × środek A + udział B × środek B. */
export function trueCentroid(cfg: CloudConfig = DEFAULT_CLOUD): V3 {
  const b = balconyCount(cfg) / cfg.n;
  const cb = balconyCenter(cfg.balcony);
  return [0, 1, 2].map((d) => (1 - b) * FLOOR_CLUSTER.center[d] + b * cb[d]) as V3;
}

// ───────────────────────────── strumienie i stałe przebiegu ─────────────────────────────

/** Ziarno domyślne lekcji (dobrane skryptem; kryteria w tests/lessons/1.15.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED = 11;
export const STREAM_MAIN = 1;
export const STREAM_TRAP_SESSIONS = 30;
export const STREAM_TRAP_DAY2 = 40;
/** Kroki 4–5: bok woksela (m) w kroku 4 i w predykcji kroku 5. */
export const VOX_MAIN = 1;
export const VOX_SMALL = 0.25;
/** Suwak boku woksela w kroku 5. */
export const VOX_STEP_VALUES = [0.25, 0.5, 1, 2];
/** Szerokość wygładzania w krokach 7–8 na start (m). */
export const BW_DEFAULT = 0.8;
/** Typowy zakres szerokości (m), przy którym gęstość 3D ma dwa skupiska (sprawdzany testem na wielu ziarnach). */
export const TYPICAL_BW: [number, number] = [0.4, 1.2];
/** Suwak szerokości wygładzania: 0,1…3 m co 0,1 m (jako liczby całkowite dziesiątych, bez błędów zaokrąglenia). */
export const BW_TENTHS = Array.from({ length: 30 }, (_, k) => k + 1);
export const BW_VALUES = BW_TENTHS.map((k) => k / 10);
/** „Skupisko" = lokalne maksimum gęstości wyższe niż ten ułamek najwyższego. */
export const PEAK_SHARE = 0.1;
/** Gęstość 3D na scenie: klocki węzłów, w których gęstość przekracza ten ułamek najwyższej. */
export const SHOW_SHARE = 0.2;
/** Predykcja kroku 5: typ trafiony, gdy leży najwyżej tyle punktów procentowych od wyniku; bliski — do drugiej liczby. */
export const GUESS_HIT = 10;
export const GUESS_NEAR = 25;

/** Kolejność kroków (id). */
export const STEP_ORDER = ['chmura', 'srodek', 'elipsoida', 'woksele', 'za-male', 'profil', 'z-gory', 'gestosc-3d', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

/** Liczba z dzwonu, losowana ponownie, aż wpadnie w [lo, hi]. */
function normalIn(rng: Rng, mean: number, s: number, lo: number, hi: number): number {
  for (;;) {
    const v = rng.normal(mean, s);
    if (v >= lo && v <= hi) return v;
  }
}

/**
 * Próbki pozycji: płaska tablica [x, y, z, x, y, z, …]. Najpierw próbki z podłogi, potem z balkonu
 * (liczba z balkonu = balconyCount). Każda oś losowana osobno, wewnątrz Areny z odstępem WALL_GAP.
 */
export function drawCloud(rng: Rng, cfg: CloudConfig = DEFAULT_CLOUD): Float64Array {
  const nB = balconyCount(cfg);
  const nA = cfg.n - nB;
  const out = new Float64Array(cfg.n * 3);
  const cb = balconyCenter(cfg.balcony);
  for (let i = 0; i < cfg.n; i++) {
    const c = i < nA ? FLOOR_CLUSTER.center : cb;
    const s = i < nA ? FLOOR_CLUSTER.sd : BALCONY_CLUSTER.sd;
    for (let d = 0; d < 3; d++) out[i * 3 + d] = normalIn(rng, c[d], s[d], ARENA.min[d] + WALL_GAP, ARENA.max[d] - WALL_GAP);
  }
  return out;
}

/** Jedna współrzędna wszystkich próbek (0 = x, 1 = y, 2 = z). */
export function column(flat: ArrayLike<number>, d: number): Float64Array {
  const n = flat.length / 3;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = flat[i * 3 + d];
  return out;
}

export const pointsOf = (flat: ArrayLike<number>): Float64Array[] => pointsFromFlat(flat, 3);

// ───────────────────────────── środek i rozrzut ─────────────────────────────

export interface CloudSummary {
  n: number;
  /** Suma współrzędnych x, y, z. */
  sums: V3;
  center: V3;
  /** Odchylenia standardowe wzdłuż osi x, y, z (dzielone przez n − 1). */
  axisSd: V3;
  /** Macierz kowariancji 3 × 3. */
  cov: number[][];
  /** Osie główne od najdłuższej: kierunek (długości 1, składowa y ≥ 0) i odchylenie wzdłuż osi. */
  axes: Array<{ dir: V3; sd: number }>;
}

export function summarize(flat: ArrayLike<number>): CloudSummary {
  const pts = pointsOf(flat);
  const c = centroid(pts);
  const sums = [0, 1, 2].map((d) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) s += pts[i][d];
    return s;
  }) as V3;
  const e = spreadEllipsoid(pts, 1);
  return {
    n: pts.length,
    sums,
    center: [c[0], c[1], c[2]],
    axisSd: [0, 1, 2].map((d) => sd(column(flat, d), 1)) as V3,
    cov: e.covariance,
    axes: e.axes.map((a) => {
      const flip = a.direction[1] < 0 ? -1 : 1;
      return { dir: a.direction.map((v) => v * flip) as V3, sd: a.radius };
    }),
  };
}

/** Kąt (w stopniach) między osią a odcinkiem, bez względu na zwrot. */
export function angleDeg(a: V3, b: V3): number {
  const la = Math.hypot(...a);
  const lb = Math.hypot(...b);
  const cos = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Odcinek od środka skupiska A do środka B (prawda z ustawień). */
export const AB: V3 = [0, 1, 2].map((d) => BALCONY_CLUSTER.center[d] - FLOOR_CLUSTER.center[d]) as V3;

/** Średnia wysokość próbek poniżej i powyżej podłogi balkonu oraz liczba próbek powyżej. */
export function levels(flat: ArrayLike<number>, balcony: number = BALCONY_FLOOR): { low: number; high: number; nHigh: number; n: number } {
  const n = flat.length / 3;
  let sl = 0;
  let sh = 0;
  let nh = 0;
  for (let i = 0; i < n; i++) {
    const y = flat[i * 3 + 1];
    if (y > balcony) {
      sh += y;
      nh++;
    } else sl += y;
  }
  return { low: n - nh > 0 ? sl / (n - nh) : NaN, high: nh > 0 ? sh / nh : NaN, nHigh: nh, n };
}

// ───────────────────────────── woksele ─────────────────────────────

export interface VoxelSummary {
  size: number;
  cells: Array<{ index: number[]; count: number; center: number[] }>;
  occupied: number;
  singles: number;
  max: number;
  /** Liczba wokseli siatki nad całą Areną (zaokrąglona w górę w każdej osi). */
  total: number;
}

/** Siatka wokseli zaczyna się w narożniku Areny; `shift` przesuwa ją o ułamek boku (temat lekcji 5.18). */
export function voxels(flat: ArrayLike<number>, size: number, shift = 0): VoxelSummary {
  const g = voxelCounts(pointsOf(flat), size, ARENA.min.map((m) => m + shift * size));
  let singles = 0;
  let max = 0;
  for (const c of g.cells) {
    if (c.count === 1) singles++;
    if (c.count > max) max = c.count;
  }
  const per = (len: number): number => Math.ceil(len / size - 1e-9) + (shift > 0 ? 1 : 0);
  return { size, cells: g.cells, occupied: g.cells.length, singles, max, total: per(ARENA_SIZE[0]) * per(ARENA_SIZE[1]) * per(ARENA_SIZE[2]) };
}

// ───────────────────────────── gęstość jądrowa ─────────────────────────────

const nodes = (lo: number, hi: number, step: number): number[] => Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, k) => lo + k * step);
/** Siatka gęstości: co 0,5 m w poziomie, co 0,25 m w pionie. */
export const GRID_STEP: V3 = [0.5, 0.25, 0.5];
export const GRID = {
  x: nodes(ARENA.min[0], ARENA.max[0], GRID_STEP[0]),
  y: nodes(ARENA.min[1], ARENA.max[1], GRID_STEP[1]),
  z: nodes(ARENA.min[2], ARENA.max[2], GRID_STEP[2]),
};
/** Wysokości, w których liczymy profil 1D (co 0,1 m). */
export const PROFILE_Y = nodes(ARENA.min[1], ARENA.max[1], 0.1);

/** Wagi dzwonu wzdłuż jednej osi: exp(−u²/2) w węzłach, 0 dalej niż 4 szerokości (tam dzwon ma mniej niż 0,04% wysokości). Zwraca też zakres niezerowych. */
function axisWeights(v: number, grid: number[], h: number, out: Float64Array): [number, number] {
  let lo = grid.length;
  let hi = -1;
  for (let k = 0; k < grid.length; k++) {
    const u = (grid[k] - v) / h;
    if (u * u > 16) {
      out[k] = 0;
      continue;
    }
    out[k] = Math.exp(-0.5 * u * u);
    if (k < lo) lo = k;
    hi = k;
  }
  return [lo, hi];
}

/**
 * Gęstość jądrowa 3D w węzłach GRID (indeks (ix × ny + iy) × nz + iz), jądro Gaussa o szerokości h w każdej osi.
 * Wzór słowny jak kdeNd: gęstość w węźle = suma dzwonków wszystkich próbek w tym węźle / liczba próbek.
 */
let lastDensity: { flat: ArrayLike<number>; h: number; out: Float64Array } | null = null;
/** density3 z pamięcią ostatniego wyniku (te same dane i szerokość: tekst kroku i obraz liczą to samo). Wynik tylko do odczytu. */
export function density3(flat: ArrayLike<number>, h: number): Float64Array {
  if (lastDensity && lastDensity.flat === flat && lastDensity.h === h) return lastDensity.out;
  const out = density3Raw(flat, h);
  lastDensity = { flat, h, out };
  return out;
}

function density3Raw(flat: ArrayLike<number>, h: number): Float64Array {
  const nx = GRID.x.length;
  const ny = GRID.y.length;
  const nz = GRID.z.length;
  const out = new Float64Array(nx * ny * nz);
  const n = flat.length / 3;
  if (n === 0) return out;
  const wx = new Float64Array(nx);
  const wy = new Float64Array(ny);
  const wz = new Float64Array(nz);
  for (let i = 0; i < n; i++) {
    const [x0, x1] = axisWeights(flat[i * 3], GRID.x, h, wx);
    const [y0, y1] = axisWeights(flat[i * 3 + 1], GRID.y, h, wy);
    const [z0, z1] = axisWeights(flat[i * 3 + 2], GRID.z, h, wz);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        const a = wx[ix] * wy[iy];
        const base = (ix * ny + iy) * nz;
        for (let iz = z0; iz <= z1; iz++) out[base + iz] += a * wz[iz];
      }
    }
  }
  const norm = Math.pow(2 * Math.PI, -1.5) / (n * h * h * h);
  for (let k = 0; k < out.length; k++) out[k] *= norm;
  return out;
}

/** Gęstość jądrowa 2D „z góry" (x, z) w węzłach GRID.x × GRID.z (indeks ix × nz + iz) — wysokość pominięta. */
export function density2(flat: ArrayLike<number>, h: number): Float64Array {
  const nx = GRID.x.length;
  const nz = GRID.z.length;
  const out = new Float64Array(nx * nz);
  const n = flat.length / 3;
  if (n === 0) return out;
  const wx = new Float64Array(nx);
  const wz = new Float64Array(nz);
  for (let i = 0; i < n; i++) {
    const [x0, x1] = axisWeights(flat[i * 3], GRID.x, h, wx);
    const [z0, z1] = axisWeights(flat[i * 3 + 2], GRID.z, h, wz);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) out[ix * nz + iz] += wx[ix] * wz[iz];
  }
  const norm = 1 / (2 * Math.PI * n * h * h);
  for (let k = 0; k < out.length; k++) out[k] *= norm;
  return out;
}

/** Profil wysokości: gęstość jądrowa 1D samej wysokości w PROFILE_Y. */
export const profile = (flat: ArrayLike<number>, h: number): Float64Array => kde1d(column(flat, 1), h, PROFILE_Y);

/** Szerokość wygładzania dla samej wysokości z reguły kciuka Silvermana. */
export const profileBandwidth = (flat: ArrayLike<number>): number => silvermanBandwidth(column(flat, 1));

/** Wysokość jednego dzwonka próbki w punkcie y: jądro((y − próbka) / h) / h. */
export const bellHeight = (y: number, sample: number, h: number): number => gaussianKernel((y - sample) / h) / h;

/**
 * Skupiska: węzły, w których gęstość jest nie mniejsza niż u wszystkich sąsiadów (3 × 3 × 3, w 2D 3 × 3, w 1D dwóch)
 * i większa niż PEAK_SHARE najwyższej. `dims` — liczba węzłów w każdej osi (ostatnia oś zmienia się najszybciej).
 * Zwraca indeksy węzłów, malejąco po gęstości.
 */
export function peaks(values: ArrayLike<number>, dims: number[]): number[] {
  let top = 0;
  for (let k = 0; k < values.length; k++) if (values[k] > top) top = values[k];
  if (!(top > 0)) return [];
  const strides = dims.map((_, d) => dims.slice(d + 1).reduce((a, b) => a * b, 1));
  const offsets: number[][] = [[]];
  for (let d = 0; d < dims.length; d++) {
    const next: number[][] = [];
    for (const o of offsets) for (const s of [-1, 0, 1]) next.push([...o, s]);
    offsets.splice(0, offsets.length, ...next);
  }
  const out: number[] = [];
  for (let k = 0; k < values.length; k++) {
    const v = values[k];
    if (!(v > PEAK_SHARE * top)) continue;
    const idx = dims.map((_, d) => Math.floor(k / strides[d]) % dims[d]);
    let isMax = true;
    for (const o of offsets) {
      if (o.every((s) => s === 0)) continue;
      let j = 0;
      let inside = true;
      for (let d = 0; d < dims.length; d++) {
        const c = idx[d] + o[d];
        if (c < 0 || c >= dims[d]) {
          inside = false;
          break;
        }
        j += c * strides[d];
      }
      if (inside && values[j] > v) {
        isMax = false;
        break;
      }
    }
    if (isMax) out.push(k);
  }
  return out.sort((a, b) => values[b] - values[a]);
}

export const DIMS3 = [GRID.x.length, GRID.y.length, GRID.z.length];
export const DIMS2 = [GRID.x.length, GRID.z.length];

/** Położenie węzła siatki 3D o danym indeksie. */
export function node3(k: number): V3 {
  const ny = GRID.y.length;
  const nz = GRID.z.length;
  return [GRID.x[Math.floor(k / (ny * nz))], GRID.y[Math.floor(k / nz) % ny], GRID.z[k % nz]];
}
/** Położenie węzła siatki „z góry" (y = 0). */
export function node2(k: number): V3 {
  const nz = GRID.z.length;
  return [GRID.x[Math.floor(k / nz)], 0, GRID.z[k % nz]];
}

export const peaks3 = (flat: ArrayLike<number>, h: number): number[] => peaks(density3(flat, h), DIMS3);
export const peaks2 = (flat: ArrayLike<number>, h: number): number[] => peaks(density2(flat, h), DIMS2);

/**
 * Liczba skupisk w gęstości 3D dla każdej szerokości z BW_VALUES.
 * Pamięć podręczna po zawartości danych (kilka ostatnich zbiorów) — krok 8 i zadanie liczą to przy każdej zmianie suwaka.
 */
const curveCache = new Map<string, { c3: number[] }>();
export function clusterCurve(flat: ArrayLike<number>): { c3: number[] } {
  let hash = 0;
  for (let k = 0; k < flat.length; k++) hash = (hash * 31 + Math.round(flat[k] * 1e6)) % 2147483647;
  const key = `${flat.length}:${hash}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const res = { c3: BW_VALUES.map((h) => peaks3(flat, h).length) };
  curveCache.set(key, res);
  if (curveCache.size > 12) curveCache.delete(curveCache.keys().next().value as string);
  return res;
}

/** Ile kolejnych szerokości z najwyżej jednym skupiskiem kończy liczenie w clusterCurveHead. */
export const CURVE_PATIENCE = 3;
const headCache = new Map<string, number[]>();
/**
 * Początek krzywej clusterCurve: od najmniejszej szerokości, aż przez CURVE_PATIENCE kolejnych szerokości wyjdzie
 * najwyżej jedno skupisko (przy szerszych dzwonkach skupisk już nie przybywa; test sprawdza zgodność z pełną krzywą).
 * Szerokie dzwonki są najdroższe, więc tekst kroku 8 nie czeka na całą krzywą.
 */
export function clusterCurveHead(flat: ArrayLike<number>): number[] {
  let hash = 0;
  for (let k = 0; k < flat.length; k++) hash = (hash * 31 + Math.round(flat[k] * 1e6)) % 2147483647;
  const key = `${flat.length}:${hash}`;
  const full = curveCache.get(key);
  if (full) return full.c3;
  const hit = headCache.get(key);
  if (hit) return hit;
  const out: number[] = [];
  let calm = 0;
  for (const h of BW_VALUES) {
    const c = peaks3(flat, h).length;
    out.push(c);
    calm = c <= 1 ? calm + 1 : 0;
    if (calm >= CURVE_PATIENCE) break;
  }
  headCache.set(key, out);
  if (headCache.size > 12) headCache.delete(headCache.keys().next().value as string);
  return out;
}

/** Indeks szerokości h na liście BW_VALUES (najbliższa). */
export const bwIndex = (h: number): number => Math.min(BW_VALUES.length - 1, Math.max(0, Math.round(h * 10) - 1));

/** Odcinki szerokości (w dziesiątych metra), przy których liczba skupisk 3D wynosi dokładnie `count`. */
export function bwRuns(c3: number[], count: number): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  c3.forEach((c, k) => {
    if (c !== count) return;
    const last = runs[runs.length - 1];
    if (last && last[1] === BW_TENTHS[k] - 1) last[1] = BW_TENTHS[k];
    else runs.push([BW_TENTHS[k], BW_TENTHS[k]]);
  });
  return runs;
}

// ───────────────────────────── ocena predykcji ─────────────────────────────

export function guessVerdict(guessPct: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(Math.round(guessPct) - truth * 100);
  return miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
}

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 1: sesje graczy z popołudnia i jedna sesja AFK w rogu balkonu. */
export const TRAP_SESSIONS = 40;
export const AFK = { n: 1200, pos: [-1.5, BALCONY_CLUSTER.center[1], -7.5] as V3, sd: 0.05 };
/** Pułapka 2: liczba próbek w dniu 1 i w dniu 2. */
export const DAYS = [N, 150];
/** Pułapki: woksel (m). */
export const TRAP_VOX = 1;

/** Numer sesji każdej próbki popołudnia (0…TRAP_SESSIONS − 1). */
export function drawSessions(rng: Rng, n: number): Int32Array {
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng.int(0, TRAP_SESSIONS - 1);
  return out;
}

/** Próbki gracza AFK: stoi w jednym miejscu, drobne drgania. */
export function drawAfk(rng: Rng): Float64Array {
  const out = new Float64Array(AFK.n * 3);
  for (let i = 0; i < AFK.n; i++) for (let d = 0; d < 3; d++) out[i * 3 + d] = rng.normal(AFK.pos[d], AFK.sd);
  return out;
}

/** Zliczenia w wokselach razem z liczbą różnych sesji w każdym. */
export function voxelSessions(flat: ArrayLike<number>, session: ArrayLike<number>, size: number): Array<{ key: string; center: V3; count: number; sessions: number }> {
  const map = new Map<string, { key: string; center: V3; count: number; ids: Set<number> }>();
  const n = flat.length / 3;
  for (let i = 0; i < n; i++) {
    const idx = [0, 1, 2].map((d) => Math.floor((flat[i * 3 + d] - ARENA.min[d]) / size));
    const key = idx.join(',');
    let c = map.get(key);
    if (!c) {
      c = { key, center: idx.map((k, d) => ARENA.min[d] + (k + 0.5) * size) as V3, count: 0, ids: new Set() };
      map.set(key, c);
    }
    c.count++;
    c.ids.add(session[i]);
  }
  return [...map.values()].map((c) => ({ key: c.key, center: c.center, count: c.count, sessions: c.ids.size })).sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** Zliczenia „z góry" (x, z) w kwadratach o boku `size` (indeks ix × nz + iz). */
export function topCounts(flat: ArrayLike<number>, size: number): { counts: Int32Array; nx: number; nz: number } {
  const nx = Math.ceil(ARENA_SIZE[0] / size);
  const nz = Math.ceil(ARENA_SIZE[2] / size);
  const counts = new Int32Array(nx * nz);
  const n = flat.length / 3;
  for (let i = 0; i < n; i++) {
    const ix = Math.min(nx - 1, Math.floor((flat[i * 3] - ARENA.min[0]) / size));
    const iz = Math.min(nz - 1, Math.floor((flat[i * 3 + 2] - ARENA.min[2]) / size));
    counts[ix * nz + iz]++;
  }
  return { counts, nx, nz };
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 2: inne popołudnie. */
export const T2 = { floor: 400, balcony: 100 };
export const t2Answer = (): number => (T2.floor * EYE + T2.balcony * BALCONY_CLUSTER.center[1]) / (T2.floor + T2.balcony);
/** Pomyłka: zwykła średnia dwóch wysokości. */
export const t2Naive = (): number => (EYE + BALCONY_CLUSTER.center[1]) / 2;
/** Zadanie 3: próbki z tygodnia. */
export const WEEK_N = 50000;

/** Próbki z przebiegu domyślnego (to samo co env.rng(STREAM_MAIN) przy ziarnie domyślnym) — do stałych tekstów zadań. */
export const defaultCloud = (n: number = N): Float64Array => drawCloud(new Rng(DEFAULT_SEED, STREAM_MAIN), { ...DEFAULT_CLOUD, n });
