/**
 * Lekcja 8.B2 „Test bootstrapowy (dwie grupy)” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: te same 80 sesji co w 7.1 (generateBeforeAfter, ustawienia domyślne, strumień 1, ziarno 7.1),
 * bootstrap dwóch prób liczony raz na dane (osobny strumień). Bootstrap z przesunięciem dla median liczy szablon
 * karty w kroku symulacji (strumień SIM_STREAM) — piaskownica używa tego samego strumienia i tego samego losowania.
 */
import { SIM_STREAM, permutationDraw } from '../../engine/testCard';
import type { Env } from '../../engine/types';
import { medianSorted, percentileSorted } from '../../stats/describe';
import { makeResult, step, type TestResult } from '../../stats/htest';
import { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, generateBeforeAfter, groupFrameMs, groupSamples, type BeforeAfterConfig } from '../../world';

export const N = DEFAULT_BEFORE_AFTER.sessionsPerGroup;
/** Prawdziwy efekt buildu: przesuwa KAŻDĄ sesję o tyle samo, więc prawdziwa różnica median = różnica średnich = efekt. */
export const TRUE_EFFECT = DEFAULT_BEFORE_AFTER.buildEffectMs;
export const BUILDS = DEFAULT_BEFORE_AFTER.builds;
export const SESSION_SD = DEFAULT_BEFORE_AFTER.sessionSdMs;
export const RESAMPLES = 10_000;
export const LEVEL = 0.95;
export const ALPHA = 1 - LEVEL;
export const P_LOW = (ALPHA / 2) * 100;
export const P_HIGH = (1 - ALPHA / 2) * 100;
export const DEFAULT_SEED_7_1 = 2148;
export const STREAM_DATA = 1;
export const STREAM_BOOT = 3;
export const STREAM_SHIFT = 4;
export const STREAM_PERM = 5;
export const STREAM_WORLDS = 9;
export const STREAM_FRAMES = 21;
export const STREAM_SMALL = 31;
export const DIFF_DOMAIN: [number, number] = [-6, 3];

/** Kotwice offline (numpy, 2 000 światów po 40 + 40 sesji, 2 000 losowań na świat, prawdziwa różnica −1,8 ms). */
export const TYPICAL = { worlds: 2000, widthMedian: 4.6, widthMean: 3.3, coverMedian: 0.96, coverMean: 0.94, powerMedian: 0.33, powerMean: 0.54 };

/** Zadanie stałe 3 / pułapka 3: małe grupy. */
export const SMALL_N_VALUES = [5, 10, 20, 40];
/** Światy dla kolejnych liczebności z SMALL_N_VALUES. */
export const SMALL_WORLDS = [4000, 5000, 1500, 750];
export const SMALL_RESAMPLES = 200;
export const SMALL_PATTERNS = 25;
export const SMALL_THRESHOLD = 0.9;
/** Akcje „600 światów”. */
export const ACTION_WORLDS = 600;
/** Pułapka 2: próbki (klatki) na sesję. */
export const FRAMES_PER_SESSION = 50;

export const r2 = (x: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 100 * (1 + Number.EPSILON))) / 100;

// ───────────────────────────── miary ─────────────────────────────

export type Measure = 'median' | 'mean' | 'p90' | 'trim';
export const P90 = 90;
export const TRIM = 0.1;

/** Miara na tablicy roboczej (może ją posortować). */
export function measureInPlace(m: Measure, xs: Float64Array): number {
  if (m === 'mean') {
    let s = 0;
    for (let i = 0; i < xs.length; i++) s += xs[i];
    return s / xs.length;
  }
  xs.sort();
  if (m === 'median') return medianSorted(xs);
  if (m === 'p90') return percentileSorted(xs, P90);
  const cut = Math.floor(TRIM * xs.length);
  let s = 0;
  for (let i = cut; i < xs.length - cut; i++) s += xs[i];
  return s / (xs.length - 2 * cut);
}

export const measureOf = (m: Measure, xs: ArrayLike<number>): number => measureInPlace(m, Float64Array.from(xs));

/** Przedział percentylowy (interpolacja liniowa jak numpy) z rozkładu losowań. */
export function percentileInterval(dist: ArrayLike<number>, level = LEVEL): { lower: number; upper: number } {
  const s = Float64Array.from(dist).sort();
  return { lower: percentileSorted(s, ((1 - level) / 2) * 100), upper: percentileSorted(s, ((1 + level) / 2) * 100) };
}

export function sdOf(xs: ArrayLike<number>): number {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return Math.sqrt(ss / (xs.length - 1));
}

// ───────────────────────────── bootstrap ─────────────────────────────

/**
 * Bootstrap dwóch prób: w każdym losowaniu najpierw |a| razy ze zwracaniem z a, potem |b| razy z b
 * (kolejność losowań jak bootstrapDiffDraw szablonu), wynik = miara(b*) − miara(a*).
 * `pooled` — błędny wariant z pułapki 1: obie próby losowane z połączonej puli.
 */
export function bootDiffs(a: ArrayLike<number>, b: ArrayLike<number>, m: Measure, resamples: number, rng: Rng, pooled = false): Float64Array {
  const pool = pooled ? Float64Array.from([...Array.from(a), ...Array.from(b)]) : null;
  const srcA = pool ?? a;
  const srcB = pool ?? b;
  const sa = new Float64Array(a.length);
  const sb = new Float64Array(b.length);
  const out = new Float64Array(resamples);
  for (let r = 0; r < resamples; r++) {
    for (let i = 0; i < sa.length; i++) sa[i] = srcA[rng.int(0, srcA.length - 1)];
    for (let i = 0; i < sb.length; i++) sb[i] = srcB[rng.int(0, srcB.length - 1)];
    out[r] = measureInPlace(m, sb) - measureInPlace(m, sa);
  }
  return out;
}

/** Grupy przesunięte do wspólnej wartości miary: grupa − jej miara + miara wszystkich sesji razem. */
export function shiftGroups(a: ArrayLike<number>, b: ArrayLike<number>, m: Measure): { a: number[]; b: number[]; common: number } {
  const common = measureOf(m, [...Array.from(a), ...Array.from(b)]);
  const ma = measureOf(m, a);
  const mb = measureOf(m, b);
  return { a: Array.from(a, (x) => x - ma + common), b: Array.from(b, (x) => x - mb + common), common };
}

const isExtremeAbs = (d: number, obs: number): boolean => Math.abs(d) >= Math.abs(obs) - 1e-9 * Math.max(1, Math.abs(obs));

/** Wartość p z bootstrapu z przesunięciem: (losowania z |różnicą| ≥ |różnica z danych| + 1) / (losowania + 1). */
export function shiftedP(a: ArrayLike<number>, b: ArrayLike<number>, m: Measure, resamples: number, rng: Rng): { p: number; extreme: number } {
  const obs = measureOf(m, b) - measureOf(m, a);
  const s = shiftGroups(a, b, m);
  const d = bootDiffs(s.a, s.b, m, resamples, rng);
  let extreme = 0;
  for (let i = 0; i < d.length; i++) if (isExtremeAbs(d[i], obs)) extreme++;
  return { p: (extreme + 1) / (resamples + 1), extreme };
}

/** Wartość p z tasowania etykiet (dla porównania, 7.1). */
export function permutationP(a: ArrayLike<number>, b: ArrayLike<number>, m: Measure, resamples: number, rng: Rng): number {
  const obs = measureOf(m, b) - measureOf(m, a);
  const draw = permutationDraw(a, b, (x, y) => measureInPlace(m, y) - measureInPlace(m, x));
  let extreme = 0;
  for (let i = 0; i < resamples; i++) if (isExtremeAbs(draw(rng), obs)) extreme++;
  return (extreme + 1) / (resamples + 1);
}

// ───────────────────────────── dane kroków ─────────────────────────────

export interface Data {
  before: number[];
  after: number[];
  /** Różnice median i średnich z tych samych 10 000 losowań bootstrapu dwóch prób (po − przed). */
  bootMedian: Float64Array;
  bootMean: Float64Array;
  /** Pozycje (od 0) wylosowane w PIERWSZYM losowaniu — do animacji kroku 2. */
  firstBefore: number[];
  firstAfter: number[];
  /** Średnie: bootstrap z przesunięciem i tasowanie etykiet (po 10 000 losowań). */
  pShiftMean: number;
  pPermMean: number;
}

const DATA_CACHE = new Map<number, Data>();

export function lessonData(env: Env): Data {
  const hit = DATA_CACHE.get(env.seed);
  if (hit) return hit;
  const raw = generateBeforeAfter({}, env.rng(STREAM_DATA));
  const before = Array.from(groupFrameMs(raw, 0));
  const after = Array.from(groupFrameMs(raw, 1));
  const rng = env.rng(STREAM_BOOT);
  const sa = new Float64Array(before.length);
  const sb = new Float64Array(after.length);
  const bootMedian = new Float64Array(RESAMPLES);
  const bootMean = new Float64Array(RESAMPLES);
  const firstBefore: number[] = [];
  const firstAfter: number[] = [];
  for (let r = 0; r < RESAMPLES; r++) {
    for (let i = 0; i < sa.length; i++) {
      const k = rng.int(0, before.length - 1);
      if (r === 0) firstBefore.push(k);
      sa[i] = before[k];
    }
    for (let i = 0; i < sb.length; i++) {
      const k = rng.int(0, after.length - 1);
      if (r === 0) firstAfter.push(k);
      sb[i] = after[k];
    }
    bootMean[r] = measureInPlace('mean', sb) - measureInPlace('mean', sa);
    bootMedian[r] = measureInPlace('median', sb) - measureInPlace('median', sa);
  }
  const data: Data = {
    before,
    after,
    bootMedian,
    bootMean,
    firstBefore,
    firstAfter,
    pShiftMean: shiftedP(before, after, 'mean', RESAMPLES, env.rng(STREAM_SHIFT)).p,
    pPermMean: permutationP(before, after, 'mean', RESAMPLES, env.rng(STREAM_PERM)),
  };
  if (DATA_CACHE.size > 40) DATA_CACHE.clear();
  DATA_CACHE.set(env.seed, data);
  return data;
}

/** Wynik karty: różnica median z przedziałem percentylowym; wartość p daje dopiero symulacja (bootstrap z przesunięciem). */
export function bootTest(d: Data): TestResult {
  const mB = measureOf('median', d.before);
  const mA = measureOf('median', d.after);
  const iv = percentileInterval(d.bootMedian);
  const meanB = measureOf('mean', d.before);
  const meanA = measureOf('mean', d.after);
  const ivm = percentileInterval(d.bootMean);
  return makeResult({
    test: 'bootstrap-2samp',
    name: 'bootstrap dwóch prób',
    statistic: mA - mB,
    statisticName: 'różnica median',
    pValue: NaN,
    estimate: mA - mB,
    ci: { lower: iv.lower, upper: iv.upper, level: LEVEL },
    method: 'bootstrap',
    steps: [
      step('medianBefore', 'mediana przed', mB),
      step('medianAfter', 'mediana po', mA),
      step('difference', 'różnica median', mA - mB, 'mediana po − mediana przed'),
      step('standardError', 'odchylenie różnic median z losowań', sdOf(d.bootMedian)),
      step('lower', 'dolny koniec', iv.lower, `${P_LOW}. percentyl różnic`),
      step('upper', 'górny koniec', iv.upper, `${P_HIGH}. percentyl różnic`),
      step('meanBefore', 'średnia przed', meanB),
      step('meanAfter', 'średnia po', meanA),
      step('meanLower', 'dolny koniec (średnie)', ivm.lower),
      step('meanUpper', 'górny koniec (średnie)', ivm.upper),
      step('meanSe', 'odchylenie różnic średnich z losowań', sdOf(d.bootMean)),
    ],
  });
}

// ───────────────────────────── światy (piaskownica, pułapki) ─────────────────────────────

export interface WorldCfg {
  n: number;
  effect: number;
  shape: 'bell' | 'longTail';
  /** Stosunek szumu sesji po / przed. */
  ratio: number;
  measure: Measure;
  /** Próbki (klatki) na sesję; 0 = sesja ma tylko swój średni czas klatki. */
  samples: number;
  /** Losuj klatki zamiast sesji (pseudoreplikacja). */
  frames: boolean;
  /** Losuj obie grupy z połączonej puli (pułapka 1). */
  pooled: boolean;
}

export const BASE_CFG: WorldCfg = { n: N, effect: TRUE_EFFECT, shape: 'bell', ratio: 1, measure: 'median', samples: 0, frames: false, pooled: false };

const samplesOf = (c: WorldCfg): number => (c.frames ? Math.max(1, c.samples) : c.samples);

/** Jeden świat: wartości do losowania w każdej grupie (średnie sesji albo — w trybie klatek — wszystkie próbki). */
export function drawWorld(c: WorldCfg, rng: Rng): { before: Float64Array; after: Float64Array } {
  const cfg: Partial<BeforeAfterConfig> = { sessionsPerGroup: c.n, buildEffectMs: c.effect, shape: c.shape, samplesPerSession: samplesOf(c) };
  const w1 = generateBeforeAfter(cfg, rng);
  const w2 = c.ratio === 1 ? w1 : generateBeforeAfter({ ...cfg, sessionSdMs: SESSION_SD * c.ratio }, rng);
  const pick = (w: typeof w1, g: 0 | 1): Float64Array => Float64Array.from(c.frames ? groupSamples(w, g) : groupFrameMs(w, g));
  return { before: pick(w1, 0), after: pick(w2, 1) };
}

const TRUTH_CACHE = new Map<string, number>();
const TRUTH_POOL = 200_000;

/** Prawdziwa różnica miary (populacja z dużego losowania o stałym ziarnie; zapamiętana dla ustawień). */
export function truthOf(c: WorldCfg): number {
  if (c.measure === 'mean' || c.measure === 'median') {
    if (c.ratio === 1 && c.shape === 'bell') return c.effect; // czyste przesunięcie każdej sesji
  }
  const m = samplesOf(c);
  const key = `${c.measure}|${c.effect}|${c.shape}|${c.ratio}|${m}|${c.frames}`;
  const hit = TRUTH_CACHE.get(key);
  if (hit !== undefined) return hit;
  const per = Math.ceil(TRUTH_POOL / Math.max(1, c.frames ? m : 1));
  const w = drawWorld({ ...c, n: per }, new Rng(8_200_002));
  const t = measureInPlace(c.measure, w.after) - measureInPlace(c.measure, w.before);
  TRUTH_CACHE.set(key, t);
  return t;
}

/** Liczba losowań przycięta tak, żeby rachunek miał najwyżej `budget` losowań pojedynczych wartości. */
export const cappedResamples = (wanted: number, size: number, budget: number, min = 25): number => Math.max(min, Math.min(wanted, Math.floor(budget / Math.max(1, size))));

export interface WorldTally {
  done: number;
  covered: number;
  zeroOut: number;
}

/** Jeden świat akcji „600 światów”: czy przedział łapie prawdę i czy wyklucza zero. */
export function worldOutcome(c: WorldCfg, rng: Rng, truth: number): { covered: boolean; zeroOut: boolean } {
  const w = drawWorld(c, rng);
  const r = cappedResamples(400, w.before.length + w.after.length, 100_000);
  const iv = percentileInterval(bootDiffs(w.before, w.after, c.measure, r, rng, c.pooled));
  return { covered: iv.lower <= truth && truth <= iv.upper, zeroOut: iv.upper < 0 || iv.lower > 0 };
}

/** Akcja „600 światów” jako generator stanów pośrednich (co 5 światów). */
export function* worldsRun<D extends { tally: WorldTally | null }>(state: D, c: WorldCfg, rng: Rng): Generator<D, D, void> {
  const truth = truthOf(c);
  const tally: WorldTally = { done: 0, covered: 0, zeroOut: 0 };
  for (let w = 0; w < ACTION_WORLDS; w++) {
    const o = worldOutcome(c, rng, truth);
    tally.done++;
    if (o.covered) tally.covered++;
    if (o.zeroOut) tally.zeroOut++;
    if (tally.done % 5 === 0 && tally.done < ACTION_WORLDS) yield { ...state, tally: { ...tally } };
  }
  return { ...state, tally: { ...tally } };
}

/**
 * Zadanie stałe 3: pokrycie przedziału percentylowego dla różnicy średnich przy n sesji na grupę (SMALL_N_VALUES).
 * Wspólne liczby losowe: światy n = 5 i 10 to pierwsze sesje tych samych światów po 10 + 10 sesji, n = 20 i 40 — po 40 + 40;
 * te same wzorce losowań bootstrapu (SMALL_PATTERNS wzorców po SMALL_RESAMPLES losowań, świat w używa wzorca w mod SMALL_PATTERNS).
 * Liczba światów maleje z n (SMALL_WORLDS), bo próg leży między 5 a 10 sesjami — tam potrzeba najwięcej światów.
 */
export function smallSampleCoverage(rng: Rng): number[] {
  // jedna pula sesji; świat w przy n ≤ 10 to blok 10 kolejnych sesji, przy n > 10 — blok 40
  const need = Math.max(...SMALL_N_VALUES.map((n, k) => (n <= 10 ? 10 : 40) * SMALL_WORLDS[k]));
  const raw = generateBeforeAfter({ sessionsPerGroup: need }, rng);
  const before = groupFrameMs(raw, 0);
  const after = groupFrameMs(raw, 1);
  const R = SMALL_RESAMPLES;
  const diffs = new Float64Array(R);
  return SMALL_N_VALUES.map((n, k) => {
    const stride = n <= 10 ? 10 : 40;
    const pa: Uint8Array[] = [];
    const pb: Uint8Array[] = [];
    for (let p = 0; p < SMALL_PATTERNS; p++) {
      const ia = new Uint8Array(R * n);
      const ib = new Uint8Array(R * n);
      for (let i = 0; i < R * n; i++) ia[i] = rng.int(0, n - 1);
      for (let i = 0; i < R * n; i++) ib[i] = rng.int(0, n - 1);
      pa.push(ia);
      pb.push(ib);
    }
    const worlds = SMALL_WORLDS[k];
    let covered = 0;
    for (let w = 0; w < worlds; w++) {
      const off = w * stride;
      const ia = pa[w % SMALL_PATTERNS];
      const ib = pb[w % SMALL_PATTERNS];
      for (let r = 0; r < R; r++) {
        let sa = 0;
        let sb = 0;
        const base = r * n;
        for (let i = 0; i < n; i++) {
          sa += before[off + ia[base + i]];
          sb += after[off + ib[base + i]];
        }
        diffs[r] = (sb - sa) / n;
      }
      if (inPercentileInterval(diffs, TRUE_EFFECT)) covered++;
    }
    return covered / worlds;
  });
}

/**
 * Czy wartość t leży w przedziale percentylowym (interpolacja liniowa jak percentileSorted) — bez sortowania:
 * wystarczy wiedzieć, ile losowań jest ≤ t, oraz największe z nich i najmniejsze powyżej t.
 */
export function inPercentileInterval(d: ArrayLike<number>, t: number, level = LEVEL): boolean {
  let below = 0;
  let maxBelow = -Infinity;
  let minAbove = Infinity;
  for (let i = 0; i < d.length; i++) {
    const v = d[i];
    if (v <= t) {
      below++;
      if (v > maxBelow) maxBelow = v;
    } else if (v < minAbove) minAbove = v;
  }
  // wartość percentyla na pozycji pos (od 0): ≤ t ⇔ ...
  const atMost = (pos: number): boolean => {
    const lo = Math.floor(pos);
    const f = pos - lo;
    if (lo + 1 < below) return true; // oba sąsiednie miejsca ≤ t
    if (lo >= below) return false; // lewe miejsce już > t
    return f === 0 || maxBelow + f * (minAbove - maxBelow) <= t; // lewe ≤ t < prawe
  };
  const n = d.length;
  const lowOk = atMost(((n - 1) * (1 - level)) / 2);
  const hiPos = ((n - 1) * (1 + level)) / 2;
  const hiLo = Math.floor(hiPos);
  const f = hiPos - hiLo;
  // górny koniec ≥ t ⇔ nie (górny < t)
  let highOk: boolean;
  if (hiLo >= below) highOk = true;
  else if (hiLo + 1 < below) highOk = false; // oba sąsiednie miejsca ≤ t (remis z t przy wartościach ciągłych nie zdarza się)
  else highOk = maxBelow + f * (minAbove - maxBelow) >= t;
  return lowOk && highOk;
}

/** Ten sam przedział co w krokach, ale z liczby losowań piaskownicy (strumień kroków — przy 10 000 identyczny). */
export const STREAMS = { boot: STREAM_BOOT, shift: SIM_STREAM, perm: STREAM_PERM };
