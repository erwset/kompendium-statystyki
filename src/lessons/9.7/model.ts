/**
 * Lekcja 9.7 — model (bez tekstów). Świat: `generateWorstZones` (60 sektorów, poziomy ±2 ms, szum tygodnia ±2 ms,
 * efekt naprawy 0). Kroki 1–7 i 9 biorą jeden świat ze strumienia STREAM_WORLD; krok 8 ten sam świat z innym szumem
 * (te same losowania, inna skala szumu). Losowa połowa (krok 9) — lokalnie, na tych samych poziomach i pomiarach.
 */
import { makeEnv } from '../../engine/env';
import type { Env } from '../../engine/types';
import { mean, pearson, sd } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { DEFAULT_WORST_ZONES, generateWorstZones, worstZonesTruth, type WorstZonesConfig } from '../../world';

export const CFG: WorstZonesConfig = DEFAULT_WORST_ZONES;
export const N = CFG.zones, K = CFG.worstCount, MU = CFG.meanMs, BETWEEN = CFG.betweenSd, NOISE = CFG.noiseSd;
export const STREAM_WORLD = 1, STREAM_HALF = 2, STREAM_TASK = 3, STREAM_WEEKS = 4, STREAM_SAND = 5;
export const DEFAULT_SEED_97 = 943;
/** Prawdziwy efekt naprawy w sprawdzianie z kroku 9 (ms). */
export const HALF_EFFECT = -1;
export const WEEKS = 10;
export const SIM_RUNS = 4000;
/** Sprawdzian „losowa połowa” policzony poza aplikacją (numpy, 20 000 powtórzeń świata z kroków): średnia różnica zmian i jej rozrzut. Test porównuje z halfDesignSim. */
export const HALF_SIM_OFFLINE = { runs: 20000, mean: -1.0, sd: 1.6 };

export const STEP_ORDER = ['tydzien1', 'najgorsze', 'tydzien2', 'najlepsze', 'dlaczego', 'wzor', 'nazwa', 'szum', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Rzetelność = rozrzut prawdziwy² / (rozrzut prawdziwy² + szum²); bez żadnego rozrzutu — 1. */
export function reliability(between: number, noise: number): number {
  const total = between * between + noise * noise;
  return total > 0 ? (between * between) / total : 1;
}
export const REL = reliability(BETWEEN, NOISE);
export const TOTAL_SD = Math.sqrt(BETWEEN * BETWEEN + NOISE * NOISE);
export const TRUTH = worstZonesTruth(CFG);
/** Oczekiwana zmiana pozostałych sektorów: ich nadwyżka w tygodniu 1 to −(najgorsze) × K / (N − K), wraca o (1 − rzetelność). */
export const restChangeTruth = (cfg: WorstZonesConfig, w1Worst: number): number =>
  (1 - reliability(cfg.betweenSd, cfg.noiseSd)) * (w1Worst - cfg.meanMs) * cfg.worstCount / (cfg.zones - cfg.worstCount);
export const TRUTH_REST = restChangeTruth(CFG, TRUTH.expectedWorstWeek1);
export const expectedNext = (x: number, rel: number = REL, mu: number = MU): number => mu + rel * (x - mu);

export interface World {
  level: number[];
  w1: number[];
  w2: number[];
  /** Sektory od najniższego tygodnia 1 (order[r] = numer sektora na miejscu r). */
  order: number[];
  /** K najgorszych (najwyższy tydzień 1), od najgorszego. */
  worst: number[];
  /** K najlepszych (najniższy tydzień 1), od najlepszego. */
  best: number[];
}

export function makeWorld(cfg: Partial<WorstZonesConfig>, rng: Rng): World {
  const g = generateWorstZones({ ...cfg, fixEffectMs: 0 }, rng);
  const n = g.week1.length, k = g.config.worstCount;
  const w1 = Array.from(g.week1);
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => w1[a] - w1[b] || b - a);
  return { level: Array.from(g.trueLevel), w1, w2: Array.from(g.week2), order, worst: Array.from(g.worst), best: order.slice(0, k) };
}
export const drawWorld = (env: Env, noise: number = NOISE): World => makeWorld({ noiseSd: noise }, env.rng(STREAM_WORLD));

export interface Group { m1: number; m2: number; change: number; noise1: number }
export function groupOf(w: World, idx: readonly number[], w2: readonly number[] = w.w2): Group {
  const m1 = mean(idx.map((i) => w.w1[i])), m2 = mean(idx.map((i) => w2[i]));
  return { m1, m2, change: m2 - m1, noise1: mean(idx.map((i) => w.w1[i] - w.level[i])) };
}
export const restOf = (w: World): number[] => w.order.filter((i) => !w.worst.includes(i));
/** Rozrzut wszystkich sektorów w tygodniu (opis tych danych: przez liczbę sektorów). */
export const spread = (xs: readonly number[]): number => sd(xs, 0);
export const corr = (w: World): number => pearson(w.w1, w.w2);
/** Nachylenie prostej regresji tygodnia 2 na tydzień 1 (zwykłe najmniejsze kwadraty). */
export function slopeOf(w: World): { slope: number; intercept: number } {
  const mx = mean(w.w1), my = mean(w.w2);
  let sxy = 0, sxx = 0;
  w.w1.forEach((x, i) => { sxy += (x - mx) * (w.w2[i] - my); sxx += (x - mx) * (x - mx); });
  const slope = sxx > 0 ? sxy / sxx : 0;
  return { slope, intercept: my - slope * mx };
}

export interface Half { treated: number[]; control: number[]; w2: number[]; tChange: number; cChange: number; diff: number }
/** Z wybranych losowo połowa (zaokrąglona w dół) dostaje naprawę o `effect`; reszta wybranych zostaje bez zmian. */
export function randomHalf(w: World, rng: Rng, effect: number, picked: readonly number[] = w.worst): Half {
  const shuffled = rng.shuffle([...picked]), h = Math.floor(picked.length / 2);
  const treated = shuffled.slice(0, h), control = shuffled.slice(h);
  const w2 = w.w2.map((v, i) => (treated.includes(i) ? v + effect : v));
  const ch = (idx: number[]): number => mean(idx.map((i) => w2[i] - w.w1[i]));
  const tChange = ch(treated), cChange = ch(control);
  return { treated, control, w2, tChange, cChange, diff: tChange - cChange };
}

let simCache: { mean: number; sd: number } | null = null;
/** Sprawdzian „losowa połowa” powtórzony SIM_RUNS razy na świecie z kroków (stałe ziarno, niezależne od lekcji). */
export function halfDesignSim(): { mean: number; sd: number } {
  if (simCache) return simCache;
  const r = makeEnv(97, {}).rng(STREAM_HALF), diffs: number[] = [];
  for (let s = 0; s < SIM_RUNS; s++) { const w = makeWorld(CFG, r.fork()); diffs.push(randomHalf(w, r, HALF_EFFECT).diff); }
  simCache = { mean: mean(diffs), sd: sd(diffs, 0) };
  return simCache;
}

/** Kolejne tygodnie tych samych sektorów: tydzień 1 i 2 ze świata, dalej nowy szum co tydzień. */
export function weeksOf(w: World, rng: Rng, count: number = WEEKS, noise: number = NOISE): number[][] {
  const out = [w.w1, w.w2];
  for (let k = 2; k < count; k++) out.push(w.level.map((l) => l + noise * rng.normal()));
  return out;
}
export const topK = (xs: readonly number[], k: number): number[] =>
  xs.map((_, i) => i).sort((a, b) => xs[b] - xs[a] || a - b).slice(0, k);

/** Werdykt predykcji z kroku 3: trafione blisko prawdy z danych albo oczekiwania ze wzoru; „tyle samo co w tygodniu 1” zawsze daleko. */
export function guessVerdict3(g: number, m1: number, m2: number, expected: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.min(Math.abs(g - m2), Math.abs(g - expected));
  if (Math.abs(g - m1) < d) return 'daleko';
  return d <= 0.6 ? 'trafione' : d <= 1.5 ? 'blisko' : 'daleko';
}
/** Werdykt zadania 1: oczekiwanie ±1 trafione, ±2,5 blisko; bliżej tygodnia 1 niż oczekiwania — daleko. */
export function guessVerdictT1(g: number, x1: number, expected: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - expected);
  if (Math.abs(g - x1) < d) return 'daleko';
  return d <= 1 ? 'trafione' : d <= 2.5 ? 'blisko' : 'daleko';
}
