/**
 * Lekcja 5.22 — model: „Miesiąc Stacji” jako liczniki (nie 18,9 mln wierszy), losowania liczb w próbie,
 * błędy standardowe oszacowania liczby (próba zdarzeń i próba sesji), zakresy, symulacje 1 000 podpróbek.
 * Bez tekstów.
 */
import { sampleBinomial } from '../../stats/dist';
import { percentile } from '../../stats/describe';
import type { Rng } from '../../stats/rng';

export const N_EVENTS = 18_900_000;
export const N_SESSIONS = 300_000;
/** Prawda generatora: liczba zdarzeń render_error w miesiącu. */
export const TRUE_ERRORS = 9_000;
export const P = 0.02;
export const WEIGHT = 1 / P; // 50
/** Oczekiwana liczba wierszy podpróbki (każde zdarzenie z szansą 2%). */
export const SAMPLE_ROWS = N_EVENTS * P; // 378 000
export const BLOCK = 10_000;
export const N_BLOCKS = N_EVENTS / BLOCK; // 1 890
export const SESSIONS_IN_SAMPLE = N_SESSIONS * P; // 6 000
export const SIMS = 1_000;
/** Skupienie: średnio zdarzeń render_error na sesję z błędem (rozkład geometryczny, model lekcji). */
export const CLUSTER_M = 1.7;
/** Próba sesji z 184 błędami (dane wejściowe modelu ze specyfikacji): 80 sesji po 1, 25 po 2, 9 po 4, 3 po 6. */
export const SPLIT_SIZES: readonly number[] = [1, 2, 4, 6];
export const SPLIT_BASE: readonly number[] = [80, 25, 9, 3];
export const SPLIT_TOTAL = SPLIT_SIZES.reduce((a, s, i) => a + s * SPLIT_BASE[i], 0); // 184
/** Ile błędów standardowych daje dokładność. */
export const Z = 2;
/** Poziom „najpewniej” w regule trzech. */
export const ZERO_LEVEL = 0.05;

export const DEFAULT_SEED_522 = 69;
export const STREAM_SAMPLE = 1;
export const STREAM_SIM = 2;
export const STREAM_SIM_S = 3;
export const STREAM_SANDBOX = 4;
export const STREAM_TRAP = 5;

export const STEP_ORDER = ['proba', 'skalowanie', 'rozrzut', 'wzor', 'sesje', 'szkice', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Zaokrąglenie do jednego miejsca (tak pokazujemy błąd standardowy). */
export const round1 = (x: number): number => Math.round(x * 10 * (1 + Number.EPSILON)) / 10;
export const round100 = (x: number): number => Math.round(x / 100) * 100;

/** oszacowanie liczby = liczba w próbie / szansa wylosowania */
export const estimate = (k: number, p: number): number => k / p;
/** Próba elementów: √(liczba w próbie × (1 − szansa)) / szansa. */
export const seEvents = (k: number, p: number): number => Math.sqrt(k * (1 - p)) / p;
/** Próba grup: √((1 − szansa) / szansa² × suma kwadratów liczb w wylosowanych grupach). */
export const seGroups = (sumSq: number, p: number): number => Math.sqrt(((1 - p) / (p * p)) * sumSq);
/** Prawdziwy błąd standardowy przy próbie zdarzeń: √(prawdziwa liczba × (1 − szansa) / szansa). */
export const seEventsTrue = (total: number, p: number): number => Math.sqrt((total * (1 - p)) / p);
/** Pierwiastek z (liczba w próbie × (1 − szansa)) z trzema miejscami — tak go pokazujemy. */
export const rootShown = (k: number, p: number): number => Math.round(Math.sqrt(k * (1 - p)) * 1000) / 1000;
/** Błąd standardowy próby elementów liczony z pokazanego pierwiastka (zapis „13,428 / 0,02 = 671,4” jest dokładny). */
export const seEventsShown = (k: number, p: number): number => round1(rootShown(k, p) / p);
/** Dokładność z pokazanego (zaokrąglonego do 0,1) błędu standardowego, w całych zdarzeniach. */
export const accuracy = (se: number): number => Math.round(Z * round1(se));
export const rangeOf = (est: number, se: number): [number, number] => [est - accuracy(se), est + accuracy(se)];

/** Rozkład błędów próby sesji: ta sama liczba k rozłożona jak 80 / 25 / 9 / 3 przy 184. */
export function sessionSplit(k: number): number[] {
  const big = SPLIT_BASE.map((c, i) => (i === 0 ? 0 : Math.round((k * c) / SPLIT_TOTAL)));
  big[0] = k - big.reduce((a, c, i) => a + c * SPLIT_SIZES[i], 0);
  return big;
}
export const splitSumSq = (counts: readonly number[]): number => counts.reduce((a, c, i) => a + c * SPLIT_SIZES[i] ** 2, 0);

/** Populacja sesji z błędem: rozmiary 1, 2, … i liczby sesji (rozkład geometryczny o średniej m, deterministycznie). */
export interface Clusters { sizes: number[]; counts: number[]; sumSq: number }
const clusterCache = new Map<string, Clusters>();
export function clusters(total: number, m: number): Clusters {
  const key = `${total}|${m}`;
  const hit = clusterCache.get(key);
  if (hit) return hit;
  const sizes: number[] = [1], counts: number[] = [0];
  if (m > 1) {
    const q = 1 - 1 / m, groups = Math.floor(total / m);
    for (let k = 2; k < 500; k++) {
      const c = Math.floor(groups * (1 - q) * q ** (k - 1));
      if (c > 0) { sizes.push(k); counts.push(c); }
    }
  }
  counts[0] = total - sizes.reduce((a, s, i) => a + (i === 0 ? 0 : s * counts[i]), 0);
  const out = { sizes, counts, sumSq: sizes.reduce((a, s, i) => a + s * s * counts[i], 0) };
  clusterCache.set(key, out);
  return out;
}
/** Prawdziwy błąd standardowy przy próbie sesji: √((1 − szansa) / szansa × suma kwadratów w populacji). */
export const seGroupsTrue = (c: Clusters, p: number): number => Math.sqrt(((1 - p) / p) * c.sumSq);

/** Jedna próba sesji: liczba błędów w próbie i suma ich kwadratów po sesjach. */
export function drawGroups(rng: Rng, c: Clusters, p: number): { k: number; sumSq: number } {
  let k = 0, sumSq = 0;
  for (let i = 0; i < c.sizes.length; i++) {
    const n = sampleBinomial(rng, c.counts[i], p);
    k += n * c.sizes[i];
    sumSq += n * c.sizes[i] ** 2;
  }
  return { k, sumSq };
}

/** Liczba render_error w podpróbce zdarzeń (każde z szansą p). */
export const drawCount = (rng: Rng, total: number, p: number): number => sampleBinomial(rng, total, p);

/** Oszacowania z 1 000 podpróbek zdarzeń. */
export function simEvents(rng: Rng, total: number, p: number, n: number = SIMS): number[] {
  return Array.from({ length: n }, () => estimate(drawCount(rng, total, p), p));
}
/** Oszacowania z 1 000 podpróbek sesji. */
export function simGroups(rng: Rng, c: Clusters, p: number, n: number = SIMS): number[] {
  return Array.from({ length: n }, () => estimate(drawGroups(rng, c, p).k, p));
}

/** Środkowe 95% oszacowań. */
export const central95 = (xs: readonly number[]): [number, number] => [percentile(xs, 2.5), percentile(xs, 97.5)];

/** Ocena predykcji zakresu: zbyt wąski zakres (nazwana pomyłka) zawsze „daleko”. */
export function rangeVerdict(a: number, b: number, lo: number, hi: number): 'trafione' | 'blisko' | 'daleko' {
  const [x, y] = a <= b ? [a, b] : [b, a];
  const ratio = (y - x) / (hi - lo);
  if (ratio < 0.4) return 'daleko';
  if (Math.abs(x - lo) <= 400 && Math.abs(y - hi) <= 400) return 'trafione';
  const mid = (lo + hi) / 2;
  return ratio <= 1.6 && x <= mid && y >= mid ? 'blisko' : 'daleko';
}

/** Zero w próbie: górna granica z reguły trzech i dokładna (szansa zera = (1 − p)^liczba spada do 5%). */
export const ruleOfThreeBound = (p: number): number => 3 / p;
export const exactZeroBound = (p: number): number => Math.floor(Math.log(ZERO_LEVEL) / Math.log(1 - p));
export const zeroChance = (total: number, p: number): number => (1 - p) ** total;

/** Szkic na podpróbce: szansa, że gracz z b błędami ma choć jeden w podpróbce. */
export const playerChance = (b: number, p: number = P): number => 1 - (1 - p) ** b;
