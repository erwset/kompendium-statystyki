/**
 * Lekcja 3.15 — model: dane Tarasu, krzywa beta (z jej średnią, szczytem, rozrzutem i polem), maszyna „światy,
 * które dały nasze dane", pary Taras–Hol. Czyste obliczenia, bez tekstów.
 *
 * Krzywa beta z parametrami a i b: wysokość w punkcie p rośnie jak p^(a − 1) × (1 − p)^(b − 1);
 * przy płaskim starcie a = 1 + przycięcia, b = 1 + sesje gładkie.
 * Maszyna: w każdym z WORLDS światów prawdziwy odsetek p jest losowany jednostajnie z 0–1, potem w świecie
 * odbywa się tyle sesji, ile u nas (dwumianowy); zostają światy z dokładnie tyloma przycięciami co u nas.
 */
import type { Env } from '../../engine/types';
import { type ContinuousDistribution, betaDist, sampleBeta, sampleBinomial } from '../../stats/dist';

// ───────────────────────────── dane i stałe ─────────────────────────────

/** Taras po przebudowie, sesje po kolei (1 = przycięcie obrazu). */
export const ORDER: readonly number[] = [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0];
export const SESSIONS = ORDER.length;
export const HITS = ORDER.reduce((s, v) => s + v, 0);
export const SMOOTH = SESSIONS - HITS;
export const SHARE = HITS / SESSIONS;
export const A0 = 1 + HITS;
export const B0 = 1 + SMOOTH;
export const THRESHOLD = 0.25;
export const WORLDS = 100_000;
export const BINS = 50;
export const MACHINE_MAX_SESSIONS = 60; // powyżej tego dwumianowy w maszynie liczyłby się za wolno
export const SESSION_GRID = [20, 40, 60, 80, 100] as const; // liczba sesji przy stałym odsetku z danych
export const GOAL = 0.95;
export const HOL_SESSIONS = 200;
export const HOL_HITS = 30;
export const ZERO_RUN = 30; // pułapka 2: sesje bez przycięcia
export const ZERO_MIN = 10;
export const ZERO_MAX = 300;
export const RARE = 0.05;
export const TARAS_GRID = [20, 40, 100, 200] as const; // pułapka 1: sesje Tarasu przy tych samych 15%
export const PAIRS = 10_000;
export const USERS = 500;
export const SEEN_DEFAULT = SESSIONS;
export const STREAM_WORLDS = 1;
export const STREAM_PAIRS = 2;
export const DEFAULT_SEED_X = 11; // ziarno domyślne (wybrane skryptem; kryteria w tests/lessons/3.15.test.ts)
export const STEP_ORDER = ['maszyna', 'ksztalt', 'aktualizacja', 'srednia', 'odpowiedz', 'zamkniecie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Liczba przycięć przy tym samym odsetku z danych i n sesjach (20 → 3, 40 → 6, …). */
export const hitsFor = (n: number): number => Math.round(SHARE * n);
export const hitsIn = (seen: number): number => ORDER.slice(0, seen).reduce((s, v) => s + v, 0);

// ───────────────────────────── krzywa beta ─────────────────────────────

const dists = new Map<string, ContinuousDistribution>();
export function dist(a: number, b: number): ContinuousDistribution {
  const key = `${a}/${b}`;
  let d = dists.get(key);
  if (!d) {
    if (dists.size > 400) dists.clear();
    d = betaDist(a, b);
    dists.set(key, d);
  }
  return d;
}

export const betaMean = (a: number, b: number): number => a / (a + b);
/** Szczyt (najwyższy punkt); przy a = b = 1 krzywa jest płaska i szczytu nie ma. */
export const betaMode = (a: number, b: number): number | null => (a <= 1 && b <= 1 ? null : (a - 1) / (a + b - 2));
export const betaSd = (a: number, b: number): number => Math.sqrt((a * b) / ((a + b) * (a + b) * (a + b + 1)));
export const below = (a: number, b: number, x: number): number => dist(a, b).cdf(x);
export const quantile = (a: number, b: number, p: number): number => dist(a, b).quantile(p);

export interface Summary {
  a: number;
  b: number;
  mean: number;
  mode: number | null;
  sd: number;
  below: number;
  lo: number;
  hi: number;
  peak: number;
}
export function summary(a: number, b: number, thr: number = THRESHOLD): Summary {
  const mode = betaMode(a, b);
  const d = dist(a, b);
  return {
    a, b, mean: betaMean(a, b), mode, sd: betaSd(a, b), below: d.cdf(thr),
    lo: d.quantile(0.05), hi: d.quantile(0.95), peak: mode === null ? 1 : d.pdf(mode),
  };
}

export const CURVE_POINTS = 121;
export const COLUMNS = 100;
const caches = new Map<string, number[]>();
function cached(key: string, make: () => number[]): number[] {
  let v = caches.get(key);
  if (!v) {
    if (caches.size > 600) caches.clear();
    v = make();
    caches.set(key, v);
  }
  return v;
}
/** Wysokość krzywej w CURVE_POINTS równo rozłożonych punktach 0…1. */
export const curveY = (a: number, b: number): number[] =>
  cached(`y${a}/${b}`, () => Array.from({ length: CURVE_POINTS }, (_, i) => dist(a, b).pdf(i / (CURVE_POINTS - 1))));
/** Średnia wysokość krzywej w każdym z COLUMNS pasków szerokości 1 / COLUMNS (pole paska = szansa, że odsetek w nim leży). */
export const columnY = (a: number, b: number): number[] =>
  cached(`c${a}/${b}`, () => {
    const d = dist(a, b);
    const edges = Array.from({ length: COLUMNS + 1 }, (_, i) => d.cdf(i / COLUMNS));
    return Array.from({ length: COLUMNS }, (_, i) => (edges[i + 1] - edges[i]) * COLUMNS);
  });

/** Szansa „odsetek poniżej progu" przy n sesjach i stałym odsetku z danych. */
export const chanceForSessions = (n: number): number => below(1 + hitsFor(n), 1 + n - hitsFor(n), THRESHOLD);
/** Najmniejsza liczba sesji z siatki, przy której ta szansa sięga celu. */
export const minSessionsFor = (goal: number = GOAL): number | null => SESSION_GRID.find((n) => chanceForSessions(n) >= goal) ?? null;

// ───────────────────────────── maszyna światów ─────────────────────────────

export interface Machine {
  worlds: number;
  sessions: number;
  hits: number;
  all: number[]; // światy w każdym z BINS koszyków prawdziwego odsetka
  kept: number[]; // zachowane światy (dokładnie `hits` przycięć w `sessions` sesjach)
  keptN: number;
  keptAbove: number; // zachowane z prawdziwym odsetkiem powyżej progu
  keptMean: number;
}
const machines = new Map<string, Machine>();
export function runMachine(env: Env, worlds: number = WORLDS, sessions: number = SESSIONS, hits: number = HITS): Machine {
  const key = `${env.seed}/${worlds}/${sessions}/${hits}`;
  const hit = machines.get(key);
  if (hit) return hit;
  const rng = env.rng(STREAM_WORLDS);
  const all = new Array<number>(BINS).fill(0);
  const kept = new Array<number>(BINS).fill(0);
  let keptN = 0, keptAbove = 0, sumP = 0;
  for (let w = 0; w < worlds; w++) {
    const p = rng.float();
    const k = sampleBinomial(rng, sessions, p);
    const bin = Math.min(BINS - 1, Math.floor(p * BINS));
    all[bin]++;
    if (k === hits) {
      kept[bin]++;
      keptN++;
      sumP += p;
      if (p > THRESHOLD) keptAbove++;
    }
  }
  const m: Machine = { worlds, sessions, hits, all, kept, keptN, keptAbove, keptMean: keptN > 0 ? sumP / keptN : 0 };
  if (machines.size > 12) machines.clear();
  machines.set(key, m);
  return m;
}
/** Gęstość histogramu zachowanych światów (pole wszystkich słupków = 1), do porównania z krzywą. */
export const barDensity = (m: Machine): number[] => m.kept.map((c) => (m.keptN > 0 ? (c * BINS) / m.keptN : 0));

// ───────────────────────────── pary Taras–Hol ─────────────────────────────

/** Szansa, że odsetek z krzywej T jest wyższy niż z krzywej H (sumowanie po paskach szerokości 1/400). */
export function probGreater(aT: number, bT: number, aH: number, bH: number, steps = 400): number {
  const t = dist(aT, bT), h = dist(aH, bH);
  let total = 0, prev = 0;
  for (let i = 1; i <= steps; i++) {
    const cur = t.cdf(i / steps);
    total += (cur - prev) * h.cdf((i - 0.5) / steps);
    prev = cur;
  }
  return total;
}
/** To samo z PAIRS losowych par (po jednym losowaniu z każdej krzywej). */
export function simulateGreater(env: Env, aT: number, bT: number, aH: number, bH: number, pairs: number = PAIRS): number {
  const rng = env.rng(STREAM_PAIRS);
  let wins = 0;
  for (let i = 0; i < pairs; i++) {
    const t = sampleBeta(rng, aT, bT);
    if (t > sampleBeta(rng, aH, bH)) wins++;
  }
  return wins / pairs;
}

// ───────────────────────────── zero przycięć ─────────────────────────────

/** Punkt, poniżej którego leży 95% pola krzywej z zerem przycięć w n sesjach (a = 1, b = n + 1). */
export const zeroBound = (n: number): number => quantile(1, n + 1, 0.95);
export const zeroAbove = (n: number, x: number = RARE): number => 1 - below(1, n + 1, x);
