/**
 * Lekcja 9.13 „Stopień 10 pasuje najlepiej — to czemu przewiduje najgorzej?” — stałe i czyste obliczenia (bez tekstów).
 *
 * Dane główne: Arena, dwa tygodnie po 20 sesji (te same liczby awatarów 5, 8, …, 62). Przepis obu tablic: prawda
 * `10 + 0,004 × awatary²` + szum o odchyleniu 1 ms, zaokrąglone do 0,1. Tydzień 1 = dane uczące, tydzień 2 = nowe dane.
 * Wielomiany liczy `polynomialFit` (kolumny wyśrodkowane i przeskalowane). Podział na części jest stały: sesja nr i
 * (od 0, według awatarów) trafia do części i mod k. Piaskownica i pułapka 2 używają tych samych funkcji na własnych danych.
 */
import { mean, variance } from '../../stats/describe';
import { kFoldIndices, polynomialFit } from '../../stats/models';
import type { Rng } from '../../stats/rng';

export const STREAM_BUNDLE = 1, STREAM_SAND = 2, STREAM_SAND2 = 3, STREAM_FOLDS = 4, STREAM_SAND_BUNDLE = 5, STREAM_TRAP = 6, STREAM_REPEAT = 7, STREAM_TASK = 8;
/** Ziarno domyślne: wiązka z kroku 3 i jedna symulacja z pułapki 2 pokazują to, co mówią mediany (kryteria w tests/lessons/9.13.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_913 = 16;

export const STEP_ORDER = ['stopien', 'tydzien2', 'wiazka', 'walidacja', 'krzywa', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

export const N = 20, FOLDS = 5, MAX_FOLDS = 20, MAX_DEGREE = 10, X_MIN = 5, X_MAX = 62, DEFAULT_DEGREE = 2;
export const AVATARS: readonly number[] = Array.from({ length: N }, (_, i) => X_MIN + 3 * i);
/** Tydzień 1 (dane uczące) i tydzień 2 (nowe dane): czas klatki w ms. */
export const WEEK1: readonly number[] = [9.9, 10.7, 10.2, 9.6, 10.2, 11.5, 11.7, 11.3, 13.6, 14.2, 16.1, 17.7, 14.8, 18.5, 19.2, 21.4, 20.5, 23.5, 23.3, 26.0];
export const WEEK2: readonly number[] = [10.9, 8.3, 10.3, 9.6, 13.1, 13.0, 12.2, 12.9, 12.8, 15.0, 13.5, 15.3, 17.9, 18.3, 18.1, 19.9, 21.6, 21.6, 23.6, 25.8];
export const TRUTH_BASE = 10, TRUTH_CURVE = 0.004, NOISE_SD = 1;
export const truthAt = (avatars: number): number => TRUTH_BASE + TRUTH_CURVE * avatars * avatars;
export const DEGREES: readonly number[] = Array.from({ length: MAX_DEGREE }, (_, i) => i + 1);

/** Zestaw danych: sesje uczące (x, y1), sesje do sprawdzenia (x2, y2) i — gdy są gracze — numer gracza każdej sesji uczącej. */
export interface Sets {
  x: number[];
  y1: number[];
  x2: number[];
  y2: number[];
  player?: number[];
}
export const TABLES: Sets = { x: [...AVATARS], y1: [...WEEK1], x2: [...AVATARS], y2: [...WEEK2] };

// ───────────────────────────── dopasowanie i błędy ─────────────────────────────

type Predict = (x: number) => number;
const squares = (model: Predict, x: readonly number[], y: readonly number[]): number[] => x.map((v, i) => (y[i] - model(v)) ** 2);
const total = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
export const fitAt = (x: readonly number[], y: readonly number[], degree: number): Predict => polynomialFit(x, y, degree).predict;

/** Podział stały: sesja i (od 0) → część i mod k. */
export const foldFixed = (n: number, k: number): number[] => Array.from({ length: n }, (_, i) => i % k);

export interface PartInfo {
  part: number;
  held: number[];
  predicted: number[];
  actual: number[];
  squares: number[];
  sum: number;
}
/** Jedna część: uczenie na sesjach spoza niej, sprawdzanie na niej. `part` liczone od 0. */
export function partInfo(x: readonly number[], y: readonly number[], degree: number, fold: readonly number[], part: number): PartInfo {
  const keep = x.map((_, i) => i).filter((i) => fold[i] !== part), held = x.map((_, i) => i).filter((i) => fold[i] === part);
  const model = fitAt(keep.map((i) => x[i]), keep.map((i) => y[i]), degree);
  const predicted = held.map((i) => model(x[i])), actual = held.map((i) => y[i]), sq = actual.map((v, j) => (v - predicted[j]) ** 2);
  return { part, held, predicted, actual, squares: sq, sum: total(sq) };
}
/** Sumy kwadratów odstępów na odłożonych częściach (część 0, 1, …). */
export const foldSums = (x: readonly number[], y: readonly number[], degree: number, fold: readonly number[], k: number): number[] =>
  Array.from({ length: k }, (_, p) => partInfo(x, y, degree, fold, p).sum);

export interface DegreeRow {
  degree: number;
  /** Średni kwadrat odstępu na danych uczących, na sesjach do sprawdzenia i w walidacji krzyżowej. */
  train: number;
  test: number;
  cv: number;
  r2Train: number;
  r2Test: number;
  sums: number[];
}
export function evaluate(s: Sets, degree: number, fold: readonly number[], k: number): DegreeRow {
  const model = fitAt(s.x, s.y1, degree), m = mean(s.y1);
  const sseTrain = total(squares(model, s.x, s.y1)), sseTotal = total(s.y1.map((v) => (v - m) ** 2));
  const test = total(squares(model, s.x2, s.y2)) / s.x2.length, sums = foldSums(s.x, s.y1, degree, fold, k);
  return { degree, train: sseTrain / s.x.length, test, cv: total(sums) / s.x.length, r2Train: 1 - sseTrain / sseTotal, r2Test: 1 - test / variance(s.y2, 0), sums };
}

let tableCache: DegreeRow[] | null = null;
/** Stopnie 1…10 na tablicach lekcji, stały podział na 5 części. */
export function degreeTable(): DegreeRow[] {
  if (!tableCache) tableCache = DEGREES.map((d) => evaluate(TABLES, d, foldFixed(N, FOLDS), FOLDS));
  return tableCache;
}
export const rowOf = (degree: number): DegreeRow => degreeTable()[degree - 1];
/** Wszystkie stopnie o najmniejszej wartości (remisy — wszystkie). */
export function bestDegrees(rows: readonly DegreeRow[], key: 'train' | 'test' | 'cv'): number[] {
  const lo = Math.min(...rows.map((r) => r[key]));
  return rows.filter((r) => r[key] === lo).map((r) => r.degree);
}
export const rmse = (mse: number): number => Math.sqrt(mse);
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/** Punkty krzywej wielomianu dla wykresu: co 1 awatar od 5 do 62. */
export const CURVE_X: readonly number[] = Array.from({ length: X_MAX - X_MIN + 1 }, (_, i) => X_MIN + i);
export const curveOf = (x: readonly number[], y: readonly number[], degree: number, at: readonly number[] = CURVE_X): number[] => {
  const model = fitAt(x, y, degree);
  return at.map(model);
};

const curveCache = new Map<number, number[]>();
/** Krzywa stopnia `degree` dopasowana do tygodnia 1 (z pamięcią podręczną), w punktach CURVE_X. */
export const fullCurve = (degree: number): number[] => {
  if (!curveCache.has(degree)) curveCache.set(degree, curveOf(TABLES.x, TABLES.y1, degree));
  return curveCache.get(degree)!;
};
/** Wartość krzywej z CURVE_X przy `x` awatarach (x całkowite). */
export const curveAt = (curve: readonly number[], x: number): number => curve[Math.round(x) - X_MIN];

// ───────────────────────────── wiązka krzywych (krok 3) ─────────────────────────────

export const BUNDLE_RUNS = 20, BUNDLE_DEGREES: readonly number[] = [1, 2, 3, 5, 9], BUNDLE_X: readonly number[] = Array.from({ length: 41 }, (_, i) => X_MIN + ((X_MAX - X_MIN) * i) / 40);
export interface Bundle {
  /** curves[j][r] = krzywa stopnia BUNDLE_DEGREES[j] dopasowana do r-tego losowania, w punktach BUNDLE_X. */
  curves: number[][][];
}
/** Inne 20 sesji z tego samego świata (te same awatary, ta sama prawda, nowy szum), `runs` razy. */
export function drawBundle(rng: Rng, runs: number = BUNDLE_RUNS): Bundle {
  const curves: number[][][] = BUNDLE_DEGREES.map(() => []);
  for (let r = 0; r < runs; r++) {
    const y = AVATARS.map((a) => truthAt(a) + rng.normal(0, NOISE_SD));
    BUNDLE_DEGREES.forEach((d, j) => curves[j].push(curveOf(AVATARS, y, d, BUNDLE_X)));
  }
  return { curves };
}
/** Przewidywania przy końcu osi (62 awatary): średnia, prawda, obciążenie (średnia − prawda) i rozrzut (przez liczbę losowań). */
export function bundleAtEnd(b: Bundle, degree: number): { mean: number; truth: number; bias: number; sd: number } {
  const vals = b.curves[BUNDLE_DEGREES.indexOf(degree)].map((c) => c[c.length - 1]), m = mean(vals), truth = truthAt(X_MAX);
  return { mean: m, truth, bias: m - truth, sd: Math.sqrt(mean(vals.map((v) => (v - m) ** 2))) };
}
/**
 * Bez losowania, przy 62 awatarach: obciążenie = przewidywanie krzywej dopasowanej do samej prawdy − prawda
 * (dopasowanie jest liniowe w czasach klatki), rozrzut = szum × pierwiastek z sumy kwadratów wag sesji w przewidywaniu.
 */
export function exactAtEnd(degree: number): { bias: number; sd: number } {
  const at = [X_MAX], bias = curveOf(AVATARS, AVATARS.map(truthAt), degree, at)[0] - truthAt(X_MAX);
  let s2 = 0;
  for (let i = 0; i < N; i++) s2 += curveOf(AVATARS, AVATARS.map((_, j) => (j === i ? 1 : 0)), degree, at)[0] ** 2;
  return { bias, sd: NOISE_SD * Math.sqrt(s2) };
}
export const BUNDLE_EXACT: Record<number, { bias: number; sd: number }> = Object.fromEntries(BUNDLE_DEGREES.map((d) => [d, exactAtEnd(d)]));
export const BUNDLE_OFFLINE_RUNS = 4000;
/** Przeliczone offline (Python, 4000 losowań): przy 62 awatarach obciążenie i rozrzut przewidywań wielomianu danego stopnia. */
export const BUNDLE_OFFLINE: Record<number, { bias: number; sd: number }> = {
  1: { bias: -2.04, sd: 0.43 }, 2: { bias: 0, sd: 0.62 }, 3: { bias: -0.01, sd: 0.75 }, 5: { bias: 0.01, sd: 0.9 }, 9: { bias: 0, sd: 1.0 },
};

// ───────────────────────────── piaskownica: dane o dowolnej liczbie sesji ─────────────────────────────

/** Nowe sesje: awatary równo od 5 do 62, czas klatki = prawda + szum o odchyleniu `noise` (dwa niezależne zbiory: uczący i do sprawdzenia). */
export function drawFresh(rng: Rng, n: number, noise: number): Sets {
  const x = Array.from({ length: n }, (_, i) => X_MIN + ((X_MAX - X_MIN) * i) / (n - 1)), r2 = rng.fork();
  return { x, y1: x.map((a) => truthAt(a) + rng.normal(0, noise)), x2: [...x], y2: x.map((a) => truthAt(a) + r2.normal(0, noise)) };
}
/** Dla n = 20 dokładnie tablice lekcji (szum skalowany względem prawdy: przy 1 ms bez zmian), inaczej nowe sesje. */
export function drawSets(rng: Rng, n: number, noise: number): Sets {
  if (n !== N) return drawFresh(rng, n, noise);
  const scaled = (tab: readonly number[]): number[] => AVATARS.map((a, i) => truthAt(a) + noise * (tab[i] - truthAt(a)));
  return { x: [...AVATARS], y1: scaled(WEEK1), x2: [...AVATARS], y2: scaled(WEEK2) };
}

/** Pułapka 2 i piaskownica „gracze”: 20 graczy po 5 sesji, każdy gra przy podobnej liczbie awatarów (swój serwer). */
export const WORLD = { players: 20, sessions: 5, userSd: 1, sessionSd: 0.5, jitter: 2 } as const;
export function drawWorld(rng: Rng): { x: number[]; y: number[]; player: number[] } {
  const base = [...Array.from({ length: WORLD.players }, (_, j) => X_MIN + ((X_MAX - X_MIN) * j) / (WORLD.players - 1))];
  rng.shuffle(base);
  const level = base.map(() => rng.normal(0, WORLD.userSd)), x: number[] = [], y: number[] = [], player: number[] = [];
  base.forEach((b, j) => {
    for (let s = 0; s < WORLD.sessions; s++) {
      const a = Math.min(X_MAX, Math.max(X_MIN, b + rng.normal(0, WORLD.jitter)));
      x.push(a); y.push(truthAt(a) + level[j] + rng.normal(0, WORLD.sessionSd)); player.push(j);
    }
  });
  return { x, y, player };
}
/** Dane „gracze”: uczące — jedna próba świata, do sprawdzenia — druga próba z nowymi graczami. */
export function drawPlayerSets(rng: Rng): Sets {
  const a = drawWorld(rng), b = drawWorld(rng);
  return { x: a.x, y1: a.y, x2: b.x, y2: b.y, player: a.player };
}

export type SplitMode = 'staly' | 'losowy' | 'gracze';
/** Liczba części nie większa niż liczba sesji (po graczach: niż liczba graczy). */
export const foldsFor = (s: Sets, k: number, mode: SplitMode): number => Math.min(k, mode === 'gracze' && s.player ? WORLD.players : s.x.length);
/** Przydział sesji do części. */
export function foldAssign(s: Sets, k: number, mode: SplitMode, rng: Rng): number[] {
  const folds = foldsFor(s, k, mode), n = s.x.length;
  if (mode === 'staly') return foldFixed(n, folds);
  if (mode === 'gracze' && s.player) {
    const byPlayer = kFoldIndices(WORLD.players, folds, rng);
    return s.player.map((p) => byPlayer[p]);
  }
  return Array.from(kFoldIndices(n, folds, rng));
}
/** Największy stopień, który da się dopasować na każdym zestawie uczącym: liczba sesji uczących (n minus największa odłożona część) − 2, bo stopień d ma d + 1 współczynników i potrzebuje więcej sesji niż współczynników. */
export function usableDegree(degree: number, n: number, largestHeld: number): number {
  return Math.max(1, Math.min(degree, n - largestHeld - 2));
}

// ───────────────────────────── pułapka 2: jedna symulacja i mediany ─────────────────────────────

export const TRAP_DEGREES = [2, 6] as const, TRAP_RUNS = 500, TRAP_CHUNK = 5;
export interface TrapRun {
  /** Po jednym wyniku na stopień z TRAP_DEGREES: walidacja z losowym podziałem sesji, z podziałem po graczach, prawda dla nowych graczy. */
  random: number[];
  group: number[];
  truth: number[];
}
export function trapRun(rng: Rng): TrapRun {
  const s = drawPlayerSets(rng), n = s.x.length;
  const random = foldAssign(s, FOLDS, 'losowy', rng), group = foldAssign(s, FOLDS, 'gracze', rng);
  const cv = (fold: readonly number[], d: number): number => total(foldSums(s.x, s.y1, d, fold, FOLDS)) / n;
  return {
    random: TRAP_DEGREES.map((d) => cv(random, d)), group: TRAP_DEGREES.map((d) => cv(group, d)),
    truth: TRAP_DEGREES.map((d) => total(squares(fitAt(s.x, s.y1, d), s.x2, s.y2)) / s.x2.length),
  };
}
export const median = (xs: readonly number[]): number => {
  const v = [...xs].sort((a, b) => a - b), h = v.length >> 1;
  return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2;
};
export function medianRuns(runs: readonly TrapRun[]): TrapRun {
  const med = (key: keyof TrapRun): number[] => TRAP_DEGREES.map((_, j) => median(runs.map((r) => r[key][j])));
  return { random: med('random'), group: med('group'), truth: med('truth') };
}
/** Przeliczone offline (Python, 3000 symulacji): mediany z 500 symulacji dają to samo z dokładnością do ok. 0,05. */
export const TRAP_OFFLINE_RUNS = 3000;
export const TRAP_OFFLINE: TrapRun = { random: [1.13, 1.05], group: [1.43, 1.92], truth: [1.37, 1.52] };
