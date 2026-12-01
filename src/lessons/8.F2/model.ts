/**
 * Lekcja 8.F2 „Testy korelacji Spearmana i Kendalla” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: 12 stałych sesji Holu (gracze w strefie × średni czas klatki), sesja 5 z doczytywaniem tekstur.
 * Od ziarna zależą tylko: tasowania (krok 3 — szablon, krok 5 — S Kendalla), światy zadania 3, piaskownica i pokaz pułapki 1.
 */
import { ranks } from '../../stats/describe';
import { normalSf, tPdf, tQuantile, tSf } from '../../stats/dist';
import { kendallTest, pearsonTest, spearmanTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { generateRelatedPair } from '../../world';

export const X_PLAYERS = [4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26] as const;
export const Y_MS = [15.1, 15.6, 16.0, 17.4, 38.0, 18.6, 19.3, 19.0, 20.2, 20.6, 21.4, 21.1] as const;
export const N = X_PLAYERS.length;
/** Sesja z doczytywaniem tekstur (indeks od 0; w tekstach „sesja 5”). */
export const ODD = 4;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
export const S_RESAMPLES = 10_000;
export const STREAM_S = 3;
export const STREAM_SANDBOX = 4;
export const STREAM_SHUFFLE = 5;
export const STREAM_WORLDS = 6;
export const STREAM_TRAP = 7;
export const STREAM_HUMP = 8;

export interface Data {
  x: number[];
  y: number[];
}

export const lessonData = (): Data => ({ x: [...X_PLAYERS], y: [...Y_MS] });
export const spearmanOf = (d: Data): TestResult => spearmanTest(d.x, d.y);
export const kendallOf = (d: Data): TestResult => kendallTest(d.x, d.y);
export const pearsonOf = (d: Data): TestResult => pearsonTest(d.x, d.y);
export const withoutOdd = (d: Data): Data => ({ x: d.x.filter((_, i) => i !== ODD), y: d.y.filter((_, i) => i !== ODD) });

/** Liczba par: liczba × (liczba − 1) / 2. */
export const pairCount = (n: number): number => (n * (n - 1)) / 2;
/** Rozrzut S w świecie losowej kolejności (bez remisów): pierwiastek z (n × (n − 1) × (2n + 5) / 18). */
export const sSpreadSquared = (n: number): number => (n * (n - 1) * (2 * n + 5)) / 18;
export const sSpread = (n: number): number => Math.sqrt(sSpreadSquared(n));

export interface Pair {
  i: number;
  j: number;
  /** +1 zgodna, −1 niezgodna, 0 remis. */
  sign: number;
}

/** Wszystkie pary (i < j) z ich znakiem; C — zgodne, D — niezgodne, S = C − D. */
export function pairsOf(x: ArrayLike<number>, y: ArrayLike<number>): { pairs: Pair[]; C: number; D: number; S: number } {
  const pairs: Pair[] = [];
  let C = 0;
  let D = 0;
  for (let i = 0; i < x.length; i++) {
    for (let j = i + 1; j < x.length; j++) {
      const s = Math.sign((x[j] - x[i]) * (y[j] - y[i]));
      pairs.push({ i, j, sign: s });
      if (s > 0) C++;
      else if (s < 0) D++;
    }
  }
  return { pairs, C, D, S: C - D };
}

/** Rangi i różnice rang (rangi x − rangi y), suma kwadratów różnic. */
export function rankDiffs(d: Data): { rx: number[]; ry: number[]; diff: number[]; sumD2: number } {
  const rx = Array.from(ranks(d.x));
  const ry = Array.from(ranks(d.y));
  const diff = rx.map((v, i) => v - ry[i]);
  return { rx, ry, diff, sumD2: diff.reduce((a, v) => a + v * v, 0) };
}

/** Odporny wzór Spearmana bez remisów: 1 − 6 × suma kwadratów różnic rang / (n × (n² − 1)). */
export const rhoShortcut = (sumD2: number, n: number): number => 1 - (6 * sumD2) / (n * (n * n - 1));

/** t z korelacji: r × pierwiastek((n − 2) / (1 − r²)); dwustronne p z rozkładu t. */
export const tOfR = (r: number, n: number): number => r * Math.sqrt((n - 2) / (1 - r * r));
export const pOfR = (r: number, n: number): number => Math.min(1, 2 * tSf(Math.abs(tOfR(r, n)), n - 2));
/** Granica 5% (dwustronnie) dla |r| przy n parach. */
export function rCrit(n: number): number {
  const t = tQuantile(1 - ALPHA / 2, n - 2);
  return t / Math.sqrt(t * t + n - 2);
}
/** z Kendalla i dwustronne p z dzwonu. */
export const zOfS = (S: number, n: number): number => S / sSpread(n);
export const pOfZ = (z: number): number => Math.min(1, 2 * normalSf(Math.abs(z)));

/** Gęstość korelacji w świecie bez związku (n par): gęstość t przeniesiona na skalę r. */
export function rNullPdf(r: number, n: number): number {
  if (Math.abs(r) >= 1) return 0;
  const df = n - 2;
  const q = 1 - r * r;
  return (tPdf(r * Math.sqrt(df / q), df) * Math.sqrt(df)) / q ** 1.5;
}

/** Tasowanie Fishera–Yatesa w miejscu. */
function shuffleInPlace(a: Float64Array | number[], rng: Rng): void {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
}

/** Przygotowanie tasowania rang dla danych: jedno tasowanie rang y → korelacja rang (rho). */
export function rankShuffle(d: Data): (rng: Rng) => number {
  const rx = ranks(d.x);
  const ry = ranks(d.y);
  const n = rx.length;
  const m = (n + 1) / 2;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (rx[i] - m) ** 2;
    syy += (ry[i] - m) ** 2;
  }
  const norm = Math.sqrt(sxx * syy);
  const yc = Float64Array.from(ry, (v) => v - m);
  return (rng) => {
    shuffleInPlace(yc, rng);
    let s = 0;
    for (let i = 0; i < n; i++) s += (rx[i] - m) * yc[i];
    return s / norm;
  };
}

/** Krok 5: S Kendalla z `count` tasowań kolumny czasów klatki. counts[D] = ile tasowań dało D par niezgodnych (S = pary − 2D). */
export function sShuffles(d: Data, rng: Rng, count = S_RESAMPLES): { counts: number[]; extreme: number; total: number } {
  const n = d.x.length;
  const total = pairCount(n);
  const obs = Math.abs(pairsOf(d.x, d.y).S);
  const y = Float64Array.from(d.y);
  const counts = new Array<number>(total + 1).fill(0);
  let extreme = 0;
  for (let k = 0; k < count; k++) {
    shuffleInPlace(y, rng);
    let D = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if ((d.x[j] - d.x[i]) * (y[j] - y[i]) < 0) D++;
    counts[D]++;
    if (Math.abs(total - 2 * D) >= obs) extreme++;
  }
  return { counts, extreme, total: count };
}

// ───────────────────────────── krok 6: doczytywanie przy 4 graczach ─────────────────────────────

/** Sesja z doczytywaniem przeniesiona na najmniejszą liczbę graczy; sesja 5 dostaje zwykły czas. */
export const MOVED_TO = 0;
export const MOVED_Y = 16.9;
export function movedData(): Data {
  const y: number[] = [...Y_MS];
  y[MOVED_TO] = Y_MS[ODD];
  y[ODD] = MOVED_Y;
  return { x: [...X_PLAYERS], y };
}

// ───────────────────────────── zadanie 3: garb ─────────────────────────────

export const HUMP_N = 30;
export const HUMP_X = [2, 40] as const;
export const HUMP_SLOPE = 0.15;
export const HUMP_NOISE = 1.5;
export const HUMP_BASE = 20;
export const HUMP_POS = [40, 34, 30, 26, 21];
export const HUMP_WORLDS = 10_000;
export const HUMP_THRESHOLD = 0.5;
export const HUMP_ANSWER = 26;

/** Czas klatki w świecie z garbem: rośnie o HUMP_SLOPE ms na gracza do garbu, potem maleje w tym samym tempie. */
export const humpMs = (x: number, hump: number): number => HUMP_BASE - HUMP_SLOPE * Math.abs(x - hump);

/**
 * Odsetek światów, w których test Spearmana (p < 5%, wzór t) wykrywa związek — dla każdego położenia garbu,
 * na tych samych liczbach losowych (ta sama liczba graczy i szum w każdym świecie).
 */
export function humpRates(rng: Rng, worlds = HUMP_WORLDS): number[] {
  const n = HUMP_N;
  const crit = rCrit(n);
  const m = (n + 1) / 2;
  const syy = (n * (n * n - 1)) / 12; // rangi czasu klatki bez remisów (szum ciągły) — suma kwadratów odchyleń stała
  const hits = HUMP_POS.map(() => 0);
  const x = new Float64Array(n);
  const e = new Float64Array(n);
  const y = new Float64Array(n);
  const order = new Int32Array(n);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < n; i++) {
      x[i] = rng.int(HUMP_X[0], HUMP_X[1]);
      e[i] = rng.normal(0, HUMP_NOISE);
    }
    const rx = ranks(x); // remisy w liczbie graczy — średnie rangi
    let sxx = 0;
    for (let i = 0; i < n; i++) sxx += (rx[i] - m) ** 2;
    const norm = Math.sqrt(sxx * syy);
    HUMP_POS.forEach((h, k) => {
      for (let i = 0; i < n; i++) {
        y[i] = humpMs(x[i], h) + e[i];
        // sortowanie przez wstawianie indeksów po y (30 elementów — szybciej niż sort z porównywarką)
        let j = i - 1;
        while (j >= 0 && y[order[j]] > y[i]) {
          order[j + 1] = order[j];
          j--;
        }
        order[j + 1] = i;
      }
      let s = 0;
      for (let r = 0; r < n; r++) s += (rx[order[r]] - m) * (r + 1 - m);
      if (Math.abs(s / norm) > crit) hits[k]++;
    });
  }
  return hits.map((h) => h / worlds);
}

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 1: 200 sesji, prawdziwa korelacja (dzwon) 0,5. */
export const TRAP_N = 200;
export const TRAP_R = 0.5;
export const PAIR = { xMean: 15, xSd: 5, yMean: 20, ySd: 2.3 } as const;

export function trapPairs(rng: Rng): Data {
  const p = generateRelatedPair({ n: TRAP_N, shape: 'linear', strength: TRAP_R, ...PAIR }, rng);
  return { x: Array.from(p.x), y: Array.from(p.y) };
}

/** Pułapka 2: 25 sesji QA wzdłuż Tunelu (zestaw z 8.F3): pozycja co 4 m, czas klatki z garbem w środku. */
export const TUNNEL_X = Array.from({ length: 25 }, (_, i) => 2 + 4 * i);
export const TUNNEL_Y = [16.9, 15.7, 15.6, 15.2, 15.4, 19.1, 17.5, 18.3, 19.9, 20.4, 20.3, 20.9, 22.4, 21.2, 21.9, 19.7, 18.3, 18.0, 16.7, 16.8, 14.6, 15.8, 17.3, 15.7, 17.6];

// ───────────────────────────── piaskownica ─────────────────────────────

export type SandboxShape = 'linear' | 'saturating' | 'exponential' | 'hump' | 'none';
export const VSYNC_MS = 1000 / 60;

export interface SandboxSettings {
  n: number;
  shape: SandboxShape;
  strength: number;
  loading: number;
  loadingMs: number;
  vsync: boolean;
}

/** Sesje piaskownicy: generateRelatedPair (prosta, krzywa wykładnicza, garb = odwrócone U, brak); nasycenie lokalnie. */
export function drawSandbox(s: SandboxSettings, rng: Rng): Data {
  const base = { n: s.n, ...PAIR };
  const p =
    s.shape === 'exponential' ? generateRelatedPair({ ...base, shape: 'curvedIncreasing', strength: s.strength, curvature: 1 }, rng)
      : s.shape === 'hump' ? generateRelatedPair({ ...base, shape: 'uShape', strength: -s.strength }, rng)
        : s.shape === 'none' ? generateRelatedPair({ ...base, shape: 'none', strength: 0 }, rng)
          : generateRelatedPair({ ...base, shape: 'linear', strength: s.strength }, rng);
  const x = Array.from(p.x, (v) => Math.max(1, v));
  let y = Array.from(p.y);
  if (s.shape === 'saturating') y = y.map((v) => PAIR.yMean + 3 * Math.tanh((v - PAIR.yMean) / PAIR.ySd));
  for (let k = 0; k < Math.min(s.loading, s.n); k++) y[k] = s.loadingMs;
  if (s.vsync) y = y.map((v) => Math.max(1, Math.round(v / VSYNC_MS)) * VSYNC_MS);
  return { x, y };
}

/** Czy w kolumnie są powtórzone wartości (remisy). */
export function hasTies(xs: ArrayLike<number>): boolean {
  const s = Float64Array.from(xs).sort();
  for (let i = 1; i < s.length; i++) if (s[i] === s[i - 1]) return true;
  return false;
}
