/**
 * Lekcja 8.H6 „Porównanie dwóch map gęstości” — dane i czyste obliczenia (bez tekstów).
 *   • dane kroków: liczby próbek 12 + 12 sesji w sześciu strefach (stałe ze specyfikacji),
 *   • przegląd WSZYSTKICH podziałów 24 sesji na 12 i 12 (przesunięty ruch, poprawka maksimum dla stref),
 *   • drobna siatka 2 m w Galerii i na Tarasie (z ziarna) i poprawka skupiskowa,
 *   • generator światów na poziomie liczebności (piaskownica, pułapki, zadania 3–4) i testy tasowania.
 */
import { sampleBinomial, sampleDirichlet } from '../../stats/dist';
import { chiSquareIndependence, densityMapComparison, type TestResult } from '../../stats/htest';
import { Rng } from '../../stats/rng';
import { gridClusters, makeGrid, type Grid } from '../../stats/spatial';
import { ZONES } from '../../world';

// ───────────────────────────── dane kroków ─────────────────────────────

export const ZONE_IDS = ZONES.map((z) => z.id);
export const ZONE_NAMES = ZONES.map((z) => z.name);
export const K = ZONE_IDS.length;
export const GAL = ZONE_IDS.indexOf('galeria');
export const TAR = ZONE_IDS.indexOf('taras');
export const SAMPLES = 60;
export const SAMPLE_EVERY_S = 10;
export const N_GROUP = 12;
export const RESAMPLES = 1999;
export const ALPHA = 0.05;
export const CLUSTER_THRESHOLD = 0.01;
export const CELL_M = 2;
export const BUILD_AFTER = '1.6';
/** Ziarno domyślne: skupisko 3 komórek na południowym końcu Tarasu, ubytek w Galerii rozproszony (test „przebieg domyślny”). */
export const LESSON_SEED = 27;
export const STREAM_GRID = 1;
export const STREAM_GRID_PERM = 2;
/** Strumień piaskownicy dobrany tak, by przy ziarnie 27 świat był typowy (przesunięcie 0 → ok. 8% jak średni szum). */
export const STREAM_SANDBOX = 17;
export const STREAM_WORLDS = 4;
export const STREAM_TRAP = 5;
export const STREAM_TASK3 = 6;
export const STREAM_TASK4 = 7;

const parse = (s: string): number[][] => s.split('|').map((r) => r.trim().split(/\s+/).map(Number));
export const BEFORE: readonly number[][] = parse(
  '17 8 17 9 1 8 | 7 4 18 2 8 21 | 19 18 1 7 1 14 | 17 13 8 8 1 13 | 9 18 9 9 1 14 | 14 12 8 8 4 14 | 11 10 15 7 3 14 | 9 13 16 9 4 9 | 18 12 3 6 2 19 | 14 11 18 1 4 12 | 16 14 5 1 2 22 | 16 13 8 1 2 20',
);
export const AFTER: readonly number[][] = parse(
  '17 9 2 14 2 16 | 6 4 18 6 4 22 | 10 5 2 20 2 21 | 13 1 7 12 0 27 | 19 3 6 11 2 19 | 14 3 24 12 5 2 | 15 6 7 19 0 13 | 15 5 9 14 0 17 | 20 4 7 10 6 13 | 28 4 9 6 1 12 | 15 1 12 9 0 23 | 13 15 15 10 2 5',
);
/** Mechanizm danych kroków (do opisu): wspólne udziały grup w procentach. */
export const MECH_BEFORE = [25, 20, 15, 10, 5, 25];
export const MECH_AFTER = [25, 12, 15, 20, 5, 23];

export const colSums = (g: readonly (readonly number[])[]): number[] => Array.from({ length: g[0].length }, (_, k) => g.reduce((a, row) => a + row[k], 0));
export const totalOf = (g: readonly (readonly number[])[]): number => colSums(g).reduce((a, b) => a + b, 0);
export const sharesOf = (g: readonly (readonly number[])[]): number[] => {
  const s = colSums(g);
  const t = s.reduce((a, b) => a + b, 0);
  return s.map((v) => v / t);
};

/** Chi-kwadrat tabeli 2 × 6 z próbek (szary odczyt kroku 1: próbki traktowane jak niezależne). */
export const chiSamples = (): TestResult => chiSquareIndependence([colSums(BEFORE), colSums(AFTER)]);

// ───────────────────────────── wszystkie podziały sesji ─────────────────────────────

export interface ExactSplits {
  /** Liczba podziałów 24 sesji na 12 i 12. */
  splits: number;
  /** Ile podziałów daje przesunięty ruch = j / (próbki grupy) — indeks j. */
  tvCounts: Float64Array;
  groupTotal: number;
  obsJ: number;
  extreme: number;
  pExact: number;
  /** Średni przesunięty ruch (ułamek) i granica 95% podziałów. */
  meanTv: number;
  q95: number;
  /** Dla każdej strefy: podziały z |różnicą strefy| ≥ naszej i z największą |różnicą| na mapie ≥ naszej. */
  zoneUnc: number[];
  zoneMax: number[];
}

/**
 * Przegląd wszystkich podziałów (grupy równej liczby sesji i równej liczby próbek): sesja 0 zawsze w pierwszej grupie,
 * lustrzany podział daje te same |różnice|, więc liczby mnożymy przez 2. Różnice liczymy na liczbach próbek (całkowite).
 */
export function exactSplits(before: readonly (readonly number[])[], after: readonly (readonly number[])[]): ExactSplits {
  const rows = [...before, ...after];
  const S = rows.length;
  const half = before.length;
  const groupTotal = totalOf(before);
  const tot = colSums(rows);
  const obsAbs = colSums(after).map((v, k) => Math.abs(v - colSums(before)[k]));
  const obsJ = obsAbs.reduce((a, b) => a + b, 0) / 2;
  if (K !== 6 || rows.some((r) => r.length !== 6)) throw new Error('exactSplits: potrzebne dokładnie 6 stref');
  const tvCounts = new Float64Array(groupTotal + 1);
  const unc = new Float64Array(K);
  const mxc = new Float64Array(K);
  const f = Int32Array.from(rows.flat());
  const [t0, t1, t2, t3, t4, t5] = tot;
  const [o0, o1, o2, o3, o4, o5] = obsAbs;
  let leaves = 0;
  // sumy sześciu stref grupy „przed” przekazywane jako liczby (bez tablic w pętli — szybciej)
  const rec = (start: number, left: number, a0: number, a1: number, a2: number, a3: number, a4: number, a5: number): void => {
    if (left === 0) {
      leaves++;
      const d0 = Math.abs(t0 - 2 * a0), d1 = Math.abs(t1 - 2 * a1), d2 = Math.abs(t2 - 2 * a2);
      const d3 = Math.abs(t3 - 2 * a3), d4 = Math.abs(t4 - 2 * a4), d5 = Math.abs(t5 - 2 * a5);
      tvCounts[(d0 + d1 + d2 + d3 + d4 + d5) >> 1]++;
      const mx = Math.max(d0, d1, d2, d3, d4, d5);
      if (d0 >= o0) unc[0]++;
      if (d1 >= o1) unc[1]++;
      if (d2 >= o2) unc[2]++;
      if (d3 >= o3) unc[3]++;
      if (d4 >= o4) unc[4]++;
      if (d5 >= o5) unc[5]++;
      if (mx >= o0) mxc[0]++;
      if (mx >= o1) mxc[1]++;
      if (mx >= o2) mxc[2]++;
      if (mx >= o3) mxc[3]++;
      if (mx >= o4) mxc[4]++;
      if (mx >= o5) mxc[5]++;
      return;
    }
    for (let s = start; s <= S - left; s++) {
      const b = s * 6;
      rec(s + 1, left - 1, a0 + f[b], a1 + f[b + 1], a2 + f[b + 2], a3 + f[b + 3], a4 + f[b + 4], a5 + f[b + 5]);
    }
  };
  rec(1, half - 1, f[0], f[1], f[2], f[3], f[4], f[5]);
  let extreme = 0;
  let mean = 0;
  for (let j = 0; j < tvCounts.length; j++) {
    if (j >= obsJ) extreme += tvCounts[j];
    mean += (j * tvCounts[j]) / leaves;
  }
  let acc = 0;
  let q95 = 0;
  for (let j = 0; j < tvCounts.length; j++) {
    acc += tvCounts[j];
    if (acc >= 0.95 * leaves) {
      q95 = j / groupTotal;
      break;
    }
  }
  for (let j = 0; j < tvCounts.length; j++) tvCounts[j] *= 2;
  return {
    splits: 2 * leaves, tvCounts, groupTotal, obsJ, extreme: 2 * extreme, pExact: extreme / leaves, meanTv: mean / groupTotal, q95,
    zoneUnc: Array.from(unc, (v) => 2 * v), zoneMax: Array.from(mxc, (v) => 2 * v),
  };
}

let exactCache: ExactSplits | null = null;
/** Przegląd dla danych kroków (stałe — liczony raz). */
export const exact = (): ExactSplits => (exactCache ??= exactSplits(BEFORE, AFTER));

const PDF_STEP = 0.05;
const PDF_BW = 0.4;
let pdfCache: Float64Array | null = null;
/** Gęstość przesuniętego ruchu (w %) ze wszystkich podziałów, wygładzona dzwonkami o szerokości 0,4 pp. */
export function exactPdf(xPct: number): number {
  if (!pdfCache) {
    const e = exact();
    const n = Math.round(NULL_DOMAIN[1] / PDF_STEP) + 1;
    pdfCache = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const x = i * PDF_STEP;
      let d = 0;
      for (let j = 0; j < e.tvCounts.length; j++) {
        if (e.tvCounts[j] === 0) continue;
        const z = (x - (100 * j) / e.groupTotal) / PDF_BW;
        if (Math.abs(z) < 5) d += e.tvCounts[j] * Math.exp(-0.5 * z * z);
      }
      pdfCache[i] = d / (e.splits * PDF_BW * Math.sqrt(2 * Math.PI));
    }
  }
  const pos = xPct / PDF_STEP;
  if (pos <= 0) return pdfCache[0];
  if (pos >= pdfCache.length - 1) return pdfCache[pdfCache.length - 1];
  const i = Math.floor(pos);
  return pdfCache[i] + (pdfCache[i + 1] - pdfCache[i]) * (pos - i);
}
export const NULL_DOMAIN: [number, number] = [0, 24];

// ───────────────────────────── test karty i jedno tasowanie ─────────────────────────────

export interface Data {
  before: readonly (readonly number[])[];
  after: readonly (readonly number[])[];
  /** Drobna siatka: liczby próbek w 30 komórkach Galerii i Tarasu, sesja po sesji (z ziarna). */
  fineBefore: number[][];
  fineAfter: number[][];
}

/** Test karty: miara z densityMapComparison (w %), p dokładne ze wszystkich podziałów. */
export function mapTest(d: Data): TestResult {
  const r = densityMapComparison(d.before, d.after, { rng: new Rng(1), resamples: 0 });
  const e = d.before === BEFORE && d.after === AFTER ? exact() : exactSplits(d.before, d.after);
  return { ...r, statistic: 100 * r.statistic, pValue: e.pExact, method: 'exact', statisticName: 'przesunięty ruch' };
}

/** Udziały sesji (liczby / próbki sesji), wiersz po wierszu. */
export const sessionShares = (g: readonly (readonly number[])[], perSession?: number): Float64Array[] =>
  g.map((row) => {
    const t = perSession ?? row.reduce((a, b) => a + b, 0);
    return Float64Array.from(row, (v) => (t > 0 ? v / t : 0));
  });

/** Różnica map (po − przed) dla podziału: `order` — pierwsze nA pozycji to „przed”. */
function diffInto(rows: readonly Float64Array[], order: Int32Array, nA: number, out: Float64Array): void {
  out.fill(0);
  const nB = rows.length - nA;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[order[i]];
    const f = i < nA ? -1 / nA : 1 / nB;
    for (let c = 0; c < out.length; c++) out[c] += f * row[c];
  }
}
const tvOfDiff = (d: ArrayLike<number>): number => {
  let s = 0;
  for (let c = 0; c < d.length; c++) s += Math.abs(d[c]);
  return s / 2;
};
/** Losuje nA sesji do „przed” (częściowe tasowanie Fishera–Yatesa). */
function shuffleFirst(order: Int32Array, nA: number, rng: Rng): void {
  for (let i = 0; i < order.length; i++) order[i] = i;
  for (let i = 0; i < nA; i++) {
    const j = rng.int(i, order.length - 1);
    const t = order[i];
    order[i] = order[j];
    order[j] = t;
  }
}

/** Jedno tasowanie sesji: przesunięty ruch (w %) po losowym podziale na tyle samo sesji „przed” i „po”. */
export function tvShuffleDraw(d: Data): (rng: Rng) => number {
  const rows = sessionShares([...d.before, ...d.after]);
  const order = new Int32Array(rows.length);
  const work = new Float64Array(rows[0].length);
  return (rng) => {
    shuffleFirst(order, d.before.length, rng);
    diffInto(rows, order, d.before.length, work);
    return 100 * tvOfDiff(work);
  };
}

/** Kilka stałych podziałów do animacji kroku „świat bez zmiany” (bez losowania w scenie). */
export const ANIM_SPLITS = 6;
let animCache: Uint8Array[] | null = null;
export function animSplits(): Uint8Array[] {
  if (!animCache) {
    const rng = new Rng(2026, 86);
    const order = new Int32Array(2 * N_GROUP);
    animCache = Array.from({ length: ANIM_SPLITS }, () => {
      shuffleFirst(order, N_GROUP, rng);
      const after = new Uint8Array(2 * N_GROUP).fill(1);
      for (let i = 0; i < N_GROUP; i++) after[order[i]] = 0;
      return after;
    });
  }
  return animCache;
}
/** Różnice stref (ułamki) dla podziału z etykietami 0 = przed, 1 = po. */
export function splitDiff(labels: Uint8Array): number[] {
  const rows = [...BEFORE, ...AFTER];
  const a = colSums(rows.filter((_, i) => labels[i] === 0));
  const b = colSums(rows.filter((_, i) => labels[i] === 1));
  const ta = a.reduce((x, y) => x + y, 0);
  const tb = b.reduce((x, y) => x + y, 0);
  return a.map((v, k) => b[k] / tb - v / ta);
}

// ───────────────────────────── drobna siatka 2 m ─────────────────────────────

/** Siatka do skupisk: 7 × 5 komórek; kolumny 0–2 Galeria, 4–6 Taras, kolumna 3 zawsze pusta (strefy się nie stykają). */
export const GRID: Grid = makeGrid({ min: [0, 0], max: [14, 10] }, CELL_M);
export const GRID_COLS = 7;
export const ROWS_Z = 5;
export interface FineCell {
  zone: number;
  gx: number;
  gz: number;
  grid: number;
}
export const FINE_CELLS: FineCell[] = [GAL, TAR].flatMap((zone, zi) =>
  Array.from({ length: 15 }, (_, i) => {
    const gx = i % 3;
    const gz = Math.floor(i / 3);
    return { zone, gx, gz, grid: zi * 4 + gx + GRID_COLS * gz };
  }),
);
/** Wagi wierszy Tarasu „po” (od północy): dwa południowe rzędy przyciągają nowy punkt widokowy. */
export const TARAS_ROW_WEIGHTS = [1, 1, 1, 2, 4];
export const SOUTH_ROW = ROWS_Z - 1;

/** Liczby wielomianowe przez kolejne rozkłady dwumianowe. */
export function multinomial(rng: Rng, n: number, probs: readonly number[]): number[] {
  const out = new Array<number>(probs.length).fill(0);
  let left = n;
  let rest = probs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < probs.length - 1 && left > 0; i++) {
    const p = rest > 0 ? Math.min(1, Math.max(0, probs[i] / rest)) : 1;
    out[i] = sampleBinomial(rng, left, p);
    left -= out[i];
    rest -= probs[i];
  }
  out[probs.length - 1] += left;
  return out;
}

const cellProbs = (zone: number, after: boolean, southPull: boolean): number[] =>
  Array.from({ length: 15 }, (_, i) => (zone === TAR && after && southPull ? TARAS_ROW_WEIGHTS[Math.floor(i / 3)] : 1));

/** Próbki Galerii i Tarasu każdej sesji rozdzielone na 30 komórek („przed” jednostajnie, „po” na Tarasie z wagami rzędów). */
export function fineSplit(counts: readonly number[], after: boolean, rng: Rng, southPull = true): number[] {
  return [...multinomial(rng, counts[GAL], cellProbs(GAL, after, southPull)), ...multinomial(rng, counts[TAR], cellProbs(TAR, after, southPull))];
}

export function lessonData(rng: Rng): Data {
  return { before: BEFORE, after: AFTER, fineBefore: BEFORE.map((c) => fineSplit(c, false, rng)), fineAfter: AFTER.map((c) => fineSplit(c, true, rng)) };
}

// ───────────────────────────── tasowanie sesji z poprawkami ─────────────────────────────

export interface Cluster {
  cells: number[];
  sign: number;
  mass: number;
  p: number;
}
export interface PermScan {
  /** Różnice po − przed (ułamki) dla każdej komórki mapy. */
  diff: Float64Array;
  tv: number;
  pTv: number;
  meanTv: number;
  pUnc: number[];
  pMax: number[];
  clusters: Cluster[];
  resamples: number;
}

/** Wartości komórek drobnej mapy rozłożone na siatkę 7 × 5 (zero w pustej kolumnie). */
function onGrid(values: ArrayLike<number>, cells: readonly FineCell[], offset: number): Float64Array {
  const g = new Float64Array(GRID.cellCount);
  cells.forEach((c, i) => (g[c.grid] = values[offset + i]));
  return g;
}

/**
 * Tasowanie CAŁYCH sesji: miara zbiorcza, p komórek bez poprawki i z poprawką maksimum, a gdy `fineFrom` ≥ 0 —
 * skupiska komórek drobnej siatki (od tej pozycji w wektorze) z progiem `threshold` i ich p (największa masa na mapie).
 * `perSession` — przez co dzielić liczby sesji (domyślnie suma wiersza).
 */
export function permScan(
  before: readonly (readonly number[])[],
  after: readonly (readonly number[])[],
  rng: Rng,
  o: { resamples?: number; fineFrom?: number; threshold?: number; perSession?: number } = {},
): PermScan {
  const R = o.resamples ?? RESAMPLES;
  const rows = sessionShares([...before, ...after], o.perSession);
  const nA = before.length;
  const C = rows[0].length;
  const order = Int32Array.from({ length: rows.length }, (_, i) => i);
  const diff = new Float64Array(C);
  diffInto(rows, order, nA, diff);
  const tv = tvOfDiff(diff);
  const fine = o.fineFrom !== undefined && o.fineFrom >= 0;
  const thr = o.threshold ?? CLUSTER_THRESHOLD;
  const clustersObs = fine ? gridClusters(GRID, onGrid(diff, FINE_CELLS, o.fineFrom!), thr) : [];
  const exU = new Float64Array(C);
  const exM = new Float64Array(C);
  const exC = new Float64Array(clustersObs.length);
  let exTv = 0;
  let sumTv = 0;
  const work = new Float64Array(C);
  const eps = 1e-12;
  for (let r = 0; r < R; r++) {
    shuffleFirst(order, nA, rng);
    diffInto(rows, order, nA, work);
    const t = tvOfDiff(work);
    sumTv += t;
    if (t >= tv - eps) exTv++;
    let mx = 0;
    for (let c = 0; c < C; c++) {
      const a = Math.abs(work[c]);
      if (a > mx) mx = a;
      if (a >= Math.abs(diff[c]) - eps) exU[c]++;
    }
    for (let c = 0; c < C; c++) if (mx >= Math.abs(diff[c]) - eps) exM[c]++;
    if (clustersObs.length > 0) {
      const largest = gridClusters(GRID, onGrid(work, FINE_CELLS, o.fineFrom!), thr)[0]?.mass ?? 0;
      clustersObs.forEach((cl, i) => {
        if (largest >= cl.mass - eps) exC[i]++;
      });
    }
  }
  const pOf = (e: number): number => (e + 1) / (R + 1);
  const gridToFine = new Map(FINE_CELLS.map((c, i) => [c.grid, i]));
  return {
    diff, tv, pTv: pOf(exTv), meanTv: sumTv / R,
    pUnc: Array.from(exU, pOf), pMax: Array.from(exM, pOf),
    clusters: clustersObs.map((cl, i) => ({ cells: cl.cells.map((g) => gridToFine.get(g)!), sign: cl.sign, mass: cl.mass, p: pOf(exC[i]) })),
    resamples: R,
  };
}

/** Krok 7: drobna mapa danych kroków (udziały względem całej sesji, 60 próbek). */
export function fineScan(d: Data, rng: Rng, threshold = CLUSTER_THRESHOLD): PermScan {
  return permScan(d.fineBefore, d.fineAfter, rng, { fineFrom: 0, threshold, perSession: SAMPLES });
}

// ───────────────────────────── światy: generator liczebności ─────────────────────────────

/** Udziały stref (%) sesji dziennej i wieczornej; pół na pół dają udziały kroków „przed”. */
export const DAY = [37, 20, 15, 10, 5, 13];
export const EVENING = [13, 20, 15, 10, 5, 37];
export const EVENING_BEFORE = 0.5;
/** Różnorodność graczy = skupienie rozkładu Dirichleta (większe = gracze bardziej podobni). */
export const DIVERSITY: Record<string, number> = { mala: 300, srednia: 80, duza: 25 };
export const DIVERSITY_DEFAULT = 'srednia';

export interface WorldSettings {
  n: number;
  m: number;
  /** Prawdziwe przesunięcie Galeria → Taras (punkty procentowe). */
  shift: number;
  concentration: number;
  /** Udział sesji wieczornych „po” (0…1); „przed” zawsze 50%. */
  eveningAfter: number;
  /** Poziom mapy: komórki 2 m w Galerii i na Tarasie. */
  cells: boolean;
}
export const WORLD_DEFAULT: WorldSettings = { n: N_GROUP, m: SAMPLES, shift: 10, concentration: DIVERSITY[DIVERSITY_DEFAULT], eveningAfter: EVENING_BEFORE, cells: false };

const FINE_STREAM = 1;

/** Wektor sesji: 6 stref; na poziomie komórek Galeria i Taras mają 0, a ich próbki leżą w 30 komórkach dopisanych na końcu. */
export function drawGroup(s: WorldSettings, after: boolean, rng: Rng): number[][] {
  const evening = after ? s.eveningAfter : EVENING_BEFORE;
  // Rozdział na komórki z osobnego generatora (kopia + rozwidlenie nie rusza `rng`): liczby stref nie zależą od poziomu mapy.
  const fineRng = s.cells ? rng.clone().fork(FINE_STREAM) : null;
  return Array.from({ length: s.n }, () => {
    const base = (rng.float() < evening ? EVENING : DAY).map((v) => v / 100);
    if (after) {
      const moved = Math.min(s.shift / 100, base[GAL]);
      base[GAL] -= moved;
      base[TAR] += moved;
    }
    const prefs = sampleDirichlet(rng, base.map((v) => Math.max(1e-3, v * s.concentration)));
    const counts = multinomial(rng, s.m, prefs);
    if (!s.cells) return counts;
    const fine = fineSplit(counts, after, fineRng!, s.shift > 0);
    const zones = counts.map((v, k) => (k === GAL || k === TAR ? 0 : v));
    return [...zones, ...fine];
  });
}
export function drawWorld(s: WorldSettings, rng: Rng): { before: number[][]; after: number[][] } {
  return { before: drawGroup(s, false, rng), after: drawGroup(s, true, rng) };
}

/** Przesunięty ruch (ułamek) między grupami — średnia z udziałów sesji. */
export function tvBetween(before: readonly (readonly number[])[], after: readonly (readonly number[])[]): number {
  const all = sessionShares([...before, ...after]);
  const order = Int32Array.from({ length: all.length }, (_, i) => i);
  const d = new Float64Array(all[0].length);
  diffInto(all, order, before.length, d);
  return tvOfDiff(d);
}

/** Udziały grupy jako płaska tablica (wiersz = sesja) — pamięć dla grupy „przed”, używanej w wielu wywołaniach. */
const flatCache = new WeakMap<object, Float64Array>();
function flatShares(g: readonly (readonly number[])[]): Float64Array {
  let f = flatCache.get(g);
  if (!f) {
    const C = g[0].length;
    f = new Float64Array(g.length * C);
    g.forEach((row, i) => {
      let t = 0;
      for (const v of row) t += v;
      for (let c = 0; c < C; c++) f![i * C + c] = t > 0 ? row[c] / t : 0;
    });
    flatCache.set(g, f);
  }
  return f;
}

/** Czy tasowanie sesji ogłasza zmianę (p ≤ 5%)? Przerywa, gdy wynik jest przesądzony: skrajnych już za dużo (brak alarmu) albo nie da się ich już uzbierać (alarm). */
export function sessionAlarm(before: readonly (readonly number[])[], after: readonly (readonly number[])[], R: number, rng: Rng): boolean {
  const nA = before.length;
  const nB = after.length;
  const C = before[0].length;
  const fa = flatShares(before);
  const fb = flatShares(after);
  const flat = new Float64Array(fa.length + fb.length);
  flat.set(fa, 0);
  flat.set(fb, fa.length);
  const tot = new Float64Array(C);
  for (let i = 0; i < flat.length; i++) tot[i % C] += flat[i];
  const sumA = new Float64Array(C);
  const invA = 1 / nA;
  const invB = 1 / nB;
  // różnica = (suma wszystkich − suma „przed”) / sesje „po” − suma „przed” / sesje „przed” — liczymy tylko sumę „przed”
  const tvA = (): number => {
    let s = 0;
    for (let c = 0; c < C; c++) s += Math.abs((tot[c] - sumA[c]) * invB - sumA[c] * invA);
    return s / 2;
  };
  for (let i = 0; i < nA * C; i++) sumA[i % C] += flat[i];
  const obs = tvA() - 1e-12;
  const limit = ALPHA * (R + 1) - 1;
  const n = nA + nB;
  const order = new Int32Array(n);
  let e = 0;
  for (let r = 0; r < R; r++) {
    if (e + (R - r) <= limit) return true;
    for (let i = 0; i < n; i++) order[i] = i;
    sumA.fill(0);
    for (let i = 0; i < nA; i++) {
      const j = rng.int(i, n - 1);
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
      const b = order[i] * C;
      for (let c = 0; c < C; c++) sumA[c] += flat[b + c];
    }
    if (tvA() >= obs && ++e > limit) return false;
  }
  return true;
}

/** p z tasowania PRÓBEK: wszystkie próbki obu grup w jednym worku, losowo tyle „po”, ile było naprawdę. */
export function samplePermP(before: readonly (readonly number[])[], after: readonly (readonly number[])[], R: number, rng: Rng, stopAbove = Infinity): number {
  const C = before[0].length;
  const cells: number[] = [];
  for (const row of [...before, ...after]) row.forEach((v, c) => {
    for (let i = 0; i < v; i++) cells.push(c);
  });
  const pool = Int32Array.from(cells);
  const nB = totalOf(before);
  const nA = pool.length - nB;
  const tot = colSums([...before, ...after]);
  const cnt = new Float64Array(C);
  const tvFor = (afterCounts: ArrayLike<number>): number => {
    let s = 0;
    for (let c = 0; c < C; c++) s += Math.abs(afterCounts[c] / nA - (tot[c] - afterCounts[c]) / nB);
    return s / 2;
  };
  const obs = tvFor(colSums(after)) - 1e-12;
  let e = 0;
  for (let r = 0; r < R; r++) {
    cnt.fill(0);
    for (let i = 0; i < nA; i++) {
      const j = rng.int(i, pool.length - 1);
      const t = pool[i];
      pool[i] = pool[j];
      pool[j] = t;
      cnt[pool[i]]++;
    }
    if (tvFor(cnt) >= obs && ++e > stopAbove) return 1;
  }
  return (e + 1) / (R + 1);
}

/** Średni przesunięty ruch (ułamek) w `worlds` światach o ustawieniach `s`. */
export function meanTvOverWorlds(s: WorldSettings, worlds: number, rng: Rng): number {
  let acc = 0;
  for (let w = 0; w < worlds; w++) {
    const d = drawWorld(s, rng);
    acc += tvBetween(d.before, d.after);
  }
  return acc / worlds;
}

// ───────────────────────────── zadanie 3: zmiana składu sesji ─────────────────────────────

export const T3_VALUES = [50, 60, 70, 80, 90, 100];
export const T3_WORLDS = 600;
export const T3_SHUFFLES = 99;
export const T3_THRESHOLD = 0.35;
/** Odsetek fałszywych alarmów (build nic nie zmienia) dla każdego udziału sesji wieczornych „po”, na wspólnych liczbach losowych. */
export function eveningRates(rng: Rng, worlds = T3_WORLDS): number[] {
  const base: WorldSettings = { ...WORLD_DEFAULT, shift: 0 };
  const worldsData = Array.from({ length: worlds }, () => {
    const r = rng.fork();
    return { before: drawGroup(base, false, r), afterRng: r.fork(1), shuffleRng: r.fork(2) };
  });
  return T3_VALUES.map((v) => {
    let alarms = 0;
    for (const w of worldsData) {
      const after = drawGroup({ ...base, eveningAfter: v / 100 }, true, w.afterRng.clone());
      if (sessionAlarm(w.before, after, T3_SHUFFLES, w.shuffleRng.clone())) alarms++;
    }
    return alarms / worlds;
  });
}

// ───────────────────────────── predykcje ─────────────────────────────

export type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Ocena zgadywania z nazwanymi pomyłkami (każda „daleko”, sprawdzana przed progiem „blisko”). */
export function verdictOf(guess: number, truth: number, hit: number, near: number, named: readonly number[], namedTol = 0.5): Verdict {
  const d = Math.abs(guess - truth);
  if (d <= hit) return 'trafione';
  if (named.some((v) => Math.abs(guess - v) <= namedTol)) return 'daleko';
  return d <= near ? 'blisko' : 'daleko';
}

/** Zadanie 4: 48 sesji na grupę, prawdziwe przesunięcie 10 pp; ten sam rachunek dla 12 sesji (pomyłka „miara się nie zmienia”). */
export const T4_SESSIONS = 48;
export const T4_SHIFT = 10;
export const T4_WORLDS = 200;
export function t4Truth(rng: Rng): { big: number; small: number } {
  const r1 = rng.fork(1);
  const r2 = rng.fork(2);
  return {
    big: 100 * meanTvOverWorlds({ ...WORLD_DEFAULT, n: T4_SESSIONS, shift: T4_SHIFT }, T4_WORLDS, r1),
    small: 100 * meanTvOverWorlds({ ...WORLD_DEFAULT, n: N_GROUP, shift: T4_SHIFT }, T4_WORLDS, r2),
  };
}

/** Zapis „9 × 10⁻¹³” i rząd wielkości „10⁻¹²”. */
const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const sup = (n: number): string => String(n).split('').map((ch) => SUP[ch]).join('');
export function sciParts(p: number): { mant: number; exp: number } {
  let exp = Math.floor(Math.log10(p));
  let mant = Math.round(p / 10 ** exp);
  if (mant >= 10) {
    mant = 1;
    exp++;
  }
  return { mant, exp };
}
export const fmtSci = (p: number): string => {
  const { mant, exp } = sciParts(p);
  return `${mant} × 10${sup(exp)}`;
};
export const fmtOrder = (p: number): string => `10${sup(Math.round(Math.log10(p)))}`;
