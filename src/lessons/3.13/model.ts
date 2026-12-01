/**
 * Lekcja 3.13 — model: maszyna „staż × wzrost”, rozkład Pareto, udział czołówki, wykładnik z danych.
 * Czyste obliczenia, bez tekstów. Aktywność = interakcje w tygodniu, minimum 20.
 *
 * Maszyna: nowy użytkownik robi MIN interakcji tygodniowo, z każdym tygodniem stażu × GROWTH; staż obecnych
 * użytkowników jest wykładniczy (odchodzą bez pamięci). Każdy użytkownik to jedna liczba losowa u z [0, 1):
 *   aktywność = MIN × (1 − u)^(−1/ALPHA)   — dokładnie rozkład Pareto z wykładnikiem ALPHA (= 1,16 świata),
 *   staż = ln(aktywność / MIN) / ln(GROWTH), czyli aktywność = MIN × GROWTH^staż; średni staż = 1 / (ln(GROWTH) × ALPHA) ≈ 10 tyg.
 * Te same liczby u stoją za pilotażem (pierwszych 100), próbą z kroków (pierwszych 1 000) i kwartałem (wszystkie 10 000).
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { type ContinuousDistribution, logNormalDist, normalQuantileUpper, normalSf, paretoDist } from '../../stats/dist';
import { DEFAULT_TELEMETRY, paretoTopShare, topUsersShare } from '../../world';

// ───────────────────────────── stałe ─────────────────────────────

export const MIN = 20;
export const GROWTH = 1.09;
export const TAU = Math.log(GROWTH); // „tempo wzrostu”: 0,0862
export const ALPHA = DEFAULT_TELEMETRY.userActivityAlpha; // 1,16
export const MEAN_STAY = 10;
export const MACHINE_N = 20;
export const PILOT_N = 100;
export const POOL_N = 1000;
export const QUARTER_N = 10_000;
export const SIZES = [PILOT_N, POOL_N, QUARTER_N] as const;
export const FRACTION = 0.01;
export const WORLDS = 20;
export const HIST_MAX = 2000;
export const HIST_BIN = 50;
export const HIST_BINS = HIST_MAX / HIST_BIN;
export const STREAM_USERS = 1;
export const STREAM_WORLDS = 2;
export const STREAM_SB_REP = 3;
export const STREAM_Z3 = 4;
export const DEFAULT_SEED_X = 617; // ziarno domyślne lekcji (wybrane skryptem, patrz tests/lessons/3.13.test.ts)
/** Mediana udziału najaktywniejszego 1% w 4 000 powtórzeń (numpy) przy 100 / 1 000 / 10 000 użytkownikach. */
export const REF_TOP_SHARE: Record<number, number> = { 100: 0.17, 1000: 0.32, 10_000: 0.4 };
/** Przedział 5–95% wykładnika z danych w 4 000 powtórzeń (numpy) przy 100 / 10 000 użytkownikach. */
export const REF_ALPHA: Record<number, [number, number]> = { 100: [0.99, 1.38], 10_000: [1.14, 1.18] };
export const STEP_ORDER = ['maszyna', 'tysiac', 'mechanizm', 'czolowka', 'srednia', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

export function uniforms(rng: Rng, n: number): Float64Array {
  const u = new Float64Array(n);
  for (let i = 0; i < n; i++) u[i] = rng.float();
  return u;
}

export const activityOf = (u: number, alpha: number = ALPHA, min: number = MIN): number => min * Math.pow(1 - u, -1 / alpha);

/** Aktywność pierwszych `n` użytkowników z listy liczb losowych. */
export function activities(u: ArrayLike<number>, n: number = u.length, alpha: number = ALPHA, min: number = MIN): Float64Array {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = activityOf(u[i], alpha, min);
  return x;
}

/** Staż w tygodniach, który daje taką aktywność: aktywność = MIN × GROWTH^staż. */
export const stayOf = (x: number): number => Math.log(x / MIN) / TAU;
export const growthPow = (weeks: number): number => Math.pow(GROWTH, weeks);

export function sortedDesc(x: ArrayLike<number>): Float64Array {
  return Float64Array.from(x as ArrayLike<number>).sort().reverse();
}

/** Udział najaktywniejszego ułamka w całym ruchu (ta sama definicja co `topUsersShare`: zaokrąglenie w górę, co najmniej 1). */
export const topShare = (x: ArrayLike<number>, f: number = FRACTION): number => topUsersShare(x, f);
export const topCount = (n: number, f: number = FRACTION): number => Math.max(1, Math.ceil(f * n - 1e-9));

/** Wykładnik ogona z danych: liczba użytkowników / suma ln(aktywność / minimum). */
export function tailIndex(x: ArrayLike<number>, min: number = MIN): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += Math.log(x[i] / min);
  return x.length / s;
}

export interface Summary {
  share: number;
  alpha: number;
}
export const summaryOf = (x: ArrayLike<number>): Summary => ({ share: topShare(x), alpha: tailIndex(x) });

export interface Cloud {
  n: number;
  shares: number[];
  alphas: number[];
}

/** Liczby losowe jednego „świata”: 0 → ta sama lista co w krokach (pilotaż, próba, kwartał); k ≥ 1 → potomek `parent`. */
function worldRng(env: Env, k: number, parent: Rng): Rng {
  return k === 0 ? env.rng(STREAM_USERS) : parent.fork();
}

/** Trzy chmury: w każdym z `count` światów (po 10 000 użytkowników) liczymy udział 1% i wykładnik dla pierwszych 100, 1 000 i 10 000. */
export function worldClouds(env: Env, count: number = WORLDS): { clouds: Cloud[]; quarter: Float64Array } {
  const clouds: Cloud[] = SIZES.map((n) => ({ n, shares: [], alphas: [] }));
  const parent = env.rng(STREAM_WORLDS);
  let quarter: Float64Array = new Float64Array(0);
  for (let k = 0; k < count; k++) {
    const x = activities(uniforms(worldRng(env, k, parent), QUARTER_N));
    if (k === 0) quarter = x;
    for (const c of clouds) {
      const part = x.subarray(0, c.n);
      c.shares.push(topShare(part));
      c.alphas.push(tailIndex(part));
    }
  }
  return { clouds, quarter };
}

/** Które rangi (1 = najaktywniejszy) rysować na wykresie log–log: do 1 200 wszystkie, powyżej gęsto na początku i potem co kilka procent. */
export function thinRanks(n: number): number[] {
  if (n <= 1200) return Array.from({ length: n }, (_, i) => i + 1);
  const ranks = new Set<number>();
  for (let r = 1; r <= 60; r++) ranks.add(r);
  for (let j = 0; j <= 240; j++) ranks.add(Math.min(n, Math.round(Math.exp(Math.log(60) + (Math.log(n) - Math.log(60)) * (j / 240)))));
  return [...ranks].sort((a, b) => a - b);
}

/** Punkty „odsetek z aktywnością co najmniej x”: (x, ranga / n) dla wybranych rang użytkowników ułożonych od najaktywniejszego. */
export const survivalPoints = (desc: Float64Array, ranks: number[]): Array<[number, number]> => ranks.map((r) => [desc[r - 1], r / desc.length]);

export function prefixSums(desc: Float64Array): Float64Array {
  const p = new Float64Array(desc.length + 1);
  for (let i = 0; i < desc.length; i++) p[i + 1] = p[i] + desc[i];
  return p;
}

/** Krzywa udziału czołówki z danych: w punktach f = j / m udział najaktywniejszych `topCount(n, f)` użytkowników. */
export function topCurve(desc: Float64Array, prefix: Float64Array, m: number): number[] {
  const n = desc.length;
  return Array.from({ length: m + 1 }, (_, j) => (j === 0 ? 0 : prefix[Math.min(n, topCount(n, j / m))] / prefix[n]));
}

// ───────────────────────────── teoria Pareto ─────────────────────────────

export const sfPareto = (x: number, alpha: number = ALPHA, min: number = MIN): number => (x <= min ? 1 : Math.pow(min / x, alpha));
export const meanPareto = (alpha: number = ALPHA, min: number = MIN): number => (alpha > 1 ? (alpha * min) / (alpha - 1) : Infinity);
export const medianPareto = (alpha: number = ALPHA, min: number = MIN): number => min * Math.pow(2, 1 / alpha);
export const topShareTheory = (f: number, alpha: number = ALPHA): number => paretoTopShare(f, alpha);
export const topExponent = (alpha: number = ALPHA): number => 1 - 1 / alpha;
/** Szansa, że użytkownik ma aktywność poniżej średniej (wzór): 1 − (minimum / średnia)^wykładnik. */
export const belowMean = (alpha: number = ALPHA, min: number = MIN): number => 1 - sfPareto(meanPareto(alpha, min), alpha, min);
export const fractionBelow = (x: ArrayLike<number>, v: number): number => {
  let c = 0;
  for (let i = 0; i < x.length; i++) if (x[i] < v) c++;
  return c / x.length;
};

// ───────────────────────────── pułapka 1: zapisy stanu gry ─────────────────────────────

export const SAVE_MEDIAN = 36; // KB
export const SAVE_SIGMA = 1.2;
export const SAVE_LIMIT = 5000; // KB
export const SAVE_SEGMENTS: Array<[number, number]> = [
  [0.5, 0.9],
  [0.9, 0.99],
  [0.99, 0.999],
];

export const saveLogNormal = logNormalDist(Math.log(SAVE_MEDIAN), SAVE_SIGMA);

/** Nachylenie prostej dopasowanej (metodą najmniejszych kwadratów) do punktów log–log od p50 do p99 co 1 punkt percentylowy. */
export function fitSlope(dist: ContinuousDistribution): number {
  const lx: number[] = [];
  const ly: number[] = [];
  for (let k = 50; k <= 99; k++) {
    lx.push(Math.log(dist.quantile(k / 100)));
    ly.push(Math.log(1 - k / 100));
  }
  const mx = lx.reduce((a, b) => a + b, 0) / lx.length;
  const my = ly.reduce((a, b) => a + b, 0) / ly.length;
  let sxy = 0;
  let sxx = 0;
  lx.forEach((v, i) => {
    sxy += (v - mx) * (ly[i] - my);
    sxx += (v - mx) * (v - mx);
  });
  return sxy / sxx;
}

export const SAVE_SLOPE = fitSlope(saveLogNormal); // −1,27
/** Pareto o tym samym nachyleniu i tej samej medianie. */
export const savePareto = paretoDist(-SAVE_SLOPE, SAVE_MEDIAN / Math.pow(2, 1 / -SAVE_SLOPE));
export const saveModel = (kind: 'lognorm' | 'pareto'): ContinuousDistribution => (kind === 'pareto' ? savePareto : saveLogNormal);
/** Przedłużona prosta: przez medianę (50% przy 36 KB) z dopasowanym nachyleniem. */
export const lineSf = (x: number, slope: number): number => 0.5 * Math.pow(x / SAVE_MEDIAN, slope);
export const localSlope = (d: ContinuousDistribution, p1: number, p2: number): number =>
  (Math.log(1 - p2) - Math.log(1 - p1)) / (Math.log(d.quantile(p2)) - Math.log(d.quantile(p1)));
/** Udział 1% największych zapisów w sumie. */
export const saveTopShare = (kind: 'lognorm' | 'pareto'): number =>
  kind === 'pareto' ? paretoTopShare(FRACTION, -SAVE_SLOPE) : normalSf(normalQuantileUpper(FRACTION) - SAVE_SIGMA);

// ───────────────────────────── zadania ─────────────────────────────

export const Z1 = { alpha: 1.5, fraction: 0.1 };
export const Z2_LOGS = [0.2, 0.5, 1.1, 0.3, 2.4] as const;
export const Z3 = { n: 2000, alpha: 1.4, tol: 0.05, start: 2, min: 0.8, max: 3, step: 0.02 };
