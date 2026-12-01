/**
 * Lekcja 1.5 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Prawda o świecie z src/world: średni czas klatki sesji w Arenie na mocnym sprzęcie (zoneFrameMs → 16 ms)
 * i rozrzut sesji DEFAULT_BEFORE_AFTER.sessionSdMs (2 ms, wariancja 4 ms²); prawdę liczy sessionFramesTruth.
 * Specyfikacja mówi „Hol, sprzęt średni, 16 ms”, ale w świecie Hol na średnim sprzęcie ma 12,5 ms — 16 ms
 * daje Arena na mocnym sprzęcie, więc lekcja mówi o niej (odstępstwo opisane w raporcie).
 *
 * Eksperyment: wiele prób po n sesji z generatora (drawSessionFrames, bez zaokrąglania). Dla każdej próby
 * wariancja „przez liczbę” (ddof 0); wariancja „przez liczbę − 1” to ta sama suma kwadratów podzielona
 * przez n − 1, czyli wynik „przez liczbę” × n / (n − 1). Kształt „długi ogon” to przesunięty rozkład
 * logarytmiczno-normalny o tej samej średniej i wariancji (logNormalDist ze src/stats).
 */
import type { Env } from '../../engine/types';
import { logNormalDist, chi2Quantile } from '../../stats/dist';
import { variance } from '../../stats/describe';
import { logGamma } from '../../stats/special';
import { DEFAULT_BEFORE_AFTER, HARDWARE, ZONES, drawSessionFrames, sessionFramesTruth, type SessionFramesConfig } from '../../world';

// ───────────────────────────── prawda o świecie ─────────────────────────────

/** Arena, tylko mocny sprzęt, rozrzut sesji ze świata; bez zaokrąglania zapisu. */
export const FRAME_CFG: Partial<SessionFramesConfig> = {
  zone: 'arena',
  hardwareShares: [0, 0, 1],
  sdMs: DEFAULT_BEFORE_AFTER.sessionSdMs,
  decimals: null,
};
const TRUTH = sessionFramesTruth(FRAME_CFG);
const tidy = (x: number): number => Math.round(x * 1e9) / 1e9;
/** Prawdziwa średnia czasu klatki sesji (ms). */
export const TRUE_MEAN = tidy(TRUTH.mean);
/** Prawdziwe odchylenie standardowe (ms) i wariancja (ms²). */
export const TRUE_SD = tidy(TRUTH.sd);
export const TRUE_VAR = tidy(TRUTH.spreadSq);
export const ZONE_NAME = ZONES.find((z) => z.id === FRAME_CFG.zone)?.name ?? 'Arena';
export const HW_NAME = HARDWARE[2].name;

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Przykładowa próba z kroku 1 (ms). */
export const EXAMPLE: readonly number[] = [15, 16, 17, 18, 19];
/** Liczba sesji w próbie analityka. */
export const N_BASE = EXAMPLE.length;
/** Liczba prób w eksperymencie kroków. */
export const TRIALS = 10_000;
/** Liczba kropek w chmurze „wszystkich sesji”. */
export const CLOUD = 300;
/** Oś czasu klatki (ms) i oś wyników: wariancja (ms²) albo odchylenie (ms). */
export const MS_AXIS: [number, number] = [8, 24];
export const VAR_AXIS: [number, number] = [0, 15];
export const SD_AXIS: [number, number] = [0, 6];
export const BINS = 30;
/** Suwak liczby sesji w próbie (krok 6, piaskownica, zadanie 3). */
export const N_MIN = 2;
export const N_MAX = 50;
/** Krok 6: ustawienia, dla których tekst podaje rachunek. */
export const REF_NS: readonly number[] = [2, 5, 20, 30];
/** Piaskownica: liczba prób (skala logarytmiczna). */
export const TRIALS_VALUES: readonly number[] = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000];
/** Kształt „długi ogon”: rozrzut w skali logarytmicznej (jak czasy klatki z długim ogonem w lekcji 1.2). */
export const TAIL_SIGMA = 0.6;
const TAIL_PART_MEAN = Math.sqrt(TRUE_VAR / (Math.exp(TAIL_SIGMA * TAIL_SIGMA) - 1));
/** Podłoga ogona (ms): podłoga + część logarytmiczno-normalna ma średnią TRUE_MEAN i wariancję TRUE_VAR. */
export const TAIL_FLOOR = TRUE_MEAN - TAIL_PART_MEAN;
const TAIL = logNormalDist(Math.log(TAIL_PART_MEAN) - (TAIL_SIGMA * TAIL_SIGMA) / 2, TAIL_SIGMA);

/** Pułapka 1: liczby sesji z rachunkiem średniego odchylenia. */
export const TRAP1_NS: readonly number[] = [5, 30];
/** Pułapka 1: ustawienia suwaka liczby sesji. */
export const TRAP1_VALUES: readonly number[] = [2, 3, 5, 10, 20, 30, 50];
/** Pułapka 2: ile pierwszych prób można przewijać i jaki środek wyników liczymy (%). */
export const TRAP2_SHOWN = 40;
export const MIDDLE_PCT = 90;

/** Zadanie 1: liczba sesji w próbie. */
export const T1_N = 10;
/** Zadanie 2: pięć sesji z Areny na słabym sprzęcie (ms). */
export const T2_SAMPLE: readonly number[] = [22, 25, 26, 27, 30];
/** Zadanie 3: dopuszczalne zaniżenie (ułamek). */
export const T3_LIMIT = 0.05;
/** Zadanie 4: liczba serwerów. */
export const T4_N = 12;

// ───────────────────────────── strumienie i kroki ─────────────────────────────

export const STREAM_CLOUD = 1;
export const STREAM_JITTER = 2;
/** Eksperyment o n sesjach i kształcie: strumień STREAM_EXP + 2n (+1 dla ogona). */
export const STREAM_EXP = 100;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.5.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_1_5 = 10;

export const STEP_ORDER = ['proba', 'typ', 'proby', 'dlaczego', 'poprawka', 'suwak', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type Shape = 'bell' | 'tail';

// ───────────────────────────── losowanie ─────────────────────────────

/** Chmura „wszystkich sesji” i pionowe rozrzucenie kropek (0…1). */
export function drawCloud(env: Env): { xs: Float64Array; jitter: Float64Array } {
  const xs = drawSessionFrames(CLOUD, env.rng(STREAM_CLOUD), FRAME_CFG).frameMs;
  const r = env.rng(STREAM_JITTER);
  const jitter = Float64Array.from({ length: CLOUD }, () => r.float());
  return { xs, jitter };
}

const rawCache = new Map<string, Float64Array>();
const RAW_CACHE_SIZE = 6;

/**
 * Surowe czasy klatki `trials` prób po `n` sesji, próba po próbie (próba k to pozycje k·n … k·n + n − 1).
 * Pierwsze próby nie zależą od liczby prób. Wynik zapamiętany (ostatnie kilka ustawień) — czysta funkcja.
 */
export function drawRaw(env: Env, n: number, trials: number, shape: Shape = 'bell'): Float64Array {
  const key = `${env.seed}|${n}|${trials}|${shape}`;
  const hit = rawCache.get(key);
  if (hit) return hit;
  const rng = env.rng(STREAM_EXP + 2 * n + (shape === 'tail' ? 1 : 0));
  let raw: Float64Array;
  if (shape === 'bell') raw = drawSessionFrames(n * trials, rng, FRAME_CFG).frameMs;
  else {
    raw = TAIL.sampleMany(rng, n * trials);
    for (let i = 0; i < raw.length; i++) raw[i] += TAIL_FLOOR;
  }
  if (rawCache.size >= RAW_CACHE_SIZE) rawCache.delete(rawCache.keys().next().value as string);
  rawCache.set(key, raw);
  return raw;
}

// ───────────────────────────── wyniki prób ─────────────────────────────

export interface Summary {
  n: number;
  trials: number;
  /** Wariancja każdej próby dzielona przez liczbę (ms²). */
  varN: Float64Array;
  /** Średnia z każdej próby (ms). */
  xbar: Float64Array;
}

const sumCache = new WeakMap<Float64Array, Summary>();

/** Wyniki prób z surowych danych (zapamiętane dla tej samej tablicy). */
export function summarize(raw: Float64Array, n: number): Summary {
  const hit = sumCache.get(raw);
  if (hit && hit.n === n) return hit;
  const trials = Math.floor(raw.length / n);
  const varN = new Float64Array(trials);
  const xbar = new Float64Array(trials);
  for (let k = 0; k < trials; k++) {
    const part = raw.subarray(k * n, k * n + n);
    varN[k] = variance(part, 0);
    let s = 0;
    for (let i = 0; i < n; i++) s += part[i];
    xbar[k] = s / n;
  }
  const out = { n, trials, varN, xbar };
  sumCache.set(raw, out);
  return out;
}

/** Jedna próba (surowe czasy) o numerze k (od 0). */
export const trialOf = (raw: Float64Array, n: number, k: number): Float64Array => raw.subarray(k * n, k * n + n);

/** Wyniki „przez liczbę − 1” (× n / (n − 1)) albo odchylenia (pierwiastki). */
export function scaled(xs: ArrayLike<number>, factor: number, sqrt = false): Float64Array {
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = sqrt ? Math.sqrt(xs[i] * factor) : xs[i] * factor;
  return out;
}

export function sumOf(xs: ArrayLike<number>, count = xs.length): number {
  let s = 0;
  for (let i = 0; i < count; i++) s += xs[i];
  return s;
}

const round1 = (x: number): number => Math.round(x * 10) / 10;
/** Suma pokazywana z jednym miejscem i średnia z tej pokazanej sumy: „31 704,6 / 10 000 = 3,17”. */
export function shownSum(xs: ArrayLike<number>): number {
  return round1(sumOf(xs));
}
export function shownMean(xs: ArrayLike<number>): number {
  return xs.length > 0 ? shownSum(xs) / xs.length : NaN;
}

/** Ile wyników leży poniżej progu. */
export function countBelow(xs: ArrayLike<number>, limit: number): number {
  let c = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] < limit) c++;
  return c;
}

// ───────────────────────────── rachunek bez losowania ─────────────────────────────

/** Średnio „przez liczbę” daje prawdę × (n − 1) / n. */
export const factor = (n: number): number => (n - 1) / n;

/** Średnie odchylenie „przez n − 1” z dzwonu: prawdziwe odchylenie × c4(n). */
export function expectedSd(n: number): number {
  const c4 = Math.sqrt(2 / (n - 1)) * Math.exp(logGamma(n / 2) - logGamma((n - 1) / 2));
  return TRUE_SD * c4;
}

/** Środkowe `pct`% pojedynczych wariancji „przez n − 1” z dzwonu (rozkład chi-kwadrat), ms². */
export function middleVar(n: number, pct: number = MIDDLE_PCT): [number, number] {
  const a = (1 - pct / 100) / 2;
  const k = n - 1;
  return [(TRUE_VAR * chi2Quantile(a, k)) / k, (TRUE_VAR * chi2Quantile(1 - a, k)) / k];
}

/** Szansa, że wariancja „przez liczbę” z dzwonu wypadnie poniżej prawdy. */
export { chi2Cdf } from '../../stats/dist';

// ───────────────────────────── próba przykładowa ─────────────────────────────

export interface FixedSample {
  values: readonly number[];
  n: number;
  sum: number;
  mean: number;
  /** Odchylenia i kwadraty od średniej z próby. */
  devs: number[];
  squares: number[];
  ss: number;
  /** Odchylenia i kwadraty od prawdziwej średniej. */
  devsTrue: number[];
  squaresTrue: number[];
  ssTrue: number;
  /** Różnica średnich: średnia z próby − prawdziwa. */
  gap: number;
}

export function fixedSample(values: readonly number[], center: number = TRUE_MEAN): FixedSample {
  const n = values.length;
  const sum = values.reduce((a, x) => a + x, 0);
  const mean = sum / n;
  const devs = values.map((v) => v - mean);
  const squares = devs.map((d) => d * d);
  const devsTrue = values.map((v) => v - center);
  const squaresTrue = devsTrue.map((d) => d * d);
  return {
    values,
    n,
    sum,
    mean,
    devs,
    squares,
    ss: squares.reduce((a, x) => a + x, 0),
    devsTrue,
    squaresTrue,
    ssTrue: squaresTrue.reduce((a, x) => a + x, 0),
    gap: mean - center,
  };
}

export const EX = fixedSample(EXAMPLE);
export const T2 = fixedSample(T2_SAMPLE);
