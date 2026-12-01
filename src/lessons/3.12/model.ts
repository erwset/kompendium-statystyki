/**
 * Lekcja 3.12 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: długość sesji na sprzęcie średnim = MED × iloczyn K_MAX niezależnych mnożników. Logarytm każdego
 * mnożnika jest jednostajny od −HALF do +HALF (mnożnik od ×0,67 do ×1,49). Odchylenie logarytmu jednego mnożnika
 * = szerokość / √12, sumy k logarytmów = to × √k; przy 12 mnożnikach dokładnie SIGMA = 0,8.
 * Rachunki o rozkładzie — logNormalDist / normalSf (src/stats/dist.ts); liczby z danych tylko z losowania.
 * Potęgi e pokazywane w tekstach mają 3 miejsca (eShown) i wyniki liczymy z tych pokazanych liczb.
 */
import type { Env } from '../../engine/types';
import { mean, percentile, sd } from '../../stats/describe';
import { logNormalDist, normalDist, normalQuantile, normalSf, uniformDist } from '../../stats/dist';
import { DEFAULT_TELEMETRY, HW_MID } from '../../world';

// ───────────────────────────── stałe ─────────────────────────────

/** Zaokrąglenie „połówka w górę” odporne na zapis binarny. */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
}
/** Potęga e pokazywana w tekście (3 miejsca). */
export const eShown = (x: number): number => round(Math.exp(x), 3);

/** Długość sesji na sprzęcie średnim (min) i rozrzut logarytmiczny ze świata. */
export const MED = DEFAULT_TELEMETRY.durationMedianMin[HW_MID];
export const SIGMA = DEFAULT_TELEMETRY.durationSigma;
export const MED_STRONG = DEFAULT_TELEMETRY.durationMedianMin[2];
/** Czas ładowania na sprzęcie średnim (s). */
export const LOAD_MED = DEFAULT_TELEMETRY.loadMedianSec[HW_MID];
export const LOAD_SIGMA = DEFAULT_TELEMETRY.loadSigma;

/** Maszyna: liczba mnożników i zasięg logarytmu jednego mnożnika. */
export const K_MAX = 12;
export const TWELVE = 12;
export const HALF = round(SIGMA * Math.sqrt(TWELVE / K_MAX) / 2, 6);
export const SD_ONE = (2 * HALF) / Math.sqrt(TWELVE);
export const sdOfK = (k: number): number => SD_ONE * Math.sqrt(k);
export const MULT_LO = Math.exp(-HALF);
export const MULT_HI = Math.exp(HALF);
export const FACTORS = ['nastrój', 'czas wolny', 'znajomi', 'wydarzenie', 'sieć', 'pora dnia', 'zadanie', 'nagrody', 'kolejka', 'zmęczenie', 'mapa', 'drużyna'];

/** Liczba sesji i sesji animowanych w kroku 1. */
export const N = 10_000;
export const N_ANIM = 4;
/** Histogram w minutach: 0–90 co 2 min i koszyk zbiorczy „> 90”. */
export const DOMAIN: [number, number] = [0, 92];
export const BIN = 2;
export const OVER = 90;
/** Histogram na skali logarytmicznej: ln minut od −1 do 6,5 co 0,125. */
export const LOG_DOMAIN: [number, number] = [-1, 6.5];
export const LBIN = 0.125;
/** Próg pytania (min), liczba sesji w rachunku łącznego czasu, wyniki z dla p95 i p99. */
export const THRESH = 60;
export const TOTAL_N = 5000;
export const Z95 = round(normalQuantile(0.95), 3);
export const Z99 = round(normalQuantile(0.99), 3);
/** Krok 4 i piaskownica: suwaki. */
export const MED_SLIDER = { min: 1, max: 60, step: 1 };
export const SIG_SLIDER = { min: 0.1, max: 1.5, step: 0.05 };
export const K_SLIDER = { min: 1, max: K_MAX, step: 1 };
export const THR_SLIDER = { min: 5, max: 120, step: 1 };
/** Krok 5: predykcja przy dużym rozrzucie. */
export const SIG_BIG = SIG_SLIDER.max;

/**
 * Ziarno domyślne, dobrane skryptem (tests/lessons/3.12.test.ts: „przebieg domyślny”): ponad 60 min 211–231 sesji,
 * mediana danych w 0,2 min od 12, średnia w 0,3 min od 16,5, wśród animowanych sesji są krótsze i dłuższe niż 12 min;
 * ładowania (zadanie 4): mediana w 0,08 s od 5, odchylenie logarytmów w 0,012 od 0,4. Ziarno 33: 218 sesji ponad 60 min.
 */
export const DEFAULT_SEED = 33;

export const STREAM_MACHINE = 0;
export const STREAM_SB = 300;
export const STREAM_Z4 = 400;

export const STEP_ORDER = ['maszyna', 'ogon', 'log', 'parametry', 'srednia', 'odpowiedz', 'gdzie', 'pokrewne'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
/** Wartość suwaka na jego siatce, w granicach. */
export function onGrid(v: unknown, s: { min: number; max: number; step: number }, fallback: number): number {
  const x = Math.min(s.max, Math.max(s.min, num(v, fallback)));
  return round(s.min + Math.round((x - s.min) / s.step) * s.step, 6);
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

export const DIST = logNormalDist(Math.log(MED), SIGMA);
export const MEAN = DIST.mean;
export const SD_MIN = DIST.sd;
/** Pokazane potęgi e: e^σ, e^(2σ), e^(σ² / 2), e^(1,645 σ). */
export const E_S = eShown(SIGMA);
export const E_2S = eShown(2 * SIGMA);
export const HALF_SQ = round((SIGMA * SIGMA) / 2, 4);
export const E_HALF_SQ = eShown(HALF_SQ);
export const Z95_S = round(Z95 * SIGMA, 3);
export const E_Z95 = eShown(Z95_S);
/** Liczby z pokazanych potęg (1 miejsce). */
export const LO68 = MED / E_S;
export const HI68 = MED * E_S;
export const LO95 = MED / E_2S;
export const HI95 = MED * E_2S;
export const MEAN_SHOWN = round(MED * E_HALF_SQ, 1);
export const P95_SHOWN = MED * E_Z95;
export const P99 = DIST.quantile(0.99);
/** Próg 60 min: ln progu / mediany, wynik z, szansa (4 miejsca), oczekiwana liczba z N. */
export const LN_RATIO = round(Math.log(THRESH / MED), 3);
export const Z60 = round(LN_RATIO / SIGMA, 2);
export const P60 = DIST.sf(THRESH);
export const P60_SHOWN = round(P60, 4);
export const P60_COUNT_SD = Math.sqrt(N * P60 * (1 - P60));
/** Dwa razy mediana. */
export const P_DOUBLE = DIST.sf(2 * MED);
export const Z_DOUBLE = round(Math.log(2) / SIGMA, 2);
/** Dzwon o tej samej średniej i odchyleniu. */
export const BELL = normalDist(MEAN, SD_MIN);
export const BELL_OVER = BELL.sf(THRESH);
export const BELL_NEG = BELL.cdf(0);
/** Łączny czas TOTAL_N sesji: z pokazanej średniej i z mediany. */
export const TOTAL_MEAN = TOTAL_N * MEAN_SHOWN;
export const TOTAL_MED = TOTAL_N * MED;
export const TOTAL_GAP = 1 - TOTAL_MED / TOTAL_MEAN;
/** Krok 5: ile razy średnia przewyższa medianę przy σ = 1,5. */
export const HALF_SQ_BIG = round((SIG_BIG * SIG_BIG) / 2, 4);
export const RATIO_BIG = eShown(HALF_SQ_BIG);
/** Przykład z kroku 3: ln(12 × 1,3 × 0,8). */
export const LN_EX = [MED, 1.3, 0.8] as const;
export const LN_EX_SHOWN = LN_EX.map((x) => round(Math.log(x), 3));
/** Mediana i σ czasu ładowania z lekcji 3.9 (średnia 4 s, odchylenie 3 s). */
export const LOAD39 = { mean: 4, sd: 3, limit: 10 };
export const T1_MED = round(LOAD39.mean / Math.sqrt(1 + (LOAD39.sd / LOAD39.mean) ** 2), 1);
export const T1_SIG = round(Math.sqrt(Math.log(1 + (LOAD39.sd / LOAD39.mean) ** 2)), 2);
export const T1_LN = round(Math.log(LOAD39.limit) - Math.log(T1_MED), 3);
export const T1_Z = round(T1_LN / T1_SIG, 2);
export const T1_P = normalSf(Math.log(LOAD39.limit / T1_MED) / T1_SIG);
export const T1_BELL = normalSf((LOAD39.limit - LOAD39.mean) / LOAD39.sd);
/** Zadanie 2: mocny sprzęt. */
export const T2_MEAN = MED_STRONG * E_HALF_SQ;
/** Zadanie 4: ładowania. */
export const T4 = { n: 2000, tolMed: 0.15, tolSig: 0.03, med: { min: 1, max: 15, step: 0.05 }, sig: { min: 0.1, max: 1, step: 0.01 }, start: { med: 8, sig: 0.7 } };

// ───────────────────────────── losowanie ─────────────────────────────

/** Logarytmy mnożników wszystkich sesji: wiersz sesji = K_MAX kolejnych liczb. */
export function drawLogMult(env: Env, stream: number, n = N): Float64Array {
  return uniformDist(-HALF, HALF).sampleMany(env.rng(stream).fork(), n * K_MAX);
}

const sumCache = new WeakMap<Float64Array, Map<number, Float64Array>>();
/** Suma logarytmów pierwszych k mnożników każdej sesji. */
export function logSums(w: Float64Array, k: number): Float64Array {
  let m = sumCache.get(w);
  if (!m) sumCache.set(w, (m = new Map()));
  let v = m.get(k);
  if (!v) {
    const n = w.length / K_MAX;
    v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let x = 0;
      for (let j = 0; j < k; j++) x += w[i * K_MAX + j];
      v[i] = x;
    }
    m.set(k, v);
  }
  return v;
}

const sessCache = new WeakMap<Float64Array, Map<string, Float64Array>>();
/** Długości sesji: mediana × e^(σ × suma k logarytmów / odchylenie tej sumy). */
export function sessions(w: Float64Array, med = MED, sig = SIGMA, k = K_MAX): Float64Array {
  let m = sessCache.get(w);
  if (!m) sessCache.set(w, (m = new Map()));
  const key = `${med}|${sig}|${k}`;
  let v = m.get(key);
  if (!v) {
    const f = sig / sdOfK(k);
    v = logSums(w, k).map((x) => med * Math.exp(f * x));
    if (m.size > 60) m.clear();
    m.set(key, v);
  }
  return v;
}

/** Mnożniki sesji i (pokazane: 2 miejsca). */
export function multsOf(w: Float64Array, i: number): number[] {
  return Array.from(w.subarray(i * K_MAX, (i + 1) * K_MAX), (x) => round(Math.exp(x), 2));
}
/** Długość sesji z pokazanych mnożników (pierwsze k). */
export const productOf = (mults: readonly number[], k = mults.length): number => mults.slice(0, k).reduce((a, b) => a * b, MED);

const loadCache = new Map<number, Float64Array>();
/** Zadanie 4: czasy ładowania na sprzęcie średnim (s). */
export function drawLoads(env: Env): Float64Array {
  let v = loadCache.get(env.seed);
  if (!v) loadCache.set(env.seed, (v = logNormalDist(Math.log(LOAD_MED), LOAD_SIGMA).sampleMany(env.rng(STREAM_Z4).fork(), T4.n)));
  return v;
}

// ───────────────────────────── z danych ─────────────────────────────

export interface DataStats {
  mean: number;
  sd: number;
  median: number;
  p95: number;
  p99: number;
  /** e^(średnia logarytmów) = średnia geometryczna. */
  geo: number;
  /** Odchylenie logarytmów (przez liczbę wartości). */
  sdLog: number;
}
const statsCache = new WeakMap<Float64Array, DataStats>();
export function dataStats(v: Float64Array): DataStats {
  let s = statsCache.get(v);
  if (!s) {
    const logs = v.map((x) => Math.log(x));
    s = { mean: mean(v), sd: sd(v, 0), median: percentile(v, 50), p95: percentile(v, 95), p99: percentile(v, 99), geo: Math.exp(mean(logs)), sdLog: sd(logs, 0) };
    statsCache.set(v, s);
  }
  return s;
}

export function countAbove(v: ArrayLike<number>, x: number, upto = v.length): number {
  let c = 0;
  for (let i = 0; i < upto; i++) if (v[i] > x) c++;
  return c;
}
export function countBetween(v: ArrayLike<number>, lo: number, hi: number): number {
  let c = 0;
  for (let i = 0; i < v.length; i++) if (v[i] >= lo && v[i] <= hi) c++;
  return c;
}
/** Zliczenia w koszykach od lo co width (nb koszyków); `last` — wszystko powyżej górnego brzegu do ostatniego koszyka. */
export function binCounts(v: ArrayLike<number>, lo: number, width: number, nb: number, upto = v.length, last = false, map: (x: number) => number = (x) => x): { counts: number[]; outside: number } {
  const counts = new Array<number>(nb).fill(0);
  let outside = 0;
  for (let i = 0; i < upto; i++) {
    let b = Math.floor((map(v[i]) - lo) / width);
    if (last && b >= nb) b = nb - 1;
    if (b >= 0 && b < nb) counts[b]++;
    else outside++;
  }
  return { counts, outside };
}

/** Werdykt predykcji „ile razy średnia przewyższy medianę”: nazwana pomyłka (≈ σ) zawsze „daleko”. */
export function ratioVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - RATIO_BIG);
  if (d <= 0.1) return 'trafione';
  if (Math.abs(g - SIG_BIG) < d) return 'daleko';
  return d <= 0.6 ? 'blisko' : 'daleko';
}
