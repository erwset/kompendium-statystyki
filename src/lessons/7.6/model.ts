/**
 * Lekcja 7.6 — czyste obliczenia, bez sceny i tekstów.
 *
 * Kroki są stałe: wynik 7.1 (−1,8 ms przy 40 + 40 sesjach) i błąd standardowy różnicy z prawdy świata
 * Areny (`beforeAfterTruth`), rachunek „z dzwonu” (przegląd części 7). Żywa jest tylko seria porównań
 * „bootstrap kontra tasowanie” (pułapka 2 i piaskownica) oraz sprawdzenie na świeżym losowaniu w kroku 7.
 */
import { mean } from '../../stats/describe';
import { normalQuantile, normalSf } from '../../stats/dist';
import { twoSampleBootstrap } from '../../stats/htest';
import { permutationTest } from '../../stats/permutation';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter, groupFrameMs } from '../../world';

export const STEP_ORDER = ['dwa-razy', 'dowolne-h', 'krzywa', 'granica', 'poziomy', 'wiecej', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const STREAM_CHECK = 1;
export const STREAM_SIM = 2;
export const DEFAULT_SEED_76 = 7;

const r2 = (x: number): number => Math.round(x * 100) / 100;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

export const PER_GROUP = DEFAULT_BEFORE_AFTER.sessionsPerGroup;
export const BUILDS = DEFAULT_BEFORE_AFTER.builds;
/** Wynik z raportu (7.1): zmiana czasu klatki w Arenie, po − przed (ms). */
export const DIFF = -1.8;
const TRUTH = beforeAfterTruth();
/** Odchylenie czasu klatki sesji w świecie Areny (pokazywane z dwoma miejscami). */
export const SD_SESSION = r2(TRUTH.sdBefore);
/** Błąd standardowy różnicy przy 40 + 40 sesjach, z pokazanego odchylenia: 3,88 × √(2 / 40) = 0,868 (jak w 7.2–7.4). */
export const SE = r3(SD_SESSION * Math.sqrt(2 / PER_GROUP));
/** Błąd standardowy jednej średniej: odchylenie / √(liczba sesji) (pułapka 1). */
export const SE_ONE = r3(SD_SESSION / Math.sqrt(PER_GROUP));
/** Próg ważności z 7.5 (ms). */
export const MATERIAL = 0.5;
export const ALPHA = 0.05;
export const LEVELS: readonly number[] = [0.9, 0.95, 0.99];
export const H_MIN = -5;
export const H_MAX = 1.5;
export const H_STEP = 0.1;
export const CURVE_N = 300;

// ───────────────────────────── dzwon: test i przedział ─────────────────────────────

/** Mnożnik przedziału dla poziomu ufności (trzy miejsca: 1,645 · 1,96 · 2,576). */
export const zOf = (level: number): number => r3(normalQuantile(1 - (1 - level) / 2));
/** Mnożnik dokładny (piaskownica). */
export const zExact = (level: number): number => normalQuantile(1 - (1 - level) / 2);
/** Połowa szerokości przedziału z pokazanych liczb: mnożnik × błąd standardowy, dwa miejsca. */
export const halfWidth = (level: number, se: number = SE): number => r2(zOf(level) * se);
/** Przedział z pokazanych liczb: różnica ∓ połowa szerokości. */
export function interval(level: number, d: number = DIFF, se: number = SE): { lo: number; hi: number } {
  const hw = halfWidth(level, se);
  return { lo: r2(d - hw), hi: r2(d + hw) };
}
/** Miara testowa dla sprawdzanej wartości h: (różnica − h) / błąd standardowy różnicy. */
export const zStat = (d: number, se: number, h = 0): number => (d - h) / se;
/** Wartość p dwustronna z dzwonu: 2 × szansa dzwonu dalej niż |miara| od środka. */
export const pOf = (h: number, d: number = DIFF, se: number = SE): number => 2 * normalSf(Math.abs(d - h) / se);
/** Krzywa wartości p: `CURVE_N` punktów od H_MIN do H_MAX. */
export function curve(d: number = DIFF, se: number = SE, n: number = CURVE_N): Array<[number, number]> {
  return Array.from({ length: n }, (_, i) => {
    const h = H_MIN + ((H_MAX - H_MIN) * i) / (n - 1);
    return [h, pOf(h, d, se)];
  });
}

/** Krok 4: inny build, przedział −3,4 … 0,0 — środek i błąd standardowy odczytane z przedziału. */
export const OTHER = { lo: -3.4, hi: 0 } as const;
export const OTHER_DIFF = (OTHER.lo + OTHER.hi) / 2;
export const OTHER_SE = (OTHER.hi - OTHER.lo) / 2 / zOf(0.95);

/** Pułapka 1: średnie grup osobno (ms) i ich przedziały 95%. */
export const BEFORE_MEAN = 20.9;
export const GROUP_HW = r2(zOf(0.95) * SE_ONE);
export function groupIntervals(diff: number): { before: [number, number]; after: [number, number]; overlap: boolean; significant: boolean } {
  const after = r2(BEFORE_MEAN + diff);
  const before: [number, number] = [r2(BEFORE_MEAN - GROUP_HW), r2(BEFORE_MEAN + GROUP_HW)];
  const aft: [number, number] = [r2(after - GROUP_HW), r2(after + GROUP_HW)];
  const ci = interval(0.95, diff);
  return { before, after: aft, overlap: Math.round(aft[1] * 100) > Math.round(before[0] * 100), significant: ci.hi < 0 || ci.lo > 0 };
}

// ───────────────────────────── krok 7: świeże losowanie ─────────────────────────────

export interface Check {
  diff: number;
  se: number;
}
/** Nowe porównanie 40 + 40 sesji ze świata Areny; błąd standardowy z danych (odchylenia przez (liczba sesji − 1)). */
export function drawCheck(rng: Rng): Check {
  const data = generateBeforeAfter({}, rng);
  const a = groupFrameMs(data, 0);
  const b = groupFrameMs(data, 1);
  const va = sampleVar(a);
  const vb = sampleVar(b);
  return { diff: r2(mean(b) - mean(a)), se: r3(Math.sqrt(va / a.length + vb / b.length)) };
}
function sampleVar(xs: ArrayLike<number>): number {
  const m = mean(xs);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i] - m) ** 2;
  return s / (xs.length - 1);
}

// ───────────────────────────── pułapka 2: bootstrap kontra tasowanie ─────────────────────────────

export const SIM_TOTAL = 1500;
export const SIM_EFFECT = -1.6;
export const SIM_SHUFFLES = 500;
export const SIM_BOOT = 1000;
export const SIM_WINDOW: readonly [number, number] = [0.02, 0.1];
/** Porcja między klatkami: 2 porównania (ok. 35 ms), żeby interfejs nie zamarzał. */
export const SIM_CHUNK = 2;

export interface Pair {
  diff: number;
  p: number;
  lo: number;
  hi: number;
}
export interface SimState {
  done: number;
  /** Porównania z ujemną różnicą i p ≤ 0,20 (do wykresu). */
  dots: Pair[];
  inWindow: number;
  conflictsIn: number;
  outside: number;
  conflictsOut: number;
  examples: Pair[];
}
export const emptySim = (): SimState => ({ done: 0, dots: [], inWindow: 0, conflictsIn: 0, outside: 0, conflictsOut: 0, examples: [] });
export const isConflict = (q: Pair): boolean => q.p < ALPHA !== (q.lo > 0 || q.hi < 0);
export const inWindow = (p: number): boolean => p >= SIM_WINDOW[0] && p <= SIM_WINDOW[1];
export const P_PLOT_MAX = 0.2;

/** Seria porównań: dane ze świata z efektem −1,6 ms, test permutacyjny i 95% przedział percentylowy z bootstrapu. */
export function* simulate(rng: Rng, total: number = SIM_TOTAL): Generator<SimState, SimState, void> {
  let s = emptySim();
  const dots: Pair[] = [];
  const examples: Pair[] = [];
  for (let k = 0; k < total; k++) {
    const data = generateBeforeAfter({ buildEffectMs: SIM_EFFECT }, rng.fork());
    const a = groupFrameMs(data, 0);
    const b = groupFrameMs(data, 1);
    const perm = permutationTest(a, b, { rng, resamples: SIM_SHUFFLES });
    const boot = twoSampleBootstrap(a, b, mean, { rng, resamples: SIM_BOOT });
    const q: Pair = { diff: perm.observed, p: perm.pValue, lo: boot.lower, hi: boot.upper };
    const c = isConflict(q);
    if (q.diff < 0 && q.p <= P_PLOT_MAX) dots.push(q);
    if (inWindow(q.p)) s = { ...s, inWindow: s.inWindow + 1, conflictsIn: s.conflictsIn + (c ? 1 : 0) };
    else s = { ...s, outside: s.outside + 1, conflictsOut: s.conflictsOut + (c ? 1 : 0) };
    if (c && examples.length < 2) examples.push(q);
    if ((k + 1) % SIM_CHUNK === 0 || k + 1 === total) {
      s = { ...s, done: k + 1, dots: dots.slice(), examples: examples.slice() };
      if (k + 1 < total) yield s;
    }
  }
  return s;
}
