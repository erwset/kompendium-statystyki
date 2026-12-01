/**
 * Lekcja 8.D3 „Test Kruskala–Wallisa” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: 18 stałych czasów ładowania (3 strefy × 6 sesji, Galeria z zawieszonym doczytem 14,8 s).
 * Rangi, sumy kwadratów rang i H liczone tutaj „ręcznie” (analiza wariancji na rangach); test karty — kruskalWallis.
 */
import { chi2Quantile } from '../../stats/dist';
import { kruskalWallis, oneWayAnova, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export const ZONE_NAMES = ['Hol', 'Galeria', 'Taras'] as const;
export const ZONE_TAGS = ['hol', 'galeria', 'taras'] as const;
/** Czasy ładowania strefy (s), 6 sesji na strefę; ostatnia sesja Galerii — zawieszony doczyt. */
export const DATA: readonly (readonly number[])[] = [
  [2.1, 2.4, 2.6, 2.9, 3.1, 3.4],
  [2.7, 3.2, 3.6, 3.9, 4.3, 14.8],
  [3.5, 3.8, 4.1, 4.6, 5.0, 5.4],
];
export const HANG_GROUP = 1;
export const HANG_INDEX = 5;
/** Zadanie 4: zawieszone ładowanie wydłużone do tylu sekund. */
export const HANG_LONG = 60;

export const ALPHA = 0.05;
export const RESAMPLES = 20_000;
export const STREAM_DATA = 1;

export interface Data {
  groups: number[][];
}

export const lessonData = (): Data => ({ groups: DATA.map((g) => [...g]) });
export const kw = (d: Data): TestResult => kruskalWallis(d.groups);
export const anova = (groups: readonly ArrayLike<number>[]): TestResult => oneWayAnova(groups);

export const meanOf = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
};

export function medianOf(xs: ArrayLike<number>): number {
  const s = Array.from(xs).sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Rangi we wspólnym szeregu (remisy — średnia ranga), z podziałem na grupy. */
export function pooledRanks(groups: readonly ArrayLike<number>[]): number[][] {
  const all: Array<{ v: number; g: number; i: number }> = [];
  groups.forEach((g, gi) => {
    for (let i = 0; i < g.length; i++) all.push({ v: g[i], g: gi, i });
  });
  all.sort((a, b) => a.v - b.v);
  const out = groups.map((g) => new Array<number>(g.length).fill(0));
  let s = 0;
  while (s < all.length) {
    let e = s + 1;
    while (e < all.length && all[e].v === all[s].v) e++;
    for (let k = s; k < e; k++) out[all[k].g][all[k].i] = (s + 1 + e) / 2;
    s = e;
  }
  return out;
}

export interface RankParts {
  ranks: number[][];
  sums: number[];
  means: number[];
  sizes: number[];
  N: number;
  /** Średnia wszystkich rang = (N + 1) / 2. */
  center: number;
  /** Suma kwadratów rang całkowita: suma (ranga − środek)². */
  ssTotal: number;
  /** Suma kwadratów rang między grupami: suma liczebność × (średnia ranga − środek)². */
  ssBetween: number;
  /** H = (N − 1) × między / całkowita (= H z poprawką na remisy). */
  H: number;
  /** Epsilon kwadrat = H / (N − 1). */
  epsilon2: number;
}

export function rankParts(groups: readonly ArrayLike<number>[]): RankParts {
  const ranks = pooledRanks(groups);
  const sizes = ranks.map((r) => r.length);
  const N = sizes.reduce((a, b) => a + b, 0);
  const center = (N + 1) / 2;
  const sums = ranks.map((r) => r.reduce((a, b) => a + b, 0));
  const means = sums.map((s, i) => s / sizes[i]);
  let ssTotal = 0;
  for (const r of ranks) for (const v of r) ssTotal += (v - center) ** 2;
  let ssBetween = 0;
  means.forEach((m, i) => (ssBetween += sizes[i] * (m - center) ** 2));
  const H = ssTotal > 0 ? ((N - 1) * ssBetween) / ssTotal : NaN;
  return { ranks, sums, means, sizes, N, center, ssTotal, ssBetween, H, epsilon2: H / (N - 1) };
}

/** Jedno tasowanie rang między grupami (liczebności zostają) → H. Losowość tylko z rng. */
export function rankShuffleDraw(groups: readonly ArrayLike<number>[]): (rng: Rng) => number {
  const p = rankParts(groups);
  const base = Float64Array.from(p.ranks.flat());
  const work = new Float64Array(base.length);
  return (rng) => {
    work.set(base);
    for (let i = work.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = work[i];
      work[i] = work[j];
      work[j] = t;
    }
    let o = 0;
    let between = 0;
    for (const n of p.sizes) {
      let s = 0;
      for (let i = 0; i < n; i++) s += work[o + i];
      o += n;
      between += n * (s / n - p.center) ** 2;
    }
    return ((p.N - 1) * between) / p.ssTotal;
  };
}

/** Wartość p z tasowania rang: (co najmniej tak duże + 1) / (tasowania + 1). */
export function shuffleP(groups: readonly ArrayLike<number>[], rng: Rng, resamples: number): number {
  const obs = rankParts(groups).H;
  if (!Number.isFinite(obs)) return NaN;
  const draw = rankShuffleDraw(groups);
  let ext = 0;
  for (let i = 0; i < resamples; i++) if (draw(rng) >= obs - 1e-9) ext++;
  return (ext + 1) / (resamples + 1);
}

/** Dokładna wartość p przez wszystkie podziały rang 1…9 na trzy grupy po 3 (zadanie 1). */
export function exactP3x3(observedH: number): { extreme: number; total: number } {
  const vals = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  let total = 0;
  let extreme = 0;
  const h = (a: number, b: number, c: number): number => (12 / 90) * ((a * a + b * b + c * c) / 3) - 30;
  for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) for (let k = j + 1; k < 9; k++) {
    const rest = vals.filter((_, x) => x !== i && x !== j && x !== k);
    const sa = vals[i] + vals[j] + vals[k];
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) {
      const sb = rest[a] + rest[b] + rest[c];
      const sc = 45 - sa - sb;
      total++;
      if (h(sa, sb, sc) >= observedH - 1e-9) extreme++;
    }
  }
  return { extreme, total };
}

// ───────────────────────────── trzy strefy o tej samej medianie (pułapka 1, zadanie 3) ─────────────────────────────

export const SAME_MEDIAN = 3.0;
/** Zadanie 5: scenariusze a (równe grupy) i b (jeden mały build testowy). */
export const Z5_A = { n: 30, k: 4 } as const;
export const Z5_B = { n: 40, k: 3, nTest: 6 } as const;
export const BELL_SD = 0.5;
/** Trzecia strefa: połowa ładowań z pamięci (MEM_LO…mediana), połowa z sieci (mediana…NET_HI). */
export const MEM_LO = 2.8;
export const NET_HI = 6.0;
export const SHAPE_N_VALUES = [5, 10, 20, 30, 50];
export const SHAPE_WORLDS = 1500;
export const SHAPE_THRESHOLD = 0.4;
export const STREAM_SHAPE = 7;
export const CHI2_CRIT_2 = chi2Quantile(1 - ALPHA, 2);

/** Ładowanie trzeciej strefy: pamięć albo sieć (po połowie) — mediana dokładnie SAME_MEDIAN. */
export const memNet = (rng: Rng): number => (rng.float() < 0.5 ? MEM_LO + (SAME_MEDIAN - MEM_LO) * rng.float() : SAME_MEDIAN + (NET_HI - SAME_MEDIAN) * rng.float());

/** Jeden świat: trzy strefy po n sesji (dwie z dzwonem, trzecia „pamięć + sieć”). */
export function shapeWorld(n: number, rng: Rng): number[][] {
  const bell = (): number => rng.normal(SAME_MEDIAN, BELL_SD);
  return [Array.from({ length: n }, bell), Array.from({ length: n }, bell), Array.from({ length: n }, () => memNet(rng))];
}

/**
 * Odsetek światów, w których Kruskal–Wallis (chi-kwadrat, 2 stopnie) alarmuje, dla każdej liczby sesji z SHAPE_N_VALUES —
 * wspólne liczby losowe: w każdym świecie losujemy najwięcej sesji, a ustawienie n bierze pierwsze n z każdej strefy.
 */
export function shapeRates(rng: Rng, worlds = SHAPE_WORLDS): number[] {
  const maxN = Math.max(...SHAPE_N_VALUES);
  const vals = new Float64Array(3 * maxN);
  const order = Array.from({ length: 3 * maxN }, (_, i) => i);
  const hits = SHAPE_N_VALUES.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    const g = shapeWorld(maxN, rng);
    for (let k = 0; k < 3; k++) for (let i = 0; i < maxN; i++) vals[k * maxN + i] = g[k][i];
    order.sort((a, b) => vals[a] - vals[b]);
    SHAPE_N_VALUES.forEach((n, s) => {
      const sums = [0, 0, 0];
      let r = 0;
      for (const idx of order) {
        if (idx % maxN >= n) continue;
        r++;
        sums[Math.floor(idx / maxN)] += r;
      }
      const N = 3 * n;
      const H = (12 / (N * (N + 1))) * ((sums[0] ** 2 + sums[1] ** 2 + sums[2] ** 2) / n) - 3 * (N + 1);
      if (H > CHI2_CRIT_2) hits[s]++;
    });
  }
  return hits.map((h) => h / worlds);
}

// ───────────────────────────── długi ogon bez efektu (pułapka 2) ─────────────────────────────

export const TAIL_MEDIAN = 3.5;
export const TAIL_SIGMA = 0.35;
export const HANG_SHARE = 0.08;
export const HANG_MIN = 5;
export const HANG_MAX = 15;
export const TAIL_N = 6;

/** Świat bez efektu: trzy strefy z tego samego rozkładu (log-normalny + czasem zawieszony doczyt). */
export function tailWorld(rng: Rng, n = TAIL_N): number[][] {
  const one = (): number => {
    const x = TAIL_MEDIAN * Math.exp(TAIL_SIGMA * rng.normal());
    return rng.float() < HANG_SHARE ? x + HANG_MIN + (HANG_MAX - HANG_MIN) * rng.float() : x;
  };
  return [0, 1, 2].map(() => Array.from({ length: n }, one));
}

/** Bez sesji o indeksie i w grupie g. */
export const without = (groups: readonly number[][], g: number, i: number): number[][] => groups.map((xs, k) => (k === g ? xs.filter((_, j) => j !== i) : [...xs]));

/** Indeks najdłuższej sesji w grupie (pierwszy przy remisie). */
export const argMax = (xs: readonly number[]): number => xs.reduce((best, v, i) => (v > xs[best] ? i : best), 0);

/**
 * Reguła „usuń maksimum, jeśli przeszkadza”: gdy analiza wariancji daje p > 5%, próbujemy po kolei usunąć najdłuższą
 * sesję każdej strefy i bierzemy pierwszy wariant z p < 5%. Zwraca p uczciwe, p po regule i to, co usunięto.
 */
export function removalRule(groups: readonly number[][]): { pHonest: number; pRule: number; removed: [number, number] | null } {
  const pHonest = anova(groups).pValue;
  if (pHonest < ALPHA) return { pHonest, pRule: pHonest, removed: null };
  let best = { p: pHonest, removed: null as [number, number] | null };
  for (let g = 0; g < groups.length; g++) {
    const i = argMax(groups[g]);
    const p = anova(without(groups, g, i)).pValue;
    if (p < ALPHA) return { pHonest, pRule: p, removed: [g, i] };
    if (p < best.p) best = { p, removed: [g, i] };
  }
  return { pHonest, pRule: best.p, removed: best.removed };
}

/** Zaokrąglenie do kroku (0 = bez zaokrąglania). */
export const roundTo = (x: number, step: number): number => (step > 0 ? Math.round(x / step) * step : x);
