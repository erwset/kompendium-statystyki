/**
 * Lekcja 8.B9 „Test dla percentyli” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 *
 * Świat: Arena z mieszanką sprzętu (słaby / średni / mocny 25 / 45 / 30%, 25 / 20 / 16 ms, szum sesji 2 ms) z drawSessionFrames;
 * build 1.7 dokłada WEAK_EFFECT ms tylko sesjom na słabym sprzęcie. Po N sesji w grupie, czas klatki z jednym miejscem.
 *
 * Bootstrap percentyla bez sortowania próby: wartości próby bootstrapowej to wartości danych o numerach floor(n · U), gdzie U są
 * jednostajne; ich kolejne największe U liczymy od góry przez odstępy wykładnicze (U_(n) = e^(−E₁/n), U_(n−1) = U_(n) · e^(−E₂/(n−1)), …).
 * To dokładnie ten sam rozkład co „losuj n sesji ze zwracaniem i weź percentyl”, ale kosztuje tyle kroków, ile sesji leży nad percentylem.
 */
import type { Env } from '../../engine/types';
import { median, percentileSorted } from '../../stats/describe';
import { normalSf } from '../../stats/dist';
import { makeResult, step, welchTTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, drawSessionFrames, zoneFrameMs } from '../../world';

export const N = 200;
export const P = 95;
export const LEVEL = 0.95;
export const ALPHA = 0.05;
export const REQ_MS = 27;
export const WEAK_EFFECT = 2.5;
export const SESSION_SD = 2;
export const FRAME_SD = 4;
export const BOOT = 2000;
export const PERM = 2000;
export const STREAM_DATA = 1;
export const STREAM_BOOT = 2;
export const STREAM_TAIL = 7;
export const STREAM_FRAMES = 8;
export const STREAM_WORLDS = 9;
export const BUILDS = ['1.6', '1.7'] as const;
export const DEFAULT_SEED_B9 = 1;
/** Percentyle przedziału bootstrapowego (6.8): 2,5. i 97,5. */
export const P_LOW = ((1 - LEVEL) / 2) * 100;
export const P_HIGH = ((1 + LEVEL) / 2) * 100;

/** Zaokrąglenie „po ludzku” do dwóch miejsc (połówki w górę): najpierw do tysięcznych, żeby 26,615 nie spadło do 26,61. */
export const r2 = (x: number): number => Math.round(Math.round(x * 1000) / 10) / 100;
const round1 = (x: number): number => Math.round(x * 10) / 10;
export const sortAsc = (xs: ArrayLike<number>): Float64Array => Float64Array.from(xs).sort();

/** Miejsce percentyla (od 1) jak w 1.2: 1 + (liczba − 1) × p / 100. */
export const placeOf = (n: number, p: number = P): number => 1 + ((n - 1) * p) / 100;

// ───────────────────────────── dane ─────────────────────────────

export interface Group {
  ms: number[];
  hw: number[];
}

/** n sesji Areny; słaby sprzęt dostaje `weak` ms, wszystkie sesje `all` ms; czas z jednym miejscem po przecinku. */
export function drawGroup(n: number, rng: Rng, weak: number, all = 0): Group {
  const s = drawSessionFrames(n, rng, { decimals: 1 });
  return { ms: Array.from(s.frameMs, (v, i) => round1(v + all + (s.hardware[i] === 0 ? weak : 0))), hw: Array.from(s.hardware) };
}

export interface Data {
  before: number[];
  after: number[];
  hwBefore: number[];
  hwAfter: number[];
  /** Różnice p95 (po − przed) z BOOT losowań bootstrapu dwóch prób. */
  boot: Float64Array;
}

export function lessonData(env: Env): Data {
  const r = env.rng(STREAM_DATA);
  const b = drawGroup(N, r.fork(), 0);
  const a = drawGroup(N, r.fork(), WEAK_EFFECT);
  return { before: b.ms, after: a.ms, hwBefore: b.hw, hwAfter: a.hw, boot: bootDiffs(sortAsc(b.ms), sortAsc(a.ms), P, BOOT, env.rng(STREAM_BOOT)) };
}

// ───────────────────────────── bootstrap percentyla ─────────────────────────────

/**
 * Numery (w posortowanych danych) wartości stojących w próbie bootstrapowej na miejscach lo i lo + 1 (od 0).
 * Działa od góry, więc dla p ≥ 50 (lo ≥ (n − 1) / 2).
 */
export function bootIndexPair(n: number, lo: number, rng: Rng): [number, number] {
  const hi = Math.min(lo + 1, n - 1);
  let s = 0;
  let i1 = n - 1;
  let i2 = n - 1;
  for (let k = n; k > lo; k--) {
    s += -Math.log(1 - rng.float()) / k;
    const idx = Math.min(n - 1, Math.floor(n * Math.exp(-s)));
    if (k - 1 === hi) i2 = idx;
    if (k - 1 === lo) i1 = idx;
  }
  return [i1, i2];
}

/** Percentyl p jednej próby bootstrapowej z posortowanych danych. */
export function bootPct(sorted: ArrayLike<number>, p: number, rng: Rng): number {
  const pos = ((sorted.length - 1) * p) / 100;
  const lo = Math.floor(pos);
  const f = pos - lo;
  const [i1, i2] = bootIndexPair(sorted.length, lo, rng);
  return f === 0 ? sorted[i1] : sorted[i1] + (sorted[i2] - sorted[i1]) * f;
}

/** Bootstrap dwóch prób: B razy percentyl po − percentyl przed, każda grupa losowana osobno ze zwracaniem. */
export function bootDiffs(sortedBefore: ArrayLike<number>, sortedAfter: ArrayLike<number>, p: number, B: number, rng: Rng): Float64Array {
  const out = new Float64Array(B);
  for (let r = 0; r < B; r++) {
    const a = bootPct(sortedBefore, p, rng);
    out[r] = bootPct(sortedAfter, p, rng) - a;
  }
  return out;
}

/** Przedział percentylowy (6.8): 2,5. i 97,5. percentyl wyników losowań. */
export function pctInterval(dist: ArrayLike<number>): { lower: number; upper: number } {
  const s = sortAsc(dist);
  return { lower: percentileSorted(s, P_LOW), upper: percentileSorted(s, P_HIGH) };
}

/** Miara tasowania: percentyl b − percentyl a (tablice robocze sortowane w miejscu). */
export const pctDiff = (p: number) => (a: Float64Array, b: Float64Array): number => percentileSorted(b.sort(), p) - percentileSorted(a.sort(), p);

const sdOf = (xs: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return Math.sqrt(ss / (xs.length - 1));
};
const meanOf = (xs: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  return m / xs.length;
};

// ───────────────────────────── wynik karty ─────────────────────────────

/** Wynik karty: różnica p95 z pokazanych (zaokrąglonych) percentyli i przedział bootstrapowy; p daje tasowanie w kroku symulacji. */
export function cardTest(d: Data): TestResult {
  const sb = sortAsc(d.before);
  const sa = sortAsc(d.after);
  const pB = percentileSorted(sb, P);
  const pA = percentileSorted(sa, P);
  const diff = r2(r2(pA) - r2(pB));
  const iv = pctInterval(d.boot);
  const w = welchTTest(d.before, d.after);
  return makeResult({
    test: 'percentile-diff',
    name: 'test dla percentyli',
    statistic: diff,
    statisticName: 'różnica p95',
    pValue: NaN,
    estimate: diff,
    ci: { lower: iv.lower, upper: iv.upper, level: LEVEL },
    method: 'bootstrap',
    steps: [
      step('p95Before', 'p95 przed', pB),
      step('p95After', 'p95 po', pA),
      step('difference', 'różnica p95', diff, 'p95 po − p95 przed'),
      step('standardError', 'odchylenie różnic z losowań', sdOf(d.boot)),
      step('lower', 'dolny koniec', iv.lower, `${P_LOW}. percentyl różnic`),
      step('upper', 'górny koniec', iv.upper, `${P_HIGH}. percentyl różnic`),
      step('medianBefore', 'mediana przed', median(d.before)),
      step('medianAfter', 'mediana po', median(d.after)),
      step('meanBefore', 'średnia przed', meanOf(d.before)),
      step('meanAfter', 'średnia po', meanOf(d.after)),
      step('welchP', 'p Welcha (średnie)', w.pValue),
    ],
  });
}

// ───────────────────────────── prawda świata (bez losowania) ─────────────────────────────

const classMs = [0, 1, 2].map((k) => zoneFrameMs('arena', k as 0 | 1 | 2));

/** Odsetek sesji z czasem klatki ≤ x w mieszance (słaby sprzęt + weak, wszyscy + all). */
export function truthCdf(x: number, weak: number, all = 0): number {
  let c = 0;
  for (let k = 0; k < 3; k++) c += HARDWARE_SHARES[k] * (1 - normalSf(x, classMs[k] + all + (k === 0 ? weak : 0), SESSION_SD));
  return c;
}

export function truthQuantile(q: number, weak: number, all = 0): number {
  let lo = 0;
  let hi = 80;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (truthCdf(m, weak, all) < q) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

export const truthMean = (weak: number, all = 0): number => classMs.reduce((a, ms, k) => a + HARDWARE_SHARES[k] * (ms + all + (k === 0 ? weak : 0)), 0);

const truthOf = (weak: number) => ({ median: truthQuantile(0.5, weak), mean: truthMean(weak), p95: truthQuantile(P / 100, weak), above: 1 - truthCdf(REQ_MS, weak) });
export const TRUTH = { before: truthOf(0), after: truthOf(WEAK_EFFECT) };

// ───────────────────────────── światy bez efektu: p95 i p99 przy małych próbach ─────────────────────────────

export const TAIL_N = [30, 60, 100, 150, 200];
export const TAIL_P = [95, 99] as const;
export const TAIL_WORLDS = 1000;
export const TAIL_BOOT = 400;
export const TAIL_THRESHOLD = 0.08;
/** Co ile światów losujemy nową tablicę numerów miejsc (mniejsza zależność między światami). */
const TABLE_EVERY = 100;

export interface TailRates {
  /** Odsetek przedziałów bootstrapowych bez zera dla każdej liczebności z TAIL_N (p95, p99). */
  p95: number[];
  p99: number[];
}

/**
 * Światy bez efektu: w każdym po 200 sesji Areny w obu grupach (bez buildu), dla każdej liczebności z TAIL_N bierzemy pierwsze n
 * i liczymy przedział bootstrapowy (TAIL_BOOT losowań) różnicy p95 i p99; alarm = zero poza przedziałem.
 * Numery wylosowanych miejsc zależą tylko od n, więc tablicę numerów losujemy raz na TABLE_EVERY światów i używamy jej
 * w każdym z nich (każdy świat ma dokładnie rozkład zwykłego bootstrapu; światy różnią się danymi).
 */
export function tailRates(rng: Rng, worlds = TAIL_WORLDS): TailRates {
  const maxN = Math.max(...TAIL_N);
  let tables = TAIL_P.map((p) => TAIL_N.map((n) => indexTable(n, p, TAIL_BOOT, rng)));
  const alarms = TAIL_P.map(() => TAIL_N.map(() => 0));
  const diffs = new Float64Array(TAIL_BOOT);
  for (let w = 0; w < worlds; w++) {
    if (w > 0 && w % TABLE_EVERY === 0) tables = TAIL_P.map((p) => TAIL_N.map((n) => indexTable(n, p, TAIL_BOOT, rng)));
    const a = drawSessionFrames(maxN, rng, { decimals: 1 }).frameMs;
    const b = drawSessionFrames(maxN, rng, { decimals: 1 }).frameMs;
    TAIL_N.forEach((n, j) => {
      const sa = a.slice(0, n).sort();
      const sb = b.slice(0, n).sort();
      TAIL_P.forEach((_, k) => {
        const t = tables[k][j];
        for (let r = 0; r < TAIL_BOOT; r++) diffs[r] = t.value(sb, r, 1) - t.value(sa, r, 0);
        if (excludesZero(diffs)) alarms[k][j]++;
      });
    });
  }
  return { p95: alarms[0].map((c) => c / worlds), p99: alarms[1].map((c) => c / worlds) };
}

/** Tablica B par numerów miejsc dla dwóch grup (0 i 1) o liczebności n i percentylu p. */
export function indexTable(n: number, p: number, B: number, rng: Rng): { value(sorted: ArrayLike<number>, r: number, g: 0 | 1): number } {
  const pos = ((n - 1) * p) / 100;
  const lo = Math.floor(pos);
  const f = pos - lo;
  const idx = new Int32Array(4 * B);
  for (let r = 0; r < B; r++) {
    for (let g = 0; g < 2; g++) {
      const [i1, i2] = bootIndexPair(n, lo, rng);
      idx[4 * r + 2 * g] = i1;
      idx[4 * r + 2 * g + 1] = i2;
    }
  }
  return {
    value: (s, r, g) => {
      const x1 = s[idx[4 * r + 2 * g]];
      return f === 0 ? x1 : x1 + (s[idx[4 * r + 2 * g + 1]] - x1) * f;
    },
  };
}

/**
 * Czy przedział percentylowy z tych różnic wyklucza zero — bez sortowania: wystarczy policzyć różnice po obu stronach zera
 * (a przy granicy wziąć dwie sąsiednie wartości), bo koniec przedziału stoi na znanym miejscu szeregu. Wynik = pctInterval.
 */
export function excludesZero(diffs: ArrayLike<number>): boolean {
  const B = diffs.length;
  let nonPos = 0;
  let neg = 0;
  let maxNonPos = -Infinity;
  let minPos = Infinity;
  let maxNeg = -Infinity;
  let minNonNeg = Infinity;
  for (let i = 0; i < B; i++) {
    const v = diffs[i];
    if (v <= 0) {
      nonPos++;
      if (v > maxNonPos) maxNonPos = v;
    } else if (v < minPos) minPos = v;
    if (v < 0) {
      neg++;
      if (v > maxNeg) maxNeg = v;
    } else if (v < minNonNeg) minNonNeg = v;
  }
  const end = (p: number): [number, number] => {
    const pos = ((B - 1) * p) / 100;
    return [Math.floor(pos), pos - Math.floor(pos)];
  };
  const [k, f] = end(P_LOW);
  // dolny koniec > 0: wartość na miejscu k dodatnia, albo na granicy (k-ta ≤ 0 < (k+1)-sza) interpolacja dodatnia
  if (nonPos <= k) return true;
  if (nonPos === k + 1 && f > 0 && maxNonPos + (minPos - maxNonPos) * f > 0) return true;
  const [K, F] = end(P_HIGH);
  // górny koniec < 0: wartość na miejscu K + 1 ujemna, albo na granicy interpolacja ujemna
  if (neg >= K + 2) return true;
  if (neg === K + 1 && (F === 0 ? maxNeg < 0 : maxNeg + (minNonNeg - maxNeg) * F < 0)) return true;
  return false;
}

// ───────────────────────────── klatki zamiast sesji (pułapka 2, piaskownica) ─────────────────────────────

export const CL_SESSIONS = 20;
export const CL_FRAMES = 50;
export const CL_WORLDS = 300;
export const CL_BOOT = 400;

/** Klatki grupy: wartości posortowane rosnąco i numer sesji każdej z nich. */
export interface FramePool {
  sorted: Float64Array;
  session: Int32Array;
  sessions: number;
}

/** Klatki sesji: poziom sesji + szum klatki (FRAME_SD). Przy jednej klatce na sesję klatka = poziom sesji. */
export function framePool(levels: ArrayLike<number>, frames: number, rng: Rng): FramePool {
  const m = levels.length * frames;
  const vals = new Float64Array(m);
  for (let s = 0; s < levels.length; s++) for (let j = 0; j < frames; j++) vals[s * frames + j] = frames === 1 ? levels[s] : levels[s] + rng.normal(0, FRAME_SD);
  // sortowanie numerów po wartościach bez porównywarki: klucz = wartość w milionowych częściach ms (z zapasem na ujemne) × M + numer
  let M = 1;
  while (M < m) M *= 2;
  const keys = new Float64Array(m);
  for (let i = 0; i < m; i++) keys[i] = Math.round((vals[i] + 1000) * 1e6) * M + i;
  keys.sort();
  const sorted = new Float64Array(m);
  const session = new Int32Array(m);
  for (let j = 0; j < m; j++) {
    const i = keys[j] % M;
    sorted[j] = vals[i];
    session[j] = Math.floor(i / frames);
  }
  return { sorted, session, sessions: levels.length };
}

/**
 * Percentyl p próby bootstrapowej, w której losujemy SESJE (każda wnosi wszystkie swoje klatki): `counts[s]` — ile razy
 * wylosowano sesję s. Idziemy od największej klatki w dół, licząc klatki z wagami, aż dojdziemy do potrzebnych miejsc.
 */
export function weightedPct(pool: FramePool, counts: ArrayLike<number>, p: number): number {
  const m = pool.sorted.length;
  const pos = ((m - 1) * p) / 100;
  const lo = Math.floor(pos);
  const f = pos - lo;
  const jHi = m - 1 - Math.min(lo + 1, m - 1);
  const jLo = m - 1 - lo;
  let cum = 0;
  let vHi = NaN;
  for (let i = m - 1; i >= 0; i--) {
    cum += counts[pool.session[i]];
    if (Number.isNaN(vHi) && cum > jHi) vHi = pool.sorted[i];
    if (cum > jLo) {
      const vLo = pool.sorted[i];
      return f === 0 ? vLo : vLo + (vHi - vLo) * f;
    }
  }
  return pool.sorted[0];
}

/** Liczby wylosowań każdej z `n` sesji w jednej próbie bootstrapowej. */
export function drawCounts(n: number, rng: Rng, out: Uint16Array = new Uint16Array(n)): Uint16Array {
  out.fill(0);
  for (let i = 0; i < n; i++) out[rng.int(0, n - 1)]++;
  return out;
}

export interface ClusterRates {
  frames: number;
  sessions: number;
}

/**
 * Światy bez efektu: 20 + 20 sesji Areny × 50 klatek, p95 wszystkich klatek; przedział bootstrapowy (CL_BOOT losowań)
 * raz z losowania klatek, raz z losowania sesji. Wynik: odsetek światów, w których przedział wyklucza zero.
 * Numery miejsc (klatki) i liczby wylosowań sesji losujemy raz na TABLE_EVERY światów, jak w tailRates.
 */
export function clusterRates(rng: Rng, worlds = CL_WORLDS): ClusterRates {
  const m = CL_SESSIONS * CL_FRAMES;
  let table = indexTable(m, P, CL_BOOT, rng);
  let counts: Uint16Array[] = Array.from({ length: 2 * CL_BOOT }, () => drawCounts(CL_SESSIONS, rng));
  const diffs = new Float64Array(CL_BOOT);
  let byFrames = 0;
  let bySessions = 0;
  for (let w = 0; w < worlds; w++) {
    if (w > 0 && w % TABLE_EVERY === 0) {
      table = indexTable(m, P, CL_BOOT, rng);
      counts = Array.from({ length: 2 * CL_BOOT }, () => drawCounts(CL_SESSIONS, rng));
    }
    const a = framePool(drawSessionFrames(CL_SESSIONS, rng, { decimals: null }).frameMs, CL_FRAMES, rng);
    const b = framePool(drawSessionFrames(CL_SESSIONS, rng, { decimals: null }).frameMs, CL_FRAMES, rng);
    for (let r = 0; r < CL_BOOT; r++) diffs[r] = table.value(b.sorted, r, 1) - table.value(a.sorted, r, 0);
    if (excludesZero(diffs)) byFrames++;
    for (let r = 0; r < CL_BOOT; r++) diffs[r] = weightedPct(b, counts[2 * r + 1], P) - weightedPct(a, counts[2 * r], P);
    if (excludesZero(diffs)) bySessions++;
  }
  return { frames: byFrames / worlds, sessions: bySessions / worlds };
}

// ───────────────────────────── pamięć podręczna światów (na ziarno) ─────────────────────────────

const tailMemo = new Map<number, TailRates>();
/** tailRates dla ziarna (pułapka 1 i zadanie 3 — te same światy). */
export function tailRatesFor(env: Env): TailRates {
  let r = tailMemo.get(env.seed);
  if (!r) {
    r = tailRates(env.rng(STREAM_TAIL));
    tailMemo.set(env.seed, r);
  }
  return r;
}

const clusterMemo = new Map<number, ClusterRates>();
export function clusterRatesFor(env: Env): ClusterRates {
  let r = clusterMemo.get(env.seed);
  if (!r) {
    r = clusterRates(env.rng(STREAM_FRAMES + 10));
    clusterMemo.set(env.seed, r);
  }
  return r;
}
