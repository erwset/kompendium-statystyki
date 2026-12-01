/**
 * Lekcja 14.2 — model: trzy cechy zaangażowania (sesje w tygodniu, minuty na sesję, odwiedzone strefy),
 * składowe główne, obrót chmury, przykład 2D, odejścia do pułapki. Czyste obliczenia, bez tekstów.
 *
 * Dane: chmura z normalnego wielowymiarowego o zadanych korelacjach (src/stats/dist.ts), bo generatora
 * `drawPlayerFeatures` w src/world nie ma. Cechy podawane są od razu jako wyniki z (średnia 0, odchylenie 1);
 * średnie i odchylenia ze specyfikacji (4 ± 2, 25 ± 10, 3,5 ± 1,2) służą tylko do opisu.
 * Analiza = `pca` z src/stats/cluster.ts na cechach wystandaryzowanych (macierz kowariancji = macierz korelacji).
 */
import type { Env } from '../../engine/types';
import { jacobiEigen, pca, standardizeFeatures, type PcaFit } from '../../stats/cluster';
import { multivariateNormalDist } from '../../stats/dist';

export const N = 800;
export const N2D = 120;
export const STREAM_DATA = 1, STREAM_2D = 2, STREAM_CHURN = 3;
export const DEFAULT_SEED_142 = 19;
export const FEATURES = [
  { id: 'sesje', name: 'sesje w tygodniu', label: 'sesje', mean: 4, sd: 2 },
  { id: 'minuty', name: 'minuty na sesję', label: 'minuty', mean: 25, sd: 10 },
  { id: 'strefy', name: 'odwiedzone strefy', label: 'strefy', mean: 3.5, sd: 1.2 },
] as const;
export const P = FEATURES.length;
/** Korelacje par: sesje–minuty, sesje–strefy, minuty–strefy. */
export type Corr = [number, number, number];
export const CORR: Corr = [0.7, 0.6, 0.5];
export const PAIR_NAMES = ['sesje–minuty', 'sesje–strefy', 'minuty–strefy'] as const;
/** Przykład 2D (krok 3): korelacja dwóch cech. */
export const R2D = 0.8;
export const ANGLE_DEFAULT = 45;
export const K_DEFAULT = 2;
export const SD_MIN_DEFAULT = 10;
/** Gracz z kroku 6 (wyniki z trzech cech). */
export const PLAYER_Z = [1.5, 1.0, 0.5] as const;
/** Ile odcinków gracz–cień rysujemy. */
export const SEG = 30;
export const MIN_EIG = 0.02;
export const BINS = 5;
export const CHURN_BASE = -0.9, CHURN_SLOPE = 1.1;
/** Typowa pomyłka predykcji: „trzy cechy, każda po równo”. */
export const EQUAL_SHARE = 100 / P;

export const STEP_ORDER = ['chmura', 'rozrzut', 'dwa-wymiary', 'obrot', 'osypisko', 'przepis', 'ile', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Zaokrąglenie jak w teście działań w tekście (połówki w górę) — każda pokazana liczba przechodzi przez nie. */
export const rnd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d || 0;

export const corrMatrix = (c: Corr): number[][] => [[1, c[0], c[1]], [c[0], 1, c[2]], [c[1], c[2], 1]];

/** Najmniejsza wartość własna macierzy korelacji (> 0 = ustawienie możliwe). */
export const minEigenvalue = (c: Corr): number => jacobiEigen(corrMatrix(c)).values[P - 1];

/**
 * Korelacje, które da się naprawdę ustawić razem: gdy macierz nie jest dodatnio określona (np. 0,9; 0,9; −0,9),
 * wszystkie trzy skracamy o ten sam czynnik. Macierz (1 − f) × jedynkowa + f × zadana ma najmniejszą wartość własną
 * (1 − f) + f × μ, więc czynnik wychodzi wprost.
 */
export function usableCorr(c: Corr): { used: Corr; factor: number } {
  const mu = minEigenvalue(c);
  if (mu >= MIN_EIG) return { used: c, factor: 1 };
  const factor = (1 - MIN_EIG) / (1 - mu);
  return { used: c.map((x) => x * factor) as Corr, factor };
}

// ───────────────────────────── prawda (bez losowania) ─────────────────────────────

export interface Truth {
  /** Rozrzuty składowych (wartości własne), malejąco. */
  values: number[];
  total: number;
  /** Udziały 0…1. */
  ratios: number[];
  /** Kierunki składowych (przepisy), znak: największa co do modułu waga dodatnia. */
  vectors: number[][];
  /** Korelacja cechy ze składową: loadings[k][j]. */
  loadings: number[][];
}

/** Prawda z macierzy korelacji i odchyleń cech (odchylenia 1 = analiza na cechach wystandaryzowanych). */
export function truthOf(c: Corr, sd: readonly number[] = [1, 1, 1]): Truth {
  const R = corrMatrix(c);
  const cov = R.map((row, i) => row.map((x, j) => x * sd[i] * sd[j]));
  const e = jacobiEigen(cov);
  const values = Array.from(e.values);
  const total = values.reduce((a, b) => a + b, 0);
  const vectors = e.vectors.map((v) => Array.from(v));
  return { values, total, ratios: values.map((v) => v / total), vectors, loadings: vectors.map((v, k) => v.map((w, j) => (w * Math.sqrt(values[k])) / sd[j])) };
}
export const TRUTH = truthOf(CORR);

// ───────────────────────────── dane i analiza ─────────────────────────────

export interface Analysis {
  n: number;
  /** Korelacje użyte naprawdę (po ewentualnym skróceniu) i czynnik skrócenia (1 = bez skrócenia). */
  corr: Corr;
  factor: number;
  standardized: boolean;
  sdMin: number;
  /** Ile jednostek sceny na jednostkę danych. */
  scale: number;
  /** Współrzędne graczy w osiach cech (środek w zerze) × skala — przed obrotem. */
  pts: Float64Array[];
  /** Rozrzuty składowych, kierunki (prawoskrętne: znak trzeciego dobrany tak, by obrót miał wyznacznik +1), udziały. */
  values: number[];
  vectors: number[][];
  ratios: number[];
  /** Korelacja cechy ze składową z próby: loadings[k][j]. */
  loadings: number[][];
  /** Współrzędne graczy na składowych (bez skali). */
  scores: Float64Array[];
  sampleCorr: number[][];
  truth: Truth;
}

const det3 = (m: number[][]): number =>
  m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

const cache = new Map<string, Analysis>();

export interface AnalyseOptions { n?: number; corr?: Corr; standardized?: boolean; sdMin?: number }

/** Dane i składowe jednego ustawienia (raz na ziarno i ustawienia). Pierwsi n graczy są ci sami niezależnie od n. */
export function analyse(env: Env, o: AnalyseOptions = {}): Analysis {
  const n = o.n ?? N, standardized = o.standardized ?? true, sdMin = o.sdMin ?? SD_MIN_DEFAULT;
  const { used, factor } = usableCorr(o.corr ?? CORR);
  const key = `${env.seed}|${n}|${used.join(',')}|${standardized}|${standardized ? 0 : sdMin}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const sd = standardized ? [1, 1, 1] : [1, sdMin, 1];
  const z = multivariateNormalDist([0, 0, 0], corrMatrix(used)).sampleMany(env.rng(STREAM_DATA), n);
  const rows = z.map((r) => r.map((v, j) => v * sd[j]));
  const fit: PcaFit = pca(rows, { standardize: standardized });
  const std = standardizeFeatures(rows, 1);
  const scale = standardized ? 1 : Math.min(1, 4 / (3 * Math.max(1, sdMin)));
  const pts = rows.map((r, i) => Float64Array.from(r, (v, j) => (standardized ? std.rows[i][j] : (v - fit.means[j]) * scale)));
  const vectors = fit.components.map((v) => Array.from(v));
  const flip = det3(vectors) < 0 ? -1 : 1;
  vectors[2] = vectors[2].map((v) => v * flip);
  const values = Array.from(fit.eigenvalues);
  const total = values.reduce((a, b) => a + b, 0);
  const sdCols = standardized ? [1, 1, 1] : Array.from(std.sds);
  const scores = fit.scores.map((s) => Float64Array.from([s[0], s[1], s[2] * flip]));
  const corrS = Array.from({ length: P }, (_, a) => Array.from({ length: P }, (_, b) => {
    let sab = 0;
    for (const r of std.rows) sab += r[a] * r[b];
    return sab / (n - 1);
  }));
  const out: Analysis = {
    n, corr: used, factor, standardized, sdMin, scale, pts, values, vectors, ratios: values.map((v) => v / total),
    loadings: vectors.map((v, k) => v.map((w, j) => (w * Math.sqrt(values[k])) / sdCols[j])), scores, sampleCorr: corrS, truth: truthOf(used, sd),
  };
  if (cache.size > 24) cache.clear();
  cache.set(key, out);
  return out;
}

/** Dane lekcji: 800 graczy, korelacje 0,7 / 0,6 / 0,5, cechy wystandaryzowane. */
export const world = (env: Env): Analysis => analyse(env);

// ───────────────────────────── pokazane liczby (wszystko z pokazanych zaokrągleń) ─────────────────────────────

export interface Shown {
  /** Rozrzuty składowych, trzy miejsca. */
  lam: number[];
  /** Udziały w % (jedno miejsce) = pokazany rozrzut / liczba cech. */
  share: number[];
  /** Narastająco: suma pokazanych rozrzutów i jej udział w %. */
  cumLam: number[];
  cum: number[];
  /** Przepisy (dwa miejsca), pierwiastek z pokazanego rozrzutu (dwa miejsca) i ładunki = waga × pierwiastek. */
  w: number[][];
  root: number[];
  load: number[][];
}

/** Liczby kroków (próba albo prawda): analiza na cechach wystandaryzowanych, więc rozrzut całości = liczba cech. */
export function shownOf(a: { values: readonly number[]; vectors: readonly (readonly number[])[] }): Shown {
  const lam = a.values.map((v) => rnd(v, 3));
  const cumLam: number[] = [];
  lam.reduce((s, v, k) => (cumLam[k] = rnd(s + v, 3)), 0);
  const w = a.vectors.map((v) => v.map((x) => rnd(x, 2)));
  const root = lam.map((v) => rnd(Math.sqrt(v), 2));
  return {
    lam, share: lam.map((v) => rnd((100 * v) / P, 1)), cumLam, cum: cumLam.map((v) => rnd((100 * v) / P, 1)),
    w, root, load: w.map((row, k) => row.map((x) => rnd(x * root[k], 2))),
  };
}

/** To samo dla prawdy (macierz korelacji 0,7 / 0,6 / 0,5, bez losowania). */
export const TRUTH_SHOWN = shownOf(TRUTH);

/** Wynik gracza na składowej k z pokazanych wag (dwa miejsca): suma waga × wynik z. */
export const playerScore = (w: readonly number[]): number => rnd(w[0] * PLAYER_Z[0] + w[1] * PLAYER_Z[1] + w[2] * PLAYER_Z[2], 2);

/** Wszystkie wagi 1. składowej dodatnie i różniące się o najwyżej 0,15 — „ogólne zaangażowanie”. */
export const isGeneral = (w: readonly number[]): boolean => w.every((x) => x > 0) && Math.max(...w) - Math.min(...w) <= 0.15;
/** 2. składowa: strefy po jednej stronie, minuty i sesje po drugiej (z wyraźną wagą minut). */
export const isStyle = (w: readonly number[]): boolean => w[2] > 0.3 && w[1] < -0.3 && w[0] < 0;

// ───────────────────────────── obrót chmury ─────────────────────────────

type Quat = [number, number, number, number];
const quatOf = (m: number[][]): Quat => {
  const tr = m[0][0] + m[1][1] + m[2][2];
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return [s / 4, (m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s]; }
  if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; return [(m[2][1] - m[1][2]) / s, s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s]; }
  if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; return [(m[0][2] - m[2][0]) / s, (m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s]; }
  const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2;
  return [(m[1][0] - m[0][1]) / s, (m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4];
};
const matOf = ([w, x, y, z]: Quat): number[][] => [
  [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
  [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
  [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
];
const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** Obrót o ułamek t drogi od osi cech (t = 0) do osi składowych (t = 1, macierz z kierunkami w wierszach). Obracamy kąt, nie współrzędne. */
export function rotationAt(vectors: number[][], t: number): number[][] {
  if (t <= 0) return IDENTITY;
  if (t >= 1) return vectors;
  let q = quatOf(vectors);
  if (q[0] < 0) q = [-q[0], -q[1], -q[2], -q[3]];
  const half = Math.acos(Math.min(1, q[0]));
  const s = Math.sqrt(Math.max(0, 1 - q[0] * q[0]));
  if (s < 1e-9) return IDENTITY;
  const c = Math.cos(half * t), sn = Math.sin(half * t);
  return matOf([c, (q[1] / s) * sn, (q[2] / s) * sn, (q[3] / s) * sn]);
}

export const rotate = (m: number[][], p: ArrayLike<number>): [number, number, number] => [
  m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2],
  m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2],
  m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2],
];

// ───────────────────────────── przykład 2D ─────────────────────────────

export interface Plane2D { pts: Array<[number, number]> }
const cache2d = new Map<number, Plane2D>();

/** Dwie cechy o korelacji dokładnie R2D w próbie (losowanie przerobione tak, by próbkowa kowariancja = zadana). */
export function plane2d(env: Env): Plane2D {
  const hit = cache2d.get(env.seed);
  if (hit) return hit;
  const r = env.rng(STREAM_2D);
  const raw = Array.from({ length: N2D }, () => [r.normal(), r.normal()]);
  const m = [0, 1].map((j) => raw.reduce((s, p) => s + p[j], 0) / N2D);
  const c = raw.map((p) => [p[0] - m[0], p[1] - m[1]]);
  const a = c.reduce((s, p) => s + p[0] * p[0], 0) / (N2D - 1), b = c.reduce((s, p) => s + p[0] * p[1], 0) / (N2D - 1), d = c.reduce((s, p) => s + p[1] * p[1], 0) / (N2D - 1);
  const l11 = Math.sqrt(a), l21 = b / l11, l22 = Math.sqrt(d - l21 * l21);
  const pts = c.map((p): [number, number] => {
    const y1 = p[0] / l11, y2 = (p[1] - l21 * y1) / l22;
    return [y1, R2D * y1 + Math.sqrt(1 - R2D * R2D) * y2];
  });
  const out = { pts };
  cache2d.set(env.seed, out);
  return out;
}

/** Rozrzut cieni na prostej pod kątem `deg` do osi poziomej: wariancja rzutów punktów (dzielnik n − 1). */
export function spread2d(pts: ReadonlyArray<readonly [number, number]>, deg: number): number {
  const u = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const s = pts.map((p) => p[0] * u[0] + p[1] * u[1]);
  const m = s.reduce((a, b) => a + b, 0) / s.length;
  return s.reduce((a, b) => a + (b - m) ** 2, 0) / (s.length - 1);
}

// ───────────────────────────── odejścia (pułapka 2) ─────────────────────────────

export interface ChurnBins {
  /** rates[c][b] = odsetek odejść w koszyku b (od najniższych wyników) składowej c (0 = 1., 1 = 2.). */
  rates: number[][];
  mean: number;
}

/** Odejścia losowane z szansą zależną od wyniku JEDNEJ składowej (dependsOn); PCA tego nie widzi. Te same losy przy obu ustawieniach. */
export function churnBins(env: Env, a: Analysis, dependsOn: 0 | 1): ChurnBins {
  const r = env.rng(STREAM_CHURN);
  const z = a.scores.map((s) => [s[0] / Math.sqrt(a.values[0]), s[1] / Math.sqrt(a.values[1])]);
  const left = z.map((s) => { const p = 1 / (1 + Math.exp(-(CHURN_BASE + CHURN_SLOPE * s[dependsOn]))); return r.float() < p ? 1 : 0; });
  const rates = [0, 1].map((c) => {
    const order = z.map((_, i) => i).sort((i, j) => z[i][c] - z[j][c] || i - j);
    return Array.from({ length: BINS }, (_, b) => {
      const idx = order.slice(Math.floor((b * order.length) / BINS), Math.floor(((b + 1) * order.length) / BINS));
      return idx.reduce((s, i) => s + left[i], 0) / idx.length;
    });
  });
  return { rates, mean: left.reduce((s: number, v) => s + v, 0) / left.length };
}

// ───────────────────────────── werdykty predykcji ─────────────────────────────

/**
 * Udział 1. składowej w procentach: trafione ±4 pkt, blisko ±10 pkt; nazwana pomyłka („każda po równo”, czyli ok. 33%)
 * nigdy nie jest „blisko”. `mistake` — druga nazwana pomyłka (np. „korelacja 0,9 = 90%”).
 */
export function shareVerdict(guess: number, truth: number, tight = 4, mistake?: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(guess - EQUAL_SHARE) <= 2) return 'daleko';
  if (mistake !== undefined && Math.abs(guess - mistake) <= 1) return 'daleko';
  const d = Math.abs(guess - truth);
  return d <= tight ? 'trafione' : d <= 10 ? 'blisko' : 'daleko';
}
