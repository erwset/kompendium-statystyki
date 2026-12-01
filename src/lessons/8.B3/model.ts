/**
 * Lekcja 8.B3 „Test t Welcha” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: 40 + 40 sesji Areny z generateBeforeAfter (świat 7.1), liniowo przeskalowane w każdej grupie do dokładnych
 * liczb ze specyfikacji — od ziarna zależy tylko układ klocków, nie liczby kroków.
 */
import { welchTTest, type TestResult } from '../../stats/htest';
import { tQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { generateBeforeAfter, groupFrameMs } from '../../world';

export const N_BEFORE = 40;
export const N_AFTER = 40;
export const MEAN_BEFORE = 20.9;
export const SD_BEFORE = 3.2;
export const MEAN_AFTER = 19.1;
export const SD_AFTER = 4.4;
export const LEVEL = 0.95;
export const ALPHA = 0.05;
export const RESAMPLES = 10_000;
export const BOOT_RESAMPLES = 4_000;
export const STREAM_DATA = 1;
export const BUILDS = ['1.4', '1.5'] as const;

/** Długi ogon (pułapka 1, zadanie stałe 3): długość sesji log-normalna. */
export const TAIL_MEDIAN_MIN = 12;
export const TAIL_SIGMA = 0.9;
export const TAIL_BEFORE = 40;
export const TAIL_AFTER_VALUES = [5, 8, 10, 15, 20, 40];
export const TAIL_WORLDS = 10_000;
export const TAIL_THRESHOLD = 0.07;
export const STREAM_TAIL = 7;

/** Pułapka 3: ogromna próba, mała różnica. */
export const HUGE_EFFECT = 0.3;
export const HUGE_SD = 3.88;
export const HUGE_N_VALUES = [40, 200, 1000, 5000];

export interface Data {
  before: number[];
  after: number[];
}

/** Przeskalowanie grupy do dokładnej średniej i odchylenia (dzielnik n − 1). */
export function rescale(xs: ArrayLike<number>, targetMean: number, targetSd: number): number[] {
  const n = xs.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  const s = Math.sqrt(ss / (n - 1));
  return Array.from(xs, (x) => targetMean + ((x - m) * targetSd) / s);
}

export function lessonData(rng: Rng): Data {
  const raw = generateBeforeAfter({ sessionsPerGroup: N_BEFORE }, rng);
  return { before: rescale(groupFrameMs(raw, 0), MEAN_BEFORE, SD_BEFORE), after: rescale(groupFrameMs(raw, 1), MEAN_AFTER, SD_AFTER) };
}

/** Test karty: Welch, kierunek „po − przed”. */
export const welch = (d: Data): TestResult => welchTTest(d.before, d.after);

/** Szybkie t Welcha (b − a) do tasowań i światów. */
export function welchT(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const s = (xs: ArrayLike<number>): [number, number, number] => {
    let m = 0;
    for (let i = 0; i < xs.length; i++) m += xs[i];
    m /= xs.length;
    let ss = 0;
    for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
    return [xs.length, m, ss / (xs.length - 1)];
  };
  const [na, ma, va] = s(a);
  const [nb, mb, vb] = s(b);
  return (mb - ma) / Math.sqrt(va / na + vb / nb);
}

export const meanOf = (xs: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  return m / xs.length;
};

/** Szum standaryzowany: dzwon (sigma = 0) albo przesunięty log-normalny o średniej 0 i odchyleniu 1 (długi prawy ogon). */
export function shapedNoise(z: number, sigma: number): number {
  if (sigma <= 0) return z;
  const mu = Math.exp((sigma * sigma) / 2);
  const s = Math.sqrt((Math.exp(sigma * sigma) - 1) * Math.exp(sigma * sigma));
  return (Math.exp(sigma * z) - mu) / s;
}

export interface TailWorlds {
  /** Dla każdej liczebności „po” z TAIL_AFTER_VALUES: odsetek alarmów i odsetek alarmów „po krótsze”. */
  alarm: number[];
  low: number[];
}

/**
 * Światy bez efektu z długim ogonem: w każdym 40 sesji przed i 40 po (log-normalne), test Welcha na pierwszych n sesjach „po”
 * dla każdego n — wspólne liczby losowe. Alarm: |t| powyżej granicy rozkładu t o stopniach Welcha (= p < 0,05).
 */
export function tailWorlds(rng: Rng, worlds = TAIL_WORLDS): TailWorlds {
  const maxAfter = Math.max(...TAIL_AFTER_VALUES);
  const a = new Float64Array(TAIL_BEFORE);
  const b = new Float64Array(maxAfter);
  const alarm = TAIL_AFTER_VALUES.map(() => 0);
  const low = TAIL_AFTER_VALUES.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < TAIL_BEFORE; i++) a[i] = TAIL_MEDIAN_MIN * Math.exp(TAIL_SIGMA * rng.normal());
    for (let i = 0; i < maxAfter; i++) b[i] = TAIL_MEDIAN_MIN * Math.exp(TAIL_SIGMA * rng.normal());
    const [ma, va] = mv(a, TAIL_BEFORE);
    TAIL_AFTER_VALUES.forEach((n, k) => {
      const [mb, vb] = mv(b, n);
      const ua = va / TAIL_BEFORE;
      const ub = vb / n;
      const t = (mb - ma) / Math.sqrt(ua + ub);
      const df = (ua + ub) ** 2 / ((ua * ua) / (TAIL_BEFORE - 1) + (ub * ub) / (n - 1));
      if (Math.abs(t) > criticalT(df)) {
        alarm[k]++;
        if (t < 0) low[k]++;
      }
    });
  }
  return { alarm: alarm.map((c) => c / worlds), low: low.map((c) => c / worlds) };
}

function mv(xs: Float64Array, n: number): [number, number] {
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  return [m, ss / (n - 1)];
}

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
