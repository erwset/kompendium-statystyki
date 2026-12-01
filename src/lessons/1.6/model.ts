/**
 * Lekcja 1.6 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Kroki liczą wszystko ze stałego zestawu 20 pomiarów czasu klatki z lekcji 1.2 (w kroku 6 dochodzi 21. pomiar,
 * 45 ms). Generator świata (pułapki, piaskownica, uwaga w kroku 9): 12 ms + część logarytmiczno-normalna
 * (mediana 4 ms, rozrzut 0,6 w skali logarytmicznej), zaokrąglone do 0,1 ms jak w logu — ten sam co w 1.2.
 * src/world nie ma jeszcze tego generatora (życzenie w raporcie), więc stoi tutaj na `logNormalDist` ze src/stats.
 *
 * Reguły: 1,5 × IQR (`boxplotStats`), wynik z z odchyleniem przez liczbę (`zScores(x, 0)`, jak scipy.stats.zscore),
 * odporny wynik z (`robustZScores`: mediana i MAD × 1,4826). Z przełącznikiem „skala logarytmiczna” te same reguły
 * liczone są na logarytmach czasów klatki, a płotki przeliczane z powrotem na ms.
 */
import { MAD_TO_SD, boxplotStats, mad, mean, median, robustZScores, sdPopulation, zScores, type BoxplotStats } from '../../stats/describe';
import { logNormalDist, normalDist } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

// ───────────────────────────── dane lekcji ─────────────────────────────

/** 20 pomiarów czasu klatki (ms) z jednej minuty w Arenie, w kolejności zapisu — ten sam zestaw co w lekcji 1.2. */
export const FRAMES: readonly number[] = [15, 13, 17, 41, 14, 16, 12, 18, 15, 22, 16, 19, 13, 24, 17, 15, 34, 14, 20, 18];
/** Krok 6: trzeci podejrzany pomiar. */
export const EXTRA_MS = 45;
export const FRAMES_PLUS: readonly number[] = [...FRAMES, EXTRA_MS];

/** Mnożnik płotka, progi wyniku z i odpornego wyniku z. */
export const FENCE_K = 1.5;
export const Z_THR = 3;
export const ROBUST_THR = 3.5;
/** Stała MAD → skala odchylenia (src/stats: MAD_TO_SD = 1,482602…); na ekranie z czterema miejscami. */
export const MAD_K = MAD_TO_SD;
export const MAD_K_DIGITS = 4;
/** Notka z kroku 5: przy tylu pomiarach wynik z nie przekroczy progu. */
export const N_SMALL_NOTE = 10;

/** Krok 9, piaskownica, pułapki: tyle pomiarów z generatora. */
export const N_BIG = 1000;
/** Piaskownica: pomiary „zawieszenia” — od 0 do 5, każdy 40–50 ms. */
export const HANG_MAX = 5;
export const HANG_LO = 40;
export const HANG_HI = 50;
/** Pułapka 2: percentyl, którego „poprawę” pokazujemy. */
export const P_TOP = 99;

// ───────────────────────────── dane zadań ─────────────────────────────

/** Zadanie 2: czasy ładowania 9 graczy (s), w szeregu. */
export const LOAD_TIMES: readonly number[] = [2.1, 2.3, 2.4, 2.6, 2.8, 3.0, 3.4, 6.2, 9.5];
/** Zadanie 3: czasy klatki 7 sesji (ms) — ten sam zestaw co w zadaniu o MAD z lekcji 1.4. */
export const SEVEN: readonly number[] = [18, 20, 21, 22, 23, 25, 60];
/** Zadanie 1: liczby ze scenariuszy. */
export const SCEN = { zeroRun: 3, sessionHours: 14, slowMs: 41, fastS: 40, othersMin: 3, sameSessions: 5, negativeS: -3 } as const;
/** Zadanie 5: raport po buildzie. */
export const REPORT = { n: 10000, zCut: 3, p99Before: 41, p99After: 24 } as const;

// ───────────────────────────── generator czasów klatki ─────────────────────────────

export const FLOOR_MS = 12;
export const TAIL_MEDIAN_MS = 4;
export const TAIL_SIGMA = 0.6;
const TAIL = logNormalDist(Math.log(TAIL_MEDIAN_MS), TAIL_SIGMA);

/** n czasów klatki z generatora (ms, zaokrąglone do 0,1 ms), w kolejności zapisu. */
export function drawFrames(rng: Rng, n: number): number[] {
  const tail = TAIL.sampleMany(rng, n);
  return Array.from(tail, (t) => Math.round((FLOOR_MS + t) * 10) / 10);
}

/** Pomiary „zawieszenia”: k liczb całkowitych z HANG_LO…HANG_HI. */
export function drawHangs(rng: Rng, k: number): number[] {
  return Array.from({ length: k }, () => rng.int(HANG_LO, HANG_HI));
}

// ───────────────────────────── prawda o świecie generatora (bez losowania) ─────────────────────────────

const frameQ = (p: number): number => FLOOR_MS + TAIL.quantile(p);
const frameCdf = (x: number): number => (x <= FLOOR_MS ? 0 : TAIL.cdf(x - FLOOR_MS));

/** Część pomiarów poza płotkami 1,5 × IQR w świecie generatora: na ms albo na logarytmach ms. */
export function worldShare(log: boolean, k = FENCE_K): number {
  const t = (x: number): number => (log ? Math.log(x) : x);
  const back = (y: number): number => (log ? Math.exp(y) : y);
  const q1 = t(frameQ(0.25));
  const q3 = t(frameQ(0.75));
  const lo = back(q1 - k * (q3 - q1));
  const hi = back(q3 + k * (q3 - q1));
  return frameCdf(lo) + 1 - frameCdf(hi);
}

/** To samo dla danych w kształcie dzwonu (rozkład normalny). */
export function bellShare(k = FENCE_K): number {
  const N = normalDist(0, 1);
  const q1 = N.quantile(0.25);
  const q3 = N.quantile(0.75);
  return 2 * N.cdf(q1 - k * (q3 - q1));
}

/** Prawdziwy p-ty percentyl czasu klatki w świecie generatora. */
export const worldPercentile = (p: number): number => frameQ(p / 100);

// ───────────────────────────── trzy reguły ─────────────────────────────

export interface RuleOptions {
  /** Mnożnik płotka (1,5). */
  k: number;
  zThr: number;
  rThr: number;
  /** Reguły na logarytmach ms. */
  log: boolean;
}

export const DEFAULT_RULES: RuleOptions = { k: FENCE_K, zThr: Z_THR, rThr: ROBUST_THR, log: false };

export interface Rules {
  n: number;
  /** Pudełko, płotki i wąsy na skali, na której liczy reguła (ms albo logarytm ms). */
  box: BoxplotStats;
  /** Kwartyle, płotki i wąsy przeliczone na ms. */
  q1: number;
  med: number;
  q3: number;
  fenceLo: number;
  fenceHi: number;
  whiskLo: number;
  whiskHi: number;
  /** Średnia i odchylenie (przez liczbę) na skali reguły. */
  mean: number;
  sd: number;
  /** Mediana, MAD i skala odporna (MAD × 1,4826) na skali reguły. */
  center: number;
  mad: number;
  scale: number;
  z: Float64Array;
  rz: Float64Array;
  /** Kto wskazany przez którą regułę (w kolejności wejścia). */
  byIqr: boolean[];
  byZ: boolean[];
  byRobust: boolean[];
  count: { iqr: number; z: number; robust: number };
}

const countTrue = (xs: readonly boolean[]): number => xs.reduce((a, b) => a + (b ? 1 : 0), 0);

export function applyRules(values: readonly number[], o: RuleOptions = DEFAULT_RULES): Rules {
  const t = o.log ? values.map((v) => Math.log(v)) : [...values];
  const back = (y: number): number => (o.log ? Math.exp(y) : y);
  const box = boxplotStats(t, o.k);
  const z = zScores(t, 0);
  const rz = robustZScores(t);
  const out = new Set(Array.from(box.outlierIndices));
  const byIqr = t.map((_, i) => out.has(i));
  const byZ = Array.from(z, (v) => Math.abs(v) > o.zThr);
  const byRobust = Array.from(rz, (v) => Math.abs(v) > o.rThr);
  const m = mad(t);
  return {
    n: values.length,
    box,
    q1: back(box.q1),
    med: back(box.median),
    q3: back(box.q3),
    fenceLo: back(box.lowerFence),
    fenceHi: back(box.upperFence),
    whiskLo: back(box.whiskerLow),
    whiskHi: back(box.whiskerHigh),
    mean: mean(t),
    sd: sdPopulation(t),
    center: median(t),
    mad: m,
    scale: m * MAD_K,
    z,
    rz,
    byIqr,
    byZ,
    byRobust,
    count: { iqr: countTrue(byIqr), z: countTrue(byZ), robust: countTrue(byRobust) },
  };
}

/** Największy możliwy wynik z (odchylenie przez liczbę) przy n pomiarach: pierwiastek z (n − 1). */
export const maxZ = (n: number): number => Math.sqrt(n - 1);

/** Wynik z jednej wartości liczony z pokazanych (zaokrąglonych) składników — tak, jak stoi we wzorze. */
export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── kolejność, strumienie, kroki ─────────────────────────────

/** Pozycje w szeregu: kolejność indeksów od najmniejszej wartości (remisy — według kolejności zapisu). */
export function sortOrder(values: readonly number[]): number[] {
  return Array.from({ length: values.length }, (_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
}

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.6.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_1_6 = 29;

/** Krok 9, pułapka 1 i piaskownica (tryb „generator”) losują z tego samego strumienia: te same 1 000 pomiarów. */
export const STREAM_BIG = 1;
export const STREAM_SB_HANG = 12;
export const STREAM_TRAP2 = 22;

export const STEP_ORDER = ['szereg', 'pudelko', 'plotki', 'poza', 'wynikz', 'maskowanie', 'odporny', 'decyzja', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
