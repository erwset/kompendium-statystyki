/**
 * Lekcja 4.15 — model: stałe, przerwany Fisher–Yates ze śladem, zbiornik i metody porównawcze,
 * dokładne szanse i symulacje (z pamięcią podręczną). Bez tekstów.
 * Zgłoszenia mają numery od 1 (pierwsze w godzinie = 1); w kodzie tablice liczone od 0.
 */
import type { Env } from '../../engine/types';
import { randomBelow, reservoirSample } from '../../stats/generators';
import type { Rng } from '../../stats/rng';

/** Krok 1: wybór POP_K z POP_N sesji. */
export const POP_N = 40, POP_K = 5;
/** Zbiornik serwera: pojemność K, godzina z N_HOUR (wariant N_HOUR2) zgłoszeń; N_LOW — spokojna godzina. */
export const K = 10, N_HOUR = 1000, N_HOUR2 = 2000, N_LOW = 300;
/** Krok 3: mały zbiornik na scenie. */
export const TOY_K = 3, TOY_K_MAX = 10, TOY_N = 30;
/** Krok 4: przykładowe późne zgłoszenie. */
export const LATE = 500;
/** Krok 5: liczba symulowanych godzin, koszyki histogramu, porcje animacji. */
export const HOURS = 2000, BINS = 20, CHECKPOINTS = 10;
const TWO32 = 4294967296;
/** Zła metoda „nowe z szansą 1/2". */
export const HALF = 0.5;
/** Pułapka 1: godzina z wdrożeniem. */
export const EARLY = 600, LATE_BURST = 400, DEPLOY_MIN = 50, HOUR_MIN = 60;
/** Pułapka 2: kilka godzin metodą „każde z szansą 1%". */
export const TRAP_HOURS = 12;
/** Zadania 1 i 2: numer zgłoszenia i długość godziny, których lekcja nie liczy wcześniej. */
export const Z1_ITEM = 400, Z2_N = 2500;

export const STREAM_FY = 1, STREAM_TOY = 2, STREAM_SIM = 3, STREAM_SANDBOX = 4, STREAM_LIVE = 5;
export const STREAM_TRAP1 = 6, STREAM_TRAP2 = 7, STREAM_TRAP3 = 8, STREAM_TASK = 9;
export const DEFAULT_SEED_X = 41;

export const STEP_ORDER = ['kzn', 'strumien', 'zbiornik', 'rowno', 'symulacja', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────── k z n, gdy n jest znane ─────────

export interface Swap { i: number; j: number }

/**
 * Przerwany Fisher–Yates od przodu (jak sampleIndices): na pozycję i losujemy j z i … n − 1 i zamieniamy.
 * Zwraca ślad zamian i wylosowane numery (od 0). Zużycie źródła identyczne z sampleIndices.
 */
export function partialFisherYates(n: number, k: number, src: Rng): { swaps: Swap[]; picks: number[] } {
  const a = Array.from({ length: n }, (_, i) => i), swaps: Swap[] = [], picks: number[] = [];
  for (let i = 0; i < k; i++) {
    const j = i + randomBelow(src, n - i);
    [a[i], a[j]] = [a[j], a[i]];
    swaps.push({ i, j });
    picks.push(a[i]);
  }
  return { swaps, picks };
}

/** Ułożenie po pierwszych `upTo` zamianach. */
export function applySwaps(n: number, swaps: readonly Swap[], upTo = swaps.length): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let s = 0; s < upTo; s++) {
    const { i, j } = swaps[s];
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Liczba podzbiorów k-elementowych: n × (n − 1) × … × (n − k + 1) / (k × … × 1). */
export function subsets(n: number, k: number): number {
  let num = 1, den = 1;
  for (let s = 0; s < k; s++) { num *= n - s; den *= s + 1; }
  return num / den;
}
export const falling = (n: number, k: number): number => Array.from({ length: k }, (_, s) => n - s).reduce((a, b) => a * b, 1);
export const factorial = (k: number): number => falling(k, k);

// ───────── zbiornik i złe pomysły ─────────

export type Method = 'zbiornik' | 'pierwsze' | 'kazdy' | 'polowa';

/** Szansa wejścia zgłoszenia numer i (od 1) do zbiornika pojemności k w chwili, gdy przychodzi. */
export const entryChance = (k: number, i: number): number => Math.min(1, k / i);

/**
 * Dokładna szansa, że zgłoszenie numer i (od 1) jest wśród zachowanych na końcu strumienia n zgłoszeń.
 * `p` — szansa metody „każde z szansą p".
 */
export function endChance(method: Method, k: number, n: number, i: number, p = 0): number {
  if (i < 1 || i > n) return 0;
  switch (method) {
    case 'zbiornik': return Math.min(1, k / n);
    case 'pierwsze': return i <= k ? 1 : 0;
    case 'kazdy': return p;
    case 'polowa': {
      const stay = 1 - HALF / k; // następne zgłoszenie wchodzi z szansą 1/2 i trafia akurat w to miejsce z szansą 1/k
      return i <= k ? stay ** Math.max(0, n - k) : HALF * stay ** (n - i);
    }
  }
}

/**
 * Jedna godzina wybraną metodą. `slots` (długość ≥ k) dostaje numery zachowanych (od 1); zwraca ich liczbę.
 * Zbiornik: ten sam przepis co reservoirSample (losowanie z 0 … i − 1, miejsce = wynik, gdy < k).
 * „Każde z szansą p" może zachować więcej niż k — wtedy `extra` dostaje nadmiar.
 */
export function runHour(method: Method, k: number, n: number, src: Rng, slots: Int32Array, p = 0, extra?: number[]): number {
  if (method === 'kazdy') {
    let c = 0;
    for (let i = 1; i <= n; i++) {
      if (src.float() < p) {
        if (c < slots.length) slots[c] = i; else extra?.push(i);
        c++;
      }
    }
    return c;
  }
  const fill = Math.min(k, n);
  for (let i = 1; i <= fill; i++) slots[i - 1] = i;
  if (method === 'pierwsze') return fill;
  if (method === 'zbiornik') {
    for (let i = k + 1; i <= n; i++) {
      // randomBelow(src, i) wpisane w pętlę (ta sama metoda odrzucania, to samo zużycie źródła) — szybciej
      const thr = (TWO32 - i) % i;
      let r = src.next();
      while (r < thr) r = src.next();
      const j = r % i;
      if (j < k) slots[j] = i;
    }
  } else {
    for (let i = k + 1; i <= n; i++) if (src.float() < HALF) slots[randomBelow(src, k)] = i;
  }
  return fill;
}

export interface Sim {
  /** Ile razy każdy numer (indeks 0 = numer 1) był wśród zachowanych na końcu godziny. */
  counts: number[];
  /** Skumulowane sumy koszyków po kolejnych porcjach godzin (dla animacji i histogramu). */
  binsAt: number[][];
  hours: number;
  /** Ostatnia godzina: zachowane numery i ich liczba. */
  lastKept: number[];
}

/** Granice koszyków: koszyk b obejmuje numery od binLo(b) do binHi(b) włącznie. */
export const binCount = (n: number): number => Math.min(BINS, n);
export const binLo = (b: number, n: number): number => Math.floor((b * n) / binCount(n)) + 1;
export const binHi = (b: number, n: number): number => Math.floor(((b + 1) * n) / binCount(n));

export function simulate(method: Method, k: number, n: number, hours: number, src: Rng, p = 0, parts = 1): Sim {
  const counts = new Array<number>(n).fill(0), binsAt: number[][] = [];
  const slots = new Int32Array(Math.max(k, 1)), nb = binCount(n);
  let lastKept: number[] = [];
  let done = 0;
  for (let part = 0; part < parts; part++) {
    const until = Math.round((hours * (part + 1)) / parts);
    for (; done < until; done++) {
      const extra: number[] = [];
      const c = runHour(method, k, n, src, slots, p, extra);
      const kept = [...slots.slice(0, Math.min(c, slots.length)), ...extra];
      for (const x of kept) counts[x - 1]++;
      if (done === hours - 1) lastKept = kept;
    }
    binsAt.push(Array.from({ length: nb }, (_, b) => {
      let s = 0;
      for (let x = binLo(b, n); x <= binHi(b, n); x++) s += counts[x - 1];
      return s;
    }));
  }
  return { counts, binsAt, hours, lastKept };
}

const cache = new Map<string, Sim>();
export function simulateCached(env: Env, stream: number, method: Method, k: number, n: number, hours: number, p = 0, parts = 1): Sim {
  const key = `${env.seed}|${stream}|${method}|${k}|${n}|${hours}|${p}|${parts}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = simulate(method, k, n, hours, env.rng(stream), p, parts);
    if (cache.size > 60) cache.clear();
    cache.set(key, hit);
  }
  return hit;
}

/** Średnia liczba zachowań na numer w koszyku b. */
export const binMean = (bins: readonly number[], b: number, n: number): number => bins[b] / (binHi(b, n) - binLo(b, n) + 1);

/** Najmniejsza i największa liczba zachowań pojedynczego numeru (wszystkie remisy zebrane). */
export function extremes(counts: readonly number[]): { min: number; max: number; minAt: number[]; maxAt: number[] } {
  const min = Math.min(...counts), max = Math.max(...counts);
  const at = (v: number): number[] => counts.flatMap((c, i) => (c === v ? [i + 1] : []));
  return { min, max, minAt: at(min), maxAt: at(max) };
}

/** Krok 3: ślad zbiornika na numerach 1 … n. */
export const toyTrace = (k: number, n: number, src: Rng) => reservoirSample(Array.from({ length: n }, (_, i) => i + 1), k, src, true);

/** Zawartość zbiornika (numery, po miejscach) po pierwszych `upTo` decyzjach śladu. */
export function slotsAfter(decisions: ReadonlyArray<{ item: number; slot: number }>, k: number, upTo: number): number[] {
  const s: number[] = new Array<number>(k).fill(0);
  for (let d = 0; d < upTo; d++) if (decisions[d].slot >= 0) s[decisions[d].slot] = decisions[d].item;
  return s;
}

// ───────── pułapka 1: godzina z wdrożeniem ─────────

/** Minuty nadejścia zgłoszeń (rosnąco): EARLY równo w minutach 0–50, LATE_BURST w minutach 50–60. */
export function deployHour(src: Rng): number[] {
  const a = Array.from({ length: EARLY }, () => src.float() * DEPLOY_MIN).sort((x, y) => x - y);
  const b = Array.from({ length: LATE_BURST }, () => DEPLOY_MIN + src.float() * (HOUR_MIN - DEPLOY_MIN)).sort((x, y) => x - y);
  return [...a, ...b];
}

// ───────── zadanie 1 ─────────

/** Ile razy w `hours` godzinach zgłoszenie numer i weszło do zbiornika w chwili nadejścia (zależy tylko od jego losowania). */
export function entryHits(k: number, i: number, hours: number, src: Rng): number {
  let c = 0;
  for (let h = 0; h < hours; h++) if (i <= k || randomBelow(src, i) < k) c++;
  return c;
}
