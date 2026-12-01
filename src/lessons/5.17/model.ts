/**
 * Lekcja 5.17 — czyste obliczenia: pole czasu klatki w Arenie, rozmieszczenia sond i powtórzenia.
 *
 * Pole (deterministyczne, ziarno tylko w losowaniu sond):
 *   czas klatki = podstawa połowy + fala + piętro,
 *   podstawa = 18 ms (zachód, x < 3) albo 26 ms (wschód),
 *   fala = amplituda × 2 × sin(2π (x + 4) / 1,75) × sin(2π (z + 10) / 1,5), amplituda 1,118 / 5,916,
 *   piętro = 1,732 × (2y / 6 − 1).
 * Prawdy (średnie i odchylenia połów, średnie na wysokości) liczone WZOREM (całki sinusa), nie siatką.
 * Sprawdzone w Pythonie siatką 200³: 22,0 / 18,0 ± 1,5 / 26,0 ± 6,0 / całość 5,93; podłoga 20,27; głowa 21,19.
 */
import type { Env, Vec3 } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import {
  type Box3, gridPointsInBox, jitteredPointsInBox, poissonDiskPointsInBox, radicalInverse, randomPointInBox, zoneBox,
} from '../../world';

// ───────────────────────────── geometria i pole ─────────────────────────────

export const BOX: Box3 = zoneBox('arena');
export const X_SPLIT = 3;
export const WEST: Box3 = { min: BOX.min, max: [X_SPLIT, BOX.max[1], BOX.max[2]] };
export const EAST: Box3 = { min: [X_SPLIT, BOX.min[1], BOX.min[2]], max: BOX.max };
export const BASE_W = 18, BASE_E = 26, AMP_W = 1.118, AMP_E = 5.916, FLOOR_AMP = 1.732;
export const WAVE_X = 1.75, WAVE_Z = 1.5, HEAD_Y = 1.6, PLAYER_EAST = 0.7;
export const SHARE = 0.5; // udział objętości każdej połowy (7 m z 14 m)

export interface FieldCfg { ampE: number; waveX: number; waveZ: number }
export const FIELD0: FieldCfg = { ampE: AMP_E, waveX: WAVE_X, waveZ: WAVE_Z };

export function frameMsAt(p: readonly number[], c: FieldCfg = FIELD0): number {
  const east = p[0] >= X_SPLIT;
  const wave = (east ? c.ampE : AMP_W) * 2 * Math.sin((2 * Math.PI * (p[0] - BOX.min[0])) / c.waveX) * Math.sin((2 * Math.PI * (p[2] - BOX.min[2])) / c.waveZ);
  return (east ? BASE_E : BASE_W) + wave + FLOOR_AMP * ((2 * p[1]) / (BOX.max[1] - BOX.min[1]) - 1);
}

/** Średnia sin(2π u / L) i sin² po przedziale u od a do b (całki dokładne). */
const meanSin = (a: number, b: number, L: number): number => (L / (2 * Math.PI * (b - a))) * (Math.cos((2 * Math.PI * a) / L) - Math.cos((2 * Math.PI * b) / L));
const meanSin2 = (a: number, b: number, L: number): number => 0.5 - (L / (8 * Math.PI * (b - a))) * (Math.sin((4 * Math.PI * b) / L) - Math.sin((4 * Math.PI * a) / L));
const floorTerm = (y: number): number => FLOOR_AMP * ((2 * y) / (BOX.max[1] - BOX.min[1]) - 1);

export interface HalfTruth { mean: number; sd: number; meanAt: (y: number) => number }
export function halfTruth(east: boolean, c: FieldCfg = FIELD0): HalfTruth {
  const box = east ? EAST : WEST, amp = east ? c.ampE : AMP_W, base = east ? BASE_E : BASE_W;
  const ax = box.min[0] - BOX.min[0], bx = box.max[0] - BOX.min[0], dz = BOX.max[2] - BOX.min[2];
  const sx = meanSin(ax, bx, c.waveX), sz = meanSin(0, dz, c.waveZ);
  const waveMean = 2 * amp * sx * sz;
  const waveVar = 4 * amp * amp * meanSin2(ax, bx, c.waveX) * meanSin2(0, dz, c.waveZ) - waveMean * waveMean;
  const floorVar = (FLOOR_AMP * FLOOR_AMP) / 3;
  return { mean: base + waveMean, sd: Math.sqrt(Math.max(0, waveVar) + floorVar), meanAt: (y) => base + waveMean + floorTerm(y) };
}

export type Target = 'objetosc' | 'podloga' | 'glowa' | 'trasy';
export const TARGETS: readonly Target[] = ['objetosc', 'podloga', 'glowa', 'trasy'];
export interface Truth { volume: number; floor: number; head: number; paths: number; sdAll: number; west: HalfTruth; east: HalfTruth }
export function truthOf(c: FieldCfg = FIELD0): Truth {
  const w = halfTruth(false, c), e = halfTruth(true, c);
  const volume = SHARE * w.mean + SHARE * e.mean;
  const sdAll = Math.sqrt(SHARE * w.sd ** 2 + SHARE * e.sd ** 2 + SHARE * SHARE * (e.mean - w.mean) ** 2);
  return {
    volume, sdAll, west: w, east: e,
    floor: SHARE * w.meanAt(0) + SHARE * e.meanAt(0),
    head: SHARE * w.meanAt(HEAD_Y) + SHARE * e.meanAt(HEAD_Y),
    paths: (1 - PLAYER_EAST) * w.meanAt(HEAD_Y) + PLAYER_EAST * e.meanAt(HEAD_Y),
  };
}
export const targetValue = (t: Truth, k: Target): number => (k === 'objetosc' ? t.volume : k === 'podloga' ? t.floor : k === 'glowa' ? t.head : t.paths);
export const TRUTH = truthOf();

// ───────────────────────────── wzory ─────────────────────────────

/** Błąd standardowy prostej próby losowej sond: odchylenie pola / √liczba sond. */
export const seRandom = (sdAll: number, n: number): number => sdAll / Math.sqrt(n);
/** Błąd standardowy dwóch połów: √(0,5² × odch. zach.² / sondy zach. + 0,5² × odch. wsch.² / sondy wsch.). */
export const seStrata = (sdW: number, sdE: number, nW: number, nE: number): number =>
  nW <= 0 || nE <= 0 ? Infinity : Math.sqrt((SHARE * SHARE * sdW * sdW) / nW + (SHARE * SHARE * sdE * sdE) / nE);
/** Przydział optymalny (dokładny, ułamkowy) sond na wschód. */
export const neymanEast = (sdW: number, sdE: number, n: number): number => (n * SHARE * sdE) / (SHARE * sdW + SHARE * sdE);
/** Wszystkie przydziały wschodu 1…n−1 dające najmniejszy błąd (porównanie na liczbach). */
export function bestEastCounts(sdW: number, sdE: number, n: number): number[] {
  let best = Infinity, out: number[] = [];
  for (let e = 1; e < n; e++) {
    const v = seStrata(sdW, sdE, n - e, e);
    if (v < best - 1e-12) { best = v; out = [e]; } else if (Math.abs(v - best) <= 1e-12) out.push(e);
  }
  return out;
}

// ───────────────────────────── rozmieszczenia ─────────────────────────────

export type Method = 'losowo' | 'siatka' | 'rytm' | 'drganie' | 'poisson' | 'halton' | 'warstwy' | 'warstwy-drganie';
export const N_PROBES = 50, REPS = 1000, REPS_POISSON = 300, POISSON_MIN = 2.0;
export const GRID_AXES: [number, number, number] = [5, 2, 5];
export const N_EAST_OPT = 40;
/** Siatka komórek z drganiem dla dozwolonych liczb sond (piaskownica); 50 = 5 × 2 × 5 jak siatka kroku 3. */
export const JITTER_AXES: Record<number, [number, number, number]> = {
  10: [5, 1, 2], 20: [5, 2, 2], 50: [5, 2, 5], 100: [5, 4, 5], 200: [10, 2, 10], 500: [10, 5, 10],
};
export const N_VALUES = Object.keys(JITTER_AXES).map(Number);
/** Siatka w rytmie pola: co 1,75 m w x, co 1,5 m w z, dwa piętra — 8 × 2 × 4 = 64 sondy. */
export const RHYTHM_AXES: [number, number, number] = [8, 2, 4];
export const N_RHYTHM = RHYTHM_AXES[0] * RHYTHM_AXES[1] * RHYTHM_AXES[2];
/** Komórki z drganiem w połowach przy 10 / 40 sondach (krok 8). */
export const HALF_JITTER: Record<number, [number, number, number]> = { 10: [5, 1, 2], 40: [5, 2, 4] };

export interface Plan { method: Method; n: number; nEast: number; shift: number }
export const plan = (method: Method, over: Partial<Plan> = {}): Plan => ({ method, n: N_PROBES, nEast: N_PROBES / 2, shift: 0.25, ...over });

const randomIn = (box: Box3, k: number, rng: Rng): Vec3[] => Array.from({ length: k }, () => randomPointInBox(box, rng));

export function rhythmGrid(shift: number): Vec3[] {
  const out: Vec3[] = [];
  for (const y of [1.5, 4.5]) for (let i = 0; i < RHYTHM_AXES[0]; i++) for (let k = 0; k < RHYTHM_AXES[2]; k++)
    // siatka zawinięta: przesunięcie o cały krok daje ten sam układ (ta sama faza fali), żadna kolumna nie wypada na ścianę
    out.push([BOX.min[0] + WAVE_X * ((i + shift) % RHYTHM_AXES[0]), y, BOX.min[2] + WAVE_Z * ((k + shift) % RHYTHM_AXES[2])]);
  return out;
}

/** Rozmieszczenie sond jednego przebiegu. */
export function placeProbes(p: Plan, rng: Rng): Vec3[] {
  switch (p.method) {
    case 'losowo': return randomIn(BOX, p.n, rng);
    case 'siatka': return gridPointsInBox(BOX, GRID_AXES);
    case 'rytm': return rhythmGrid(p.shift);
    case 'drganie': return jitteredPointsInBox(BOX, JITTER_AXES[p.n] ?? GRID_AXES, rng);
    case 'poisson': return poissonDiskPointsInBox(BOX, POISSON_MIN * Math.cbrt(N_PROBES / p.n), rng, { maxPoints: p.n, maxFailures: 2000 });
    case 'halton': {
      const s = [rng.float(), rng.float(), rng.float()];
      return Array.from({ length: p.n }, (_, i) => [2, 3, 5].map((b, k) => BOX.min[k] + ((radicalInverse(i + 1, b) + s[k]) % 1) * (BOX.max[k] - BOX.min[k])) as Vec3);
    }
    case 'warstwy': return [...randomIn(WEST, p.n - p.nEast, rng), ...randomIn(EAST, p.nEast, rng)];
    case 'warstwy-drganie': {
      const w = HALF_JITTER[p.n - p.nEast], e = HALF_JITTER[p.nEast];
      return [...(w ? jitteredPointsInBox(WEST, w, rng) : randomIn(WEST, p.n - p.nEast, rng)), ...(e ? jitteredPointsInBox(EAST, e, rng) : randomIn(EAST, p.nEast, rng))];
    }
  }
}

/** Wynik siatki w rytmie pola: bez przesunięcia i przy ćwierci kroku (najmniejszy i największy). */
export const RHYTHM_RANGE: [number, number] = [0, 0.25].map((sh) => mean(rhythmGrid(sh).map((q) => frameMsAt(q)))) as [number, number];
export const SD_WEST = Number(halfTruth(false).sd.toFixed(1));

export const isStratified = (m: Method): boolean => m === 'warstwy' || m === 'warstwy-drganie';

/** Oszacowanie średniej po objętości z sond: zwykła średnia, a przy połowach 0,5 × średnia zachodu + 0,5 × średnia wschodu. */
export function estimate(points: readonly Vec3[], stratified: boolean, c: FieldCfg = FIELD0): number {
  const v = points.map((q) => frameMsAt(q, c));
  if (!stratified) return mean(v);
  const w = v.filter((_, i) => points[i][0] < X_SPLIT), e = v.filter((_, i) => points[i][0] >= X_SPLIT);
  return SHARE * mean(w) + SHARE * mean(e);
}

export const repsOf = (m: Method): number => (m === 'poisson' ? REPS_POISSON : REPS);
export const STREAM_BASE = 10;
export const METHOD_STREAM: Record<Method, number> = { losowo: 1, siatka: 2, rytm: 3, drganie: 4, poisson: 5, halton: 6, warstwy: 7, 'warstwy-drganie': 8 };

export interface RunSet { first: Vec3[]; estimates: number[] }
const cache = new Map<string, RunSet>();
/** Powtórzenia przebiegu (pierwszy przebieg = sondy na scenie). Pamięć podręczna po (ziarno, plan, pole). */
export function runSet(env: Env, p: Plan, reps: number = repsOf(p.method), c: FieldCfg = FIELD0): RunSet {
  const key = JSON.stringify([env.seed, p, reps, c]);
  const hit = cache.get(key);
  if (hit) return hit;
  const rng = env.rng(STREAM_BASE + METHOD_STREAM[p.method]);
  let first: Vec3[] = [];
  const estimates: number[] = [];
  for (let r = 0; r < reps; r++) {
    const pts = placeProbes(p, rng);
    if (r === 0) first = pts;
    estimates.push(estimate(pts, isStratified(p.method), c));
  }
  const out = Object.freeze({ first: Object.freeze(first) as Vec3[], estimates: Object.freeze(estimates) as number[] });
  if (cache.size > 200) cache.clear();
  cache.set(key, out);
  return out;
}

/** Rozrzut oszacowań = odchylenie wyników powtórzeń (przez liczbę powtórzeń − 1). */
export const spreadOf = (xs: readonly number[]): number => (xs.length > 1 ? sd(xs, 1) : 0);

// ───────────────────────────── histogram ─────────────────────────────

export const HIST_MIN = 18, HIST_MAX = 30, HIST_BIN = 0.25;
export const HIST_BINS = Math.round((HIST_MAX - HIST_MIN) / HIST_BIN);
/** Liczebności przedziałów; wyniki poza osią trafiają do skrajnych przedziałów (liczba przyciętych osobno). */
export function histCounts(xs: readonly number[]): { counts: number[]; clipped: number } {
  const counts = new Array<number>(HIST_BINS).fill(0);
  let clipped = 0;
  for (const x of xs) {
    let b = Math.floor((x - HIST_MIN) / HIST_BIN + 1e-9);
    if (b < 0 || b >= HIST_BINS) { clipped++; b = Math.min(HIST_BINS - 1, Math.max(0, b)); }
    counts[b]++;
  }
  return { counts, clipped };
}

/** Punkty „tras graczy” do pokazania: na wysokości głowy, 70% na wschodzie. */
export function playerPoints(n: number, rng: Rng): Vec3[] {
  const nE = Math.round(n * PLAYER_EAST);
  return Array.from({ length: n }, (_, i) => {
    const q = randomPointInBox(i < nE ? EAST : WEST, rng);
    return [q[0], HEAD_Y, q[2]] as Vec3;
  });
}
export function layerPoints(n: number, y: number, rng: Rng): Vec3[] {
  return Array.from({ length: n }, () => { const q = randomPointInBox(BOX, rng); return [q[0], y, q[2]] as Vec3; });
}
