/**
 * 14.13 — kalibracja: stałe i czyste obliczenia (bez tekstów).
 * Świat: drawPlayerPopulation (prawdziwa szansa odejścia p). „Modele” to przekształcenia prawdy:
 *   wynik = krzywa S(k × logarytm kursu(p) + przesunięcie); k = 1 skalibrowany, k = 2 zbyt pewny, k = 0,5 zbyt ostrożny.
 * Skoro wynik jest rosnącą funkcją p, prawdziwa szansa gracza z wynikiem s to krzywa S((logit(s) − przesunięcie) / k):
 * rachunek ręczny jest dokładny. Kotwice (koszyki, błąd kalibracji, wynik Briera, koszt, odsetek wskazanych) liczone
 * z dużej populacji bez losowania odejść (oczekiwania z prawdziwych szans).
 * Koszt decyzji = oczekiwany koszt na gracza przy progu z kosztów (bonus 10 zł dla wskazanych, utrata 40 zł z przeoczonego
 * odchodzącego); liczony z prawdziwych szans, żeby nie zależał od losowania odejść.
 */
import type { Env } from '../../engine/types';
import { proportionCI } from '../../stats/estimate';
import { brierScore, calibrationBins, confusionMatrix, expectedCalibrationError, plattScaling, rocAuc } from '../../stats/predict';
import { Rng } from '../../stats/rng';
import { drawPlayerPopulation } from '../../world/players';

// ── stałe ──
export const DEFAULT_SEED_X = 1;
export const STREAM_EVAL = 1, STREAM_HOLD = 2, STREAM_ANCHOR = 3;
export const N_EVAL = 2000, ANCHOR_N = 50_000, ANCHOR_SEED = 1413;
export const BINS = 10;
export const BONUS = 10, LOSS = 40, T_COST = BONUS / LOSS;
export const K_CAL = 1, K_OVER = 2, K_UNDER = 0.5;
/** Liczba miejsc: szanse i odsetki, AUC, wynik Briera i błąd kalibracji, koszt (zł), pewność k, współczynniki Platta, logarytm kursu. */
export const D_RATE = 2, D_AUC = 2, D_SCORE = 3, D_COST = 2, D_K = 2, D_AB = 2, D_LOGIT = 3;
/** Nagłówek lekcji: „Model mówi 70% … czy odchodzi 7 na 10”. */
export const SAY = 0.7, PER = 10;
/** Kilku graczy w skrajnym koszyku (pułapka 2) i ich odsetek. */
export const FEW = 4;
/** Przykład ręczny z kroku 2 i zadań. */
export const HAND_P = 0.9, HAND_ROWS: readonly number[] = [0.9, 0.7, 0.3, 0.1];
/** Przykład ręczny wyniku Briera (krok 4): szanse i kto odszedł. */
export const BRIER_P: readonly number[] = [0.9, 0.9, 0.1, 0.1];
export const BRIER_Y: readonly number[] = [1, 0, 0, 0];

export const logit = (p: number): number => Math.log(p / (1 - p));
export const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));
/** Prawdziwa szansa gracza, któremu model (pewność k, przesunięcie) dał wynik s. */
export const truthOfScore = (s: number, k: number, shift = 0): number => sigmoid((logit(s) - shift) / k);
/** Wynik modelu dla prawdziwej szansy p. */
export const scoreOfTruth = (p: number, k: number, shift = 0): number => sigmoid(k * logit(p) + shift);
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const roundTo = (x: number, step: number): number => Math.round(x / step) * step;
export const round5 = (x: number): number => roundTo(x, 0.05);
const memoLimit = <V>(m: Map<string, V>, key: string, make: () => V): V => {
  const hit = m.get(key);
  if (hit !== undefined) return hit;
  if (m.size > 40) m.clear();
  const v = make();
  m.set(key, v);
  return v;
};

// ── modele lekcji ──
export type ModelId = 'kal' | 'pewny' | 'ostrozny' | 'platt';
export type PlattMode = 'none' | 'hold' | 'same';
export type Strategy = 'uniform' | 'quantile';
export interface ModelOpts { k: number; shift: number; platt: PlattMode; n: number; bins: number; strategy: Strategy }
const base = (k: number, platt: PlattMode = 'none'): ModelOpts => ({ k, shift: 0, platt, n: N_EVAL, bins: BINS, strategy: 'uniform' });
export const MODELS: Record<ModelId, ModelOpts> = {
  kal: base(K_CAL), pewny: base(K_OVER), ostrozny: base(K_UNDER), platt: base(K_OVER, 'hold'),
};
export const MODEL_NAMES: Record<ModelId, string> = { kal: 'skalibrowany', pewny: 'zbyt pewny', ostrozny: 'zbyt ostrożny', platt: 'po poprawce Platta' };

// ── świat ──
export interface World { n: number; truth: Float64Array; lp: Float64Array; y: Uint8Array }
const worlds = new Map<string, World>();
/** Gracze: prawdziwa szansa odejścia, jej logarytm kursu i wylosowany fakt odejścia. */
export function drawWorld(env: Env, n: number = N_EVAL, stream: number = STREAM_EVAL): World {
  return memoLimit(worlds, `${env.seed}|${n}|${stream}`, () => {
    const pop = drawPlayerPopulation({ players: n, days: 1 }, env.rng(stream));
    return { n, truth: pop.churnProbability, lp: Float64Array.from(pop.churnProbability, logit), y: pop.churned };
  });
}

// ── ocena jednego modelu na próbie ──
export interface BinPt {
  x0: number; x1: number;
  /** Liczba graczy i odeszłych w koszyku. */
  n: number; pos: number;
  /** Średnia szansa z modelu, odsetek, który odszedł, przedział Wilsona (puste koszyki: położenie sąsiada, n = 0). */
  x: number; y: number; lo: number; hi: number;
}
export interface Result {
  n: number; auc: number; ece: number; brier: number;
  /** Oczekiwany koszt na gracza przy progu z kosztów oraz składniki: liczba wskazanych i oczekiwana liczba przeoczonych odchodzących. */
  cost: number; flaggedCount: number; missed: number; flagged: number;
  bins: BinPt[];
}
export interface Platt { a: number; b: number }

/** Koszt oczekiwany: (bonus × wskazani + utrata × oczekiwana liczba przeoczonych odchodzących) / gracze; przeoczeni z jednym miejscem po przecinku. */
export function expectedCost(score: ArrayLike<number>, truth: ArrayLike<number>, t: number = T_COST): { cost: number; flaggedCount: number; missed: number } {
  let flaggedCount = 0, missed = 0;
  for (let i = 0; i < score.length; i++) {
    if (score[i] >= t) flaggedCount++;
    else missed += truth[i];
  }
  missed = round(missed, 1);
  return { cost: (BONUS * flaggedCount + LOSS * missed) / score.length, flaggedCount, missed };
}

/** Punkty koszyków: puste koszyki dostają położenie najbliższego niepustego (stała liczba punktów w animacji). */
export function binPoints(y: ArrayLike<number>, s: ArrayLike<number>, bins: number, strategy: Strategy): BinPt[] {
  const raw = calibrationBins(y, s, { bins, strategy });
  const pts: BinPt[] = raw.map((b) => {
    if (b.count === 0) return { x0: b.lower, x1: b.upper, n: 0, pos: 0, x: NaN, y: NaN, lo: NaN, hi: NaN };
    const ci = proportionCI(b.positives, b.count, 0.95, 'wilson');
    return { x0: b.lower, x1: b.upper, n: b.count, pos: b.positives, x: b.meanPredicted, y: b.observedRate, lo: ci.lower, hi: ci.upper };
  });
  const filled = pts.filter((p) => p.n > 0);
  return pts.map((p) => {
    if (p.n > 0) return p;
    const mid = (p.x0 + p.x1) / 2;
    let near = filled[0];
    for (const f of filled) if (Math.abs(f.x - mid) < Math.abs(near.x - mid)) near = f;
    return { ...p, x: near.x, y: near.y, lo: near.y, hi: near.y };
  });
}

function evaluate(world: World, s: Float64Array, bins: number, strategy: Strategy): Result {
  const raw = calibrationBins(world.y, s, { bins, strategy });
  const cm = confusionMatrix(world.y, s, T_COST);
  const ec = expectedCost(s, world.truth);
  return {
    n: world.n, auc: rocAuc(world.y, s), ece: expectedCalibrationError(raw), brier: brierScore(world.y, s),
    cost: ec.cost, flaggedCount: ec.flaggedCount, missed: ec.missed, flagged: (cm.tp + cm.fp) / world.n,
    bins: binPoints(world.y, s, bins, strategy),
  };
}

/** `a` i `b`: logarytm kursu wyniku = a × (logarytm kursu prawdziwej szansy) + b — także po poprawce Platta. */
export interface Built { result: Result; fit: Platt | null; slope: number; shift: number }
const builds = new Map<string, Built>();
/** Model na próbie: wynik, a przy poprawce Platta także dopasowane a i b (na odłożonych graczach albo na tych samych). */
export function build(env: Env, o: ModelOpts): Built {
  const key = `${env.seed}|${o.k}|${o.shift}|${o.platt}|${o.n}|${o.bins}|${o.strategy}`;
  return memoLimit(builds, key, () => {
    const world = drawWorld(env, o.n, STREAM_EVAL);
    const zOf = (w: World): Float64Array => w.lp.map((l) => o.k * l + o.shift);
    let z = zOf(world);
    let fit: Platt | null = null;
    let slope = o.k, shift = o.shift;
    if (o.platt !== 'none') {
      const fitWorld = o.platt === 'hold' ? drawWorld(env, o.n, STREAM_HOLD) : world;
      const f = plattScaling(zOf(fitWorld), fitWorld.y, { smoothTargets: false });
      fit = { a: f.slope, b: f.intercept };
      z = z.map((v) => fit!.a * v + fit!.b);
      slope = fit.a * o.k;
      shift = fit.a * o.shift + fit.b;
    }
    return { result: evaluate(world, z.map(sigmoid), o.bins, o.strategy), fit, slope, shift };
  });
}
export const buildModel = (env: Env, id: ModelId): Built => build(env, MODELS[id]);

// ── kotwice: duża populacja, oczekiwania z prawdziwych szans (bez losowania odejść) ──
export interface Anchor {
  /** Koszyki: średnia szansa z modelu, odsetek odchodzących (średnia prawdziwa szansa), udział graczy; puste: NaN. */
  bins: Array<{ x: number; y: number; share: number }>;
  ece: number; brier: number; cost: number; flagged: number; flaggedCount: number; missed: number;
}
let anchorWorld: Float64Array | null = null;
const anchorTruth = (): Float64Array => (anchorWorld ??= drawPlayerPopulation({ players: ANCHOR_N, days: 1 }, new Rng(ANCHOR_SEED, STREAM_ANCHOR)).churnProbability);
const anchors = new Map<string, Anchor>();
export function anchorOf(k: number, shift = 0, bins: number = BINS): Anchor {
  return memoLimit(anchors, `${k}|${shift}|${bins}`, () => {
    const p = anchorTruth(), n = p.length;
    const s = p.map((v) => scoreOfTruth(v, k, shift));
    const cnt = new Float64Array(bins), sumS = new Float64Array(bins), sumP = new Float64Array(bins);
    let brier = 0;
    for (let i = 0; i < n; i++) {
      const b = Math.min(bins - 1, Math.max(0, Math.ceil(s[i] * bins) - 1));
      cnt[b]++; sumS[b] += s[i]; sumP[b] += p[i];
      brier += p[i] * (1 - s[i]) ** 2 + (1 - p[i]) * s[i] ** 2;
    }
    let ece = 0;
    const out = Array.from(cnt, (c, b) => {
      if (c > 0) ece += (c / n) * Math.abs(sumP[b] / c - sumS[b] / c);
      return { x: c ? sumS[b] / c : NaN, y: c ? sumP[b] / c : NaN, share: c / n };
    });
    const ec = expectedCost(s, p);
    return { bins: out, ece, brier: brier / n, cost: ec.cost, flagged: ec.flaggedCount / n, flaggedCount: ec.flaggedCount, missed: ec.missed };
  });
}
let aucMemo: number | null = null;
/** AUC w dużej populacji: szansa, że losowy odchodzący ma wyższą szansę niż losowy zostający (oczekiwanie z prawdziwych szans). */
export function anchorAuc(): number {
  if (aucMemo !== null) return aucMemo;
  const p = Float64Array.from(anchorTruth()).sort();
  let sumP = 0, sumQ = 0;
  for (const v of p) { sumP += v; sumQ += 1 - v; }
  let below = 0, won = 0;
  for (const v of p) { won += v * below; below += 1 - v; }
  aucMemo = won / (sumP * sumQ);
  return aucMemo;
}

// ── liczby ręczne ──
/** Szansa po „podwojeniu logarytmu kursu”: prawdziwa szansa dla wyniku modelu zbyt pewnego (k = 2). */
export const handTruth = (p: number): number => truthOfScore(p, K_OVER);
export const brierTerms = (): number[] => BRIER_P.map((p, i) => (p - BRIER_Y[i]) ** 2);
export const brierHand = (): number => brierTerms().reduce((a, b) => a + b, 0) / BRIER_P.length;
/** Koszyk o największej liczbie graczy (remis: najniższy). */
export function biggestBin(bins: readonly BinPt[]): number {
  let best = 0;
  bins.forEach((b, i) => { if (b.n > bins[best].n) best = i; });
  return best;
}

export const STEP_ORDER = ['koszyki', 'pewny', 'auc', 'brier', 'decyzja', 'platt', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
