/**
 * LEKCJA 8.G2 „Autokorelacja i test Ljunga–Boxa” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Szereg kroków: 60 kolejnych minut średniego czasu klatki w Arenie (szereg z pamięcią 0,6, ziarno 31 — stałe ze specyfikacji).
 * Od ziarna zależą tylko piaskownica, pułapki i zadanie stałe 3.
 */
import { autocorrelation, ljungBox } from '../../stats/htest-assoc';
import type { TestResult } from '../../stats/htest';
import { chi2Quantile, normalQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { simulateAR1 } from '../../stats/timeseries';

export const MINUTES: readonly number[] = [
  19.6, 20.0, 20.5, 19.5, 20.3, 20.4, 20.9, 20.7, 21.4, 20.1,
  21.5, 21.8, 20.6, 20.9, 20.9, 19.1, 20.0, 19.5, 19.5, 19.2,
  19.2, 19.6, 19.8, 18.6, 19.0, 18.3, 18.0, 18.5, 19.8, 20.4,
  19.7, 19.3, 18.9, 19.5, 20.4, 20.3, 20.7, 20.7, 21.6, 19.4,
  17.9, 18.6, 19.7, 19.5, 20.0, 19.1, 18.4, 18.5, 19.8, 20.4,
  19.7, 20.0, 19.5, 19.7, 18.9, 19.3, 19.0, 19.4, 19.1, 18.8,
];
export const N = MINUTES.length;
/** Liczba opóźnień w teście Ljunga–Boxa (ustalona z góry). */
export const H = 10;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
/** 1,96 — kwantyl dzwonu dla 95%. */
export const Z95 = normalQuantile(0.5 + LEVEL / 2);
export const RESAMPLES = 5_000;
/** Dziedzina osi czasu klatki (ms) na scenie kroków. */
export const MS_DOMAIN: [number, number] = [17.5, 22];

export interface Data {
  minutes: number[];
}

export const lessonData = (): Data => ({ minutes: [...MINUTES] });
export const lbTest = (d: Data): TestResult => ljungBox(d.minutes, H);

export const meanOf = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
};

/** Suma kwadratów odchyleń od średniej całego szeregu. */
export function sumSquares(xs: ArrayLike<number>): number {
  const m = meanOf(xs);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i] - m) ** 2;
  return s;
}

/** Suma iloczynów odchyleń punktów odległych o k (wspólna średnia całego szeregu). */
export function lagProducts(xs: ArrayLike<number>, k: number): number {
  const m = meanOf(xs);
  let s = 0;
  for (let t = 0; t + k < xs.length; t++) s += (xs[t] - m) * (xs[t + k] - m);
  return s;
}

/** Autokorelacje dla opóźnień 1…h (indeks 0 = opóźnienie 1). */
export const acfList = (xs: ArrayLike<number>, h: number): number[] => Array.from(autocorrelation(xs, h).subarray(1));

/** Pas „szereg bez pamięci”: 1,96 / pierwiastek z liczby punktów. */
export const bandOf = (n: number): number => Z95 / Math.sqrt(n);

/** Odchylenie przez (liczba minut − 1) — szacujemy niepewność średniej. */
export const sdOf = (xs: ArrayLike<number>): number => Math.sqrt(sumSquares(xs) / (xs.length - 1));

/** Efektywna liczebność z autokorelacji(1): liczba × (1 − r) / (1 + r). */
export const effectiveN = (n: number, r1: number): number => (n * (1 - r1)) / (1 + r1);

/** Granica 5% rozkładu chi-kwadrat o h stopniach swobody (pamięć podręczna). */
const CRIT = new Map<number, number>();
export function chi2Crit(df: number): number {
  let c = CRIT.get(df);
  if (c === undefined) {
    c = chi2Quantile(1 - ALPHA, df);
    CRIT.set(df, c);
  }
  return c;
}

/** Szybkie Q Ljunga–Boxa i liczba autokorelacji poza pasem (do tysięcy szeregów). */
export function quickLB(xs: ArrayLike<number>, h: number): { q: number; outside: number } {
  const n = xs.length;
  const m = meanOf(xs);
  let ss = 0;
  for (let t = 0; t < n; t++) ss += (xs[t] - m) ** 2;
  const band = bandOf(n);
  let q = 0;
  let outside = 0;
  for (let k = 1; k <= Math.min(h, n - 2); k++) {
    let s = 0;
    for (let t = 0; t + k < n; t++) s += (xs[t] - m) * (xs[t + k] - m);
    const r = ss > 0 ? s / ss : 0;
    q += (r * r) / (n - k);
    if (Math.abs(r) > band) outside++;
  }
  return { q: n * (n + 2) * q, outside };
}

/** Odpowiednik symulacyjny: tasujemy kolejność minut (świat bez pamięci, te same wartości) i liczymy Q od nowa. */
export function shuffleQDraw(d: Data): (rng: Rng) => number {
  const buf = Float64Array.from(d.minutes);
  return (rng) => quickLB(rng.shuffle(buf), H).q;
}

/** Szum z pamięcią: rozrzut całkowity sd, korelacja sąsiadów phi (AR(1) ze src/stats/timeseries). */
export function memoryNoise(n: number, phi: number, sd: number, rng: Rng): Float64Array {
  return simulateAR1(n, phi, sd * Math.sqrt(1 - phi * phi), rng);
}

// ───────────── zadanie stałe 3: skok poziomu udaje pamięć ─────────────
export const JUMP_VALUES = [0, 0.4, 0.8, 1.2, 1.6];
export const JUMP_N = 60;
export const JUMP_AT = 30;
export const JUMP_SD = 0.8;
export const JUMP_WORLDS = 2000;
export const JUMP_THRESHOLD = 0.4;
export const STREAM_JUMP = 7;

/** Odsetek alarmów Ljunga–Boxa (h = 10) dla każdego skoku — wspólne liczby losowe; drugi wiersz: po odjęciu średnich połówek. */
export function jumpRates(rng: Rng, worlds = JUMP_WORLDS): { raw: number[]; demeaned: number[] } {
  const raw = JUMP_VALUES.map(() => 0);
  const demeaned = JUMP_VALUES.map(() => 0);
  const e = new Float64Array(JUMP_N);
  const x = new Float64Array(JUMP_N);
  const crit = chi2Crit(H);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < JUMP_N; i++) e[i] = rng.normal(0, JUMP_SD);
    JUMP_VALUES.forEach((j, k) => {
      for (let i = 0; i < JUMP_N; i++) x[i] = e[i] + (i >= JUMP_AT ? j : 0);
      if (quickLB(x, H).q > crit) raw[k]++;
    });
    // po odjęciu średnich przed i po skoku skok znika całkowicie — wynik ten sam dla każdego skoku
    const a = meanOf(e.subarray(0, JUMP_AT));
    const b = meanOf(e.subarray(JUMP_AT));
    for (let i = 0; i < JUMP_N; i++) x[i] = e[i] - (i < JUMP_AT ? a : b);
    if (quickLB(x, H).q > crit) JUMP_VALUES.forEach((_, k) => demeaned[k]++);
  }
  return { raw: raw.map((c) => c / worlds), demeaned: demeaned.map((c) => c / worlds) };
}
