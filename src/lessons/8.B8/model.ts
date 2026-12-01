/**
 * Lekcja 8.B8 „Test Kołmogorowa–Smirnowa (2 próby)” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: te same 20 + 20 sesji Areny co w lekcji 1.8 (build 1.4 i 1.5, jeden pomiar czasu klatki na sesję).
 * D liczymy na licznikach schodków: odstęp |i × n − j × m| jest liczbą całkowitą, dzielimy raz przez m × n —
 * dzięki temu D z tasowania i D z danych porównują się dokładnie (remisy nie giną).
 * Wartość p: „wszystkie podziały” — szansa, że losowy podział posortowanych wartości na m i n da odstęp ≥ obserwowany;
 * przy remisach schodki porównujemy tylko na końcach grup równych wartości (dokładny test permutacyjny z miarą D),
 * bez remisów — wzór dokładny jak scipy.stats.ks_2samp(method='exact').
 */
import { kolmogorovSf, makeResult, type TestResult } from '../../stats/htest';
import { normalDist } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

export const B14: readonly number[] = [15, 13, 17, 41, 14, 16, 12, 18, 15, 22, 16, 19, 13, 24, 17, 15, 34, 14, 20, 18];
export const B15: readonly number[] = [19, 17, 21, 16, 20, 18, 22, 15, 19, 21, 17, 20, 18, 14, 22, 19, 16, 21, 18, 20];
export const BUILDS = ['1.4', '1.5'] as const;
export const ALPHA = 0.05;
export const FPS = 60;
export const BUDGET_MS = Math.round(10000 / FPS) / 10; // 16,7 ms
/** Sesje „długiego ogona” buildu 1.4 (wolniejsze niż 30 ms). */
export const TAIL_FROM_MS = 30;
export const RESAMPLES = 2000;
/** Przybliżenie granicy 5%: 1,36 × pierwiastek z (1 / n A + 1 / n B). */
export const C_APPROX = 1.36;
export const STREAM_WEEK = 3;
export const STREAM_POWER = 4;
export const STREAM_FRAMES = 5;

/** Świat „tydzień danych”: build 1.4 — długi ogon (przesunięta log-normalna), build 1.5 — dzwon; średnie równe. */
export const MEAN_MS = 18.65;
export const SD15 = 2.3;
export const SPREAD_RATIO = 2.3;
export const SIGMA_LN = 0.7;
export const WEEK_N = 100;
export const POWER_SIZES = [20, 50, 100, 200];
export const POWER_WORLDS = 1000;

/** Pułapka 3 / zadanie 3: klatki zamiast sesji (świat bez różnicy buildów). */
export const FRAME_VALUES = [1, 2, 5, 10, 50];
export const FRAME_SESSIONS = 20;
export const LEVEL_MEAN = 18;
export const LEVEL_SD = 1.5;
export const FRAME_SD = 2;
export const FRAME_WORLDS = 1000;
export const FRAME_THRESHOLD = 0.2;

export interface Data {
  b14: number[];
  b15: number[];
}

export const lessonData = (): Data => ({ b14: [...B14], b15: [...B15] });

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const sorted = (xs: ArrayLike<number>): Float64Array => Float64Array.from(xs).sort();

// ───────────────────────────── miara D ─────────────────────────────

export interface KsScan {
  m: number;
  n: number;
  /** Największy odstęp w jednostkach 1 / (m × n). */
  gap: number;
  d: number;
  /** Wszystkie wartości, przy których odstęp jest największy (rosnąco). */
  locations: number[];
  /** Kolejne różne wartości z licznikami „≤ x” w obu grupach. */
  points: Array<{ x: number; i: number; j: number }>;
}

/** Przejście po wszystkich różnych wartościach obu grup: liczniki schodków i największy odstęp. */
export function ksScan(aIn: ArrayLike<number>, bIn: ArrayLike<number>): KsScan {
  const a = sorted(aIn);
  const b = sorted(bIn);
  const m = a.length;
  const n = b.length;
  let i = 0;
  let j = 0;
  let gap = 0;
  let locations: number[] = [];
  const points: KsScan['points'] = [];
  while (i < m || j < n) {
    const x = j >= n || (i < m && a[i] <= b[j]) ? a[i] : b[j];
    while (i < m && a[i] === x) i++;
    while (j < n && b[j] === x) j++;
    points.push({ x, i, j });
    const g = Math.abs(i * n - j * m);
    if (g > gap) {
      gap = g;
      locations = [x];
    } else if (g === gap && gap > 0) locations.push(x);
  }
  return { m, n, gap, d: gap / (m * n), locations, points };
}

/** Szybkie D do tasowań (sortuje tablice w miejscu — tylko bufory robocze). */
export function ksDInPlace(a: Float64Array, b: Float64Array): number {
  a.sort();
  b.sort();
  const m = a.length;
  const n = b.length;
  let i = 0;
  let j = 0;
  let gap = 0;
  while (i < m || j < n) {
    const x = j >= n || (i < m && a[i] <= b[j]) ? a[i] : b[j];
    while (i < m && a[i] === x) i++;
    while (j < n && b[j] === x) j++;
    const g = Math.abs(i * n - j * m);
    if (g > gap) gap = g;
  }
  return gap / (m * n);
}

/** Licznik „ile wartości ≤ x” w tablicy posortowanej. */
export function countAtMost(sortedXs: ArrayLike<number>, x: number): number {
  let lo = 0;
  let hi = sortedXs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedXs[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// ───────────────────────────── świat bez efektu: wszystkie podziały ─────────────────────────────

/** Punkty kontroli przy remisach: po s wartościach (posortowanych) schodki porównujemy tylko na końcu grupy równych. */
export function tieChecks(aIn: ArrayLike<number>, bIn: ArrayLike<number>): Uint8Array {
  const pool = sorted([...Array.from(aIn), ...Array.from(bIn)]);
  const out = new Uint8Array(pool.length + 1);
  for (let s = 1; s <= pool.length; s++) out[s] = s === pool.length || pool[s] !== pool[s - 1] ? 1 : 0;
  return out;
}

export const hasTies = (checks: Uint8Array): boolean => checks.some((v, s) => s > 0 && v === 0);

/**
 * Szansa, że losowy podział m + n wartości da gdzieś odstęp |i × n − j × m| ≥ h (ścieżka przez kratkę).
 * `checks` — gdzie wolno porównać schodki (remisy); bez niego wszędzie (dane ciągłe, scipy exact).
 */
export function tailProb(m: number, n: number, h: number, checks?: Uint8Array): number {
  if (h <= 0) return 1;
  const row = new Float64Array(n + 1);
  for (let i = 0; i <= m; i++) {
    for (let j = 0; j <= n; j++) {
      let p: number;
      if (i === 0 && j === 0) p = 1;
      else {
        p = 0;
        if (i > 0) p += (row[j] * (m - i + 1)) / (m - i + 1 + n - j);
        if (j > 0) p += (row[j - 1] * (n - j + 1)) / (m - i + n - j + 1);
      }
      if ((checks === undefined || checks[i + j] === 1) && Math.abs(i * n - j * m) >= h) p = 0;
      row[j] = p;
    }
  }
  return Math.min(1, Math.max(0, 1 - row[n]));
}

const EXACT_LIMIT = 1e6;

/** Asymptotyczna wartość p (rozkład Kołmogorowa) dla D przy m i n sesjach. */
export const asymptoticP = (m: number, n: number, d: number): number => kolmogorovSf(Math.sqrt((m * n) / (m + n)) * d);

/** Szansa świata bez efektu na D ≥ d: dokładnie (z remisami, gdy `checks`), a dla bardzo dużych prób wzorem granicznym. */
export function pValueOf(m: number, n: number, gap: number, checks?: Uint8Array): { p: number; exact: boolean } {
  if (m * n <= EXACT_LIMIT) return { p: tailProb(m, n, gap, checks), exact: true };
  return { p: asymptoticP(m, n, gap / (m * n)), exact: false };
}

export interface Critical {
  d: number;
  gap: number;
  /** Szansa D ≥ granica w świecie bez efektu. */
  p: number;
  exact: boolean;
}

const CRIT = new Map<string, Critical>();
/** Granica dokładnie (szukanie po siatce) do 100 000 komórek kratki; dalej wzór graniczny — różnica w trzecim miejscu. */
const CRIT_EXACT_LIMIT = 1e5;

/** Granica 5%: najmniejsze możliwe D, którego szansa w świecie bez efektu ≤ alfa (dane ciągłe albo z remisami `checks`). */
export function critical(m: number, n: number, alpha = ALPHA, checks?: Uint8Array): Critical {
  const key = checks ? '' : `${m},${n},${alpha}`;
  const hit = key ? CRIT.get(key) : undefined;
  if (hit) return hit;
  let out: Critical;
  if (m * n > CRIT_EXACT_LIMIT) {
    let lo = 0.5;
    let hi = 3;
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (kolmogorovSf(mid) > alpha) lo = mid;
      else hi = mid;
    }
    const d = hi * Math.sqrt((m + n) / (m * n));
    out = { d, gap: d * m * n, p: alpha, exact: false };
  } else {
    const g = gcd(m, n);
    let lo = 1;
    let hi = (m * n) / g;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tailProb(m, n, mid * g, checks) <= alpha) hi = mid;
      else lo = mid + 1;
    }
    out = { d: (lo * g) / (m * n), gap: lo * g, p: tailProb(m, n, lo * g, checks), exact: true };
  }
  if (key) CRIT.set(key, out);
  return out;
}

/** Rozkład D ze wszystkich podziałów (z remisami): możliwe wartości i ich szanse. */
export function nullPmf(m: number, n: number, checks?: Uint8Array): Array<{ x: number; p: number }> {
  const g = gcd(m, n);
  const out: Array<{ x: number; p: number }> = [];
  let prev = 1;
  for (let k = 1; k <= (m * n) / g + 1; k++) {
    const t = k * g > m * n ? 0 : tailProb(m, n, k * g, checks);
    out.push({ x: ((k - 1) * g) / (m * n), p: prev - t });
    prev = t;
    if (t < 1e-9) break;
  }
  return out;
}

// ───────────────────────────── wynik testu karty ─────────────────────────────

/** Test karty: D, miejsce odstępu, p ze wszystkich podziałów (z remisami) i p wzorem dla danych ciągłych. */
export function ksResult(a: ArrayLike<number>, b: ArrayLike<number>): TestResult {
  const s = ksScan(a, b);
  const checks = tieChecks(a, b);
  const ties = hasTies(checks);
  const tied = pValueOf(s.m, s.n, s.gap, checks);
  const formulaP = pValueOf(s.m, s.n, s.gap);
  return makeResult({
    test: 'ks-2samp',
    name: 'Kołmogorowa–Smirnowa (2 próby)',
    statistic: s.d,
    statisticName: 'D',
    pValue: tied.p,
    method: ties ? 'exact-permutation' : 'exact',
    effects: [{ key: 'D', name: 'największy odstęp schodków', value: s.d }],
    steps: [
      { key: 'gap', label: 'największy odstęp liczników (|i × n − j × m|)', value: s.gap },
      { key: 'location', label: 'pierwsza wartość z największym odstępem', value: s.locations[0] ?? NaN },
      { key: 'pFormula', label: 'p wzorem dla danych ciągłych', value: formulaP.p },
    ],
    warnings: ties ? ['Remisy: p ze wszystkich podziałów z remisami; wzór dla danych ciągłych jest zbyt ostrożny.'] : [],
  });
}

export const ksTest = (d: Data): TestResult => ksResult(d.b14, d.b15);
export const formulaPOf = (r: TestResult): number => r.steps.find((s) => s.key === 'pFormula')!.value as number;

// ───────────────────────────── świat „tydzień danych” ─────────────────────────────

export type Shape = 'dzwon' | 'ogon';

const LN_SD = Math.sqrt(Math.expm1(SIGMA_LN * SIGMA_LN) * Math.exp(SIGMA_LN * SIGMA_LN));
const LN_MEAN = Math.exp((SIGMA_LN * SIGMA_LN) / 2);

/** Szum standaryzowany: dzwon albo przesunięta log-normalna (średnia 0, odchylenie 1, długi prawy ogon). */
export const shaped = (z: number, shape: Shape): number => (shape === 'dzwon' ? z : (Math.exp(SIGMA_LN * z) - LN_MEAN) / LN_SD);

export function drawGroup(n: number, mean: number, sd: number, shape: Shape, rng: Rng): number[] {
  return Array.from({ length: n }, () => mean + sd * shaped(rng.normal(), shape));
}

/** Tydzień danych: najpierw sesje 1.4 (długi ogon), potem 1.5 (dzwon) z tego samego generatora. */
export function weekData(rng: Rng, n14 = WEEK_N, n15 = WEEK_N): Data {
  return { b14: drawGroup(n14, MEAN_MS, SPREAD_RATIO * SD15, 'ogon', rng), b15: drawGroup(n15, MEAN_MS, SD15, 'dzwon', rng) };
}

/** Opis generatora 1.4 słowami: przesunięcie + część losowa o medianie… */
export const WEEK_TAIL_MEDIAN = (SPREAD_RATIO * SD15) / LN_SD;
export const WEEK_TAIL_SHIFT = MEAN_MS - WEEK_TAIL_MEDIAN * LN_MEAN;

const STD = normalDist(0, 1);
export const cdf14 = (x: number): number => (x <= WEEK_TAIL_SHIFT ? 0 : STD.cdf(Math.log((x - WEEK_TAIL_SHIFT) / WEEK_TAIL_MEDIAN) / SIGMA_LN));
export const cdf15 = (x: number): number => STD.cdf((x - MEAN_MS) / SD15);

/** Prawdziwa odległość schodków obu generatorów (bez losowania): największa różnica dystrybuant i jej miejsce. */
export const TRUE_GAP: { d: number; at: number } = (() => {
  let best = { d: 0, at: 0 };
  for (let k = 0; k <= 35000; k++) {
    const x = 10 + k / 1000;
    const d = Math.abs(cdf14(x) - cdf15(x));
    if (d > best.d) best = { d, at: x };
  }
  return best;
})();

/** Odsetek światów, w których KS wykrywa różnicę (D ≥ granica 5% dla danych ciągłych), dla każdej liczebności z `sizes`. */
export function detectRates(rng: Rng, sizes: number[] = POWER_SIZES, worlds = POWER_WORLDS): number[] {
  const max = Math.max(...sizes);
  const hits = sizes.map(() => 0);
  const crits = sizes.map((n) => critical(n, n).gap / (n * n));
  for (let w = 0; w < worlds; w++) {
    const d = weekData(rng, max, max);
    sizes.forEach((n, k) => {
      if (ksDInPlace(Float64Array.from(d.b14.slice(0, n)), Float64Array.from(d.b15.slice(0, n))) >= crits[k] - 1e-12) hits[k]++;
    });
  }
  return hits.map((h) => h / worlds);
}

const POWER_MEMO = new Map<number, number[]>();
export function powerFor(seed: number, rng: () => Rng): number[] {
  let r = POWER_MEMO.get(seed);
  if (!r) {
    r = detectRates(rng());
    POWER_MEMO.set(seed, r);
  }
  return r;
}

// ───────────────────────────── klatki zamiast sesji ─────────────────────────────

/** Jedna próba „po klatkach”: 20 + 20 sesji bez różnicy buildów, każda sesja daje `perSession` klatek wokół swojego poziomu. */
export function frameSample(rng: Rng, perSession: number): { a: number[]; b: number[] } {
  const group = (): number[] => {
    const out: number[] = [];
    for (let s = 0; s < FRAME_SESSIONS; s++) {
      const level = rng.normal(LEVEL_MEAN, LEVEL_SD);
      for (let f = 0; f < perSession; f++) out.push(level + rng.normal(0, FRAME_SD));
    }
    return out;
  };
  return { a: group(), b: group() };
}

// Szybkie D dla symulacji „po klatkach”: czasy zamienione na klucze całkowite (krok ok. 0,000 004 ms — remisy praktycznie
// niemożliwe, D jak na liczbach rzeczywistych) i sortowane pozycyjnie; ok. 4 razy szybciej niż sort() tablicy liczb.
const KEY_BITS = 24;
const RADIX_BITS = 8;
const RADIX = 1 << RADIX_BITS;
const RADIX_MIN = 150; // krótsze tablice: zwykłe sort() (zerowanie liczników kosztuje więcej niż samo sortowanie)
const KEY_LO = -14;
const KEY_SCALE = (1 << KEY_BITS) / 64;
const keyOf = (v: number): number => Math.min((1 << KEY_BITS) - 1, Math.max(0, Math.round((v - KEY_LO) * KEY_SCALE)));

function radixSort(a: Uint32Array, tmp: Uint32Array, counts: Uint32Array): void {
  const n = a.length;
  let src = a;
  let dst = tmp;
  for (let shift = 0; shift < KEY_BITS; shift += RADIX_BITS) {
    counts.fill(0);
    for (let i = 0; i < n; i++) counts[(src[i] >>> shift) & (RADIX - 1)]++;
    let acc = 0;
    for (let c = 0; c < RADIX; c++) {
      const v = counts[c];
      counts[c] = acc;
      acc += v;
    }
    for (let i = 0; i < n; i++) {
      const v = src[i];
      dst[counts[(v >>> shift) & (RADIX - 1)]++] = v;
    }
    const t = src;
    src = dst;
    dst = t;
  }
  if (src !== a) a.set(src.subarray(0, n));
}

/** D dla dwóch tablic już posortowanych rosnąco (remisy obsłużone jak w ksDInPlace). */
function ksDSorted(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const m = a.length;
  const n = b.length;
  let i = 0;
  let j = 0;
  let gap = 0;
  while (i < m || j < n) {
    const x = j >= n || (i < m && a[i] <= b[j]) ? a[i] : b[j];
    while (i < m && a[i] === x) i++;
    while (j < n && b[j] === x) j++;
    const g = Math.abs(i * n - j * m);
    if (g > gap) gap = g;
  }
  return gap / (m * n);
}

/** Odsetek fałszywych alarmów KS (D ≥ granica 5% dla tylu „niezależnych” wartości) dla każdego ustawienia FRAME_VALUES — wspólne liczby losowe. */
export function frameAlarmRates(rng: Rng, worlds = FRAME_WORLDS): number[] {
  const maxK = Math.max(...FRAME_VALUES);
  const hits = FRAME_VALUES.map(() => 0);
  const crits = FRAME_VALUES.map((k) => critical(FRAME_SESSIONS * k, FRAME_SESSIONS * k).d);
  const levels = new Float64Array(2 * FRAME_SESSIONS);
  const noise = new Float64Array(2 * FRAME_SESSIONS * maxK);
  const bufA = FRAME_VALUES.map((k) => new Uint32Array(FRAME_SESSIONS * k));
  const bufB = FRAME_VALUES.map((k) => new Uint32Array(FRAME_SESSIONS * k));
  const tmp = new Uint32Array(FRAME_SESSIONS * maxK);
  const counts = new Uint32Array(RADIX);
  // Box–Muller daje dwie niezależne liczby z jednej pary losowań (cos i sin) — połowa wywołań generatora (czas inicjalizacji zadania).
  const fillNormal = (out: Float64Array, mean: number, sdv: number): void => {
    for (let i = 0; i < out.length; i += 2) {
      const r = sdv * Math.sqrt(-2 * Math.log(1 - rng.float()));
      const t = 2 * Math.PI * rng.float();
      out[i] = mean + r * Math.cos(t);
      if (i + 1 < out.length) out[i + 1] = mean + r * Math.sin(t);
    }
  };
  for (let w = 0; w < worlds; w++) {
    fillNormal(levels, LEVEL_MEAN, LEVEL_SD);
    fillNormal(noise, 0, FRAME_SD);
    FRAME_VALUES.forEach((k, idx) => {
      const a = bufA[idx];
      const b = bufB[idx];
      for (let s = 0; s < FRAME_SESSIONS; s++) {
        for (let f = 0; f < k; f++) {
          a[s * k + f] = keyOf(levels[s] + noise[s * maxK + f]);
          b[s * k + f] = keyOf(levels[FRAME_SESSIONS + s] + noise[(FRAME_SESSIONS + s) * maxK + f]);
        }
      }
      if (a.length >= RADIX_MIN) {
        radixSort(a, tmp, counts);
        radixSort(b, tmp, counts);
      } else {
        a.sort();
        b.sort();
      }
      if (ksDSorted(a, b) >= crits[idx] - 1e-12) hits[idx]++;
    });
  }
  return hits.map((h) => h / worlds);
}
