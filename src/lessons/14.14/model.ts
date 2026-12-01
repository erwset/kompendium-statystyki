/**
 * 14.14 — Regularyzacja: stałe i czyste obliczenia (bez tekstów).
 * Dane: drawPlayerPopulation (model odejść świata) + dwie dołożone kolumny: „mecze w Arenie” (bliźniak minut w Arenie)
 * i „minuty w Holu” (szum). Dopasowanie: penalizedLogistic z src/stats/predict.ts (średnia strata + λ × kara).
 * Ścieżka i walidacja liczone raz na (ziarno, ustawienia) i trzymane w pamięci podręcznej.
 */
import type { Env } from '../../engine/types';
import { lambdaGrid, lambdaMaxLasso, penalizedLogistic, predictPenalized, foldSplits, groupFolds, logLoss, rowFolds, takeRows, type Penalty } from '../../stats/predict';
import { DEFAULT_CHURN_MODEL, DEFAULT_PLAYER_POPULATION, PLAYER_TYPES, drawPlayerPopulation } from '../../world/players';

export const STREAM_POP = 1, STREAM_EXTRA = 2, STREAM_FOLDS = 3;
export const DEFAULT_SEED_X = 6;
/** Siatka kar: 30 wartości równo w skali logarytmicznej od λmax do λmax / 1000. */
export const GRID = 30, RATIO = 1e-3, FOLDS = 5, CV_MAX = 4000, TOL = 1e-6, EPS = 1e-9;
/** Domyślny numer kary na suwaku (≈ 0,09 × λmax). */
export const IDX_DEFAULT = 10;
/** Sekundy w minucie (pułapka: długość sesji w sekundach). */
export const SEC_PER_MIN = 60;

/** Rachunek ręczny z kroku 3 (jedna wystandaryzowana cecha, regresja liniowa). */
export const B_SESJA = -0.6, B_TELEP = 0.08, LAM_HAND = 0.1;
export const lassoShrink = (b: number, lam: number): number => Math.sign(b) * Math.max(Math.abs(b) - lam, 0);
export const ridgeShrink = (b: number, lam: number): number => b / (1 + lam);

export const NOISE_NAMES = ['minuty w Holu', 'minuty na Tarasie', 'minuty w Galerii', 'minuty w Warsztacie', 'minuty w Tunelu'];
export const BASE_IDS = ['sesja', 'arena', 'mecze', 'teleporty', 'hol', 'slaby', 'platacy'] as const;
export const LABELS: Record<string, string> = {
  sesja: 'długość sesji', arena: 'minuty w Arenie', mecze: 'mecze w Arenie', teleporty: 'teleporty', hol: 'minuty w Holu', slaby: 'słaby sprzęt', platacy: 'płacący',
};
export type Kind = 'real' | 'twin' | 'noise';
export const KIND: Record<string, Kind> = { sesja: 'real', arena: 'real', mecze: 'twin', teleporty: 'noise', hol: 'noise', slaby: 'real', platacy: 'real' };
export const kindOf = (id: string): Kind => KIND[id] ?? 'noise';
export const labelOf = (id: string): string => LABELS[id] ?? (id.startsWith('szum') ? NOISE_NAMES[Number(id.slice(4)) - 1] ?? `szum ${id.slice(4)}` : id);

export interface Opts { players: number; rho: number; payer: number; noise: number; seconds: boolean; standardize: boolean; groups: boolean }
export const DEFAULT_OPTS: Opts = { players: 2000, rho: 0.96, payer: 0.055, noise: 1, seconds: false, standardize: true, groups: false };
/** Odchylenie kolumny 0/1 „płacący” przy udziale z ustawień (pierwiastek z (udział × (1 − udział))), zaokrąglone do 2 miejsc — do stałych tekstów. */
export const PAYER_SD = Math.round(Math.sqrt(DEFAULT_OPTS.payer * (1 - DEFAULT_OPTS.payer)) * 100) / 100;

export interface Data {
  n: number; ids: string[]; cols: Float64Array[]; y: Uint8Array; sd: number[]; truth: number[];
  payers: number; corr: number; churnShare: number;
}

/** Oczekiwany udział płacących, gdy szanse płacenia mnoży k (jak w świecie: typ × sprzęt, obcięte do 1). */
function expectedPayerShare(k: number): number {
  const c = DEFAULT_PLAYER_POPULATION;
  let share = 0;
  c.typeShares.forEach((ts, t) => c.hardwareShares.forEach((hs, h) => { share += ts * hs * Math.min(1, PLAYER_TYPES[t].payerChance * c.payerHardwareFactor[h] * k); }));
  return share;
}
export function payerFactor(target: number): number {
  let lo = 0, hi = 1000;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (expectedPayerShare(mid) < target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

const popSd = (xs: ArrayLike<number>): number => {
  let m = 0; for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let s = 0; for (let i = 0; i < xs.length; i++) s += (xs[i] - m) ** 2;
  return Math.sqrt(s / xs.length);
};
const popMean = (xs: ArrayLike<number>): number => { let m = 0; for (let i = 0; i < xs.length; i++) m += xs[i]; return m / xs.length; };

export function buildData(env: Env, o: Opts): Data {
  const f = payerFactor(o.payer), hw = DEFAULT_PLAYER_POPULATION.payerHardwareFactor;
  const pop = drawPlayerPopulation({ players: o.players, days: 1, payerHardwareFactor: [hw[0] * f, hw[1] * f, hw[2] * f] }, env.rng(STREAM_POP));
  const n = o.players, r = env.rng(STREAM_EXTRA);
  const arena = Float64Array.from(pop.arenaMinutes), m = popMean(arena), s = popSd(arena);
  const twin = Float64Array.from(arena, (a) => (o.rho * (a - m)) / s + Math.sqrt(1 - o.rho * o.rho) * r.normal());
  const noiseCols = Array.from({ length: o.noise }, () => Float64Array.from({ length: n }, () => Math.exp(1.5 + 0.5 * r.normal())));
  const session = Float64Array.from(pop.sessionMinutes), sdMinutes = popSd(session);
  const hardware = Float64Array.from(pop.hardware, (h) => (h === 0 ? 1 : 0)), payer = Float64Array.from(pop.payer);
  const ids = ['sesja', 'arena', 'mecze', 'teleporty'], cols = [o.seconds ? session.map((v) => v * SEC_PER_MIN) : session, arena, twin, Float64Array.from(pop.teleports)];
  if (o.noise >= 1) { ids.push('hol'); cols.push(noiseCols[0]); }
  ids.push('slaby', 'platacy'); cols.push(hardware, payer);
  for (let k = 1; k < o.noise; k++) { ids.push(`szum${k + 1}`); cols.push(noiseCols[k]); }
  const cm = DEFAULT_CHURN_MODEL;
  const truthOf: Record<string, number> = {
    sesja: cm.sessionMinutes * sdMinutes, arena: cm.arenaMinutes * s, slaby: cm.weakHardware * popSd(hardware), platacy: cm.payer * popSd(payer), teleporty: cm.teleports * popSd(pop.teleports),
  };
  const ia = ids.indexOf('arena'), im = ids.indexOf('mecze');
  let cov = 0; for (let i = 0; i < n; i++) cov += (cols[ia][i] - m) * (cols[im][i] - popMean(cols[im]));
  const corr = cov / n / (popSd(cols[ia]) * popSd(cols[im]));
  return {
    n, ids, cols, y: Uint8Array.from(pop.churned), sd: cols.map(popSd), truth: ids.map((id) => truthOf[id] ?? 0),
    payers: pop.payer.reduce((a, b) => a + b, 0), corr, churnShare: pop.churned.reduce((a, b) => a + b, 0) / n,
  };
}

// ── ścieżka i walidacja ──
export interface PathPoint { lambda: number; pen: Float64Array; disp: Float64Array; nonzero: number; loss: number; penalty: number }
export interface CvRow { lambda: number; mean: number; se: number }
export interface Cv { rows: CvRow[]; best: number; oneSe: number; n: number }
export interface Study {
  opts: Opts; data: Data; lmax: number; lambdas: number[]; free: PathPoint; lasso: PathPoint[]; entry: number[]; order: number[];
  ridge(): PathPoint[]; cv(p: Penalty): Cv;
}

const penaltyOf = (pen: ArrayLike<number>, p: Penalty): number => { let t = 0; for (let j = 0; j < pen.length; j++) t += p === 'ridge' ? 0.5 * pen[j] ** 2 : Math.abs(pen[j]); return t; };
const countNonzero = (pen: ArrayLike<number>): number => { let c = 0; for (let j = 0; j < pen.length; j++) if (Math.abs(pen[j]) > EPS) c++; return c; };

function computePath(d: Data, lambdas: readonly number[], p: Penalty, standardize: boolean, last?: { intercept: number; coefficients: Float64Array }): { points: PathPoint[]; start: { intercept: number; coefficients: Float64Array } } {
  let start = last;
  const points = lambdas.map((lambda) => {
    const fit = penalizedLogistic(d.cols, d.y, { penalty: p, lambda, standardize, start, tolerance: TOL });
    start = { intercept: fit.intercept, coefficients: fit.coefficients };
    const disp = Float64Array.from(fit.originalCoefficients, (b, j) => b * d.sd[j]);
    return { lambda, pen: fit.coefficients, disp, nonzero: countNonzero(fit.coefficients), loss: fit.meanLogLoss, penalty: penaltyOf(fit.coefficients, p) };
  });
  return { points, start: start as { intercept: number; coefficients: Float64Array } };
}

/** Cecha o największej |średnia(cecha × (wynik − odsetek zdarzeń))|: to ona wchodzi pierwsza i wyznacza λmax. */
function firstFeature(d: Data, standardize: boolean): number {
  const rate = popMean(d.y);
  let best = 0, top = -1;
  d.cols.forEach((c, j) => {
    const m = popMean(c), sd = standardize ? d.sd[j] : 1;
    let t = 0; for (let i = 0; i < d.n; i++) t += ((c[i] - (standardize ? m : 0)) / sd) * (d.y[i] - rate);
    if (Math.abs(t) > top) { top = Math.abs(t); best = j; }
  });
  return best;
}

/** λ, przy którym cecha wchodzi do modelu (przy malejącej karze): z ostatniego zera i pierwszego niezera na siatce, prostą w dół do zera. */
function entryLambdas(path: readonly PathPoint[], p: number, first: number): number[] {
  return Array.from({ length: p }, (_, j) => {
    if (j === first) return path[0].lambda;
    const k = path.findIndex((row) => Math.abs(row.pen[j]) > EPS);
    if (k < 0) return 0;
    if (k === 0) return path[0].lambda;
    const a = path[k - 1].lambda, b = path[k].lambda, ck = Math.abs(path[k].pen[j]), ck1 = k + 1 < path.length ? Math.abs(path[k + 1].pen[j]) : 0;
    const est = ck1 > ck ? b + (ck * (b - path[k + 1].lambda)) / (ck1 - ck) : Math.sqrt(a * b);
    return Math.min(a, Math.max(b, est));
  });
}

function cvCurve(env: Env, d: Data, lambdas: readonly number[], p: Penalty, o: Opts): Cv {
  const n = Math.min(d.n, CV_MAX);
  const cols = d.cols.map((c) => c.subarray(0, n)), y = d.y.subarray(0, n);
  const folds = o.groups ? groupFolds(Array.from({ length: n }, (_, i) => i), FOLDS, env.rng(STREAM_FOLDS)) : rowFolds(n, FOLDS, env.rng(STREAM_FOLDS));
  const perFold = lambdas.map(() => new Float64Array(FOLDS));
  foldSplits(folds).forEach((split, f) => {
    const train = takeRows(cols, split.train), test = takeRows(cols, split.test);
    const trainY = Uint8Array.from(split.train, (i) => y[i]), testY = Uint8Array.from(split.test, (i) => y[i]);
    let start: { intercept: number; coefficients: Float64Array } | undefined;
    lambdas.forEach((lambda, l) => {
      const fit = penalizedLogistic(train, trainY, { penalty: p, lambda, standardize: o.standardize, start, tolerance: TOL });
      start = { intercept: fit.intercept, coefficients: fit.coefficients };
      perFold[l][f] = logLoss(testY, predictPenalized(fit, test));
    });
  });
  const rows = lambdas.map((lambda, l) => {
    const v = perFold[l], mean = popMean(v);
    let sq = 0; for (const x of v) sq += (x - mean) ** 2;
    return { lambda, mean, se: Math.sqrt(sq / (FOLDS - 1)) / Math.sqrt(FOLDS) };
  });
  let best = 0;
  rows.forEach((row, i) => { if (row.mean < rows[best].mean) best = i; });
  let oneSe = best;
  rows.forEach((row, i) => { if (row.mean <= rows[best].mean + rows[best].se && i < oneSe) oneSe = i; });
  return { rows, best, oneSe, n };
}

/** λmax dla ustawień domyślnych (tanie: tylko dane, bez ścieżki) — pierwszy ślad ziarna w stanie lekcji. */
export const quickLmax = (env: Env, o: Opts = DEFAULT_OPTS): number => { const d = buildData(env, o); return lambdaMaxLasso(d.cols, d.y, o.standardize); };

const cache = new Map<string, Study>();
export function studyOf(env: Env, o: Opts = DEFAULT_OPTS): Study {
  const key = `${env.seed}|${JSON.stringify(o)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const data = buildData(env, o);
  const lmax = lambdaMaxLasso(data.cols, data.y, o.standardize);
  const lambdas = Array.from(lambdaGrid(lmax, GRID, RATIO));
  const lasso = computePath(data, lambdas, 'lasso', o.standardize);
  const free = computePath(data, [0], 'lasso', o.standardize, lasso.start).points[0];
  const entry = entryLambdas(lasso.points, data.ids.length, firstFeature(data, o.standardize));
  const order = data.ids.map((_, j) => j).sort((a, b) => entry[b] - entry[a] || a - b);
  let ridgeMemo: PathPoint[] | null = null;
  const cvMemo: Partial<Record<Penalty, Cv>> = {};
  const study: Study = {
    opts: o, data, lmax, lambdas, free, lasso: lasso.points, entry, order,
    ridge: () => (ridgeMemo ??= computePath(data, lambdas, 'ridge', o.standardize).points),
    cv: (p) => (cvMemo[p] ??= cvCurve(env, data, lambdas, p, o)),
  };
  if (cache.size >= 6) cache.delete(cache.keys().next().value as string);
  cache.set(key, study);
  return study;
}

/** Numer cechy o danym id (−1, gdy nie ma). */
export const col = (s: Study, id: string): number => s.data.ids.indexOf(id);
/** λ dla (ułamkowego) numeru kary na siatce. */
export const lambdaAt = (s: Study, idx: number): number => s.lmax * Math.pow(RATIO, idx / (GRID - 1));
export const clampIdx = (v: number): number => Math.min(GRID - 1, Math.max(0, v));
export const pathOf = (s: Study, p: Penalty): PathPoint[] => (p === 'ridge' ? s.ridge() : s.lasso);
/** Cechy w kolejności wypadania przy rosnącej karze: pierwsza wypada ta, która weszła ostatnia (najmniejszy λ wejścia). */
export const dropOrder = (s: Study): number[] => [...s.order].reverse();
/** Z pary Arena / mecze ta, którą lasso wyrzuca pierwszą. */
export const twinFirst = (s: Study): string => (s.entry[col(s, 'arena')] <= s.entry[col(s, 'mecze')] ? 'arena' : 'mecze');
export const twinSecond = (s: Study): string => (twinFirst(s) === 'arena' ? 'mecze' : 'arena');

export const STEP_ORDER = ['bez-kary', 'koszt', 'rachunek', 'sciezka', 'walidacja', 'kolejnosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
