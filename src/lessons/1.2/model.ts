/**
 * Lekcja 1.2 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dane kroków 1–6 to stały zestaw 20 pomiarów czasu klatki (kolejność zapisu). Krok 7, krok 8, piaskownica
 * i zadanie 5 losują czasy klatki z długim ogonem: 12 ms + część logarytmiczno-normalna (mediana 4 ms,
 * rozrzut 0,6 w skali logarytmicznej), zaokrąglone do 0,1 ms jak w logu. Prawda o tym świecie (kwantyle)
 * wychodzi z rozkładu bez losowania.
 *
 * Percentyl liczymy przepisem numpy (`percentileSorted` ze src/stats): miejsce = 1 + (liczba − 1) × p / 100,
 * potem interpolacja między sąsiednimi miejscami. Dwa inne przepisy (najbliższe miejsce, Excel PERCENTILE.EXC)
 * są tutaj, bo src/stats ich nie ma; części całkowite i ułamki miejsc liczone są na liczbach całkowitych.
 */
import { percentileSorted, sortedCopy } from '../../stats/describe';
import { logNormalDist } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

// ───────────────────────────── dane lekcji ─────────────────────────────

/** 20 pomiarów czasu klatki (ms) z jednej minuty sesji w Arenie, w kolejności zapisu. */
export const FRAMES: readonly number[] = [15, 13, 17, 41, 14, 16, 12, 18, 15, 22, 16, 19, 13, 24, 17, 15, 34, 14, 20, 18];

/** Percentyle kroków: 4 (p90), 5 (kwartyle), 6 (p95), 7 (p99). */
export const P_MAIN = 90;
export const P_Q1 = 25;
export const P_Q3 = 75;
export const P_HIGH = 95;
export const P_TOP = 99;
/** Mediana = 50. percentyl. */
export const P_MED = 50;

/** Krok 7 i 8: tyle pomiarów w jednym losowaniu, tyle powtórzeń, a przełącznik — tyle pomiarów zamiast. */
export const N_SMALL = 50;
export const N_BIG = 1000;
export const REPEATS = 200;
/** Pas „środkowych 90%” wyników z powtórzeń: od 5. do 95. percentyla chmury. */
export const BAND = 90;
/** Reguła z kroku 8: za percentylem ma stać co najmniej tyle pomiarów. */
export const K_BEHIND = 10;

// ───────────────────────────── generator czasów klatki ─────────────────────────────

/** Czas klatki = podłoga + część logarytmiczno-normalna (mediana TAIL_MEDIAN, rozrzut TAIL_SIGMA w skali log). */
export const FLOOR_MS = 12;
export const TAIL_MEDIAN_MS = 4;
export const TAIL_SIGMA = 0.6;
/** Pomiary w logu mają jedno miejsce po przecinku. */
export const LOG_DECIMALS = 1;

const TAIL = logNormalDist(Math.log(TAIL_MEDIAN_MS), TAIL_SIGMA);
const LOG_SCALE = 10 ** LOG_DECIMALS;

/** n czasów klatki z generatora (ms, zaokrąglone do 0,1 ms), w kolejności zapisu. */
export function drawFrames(rng: Rng, n: number): Float64Array {
  const tail = TAIL.sampleMany(rng, n);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round((FLOOR_MS + tail[i]) * LOG_SCALE) / LOG_SCALE;
  return out;
}

/** Prawdziwy p-ty percentyl czasu klatki w świecie generatora (bez losowania). */
export function frameTruth(p: number): number {
  return FLOOR_MS + TAIL.quantile(p / 100);
}

// ───────────────────────────── trzy przepisy na percentyl ─────────────────────────────

export type Method = 'interp' | 'nearest' | 'exc';
export const METHODS: readonly Method[] = ['interp', 'nearest', 'exc'];

/** Odczyt percentyla z szeregu: miejsce (od 1), część całkowita, ułamek, dwie sąsiednie wartości i wynik. */
export interface Reading {
  /** Miejsce w szeregu (od 1), może być ułamkowe; NaN, gdy przepis nie daje wyniku. */
  place: number;
  /** Część całkowita miejsca (1…n). */
  left: number;
  /** Ułamek miejsca 0…1 (przy najbliższym miejscu zawsze 0). */
  frac: number;
  /** Wartość z miejsca całkowitego i następna (przy ostatnim miejscu — ta sama). */
  lo: number;
  hi: number;
  /** Wynik; NaN, gdy przepis nie daje wyniku (PERCENTILE.EXC poza zakresem). */
  value: number;
}

const NONE: Reading = { place: NaN, left: NaN, frac: NaN, lo: NaN, hi: NaN, value: NaN };

/**
 * Interpolacja liniowa (numpy, pandas, BigQuery PERCENTILE_CONT, Excel PERCENTILE.INC):
 * miejsce = 1 + (liczba − 1) × p / 100; wynik = wartość z miejsca całkowitego + ułamek × (następna − ta).
 * Wynik liczy `percentileSorted` ze src/stats; tu dochodzą części rachunku do pokazania.
 */
export function readInterp(sorted: ArrayLike<number>, p: number): Reading {
  const n = sorted.length;
  if (n === 0) return NONE;
  const num = (n - 1) * p; // miejsce − 1 = num / 100, na liczbach całkowitych
  const left0 = Math.floor(num / 100);
  const frac = (num - 100 * left0) / 100;
  const lo = sorted[left0];
  const hi = sorted[Math.min(n - 1, left0 + 1)];
  return { place: 1 + num / 100, left: left0 + 1, frac, lo, hi, value: percentileSorted(sorted as Float64Array, p) };
}

/** Najbliższe miejsce (numpy method="inverted_cdf"): miejsce = najmniejsze k, przy którym k / liczba ≥ p / 100. */
export function readNearest(sorted: ArrayLike<number>, p: number): Reading {
  const n = sorted.length;
  if (n === 0) return NONE;
  const k = Math.max(1, Math.floor((n * p + 99) / 100)); // sufit z n × p / 100 na liczbach całkowitych
  const v = sorted[k - 1];
  return { place: k, left: k, frac: 0, lo: v, hi: v, value: v };
}

/** Excel PERCENTILE.EXC: miejsce = (liczba + 1) × p / 100; poza 1…liczba — brak wyniku (#NUM!). */
export function readExc(sorted: ArrayLike<number>, p: number): Reading {
  const n = sorted.length;
  const num = (n + 1) * p;
  if (n === 0 || num < 100 || num > 100 * n) return { ...NONE, place: num / 100 };
  const left = Math.floor(num / 100);
  const frac = (num - 100 * left) / 100;
  const lo = sorted[left - 1];
  const hi = sorted[Math.min(n - 1, left)];
  return { place: num / 100, left, frac, lo, hi, value: lo + frac * (hi - lo) };
}

export function readPercentile(sorted: ArrayLike<number>, p: number, method: Method = 'interp'): Reading {
  return method === 'nearest' ? readNearest(sorted, p) : method === 'exc' ? readExc(sorted, p) : readInterp(sorted, p);
}

/** Mediana z szeregu: miejsce = (liczba + 1) / 2; przy połówce — średnia z dwóch środkowych. */
export function readMedian(sorted: ArrayLike<number>): Reading {
  return readInterp(sorted, P_MED);
}

/** Ile wartości szeregu jest większych od podanej (stoi „za” percentylem). */
export function countAbove(sorted: ArrayLike<number>, v: number): number {
  let c = 0;
  for (let i = 0; i < sorted.length; i++) if (sorted[i] > v) c += 1;
  return c;
}

/** Ile pomiarów powinno stać za pXX: liczba × (100 − XX) / 100. */
export const expectedBehind = (n: number, p: number): number => (n * (100 - p)) / 100;

/** Reguła z kroku 8: żeby za pXX stało co najmniej k pomiarów, potrzeba liczba ≥ k × 100 / (100 − XX). */
export const neededCount = (k: number, p: number): number => (k * 100) / (100 - p);

/** Pozycje w szeregu: kolejność indeksów od najmniejszej wartości (remisy — według kolejności zapisu). */
export function sortOrder(values: ArrayLike<number>): number[] {
  return Array.from({ length: values.length }, (_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
}

export const SORTED: Float64Array = sortedCopy(FRAMES);
/** ORDER[k] = numer (od 0) pomiaru w kolejności zapisu, który stoi na miejscu k + 1 szeregu. */
export const ORDER: readonly number[] = sortOrder(FRAMES);

// ───────────────────────────── powtórzenia (krok 8, piaskownica, zadanie 5) ─────────────────────────────

/** Wyniki powtórzeń: mediana i pXX z każdego losowania (w kolejności losowań). */
export interface Clouds {
  n: number;
  p: number;
  method: Method;
  medians: Float64Array;
  highs: Float64Array;
}

/** Jedno powtórzenie: n pomiarów z niezależnego „świata” → mediana i pXX wybranym przepisem. */
export function repeatOnce(world: Rng, n: number, p: number, method: Method): [number, number] {
  const s = sortedCopy(drawFrames(world, n));
  return [percentileSorted(s, P_MED), readPercentile(s, p, method).value];
}

/** `reps` powtórzeń po n pomiarów; każde powtórzenie to osobny potomek generatora (`rng.fork()`). */
export function repeatStudy(rng: Rng, reps: number, n: number, p: number = P_TOP, method: Method = 'interp'): Clouds {
  const medians = new Float64Array(reps);
  const highs = new Float64Array(reps);
  for (let r = 0; r < reps; r++) [medians[r], highs[r]] = repeatOnce(rng.fork(), n, p, method);
  return { n, p, method, medians, highs };
}

/** Pas środkowych BAND% wyników (od 5. do 95. percentyla), oba końce zaokrąglone do 0,1 ms jak na ekranie. */
export interface Band {
  lo: number;
  hi: number;
  /** Szerokość z końców pokazanych na ekranie (hi − lo). */
  width: number;
}

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

export function band(values: ArrayLike<number>, pct: number = BAND): Band {
  const finite = Array.from(values).filter(Number.isFinite);
  const s = sortedCopy(finite);
  const lo = roundTo(percentileSorted(s, (100 - pct) / 2), 1);
  const hi = roundTo(percentileSorted(s, (100 + pct) / 2), 1);
  return { lo, hi, width: roundTo(hi - lo, 1) };
}

// ───────────────────────────── strumienie i kroki ─────────────────────────────

/**
 * Ziarno domyślne lekcji — dobrane skryptem (kryteria: tests/lessons/1.2.test.ts, „przebieg domyślny”).
 * Tu, a nie w lesson.ts, bo zadania liczą z niego liczby do stałych tekstów.
 */
export const DEFAULT_SEED_1_2 = 26;

/** Strumienie generatora: krok 7 (jedno losowanie), krok 8 (powtórzenia), piaskownica, zadanie 5. */
export const STREAM_ONE = 1;
export const STREAM_REPEAT = 2;
export const STREAM_SB = 11;
export const STREAM_SB_REPEAT = 12;
export const STREAM_TASK = 21;

export const STEP_ORDER = ['zapis', 'szereg', 'mediana', 'p90', 'kwartyle', 'p95', 'p99', 'powtorki', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
