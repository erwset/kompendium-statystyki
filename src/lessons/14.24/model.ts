/**
 * Model 14.24: kolejka do serwerów wejścia (M/M/c), kalkulator Erlanga, symulacja i dobór liczby serwerów na szczyt.
 * Jednostki: napływ w graczach na minutę, czas obsługi w sekundach (tempo obsługi = 60 / czas obsługi na minutę);
 * biblioteka (src/stats/forecast.ts) liczy w minutach, więc czasy przeliczamy na sekundy tylko przy wyświetlaniu.
 */
import type { Env } from '../../engine/types';
import { percentile } from '../../stats/describe';
import { erlangC, serversNeeded, simulateQueue, waitProbabilityAbove } from '../../stats/forecast';
import { normalCdf } from '../../stats/prob';
import { Rng } from '../../stats/rng';
import { DEFAULT_SERVER_LOAD, drawServerLoad } from '../../world/players';

export const STREAM_WORLD = 1, STREAM_QUEUE = 2, STREAM_LONG = 3, STREAM_SIM = 4;
export const DEFAULT_SEED_X = 426;

export const STEP_ORDER = ['naplyw', 'trzy', 'sciana', 'erlang', 'szczyt', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────── stałe świata i celu ─────────────
export const ARRIVAL = DEFAULT_SERVER_LOAD.peakArrivalPerMinute, SPREAD = DEFAULT_SERVER_LOAD.peakSpread;
export const PEAK_HOURS = DEFAULT_SERVER_LOAD.peakHours, HISTORY_DAYS = DEFAULT_SERVER_LOAD.days;
export const MIN_S = 60, SERVICE_S = 6, SERVICE_RATE = MIN_S / SERVICE_S;
export const LIMIT_S = 10, SHARE = 0.05, PERCENT = 95;
/** „Trzy serwery”: tyle, ile wynosi obciążenie przy napływie i czasie obsługi z pytania. */
export const FEW = 3, LOAD = (ARRIVAL * SERVICE_S) / 60;
export const CLOCK_MIN = 10, CLOCK_S = CLOCK_MIN * 60, FIRST_S = 60;
export const WALL_U = [0.8, 0.9, 0.95] as const;
export const WALL_MAX_S = 120, WALL_SERVERS = 5;
export const SIM_PLAYERS = 20000, SIM_WARMUP = 1000;
export const LONG_MINUTES = [10, 60, PEAK_HOURS.length * 60] as const, LONG_REPS = 60;
/** Prawdziwy percentyl 95 tempa szczytu (ze świata) i jego całkowite zaokrąglenie użyte w zadaniach. */
export const TRUTH_P95 = drawServerLoad({ servers: 1, days: 1 }, new Rng(1)).peakTruth.p95, STUDY_RATE = Math.round(TRUTH_P95);

export const rnd = (x: number, d = 0): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────── świat: tempa szczytu ─────────────
export function drawRates(rng: Rng, meanRate: number = ARRIVAL, spread: number = SPREAD): number[] {
  return Array.from(drawServerLoad({ servers: 1, peakArrivalPerMinute: meanRate, peakSpread: spread }, rng).peakArrivalRates);
}
export const ratesOf = (env: Env): number[] => drawRates(env.rng(STREAM_WORLD));

/** Tempo projektowe: percentyl historii zaokrąglony w górę do pełnego gracza na minutę. */
export const designRate = (rates: readonly number[], pct: number = PERCENT): number => Math.ceil(percentile(rates, pct) - 1e-9);
/** Miejsce percentyla w uporządkowanych danych: 1 + (liczba − 1) × p / 100. */
export const percentilePlace = (n: number, pct: number = PERCENT): number => 1 + ((n - 1) * pct) / 100;

// ───────────── kalkulator ─────────────
export interface QCalc {
  lam: number; c: number; load: number; util: number; stable: boolean;
  waitProb: number; meanWaitS: number; pLong: number;
}
export function qcalc(lam: number, c: number, mu: number = SERVICE_RATE, limitS: number = LIMIT_S): QCalc {
  const r = erlangC(lam, mu, c);
  return {
    lam, c, load: r.offeredLoad, util: r.utilization, stable: r.stable, waitProb: r.waitProbability,
    meanWaitS: r.stable ? r.meanWait * 60 : Infinity, pLong: waitProbabilityAbove(r, limitS / 60),
  };
}
/** Wykładnik czynnika e^(−(c × tempo obsługi − napływ) × próg): zapas mocy razy próg w minutach. */
export const expPower = (lam: number, c: number, mu: number = SERVICE_RATE, limitS: number = LIMIT_S): number => ((c * mu - lam) * limitS) / 60;

/** Jeden serwer: średnie czekanie w sekundach = czas obsługi × wykorzystanie / (1 − wykorzystanie). */
export const wallWaitS = (u: number, serviceS: number = SERVICE_S): number => (serviceS * u) / (1 - u);

/** Największy napływ, który c serwerów jeszcze mieści w celu (czeka dłużej niż próg najwyżej `share` graczy). */
export function maxRate(c: number, mu: number = SERVICE_RATE, limitS: number = LIMIT_S, share: number = SHARE): number {
  let lo = 0, hi = c * mu;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (qcalc(mid, c, mu, limitS).pLong <= share) lo = mid;
    else hi = mid;
  }
  return lo;
}
/** Najmniejsza liczba serwerów spełniająca cel przy danym napływie. */
export const serversFor = (lam: number, mu: number = SERVICE_RATE, limitS: number = LIMIT_S, share: number = SHARE): number =>
  serversNeeded(lam, mu, { serviceLevel: { time: limitS / 60, share: 1 - share } }).servers;
/** W ilu godzinach historii cel jest złamany przy c serwerach. */
export const hoursBreaking = (rates: readonly number[], c: number, mu: number = SERVICE_RATE, limitS: number = LIMIT_S, share: number = SHARE): number =>
  rates.filter((r) => qcalc(r, c, mu, limitS).pLong > share).length;
/** To samo dla prawdziwego rozkładu logarytmiczno-normalnego tempa szczytu (bez losowania). */
export function breakShareTruth(c: number, meanRate: number = ARRIVAL, spread: number = SPREAD, mu: number = SERVICE_RATE, limitS: number = LIMIT_S, share: number = SHARE): number {
  const thr = maxRate(c, mu, limitS, share);
  if (!(spread > 0)) return meanRate > thr ? 1 : 0;
  return 1 - normalCdf((Math.log(thr) - (Math.log(meanRate) - (spread * spread) / 2)) / spread);
}

// ───────────── symulacja kolejki do rysunku ─────────────
/** Przebieg kolejki w sekundach: i-ty gracz przychodzi w arr[i], zaczyna w start[i], kończy w fin[i] na serwerze server[i]. */
export interface QSim { arr: number[]; start: number[]; fin: number[]; svc: number[]; server: number[] }
const SIM_CACHE = new Map<string, QSim>();

export function queueSim(env: Env, lam: number, c: number, mu: number, horizonS: number): QSim {
  const key = `${env.seed}|${lam}|${c}|${mu}|${horizonS}`, hit = SIM_CACHE.get(key);
  if (hit) return hit;
  let n = Math.ceil(((lam * horizonS) / 60) * 1.25 + 40);
  let r = simulateQueue(lam, mu, c, n, env.rng(STREAM_QUEUE));
  while (r.arrivals[n - 1] * 60 <= horizonS) {
    n *= 2;
    r = simulateQueue(lam, mu, c, n, env.rng(STREAM_QUEUE));
  }
  const out: QSim = { arr: [], start: [], fin: [], svc: [], server: [] };
  for (let i = 0; i < n && r.arrivals[i] * 60 <= horizonS; i++) {
    const a = r.arrivals[i] * 60, w = r.waits[i] * 60, s = r.serviceTimes[i] * 60;
    out.arr.push(a); out.start.push(a + w); out.fin.push(a + w + s); out.svc.push(s); out.server.push(r.server[i]);
  }
  if (SIM_CACHE.size > 40) SIM_CACHE.clear();
  SIM_CACHE.set(key, out);
  return out;
}

export interface Snap {
  waiting: number[]; serving: Array<{ i: number; server: number; progress: number }>;
  arrived: number; served: number;
  /** Ilu przybyłych graczy czekało (albo czeka już) dłużej niż próg. */
  longWait: number; maxWaitNow: number;
}
export function snapshot(sim: QSim, tS: number, limitS: number = LIMIT_S): Snap {
  const o: Snap = { waiting: [], serving: [], arrived: 0, served: 0, longWait: 0, maxWaitNow: 0 };
  for (let i = 0; i < sim.arr.length && sim.arr[i] <= tS; i++) {
    o.arrived++;
    if (Math.min(tS, sim.start[i]) - sim.arr[i] > limitS) o.longWait++;
    if (tS < sim.start[i]) { o.waiting.push(i); o.maxWaitNow = Math.max(o.maxWaitNow, tS - sim.arr[i]); }
    else if (tS < sim.fin[i]) o.serving.push({ i, server: sim.server[i], progress: (tS - sim.start[i]) / sim.svc[i] });
    else o.served++;
  }
  return o;
}

// ───────────── symulacja dużej liczby graczy ─────────────
export interface SimSummary { waitProb: number; meanWaitS: number; pLong: number; util: number }
export function simSummary(env: Env, lam: number, c: number, mu: number = SERVICE_RATE, limitS: number = LIMIT_S): SimSummary {
  const r = simulateQueue(lam, mu, c, SIM_PLAYERS, env.rng(STREAM_SIM), SIM_WARMUP), limit = limitS / 60;
  let long = 0;
  for (let i = SIM_WARMUP; i < SIM_PLAYERS; i++) if (r.waits[i] > limit) long++;
  return { waitProb: r.waitProbability, meanWaitS: r.meanWait * 60, pLong: long / (SIM_PLAYERS - SIM_WARMUP), util: r.utilization };
}

// ───────────── jak rośnie czekanie przy 100% ─────────────
export interface LongRun { firstMinuteS: number; minutes: number[]; waitS: number[] }
const LONG_CACHE = new Map<number, LongRun>();
/** Średnie czekanie gracza z ostatniej minuty szczytu, uśrednione po powtórkach (FEW serwerów, obciążenie = liczba serwerów). */
export function longRun(env: Env): LongRun {
  const hit = LONG_CACHE.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_LONG), waitS: number[] = [];
  let first = 0, firstN = 0;
  LONG_MINUTES.forEach((minutes, m) => {
    let total = 0, reps = 0;
    for (let rep = 0; rep < LONG_REPS; rep++) {
      const n = Math.ceil(ARRIVAL * minutes + 6 * Math.sqrt(ARRIVAL * minutes)) + 20;
      const r = simulateQueue(ARRIVAL, SERVICE_RATE, FEW, n, rng);
      if (r.arrivals[n - 1] < minutes) continue;
      let sum = 0, k = 0, sumFirst = 0, kFirst = 0;
      for (let i = 0; i < n; i++) {
        const a = r.arrivals[i];
        if (a > minutes - 1 && a <= minutes) { sum += r.waits[i]; k++; }
        if (m === 0 && a <= 1) { sumFirst += r.waits[i]; kFirst++; }
      }
      if (k > 0) { total += (sum / k) * 60; reps++; }
      if (kFirst > 0) { first += (sumFirst / kFirst) * 60; firstN++; }
    }
    waitS.push(total / Math.max(1, reps));
  });
  const out: LongRun = { firstMinuteS: first / Math.max(1, firstN), minutes: [...LONG_MINUTES], waitS };
  if (LONG_CACHE.size > 40) LONG_CACHE.clear();
  LONG_CACHE.set(env.seed, out);
  return out;
}
