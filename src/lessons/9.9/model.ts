/**
 * Lekcja 9.9 — model (bez tekstów). Dwie rzeczy:
 *  1. TABLICA ZBIORCZA dashboardu (stałe): build 1.4 i 1.5, sesje, minuty, przycięcia; z niej kroki 1–3, 5, 7 i zadania.
 *  2. GENERATOR SESJI (zależny od ziarna): po n sesji na build; minuty log-normalne, przycięcia ~ Poisson(tempo × minuty
 *     × mnożnik sesji × mnożnik sprzętu). Każda kolumna ma własny strumień i każda sesja własną liczbę z 0…1
 *     (przycięcia = kwantyl Poissona od tej liczby), więc zmiana suwaka przesuwa te same sesje, a nie losuje nowych.
 * Dopasowania: dwie grupy mają wzór zamknięty (twoGroup, szybki — symulacje), reszta przez poissonRegression z src/stats.
 */
import type { Env } from '../../engine/types';
import { sampleStandardGamma } from '../../stats/dist';
import { sd } from '../../stats/describe';
import { linearRegression, poissonRegression, type GlmFit } from '../../stats/models';
import { Rng, streamSeed } from '../../stats/rng';
import { HARDWARE_SHARES } from '../../world';

// ───────────── tablica zbiorcza ─────────────

export interface Group { sessions: number; minutes: number; cuts: number }
export const BUILD_A_NAME = '1.4', BUILD_B_NAME = '1.5';
export const GROUP_A: Group = { sessions: 200, minutes: 2000, cuts: 480 };
export const GROUP_B: Group = { sessions: 200, minutes: 3000, cuts: 600 };
export const perSession = (g: Group): number => g.cuts / g.sessions;
export const meanMinutes = (g: Group): number => g.minutes / g.sessions;
export const rateOf = (g: Group): number => g.cuts / g.minutes;
export const RATE_A = rateOf(GROUP_A), RATE_B = rateOf(GROUP_B);
export const RATE_RATIO = RATE_B / RATE_A;
export const SESSION_RATIO = perSession(GROUP_B) / perSession(GROUP_A);
export const MINUTES_RATIO = meanMinutes(GROUP_B) / meanMinutes(GROUP_A);
export const INTERCEPT = Math.log(RATE_A);
export const COEF = Math.log(RATE_RATIO);
export const LEVEL = 0.95, Z95 = 1.96;
export const SUM_INVERSE = 1 / GROUP_A.cuts + 1 / GROUP_B.cuts;
export const SE = Math.sqrt(SUM_INVERSE);
export const COEF_LO = COEF - Z95 * SE, COEF_HI = COEF + Z95 * SE;
export const RATIO_LO = Math.exp(COEF_LO), RATIO_HI = Math.exp(COEF_HI);

/** Miejsca po przecinku: współczynniki (e^pokazany daje pokazany iloraz), błąd, iloraz, tempo z tablicy, tempo z losowania. */
export const D_COEF = 4, D_SE = 4, D_RATIO = 3, D_RATE = 2, D_RATE_SIM = 3;

/** Zaokrąglenie szkolne do d miejsc. */
export const rd = (x: number, d: number): number => {
  const k = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * k * (1 + Number.EPSILON))) / k || 0;
};

/** Zadanie 1: współczynniki z treści (trzy miejsca) i długość sesji. */
export const TASK_B0 = rd(INTERCEPT, 3), TASK_B1 = rd(COEF, 3), TASK_MINUTES = 25;
export const taskRate = (build: 0 | 1): number => Math.exp(TASK_B0 + TASK_B1 * build);

export const STEP_ORDER = ['dane', 'naminute', 'model', 'prosta', 'niepewnosc', 'rodzina', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────── generator sesji ─────────────

export const MEDIAN_A = 10, MEDIAN_B = 15, SD_LOG = 0.5, MIN_MINUTES = 1;
export const SHARES = HARDWARE_SHARES;
/** Mnożnik tempa: słaby, średni, mocny sprzęt. */
export const HW_FACTOR = [2, 1, 0.5] as const;
export const HW_NAMES = ['słaby', 'średni', 'mocny'] as const;
const MEAN_CAP = 600;
const S_Z = 10, S_U = 20, S_MULT = 30, S_HW = 40, S_JIT = 50;
export const JITTER = 0.2;
export const DEFAULT_SEED_99 = 5;

export interface SessionOpts { n: number; medianB: number; ratio: number; spread: number; hardware: boolean }
export const BASE_OPTS: SessionOpts = { n: GROUP_A.sessions, medianB: MEDIAN_B, ratio: RATE_RATIO, spread: 0, hardware: false };

export interface Sessions {
  n: number; cap: number;
  /** 0 = build 1.4 (pierwsze n sesji), 1 = build 1.5 (kolejne n). */
  build: number[]; minutes: number[]; cuts: number[]; hw: number[];
  /** Rozsypanie kulek w pionie (tylko rysunek), w przycięciach. */
  jy: number[];
}
export type RngFactory = (stream: number) => Rng;

/** Oś x kończy się na capOf(mediana 1.5): 45 min przy 15 i mniej, dalej co 15 min. */
export const capOf = (medianB: number): number => Math.max(45, Math.ceil((3 * medianB) / 15) * 15);

/** Kwantyl rozkładu Poissona: najmniejsze k, dla którego dystrybuanta ≥ u. */
export function poissonFromU(u: number, mean: number): number {
  if (!(mean > 0)) return 0;
  let k = 0, p = Math.exp(-mean), c = p;
  while (u > c && p > 1e-300 && k < 5000) { k++; p *= mean / k; c += p; }
  return k;
}

export function drawSessions(rng: RngFactory, o: SessionOpts): Sessions {
  const cap = capOf(o.medianB);
  const out: Sessions = { n: o.n, cap, build: [], minutes: [], cuts: [], hw: [], jy: [] };
  const cum0 = SHARES[0], cum1 = SHARES[0] + SHARES[1];
  for (const b of [0, 1]) {
    const median = b === 0 ? MEDIAN_A : o.medianB;
    const rate = b === 0 ? RATE_A : RATE_A * o.ratio;
    const rz = rng(S_Z + b), ru = rng(S_U + b), rm = rng(S_MULT + b), rh = rng(S_HW + b), rj = rng(S_JIT + b);
    const shape = o.spread > 0 ? 1 / (o.spread * o.spread) : 0;
    for (let i = 0; i < o.n; i++) {
      const minutes = Math.min(cap, Math.max(MIN_MINUTES, rd(median * Math.exp(SD_LOG * rz.normal()), 1)));
      const mult = shape > 0 ? sampleStandardGamma(rm, shape) / shape : 1;
      const uh = rh.float(), hw = uh < cum0 ? 0 : uh < cum1 ? 1 : 2;
      const factor = o.hardware ? HW_FACTOR[hw] : 1;
      out.build.push(b); out.minutes.push(minutes); out.hw.push(hw);
      out.cuts.push(poissonFromU(ru.float(), Math.min(MEAN_CAP, rate * minutes * mult * factor)));
      out.jy.push((rj.float() * 2 - 1) * JITTER);
    }
  }
  return out;
}
export const envRng = (env: Env): RngFactory => (s) => env.rng(s);

// ───────────── dopasowania ─────────────

export interface TwoGroup {
  cuts: [number, number]; minutes: [number, number]; rate: [number, number]; perSession: [number, number];
  sessionRatio: number; coef: number; se: number; ratio: number; lower: number; upper: number;
  dispersion: number; zeroShare: number;
}

/** Model z jedną kolumną „build” i czasem obserwacji ma wzór zamknięty: tempo grupy = suma przycięć / suma minut. */
export function twoGroup(d: Sessions): TwoGroup {
  const cuts: [number, number] = [0, 0], minutes: [number, number] = [0, 0], count: [number, number] = [0, 0];
  let zeros = 0;
  for (let i = 0; i < d.cuts.length; i++) {
    const b = d.build[i];
    cuts[b] += d.cuts[i]; minutes[b] += d.minutes[i]; count[b]++;
    if (d.cuts[i] === 0) zeros++;
  }
  const rate: [number, number] = [cuts[0] / minutes[0], cuts[1] / minutes[1]];
  let chi = 0;
  for (let i = 0; i < d.cuts.length; i++) {
    const mu = rate[d.build[i]] * d.minutes[i];
    if (mu > 0) chi += ((d.cuts[i] - mu) ** 2) / mu;
  }
  const coef = Math.log(rate[1] / rate[0]), se = Math.sqrt(1 / cuts[0] + 1 / cuts[1]);
  const perSessionA = cuts[0] / count[0], perSessionB = cuts[1] / count[1];
  return {
    cuts, minutes, rate, perSession: [perSessionA, perSessionB], sessionRatio: perSessionB / perSessionA, coef, se,
    ratio: Math.exp(coef), lower: Math.exp(coef - Z95 * se), upper: Math.exp(coef + Z95 * se),
    dispersion: chi / (d.cuts.length - 2), zeroShare: zeros / d.cuts.length,
  };
}

/** Przedział iloraz temp z błędem pomnożonym przez √(wskaźnik rozproszenia), gdy ten przekracza 1. */
export function corrected(g: TwoGroup): { lower: number; upper: number; se: number } {
  const se = g.se * Math.sqrt(Math.max(1, g.dispersion));
  return { se, lower: Math.exp(g.coef - Z95 * se), upper: Math.exp(g.coef + Z95 * se) };
}

const fitCache = new WeakMap<Sessions, Map<string, GlmFit>>();
/** Regresja Poissona na kolumnach: build (+ sprzęt słaby i mocny; średni = punkt odniesienia); z czasem obserwacji albo bez. */
export function poissonFit(d: Sessions, offset: boolean, hardware: boolean): GlmFit {
  let m = fitCache.get(d);
  if (!m) fitCache.set(d, (m = new Map()));
  const key = `${offset}|${hardware}`;
  let fit = m.get(key);
  if (!fit) {
    const cols = [d.build], names = ['build'];
    if (hardware) { cols.push(d.hw.map((h) => (h === 0 ? 1 : 0)), d.hw.map((h) => (h === 2 ? 1 : 0))); names.push('sprzęt słaby', 'sprzęt mocny'); }
    fit = poissonRegression(cols, d.cuts, { names, exposure: offset ? d.minutes : undefined });
    m.set(key, fit);
  }
  return fit;
}

/** Współczynnik buildu w modelu Poissona BEZ czasu obserwacji: logarytm ilorazu średnich przycięć na sesję. */
export function coefWithoutOffset(d: Sessions): number {
  const g = twoGroup(d);
  return Math.log(g.sessionRatio);
}

export const SHORT_MAX = 8, LONG_MIN = 20;
export interface Ols { b0: number; perMinute: number; build: number; sdShort: number; sdLong: number; at: (build: number, minutes: number) => number }
const olsCache = new WeakMap<Sessions, Ols>();
/** Zwykła regresja liniowa z 9.1: przycięcia ~ minuty + build (dwie równoległe proste). */
export function olsLines(d: Sessions): Ols {
  let o = olsCache.get(d);
  if (!o) {
    const fit = linearRegression([d.minutes, d.build], d.cuts, { names: ['minuty', 'build'] });
    const [b0, perMinute, build] = Array.from(fit.coefficients);
    const part = (keep: (m: number) => boolean): number => sd(Array.from(fit.residuals).filter((_, i) => keep(d.minutes[i])), 0);
    o = { b0, perMinute, build, sdShort: part((m) => m < SHORT_MAX), sdLong: part((m) => m >= LONG_MIN), at: (b, m) => b0 + perMinute * m + build * b };
    olsCache.set(d, o);
  }
  return o;
}

/** Pułapka 2: zwykła regresja ln(przycięcia + k) od buildu i ln(minuty); zwraca iloraz e^współczynnik buildu z przedziałem. */
export function logOls(d: Sessions, k: number): { ratio: number; lower: number; upper: number } {
  const fit = linearRegression([d.build, d.minutes.map(Math.log)], d.cuts.map((c) => Math.log(c + k)), { names: ['build', 'ln minut'] });
  const row = fit.table[1];
  return { ratio: Math.exp(row.estimate), lower: Math.exp(row.lower), upper: Math.exp(row.upper) };
}

// ───────────── symulacje (pułapka 1, piaskownica) ─────────────

export const SIM_N = GROUP_A.sessions, SIM_TOTAL = 1000, SIM_CHUNK = 50;
export interface Sim { done: number; raw: number; corr: number }
export const simRng = (seed: number, k: number): RngFactory => (s) => new Rng(streamSeed(seed, 1000 + k), s);

/** Symulacje od `from` do `to` (bez `to`) przy prawdziwym ilorazie 1: ile razy test Walda ogłasza różnicę bez poprawki i z poprawką. */
export function simulateFalseAlarms(seed: number, from: number, to: number, o: SessionOpts): { raw: number; corr: number } {
  let raw = 0, corr = 0;
  for (let k = from; k < to; k++) {
    const g = twoGroup(drawSessions(simRng(seed, k), { ...o, n: SIM_N, ratio: 1, hardware: false }));
    if (Math.abs(g.coef) > Z95 * g.se) raw++;
    if (Math.abs(g.coef) > Z95 * corrected(g).se) corr++;
  }
  return { raw, corr };
}
