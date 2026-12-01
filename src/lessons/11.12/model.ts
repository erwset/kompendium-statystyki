/**
 * Lekcja 11.12 — model: rozkład zmiany średniego FPS w Galerii na część skład i część wewnątrz grup (Kitagawa).
 * Wszystko liczone z tablicy grup (udział w czasie gry przed/po, FPS grupy przed/po) — przy FPS udziały muszą być
 * w czasie gry, więc `compositionDecomposition` (udziały z liczby wierszy) służy tylko w teście jako sprawdzian.
 * Tryb losowy piaskownicy: w każdym okresie 2 000 minut gry; klasa minuty z udziałów, FPS minuty = FPS grupy + szum.
 */
import type { Env } from '../../engine/types';
import { cumulative, pickCategory } from '../../world';

export const DEFAULT_SEED_X = 112;
export const STREAM_DATA = 1;
export const N_MIN = 2000, SD_FPS = 8;

/** Scenariusz Galerii (wartości stałe ze specyfikacji). */
export const CLASS_NAMES = ['słaby', 'średni', 'mocny'] as const;
export const FPS_BEFORE: readonly number[] = [40, 50, 62.5];
export const BUILD_DROP: readonly number[] = [-2, -1, 0];
export const FPS_AFTER: readonly number[] = FPS_BEFORE.map((f, h) => f + BUILD_DROP[h]);
export const SHARES_BEFORE: readonly number[] = [0.25, 0.45, 0.3];
export const SHARES_AFTER: readonly number[] = [0.35, 0.45, 0.2];
/** Podział słabego sprzętu (pułapka 1): udział laptopów w czasie słabego przed i po; FPS podgrup bez zmian. */
export const LAPTOP_IN_WEAK: readonly [number, number] = [0.4, 0.7];
export const LAPTOP_FPS = 36;
export const DESK_FPS = (FPS_BEFORE[0] - LAPTOP_IN_WEAK[0] * LAPTOP_FPS) / (1 - LAPTOP_IN_WEAK[0]);   // 42,67

export const STEP_ORDER = ['zmiana', 'suma', 'sam-sklad', 'kolejnosci', 'grupy', 'wyrownanie', 'przyczyna', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Bez „−0,00”: śmieci zmiennoprzecinkowe poniżej 1e-9 → 0. */
export const clean = (x: number): number => (Math.abs(x) < 1e-9 ? 0 : x);

export interface Group { name: string; pB: number; pA: number; fB: number; fA: number }
export type Table = readonly Group[];

export const TABLE3: Table = CLASS_NAMES.map((name, h) => ({ name, pB: SHARES_BEFORE[h], pA: SHARES_AFTER[h], fB: FPS_BEFORE[h], fA: FPS_AFTER[h] }));

/** Słaby sprzęt rozbity na laptop i stacjonarny (FPS podgrup stałe w obu okresach). */
export function splitWeak(t: Table): Table {
  const w = t[0];
  return [
    { name: 'laptop', pB: w.pB * LAPTOP_IN_WEAK[0], pA: w.pA * LAPTOP_IN_WEAK[1], fB: LAPTOP_FPS, fA: LAPTOP_FPS },
    { name: 'stacjonarny', pB: w.pB * (1 - LAPTOP_IN_WEAK[0]), pA: w.pA * (1 - LAPTOP_IN_WEAK[1]), fB: DESK_FPS, fA: DESK_FPS },
    ...t.slice(1),
  ];
}

export const meanOf = (shares: readonly number[], fps: readonly number[]): number => shares.reduce((s, p, i) => s + p * fps[i], 0);
export const meanBefore = (t: Table): number => meanOf(t.map((g) => g.pB), t.map((g) => g.fB));
export const meanAfter = (t: Table): number => meanOf(t.map((g) => g.pA), t.map((g) => g.fA));

/** Kolejność: skład najpierw (przy FPS przed), wewnątrz najpierw (przy udziałach przed), średnia obu (Kitagawa). */
export type Order = 'kitagawa' | 'sklad' | 'wewnatrz';
export interface Parts { mB: number; mA: number; total: number; comp: number[]; within: number[]; compSum: number; withinSum: number }

/** Składniki grup. `relative` — składnik skład liczony od poziomu względnego (FPS grupy − średnia przed). */
export function decompose(t: Table, order: Order = 'kitagawa', relative = false): Parts {
  const mB = meanBefore(t), mA = meanAfter(t);
  const comp = t.map((g) => {
    const dp = g.pA - g.pB, level = order === 'kitagawa' ? (g.fB + g.fA) / 2 : order === 'sklad' ? g.fB : g.fA;
    return clean(dp * (level - (relative ? mB : 0)));
  });
  const within = t.map((g) => {
    const df = g.fA - g.fB, w = order === 'kitagawa' ? (g.pB + g.pA) / 2 : order === 'sklad' ? g.pA : g.pB;
    return clean(df * w);
  });
  const sum = (xs: number[]): number => clean(xs.reduce((a, b) => a + b, 0));
  return { mB, mA, total: clean(mA - mB), comp, within, compSum: sum(comp), withinSum: sum(within) };
}

/** Efekt z lekcji 11.11: zmiana FPS w grupach zważona składem przed albo po. */
export const adjusted = (t: Table, ref: 'przed' | 'po'): number => clean(t.reduce((s, g) => s + (ref === 'przed' ? g.pB : g.pA) * (g.fA - g.fB), 0));

/** Udziały z wag suwaków (suma 0 → równe). */
export function normShares(w: readonly number[]): { shares: number[]; equal: boolean } {
  const s = w.reduce((a, b) => a + Math.max(0, b), 0);
  return s > 0 ? { shares: w.map((v) => Math.max(0, v) / s), equal: false } : { shares: w.map(() => 1 / w.length), equal: true };
}

/** Tryb losowy: N_MIN minut gry w każdym okresie. Grupa bez minut zostaje z udziałem 0 i FPS z ustawień. */
export function sampleTable(t: Table, env: Env): { table: Table; missing: string[] } {
  const r = env.rng(STREAM_DATA), rB = r.fork(), rA = r.fork();
  const draw = (rng: typeof r, shares: number[], fps: number[]): { p: number[]; f: number[]; n: number[] } => {
    const cum = cumulative(shares), n = shares.map(() => 0), s = shares.map(() => 0);
    for (let i = 0; i < N_MIN; i++) {
      const g = pickCategory(rng.float(), cum);
      n[g]++; s[g] += fps[g] + rng.normal(0, SD_FPS);
    }
    return { p: n.map((c) => c / N_MIN), f: n.map((c, g) => (c > 0 ? s[g] / c : fps[g])), n };
  };
  const B = draw(rB, t.map((g) => g.pB), t.map((g) => g.fB)), A = draw(rA, t.map((g) => g.pA), t.map((g) => g.fA));
  const missing = t.filter((_, g) => B.n[g] === 0 || A.n[g] === 0).map((g) => g.name);
  return { table: t.map((g, i) => ({ name: g.name, pB: B.p[i], pA: A.p[i], fB: B.f[i], fA: A.f[i] })), missing };
}

/** Predykcja kroku 3: średnia przy samym składzie (FPS jak przed). Nazwane pomyłki: średnia przed, średnia po. */
export const COMP_ONLY_MEAN = meanOf(SHARES_AFTER, FPS_BEFORE);
export function verdictNear(g: number, truth: number, mistakes: readonly number[], hit: number, near: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= hit) return 'trafione';
  if (mistakes.some((m) => Math.abs(g - m) < d)) return 'daleko';
  return d <= near ? 'blisko' : 'daleko';
}
