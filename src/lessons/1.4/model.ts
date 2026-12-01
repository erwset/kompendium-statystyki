/**
 * Lekcja 1.4 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Kroki liczą na stałych zestawach pięciu sesji (Hol, Arena, Hol z błędnym zapisem). Losowe są: sprawdzenie
 * w kroku 8 (1000 sesji z generatora, jedna z dopisanym zerem), piaskownica i pułapki.
 * Generator czasów klatki z długim ogonem: 12 ms + część logarytmiczno-normalna (mediana 4 ms, rozrzut log 0,6),
 * jak w lekcji 1.2; czasy ładowania: logarytmiczno-normalne (mediana 3 s, rozrzut log 0,8). src/world nie ma
 * jeszcze tych generatorów (życzenie w raporcie), więc składamy je z `logNormalDist` ze src/stats.
 *
 * Cała lekcja dzieli przez liczbę sesji (ddof 0); przełącznik w piaskownicy i pułapka 2 pokazują dzielenie
 * przez liczbę − 1 (lekcja 1.5).
 */
import { deviations, mad, mean, median, quartiles, range, sortedCopy, variance } from '../../stats/describe';
import { logNormalDist, normalDist } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

// ───────────────────────────── dane kroków ─────────────────────────────

/** Średni czas klatki pięciu sesji w Holu i w Arenie (ms). Obie średnie: 16. */
export const HOL: readonly number[] = [13, 15, 16, 17, 19];
export const ARENA: readonly number[] = [10, 14, 16, 18, 22];
/** Błędny zapis w Holu: sesja z wartością 19 ms ma w logu 39 ms. */
export const ERR_INDEX = 4;
export const ERR_VALUE = 39;
export const HOL_ERR: readonly number[] = HOL.map((v, i) => (i === ERR_INDEX ? ERR_VALUE : v));

/** Kwartyle z lekcji 1.2: p25 i p75 (interpolacja jak numpy). */
export const P_Q1 = 25;
export const P_Q3 = 75;

// ───────────────────────────── miary rozrzutu ─────────────────────────────

/** Wszystko, co lekcja pokazuje o jednym zestawie: składniki rachunków i wyniki. */
export interface Spread {
  values: readonly number[];
  n: number;
  sum: number;
  mean: number;
  /** Odchylenia od średniej (wartość − średnia), w kolejności wartości. */
  devs: number[];
  /** Kwadraty odchyleń (pola kwadratów, ms²). */
  squares: number[];
  sumSq: number;
  /** Wariancja i odchylenie standardowe przy wybranym dzielniku (ddof 0 → liczba, 1 → liczba − 1). */
  ddof: 0 | 1;
  variance: number;
  sd: number;
  min: number;
  max: number;
  range: number;
  q1: number;
  median: number;
  q3: number;
  iqr: number;
  /** Odległości od mediany bez znaku, w kolejności wartości, i ten sam szereg posortowany. */
  dists: number[];
  distsSorted: number[];
  mad: number;
}

export function spreadOf(values: ArrayLike<number>, ddof: 0 | 1 = 0): Spread {
  const xs = Array.from(values);
  const n = xs.length;
  const m = mean(xs);
  const devs = Array.from(deviations(xs));
  const squares = devs.map((d) => d * d);
  const q = quartiles(xs);
  const med = median(xs);
  const dists = xs.map((v) => Math.abs(v - med));
  const v = variance(xs, ddof);
  return {
    values: xs,
    n,
    sum: xs.reduce((a, x) => a + x, 0),
    mean: m,
    devs,
    squares,
    sumSq: squares.reduce((a, x) => a + x, 0),
    ddof,
    variance: v,
    sd: Math.sqrt(v),
    min: Math.min(...xs),
    max: Math.max(...xs),
    range: range(xs),
    q1: q.q1,
    median: med,
    q3: q.q3,
    iqr: q.q3 - q.q1,
    dists,
    distsSorted: Array.from(sortedCopy(dists)),
    mad: mad(xs),
  };
}

export const S_HOL = spreadOf(HOL);
export const S_ARENA = spreadOf(ARENA);
export const S_ERR = spreadOf(HOL_ERR);

/** Średnia odległość od średniej bez znaku (typowa pomyłka zamiast odchylenia standardowego). */
export const meanAbsDev = (xs: ArrayLike<number>): number => {
  const m = mean(xs);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += Math.abs(xs[i] - m);
  return s / xs.length;
};

// ───────────────────────────── zadania (stałe) ─────────────────────────────

/** Zadanie 1: czasy klatki pięciu sesji w Arenie na słabym sprzęcie (model świata: ok. 25 ms). */
export const GALERIA: readonly number[] = [24, 27, 31, 33, 35];
/** Zadanie 2: błędny zapis 390 ms zamiast 19 w zestawie Holu. */
export const BIG_ERR_VALUE = 390;
export const HOL_BIG_ERR: readonly number[] = HOL.map((v, i) => (i === ERR_INDEX ? BIG_ERR_VALUE : v));
/** Zadanie 3: siedem sesji z jedną odstającą. */
export const SEVEN: readonly number[] = [18, 20, 21, 22, 23, 25, 60];
/** Zadanie 4: odległości od średniej w Arenie rosną tyle razy. */
export const STRETCH = 2;
export const stretched = (xs: readonly number[], k: number): number[] => {
  const m = mean(xs);
  return xs.map((v) => m + k * (v - m));
};

// ───────────────────────────── generatory ─────────────────────────────

/** Czas klatki sesji = podłoga + część logarytmiczno-normalna (jak w lekcji 1.2). */
export const FLOOR_MS = 12;
export const TAIL_MEDIAN_MS = 4;
export const TAIL_SIGMA = 0.6;
/** Czas ładowania: mediana i rozrzut w skali logarytmicznej. */
export const LOAD_MEDIAN_S = 3;
export const LOAD_SIGMA = 0.8;
/** Pułapka 1, przełącznik „dzwon”: czasy ładowania bez długiego ogona (rozkład normalny). */
export const BELL_MEAN_S = 4;
export const BELL_SD_S = 1;
/** Reguła „68% w średnia ± odchylenie” (dla dzwonu) i drugi przedział: średnia ± 2 odchylenia. */
export const RULE_PCT = 68;
export const K2 = 2;
/** Zapisy w logu mają jedno miejsce po przecinku. */
const round1 = (x: number): number => Math.round(x * 10) / 10;

const TAIL = logNormalDist(Math.log(TAIL_MEDIAN_MS), TAIL_SIGMA);
const LOAD = logNormalDist(Math.log(LOAD_MEDIAN_S), LOAD_SIGMA);
const BELL = normalDist(BELL_MEAN_S, BELL_SD_S);

export function drawFrameTimes(rng: Rng, n: number): number[] {
  return Array.from(TAIL.sampleMany(rng, n), (t) => round1(FLOOR_MS + t));
}
export function drawLoadTimes(rng: Rng, n: number): number[] {
  return Array.from(LOAD.sampleMany(rng, n), round1);
}
export function drawBellLoadTimes(rng: Rng, n: number): number[] {
  return Array.from(BELL.sampleMany(rng, n), round1);
}

/** Prawda o czasach ładowania (bez losowania): średnia i odchylenie rozkładu logarytmiczno-normalnego. */
export const LOAD_TRUE_MEAN = LOAD_MEDIAN_S * Math.exp((LOAD_SIGMA * LOAD_SIGMA) / 2);
export const LOAD_TRUE_SD = LOAD_TRUE_MEAN * Math.sqrt(Math.exp(LOAD_SIGMA * LOAD_SIGMA) - 1);

/** Ile wartości leży w przedziale [od, do] (włącznie). */
export function countIn(xs: ArrayLike<number>, lo: number, hi: number): number {
  let c = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] >= lo && xs[i] <= hi) c++;
  return c;
}

// ───────────────────────────── sprawdzenie w kroku 8 ─────────────────────────────

/** Krok 8: tyle sesji z generatora; jedna z nich (pierwsza w logu) ma dopisane zero. */
export const N_BIG = 1000;
export const ZERO_FACTOR = 10;
export const BIG_ERR_INDEX = 0;
export const withZero = (xs: readonly number[]): number[] => xs.map((v, i) => (i === BIG_ERR_INDEX ? v * ZERO_FACTOR : v));

// ───────────────────────────── strumienie i kroki ─────────────────────────────

/**
 * Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.4.test.ts, „przebieg domyślny”).
 * Tu, a nie w lesson.ts, bo pułapki liczą z niego liczby.
 */
export const DEFAULT_SEED_1_4 = 10;

export const STREAM_BIG = 1;
export const STREAM_SB = 11;
export const STREAM_TRAP1 = 21;
export const STREAM_TRAP2 = 22;

export const STEP_ORDER = ['srednia', 'rozstep', 'odchylenia', 'kwadraty', 'bok', 'mediany', 'blad', 'przezyl', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
