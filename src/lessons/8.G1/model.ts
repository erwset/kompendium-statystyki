/**
 * Lekcja 8.G1 „Test serii (Walda–Wolfowitza)” — stałe i czyste obliczenia (bez tekstów).
 *   ciąg 40 wejść do Tunelu (stały), rozkład liczby serii przy losowej kolejności (dokładny, z liczby ułożeń),
 *   średnia i rozrzut liczby serii, dwustanowy ciąg wejść z „lepkością”, naprzemiennością i zmianą szansy wieczorem.
 * Rozkład liczby serii liczony lokalnie: `runsProbability` w htest-assoc.ts nie jest eksportowane (życzenie w raporcie).
 */
import { makeEnv } from '../../engine/env';
import { normalSf } from '../../stats/dist';
import { runsTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { logChoose } from '../../stats/special';
import { drawSessionFrames } from '../../world';

/** Długości serii gładkich i serii przycięć (na przemian, zaczyna seria gładka). */
export const SMOOTH_RUNS = [5, 3, 4, 2, 4, 3, 3] as const;
export const CLIP_RUNS = [3, 2, 4, 2, 3, 2] as const;
/** Zwykła szansa przycięcia w Tunelu (to, co sprawdziłby test zgodności). */
export const P_USUAL = 0.4;
export const ALPHA = 0.05;
export const RESAMPLES = 10_000;

export const STREAM_SANDBOX = 3;
export const STREAM_SANDBOX_WORLDS = 4;
export const STREAM_TRAP1 = 5;
export const STREAM_TRAP2 = 6;
export const STREAM_TASK3 = 7;
/** Czasy klatki w kroku „liczby”: stałe (ten sam ciąg przy każdym ziarnie). */
const FRAMES_SEED = 81;
const STREAM_FRAMES = 2;

function buildSeq(): number[] {
  const out: number[] = [];
  SMOOTH_RUNS.forEach((len, i) => {
    for (let k = 0; k < len; k++) out.push(0);
    if (i < CLIP_RUNS.length) for (let k = 0; k < CLIP_RUNS[i]; k++) out.push(1);
  });
  return out;
}

/** 1 = przycięcie, 0 = gładko, w kolejności wejść. */
export const SEQ: readonly number[] = buildSeq();
export const N = SEQ.length;
export const N_CLIP = SEQ.reduce((a, b) => a + b, 0);
export const N_SMOOTH = N - N_CLIP;
export const seqText = (xs: readonly number[]): string => xs.map((v) => (v === 1 ? 'P' : '·')).join('');

export interface Data {
  seq: number[];
  /** Czas klatki w tych samych wejściach (ms), do kroku „liczby”. */
  frames: number[];
}

const FRAMES: number[] = Array.from(drawSessionFrames(N, makeEnv(FRAMES_SEED, {}).rng(STREAM_FRAMES), { zone: 'tunel', decimals: 1 }).frameMs);

export const lessonData = (): Data => ({ seq: [...SEQ], frames: [...FRAMES] });
export const runs01 = (xs: ArrayLike<number>): TestResult => runsTest(xs, { threshold: 0.5, method: 'exact' });

// ───────────────────────────── serie ─────────────────────────────

export interface Run {
  start: number;
  len: number;
  value: number;
}

/** Serie w ciągu znaków (dowolne wartości porównywane ===). */
export function runsOf(xs: ArrayLike<number>): Run[] {
  const out: Run[] = [];
  for (let i = 0; i < xs.length; i++) {
    if (i > 0 && xs[i] === xs[i - 1]) out[out.length - 1].len++;
    else out.push({ start: i, len: 1, value: xs[i] });
  }
  return out;
}

export function countRuns(xs: ArrayLike<number>): number {
  if (xs.length === 0) return 0;
  let r = 1;
  for (let i = 1; i < xs.length; i++) if (xs[i] !== xs[i - 1]) r++;
  return r;
}

/** Najdłuższa seria wartości `value`. */
export function longestRun(xs: ArrayLike<number>, value = 1): number {
  let best = 0;
  let cur = 0;
  for (let i = 0; i < xs.length; i++) {
    cur = xs[i] === value ? cur + 1 : 0;
    if (cur > best) best = cur;
  }
  return best;
}

/** Średnia, wariancja i rozrzut liczby serii przy losowej kolejności a + b elementów. */
export function runMoments(a: number, b: number): { mean: number; variance: number; sd: number } {
  const n = a + b;
  const mean = (2 * a * b) / n + 1;
  const variance = (2 * a * b * (2 * a * b - n)) / (n * n * (n - 1));
  return { mean, variance, sd: Math.sqrt(variance) };
}

/** Szansa dokładnie r serii przy a i b elementach ułożonych losowo (liczba ułożeń z r seriami / wszystkie ułożenia). */
export function runsProb(r: number, a: number, b: number): number {
  if (a <= 0 || b <= 0 || r < 2) return 0;
  const logTotal = logChoose(a + b, a);
  const c = (n: number, k: number): number => (k < 0 || k > n ? -Infinity : logChoose(n, k));
  if (r % 2 === 0) {
    const k = r / 2;
    return 2 * Math.exp(c(a - 1, k - 1) + c(b - 1, k - 1) - logTotal);
  }
  const k = (r - 1) / 2;
  return Math.exp(c(a - 1, k - 1) + c(b - 1, k) - logTotal) + Math.exp(c(a - 1, k) + c(b - 1, k - 1) - logTotal);
}

const pmfMemo = new Map<string, Float64Array>();
/** Tablica szans: indeks r = liczba serii (0…a + b). */
export function runsPmf(a: number, b: number): Float64Array {
  const key = `${a},${b}`;
  let p = pmfMemo.get(key);
  if (!p) {
    p = new Float64Array(a + b + 1);
    for (let r = 2; r <= a + b; r++) p[r] = runsProb(r, a, b);
    pmfMemo.set(key, p);
  }
  return p;
}

export interface ExactRuns {
  lower: number;
  upper: number;
  two: number;
}

/** Dokładne ogony: P(≤ R), P(≥ R), dwustronnie 2 × mniejszy ogon. */
export function exactRuns(R: number, a: number, b: number): ExactRuns {
  if (a <= 0 || b <= 0) return { lower: 1, upper: 1, two: 1 };
  const p = runsPmf(a, b);
  let lower = 0;
  let upper = 0;
  for (let r = 2; r < p.length; r++) {
    if (r <= R) lower += p[r];
    if (r >= R) upper += p[r];
  }
  return { lower, upper, two: Math.min(1, 2 * Math.min(lower, upper)) };
}

/** Szansa co najmniej r serii. */
export function upperTail(r: number, a: number, b: number): number {
  const p = runsPmf(a, b);
  let s = 0;
  for (let k = Math.max(0, Math.ceil(r)); k < p.length; k++) s += p[k];
  return s;
}

/** Granice środkowych `level` liczby serii: najmniejsze r z P(≤ r) ≥ (1 − level)/2 i z P(≤ r) ≥ (1 + level)/2. */
export function runsRange(a: number, b: number, level = 0.95): [number, number] {
  const p = runsPmf(a, b);
  let cdf = 0;
  let lo = NaN;
  let hi = NaN;
  for (let r = 0; r < p.length; r++) {
    cdf += p[r];
    if (Number.isNaN(lo) && cdf >= (1 - level) / 2 - 1e-12) lo = r;
    if (Number.isNaN(hi) && cdf >= (1 + level) / 2 - 1e-12) hi = r;
  }
  return [lo, hi];
}

/** z i dwustronne p z dzwonu. */
export function bellRuns(R: number, a: number, b: number): { z: number; p: number } {
  const { mean, sd } = runMoments(a, b);
  const z = (R - mean) / sd;
  return { z, p: Math.min(1, 2 * normalSf(Math.abs(z))) };
}

/**
 * Dokładny rozkład najdłuższej serii jedynek przy losowej kolejności a jedynek i b zer:
 * jedynki rozkładamy w b + 1 szczelin między zerami; P(najdłuższa ≤ k) = liczba rozkładów z każdą szczeliną ≤ k / C(a + b, a).
 * Wynik: indeks k = szansa, że najdłuższa seria ma dokładnie k.
 */
export function longestRunDist(a: number, b: number): number[] {
  const total = Math.exp(logChoose(a + b, a));
  const atMost = (k: number): number => {
    let ways = new Float64Array(a + 1);
    ways[0] = 1;
    for (let g = 0; g < b + 1; g++) {
      const next = new Float64Array(a + 1);
      for (let s = 0; s <= a; s++) if (ways[s] > 0) for (let x = 0; x <= k && s + x <= a; x++) next[s + x] += ways[s];
      ways = next;
    }
    return ways[a] / total;
  };
  const out: number[] = [];
  let prev = 0;
  for (let k = 0; k <= a; k++) {
    const c = atMost(k);
    out.push(c - prev);
    prev = c;
  }
  return out;
}

// ───────────────────────────── tasowanie (odpowiednik symulacyjny) ─────────────────────────────

const shuffleBuf: number[] = [];
/** Jedno tasowanie kolejności (Fisher–Yates) i liczba serii. */
export function shuffledRuns(seq: readonly number[], rng: Rng): number {
  const n = seq.length;
  shuffleBuf.length = n;
  for (let i = 0; i < n; i++) shuffleBuf[i] = seq[i];
  for (let i = n - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const t = shuffleBuf[i];
    shuffleBuf[i] = shuffleBuf[j];
    shuffleBuf[j] = t;
  }
  return countRuns(shuffleBuf);
}

/** Jedno tasowanie (nowa tablica) — do obrazków. */
export function shuffled(seq: readonly number[], rng: Rng): number[] {
  const out = [...seq];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const t = out[i];
    out[i] = out[j];
    out[j] = t;
  }
  return out;
}

// ───────────────────────────── świat wejść ─────────────────────────────

export interface EntryWorld {
  n: number;
  /** Szansa przycięcia (średnio). */
  p: number;
  /** Szansa przycięcia zaraz po przycięciu (równa p = niezależne). */
  sticky: number;
  /** Dwa serwery na zmianę: na jednym szansa podwojona (do 100%), na drugim reszta. */
  alternate: boolean;
  /** Zmiana wieczorem: pierwsza połowa wejść p − d, druga p + d. */
  d: number;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Szansa przycięcia wejścia i bez zależności od poprzedniego (pora i serwer). */
export function baseChance(w: EntryWorld, i: number): number {
  const q = clamp01(w.p + (i < w.n / 2 ? -w.d : w.d));
  if (!w.alternate) return q;
  const hi = Math.min(1, 2 * q);
  return i % 2 === 0 ? hi : clamp01(2 * q - hi);
}

/**
 * Ciąg wejść (1 = przycięcie). Lepkość: po przycięciu szansa `sticky`, po gładkim p × (1 − sticky) / (1 − p),
 * tak że średnio przycięć jest p; pora i serwer mnożą tę szansę przez (szansa wejścia) / p.
 */
export function drawEntries(w: EntryWorld, rng: Rng): number[] {
  const out = new Array<number>(w.n);
  const after1 = w.sticky;
  const after0 = w.p >= 1 ? 1 : (w.p * (1 - w.sticky)) / (1 - w.p);
  for (let i = 0; i < w.n; i++) {
    const q = baseChance(w, i);
    const chain = i === 0 ? w.p : out[i - 1] === 1 ? after1 : after0;
    const chance = w.p > 0 ? clamp01((chain * q) / w.p) : 0;
    out[i] = rng.float() < chance ? 1 : 0;
  }
  return out;
}

/** Dokładna dwustronna wartość p testu serii dla ciągu 0/1 (1, gdy jest tylko jeden rodzaj). */
export function exactP01(xs: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0; i < xs.length; i++) a += xs[i];
  const b = xs.length - a;
  if (a === 0 || b === 0) return 1;
  return exactRuns(countRuns(xs), a, b).two;
}

/** Dwustronna wartość p z dzwonu dla ciągu 0/1. */
export function bellP01(xs: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0; i < xs.length; i++) a += xs[i];
  const b = xs.length - a;
  if (a === 0 || b === 0 || xs.length < 3) return 1;
  return bellRuns(countRuns(xs), a, b).p;
}

// ───────────────────────────── liczby: podział na medianę ─────────────────────────────

export interface MedianSplit {
  median: number;
  /** 1 = powyżej, 0 = poniżej, −1 = równe medianie (odpada). */
  signs: number[];
  kept: number[];
  above: number;
  below: number;
  ties: number;
}

export function medianSplit(xs: readonly number[]): MedianSplit {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length % 2 === 1 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  const signs = xs.map((v) => (v > m ? 1 : v < m ? 0 : -1));
  const kept = signs.filter((v) => v >= 0);
  const above = kept.filter((v) => v === 1).length;
  return { median: m, signs, kept, above, below: kept.length - above, ties: xs.length - kept.length };
}

// ───────────────────────────── zadanie 3 i pułapka 2: światy ─────────────────────────────

export const TASK3_N = 120;
export const TASK3_WORLDS = 2000;
export const TASK3_D = [0, 10, 15, 20, 25];
export const TASK3_THRESHOLD = 0.3;

/** Odsetek alarmów (dzwon, p < 5%) przy każdym d, na wspólnych liczbach losowych. */
export function task3Rates(rng: Rng, worlds = TASK3_WORLDS): number[] {
  const alarms = TASK3_D.map(() => 0);
  const u = new Float64Array(TASK3_N);
  const x = new Array<number>(TASK3_N);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < TASK3_N; i++) u[i] = rng.float();
    TASK3_D.forEach((d, k) => {
      for (let i = 0; i < TASK3_N; i++) x[i] = u[i] < P_USUAL + (i < TASK3_N / 2 ? -d : d) / 100 ? 1 : 0;
      if (bellP01(x) < ALPHA) alarms[k]++;
    });
  }
  return alarms.map((a) => a / worlds);
}

export const TRAP2_STICKY = [0.4, 0.5, 0.6, 0.7];
export const TRAP2_WORLDS = 1000;
