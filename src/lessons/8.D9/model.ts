/**
 * Lekcja 8.D9 „Test trendu Cochrana–Armitage’a” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane lekcji są stałe: cztery poziomy grafiki po 150 sesji Areny, awarie 10 / 12 / 16 / 22. Od ziarna zależą tylko
 * symulacja (tasowanie etykiet awarii) i akcje „światów”. Rachunek T, wariancji, z, nachylenia i rozkładu chi-kwadrat
 * na trend + resztę jest tu napisany pętlami (kontrola: cochranArmitageTrend ze src/stats i scipy w teście).
 */
import { chi2Quantile, chi2Sf, normalQuantile, normalSf } from '../../stats/dist';
import { cochranArmitageTrend, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export const LEVELS = ['niski', 'średni', 'wysoki', 'ultra'] as const;
export const SESSIONS = 150;
export const EVENTS = [10, 12, 16, 22];
export const SCORES = [1, 2, 3, 4];
export const ALPHA = 0.05;
export const RESAMPLES = 10_000;
export const Z_CRIT = normalQuantile(1 - ALPHA / 2);

/** Strumienie losowości (symulacja karty: 801 i 802 — szablon). */
export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const STREAM_TRAP1 = 11;
export const STREAM_TRAP1_WORLDS = 12;
export const STREAM_TASK3 = 7;

/** Moc offline (10 000 światów, 150 sesji na poziom, prawdziwe odsetki 7 / 9 / 11 / 13%); przeliczona w teście na 60 000 światów. */
export const POWER_RATES = [0.07, 0.09, 0.11, 0.13];
export const POWER_WORLDS = 10_000;
export const POWER_TREND = 0.45;
export const POWER_CHI = 0.3;
/** Pułapka 1: o ile punktów procentowych rośnie prawdziwy odsetek na poziom (2 → 7 / 9 / 11 / 13%). */
export const TREND_STEPS = [0, 1, 2, 3];
export const TREND_STEP_DEFAULT = 2;
export const TREND_CENTER = 0.1;
export const TRAP_WORLDS = 1000;

/** Zadanie 3: odsetki w kształcie U wokół 10%, wychylenie w punktach procentowych. */
export const U_BASE = 0.1;
export const U_AMPLITUDES = [0, 2, 4, 6, 8];
export const U_WORLDS = 10_000;
export const U_THRESHOLD = 0.5;
export const U_EXPECTED = 4;

/** Gotowe punktacje (pułapka 2, piaskownica). */
export const SCORE_VARIANTS: Array<{ id: string; label: string; scores: number[] }> = [
  { id: 'rowne', label: 'równe odstępy', scores: [1, 2, 3, 4] },
  { id: 'ultra', label: 'ultra dalej', scores: [1, 2, 3, 6] },
  { id: 'prog', label: 'próg po niskim', scores: [0, 1, 1, 1] },
];

export interface Data {
  events: number[];
  totals: number[];
  scores: number[];
}

export const lessonData = (): Data => ({ events: [...EVENTS], totals: LEVELS.map(() => SESSIONS), scores: [...SCORES] });

/** Test karty: Cochran–Armitage dwustronnie; `estimate` = nachylenie (odsetek na jednostkę punktacji). */
export function trendTest(d: Data): TestResult {
  const r = cochranArmitageTrend(d.events, d.totals, d.scores);
  return { ...r, estimate: trendOf(d.events, d.totals, d.scores).slope };
}

export interface Trend {
  k: number;
  total: number;
  eventsTotal: number;
  pooled: number;
  expected: number[];
  excess: number[];
  contrib: number[];
  T: number;
  /** suma sesje × punktacja, suma sesje × punktacja², poprawka (suma sesje × punktacja)² / wszystkie, rozrzut punktacji = różnica. */
  sumNT: number;
  sumNT2: number;
  correction: number;
  spread: number;
  variance: number;
  noise: number;
  z: number;
  p: number;
  meanScore: number;
  slope: number;
  chi: number;
  chiDf: number;
  chiP: number;
  trendChi: number;
  rest: number;
  restDf: number;
}

const sumOf = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s;
};

/** Cały rachunek trendu na zdarzeniach, liczebnościach i punktacji; przy braku zmienności (wariancja 0) wyniki zależne od z są NaN. */
export function trendOf(events: ArrayLike<number>, totals: ArrayLike<number>, scores: ArrayLike<number>): Trend {
  const k = events.length;
  const total = sumOf(totals);
  const eventsTotal = sumOf(events);
  const pooled = eventsTotal / total;
  const expected: number[] = [];
  const excess: number[] = [];
  const contrib: number[] = [];
  let T = 0;
  let sumNT = 0;
  let sumNT2 = 0;
  for (let i = 0; i < k; i++) {
    expected.push(totals[i] * pooled);
    excess.push(events[i] - totals[i] * pooled);
    contrib.push(scores[i] * excess[i]);
    T += contrib[i];
    sumNT += totals[i] * scores[i];
    sumNT2 += totals[i] * scores[i] * scores[i];
  }
  const correction = (sumNT * sumNT) / total;
  const spread = sumNT2 - correction;
  const variance = pooled * (1 - pooled) * spread;
  const ok = variance > 1e-12;
  const noise = ok ? Math.sqrt(variance) : NaN;
  const z = ok ? T / noise : NaN;
  const p = ok ? Math.min(1, 2 * normalSf(Math.abs(z))) : NaN;
  const meanScore = sumNT / total;
  const slope = spread > 1e-12 ? T / spread : NaN;
  let chi = 0;
  const pq = pooled * (1 - pooled);
  for (let i = 0; i < k; i++) chi += (excess[i] * excess[i]) / (totals[i] * pq);
  const chiOk = pq > 0;
  const chiDf = k - 1;
  const trendChi = ok ? z * z : NaN;
  return {
    k, total, eventsTotal, pooled, expected, excess, contrib, T, sumNT, sumNT2, correction, spread, variance, noise, z, p, meanScore, slope,
    chi: chiOk ? chi : NaN, chiDf, chiP: chiOk ? chi2Sf(chi, chiDf) : NaN, trendChi, rest: chiOk && ok ? chi - trendChi : NaN, restDf: chiDf - 1,
  };
}

// ───────────────────────────── światy: alarmy obu testów ─────────────────────────────

const chiCrit = new Map<number, number>();
const critOf = (df: number): number => {
  let c = chiCrit.get(df);
  if (c === undefined) {
    c = chi2Quantile(1 - ALPHA, df);
    chiCrit.set(df, c);
  }
  return c;
};

/** z i chi-kwadrat tabeli bez wyjątków i alokacji tablic (tysiące światów); NaN przy braku zmienności. */
export function quick(x: ArrayLike<number>, n: ArrayLike<number>, t: ArrayLike<number>): { z: number; chi: number } {
  const k = x.length;
  let N = 0;
  let E = 0;
  let sNT = 0;
  let sNT2 = 0;
  for (let i = 0; i < k; i++) {
    N += n[i];
    E += x[i];
    sNT += n[i] * t[i];
    sNT2 += n[i] * t[i] * t[i];
  }
  const p = E / N;
  const pq = p * (1 - p);
  if (!(pq > 0)) return { z: NaN, chi: NaN };
  let T = 0;
  let chi = 0;
  for (let i = 0; i < k; i++) {
    const e = x[i] - n[i] * p;
    T += t[i] * e;
    chi += (e * e) / (n[i] * pq);
  }
  const v = pq * (sNT2 - (sNT * sNT) / N);
  return { z: v > 1e-12 ? T / Math.sqrt(v) : NaN, chi };
}

/** Alarm obu testów (p < 0,05): dwustronny test trendu i chi-kwadrat tabeli o k − 1 stopniach. */
export function alarms(x: ArrayLike<number>, n: ArrayLike<number>, t: ArrayLike<number>): { trend: boolean; chi: boolean } {
  const q = quick(x, n, t);
  return { trend: Math.abs(q.z) > Z_CRIT, chi: q.chi > critOf(x.length - 1) };
}

export function binomialCount(rng: Rng, n: number, p: number): number {
  let c = 0;
  for (let i = 0; i < n; i++) if (rng.float() < p) c++;
  return c;
}

/** Jeden świat: awarie na poziomach z prawdziwych odsetków. */
export const drawCounts = (rng: Rng, rates: readonly number[], n: number): number[] => rates.map((p) => binomialCount(rng, n, Math.min(1, Math.max(0, p))));

export interface Worlds {
  done: number;
  trend: number;
  chi: number;
}

export const trendRates = (step: number): number[] => [-1.5, -0.5, 0.5, 1.5].map((m) => TREND_CENTER + (m * step) / 100);
export const uShape = (a: number): number[] => [U_BASE + a / 100, U_BASE - a / 100, U_BASE - a / 100, U_BASE + a / 100];

/**
 * Zadanie 3: kształt U dla każdego wychylenia na WSPÓLNYCH liczbach losowych (te same jednostajne liczby w każdym świecie
 * dla wszystkich wychyleń). Zwraca odsetki alarmów chi-kwadrat i testu trendu (punktacja 1–4, po 150 sesji na poziom).
 */
export function uWorlds(rng: Rng, worlds: number = U_WORLDS): { chi: number[]; trend: number[] } {
  const S = U_AMPLITUDES.length;
  const rates = U_AMPLITUDES.map(uShape);
  const k = SCORES.length;
  const totals = SCORES.map(() => SESSIONS);
  const chi = U_AMPLITUDES.map(() => 0);
  const trend = U_AMPLITUDES.map(() => 0);
  const counts = new Float64Array(k);
  const us = new Float64Array(SESSIONS);
  const cnt = new Float64Array(S * k);
  for (let w = 0; w < worlds; w++) {
    cnt.fill(0);
    for (let l = 0; l < k; l++) {
      for (let j = 0; j < SESSIONS; j++) us[j] = rng.float();
      for (let s = 0; s < S; s++) {
        const r = rates[s][l];
        let c = 0;
        for (let j = 0; j < SESSIONS; j++) if (us[j] < r) c++;
        cnt[s * k + l] = c;
      }
    }
    for (let s = 0; s < S; s++) {
      for (let l = 0; l < k; l++) counts[l] = cnt[s * k + l];
      const a = alarms(counts, totals, SCORES);
      if (a.chi) chi[s]++;
      if (a.trend) trend[s]++;
    }
  }
  return { chi: chi.map((c) => c / worlds), trend: trend.map((c) => c / worlds) };
}

/** Wyniki zadania 3 pamiętane na ziarno (10 000 światów × 5 wychyleń liczy się raz). */
const uMemo = new Map<number, { chi: number[]; trend: number[] }>();
export function uWorldsFor(seed: number, make: () => Rng): { chi: number[]; trend: number[] } {
  let r = uMemo.get(seed);
  if (!r) {
    r = uWorlds(make());
    uMemo.set(seed, r);
  }
  return r;
}

/**
 * Jedno tasowanie etykiet „awaria / bez awarii” między wszystkimi sesjami (zostaje tyle awarii, ile było):
 * wybieramy losowo tyle sesji, ile było awarii, i liczymy z. Przygotowanie raz na zestaw danych.
 */
export function trendDraw(d: Data): (rng: Rng) => number {
  const k = d.events.length;
  const t = trendOf(d.events, d.totals, d.scores);
  const N = t.total;
  const E = t.eventsTotal;
  const level = new Uint8Array(N);
  let at = 0;
  for (let l = 0; l < k; l++) for (let j = 0; j < d.totals[l]; j++) level[at++] = l;
  const idx = new Uint32Array(N);
  const counts = new Float64Array(k);
  const expectedT = t.pooled * t.sumNT;
  return (rng) => {
    for (let i = 0; i < N; i++) idx[i] = i;
    counts.fill(0);
    for (let i = 0; i < E; i++) {
      const j = rng.int(i, N - 1);
      const tmp = idx[i];
      idx[i] = idx[j];
      idx[j] = tmp;
      counts[level[idx[i]]]++;
    }
    let T = -expectedT;
    for (let l = 0; l < k; l++) T += d.scores[l] * counts[l];
    return T / t.noise;
  };
}
