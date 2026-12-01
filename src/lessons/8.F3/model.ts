/**
 * Lekcja 8.F3 „Test permutacyjny zależności” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: 25 stałych sesji QA w Tunelu (pozycja co 4 m × średni czas klatki, garb w środku; ten sam zestaw
 * co pułapka 2 w 8.F1). Od ziarna zależą tylko tasowania, akcje, światy pułapek i zadania 3 oraz piaskownica.
 */
import { median, pearson, ranks } from '../../stats/describe';
import { betaDist, fSf, normalSf, tSf } from '../../stats/dist';
import { oneWayAnova, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { randomWalk } from '../../stats/timeseries';

export const X_POS = Array.from({ length: 25 }, (_, i) => 2 + 4 * i);
export const Y_MS = [16.9, 15.7, 15.6, 15.2, 15.4, 19.1, 17.5, 18.3, 19.9, 20.4, 20.3, 20.9, 22.4, 21.2, 21.9, 19.7, 18.3, 18.0, 16.7, 16.8, 14.6, 15.8, 17.3, 15.7, 17.6];
export const N = X_POS.length;
export const SEGMENTS = 5;
export const TUNNEL_M = 100;
export const RESAMPLES = 10_000;
export const R_SHUFFLES = 2000;
export const ALPHA = 0.05;
export const LEVEL = 0.95;

export const STREAM_PERM = 2;
export const STREAM_R = 3;
export const STREAM_SANDBOX = 4;
export const STREAM_SB_SHUFFLE = 5;
export const STREAM_WORLDS = 6;
export const STREAM_TRAP1 = 7;
export const STREAM_TRAP2 = 8;
export const STREAM_PLAYERS = 9;

export interface Data {
  x: number[];
  y: number[];
}

export const lessonData = (): Data => ({ x: [...X_POS], y: [...Y_MS] });

/** Numer odcinka (0…k − 1) dla pozycji x przy k równych odcinkach Tunelu. */
export const segmentOf = (x: number, k: number = SEGMENTS): number => Math.min(k - 1, Math.max(0, Math.floor((x * k) / TUNNEL_M)));

export interface Sums {
  n: number;
  grand: number;
  total: number;
  between: number;
  within: number;
  counts: number[];
  means: number[];
}

/** Sumy kwadratów eta kwadrat: między odcinkami (liczba sesji × (średnia odcinka − średnia ogólna)²) i całkowita. */
export function sumsOf(x: ArrayLike<number>, y: ArrayLike<number>, k: number = SEGMENTS): Sums {
  const n = y.length;
  const counts = new Array<number>(k).fill(0);
  const sums = new Array<number>(k).fill(0);
  let grand = 0;
  for (let i = 0; i < n; i++) {
    const g = segmentOf(x[i], k);
    counts[g]++;
    sums[g] += y[i];
    grand += y[i];
  }
  grand /= n;
  const means = sums.map((s, g) => (counts[g] > 0 ? s / counts[g] : NaN));
  let total = 0;
  for (let i = 0; i < n; i++) total += (y[i] - grand) ** 2;
  let between = 0;
  for (let g = 0; g < k; g++) if (counts[g] > 0) between += counts[g] * (means[g] - grand) ** 2;
  return { n, grand, total, between, within: total - between, counts, means };
}

export const eta2Of = (x: ArrayLike<number>, y: ArrayLike<number>, k: number = SEGMENTS): number => {
  const s = sumsOf(x, y, k);
  return s.total > 0 ? s.between / s.total : 0;
};

/** Średnia eta kwadrat w świecie bez związku: (odcinki − 1) / (sesje − 1). */
export const nullMeanEta = (k: number, n: number): number => (k - 1) / (n - 1);

/** Gęstość eta kwadrat bez związku (wartości dzwonowe): beta((k − 1) / 2, (n − k) / 2) — to samo co test F z 8.D1. */
const BETA_MEMO = new Map<string, ReturnType<typeof betaDist>>();
export function etaNullPdf(v: number, k: number = SEGMENTS, n: number = N): number {
  if (v <= 0 || v >= 1) return 0;
  const key = `${k}/${n}`;
  let d = BETA_MEMO.get(key);
  if (!d) {
    d = betaDist((k - 1) / 2, (n - k) / 2);
    BETA_MEMO.set(key, d);
  }
  return d.pdf(v);
}

/** Wynik testu: miara eta kwadrat po 5 odcinkach; wartość p — wzór F z 8.D1 (kontrola), strona: większe. */
export function etaTest(d: Data): TestResult {
  const groups: number[][] = Array.from({ length: SEGMENTS }, () => []);
  d.x.forEach((v, i) => groups[segmentOf(v)].push(d.y[i]));
  const a = oneWayAnova(groups);
  const eta = eta2Of(d.x, d.y);
  return { ...a, test: 'permutation-association', name: 'permutacyjny zależności (eta kwadrat)', statistic: eta, statisticName: 'eta kwadrat', alternative: 'greater', estimate: eta };
}

/** F z 8.D1 dla porównania (kontrola wzorem). */
export const fOf = (r: TestResult): number => r.steps.find((s) => s.key === 'F')?.value as number;

/** Tasowanie w miejscu (Fisher–Yates). */
export function shuffleInPlace(a: { length: number; [i: number]: number }, rng: Rng): void {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
}

/** Losowa kolejność 0…n − 1 (krok 2: który czas klatki trafia do której sesji). */
export function permutation(n: number, rng: Rng): number[] {
  const p = Array.from({ length: n }, (_, i) => i);
  shuffleInPlace(p, rng);
  return p;
}

/** Jedno tasowanie czasów klatki: eta kwadrat po tasowaniu (suma całkowita się nie zmienia). */
export function etaShuffle(d: Data): (rng: Rng) => number {
  const seg = d.x.map((v) => segmentOf(v));
  const work = Float64Array.from(d.y);
  const total = sumsOf(d.x, d.y).total;
  const grand = d.y.reduce((a, b) => a + b, 0) / d.y.length;
  const sums = new Float64Array(SEGMENTS);
  const counts = new Float64Array(SEGMENTS);
  for (const g of seg) counts[g]++;
  return (rng) => {
    shuffleInPlace(work, rng);
    sums.fill(0);
    for (let i = 0; i < work.length; i++) sums[seg[i]] += work[i];
    let between = 0;
    for (let g = 0; g < SEGMENTS; g++) if (counts[g] > 0) between += counts[g] * (sums[g] / counts[g] - grand) ** 2;
    return between / total;
  };
}

/** Krok 2: korelacje r z `count` tasowań (strumień autora). */
export function rShuffles(d: Data, rng: Rng, count: number = R_SHUFFLES): Float64Array {
  const y = Float64Array.from(d.y);
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    shuffleInPlace(y, rng);
    out[i] = pearson(d.x, y);
  }
  return out;
}

// ───────────────────────────── miary związku (pułapka 1, piaskownica) ─────────────────────────────

/** tau-b Kendalla (O(n²), z poprawką na remisy). */
export function kendallTau(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let s = 0;
  let tx = 0;
  let ty = 0;
  let pairs = 0;
  for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) {
    const a = Math.sign(x[i] - x[j]);
    const b = Math.sign(y[i] - y[j]);
    pairs++;
    if (a === 0) tx++;
    if (b === 0) ty++;
    s += a * b;
  }
  const d = Math.sqrt((pairs - tx) * (pairs - ty));
  return d > 0 ? s / d : 0;
}

const pFromR = (r: number, n: number): number => (Math.abs(r) >= 1 ? 0 : Math.min(1, 2 * tSf(Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r)), n - 2)));
const pFromTau = (tau: number, n: number): number => Math.min(1, 2 * normalSf(Math.abs(tau) / Math.sqrt((2 * (2 * n + 5)) / (9 * n * (n - 1)))));
function pFromEta(eta: number, n: number, k: number): number {
  if (eta >= 1) return 0;
  return fSf((eta / (k - 1)) / ((1 - eta) / (n - k)), k - 1, n - k);
}

/** Pułapka 1: miary liczone wzorami (Pearson t, Spearman t, Kendall dzwonem, eta kwadrat przez F). */
export const TRAP_K = [5, 3, 2];
export const TRAP_WORLDS = 1000;
export const TRAP_CHUNK = 50;
/** Wartości offline ze specyfikacji (4 000 światów). */
export const OFFLINE_WORLDS = 4000;
/** Ile miar w „najlepszej z…”: Pearson, Spearman, Kendall, eta kwadrat po 5 odcinkach; plus eta po 3 i 2 odcinkach. */
export const BEST_OF = [4, 6] as const;
/** Próg zapisu bardzo małych wartości p w notatkach („p < 0,0001”). */
export const P_FLOOR = 0.0001;
export const OFFLINE = { four: 0.104, six: 0.145, walks: 0.7, changes: 0.05 } as const;

export interface TrapCounts {
  done: number;
  one: number;
  four: number;
  six: number;
}

/** Jeden świat bez związku: 25 sesji w pozycjach z kroków, czas klatki z szumu. Zwraca wartości p sześciu miar. */
export function trapWorldPs(rng: Rng, x: readonly number[] = X_POS): number[] {
  const n = x.length;
  const y = x.map(() => rng.normal(18, 1));
  const rx = ranks(x);
  const ps = [pFromR(pearson(x, y), n), pFromR(pearson(rx, ranks(y)), n), pFromTau(kendallTau(x, y), n)];
  for (const k of TRAP_K) ps.push(pFromEta(eta2Of(x, y, k), n, k));
  return ps;
}

export function addTrapWorld(c: TrapCounts, ps: number[]): TrapCounts {
  const hit = (p: number): number => (p < ALPHA ? 1 : 0);
  return { done: c.done + 1, one: c.one + hit(ps[3]), four: c.four + hit(Math.min(...ps.slice(0, 4))), six: c.six + hit(Math.min(...ps)) };
}

// ───────────────────────────── pułapka 2: dwa dryfujące szeregi ─────────────────────────────

export const DAYS = 60;
export const WALK_PAIRS = 100;
export const WALK_SHUFFLES = 999;

export interface WalkPair {
  players: number[];
  frame: number[];
}

/** Dwa niezależne błądzenia losowe po DAYS dni: liczba graczy online i czas klatki. */
export function walkPair(rng: Rng): WalkPair {
  const a = randomWalk(DAYS, rng, 40, 1000);
  const b = randomWalk(DAYS, rng, 0.3, 19);
  return { players: Array.from(a), frame: Array.from(b) };
}

export const changes = (xs: readonly number[]): number[] => xs.slice(1).map((v, i) => v - xs[i]);

/** p z tasowania dni (korelacja, dwustronnie). */
export function shuffleP(x: readonly number[], y: readonly number[], rng: Rng, count: number = WALK_SHUFFLES): number {
  const obs = Math.abs(pearson(x, y)) - 1e-12;
  const w = Float64Array.from(y);
  let e = 0;
  for (let i = 0; i < count; i++) {
    shuffleInPlace(w, rng);
    if (Math.abs(pearson(x, w)) >= obs) e++;
  }
  return (e + 1) / (count + 1);
}

/** Odsetek alarmów (wzór t) dla poziomów i dla zmian dzień do dnia w `pairs` parach. */
export function walkRates(rng: Rng, pairs: number = WALK_PAIRS): { levels: number; changes: number } {
  let a = 0;
  let b = 0;
  for (let i = 0; i < pairs; i++) {
    const w = walkPair(rng);
    if (pFromR(pearson(w.players, w.frame), DAYS) < ALPHA) a++;
    if (pFromR(pearson(changes(w.players), changes(w.frame)), DAYS - 1) < ALPHA) b++;
  }
  return { levels: a / pairs, changes: b / pairs };
}

// ───────────────────────────── zadanie 3: gracze × sesje ─────────────────────────────

export const PLAYERS = 12;
export const M_VALUES = [1, 2, 5, 10, 20];
export const PLAYER_WORLDS = 2000;
export const PLAYER_THRESHOLD = 0.2;
export const PLAYER_ANSWER = 10;
/** Udział rozrzutu, który należy do gracza (w obu kolumnach osobno). */
export const PLAYER_SHARE = 0.5;

/**
 * Światy bez związku: PLAYERS graczy, każdy z cechą „zwiedzacz” (liczba stref) i cechą sprzętu (czas klatki) —
 * cechy niezależne. Wspólne liczby losowe: przy m sesjach gracza bierzemy pierwsze m z 20 wylosowanych.
 * Alarm: wzór t korelacji (p < 5%) — na sesjach i na średnich graczy.
 */
export function playerRates(rng: Rng, worlds: number = PLAYER_WORLDS): { sessions: number[]; players: number[] } {
  const mMax = Math.max(...M_VALUES);
  const sb = Math.sqrt(PLAYER_SHARE);
  const sw = Math.sqrt(1 - PLAYER_SHARE);
  const hitS = M_VALUES.map(() => 0);
  const hitP = M_VALUES.map(() => 0);
  const xs = new Float64Array(PLAYERS * mMax);
  const ys = new Float64Array(PLAYERS * mMax);
  for (let w = 0; w < worlds; w++) {
    for (let p = 0; p < PLAYERS; p++) {
      const ux = rng.normal(0, sb);
      const uy = rng.normal(0, sb);
      for (let s = 0; s < mMax; s++) {
        xs[p * mMax + s] = ux + rng.normal(0, sw);
        ys[p * mMax + s] = uy + rng.normal(0, sw);
      }
    }
    M_VALUES.forEach((m, j) => {
      const x: number[] = [];
      const y: number[] = [];
      const mx: number[] = [];
      const my: number[] = [];
      for (let p = 0; p < PLAYERS; p++) {
        let ax = 0;
        let ay = 0;
        for (let s = 0; s < m; s++) {
          x.push(xs[p * mMax + s]);
          y.push(ys[p * mMax + s]);
          ax += xs[p * mMax + s] / m;
          ay += ys[p * mMax + s] / m;
        }
        mx.push(ax);
        my.push(ay);
      }
      if (pFromR(pearson(x, y), x.length) < ALPHA) hitS[j]++;
      if (pFromR(pearson(mx, my), PLAYERS) < ALPHA) hitP[j]++;
    });
  }
  return { sessions: hitS.map((h) => h / worlds), players: hitP.map((h) => h / worlds) };
}

const PLAYER_MEMO = new Map<number, { sessions: number[]; players: number[] }>();
export function playerRatesFor(seed: number, rng: () => Rng): { sessions: number[]; players: number[] } {
  let r = PLAYER_MEMO.get(seed);
  if (!r) {
    r = playerRates(rng());
    PLAYER_MEMO.set(seed, r);
  }
  return r;
}

// ───────────────────────────── piaskownica ─────────────────────────────

export type Shape = 'brak' | 'prosta' | 'garb' | 'dwa' | 'skok';
export type MeasureId = 'r' | 'abs' | 'rho' | 'tau' | 'eta' | 'med';

export interface SandboxSettings {
  shape: Shape;
  strength: number;
  n: number;
  measure: MeasureId;
  k: number;
  m: number;
}

/** Kształt zależności 0…1 wzdłuż Tunelu. */
export function shapeAt(shape: Shape, x: number): number {
  switch (shape) {
    case 'prosta':
      return x / TUNNEL_M;
    case 'garb':
      return Math.exp(-(((x - 50) / 18) ** 2));
    case 'dwa':
      return Math.exp(-(((x - 25) / 10) ** 2)) + Math.exp(-(((x - 75) / 10) ** 2));
    case 'skok':
      return x >= TUNNEL_M / 2 ? 1 : 0;
    default:
      return 0;
  }
}

export const SB_BASE_MS = 16;
const SB_PLAYER = { posSd: 8, frameSd: 0.7, noiseSd: 0.7 } as const;

/** Sesje piaskownicy: gracze po m sesji (pozycja i czas klatki mają składnik gracza), czas klatki = podstawa + siła × kształt. */
export function drawSandbox(s: Pick<SandboxSettings, 'shape' | 'strength' | 'n' | 'm'>, rng: Rng): Data {
  const x: number[] = [];
  const y: number[] = [];
  let base = 0;
  let offset = 0;
  for (let i = 0; i < s.n; i++) {
    if (i % s.m === 0) {
      base = rng.float() * TUNNEL_M;
      offset = rng.normal(0, SB_PLAYER.frameSd);
    }
    const pos = s.m === 1 ? base : Math.min(TUNNEL_M - 0.5, Math.max(0.5, base + rng.normal(0, SB_PLAYER.posSd)));
    x.push(pos);
    y.push(SB_BASE_MS + s.strength * shapeAt(s.shape, pos) + offset + rng.normal(0, SB_PLAYER.noiseSd));
  }
  return { x, y };
}

/** Różnica median: środek Tunelu (25–75 m) minus brzegi. */
export function medianDiff(x: ArrayLike<number>, y: ArrayLike<number>): number {
  const c: number[] = [];
  const e: number[] = [];
  for (let i = 0; i < x.length; i++) (x[i] >= 25 && x[i] < 75 ? c : e).push(y[i]);
  return c.length > 0 && e.length > 0 ? median(c) - median(e) : 0;
}

export function measureOf(id: MeasureId, x: ArrayLike<number>, y: ArrayLike<number>, k: number): number {
  switch (id) {
    case 'r':
      return pearson(x, y);
    case 'abs':
      return Math.abs(pearson(x, y));
    case 'rho':
      return pearson(ranks(x), ranks(y));
    case 'tau':
      return kendallTau(x, y);
    case 'eta':
      return eta2Of(x, y, k);
    default:
      return medianDiff(x, y);
  }
}

/** Czy skrajność liczymy w obie strony (|wartość|), czy tylko w górę. */
export const twoSided = (id: MeasureId): boolean => id === 'r' || id === 'rho' || id === 'tau' || id === 'med';

/** Wartość p ze wzoru (null dla różnicy median — tam tylko tasowanie). */
export function formulaP(id: MeasureId, x: ArrayLike<number>, y: ArrayLike<number>, k: number): number | null {
  const n = x.length;
  switch (id) {
    case 'r':
    case 'abs':
      return pFromR(pearson(x, y), n);
    case 'rho':
      return pFromR(pearson(ranks(x), ranks(y)), n);
    case 'tau':
      return pFromTau(kendallTau(x, y), n);
    case 'eta': {
      const used = new Set(Array.from(x, (v) => segmentOf(v, k))).size;
      return used < 2 || n <= used ? 1 : pFromEta(eta2Of(x, y, k), n, used);
    }
    default:
      return null;
  }
}

/** Czy wartość v z tasowania jest co najmniej tak skrajna jak obs. */
export const atLeast = (id: MeasureId, v: number, obs: number): boolean => (twoSided(id) ? Math.abs(v) >= Math.abs(obs) - 1e-12 : v >= obs - 1e-12);
