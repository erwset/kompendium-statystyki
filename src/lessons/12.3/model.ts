/**
 * Lekcja 12.3 — model: podłoga Areny 14 × 6 m (84 komórki 1 m), 40 sesji po 300 próbek (co 2 s).
 * Każda sesja dzieli swój czas na składniki: konsola A (beta, średnio 10%), tablica C (beta, średnio 3%),
 * tło na 12 losowych komórkach (wagi Dirichleta); 6 sesji „schodowych” oddaje 15% czasu schodom E,
 * jedna sesja stoi 80% czasu w kącie B. D = najjaśniejsza komórka tła (rodzi się przypadkiem).
 * Mapa „każda sesja tyle samo” (12.2) i jej niepewność z bootstrapu po sesjach albo (źle) po próbkach.
 * Bez tekstów. Ciężkie rachunki trzymane w pamięci podręcznej po (ziarno, ustawienia).
 */
import { binomialPmf, multinomialDist, sampleBeta, sampleDirichlet } from '../../stats/dist';
import { bootstrapInterval } from '../../stats/estimate';
import { bootstrapDensityMap, cellCenter, densityMap, makeGrid, sessionDominance } from '../../stats/spatial';
import { Rng } from '../../stats/rng';
import { zoneBox } from '../../world';

const ARENA = zoneBox('arena');
export const X0 = ARENA.min[0];
export const Z0 = ARENA.min[2];
export const COLS = ARENA.max[0] - ARENA.min[0];
export const ROWS = ARENA.max[2] - ARENA.min[2];
export const CELLS = COLS * ROWS;
export const GRID = makeGrid({ min: [X0, Z0], max: [ARENA.max[0], ARENA.max[2]] }, 1);
export const center = (c: number): [number, number] => cellCenter(GRID, c) as [number, number];

export const N_SESSIONS = 40;
export const SAMPLES = 300;
export const INTERVAL_S = 2;
export const TYPICAL = 1 / CELLS;
export const HOT = 2 / CELLS;
export const A_MEAN = 0.1;
export const A_CONC = 15;
export const C_MEAN = 0.03;
export const C_CONC = 30;
export const E_SHARE = 0.15;
export const E_COUNT = 6;
export const B_SHARE = 0.8;
export const BG_CELLS = 12;
export const BG_ALPHA = 1.5;
export const RESAMPLES = 2000;
export const SHOWN = 10;
export const BIG_SESSIONS = 80;
export const LEVEL = 0.95;

export const STREAM_ROLES = 1;
export const STREAM_DATA = 2;
export const STREAM_BOOT = 3;
export const STREAM_SHOW = 4;
export const STREAM_SAMPLE_BOOT = 5;

/** Ziarno domyślne (skrypt): kryteria w teście „przebieg domyślny”. */
export const DEFAULT_SEED_12_3 = 170;

export const SPOTS = ['A', 'B', 'C', 'D', 'E'] as const;
export type Spot = (typeof SPOTS)[number];
const cellAt = (col: number, row: number): number => col + COLS * row;
/** Stałe miejsca (kolumna od lewej, rząd od tylnej ściany). D wybiera dopiero mapa. */
export const CELL_A = cellAt(6, 3);
export const CELL_B = cellAt(0, 5);
export const CELL_C = cellAt(7, 0);
export const CELL_E = cellAt(13, 2);
const FIXED = [CELL_A, CELL_B, CELL_C, CELL_E];

/** Szansa, że konkretna sesja trafi do próby bootstrapowej: 1 − (1 − 1/n)^n. */
export const inclusionChance = (n: number): number => 1 - (1 - 1 / n) ** n;
export const missChance = (n: number): number => (1 - 1 / n) ** n;

export const STEP_ORDER = ['mapa', 'bootstrap', 'przedzial', 'ostrozna', 'jedna-sesja', 'powtarzalnosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

export interface WorldOptions {
  sessions?: number;
  samples?: number;
  alpha?: number;
  aMean?: number;
  eCount?: number;
  /** false = świat bez gorących miejsc: same sesje tła. */
  hot?: boolean;
  /** Dodatkowe zwykłe sesje dołożone na końcu (bez kąta i schodów). */
  extra?: number;
}

export interface World {
  /** Próbki każdej sesji w komórkach. */
  counts: Float64Array[];
  /** Udziały komórek w czasie każdej sesji (wiersz = sesja). */
  shares: Float64Array[];
  /** Sesja z kąta B (−1, gdy jej nie ma). */
  bSession: number;
  eSessions: number[];
  key: string;
}

const full = (o: WorldOptions): Required<WorldOptions> => ({
  sessions: o.sessions ?? N_SESSIONS,
  samples: o.samples ?? SAMPLES,
  alpha: o.alpha ?? BG_ALPHA,
  aMean: o.aMean ?? A_MEAN,
  eCount: Math.min(o.eCount ?? E_COUNT, o.sessions ?? N_SESSIONS),
  hot: o.hot ?? true,
  extra: o.extra ?? 0,
});

function pickDistinct(r: Rng, n: number, k: number): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < k; i++) {
    const j = r.int(i, n - 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, k);
}

function sessionProfile(r: Rng, o: Required<WorldOptions>, isE: boolean, isB: boolean): number[] {
  const p = new Array<number>(CELLS).fill(0);
  const a = o.hot && o.aMean > 0 ? sampleBeta(r, o.aMean * A_CONC, (1 - o.aMean) * A_CONC) : 0;
  const c = o.hot ? sampleBeta(r, C_MEAN * C_CONC, (1 - C_MEAN) * C_CONC) : 0;
  const rest = Math.max(0, 1 - a - c);
  p[CELL_A] += a;
  p[CELL_C] += c;
  const cells = pickDistinct(r, CELLS, BG_CELLS);
  const w = sampleDirichlet(r, cells.map(() => o.alpha));
  cells.forEach((cell, i) => (p[cell] += rest * w[i]));
  if (isE) {
    for (let k = 0; k < CELLS; k++) p[k] *= 1 - E_SHARE;
    p[CELL_E] += E_SHARE;
  }
  if (isB) {
    for (let k = 0; k < CELLS; k++) p[k] *= 1 - B_SHARE;
    p[CELL_B] += B_SHARE;
  }
  return p;
}

const worldCache = new Map<string, World>();

export function worldOf(seed: number, opts: WorldOptions = {}): World {
  const o = full(opts);
  const key = `${seed}|${o.sessions}|${o.samples}|${o.alpha}|${o.aMean}|${o.eCount}|${o.hot}|${o.extra}`;
  const hit = worldCache.get(key);
  if (hit) return hit;
  const roles = new Rng(seed, STREAM_ROLES);
  const bSession = o.hot ? roles.int(0, o.sessions - 1) : -1;
  const eSessions = o.hot ? pickDistinct(roles, o.sessions, o.eCount) : [];
  const data = new Rng(seed, STREAM_DATA);
  const counts: Float64Array[] = [];
  for (let s = 0; s < o.sessions + o.extra; s++) {
    const r = data.fork();
    const p = sessionProfile(r, o, eSessions.includes(s), s === bSession);
    counts.push(Float64Array.from(multinomialDist(o.samples, p).sample(r)));
  }
  const shares = counts.map((m) => {
    let n = 0;
    for (const v of m) n += v;
    return m.map((v) => v / n);
  });
  const w: World = { counts, shares, bSession, eSessions, key };
  if (worldCache.size > 40) worldCache.clear();
  worldCache.set(key, w);
  return w;
}

// ───────────────────────────── mapa i niepewność ─────────────────────────────

export type Unit = 'sesje' | 'probki';

export interface MapStats {
  /** Mapa „każda sesja tyle samo”: udział czasu w komórce. */
  value: number[];
  /** Odchylenie standardowe map bootstrapowych w komórce. */
  se: number[];
  lower: number[];
  upper: number[];
  /** Odsetek map bootstrapowych z komórką powyżej progu HOT. */
  rep: number[];
  resamples: number;
}

/** Mapa „każda sesja tyle samo” z udziałów sesji. */
export const equalMap = (w: World): number[] => Array.from(densityMap(w.counts, { normalization: 'equalSessions' }));

/** Komórki pięciu miejsc A–E; D = najjaśniejsza komórka poza stałymi (przy remisie — pierwsza). */
export function spotCells(value: readonly number[]): Record<Spot, number> {
  let d = -1;
  for (let c = 0; c < CELLS; c++) if (!FIXED.includes(c) && (d < 0 || value[c] > value[d])) d = c;
  return { A: CELL_A, B: CELL_B, C: CELL_C, D: d, E: CELL_E };
}

/** Losowanie z rozkładu dwumianowego (n, p) przez tablicę dystrybuanty w oknie średnia ± 10 odchyleń (poza nim szansa < 10⁻²²). */
function binomialTable(n: number, p: number): (rng: Rng) => number {
  if (!(p > 0)) return () => 0;
  if (p >= 1) return () => n;
  const m = n * p, sd = Math.sqrt(n * p * (1 - p));
  const lo = Math.max(0, Math.floor(m - 10 * sd - 2)), hi = Math.min(n, Math.ceil(m + 10 * sd + 2));
  const cdf = new Float64Array(hi - lo + 1);
  let acc = 0;
  for (let k = lo; k <= hi; k++) cdf[k - lo] = acc += binomialPmf(k, n, p);
  return (rng) => {
    const u = rng.float() * acc;
    let a = 0, b = cdf.length - 1;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (cdf[mid] < u) a = mid + 1;
      else b = mid;
    }
    return lo + a;
  };
}

/** Bootstrap po próbkach (zła jednostka): losujemy ze zwracaniem tyle próbek, ile jest, ze wspólnej puli. */
function sampleBootstrap(w: World, resamples: number, rng: Rng): MapStats {
  const pooled = new Array<number>(CELLS).fill(0);
  for (const m of w.counts) for (let c = 0; c < CELLS; c++) pooled[c] += m[c];
  const n = pooled.reduce((a, b) => a + b, 0);
  const value = equalMap(w);
  const se: number[] = [], lower: number[] = [], upper: number[] = [], rep: number[] = [];
  const col = new Float64Array(resamples);
  for (let c = 0; c < CELLS; c++) {
    // Wszystkie odczyty (błąd, percentyle, odsetek nad progiem) dotyczą jednej komórki naraz, więc wystarczy jej rozkład
    // brzegowy: liczba wylosowanych próbek w komórce ~ dwumianowy(n, udział komórki). Losujemy go z tablicy dystrybuanty
    // (raz na komórkę) — ten sam rozkład co pełne losowanie n próbek ze zwracaniem, a kilkadziesiąt razy szybciej.
    const draw = binomialTable(n, pooled[c] / n);
    let mean = 0, above = 0;
    for (let r = 0; r < resamples; r++) {
      col[r] = draw(rng) / n;
      mean += col[r] / resamples;
      if (col[r] > HOT) above++;
    }
    let ss = 0;
    for (let r = 0; r < resamples; r++) ss += (col[r] - mean) ** 2;
    se.push(Math.sqrt(ss / (resamples - 1)));
    const ci = bootstrapInterval(col, value[c], LEVEL);
    lower.push(ci.lower);
    upper.push(ci.upper);
    rep.push(above / resamples);
  }
  return { value, se, lower, upper, rep, resamples };
}

/**
 * Bootstrap po sesjach — ten sam algorytm i to samo zużycie generatora co `bootstrapDensityMap` (wynik identyczny), ale
 * z wkładów rzadkich: sesja ma czas tylko w kilku komórkach, więc dodajemy tylko je (dodanie zera nie zmienia sumy).
 * Przy 200 sesjach to kilka razy szybciej.
 */
function sessionBootstrap(w: World, resamples: number, rng: Rng): MapStats {
  const opts = { normalization: 'equalSessions' as const };
  const value = Array.from(densityMap(w.counts, opts));
  const S = w.counts.length;
  const contrib = w.counts.map((m) => densityMap([m], opts));
  const nz = contrib.map((a) => {
    const idx: number[] = [];
    for (let c = 0; c < CELLS; c++) if (a[c] !== 0) idx.push(c);
    return idx;
  });
  const usable = w.counts.map((m) => (m.some((v) => v > 0) ? 1 : 0));
  const draws = new Float64Array(resamples * CELLS);
  for (let r = 0; r < resamples; r++) {
    const row = r * CELLS;
    let used = 0;
    for (let k = 0; k < S; k++) {
      const s = rng.int(0, S - 1);
      if (!usable[s]) continue;
      used++;
      const add = contrib[s];
      for (const c of nz[s]) draws[row + c] += add[c];
    }
    if (used > 0) for (let c = 0; c < CELLS; c++) draws[row + c] /= used;
  }
  const se: number[] = [], lower: number[] = [], upper: number[] = [], rep: number[] = [];
  const col = new Float64Array(resamples);
  for (let c = 0; c < CELLS; c++) {
    let mean = 0, above = 0;
    for (let r = 0; r < resamples; r++) {
      col[r] = draws[r * CELLS + c];
      mean += col[r] / resamples;
      if (col[r] > HOT) above++;
    }
    let ss = 0;
    for (let r = 0; r < resamples; r++) ss += (col[r] - mean) ** 2;
    se.push(resamples > 1 ? Math.sqrt(ss / (resamples - 1)) : NaN);
    const ci = bootstrapInterval(col, value[c], LEVEL);
    lower.push(ci.lower);
    upper.push(ci.upper);
    rep.push(above / resamples);
  }
  return { value, se, lower, upper, rep, resamples };
}

/** Kontrola w teście: wynik z modułu wspólnego (wolniejszy, ten sam algorytm). */
export function mapStatsReference(seed: number, opts: WorldOptions = {}, resamples: number = RESAMPLES): MapStats {
  const w = worldOf(seed, opts);
  const b = bootstrapDensityMap(w.counts, { normalization: 'equalSessions', resamples, threshold: HOT, level: LEVEL, rng: new Rng(seed, STREAM_BOOT) });
  return { value: Array.from(b.estimate), se: Array.from(b.standardError), lower: Array.from(b.lower), upper: Array.from(b.upper), rep: Array.from(b.exceedance), resamples };
}

const statsCache = new Map<string, MapStats>();

/** Mapa i jej niepewność (bootstrap po sesjach albo po próbkach). */
export function mapStats(seed: number, opts: WorldOptions = {}, resamples: number = RESAMPLES, unit: Unit = 'sesje'): MapStats {
  const w = worldOf(seed, opts);
  const key = `${w.key}|${resamples}|${unit}`;
  const hit = statsCache.get(key);
  if (hit) return hit;
  let out: MapStats;
  if (unit === 'probki') out = sampleBootstrap(w, resamples, new Rng(seed, STREAM_SAMPLE_BOOT));
  else out = sessionBootstrap(w, resamples, new Rng(seed, STREAM_BOOT));
  if (statsCache.size > 40) statsCache.clear();
  statsCache.set(key, out);
  return out;
}

export interface Shown {
  /** Ile razy każda sesja trafiła do próby (wiersz = jedno powtórzenie). */
  mult: number[][];
  /** Mapa z tej próby. */
  maps: number[][];
}

/** Pierwsze powtórzenia bootstrapu po sesjach „na oczach” (osobny strumień — do animacji). */
export function shownResamples(seed: number, k: number = SHOWN, opts: WorldOptions = {}): Shown {
  const w = worldOf(seed, opts), S = w.shares.length, r = new Rng(seed, STREAM_SHOW);
  const mult: number[][] = [], maps: number[][] = [];
  for (let i = 0; i < k; i++) {
    const m = new Array<number>(S).fill(0);
    for (let j = 0; j < S; j++) m[r.int(0, S - 1)]++;
    const map = new Array<number>(CELLS).fill(0);
    m.forEach((times, s) => {
      if (times > 0) for (let c = 0; c < CELLS; c++) map[c] += (times * w.shares[s][c]) / S;
    });
    mult.push(m);
    maps.push(map);
  }
  return { mult, maps };
}

/** Wkład jednej sesji do komórki mapy = jej udział w komórce / liczba sesji. */
export const sessionPart = (w: World, s: number, c: number): number => (s >= 0 ? w.shares[s][c] / w.shares.length : 0);

/** Liczba sesji z wkładem w komórkę i udział największej sesji w komórce. */
export function dominanceOf(w: World, c: number): { contributors: number; top: number } {
  const d = sessionDominance(w.shares);
  return { contributors: d.contributors[c], top: d.topShare[c] };
}

/** Ile komórek ma wartość powyżej progu. */
export const countAbove = (xs: readonly number[], t: number): number => xs.filter((v) => v > t).length;
