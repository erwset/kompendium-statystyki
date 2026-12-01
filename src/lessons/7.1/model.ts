/**
 * Lekcja 7.1 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Prawda o świecie (efekt buildu −1,8 ms, rozrzut sesji, przełączniki psucia danych) pochodzi ze
 * src/world; test permutacyjny, wartość p i seria eksperymentów — ze src/stats/permutation.ts.
 * Tu leżą tylko stałe przebiegu lekcji (ile tasowań, ile losowań bootstrapu, numery strumieni)
 * i drobne funkcje, które składają te klocki.
 */
import type { Env } from '../../engine/types';
import { fmtFixed, parseNumber } from '../../engine/format';
import { percentile, sum } from '../../stats/describe';
import { countExtreme, groupStatistic, permutationTest, pValueFromCount, shuffledLabels, type Statistic } from '../../stats/permutation';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, generateBeforeAfter, type BeforeAfterConfig } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Sesji w każdej grupie (z opisu świata). */
export const PER_GROUP = DEFAULT_BEFORE_AFTER.sessionsPerGroup;
/** Wersje buildu [przed, po]. */
export const BUILDS = DEFAULT_BEFORE_AFTER.builds;
/** Krok 5: tyle tasowań liczymy (raz, w apply). */
export const RESAMPLES = 10_000;
/** Krok 4: tyle pierwszych tasowań pokazujemy powoli, klocek po klocku. */
export const SLOW_SHUFFLES = 10;
/** Krok 5: liczby tasowań, przy których zatrzymuje się animacja histogramu. */
export const SHUFFLE_MILESTONES: readonly number[] = [SLOW_SHUFFLES, 1000, RESAMPLES];
/** Krok 9: tyle losowań ze zwracaniem (bootstrap). */
export const BOOT_DRAWS = 2000;
/** Krok 9: poziom przedziału w procentach (środkowe 95% wyników bootstrapu). */
export const CI_LEVEL = 95;
/** Próg „istotności” używany w trybie „100 eksperymentów”. */
export const ALPHA = 0.05;
/** Krok 5: środkowa część różnic z tasowań, której szerokość mierzymy (w procentach). */
export const MIDDLE = 95;

/**
 * Liczba z pytania w planie lekcji („średni czas klatki spadł o 1,8 ms”). Pytanie lekcji liczy tę liczbę
 * na żywo ze stanu; ziarno domyślne jest dobrane tak, żeby wyszło właśnie tyle (test „przebieg domyślny”).
 */
export const PLAN_DROP_MS = 1.8;

/** Kolejność kroków (lesson.ts sprawdza zgodność) — teksty biorą stąd numery kroków. */
export const STEP_ORDER = ['dane', 'sceptyk', 'jedno', 'dziesiec', 'tysiace', 'p', 'strony', 'znaczenie', 'przedzial', 'miara'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Strumienie generatora. */
export const STREAM_DATA = 1;
export const STREAM_SHUFFLE = 2;
export const STREAM_BOOT = 3;

// ───────────────────────────── miary ─────────────────────────────

/**
 * Poziom percentyla w mierze 'p95' (w procentach). Miarę liczy src/stats/permutation.ts ('p95' = 95. percentyl);
 * stała służy tekstom, a test lekcji pilnuje, że oba poziomy są te same.
 */
export const PERCENTILE = 95;

export type Measure = 'mean' | 'median' | 'p95';
export const MEASURES: readonly Measure[] = ['mean', 'median', 'p95'];

export function isMeasure(v: unknown): v is Measure {
  return v === 'mean' || v === 'median' || v === 'p95';
}

/** Miara jednej grupy wartości (na kopii — wejście zostaje nietknięte). */
export function measureOf(values: ArrayLike<number>, measure: Measure): number {
  return groupStatistic(values, measure as Statistic);
}

// ───────────────────────────── dane ─────────────────────────────

/** Sesje porównania: wartości „przed” na pozycjach 0…perGroup−1, „po” — dalej. */
export interface Sessions {
  /** Średni czas klatki sesji (ms). */
  values: Float64Array;
  perGroup: number;
  /** Klasa sprzętu: 0 słaby, 1 średni, 2 mocny. */
  hardware: Uint8Array;
  /** Dzień tygodnia: 0 poniedziałek … 6 niedziela. */
  weekday: Uint8Array;
  /** Dzień liczony od wdrożenia (ujemny = przed). */
  day: Int16Array;
}

export function sessionsFrom(config: Partial<BeforeAfterConfig>, rng: Rng): Sessions {
  const d = generateBeforeAfter(config, rng);
  return { values: d.frameMs, perGroup: d.perGroup, hardware: d.hardware, weekday: d.weekday, day: d.day };
}

/** Dane lekcji: 40 sesji przed i 40 po, ustawienia domyślne świata (efekt buildu −1,8 ms). */
export function lessonSessions(env: Env): Sessions {
  return sessionsFrom({}, env.rng(STREAM_DATA));
}

export const beforeOf = (s: Pick<Sessions, 'values' | 'perGroup'>): Float64Array => s.values.subarray(0, s.perGroup);
export const afterOf = (s: Pick<Sessions, 'values' | 'perGroup'>): Float64Array => s.values.subarray(s.perGroup);

/** Prawdziwe etykiety: 0 = „przed”, 1 = „po”. */
export function trueLabels(n: number, perGroup: number): Uint8Array {
  const out = new Uint8Array(n);
  out.fill(1, perGroup);
  return out;
}

/** Wartości z etykietą `group` (0 = „przed”, 1 = „po”), w kolejności sesji. */
export function pick(values: ArrayLike<number>, labels: ArrayLike<number>, group: 0 | 1): Float64Array {
  const out: number[] = [];
  for (let i = 0; i < values.length; i++) if (labels[i] === group) out.push(values[i]);
  return Float64Array.from(out);
}

/** Różnica miar dla podanego przydziału etykiet: miara(„po”) − miara(„przed”). */
export function labelDiff(values: ArrayLike<number>, labels: ArrayLike<number>, measure: Measure = 'mean'): number {
  return measureOf(pick(values, labels, 1), measure) - measureOf(pick(values, labels, 0), measure);
}

/**
 * Etykiety pierwszych `count` tasowań. Ten sam strumień co test w kroku 5, więc tasowanie numer k
 * to dokładnie to, z którego powstała różnica numer k w histogramie (permutation.ts: shuffledLabels).
 */
export function shuffleLabels(env: Env, count: number, perGroup: number): Uint8Array[] {
  const rng = env.rng(STREAM_SHUFFLE);
  const out: Uint8Array[] = [];
  for (let k = 0; k < count; k++) out.push(shuffledLabels(perGroup, perGroup, rng));
  return out;
}

// ───────────────────────────── test ─────────────────────────────

/** Wynik testu zapisany w stanie (zwykłe dane). */
export interface TestResult {
  measure: Measure;
  observed: number;
  /** Różnice z tasowań w kolejności powstawania. */
  diffs: Float64Array;
  /** Tasowania co najmniej tak skrajne (dwustronnie: |różnica| ≥ |zaobserwowana|). */
  extreme: number;
  pValue: number;
  /** Tolerancja remisów (permutation.ts). */
  tolerance: number;
}

/** Test permutacyjny dla danych lekcji: `resamples` tasowań ze strumienia `stream`. */
export function runTest(
  values: ArrayLike<number>,
  perGroup: number,
  measure: Measure,
  rng: Rng,
  resamples: number = RESAMPLES,
  units?: { before: ArrayLike<number>; after: ArrayLike<number> },
): TestResult {
  const arr = Float64Array.from(values as ArrayLike<number>);
  const r = permutationTest(arr.subarray(0, perGroup), arr.subarray(perGroup), { rng, resamples, statistic: measure as Statistic, units });
  return { measure, observed: r.observed, diffs: r.diffs, extreme: r.extreme, pValue: r.pValue, tolerance: r.tolerance };
}

export interface TailCounts {
  /** Tasowania z różnicą ≤ zaobserwowanej („po” mniejsze — „lepiej”). */
  less: number;
  /** Tasowania z różnicą ≥ zaobserwowanej. */
  greater: number;
  /** Tasowania z |różnicą| ≥ |zaobserwowanej| („inaczej”). */
  two: number;
  /** Ile tasowań wzięto pod uwagę. */
  resamples: number;
}

/** Zliczenia w ogonach dla pierwszych `first` tasowań (tolerancja remisów jak w teście). */
export function tails(t: TestResult, first: number = t.diffs.length): TailCounts {
  const k = Math.min(first, t.diffs.length);
  return {
    less: countExtreme(t.diffs, t.observed, 'less', k, t.tolerance),
    greater: countExtreme(t.diffs, t.observed, 'greater', k, t.tolerance),
    two: countExtreme(t.diffs, t.observed, 'two-sided', k, t.tolerance),
    resamples: k,
  };
}

/** Wartość p jednostronna „lepiej” (po mniejsze niż przed). */
export function pLess(t: TestResult): number {
  const c = tails(t);
  return pValueFromCount(c.less, c.resamples);
}

/**
 * Szerokość histogramu „bez losowania” (na skróty): typowa różnica z tasowań przy średniej
 *   = rozrzut wszystkich wartości × pierwiastek z (1 / liczba przed + 1 / liczba po).
 * Używana tylko do ustawienia osi histogramu, zanim tasowania istnieją.
 */
export function shuffleSpreadGuess(values: ArrayLike<number>, perGroup: number): number {
  const n = values.length;
  const m = sum(values) / n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (values[i] - m) * (values[i] - m);
  const sdAll = Math.sqrt(ss / n);
  return sdAll * Math.sqrt(1 / perGroup + 1 / (n - perGroup));
}

/** Granice środkowych `level` procent różnic. */
export function middleRange(diffs: ArrayLike<number>, level: number = MIDDLE): { lo: number; hi: number } {
  const tail = (100 - level) / 2;
  return { lo: percentile(diffs, tail), hi: percentile(diffs, 100 - tail) };
}

// ───────────────────────────── bootstrap (krok 9) ─────────────────────────────

/**
 * Bootstrap różnicy miar: losujemy ze zwracaniem tyle sesji „przed”, ile ich było, i tyle sesji „po”,
 * liczymy różnicę miar; powtarzamy `draws` razy. Każda grupa losowana osobno — liczebności zostają.
 */
export function bootstrapDiffs(before: ArrayLike<number>, after: ArrayLike<number>, rng: Rng, draws: number = BOOT_DRAWS, measure: Measure = 'mean'): Float64Array {
  const out = new Float64Array(draws);
  const a = new Float64Array(before.length);
  const b = new Float64Array(after.length);
  for (let r = 0; r < draws; r++) {
    for (let i = 0; i < a.length; i++) a[i] = before[rng.int(0, before.length - 1)];
    for (let i = 0; i < b.length; i++) b[i] = after[rng.int(0, after.length - 1)];
    out[r] = measureOf(b, measure) - measureOf(a, measure);
  }
  return out;
}

/** Przedział z percentyli: środkowe `level` procent wyników bootstrapu. */
export function bootInterval(diffs: ArrayLike<number>, level: number = CI_LEVEL): { lo: number; hi: number } {
  return middleRange(diffs, level);
}

// ───────────────────────────── liczby pokazywane ─────────────────────────────

/** Liczba dokładnie taka, jaką pokazuje ekran przy `digits` miejscach (do rachunków „z pokazanych liczb”). */
export function shownValue(x: number, digits: number): number {
  return parseNumber(fmtFixed(x, digits)) ?? NaN;
}

export interface ShownMean {
  /** Suma z dwoma miejscami — tak, jak na ekranie. */
  sum: number;
  n: number;
  /** Średnia = pokazana suma / liczba, z dwoma miejscami. */
  mean: number;
}

/** Średnia do wzoru słownego: składniki i wynik takie, jak na ekranie (2 miejsca po przecinku). */
export function shownMean(values: ArrayLike<number>): ShownMean {
  const s = shownValue(sum(values), 2);
  return { sum: s, n: values.length, mean: shownValue(s / values.length, 2) };
}

/** Miara z dwoma miejscami (dla średniej — z pokazanej sumy, żeby rachunek na ekranie się zgadzał). */
export function shownMeasure(values: ArrayLike<number>, measure: Measure): number {
  return measure === 'mean' ? shownMean(values).mean : shownValue(measureOf(values, measure), 2);
}

/** Pokazana różnica = pokazana miara „po” − pokazana miara „przed” (odejmowanie liczb z ekranu). */
export function shownDiff(values: ArrayLike<number>, labels: ArrayLike<number>, measure: Measure): number {
  const d = shownMeasure(pick(values, labels, 1), measure) - shownMeasure(pick(values, labels, 0), measure);
  return shownValue(d, 2);
}

/** Ile cyfr ma liczba wszystkich podziałów 80 sesji na 40 i 40 (bez liczenia jej samej — za duża). */
export function partitionDigits(n: number, k: number): number {
  let log = 0;
  for (let i = 1; i <= k; i++) log += Math.log10(n - k + i) - Math.log10(i);
  return Math.floor(log) + 1;
}

/**
 * Kwantyl rozkładu normalnego (liczba, poniżej której leży część `p` dzwonu) — przez bisekcję na normalCdf.
 * Potrzebny tylko w podpowiedziach „rachunek dla orientacji”.
 */
export function normalQuantile(p: number): number {
  let lo = -10;
  let hi = 10;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (normalCdf(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
