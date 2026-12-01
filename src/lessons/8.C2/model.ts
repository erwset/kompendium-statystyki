/**
 * Lekcja 8.C2 „Wilcoxon dla par” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: tabela 12 graczy Areny z 8.C0–8.C1 z jedną zmianą: gracz 9 ma różnicę +5,7 ms zamiast +0,4 ms.
 * Liczby karty nie zależą od ziarna; od ziarna zależą tylko symulacja, piaskownica i światy zadania 3.
 *
 * Rozkład zerowy przy remisach liczymy dokładnie po wszystkich układach znaków na rangach z połówkami
 * (siatka co 0,5) — wilcoxonSignedRank z src/stats przy remisach przechodzi na dzwon.
 */
import { median, ranks } from '../../stats/describe';
import { normalSf, tSf } from '../../stats/dist';
import { mannWhitneyU, pairedTTest, signFlipTest, signTest, wilcoxonExactCounts, wilcoxonSignedRank, type TestResult } from '../../stats/htest';
import { normalQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

export const BUILDS = ['1.4', '1.5'] as const;
export const BEFORE = [16.2, 17.0, 17.8, 18.5, 19.4, 20.1, 20.6, 21.3, 22.4, 23.5, 24.6, 25.8];
/** Różnice z 8.C1 (bez przycięć). */
export const BASE_DIFFS = [-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, 0.4, -1.5, -0.9, -1.0];
/** Indeks gracza 9 i jego różnica w tygodniu przycięć. */
export const PLAYER = 8;
export const OUTLIER = 5.7;
/** Pułapka 2 i predykcja zadania 4. */
export const TRAP_OUTLIER = 12;
export const PREDICT_OUTLIER = 50;
export const N = BEFORE.length;
export const ALPHA = 0.05;
export const RESAMPLES = 100_000;
/** Lewy odcinek osi różnic w scenie (dalej przerwa i odcinek wokół odstającej pary). */
export const CORE: [number, number] = [-2, 2];

/** Dokładność tabeli (ms). */
export const ROUND_MS = 0.1;
export const round1 = (x: number): number => Math.round(x * 10) / 10;
export const withOutlier = (v: number): number[] => BASE_DIFFS.map((d, i) => (i === PLAYER ? v : d));
export const DIFFS = withOutlier(OUTLIER);
export const AFTER = BEFORE.map((b, i) => round1(b + DIFFS[i]));
export const BASE_AFTER = BEFORE.map((b, i) => round1(b + BASE_DIFFS[i]));

export interface Data {
  before: number[];
  after: number[];
}

export const lessonData = (): Data => ({ before: [...BEFORE], after: [...AFTER] });
export const dataWith = (outlier: number): Data => ({ before: [...BEFORE], after: BEFORE.map((b, i) => round1(b + withOutlier(outlier)[i])) });
/** Różnice po − przed zaokrąglone do 0,1 ms (dokładne remisy, jak w tabeli). */
export const diffsOf = (d: Data): number[] => d.after.map((a, i) => round1(a - d.before[i]));

export function meanOf(xs: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
}

export function sdOf(xs: ArrayLike<number>, ddof: number): number {
  const m = meanOf(xs);
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return Math.sqrt(ss / (xs.length - ddof));
}

// ───────────────────────────── rangi ze znakiem ─────────────────────────────

export interface RankRow {
  /** Numer pary w danych (od 0). */
  index: number;
  diff: number;
  dist: number;
  rank: number;
}

/** Rangi odległości od zera (zera usunięte, remisy — średnia ranga), w kolejności danych. */
export function rankRows(diffs: readonly number[]): RankRow[] {
  const nz = diffs.map((diff, index) => ({ index, diff })).filter((r) => r.diff !== 0);
  const rk = ranks(nz.map((r) => Math.abs(r.diff)));
  return nz.map((r, k) => ({ ...r, dist: Math.abs(r.diff), rank: rk[k] }));
}

export const byRank = (rows: readonly RankRow[]): RankRow[] => [...rows].sort((a, b) => a.rank - b.rank || a.index - b.index);
export const plusRanks = (rows: readonly RankRow[]): number[] => byRank(rows).filter((r) => r.diff > 0).map((r) => r.rank);
export const plusSum = (rows: readonly RankRow[]): number => plusRanks(rows).reduce((a, b) => a + b, 0);
export const rankTotal = (n: number): number => (n * (n + 1)) / 2;

/** Grupy remisów: rangi wspólne dla kilku par (z miejscami, które razem zajmują). */
export function tieGroups(rows: readonly RankRow[]): Array<{ dist: number; count: number; places: number[]; rank: number }> {
  const out: Array<{ dist: number; count: number; places: number[]; rank: number }> = [];
  const sorted = byRank(rows);
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].dist === sorted[i].dist) j++;
    if (j - i > 1) out.push({ dist: sorted[i].dist, count: j - i, places: Array.from({ length: j - i }, (_, k) => i + 1 + k), rank: sorted[i].rank });
    i = j;
  }
  return out;
}

/**
 * Rozkład sumy rang dodatnich w świecie bez efektu: każda ranga z szansą ½ trafia do sumy.
 * Siatka co 0,5 (rangi z połówkami przy remisach). Zwraca szansę każdej możliwej sumy.
 */
export function signedRankPmf(rankValues: readonly number[]): Array<{ x: number; p: number }> {
  const twice = rankValues.map((r) => Math.round(2 * r));
  const max = twice.reduce((a, b) => a + b, 0);
  let p = new Float64Array(max + 1);
  p[0] = 1;
  let reach = 0;
  for (const r of twice) {
    const next = new Float64Array(max + 1);
    for (let w = 0; w <= reach; w++) {
      if (p[w] === 0) continue;
      next[w] += p[w] / 2;
      next[w + r] += p[w] / 2;
    }
    reach += r;
    p = next;
  }
  const out: Array<{ x: number; p: number }> = [];
  for (let w = 0; w <= max; w++) if (p[w] > 0) out.push({ x: w / 2, p: p[w] });
  return out;
}

const PMF_CACHE = new Map<string, Array<{ x: number; p: number }>>();
export function pmfOf(rows: readonly RankRow[]): Array<{ x: number; p: number }> {
  const key = rows.map((r) => r.rank).sort((a, b) => a - b).join(',');
  let pmf = PMF_CACHE.get(key);
  if (!pmf) {
    if (PMF_CACHE.size > 500) PMF_CACHE.clear();
    pmf = signedRankPmf(rows.map((r) => r.rank));
    PMF_CACHE.set(key, pmf);
  }
  return pmf;
}

/** Dokładne p dwustronne: szansa sumy co najmniej tak daleko od środka (razem / 2) jak zaobserwowana. */
export function exactTails(rows: readonly RankRow[]): { low: number; high: number; p: number } {
  const obs = plusSum(rows);
  const center = rankTotal(rows.length) / 2;
  const far = Math.abs(obs - center) - 1e-9;
  let low = 0;
  let high = 0;
  let p = 0;
  for (const e of pmfOf(rows)) {
    if (e.x <= obs + 1e-9) low += e.p;
    if (e.x >= obs - 1e-9) high += e.p;
    if (Math.abs(e.x - center) >= far) p += e.p;
  }
  return { low, high, p: Math.min(1, p) };
}

/** Odchylenie sumy rang dodatnich bez efektu, bez poprawki na remisy: pierwiastek z (n(n + 1)(2n + 1) / 24). */
export const sdNoTies = (n: number): number => Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24);

/** Liczba par, do której liczymy dokładnie (dalej dzwon z poprawką na remisy). */
export const EXACT_MAX = 20;

/** Szybkie p testu Wilcoxona dla par (piaskownica, światy): dokładnie do EXACT_MAX par, dalej dzwon z poprawką na remisy. */
export function signedRankP(diffs: readonly number[]): { n: number; wPlus: number; p: number; exact: boolean } {
  const rows = rankRows(diffs);
  const n = rows.length;
  if (n === 0) return { n, wPlus: NaN, p: NaN, exact: false };
  const wPlus = plusSum(rows);
  if (n <= EXACT_MAX) return { n, wPlus, p: exactTails(rows).p, exact: true };
  let tie = 0;
  for (const g of tieGroups(rows)) tie += g.count ** 3 - g.count;
  const sd = Math.sqrt((n * (n + 1) * (2 * n + 1) - tie / 2) / 24);
  const z = (wPlus - rankTotal(n) / 2) / sd;
  return { n, wPlus, p: Math.min(1, 2 * normalSf(Math.abs(z))), exact: false };
}

/** p testu t dla jednej próby różnic (wartość odniesienia 0); NaN, gdy rozrzut zerowy. */
export function tP(diffs: readonly number[]): number {
  const n = diffs.length;
  const sd = sdOf(diffs, 1);
  if (n < 2 || !(sd > 0)) return NaN;
  return Math.min(1, 2 * tSf(Math.abs(meanOf(diffs) / (sd / Math.sqrt(n))), n - 1));
}

/** Test karty: Wilcoxon dla par na różnicach zaokrąglonych do 0,1 ms; p dokładne po wszystkich układach znaków. */
export function wilcoxonPairs(d: Data): TestResult {
  const diffs = diffsOf(d);
  const r = wilcoxonSignedRank(diffs, 0, { method: 'asymptotic' });
  if (!Number.isFinite(r.statistic)) return r;
  return { ...r, test: 'wilcoxon-paired', name: 'Wilcoxona dla par', pValue: exactTails(rankRows(diffs)).p, method: 'exact', warnings: [] };
}

/** Pseudomediana: mediana średnich wszystkich par różnic (każda także w parze sama ze sobą). */
export function pseudomedian(xs: readonly number[]): number {
  const w: number[] = [];
  for (let i = 0; i < xs.length; i++) for (let j = i; j < xs.length; j++) w.push((xs[i] + xs[j]) / 2);
  return median(w);
}

/** Jedno losowe odwrócenie znaków rang; wynik: suma rang, które wypadły z plusem. */
export function rankFlipDraw(rankValues: readonly number[]): (rng: Rng) => number {
  const r = Float64Array.from(rankValues);
  return (rng) => {
    let s = 0;
    for (let i = 0; i < r.length; i++) if (rng.bool(0.5)) s += r[i];
    return s;
  };
}

// ───────────────────────────── liczby porównawcze (stałe dane) ─────────────────────────────

export const T_NOW = pairedTTest(BEFORE, AFTER);
export const T_BASE = pairedTTest(BEFORE, BASE_AFTER);
export const W_BASE = wilcoxonPairs({ before: BEFORE, after: BASE_AFTER });
export const SIGN_NOW = signTest(DIFFS);
export const FLIP_MEAN_P = signFlipTest(DIFFS, { exact: true }).pValue;
export const MW_BASE = mannWhitneyU(BEFORE, BASE_AFTER);

// ───────────────────────────── zadanie 3: skośne różnice ─────────────────────────────

export const SKEW_N = 30;
export const SKEW_VALUES = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
export const SKEW_THRESHOLD = 0.11;
export const SKEW_WORLDS = 10_000;
export const SKEW_EXPECTED = 0.8;

/** Różnica z liczby z dzwonu z: (e^(σ × z) − 1) / σ; przy σ = 0 po prostu z. Mediana zawsze 0. */
export const skewed = (z: number, s: number): number => (s === 0 ? z : (Math.exp(s * z) - 1) / s);

/** Najwyższa suma rang dodatnich, przy której dolny ogon ≤ ALPHA / 2 (dokładny rozkład, bez remisów). */
function lowerCritical(n: number): number {
  const c = wilcoxonExactCounts(n);
  const all = 2 ** n;
  let acc = 0;
  let k = -1;
  for (let w = 0; w < c.length; w++) {
    acc += c[w];
    if (acc / all <= ALPHA / 2) k = w;
    else break;
  }
  return k;
}

/**
 * Odsetek alarmów testu Wilcoxona dla par (5%, dwustronnie) przy każdym σ z SKEW_VALUES, na wspólnych liczbach losowych.
 * Znak różnicy = znak z, a kolejność odległości wśród dodatnich i wśród ujemnych nie zależy od σ — sortujemy raz
 * na świat, a dla każdego σ tylko scalamy dwa szeregi.
 */
export function skewRates(rng: Rng, worlds = SKEW_WORLDS): number[] {
  const n = SKEW_N;
  const cLo = lowerCritical(n);
  const cHi = rankTotal(n) - cLo;
  const hits = SKEW_VALUES.map(() => 0);
  const pos = new Float64Array(n);
  const neg = new Float64Array(n);
  for (let w = 0; w < worlds; w++) {
    let np = 0;
    let nn = 0;
    for (let i = 0; i < n; i++) {
      const z = rng.normal();
      if (z > 0) pos[np++] = z;
      else neg[nn++] = -z;
    }
    const P = pos.subarray(0, np).slice().sort();
    const M = neg.subarray(0, nn).slice().sort();
    SKEW_VALUES.forEach((s, k) => {
      let i = 0;
      let j = 0;
      let rank = 1;
      let wPlus = 0;
      while (i < np || j < nn) {
        const a = i < np ? skewed(P[i], s) : Infinity;
        const b = j < nn ? -skewed(-M[j], s) : Infinity;
        if (a < b) {
          wPlus += rank;
          i++;
        } else j++;
        rank++;
      }
      if (wPlus <= cLo || wPlus >= cHi) hits[k]++;
    });
  }
  return hits.map((h) => h / worlds);
}

const PSEUDO_GRID = 240;
const POP_PSEUDO = new Map<number, number>();
/** Pseudomediana całej populacji różnic przy danym σ (siatka kwantyli dzwonu zamiast losowania). */
export function populationPseudomedian(s: number): number {
  let v = POP_PSEUDO.get(s);
  if (v === undefined) {
    const xs = Array.from({ length: PSEUDO_GRID }, (_, k) => skewed(normalQuantile((k + 0.5) / PSEUDO_GRID), s));
    v = pseudomedian(xs);
    POP_PSEUDO.set(s, v);
  }
  return v;
}

// ───────────────────────────── zadanie 1 ─────────────────────────────

export const T1 = [-1.2, -0.4, 0.3, -0.9, -2.0, -0.7];
