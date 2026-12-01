/**
 * Lekcja 8.A4 „Test Wilcoxona rangowanych znaków” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (10 sesji Holu ze specyfikacji, odchylenia od normy w dziesiątych częściach ms); losowe są
 * tylko: odpowiednik symulacyjny (strumień szablonu), piaskownica, pułapka 1 i zadanie 3 (światy ładowań).
 */
import { ranks } from '../../stats/describe';
import { normalQuantile, normalSf } from '../../stats/dist';
import { wilcoxonExactCounts, wilcoxonSignedRank, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS } from '../../world';

export const REFERENCE_MS = BASE_FRAME_MS;
export const ALPHA = 0.05;
export const RESAMPLES = 100_000;
export const OUTLIER_BIG_MS = 90;

/** Odchylenia od normy w dziesiątych ms (liczby całkowite — bez błędów zaokrągleń): sesje 12,9; 13,4; … ; 21,5 ms. */
const DEVIATION_TENTHS = [4, 9, -3, 12, 7, 16, -6, 10, 21, 90] as const;
export const DEVIATIONS: readonly number[] = DEVIATION_TENTHS.map((v) => v / 10);
export const N = DEVIATIONS.length;

export interface Data {
  deviations: number[];
}

export const lessonData = (): Data => ({ deviations: [...DEVIATIONS] });

/** Czas sesji z odchylenia (norma + odchylenie), jedno miejsce po przecinku. */
export const sessionMs = (dev: number): number => Math.round((REFERENCE_MS + dev) * 10) / 10;

/** Test karty: Wilcoxon względem zera (dane to już odchylenia od normy). */
export const wilcoxon = (d: Data): TestResult => wilcoxonSignedRank(d.deviations, 0);

// ───────────────────────────── rangi i sumy ─────────────────────────────

export interface RankRow {
  /** Numer sesji w kolejności danych. */
  index: number;
  dev: number;
  /** Odległość od normy (wartość bezwzględna odchylenia). */
  dist: number;
  /** Miejsce odległości w szeregu od najmniejszej (remisy: średnia ranga). */
  rank: number;
}

/** Wiersze z rangami odległości, w kolejności danych; odchylenia równe zero pomijamy (jak test). */
export function rankRows(devs: readonly number[]): RankRow[] {
  const rows = devs.map((dev, index) => ({ index, dev })).filter((r) => r.dev !== 0);
  const rk = ranks(rows.map((r) => Math.abs(r.dev)));
  return rows.map((r, i) => ({ index: r.index, dev: r.dev, dist: Math.abs(r.dev), rank: rk[i] }));
}

/** Wiersze ułożone od najmniejszej odległości (kolejność rang). */
export const byRank = (rows: readonly RankRow[]): RankRow[] => [...rows].sort((a, b) => a.rank - b.rank || a.index - b.index);

export interface RankSums {
  n: number;
  total: number;
  wMinus: number;
  wPlus: number;
}

export function rankSums(devs: readonly number[]): RankSums {
  const rows = rankRows(devs);
  const n = rows.length;
  const total = (n * (n + 1)) / 2;
  let wMinus = 0;
  for (const r of rows) if (r.dev < 0) wMinus += r.rank;
  return { n, total, wMinus, wPlus: total - wMinus };
}

// ───────────────────────────── świat bez efektu ─────────────────────────────

/** Rozkład sumy rang ujemnych dla n rang bez remisów: szansa każdej sumy 0…n(n+1)/2. */
export function nullPmf(n: number): Array<{ x: number; p: number }> {
  const counts = wilcoxonExactCounts(n);
  const all = 2 ** n;
  return Array.from(counts, (c, x) => ({ x, p: c / all }));
}

/** Układy znaków, w których suma rang ujemnych nie przekracza `limit` — jako zestawy rang z minusem (od najmniejszej sumy). */
export function smallArrangements(n: number, limit: number): number[][] {
  const out: number[][] = [];
  const walk = (next: number, left: number, chosen: number[]): void => {
    out.push(chosen);
    for (let r = next; r <= n && r <= left; r++) walk(r + 1, left - r, [...chosen, r]);
  };
  walk(1, limit, []);
  const sum = (s: number[]): number => s.reduce((a, b) => a + b, 0);
  return out.sort((a, b) => sum(a) - sum(b) || a.length - b.length || a[0] - b[0]);
}

/** Dwustronne p z rachunku dokładnego: 2 × (układy z sumą ≤ w) / 2^n (dla mniejszej z dwóch sum). */
export function exactTwoSidedP(n: number, wMinus: number): number {
  const total = (n * (n + 1)) / 2;
  const low = Math.min(wMinus, total - wMinus);
  const counts = wilcoxonExactCounts(n);
  let cum = 0;
  for (let w = 0; w <= low; w++) cum += counts[w];
  return Math.min(1, (2 * cum) / 2 ** n);
}

export interface NormalApprox {
  mean: number;
  sd: number;
  z: number;
  p: number;
}

/** Przybliżenie dzwonem dla sumy rang ujemnych (bez poprawki na ciągłość, jak scipy). */
export function normalApprox(n: number, wMinus: number): NormalApprox {
  const mean = (n * (n + 1)) / 4;
  const sd = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24);
  const z = (wMinus - mean) / sd;
  return { mean, sd, z, p: Math.min(1, 2 * normalSf(Math.abs(z))) };
}

/** Jedno losowanie układu znaków: każda ranga dostaje minus z szansą ½; wynik = suma rang ujemnych rozmyta o mniej niż pół jednostki. */
export function signFlipDraw(rankList: readonly number[]): (rng: Rng) => number {
  const rk = Float64Array.from(rankList);
  return (rng) => {
    let s = 0;
    for (let i = 0; i < rk.length; i++) if (rng.float() < 0.5) s += rk[i];
    return s + rng.float() - 0.5;
  };
}

// ───────────────────────────── pseudomediana ─────────────────────────────

/** Wszystkie średnie par (i ≤ j), w tym „sesja sama ze sobą”, od najmniejszej. */
export function walshAverages(devs: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < devs.length; i++) for (let j = i; j < devs.length; j++) out.push((devs[i] + devs[j]) / 2);
  return out.sort((a, b) => a - b);
}

/** Pseudomediana: środkowa ze wszystkich średnich par (liczba średnich n(n+1)/2). */
export function pseudomedian(devs: readonly number[]): number {
  const w = walshAverages(devs);
  const k = w.length;
  return k % 2 === 1 ? w[(k - 1) / 2] : (w[k / 2 - 1] + w[k / 2]) / 2;
}

export const meanOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

export function medianOf(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const k = s.length;
  return k % 2 === 1 ? s[(k - 1) / 2] : (s[k / 2 - 1] + s[k / 2]) / 2;
}

/** Odchylenie standardowe z próby (przez liczbę sesji − 1) — do oceny rozrzutu przy teście t. */
export function sampleSd(xs: readonly number[]): number {
  const m = meanOf(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Dane z jedną zamienioną sesją: największe odchylenie zastąpione podaną wartością. */
export function withOutlier(devs: readonly number[], value: number): number[] {
  const k = devs.reduce((best, v, i) => (v > devs[best] ? i : best), 0);
  return devs.map((v, i) => (i === k ? value : v));
}

// ───────────────────────────── szybkie testy do światów ─────────────────────────────

const EXACT_MAX = 50;
const Z_CRIT = normalQuantile(1 - ALPHA / 2);
const exactCritical = new Map<number, number>();

/** Największa suma c, dla której dwustronne p dokładne jest poniżej ALPHA (−1, gdy żadna). */
function criticalSum(n: number): number {
  let c = exactCritical.get(n);
  if (c === undefined) {
    const counts = wilcoxonExactCounts(n);
    const all = 2 ** n;
    let cum = 0;
    c = -1;
    for (let w = 0; w < counts.length; w++) {
      cum += counts[w];
      if ((2 * cum) / all < ALPHA) c = w;
      else break;
    }
    exactCritical.set(n, c);
  }
  return c;
}

let negBuf = new Float64Array(256);
let posBuf = new Float64Array(256);

/** Suma rang ujemnych i liczba odchyleń różnych od zera — bez alokacji (dwa posortowane zbiory i scalanie). Bez remisów. */
export function signedRankStats(d: ArrayLike<number>): { wMinus: number; n: number } {
  if (negBuf.length < d.length) {
    negBuf = new Float64Array(d.length);
    posBuf = new Float64Array(d.length);
  }
  let a = 0;
  let b = 0;
  for (let i = 0; i < d.length; i++) {
    const v = d[i];
    if (v < 0) negBuf[a++] = -v;
    else if (v > 0) posBuf[b++] = v;
  }
  const neg = negBuf.subarray(0, a).sort();
  const pos = posBuf.subarray(0, b).sort();
  let j = 0;
  let wMinus = 0;
  for (let k = 0; k < a; k++) {
    while (j < b && pos[j] < neg[k]) j++;
    wMinus += k + 1 + j;
  }
  return { wMinus, n: a + b };
}

/** Czy suma rang ujemnych `wMinus` przy `n` odchyleniach różnych od zera daje p poniżej ALPHA (dokładnie do 50 odchyleń, potem dzwon). */
export function alarmFromSum(wMinus: number, n: number): boolean {
  if (n === 0) return false;
  const total = (n * (n + 1)) / 2;
  if (n <= EXACT_MAX) return Math.min(wMinus, total - wMinus) <= criticalSum(n);
  return Math.abs(normalApprox(n, wMinus).z) > Z_CRIT;
}

/** Czy test Wilcoxona na odchyleniach `d` daje p poniżej ALPHA. */
export function wilcoxonAlarm(d: ArrayLike<number>): boolean {
  const { wMinus, n } = signedRankStats(d);
  return alarmFromSum(wMinus, n);
}

/** Suma rang ujemnych z dwóch rosnących list odległości (ujemnych i dodatnich), bez remisów. */
function mergedNegativeSum(neg: ArrayLike<number>, pos: ArrayLike<number>): number {
  let j = 0;
  let w = 0;
  for (let k = 0; k < neg.length; k++) {
    while (j < pos.length && pos[j] < neg[k]) j++;
    w += k + 1 + j;
  }
  return w;
}

// ───────────────────────────── długi ogon: pułapka 1 i zadanie 3 ─────────────────────────────

export const TAIL_N = 100;
export const TAIL_MEDIAN_S = 3;
export const TAIL_SIGMAS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9] as const;
export const TAIL_WORLDS = 5000;
/** Próg zadania 3 — w połowie między odsetkami przy rozrzucie 0,4 i 0,5 (zob. raport: przy 15% odpowiedź zależałaby od ziarna). */
export const TAIL_THRESHOLD = 0.17;
export const STREAM_TAIL = 7;

export interface TailRates {
  /** Odsetek alarmów na surowych czasach dla każdego rozrzutu z `sigmas`. */
  raw: number[];
  /** Odsetek alarmów po zlogarytmowaniu (te same światy; logarytm nie zależy od rozrzutu). */
  log: number;
}

/**
 * Światy bez efektu: `n` czasów ładowania log-normalnych o medianie dokładnie równej normie (TAIL_MEDIAN_S).
 * Wspólne liczby losowe: jedne i te same losowania dla każdego rozrzutu.
 * Odchylenie sesji od normy = czas − norma; po zlogarytmowaniu odchylenie = rozrzut × losowanie (symetryczne).
 */
export function tailRates(rng: Rng, n: number, sigmas: readonly number[], worlds: number): TailRates {
  const z = new Float64Array(n);
  const negZ = new Float64Array(n);
  const posZ = new Float64Array(n);
  const negT = new Float64Array(n);
  const posT = new Float64Array(n);
  const raw = sigmas.map(() => 0);
  let log = 0;
  for (let w = 0; w < worlds; w++) {
    let a = 0;
    let b = 0;
    for (let i = 0; i < n; i++) {
      z[i] = rng.normal();
      if (z[i] < 0) negZ[a++] = -z[i];
      else posZ[b++] = z[i];
    }
    // czasy rosną z losowaniem, więc kolejność odległości w obrębie znaku nie zależy od rozrzutu — sortujemy raz na świat
    const na = negZ.subarray(0, a).sort();
    const pb = posZ.subarray(0, b).sort();
    if (alarmFromSum(mergedNegativeSum(na, pb), n)) log++;
    for (let k = 0; k < sigmas.length; k++) {
      const s = sigmas[k];
      for (let i = 0; i < a; i++) negT[i] = 1 - Math.exp(-s * na[i]);
      for (let i = 0; i < b; i++) posT[i] = Math.exp(s * pb[i]) - 1;
      if (alarmFromSum(mergedNegativeSum(negT.subarray(0, a), posT.subarray(0, b)), n)) raw[k]++;
    }
  }
  return { raw: raw.map((c) => c / worlds), log: log / worlds };
}

/** Jeden świat ładowań: czasy w sekundach. */
export function drawLoads(rng: Rng, n: number, sigma: number): number[] {
  return Array.from({ length: n }, () => TAIL_MEDIAN_S * Math.exp(sigma * rng.normal()));
}

// ───────────────────────────── piaskownica ─────────────────────────────

export const SAND_SCALE_MS = 1.5;
export const STUTTER_MS = 8;

export interface SandboxWorld {
  n: number;
  /** Przesunięcie mediany odchyleń (ms). */
  shift: number;
  /** Kształt: 0 = dzwon, więcej = dłuższy ogon w prawo (rozrzut logarytmu). */
  sigma: number;
  /** Udział sesji z serią przycięć (dokładają stałą wartość do odchylenia). */
  stutter: number;
}

/**
 * Odchylenia sesji od normy: przesunięcie + szum o skali SAND_SCALE_MS i medianie zero
 * (dzwon albo przesunięty log-normalny — długi ogon w prawo), część sesji z dodatkiem STUTTER_MS.
 */
export function drawDeviations(rng: Rng, w: SandboxWorld): number[] {
  const out: number[] = [];
  for (let i = 0; i < w.n; i++) {
    const z = rng.normal();
    const noise = w.sigma > 0 ? (SAND_SCALE_MS * (Math.exp(w.sigma * z) - 1)) / w.sigma : SAND_SCALE_MS * z;
    const hit = rng.float() < w.stutter;
    out.push(w.shift + noise + (hit ? STUTTER_MS : 0));
  }
  return out;
}
