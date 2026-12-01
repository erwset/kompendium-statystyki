/**
 * Lekcja 11.9 — model: Arena i pięć stref-dawców dzień po dniu (84 dni, wdrożenie w dniu 56), sobowtór z wag,
 * dopasowanie tylko z okresu przed, efekt jako luka po, placebo w przestrzeni i siatka wag ręcznych.
 * Generator jest lokalny: składa szeregi z `generateSeries` (świat bez zmiany Areny = 0,6 × Galeria + 0,4 × Tunel).
 * Liczby pokazywane są zaokrąglane RAZ, a dalsze działania liczy się z pokazanych (patrz `rmspeShown`, `postShown`).
 */
import type { Rng } from '../../stats/rng';
import { syntheticFit, type SyntheticControl } from '../../stats/causal';
import { generateSeries, seriesExpected, type SeriesConfig } from '../../world';

export const DAYS = 84, T0 = 56, WEEK = 7;
export const EFFECT = -1, DONOR_SD = 0.15, ARENA_SD = 0.3, PHI = 0.3, SHOCK = 0.8, SHOCK_DAY = 60;
export const STREAM_DATA = 1;
/** Ziarno domyślne: patrz `tests/lessons/11.9.test.ts` („przebieg domyślny”). */
export const DEFAULT_SEED_X = 143;
/** Mieszanka, z której generator składa świat bez zmiany Areny (wagi Galerii i Tunelu). */
export const MIX_GAL = 0.6, MIX_TUN = 0.4;

export interface DonorDef { id: string; name: string; gen: string; ins: string; level: number; trend: number }
/** Kolejność: Galeria, Tunel, Hol, Warsztat, Taras (jak suwaki piaskownicy). */
export const DONORS: readonly DonorDef[] = [
  { id: 'galeria', name: 'Galeria', gen: 'Galerii', ins: 'Galerią', level: 18, trend: 0.04 },
  { id: 'tunel', name: 'Tunel', gen: 'Tunelu', ins: 'Tunelem', level: 24, trend: -0.03 },
  { id: 'hol', name: 'Hol', gen: 'Holu', ins: 'Holem', level: 12.5, trend: 0 },
  { id: 'warsztat', name: 'Warsztat', gen: 'Warsztatu', ins: 'Warsztatem', level: 16, trend: -0.02 },
  { id: 'taras', name: 'Taras', gen: 'Tarasu', ins: 'Tarasem', level: 15, trend: 0.01 },
];
export const GAL = 0, TUN = 1, HOL = 2;
export const ARENA_LEVEL = MIX_GAL * DONORS[GAL].level + MIX_TUN * DONORS[TUN].level;
export const ARENA_TREND = MIX_GAL * DONORS[GAL].trend + MIX_TUN * DONORS[TUN].trend;

/** Zaokrąglenie „od zera” odporne na zapis binarny. */
export const rnd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + 1e-12))) / 10 ** d;
export const sumOf = (xs: ArrayLike<number>, a = 0, b = xs.length): number => { let s = 0; for (let i = a; i < b; i++) s += xs[i]; return s; };
export const meanOf = (xs: ArrayLike<number>, a: number, b: number): number => sumOf(xs, a, b) / (b - a);

// ───────────── świat ─────────────

export interface WorldOptions { effect: number; donorSd: number; before: number; shock: boolean; donors: number }
export const BASE: WorldOptions = { effect: EFFECT, donorSd: DONOR_SD, before: T0, shock: false, donors: DONORS.length };

/** Szeregi okna [T0 − before, 84): `day0` to numer pierwszego dnia, `t0` liczba dni przed wdrożeniem w oknie. */
export interface World { n: number; t0: number; day0: number; arena: number[]; donors: number[][]; names: string[]; ids: string[]; truth: number[] }

const seriesCfg = (level: number, trend: number, sd: number): Partial<SeriesConfig> =>
  ({ granularity: 'day', points: DAYS, startWeekday: 0, level, trendPerDay: trend, weeklyAmplitude: 1, noiseSd: sd, noiseAutocorrelation: PHI });
const arenaCfg = (effect: number, sd: number): Partial<SeriesConfig> => ({ ...seriesCfg(ARENA_LEVEL, ARENA_TREND, sd), stepAt: T0, stepSize: effect });

/** Arena (własny szum), potem dawcy w kolejności `DONORS` — każdy z osobnym potomkiem generatora. */
export function drawWorld(rng: Rng, opts: Partial<WorldOptions> = {}): World {
  const o = { ...BASE, ...opts }, s0 = T0 - o.before;
  const arena = generateSeries(arenaCfg(o.effect, ARENA_SD), rng.fork());
  const all = DONORS.map((d) => generateSeries(seriesCfg(d.level, d.trend, o.donorSd), rng.fork()));
  const donors = all.slice(0, o.donors).map((s, j) => {
    const v = Array.from(s.value);
    if (o.shock && j === GAL) for (let i = SHOCK_DAY; i < DAYS; i++) v[i] += SHOCK;
    return v.slice(s0);
  });
  const truth = Array.from(arena.expected, (e, i) => e - arena.parts.step[i]).slice(s0);
  return { n: DAYS - s0, t0: o.before, day0: s0, arena: Array.from(arena.value).slice(s0), donors, names: DONORS.slice(0, o.donors).map((d) => d.name), ids: DONORS.slice(0, o.donors).map((d) => d.id), truth };
}

/** Świat bez szumu (same wartości oczekiwane) — kotwica „w generatorze”. */
export function expectedWorld(): World {
  const donors = DONORS.map((d) => Array.from(seriesExpected(seriesCfg(d.level, d.trend, 0))));
  const arena = Array.from(seriesExpected(arenaCfg(EFFECT, 0))), noChange = Array.from(seriesExpected(arenaCfg(0, 0)));
  return { n: DAYS, t0: T0, day0: 0, arena, donors, names: DONORS.map((d) => d.name), ids: DONORS.map((d) => d.id), truth: noChange };
}
const EXPECTED = expectedWorld();
export const expected = (): World => EXPECTED;

export type Fit = SyntheticControl;
/**
 * Dokładne wagi sobowtóra (najmniejsza suma kwadratów luki w dniach przed, wagi ≥ 0, suma 1) bez iteracji:
 * dla każdego podzbioru dawców rozwiązujemy układ „najmniejsze kwadraty przy sumie wag = 1” (mnożniki Lagrange’a),
 * odrzucamy rozwiązania z ujemną wagą i bierzemy to o najmniejszym błędzie. To samo optimum, które daje
 * `syntheticControl` ze stats (rzutowany spadek gradientu), ale w ułamku milisekundy także przy prawie równoległych dawcach.
 * Maleńki dodatek na przekątnej (1e-9) trzyma układ rozwiązywalnym, gdy dawcy są liniowo zależni (szum dawców 0).
 */
export function solveWeights(y: readonly number[], X: readonly (readonly number[])[], t0: number): number[] {
  const J = X.length;
  const A = Array.from({ length: J }, () => new Array<number>(J).fill(0)), b = new Array<number>(J).fill(0);
  for (let t = 0; t < t0; t++) for (let a = 0; a < J; a++) { b[a] += X[a][t] * y[t]; for (let c = 0; c < J; c++) A[a][c] += X[a][t] * X[c][t]; }
  const ridge = 1e-9 * Math.max(...A.map((r, a) => r[a]));
  let best: number[] = new Array<number>(J).fill(1 / J), bestObj = Infinity;
  for (let mask = 1; mask < 1 << J; mask++) {
    const idx = Array.from({ length: J }, (_, j) => j).filter((j) => mask & (1 << j)), k = idx.length;
    const M = Array.from({ length: k + 1 }, (_, r) => Array.from({ length: k + 2 }, (__, c) => (r < k && c < k ? A[idx[r]][idx[c]] + (r === c ? ridge : 0) : r < k && c === k ? 1 : r === k && c < k ? 1 : r < k && c === k + 1 ? b[idx[r]] : r === k && c === k + 1 ? 1 : 0)));
    let singular = false;
    for (let c = 0; c <= k && !singular; c++) {
      let p = c; for (let r = c + 1; r <= k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) { singular = true; break; }
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r <= k; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let q = c; q <= k + 1; q++) M[r][q] -= f * M[c][q]; }
    }
    if (singular) continue;
    const ws = idx.map((_, r) => M[r][k + 1] / M[r][r]);
    if (ws.some((v) => v < -1e-10)) continue;
    const full = new Array<number>(J).fill(0);
    idx.forEach((j, r) => { full[j] = Math.max(0, ws[r]); });
    let obj = 0; for (let a = 0; a < J; a++) { obj -= 2 * b[a] * full[a]; for (let c = 0; c < J; c++) obj += full[a] * A[a][c] * full[c]; }
    if (obj < bestObj - 1e-9) { best = full; bestObj = obj; }
  }
  const total = sumOf(best);
  return best.map((x) => x / total);
}
export const fitOf = (w: World): Fit => syntheticFit(w.arena, w.donors, solveWeights(w.arena, w.donors, w.t0), w.t0);
export const fitWith = (w: World, weights: ArrayLike<number>): SyntheticControl => syntheticFit(w.arena, w.donors, weights, w.t0);

/** Wagi z suwaków: nieujemne, sumują się do 1; same zera → wagi równe. */
export function normalize(raw: readonly number[]): number[] {
  const r = raw.map((x) => (x > 0 ? x : 0)), s = sumOf(r);
  return s > 0 ? r.map((x) => x / s) : r.map(() => 1 / r.length);
}

// ───────────── liczby pokazywane ─────────────

export interface Rmspe { ssq: number; msq: number; err: number }
/** Błąd (pierwiastek ze średniego kwadratu) luki w dniach [a, b): suma kwadratów (2 miejsca) → średnia (4) → pierwiastek (2). */
export function rmspeShown(gap: ArrayLike<number>, a: number, b: number): Rmspe {
  let s = 0; for (let i = a; i < b; i++) s += gap[i] * gap[i];
  const ssq = rnd(s, 2), msq = rnd(ssq / (b - a), 4);
  return { ssq, msq, err: rnd(Math.sqrt(msq), 2) };
}
export interface Post { total: number; effect: number; synthTotal: number; relPct: number; days: number }
/** Efekt po wdrożeniu: suma luk (2 miejsca) / liczba dni (2 miejsca); względny: suma luk / suma sobowtóra po (procent, 1 miejsce). */
export function postShown(gap: ArrayLike<number>, synth: ArrayLike<number>, t0: number): Post {
  const n = gap.length, days = n - t0, total = rnd(sumOf(gap, t0, n), 2), synthTotal = rnd(sumOf(synth, t0, n), 2);
  return { total, effect: rnd(total / days, 2), synthTotal, relPct: rnd((total / synthTotal) * 100, 1), days };
}
export interface FitShown { pre: Rmspe; post: Rmspe; p: Post; ratio: number; weights: number[] }
export function fitShown(f: SyntheticControl, t0: number): FitShown {
  const n = f.gap.length, pre = rmspeShown(f.gap, 0, t0), post = rmspeShown(f.gap, t0, n);
  return { pre, post, p: postShown(f.gap, f.synthetic, t0), ratio: pre.err > 0 ? rnd(post.err / pre.err, 2) : 0, weights: Array.from(f.weights, (x) => rnd(x, 2)) };
}

// ───────────── tabela „każdy dawca osobno” (krok 1) ─────────────

export interface DidRow { id: string; name: string; gen: string; ins: string; before: number; after: number; change: number; did: number }
export interface DidTable { arenaBefore: number; arenaAfter: number; arenaChange: number; rows: DidRow[]; lowest: number; highest: number }
/** Średnie przed i po (2 miejsca), zmiany z pokazanych średnich, różnica w różnicach = zmiana Areny − zmiana dawcy. */
export function didTable(w: Pick<World, 'arena' | 'donors' | 't0' | 'n'>): DidTable {
  const avg = (xs: number[]): [number, number] => [rnd(meanOf(xs, 0, w.t0), 2), rnd(meanOf(xs, w.t0, w.n), 2)];
  const [ab, aa] = avg(w.arena), arenaChange = rnd(aa - ab, 2);
  const rows = w.donors.map((d, j): DidRow => {
    const [b, a] = avg(d), change = rnd(a - b, 2);
    return { id: DONORS[j].id, name: DONORS[j].name, gen: DONORS[j].gen, ins: DONORS[j].ins, before: b, after: a, change, did: rnd(arenaChange - change, 2) };
  });
  let lowest = 0, highest = 0;
  rows.forEach((r, j) => { if (r.did < rows[lowest].did) lowest = j; if (r.did > rows[highest].did) highest = j; });
  return { arenaBefore: ab, arenaAfter: aa, arenaChange, rows, lowest, highest };
}

// ───────────── dopasowanie krok po kroku (animacja kroku 3) ─────────────

const projectToSimplex = (v: number[]): number[] => {
  const s = [...v].sort((a, b) => b - a);
  let cum = 0, theta = 0;
  s.forEach((x, i) => { cum += x; const t = (cum - 1) / (i + 1); if (x - t > 0) theta = t; });
  return v.map((x) => Math.max(0, x - theta));
};
/** Numery iteracji, w których zapamiętujemy wagi. */
export const PATH_ITERS = [1, 2, 3, 5, 8, 12, 20, 35, 60, 100, 200, 400, 1000, 3000, 10000];
/**
 * Droga wag: start równy (każdy dawca tyle samo), potem rzutowany spadek gradientu (krok 1 / L), po każdym kroku
 * wracamy do wag nieujemnych o sumie 1; ostatni punkt to wagi z `syntheticControl`.
 */
export function weightPath(w: World, final: readonly number[]): number[][] {
  const J = w.donors.length, t0 = w.t0;
  const DtD = Array.from({ length: J }, () => new Array<number>(J).fill(0)), Dty = new Array<number>(J).fill(0);
  for (let t = 0; t < t0; t++) for (let a = 0; a < J; a++) { Dty[a] += w.donors[a][t] * w.arena[t]; for (let b = 0; b < J; b++) DtD[a][b] += w.donors[a][t] * w.donors[b][t]; }
  let v = new Array<number>(J).fill(1 / Math.sqrt(J)), lambda = 0;
  for (let it = 0; it < 100; it++) {
    const next = v.map((_, a) => sumOf(DtD[a].map((x, b) => x * v[b])));
    const norm = Math.sqrt(sumOf(next.map((x) => x * x)));
    lambda = norm;
    if (norm === 0) break;
    v = next.map((x) => x / norm);
  }
  const L = 2 * lambda * 1.0001 + 1e-300, last = Math.max(...PATH_ITERS);
  let x = new Array<number>(J).fill(1 / J);
  const out: number[][] = [x];
  for (let it = 1; it <= last; it++) {
    const g = x.map((_, a) => 2 * (sumOf(DtD[a].map((q, b) => q * x[b])) - Dty[a]));
    x = projectToSimplex(x.map((xa, a) => xa - g[a] / L));
    if (PATH_ITERS.includes(it)) out.push(x);
  }
  out.push(Array.from(final));
  return out;
}
/** Wagi w punkcie p ∈ [0, 1] drogi (wygładzone między zapamiętanymi punktami). */
export function pathAt(path: readonly number[][], p: number): number[] {
  const u = Math.min(1, Math.max(0, p)) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(u)), f = u - i;
  return path[i].map((x, j) => x + (path[i + 1][j] - x) * f);
}
/** Sobowtór i luka dla dowolnych wag (bez `syntheticFit`: nie sprawdza długości, tylko liczy). */
export function synthOf(w: World, weights: readonly number[]): { synth: number[]; gap: number[] } {
  const synth = w.arena.map((_, t) => { let s = 0; for (let j = 0; j < w.donors.length; j++) s += weights[j] * w.donors[j][t]; return s; });
  return { synth, gap: w.arena.map((y, t) => y - synth[t]) };
}

// ───────────── placebo w przestrzeni ─────────────

export interface PlaceboRun { synth: number[]; gap: number[]; ratio: number }
export interface Placebo { arena: number; runs: PlaceboRun[]; ratios: number[]; extreme: number; pValue: number; rank: number }
/** Każdy dawca po kolei udaje Arenę (sobowtór z pozostałych). Stosunki i p z liczb pokazanych (2 miejsca). */
export function placeboOf(w: World, fit: SyntheticControl): Placebo {
  const runs = w.donors.map((d, j): PlaceboRun => {
    const others = w.donors.filter((_, i) => i !== j), f = syntheticFit(d, others, solveWeights(d, others, w.t0), w.t0);
    return { synth: Array.from(f.synthetic), gap: Array.from(f.gap), ratio: fitShown(f, w.t0).ratio };
  });
  const arena = fitShown(fit, w.t0).ratio, extreme = runs.filter((r) => r.ratio >= arena).length;
  return { arena, runs, ratios: [arena, ...runs.map((r) => r.ratio)], extreme, pValue: (1 + extreme) / (1 + runs.length), rank: 1 + runs.filter((r) => r.ratio > arena).length };
}

// ───────────── siatka wag ręcznych: Galeria, Tunel, Hol co 0,05 ─────────────

export const GRID = 20;
export interface GridInfo { best: number; bestAt: [number, number, number]; errs: Array<{ w: [number, number, number]; err: number; effect: number }> }
/** Wszystkie trójki wag (sumują się do 1) dla trzech pierwszych dawców; błąd przed i efekt każdej. */
export function gridOf(w: World): GridInfo {
  const errs: GridInfo['errs'] = [];
  for (let g = 0; g <= GRID; g++) for (let t = 0; t <= GRID - g; t++) {
    const ws: [number, number, number] = [g / GRID, t / GRID, (GRID - g - t) / GRID], f = fitWith(w, ws);
    errs.push({ w: ws, err: f.preRmspe, effect: f.averageEffect });
  }
  let best = Infinity, at = errs[0].w;
  for (const e of errs) if (e.err < best) { best = e.err; at = e.w; }
  return { best, bestAt: at, errs };
}
export interface GridStatus { x: number; best: number; limit: number; ok: boolean }
/** Próg „1,05 × najlepszy”: liczby pokazane (2 miejsca), próg z pokazanego najlepszego. */
export function gridStatus(pre: number, best: number): GridStatus {
  const y = rnd(best, 2), x = rnd(pre, 2), limit = rnd(1.05 * y, 2);
  return { x, best: y, limit, ok: x <= limit };
}
/** Mieszanki z siatki, których błąd przed (pokazany) mieści się w progu „1,05 × najlepszy”. */
export function nearBest(g: GridInfo): Array<{ w: [number, number, number]; err: number; effect: number }> {
  const limit = gridStatus(g.best, g.best).limit;
  return g.errs.filter((e) => rnd(e.err, 2) <= limit);
}
