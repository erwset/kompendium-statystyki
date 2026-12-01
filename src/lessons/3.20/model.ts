/**
 * Lekcja 3.20 „Przekształcenia” — model i czyste obliczenia (bez tekstów i bez sceny).
 *
 * Świat: czas ładowania sceny na sprzęcie średnim (DEFAULT_TELEMETRY): przed buildem 1.5 log-normalny
 * z medianą 5 s i σ = 0,4; po buildzie (model lekcji) mediana 4,75 s i σ = 0,7. Dane to z-wyniki (standardowe
 * normalne) zapisane w stanie — wartości powstają ze wzoru mediana × e^(σ × z), więc suwak σ płynnie
 * „rozciąga" te same sesje. Liczby „ze wzoru” (model) i „z danych” (w tym losowaniu) rozdzielone w całej lekcji.
 */
import type { Env } from '../../engine/types';
import { DEFAULT_TELEMETRY, HW_MID } from '../../world';
import { mean, median, percentile, ranks, sd, sortedCopy } from '../../stats/describe';
import { normalQuantile, poissonPmf, samplePoisson } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';

// ───────────────────────────── stałe ─────────────────────────────

export const DEFAULT_SEED_X = 7;
/** Liczba sesji w każdej grupie (przed / po). */
export const N = 1000;
export const MED_BEFORE = DEFAULT_TELEMETRY.loadMedianSec[HW_MID];
export const SIG_BEFORE = DEFAULT_TELEMETRY.loadSigma;
export const MED_AFTER = 4.75;
export const SIG_AFTER = 0.7;
export const SIG_SLIDER = { min: 0.2, max: 1.2, step: 0.05 };
export const SB_SLIDER = { min: 0.1, max: 1.2, step: 0.05 };
export const MED_SLIDER = { min: 1, max: 20, step: 0.25 };
export const N_VALUES = [100, 200, 500, 1000, 2000, 5000, 10000];
export const HANG_SLIDER = { min: 0, max: 0.2, step: 0.01 };
export const HANG_LEN_SLIDER = { min: 0, max: 60, step: 5 };
/** Ile klocków na grupę rysujemy najwyżej (reszta danych liczy się w odczytach, nie w obrazie). */
export const SHOW_MAX = 1000;
export const Z95 = normalQuantile(0.95);

/** Zliczenia przycięć na sesję w trzech strefach (Poisson) i liczba sesji w strefie. */
export const COUNT_MEANS = [4, 16, 64] as const;
export const N_COUNTS = 2000;
/** Strefa ze średnią 64 (zadanie 3). */
export const BIG_MEAN = COUNT_MEANS[2];

/** Pułapka 1 (czas przestoju z zerami). */
export const STALL = {
  before: { zero: 0.5, med: 0.5, sigma: 1 },
  after: { zero: 0.3, med: 0.15, sigma: 1 },
} as const;
export const N_STALL = 20000;

/** Pułapka 2 (zawieszenia): po buildzie mediana 4 s, σ 0,4, część ładowań zawiesza się. */
export const HANG = { med: 4, sigma: 0.4, share: 0.1, len: 30 } as const;

/** Zadanie 1: średnie logarytmów przed i po. */
export const TASK_LN = { before: 1.609, after: 1.386 } as const;

export const STREAM_BEFORE = 1;
export const STREAM_AFTER = 2;
export const STREAM_HANG = 3;
export const STREAM_COUNTS = 4;
export const STREAM_STALL = 5;

export const STEP_ORDER = ['maszyna', 'regula', 'log', 'pierwiastek', 'rangi', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── liczby ze wzorów (model) ─────────────────────────────

/** średnia = mediana × e^(σ² / 2) */
export const modelMean = (med: number, sig: number): number => med * Math.exp((sig * sig) / 2);
/** p95 = mediana × e^(wynik z dla 95% × σ) */
export const modelP95 = (med: number, sig: number): number => med * Math.exp(Z95 * sig);
/** Szansa, że losowe „po” jest krótsze od losowego „przed” (obie log-normalne). */
export const modelChance = (medB: number, sigB: number, medA: number, sigA: number): number =>
  normalCdf(Math.log(medB / medA) / Math.hypot(sigB, sigA));
/** Zmiana względna: po / przed − 1. */
export const change = (before: number, after: number): number => after / before - 1;

export interface Model {
  mean: [number, number];
  median: [number, number];
  p95: [number, number];
  chance: number;
}
export function modelOf(medB: number, sigB: number, medA: number, sigA: number): Model {
  return {
    mean: [modelMean(medB, sigB), modelMean(medA, sigA)],
    median: [medB, medA],
    p95: [modelP95(medB, sigB), modelP95(medA, sigA)],
    chance: modelChance(medB, sigB, medA, sigA),
  };
}
/** Model domyślny (przed 5 s / 0,4, po 4,75 s / σ po). */
export const modelDefault = (sigA: number = SIG_AFTER): Model => modelOf(MED_BEFORE, SIG_BEFORE, MED_AFTER, sigA);

// ───────────────────────────── losowanie ─────────────────────────────

export interface Zs {
  zB: Float64Array;
  zA: Float64Array;
  /** Jednostajne 0…1 do wyboru ładowań, które się zawieszają (pułapka 2, piaskownica). */
  uA: Float64Array;
}

export function drawZs(env: Env, n: number = N): Zs {
  const rb = env.rng(STREAM_BEFORE);
  const ra = env.rng(STREAM_AFTER);
  const ru = env.rng(STREAM_HANG);
  const zB = new Float64Array(n);
  const zA = new Float64Array(n);
  const uA = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    zB[i] = rb.normal(0, 1);
    zA[i] = ra.normal(0, 1);
    uA[i] = ru.float();
  }
  return { zB, zA, uA };
}

/** Czasy ładowania [s]: mediana × e^(σ × z); opcjonalnie + długość zawieszenia dla części sesji. */
export function loadsOf(z: ArrayLike<number>, med: number, sig: number, hang?: { u: ArrayLike<number>; share: number; len: number }): Float64Array {
  const out = new Float64Array(z.length);
  for (let i = 0; i < z.length; i++) {
    out[i] = med * Math.exp(sig * z[i]) + (hang && hang.u[i] < hang.share ? hang.len : 0);
  }
  return out;
}

/** Zliczenia przycięć na sesję: trzy strefy, niezależne strumienie (fork). */
export function drawCounts(env: Env, n: number = N_COUNTS, means: readonly number[] = COUNT_MEANS): Float64Array[] {
  const root = env.rng(STREAM_COUNTS);
  return means.map((m) => {
    const r = root.fork();
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = samplePoisson(r, m);
    return out;
  });
}

/** Czasy przestoju [s] z zerami: część sesji bez przestoju, reszta log-normalna (pułapka 1). */
export function drawStalls(env: Env, spec: { zero: number; med: number; sigma: number }, stream: number, n: number = N_STALL): Float64Array {
  const r = env.rng(stream);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const u = r.float();
    const z = r.normal(0, 1);
    out[i] = u < spec.zero ? 0 : spec.med * Math.exp(spec.sigma * z);
  }
  return out;
}

/** Co k-ta wartość tak, żeby zostało najwyżej `max` (do rysowania). Dla krótszych — te same wartości. */
export function shown(xs: Float64Array, max: number = SHOW_MAX): Float64Array {
  if (xs.length <= max) return xs;
  const out = new Float64Array(max);
  const step = xs.length / max;
  for (let i = 0; i < max; i++) out[i] = xs[Math.floor(i * step)];
  return out;
}

// ───────────────────────────── przekształcenia ─────────────────────────────

export type Mode = 'sek' | 'log' | 'pierw' | 'log1p' | 'rangi';
export type Unit = 's' | 'ms';
export const MODE_NAME: Record<Mode, string> = { sek: 'sekundy (bez przekształcenia)', log: 'logarytm', pierw: 'pierwiastek', log1p: 'log(x + 1)', rangi: 'rangi' };
export const unitFactor = (unit: Unit): number => (unit === 'ms' ? 1000 : 1);

/** Przekształcenie jednej wartości [s]. Rangi tu nie mają sensu (zależą od całego zbioru). */
export function g(mode: Mode, x: number, unit: Unit = 's'): number {
  if (mode === 'log') return Math.log(x);
  if (mode === 'pierw') return Math.sqrt(x);
  if (mode === 'log1p') return Math.log1p(x * unitFactor(unit));
  return x;
}
/** Odwrócenie przekształcenia: z powrotem do sekund. */
export function ginv(mode: Mode, y: number, unit: Unit = 's'): number {
  if (mode === 'log') return Math.exp(y);
  if (mode === 'pierw') return y * y;
  if (mode === 'log1p') return Math.expm1(y) / unitFactor(unit);
  return y;
}

export interface Stats {
  mean: number;
  median: number;
  p95: number;
  /** odchylenie przez liczbę wartości (opis zebranych danych) */
  sd: number;
}
export function statsOf(xs: Float64Array): Stats {
  return { mean: mean(xs), median: median(xs), p95: percentile(xs, 95), sd: sd(xs, 0) };
}

/** Szansa, że losowe „po” < losowe „przed” liczona z rang (remisy po połowie). */
export function chanceFromRanks(before: Float64Array, after: Float64Array): { chance: number; meanRankBefore: number; meanRankAfter: number } {
  const n = before.length;
  const m = after.length;
  const r = ranks([...before, ...after]);
  let rb = 0;
  let ra = 0;
  for (let i = 0; i < n; i++) rb += r[i];
  for (let i = n; i < n + m; i++) ra += r[i];
  return { chance: (rb - (n * (n + 1)) / 2) / (n * m), meanRankBefore: rb / n, meanRankAfter: ra / m };
}

/** Wszystko, czego scena i tabela potrzebują dla jednego przekształcenia dwóch grup. */
export interface Prep {
  mode: Mode;
  unit: Unit;
  /** Wartości w skali przekształcenia (dla rang: miejsca w szeregu wszystkich wartości). */
  tB: Float64Array;
  tA: Float64Array;
  /** Dziedzina osi w skali przekształcenia: położenie = (y − yLo) / (yHi − yLo). */
  yLo: number;
  yHi: number;
  /** Dziedzina osi w sekundach (dla rang: nie używane). */
  lo: number;
  hi: number;
  stB: Stats;
  stA: Stats;
}

const NICE = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
/** Najmniejsza „ładna” liczba (1; 1,5; 2; …; 8 × 10^k) nie mniejsza niż x. */
export function niceCeil(x: number): number {
  const e = Math.floor(Math.log10(x));
  for (const m of NICE) if (m * 10 ** e >= x * (1 - 1e-12)) return m * 10 ** e;
  return 10 ** (e + 1);
}
/** Największa „ładna” liczba nie większa niż x. */
export function niceFloor(x: number): number {
  const e = Math.floor(Math.log10(x));
  let best = 10 ** e;
  for (const m of NICE) if (m * 10 ** e <= x * (1 + 1e-12)) best = m * 10 ** e;
  return best;
}

export function prepare(mode: Mode, before: Float64Array, after: Float64Array, unit: Unit = 's'): Prep {
  const pooled = sortedCopy([...before, ...after]);
  const q = (p: number): number => {
    const pos = (pooled.length - 1) * p;
    return pooled[Math.round(pos)];
  };
  let tB: Float64Array;
  let tA: Float64Array;
  let lo = 0;
  let hi = 1;
  let yLo = 0;
  let yHi = 1;
  if (mode === 'rangi') {
    const r = ranks([...before, ...after]);
    tB = r.slice(0, before.length);
    tA = r.slice(before.length);
    yLo = 1;
    yHi = before.length + after.length;
  } else {
    tB = Float64Array.from(before, (x) => g(mode, x, unit));
    tA = Float64Array.from(after, (x) => g(mode, x, unit));
    hi = niceCeil(Math.max(q(0.995), 1e-9));
    if (mode === 'sek') [yLo, yHi] = [0, hi];
    else if (mode === 'pierw') [yLo, yHi] = [0, Math.sqrt(hi)];
    else if (mode === 'log') {
      lo = niceFloor(Math.max(q(0.005), 1e-9));
      if (lo >= hi) lo = hi / 10;
      [yLo, yHi] = [Math.log(lo), Math.log(hi)];
    } else {
      // log(x + 1): oś od 0 do przekształconej wartości górnej granicy
      [yLo, yHi] = [0, Math.max(g('log1p', hi, unit), 1e-9)];
    }
  }
  return { mode, unit, tB, tA, yLo, yHi, lo, hi, stB: statsOf(tB), stA: statsOf(tA) };
}

/** Położenie 0…1 wartości y (w skali przekształcenia) na osi. */
export const posOf = (p: Pick<Prep, 'yLo' | 'yHi'>, y: number): number => (y - p.yLo) / (p.yHi - p.yLo);

/** Kolejne sesje z zakresem kosza: położenie 0…1 → numer kosza (skrajne wartości wpadają do skrajnych koszy). */
export const BINS = 60;
export const binOf = (t: number): number => Math.min(BINS - 1, Math.max(0, Math.floor(t * BINS)));

// ───────────────────────────── prawda bez losowania ─────────────────────────────

/** Dokładne odchylenie pierwiastka ze zmiennej Poissona o średniej m (suma po szansach, bez losowania). */
export function sqrtSdExact(m: number): number {
  const kMax = Math.ceil(m + 12 * Math.sqrt(m) + 20);
  let e1 = 0;
  let e2 = 0;
  for (let k = 0; k <= kMax; k++) {
    const p = poissonPmf(k, m);
    e1 += p * Math.sqrt(k);
    e2 += p * k;
  }
  return Math.sqrt(e2 - e1 * e1);
}

/**
 * Pułapka 1 bez losowania: średnia log(1 + czas) w wybranej jednostce, odsetek sesji z przestojem i średni przestój [s]
 * (całkowanie po wyniku z na siatce co 0,001 od −8 do 8).
 */
export function stallTruth(spec: { zero: number; med: number; sigma: number }, unit: Unit): { meanLog1p: number; share: number; meanStall: number } {
  const f = unitFactor(unit);
  let acc = 0;
  let norm = 0;
  for (let z = -8; z <= 8; z += 0.001) {
    const w = Math.exp(-0.5 * z * z);
    acc += w * Math.log1p(f * spec.med * Math.exp(spec.sigma * z));
    norm += w;
  }
  return { meanLog1p: (1 - spec.zero) * (acc / norm), share: 1 - spec.zero, meanStall: (1 - spec.zero) * modelMean(spec.med, spec.sigma) };
}
