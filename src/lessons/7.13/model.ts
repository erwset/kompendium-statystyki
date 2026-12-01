/**
 * Lekcja 7.13 — czyste obliczenia: przekonania beta dwóch buildów, pary losowań, szansa poprawy
 * (z losowań i dokładnie), czynnik Bayesa (dokładnie, z funkcji beta), test częstościowy obok. Bez tekstów i bez sceny.
 *
 * Dane są stałe (rachunek do powtórzenia na kartce): build 1.4 — 60 awarii na 400 sesji, build 1.5 — 45 na 400.
 * Losowe są tylko pary losowań z przekonań zaktualizowanych (kroki 2–3, piaskownica, predykcja w zadaniach).
 */
import { fmtInt } from '../../engine/format';
import type { Env } from '../../engine/types';
import { betaDist, sampleBeta } from '../../stats/dist';
import { betaBelief, betaCredibleInterval, betaUpdate } from '../../stats/estimate';
import { twoProportionZTest } from '../../stats/htest';
import { logBeta, logChoose } from '../../stats/special';

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── dane ─────────────────────────────

export const BUILD_BEFORE = '1.4';
export const BUILD_AFTER = '1.5';
export const K_BEFORE = 60;
export const N_BEFORE = 400;
export const K_AFTER = 45;
export const N_AFTER = 400;
/** Liczba par losowań w krokach, piaskownicy i zadaniu 3. */
export const DRAWS = 10_000;
/** Próg ważności z 7.5 (punkty procentowe awarii). */
export const THRESHOLD_PP = 1;
/** Poziom przedziałów wiarygodności. */
export const LEVEL = 0.95;
/** Ile par kropek spada w animacji kroku 2. */
export const FALLING = 24;

/** Strumienie generatora. */
export const STREAM_DRAWS = 1;
export const STREAM_TASK = 3;
/** Ziarno domyślne (dobrane skryptem — tests/lessons/7.13.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_7_13 = 58;

/** Liczby awarii i sesji obu buildów. */
export interface Counts {
  kB: number;
  nB: number;
  kA: number;
  nA: number;
}
export const DATA: Counts = { kB: K_BEFORE, nB: N_BEFORE, kA: K_AFTER, nA: N_AFTER };
/** Zadanie 3: obie próby dziesięciokrotnie większe przy tych samych odsetkach. */
export const TIMES = 10;
export const DATA_BIG: Counts = { kB: K_BEFORE * TIMES, nB: N_BEFORE * TIMES, kA: K_AFTER * TIMES, nA: N_AFTER * TIMES };

// ───────────────────────────── przekonania ─────────────────────────────

/** Przekonanie wstępne beta(a, b): a = wirtualne awarie, a + b = wirtualne sesje. */
export interface Prior {
  a: number;
  b: number;
}
export const FLAT: Prior = { a: 1, b: 1 };
/** Średnia wstępna z historii buildów i jej waga w wirtualnych sesjach. */
export const HISTORY_MEAN = 0.15;
export const HISTORY_WEIGHT = 100;
export const STRONG_WEIGHT = 1000;
export const priorOf = (mean: number, weight: number): Prior => ({ a: roundTo(mean * weight, 6), b: roundTo((1 - mean) * weight, 6) });
export const HISTORY: Prior = priorOf(HISTORY_MEAN, HISTORY_WEIGHT);
export const STRONG: Prior = priorOf(HISTORY_MEAN, STRONG_WEIGHT);

export type PriorId = 'plaskie' | 'historia' | 'mocne';
export const PRIOR_IDS: readonly PriorId[] = ['plaskie', 'historia', 'mocne'];
export const PRIORS: Record<PriorId, Prior> = { plaskie: FLAT, historia: HISTORY, mocne: STRONG };
export const PRIOR_NAME: Record<PriorId, string> = { plaskie: 'płaskie', historia: 'z historii', mocne: 'mocne' };

/** Przekonanie zaktualizowane: beta(a + awarie, b + sesje bez awarii). */
export function posterior(p: Prior, k: number, n: number): Prior {
  const u = betaUpdate({ alpha: p.a, beta: p.b }, k, n - k);
  return { a: u.alpha, b: u.beta };
}
export const meanOf = (p: Prior): number => betaBelief(p.a, p.b).mean;
export function credible(p: Prior, level: number = LEVEL): [number, number] {
  const ci = betaCredibleInterval({ alpha: p.a, beta: p.b }, level);
  return [ci.lower, ci.upper];
}
/** Średnia przekonania zaktualizowanego z liczników: (awarie + a) / (sesje + a + b). */
export const meanFromCounts = (p: Prior, k: number, n: number): number => (k + p.a) / (n + p.a + p.b);

const distCache = new Map<string, ReturnType<typeof betaDist>>();
export function distOf(p: Prior): ReturnType<typeof betaDist> {
  const key = `${p.a}|${p.b}`;
  let d = distCache.get(key);
  if (!d) {
    if (distCache.size > 300) distCache.clear();
    distCache.set(key, (d = betaDist(p.a, p.b)));
  }
  return d;
}

// ───────────────────────────── pary losowań ─────────────────────────────

export interface Draws {
  before: Float64Array;
  after: Float64Array;
  /** Różnica przed − po w punktach procentowych (dodatnia = poprawa). */
  diff: Float64Array;
}
const drawCache = new Map<string, Draws>();

/** `n` par: odsetek z przekonania zaktualizowanego „przed” i z „po” (dwa niezależne światy z jednego strumienia). */
export function drawPairs(env: Env, before: Prior, after: Prior, n: number = DRAWS, stream: number = STREAM_DRAWS): Draws {
  const key = `${env.seed}|${stream}|${n}|${before.a}|${before.b}|${after.a}|${after.b}`;
  const hit = drawCache.get(key);
  if (hit) return hit;
  const r = env.rng(stream);
  const rb = r.fork();
  const ra = r.fork();
  const b = new Float64Array(n);
  const a = new Float64Array(n);
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    b[i] = sampleBeta(rb, before.a, before.b);
    a[i] = sampleBeta(ra, after.a, after.b);
    d[i] = (b[i] - a[i]) * 100;
  }
  if (drawCache.size > 8) drawCache.clear();
  const out = { before: b, after: a, diff: d };
  drawCache.set(key, out);
  return out;
}
/** Pary, w których odsetek po jest niższy niż przed i poprawa przekracza `thrPp` punktów (0 = jakakolwiek poprawa). */
export function countAbove(diff: ArrayLike<number>, thrPp: number = 0): number {
  let c = 0;
  for (let i = 0; i < diff.length; i++) if (diff[i] > thrPp) c++;
  return c;
}

// ───────────────────────────── histogram różnic ─────────────────────────────

export interface HistSpec {
  lo: number;
  bw: number;
  bins: number;
}
/** Oś kroków: −6 … +14 punktów, słupki co pół punktu (zero na krawędzi słupka). */
export const STEP_HIST: HistSpec = { lo: -6, bw: 0.5, bins: 40 };
const BW_CHOICES = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 50];

/** Oś dopasowana do danych (piaskownica): środkowe 99,9% różnic, zero i próg w kadrze, zero zawsze na krawędzi słupka. */
export function adaptiveHist(diff: ArrayLike<number>, thrPp: number): HistSpec {
  const sorted = Float64Array.from(diff).sort();
  const q = (p: number): number => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))];
  const hiData = Math.max(q(0.9995), thrPp, 1);
  // Miejsce na podpisy po obu stronach zera: „← bez poprawy” (lewo) i „poprawa →” (prawo).
  const lo0 = Math.min(q(0.0005), 0, -1, -0.25 * hiData);
  const hi0 = Math.max(hiData, -0.2 * lo0);
  const pad = (hi0 - lo0) * 0.05;
  for (const bw of BW_CHOICES) {
    const lo = Math.floor((lo0 - pad) / bw) * bw;
    const hi = Math.ceil((hi0 + pad) / bw) * bw;
    const bins = Math.round((hi - lo) / bw);
    if (bins <= 48) return { lo: roundTo(lo, 6), bw, bins: Math.max(bins, 10) };
  }
  return STEP_HIST;
}
/** Liczby par w słupkach (skrajne wartości wpadają do skrajnych słupków). */
export function histCounts(diff: ArrayLike<number>, spec: HistSpec): number[] {
  const counts = new Array<number>(spec.bins).fill(0);
  for (let i = 0; i < diff.length; i++) {
    const k = Math.min(spec.bins - 1, Math.max(0, Math.floor((diff[i] - spec.lo) / spec.bw)));
    counts[k]++;
  }
  return counts;
}

// ───────────────────────────── rachunki dokładne ─────────────────────────────

const chanceCache = new Map<string, number>();
/**
 * Dokładna szansa, że odsetek „po” jest niższy niż „przed” o więcej niż `margin` (ułamek; 0 = jakakolwiek poprawa):
 * pole pod krzywą „przed” razy szansa, że „po” leży poniżej (odsetek przed − margines), metodą Simpsona.
 */
export function chanceBetter(before: Prior, after: Prior, margin: number = 0): number {
  const key = `${before.a}|${before.b}|${after.a}|${after.b}|${margin}`;
  const hit = chanceCache.get(key);
  if (hit !== undefined) return hit;
  const db = distOf(before);
  const da = distOf(after);
  const lo = db.quantile(1e-10);
  const hi = db.quantile(1 - 1e-10);
  const steps = 1000;
  const h = (hi - lo) / steps;
  let sum = 0;
  for (let i = 0; i <= steps; i++) {
    const x = lo + i * h;
    const y = x - margin;
    const F = y <= 0 ? 0 : y >= 1 ? 1 : da.cdf(y);
    const w = i === 0 || i === steps ? 1 : i % 2 ? 4 : 2;
    sum += w * db.pdf(x) * F;
  }
  const out = Math.min(1, Math.max(0, (sum * h) / 3));
  if (chanceCache.size > 400) chanceCache.clear();
  chanceCache.set(key, out);
  return out;
}

/** Logarytm szansy, że opowieść „różne” (każdy build ma swój odsetek) przewidziała dokładnie te liczby awarii. */
export function logChanceDifferent(prior: Prior, c: Counts): number {
  const lc = logChoose(c.nB, c.kB) + logChoose(c.nA, c.kA);
  return lc + logBeta(prior.a + c.kB, prior.b + c.nB - c.kB) + logBeta(prior.a + c.kA, prior.b + c.nA - c.kA) - 2 * logBeta(prior.a, prior.b);
}
/** To samo dla opowieści „takie same” (jeden wspólny odsetek dla obu buildów). */
export function logChanceSame(prior: Prior, c: Counts): number {
  const lc = logChoose(c.nB, c.kB) + logChoose(c.nA, c.kA);
  return lc + logBeta(prior.a + c.kB + c.kA, prior.b + c.nB + c.nA - c.kB - c.kA) - logBeta(prior.a, prior.b);
}
export const chanceDifferent = (prior: Prior, c: Counts): number => Math.exp(logChanceDifferent(prior, c));
export const chanceSame = (prior: Prior, c: Counts): number => Math.exp(logChanceSame(prior, c));
/** Czynnik Bayesa „różne : takie same” — dokładnie, na logarytmach funkcji beta. */
export const bayesFactor = (prior: Prior, c: Counts): number => Math.exp(logChanceDifferent(prior, c) - logChanceSame(prior, c));

/** Test częstościowy obok (dzwon, wspólny odsetek): miara testowa i p dwustronne / jednostronne („po” niższe). */
export function freqTest(c: Counts): { z: number; twoSided: number; oneSided: number } | null {
  const two = twoProportionZTest(c.kB, c.nB, c.kA, c.nA, 'two-sided');
  if (!Number.isFinite(two.pValue)) return null;
  const one = twoProportionZTest(c.kB, c.nB, c.kA, c.nA, 'less');
  return { z: two.statistic, twoSided: two.pValue, oneSided: one.pValue };
}

/** Wszystko, co pokazuje jeden wiersz podsumowania. */
export interface Summary {
  prior: Prior;
  postB: Prior;
  postA: Prior;
  meanB: number;
  meanA: number;
  ciB: [number, number];
  ciA: [number, number];
  chance: number;
  chanceAbove: number;
  bf: number;
}
export function summarize(prior: Prior, c: Counts, thrPp: number = THRESHOLD_PP): Summary {
  const postB = posterior(prior, c.kB, c.nB);
  const postA = posterior(prior, c.kA, c.nA);
  return {
    prior, postB, postA, meanB: meanOf(postB), meanA: meanOf(postA), ciB: credible(postB), ciA: credible(postA),
    chance: chanceBetter(postB, postA), chanceAbove: chanceBetter(postB, postA, thrPp / 100), bf: bayesFactor(prior, c),
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

/** Typowa pomyłka: „1 − p” z testu dwustronnego (p = 0,116 → 88%). */
export const naiveChance = (c: Counts = DATA): number => 1 - (freqTest(c)?.twoSided ?? 1);
/** Druga pomyłka: „prawie na pewno” . */
export const SURE = 0.99;

/** Werdykt predykcji szansy poprawy: nazwane pomyłki („1 − p”, „99%”) nigdy nie są „blisko”. */
export function chanceVerdict(guess: number, truth: number, named: readonly number[]): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - truth);
  if (d <= 0.015) return 'trafione';
  if (named.some((m) => Math.abs(guess - m) < d)) return 'daleko';
  return d <= 0.04 ? 'blisko' : 'daleko';
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1: build 1.6, przekonanie płaskie. */
export const TASK_BUILD = { k: 30, n: 300 };
/** Wagi przekonania z historii w pułapkach (wirtualne sesje; płaskie = beta(1, 1)). */
export const TRAP_WEIGHTS = [10, 30, HISTORY_WEIGHT, STRONG_WEIGHT] as const;
/** Pułapka 1: waga 0 = przekonanie płaskie, reszta = przekonanie ze średnią 15% i wagą w wirtualnych sesjach. */
export const TRAP1_VALUES: number[] = [0, ...TRAP_WEIGHTS];
/** Pułapka 2: te same wagi plus mniejsze, żeby było widać przejście czynnika Bayesa przez 1. */
export const TRAP2_VALUES: number[] = [0, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
export const priorOfWeight = (w: number): Prior => (w <= 0 ? FLAT : priorOf(HISTORY_MEAN, w));
export const weightName = (w: number): string => (w <= 0 ? 'płaskie' : `z historii, waga ${fmtInt(w)} sesji`);

/** Zadanie 3: odsetki obu buildów bez zmian, próby dziesięciokrotnie większe — mniejsza z wartości „prawie pewne”. */
export const SURE_ENOUGH = 0.99;
/** Środek różnicy przed − po i środkowe 95% par (punkty procentowe) z par losowań. */
export function diffSummary(diff: ArrayLike<number>): { mean: number; lo: number; hi: number } {
  const sorted = Float64Array.from(diff).sort();
  const q = (p: number): number => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
  let sum = 0;
  for (let i = 0; i < diff.length; i++) sum += diff[i];
  return { mean: sum / diff.length, lo: q((1 - LEVEL) / 2), hi: q(1 - (1 - LEVEL) / 2) };
}
