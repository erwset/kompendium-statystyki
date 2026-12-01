/**
 * Lekcja 8.B1 „Test permutacyjny (dwie grupy)” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane: 8 + 8 stałych sesji Warsztatu (specyfikacja); test dokładny = wszystkie 12 870 podziałów (exactPermutationTest).
 * Światy pułapek i zadania 3 liczone tu na wspólnych liczbach losowych.
 */
import { sampleStandardGamma } from '../../stats/dist';
import { makeResult, type TestResult } from '../../stats/htest';
import { exactPermutationTest, permutationTest } from '../../stats/permutation';
import { medianSorted, percentileSorted } from '../../stats/describe';
import { choose } from '../../stats/prob';
import type { Rng } from '../../stats/rng';

export const BEFORE = [19.4, 20.1, 20.6, 21.0, 21.5, 22.1, 22.8, 24.6];
export const AFTER = [16.8, 17.3, 17.9, 18.4, 18.9, 19.5, 20.3, 33.0];
export const BUILD = '1.5';
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
export const BOOT_RESAMPLES = 4_000;
/** Docelowa szerokość koszyka histogramu (ms); faktyczna dobrana tak, by granice ogona wypadły na krawędziach koszyków. */
export const BIN_TARGET = 0.25;

export type MeasureId = 'mediana' | 'srednia' | 'ucinana' | 'p90';
export const MEASURES: Record<MeasureId, { name: string; gen: string; acc: string }> = {
  mediana: { name: 'mediana', gen: 'median', acc: 'medianę' },
  srednia: { name: 'średnia', gen: 'średnich', acc: 'średnią' },
  ucinana: { name: 'średnia ucinana 10%', gen: 'średnich ucinanych', acc: 'średnią ucinaną' },
  p90: { name: '90. percentyl', gen: '90. percentyli', acc: '90. percentyl' },
};
export const TRIM = 0.1;

export interface Data {
  before: number[];
  after: number[];
  measure: MeasureId;
}

/** Miara jednej grupy na tablicy roboczej (wolno ją sortować w miejscu). */
export function measureFn(m: MeasureId): (xs: Float64Array) => number {
  switch (m) {
    case 'mediana':
      return (xs) => medianSorted(xs.sort());
    case 'p90':
      return (xs) => percentileSorted(xs.sort(), 90);
    case 'ucinana':
      return (xs) => {
        xs.sort();
        const cut = Math.floor(TRIM * xs.length);
        let s = 0;
        for (let i = cut; i < xs.length - cut; i++) s += xs[i];
        return s / (xs.length - 2 * cut);
      };
    default:
      return (xs) => {
        let s = 0;
        for (let i = 0; i < xs.length; i++) s += xs[i];
        return s / xs.length;
      };
  }
}
export const statOf = (xs: ArrayLike<number>, m: MeasureId): number => measureFn(m)(Float64Array.from(xs));

export interface PermDetails {
  diffs: Float64Array;
  extreme: number;
  total: number;
}

const memo = new Map<string, TestResult>();
/** Test permutacyjny dokładny (wszystkie podziały), dwustronnie: |różnica| ≥ |zaobserwowana|. Wynik zapamiętany. */
export function exactTest(before: readonly number[], after: readonly number[], m: MeasureId): TestResult {
  const key = `${m}|${before.join(',')}|${after.join(',')}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const p = exactPermutationTest(before, after, { statistic: measureFn(m), maxPartitions: 300_000 });
  const details: PermDetails = { diffs: p.diffs, extreme: p.extreme, total: p.resamples };
  const r = makeResult({
    test: 'permutation-exact',
    name: 'permutacyjny dokładny',
    statistic: p.observed,
    statisticName: 'różnica',
    pValue: p.pValue,
    estimate: p.observed,
    method: 'exact',
    steps: [],
    details: details as unknown as Record<string, unknown>,
  });
  if (memo.size > 40) memo.clear(); // piaskownica tworzy wiele zestawów danych
  memo.set(key, r);
  return r;
}
export const detailsOf = (r: TestResult): PermDetails => r.details as unknown as PermDetails;
export const cardTest = (d: Data): TestResult => exactTest(d.before, d.after, d.measure);
export const lessonData = (measure: MeasureId): Data => ({ before: [...BEFORE], after: [...AFTER], measure });

/** Wyniki na danych lekcji dla obu miar (niezależnie od przełącznika). */
export const MEDIAN_RESULT = exactTest(BEFORE, AFTER, 'mediana');
export const MEAN_RESULT = exactTest(BEFORE, AFTER, 'srednia');

/** Pary (po, przed): ile razy sesja „po” krótsza, ile remisów, ile wszystkich. */
export function pairs(before: readonly number[], after: readonly number[]): { less: number; ties: number; all: number } {
  let less = 0;
  let ties = 0;
  for (const a of after) for (const b of before) {
    if (a < b) less++;
    else if (a === b) ties++;
  }
  return { less, ties, all: before.length * after.length };
}

export interface Bins {
  start: number;
  width: number;
  counts: number[];
  /** Granice ogonów: wartości poniżej tL albo powyżej tR są co najmniej tak skrajne jak wynik. */
  tL: number;
  tR: number;
  total: number;
}

const tolOf = (obs: number): number => 1e-9 * Math.max(1, Math.abs(obs));
export const isExtremeDiff = (v: number, obs: number): boolean => Math.abs(v) >= Math.abs(obs) - tolOf(obs);

/**
 * Koszyki histogramu różnic: granice ogonów wypadają dokładnie między wartościami skrajnymi a nieskrajnymi,
 * więc słupek jest w całości „skrajny” albo w całości „nie”. Szerokość ≈ BIN_TARGET.
 */
export function binsOf(diffs: ArrayLike<number>, obs: number, target = BIN_TARGET): Bins {
  let lo = Infinity;
  let hi = -Infinity;
  let maxL = -Infinity;
  let minR = Infinity;
  let minN = Infinity;
  let maxN = -Infinity;
  const a = Math.abs(obs);
  for (let i = 0; i < diffs.length; i++) {
    const v = diffs[i];
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
    if (isExtremeDiff(v, obs)) {
      if (v < 0) maxL = Math.max(maxL, v);
      else minR = Math.min(minR, v);
    } else {
      minN = Math.min(minN, v);
      maxN = Math.max(maxN, v);
    }
  }
  let tL: number;
  let tR: number;
  if (!Number.isFinite(minN)) {
    tL = -target / 2;
    tR = target / 2;
  } else {
    tL = Number.isFinite(maxL) ? (maxL + minN) / 2 : Math.min(minN, -a) - target / 2;
    tR = Number.isFinite(minR) ? (maxN + minR) / 2 : Math.max(maxN, a) + target / 2;
  }
  const k = Math.max(1, Math.round((tR - tL) / target));
  const width = (tR - tL) / k;
  const start = tL - width * Math.max(0, Math.ceil((tL - lo) / width - 1e-9));
  const nb = Math.floor((hi - start) / width) + 1;
  const counts = new Array<number>(nb).fill(0);
  for (let i = 0; i < diffs.length; i++) counts[Math.min(nb - 1, Math.max(0, Math.floor((diffs[i] - start) / width)))]++;
  return { start, width, counts, tL, tR, total: diffs.length };
}

/** Koszyki pierwszych `k` różnic (animacja wyliczania), w tych samych koszykach co całość. */
export function partialCounts(b: Bins, diffs: ArrayLike<number>, k: number): number[] {
  const out = new Array<number>(b.counts.length).fill(0);
  const n = b.counts.length;
  for (let i = 0; i < Math.min(k, diffs.length); i++) out[Math.min(n - 1, Math.max(0, Math.floor((diffs[i] - b.start) / b.width)))]++;
  return out;
}

/** Ile różnic spośród pierwszych k jest co najmniej tak skrajnych. */
export function extremeAmong(diffs: ArrayLike<number>, obs: number, k: number): number {
  let e = 0;
  for (let i = 0; i < Math.min(k, diffs.length); i++) if (isExtremeDiff(diffs[i], obs)) e++;
  return e;
}

/** Najmniejsza możliwa dwustronna wartość p testu dokładnego przy równych grupach: 2 / liczba podziałów. */
export const minExactP = (nBefore: number, nAfter: number): number => (nBefore === nAfter ? 2 : 1) / choose(nBefore + nAfter, nAfter);

// ───────────────────────────── zadanie 3 i pułapka 2: różne rozrzuty ─────────────────────────────

export const SPREAD_RATIOS = [1, 1.5, 2, 3];
export const SPREAD_N_BEFORE = 24;
export const SPREAD_N_AFTER = 8;
export const SPREAD_EQUAL = 16;
export const SPREAD_WORLDS = 4_000;
export const SPREAD_EQUAL_WORLDS = 2_000;
export const SPREAD_SHUFFLES = 400;
export const SPREAD_THRESHOLD = 0.13;
export const STREAM_SPREAD = 21;

/** Losowe podziały (numery jednostek „po”) — wspólne dla wszystkich światów i ustawień. */
export function randomSubsets(rng: Rng, n: number, k: number, count: number): Int32Array {
  const out = new Int32Array(count * k);
  const order = new Int32Array(n);
  for (let s = 0; s < count; s++) {
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = 0; i < k; i++) {
      const j = rng.int(i, n - 1);
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
      out[s * k + i] = order[i];
    }
  }
  return out;
}

/**
 * Światy bez efektu: „przed” nBefore sesji z odchyleniem 1, „po” nAfter sesji z odchyleniem r (dla każdego r z SPREAD_RATIOS,
 * te same liczby losowe), miara średnia, test permutacyjny z `shuffles` losowymi tasowaniami. Wynik: odsetek alarmów (p < 5%).
 */
export function spreadRates(rng: Rng, nBefore: number, nAfter: number, worlds = SPREAD_WORLDS, shuffles = SPREAD_SHUFFLES): number[] {
  const n = nBefore + nAfter;
  const subs = randomSubsets(rng, n, nAfter, shuffles);
  const z = new Float64Array(n);
  const partB = new Float64Array(shuffles);
  const partA = new Float64Array(shuffles);
  const alarms = SPREAD_RATIOS.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    let sumB = 0;
    let sumA = 0;
    for (let i = 0; i < n; i++) {
      z[i] = rng.normal();
      if (i < nBefore) sumB += z[i];
      else sumA += z[i];
    }
    for (let s = 0; s < shuffles; s++) {
      let pb = 0;
      let pa = 0;
      for (let i = 0; i < nAfter; i++) {
        const u = subs[s * nAfter + i];
        if (u < nBefore) pb += z[u];
        else pa += z[u];
      }
      partB[s] = pb;
      partA[s] = pa;
    }
    SPREAD_RATIOS.forEach((r, k) => {
      const tot = sumB + r * sumA;
      const obs = (r * sumA) / nAfter - sumB / nBefore;
      const tol = tolOf(obs);
      let ext = 0;
      for (let s = 0; s < shuffles; s++) {
        const sa = partB[s] + r * partA[s];
        if (Math.abs(sa / nAfter - (tot - sa) / nBefore) >= Math.abs(obs) - tol) ext++;
      }
      if ((ext + 1) / (shuffles + 1) < ALPHA) alarms[k]++;
    });
  }
  return alarms.map((a) => a / worlds);
}

/** Wyniki offline (numpy, 2 000 światów × 400 tasowań — specyfikacja; przeliczone: 4 000 światów, 5 ziaren, rozrzut ±1 pkt proc.). */
export const SPREAD_REF = { unequal: [0.05, 0.105, 0.146, 0.216], equal: [0.046, 0.044, 0.053, 0.059] };

// ───────────────────────────── pułapka 1: wybór miary po wyniku ─────────────────────────────

export const GAMMA_BASE_MS = 20;
export const GAMMA_SHAPE = 2;
export const GAMMA_SCALE = 1.5;
export const PICK_N = 8;
export const PICK_WORLDS = 1_000;
export const PICK_SHUFFLES = 300;
export const PICK_MEASURES: MeasureId[] = ['srednia', 'mediana', 'p90'];
/** Wyniki offline (numpy, 3 × 3 000 światów × 300 tasowań): sama mediana 4,7%, najmniejsze p z trzech miar 6,7%. */
export const PICK_REF = { median: 0.047, minOfThree: 0.067 };

export const gammaSession = (rng: Rng): number => GAMMA_BASE_MS + GAMMA_SCALE * sampleStandardGamma(rng, GAMMA_SHAPE);

/** Jeden świat bez efektu (8 + 8 sesji): wartości p trzech miar na wspólnych podziałach `subs` (numery „po”). */
export const pickWorld = (rng: Rng, subs: Int32Array, shuffles = PICK_SHUFFLES): number[] =>
  pickPs(Array.from({ length: 2 * PICK_N }, () => gammaSession(rng)), subs, shuffles);

/** Wartości p trzech miar dla sesji x (pierwsze PICK_N = „przed”, reszta = „po”). */
export function pickPs(x: readonly number[], subs: Int32Array, shuffles = PICK_SHUFFLES): number[] {
  const n = x.length;
  const inAfter = new Uint8Array(n);
  const a = new Float64Array(PICK_N);
  const b = new Float64Array(PICK_N);
  return PICK_MEASURES.map((m) => {
    const f = measureFn(m);
    const obs = f(Float64Array.from(x.slice(PICK_N))) - f(Float64Array.from(x.slice(0, PICK_N)));
    let ext = 0;
    for (let s = 0; s < shuffles; s++) {
      inAfter.fill(0);
      for (let i = 0; i < PICK_N; i++) inAfter[subs[s * PICK_N + i]] = 1;
      let ia = 0;
      let ib = 0;
      for (let i = 0; i < n; i++) {
        if (inAfter[i]) a[ia++] = x[i];
        else b[ib++] = x[i];
      }
      if (isExtremeDiff(f(a) - f(b), obs)) ext++;
    }
    return (ext + 1) / (shuffles + 1);
  });
}

// ───────────────────────────── piaskownica ─────────────────────────────

export const BASE_MS = 21.5;
export const BASE_SD = 1.5;
export const STUTTER_MS = 12;
export const EXACT_MAX = 200_000;
export const WORLD_EXACT_MAX = 5_000;
export const WORLD_SHUFFLES = 300;
export const SANDBOX_WORLDS = 1_000;

export interface SandboxSettings {
  n: number;
  ratioN: number;
  shift: number;
  stutter: number;
  spread: number;
}

/** Sesje piaskownicy: „przed” n × ratioN, „po” n; czas 21,5 ms ± 1,5, po: + przesunięcie, rozrzut × spread; część sesji z serią przycięć (+12 ms). */
export function sandboxData(rng: Rng, s: SandboxSettings): { before: number[]; after: number[] } {
  const one = (shift: number, sd: number): number => {
    const v = BASE_MS + shift + sd * rng.normal() + (rng.bool(s.stutter) ? STUTTER_MS : 0);
    return Math.round(Math.max(5, v) * 10) / 10;
  };
  const before = Array.from({ length: s.n * s.ratioN }, () => one(0, BASE_SD));
  const after = Array.from({ length: s.n }, () => one(s.shift, BASE_SD * s.spread));
  return { before, after };
}

export interface SandboxTest {
  observed: number;
  diffs: Float64Array;
  extreme: number;
  pValue: number;
  exact: boolean;
  partitions: number;
}

/** Test piaskownicy: dokładny, gdy wybrano „wszystkie podziały” i jest ich ≤ maxExact; inaczej losowe tasowania. */
export function sandboxTest(before: number[], after: number[], m: MeasureId, wantExact: boolean, shuffles: number, rng: Rng, maxExact = EXACT_MAX): SandboxTest {
  const partitions = choose(before.length + after.length, after.length);
  if (wantExact && partitions <= maxExact) {
    const r = exactTest(before, after, m);
    const d = detailsOf(r);
    return { observed: r.statistic, diffs: d.diffs, extreme: d.extreme, pValue: r.pValue, exact: true, partitions };
  }
  const r = permutationTest(before, after, { rng, resamples: shuffles, statistic: measureFn(m) });
  return { observed: r.observed, diffs: r.diffs, extreme: r.extreme, pValue: r.pValue, exact: false, partitions };
}
