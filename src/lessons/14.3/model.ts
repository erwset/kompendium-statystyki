/**
 * Lekcja 14.3 — model: gracze Stacji w trzech cechach (jak w 14.1), stabilność skupisk przy bootstrapie
 * (skorygowany indeks Randa), segment wyznaczony po wyniku (Poisson) i przeszukiwanie podziałów.
 * Czyste obliczenia, bez tekstów. Dane i próby jednego ziarna liczone raz (pamięć podręczna modułu).
 *
 * Dane: zestaw A — trzy prawdziwe typy (liczby ze specyfikacji 14.1), zestaw B — jedna chmura o tych samych
 * średnich i odchyleniach cech (cechy niezależne). Cechy zaokrąglone do całości i obcięte do ≥ 0.
 */
import type { Env } from '../../engine/types';
import { adjustedRandIndex, assignToNearest, contingencyTable, kMeansBest, pca, silhouetteScore, standardizeFeatures, type Rows } from '../../stats/cluster';
import { poissonPmf, samplePoisson } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

export const N = 600;
export const K = 3;
export const DRAWS = 30;
export const RESTARTS = 5;
export const STREAM = 1;
export const DEFAULT_SEED_143 = 5;
/** Średnia przy której „stabilny” (od tego indeksu) i „rozpada się” (poniżej niego). */
export const STABLE = 0.85;
export const FALLS = 0.5;
/** „Jakiś wzór, ale granice płyną”: przedział średniego indeksu między rozpadem a stabilnością (reguła orientacyjna). */
export const PLAUSIBLE: [number, number] = [0.6, 0.75];
/** Cecha, wzdłuż której rysujemy granice skupisk: długość sesji (numer cechy w wierszu [Arena, teleporty, sesja]). */
export const AXIS = 2;
export const FEATURE_NAMES = ['minuty w Arenie', 'teleporty', 'długość sesji'] as const;

export type Vec = [number, number, number];
interface PlayerType { count: number; mean: Vec; sd: Vec }
const TYPES: PlayerType[] = [
  { count: 200, mean: [25, 4, 35], sd: [5, 2, 8] },
  { count: 150, mean: [5, 18, 40], sd: [3, 4, 10] },
  { count: 250, mean: [3, 3, 8], sd: [2, 1.5, 4] },
];
const SHARES = TYPES.map((t) => t.count / N);
const MIX_MEAN = [0, 1, 2].map((j) => TYPES.reduce((s, t, i) => s + SHARES[i] * t.mean[j], 0)) as Vec;
const MIX_SD = [0, 1, 2].map((j) => Math.sqrt(TYPES.reduce((s, t, i) => s + SHARES[i] * (t.sd[j] ** 2 + (t.mean[j] - MIX_MEAN[j]) ** 2), 0))) as Vec;
export const SEP_DEFAULT = 2;

// ───────────────────────────── gracze ─────────────────────────────

export interface DrawOptions { n?: number; separation?: number; structure?: 'segments' | 'none' }

/** Wiersze [Arena, teleporty, sesja]: typy z odstępem `separation` (2 = jak w specyfikacji, 0 = wszystkie typy w jednym miejscu) albo jedna chmura. */
export function drawPlayerRows(rng: Rng, { n = N, separation = SEP_DEFAULT, structure = 'segments' }: DrawOptions = {}): number[][] {
  const rows: number[][] = [];
  const cell = (m: number, s: number): number => Math.max(0, Math.round(rng.normal(m, s)));
  if (structure === 'none') {
    for (let i = 0; i < n; i++) rows.push([0, 1, 2].map((j) => cell(MIX_MEAN[j], MIX_SD[j])));
    return rows;
  }
  let left = n;
  TYPES.forEach((t, ti) => {
    const count = ti === TYPES.length - 1 ? left : Math.round(SHARES[ti] * n);
    left -= count;
    const m = t.mean.map((v, j) => MIX_MEAN[j] + (separation / 2) * (v - MIX_MEAN[j]));
    for (let i = 0; i < count; i++) rows.push([0, 1, 2].map((j) => cell(m[j], t.sd[j])));
  });
  return rows;
}

export interface Players {
  rows: number[][];
  /** Cechy wystandaryzowane (odchylenie przez n − 1). */
  std: Rows;
  means: number[];
  sds: number[];
  /** Rzut na dwie pierwsze składowe główne, przeskalowany do [−1, 1]. */
  xy: Array<[number, number]>;
}

export function preparePlayers(rows: number[][]): Players {
  const sd = standardizeFeatures(rows, 1);
  const scores = pca(sd.rows).scores;
  let top = 1e-9;
  for (const s of scores) top = Math.max(top, Math.abs(s[0]), Math.abs(s[1]));
  return { rows, std: sd.rows, means: Array.from(sd.means), sds: Array.from(sd.sds), xy: scores.map((s) => [s[0] / top, s[1] / top]) };
}

// ───────────────────────────── podział pełny i próby ─────────────────────────────

export interface Partition { k: number; labels: number[]; centers: number[][] }

/** Podział pełny: najlepszy z kilku startów; numery skupisk uporządkowane malejąco po minutach w Arenie (stałe kolory). */
export function fitPartition(pl: Players, k: number, rng: Rng, restarts: number = RESTARTS): Partition {
  const fit = kMeansBest(pl.std, k, rng, restarts);
  const order = Array.from({ length: k }, (_, c) => c).sort((a, b) => fit.centers[b][0] - fit.centers[a][0] || a - b);
  const perm = new Array<number>(k);
  order.forEach((c, i) => (perm[c] = i));
  return { k, labels: Array.from(fit.labels, (l) => perm[l]), centers: order.map((c) => Array.from(fit.centers[c])) };
}

/** Granice na cesze AXIS (minuty): połowa drogi między sąsiednimi środkami skupisk, patrząc wzdłuż tej cechy. */
export function cutsOf(centers: readonly (readonly number[])[], pl: Players): number[] {
  const v = centers.map((c) => c[AXIS] * pl.sds[AXIS] + pl.means[AXIS]).sort((a, b) => a - b);
  return v.slice(1).map((x, i) => (x + v[i]) / 2);
}

export interface Draw { ari: number; distinct: number; changed: number; cuts: number[] }

/**
 * Jedna próba bootstrapowa: losujemy n graczy ze zwracaniem, liczymy k-średnich od nowa na tej próbie,
 * potem przypisujemy WSZYSTKICH pierwotnych graczy do nowych środków i porównujemy z podziałem pełnym.
 * `changed` = ilu graczy zmieniło skupisko, gdy każdemu nowemu skupisku damy kolor tego starego, z którym ma najwięcej wspólnych graczy.
 */
export function drawOnce(pl: Players, ref: Partition, rng: Rng, restarts: number = RESTARTS): Draw & { labels: number[] } {
  const n = pl.std.length;
  const idx = new Int32Array(n);
  const sample: Rows[number][] = new Array(n);
  for (let i = 0; i < n; i++) { idx[i] = rng.int(0, n - 1); sample[i] = pl.std[idx[i]]; }
  const distinct = new Set(idx).size;
  const fit = kMeansBest(sample, Math.min(ref.k, distinct), rng, restarts);
  const raw = assignToNearest(pl.std, fit.centers);
  const table = contingencyTable(raw, ref.labels);
  const map = new Map<number, number>();
  let kept = 0;
  table.rowsLabels.forEach((l, r) => {
    let best = 0;
    table.counts[r].forEach((x, c) => { if (x > table.counts[r][best]) best = c; });
    map.set(Number(l), Number(table.columnLabels[best]));
    kept += table.counts[r][best];
  });
  return { ari: adjustedRandIndex(ref.labels, raw), distinct, changed: n - kept, cuts: cutsOf(fit.centers.map((c) => Array.from(c)), pl), labels: Array.from(raw, (l) => map.get(l) as number) };
}

export interface Boot { ref: Partition; refCuts: number[]; draws: Draw[]; firstLabels: number[] }

/** Podział pełny + `draws` prób bootstrapowych (osobne generatory: dopasowanie i losowania). */
export function bootstrapSet(pl: Players, k: number, rngFit: Rng, rngBoot: Rng, draws: number = DRAWS, restarts: number = RESTARTS): Boot {
  const ref = fitPartition(pl, k, rngFit, restarts);
  const out: Draw[] = [];
  let firstLabels: number[] = ref.labels;
  for (let b = 0; b < draws; b++) {
    const { labels, ...d } = drawOnce(pl, ref, rngBoot, restarts);
    if (b === 0) firstLabels = labels;
    out.push(d);
  }
  return { ref, refCuts: cutsOf(ref.centers, pl), draws: out, firstLabels };
}

export const total = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
/** Średnia z sumą zaokrągloną do trzech miejsc: wzór „suma / liczba prób” z liczbami pokazanymi w lekcji daje dokładnie pokazaną średnią. */
export const mean = (xs: readonly number[]): number => (xs.length ? Math.round(total(xs) * 1000) / 1000 / xs.length : NaN);
export const aris = (b: { draws: readonly Draw[] }, upTo: number = b.draws.length): number[] => b.draws.slice(0, upTo).map((d) => d.ari);
export interface Spread { mean: number; min: number; max: number }
export const spreadOf = (xs: readonly number[]): Spread => ({ mean: mean(xs), min: Math.min(...xs), max: Math.max(...xs) });

/** Średnia sylwetka podziału pełnego; z losowej próbki 500 graczy przy większej liczbie (wszystkie pary byłyby za wolne). */
export function silhouetteOf(pl: Players, labels: readonly number[], rng: Rng): number {
  if (new Set(labels).size < 2) return NaN;
  const n = labels.length;
  if (n <= 1000) return silhouetteScore(pl.std, labels);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < 500; i++) { const j = i + Math.floor(rng.float() * (n - i)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const pick = idx.slice(0, 500);
  return silhouetteScore(pick.map((i) => pl.std[i]), pick.map((i) => labels[i]));
}

// ───────────────────────────── świat kroków (jedno ziarno) ─────────────────────────────

export type SetId = 'A' | 'B';
export interface SetWorld { id: SetId; players: Players; boot: Boot; stats: Spread }

/** Sześć niezależnych gałęzi jednego strumienia: dane, dopasowanie i losowania dla zestawu A, potem B. */
export function streams(env: Env): Rng[] {
  const r = env.rng(STREAM);
  return [r.fork(), r.fork(), r.fork(), r.fork(), r.fork(), r.fork()];
}

const cache = new Map<string, SetWorld>();
export function setWorld(env: Env, id: SetId): SetWorld {
  const key = `${env.seed}${id}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const g = streams(env), o = id === 'A' ? 0 : 3;
  const players = preparePlayers(drawPlayerRows(g[o], { structure: id === 'A' ? 'segments' : 'none' }));
  const boot = bootstrapSet(players, K, g[o + 1], g[o + 2]);
  const w: SetWorld = { id, players, boot, stats: spreadOf(aris(boot)) };
  if (cache.size > 12) cache.clear();
  cache.set(key, w);
  return w;
}

/** Zestaw A z innym k (zadanie 3): te same gracze co w krokach, ale własne losowania. */
export function setWithK(env: Env, k: number): SetWorld {
  const key = `${env.seed}A${k}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const g = streams(env), base = setWorld(env, 'A');
  const boot = bootstrapSet(base.players, k, g[1], env.rng(STREAM + 1), DRAWS);
  const w: SetWorld = { id: 'A', players: base.players, boot, stats: spreadOf(aris(boot)) };
  cache.set(key, w);
  return w;
}

// ───────────────────────────── ręczny przykład indeksu Randa ─────────────────────────────

export const HAND_FULL = [1, 1, 1, 2, 2, 2];
export const HAND_SAMPLE = [1, 1, 2, 2, 2, 2];
export const FOUR_FULL = [1, 1, 2, 2];
export const FOUR_SAMPLE = [1, 2, 2, 2];

export const pairCount = (m: number): number => (m * (m - 1)) / 2;
export interface PairStatus { i: number; j: number; together: [boolean, boolean]; agree: boolean }
/** Wszystkie pary graczy: czy razem w pierwszym podziale, czy razem w drugim, czy podziały się zgadzają. */
export function pairStatuses(a: readonly number[], b: readonly number[]): PairStatus[] {
  const out: PairStatus[] = [];
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const t: [boolean, boolean] = [a[i] === a[j], b[i] === b[j]];
    out.push({ i, j, together: t, agree: t[0] === t[1] });
  }
  return out;
}
export const agreeing = (a: readonly number[], b: readonly number[]): number => pairStatuses(a, b).filter((p) => p.agree).length;
export const randOf = (a: readonly number[], b: readonly number[]): number => agreeing(a, b) / pairCount(a.length);
/** Pomyłka z zadania 2: porównanie numerów graczy po kolei (ile numerów się zgadza / ile graczy). */
export const positionMatch = (a: readonly number[], b: readonly number[]): number => a.filter((v, i) => v === b[i]).length / a.length;

export interface AriParts { together: number; inRows: number; inColumns: number; all: number; expected: number; most: number; ari: number }
/** Składniki skorygowanego indeksu: pary razem w obu podziałach, w pierwszym, w drugim; oczekiwane przy losowym podziale i największe możliwe. */
export function ariParts(a: readonly number[], b: readonly number[]): AriParts {
  const { counts } = contingencyTable(a, b);
  let together = 0;
  for (const row of counts) for (const x of row) together += pairCount(x);
  const inRows = counts.reduce((s, row) => s + pairCount(row.reduce((t, x) => t + x, 0)), 0);
  const inColumns = counts[0].reduce((s, _, c) => s + pairCount(counts.reduce((t, row) => t + row[c], 0)), 0);
  const all = pairCount(a.length);
  const expected = (inRows * inColumns) / all, most = (inRows + inColumns) / 2;
  return { together, inRows, inColumns, all, expected, most, ari: (together - expected) / (most - expected) };
}

// ───────────────────────────── segment wyznaczony po wyniku ─────────────────────────────

/** Gracze jednakowi: sesje w 30 dniach z rozkładu Poissona o średniej 30 / 7 (raz na tydzień). */
export const DAYS_DEF = 30;
export const DAYS_NEXT = 60;
export const WEEK = 7;
export const LAMBDA_30 = DAYS_DEF / WEEK;
export const SEG_THRESHOLD = 5;
export const SPREAD_MAX = 0.4;

export interface SegmentTruth { share: number; segment: number; rest: number; ratio: number }
/** Prawda bez losowania: udział graczy z co najmniej `threshold` sesjami i średnie sesji w segmencie oraz w reszcie (Poisson o średniej `lambda`). */
export function segmentTruth(lambda: number, threshold: number): SegmentTruth {
  let share = 0, sumSeg = 0, sumRest = 0;
  for (let k = 0; k <= 200; k++) {
    const p = poissonPmf(k, lambda);
    if (k >= threshold) { share += p; sumSeg += k * p; } else sumRest += k * p;
  }
  const segment = sumSeg / share, rest = sumRest / (1 - share);
  return { share, segment, rest, ratio: segment / rest };
}

export interface SegmentSim { n: number; inSegment: number; period1: [number | null, number | null]; period2: [number | null, number | null] }
/** Symulacja: skłonność gracza (mnożnik o średniej 1; `spread` 0 = wszyscy jednakowi), sesje w okresie 1 i 2; segment = co najmniej `threshold` sesji w okresie 1. */
export function simulateSegment(n: number, spread: number, threshold: number, rng: Rng): SegmentSim {
  const s = SPREAD_MAX * spread;
  const sums = { a: [0, 0], b: [0, 0] }, counts = [0, 0];
  for (let i = 0; i < n; i++) {
    const lambda = LAMBDA_30 * Math.exp(s * rng.normal(0, 1) - (s * s) / 2);
    const x1 = samplePoisson(rng, lambda), x2 = samplePoisson(rng, lambda);
    const g = x1 >= threshold ? 0 : 1;
    sums.a[g] += x1; sums.b[g] += x2; counts[g]++;
  }
  const avg = (s: number[], g: number): number | null => (counts[g] > 0 ? s[g] / counts[g] : null);
  return { n, inSegment: counts[0], period1: [avg(sums.a, 0), avg(sums.a, 1)], period2: [avg(sums.b, 0), avg(sums.b, 1)] };
}
export const ratioOf = (p: readonly [number | null, number | null]): number | null => (p[0] !== null && p[1] !== null && p[1] > 0 ? p[0] / p[1] : null);

// ───────────────────────────── przeszukiwanie podziałów (pułapka 2) ─────────────────────────────

export const N_REV = 300;
export const REV_MEAN = 12;
export const REV_SD = 8;
export interface Revenue { r1: number[]; r2: number[] }
/** Gracze jednakowi: przychód na gracza w dwóch kolejnych tygodniach, niezależne losowania z tego samego rozkładu. */
export function drawRevenue(rng: Rng, n: number = N_REV): Revenue {
  const draw = (): number => Math.max(0, rng.normal(REV_MEAN, REV_SD));
  return { r1: Array.from({ length: n }, draw), r2: Array.from({ length: n }, draw) };
}
export interface Split { share: number; d1: number; d2: number }
/** Jeden podział losowym progiem: segment = gracze, których losowa liczba przekracza próg; różnica średnich przychodu segment − reszta w obu tygodniach. */
export function randomSplit(rev: Revenue, rng: Rng): Split {
  const threshold = 0.3 + 0.4 * rng.float();
  const sum = { a: [0, 0], b: [0, 0] }, cnt = [0, 0];
  for (let i = 0; i < rev.r1.length; i++) {
    const g = rng.float() >= threshold ? 0 : 1;
    sum.a[g] += rev.r1[i]; sum.b[g] += rev.r2[i]; cnt[g]++;
  }
  const diff = (s: number[]): number => (cnt[0] > 0 && cnt[1] > 0 ? s[0] / cnt[0] - s[1] / cnt[1] : 0);
  return { share: cnt[0] / rev.r1.length, d1: diff(sum.a), d2: diff(sum.b) };
}
/** Numer podziału z największą różnicą w tygodniu 1 (przy remisie pierwszy). */
export function bestSplit(splits: readonly Split[]): number {
  let best = -1;
  splits.forEach((s, i) => { if (best < 0 || s.d1 > splits[best].d1) best = i; });
  return best;
}

// ───────────────────────────── werdykty predykcji ─────────────────────────────

export type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Do którego przedziału należy średni indeks: ok. 1, ok. 0,6 z rozrzutem, ok. 0. */
export const bandOf = (m: number): 'jeden' | 'sredni' | 'zero' => (m >= 0.9 ? 'jeden' : m < 0.15 ? 'zero' : 'sredni');
/** Predykcja k = 5: typowa pomyłka („skoro typy są prawdziwe, indeks będzie 1") nigdy nie jest „blisko". */
export const K5_MISTAKE = 0.97;
export function k5Verdict(guess: number, truth: number): Verdict {
  if (guess >= K5_MISTAKE) return 'daleko';
  const d = Math.abs(guess - truth);
  return d <= 0.1 + 1e-9 ? 'trafione' : d <= 0.2 + 1e-9 ? 'blisko' : 'daleko';
}
/** Predykcja ilorazu sesji w następnym okresie: typowa pomyłka (iloraz z okresu definicji) zawsze daleko. */
export function ratioVerdict(guess: number, truth: number, mistake: number): Verdict {
  if (Math.abs(guess - mistake) <= 0.3) return 'daleko';
  const d = Math.abs(guess - truth);
  return d <= 0.15 + 1e-9 ? 'trafione' : d <= 0.5 + 1e-9 ? 'blisko' : 'daleko';
}

export const STEP_ORDER = ['sceptyk', 'bootstrap', 'miara', 'zestawA', 'zestawB', 'wynik', 'kolejny', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
