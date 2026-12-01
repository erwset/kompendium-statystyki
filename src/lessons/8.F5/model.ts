/**
 * Lekcja 8.F5 „Test Mantela” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (8 sond w hali 75 × 40 m); od ziarna zależą tylko losowe tasowania, światy i piaskownica.
 *
 * Maszyna testu: miara r = korelacja odległości w metrach z różnicami czasów klatki po wszystkich parach sond;
 * świat bez związku = ten sam zestaw czasów przypisany sondom na wszystkie możliwe sposoby (tasujemy SONDY:
 * wiersze i kolumny macierzy różnic razem, nie pojedyncze pary).
 * Szybka droga: tasowanie zmienia tylko to, która różnica trafia na które miejsce, więc średnia i rozrzut
 * 28 różnic się nie zmieniają, a r to po prostu iloczyn skalarny (odległości po wycentrowaniu i normalizacji) × różnice / stała.
 */
import { tQuantile } from '../../stats/dist';
import { makeResult, pearsonTest, step, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { logGamma } from '../../stats/special';

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const HALL = { w: 75, d: 40 } as const;
export const ALPHA = 0.05;
export const RESAMPLES = 9_999;
export const EPS = 1e-9;
/** Udział ułożeń „poniżej granicy” w liczbie q95 (granica 95% ułożeń). */
export const Q95 = 0.95;
export const STREAM_ANIM = 5;

export interface Data {
  /** Położenie sond (m): x — wzdłuż hali, z — w głąb. */
  x: readonly number[];
  z: readonly number[];
  /** Średni czas klatki sondy (ms). */
  v: readonly number[];
}

export const LESSON_DATA: Data = {
  x: [5, 20, 25, 35, 45, 50, 60, 70],
  z: [5, 30, 10, 25, 5, 35, 20, 30],
  v: [17.1, 17.6, 17.3, 17.2, 17.6, 17.4, 18.2, 19.2],
};
export const N = LESSON_DATA.x.length;
export const lessonData = (): Data => LESSON_DATA;

/** Zadanie 1: cztery sondy w Tunelu na jednej prostej. */
export const TUNNEL: Data = { x: [0, 10, 20, 40], z: [0, 0, 0, 0], v: [16, 17, 17, 19] };

export const pairCount = (n: number): number => (n * (n - 1)) / 2;
export function factorial(n: number): number {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
}
export const pairName = (i: number, j: number): string => `${LETTERS[i]}–${LETTERS[j]}`;
/** Pary (i < j) w stałej kolejności: A–B, A–C, …, G–H. */
export function pairList(n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) out.push([i, j]);
  return out;
}

// ───────────────────────────── macierze ─────────────────────────────

export function distanceMatrix(x: ArrayLike<number>, z: ArrayLike<number>): Float64Array {
  const n = x.length;
  const M = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M[i * n + j] = Math.hypot(x[i] - x[j], z[i] - z[j]);
  return M;
}

export function differenceMatrix(v: ArrayLike<number>): Float64Array {
  const n = v.length;
  const M = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M[i * n + j] = Math.abs(v[i] - v[j]);
  return M;
}

/** Elementy nad przekątną w kolejności wierszami. */
export function upperPairs(M: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(pairCount(n));
  let k = 0;
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) out[k++] = M[i * n + j];
  return out;
}

/** Wektor odjęty od średniej i podzielony przez swoją długość (same zera, gdy wszystkie wartości równe). */
export function centeredUnit(v: Float64Array): Float64Array {
  let mean = 0;
  for (const x of v) mean += x;
  mean /= v.length;
  let ss = 0;
  for (const x of v) ss += (x - mean) ** 2;
  const norm = Math.sqrt(ss);
  return v.map((x) => (norm > 1e-12 ? (x - mean) / norm : 0));
}

// ───────────────────────────── miara r i tasowanie sond ─────────────────────────────

export interface MantelSetup {
  n: number;
  /** Odległości par: wycentrowane, długość 1. */
  aC: Float64Array;
  /** Pełna macierz wartości (różnic), n × n. */
  B: Float64Array;
  /** Długość wycentrowanego wektora różnic (taka sama po każdym tasowaniu sond). */
  bNorm: number;
}

export function setupWith(aC: Float64Array, B: Float64Array, n: number): MantelSetup {
  const b = upperPairs(B, n);
  let mean = 0;
  for (const x of b) mean += x;
  mean /= b.length;
  let ss = 0;
  for (const x of b) ss += (x - mean) ** 2;
  const norm = Math.sqrt(ss);
  return { n, aC, B, bNorm: norm > 1e-12 ? norm : 1 };
}

export function mantelSetup(A: Float64Array, B: Float64Array, n: number): MantelSetup {
  return setupWith(centeredUnit(upperPairs(A, n)), B, n);
}

/** r po przypisaniu sondzie i czasu sondy order[i]: korelacja odległości z różnicami macierzy B przestawionej wierszami i kolumnami razem. */
export function rOf(s: MantelSetup, order: ArrayLike<number>): number {
  const { n, aC, B } = s;
  let sum = 0;
  let k = 0;
  for (let i = 0; i < n - 1; i++) {
    const row = order[i] * n;
    for (let j = i + 1; j < n; j++) sum += aC[k++] * B[row + order[j]];
  }
  return sum / s.bNorm;
}

/** To samo co rOf, dla przestawienia zapisanego w `orders` od pozycji `off` (bez tworzenia podtablicy). */
export function rOfAt(s: MantelSetup, orders: ArrayLike<number>, off: number): number {
  const { n, aC, B } = s;
  let sum = 0;
  let k = 0;
  for (let i = 0; i < n - 1; i++) {
    const row = orders[off + i] * n;
    for (let j = i + 1; j < n; j++) sum += aC[k++] * B[row + orders[off + j]];
  }
  return sum / s.bNorm;
}

export const identity = (n: number): Int32Array => Int32Array.from({ length: n }, (_, i) => i);

export function shuffleInPlace(order: Int32Array, rng: Rng): void {
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const t = order[i];
    order[i] = order[j];
    order[j] = t;
  }
}

/** Różnice par po przestawieniu: kolejność par jak w pairList. */
export function permutedPairs(s: MantelSetup, order: ArrayLike<number>): Float64Array {
  const { n, B } = s;
  const out = new Float64Array(pairCount(n));
  let k = 0;
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) out[k++] = B[order[i] * n + order[j]];
  return out;
}

/** Wszystkie ułożenia (algorytm Heapa): odwiedza każde dokładnie raz, bez alokacji. */
export function forEachOrder(n: number, visit: (order: Int32Array) => void): void {
  const a = identity(n);
  const c = new Int32Array(n);
  visit(a);
  let i = 0;
  while (i < n) {
    if (c[i] < i) {
      const k = i % 2 === 0 ? 0 : c[i];
      const t = a[k];
      a[k] = a[i];
      a[i] = t;
      visit(a);
      c[i]++;
      i = 0;
    } else {
      c[i] = 0;
      i++;
    }
  }
}

export interface Exact {
  /** r we wszystkich ułożeniach. */
  rs: Float64Array;
  r: number;
  /** Ułożenia z r co najmniej tak dużym jak z danych. */
  count: number;
  total: number;
}

export function exactDistribution(s: MantelSetup): Exact {
  const total = factorial(s.n);
  const rs = new Float64Array(total);
  const r = rOf(s, identity(s.n));
  let k = 0;
  let count = 0;
  forEachOrder(s.n, (order) => {
    const v = rOf(s, order);
    rs[k++] = v;
    if (v >= r - EPS) count++;
  });
  return { rs, r, count, total };
}

/** Wartość p z losowych tasowań: (skrajne + 1) / (tasowania + 1). */
export function monteCarlo(s: MantelSetup, rObs: number, rng: Rng, resamples: number): { rs: Float64Array; extreme: number; p: number } {
  const rs = new Float64Array(resamples);
  const order = identity(s.n);
  let extreme = 0;
  for (let i = 0; i < resamples; i++) {
    shuffleInPlace(order, rng);
    const v = rOf(s, order);
    rs[i] = v;
    if (v >= rObs - EPS) extreme++;
  }
  return { rs, extreme, p: (extreme + 1) / (resamples + 1) };
}

// ───────────────────────────── rachunek naiwny ─────────────────────────────

/** Granica r (jednostronnie, 5%) przy m par traktowanych jak niezależne: t = r × pierwiastek((m − 2)/(1 − r²)). */
const CRIT = new Map<number, number>();
export function naiveCritical(m: number): number {
  let c = CRIT.get(m);
  if (c === undefined) {
    const t = tQuantile(1 - ALPHA, m - 2);
    c = t / Math.sqrt(t * t + m - 2);
    CRIT.set(m, c);
  }
  return c;
}

/** Gęstość r dla m niezależnych par (szara krzywa rachunku naiwnego). */
export function naivePdf(r: number, m: number): number {
  if (Math.abs(r) >= 1) return 0;
  const c = Math.exp(logGamma((m - 1) / 2) - logGamma((m - 2) / 2) - 0.5 * Math.log(Math.PI));
  return c * Math.pow(1 - r * r, (m - 4) / 2);
}

/** Typowy rozrzut r przy m niezależnych parach: 1 / pierwiastek(m − 1). */
export const naiveSd = (m: number): number => 1 / Math.sqrt(m - 1);

// ───────────────────────────── liczby lekcji ─────────────────────────────

export interface Nums {
  n: number;
  m: number;
  a: Float64Array;
  b: Float64Array;
  meanA: number;
  meanB: number;
  /** Sumy: iloczynów odchyleń, kwadratów odchyleń odległości i różnic. */
  sab: number;
  saa: number;
  sbb: number;
  setup: MantelSetup;
  r: number;
  exact: Exact;
  /** Wartość p ze wszystkich ułożeń (jednostronnie). */
  p: number;
  /** Typowy rozrzut r w świecie bez związku (po wszystkich ułożeniach, dzielnik = liczba ułożeń). */
  sd: number;
  /** r, poniżej którego leży 95% ułożeń. */
  q95: number;
  /** Największe r spośród wszystkich ułożeń. */
  rMax: number;
  naiveT: number;
  naiveP: number;
  naiveDf: number;
}

const memoNums = new WeakMap<object, Nums>();

export function numsOf(d: Data): Nums {
  const hit = memoNums.get(d);
  if (hit) return hit;
  const n = d.x.length;
  const A = distanceMatrix(d.x, d.z);
  const B = differenceMatrix(d.v);
  const a = upperPairs(A, n);
  const b = upperPairs(B, n);
  const m = a.length;
  const meanA = a.reduce((s, x) => s + x, 0) / m;
  const meanB = b.reduce((s, x) => s + x, 0) / m;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let k = 0; k < m; k++) {
    sab += (a[k] - meanA) * (b[k] - meanB);
    saa += (a[k] - meanA) ** 2;
    sbb += (b[k] - meanB) ** 2;
  }
  const setup = mantelSetup(A, B, n);
  const exact = exactDistribution(setup);
  const sorted = Float64Array.from(exact.rs).sort();
  const mean = exact.rs.reduce((s, x) => s + x, 0) / exact.total;
  let ss = 0;
  for (const x of exact.rs) ss += (x - mean) ** 2;
  const naive = pearsonTest(a, b, 'greater');
  const nums: Nums = {
    n, m, a, b, meanA, meanB, sab, saa, sbb, setup, r: exact.r, exact,
    p: exact.count / exact.total,
    sd: Math.sqrt(ss / exact.total),
    q95: sorted[Math.ceil(Q95 * exact.total) - 1],
    rMax: sorted[sorted.length - 1],
    naiveT: exact.r * Math.sqrt((m - 2) / (1 - exact.r ** 2)),
    naiveP: naive.pValue,
    naiveDf: m - 2,
  };
  memoNums.set(d, nums);
  return nums;
}

const memoResult = new WeakMap<object, TestResult>();

/** Wynik testu karty: r i wartość p z przeglądu WSZYSTKICH ułożeń sond (jednostronnie: bliżej = podobniej). */
export function mantelResult(d: Data): TestResult {
  const hit = memoResult.get(d);
  if (hit) return hit;
  const k = numsOf(d);
  const res = makeResult({
    test: 'mantel-exact', name: 'Mantela (wszystkie ułożenia)', statistic: k.r, statisticName: 'r', pValue: k.p, alternative: 'greater', estimate: k.r, method: 'exact',
    steps: [step('pairs', 'pary sond', k.m, 'n(n − 1)/2'), step('r', 'korelacja par', k.r), step('arrangements', 'ułożenia sond', k.exact.total), step('extreme', 'ułożenia z r co najmniej tak dużym', k.exact.count)],
    details: { distribution: k.exact.rs },
  });
  memoResult.set(d, res);
  return res;
}

/** r bez wskazanych sond (np. bez G i H). */
export function rWithout(d: Data, drop: readonly number[]): number {
  const keep = d.x.map((_, i) => i).filter((i) => !drop.includes(i));
  const sub: Data = { x: keep.map((i) => d.x[i]), z: keep.map((i) => d.z[i]), v: keep.map((i) => d.v[i]) };
  const s = mantelSetup(distanceMatrix(sub.x, sub.z), differenceMatrix(sub.v), keep.length);
  return rOf(s, identity(keep.length));
}

// ───────────────────────────── świat bez efektu: gęstość z przeglądu ─────────────────────────────

export const NULL_DOMAIN: [number, number] = [-0.6, 0.9];
const NULL_BINS = 50;
const memoDensity = new WeakMap<Float64Array, (x: number) => number>();

/** Gęstość r z przeglądu ułożeń: słupki co 0,03, łączone liniami między środkami (znormalizowana do pola 1). */
export function exactDensity(rs: Float64Array): (x: number) => number {
  const hit = memoDensity.get(rs);
  if (hit) return hit;
  const [lo, hi] = NULL_DOMAIN;
  const w = (hi - lo) / NULL_BINS;
  const counts = new Float64Array(NULL_BINS);
  for (const v of rs) {
    const b = Math.floor((v - lo) / w);
    if (b >= 0 && b < NULL_BINS) counts[b]++;
  }
  const dens = counts.map((c) => c / (rs.length * w));
  const pdf = (x: number): number => {
    const t = (x - lo) / w - 0.5;
    if (t <= -0.5 || t >= NULL_BINS - 0.5) return 0;
    const i = Math.max(0, Math.min(NULL_BINS - 2, Math.floor(t)));
    const f = Math.max(0, Math.min(1, t - i));
    return dens[i] * (1 - f) + dens[i + 1] * f;
  };
  memoDensity.set(rs, pdf);
  return pdf;
}

// ───────────────────────────── światy: piaskownica, pułapka, zadanie 3 ─────────────────────────────

export type Pattern = 'brak' | 'sciana' | 'srodek' | 'dwa';
export const BASE_MS = 17.5;
/** Rozrzut garbu „gorącego miejsca” (m): w środku +siła, w odległości d — siła × exp(−d²/(2 × 15²)). */
export const HOT_SD = 15;
export const WORLD_PERMS = 99;

const hotBump = (d: number): number => Math.exp(-(d * d) / (2 * HOT_SD * HOT_SD));

/** Jak bardzo (0…1) układ wartości podnosi czas klatki w punkcie (x, z) hali. */
export function bumpOf(pattern: Pattern, x: number, z: number, hall: { w: number; d: number } = HALL): number {
  switch (pattern) {
    case 'brak':
      return 0;
    case 'sciana':
      return Math.exp(-x / (hall.w / 3));
    case 'srodek':
      return hotBump(Math.hypot(x - hall.w / 2, z - hall.d / 2));
    case 'dwa':
      return Math.max(hotBump(Math.hypot(x - hall.w * 0.2, z - hall.d / 2)), hotBump(Math.hypot(x - hall.w * 0.8, z - hall.d / 2)));
  }
}

export interface World {
  x: number[];
  z: number[];
  /** Układ wartości (bez szumu) w punktach sond, 0…1. */
  bump: number[];
  v: number[];
}

/** n sond rozrzuconych losowo w hali; czas klatki = baza + siła × układ + szum. */
export function drawWorld(n: number, pattern: Pattern, strength: number, noise: number, rng: Rng, hall: { w: number; d: number } = HALL): World {
  const x: number[] = [];
  const z: number[] = [];
  for (let i = 0; i < n; i++) {
    x.push(rng.float() * hall.w);
    z.push(rng.float() * hall.d);
  }
  const bump = x.map((xi, i) => bumpOf(pattern, xi, z[i], hall));
  return { x, z, bump, v: bump.map((b) => BASE_MS + strength * b + noise * rng.normal()) };
}

/** Liczba graczy przy sondzie (druga macierz w piaskownicy): tam, gdzie „gorąco”, bywa ich więcej. */
export function drawPlayers(w: World, strength: number, rng: Rng): number[] {
  return w.bump.map((b) => Math.max(0, Math.round(10 + 4 * strength * b + 3 * rng.normal())));
}

/** Alarmy w jednym świecie: test Mantela (losowe tasowania sond) i test naiwny (pary jak niezależne), oba jednostronnie na poziomie 5%. */
export function alarmsFor(x: ArrayLike<number>, z: ArrayLike<number>, v: ArrayLike<number>, rng: Rng, perms: number = WORLD_PERMS): { mantel: boolean; naive: boolean } {
  const n = x.length;
  const s = mantelSetup(distanceMatrix(x, z), differenceMatrix(v), n);
  const order = identity(n);
  const r = rOf(s, order);
  let ext = 0;
  for (let k = 0; k < perms; k++) {
    shuffleInPlace(order, rng);
    if (rOf(s, order) >= r - EPS) ext++;
  }
  return { mantel: (ext + 1) / (perms + 1) <= ALPHA, naive: r > naiveCritical(pairCount(n)) };
}

/** Zadanie 3: 12 sond w hali 60 × 40 m, jedno gorące miejsce w połowie szerokości, odległość od lewej ściany z listy. */
export const HOT_HALL = { w: 60, d: 40 } as const;
export const HOT_N = 12;
export const HOT_STRENGTH = 2;
export const HOT_NOISE = 0.4;
export const HOT_WORLDS = 600;
export const HOT_PERMS = 99;
export const HOT_POSITIONS = [0, 15, 22, 26, 30];

/**
 * Odsetek światów, w których test Mantela wykrywa związek (p ≤ 5%), dla każdego położenia gorącego miejsca.
 * Wspólne liczby losowe: te same sondy, szum i tasowania dla wszystkich położeń; zmienia się tylko miejsce garbu.
 */
export function hotDetection(rng: Rng, positions: readonly number[] = HOT_POSITIONS, worlds: number = HOT_WORLDS, perms: number = HOT_PERMS): number[] {
  const n = HOT_N;
  const hits = positions.map(() => 0);
  const orders = new Int32Array(perms * n);
  const order = identity(n);
  const same = identity(n);
  const v = new Float64Array(n);
  for (let w = 0; w < worlds; w++) {
    const x: number[] = [];
    const z: number[] = [];
    const noise: number[] = [];
    for (let i = 0; i < n; i++) {
      x.push(rng.float() * HOT_HALL.w);
      z.push(rng.float() * HOT_HALL.d);
    }
    for (let i = 0; i < n; i++) noise.push(HOT_NOISE * rng.normal());
    for (let k = 0; k < perms; k++) {
      shuffleInPlace(order, rng);
      orders.set(order, k * n);
    }
    const aC = centeredUnit(upperPairs(distanceMatrix(x, z), n));
    positions.forEach((pos, pi) => {
      for (let i = 0; i < n; i++) v[i] = BASE_MS + HOT_STRENGTH * hotBump(Math.hypot(x[i] - pos, z[i] - HOT_HALL.d / 2)) + noise[i];
      const s = setupWith(aC, differenceMatrix(v), n);
      const r = rOf(s, same);
      let ext = 0;
      for (let k = 0; k < perms; k++) if (rOfAt(s, orders, k * n) >= r - EPS) ext++;
      if ((ext + 1) / (perms + 1) <= ALPHA) hits[pi]++;
    });
  }
  return hits.map((h) => h / worlds);
}
