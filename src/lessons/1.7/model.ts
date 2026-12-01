/**
 * Lekcja 1.7 — stałe i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Trzy zbiory po 1000 sesji, wszystkie z generatora świata (src/world), z jednego strumienia z potomkami:
 *   (a) Hol, jeden sprzęt (średni): dzwon wokół czasu strefy z `zoneFrameMs` (`drawSessionFrames`),
 *   (b) czasy ładowania Areny: mediana 3 s, rozrzut log 0,8 (`drawStandardNormals` + `durationsFromZ`),
 *   (c) Arena w świecie dwóch klas: słaby 40% (25 ms), mocny 60% (16 ms), ± 2 ms (`generateMixture`, udziały dokładne).
 * Prawda bez losowania: `mixtureTruth`, `mixtureCdf`, `zoneFrameMs` i kwantyle rozkładu normalnego.
 */
import { histogramPeaks, histogram, kurtosis, mean, median, percentile, sdPopulation, skewness } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_MIXTURE, drawSessionFrames, drawStandardNormals, durationsFromZ, generateMixture, mixtureCdf, mixtureTruth, zoneFrameMs } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

export const N = 1000;
/** (a) Hol, klasa sprzętu „średni” (indeks 1), rozrzut między sesjami. */
export const HOL_HW = 1 as const;
export const SD_MS = DEFAULT_MIXTURE.sdMs;
export const HOL_MS = zoneFrameMs('hol', HOL_HW);
/** (b) czasy ładowania. */
export const LOAD_MEDIAN_S = 3;
export const LOAD_SIGMA = 0.8;
/** Koszyki: 0,5 ms (czas klatki), 0,25 s (ładowanie). */
export const BW_MS = 0.5;
export const BW_S = 0.25;
/** „Okolica średniej”: ± tyle ms. */
export const NEAR_MS = 1;
/** Percentyl ogona. */
export const P_TAIL = 99;
/** (c) mieszanka. */
export const WEAK_SHARE = DEFAULT_MIXTURE.weakShare;
export const MIX = mixtureTruth();
export const WEAK_MS = MIX.means[0];
export const STRONG_MS = MIX.means[1];

/** Mały zestaw z lekcji 1.3: czasy ładowania 10 graczy (s), w kolejności zapisu. */
export const SMALL_LOADS: readonly number[] = [3, 2, 5, 3, 28, 4, 2, 6, 3, 4];
/** Hol z lekcji 1.4: pięć sesji (ms). */
export const SMALL_HOL: readonly number[] = [13, 15, 16, 17, 19];

/** Zadanie 1: siatka progu podziału (ms). */
export const SPLIT_MIN = 15;
export const SPLIT_MAX = 28;
export const SPLIT_STEP = 0.5;
export const SPLIT_GRID: readonly number[] = Array.from({ length: Math.round((SPLIT_MAX - SPLIT_MIN) / SPLIT_STEP) + 1 }, (_, i) => SPLIT_MIN + i * SPLIT_STEP);
/** Zaliczenie: najwyżej tyle punktów procentowych więcej niż najlepszy próg na suwaku. */
export const SPLIT_SLACK_PP = 0.5;
/** Zadanie 3: nowy udział słabego sprzętu. */
export const NEW_WEAK_SHARE = 0.3;
/** Pułapka 2: mniej sesji i wąskie koszyki. */
export const TRAP2_N = 200;

// ───────────────────────────── strumienie i ziarno ─────────────────────────────

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.7.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_1_7 = 26;
export const STREAM_DATA = 1;
export const STREAM_SB = 11;
export const STREAM_TRAP2 = 22;

export const STEP_ORDER = ['ksztalty', 'skosnosc', 'ogon', 'garby', 'mieszanka', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie zbiorów ─────────────────────────────

export interface Sets {
  /** (a) czas klatki w Holu (ms). */
  hol: number[];
  /** (b) czas ładowania (s). */
  load: number[];
  /** (c) czas klatki w Arenie (ms) i czy sesja jest na słabym sprzęcie. */
  arena: number[];
  weak: boolean[];
}

export const drawHol = (n: number, rng: Rng, sdMs = SD_MS): number[] =>
  Array.from(drawSessionFrames(n, rng, { zone: 'hol', hardwareShares: [0, 1, 0], sdMs, decimals: null }).frameMs);
export const drawLoad = (n: number, rng: Rng): number[] => Array.from(durationsFromZ(drawStandardNormals(n, rng), LOAD_MEDIAN_S, LOAD_SIGMA));

/**
 * (c) z generatora; `gapMs` i `sdMs` z piaskownicy: garb słabego przesunięty tak, żeby stał `gapMs` za garbem mocnego
 * (wartości słabego = czas mocnego + odległość + to samo odchylenie od środka co w generatorze).
 */
export function drawArena(n: number, rng: Rng, weakShare = WEAK_SHARE, sdMs = SD_MS, gapMs = WEAK_MS - STRONG_MS): { arena: number[]; weak: boolean[] } {
  const m = generateMixture({ n, weakShare, sdMs }, rng);
  const shift = STRONG_MS + gapMs - WEAK_MS;
  const weak = Array.from(m.hardware, (h) => h === 0);
  return { arena: Array.from(m.value, (v, i) => (weak[i] ? v + shift : v)), weak };
}

/**
 * Generatory potomne strumienia danych: (a), (b), (c) i dzwon pułapki 1. `fork` zużywa liczby rodzica, więc
 * kolejność jest stała — piaskownica, pułapki i zadania biorą stąd te same sesje co kroki.
 */
export function dataForks(rng: Rng): { hol: Rng; load: Rng; arena: Rng; bell: Rng } {
  const hol = rng.fork(1);
  const load = rng.fork(2);
  const arena = rng.fork(3);
  return { hol, load, arena, bell: rng.fork(4) };
}

export function drawSets(rng: Rng): Sets {
  const r = dataForks(rng);
  return { hol: drawHol(N, r.hol), load: drawLoad(N, r.load), ...drawArena(N, r.arena) };
}

// ───────────────────────────── opis kształtu ─────────────────────────────

export interface Shape {
  n: number;
  mean: number;
  median: number;
  sd: number;
  p25: number;
  p75: number;
  p99: number;
  skew: number;
  /** Ciężkość ogona = (p99 − mediana) / (p75 − p25). */
  tail: number;
}

export function shapeOf(xs: readonly number[]): Shape {
  const p25 = percentile(xs, 25);
  const p75 = percentile(xs, 75);
  const p99 = percentile(xs, P_TAIL);
  const med = median(xs);
  return { n: xs.length, mean: mean(xs), median: med, sd: sdPopulation(xs), p25, p75, p99, skew: skewness(xs), tail: (p99 - med) / (p75 - p25) };
}

/** Ile wartości leży w [lo, hi]. */
export function countIn(xs: readonly number[], lo: number, hi: number): number {
  let c = 0;
  for (const v of xs) if (v >= lo && v <= hi) c++;
  return c;
}

/** Zaokrąglenie do d miejsc tak jak przy wyświetlaniu (połówki w górę). */
export const roundTo = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;

/** Ciężkość ogona z liczb pokazanych do dwóch miejsc (wynik zgodny z pokazanym rachunkiem). */
export function tailShown(s: Pick<Shape, 'p99' | 'median' | 'p75' | 'p25'>): number {
  return (roundTo(s.p99, 2) - roundTo(s.median, 2)) / (roundTo(s.p75, 2) - roundTo(s.p25, 2));
}

/** Średnia tak, jak ją pokazujemy: suma zaokrąglona do 0,1 / liczba (rachunek „suma / liczba” zgadza się co do cyfry). */
export const meanShown = (xs: readonly number[]): number => roundTo(xs.reduce((a, v) => a + v, 0), 1) / xs.length;

/** Okolica średniej: średnia zaokrąglona do 0,01 (jak na ekranie) ± NEAR_MS i liczba sesji w niej. */
export function nearMean(xs: readonly number[], half = NEAR_MS): { center: number; count: number; share: number } {
  const center = roundTo(meanShown(xs), 2);
  const count = countIn(xs, center - half, center + half);
  return { center, count, share: count / xs.length };
}

// ───────────────────────────── mały zestaw: wyniki z i sześciany ─────────────────────────────

export interface Cubes {
  values: readonly number[];
  n: number;
  mean: number;
  sd: number;
  z: number[];
  cubes: number[];
  sumCubes: number;
  skew: number;
}

export function cubesOf(xs: readonly number[]): Cubes {
  const m = mean(xs);
  const sd = sdPopulation(xs);
  const z = xs.map((v) => (v - m) / sd);
  const cubes = z.map((v) => v ** 3);
  const sumCubes = cubes.reduce((a, v) => a + v, 0);
  return { values: xs, n: xs.length, mean: m, sd, z, cubes, sumCubes, skew: skewness(xs) };
}

export const SMALL = cubesOf(SMALL_LOADS);
export const SMALL_MAX_INDEX = SMALL_LOADS.indexOf(Math.max(...SMALL_LOADS));
export const HOL5 = cubesOf(SMALL_HOL);

// ───────────────────────────── prawda bez losowania ─────────────────────────────

const Z25 = normalQuantile(0.25);
const Z75 = normalQuantile(0.75);
const Z99 = normalQuantile(P_TAIL / 100);

/** Dzwon: kwartyle i p99 w jednostkach odchylenia; ciężkość ogona nie zależy od średniej i rozrzutu. */
export const BELL_TAIL = Z99 / (Z75 - Z25);
/** Czasy ładowania: kwantyle, skośność i ciężkość ogona rozkładu logarytmiczno-normalnego. */
const lq = (z: number): number => LOAD_MEDIAN_S * Math.exp(LOAD_SIGMA * z);
export const LOAD_TRUTH = (() => {
  const e = Math.exp(LOAD_SIGMA * LOAD_SIGMA);
  const p25 = lq(Z25);
  const p75 = lq(Z75);
  const p99 = lq(Z99);
  return { median: LOAD_MEDIAN_S, p25, p75, p99, mean: LOAD_MEDIAN_S * Math.sqrt(e), skew: (e + 2) * Math.sqrt(e - 1), tail: (p99 - LOAD_MEDIAN_S) / (p75 - p25) };
})();

/** Część sesji (c) w średnia ± 1 ms i w środek garbu mocnego ± 1 ms. */
export const NEAR_TRUTH = mixtureCdf(MIX.mean + NEAR_MS) - mixtureCdf(MIX.mean - NEAR_MS);
export const NEAR_PEAK_TRUTH = mixtureCdf(STRONG_MS + NEAR_MS) - mixtureCdf(STRONG_MS - NEAR_MS);
/** Dzwon o tej samej średniej i odchyleniu co całość (c): część w średnia ± 1 ms. */
export const NEAR_BELL_TRUTH = 2 * normalCdf(NEAR_MS / MIX.totalSd) - 1;

/** Część sesji (c) w złej grupie przy progu t (słabe poniżej progu + mocne na progu i powyżej). */
export const misassignedTruth = (t: number, w = WEAK_SHARE): number => w * normalCdf(t, WEAK_MS, SD_MS) + (1 - w) * (1 - normalCdf(t, STRONG_MS, SD_MS));
/** Najlepszy próg z rachunku: tam, gdzie oba ważone dzwony mają tę samą wysokość. */
export const BEST_SPLIT_TRUTH =
  (WEAK_MS + STRONG_MS) / 2 + ((SD_MS * SD_MS) / (WEAK_MS - STRONG_MS)) * Math.log((1 - WEAK_SHARE) / WEAK_SHARE);

/** Średnia mieszanki z udziału i średnich grup. */
export const mixMean = (w: number, weakMs = WEAK_MS, strongMs = STRONG_MS): number => w * weakMs + (1 - w) * strongMs;

// ───────────────────────────── podział progiem ─────────────────────────────

/** Liczba sesji w złej grupie przy progu t: słabe poniżej progu i mocne na progu albo powyżej. */
export function misassigned(xs: readonly number[], weak: readonly boolean[], t: number): number {
  let c = 0;
  for (let i = 0; i < xs.length; i++) if (weak[i] ? xs[i] < t : xs[i] >= t) c++;
  return c;
}

/** Garby histogramu według reguły z lekcji 0.4: wybitność co najmniej max(3, 15% najwyższego słupka). */
export function humps(xs: readonly number[], lo: number, hi: number, bw: number): number {
  const bins = Math.max(1, Math.round((hi - lo) / bw));
  const c = histogram(xs, { min: lo, max: lo + bins * bw, bins }).counts;
  return histogramPeaks(c, Math.max(3, 0.15 * Math.max(...c))).length;
}

/** Kurtoza nadwyżkowa (tylko do ściągi i testu „skacze przy długim ogonie”). */
export const excessKurtosis = (xs: readonly number[]): number => kurtosis(xs);
