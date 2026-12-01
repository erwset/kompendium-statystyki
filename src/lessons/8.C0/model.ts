/**
 * Lekcja 8.C0 — pary kontra grupy. Stałe i czyste obliczenia (bez tekstów).
 *
 * Dane: 12 stałych graczy Areny, średni czas klatki w tygodniu przed buildem 1.5 i w tygodniu po
 * (tryb dokładny, ta sama tabela w 8.C1–8.C4). Od ziarna zależą tylko układ klocków w pionie
 * i losowe sparowanie w pułapce 1; piaskownica losuje nowe światy.
 *
 * Suwak korelacji (krok 6, pułapka 3, zadanie 1): czasy „po” budujemy ze standaryzowanych czasów „przed”
 * i z kierunku reszt prawdziwych danych (prostopadłego do „przed”):
 *   po = średnia po + odchylenie po × (korelacja × z przed + pierwiastek z (1 − korelacja²) × z reszt),
 * więc średnie i odchylenia grup zostają bez zmian, korelacja wynosi dokładnie tyle, ile suwak,
 * a przy korelacji z danych wychodzą dokładnie dane stałe.
 */
import type { Rng } from '../../stats/rng';
import { covariance, mean, pearson, sd, variance } from '../../stats/describe';
import { tSf } from '../../stats/dist';
import { pairedTTest, welchTTest } from '../../stats/htest';

export const N = 12;
export const ALPHA = 0.05;
export const PRE: readonly number[] = [16.2, 17.0, 17.8, 18.5, 19.4, 20.1, 20.6, 21.3, 22.4, 23.5, 24.6, 25.8];
export const DIFF: readonly number[] = [-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, 0.4, -1.5, -0.9, -1.0];
export const POST: readonly number[] = PRE.map((v, i) => Math.round((v + DIFF[i]) * 10) / 10);
/** Oś górna (ms) i oś różnic (ms) w krokach — ta sama skala: 1 ms = ta sama długość. */
export const AXIS_MS: [number, number] = [14, 27];
export const AXIS_DIFF: [number, number] = [-8, 8];

export const STREAM_LAYOUT = 1;
export const STREAM_SHUFFLE = 2;
export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const DEFAULT_SEED_C0 = 1;

/** Korelacja prawdziwych danych (0,977 po zaokrągleniu). */
export const R_DATA = pearson(PRE, POST);
/** Pozycje suwaka korelacji w kroku 6; ostatnia to korelacja danych (pokazujemy dane stałe). */
export const RHO_SHOWN = 0.977;
export const RHO_STEPS: number[] = [0, 0.5, 0.9, RHO_SHOWN];
export const RHO_TRAP: number[] = [0, 0.3, 0.5, 0.9, RHO_SHOWN];
/** Korelacja z suwaka → korelacja, którą budujemy (0,977 = dane stałe). */
export const rhoOf = (v: number): number => (Math.abs(v - RHO_SHOWN) < 1e-9 ? R_DATA : v);

/** Moc par i grup z symulacji offline (200 000 światów, 12 jednostek, odchylenie jednostek 3 ms, zmiana −0,8 ms, próg 5%). */
export const POWER_OFFLINE: ReadonlyArray<{ rho: number; pairs: number; groups: number }> = [
  { rho: 0, pairs: 0.0925, groups: 0.0936 },
  { rho: 0.5, pairs: 0.135, groups: 0.0372 },
  { rho: 0.9, pairs: 0.4703, groups: 0.0024 },
];
export const POWER_SIM = { worlds: 200000, units: 12, sdUnits: 3, change: -0.8 } as const;

const zScore = (xs: readonly number[]): number[] => {
  const m = mean(xs), s = sd(xs, 1);
  return xs.map((v) => (v - m) / s);
};
const Z_PRE = zScore(PRE);
const Z_RES: number[] = (() => {
  const zo = zScore(POST);
  return zScore(zo.map((v, i) => v - R_DATA * Z_PRE[i]));
})();
const POST_CACHE = new Map<number, readonly number[]>();

/** Czasy „po” przy zadanej korelacji przed–po (średnia i odchylenie „po” bez zmian). */
export function postWithRho(rhoSlider: number): readonly number[] {
  const rho = rhoOf(rhoSlider);
  if (rho === R_DATA) return POST;
  const hit = POST_CACHE.get(rho);
  if (hit) return hit;
  const m = mean(POST), s = sd(POST, 1), k = Math.sqrt(Math.max(0, 1 - rho * rho));
  const out = Z_PRE.map((z, i) => m + s * (rho * z + k * Z_RES[i]));
  POST_CACHE.set(rho, out);
  return out;
}

export interface PairStats {
  n: number;
  meanPre: number;
  meanPost: number;
  change: number;
  sdPre: number;
  sdPost: number;
  varPre: number;
  varPost: number;
  cov: number;
  r: number;
  seGroups: number;
  dfGroups: number;
  tGroups: number;
  pGroups: number;
  diffs: number[];
  varDiff: number;
  sdDiff: number;
  sePairs: number;
  tPairs: number;
  pPairs: number;
  /** Ilu graczy ma krótszy / dłuższy czas po buildzie. */
  down: number;
  up: number;
}

/** Wszystko, co lekcja pokazuje o parze rzędów (odchylenia przez liczbę graczy − 1). */
export function pairStats(pre: readonly number[], post: readonly number[]): PairStats {
  const g = welchTTest(pre, post), p = pairedTTest(pre, post);
  const diffs = post.map((v, i) => v - pre[i]);
  const varDiff = variance(diffs, 1);
  return {
    n: pre.length, meanPre: mean(pre), meanPost: mean(post), change: mean(post) - mean(pre),
    sdPre: sd(pre, 1), sdPost: sd(post, 1), varPre: variance(pre, 1), varPost: variance(post, 1),
    cov: covariance(pre, post, 1), r: pearson(pre, post),
    seGroups: Math.sqrt(variance(pre, 1) / pre.length + variance(post, 1) / post.length), dfGroups: g.df ?? NaN,
    tGroups: g.statistic, pGroups: g.pValue,
    diffs, varDiff, sdDiff: Math.sqrt(varDiff), sePairs: Math.sqrt(varDiff / diffs.length), tPairs: p.statistic, pPairs: p.pValue,
    down: diffs.filter((d) => d < 0).length, up: diffs.filter((d) => d > 0).length,
  };
}

/**
 * Liczby tak, jak je pokazujemy (pokazane składniki dają pokazany wynik): zmiana 1 miejsce, wariancje i kowariancja 4,
 * odchylenia grup 2, odchylenie różnic 4, pierwiastek z liczby graczy 3, szumy (błędy standardowe) 4, t 2.
 * Szum par i t liczone z POKAZANYCH liczb.
 */
export interface Shown {
  change: number;
  varPre: number;
  varPost: number;
  cov: number;
  varDiff: number;
  seGroups: number;
  tGroups: number;
  sdDiff: number;
  sePairs: number;
  tPairs: number;
}
const roundTo = (x: number, d: number): number => {
  const v = Math.round(x * 10 ** d) / 10 ** d;
  return v === 0 ? 0 : v;
};
export function shown(s: PairStats): Shown {
  const change = roundTo(s.change, 1), varPre = roundTo(s.varPre, 4), varPost = roundTo(s.varPost, 4), cov = roundTo(s.cov, 4);
  const seGroups = roundTo(Math.sqrt(varPre / s.n + varPost / s.n), 4);
  const sdDiff = roundTo(s.sdDiff, 4);
  const sePairs = roundTo(sdDiff / roundTo(Math.sqrt(s.n), 3), 4);
  return { change, varPre, varPost, cov, varDiff: varPre + varPost - 2 * cov, seGroups, tGroups: change / seGroups, sdDiff, sePairs, tPairs: change / sePairs };
}

const STATS_CACHE = new Map<string, PairStats>();
/** Statystyki danych stałych przy pozycji suwaka korelacji (pamięć podręczna). */
export function statsAtRho(rhoSlider: number): PairStats {
  const key = String(rhoSlider);
  let s = STATS_CACHE.get(key);
  if (!s) {
    s = pairStats(PRE, postWithRho(rhoSlider));
    STATS_CACHE.set(key, s);
  }
  return s;
}
export const FIXED = statsAtRho(RHO_SHOWN);

/** Losowe sparowanie (pułapka 1): „po” przypisane do losowych „przed”. Zwraca kolejność indeksów „po”. */
export function randomPairing(rng: Rng, n: number = N): number[] {
  return rng.shuffle(Array.from({ length: n }, (_, i) => i));
}

/** Poziom klocka w rzędzie (0…2) z ziarna; klocki stykające się w poziomie dostają różne poziomy. */
export function rowLevels(values: readonly number[], rng: Rng, minGap: number, levels = 3): number[] {
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
  const out = new Array<number>(values.length).fill(0);
  const placed: number[] = [];
  for (const i of order) {
    const busy = new Set(placed.filter((j) => Math.abs(values[j] - values[i]) < minGap).map((j) => out[j]));
    const free = Array.from({ length: levels }, (_, k) => k).filter((k) => !busy.has(k));
    const pool = free.length ? free : Array.from({ length: levels }, (_, k) => k);
    out[i] = pool[rng.int(0, pool.length - 1)];
    placed.push(i);
  }
  return out;
}

// ───────────────────────────── piaskownica: losowe światy ─────────────────────────────

export interface WorldSettings {
  n: number;
  change: number;
  sdUnits: number;
  rho: number;
}
export const BASE_MS = mean(PRE);

/** Jeden świat: czas gracza przed = poziom + odchylenie × z1, po = poziom + zmiana + odchylenie × (korelacja × z1 + √(1 − korelacja²) × z2). */
export function drawWorld(w: WorldSettings, rng: Rng): { pre: number[]; post: number[] } {
  const k = Math.sqrt(Math.max(0, 1 - w.rho * w.rho));
  const pre: number[] = [], post: number[] = [];
  for (let i = 0; i < w.n; i++) {
    const z1 = rng.normal(), z2 = rng.normal();
    pre.push(BASE_MS + w.sdUnits * z1);
    post.push(BASE_MS + w.change + w.sdUnits * (w.rho * z1 + k * z2));
  }
  return { pre, post };
}

/** Szybkie p obu testów dla jednego świata (bez pełnego TestResult). */
export function quickP(pre: readonly number[], post: readonly number[]): { groups: number; pairs: number } {
  const n = pre.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += pre[i]; mb += post[i]; }
  ma /= n; mb /= n;
  let va = 0, vb = 0, c = 0;
  for (let i = 0; i < n; i++) { const a = pre[i] - ma, b = post[i] - mb; va += a * a; vb += b * b; c += a * b; }
  va /= n - 1; vb /= n - 1; c /= n - 1;
  const qa = va / n, qb = vb / n, se = Math.sqrt(qa + qb);
  const df = (qa + qb) ** 2 / ((qa * qa) / (n - 1) + (qb * qb) / (n - 1));
  const vd = Math.max(0, va + vb - 2 * c), sp = Math.sqrt(vd / n);
  const tg = (mb - ma) / se, tp = (mb - ma) / sp;
  return { groups: se > 0 ? 2 * tSf(Math.abs(tg), df) : 1, pairs: sp > 0 ? 2 * tSf(Math.abs(tp), n - 1) : mb === ma ? 1 : 0 };
}
