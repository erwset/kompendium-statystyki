/**
 * Lekcja 14.1 — model: gracze Stacji w trzech cechach, k-średnich i miary jakości podziału.
 * Czyste obliczenia, bez tekstów. Dane i dopasowania jednego ziarna liczone raz (pamięć podręczna modułu).
 *
 * Dane: trzy prawdziwe typy (wojownicy, odkrywcy, zaglądający) z rozkładów normalnych ze specyfikacji,
 * cechy zaokrąglone do całości i obcięte do ≥ 0. „Bez struktury": jedna chmura — każda cecha z rozkładu
 * normalnego o średniej i odchyleniu całej mieszanki (prawda liczona wzorem), cechy niezależne.
 */
import type { Env } from '../../engine/types';
import { computeCenters, kMeans, silhouetteScore, squaredDistance, standardizeFeatures, type Rows } from '../../stats/cluster';
import type { Rng } from '../../stats/rng';

export const N = 600;
export type Vec = [number, number, number];
export interface PlayerType { name: string; count: number; mean: Vec; sd: Vec }
export const TYPES: PlayerType[] = [
  { name: 'wojownicy', count: 200, mean: [25, 4, 35], sd: [5, 2, 8] },
  { name: 'odkrywcy', count: 150, mean: [5, 18, 40], sd: [3, 4, 10] },
  { name: 'zaglądający', count: 250, mean: [3, 3, 8], sd: [2, 1.5, 4] },
];
const SHARES = TYPES.map((t) => t.count / N);
/** Średnia i odchylenie każdej cechy w całej mieszance (prawda, wzorem): wariancja = Σ udział × (sd² + (średnia typu − średnia)²). */
export const MIX_MEAN = [0, 1, 2].map((j) => TYPES.reduce((s, t, i) => s + SHARES[i] * t.mean[j], 0)) as Vec;
export const MIX_SD = [0, 1, 2].map((j) => Math.sqrt(TYPES.reduce((s, t, i) => s + SHARES[i] * (t.sd[j] ** 2 + (t.mean[j] - MIX_MEAN[j]) ** 2), 0))) as Vec;
export const SEP_DEFAULT = 2;
export const K_TRUE = 3;
export const K_MAX_STEPS = 6;
export const KS = [1, 2, 3, 4, 5, 6] as const;
export const RESTARTS = 10;
export const SIL_SAMPLE = 500;
/** Od tylu graczy sylwetkę liczymy z próbki `SIL_SAMPLE` graczy (wszystkie pary byłyby za wolne). */
export const SIL_LIMIT = 1000;
export const SECONDS = 60;
export const DEFAULT_SEED_141 = 5;

/** Przykład ręczny (stałe ze specyfikacji). */
export const P: Vec = [12, 10, 30];
export const HAND: Record<'A' | 'B' | 'C', Vec> = { A: [25, 4, 35], B: [5, 18, 40], C: [3, 3, 8] };
export const B_FOUR: Vec[] = [[4, 20, 38], [6, 15, 45], [5, 17, 36], [9, 16, 41]];
export const Q: Vec = [20, 6, 30];

export const STEP_ORDER = ['punkty', 'odleglosc', 'start', 'przypisz', 'przesun', 'powtarzaj', 'skala', 'ile', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const sq = (a: readonly number[], b: readonly number[]): number => squaredDistance(a, b);
export const inSeconds = (v: readonly number[]): Vec => [v[0], v[1], v[2] * SECONDS];

// ───────────────────────────── dane ─────────────────────────────

export interface Players { rows: number[][]; truth: number[] | null }
export interface DrawOptions { n?: number; separation?: number; structure?: 'segments' | 'none' }

/** Gracze: typy z odstępem `separation` (2 = jak w specyfikacji, 0 = wszystkie średnie typów w jednym miejscu). */
export function drawPlayers(rng: Rng, { n = N, separation = SEP_DEFAULT, structure = 'segments' }: DrawOptions = {}): Players {
  const rows: number[][] = [];
  const cell = (m: number, s: number): number => Math.max(0, Math.round(rng.normal(m, s)));
  if (structure === 'none') {
    for (let i = 0; i < n; i++) rows.push([0, 1, 2].map((j) => cell(MIX_MEAN[j], MIX_SD[j])));
    return { rows, truth: null };
  }
  const truth: number[] = [];
  let left = n;
  TYPES.forEach((t, ti) => {
    const count = ti === TYPES.length - 1 ? left : Math.round(SHARES[ti] * n);
    left -= count;
    const m = t.mean.map((v, j) => MIX_MEAN[j] + (separation / 2) * (v - MIX_MEAN[j]));
    for (let i = 0; i < count; i++) {
      rows.push([0, 1, 2].map((j) => cell(m[j], t.sd[j])));
      truth.push(ti);
    }
  });
  return { rows, truth };
}

export interface Space { seconds: boolean; standardize: boolean }
/** Wiersze, na których liczy algorytm: sesja w minutach albo sekundach, z albo bez standaryzacji (odchylenie przez n − 1). */
export function spaceRows(rows: readonly number[][], { seconds, standardize }: Space): Rows {
  const r = seconds ? rows.map(inSeconds) : rows;
  return standardize ? standardizeFeatures(r, 1).rows : r;
}

// ───────────────────────────── dopasowanie numerów ─────────────────────────────

/** Tabela: ile graczy skupiska c jest typu t. */
function table(labels: readonly number[], truth: readonly number[], k: number): number[][] {
  const c = Array.from({ length: k }, () => new Array<number>(TYPES.length).fill(0));
  labels.forEach((l, i) => (c[l][truth[i]] += 1));
  return c;
}

/** Najlepsze dopasowanie typ → skupisko (różne skupiska; −1 = typ bez skupiska, gdy k < 3). */
function bestMatch(c: number[][], k: number): { hit: number; map: number[] } {
  let best = { hit: -1, map: [] as number[] };
  const rec = (t: number, used: number[], hit: number, map: number[]): void => {
    if (t === TYPES.length) {
      if (hit > best.hit) best = { hit, map: [...map] };
      return;
    }
    if (TYPES.length - t > k - used.length) rec(t + 1, used, hit, [...map, -1]);
    for (let cl = 0; cl < k; cl++) if (!used.includes(cl)) rec(t + 1, [...used, cl], hit + c[cl][t], [...map, cl]);
  };
  rec(0, [], 0, []);
  return best;
}

/** Zgodność z prawdziwymi typami: odsetek graczy w „dobrym" skupisku po najlepszym dopasowaniu numerów. */
export function agreement(labels: readonly number[], truth: readonly number[], k: number): number {
  return bestMatch(table(labels, truth, k), k).hit / labels.length;
}

/** Nowe numery skupisk: skupisko dopasowane do typu t dostaje miejsce według t (kolory typów), reszta za nimi. */
function alignment(labels: readonly number[], truth: readonly number[] | null, k: number): number[] {
  const order = Array.from({ length: k }, (_, c) => c);
  if (truth) {
    const { map } = bestMatch(table(labels, truth, k), k);
    const key = (c: number): number => (map.includes(c) ? map.indexOf(c) : TYPES.length + c);
    order.sort((a, b) => key(a) - key(b));
  }
  const perm = new Array<number>(k);
  order.forEach((c, i) => (perm[c] = i));
  return perm;
}

// ───────────────────────────── dopasowania ─────────────────────────────

export interface Fit { k: number; labels: number[]; centers: number[][]; wcss: number; sil: number; iterations: number }

/** Środki w minutach (do rysowania): średnie surowych cech graczy w skupisku. */
export const displayCenters = (rows: readonly number[][], labels: readonly number[], k: number, prev?: readonly number[][]): number[][] =>
  computeCenters(rows, labels, k, prev).map((c) => Array.from(c));

/** Średnia sylwetka; przy więcej niż `SIL_LIMIT` graczach — z losowej próbki `SIL_SAMPLE` graczy. */
export function silhouetteOf(space: Rows, labels: readonly number[], rng: Rng | null): number {
  if (new Set(labels).size < 2) return NaN;
  if (space.length <= SIL_LIMIT || !rng) return silhouetteScore(space, labels);
  const idx = Array.from({ length: space.length }, (_, i) => i);
  for (let i = 0; i < SIL_SAMPLE; i++) {
    const j = i + Math.floor(rng.float() * (idx.length - i));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  const pick = idx.slice(0, SIL_SAMPLE);
  return silhouetteScore(pick.map((i) => space[i]), pick.map((i) => labels[i]));
}

/** Najlepszy z kilku startów (najmniejsza suma kwadratów), numery dopasowane do typów. */
export function fitBest(rows: readonly number[][], truth: readonly number[] | null, space: Rows, k: number, rng: Rng, restarts = RESTARTS, init: 'random' | 'plusplus' = 'plusplus'): Fit {
  let best: ReturnType<typeof kMeans> | null = null;
  for (let r = 0; r < Math.max(1, restarts); r++) {
    const fit = kMeans(space, k, { init, rng, trace: false });
    if (!best || fit.wcss < best.wcss) best = fit;
  }
  const b = best as ReturnType<typeof kMeans>;
  const perm = alignment(Array.from(b.labels), truth, k);
  const labels = Array.from(b.labels, (l) => perm[l]);
  return { k, labels, centers: displayCenters(rows, labels, k), wcss: b.wcss, sil: silhouetteOf(space, labels, rng), iterations: b.iterations };
}

export interface TraceStep { labels: number[]; centers: number[][]; wcss: number; changed: number }

/** Jeden przebieg ze startu losowego (ślad do animacji), numery dopasowane do typów po końcowym podziale. */
export function traceRun(rows: readonly number[][], truth: readonly number[] | null, space: Rows, k: number, rng: Rng, init: 'random' | 'plusplus' = 'random'): TraceStep[] {
  const run = kMeans(space, k, { init, rng, trace: true });
  const perm = alignment(Array.from(run.labels), truth, k);
  const toRaw = (c: Float64Array): number[] => (space === rows ? Array.from(c) : [c[0], c[1], c[2]]);
  return run.trace.map((st) => {
    const permuted: number[][] = new Array(k);
    st.centers.forEach((c, i) => (permuted[perm[i]] = toRaw(c)));
    return { labels: Array.from(st.labels, (l) => perm[l]), centers: permuted, wcss: st.wcss, changed: st.changed };
  });
}

/** Ile obrotów (przesuń + przypisz) do pierwszego, w którym nikt nie zmienił skupiska. */
export const roundsToCalm = (trace: readonly TraceStep[]): number => trace.length - 1;

/** Liczba skupisk z najwyższą średnią sylwetką (wszystkie remisy na pokazanych dwóch miejscach). */
export function bestKs(curve: readonly Fit[]): number[] {
  const shown = curve.filter((f) => f.k > 1).map((f) => ({ k: f.k, s: Math.round(f.sil * 100) }));
  const top = Math.max(...shown.map((x) => x.s));
  return shown.filter((x) => x.s === top).map((x) => x.k);
}

/** Łokieć: k najdalej od prostej łączącej pierwszy i ostatni punkt krzywej (obie osie skalowane do 0…1). */
export function elbowK(curve: readonly Fit[]): number {
  const a = curve[0], b = curve[curve.length - 1];
  let best = a.k, far = -1;
  for (const f of curve) {
    const x = (f.k - a.k) / (b.k - a.k), y = (f.wcss - b.wcss) / (a.wcss - b.wcss);
    const d = Math.abs(x + y - 1) / Math.SQRT2;
    if (d > far + 1e-12) { far = d; best = f.k; }
  }
  return best;
}

// ───────────────────────────── świat lekcji (jedno ziarno) ─────────────────────────────

export interface LessonWorld {
  rows: number[][];
  truth: number[];
  std: Rows;
  trace: TraceStep[];
  sec: Fit;
  curve: Fit[];
  none: { rows: number[][]; std: Rows; curve: Fit[] };
  sdSession: number;
  meanSession: number;
}

/** Generatory lekcji: dane, start kroków, dopasowania, chmura bez struktury — niezależne gałęzie jednego strumienia. */
export function rngs(env: Env): { data: Rng; start: Rng; fit: Rng; none: Rng; extra: Rng } {
  const r = env.rng(1);
  return { data: r.fork(), start: r.fork(), fit: r.fork(), none: r.fork(), extra: r.fork() };
}

const cache = new Map<number, LessonWorld>();
export function lessonWorld(env: Env): LessonWorld {
  const hit = cache.get(env.seed);
  if (hit) return hit;
  const g = rngs(env);
  const { rows, truth } = drawPlayers(g.data);
  const t = truth as number[];
  const std = spaceRows(rows, { seconds: false, standardize: true });
  const trace = traceRun(rows, t, rows, K_TRUE, g.start);
  const secRows = spaceRows(rows, { seconds: true, standardize: false });
  const sec = fitBest(rows, t, secRows, K_TRUE, g.fit);
  const curve = KS.map((k) => fitBest(rows, t, std, k, g.fit));
  const none = drawPlayers(g.none, { structure: 'none' });
  const noneStd = spaceRows(none.rows, { seconds: false, standardize: true });
  const noneCurve = KS.map((k) => fitBest(none.rows, null, noneStd, k, g.fit));
  const sess = rows.map((r) => r[2]);
  const meanSession = sess.reduce((a, b) => a + b, 0) / sess.length;
  const sdSession = Math.sqrt(sess.reduce((a, b) => a + (b - meanSession) ** 2, 0) / (sess.length - 1));
  const w: LessonWorld = { rows, truth: t, std, trace, sec, curve, none: { rows: none.rows, std: noneStd, curve: noneCurve }, sdSession, meanSession };
  if (cache.size > 12) cache.clear();
  cache.set(env.seed, w);
  return w;
}

/** Werdykt predykcji „po ilu obrotach spokój". Odpowiedź „nigdy" (najwyższa wartość suwaka) — zawsze daleko. */
export const NEVER = 40;
export function roundsVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (guess >= NEVER) return 'daleko';
  const d = Math.abs(guess - truth);
  return d <= 1 ? 'trafione' : d <= 3 ? 'blisko' : 'daleko';
}

/** Werdykt predykcji sylwetki chmury bez struktury. Typowa pomyłka (≥ 0,6: „trzy wyraźne grupy") — zawsze daleko. */
export const SIL_MISTAKE = 0.6;
export function silVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (guess >= SIL_MISTAKE) return 'daleko';
  const d = Math.abs(guess - truth);
  return d <= 0.1 + 1e-9 ? 'trafione' : d <= 0.2 + 1e-9 ? 'blisko' : 'daleko';
}
