/**
 * Lekcja 5.20 — model: stałe „Tygodnia Stacji”, wzory na potrzebną liczebność (dokładność = 2 błędy standardowe)
 * i symulacje do pułapek i piaskownicy. Bez tekstów.
 *
 * Wzory w src/stats/sampling.ts (sampleSizeProportion itd.) liczą z mnożnikiem 1,96; lekcja uczy „dokładność = 2 błędy
 * standardowe” (czwórka we wzorze), więc rachunki są tutaj, w jednej linijce każdy.
 */
import type { Env } from '../../engine/types';
import { logNormalDist, sampleBeta } from '../../stats/dist';
import { percentileSorted } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { CRASH_CHANCE, DEFAULT_TELEMETRY, HARDWARE_SHARES, sessionFramesTruth } from '../../world';

const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────── dane ─────────────

/** Tydzień Stacji: liczba sesji i obecna częstość zapisu pełnej telemetrii. */
export const WEEK_N = 70_000;
export const RATE_NOW = 0.05;
export const N_NOW = Math.round(WEEK_N * RATE_NOW);
/** Miesiąc (część 5: 300 000 sesji) — wariant „raportuj miesięcznie”. */
export const MONTH_N = 300_000;
export const N_MONTH = Math.round(MONTH_N * RATE_NOW);
/** Odsetek awarii = Σ udział klasy × szansa awarii klasy (25/45/30% × 27/14/7%) = 0,1515. */
export const CRASH = round(HARDWARE_SHARES.reduce((a, s, k) => a + s * CRASH_CHANCE[k], 0), 4);
/** Dokładność = tyle błędów standardowych w jedną stronę. */
export const Z = 2;
/** Wymaganie szefa: ±0,5 punktu procentowego (ułamek). */
export const TARGET = 0.005;

/** Czas ładowania strefy (mocny sprzęt, DEFAULT_TELEMETRY): logarytmiczno-normalny, mediana 3 s, σ 0,4. */
export const LOAD_MEDIAN = DEFAULT_TELEMETRY.loadMedianSec[2];
export const LOAD_SIGMA = DEFAULT_TELEMETRY.loadSigma;
export const LOAD = logNormalDist(Math.log(LOAD_MEDIAN), LOAD_SIGMA);
/** Odchylenie czasu ładowania — pokazywane z trzema miejscami (1,354 s) i z tej liczby liczone. */
export const LOAD_SD = round(Math.sqrt(LOAD.variance), 3);
export const LOAD_E = 0.1;
export const QS = [0.5, 0.95, 0.99] as const;

/** Zawieszenie klienta: 30 na 10 000 sesji dnia (5.10). */
export const HANG = 30 / 10_000;
export const RULE = 3;

/** Arena: czasy klas 25/20/16 ms, odchylenia w klasach 8/3/1,5 ms (5.2). */
const CLASS_SD = [8, 3, 1.5];
const ARENA = sessionFramesTruth({ zone: 'arena' });
export const ARENA_MEAN = HARDWARE_SHARES.reduce((a, s, k) => a + s * ARENA.classMs[k], 0);
export const ARENA_SD = round(Math.sqrt(HARDWARE_SHARES.reduce((a, s, k) => a + s * (CLASS_SD[k] ** 2 + (ARENA.classMs[k] - ARENA_MEAN) ** 2), 0)), 2);
export const DIFF_SHARE = 0.02;
export const DIFF = round(DIFF_SHARE * ARENA_MEAN, 1);
export const DIFF_FACTOR = 16;

/** Użytkownicy dnia: (sesji na użytkownika, użytkowników) — suma kwadratów 132 600 na 10 000 sesji. */
export const USER_GROUPS: ReadonlyArray<readonly [number, number]> = [[1, 800], [3, 500], [6, 400], [12, 200], [29, 100]];
export const DAY_SESSIONS = USER_GROUPS.reduce((a, [m, u]) => a + m * u, 0);
export const DAY_USERS = USER_GROUPS.reduce((a, [, u]) => a + u, 0);
export const SUM_SQ = USER_GROUPS.reduce((a, [m, u]) => a + m * m * u, 0);
export const CLUSTER = SUM_SQ / DAY_SESSIONS;
export const ICC = 0.1;
/** Efekt schematu pokazywany z dwoma miejscami (2,23) i z tej liczby liczony. */
export const DEFF = round(1 + (CLUSTER - 1) * ICC, 2);

// ───────────── wzory ─────────────

/** Błąd standardowy odsetka (ułamek); z populacją N — z poprawką √(1 − n / N). */
export const seProp = (p: number, n: number, N = Infinity): number => Math.sqrt((p * (1 - p)) / n) * (Number.isFinite(N) ? Math.sqrt(Math.max(0, 1 - n / N)) : 1);
export const marginProp = (p: number, n: number, N = Infinity): number => Z * seProp(p, n, N);
export const n0Prop = (p: number, E: number): number => (Z * Z * p * (1 - p)) / (E * E);
export const n0Mean = (sd: number, E: number): number => (Z * Z * sd * sd) / (E * E);
/** Gęstość rozkładu w punkcie percentyla q. */
export const densityAt = (q: number, dist = LOAD): number => dist.density(dist.quantile(q));
export const n0Quantile = (q: number, E: number, dist = LOAD): number => (Z * Z * q * (1 - q)) / (densityAt(q, dist) ** 2 * E * E);
export const nRare = (p: number): number => RULE / p;
export const nDiff = (sd: number, d: number): number => (DIFF_FACTOR * sd * sd) / (d * d);
/** Częstość próbkowania z poprawką: 1 / (1 + populacja / potrzebna liczebność). */
export const fpcRate = (n0: number, N: number): number => 1 / (1 + N / n0);
export const fpcN = (n0: number, N: number): number => n0 / (1 + n0 / N);
/** Liczebność w zaokrągleniu (najbliższa całkowita, co najmniej 1). */
export const roundN = (x: number): number => Math.max(1, Math.round(x));
/** Liczba cyfr po przecinku, żeby pokazać x z pięcioma cyframi znaczącymi (gęstość). */
export const sigDigits = (x: number, sig = 5): number => Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(x))));

/** Plan dla dokładności E: liczebność bez poprawki (zaokrąglona), frakcja i liczebność z poprawką. */
export function plan(E: number): { n0: number; rate: number; n: number } {
  const n0 = roundN(n0Prop(CRASH, E));
  return { n0, rate: fpcRate(n0, WEEK_N), n: roundN(fpcN(n0, WEEK_N)) };
}

// ───────────── kalkulator (kroki 5–7) ─────────────

export type RowId = 'odsetek' | 'srednia' | 'mediana' | 'p95' | 'p99' | 'rzadkie' | 'roznica' | 'uzytkownicy';
export interface CalcRow { id: RowId; n: number }
/** Wiersze kalkulatora: liczebność bez poprawki (w zaokrągleniu) przy dokładności odsetka E i czasu ładowania Es. */
export function calcRows(E: number, Es: number, upto: number): CalcRow[] {
  const all: CalcRow[] = [
    { id: 'odsetek', n: roundN(n0Prop(CRASH, E)) },
    { id: 'srednia', n: roundN(n0Mean(LOAD_SD, Es)) },
    { id: 'mediana', n: roundN(n0Quantile(QS[0], Es)) },
    { id: 'p95', n: roundN(n0Quantile(QS[1], Es)) },
    { id: 'p99', n: roundN(n0Quantile(QS[2], Es)) },
    { id: 'rzadkie', n: roundN(nRare(HANG)) },
    { id: 'roznica', n: roundN(nDiff(ARENA_SD, DIFF)) },
    { id: 'uzytkownicy', n: roundN(roundN(n0Prop(CRASH, E)) * DEFF) },
  ];
  return all.slice(0, upto);
}

// ───────────── krok 1: jedna zapisana próba tego tygodnia ─────────────

export const STREAM_STEP = 4;
/** Liczba awarii wśród N_NOW zapisanych sesji (każda z szansą CRASH). */
export function drawCrashes(env: Env): number {
  const rng = env.rng(STREAM_STEP);
  let k = 0;
  for (let i = 0; i < N_NOW; i++) if (rng.float() < CRASH) k++;
  return k;
}

// ───────────── pułapka 1: średnia i p99 z 500 prób po 733 sesje ─────────────

export const STREAM_TRAP1 = 1, STREAM_TRAP2 = 2, STREAM_SIM = 3;
export const TRIALS = 500;
export const TRAP1_N = roundN(n0Mean(LOAD_SD, LOAD_E));

export interface Trap1Sim { means: number[]; p99s: number[] }
const trap1Cache = new Map<number, Trap1Sim>();
export function trap1Sim(env: Env): Trap1Sim {
  const hit = trap1Cache.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_TRAP1), means: number[] = [], p99s: number[] = [];
  const buf = new Float64Array(TRAP1_N);
  for (let t = 0; t < TRIALS; t++) {
    let s = 0;
    for (let i = 0; i < TRAP1_N; i++) { buf[i] = LOAD.sample(rng); s += buf[i]; }
    buf.sort();
    means.push(s / TRAP1_N);
    p99s.push(percentileSorted(buf, 99));
  }
  const out = { means, p99s };
  trap1Cache.set(env.seed, out);
  return out;
}

/** Odchylenie zbioru liczb przez liczbę wartości (rozrzut 500 wyników symulacji). */
export function spread(xs: readonly number[]): number {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
}

// ───────────── pułapka 2: losujemy sesje czy użytkowników ─────────────

/** Plan z kroku 4: częstość 22,7% → 15 897 sesji. */
export const PLAN_RATE = fpcRate(roundN(n0Prop(CRASH, TARGET)), WEEK_N);
export const PLAN_N = roundN(fpcN(n0Prop(CRASH, TARGET), WEEK_N));

export interface Trap2Sim { truth: number; sessions: number[]; users: number[] }
const trap2Cache = new Map<number, Trap2Sim>();
/**
 * Tydzień = 7 kopii dnia (14 000 użytkowników, 70 000 sesji). Szansa awarii użytkownika z rozkładu beta
 * o średniej 0,1515 i korelacji wewnątrzgrupowej 0,1 (a + b = 1 / 0,1 − 1 = 9). 500 prób: prosta próba 15 897 sesji
 * albo każdy użytkownik z szansą 22,7% (wszystkie jego sesje).
 */
export function trap2Sim(env: Env): Trap2Sim {
  const hit = trap2Cache.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_TRAP2), ab = 1 / ICC - 1;
  const sizes: number[] = [];
  for (let d = 0; d < 7; d++) for (const [m, u] of USER_GROUPS) for (let i = 0; i < u; i++) sizes.push(m);
  const U = sizes.length, userCrashes = new Int32Array(U);
  let total = 0;
  for (let u = 0; u < U; u++) {
    const pu = sampleBeta(rng, CRASH * ab, (1 - CRASH) * ab);
    for (let j = 0; j < sizes[u]; j++) { const c = rng.float() < pu ? 1 : 0; userCrashes[u] += c; total += c; }
  }
  const sessions: number[] = [], users: number[] = [];
  for (let t = 0; t < TRIALS; t++) {
    // prosta próba bez zwracania: kolejna wylosowana sesja ma awarię z szansą (awarie, które zostały) / (sesje, które zostały)
    let c = 0;
    for (let i = 0; i < PLAN_N; i++) if (rng.float() * (WEEK_N - i) < total - c) c++;
    sessions.push(c / PLAN_N);
    let cu = 0, nu = 0;
    for (let u = 0; u < U; u++) if (rng.float() < PLAN_RATE) { cu += userCrashes[u]; nu += sizes[u]; }
    users.push(cu / nu);
  }
  const out = { truth: total / WEEK_N, sessions, users };
  trap2Cache.set(env.seed, out);
  return out;
}

// ───────────── piaskownica: symulacja rdzenia wzoru ─────────────

export type Metric = 'odsetek' | 'srednia' | 'mediana' | 'p95' | 'p99' | 'rzadkie' | 'roznica';
export const METRICS: readonly Metric[] = ['odsetek', 'srednia', 'mediana', 'p95', 'p99', 'rzadkie', 'roznica'];
export const QUANTILE_OF: Partial<Record<Metric, number>> = { mediana: 0.5, p95: 0.95, p99: 0.99 };
export const SIM_MAX = 60_000;

export interface SandboxCfg {
  metric: Metric;
  p: number; Ep: number; sigma: number; Es: number; rare: number; sdDiff: number; diff: number;
  N: number; fpc: boolean; deff: number;
}

/** Liczebność przed poprawką i bez efektu schematu (rdzeń wzoru) dla wybranej metryki. */
export function coreN(c: SandboxCfg): number {
  const dist = logNormalDist(Math.log(LOAD_MEDIAN), c.sigma), q = QUANTILE_OF[c.metric];
  switch (c.metric) {
    case 'odsetek': return n0Prop(c.p, c.Ep);
    case 'srednia': return n0Mean(Math.sqrt(dist.variance), c.Es);
    case 'rzadkie': return nRare(c.rare);
    case 'roznica': return nDiff(c.sdDiff, c.diff);
    default: return n0Quantile(q!, c.Es, dist);
  }
}

/** Potrzebna liczebność: rdzeń × efekt schematu, potem (gdy włączona) poprawka na populację. */
export function neededN(c: SandboxCfg): number {
  const n = coreN(c) * c.deff;
  return c.fpc ? fpcN(n, c.N) : n;
}

export interface SimResult { done: number; values: number[]; hits: number; n: number }

/** count prób po n jednostek; values — oszacowania (odsetek, średnia, percentyl), hits — prób „udanych” (rzadkie, różnica). */
export function simulateChunk(c: SandboxCfg, n: number, rng: Rng, count: number): { values: number[]; hits: number } {
  const dist = logNormalDist(Math.log(LOAD_MEDIAN), c.sigma), q = QUANTILE_OF[c.metric];
  const values: number[] = [];
  let hits = 0;
  const buf = new Float64Array(n);
  for (let t = 0; t < count; t++) {
    if (c.metric === 'odsetek') {
      let k = 0; for (let i = 0; i < n; i++) if (rng.float() < c.p) k++;
      values.push(k / n);
    } else if (c.metric === 'rzadkie') {
      let seen = false; for (let i = 0; i < n && !seen; i++) seen = rng.float() < c.rare;
      if (seen) hits++;
    } else if (c.metric === 'roznica') {
      let a = 0, b = 0; for (let i = 0; i < n; i++) { a += rng.normal(0, c.sdDiff); b += rng.normal(c.diff, c.sdDiff); }
      if ((b - a) / n > Z * c.sdDiff * Math.sqrt(2 / n)) hits++;
    } else {
      let s = 0; for (let i = 0; i < n; i++) { buf[i] = dist.sample(rng); s += buf[i]; }
      if (q === undefined) values.push(s / n);
      else { buf.sort(); values.push(percentileSorted(buf, q * 100)); }
    }
  }
  return { values, hits };
}
