/**
 * Lekcja 14.5 „Uzupełnianie braków” — świat i rachunki (bez tekstów).
 *
 * Świat kroków jest STAŁY (jak w 14.4): 1 000 sesji, w każdej grupie sprzętu czasy to średnia + symetryczne
 * odchyłki z kwantyli dzwonu (zaokrąglone do 0,1 ms), a braki to symetryczne pary — więc średnie widocznych
 * grup wynoszą dokładnie 30 i 15 ms, a rachunki ze specyfikacji wychodzą co do setnych. Z losowania (ziarna)
 * pochodzi tylko wielokrotne uzupełnianie. Świat piaskownicy, pułapek i zadania 3 jest losowany od zera.
 */
import type { Env } from '../../engine/types';
import { normalQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import {
  applyMissingCompletelyAtRandom, applyMissingNotAtRandom, inverseProbabilityWeightedMean, meanImputation, multipleImputation,
  naiveMeanInterval, regressionImputation, rubinPool, type MeanInterval, type RubinPooled,
} from '../../stats/missing';

export const DEFAULT_SEED_145 = 34;
export const STREAM_MI = 1, STREAM_SAND = 2, STREAM_WEEKS = 3, STREAM_TRAP1 = 4, STREAM_TRAP2 = 5, STREAM_TASK3 = 6;
/** Miejsca po przecinku średnich i przedziałów (ms) w całej lekcji. */
export const DIGITS = 2;
export const WEEKS = 100;
/** Zaokrąglenie „po ludzku” do d miejsc (bez błędu 0,07385 → 0,0738); pokazane składniki dają wtedy pokazany wynik. */
export const roundTo = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;

export const STEP_ORDER = ['start', 'srednia', 'model', 'wielokrotne', 'rubin', 'wagi', 'wrazliwosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── świat kroków ─────────────────────────────

export const N_WEAK = 300, N_STRONG = 700, MEAN_WEAK = 30, MEAN_STRONG = 15, SD_WEAK = 8, SD_STRONG = 4;
export const RATE_WEAK = 0.4, RATE_STRONG = 0.1;
export const M_STEPS = 20, M_EXAMPLE = 5, Z95 = normalQuantile(0.975);
export const EXAMPLE_ESTIMATES = [19.31, 19.62, 19.48, 19.7, 19.39] as const;
export const EXAMPLE_STANDARD_ERROR = 0.262;
export const DELTA_DEFAULT = 5;

/** Czasy grupy: średnia + symetryczne odchyłki z kwantyli dzwonu (rosnąco), zaokrąglone do 0,1 ms. */
function groupTimes(count: number, mean: number, sd: number): number[] {
  return Array.from({ length: count }, (_, j) => {
    const q = normalQuantile((j + 0.5) / count) * sd;
    return Math.round(mean * 10 + Math.sign(q) * Math.round(Math.abs(q) * 10)) / 10;
  });
}
/** Które pary (j, c − 1 − j) znikają: k par rozłożonych równo — symetryczne, więc średnia widocznych się nie zmienia. */
function missingPairs(count: number, missing: number): Set<number> {
  const pairs = Math.floor(count / 2), k = missing / 2, out = new Set<number>();
  for (let p = 0; p < pairs; p++) if (Math.floor(((p + 1) * k) / pairs) > Math.floor((p * k) / pairs)) out.add(p);
  return out;
}

export const VALUES: readonly number[] = [...groupTimes(N_WEAK, MEAN_WEAK, SD_WEAK), ...groupTimes(N_STRONG, MEAN_STRONG, SD_STRONG)];
/** 1 = słaby sprzęt, 0 = mocny. */
export const WEAK: readonly number[] = VALUES.map((_, i) => (i < N_WEAK ? 1 : 0));
export const N = VALUES.length;
export const OBSERVED: readonly number[] = (() => {
  const gone = [missingPairs(N_WEAK, N_WEAK * RATE_WEAK), missingPairs(N_STRONG, N_STRONG * RATE_STRONG)];
  return VALUES.map((_, i) => {
    const g = i < N_WEAK ? 0 : 1, c = g ? N_STRONG : N_WEAK, j = g ? i - N_WEAK : i;
    return gone[g].has(Math.min(j, c - 1 - j)) ? 0 : 1;
  });
})();
export const MISSING_ROWS: readonly number[] = OBSERVED.flatMap((o, i) => (o ? [] : [i]));
export const N_MISSING = MISSING_ROWS.length, N_VISIBLE = N - N_MISSING;
export const FRACTION_MISSING = N_MISSING / N;
const sumOf = (xs: ArrayLike<number>): number => { let s = 0; for (let i = 0; i < xs.length; i++) s += xs[i]; return s; };
export const TRUTH = sumOf(VALUES) / N;
/** Czasy z brakami (NaN) — wejście funkcji uzupełniania. */
export const TARGET = Float64Array.from(VALUES, (v, i) => (OBSERVED[i] ? v : NaN));

export interface Interval { est: number; lo: number; hi: number; sd: number }
const fromMeanInterval = (m: MeanInterval): Interval => ({ est: m.mean, lo: m.lower, hi: m.upper, sd: m.sd });

export const VISIBLE_WEAK = WEAK.reduce((a, w, i) => a + (w && OBSERVED[i] ? 1 : 0), 0), VISIBLE_STRONG = N_VISIBLE - VISIBLE_WEAK;
export const SUM_VISIBLE = sumOf(Float64Array.from(TARGET).filter(Number.isFinite));
export const SUM_VISIBLE_WEAK = VALUES.reduce((a, v, i) => a + (WEAK[i] && OBSERVED[i] ? v : 0), 0), SUM_VISIBLE_STRONG = SUM_VISIBLE - SUM_VISIBLE_WEAK;
/** Średnie widocznych grup = przewidywania modelu „średnia grupy sprzętu”. */
export const PREDICT_WEAK = SUM_VISIBLE_WEAK / VISIBLE_WEAK, PREDICT_STRONG = SUM_VISIBLE_STRONG / VISIBLE_STRONG;

export const CC: Interval = fromMeanInterval(naiveMeanInterval(TARGET));
const meanFilled = meanImputation(TARGET), modelFilled = regressionImputation(TARGET, [WEAK]);
export const MEAN_FILL = meanFilled.fillValue;
export const MEAN_IMP: Interval = fromMeanInterval(naiveMeanInterval(meanFilled.values));
export const MODEL_IMP: Interval = fromMeanInterval(naiveMeanInterval(modelFilled.values));
export const MEAN_FILLED: readonly number[] = Array.from(meanFilled.values);
export const MODEL_FILLED: readonly number[] = Array.from(modelFilled.values);
/** Dla uproszczenia szansa obserwacji = odsetek widocznych w grupie (to samo daje regresja logistyczna z jedną kolumną zero-jedynkową). */
export const CHANCE_WEAK = VISIBLE_WEAK / N_WEAK, CHANCE_STRONG = VISIBLE_STRONG / N_STRONG;
export const IPW = inverseProbabilityWeightedMean(TARGET, OBSERVED, WEAK.map((w) => (w ? CHANCE_WEAK : CHANCE_STRONG))).mean;
export const WEIGHT_WEAK = 1 / CHANCE_WEAK, WEIGHT_STRONG = 1 / CHANCE_STRONG;
/** Ile sesji „reprezentują” widoczne sesje grupy: widoczne / szansa. */
export const REPRESENT_WEAK = VISIBLE_WEAK / CHANCE_WEAK, REPRESENT_STRONG = VISIBLE_STRONG / CHANCE_STRONG;

// ───────────────────────────── wielokrotne uzupełnianie w krokach ─────────────────────────────

export interface MiDraw { estimates: number[]; variances: number[]; /** Wartości wstawione w pierwszej wersji (w kolejności MISSING_ROWS). */ imputed: number[] }
const miCache = new Map<number, MiDraw>();
export function drawMi(env: Env): MiDraw {
  const hit = miCache.get(env.seed);
  if (hit) return hit;
  const out = multipleImputation(TARGET, [WEAK], M_STEPS, env.rng(STREAM_MI));
  const draw: MiDraw = { estimates: Array.from(out.estimates), variances: Array.from(out.variances), imputed: MISSING_ROWS.map((i) => out.datasets[0][i]) };
  if (miCache.size >= 16) miCache.clear();
  miCache.set(env.seed, draw);
  return draw;
}
export const pooledOf = (d: MiDraw): RubinPooled => rubinPool(d.estimates, d.variances, { dfComplete: N - 1 });
export const intervalOfPooled = (p: RubinPooled, shift = 0): Interval => ({ est: p.estimate + shift, lo: p.lower + shift, hi: p.upper + shift, sd: NaN });

/** Odchylenie (przez liczbę sesji − 1) czasów klatki po uzupełnieniu pierwszej wersji. */
export function miFirstValues(d: MiDraw): number[] {
  const out = Array.from(TARGET);
  MISSING_ROWS.forEach((row, k) => (out[row] = d.imputed[k]));
  return out;
}
export function sdOf(xs: ArrayLike<number>): number {
  const n = xs.length, m = sumOf(xs) / n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  return Math.sqrt(ss / (n - 1));
}

// ───────────────────────────── przykład reguł łączenia (krok 5, stałe) ─────────────────────────────

export interface RubinExample {
  estimates: readonly number[]; mean: number; deviations: number[]; sumSquares: number;
  within: number; between: number; total: number; se: number; lo: number; hi: number;
}
export function rubinExample(estimates: readonly number[] = EXAMPLE_ESTIMATES, se: number = EXAMPLE_STANDARD_ERROR): RubinExample {
  const m = estimates.length, mean = sumOf(estimates) / m, deviations = estimates.map((e) => e - mean);
  const sumSquares = sumOf(deviations.map((d) => d * d)), within = se * se, between = sumSquares / (m - 1);
  const total = within + (1 + 1 / m) * between, root = Math.sqrt(total);
  return { estimates, mean, deviations, sumSquares, within, between, total, se: root, lo: mean - Z95 * root, hi: mean + Z95 * root };
}
export const EXAMPLE = rubinExample();

// ───────────────────────────── histogram ─────────────────────────────

export const BIN_MS = 1;
export const binOf = (ms: number, msMax: number): number => Math.min(Math.max(Math.floor(ms / BIN_MS), 0), msMax / BIN_MS - 1);
export function binCounts(values: ArrayLike<number>, rows: ArrayLike<number> | null, msMax: number, shift = 0, weights?: ArrayLike<number>): number[] {
  const out = new Array<number>(msMax / BIN_MS).fill(0);
  const n = rows ? rows.length : values.length;
  for (let k = 0; k < n; k++) {
    const i = rows ? rows[k] : k, v = values[i];
    if (Number.isFinite(v)) out[binOf(v + shift, msMax)] += weights ? weights[i] : 1;
  }
  return out;
}
export const MS_MAX = 60;

// ───────────────────────────── świat losowany (piaskownica, pułapki, zadanie 3) ─────────────────────────────

export type Mechanism = 'MCAR' | 'MAR' | 'MNAR';
export interface SimConfig { n: number; weakShare: number; diff: number; rateWeak: number; rateStrong: number; mechanism: Mechanism; m: number; mnarStrength?: number }
export const SIM_DEFAULT: SimConfig = { n: 1000, weakShare: 0.3, diff: MEAN_WEAK - MEAN_STRONG, rateWeak: RATE_WEAK, rateStrong: RATE_STRONG, mechanism: 'MAR', m: M_STEPS };
/** Siła zależności braków od samej wartości przy MNAR (zmiana ln szans braku na jedno odchylenie czasu klatki). */
export const MNAR_STRENGTH = 0.5;
/** Prawda świata losowanego: średnia mocnych + udział słabych × różnica sprzętu. */
export const simTruth = (c: SimConfig): number => MEAN_STRONG + c.weakShare * c.diff;
/** Odchylenie słabego sprzętu rośnie z różnicą (8 ms przy różnicy 15 ms), żeby czasy nie schodziły poniżej zera. */
export const sdWeakOf = (diff: number): number => SD_STRONG + (SD_WEAK - SD_STRONG) * (diff / (MEAN_WEAK - MEAN_STRONG));
/** Oczekiwany ogólny odsetek braków (dla MCAR i MNAR, które nie znają podziału na sprzęt). */
export const simRate = (c: SimConfig): number => c.weakShare * c.rateWeak + (1 - c.weakShare) * c.rateStrong;

export interface Week { weak: Float64Array; values: Float64Array; target: Float64Array; observed: Uint8Array }
export function drawWeek(c: SimConfig, r: Rng): Week {
  const weak = new Float64Array(c.n), values = new Float64Array(c.n);
  for (let i = 0; i < c.n; i++) weak[i] = r.float() < c.weakShare ? 1 : 0;
  const sdWeak = sdWeakOf(c.diff);
  for (let i = 0; i < c.n; i++) values[i] = Math.max(0.5, weak[i] ? r.normal(MEAN_STRONG + c.diff, sdWeak) : r.normal(MEAN_STRONG, SD_STRONG));
  let observed: Uint8Array;
  if (c.mechanism === 'MCAR') observed = applyMissingCompletelyAtRandom(values, simRate(c), r).observed;
  else if (c.mechanism === 'MNAR') observed = applyMissingNotAtRandom(values, simRate(c), c.mnarStrength ?? MNAR_STRENGTH, r).observed;
  else observed = Uint8Array.from(values, (_, i) => (r.float() < (weak[i] ? c.rateWeak : c.rateStrong) ? 0 : 1)); // jedna liczba losowa na wiersz
  return { weak, values, target: Float64Array.from(values, (v, i) => (observed[i] ? v : NaN)), observed };
}

export interface Analysis {
  cc: Interval; mean: Interval; model: Interval; mi: Interval; pooled: RubinPooled; ipw: number; missing: number;
  /** Pełne zbiory po uzupełnieniu (tylko do rysowania). */
  data: { mean: Float64Array; model: Float64Array; mi: Float64Array } | null;
}
export function analyse(w: Week, m: number, r: Rng, keep: boolean): Analysis {
  const n = w.target.length;
  let weakSeen = 0, weakAll = 0, seen = 0;
  for (let i = 0; i < n; i++) { weakAll += w.weak[i]; seen += w.observed[i]; weakSeen += w.weak[i] && w.observed[i] ? 1 : 0; }
  const chanceWeak = weakAll ? weakSeen / weakAll : 1, chanceStrong = n - weakAll ? (seen - weakSeen) / (n - weakAll) : 1;
  const cc = naiveMeanInterval(w.target);
  const meanData = meanImputation(w.target).values, modelData = regressionImputation(w.target, [w.weak]).values;
  const mi = multipleImputation(w.target, [w.weak], m, r);
  const miFirst = mi.datasets[0];
  const sdMi = keep ? sdOf(miFirst) : NaN;
  const ipw = inverseProbabilityWeightedMean(w.target, w.observed, w.weak.map((x) => (x ? chanceWeak : chanceStrong))).mean;
  return {
    cc: fromMeanInterval(cc), mean: fromMeanInterval(naiveMeanInterval(meanData)), model: fromMeanInterval(naiveMeanInterval(modelData)),
    mi: { est: mi.pooled.estimate, lo: mi.pooled.lower, hi: mi.pooled.upper, sd: sdMi }, pooled: mi.pooled, ipw, missing: n - seen,
    data: keep ? { mean: meanData, model: modelData, mi: miFirst } : null,
  };
}

export const METHODS = ['cc', 'mean', 'model', 'mi'] as const;
export type Method = (typeof METHODS)[number];
export interface WeekStats { cc: Interval; mean: Interval; model: Interval; mi: Interval; missingFraction: number }
export function simulateWeek(c: SimConfig, r: Rng): WeekStats {
  const a = analyse(drawWeek(c, r), c.m, r, false);
  return { cc: a.cc, mean: a.mean, model: a.model, mi: a.mi, missingFraction: a.missing / c.n };
}

export interface Coverage { weeks: number; hits: Record<Method | 'shifted', number>; width: Record<Method | 'shifted', number> }
const covers = (i: Interval, truth: number, shift = 0): boolean => i.lo + shift <= truth && truth <= i.hi + shift;
/** Pokrycie i średnia szerokość po wszystkich tygodniach; „shifted” = wielokrotne uzupełnianie z przesunięciem o delta × odsetek braków. */
export function coverageOf(weeks: readonly WeekStats[], truth: number, delta: number): Coverage {
  const hits = { cc: 0, mean: 0, model: 0, mi: 0, shifted: 0 }, width = { ...hits };
  for (const w of weeks) {
    for (const k of METHODS) { if (covers(w[k], truth)) hits[k]++; width[k] += w[k].hi - w[k].lo; }
    if (covers(w.mi, truth, delta * w.missingFraction)) hits.shifted++;
    width.shifted += w.mi.hi - w.mi.lo;
  }
  const k = Math.max(weeks.length, 1);
  for (const key of Object.keys(width) as Array<keyof typeof width>) width[key] /= k;
  return { weeks: weeks.length, hits, width };
}

/** 100 tygodni naraz (zadanie 3): pamięć podręczna po ustawieniach i ziarnie — suwak δ jej nie unieważnia. */
const weeksCache = new Map<string, WeekStats[]>();
export function weeksFor(c: SimConfig, env: Env, stream: number, count: number = WEEKS): WeekStats[] {
  const key = `${JSON.stringify(c)}|${env.seed}|${stream}|${count}`;
  const hit = weeksCache.get(key);
  if (hit) return hit;
  const r = env.rng(stream), out: WeekStats[] = [];
  for (let w = 0; w < count; w++) out.push(simulateWeek(c, r.fork()));
  if (weeksCache.size >= 8) weeksCache.clear();
  weeksCache.set(key, out);
  return out;
}
