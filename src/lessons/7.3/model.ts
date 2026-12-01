/**
 * Lekcja 7.3 — czyste obliczenia, bez sceny i tekstów.
 *
 * Kroki liczą wszystko z dzwonu (bez losowania): błąd standardowy różnicy, granica odrzucenia, cztery pola.
 * Od ziarna zależą tylko: histogram tasowań z 7.1 (obraz startowy kroku 1) i serie „100 eksperymentów”
 * (piaskownica, pułapki 1 i 3).
 */
import type { Env } from '../../engine/types';
import { sd as sdOf } from '../../stats/describe';
import { normalQuantile, normalSf } from '../../stats/dist';
import { standardErrorDiffMeans } from '../../stats/estimate';
import { pValueFromCount, permutationDiffs, runExperiments, type ExperimentSeries } from '../../stats/permutation';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Prawda Areny z 7.1 (bez losowania). */
export const TRUTH = beforeAfterTruth({});
/** Odchylenie sesji używane w rachunkach lekcji: prawda Areny zaokrąglona do setnych (3,88 ms). */
export const SD = Math.round(TRUTH.sdBefore * 100) / 100;
/** Sesji w każdej grupie (jak w 7.1). */
export const N = DEFAULT_BEFORE_AFTER.sessionsPerGroup;
/** Skrócenie klatki przez build 1.5 (ms, dodatnie = szybciej). */
export const EFFECT = -DEFAULT_BEFORE_AFTER.buildEffectMs;
/** Wynik z 7.1 na osi „po − przed” (ms). */
export const RESULT_7_1 = -EFFECT;
export const ALPHA = 0.05;
export const STEP_ALPHAS = [0.01, 0.05, 0.1] as const;
export const TASK_ALPHAS = [0.01, 0.02, 0.05, 0.1] as const;
export const TRAP_ALPHAS = [0.05, 0.01, 0.001] as const;
/** Moc, do której dążymy w pytaniu lekcji (4 przypadki na 5). */
export const TARGET_POWER = 0.8;

export const STEP_ORDER = ['bez-efektu', 'granica', 'pierwszy', 'z-efektem', 'pola', 'efekt', 'liczebnosc', 'prog', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Ziarno domyślne lekcji 7.1: przy nim histogram tasowań z kroku 1 jest tym samym histogramem co w 7.1. */
export const DEFAULT_SEED_7_3 = 2148;

export const STREAM_DATA = 1;
export const STREAM_SHUFFLE = 2;
export const STREAM_TRAP1 = 3;
export const STREAM_SANDBOX = 4;
export const STREAM_TRAP3 = 5;

/** Histogram tasowań z 7.1: tyle tasowań, takie przedziały. */
export const RESAMPLES_7_1 = 10_000;
export const HIST_BIN = 0.25;
/** Serie eksperymentów: liczba eksperymentów i tasowań w każdym (jak w pułapkach 7.1). */
export const EXPERIMENTS = 100;
export const EXP_RESAMPLES = 500;

// ───────────────────────────── oś i słupki ─────────────────────────────

export const X_MIN = -5;
export const X_MAX = 3;
export const BAR_W = 0.05;
export const BARS = Math.round((X_MAX - X_MIN) / BAR_W);
export const barX = (i: number): number => X_MIN + BAR_W * (i + 0.5);

const SQRT_2PI = Math.sqrt(2 * Math.PI);
export const bellPdf = (x: number, center: number, se: number): number => Math.exp(-0.5 * ((x - center) / se) ** 2) / (se * SQRT_2PI);
export const bellHeights = (center: number, se: number): number[] => Array.from({ length: BARS }, (_, i) => bellPdf(barX(i), center, se));

// ───────────────────────────── rachunek z dzwonu ─────────────────────────────

/** Błąd standardowy różnicy = odchylenie × √(1/n + 1/n). */
export const seDiff = (sd: number, n: number): number => sd * Math.sqrt(1 / n + 1 / n);
/** Mnożnik granicy (dwustronnie): 1,96 przy 0,05. */
export const critOf = (alpha: number): number => normalQuantile(1 - alpha / 2);
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
/** Procent z jednym miejscem (jako liczba procentów). */
export const pct1 = (p: number): number => Math.round(p * 1000) / 10;

export interface Fields {
  se: number;
  /** Granica odrzucenia (ms, dodatnia; obowiązuje ±). */
  thr: number;
  crit: number;
  /** Pomarańczowe pole za lewą / prawą granicą (szanse 0…1). */
  left: number;
  right: number;
  /** Pokazywane procenty (jedno miejsce): moc = suma pokazanych części, reszta dopełnia do 100. */
  fa: number;
  calm: number;
  powerLeft: number;
  powerRight: number;
  power: number;
  miss: number;
}

/** Cztery pola dla świata z efektem o środku `center` (różnica po − przed, ms). */
export function fieldsOf(center: number, n: number, sd: number, alpha: number): Fields {
  const se = seDiff(sd, n), crit = critOf(alpha), thr = crit * se;
  const left = normalCdf((-thr - center) / se), right = normalSf((thr - center) / se);
  const fa = pct1(alpha), powerLeft = pct1(left), powerRight = pct1(right), power = round(powerLeft + powerRight, 1);
  return { se, thr, crit, left, right, fa, calm: round(100 - fa, 1), powerLeft, powerRight, power, miss: round(100 - power, 1) };
}

/** Moc (0…1, dokładnie) — do siatek i szukania liczebności. */
export function powerOf(effect: number, n: number, sd: number, alpha: number): number {
  const f = fieldsOf(-Math.abs(effect), n, sd, alpha);
  return f.left + f.right;
}

/** Najmniejsza liczba sesji na grupę (co `step`) dająca moc ≥ cel. */
export function sessionsFor(effect: number, sd: number, alpha: number, target: number = TARGET_POWER, step = 1): number {
  for (let n = step; n <= 100_000; n += step) if (powerOf(effect, n, sd, alpha) >= target) return n;
  return Number.NaN;
}

/** Pokazywane liczby rachunku: błąd (3 miejsca), mnożnik (do 3 miejsc), granica = iloczyn pokazanych (2 miejsca). */
export function shown(n: number, sd: number, alpha: number): { se: number; crit: number; thr: number } {
  const se = round(seDiff(sd, n), 3), crit = round(critOf(alpha), 3);
  return { se, crit, thr: round(crit * se, 2) };
}

/** Miara testowa wyniku i jej p z dzwonu (z pokazanych liczb). */
export function testOf(diff: number, n: number, sd: number): { z: number; p: number } {
  const z = round(diff / shown(n, sd, ALPHA).se, 2);
  return { z, p: 2 * normalSf(Math.abs(z)) };
}

/** „Moc obserwowana”: moc policzona z zaobserwowanej miary testowej (zależy tylko od p). */
export const observedPower = (z: number, alpha: number = ALPHA): number => normalCdf(Math.abs(z) - critOf(alpha)) + normalCdf(-Math.abs(z) - critOf(alpha));
/** Ta sama wielkość wprost z wartości p. */
export const observedPowerFromP = (p: number, alpha: number = ALPHA): number => observedPower(normalQuantile(1 - p / 2), alpha);

// ───────────────────────────── losowanie ─────────────────────────────

/** Histogram tasowań z 7.1 (te same dane, strumienie i liczba tasowań co w 7.1) jako gęstość na slotach słupków. */
export interface ShuffleHist {
  heights: number[];
  /** Typowa różnica z tasowań (odchylenie różnic, przez liczbę tasowań). */
  spread: number;
  /** Wartość p wyniku z 7.1 (|różnica| ≥ 1,8 ms) z tego histogramu: (skrajne + 1) / (tasowania + 1). */
  pShuffle: number;
}
export function shuffleHist(env: Env): ShuffleHist {
  const d = generateBeforeAfter({}, env.rng(STREAM_DATA));
  const n = d.perGroup;
  const diffs = permutationDiffs(d.frameMs.subarray(0, n), d.frameMs.subarray(n), { rng: env.rng(STREAM_SHUFFLE), resamples: RESAMPLES_7_1 });
  const bins = Math.round((X_MAX - X_MIN) / HIST_BIN);
  const counts = new Array<number>(bins).fill(0);
  for (const v of diffs) {
    const b = Math.floor((v - X_MIN) / HIST_BIN);
    if (b >= 0 && b < bins) counts[b]++;
  }
  const per = HIST_BIN / BAR_W;
  const heights = Array.from({ length: BARS }, (_, i) => counts[Math.floor(i / per)] / (diffs.length * HIST_BIN));
  let extreme = 0;
  for (const v of diffs) if (Math.abs(v) >= Math.abs(RESULT_7_1)) extreme++;
  return { heights, spread: sdOf(diffs, 0), pShuffle: pValueFromCount(extreme, diffs.length) };
}

/** Sesje eksperymentu: świat 7.1 z podanym efektem i liczebnością, rozrzut wokół średniej grupy przeskalowany do `sd`. */
export function experimentData(rng: Rng, effect: number, n: number, sd: number): { before: Float64Array; after: Float64Array } {
  const cfg = { buildEffectMs: effect, sessionsPerGroup: n };
  const d = generateBeforeAfter(cfg, rng);
  const t = beforeAfterTruth(cfg), k = sd / TRUTH.sdBefore;
  const before = d.frameMs.slice(0, n).map((x) => t.meanBefore + (x - t.meanBefore) * k);
  const after = d.frameMs.slice(n).map((x) => t.meanAfter + (x - t.meanAfter) * k);
  return { before, after };
}

/** Seria eksperymentów z testem permutacyjnym (generator — pasuje do akcji pokazu). */
export function experimentSeries(rng: Rng, effect: number, n: number, sd: number, alpha: number): Generator<ExperimentSeries, ExperimentSeries, void> {
  return runExperiments({ experiments: EXPERIMENTS, resamples: EXP_RESAMPLES, alpha, rng, chunkSize: 10, generate: (_i, r) => experimentData(r, effect, n, sd) });
}

/** Seria do końca (bez stanów pośrednich). */
export function experimentsDone(rng: Rng, effect: number, n: number, sd: number, alpha: number): ExperimentSeries {
  const it = experimentSeries(rng, effect, n, sd, alpha);
  let s = it.next();
  while (!s.done) s = it.next();
  return s.value;
}

/** Pułapka 3: eksperymenty z testem z dzwonu (błąd standardowy różnicy z danych), miara testowa i p. */
export function bellExperiments(rng: Rng, count: number = EXPERIMENTS): Array<{ z: number; p: number }> {
  const out: Array<{ z: number; p: number }> = [];
  for (let i = 0; i < count; i++) {
    const { before, after } = experimentData(rng, -EFFECT, N, SD);
    let sb = 0, sa = 0;
    for (let j = 0; j < N; j++) { sb += before[j]; sa += after[j]; }
    const z = (sa / N - sb / N) / standardErrorDiffMeans(before, after);
    out.push({ z, p: 2 * normalSf(Math.abs(z)) });
  }
  return out;
}
