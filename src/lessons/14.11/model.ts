/**
 * 14.11 — przewidywanie odejścia gracza: stałe i czyste obliczenia (bez tekstów).
 * Liczby dwudziestki przeliczone w Pythonie (numpy): progi 0,5 / 0,4 / 0,3 / 0,25, koszty 240 / 150 / 120 / 200.
 * Populacja: drawPlayerPopulation (prawdziwa szansa odejścia = wynik modelu; model idealnie skalibrowany).
 */
import type { Env } from '../../engine/types';
import { bayesThreshold, confusionMatrix, type ConfusionMatrix } from '../../stats/predict';
import { Rng } from '../../stats/rng';
import { DEFAULT_CHURN_MODEL, drawPlayerPopulation } from '../../world/players';

/** Koszt bonusu i utracony przychód z odchodzącego gracza (zł). */
export const BONUS = 10, LOSS = 40;
/** Progi z lekcji: domyślny z biblioteki, niższy (krok 5), z rachunku (= 10 / 40). */
export const T_LIB = 0.5, T_LOW = 0.3, T_TASK2 = 0.4;
export const T_COST = BONUS / LOSS;
/** Dwudziestu graczy (stali): szanse malejąco i kto odszedł. */
export const P20: readonly number[] = [0.92, 0.85, 0.78, 0.71, 0.64, 0.58, 0.52, 0.47, 0.41, 0.36, 0.33, 0.28, 0.24, 0.21, 0.17, 0.14, 0.11, 0.08, 0.06, 0.03];
const LEFT20 = [0.92, 0.85, 0.71, 0.64, 0.47, 0.28];
export const Y20: readonly number[] = P20.map((p) => (LEFT20.includes(p) ? 1 : 0));
export const N20 = P20.length;
export const LEFT_N20 = LEFT20.length;

/** Populacja. */
export const POP_N = 2000, STREAM_POP = 1, STREAM_NOISE = 2, NOISE_SD = 1;
export const DEFAULT_SEED_X = 3;
/** Siatka progów co 0,01 (krzywa kosztu, suwak, „najtańszy próg na danych”). */
export const GRID_STEP = 0.01;
export const GRID: readonly number[] = Array.from({ length: 101 }, (_, k) => Math.round(k) / 100);
/** Duża populacja do kotwic bez losowania wyniku (koszt oczekiwany liczony z szans). */
export const ANCHOR_N = 50_000, ANCHOR_SEED = 1411;

export interface Pop { score: Float64Array; churned: Uint8Array; n: number }
export interface Costs { bonus: number; loss: number; eff: number }
export const BASE_COSTS: Costs = { bonus: BONUS, loss: LOSS, eff: 1 };

const logit = (p: number): number => Math.log(p / (1 - p));
const logistic = (z: number): number => 1 / (1 + Math.exp(-z));

/** Gracze Stacji: wynik modelu = prawdziwa szansa odejścia; „model słabszy” dodaje szum do logitu wyniku. */
export function drawPop(env: Env, n: number = POP_N, weak = false): Pop {
  const pop = drawPlayerPopulation({ players: n, days: 1 }, env.rng(STREAM_POP));
  let score = pop.churnProbability;
  if (weak) {
    const r = env.rng(STREAM_NOISE);
    score = score.map((p) => logistic(logit(p) + NOISE_SD * r.normal()));
  }
  return { score, churned: pop.churned, n };
}

/**
 * Ten sam model w innym regionie: wyniki modelu jak dotąd, a prawdziwe szanse przesunięte w logicie tak,
 * żeby średnio odchodził zadany odsetek graczy (przesunięcie wyrazu wolnego, losowanie odejść sprzężone).
 */
export function drawShiftedPop(env: Env, share: number, n: number = POP_N): Pop & { shift: number } {
  const base = drawPlayerPopulation({ players: n, days: 1 }, env.rng(STREAM_POP));
  const score = base.churnProbability;
  const lg = Array.from(score, logit);
  const meanAt = (d: number): number => lg.reduce((a, z) => a + logistic(z + d), 0) / n;
  let lo = -8, hi = 8;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (meanAt(mid) < share) lo = mid; else hi = mid; }
  const shift = (lo + hi) / 2;
  const pop = drawPlayerPopulation({ players: n, days: 1, churnModel: { ...DEFAULT_CHURN_MODEL, intercept: DEFAULT_CHURN_MODEL.intercept + shift } }, env.rng(STREAM_POP));
  return { score, churned: pop.churned, n, shift };
}

export const cmOf = (y: ArrayLike<number>, score: ArrayLike<number>, t: number): ConfusionMatrix => confusionMatrix(y, score, t);
export const cm20 = (t: number): ConfusionMatrix => confusionMatrix(Y20, P20, t);
export const cmPop = (pop: Pop, t: number): ConfusionMatrix => confusionMatrix(pop.churned, pop.score, t);
export const flagged = (cm: ConfusionMatrix): number => cm.tp + cm.fp;
export const total = (cm: ConfusionMatrix): number => cm.tp + cm.fp + cm.tn + cm.fn;
export const ratioOrNaN = (a: number, b: number): number => (b > 0 ? a / b : NaN);
export const precisionOf = (cm: ConfusionMatrix): number => ratioOrNaN(cm.tp, cm.tp + cm.fp);
export const recallOf = (cm: ConfusionMatrix): number => ratioOrNaN(cm.tp, cm.tp + cm.fn);
export const accuracyOf = (cm: ConfusionMatrix): number => (cm.tp + cm.tn) / total(cm);

/** Koszt łączny = bonus × wskazani + utrata × (przeoczenia + (1 − skuteczność) × trafione). */
export function costOf(cm: ConfusionMatrix, c: Costs = BASE_COSTS): number {
  return c.bonus * flagged(cm) + c.loss * (cm.fn + (1 - c.eff) * cm.tp);
}

/** Próg z rachunku: koszt bonusu / (skuteczność × koszt utraty); Infinity, gdy bonus nic nie daje. */
export function costThreshold(c: Costs): number {
  if (c.eff <= 0) return Infinity;
  return bayesThreshold({ falsePositive: c.bonus, falseNegative: c.loss, truePositive: c.bonus + (1 - c.eff) * c.loss });
}

/** Największe k z siatki, dla którego wynik ≥ k / 100 (−1, gdy żadne). */
function gridIndex(s: number): number {
  let k = Math.min(100, Math.floor(s * 100));
  while (k >= 0 && s < GRID[k]) k--;
  while (k < 100 && s >= GRID[k + 1]) k++;
  return k;
}

/** Tabele pomyłek dla wszystkich progów siatki naraz (jedno przejście po graczach). */
export function gridMatrices(pop: Pop): ConfusionMatrix[] {
  const up1 = new Float64Array(102), up0 = new Float64Array(102);
  let pos = 0;
  for (let i = 0; i < pop.n; i++) {
    const k = gridIndex(pop.score[i]);
    if (pop.churned[i]) { pos++; up1[k + 1]++; } else up0[k + 1]++;
  }
  const neg = pop.n - pos;
  const out: ConfusionMatrix[] = [];
  let tp = 0, fp = 0;
  for (let k = 100; k >= 0; k--) { tp += up1[k + 1]; fp += up0[k + 1]; out[k] = { threshold: GRID[k], tp, fp, tn: neg - fp, fn: pos - tp }; }
  return out;
}

export interface Curve { cost: number[]; best: number; bestCost: number; none: number; all: number }
/** Krzywa kosztu na siatce progów; najtańszy próg (remis → wyższy, czyli mniej bonusów). */
export function costCurve(mats: readonly ConfusionMatrix[], c: Costs): Curve {
  const cost = mats.map((m) => costOf(m, c));
  let best = 0;
  for (let k = 0; k < cost.length; k++) if (cost[k] <= cost[best]) best = k;
  const pos = mats[0].tp + mats[0].fn;
  return { cost, best: GRID[best], bestCost: cost[best], none: c.loss * pos, all: costOf(mats[0], c) };
}

const memo = new WeakMap<Pop, ConfusionMatrix[]>();
export function gridMatricesCached(pop: Pop): ConfusionMatrix[] {
  let m = memo.get(pop);
  if (!m) { m = gridMatrices(pop); memo.set(pop, m); }
  return m;
}

/** Kotwice bez losowania odejść: koszt oczekiwany na gracza = 10 × [szansa ≥ próg] + 40 × szansa × [szansa < próg]. */
export interface Anchor { costNone: number; costAll: number; costAt: (t: number) => number; flaggedAt: (t: number) => number; precisionAt: (t: number) => number; recallAt: (t: number) => number; accuracyAt: (t: number) => number; churnShare: number; regionAt: (share: number, t: number) => { precision: number; recall: number } }
let anchorCache: Anchor | null = null;
export function anchors(): Anchor {
  if (anchorCache) return anchorCache;
  const p = drawPlayerPopulation({ players: ANCHOR_N, days: 1 }, new Rng(ANCHOR_SEED, STREAM_POP)).churnProbability;
  const n = p.length;
  const sumP = p.reduce((a, v) => a + v, 0);
  const at = (t: number) => {
    let fl = 0, tp = 0, tn = 0, cost = 0;
    for (let i = 0; i < n; i++) {
      if (p[i] >= t) { fl++; tp += p[i]; cost += BONUS; } else { tn += 1 - p[i]; cost += LOSS * p[i]; }
    }
    return { fl, tp, tn, cost };
  };
  anchorCache = {
    costNone: (LOSS * sumP) / n, costAll: BONUS, churnShare: sumP / n,
    costAt: (t) => at(t).cost / n, flaggedAt: (t) => at(t).fl / n,
    precisionAt: (t) => { const a = at(t); return a.tp / a.fl; },
    recallAt: (t) => at(t).tp / sumP,
    accuracyAt: (t) => { const a = at(t); return (a.tp + a.tn) / n; },
    regionAt: (share, t) => {
      const lg = Array.from(p, logit);
      const meanAt = (d: number): number => lg.reduce((acc, z) => acc + logistic(z + d), 0) / n;
      let lo = -8, hi = 8;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (meanAt(mid) < share) lo = mid; else hi = mid; }
      const d = (lo + hi) / 2;
      let tp = 0, fl = 0, all = 0;
      for (let i = 0; i < n; i++) { const q = logistic(lg[i] + d); all += q; if (p[i] >= t) { fl++; tp += q; } }
      return { precision: tp / fl, recall: tp / all };
    },
  };
  return anchorCache;
}

/** Ocena przewidywania trafności „nikomu”: odpowiedź 0 („nic nie robi”) zawsze daleko. */
export function accuracyVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= 0.02) return 'trafione';
  if (Math.abs(g) < d) return 'daleko';
  return d <= 0.08 ? 'blisko' : 'daleko';
}

/** Kolumny dla 20 graczy: poziom w stosie, żeby podpisy nie nachodziły (najbliżej w poziomie 0,08). */
export const LEVEL20: readonly number[] = (() => {
  const last: number[] = [];
  const lv = new Array<number>(N20).fill(0);
  const order = P20.map((p, i) => [p, i] as const).sort((a, b) => a[0] - b[0]);
  for (const [p, i] of order) {
    let l = 0;
    while (last[l] !== undefined && p - last[l] < 0.08) l++;
    last[l] = p; lv[i] = l;
  }
  return lv;
})();

/** Kolejność kroków. */
export const STEP_ORDER = ['szansa', 'prog', 'tabela', 'precyzja', 'przesun', 'koszt', 'rachunek', 'trafnosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
