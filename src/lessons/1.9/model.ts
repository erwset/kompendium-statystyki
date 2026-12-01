/**
 * Lekcja 1.9 — stałe i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Kroki 1–7: dwa stałe zestawy po 10 sesji odniesienia (czas klatki w ms, czas ładowania w s) i sesja zgłoszona.
 * Krok 8, pułapka 1, zadanie 2: 1000 czasów ładowania z generatora (mediana 3 s, rozrzut log 0,8 — jak w lekcji 1.7)
 * i 1000 czasów klatki z dzwonu Areny na średnim sprzęcie (20 ± 2 ms). Pułapka 2 i piaskownica: Arena w świecie
 * dwóch klas z lekcji 1.7 (`generateMixture`). Wszystko z jednego strumienia z potomkami (`dataForks`).
 * Odchylenie zawsze przez liczbę (jak w lekcjach 1.4 i 1.6). Prawda bez losowania: rozkład logarytmiczno-normalny
 * i dzwon (`normalSf`).
 */
import { mean, sdPopulation, skewness, zScores } from '../../stats/describe';
import { normalQuantile, normalSf } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_MIXTURE, drawSessionFrames, drawStandardNormals, durationsFromZ, generateMixture, mixtureTruth, zoneFrameMs } from '../../world';

// ───────────────────────────── kroki 1–7: małe zestawy ─────────────────────────────

/** 10 sesji odniesienia: czas klatki (ms), rosnąco. */
export const FRAME_REF: readonly number[] = [17, 17, 19, 19, 20, 20, 21, 21, 23, 23];
/** 10 sesji odniesienia: czas ładowania (s), rosnąco. */
export const LOAD_REF: readonly number[] = [2, 2, 3, 3, 3, 5, 6, 6, 8, 12];
/** Sesja zgłoszona przez gracza. */
export const FLAG_FRAME = 24;
export const FLAG_LOAD = 9;
/** Próg alarmu w wynikach z (krok 7) i suwak. */
export const Z_ALARM = 2;
export const Z_SLIDER = { min: 0, max: 4, step: 0.1 } as const;

export interface RefStats {
  values: readonly number[];
  n: number;
  sum: number;
  mean: number;
  /** Odchylenia od średniej (wartość − średnia). */
  devs: number[];
  sumSq: number;
  variance: number;
  sd: number;
  /** Wyniki z (odchylenie przez liczbę). */
  z: number[];
  skew: number;
}

export function refStats(xs: readonly number[]): RefStats {
  const m = mean(xs);
  const devs = xs.map((v) => v - m);
  const sumSq = devs.reduce((a, d) => a + d * d, 0);
  const sd = sdPopulation(xs);
  return { values: xs, n: xs.length, sum: xs.reduce((a, v) => a + v, 0), mean: m, devs, sumSq, variance: sumSq / xs.length, sd, z: Array.from(zScores(xs, 0)), skew: skewness(xs) };
}

export const FRAME = refStats(FRAME_REF);
export const LOAD = refStats(LOAD_REF);

/** Ile sesji z zestawu ma wartość ściśle mniejszą niż x. */
export const countBelow = (xs: ArrayLike<number>, x: number): number => {
  let c = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] < x) c++;
  return c;
};
/** Ile wartości jest ściśle większych niż próg. */
export const countAbove = (xs: ArrayLike<number>, t: number): number => {
  let c = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] > t) c++;
  return c;
};

// ───────────────────────────── duże zbiory z generatora ─────────────────────────────

export const N_BIG = 1000;
export const LOAD_MEDIAN_S = 3;
export const LOAD_SIGMA = 0.8;
/** Dzwon czasu klatki: Arena, średni sprzęt. */
export const BELL_MS = zoneFrameMs('arena', 1);
export const BELL_SD = DEFAULT_MIXTURE.sdMs;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.9.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_1_9 = 22;
export const STREAM_DATA = 1;

export const drawLoads = (n: number, rng: Rng): number[] => Array.from(durationsFromZ(drawStandardNormals(n, rng), LOAD_MEDIAN_S, LOAD_SIGMA));
export const drawBell = (n: number, rng: Rng): number[] =>
  Array.from(drawSessionFrames(n, rng, { zone: 'arena', hardwareShares: [0, 1, 0], sdMs: BELL_SD, decimals: null }).frameMs);

export interface Mix {
  /** Czas klatki w Arenie (ms). */
  frame: number[];
  /** Czy sesja jest na słabym sprzęcie. */
  weak: boolean[];
}
export function drawMix(rng: Rng): Mix {
  const m = generateMixture({ n: N_BIG }, rng);
  return { frame: Array.from(m.value), weak: Array.from(m.hardware, (h) => h === 0) };
}

/** Generatory potomne strumienia danych (kolejność stała — kroki, piaskownica, pułapki i zadania biorą te same sesje). */
export function dataForks(rng: Rng): { loads: Rng; bell: Rng; mix: Rng } {
  const loads = rng.fork(1);
  const bell = rng.fork(2);
  return { loads, bell, mix: rng.fork(3) };
}

/** Średnia, odchylenie (przez liczbę) i wyniki z dużego zbioru. */
export interface Std {
  mean: number;
  sd: number;
  z: Float64Array;
}
const stdMemo = new WeakMap<object, Std>();
export function stdOf(xs: readonly number[]): Std {
  const hit = stdMemo.get(xs);
  if (hit) return hit;
  const out = { mean: mean(xs), sd: sdPopulation(xs), z: zScores(xs, 0) };
  stdMemo.set(xs, out);
  return out;
}

// ───────────────────────────── prawda bez losowania ─────────────────────────────

/** Rozkład logarytmiczno-normalny czasów ładowania: średnia i odchylenie. */
export const LOAD_TRUTH = (() => {
  const e = Math.exp(LOAD_SIGMA * LOAD_SIGMA);
  const m = LOAD_MEDIAN_S * Math.sqrt(e);
  return { mean: m, sd: m * Math.sqrt(e - 1) };
})();
/** Część ładowań z wynikiem z powyżej z (prawda). */
export function loadAboveTruth(z: number): number {
  const x = LOAD_TRUTH.mean + z * LOAD_TRUTH.sd;
  return x <= 0 ? 1 : normalSf(Math.log(x / LOAD_MEDIAN_S) / LOAD_SIGMA);
}
export const loadBelowTruth = (z: number): number => 1 - loadAboveTruth(z);
/** Część dzwonu powyżej z / poniżej z. */
export const bellAboveTruth = (z: number): number => normalSf(z);
export const bellBelowTruth = (z: number): number => normalCdf(z);
/** Wynik z najkrótszego możliwego ładowania (0 s). */
export const LOAD_Z_ZERO = -LOAD_TRUTH.mean / LOAD_TRUTH.sd;
/** Od jakiego wyniku z zaczyna się 1% najdłuższych ładowań (prawda) i 1% najwyższych wartości dzwonu. */
export const TOP_SHARE = 0.01;
export const LOAD_Z_TOP = (LOAD_MEDIAN_S * Math.exp(LOAD_SIGMA * normalQuantile(1 - TOP_SHARE)) - LOAD_TRUTH.mean) / LOAD_TRUTH.sd;
export const BELL_Z_TOP = normalQuantile(1 - TOP_SHARE);
/** Skośność rozkładu logarytmiczno-normalnego (prawda). */
export const LOAD_SKEW_TRUTH = (() => {
  const e = Math.exp(LOAD_SIGMA * LOAD_SIGMA);
  return (e + 2) * Math.sqrt(e - 1);
})();

/** Progi z pułapki 1. */
export const TRAP_Z_HI = [2, 3] as const;
export const TRAP_Z_LO = -1;

// ───────────────────────────── świat dwóch klas (pułapka 2, piaskownica, zadanie 5) ─────────────────────────────

export const MIX_TRUTH = mixtureTruth();
export const WEAK_MS = MIX_TRUTH.means[0];
export const STRONG_MS = MIX_TRUTH.means[1];
export const MIX_SD = MIX_TRUTH.sd;
/** Sesja na mocnym sprzęcie z pułapki 2 (ms). */
export const TRAP2_MS = BELL_MS;

export type Group = 'cala' | 'slaby' | 'mocny';
export const groupValues = (mix: Mix, g: Group): number[] => (g === 'cala' ? mix.frame : mix.frame.filter((_, i) => (g === 'slaby' ? mix.weak[i] : !mix.weak[i])));
export const groupTruth = (g: Group): { mean: number; sd: number } =>
  g === 'cala' ? { mean: MIX_TRUTH.mean, sd: MIX_TRUTH.totalSd } : { mean: g === 'slaby' ? WEAK_MS : STRONG_MS, sd: MIX_SD };
/** Jaka część całej Areny jest wolniejsza od jej średniej (z > 0). Mieszanka nie jest symetryczna, więc to nie połowa. */
export const MIX_ABOVE_MEAN = MIX_TRUTH.shares.reduce((a, w, i) => a + w * normalSf((MIX_TRUTH.mean - MIX_TRUTH.means[i]) / MIX_SD), 0);
/** Wynik z sesji zgłoszonej (czas klatki) względem 10 sesji odniesienia z kroków. */
export const FLAG_FRAME_Z = (FLAG_FRAME - FRAME.mean) / FRAME.sd;

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1 (Warsztat, średni sprzęt): klatka i ładowanie. */
export const T1 = { frame: 19.2, frameMean: roundTo(zoneFrameMs('warsztat', 1), 1), frameSd: 1.6, load: 14, loadMean: 6, loadSd: 4 } as const;
/** Zadanie 2: suwak progu i pas „ok. 1%”. */
export const MANIP = { min: 1, max: 5, step: 0.1, def: 2, lo: 0.005, hi: 0.015 } as const;
/** Wynik z, od którego (prawda generatora) ponad progiem zostaje górna granica pasa — tu odsetek wchodzi w pas przy przesuwaniu w prawo. */
export const LOAD_Z_BAND = (LOAD_MEDIAN_S * Math.exp(LOAD_SIGMA * normalQuantile(1 - MANIP.hi)) - LOAD_TRUTH.mean) / LOAD_TRUTH.sd;
export const MANIP_GRID: readonly number[] = Array.from({ length: Math.round((MANIP.max - MANIP.min) / MANIP.step) + 1 }, (_, i) => roundTo(MANIP.min + i * MANIP.step, 1));
/** Zadanie 3 (Galeria, średni sprzęt). */
export const T3 = { mean: zoneFrameMs('galeria', 1), sd: 1.5, z: 2.5 } as const;
/** Zadanie 4. */
export const T4 = { session: 812, zFrame: -2.5, zLoad: 2.5, zThr: 3 } as const;

// ───────────────────────────── drobne ─────────────────────────────

/** Zaokrąglenie do d miejsc tak jak przy wyświetlaniu (połówki w górę). */
export function roundTo(x: number, d: number): number {
  return (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;
}
