/**
 * Lekcja 8.B12 „Test dokładny Fishera” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane stałe (te same co zadanie 3 w 8.B11): Tunel, nowa fizyka kolizji, 1 / 10 awarii przed i 6 / 10 po.
 * Od ziarna zależą tylko tasowania (symulacja karty, piaskownica).
 */
import { binomialPmf } from '../../stats/dist';
import { diffProportionsCI } from '../../stats/estimate';
import { chiSquareIndependence, fisherExact, type Alternative, type TestResult } from '../../stats/htest';
import { choose } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { logChoose } from '../../stats/special';

export const N_BEFORE = 10;
export const K_BEFORE = 1;
export const N_AFTER = 10;
export const K_AFTER = 6;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
/** Świat bez efektu (krok 6, pułapki, zadanie 2): szansa awarii w obu grupach. */
export const NULL_CHANCE = 0.3;
/** Liczby sesji na grupę w kroku 6, pułapkach i zadaniu 2. */
export const GROUP_SIZES = [10, 20, 40, 80];
/** Próg zadania 2: odsetek fałszywych alarmów Fishera co najmniej tyle. */
export const TASK_THRESHOLD = 0.02;
/** Warunek przybliżenia chi-kwadrat (8.B11). */
export const MIN_EXPECTED = 5;
/** Tolerancja względna reguły „nie bardziej prawdopodobne” (jak scipy). */
export const REL_TOL = 1e-7;
export const STREAM_SANDBOX = 5;

export interface Data {
  kBefore: number;
  nBefore: number;
  kAfter: number;
  nAfter: number;
}
export type Table = [[number, number], [number, number]];

export const LESSON: Data = { kBefore: K_BEFORE, nBefore: N_BEFORE, kAfter: K_AFTER, nAfter: N_AFTER };
export const lessonData = (): Data => ({ ...LESSON });
/** Tabela: wiersze przed / po, kolumny awaria / bez awarii. */
export const tableOf = (d: Data): Table => [[d.kBefore, d.nBefore - d.kBefore], [d.kAfter, d.nAfter - d.kAfter]];
export const crashes = (d: Data): number => d.kBefore + d.kAfter;
export const total = (d: Data): number => d.nBefore + d.nAfter;

/** Test karty. 'less' = mniej awarii w grupie przed, czyli „po więcej awarii” (strona scipy). */
export const fisher = (d: Data, alt: Alternative = 'two-sided'): TestResult => fisherExact(tableOf(d), alt);
export const chiP = (d: Data, correction = false): number => chiSquareIndependence(tableOf(d), { correction }).pValue;

export interface TableRow {
  /** awarie w grupie przed */
  k: number;
  /** liczba podziałów sesji dających tę tabelę: C(awarie, k) × C(bez awarii, przed − k) */
  ways: number;
  /** szansa tabeli w świecie bez efektu */
  prob: number;
  /** należy do ogona (szansa nie większa niż zaobserwowanej) */
  tail: boolean;
}

/** Wszystkie tabele o tych samych sumach wierszy i kolumn (rozkład hipergeometryczny). */
export function allTables(d: Data): TableRow[] {
  const K = crashes(d);
  const N = total(d);
  const lo = Math.max(0, d.nBefore - (N - K));
  const hi = Math.min(K, d.nBefore);
  const logAll = logChoose(N, d.nBefore);
  const rows: TableRow[] = [];
  for (let k = lo; k <= hi; k++) {
    const prob = Math.exp(logChoose(K, k) + logChoose(N - K, d.nBefore - k) - logAll);
    rows.push({ k, ways: choose(K, k) * choose(N - K, d.nBefore - k), prob, tail: false });
  }
  const obs = rows.find((r) => r.k === d.kBefore)?.prob ?? 0;
  for (const r of rows) r.tail = r.prob <= obs * (1 + REL_TOL);
  return rows;
}

/** Liczba wszystkich podziałów sesji na grupy (dokładna dla N do ok. 50). */
export const allSplits = (d: Data): number => choose(total(d), d.nBefore);

/** Jedno tasowanie etykiet: ile z K awarii trafia do grupy przed, gdy losowo wybieramy jej sesje. */
export function shuffleK(d: Data, rng: Rng): number {
  let k = 0;
  let remK = crashes(d);
  let remN = total(d);
  for (let i = 0; i < d.nBefore && remK > 0; i++) {
    if (rng.float() * remN < remK) {
      k++;
      remK--;
    }
    remN--;
  }
  return k;
}

// ───────────────────────────── p dla wszystkich tabel n1 + n2 (do odsetków fałszywych alarmów) ─────────────────────────────

/** Dla każdej pary wyników (a awarii przed, b po): p dwustronne i jednostronne Fishera. Indeks a × (n2 + 1) + b. */
interface ExactGrid {
  n1: number;
  n2: number;
  two: Float64Array;
  less: Float64Array;
  greater: Float64Array;
}
const gridMemo = new Map<string, ExactGrid>();

export function exactGrid(n1: number, n2: number): ExactGrid {
  const key = `${n1}/${n2}`;
  const hit = gridMemo.get(key);
  if (hit) return hit;
  const size = (n1 + 1) * (n2 + 1);
  const g: ExactGrid = { n1, n2, two: new Float64Array(size).fill(1), less: new Float64Array(size).fill(1), greater: new Float64Array(size).fill(1) };
  const N = n1 + n2;
  for (let c = 1; c < N; c++) {
    const lo = Math.max(0, c - n2);
    const hi = Math.min(c, n1);
    const logAll = logChoose(N, n1);
    const pmf: number[] = [];
    for (let a = lo; a <= hi; a++) pmf.push(Math.exp(logChoose(c, a) + logChoose(N - c, n1 - a) - logAll));
    let cum = 0;
    const cdf = pmf.map((p) => (cum += p));
    for (let a = lo; a <= hi; a++) {
      const i = a - lo;
      let two = 0;
      for (const p of pmf) if (p <= pmf[i] * (1 + REL_TOL)) two += p;
      const idx = a * (n2 + 1) + (c - a);
      g.two[idx] = Math.min(1, two);
      g.less[idx] = Math.min(1, cdf[i]);
      g.greater[idx] = Math.min(1, cum - (i > 0 ? cdf[i - 1] : 0));
    }
  }
  gridMemo.set(key, g);
  return g;
}

/** Rzeczywisty odsetek alarmów (p < ALPHA) przy szansie awarii `chance` w obu grupach — dokładnie, wszystkie pary wyników. */
export function actualAlpha(n1: number, n2: number, chance: number, pOf: (a: number, b: number) => number): number {
  const w1 = Array.from({ length: n1 + 1 }, (_, a) => binomialPmf(a, n1, chance));
  const w2 = Array.from({ length: n2 + 1 }, (_, b) => binomialPmf(b, n2, chance));
  let sum = 0;
  for (let a = 0; a <= n1; a++) for (let b = 0; b <= n2; b++) if (pOf(a, b) < ALPHA) sum += w1[a] * w2[b];
  return sum;
}

const alphaMemo = new Map<string, number>();
function memo(key: string, f: () => number): number {
  let v = alphaMemo.get(key);
  if (v === undefined) {
    v = f();
    alphaMemo.set(key, v);
  }
  return v;
}

export type AlphaTest = 'fisher' | 'chi' | 'boschloo' | 'oneFixed' | 'oneAfter';

/** Rzeczywisty odsetek fałszywych alarmów testu przy n1 + n2 sesjach (świat bez efektu, szansa `chance`). */
export function falseAlarms(test: AlphaTest, n1: number, n2: number, chance = NULL_CHANCE): number {
  return memo(`${test}/${n1}/${n2}/${chance}`, () => {
    const g = exactGrid(n1, n2);
    const at = (a: number, b: number): number => a * (n2 + 1) + b;
    switch (test) {
      case 'fisher':
        return actualAlpha(n1, n2, chance, (a, b) => g.two[at(a, b)]);
      case 'oneFixed':
        return actualAlpha(n1, n2, chance, (a, b) => g.less[at(a, b)]);
      case 'oneAfter':
        return actualAlpha(n1, n2, chance, (a, b) => Math.min(g.less[at(a, b)], g.greater[at(a, b)]));
      case 'chi':
        return actualAlpha(n1, n2, chance, (a, b) => (a + b === 0 || a + b === n1 + n2 ? 1 : chiP({ kBefore: a, nBefore: n1, kAfter: b, nAfter: n2 })));
      case 'boschloo': {
        const p = boschlooGrid(n1, n2);
        return actualAlpha(n1, n2, chance, (a, b) => p[at(a, b)]);
      }
    }
  });
}

// ───────────────────────────── test Boschloo (dokładny bez warunku na sumę awarii) ─────────────────────────────

/** Siatka szans awarii, po której szukamy najgorszego przypadku. */
const NUISANCE = Array.from({ length: 499 }, (_, i) => (i + 1) / 500);

/**
 * p Boschloo dla jednej strony, dla wszystkich tabel: miara = p jednostronne Fishera; p = największa (po wspólnej szansie awarii)
 * szansa tabel o mierze nie większej niż zaobserwowana. Jak scipy.stats.boschloo_exact z kolumnami = grupy.
 */
function boschlooSide(n1: number, n2: number, stat: Float64Array): Float64Array {
  const order = Array.from(stat.keys()).sort((i, j) => stat[i] - stat[j]);
  const out = new Float64Array(stat.length);
  // last[r]: ostatnia pozycja (po posortowaniu) z miarą ≤ miara[r] × (1 + REL_TOL)
  const last = new Int32Array(order.length);
  for (let r = order.length - 1; r >= 0; r--) {
    last[r] = r === order.length - 1 || stat[order[r + 1]] > stat[order[r]] * (1 + REL_TOL) ? r : last[r + 1];
  }
  const cum = new Float64Array(order.length);
  for (const pi of NUISANCE) {
    const w1 = Array.from({ length: n1 + 1 }, (_, a) => binomialPmf(a, n1, pi));
    const w2 = Array.from({ length: n2 + 1 }, (_, b) => binomialPmf(b, n2, pi));
    let s = 0;
    for (let r = 0; r < order.length; r++) {
      const i = order[r];
      s += w1[Math.floor(i / (n2 + 1))] * w2[i % (n2 + 1)];
      cum[r] = s;
    }
    for (let r = 0; r < order.length; r++) {
      const v = cum[last[r]];
      if (v > out[order[r]]) out[order[r]] = v;
    }
  }
  return out;
}

const boschMemo = new Map<string, Float64Array>();
/** p Boschloo dwustronne (2 × mniejsze z jednostronnych, najwyżej 1) dla wszystkich tabel n1 + n2. */
export function boschlooGrid(n1: number, n2: number): Float64Array {
  const key = `${n1}/${n2}`;
  const hit = boschMemo.get(key);
  if (hit) return hit;
  const g = exactGrid(n1, n2);
  const less = boschlooSide(n1, n2, g.less);
  const greater = boschlooSide(n1, n2, g.greater);
  const two = less.map((v, i) => Math.min(1, 2 * Math.min(v, greater[i])));
  boschMemo.set(key, two);
  return two;
}

export const boschlooP = (d: Data): number => boschlooGrid(d.nBefore, d.nAfter)[d.kBefore * (d.nAfter + 1) + d.kAfter];

// ───────────────────────────── wielkość efektu ─────────────────────────────

export interface Effect {
  shareBefore: number;
  shareAfter: number;
  /** różnica po − przed (ułamek) i przedział Newcombe'a */
  diff: number;
  lower: number;
  upper: number;
  /** ryzyko względne po / przed; iloraz szans po / przed */
  rr: number;
  or: number;
}

export function effectOf(d: Data): Effect {
  const ci = diffProportionsCI(d.kBefore, d.nBefore, d.kAfter, d.nAfter, LEVEL, 'newcombe');
  const sB = d.kBefore / d.nBefore;
  const sA = d.kAfter / d.nAfter;
  const [[a, b], [c, e]] = tableOf(d);
  return { shareBefore: sB, shareAfter: sA, diff: ci.estimate, lower: ci.lower, upper: ci.upper, rr: sB > 0 ? sA / sB : NaN, or: e * a > 0 ? (c * b) / (e * a) : NaN };
}

/** Najmniejsza liczebność oczekiwana tabeli. */
export function minExpected(d: Data): number {
  const t = tableOf(d);
  const N = total(d);
  const cols = [t[0][0] + t[1][0], t[0][1] + t[1][1]];
  const rows = [d.nBefore, d.nAfter];
  return Math.min(...rows.flatMap((r) => cols.map((c) => (r * c) / N)));
}
