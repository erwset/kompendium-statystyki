/**
 * Lekcja 8.D4 „Porównania po fakcie: Tukey, Dunn, Games–Howell” — stałe i czyste obliczenia (bez sceny i tekstów).
 *
 * Dane kroków są stałe (od ziarna nie zależą): 4 buildy × 10 sesji z 8.D1, trzy buildy z 8.D2 (Games–Howell; grupy
 * zbudowane z kwantyli dzwonu i przeskalowane do dokładnych średnich i odchyleń ze specyfikacji — test zależy tylko od
 * nich) i czasy ładowania trzech stref z 8.D3 (Dunn). Od ziarna zależą: światy bez efektu w kroku 2, tasowania
 * w kroku symulacji, piaskownica, pułapka 2 i zadanie 3.
 *
 * Rozstęp studentyzowany: htest-core ma dokładne studentizedRangeCdf/Quantile, ale jedno wywołanie dystrybuanty
 * trwa ok. 8 ms, a kwantyla ok. 200 ms (tukeyHSD z kwantylem ≈ 0,3 s, gamesHowell — kwantyl na każdą parę).
 * Tu liczymy to samo szybciej: rozkład rozstępu przy ZNANYM rozrzucie tablicujemy raz na k (całka Simpsona,
 * krok 0,01), a średnią po szacowanym rozrzucie bierzemy wspólną funkcją chiScaleExpectation. Test lekcji porównuje
 * wynik z scipy i z funkcjami htest.
 */
import { normalQuantile, normalSf, tPdf, tQuantile, tSf } from '../../stats/dist';
import { adjustPValues, chiScaleExpectation, dunnTest, makeResult, oneWayAnova, step, type AdjustMethod, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { drawSessionFrames } from '../../world';

// ───────────────────────────── dane kroków ─────────────────────────────

export const BUILDS = ['1.4', '1.5', '1.6', '1.7'] as const;
/** 40 sesji z 8.D1: średni czas klatki sesji (ms), po 10 na build. */
export const GROUPS: ReadonlyArray<readonly number[]> = [
  [19.4, 19.6, 22.3, 19.3, 19.3, 21.4, 21.0, 19.9, 20.5, 17.3],
  [19.0, 20.0, 20.6, 18.1, 18.2, 20.1, 16.5, 20.3, 18.0, 19.2],
  [21.9, 21.6, 22.4, 20.5, 19.6, 23.1, 20.4, 21.9, 22.4, 18.2],
  [21.5, 18.9, 21.2, 20.6, 18.5, 20.3, 20.9, 19.2, 22.7, 18.2],
];
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 9_999;
/** Krok 2: tyle światów bez efektu liczymy, żeby pokazać fałszywe alarmy sześciu testów t. */
export const STEP_WORLDS = 1000;
export const STREAM_STEP_WORLDS = 11;
export const STREAM_SANDBOX = 21;
export const STREAM_SANDBOX_WORLDS = 22;
export const STREAM_T2 = 31;
export const STREAM_Z3 = 41;
/** Liczba buildów porównywana w predykcji kroku 1. */
export const PREDICT_K = 8;
/** Zadanie 5: tyle sesji w buildzie zamiast 10. */
export const Z5_N = 40;

export interface Data {
  groups: number[][];
}
export const lessonData = (): Data => ({ groups: GROUPS.map((g) => [...g]) });

/** Games–Howell: buildy z 8.D2. */
export const GH_BUILDS = ['1.5', '1.6', '1.7-beta'] as const;
export const GH_SIZES: readonly number[] = [20, 20, 6];
export const GH_MEANS: readonly number[] = [19.0, 19.4, 21.4];
export const GH_SDS: readonly number[] = [1.5, 1.5, 4.0];
export const GH_BETA = 2;
/** Zadanie 3: odchylenia bety do wyboru (ms) i liczba światów. */
export const Z3_SDS = [1.5, 3, 4, 6];
export const Z3_WORLDS = 3000;
export const Z3_THRESHOLD = 0.15;

/** Dunn: czasy ładowania z 8.D3 (s), po 6 sesji na strefę. */
export const ZONES = ['Hol', 'Galeria', 'Taras'] as const;
export const DUNN_DATA: ReadonlyArray<readonly number[]> = [
  [2.1, 2.4, 2.6, 2.9, 3.1, 3.4],
  [2.7, 3.2, 3.6, 3.9, 4.3, 14.8],
  [3.5, 3.8, 4.1, 4.6, 5.0, 5.4],
];

export const pairsOf = (k: number): number => (k * (k - 1)) / 2;

/** Grupa o dokładnej średniej i odchyleniu (dzielnik n − 1), kształt z kwantyli dzwonu. */
export function exactGroup(n: number, m: number, sd: number): number[] {
  const z = Array.from({ length: n }, (_, i) => normalQuantile((i + 0.5) / n));
  const zm = z.reduce((a, b) => a + b, 0) / n;
  const s = Math.sqrt(z.reduce((a, v) => a + (v - zm) ** 2, 0) / (n - 1));
  return z.map((v) => m + (sd * (v - zm)) / s);
}
export const GH_GROUPS: number[][] = GH_SIZES.map((n, j) => exactGroup(n, GH_MEANS[j], GH_SDS[j]));

// ───────────────────────────── rozstęp studentyzowany (szybko) ─────────────────────────────

const H = 0.01;
const W_MAX = 12;
const Z_LO = -8.5;
const NW = Math.round(W_MAX / H) + 1;
const NZ = Math.round((-2 * Z_LO) / H);
let PHI: Float64Array | null = null;
const TABLES = new Map<number, Float64Array>();

/** Szansa, że rozstęp k wyników z dzwonu standardowego ≤ w, na siatce w = 0, 0,01, …, 12 (rozrzut znany). */
function rangeTable(k: number): Float64Array {
  let t = TABLES.get(k);
  if (t) return t;
  if (!PHI) {
    PHI = new Float64Array(NZ + NW);
    for (let m = 0; m < PHI.length; m++) PHI[m] = normalSf(-(Z_LO - W_MAX + m * H));
  }
  const phi = PHI;
  const w8 = new Float64Array(NZ + 1);
  for (let i = 0; i <= NZ; i++) {
    const z = Z_LO + i * H;
    const simpson = i === 0 || i === NZ ? 1 : i % 2 ? 4 : 2;
    w8[i] = ((simpson * H) / 3) * (Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)) * k;
  }
  t = new Float64Array(NW);
  const off = NW - 1;
  for (let j = 1; j < NW; j++) {
    let total = 0;
    for (let i = 0; i <= NZ; i++) {
      const b = phi[off + i] - phi[off + i - j];
      let p = b;
      for (let e = 2; e < k; e++) p *= b;
      total += w8[i] * p;
    }
    t[j] = Math.min(1, total);
  }
  TABLES.set(k, t);
  return t;
}

function tableAt(t: Float64Array, w: number): number {
  if (w <= 0) return 0;
  const x = w / H;
  const i = Math.floor(x);
  if (i >= NW - 2) return t[NW - 1];
  const f = x - i;
  const p0 = i > 0 ? t[i - 1] : -t[1];
  const p1 = t[i];
  const p2 = t[i + 1];
  const p3 = t[i + 2];
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}

/** Dystrybuanta rozkładu rozstępu studentyzowanego (k średnich, df stopni swobody szumu). */
export function rangeCdf(q: number, k: number, df: number): number {
  if (!(q > 0)) return 0;
  const t = rangeTable(k);
  return Math.min(1, Math.max(0, chiScaleExpectation(df, (s) => tableAt(t, q * s))));
}
export const rangeSf = (q: number, k: number, df: number): number => Math.max(0, 1 - rangeCdf(q, k, df));

const QUANTILES = new Map<string, number>();
/** Kwantyl rozkładu rozstępu (np. 0,95 → mnożnik testu Tukeya). Bisekcja; wynik zapamiętany. */
export function rangeQuantile(p: number, k: number, df: number): number {
  const key = `${p}|${k}|${df}`;
  let q = QUANTILES.get(key);
  if (q !== undefined) return q;
  let lo = 0;
  let hi = 60;
  for (let it = 0; it < 44; it++) {
    const mid = 0.5 * (lo + hi);
    if (rangeCdf(mid, k, df) < p) lo = mid;
    else hi = mid;
  }
  q = 0.5 * (lo + hi);
  QUANTILES.set(key, q);
  return q;
}

const PDF_STEP = 0.02;
const PDF_MAX = 8;
const PDFS = new Map<string, Float64Array>();
/** Gęstość rozkładu rozstępu (do krzywej) — siatka liczona raz, między węzłami odcinki. */
export function rangePdf(q: number, k: number, df: number): number {
  if (!(q > 0) || q >= PDF_MAX) return 0;
  const key = `${k}|${df}`;
  let g = PDFS.get(key);
  if (!g) {
    const n = Math.round(PDF_MAX / PDF_STEP) + 1;
    const c = Float64Array.from({ length: n + 1 }, (_, i) => rangeCdf((i - 0.5) * PDF_STEP, k, df));
    g = new Float64Array(n);
    for (let i = 0; i < n; i++) g[i] = (c[i + 1] - c[i]) / PDF_STEP;
    g[0] = 0;
    PDFS.set(key, g);
  }
  const x = q / PDF_STEP;
  const i = Math.floor(x);
  return g[i] + (x - i) * (g[i + 1] - g[i]);
}

const PAIR_PDFS = new Map<number, Float64Array>();
/** Gęstość |różnicy jednej ustalonej pary| w szumach średniej: √2 × |t| (krzywa porównawcza; siatka liczona raz). */
export function onePairPdf(x: number, df: number): number {
  if (!(x >= 0) || x >= PDF_MAX) return 0;
  let g = PAIR_PDFS.get(df);
  if (!g) {
    g = Float64Array.from({ length: Math.round(PDF_MAX / PDF_STEP) + 1 }, (_, i) => (2 * tPdf((i * PDF_STEP) / Math.SQRT2, df)) / Math.SQRT2);
    PAIR_PDFS.set(df, g);
  }
  const t = x / PDF_STEP;
  const i = Math.floor(t);
  return g[i] + (t - i) * (g[i + 1] - g[i]);
}

// ───────────────────────────── pary ─────────────────────────────

export interface Summary {
  means: number[];
  vars: number[];
  sizes: number[];
}

export function summarize(groups: ReadonlyArray<ArrayLike<number>>): Summary {
  const means: number[] = [];
  const vars: number[] = [];
  const sizes: number[] = [];
  for (const g of groups) {
    let m = 0;
    for (let i = 0; i < g.length; i++) m += g[i];
    m /= g.length;
    let ss = 0;
    for (let i = 0; i < g.length; i++) ss += (g[i] - m) ** 2;
    means.push(m);
    vars.push(ss / (g.length - 1));
    sizes.push(g.length);
  }
  return { means, vars, sizes };
}

/** Para (a, b), a < b. Różnica = średnia a − średnia b („wiersz − kolumna” macierzy). */
export interface Pair {
  a: number;
  b: number;
  diff: number;
  se: number;
  /** q (Tukey, Games–Howell), t (testy t) albo z (Dunn) — bez znaku. */
  stat: number;
  df: number;
  p: number;
  lower: number | null;
  upper: number | null;
}

export const pairIndex = (k: number): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) out.push([a, b]);
  return out;
};

export interface TukeyOut {
  pairs: Pair[];
  msw: number;
  df: number;
  qCrit: number;
}

/** Test Tukeya (Tukey–Kramer przy nierównych grupach): jeden szum z analizy wariancji, jeden mnożnik. */
export function tukeyPairs(s: Summary, level = LEVEL): TukeyOut {
  const k = s.means.length;
  const N = s.sizes.reduce((a, b) => a + b, 0);
  const df = N - k;
  const msw = s.vars.reduce((a, v, j) => a + (s.sizes[j] - 1) * v, 0) / df;
  const qCrit = rangeQuantile(level, k, df);
  const pairs = pairIndex(k).map(([a, b]) => {
    const diff = s.means[a] - s.means[b];
    const se = Math.sqrt((msw / 2) * (1 / s.sizes[a] + 1 / s.sizes[b]));
    const stat = Math.abs(diff) / se;
    return { a, b, diff, se, stat, df, p: rangeSf(stat, k, df), lower: diff - qCrit * se, upper: diff + qCrit * se };
  });
  return { pairs, msw, df, qCrit };
}

/** Games–Howell: każda para ma własny szum i stopnie swobody Welcha. */
export function ghPairs(s: Summary, level = LEVEL): Pair[] {
  const k = s.means.length;
  return pairIndex(k).map(([a, b]) => {
    const va = s.vars[a] / s.sizes[a];
    const vb = s.vars[b] / s.sizes[b];
    const diff = s.means[a] - s.means[b];
    const se = Math.sqrt((va + vb) / 2);
    const df = (va + vb) ** 2 / ((va * va) / (s.sizes[a] - 1) + (vb * vb) / (s.sizes[b] - 1));
    const stat = Math.abs(diff) / se;
    const qc = rangeQuantile(level, k, df);
    return { a, b, diff, se, stat, df, p: rangeSf(stat, k, df), lower: diff - qc * se, upper: diff + qc * se };
  });
}

/** Zwykłe testy t Studenta dla każdej pary osobno (wariancja łączna z tych dwóch grup), bez poprawki. */
export function tPairs(s: Summary, level = LEVEL): Pair[] {
  return pairIndex(s.means.length).map(([a, b]) => {
    const na = s.sizes[a];
    const nb = s.sizes[b];
    const df = na + nb - 2;
    const sp2 = ((na - 1) * s.vars[a] + (nb - 1) * s.vars[b]) / df;
    const se = Math.sqrt(sp2 * (1 / na + 1 / nb));
    const diff = s.means[a] - s.means[b];
    const stat = Math.abs(diff) / se;
    const crit = tQuantile(1 - (1 - level) / 2, df);
    return { a, b, diff, se, stat, df, p: Math.min(1, 2 * tSf(stat, df)), lower: diff - crit * se, upper: diff + crit * se };
  });
}

/** Dunn: z na średnich rangach; `raw` — p bez poprawki, `p` — po poprawce (domyślnie Holm). Różnica = ranga a − ranga b. */
export function dunnPairs(groups: ReadonlyArray<ArrayLike<number>>, adjust: AdjustMethod = 'holm'): { pairs: Pair[]; raw: number[]; meanRanks: number[]; S: number } {
  const r = dunnTest(groups, 'none');
  const raw = r.pairs.map((p) => p.pValue);
  const adj = adjustPValues(raw, adjust, ALPHA).adjusted;
  const meanRanks = r.steps.find((st) => st.key === 'meanRanks')!.value as number[];
  const S = r.steps.find((st) => st.key === 'S')!.value as number;
  const pairs = r.pairs.map((p, i) => ({ a: p.a, b: p.b, diff: -p.difference, se: p.standardError, stat: Math.abs(p.statistic), df: Infinity, p: adj[i], lower: null, upper: null }));
  return { pairs, raw, meanRanks, S };
}

export type Method = 'none' | 'bonferroni' | 'holm' | 'tukey' | 'gh' | 'dunn';
export const METHODS: Method[] = ['none', 'bonferroni', 'holm', 'tukey', 'gh', 'dunn'];

/** Pary wybraną metodą; przedziały tylko tam, gdzie metoda je daje (bez poprawki, Bonferroni, Tukey, Games–Howell). */
export function methodPairs(groups: ReadonlyArray<ArrayLike<number>>, method: Method): Pair[] {
  const s = summarize(groups);
  if (method === 'tukey') return tukeyPairs(s).pairs;
  if (method === 'gh') return ghPairs(s);
  if (method === 'dunn') return dunnPairs(groups, 'holm').pairs;
  const m = pairsOf(groups.length);
  if (method === 'bonferroni') return tPairs(s, 1 - (1 - LEVEL) / m).map((p) => ({ ...p, p: Math.min(1, p.p * m) }));
  const base = tPairs(s);
  if (method === 'none') return base;
  const adj = adjustPValues(base.map((p) => p.p), 'holm', ALPHA).adjusted;
  return base.map((p, i) => ({ ...p, p: adj[i], lower: null, upper: null }));
}

// ───────────────────────────── test karty ─────────────────────────────

/** Liczby kroków (dane stałe): średnie, szum, mnożnik, próg, pary Tukeya i testów t, wynik analizy wariancji. */
export interface Nums {
  k: number;
  n: number;
  N: number;
  means: number[];
  msw: number;
  df: number;
  noise: number;
  qCrit: number;
  threshold: number;
  tukey: Pair[];
  t: Pair[];
  /** Indeks pary o największej różnicy (rozstęp). */
  top: number;
  F: number;
  pF: number;
}

const NUMS = new WeakMap<object, Nums>();
export function numsOf(d: Data): Nums {
  let r = NUMS.get(d);
  if (r) return r;
  const s = summarize(d.groups);
  const tk = tukeyPairs(s);
  const n = s.sizes[0];
  const noise = Math.sqrt(tk.msw / n);
  let top = 0;
  tk.pairs.forEach((p, i) => {
    if (p.stat > tk.pairs[top].stat) top = i;
  });
  const an = oneWayAnova(d.groups);
  r = { k: s.means.length, n, N: n * s.means.length, means: s.means, msw: tk.msw, df: tk.df, noise, qCrit: tk.qCrit, threshold: tk.qCrit * noise, tukey: tk.pairs, t: tPairs(s), top, F: an.statistic, pF: an.pValue };
  NUMS.set(d, r);
  return r;
}

/** Wynik karty: rozstęp (największa różnica średnich) w szumach średniej i jego p z rozkładu rozstępu = p Tukeya tej pary. */
export function tukeyCard(d: Data): TestResult {
  const u = numsOf(d);
  const best = u.tukey[u.top];
  const lo = Math.min(Math.abs(best.lower!), Math.abs(best.upper!));
  const hi = Math.max(Math.abs(best.lower!), Math.abs(best.upper!));
  return makeResult({
    test: 'tukey-range',
    name: 'test Tukeya',
    statistic: Math.abs(best.diff) / u.noise,
    statisticName: 'q',
    df: u.df,
    pValue: best.p,
    alternative: 'greater',
    estimate: Math.abs(best.diff),
    ci: { lower: best.diff < 0 ? -best.upper! : best.lower!, upper: best.diff < 0 ? -best.lower! : best.upper!, level: LEVEL },
    steps: [step('noise', 'szum średniej', u.noise), step('msWithin', 'średni kwadrat wewnątrz', u.msw), step('qCritical', 'mnożnik', u.qCrit), step('threshold', 'próg', u.threshold)],
    details: { k: u.k, span: [lo, hi] },
  });
}

/** Jedno tasowanie: 40 sesji losowo między buildy, rozstęp średnich w szumach średniej (szum liczony od nowa). */
export function rangeShuffleDraw(groups: ReadonlyArray<ArrayLike<number>>): (rng: Rng) => number {
  const sizes = groups.map((g) => g.length);
  const pool = Float64Array.from(groups.flatMap((g) => Array.from(g)));
  const k = sizes.length;
  const N = pool.length;
  return (rng) => {
    for (let i = N - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = pool[i];
      pool[i] = pool[j];
      pool[j] = t;
    }
    let o = 0;
    let lo = Infinity;
    let hi = -Infinity;
    let ss = 0;
    for (let g = 0; g < k; g++) {
      let m = 0;
      for (let i = 0; i < sizes[g]; i++) m += pool[o + i];
      m /= sizes[g];
      for (let i = 0; i < sizes[g]; i++) ss += (pool[o + i] - m) ** 2;
      lo = Math.min(lo, m);
      hi = Math.max(hi, m);
      o += sizes[g];
    }
    return (hi - lo) / Math.sqrt(ss / (N - k) / sizes[0]);
  };
}

// ───────────────────────────── światy bez efektu ─────────────────────────────

const T_CRIT = new Map<string, number>();
function tCrit(q: number, df: number): number {
  const key = `${q}|${df}`;
  let c = T_CRIT.get(key);
  if (c === undefined) (c = tQuantile(q, df)), T_CRIT.set(key, c);
  return c;
}

/** Jeden świat bez efektu: k grup po n sesji, średnia 20 ms, odchylenie sd. Wynik do bufora (bez alokacji). */
function fillWorld(rng: Rng, buf: Float64Array[], sds: readonly number[]): void {
  for (let g = 0; g < buf.length; g++) for (let i = 0; i < buf[g].length; i++) buf[g][i] = 20 + sds[g] * rng.normal();
}

function meanVar(xs: Float64Array): [number, number] {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return [m, ss / (xs.length - 1)];
}

/** Reguły w świecie bez efektu: [choć jeden z par testów t, test t tylko dla „największa − najmniejsza”, Tukey]. */
function worldRules(buf: Float64Array[]): [boolean, boolean, boolean] {
  const k = buf.length;
  const mv = buf.map(meanVar);
  let any = false;
  for (let a = 0; a < k && !any; a++) {
    for (let b = a + 1; b < k; b++) {
      const na = buf[a].length;
      const nb = buf[b].length;
      const sp2 = ((na - 1) * mv[a][1] + (nb - 1) * mv[b][1]) / (na + nb - 2);
      if (Math.abs(mv[a][0] - mv[b][0]) / Math.sqrt(sp2 * (1 / na + 1 / nb)) > tCrit(1 - ALPHA / 2, na + nb - 2)) {
        any = true;
        break;
      }
    }
  }
  let lo = 0;
  let hi = 0;
  for (let g = 1; g < k; g++) {
    if (mv[g][0] < mv[lo][0]) lo = g;
    if (mv[g][0] > mv[hi][0]) hi = g;
  }
  const n = buf[0].length;
  const sp2 = (mv[lo][1] + mv[hi][1]) / 2;
  const maxMin = (mv[hi][0] - mv[lo][0]) / Math.sqrt(sp2 * (2 / n)) > tCrit(1 - ALPHA / 2, 2 * n - 2);
  const msw = mv.reduce((a, v) => a + v[1], 0) / k;
  const tukey = (mv[hi][0] - mv[lo][0]) / Math.sqrt(msw / n) > rangeQuantile(LEVEL, k, k * n - k);
  return [any, maxMin, tukey];
}

/** Krok 2: w ilu z `worlds` światów (k × n, wspólny rozrzut) choć jeden zwykły test t pary dał p < 5%. */
export function anyPairAlarms(rng: Rng, worlds: number, k: number, n: number, sd: number): number {
  const buf = Array.from({ length: k }, () => new Float64Array(n));
  const sds = Array(k).fill(sd);
  let hits = 0;
  for (let w = 0; w < worlds; w++) {
    fillWorld(rng, buf, sds);
    if (worldRules(buf)[0]) hits++;
  }
  return hits;
}

/** Pułapka 2: odsetki alarmów trzech reguł na tych samych światach. */
export function ruleRates(rng: Rng, worlds: number, k: number, n: number, sd: number): [number, number, number] {
  const buf = Array.from({ length: k }, () => new Float64Array(n));
  const sds = Array(k).fill(sd);
  const hits = [0, 0, 0];
  for (let w = 0; w < worlds; w++) {
    fillWorld(rng, buf, sds);
    worldRules(buf).forEach((h, i) => h && hits[i]++);
  }
  return hits.map((h) => h / worlds) as [number, number, number];
}

/** Mnożnik Gamesa–Howella dla dowolnych stopni (światy bez efektu): siatka po 1 / stopnie, liczona raz na k. */
const GH_GRID = new Map<number, Float64Array>();
const GH_U_STEP = 0.005;
const GH_U_MAX = 0.5;
function ghCrit(k: number, df: number): number {
  const u = 1 / df;
  if (u > GH_U_MAX) return rangeQuantile(LEVEL, k, Math.round(df * 100) / 100);
  let g = GH_GRID.get(k);
  if (!g) {
    g = new Float64Array(Math.round(GH_U_MAX / GH_U_STEP) + 1).fill(NaN);
    GH_GRID.set(k, g);
  }
  const grid = g;
  // węzły liczone dopiero, gdy są potrzebne (zwykle kilka wokół typowych stopni swobody)
  const node = (i: number): number => {
    if (Number.isNaN(grid[i])) grid[i] = rangeQuantile(LEVEL, k, i === 0 ? Infinity : 1 / (i * GH_U_STEP));
    return grid[i];
  };
  const x = u / GH_U_STEP;
  const i = Math.min(Math.floor(x), grid.length - 2);
  return node(i) + (x - i) * (node(i + 1) - node(i));
}

/** Czy Games–Howell w tym świecie alarmuje choć raz. */
function ghAlarm(mv: Array<[number, number]>, sizes: readonly number[]): boolean {
  const k = mv.length;
  for (let a = 0; a < k; a++) {
    for (let b = a + 1; b < k; b++) {
      const va = mv[a][1] / sizes[a];
      const vb = mv[b][1] / sizes[b];
      const df = (va + vb) ** 2 / ((va * va) / (sizes[a] - 1) + (vb * vb) / (sizes[b] - 1));
      if (Math.abs(mv[a][0] - mv[b][0]) / Math.sqrt((va + vb) / 2) > ghCrit(k, df)) return true;
    }
  }
  return false;
}

function tukeyAlarm(mv: Array<[number, number]>, sizes: readonly number[], qCrit: number): boolean {
  const k = mv.length;
  const N = sizes.reduce((a, b) => a + b, 0);
  const msw = mv.reduce((a, v, j) => a + (sizes[j] - 1) * v[1], 0) / (N - k);
  for (let a = 0; a < k; a++) {
    for (let b = a + 1; b < k; b++) {
      if (Math.abs(mv[a][0] - mv[b][0]) / Math.sqrt((msw / 2) * (1 / sizes[a] + 1 / sizes[b])) > qCrit) return true;
    }
  }
  return false;
}

/** Zadanie 3: dane 8.D2 w świecie bez efektu, odchylenie bety z Z3_SDS — wspólne liczby losowe dla wszystkich ustawień. */
export function ghWorldRates(rng: Rng, worlds = Z3_WORLDS): { tukey: number[]; gh: number[] } {
  const sizes = GH_SIZES;
  const z = sizes.map((n) => new Float64Array(n));
  const x = sizes.map((n) => new Float64Array(n));
  const qCrit = rangeQuantile(LEVEL, sizes.length, sizes.reduce((a, b) => a + b, 0) - sizes.length);
  const tk = Z3_SDS.map(() => 0);
  const gh = Z3_SDS.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    for (const g of z) for (let i = 0; i < g.length; i++) g[i] = rng.normal();
    Z3_SDS.forEach((sb, s) => {
      x.forEach((g, j) => {
        const sd = j === GH_BETA ? sb : GH_SDS[j];
        for (let i = 0; i < g.length; i++) g[i] = sd * z[j][i];
      });
      const mv = x.map(meanVar);
      if (tukeyAlarm(mv, sizes, qCrit)) tk[s]++;
      if (ghAlarm(mv, sizes)) gh[s]++;
    });
  }
  return { tukey: tk.map((h) => h / worlds), gh: gh.map((h) => h / worlds) };
}

// ───────────────────────────── piaskownica ─────────────────────────────

export interface SandboxSetup {
  k: number;
  n: number;
  /** Różnica prawdziwych średnich: grupa 2 o połowę szybsza, grupa 3 o połowę wolniejsza (ms). */
  gap: number;
  /** 0 — wspólny rozrzut; 1 — ostatnia grupa: rozrzut × 3 i jedna trzecia sesji. */
  spread: number;
}
export const SANDBOX_SD = 1.4;
export const SPREAD_FACTOR = 3;

export function sandboxSizes(o: SandboxSetup): number[] {
  return Array.from({ length: o.k }, (_, j) => (o.spread && j === o.k - 1 ? Math.max(3, Math.round(o.n / SPREAD_FACTOR)) : o.n));
}
export function sandboxSds(o: SandboxSetup): number[] {
  return Array.from({ length: o.k }, (_, j) => (o.spread && j === o.k - 1 ? SANDBOX_SD * SPREAD_FACTOR : SANDBOX_SD));
}
export const trueOffset = (j: number, gap: number): number => (j === 1 ? -gap / 2 : j === 2 ? gap / 2 : 0);

/** Dane piaskownicy: sesje Areny (średni sprzęt) z drawSessionFrames, przesunięte o prawdziwą różnicę grupy. */
export function sandboxGroups(o: SandboxSetup, rng: Rng): number[][] {
  const sizes = sandboxSizes(o);
  const sds = sandboxSds(o);
  return sizes.map((n, j) => Array.from(drawSessionFrames(n, rng, { zone: 'arena', hardwareShares: [0, 1, 0], sdMs: sds[j], decimals: 2 }).frameMs, (v) => v + trueOffset(j, o.gap)));
}

/** Liczniki alarmów w światach bez efektu, w kolejności METHODS. Holm alarmuje choć raz ⇔ Bonferroni (ten sam pierwszy krok). */
export function methodWorlds(o: SandboxSetup, rng: Rng, worlds: number, hits: number[]): void {
  const sizes = sandboxSizes(o);
  const sds = sandboxSds(o);
  const k = o.k;
  const m = pairsOf(k);
  const N = sizes.reduce((a, b) => a + b, 0);
  const buf = sizes.map((n) => new Float64Array(n));
  const qCrit = rangeQuantile(LEVEL, k, N - k);
  const zCrit = normalQuantile(1 - ALPHA / (2 * m));
  const order = new Int32Array(N);
  const vals = new Float64Array(N);
  const owner = new Int32Array(N);
  const rankSum = new Float64Array(k);
  for (let w = 0; w < worlds; w++) {
    fillWorld(rng, buf, sds);
    const mv = buf.map(meanVar);
    let none = false;
    let bonf = false;
    for (let a = 0; a < k; a++) {
      for (let b = a + 1; b < k; b++) {
        const df = sizes[a] + sizes[b] - 2;
        const sp2 = ((sizes[a] - 1) * mv[a][1] + (sizes[b] - 1) * mv[b][1]) / df;
        const t = Math.abs(mv[a][0] - mv[b][0]) / Math.sqrt(sp2 * (1 / sizes[a] + 1 / sizes[b]));
        if (t > tCrit(1 - ALPHA / 2, df)) none = true;
        if (t > tCrit(1 - ALPHA / (2 * m), df)) bonf = true;
      }
    }
    // Dunn: rangi wszystkich sesji (bez remisów — wartości ciągłe)
    let o2 = 0;
    buf.forEach((g, j) => {
      for (let i = 0; i < g.length; i++) (vals[o2] = g[i]), (owner[o2] = j), (order[o2] = o2), o2++;
    });
    order.sort((x, y) => vals[x] - vals[y]);
    rankSum.fill(0);
    for (let r = 0; r < N; r++) rankSum[owner[order[r]]] += r + 1;
    const S = (N * (N + 1)) / 12;
    let dunn = false;
    for (let a = 0; a < k && !dunn; a++) {
      for (let b = a + 1; b < k; b++) {
        if (Math.abs(rankSum[a] / sizes[a] - rankSum[b] / sizes[b]) / Math.sqrt(S * (1 / sizes[a] + 1 / sizes[b])) > zCrit) {
          dunn = true;
          break;
        }
      }
    }
    const flags = [none, bonf, bonf, tukeyAlarm(mv, sizes, qCrit), ghAlarm(mv, sizes), dunn];
    flags.forEach((f, i) => f && hits[i]++);
  }
}

// ───────────────────────────── predykcje ─────────────────────────────

/** Predykcja kroku 1: liczba par przy PREDICT_K buildach. Nazwane pomyłki („tyle co buildów”, „dwa razy sześć”, „bez dzielenia przez 2”) — zawsze „daleko”. */
export function pairsVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = pairsOf(PREDICT_K);
  if (Math.abs(g - truth) < 0.5) return 'trafione';
  const named = [PREDICT_K, (pairsOf(4) * PREDICT_K) / 4, PREDICT_K * (PREDICT_K - 1)];
  if (named.some((v) => Math.abs(g - v) < 0.5)) return 'daleko';
  return Math.abs(g - truth) <= 4 ? 'blisko' : 'daleko';
}

/** Zadanie 5: próg Tukeya przy Z5_N sesjach w buildzie. Pomyłka „cztery razy mniej” — zawsze „daleko”. */
export function z5Numbers(d: Data): { qCrit: number; noise: number; threshold: number; quarter: number; half: number } {
  const u = numsOf(d);
  const qCrit = rangeQuantile(LEVEL, u.k, u.k * Z5_N - u.k);
  const noise = Math.sqrt(u.msw / Z5_N);
  return { qCrit, noise, threshold: qCrit * noise, quarter: u.threshold / (Z5_N / u.n), half: u.threshold / Math.sqrt(Z5_N / u.n) };
}
