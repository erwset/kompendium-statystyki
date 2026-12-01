/**
 * Lekcja 3.6 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna „czystego przypadku” (proces Poissona): (1) ile zdarzeń — liczba z rozkładu Poissona o średniej
 * intensywność × wielkość obszaru; (2) gdzie — każde zdarzenie niezależnie, w jednostajnie losowym miejscu.
 * Kroki 3–8 biorą dokładnie 60 zdarzeń (proces „pod warunkiem liczby”), więc losowe są tylko położenia.
 *
 * Generatory punktów — wyłącznie ze src/world (events.ts): homogeneousPoissonEvents (losowy),
 * pointPatternTrio (trzy układy po 60: skupiony, losowy, regularny), clusteredEvents, regularEvents,
 * fieldPoissonEvents (zależny od ruchu). Woksele: makeVoxelGrid + countInVoxels (space.ts).
 * Rachunki bez losowania: poissonPmf / poissonSf (src/stats/dist.ts).
 * Brakowało tylko „gęstości obecności awatarów” (pułapka 2) — składamy ją z hotspotField przy wylocie Tunelu.
 */
import type { Env, Vec3 } from '../../engine/types';
import { variancePopulation } from '../../stats/describe';
import { poissonPmf, poissonSf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import {
  boxVolume,
  clusteredEvents,
  countInVoxels,
  doorBetween,
  fieldMeanInBox,
  fieldPoissonEvents,
  homogeneousPoissonEvents,
  hotspotField,
  makeVoxelGrid,
  pointPatternTrio,
  regularEvents,
  zoneBox,
  type Box3,
  type ScalarField,
  type VoxelGrid,
} from '../../world';

// ───────────────────────────── świat ─────────────────────────────

export const ARENA: Box3 = zoneBox('arena');
export const ARENA_SIZE: Vec3 = [0, 1, 2].map((k) => ARENA.max[k] - ARENA.min[k]) as Vec3;
/** Objętość Areny (m³). */
export const VOLUME = boxVolume(ARENA);
/** Wylot Tunelu w przedniej ścianie Areny („wejście”). */
const DOOR = doorBetween('tunel', 'arena')!;
export const ENTRANCE: Vec3 = [DOOR.center[0], 0, DOOR.center[2]];

/** Liczba zdarzeń w krokach (z pytania). */
export const N0 = 60;
/** Bok woksela w krokach (m) i siatka 7 × 3 × 3 nad Areną. */
export const VOX = 2;
export const GRID: VoxelGrid = makeVoxelGrid(VOX, { bounds: ARENA });
export const NVOX = GRID.count;
export const VOX_VOLUME = VOX ** 3;
/** „Zatłoczony” woksel: co najmniej tyle zdarzeń. */
export const K_HOT = 4;
/** Kolumny tabeli histogramu: 0…K_TAB−1 i „K_TAB lub więcej”. */
export const K_TAB = 6;

/** Krok 1: tempo 1 zdarzenie na sekundę, okno 60 s. */
export const RATE_T = 1;
export const WINDOW_T = 60;

/** Trzy układy (kroki 5–6, zadanie 1): skupiony — chmurki wokół ośrodków; regularny — odstęp co najmniej 1,8 m. */
export const CLUSTER = { meanChildren: 6.5, spread: 0.6 };
export const REG_DIST = 1.8;
/** Ułamek „typowej odległości” (objętość / liczba)^(1/3), który daje odstęp REG_DIST przy 60 zdarzeniach. */
export const REG_FRACTION = REG_DIST / Math.cbrt(VOLUME / N0);

/** Krok 7: tyle miniatur i tyle układów w symulacji odsetka. */
export const MANY = 20;
export const SIMS = 2000;
/** Pułapka 1: tyle losowych dni. */
export const TRAP_DAYS = 100;
/** Pułapka 2: kolizje z tygodnia (7 dni po 60) i godziny obecności awatarów w tygodniu. */
export const WEEK_DAYS = 7;
export const WEEK_EVENTS = WEEK_DAYS * N0;
export const WEEK_HOURS = 840;
/** Garb obecności przy wejściu: promień (m) i wysokość ponad tło 1. */
export const CROWD = { radius: 6, peak: 8 };

/** Piaskownica. */
export const SB_INT = { min: 0.02, max: 1, step: 0.01, def: 0.12 };
export const SB_VOX = [1, 2, 3];
export const SB_CLUSTER = { min: 1, max: 12, def: 6 };

/** Zadanie 2: Hol. */
export const HOL: Box3 = zoneBox('hol');
export const HOL_VOLUME = boxVolume(HOL);
export const HOL_NVOX = makeVoxelGrid(VOX, { bounds: HOL }).count;
export const HOL_EVENTS = 40;
/** Zadanie 3: 200 zdarzeń w 63 wokselach; suwak średniej co 0,05; warunek ±0,1. */
export const FIT = { events: 200, tol: 0.1, min: 0.5, max: 6, step: 0.05, start: 1.5 };

/**
 * Ziarno domyślne, dobrane skryptem (kryteria w tests/lessons/3.6.test.ts, „przebieg domyślny”):
 * w minucie z kroku 1 najdłuższa przerwa 4–6 s; w Arenie 60 zdarzeń: najgęstszy woksel ma dokładnie 4 (jeden taki),
 * pustych 22–26, wskaźnik rozproszenia 0,85–1,15; w kroku 7 od 11 do 15 Aren z 20 ma woksel z co najmniej 4.
 */
export const DEFAULT_SEED = 90;

export const STREAM_TIME = 1;
export const STREAM_PTS = 2;
export const STREAM_TRIO = 3;
export const STREAM_MANY = 4;
export const STREAM_SIM = 5;
export const STREAM_TRAP_DAYS = 200;
export const STREAM_TRAP_CROWD = 201;
export const STREAM_SB = 300;
export const STREAM_TASK_TRIO = 400;
export const STREAM_TASK_FIT = 500;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['czas', 'przepis', 'objetosc', 'woksele', 'trzy', 'typy', 'odpowiedz', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

const pos = (evs: Array<{ pos: Vec3 }>): Vec3[] => evs.map((e) => e.pos);

/** Krok 1: chwile zdarzeń w oknie 60 s (liczba z Poissona o średniej tempo × okno), rosnąco. */
export function drawTimes(rng: Rng): number[] {
  const p = homogeneousPoissonEvents({ region: ['arena'], intensity: (RATE_T * WINDOW_T) / VOLUME, duration: WINDOW_T }, rng);
  return p.events.map((e) => e.t).sort((a, b) => a - b);
}

/** Dokładnie n zdarzeń w Arenie, każde niezależnie i jednostajnie. */
export const drawCsr = (rng: Rng, n: number = N0): Vec3[] => pos(homogeneousPoissonEvents({ region: ['arena'], fixedCount: n }, rng).events);

export interface Trio {
  clustered: Vec3[];
  random: Vec3[];
  regular: Vec3[];
}

/** Trzy układy po 60 zdarzeń w Arenie. */
export function drawTrio(rng: Rng): Trio {
  const t = pointPatternTrio({ count: N0, region: ['arena'], meanChildren: CLUSTER.meanChildren, spread: CLUSTER.spread, spacingFraction: REG_FRACTION }, rng);
  return { clustered: pos(t.clustered.events), random: pos(t.random.events), regular: pos(t.regular.events) };
}

export type PatternType = 'losowy' | 'skupiony' | 'regularny' | 'ruch';

/** Piaskownica: układ danego typu przy intensywności `lambda` (na m³); liczba zdarzeń losowa. */
export function drawPattern(type: PatternType, lambda: number, children: number, rng: Rng): Vec3[] {
  const mean = lambda * VOLUME;
  if (type === 'skupiony') return pos(clusteredEvents({ region: ['arena'], parentIntensity: lambda / (1 + children), meanChildren: children, spread: CLUSTER.spread }, rng).events);
  if (type === 'regularny') {
    const n = homogeneousPoissonEvents({ region: ['arena'], intensity: lambda }, rng.fork()).events.length;
    return pos(regularEvents({ region: ['arena'], count: n, minDistance: n > 0 ? REG_FRACTION * Math.cbrt(VOLUME / n) : 0 }, rng).events);
  }
  if (type === 'ruch') return drawCrowd(mean, true, rng);
  return pos(homogeneousPoissonEvents({ region: ['arena'], intensity: lambda }, rng).events);
}

// ───────────────────────────── ruch (pułapka 2) ─────────────────────────────

/** Obecność awatarów (względna): tło 1 i garb przy wejściu; bez tłoku — wszędzie 1. */
export const presence = (crowd: boolean): ScalarField => (crowd ? hotspotField({ center: ENTRANCE, radius: CROWD.radius, peak: CROWD.peak, base: 1 }) : () => 1);
const meanPresence = (crowd: boolean): number => fieldMeanInBox(presence(crowd), ARENA, 28);

/** Zdarzenia z intensywnością proporcjonalną do obecności; średnio `mean` w całej Arenie. */
export function drawCrowd(mean: number, crowd: boolean, rng: Rng): Vec3[] {
  const f = presence(crowd);
  const k = mean / VOLUME / meanPresence(crowd);
  return pos(fieldPoissonEvents({ region: ['arena'], field: (p) => k * f(p), maxIntensity: k * (1 + (crowd ? CROWD.peak : 0)) }, rng).events);
}

/** Kolumny 2 × 2 m przez całą wysokość (widok z góry): 7 × 3. */
export const COLS = makeVoxelGrid(VOX, { bounds: { min: ARENA.min, max: [ARENA.max[0], ARENA.min[1] + VOX, ARENA.max[2]] } });
export function columnCounts(pts: readonly Vec3[]): Float64Array {
  return countInVoxels(COLS, pts.map((p) => [p[0], ARENA.min[1], p[2]] as Vec3));
}

const exposureCache = new Map<boolean, Float64Array>();
/** Godziny obecności awatarów w każdej kolumnie (suma = WEEK_HOURS). */
export function columnHours(crowd: boolean): Float64Array {
  const hit = exposureCache.get(crowd);
  if (hit) return hit;
  const f = presence(crowd);
  const raw = new Float64Array(COLS.count);
  for (let c = 0; c < COLS.count; c++) {
    const ix = c % COLS.dims[0];
    const iz = Math.floor(c / COLS.dims[0]);
    const x0 = COLS.origin[0] + ix * VOX;
    const z0 = COLS.origin[2] + iz * VOX;
    raw[c] = fieldMeanInBox(f, { min: [x0, ARENA.min[1], z0], max: [x0 + VOX, ARENA.max[1], z0 + VOX] }, 10);
  }
  const total = raw.reduce((a, b) => a + b, 0);
  const out = raw.map((v) => (WEEK_HOURS * v) / total);
  exposureCache.set(crowd, out);
  return out;
}

// ───────────────────────────── woksele ─────────────────────────────

/** Liczby zdarzeń w 63 wokselach kroków. */
export const voxelCounts = (pts: readonly Vec3[], grid: VoxelGrid = GRID): Float64Array => countInVoxels(grid, pts as Vec3[]);

export interface VoxStats {
  n: number;
  cells: number;
  mean: number;
  variance: number;
  /** Wariancja / średnia (0, gdy średnia 0). */
  index: number;
  empty: number;
  max: number;
  /** Woksele z największą liczbą (wszystkie przy remisie). */
  argmax: number[];
  hot: number;
}

export function voxStats(c: ArrayLike<number>, hot: number = K_HOT): VoxStats {
  const xs = Array.from(c);
  const n = xs.reduce((a, b) => a + b, 0);
  const cells = xs.length;
  const mean = cells > 0 ? n / cells : 0;
  const variance = cells > 0 ? variancePopulation(xs) : 0;
  const max = cells > 0 ? Math.max(...xs) : 0;
  const argmax: number[] = [];
  xs.forEach((v, i) => {
    if (v === max && max > 0) argmax.push(i);
  });
  return { n, cells, mean, variance, index: mean > 0 ? variance / mean : 0, empty: xs.filter((v) => v === 0).length, max, argmax, hot: xs.filter((v) => v >= hot).length };
}

/** Liczba wokseli z k zdarzeniami: k = 0…K_TAB−1 i ostatnia kolumna „K_TAB lub więcej”. */
export function kTable(c: ArrayLike<number>): number[] {
  const out = new Array(K_TAB + 1).fill(0);
  for (let i = 0; i < c.length; i++) out[Math.min(K_TAB, c[i])]++;
  return out;
}

/** Oczekiwana liczba wokseli z k zdarzeniami (Poisson o średniej m na woksel). */
export function kTableModel(cells: number, m: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < K_TAB; k++) out.push(cells * poissonPmf(k, m));
  out.push(cells * poissonSf(K_TAB - 1, m));
  return out;
}

// ───────────────────────────── przerwy w czasie ─────────────────────────────

/** Przerwy w oknie: od początku do 1. zdarzenia, między kolejnymi, od ostatniego do końca okna. */
export function gaps(times: readonly number[]): Array<[number, number]> {
  const e = [0, ...times, WINDOW_T];
  const out: Array<[number, number]> = [];
  for (let i = 1; i < e.length; i++) out.push([e[i - 1], e[i]]);
  return out;
}

/** Najdłuższa przerwa (pierwsza z najdłuższych przy remisie — remis chwil ma zerową szansę). */
export function longestGap(times: readonly number[]): [number, number] {
  let best: [number, number] = [0, WINDOW_T];
  let len = -1;
  for (const g of gaps(times)) if (g[1] - g[0] > len) [best, len] = [g, g[1] - g[0]];
  return best;
}

/** Zbitki: ile razy dwa kolejne zdarzenia dzieli mniej niż `d` sekund. */
export function tightPairs(times: readonly number[], d: number): number {
  let n = 0;
  for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] < d) n++;
  return n;
}
export const TIGHT = 0.2;
/**
 * Typowa najdłuższa przerwa bez losowania (do napisów stałych): ok. 61 przerw o rozkładzie wykładniczym,
 * szansa „wszystkie krótsze niż t” ≈ (1 − e^(−t))^61; 10. i 90. percentyl zaokrąglone do pełnych sekund.
 */
export const GAP_TYP: [number, number] = [0.1, 0.9].map((q) => Math.round(-Math.log(1 - q ** (1 / (RATE_T * WINDOW_T + 1))) / RATE_T)) as [number, number];
export const GAP_SIMS = 2000;
/** „Zwykle od … do …”: 10. i 90. percentyl najdłuższej przerwy. */
export const GAP_Q: [number, number] = [0.1, 0.9];

const gapCache = new Map<number, { mean: number; lo: number; hi: number }>();
/** Najdłuższa przerwa w GAP_SIMS minutach: średnia i środkowe 80% (10. i 90. percentyl). Zapamiętane. */
export function simulateGaps(env: Env): { mean: number; lo: number; hi: number } {
  const hit = gapCache.get(env.seed);
  if (hit) return hit;
  const r = env.rng(STREAM_SIM + 1);
  const xs: number[] = [];
  for (let i = 0; i < GAP_SIMS; i++) {
    const g = longestGap(drawTimes(r.fork()));
    xs.push(g[1] - g[0]);
  }
  xs.sort((a, b) => a - b);
  const out = { mean: xs.reduce((a, b) => a + b, 0) / xs.length, lo: xs[Math.floor(GAP_Q[0] * GAP_SIMS)], hi: xs[Math.floor(GAP_Q[1] * GAP_SIMS)] };
  if (gapCache.size > 50) gapCache.clear();
  gapCache.set(env.seed, out);
  return out;
}

// ───────────────────────────── symulacja „któryś woksel ≥ 4” ─────────────────────────────

const simCache = new Map<number, { hits: number; maxDist: number[] }>();

/** SIMS układów po 60 zdarzeń: ile ma woksel z co najmniej K_HOT; rozkład maksimum (indeks = maksimum). Zapamiętane. */
export function simulateMax(env: Env): { hits: number; maxDist: number[] } {
  const hit = simCache.get(env.seed);
  if (hit) return hit;
  const r = env.rng(STREAM_SIM);
  const dist = new Array(N0 + 1).fill(0);
  let hits = 0;
  for (let i = 0; i < SIMS; i++) {
    const m = Math.max(...voxelCounts(drawCsr(r.fork())));
    dist[m]++;
    if (m >= K_HOT) hits++;
  }
  const out = { hits, maxDist: dist };
  if (simCache.size > 50) simCache.clear();
  simCache.set(env.seed, out);
  return out;
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

/** Zaokrąglenie „połówka w górę” odporne na zapis binarny. */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
}

/** Krok 3: intensywność 60 / 504 do trzech miejsc. */
export const INTENSITY = round(N0 / VOLUME, 3);
/** Krok 4: średnia na woksel = intensywność × objętość woksela (z pokazanej intensywności), do dwóch miejsc. */
export const PER_VOX = round(INTENSITY * VOX_VOLUME, 2);
export const P_EMPTY = round(Math.exp(-PER_VOX), 4);
export const EXP_EMPTY = round(NVOX * P_EMPTY, 1);
export const P_BELOW_HOT = round(1 - poissonSf(K_HOT - 1, PER_VOX), 4);
export const P_HOT = round(1 - P_BELOW_HOT, 4);
export const EXP_HOT = round(NVOX * P_HOT, 1);
/** Krok 7: przybliżenie „któryś z 63 wokseli ma ≥ 4”, jakby woksele były niezależne: 1 − (1 − p)^63. */
export const P_NONE_HOT = round((1 - P_HOT) ** NVOX, 2);
export const P_ANY_HOT = round(1 - P_NONE_HOT, 2);

/** Najbliższy prosty ułamek p / q (q ≤ maxDen) — „ok. 2 na 3”. */
export function simpleFraction(x: number, maxDen = 4): [number, number] {
  let best: [number, number] = [0, 1];
  let err = Infinity;
  for (let q = 1; q <= maxDen; q++) {
    const p = Math.round(x * q);
    if (Math.abs(p / q - x) < err - 1e-12) [best, err] = [[p, q], Math.abs(p / q - x)];
  }
  return best;
}

/** Zadanie 2. */
export const HOL_MEAN = HOL_EVENTS / HOL_NVOX;
export const HOL_P0 = round(Math.exp(-HOL_MEAN), 4);
export const HOL_ANSWER = HOL_NVOX * Math.exp(-HOL_MEAN);
export const HOL_EXACT = HOL_NVOX * ((HOL_NVOX - 1) / HOL_NVOX) ** HOL_EVENTS;

/** Zadanie 3: warunek na siatce suwaka (co 0,05) — na liczbach całkowitych: |100·s − 100·200/63| ≤ 10. */
export function fitOk(slider: number): boolean {
  const s100 = Math.round(slider * 100);
  return Math.abs(s100 * NVOX - 100 * FIT.events) <= Math.round(FIT.tol * 100 * NVOX);
}
