/**
 * Lekcja 4.14 — tasowanie. Stałe i czyste obliczenia (bez tekstów).
 * Macierze: prob[e × n + p] — element e (numer na liście wejściowej) na miejscu p (od 0).
 */
import type { Env } from '../../engine/types';
import {
  type Swap,
  type Uint32Source,
  fisherYatesTrace,
  naiveShuffle,
  naiveShuffleExactMatrix,
  positionFrequencies,
  randomBelow,
  randomComparatorSort,
  sortByRandomKey,
} from '../../stats/generators';
import { ZONES } from '../../world';

export type { Swap };
export const N = 6;
export const TRIALS = 60_000;
export const CHECKPOINTS = 12;
export const DIGITS = 4; // częstość komórki macierzy
export const PCT_DIGITS = 1; // odsetek przebiegów
export const NORM_BAND = 0.02; // „w normie": ± 2 punkty procentowe od 1/n
export const KEY_SMALL = 10; // klucz z zakresu 0 … 9 (pułapka 3)
export const KEY_BITS = 32;
export const STREAM_FY = 1;
export const STREAM_NAIVE = 2;
export const STREAM_BUG = 3;
export const STREAM_SIM_NAIVE = 4;
export const STREAM_SIM_KEY = 5;
export const STREAM_SIM = 6; // pokazy i piaskownica
export const STREAM_ONE = 7; // jedno tasowanie w piaskownicy
export const DEFAULT_SEED_X = 8; // Fisher–Yates: jedna strefa zostaje na miejscu (nie przy pierwszej zamianie); naiwne: co najmniej jedna

export const ZONE_NAMES: readonly string[] = ZONES.map((z) => z.name);
export const nameOf = (e: number): string => ZONE_NAMES[e] ?? `Strefa ${e + 1}`;
export const namesFor = (n: number): string[] => Array.from({ length: n }, (_, e) => nameOf(e));
export const INPUT: readonly number[] = Array.from({ length: N }, (_, i) => i);
export const HOL = 0, GALERIA = 1, TARAS = 3, TUNEL = 4, ARENA = 5;

export const STEP_ORDER = ['cel', 'fy', 'naiwne', 'macierz', 'bladojeden', 'klucz', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type Method = 'fy' | 'naive' | 'sattolo' | 'key32' | 'keyk' | 'comparator';
export const factorial = (n: number): number => (n <= 1 ? 1 : n * factorial(n - 1));

/** Błąd o jeden (algorytm Sattolo): na pozycję i losujemy tylko z 0 … i − 1. */
export function sattoloTrace<T>(items: readonly T[], src: Uint32Source): { result: T[]; swaps: Swap[] } {
  const a = items.slice();
  const swaps: Swap[] = [];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomBelow(src, i);
    swaps.push({ step: swaps.length, i, j });
    [a[i], a[j]] = [a[j], a[i]];
  }
  return { result: a, swaps };
}

export function traceOf(method: 'fy' | 'naive' | 'sattolo', items: readonly number[], src: Uint32Source): { result: number[]; swaps: Swap[] } {
  return method === 'fy' ? fisherYatesTrace(items, src) : method === 'naive' ? naiveShuffle(items, src) : sattoloTrace(items, src);
}

export function shuffler(method: Method, k: number): (items: readonly number[], src: Uint32Source) => readonly number[] {
  switch (method) {
    case 'fy': return (it, src) => fisherYatesTrace(it, src).result;
    case 'naive': return (it, src) => naiveShuffle(it, src).result;
    case 'sattolo': return (it, src) => sattoloTrace(it, src).result;
    case 'key32': return (it, src) => sortByRandomKey(it, src).result;
    case 'keyk': return (it, src) => sortByRandomKey(it, src, k).result;
    case 'comparator': return (it, src) => randomComparatorSort(it, src);
  }
}

/** Ułożenie po `swaps` zamianach, od ułożenia `start`. */
export function applySwaps(start: readonly number[], swaps: readonly Swap[], upTo = swaps.length): number[] {
  const a = start.slice();
  for (let s = 0; s < Math.min(upTo, swaps.length); s++) {
    const { i, j } = swaps[s];
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ───────── rachunek dokładny ─────────

const binomPmf = (m: number, q: number): number[] => {
  const out = [1];
  for (let t = 0; t < m; t++) {
    const next = new Array<number>(out.length + 1).fill(0);
    out.forEach((v, x) => { next[x] += v * (1 - q); next[x + 1] += v * q; });
    out.splice(0, out.length, ...next);
  }
  return out;
};

/** Klucz z 0 … k − 1, remis → kolejność wejściowa: miejsce e = (wcześniejsze z kluczem ≤ v) + (późniejsze z kluczem < v). */
export function keyRangeExactMatrix(n: number, k: number): number[] {
  const m = new Array<number>(n * n).fill(0);
  for (let e = 0; e < n; e++) {
    for (let v = 0; v < k; v++) {
      const a = binomPmf(e, (v + 1) / k), b = binomPmf(n - 1 - e, v / k);
      a.forEach((pa, x) => b.forEach((pb, y) => { m[e * n + x + y] += (pa * pb) / k; }));
    }
  }
  return m;
}

/** Sortowanie przez scalanie z losową decyzją pół na pół przy każdym porównaniu: rozkład wszystkich wyników. */
function comparatorDist(a: readonly number[]): Map<string, { perm: number[]; p: number }> {
  const out = new Map<string, { perm: number[]; p: number }>();
  if (a.length <= 1) { out.set(a.join(','), { perm: a.slice(), p: 1 }); return out; }
  const mid = Math.floor(a.length / 2);
  const L = comparatorDist(a.slice(0, mid)), R = comparatorDist(a.slice(mid));
  for (const l of L.values()) for (const r of R.values()) {
    const merge = (i: number, j: number, acc: number[], p: number): void => {
      if (i === l.perm.length || j === r.perm.length) {
        const perm = [...acc, ...l.perm.slice(i), ...r.perm.slice(j)], key = perm.join(',');
        const old = out.get(key);
        out.set(key, { perm, p: (old?.p ?? 0) + p });
        return;
      }
      merge(i + 1, j, [...acc, l.perm[i]], p / 2);
      merge(i, j + 1, [...acc, r.perm[j]], p / 2);
    };
    merge(0, 0, [], l.p * r.p);
  }
  return out;
}

const exactCache = new Map<string, number[]>();
/** Dokładna macierz częstości (n ≤ 7). Klucz 32-bitowy: remis ma szansę rzędu n² / 2^32 — przyjmujemy równo. */
export function exactMatrix(method: Method, n: number, k = KEY_SMALL): number[] {
  const key = `${method}|${n}|${method === 'keyk' ? k : ''}`;
  const hit = exactCache.get(key);
  if (hit) return hit;
  let m: number[];
  if (method === 'naive') m = Array.from(naiveShuffleExactMatrix(n));
  else if (method === 'sattolo') m = Array.from({ length: n * n }, (_, c) => (Math.floor(c / n) === c % n ? 0 : 1 / (n - 1)));
  else if (method === 'keyk') m = keyRangeExactMatrix(n, k);
  else if (method === 'comparator') {
    m = new Array<number>(n * n).fill(0);
    for (const { perm, p } of comparatorDist(Array.from({ length: n }, (_, i) => i)).values()) perm.forEach((e, pos) => { m[e * n + pos] += p; });
  } else m = new Array<number>(n * n).fill(1 / n);
  exactCache.set(key, m);
  return m;
}

/** Liczba równie prawdopodobnych ścieżek (null — gdy ścieżki nie są równie prawdopodobne albo liczba za duża do sensownego zapisu). */
export function pathCount(method: Method, n: number, k = KEY_SMALL): number | null {
  if (method === 'fy') return factorial(n);
  if (method === 'naive') return n ** n;
  if (method === 'sattolo') return factorial(n - 1);
  if (method === 'keyk') return k ** n;
  return null;
}

export const maxDeviation = (m: readonly number[], n: number): number => Math.max(...m.map((v) => Math.abs(v - 1 / n)));
export const maxDiff = (a: readonly number[], b: readonly number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

/** Ile ścieżek tasowania naiwnego dostaje każde ułożenie (n ≤ 6): najmniej i najwięcej. */
let naiveRangeCache: { min: number; max: number } | null = null;
export function naivePathRange(): { min: number; max: number } {
  if (naiveRangeCache) return naiveRangeCache;
  const counts = new Map<string, number>();
  const a = INPUT.slice();
  const walk = (i: number): void => {
    if (i === N) { const k = a.join(''); counts.set(k, (counts.get(k) ?? 0) + 1); return; }
    for (let j = 0; j < N; j++) { [a[i], a[j]] = [a[j], a[i]]; walk(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  };
  walk(0);
  const v = [...counts.values()];
  naiveRangeCache = { min: Math.min(...v), max: Math.max(...v) };
  return naiveRangeCache;
}

// ───────── drzewo ścieżek dla 3 stref ─────────

export const TOY_N = 3;
export interface ToyTree { levels: number[]; leaves: number[][]; counts: Map<string, number> }
/** Wszystkie ścieżki tasowania 3 stref; `levels` — liczba wyników kolejnych losowań. */
export function toyTree(method: 'fy' | 'naive' | 'sattolo'): ToyTree {
  const bounds = method === 'naive' ? [TOY_N, TOY_N, TOY_N] : method === 'fy' ? [3, 2] : [2, 1];
  const leaves: number[][] = [];
  const walk = (d: number, a: number[]): void => {
    if (d === bounds.length) { leaves.push(a); return; }
    for (let j = 0; j < bounds[d]; j++) {
      const b = a.slice(), i = method === 'naive' ? d : TOY_N - 1 - d;
      [b[i], b[j]] = [b[j], b[i]];
      walk(d + 1, b);
    }
  };
  walk(0, [0, 1, 2]);
  const counts = new Map<string, number>();
  for (const l of leaves) counts.set(l.join(''), (counts.get(l.join('')) ?? 0) + 1);
  return { levels: bounds, leaves, counts };
}
/** Wszystkie 6 ułożeń 3 stref w stałej kolejności (do zestawienia pod drzewem). */
export const TOY_PERMS: readonly number[][] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
export const toyLabel = (perm: readonly number[]): string => perm.map((e) => nameOf(e)[0]).join('');

// ───────── symulacja ─────────

const simCache = new Map<string, number[][]>();
/** Skumulowane zliczenia (element × miejsce) po każdej z `parts` równych porcji przebiegów. */
export function simulateParts(method: Method, n: number, trials: number, parts: number, src: Uint32Source, k = KEY_SMALL): number[][] {
  const f = shuffler(method, k), out: number[][] = [];
  let acc = new Array<number>(n * n).fill(0);
  for (let s = 0; s < parts; s++) {
    const size = Math.round((trials * (s + 1)) / parts) - Math.round((trials * s) / parts);
    const c = positionFrequencies(f, n, size, src).counts;
    acc = acc.map((v, i) => v + c[i]);
    out.push(acc);
  }
  return out;
}
export function simulateCached(env: Env, stream: number, method: Method, n: number, trials: number, parts: number, k = KEY_SMALL): number[][] {
  const key = `${env.seed}|${stream}|${method}|${n}|${trials}|${parts}|${method === 'keyk' ? k : ''}`;
  let hit = simCache.get(key);
  if (!hit) {
    hit = simulateParts(method, n, trials, parts, env.rng(stream), k);
    if (simCache.size > 200) simCache.clear();
    simCache.set(key, hit);
  }
  return hit;
}
export const freqOf = (counts: readonly number[], trials: number): number[] => counts.map((c) => c / trials);
export const partTrials = (trials: number, parts: number, s: number): number => Math.round((trials * (s + 1)) / parts);

/** Zderzenie co najmniej dwóch kluczy przy n kluczach z k wartości (paradoks urodzin). */
export function tieChance(n: number, k: number): number {
  let none = 1;
  for (let i = 0; i < n; i++) none *= (k - i) / k;
  return 1 - none;
}
