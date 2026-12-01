/**
 * Lekcja 7.4 — czyste obliczenia, bez sceny i tekstów.
 *
 * Dane: świat Areny z 7.1 (`generateBeforeAfter`), test permutacyjny z `src/stats/permutation.ts`.
 * Granice odrzucenia i moc liczymy „z dzwonu” (różnica / błąd standardowy różnicy) z prawdy świata
 * (`beforeAfterTruth`), tak jak 7.3. Serie 1 000 eksperymentów też z dzwonu: tasowanie w każdym
 * z tysiąca światów byłoby za drogie (przegląd części 7, „Test w lekcjach”).
 */
import type { Env } from '../../engine/types';
import { mean } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { standardErrorDiffMeans } from '../../stats/estimate';
import { countExtreme, permutationTest, pValueFromCount } from '../../stats/permutation';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter } from '../../world';

export const PER_GROUP = DEFAULT_BEFORE_AFTER.sessionsPerGroup;
export const BUILDS = DEFAULT_BEFORE_AFTER.builds;
/** Build tej lekcji: poprawka po 1.5 (specyfikacja: „1.5b”); inne dane niż wynik −1,8 ms z lekcji 7.1. */
export const BUILD_74 = `${BUILDS[1]}b`;
/** Prawdziwy efekt buildu w świecie (ms, ujemny = szybciej); krok 5 bierze jego wartość bezwzględną. */
export const WORLD_EFFECT = DEFAULT_BEFORE_AFTER.buildEffectMs;
export const POWER_EFFECT = Math.abs(WORLD_EFFECT);
/** Pułapka 2: pogorszenie o tyle ms. */
export const TRAP_EFFECT = 2.5;
/** Wynik z pytania planu (ms) — kotwica z dzwonu w pułapkach i ściądze; kroki liczą wynik z danych. */
export const PLAN_DIFF = -1.5;
export const RESAMPLES = 10_000;
export const EXPERIMENTS = 1000;
export const ALPHA = 0.05;
export const ALPHAS: readonly number[] = [0.01, 0.05, 0.1];
export const DEFAULT_SEED_74 = 209;

export const STREAM_DATA = 1;
export const STREAM_SHUFFLE = 2;
export const STREAM_SIM = 3;
export const STREAM_TASK = 4;

export const STEP_ORDER = ['pytania', 'dwustronnie', 'jednostronnie', 'odwrotnie', 'cena', 'po-danych', 'regula', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Wariant testu: „inaczej” (dwustronny), „szybciej” (lewy ogon), „wolniej” (prawy ogon). */
export type Variant = 'two' | 'less' | 'greater';
export const VARIANTS: readonly Variant[] = ['two', 'less', 'greater'];
export const isVariant = (v: unknown): v is Variant => v === 'two' || v === 'less' || v === 'greater';
const ALT = { two: 'two-sided', less: 'less', greater: 'greater' } as const;

// ───────────────────────────── dzwon: granice i moc ─────────────────────────────

const r3 = (x: number): number => Math.round(x * 1000) / 1000;
/** Błąd standardowy różnicy średnich w świecie Areny przy n sesjach na grupę (prawda, bez losowania). */
export const seTruth = (n: number): number => beforeAfterTruth({ sessionsPerGroup: n }).seDiff;
/** Rozrzut średnich czasów klatki sesji w świecie (prawda). */
export const SD_TRUTH = beforeAfterTruth().sdBefore;
/** Rozrzut sesji tak, jak go pokazujemy (3,88 ms): pokazany błąd standardowy liczymy z tej liczby (0,868 jak w 7.2 i 7.3). */
export const SD_SHOWN = Math.round(SD_TRUTH * 100) / 100;
/** Pokazywany błąd standardowy (trzy miejsca, żeby iloczyny wyszły jak na ekranie). */
export const seShown = (n: number): number => r3(SD_SHOWN * Math.sqrt(2 / n));
/** Mnożnik granicy: dwustronnie kwantyl 1 − poziom / 2, jednostronnie 1 − poziom (pokazywany, trzy miejsca). */
export const zShown = (alpha: number, twoSided: boolean): number => r3(normalQuantile(1 - (twoSided ? alpha / 2 : alpha)));
/** Odległość granicy odrzucenia od zera (ms), policzona z pokazanych liczb. */
export const boundary = (alpha: number, twoSided: boolean, n: number = PER_GROUP): number => zShown(alpha, twoSided) * seShown(n);

/** Granice obszaru odrzucenia wariantu: lewa (ujemna) i prawa (dodatnia); null = ten ogon nie alarmuje. */
export function bands(variant: Variant, alpha: number, n: number = PER_GROUP): { left: number | null; right: number | null } {
  const b = boundary(alpha, variant === 'two', n);
  return { left: variant === 'greater' ? null : -b, right: variant === 'less' ? null : b };
}

/** Moc z dzwonu: szansa, że różnica (dzwon wokół `effect`, szerokość `se`) wpadnie w obszar odrzucenia. */
export function power(effect: number, se: number, alpha: number, variant: Variant): number {
  const shift = effect / se;
  if (variant === 'two') {
    const z = normalQuantile(1 - alpha / 2);
    return normalCdf(-z - shift) + normalCdf(shift - z);
  }
  const z = normalQuantile(1 - alpha);
  return variant === 'less' ? normalCdf(-z - shift) : normalCdf(shift - z);
}

/** Moc rozbita na dwa pasy (lewy, prawy) — do wzoru w kroku 5. */
export function powerParts(effect: number, se: number, alpha: number, variant: Variant): [number, number] {
  const shift = effect / se;
  const z = normalQuantile(1 - (variant === 'two' ? alpha / 2 : alpha));
  return [variant === 'greater' ? 0 : normalCdf(-z - shift), variant === 'less' ? 0 : normalCdf(shift - z)];
}

// ───────────────────────────── dane i tasowania ─────────────────────────────

export interface Data {
  /** Średnie czasy klatki sesji: „przed” na pozycjach 0…perGroup−1, „po” dalej. */
  values: Float64Array;
  perGroup: number;
}

export function drawData(env: Env, n: number = PER_GROUP, effect: number = WORLD_EFFECT): Data {
  const d = generateBeforeAfter({ sessionsPerGroup: n, buildEffectMs: effect }, env.rng(STREAM_DATA));
  return { values: d.frameMs, perGroup: d.perGroup };
}

export const beforeOf = (d: Data): Float64Array => d.values.subarray(0, d.perGroup);
export const afterOf = (d: Data): Float64Array => d.values.subarray(d.perGroup);
const r2 = (x: number): number => Math.round(x * 100) / 100;
/** Średnie i różnica tak, jak je pokazujemy (dwa miejsca; różnica z pokazanych średnich). */
export function shownMeans(d: Data): { before: number; after: number; diff: number } {
  const before = r2(mean(beforeOf(d)));
  const after = r2(mean(afterOf(d)));
  return { before, after, diff: r2(after - before) };
}

export interface Shuffles {
  observed: number;
  diffs: Float64Array;
  tolerance: number;
}

export function shuffle(d: Data, env: Env, resamples: number = RESAMPLES): Shuffles {
  const r = permutationTest(beforeOf(d), afterOf(d), { rng: env.rng(STREAM_SHUFFLE), resamples });
  return { observed: r.observed, diffs: r.diffs, tolerance: r.tolerance };
}

/** Ile tasowań co najmniej tak skrajnych dla wariantu i wyniku `at` (domyślnie zaobserwowany). */
export const countFor = (t: Shuffles, variant: Variant, at: number = t.observed): number =>
  countExtreme(t.diffs, at, ALT[variant], t.diffs.length, t.tolerance);
export const pFor = (t: Shuffles, variant: Variant, at: number = t.observed): number => pValueFromCount(countFor(t, variant, at), t.diffs.length);

/** Czy tasowanie `d` liczy się do p wariantu przy wyniku `at` (te same porównania co countExtreme). */
export function counts(d: number, variant: Variant, at: number, tol: number): boolean {
  if (variant === 'less') return d <= at + tol;
  if (variant === 'greater') return d >= at - tol;
  return Math.abs(d) >= Math.abs(at) - tol;
}

/** Rozrzut różnic z tasowań (odchylenie standardowe) — szerokość dzwonu przybliżenia. */
export function spreadOf(xs: ArrayLike<number>): number {
  const m = mean(xs);
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return Math.sqrt(ss / xs.length);
}

// ───────────────────────────── seria eksperymentów (dzwon) ─────────────────────────────

export interface Sim {
  n: number;
  effect: number;
  /** Różnica średnich każdego eksperymentu (ms). */
  diff: Float64Array;
  /** Różnica / błąd standardowy różnicy z danych tego eksperymentu. */
  z: Float64Array;
}

/** Kolejne eksperymenty z jednego generatora (dane każdego eksperymentu z rng.fork w generateBeforeAfter). */
export function* simulateChunks(rng: Rng, n: number, effect: number, count: number = EXPERIMENTS, chunk = 100): Generator<Sim, Sim, void> {
  const diff = new Float64Array(count);
  const z = new Float64Array(count);
  const snap = (k: number): Sim => ({ n, effect, diff: diff.slice(0, k), z: z.slice(0, k) });
  for (let i = 0; i < count; i++) {
    const d = generateBeforeAfter({ sessionsPerGroup: n, buildEffectMs: effect }, rng);
    const b = d.frameMs.subarray(0, n);
    const a = d.frameMs.subarray(n);
    diff[i] = mean(a) - mean(b);
    z[i] = diff[i] / standardErrorDiffMeans(a, b);
    if ((i + 1) % chunk === 0 && i + 1 < count) yield snap(i + 1);
  }
  return snap(count);
}

export function simulate(rng: Rng, n: number, effect: number, count: number = EXPERIMENTS): Sim {
  const g = simulateChunks(rng, n, effect, count);
  let s = g.next();
  while (!s.done) s = g.next();
  return s.value;
}

/** Reguła alarmu: wariant z góry albo „strona wybrana po danych” (test jednostronny w stronę znaku wyniku). */
export type Rule = Variant | 'chosen';

export function isAlarm(z: number, rule: Rule, alpha: number = ALPHA): boolean {
  if (rule === 'two') return Math.abs(z) >= normalQuantile(1 - alpha / 2);
  const q = normalQuantile(1 - alpha);
  if (rule === 'less') return z <= -q;
  if (rule === 'greater') return z >= q;
  return Math.abs(z) >= q;
}

/** Alarmy w pierwszych k eksperymentach, osobno z ujemną i dodatnią różnicą. */
export function alarms(sim: Sim, rule: Rule, alpha: number = ALPHA, k: number = sim.z.length): { left: number; right: number; total: number } {
  let left = 0;
  let right = 0;
  for (let i = 0; i < Math.min(k, sim.z.length); i++) {
    if (!isAlarm(sim.z[i], rule, alpha)) continue;
    if (sim.z[i] < 0) left++;
    else right++;
  }
  return { left, right, total: left + right };
}

// ───────────────────────────── oceny predykcji ─────────────────────────────

/** Zadanie 4: ile fałszywych alarmów na 1 000 eksperymentów (rachunek: 2 × 5% × 1 000 = 100). */
export const CHOSEN_EXPECTED = 2 * ALPHA * EXPERIMENTS;
export const FIXED_EXPECTED = ALPHA * EXPERIMENTS;
export function alarmGuessVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - CHOSEN_EXPECTED) <= 0.2 * CHOSEN_EXPECTED) return 'trafione';
  if (Math.abs(g - FIXED_EXPECTED) <= 0.3 * FIXED_EXPECTED) return 'daleko'; // nazwana pomyłka: „i tak 5%”
  return Math.abs(g - CHOSEN_EXPECTED) <= 0.5 * CHOSEN_EXPECTED ? 'blisko' : 'daleko';
}
