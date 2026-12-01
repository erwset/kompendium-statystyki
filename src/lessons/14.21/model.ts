// Model lekcji 14.21: bandyci. Stałe, przekonania beta, przebiegi strategii i powtórzenia. Bez tekstów.
import type { Env } from '../../engine/types';
import { betaDist, sampleBeta } from '../../stats/dist';
import { compareProportions, epsilonGreedy, equalSplit, thompsonSampling, type BanditRun } from '../../stats/experiments';
import type { Rng } from '../../stats/rng';

export const RATE_A = 0.1, RATE_B = 0.12, HORIZON = 10_000, EPSILON = 0.1, REPS = 300;
export const RATES: readonly [number, number] = [RATE_A, RATE_B];
/** Krok ręczny: po 200 graczach (po 100 w każdym wariancie) A ma 10 kliknięć, B ma 14. */
export const HAND_N = 100, HAND_CLICKS_A = 10, HAND_CLICKS_B = 14;
export const Z95 = 1.96;
/** Przebieg rysujemy w 101 punktach (0 … 100% graczy) i w 20 oknach taśmy. */
export const POINTS = 100, WINDOWS = 20;
/** Powtórzenia liczone w jednej akcji: najwyżej tyle kroków graczy (300 powtórzeń × 10 000 graczy), żeby nie czekać dłużej niż kilka sekund. */
export const REP_BUDGET = 3_000_000, MIN_REPS = 20;
export const DEFAULT_SEED_BANDIT = 18;
export const STREAM_DRAWS = 1, STREAM_RUN = 2, STREAM_REPS = 3, STREAM_NEXT = 1000;
export const STRATEGIES = ['equal', 'thompson', 'epsilon'] as const;
export type Strategy = (typeof STRATEGIES)[number];
export const STEP_ORDER = ['cena', 'thompson', 'przebieg', 'powtorzenia', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── strata i przekonania ─────────────────────────────

export const bestRate = (rates: readonly number[]): number => Math.max(...rates);
/** Strata po podanej liczbie graczy w wariantach: suma po wariantach (gracze × (najlepszy odsetek − odsetek wariantu)). */
export const lossOf = (pulls: readonly number[], rates: readonly number[]): number => pulls.reduce((s, n, i) => s + n * (bestRate(rates) - rates[i]), 0);
/** Równy podział: połowa graczy ogląda każdy wariant, więc strata = połowa graczy × różnica odsetków. */
export const equalSplitLoss = (horizon: number, rates: readonly [number, number]): number => (horizon / 2) * Math.abs(rates[1] - rates[0]);
export const worseRate = (rates: readonly [number, number]): number => Math.min(rates[0], rates[1]);

export interface Beta { a: number; b: number }
/** Przekonanie beta przy przekonaniu wstępnym beta(1, 1): a = 1 + kliknięcia, b = 1 + brak kliknięć. */
export const posterior = (clicks: number, players: number): Beta => ({ a: 1 + clicks, b: 1 + players - clicks });
export const betaMean = (p: Beta): number => p.a / (p.a + p.b);
export const credible95 = (p: Beta): [number, number] => { const d = betaDist(p.a, p.b); return [d.quantile(0.025), d.quantile(0.975)]; };

/** Szansa, że wariant B jest najlepszy = szansa, że odsetek wylosowany z przekonania o B przebije wylosowany z przekonania o A (całkowanie, bez losowania). */
export function probBBest(pa: Beta, pb: Beta): number {
  const db = betaDist(pb.a, pb.b), da = betaDist(pa.a, pa.b);
  const lo = db.quantile(1e-7), hi = db.quantile(1 - 1e-7), n = 600, h = (hi - lo) / n;
  const f = (x: number): number => db.pdf(x) * da.cdf(x);
  let s = f(lo) + f(hi);
  for (let i = 1; i < n; i++) s += f(lo + i * h) * (i % 2 === 1 ? 4 : 2);
  return Math.min(1, Math.max(0, (s * h) / 3));
}

/** Losowanie Thompsona: po jednym odsetku z przekonania o A i o B; wygrywa wyższy (remis → A, jak w bibliotece). */
export function thompsonDraws(rng: Rng, pa: Beta, pb: Beta): { draws: [number, number]; arm: 0 | 1 } {
  const x = sampleBeta(rng, pa.a, pa.b), y = sampleBeta(rng, pb.a, pb.b);
  return { draws: [x, y], arm: y > x ? 1 : 0 };
}

// ───────────────────────────── przebiegi ─────────────────────────────

export interface RunSummary {
  strategy: Strategy;
  horizon: number;
  rates: [number, number];
  pulls: [number, number];
  clicks: [number, number];
  /** Strata narastająco w punktach 0 … POINTS (po 0, 1%, … 100% graczy). */
  curve: number[];
  /** Udział graczy przydzielonych do B w kolejnych oknach taśmy. */
  windows: number[];
  regret: number;
}

const checkpoints = (arr: ArrayLike<number>, horizon: number): number[] =>
  Array.from({ length: POINTS + 1 }, (_, i) => { const t = Math.round((horizon * i) / POINTS); return t === 0 ? 0 : arr[t - 1]; });

function windowShares(choices: ArrayLike<number>, horizon: number): number[] {
  return Array.from({ length: WINDOWS }, (_, w) => {
    const from = Math.floor((w * horizon) / WINDOWS), to = Math.floor(((w + 1) * horizon) / WINDOWS);
    let b = 0; for (let t = from; t < to; t++) b += choices[t];
    return to > from ? b / (to - from) : 0.5;
  });
}

export function summarize(run: BanditRun, strategy: Strategy, rates: readonly [number, number], horizon: number): RunSummary {
  return { strategy, horizon, rates: [rates[0], rates[1]], pulls: [run.pulls[0], run.pulls[1]], clicks: [run.successes[0], run.successes[1]],
    curve: checkpoints(run.cumulativeRegret, horizon), windows: windowShares(run.choices, horizon), regret: run.cumulativeRegret[horizon - 1] };
}

export function runStrategy(strategy: Strategy, rates: readonly [number, number], horizon: number, epsilon: number, rng: Rng): RunSummary {
  const run = strategy === 'equal' ? equalSplit(rates, horizon, rng) : strategy === 'thompson' ? thompsonSampling(rates, horizon, rng) : epsilonGreedy(rates, horizon, epsilon, rng);
  return summarize(run, strategy, rates, horizon);
}

/** Przedział 95% dla różnicy odsetków (B − A) policzony z obserwowanych kliknięć (wzór z 6.6); null, gdy któryś wariant nie dostał graczy. */
export interface Inference { pA: number; pB: number; diff: number; se: number; lower: number; upper: number; width: number; significant: boolean }
export function inference(clicks: readonly [number, number], pulls: readonly [number, number]): Inference | null {
  if (pulls[0] < 1 || pulls[1] < 1) return null;
  const c = compareProportions(clicks[0], pulls[0], clicks[1], pulls[1], 0.95);
  return { pA: c.pA, pB: c.pB, diff: c.difference, se: c.standardError, lower: c.lower, upper: c.upper, width: c.upper - c.lower, significant: c.pValue < 0.05 };
}

/** Szerokość przedziału 95% dla równego podziału policzona z prawdziwych odsetków (bez losowania). */
export function equalSplitWidth(horizon: number, rates: readonly [number, number]): number {
  const n = horizon / 2;
  return 2 * Z95 * Math.sqrt((rates[0] * (1 - rates[0])) / n + (rates[1] * (1 - rates[1])) / n);
}

// ───────────────────────────── powtórzenia ─────────────────────────────

export interface RepRecord { regret: number; pullsA: number; obsA: number; obsB: number; width: number; diff: number; significant: boolean; curve: number[]; run: RunSummary }
export function repRecord(r: RunSummary): RepRecord {
  const inf = inference(r.clicks, r.pulls);
  return { regret: r.regret, pullsA: r.pulls[0], obsA: inf?.pA ?? NaN, obsB: inf?.pB ?? NaN, width: inf?.width ?? NaN, diff: inf?.diff ?? NaN, significant: inf?.significant ?? false, curve: r.curve, run: r };
}

/** Ile powtórzeń naprawdę liczymy: najwyżej `reps`, ale w granicach budżetu kroków (przy dużej liczbie graczy mniej). */
export const effectiveReps = (reps: number, horizon: number): number => Math.max(Math.min(reps, MIN_REPS), Math.min(reps, Math.floor(REP_BUDGET / horizon)));

/** Percentyl z interpolacją: miejsce = 1 + (liczba − 1) × p / 100 (dane posortowane rosnąco). */
export function percentile(sorted: readonly number[], p: number): number {
  const pos = ((sorted.length - 1) * p) / 100, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
const finite = (xs: readonly number[]): number[] => xs.filter((v) => Number.isFinite(v));
const avg = (xs: readonly number[]): number => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export interface RepStats {
  strategy: Strategy; reps: number;
  meanRegret: number; p10: number; p50: number; p90: number;
  meanPullsA: number; p10PullsA: number; p90PullsA: number;
  meanWidth: number; meanDiff: number; meanObsA: number; shareSignificant: number;
  /** Średni udział graczy, którzy trafili do wariantu z większą liczbą graczy (przy równym podziale 0,5). */
  meanTopShare: number;
  mean: number[]; lo: number[]; hi: number[];
}

export function summarizeReps(strategy: Strategy, recs: readonly RepRecord[], horizon: number): RepStats {
  const sortedLoss = recs.map((r) => r.regret).sort((a, b) => a - b), sortedA = recs.map((r) => r.pullsA).sort((a, b) => a - b);
  const cols = Array.from({ length: POINTS + 1 }, (_, i) => recs.map((r) => r.curve[i]).sort((a, b) => a - b));
  const sig = finite(recs.map((r) => r.diff)).length;
  return { strategy, reps: recs.length,
    meanRegret: avg(sortedLoss), p10: percentile(sortedLoss, 10), p50: percentile(sortedLoss, 50), p90: percentile(sortedLoss, 90),
    meanPullsA: avg(sortedA), p10PullsA: percentile(sortedA, 10), p90PullsA: percentile(sortedA, 90),
    meanWidth: avg(finite(recs.map((r) => r.width))), meanDiff: avg(finite(recs.map((r) => r.diff))), meanObsA: avg(finite(recs.map((r) => r.obsA))),
    shareSignificant: sig > 0 ? recs.filter((r) => r.significant).length / sig : NaN,
    meanTopShare: avg(recs.map((r) => Math.max(r.pullsA, horizon - r.pullsA) / horizon)),
    mean: cols.map(avg), lo: cols.map((c) => percentile(c, 10)), hi: cols.map((c) => percentile(c, 90)) };
}

/** Strumień powtórzeń jednej strategii (każde powtórzenie dostaje z niego własne `fork()`). */
export const repsRng = (env: Env, strategy: Strategy): Rng => env.rng(STREAM_REPS + STRATEGIES.indexOf(strategy));

/**
 * Powtórzenia liczone leniwie i pamiętane (ta sama strategia, ustawienia i ziarno dają te same powtórzenia, więc ponowne kliknięcie
 * albo ta sama liczba w innej scenie nie liczy od nowa). Powtórzenie i zależy tylko od i-tego `fork()`, więc listę można przedłużać.
 */
const repCache = new Map<string, { rng: Rng; recs: RepRecord[] }>();
export function repRecords(env: Env, strategy: Strategy, rates: readonly [number, number], horizon: number, epsilon: number, count: number): readonly RepRecord[] {
  const key = [env.seed, strategy, rates[0], rates[1], horizon, strategy === 'epsilon' ? epsilon : 0].join('|');
  let entry = repCache.get(key);
  if (!entry) {
    if (repCache.size >= 8) repCache.delete(repCache.keys().next().value as string);
    entry = { rng: repsRng(env, strategy), recs: [] };
    repCache.set(key, entry);
  }
  while (entry.recs.length < count) entry.recs.push(repRecord(runStrategy(strategy, rates, horizon, epsilon, entry.rng.fork())));
  return entry.recs.slice(0, count);
}

/** Wszystkie powtórzenia jednej strategii naraz (testy i kotwice; w piaskownicy liczy to akcja porcjami). */
export function repeatStrategy(strategy: Strategy, rates: readonly [number, number], horizon: number, epsilon: number, reps: number, rng: Rng): RepStats {
  const recs: RepRecord[] = [];
  for (let i = 0; i < reps; i++) recs.push(repRecord(runStrategy(strategy, rates, horizon, epsilon, rng.fork())));
  return summarizeReps(strategy, recs, horizon);
}

// ───────────────────────────── stan „na żywo” (gracz po graczu) ─────────────────────────────

export interface Live {
  t: number;
  pulls: [number, number];
  clicks: [number, number];
  /** Ostatnie losowanie Thompsona i wariant, który wygrał; null przed pierwszym graczem. */
  draws: [number, number] | null;
  arm: 0 | 1 | null;
}
export const emptyLive = (): Live => ({ t: 0, pulls: [0, 0], clicks: [0, 0], draws: null, arm: null });
export const liveBeliefs = (l: Live): [Beta, Beta] => [posterior(l.clicks[0], l.pulls[0]), posterior(l.clicks[1], l.pulls[1])];

/** Jeden gracz pod losowaniem Thompsona: losowanie, wybór wariantu, kliknięcie albo jego brak. */
export function nextPlayer(l: Live, rates: readonly [number, number], rng: Rng): Live {
  const [pa, pb] = liveBeliefs(l), { draws, arm } = thompsonDraws(rng, pa, pb);
  const click = rng.float() < rates[arm] ? 1 : 0;
  const pulls: [number, number] = [l.pulls[0], l.pulls[1]], clicks: [number, number] = [l.clicks[0], l.clicks[1]];
  pulls[arm] += 1; clicks[arm] += click;
  return { t: l.t + 1, pulls, clicks, draws, arm };
}

/**
 * Kotwice z 4 000 powtórzeń × 10 000 graczy (odsetki 10% i 12%), policzone raz w numpy (błąd standardowy średniej straty ok. 0,4).
 * Kroki 3–5 podają je jako „średnio w wielu powtórzeniach”, bo tylu powtórzeń nie da się policzyć w kroku (za długo);
 * przycisk w piaskownicy liczy nowe 300 powtórzeń. Test przelicza je na nowo na innym ziarnie i pilnuje zgodności.
 */
export const REF = {
  reps: 4000, regretMean: 24.0, regretP10: 5.6, regretP50: 17.8, regretP90: 47.0,
  pullsA: 1200, widthThompson: 0.0434, diffThompson: 0.0274, obsA: 0.0923,
} as const;
