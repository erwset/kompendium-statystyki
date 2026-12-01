import { cupedDiffMeans, pairedComparison, type Estimate } from '../../stats/causal';
import { covariance, mean, pearson, sd, variance } from '../../stats/describe';
import { tQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

// ── świat lekcji: 400 stałych graczy Areny w dwóch tygodniach ──
export const N_PLAYERS = 400, LEVEL_MS = 20, BETWEEN_SD = 3.5, WEEK_SD = 1, PRE_SD = 1, WEAK_SD = 2;
export const EFFECT = -0.5, EVENT = -0.3, HOL_SHIFT = 7.5, LEVEL = 0.95;
export const STREAM_WORLD = 1, STREAM_SIM = 2, STREAM_TASK = 3, SIM_RUNS = 1000, SIM_CHUNK = 50;
export const DEFAULT_SEED_X = 39;

export const STEP_ORDER = ['gracz', 'pary', 'prawda', 'losowa', 'cuped', 'zmiana', 'warunek', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type Assign = 'losowy' | 'mocny';
export interface WorldOpts { n: number; between: number; week: number; pre: number; effect: number; event: number; assign: Assign }
export const BASE: WorldOpts = { n: N_PLAYERS, between: BETWEEN_SD, week: WEEK_SD, pre: PRE_SD, effect: EFFECT, event: EVENT, assign: 'losowy' };

/** Gracz i: x = tydzień 1, y = tydzień 2, xw = pomiar sprzed z 2 dni, hol = Hol w tygodniu 2 (pułapka 2). */
export interface World { x: number[]; y: number[]; xw: number[]; hol: number[]; build: boolean[] }

export function drawWorld(rng: Rng, o: WorldOpts = BASE): World {
  const n = o.n, level: number[] = [], e1: number[] = [], e2: number[] = [], ew: number[] = [], eh: number[] = [];
  for (let i = 0; i < n; i++) {
    level.push(rng.normal(LEVEL_MS, o.between));
    e1.push(rng.normal(0, o.pre));
    e2.push(rng.normal(0, o.week));
    ew.push(rng.normal(0, WEAK_SD));
    eh.push(rng.normal(0, o.week));
  }
  // „skrót identyfikatora” = losowa połowa; „mocny pierwszy” = połowa o najkrótszym czasie klatki
  const order = Array.from({ length: n }, (_, i) => i);
  if (o.assign === 'losowy') rng.shuffle(order);
  else order.sort((a, b) => level[a] - level[b]);
  const build = new Array<boolean>(n).fill(false);
  for (let k = 0; k < n / 2; k++) build[order[k]] = true;
  const shift = (i: number): number => o.event + (build[i] ? o.effect : 0);
  return {
    x: level.map((l, i) => l + e1[i]),
    y: level.map((l, i) => l + e2[i] + shift(i)),
    xw: level.map((l, i) => l + ew[i]),
    hol: level.map((l, i) => l - HOL_SHIFT + eh[i] + shift(i)),
    build,
  };
}

export interface Interval { est: number; se: number; crit: number; lo: number; hi: number }
const fromEstimate = (e: Estimate): Interval => ({ est: e.estimate, se: e.standardError, crit: (e.upper - e.estimate) / e.standardError, lo: e.lower, hi: e.upper });

/** Welch: średnia b − średnia a z przedziałem 95%. */
export function welchInterval(a: readonly number[], b: readonly number[]): Interval {
  const va = variance(a, 1) / a.length, vb = variance(b, 1) / b.length, se = Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
  const est = mean(b) - mean(a), crit = tQuantile(0.5 + LEVEL / 2, df);
  return { est, se, crit, lo: est - crit * se, hi: est + crit * se };
}

/** Liczby tak, jak je pokazujemy: wynik 2 miejsca, błąd 3, mnożnik t 2, połowa szerokości 2 — wszystko z pokazanych. */
export interface Shown { est: number; se: number; t: number; half: number; lo: number; hi: number }
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
export function shown(iv: Interval, se: number = round(iv.se, 3)): Shown {
  const est = round(iv.est, 2), t = round(iv.crit, 2), half = round(t * se, 2);
  return { est, se, t, half, lo: round(est - half, 2), hi: round(est + half, 2) };
}
export const covers = (s: Shown, v: number): boolean => s.lo <= v && v <= s.hi;

const pick = (xs: readonly number[], mask: readonly boolean[], want: boolean): number[] => xs.filter((_, i) => mask[i] === want);
const minus = (a: readonly number[], b: readonly number[]): number[] => a.map((v, i) => v - b[i]);

export interface Analysis {
  nB: number; nA: number;
  r: number; cov: number; varX: number; theta: number; rw: number; thetaW: number;
  sdDiff: number; sqrtN: number; vxB: number; vyB: number; vyA: number; dxMean: number;
  A: Interval; B: Interval; C: Interval; D: Interval; E: Interval; FD: Interval; FE: Interval;
}

export function analyze(w: World): Analysis {
  const xB = pick(w.x, w.build, true), yB = pick(w.y, w.build, true), xA = pick(w.x, w.build, false), yA = pick(w.y, w.build, false);
  const xwB = pick(w.xw, w.build, true), xwA = pick(w.xw, w.build, false);
  const pc = pairedComparison(xB, yB, LEVEL), cd = cupedDiffMeans(yA, xA, yB, xB, LEVEL), cw = cupedDiffMeans(yA, xwA, yB, xwB, LEVEL);
  return {
    nB: xB.length, nA: xA.length,
    r: pearson(w.x, w.y), cov: covariance(w.y, w.x, 1), varX: variance(w.x, 1), theta: cd.theta,
    rw: pearson(w.xw, w.y), thetaW: cw.theta,
    sdDiff: sd(minus(yB, xB), 1), sqrtN: Math.sqrt(xB.length),
    vxB: variance(xB, 1), vyB: variance(yB, 1), vyA: variance(yA, 1), dxMean: mean(xB) - mean(xA),
    A: fromEstimate(pc.unpaired), B: fromEstimate(pc.paired), C: fromEstimate(cd.raw), D: fromEstimate(cd.adjusted),
    E: welchInterval(minus(yA, xA), minus(yB, xB)), FD: fromEstimate(cw.adjusted), FE: welchInterval(minus(yA, xwA), minus(yB, xwB)),
  };
}

const cache = new WeakMap<World, Analysis>();
export function analysis(w: World): Analysis {
  let a = cache.get(w);
  if (!a) { a = analyze(w); cache.set(w, a); }
  return a;
}

/** Liczby pokazywane w krokach — każda wyliczona z pokazanych składników (zaokrąglenia raz). */
export interface Numbers {
  a: Analysis; sA: Shown; sB: Shown; sC: Shown; sD: Shown; sE: Shown; sFD: Shown; sFE: Shown;
  r3: number; rw3: number; cov2: number; var2: number; theta3: number; thetaW3: number; sd3: number; sqrt3: number;
  vxB2: number; vyB2: number; vyA2: number; ratioPair: number; ratioCuped: number; pct: number; dx3: number; shift: number;
}
const numCache = new WeakMap<World, Numbers>();
export function numbers(w: World): Numbers {
  const hit = numCache.get(w);
  if (hit) return hit;
  const a = analysis(w);
  const vxB2 = round(a.vxB, 2), vyB2 = round(a.vyB, 2), vyA2 = round(a.vyA, 2), sd3 = round(a.sdDiff, 3), sqrt3 = round(a.sqrtN, 3);
  const sA = shown(a.A, round(Math.sqrt(vxB2 / a.nB + vyB2 / a.nB), 3)), sB = shown(a.B, round(sd3 / sqrt3, 3));
  const sC = shown(a.C, round(Math.sqrt(vyB2 / a.nB + vyA2 / a.nA), 3)), sD = shown(a.D);
  const cov2 = round(a.cov, 2), var2 = round(a.varX, 2), theta3 = round(cov2 / var2, 3), dx3 = round(a.dxMean, 3);
  const ratioCuped = round(sD.se / sC.se, 3);
  const n: Numbers = {
    a, sA, sB, sC, sD, sE: shown(a.E), sFD: shown(a.FD), sFE: shown(a.FE),
    r3: round(a.r, 3), rw3: round(a.rw, 3), cov2, var2, theta3, thetaW3: round(a.thetaW, 3), sd3, sqrt3, vxB2, vyB2, vyA2,
    ratioPair: round(sB.se / sA.se, 3), ratioCuped, pct: Math.round((1 - ratioCuped) * 100), dx3, shift: round(theta3 * dx3, 2),
  };
  numCache.set(w, n);
  return n;
}

/** Korekta z ręcznym θ (piaskownica): y − θ × (x − średnia x wszystkich), potem Welch. */
export function cupedWithTheta(w: World, theta: number): Interval {
  const mx = mean(w.x), adj = w.y.map((v, i) => v - theta * (w.x[i] - mx));
  return welchInterval(pick(adj, w.build, false), pick(adj, w.build, true));
}

/** Szerokość przedziału korekty dla siatki θ (krzywa w piaskownicy): ten sam Welch dla każdego θ. */
export const THETA_GRID = Array.from({ length: 31 }, (_, i) => i * 0.05);
export function widthCurve(w: World): number[] {
  return THETA_GRID.map((t) => { const iv = cupedWithTheta(w, t); return iv.hi - iv.lo; });
}

/** Korekta Holem z tygodnia 2 (pułapka 2) — zmienna zmierzona już po wdrożeniu. */
export function holAdjusted(w: World): { iv: Interval; theta: number; r: number } {
  const cd = cupedDiffMeans(pick(w.y, w.build, false), pick(w.hol, w.build, false), pick(w.y, w.build, true), pick(w.hol, w.build, true), LEVEL);
  return { iv: fromEstimate(cd.adjusted), theta: cd.theta, r: pearson(w.y, w.hol) };
}
/** Z modelu (bez losowania): θ dla Holu i oczekiwany wynik po takiej korekcie = efekt × (1 − θ). */
export function holTruth(o: WorldOpts = BASE): { theta: number; result: number } {
  const b = o.effect ** 2 / 4, theta = (o.between ** 2 + b) / (o.between ** 2 + o.week ** 2 + b);
  return { theta, result: o.effect * (1 - theta) };
}

/** Wzory (bez losowania): korelacja tygodni, błędy (A)–(F) przy równych grupach. */
export function formulaTruth(o: WorldOpts = BASE): { r: number; rWeak: number; seRaw: number; pairRatio: number; cupedRatio: number } {
  const vb = o.between ** 2, vy = vb + o.week ** 2, vx = vb + o.pre ** 2;
  const r = vb / Math.sqrt(vx * vy), rWeak = vb / Math.sqrt((vb + WEAK_SD ** 2) * vy);
  return { r, rWeak, seRaw: Math.sqrt(2 * vy / (o.n / 2)), pairRatio: Math.sqrt(1 - r), cupedRatio: Math.sqrt(1 - r * r) };
}

// ── 1 000 przebiegów ──
export interface Sim { runs: number; sumRaw: number; sumRaw2: number; sumAdj: number; sumAdj2: number; sumB: number; coverB: number; coverC: number; coverD: number }
export const EMPTY_SIM: Sim = { runs: 0, sumRaw: 0, sumRaw2: 0, sumAdj: 0, sumAdj2: 0, sumB: 0, coverB: 0, coverC: 0, coverD: 0 };

export function simChunk(sim: Sim, rng: Rng, o: WorldOpts, count: number): Sim {
  const s = { ...sim };
  for (let k = 0; k < count; k++) {
    const w = drawWorld(rng, o);
    const xB = pick(w.x, w.build, true), yB = pick(w.y, w.build, true);
    const p = pairedComparison(xB, yB, LEVEL).paired;
    const cd = cupedDiffMeans(pick(w.y, w.build, false), pick(w.x, w.build, false), yB, xB, LEVEL);
    s.runs++;
    s.sumRaw += cd.raw.estimate; s.sumRaw2 += cd.raw.estimate ** 2;
    s.sumAdj += cd.adjusted.estimate; s.sumAdj2 += cd.adjusted.estimate ** 2;
    s.sumB += p.estimate;
    if (p.lower <= o.effect && o.effect <= p.upper) s.coverB++;
    if (cd.raw.lower <= o.effect && o.effect <= cd.raw.upper) s.coverC++;
    if (cd.adjusted.lower <= o.effect && o.effect <= cd.adjusted.upper) s.coverD++;
  }
  return s;
}
export const simSd = (sum: number, sum2: number, n: number): number => Math.sqrt(Math.max(0, (sum2 - (sum * sum) / n) / (n - 1)));

// ── zadania ──
export const PAIR_R = 0.8;                               // zadanie 1
export const TASK2: WorldOpts = { ...BASE, between: 1, week: 3, pre: 3 };   // zadanie 2
export const ZONES_PRE = [12.4, 18.1, 15.2, 20.3, 24.0, 16.8] as const;       // zadanie 3
export const ZONES_POST = [12.0, 17.8, 14.7, 19.9, 23.5, 16.5] as const;
