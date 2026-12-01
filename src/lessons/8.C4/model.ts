/**
 * Lekcja 8.C4 „Permutacyjny dla par” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane: tabela 12 graczy Areny z 8.C1 (czysta) i z 8.C2 (gracz 9: +5,7 ms w tygodniu przycięć).
 * Liczby karty nie zależą od ziarna; od ziarna zależą: jedno odwrócenie (krok 3), symulacja szablonu,
 * piaskownica, światy pułapek i zadania 3.
 *
 * Odwracanie znaków liczymy na posortowanych odległościach od zera: dla układu znaków posortowany szereg
 * powstaje bez sortowania (ujemne od największej odległości, potem dodatnie od najmniejszej), więc każda
 * miara z posortowanego szeregu (średnia, mediana, średnia ucinana) kosztuje O(liczba par) na układ.
 */
import { median, sd, trimmedMean } from '../../stats/describe';
import { oneSampleTTest, signFlipTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export const BUILDS = ['1.4', '1.5'] as const;
export const BEFORE = [16.2, 17.0, 17.8, 18.5, 19.4, 20.1, 20.6, 21.3, 22.4, 23.5, 24.6, 25.8];
/** Różnice po − przed z 8.C1 (bez przycięć). */
export const CLEAN = [-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, 0.4, -1.5, -0.9, -1.0];
/** Gracz 9 (indeks od 0) i jego różnica w tygodniu przycięć (8.C2). */
export const PLAYER = 8;
export const OUTLIER = 5.7;
export const N = BEFORE.length;
export const LAYOUTS = 2 ** N;
export const ALPHA = 0.05;
export const TRIM = 0.2;
export const RESAMPLES = 9999;
/** Krok 3: tylu losowych graczy odwraca znak; strumień losowania. */
export const FLIP_COUNT = 5;
export const STREAM_FLIP = 31;
/** Oś miary (wspólna dla wszystkich miar i obu wersji danych) i szerokość koszyka histogramu. */
export const HIST_DOMAIN: [number, number] = [-1.5, 1.5];
export const BIN = 0.05;

export const round1 = (x: number): number => Math.round(x * 10) / 10;
export const DIRTY = CLEAN.map((d, i) => (i === PLAYER ? OUTLIER : d));
export const afterOf = (diffs: readonly number[]): number[] => BEFORE.map((b, i) => round1(b + diffs[i]));
/** Rozrzut różnic czystej tabeli przez (liczba par − 1): szum światów w pułapkach i zadaniu 3. */
export const DIFF_SD = sd(CLEAN, 1);

// ───────────────────────────── miary ─────────────────────────────

export type MeasureId = 'srednia' | 'mediana' | 'ucinana';
export const MEASURE_IDS: MeasureId[] = ['srednia', 'mediana', 'ucinana'];
export const MEASURES: Record<MeasureId, { name: string; short: string; acc: string; fn: (v: ArrayLike<number>) => number }> = {
  srednia: { name: 'średnia', short: 'średnia', acc: 'średnią', fn: (v) => meanOf(v) },
  mediana: { name: 'mediana', short: 'mediana', acc: 'medianę', fn: (v) => median(v) },
  ucinana: { name: `średnia ucinana ${Math.round(TRIM * 100)}%`, short: `ucinana ${Math.round(TRIM * 100)}%`, acc: `średnią ucinaną ${Math.round(TRIM * 100)}%`, fn: (v) => trimmedMean(v, TRIM) },
};
export const measureOf = (v: unknown): MeasureId => (v === 'srednia' || v === 'mediana' ? v : 'ucinana');

export function meanOf(xs: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
}

/** Ile wartości odcina średnia ucinana z każdego końca: część całkowita z (udział × liczba). */
export const cutOf = (n: number, prop: number): number => Math.floor(prop * n + 1e-9);

/** Miary liczone z posortowanego szeregu. */
export type SortedFn = (s: Float64Array) => number;
export const meanS: SortedFn = (s) => meanOf(s);
export const medianS: SortedFn = (s) => {
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
export const trimS = (prop: number): SortedFn => (s) => {
  const c = cutOf(s.length, prop);
  let t = 0;
  for (let i = c; i < s.length - c; i++) t += s[i];
  return t / (s.length - 2 * c);
};
export const SORTED: Record<MeasureId, SortedFn> = { srednia: meanS, mediana: medianS, ucinana: trimS(TRIM) };

// ───────────────────────────── dane i test karty ─────────────────────────────

export interface Data {
  clean: number[];
  dirty: number[];
  measure: MeasureId;
}

export const lessonData = (measure: MeasureId): Data => ({ clean: [...CLEAN], dirty: [...DIRTY], measure });

/** Test karty: odwracanie znaków, wszystkie 2^12 układów, wybrana miara (src/stats). */
export const flipTest = (diffs: readonly number[], m: MeasureId): TestResult => signFlipTest(diffs, { exact: true, statistic: (v) => MEASURES[m].fn(v) });
export const cardTest = (d: Data): TestResult => flipTest(d.dirty, d.measure);

export interface FlipDetails {
  distribution: Float64Array;
  extreme: number;
}
export const detailsOf = (r: TestResult): FlipDetails => r.details as unknown as FlipDetails;

/** Czysta tabela, średnia (kroki 1–5). */
export const CLEAN_RESULT = flipTest(CLEAN, 'srednia');
/** Wersja z graczem 9 dla trzech miar (krok 6 i odpowiedź). */
export const DIRTY_RESULTS: Record<MeasureId, TestResult> = { srednia: flipTest(DIRTY, 'srednia'), mediana: flipTest(DIRTY, 'mediana'), ucinana: flipTest(DIRTY, 'ucinana') };
export const PLANNED: MeasureId = 'ucinana';
export const T_CLEAN = oneSampleTTest(CLEAN);
export const T_DIRTY = oneSampleTTest(DIRTY);

/** Krok 3: FLIP_COUNT różnych graczy wybranych losowo (rosnąco). */
export function pickFlips(rng: Rng): number[] {
  const idx = Array.from({ length: N }, (_, i) => i);
  for (let i = 0; i < FLIP_COUNT; i++) {
    const j = rng.int(i, N - 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, FLIP_COUNT).sort((a, b) => a - b);
}
export const flipped = (diffs: readonly number[], flips: readonly number[]): number[] => diffs.map((d, i) => (flips.includes(i) ? -d : d));

/** Losowe odwrócenie znaków różnic z wybraną miarą (symulacja szablonu). */
export function flipDraw(diffs: readonly number[], m: MeasureId): (rng: Rng) => number {
  const a = Float64Array.from(diffs);
  const w = new Float64Array(a.length);
  const f = MEASURES[m].fn;
  return (rng) => {
    for (let i = 0; i < a.length; i++) w[i] = rng.bool(0.5) ? -a[i] : a[i];
    return f(w);
  };
}

// ───────────────────────────── odwracanie znaków: rdzeń szybki ─────────────────────────────

/**
 * Wartości miar we wszystkich układach znaków (exact) albo w B losowych (rng). Zwraca też miary z prawdziwych danych.
 * Wersja dokładna: układ m — bit i = 1 odwraca i-tą najmniejszą odległość.
 */
export function flipValues(diffs: readonly number[], fns: SortedFn[], o: { exact: true } | { B: number; rng: Rng }): { obs: number[]; values: Float64Array[] } {
  const n = diffs.length;
  const sorted = Float64Array.from(diffs).sort();
  const obs = fns.map((f) => f(sorted));
  const s = new Float64Array(n);
  if ('exact' in o) {
    const a = Float64Array.from(diffs, Math.abs).sort();
    const total = 2 ** n;
    const values = fns.map(() => new Float64Array(total));
    for (let m = 0; m < total; m++) {
      let k = 0;
      for (let i = n - 1; i >= 0; i--) if ((m >> i) & 1) s[k++] = -a[i];
      for (let i = 0; i < n; i++) if (!((m >> i) & 1)) s[k++] = a[i];
      for (let j = 0; j < fns.length; j++) values[j][m] = fns[j](s);
    }
    return { obs, values };
  }
  const values = fns.map(() => new Float64Array(o.B));
  for (let b = 0; b < o.B; b++) {
    for (let i = 0; i < n; i++) s[i] = o.rng.bool(0.5) ? -diffs[i] : diffs[i];
    s.sort();
    for (let j = 0; j < fns.length; j++) values[j][b] = fns[j](s);
  }
  return { obs, values };
}

/** Tolerancja porównań „co najmniej tak skrajne” (wartości miary się powtarzają). */
export const tieEps = (diffs: ArrayLike<number>): number => {
  let m = 1;
  for (let i = 0; i < diffs.length; i++) m = Math.max(m, Math.abs(diffs[i]));
  return 1e-9 * m;
};
export function countExtreme(values: ArrayLike<number>, obs: number, eps: number, count = values.length): number {
  let k = 0;
  for (let i = 0; i < count; i++) if (Math.abs(values[i]) >= Math.abs(obs) - eps) k++;
  return k;
}

/** Sumy ze wszystkimi układami znaków (po połowie danych) do bufora `out` (długość 2^(to − from)); podwajanie w miejscu od końca. */
function halfSums(v: ArrayLike<number>, from: number, to: number, out: Float64Array): Float64Array {
  out[0] = 0;
  let len = 1;
  for (let i = from; i < to; i++) {
    for (let j = len - 1; j >= 0; j--) {
      out[2 * j + 1] = out[j] - v[i];
      out[2 * j] = out[j] + v[i];
    }
    len *= 2;
  }
  return out.subarray(0, len);
}
const BUF = new Map<number, Float64Array>();
const bufOf = (len: number, k: number): Float64Array => {
  let b = BUF.get(2 * len + k);
  if (!b) {
    b = new Float64Array(len);
    BUF.set(2 * len + k, b);
  }
  return b;
};
const lowerBound = (a: Float64Array, x: number): number => {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

/** Liczba układów znaków z |sumą| ≥ |sumy prawdziwej| (miara: średnia) — „spotkanie w połowie”, bez przeglądania 2^n układów. */
export function meanExtremeCount(x: ArrayLike<number>): number {
  const n = x.length;
  const h = n >> 1;
  const A = halfSums(x, 0, h, bufOf(2 ** h, 0));
  const B = halfSums(x, h, n, bufOf(2 ** (n - h), 1)).sort();
  let total = 0;
  for (let i = 0; i < n; i++) total += x[i];
  const T = Math.abs(total) - tieEps(x);
  if (T <= 0) return 2 ** n;
  let k = 0;
  for (const a of A) k += B.length - lowerBound(B, T - a) + lowerBound(B, -T - a + 1e-12);
  return k;
}

// ───────────────────────────── pułapka 2 i zadanie 3: uczenie się ─────────────────────────────

export const LEARN_VALUES = [0, 0.1, 0.2, 0.3, 0.5];
export const LEARN_WORLDS = 2000;
export const LEARN_THRESHOLD = 0.25;
export const LEARN_EXPECTED = 0.3;
export const STREAM_LEARN = 41;

/**
 * Odsetek alarmów (dokładne odwracanie znaków, średnia, p < 5%) w światach bez efektu buildu, przy każdym efekcie uczenia,
 * na wspólnych liczbach losowych. `fixed` — drugi pomiar zawsze później (uczenie skraca „po”); `random` — losowa
 * kolejność buildów u gracza (uczenie skraca ten pomiar, który był drugi).
 */
export function learningRates(rng: Rng, worlds = LEARN_WORLDS): { fixed: number[]; random: number[] } {
  const hitsF = LEARN_VALUES.map(() => 0);
  const hitsR = LEARN_VALUES.map(() => 0);
  const z = new Float64Array(N);
  const o = new Float64Array(N);
  const x = new Float64Array(N);
  const limit = ALPHA * LAYOUTS;
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < N; i++) {
      z[i] = rng.normal(0, DIFF_SD);
      o[i] = rng.bool(0.5) ? 1 : -1;
    }
    LEARN_VALUES.forEach((L, k) => {
      for (let i = 0; i < N; i++) x[i] = z[i] - L;
      if (meanExtremeCount(x) < limit) hitsF[k]++;
      for (let i = 0; i < N; i++) x[i] = z[i] - L * o[i];
      if (meanExtremeCount(x) < limit) hitsR[k]++;
    });
  }
  return { fixed: hitsF.map((h) => h / worlds), random: hitsR.map((h) => h / worlds) };
}

const LEARN_MEMO = new Map<number, { fixed: number[]; random: number[] }>();
/** Odsetki dla ziarna (te same w pułapce 2 i zadaniu 3). */
export function learningFor(seed: number, rng: () => Rng): { fixed: number[]; random: number[] } {
  let r = LEARN_MEMO.get(seed);
  if (!r) {
    r = learningRates(rng());
    LEARN_MEMO.set(seed, r);
  }
  return r;
}

// ───────────────────────────── pułapka 1: trzy miary, najmniejsze p ─────────────────────────────

export const PICK_N = 30;
export const PICK_WORLDS = 2000;
/** Co ile światów akcja pułapki 1 oddaje stan (porcja < 50 ms). */
export const PICK_CHUNK = 40;
export const PICK_FLIPS = 199;
/** Udział par z tygodniem przycięć (w losowym z dwóch tygodni) i ich dodatek (ms). */
export const PICK_SPIKE_SHARE = 0.15;
export const PICK_SPIKE = 5;
export const STREAM_PICK = 51;
const PICK_FNS: SortedFn[] = [meanS, medianS, trimS(TRIM)];

/** Jeden świat bez efektu: alarm (p < 5%) dla średniej, mediany, ucinanej i dla najmniejszego z trzech p. */
export function pickWorld(rng: Rng): boolean[] {
  const d = Array.from({ length: PICK_N }, () => rng.normal(0, DIFF_SD) + (rng.float() < PICK_SPIKE_SHARE ? (rng.bool(0.5) ? PICK_SPIKE : -PICK_SPIKE) : 0));
  const { obs, values } = flipValues(d, PICK_FNS, { B: PICK_FLIPS, rng });
  const eps = tieEps(d);
  const ps = obs.map((o, j) => (countExtreme(values[j], o, eps) + 1) / (PICK_FLIPS + 1));
  const alarms = ps.map((p) => p < ALPHA + 1e-12);
  return [...alarms, Math.min(...ps) < ALPHA + 1e-12];
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1: cztery pary. */
export const Z1 = [-1.0, -0.6, -0.2, 0.4];
export const sumOf = (v: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i];
  return s;
};
export const Z1_RESULT = signFlipTest(Z1, { exact: true, statistic: sumOf });

/** Zadanie 2 (znajdź błąd): liczby notatki. */
export const NOTE = { players: 20, flips: 10_000, extreme: 3 };
