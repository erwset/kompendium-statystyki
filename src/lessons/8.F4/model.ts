/**
 * Lekcja 8.F4 „Korelacja punktowo-dwuseryjna” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (10 sesji Tarasu); od ziarna zależą tylko tasowania, światy zadania 3 i piaskownica.
 */
import { tQuantile } from '../../stats/dist';
import { mean, sd } from '../../stats/describe';
import { pointBiserialTest, studentTTest, welchTTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const STREAM_BREAK = 7;

/** Czas klatki sesji na Tarasie (ms): z awarią i bez awarii. */
export const FAIL_MS = [23.2, 25.6, 27.6, 29.2];
export const OK_MS = [16.8, 19.6, 20.4, 22.0, 24.0, 25.2];

export interface Data {
  fail: number[];
  ok: number[];
}

export const lessonData = (): Data => ({ fail: [...FAIL_MS], ok: [...OK_MS] });

/** Wartości czasu klatki (najpierw z awarią) i kod 0/1 (awaria = 1). */
export function columns(d: Data): { values: number[]; codes: number[] } {
  return { values: [...d.fail, ...d.ok], codes: [...d.fail.map(() => 1), ...d.ok.map(() => 0)] };
}

/** Test karty: korelacja czasu klatki z kolumną „awaria” (0/1). Statystyka = r, df = liczba sesji − 2. */
export const pbTest = (d: Data): TestResult => {
  const c = columns(d);
  return pointBiserialTest(c.values, c.codes);
};

/** t Studenta w kierunku „awaria − bez awarii” (do tasowań i światów). */
export function studentT(ok: ArrayLike<number>, fail: ArrayLike<number>): number {
  const a = sums(ok);
  const b = sums(fail);
  const pooled = (a.ss + b.ss) / (a.n + b.n - 2);
  return (b.mean - a.mean) / Math.sqrt(pooled * (1 / a.n + 1 / b.n));
}

export function sums(xs: ArrayLike<number>): { n: number; mean: number; ss: number } {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return { n: xs.length, mean: m, ss };
}

/** Liczba sposobów wybrania k z n (liczba różnych ułożeń kolumny 0/1). */
export function choose(n: number, k: number): number {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return Math.round(c);
}

// ───────────────────────────── przeliczenia r ↔ t ↔ d ─────────────────────────────

export const tFromR = (r: number, df: number): number => r * Math.sqrt(df / (1 - r * r));
export const rFromT = (t: number, df: number): number => t / Math.sqrt(t * t + df);
/** Korelacja przy dużej próbie: różnica średnich = d odchyleń grupy, udział grupy „1” = share. */
export const rFromD = (d: number, share: number): number => d / Math.sqrt(d * d + 1 / (share * (1 - share)));
export const dFromR = (r: number, share: number): number => r / Math.sqrt(share * (1 - share) * (1 - r * r));

/** Korelacja punktowo-dwuseryjna z dwóch grup (wzór słowny: różnica / odchylenie wszystkich × pierwiastek z udziałów). */
export function rFromGroups(ok: ArrayLike<number>, fail: ArrayLike<number>): number {
  const a = sums(ok);
  const b = sums(fail);
  const n = a.n + b.n;
  const sdAll = Math.sqrt((a.ss + b.ss + (a.n * b.n * (a.mean - b.mean) ** 2) / n) / n);
  return ((b.mean - a.mean) / sdAll) * Math.sqrt((b.n / n) * (a.n / n));
}

// ───────────────────────────── pułapka 1: udział awarii ─────────────────────────────

export const TRAP_D = 1;
export const TRAP_SD = 3;
export const TRAP_MEAN = 20;
export const TRAP_SHARE_DEFAULT = 5;
export const TRAP_SHARES = [50, 5];

// ───────────────────────────── piaskownica ─────────────────────────────

export const SAND_MEAN_MS = 21.3;
export const SAND_MIN_MS = 5;
export const SAND_N_VALUES = [10, 20, 45, 100, 200, 500, 1000, 2000];
export const SAND_DEFAULT = { n: 10, share: 40, effect: 5, sdOk: 3, mult: 1 };
export const SAND_WORLDS = 1000;
/** Ustawienia, które intro piaskownicy każe wybrać do pokazu fałszywych alarmów (5 z 45 sesji = 11%). */
export const SAND_ALARM = { n: 45, share: 11, mult: 3 };

export interface SandSettings {
  n: number;
  share: number;
  effect: number;
  sdOk: number;
  mult: number;
  flip: boolean;
}

/** Liczebności grup: co najmniej 2 sesje w każdej (test potrzebuje rozrzutu w obu grupach). */
export function groupSizes(n: number, sharePct: number): { nFail: number; nOk: number } {
  const nFail = Math.min(n - 2, Math.max(2, Math.round((n * sharePct) / 100)));
  return { nFail, nOk: n - nFail };
}

const clampMs = (x: number): number => Math.max(SAND_MIN_MS, x);

export function drawSandbox(s: SandSettings, rng: Rng): Data {
  const { nFail, nOk } = groupSizes(s.n, s.share);
  const ok = Array.from({ length: nOk }, () => clampMs(SAND_MEAN_MS + s.sdOk * rng.normal()));
  const fail = Array.from({ length: nFail }, () => clampMs(SAND_MEAN_MS + s.effect + s.sdOk * s.mult * rng.normal()));
  return { ok, fail };
}

// ───────────────────────────── szybkie testy w światach ─────────────────────────────

const CRIT = new Map<number, number>();
/** Granica dwustronna 5% rozkładu t; stopnie zaokrąglone do 0,05 (pamięć podręczna — tysiące światów). */
export function criticalT(df: number): number {
  const key = Math.round(df * 20) / 20;
  let c = CRIT.get(key);
  if (c === undefined) {
    c = tQuantile(1 - ALPHA / 2, Math.max(key, 1));
    CRIT.set(key, c);
  }
  return c;
}

/** Alarmy (p < 5%) testu korelacji (= t Studenta) i testu Welcha z sum: n, średnia i suma kwadratów odchyleń każdej grupy. */
export function alarms(n0: number, m0: number, ss0: number, n1: number, m1: number, ss1: number): { corr: boolean; welch: boolean } {
  const n = n0 + n1;
  const diff = m1 - m0;
  const pooled = (ss0 + ss1) / (n - 2);
  const tCorr = diff / Math.sqrt(pooled * (1 / n0 + 1 / n1));
  const v0 = ss0 / (n0 - 1) / n0;
  const v1 = ss1 / (n1 - 1) / n1;
  const tWelch = diff / Math.sqrt(v0 + v1);
  const dfWelch = (v0 + v1) ** 2 / ((v0 * v0) / (n0 - 1) + (v1 * v1) / (n1 - 1));
  return { corr: Math.abs(tCorr) > criticalT(n - 2), welch: Math.abs(tWelch) > criticalT(dfWelch) };
}

/** Jeden świat piaskownicy: alarmy dla bieżących ustawień (bez zapisu wszystkich wartości). */
export function sandboxWorld(s: SandSettings, rng: Rng): { corr: boolean; welch: boolean } {
  const { nFail, nOk } = groupSizes(s.n, s.share);
  let m0 = 0;
  let q0 = 0;
  for (let i = 0; i < nOk; i++) {
    const x = clampMs(SAND_MEAN_MS + s.sdOk * rng.normal());
    m0 += x;
    q0 += x * x;
  }
  let m1 = 0;
  let q1 = 0;
  for (let i = 0; i < nFail; i++) {
    const x = clampMs(SAND_MEAN_MS + s.effect + s.sdOk * s.mult * rng.normal());
    m1 += x;
    q1 += x * x;
  }
  const ss0 = Math.max(0, q0 - (m0 * m0) / nOk);
  const ss1 = Math.max(0, q1 - (m1 * m1) / nFail);
  return alarms(nOk, m0 / nOk, ss0, nFail, m1 / nFail, ss1);
}

// ───────────────────────────── zadanie 3: złam równość rozrzutów ─────────────────────────────

export const BREAK_OK = 40;
export const BREAK_FAIL = 5;
export const BREAK_SD_MS = 2.4;
export const BREAK_MULTS = [1, 1.5, 2, 3, 4];
export const BREAK_WORLDS = 6000;
export const BREAK_THRESHOLD = 0.2;
export const BREAK_EXPECTED = 2;

export interface BreakRates {
  /** Odsetek światów z p < 5% w teście korelacji (= t Studenta), dla każdego mnożnika z BREAK_MULTS. */
  corr: number[];
  welch: number[];
}

/**
 * Światy bez różnicy średnich: 40 sesji bez awarii (rozrzut 2,4 ms) i 5 z awarią (rozrzut × mnożnik).
 * Wspólne liczby losowe: w każdym świecie te same standardowe losowania skalowane mnożnikiem, więc sumy kwadratów
 * grupy awarii skalują się z kwadratem mnożnika, a średnia z mnożnikiem (liczymy z sum, bez nowych losowań).
 */
export function breakWorlds(rng: Rng, worlds = BREAK_WORLDS): BreakRates {
  const corr = BREAK_MULTS.map(() => 0);
  const welch = BREAK_MULTS.map(() => 0);
  const z0 = new Float64Array(BREAK_OK);
  const z1 = new Float64Array(BREAK_FAIL);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < BREAK_OK; i++) z0[i] = rng.normal();
    for (let i = 0; i < BREAK_FAIL; i++) z1[i] = rng.normal();
    const a = sums(z0);
    const b = sums(z1);
    BREAK_MULTS.forEach((mult, k) => {
      const f = BREAK_SD_MS * mult;
      const r = alarms(BREAK_OK, BREAK_SD_MS * a.mean, BREAK_SD_MS ** 2 * a.ss, BREAK_FAIL, f * b.mean, f * f * b.ss);
      if (r.corr) corr[k]++;
      if (r.welch) welch[k]++;
    });
  }
  return { corr: corr.map((c) => c / worlds), welch: welch.map((c) => c / worlds) };
}

// ───────────────────────────── zadanie 1 i 4 ─────────────────────────────

export const Z1_FAIL = [28, 24];
export const Z1_OK = [20, 22, 18, 24];
export const Z4_T = 3;
export const Z4_DF = 10;

/** Dane do porównań z drugim testem: wartości i grupy z Data. */
export const meanOf = mean;
export const sdN = (xs: ArrayLike<number>): number => sd(xs as number[], 0);
export const studentOf = (d: Data): TestResult => studentTTest(d.ok, d.fail);
export const welchOf = (d: Data): TestResult => welchTTest(d.ok, d.fail);
