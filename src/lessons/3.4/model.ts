/**
 * Lekcja 3.4 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Pula: 60 sesji z Warsztatu, dokładnie 12 z awarią (generator sesji w trybie `exact`, ziarno wybiera
 * tylko KTÓRE). Losowanie bez zwracania = tasowanie Fishera–Yatesa (`Rng.shuffle`) i pierwsze n pozycji;
 * ze zwracaniem = n niezależnych numerów z puli. Rachunki bez losowania — src/stats/dist.ts
 * (hypergeometricDist, binomialPmf, binomialSf) i src/stats/prob.ts (choose).
 */
import type { Env } from '../../engine/types';
import { binomialPmf, binomialSf, hypergeometricDist, type DiscreteDistribution } from '../../stats/dist';
import { choose } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { generateSessions } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Udział sesji z awarią w puli (wczoraj w Warsztacie). */
export const P0 = 0.2;
/** Wielkość puli, wielkość próby, liczba powtórzeń przeglądu (krok 2), próg z pytania. */
export const N0 = 60;
export const K0 = Math.round(N0 * P0);
export const n0 = 20;
export const REPS = 1000;
export const K_TAIL = 6;
/** Predykcja kroku 1: tyle pierwszych losowań z awarią z rzędu. */
export const FIRST_CRASHES = 5;
/** Krok 2: słupek liczony wzorem. */
export const K_BAR = 4;
/** Krok 5: druga, duża pula (ten sam udział awarii). */
export const N_BIG = 2000;
/** Pułapka 2: ogromna pula i wartości suwaka n. */
export const N_HUGE = 10000;
export const HUGE_N_VALUES = [20, 50, 100, 200, 500, 1000, 2000, 5000, 9000];
/** Zadanie 2: pary (próba, pula). */
export const CHOICE_CASES = { a: [20, 60], b: [20, 2000], c: [50, 100], d: [5, 10] } as const;

/** Suwaki piaskownicy. */
export const SB = { nMin: 10, nMax: 500, repsValues: [100, 200, 500, 1000, 2000, 5000] };

/** Ziarno domyślne — dobrane skryptem (tests/lessons/3.4.test.ts, „przebieg domyślny"). */
export const DEFAULT_SEED = 119;

/** Strumienie generatora. */
export const STREAM_POOL = 0;
export const STREAM_ORDER = 1;
export const STREAM_REPS = 2;
export const STREAM_SB = 3;
export const STREAM_TASK = 30;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['losowanie', 'tysiac', 'rozrzut', 'odpowiedz', 'czesc', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── pula i losowanie ─────────────────────────────

/** Pula N sesji z dokładnie round(N × p) awariami (1 = awaria); losowe tylko, które. */
export function drawPool(N: number, p: number, rng: Rng): Uint8Array {
  // jedna klasa sprzętu: jedna grupa, więc awarii jest dokładnie round(N × p) (przy kilku klasach zaokrąglenia by się sumowały)
  return generateSessions({ sessions: N, mode: 'exact', hardwareShares: [0, 0, 1], crashChance: [p, p, p] }, rng).crash;
}

/** Losowa kolejność wszystkich N numerów puli (tasowanie Fishera–Yatesa). */
export function shuffledOrder(N: number, rng: Rng): number[] {
  return rng.shuffle(Array.from({ length: N }, (_, i) => i));
}

/** Jeden przegląd: numery n sesji. Bez zwracania — pierwsze n po tasowaniu; ze zwracaniem — n losowań z całej puli. */
export function drawSample(N: number, n: number, replace: boolean, rng: Rng): number[] {
  if (replace) return Array.from({ length: n }, () => rng.int(0, N - 1));
  return shuffledOrder(N, rng).slice(0, n);
}

export interface Reviews {
  /** Liczba sesji z awarią w każdym przeglądzie. */
  counts: number[];
  /** Liczba różnych sesji w każdym przeglądzie (przy losowaniu bez zwracania zawsze n). */
  distinct: number[];
}

/** `reps` przeglądów po n sesji z puli `pool` (jeden strumień, przeglądy po kolei). */
export function runReviews(pool: ArrayLike<number>, n: number, reps: number, replace: boolean, rng: Rng): Reviews {
  const counts: number[] = [];
  const distinct: number[] = [];
  for (let r = 0; r < reps; r++) {
    const idx = drawSample(pool.length, n, replace, rng);
    let c = 0;
    for (const i of idx) c += pool[i];
    counts.push(c);
    distinct.push(replace ? new Set(idx).size : n);
  }
  return { counts, distinct };
}

/** Pula i przeglądy z kroków (te same w piaskownicy przy ustawieniach domyślnych). */
export const lessonPool = (env: Env): Uint8Array => drawPool(N0, P0, env.rng(STREAM_POOL));

/** Ile przeglądów dało każdą liczbę awarii 0…kMax. */
export function binTotals(counts: readonly number[], kMax: number): number[] {
  const out: number[] = new Array(kMax + 1).fill(0);
  for (const c of counts) if (c <= kMax) out[c] += 1;
  return out;
}

/** Średnia i odchylenie (dzielenie przez liczbę przeglądów). */
export function dataStats(xs: readonly number[]): { mean: number; sd: number; sum: number } {
  const n = xs.length;
  const sum = xs.reduce((a, b) => a + b, 0);
  const mean = n > 0 ? sum / n : 0;
  const v = n > 0 ? xs.reduce((a, x) => a + (x - mean) ** 2, 0) / n : 0;
  return { mean, sd: Math.sqrt(v), sum };
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

const hyperCache = new Map<string, DiscreteDistribution>();
/** Rozkład hipergeometryczny: pula N, wyróżnione K, próba n (obiekty trzymane w pamięci podręcznej). */
export function hyper(N: number, K: number, n: number): DiscreteDistribution {
  const key = `${N}/${K}/${n}`;
  let d = hyperCache.get(key);
  if (!d) {
    d = hypergeometricDist(N, K, n);
    if (hyperCache.size > 400) hyperCache.clear();
    hyperCache.set(key, d);
  }
  return d;
}
export const hyperPmf = (k: number, N: number, K: number, n: number): number => (k < 0 || k > n ? 0 : hyper(N, K, n).density(k));
/** Szansa co najmniej k wyróżnionych bez zwracania. */
export const hyperAtLeast = (k: number, N: number, K: number, n: number): number => (k <= 0 ? 1 : k > Math.min(n, K) ? 0 : hyper(N, K, n).sf(k - 1));
export const binPmf = (k: number, n: number, p: number): number => binomialPmf(k, n, p);
export const binAtLeast = (k: number, n: number, p: number): number => (k <= 0 ? 1 : k > n ? 0 : binomialSf(k - 1, n, p));

/** Średnia liczby wyróżnionych: n × K / N (w obu modelach). */
export const meanOf = (N: number, K: number, n: number): number => (N > 0 ? (n * K) / N : 0);
/** Odchylenie dwumianowe: pierwiastek z (n × p × (1 − p)), p = K / N. */
export const binSd = (N: number, K: number, n: number): number => {
  const p = N > 0 ? K / N : 0;
  return Math.sqrt(n * p * (1 - p));
};
/** Czynnik części puli: pierwiastek z ((N − n) / (N − 1)); przy N = 1 — 0 (jedna sesja, brak rozrzutu). */
export const factor = (N: number, n: number): number => (N > 1 ? Math.sqrt(Math.max(0, N - n) / (N - 1)) : 0);
export const hyperSd = (N: number, K: number, n: number): number => binSd(N, K, n) * factor(N, n);

/** Szansa awarii w następnym losowaniu po wyjęciu `taken` sesji, w tym `crashes` z awarią. */
export const nextChance = (crashes: number, taken: number, N: number = N0, K: number = K0): number => (N - taken > 0 ? (K - crashes) / (N - taken) : 0);

/** Liczba kombinacji (dokładna do 2^53). */
export const comb = (n: number, k: number): number => choose(n, k);

/** Średnia liczba powtórzonych sesji przy losowaniu ze zwracaniem: n − N × (1 − (1 − 1/N)^n). */
export const expectedRepeats = (N: number, n: number): number => n - N * (1 - (1 - 1 / N) ** n);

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

/** Zaokrąglenie do d miejsc (do składania rachunku z pokazanych liczb). */
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1: 30 nagrań, 6 z usterką, recenzent ogląda 10. */
export const Z1 = { N: 30, K: 6, n: 10 };
/** Zadanie 3: pula 50, 10 z awarią, 400 przeglądów po 15 sesji; tolerancja średniej. */
export const Z3 = { N: 50, K: 10, n: 15, reps: 400, tol: 0.1, start: 5 };
/** Zadanie 4: liczby ze scenariuszy. */
export const Z4 = { testers: 40, interview: 10, sessions: 2_000_000, draws: 10 };

/** Liczby słownie (porządkowe, do predykcji kroku 1). */
const ORDINAL_F: Record<number, string> = { 6: 'szósta' };
export function porzadkowa(n: number): string {
  const w = ORDINAL_F[n];
  if (!w) throw new Error(`Lekcja 3.4: brak liczebnika porządkowego ${n}`);
  return w;
}
