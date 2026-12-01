/**
 * Lekcja 3.2 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna rozkładu dwumianowego: jeden dzień = 20 sesji, każda losowana osobno jak w 3.1
 * (liczba z generatora < szansa awarii → awaria). Dni to potomkowie jednego strumienia (`fork`),
 * więc są naprawdę niezależne. Stan przechowuje surowe wyniki sesji (0/1), z nich liczymy wszystko:
 * liczbę awarii dnia (koszyk), ścieżkę kulki przez deskę i stosy w koszykach.
 * Rachunki bez losowania — ze src/stats/dist.ts (binomialPmf, binomialSf).
 */
import type { Env } from '../../engine/types';
import { binomialPmf, binomialSf } from '../../stats/dist';
import { CRASH_CHANCE, HARDWARE_SHARES, sessionsTruth } from '../../world';

// ───────────────────────────── prawda o świecie ─────────────────────────────

/** Odsetek awarii w Arenie w pełnym świecie (0,1515), w lekcji zaokrąglony do całego procentu: 0,15. */
export const CRASH_ALL = sessionsTruth({ hardwareShares: HARDWARE_SHARES, crashChance: CRASH_CHANCE }).crashOverall;
export const P0 = Math.round(CRASH_ALL * 100) / 100;

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Sesji w dziennej próbie (rzędów kołków), dni w pełnym przebiegu, dni „powoli" w kroku 2. */
export const N0 = 20;
export const DAYS = 200;
export const SLOW_DAYS = 10;
/** Dzień z pytania: tyle awarii (próg „co najmniej"). */
export const K_ALARM = 6;
/** Krok 7: cel odchylenia odsetka (połowa obecnego) → potrzebna liczba sesji (4 razy więcej). */
export const N_QUARTER = N0 * 4;
/** Ile miesięcy ma 30 dni (krok 8: „raz na 15 dni, czyli ok. 2 razy w miesiącu"). */
export const MONTH_DAYS = 30;

/** Przykłady z telemetrii (krok 9, zadanie 4): progi i liczby powtórzeń. */
export const EX = { fps: 30, fpsSessions: 100, newUsers: 50, daySessions: 50, entries: 30 };
/** Reguła „średnia ± 2 odchylenia" (zadanie 2). */
export const TWO_SD = 2;

/** Suwaki kroku 5 i piaskownicy. */
export const N_SLIDER = { min: 1, max: 100, step: 1 };
export const P_SLIDER = { min: 0, max: 1, step: 0.01 };
export const SB_DAY_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000];
/** Przełącznik piaskownicy: sesje w paczkach po tyle od jednego użytkownika (wspólny wynik). */
export const PACK = 4;

/** Liczby słownie (tytuł lekcji). */
const WORDS: Record<number, string> = { 6: 'sześć', 20: 'dwadzieścia' };
export function slownie(n: number): string {
  const w = WORDS[n];
  if (!w) throw new Error(`Lekcja 3.2: brak zapisu słownego liczby ${n}`);
  return w;
}

/**
 * Ziarno domyślne, dobrane skryptem: w 200 dniach jest 13 albo 14 dni z co najmniej 6 awariami
 * (średnio 13,5), pierwsze 10 dni nie ma żadnego takiego dnia, a pierwszy dzień ma 2–4 awarie
 * (tests/lessons/3.2.test.ts: „przebieg domyślny").
 */
export const DEFAULT_SEED = 180;

/** Strumienie generatora. */
export const STREAM_DAYS = 0;
export const STREAM_TRAP = 210;
export const STREAM_TASK_RANGE = 310;
export const STREAM_TASK_FIT = 320;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['dzien', 'dziesiec', 'dwiescie', 'slupek', 'ksztalt', 'srednia', 'odsetek', 'odpowiedz', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── maszyna ─────────────────────────────

export interface DrawOptions {
  /** Inna szansa w dniach weekendu (pułapka 1): dzień d (od 0) jest weekendem, gdy d mod 7 ≥ 5. */
  weekend?: { weekday: number; weekend: number };
  /** Sesje w paczkach po tyle od jednego użytkownika: jedna liczba z generatora na paczkę. */
  pack?: number;
}

export const isWeekend = (day: number): boolean => day % 7 >= 5;

/**
 * Wyniki sesji: tablica days × n zer i jedynek (dzień po dniu). Każdy dzień ma własny generator
 * (potomek strumienia), w nim po jednej liczbie na sesję (albo na paczkę sesji).
 */
export function drawSessions(env: Env, days: number, n: number, p: number, stream: number, opts: DrawOptions = {}): Uint8Array {
  const parent = env.rng(stream);
  const out = new Uint8Array(days * n);
  const pack = Math.max(1, opts.pack ?? 1);
  for (let d = 0; d < days; d++) {
    const r = parent.fork();
    const pd = opts.weekend ? (isWeekend(d) ? opts.weekend.weekend : opts.weekend.weekday) : p;
    let v = 0;
    for (let i = 0; i < n; i++) {
      if (i % pack === 0) v = r.float() < pd ? 1 : 0;
      out[d * n + i] = v;
    }
  }
  return out;
}

/** Liczba awarii (sukcesów) w każdym dniu. */
export function dayCounts(flags: ArrayLike<number>, n: number): number[] {
  const days = Math.floor(flags.length / n);
  const out: number[] = new Array(days).fill(0);
  for (let d = 0; d < days; d++) for (let i = 0; i < n; i++) out[d] += flags[d * n + i];
  return out;
}

/** Ile dni wpadło do każdego koszyka 0…n (z pierwszych `upto` dni). */
export function binTotals(counts: readonly number[], n: number, upto: number = counts.length): number[] {
  const out: number[] = new Array(n + 1).fill(0);
  for (let d = 0; d < upto; d++) out[counts[d]] += 1;
  return out;
}

/** Numer kulki w stosie jej koszyka (0 = na dnie): ile wcześniejszych dni wpadło do tego samego koszyka. */
export function stackIndex(counts: readonly number[]): number[] {
  const seen = new Map<number, number>();
  return counts.map((k) => {
    const j = seen.get(k) ?? 0;
    seen.set(k, j + 1);
    return j;
  });
}

/** Wszystkie koszyki z największą liczbą kulek (remisy razem), rosnąco. */
export function topBins(totals: readonly number[]): number[] {
  const top = Math.max(...totals);
  return totals.flatMap((c, k) => (c === top && top > 0 ? [k] : []));
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

export const pmf = (k: number, n: number, p: number): number => binomialPmf(k, n, p);
/** Szansa co najmniej k sukcesów: P(X ≥ k) = sf(k − 1). */
export const atLeast = (k: number, n: number, p: number): number => (k <= 0 ? 1 : binomialSf(k - 1, n, p));
export const theoryMean = (n: number, p: number): number => n * p;
export const theoryVar = (n: number, p: number): number => n * p * (1 - p);
export const theorySd = (n: number, p: number): number => Math.sqrt(theoryVar(n, p));
/** Odchylenie odsetka w próbie n sesji: pierwiastek z (p × (1 − p) / n). */
export const shareSd = (n: number, p: number): number => Math.sqrt((p * (1 - p)) / n);
/** Najwyższy słupek rozkładu (wszystkie remisy). */
export function theoryModes(n: number, p: number): number[] {
  const v = Array.from({ length: n + 1 }, (_, k) => pmf(k, n, p));
  const top = Math.max(...v);
  return v.flatMap((x, k) => (Math.abs(x - top) <= top * 1e-12 ? [k] : []));
}

/** Liczba ścieżek do koszyka k w desce o n rzędach (liczba kombinacji „k z n"). */
export function paths(n: number, k: number): number {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return Math.round(c);
}

/**
 * Najmniej miejsc po przecinku (od `min` do 6), przy których zaokrąglone składniki sumują się
 * do zaokrąglonej sumy — żeby pokazany rachunek był dokładny co do cyfry.
 */
export function sumDigits(terms: readonly number[], min: number): number {
  const total = terms.reduce((a, b) => a + b, 0);
  for (let d = min; d < 6; d++) {
    const f = 10 ** d;
    const shown = terms.reduce((a, b) => a + Math.round(b * f), 0);
    if (shown === Math.round(total * f)) return d;
  }
  return 6;
}

/** Średnia i odchylenie (dzielenie przez liczbę dni) z liczb awarii. */
export function dataStats(counts: readonly number[]): { mean: number; sd: number; sum: number } {
  const n = counts.length;
  const sum = counts.reduce((a, b) => a + b, 0);
  const mean = n > 0 ? sum / n : 0;
  const v = n > 0 ? counts.reduce((a, x) => a + (x - mean) ** 2, 0) / n : 0;
  return { mean, sd: Math.sqrt(v), sum };
}

// ───────────────────────────── pułapka 1: weekendy ─────────────────────────────

export const WEEKEND = { weekday: 0.11, weekend: 0.25, weekdays: 5, weekendDays: 2 };
/** Średnia szansa w tygodniu — ma wyjść P0. */
export const WEEK_MEAN = (WEEKEND.weekdays * WEEKEND.weekday + WEEKEND.weekendDays * WEEKEND.weekend) / (WEEKEND.weekdays + WEEKEND.weekendDays);

/** Rozkład liczby awarii w losowym dniu tygodnia: mieszanka dwóch dwumianowych (wagi 5/7 i 2/7). */
export function weekPmf(n: number = N0): number[] {
  const w = WEEKEND.weekdays + WEEKEND.weekendDays;
  return Array.from({ length: n + 1 }, (_, k) => (WEEKEND.weekdays * pmf(k, n, WEEKEND.weekday) + WEEKEND.weekendDays * pmf(k, n, WEEKEND.weekend)) / w);
}
export function weekTheory(n: number = N0): { sd: number; atLeast: number } {
  const v = weekPmf(n);
  const m = v.reduce((a, x, k) => a + x * k, 0);
  const sd = Math.sqrt(v.reduce((a, x, k) => a + x * (k - m) ** 2, 0));
  return { sd, atLeast: v.slice(K_ALARM).reduce((a, b) => a + b, 0) };
}

// ───────────────────────────── pułapka 2: dzwon ─────────────────────────────

/** Odległość dnia z pytania od średniej w odchyleniach: (6 − 3) / 1,597. */
export const Z_ALARM = (K_ALARM - theoryMean(N0, P0)) / theorySd(N0, P0);
export const BELL_N_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000];
/** Próg przy innym n: ta sama odległość od średniej w odchyleniach, w górę do liczby całkowitej. */
export const bellThreshold = (n: number, p: number = P0): number => Math.ceil(theoryMean(n, p) + Z_ALARM * theorySd(n, p) - 1e-9);
