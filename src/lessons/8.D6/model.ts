/**
 * Lekcja 8.D6 „Powtarzane pomiary i test Friedmana” — stałe, dane i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: tryb dokładny — 8 testerów × 3 buildy Areny, stała tabela (od ziarna zależą tylko tasowania w symulacji,
 * piaskownica, światy w pułapkach i w zadaniu 3).
 */
import { chi2QuantileUpper, fQuantileUpper } from '../../stats/dist';
import { friedmanTest, oneWayAnova, repeatedMeasuresAnova, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export const BUILDS = ['1.5', '1.6', '1.7'] as const;
/** Czas klatki (ms): wiersz = tester, kolumna = build. */
export const TIMES: ReadonlyArray<readonly number[]> = [
  [16.2, 15.3, 14.7],
  [17.2, 17.3, 16.2],
  [18.5, 17.5, 17.4],
  [19.6, 19.2, 18.2],
  [20.3, 19.8, 19.6],
  [22.1, 21.2, 20.3],
  [22.9, 22.5, 21.8],
  [24.9, 24.1, 23.9],
];
export const N = TIMES.length;
export const K = BUILDS.length;
export const ALPHA = 0.05;
export const RESAMPLES = 10_000;
/** Zakres osi czasu klatki w krokach (ms). */
export const Y_DOMAIN: [number, number] = [14, 26];

export interface Data {
  rows: number[][];
}
export const lessonData = (): Data => ({ rows: TIMES.map((r) => [...r]) });
export const rmTest = (d: Data): TestResult => repeatedMeasuresAnova(d.rows);
export const friedman = (d: Data): TestResult => friedmanTest(d.rows);
export const groupsTest = (d: Data): TestResult => oneWayAnova(Array.from({ length: K }, (_, j) => d.rows.map((r) => r[j])));

export const meanOf = (xs: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  return m / xs.length;
};
export const flat = (rows: ReadonlyArray<ArrayLike<number>>): Float64Array => {
  const k = rows[0].length;
  const x = new Float64Array(rows.length * k);
  rows.forEach((r, i) => { for (let j = 0; j < k; j++) x[i * k + j] = r[j]; });
  return x;
};

// ───────────────────────────── rozbicie sum kwadratów ─────────────────────────────

export interface Parts {
  n: number;
  k: number;
  grand: number;
  condMeans: number[];
  subjMeans: number[];
  ssTotal: number;
  ssSubj: number;
  ssCond: number;
  ssErr: number;
  dfCond: number;
  dfErr: number;
  F: number;
}

/** Wiersz = jednostka, kolumna = warunek (tablica płaska, wiersz po wierszu). */
export function partsOf(x: ArrayLike<number>, n: number, k: number): Parts {
  const condMeans = new Array<number>(k).fill(0);
  const subjMeans = new Array<number>(n).fill(0);
  let grand = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const v = x[i * k + j]; condMeans[j] += v / n; subjMeans[i] += v / k; grand += v / (n * k); }
  let ssTotal = 0;
  for (let i = 0; i < n * k; i++) ssTotal += (x[i] - grand) ** 2;
  const ssCond = n * condMeans.reduce((a, m) => a + (m - grand) ** 2, 0);
  const ssSubj = k * subjMeans.reduce((a, m) => a + (m - grand) ** 2, 0);
  const ssErr = ssTotal - ssCond - ssSubj;
  const dfCond = k - 1;
  const dfErr = (k - 1) * (n - 1);
  return { n, k, grand, condMeans, subjMeans, ssTotal, ssSubj, ssCond, ssErr, dfCond, dfErr, F: ssCond / dfCond / (ssErr / dfErr) };
}
export const partsOfRows = (rows: ReadonlyArray<ArrayLike<number>>): Parts => partsOf(flat(rows), rows.length, rows[0].length);

/** Analiza wariancji „dla grup” (8.D1) na tych samych danych: testerzy zignorowani. */
export function groupsF(p: Parts): { within: number; F: number; df2: number } {
  const within = p.ssSubj + p.ssErr;
  const df2 = p.n * p.k - p.k;
  return { within, df2, F: p.ssCond / p.dfCond / (within / df2) };
}

/** Jedno tasowanie: w każdym wierszu czasy mieszane między warunkami, wynik = F z powtarzanymi pomiarami (do symulacji karty). */
export function rowShuffleF(rows: ReadonlyArray<ArrayLike<number>>): (rng: Rng) => number {
  const n = rows.length;
  const k = rows[0].length;
  const p = partsOf(flat(rows), n, k);
  const y = new Float64Array(n * k);
  const col = new Float64Array(k);
  return (rng) => {
    col.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < k; j++) y[j] = rows[i][j];
      for (let j = k - 1; j > 0; j--) { const q = rng.int(0, j); const t = y[j]; y[j] = y[q]; y[q] = t; }
      for (let j = 0; j < k; j++) col[j] += y[j];
    }
    let ssC = 0;
    for (let j = 0; j < k; j++) ssC += (col[j] / n - p.grand) ** 2;
    ssC *= n;
    return ssC / p.dfCond / ((p.ssTotal - p.ssSubj - ssC) / p.dfErr);
  };
}

// ───────────────────────────── rangi i Friedman ─────────────────────────────

/** Rangi w jednym wierszu, 1 = najkrótszy czas (najszybszy build); remisy — rangi średnie. */
export function rowRanks(row: ArrayLike<number>): number[] {
  const k = row.length;
  const order = Array.from({ length: k }, (_, j) => j).sort((a, b) => row[a] - row[b]);
  const ranks = new Array<number>(k).fill(0);
  let s = 0;
  while (s < k) {
    let e = s + 1;
    while (e < k && row[order[e]] === row[order[s]]) e++;
    for (let q = s; q < e; q++) ranks[order[q]] = (s + 1 + e) / 2;
    s = e;
  }
  return ranks;
}
export const rankMatrix = (rows: ReadonlyArray<ArrayLike<number>>): number[][] => rows.map(rowRanks);
export const rankSums = (rows: ReadonlyArray<ArrayLike<number>>): number[] => {
  const sums = new Array<number>(rows[0].length).fill(0);
  for (const r of rankMatrix(rows)) r.forEach((v, j) => { sums[j] += v; });
  return sums;
};
/** Sumy rang z tablicy płaskiej bez alokacji (dane ciągłe — bez remisów); wynik trafia do `sums`. */
export function rankSumsFlat(x: ArrayLike<number>, n: number, k: number, sums: number[]): number[] {
  sums.fill(0);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    let r = 1;
    for (let l = 0; l < k; l++) if (x[i * k + l] < x[i * k + j]) r++;
    sums[j] += r;
  }
  return sums;
}
/** Q Friedmana z sum rang (bez poprawki na remisy; ciągłe dane remisów nie mają). */
export const friedmanQFromSums = (sums: readonly number[], n: number): number => {
  const k = sums.length;
  return (12 / (n * k * (k + 1))) * sums.reduce((a, s) => a + s * s, 0) - 3 * n * (k + 1);
};

/** Dokładne p Friedmana dla k = 3: wszystkie układy rang (6^n) — tylko dla małych n. */
export function exactFriedmanP(sums: readonly number[], n: number): number {
  const perms = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];
  const q0 = friedmanQFromSums(sums, n);
  let extreme = 0;
  const total = 6 ** n;
  for (let code = 0; code < total; code++) {
    const s = [0, 0, 0];
    let c = code;
    for (let i = 0; i < n; i++) { const p = perms[c % 6]; c = Math.floor(c / 6); s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
    if (friedmanQFromSums(s, n) >= q0 - 1e-9) extreme++;
  }
  return extreme / total;
}

// ───────────────────────────── sferyczność ─────────────────────────────

export interface PairVar { a: number; b: number; variance: number }
/** Wariancja różnic (kolumna a − kolumna b, przez liczbę testerów − 1) dla każdej pary warunków. */
export function pairVariances(x: ArrayLike<number>, n: number, k: number): PairVar[] {
  const out: PairVar[] = [];
  for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) {
    let m = 0;
    for (let i = 0; i < n; i++) m += (x[i * k + a] - x[i * k + b]) / n;
    let ss = 0;
    for (let i = 0; i < n; i++) ss += (x[i * k + a] - x[i * k + b] - m) ** 2;
    out.push({ a, b, variance: ss / (n - 1) });
  }
  return out;
}

// ───────────────────────────── światy (piaskownica, pułapki, zadanie 3) ─────────────────────────────

export const BASE_MS = 20;
export const NOISE_BASE = 0.3;
/** Rozrzut między testerami (ms) i uczenie się (ms na rundę) w światach pułapki 1. */
export const SD_SUBJ = 3;
export const LEARN_PER_ROUND = 0.3;
export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const STREAM_TRAP_LEARN = 11;
export const STREAM_TRAP_LEARN_WORLDS = 12;
export const STREAM_TRAP_DROP = 13;
export const STREAM_EXTRA = 7;

export interface World {
  n: number;
  k: number;
  /** Efekt każdego kolejnego buildu względem poprzedniego (ms; ujemny = szybszy). */
  step: number;
  sdSubj: number;
  sdNoise: number;
  /** Dodatkowa niezgodność testerów w ostatnim buildzie (odchylenie, ms). */
  extra: number;
  /** Uczenie się: każda kolejna runda zdejmuje tyle ms. */
  learn: number;
  random: boolean;
}

/** Jeden świat: tablica płaska n × k (wiersz = tester, kolumna = build), czas klatki w ms. */
export function drawWorld(w: World, rng: Rng): Float64Array {
  const x = new Float64Array(w.n * w.k);
  const pos = new Array<number>(w.k);
  for (let i = 0; i < w.n; i++) {
    const base = BASE_MS + w.sdSubj * rng.normal();
    for (let j = 0; j < w.k; j++) pos[j] = j;
    if (w.random) for (let j = w.k - 1; j > 0; j--) { const q = rng.int(0, j); const t = pos[j]; pos[j] = pos[q]; pos[q] = t; }
    for (let j = 0; j < w.k; j++) x[i * w.k + j] = base + w.step * j - w.learn * pos[j] + w.sdNoise * rng.normal() + (j === w.k - 1 ? w.extra * rng.normal() : 0);
  }
  return x;
}

const critMemo = new Map<string, number>();
const crit = (key: string, make: () => number): number => {
  let c = critMemo.get(key);
  if (c === undefined) { c = make(); critMemo.set(key, c); }
  return c;
};
export const critF = (df1: number, df2: number): number => crit(`F${df1}/${df2}`, () => fQuantileUpper(ALPHA, df1, df2));
export const critChi2 = (df: number): number => crit(`c${df}`, () => chi2QuantileUpper(ALPHA, df));

const COL = new Float64Array(32);
const FAST = { rm: 0, groups: 0 };
/** F z powtarzanymi pomiarami i F „dla grup” bez alokacji (k ≤ 32) — do tysięcy światów. Wynik jest wspólnym obiektem: czytaj od razu. */
export function fastF(x: ArrayLike<number>, n: number, k: number): { rm: number; groups: number } {
  COL.fill(0, 0, k);
  let sum = 0;
  let sumSq = 0;
  let rowSq = 0;
  for (let i = 0; i < n; i++) {
    let rs = 0;
    for (let j = 0; j < k; j++) { const v = x[i * k + j]; rs += v; COL[j] += v; sumSq += v * v; }
    sum += rs;
    rowSq += rs * rs;
  }
  const corr = (sum * sum) / (n * k);
  const ssTotal = sumSq - corr;
  const ssSubj = rowSq / k - corr;
  let colSq = 0;
  for (let j = 0; j < k; j++) colSq += COL[j] * COL[j];
  const ssCond = colSq / n - corr;
  FAST.rm = ssCond / (k - 1) / ((ssTotal - ssSubj - ssCond) / ((k - 1) * (n - 1)));
  FAST.groups = ssCond / (k - 1) / ((ssTotal - ssCond) / (n * k - k));
  return FAST;
}

export interface Alarms { rm: boolean; groups: boolean; friedman: boolean }
/** Co alarmuje w jednym świecie (poziom 5%): F z powtarzanymi pomiarami, F dla grup, Friedman. */
export function alarmsOf(x: ArrayLike<number>, n: number, k: number): Alarms {
  const f = fastF(x, n, k);
  const q = friedmanQFromSums(rankSumsFlat(x, n, k, new Array<number>(k)), n);
  return { rm: f.rm > critF(k - 1, (k - 1) * (n - 1)), groups: f.groups > critF(k - 1, n * k - k), friedman: q > critChi2(k - 1) };
}

/** Odsetki alarmów na wspólnych liczbach losowych dla kilku wartości dodatkowej niezgodności (zadanie 3). */
export const EXTRA_N = 8;
export const EXTRA_VALUES = [0, 0.5, 1, 1.5, 2];
export const EXTRA_WORLDS = 12_000;
export const EXTRA_THRESHOLD = 0.07;
export interface ExtraRates { rm: number[]; friedman: number[] }
export function extraRates(rng: Rng, worlds = EXTRA_WORLDS): ExtraRates {
  const rm = EXTRA_VALUES.map(() => 0);
  const fr = EXTRA_VALUES.map(() => 0);
  const noise = new Float64Array(EXTRA_N * K);
  const zx = new Float64Array(EXTRA_N);
  const x = new Float64Array(EXTRA_N * K);
  const sums = new Array<number>(K).fill(0);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < noise.length; i++) noise[i] = rng.normal();
    for (let i = 0; i < EXTRA_N; i++) zx[i] = rng.normal();
    EXTRA_VALUES.forEach((s, v) => {
      for (let i = 0; i < EXTRA_N; i++) for (let j = 0; j < K; j++) {
        x[i * K + j] = NOISE_BASE * noise[i * K + j] + (j === K - 1 ? s * zx[i] : 0);
      }
      if (fastF(x, EXTRA_N, K).rm > critF(K - 1, (K - 1) * (EXTRA_N - 1))) rm[v]++;
      if (friedmanQFromSums(rankSumsFlat(x, EXTRA_N, K, sums), EXTRA_N) > critChi2(K - 1)) fr[v]++;
    });
  }
  return { rm: rm.map((c) => c / worlds), friedman: fr.map((c) => c / worlds) };
}

// ───────────────────────────── pułapka 2: brak jednego pomiaru ─────────────────────────────

export const DROP_N = 80;
/** Prawdziwa zmiana czasu klatki w buildzie 1.7 względem 1.5 (ms). */
export const DROP_SHIFT = -0.6;
/** Rozrzut „ścinania się” 1.7 u testerów (ms) i próg, od którego tester nie kończy. */
export const DROP_SD = 1;
export const DROP_CUT = 1;
export interface DropData { diffs: number[]; stutter: number[] }
export function drawDrop(rng: Rng, n = DROP_N): DropData {
  const stutter = Array.from({ length: n }, () => DROP_SD * rng.normal());
  return { stutter, diffs: stutter.map((e) => DROP_SHIFT + e) };
}
