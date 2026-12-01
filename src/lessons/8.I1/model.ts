/**
 * Lekcja 8.I1 „Krzywa Kaplana–Meiera” — stałe i czyste obliczenia (bez tekstów).
 * Dane kroków 2–6: 12 graczy z premiery (stałe). Kohorta 400 nowych graczy: lokalny generator
 * (Weibull z dist.ts, dołączenia jednostajnie w oknie, eksport na końcu okna → censorAtCutoff z world/selection.ts).
 * Karta testu potrzebuje jednej liczby z „światem bez efektu”: z = (odsetek w dniu 7 − połowa) / błąd (Greenwood).
 */
import { normalTwoSidedP } from '../../engine/testCard';
import type { TestResult } from '../../stats/htest';
import { makeResult, step } from '../../stats/htest-core';
import { weibullDist } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { kaplanMeier, survivalAt, type KaplanMeierRow } from '../../stats/survival';
import { censorAtCutoff } from '../../world/selection';

// ───────────────────────────── 12 graczy z premiery ─────────────────────────────
/** Dni do odejścia; zdarzenie 1 = odszedł, 0 = obserwacja urwana. */
export const T12 = [2, 3, 3, 5, 6, 7, 8, 10, 11, 12, 14, 14] as const;
export const E12 = [1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0] as const;
export const DAY = 7;
export const HALF = 0.5;
export const LEVEL = 0.95;
export const DAYS12 = 15;

// ───────────────────────────── kohorta ─────────────────────────────
export const COHORT_N = 400;
export const SHAPE = 0.7;
export const SCALE = 12;
export const WINDOW = 30;
export const LATER = 30; // zadanie 4: eksport o tyle dni później
export const LOSS_DAYS = 2;
export const MIN_TIME = 0.01;
export const CHECK_DAYS = [7, 14, 21, 28] as const;
export const STREAM_COHORT = 1;
export const STREAM_BATCH = 2;
export const BOOT_RESAMPLES = 1000;
export const LOSS_VALUES = [0, 0.1, 0.2, 0.3, 0.5];
export const LOSS_TRAP = 0.3;
export const BATCH = 200;
export const BIAS_THRESHOLD = 0.05;
export const DEFAULT_SEED_I1 = 4;

export interface Survival {
  times: number[];
  events: number[];
}

export interface CohortRaw {
  /** prawdziwe dni do odejścia */
  T: number[];
  /** dzień dołączenia (0 … okno) */
  J: number[];
  /** o ile dni wcześniej znikają logi (gdy odejście z utratą logów) */
  U: number[];
  /** liczba jednostajna: odejście z utratą logów, gdy L < odsetek */
  L: number[];
}

export const trueSurvival = (t: number, shape = SHAPE, scale = SCALE): number => weibullDist(shape, scale).sf(t);
export const trueMedian = (shape = SHAPE, scale = SCALE): number => weibullDist(shape, scale).quantile(0.5);

export function drawCohortRaw(rng: Rng, n = COHORT_N, shape = SHAPE, scale = SCALE, window = WINDOW): CohortRaw {
  const w = weibullDist(shape, scale);
  const T: number[] = [];
  const J: number[] = [];
  const U: number[] = [];
  const L: number[] = [];
  for (let i = 0; i < n; i++) T.push(w.sample(rng));
  for (let i = 0; i < n; i++) J.push(rng.float() * window);
  for (let i = 0; i < n; i++) U.push(rng.float() * LOSS_DAYS);
  for (let i = 0; i < n; i++) L.push(rng.float());
  return { T, J, U, L };
}

/** Co widać w eksporcie z dnia `cut`: odejście z utratą logów wygląda na urwanie w dniu max(0,01; odejście − U). */
export function observe(raw: CohortRaw, cut = WINDOW, loss = 0): Survival {
  const lost = raw.L.map((l) => l < loss);
  const dur = raw.T.map((t, i) => (lost[i] ? Math.max(MIN_TIME, t - raw.U[i]) : t));
  const sel = censorAtCutoff(raw.J, dur, cut);
  const times: number[] = [];
  const events: number[] = [];
  for (let i = 0; i < dur.length; i++) {
    if (!sel.kept[i]) continue;
    times.push(sel.observedDurationMin[i]);
    events.push(sel.censored[i] || lost[i] ? 0 : 1);
  }
  return { times, events };
}

// ───────────────────────────── rachunki ─────────────────────────────
export const countCensored = (s: Survival): number => s.events.filter((e) => e === 0).length;
/** Przetrwał dzień t: obserwacja sięga dalej niż t (urwany dokładnie w t też przetrwał t). */
const alive = (s: Survival, i: number, t: number): boolean => s.times[i] > t || (s.times[i] === t && s.events[i] === 0);

/** Arkusz 1: urwany = odszedł → przetrwali / wszyscy. */
export function naiveLost(s: Survival, t = DAY): { alive: number; n: number; value: number } {
  let a = 0;
  for (let i = 0; i < s.times.length; i++) if (alive(s, i, t)) a++;
  return { alive: a, n: s.times.length, value: s.times.length > 0 ? a / s.times.length : 0 };
}

/** Arkusz 2: urwanych przed t wyrzucamy → przetrwali / (przetrwali + odeszli do t). */
export function naiveDropped(s: Survival, t = DAY): { alive: number; kept: number; value: number } {
  let a = 0;
  let k = 0;
  for (let i = 0; i < s.times.length; i++) {
    if (alive(s, i, t)) {
      a++;
      k++;
    } else if (s.events[i] === 1) k++;
  }
  return { alive: a, kept: k, value: k > 0 ? a / k : 0 };
}

export interface KmRow12 extends KaplanMeierRow {
  /** urwani od tego dnia do następnego dnia z odejściem */
  censoredAfter: number;
}

/** Wiersze tabeli rachunku (dni z odejściem) z liczbą urwanych do następnego takiego dnia. */
export function kmTable(s: Survival): KmRow12[] {
  const rows = kaplanMeier(s.times, s.events).rows;
  return rows.map((r, k) => {
    const next = k + 1 < rows.length ? rows[k + 1].time : Infinity;
    let c = 0;
    for (let i = 0; i < s.times.length; i++) if (s.events[i] === 0 && s.times[i] >= r.time && s.times[i] < next) c++;
    return { ...r, censoredAfter: c };
  });
}

export const atRiskAt = (s: Survival, t: number): number => s.times.filter((x) => x >= t).length;

export interface Point {
  time: number;
  survival: number;
  lower: number;
  upper: number;
  standardError: number;
  atRisk: number;
}

export function pointAt(s: Survival, t: number, method: 'log-log' | 'linear' = 'log-log'): Point {
  if (method === 'log-log') return survivalAt(s.times, s.events, [t], LEVEL)[0];
  const km = kaplanMeier(s.times, s.events, { level: LEVEL, ciMethod: 'linear' });
  let row: KaplanMeierRow | undefined;
  for (const r of km.rows) if (r.time <= t) row = r;
  const atRisk = atRiskAt(s, t);
  if (!row) return { time: t, survival: 1, lower: 1, upper: 1, standardError: 0, atRisk };
  return { time: t, survival: row.survival, lower: row.lower, upper: row.upper, standardError: row.standardError, atRisk };
}

export const kmAt = (s: Survival, t: number): number => kaplanMeier(s.times, s.events).survivalAt(t);

/**
 * Składniki z tak, jak je pokazujemy (w punktach procentowych): odsetek z jednym miejscem, błąd z dwoma;
 * z liczone z pokazanych liczb, żeby działanie na ekranie się zgadzało.
 */
export function zParts(survival: number, standardError: number, ref = HALF): { pct: number; diff: number; se: number } {
  const pct = Math.round(survival * 1000) / 10;
  return { pct, diff: Math.round((pct - ref * 100) * 10) / 10, se: Math.round(standardError * 10000) / 100 };
}

/** Karta: z = (odsetek w dniu 7 − połowa) / błąd Greenwooda; dwustronnie z dzwonu. */
export function kmTest(s: Survival, t = DAY, ref = HALF): TestResult {
  const p = pointAt(s, t);
  const { diff, se } = zParts(p.survival, p.standardError, ref);
  const z = se > 0 ? diff / se : 0;
  return makeResult({
    test: 'km-day',
    name: `odsetek przetrwania w dniu ${t} wobec połowy`,
    statistic: z,
    statisticName: 'z',
    pValue: normalTwoSidedP(z),
    estimate: p.survival,
    ci: { lower: p.lower, upper: p.upper, level: LEVEL },
    steps: [
      step('survival', 'odsetek przetrwałych', p.survival),
      step('standardError', 'błąd (Greenwood)', p.standardError),
      step('atRisk', 'narażeni', p.atRisk),
    ],
  });
}

// ───────────────────────────── dane karty ─────────────────────────────
export interface Data {
  raw: CohortRaw;
  cohort: Survival;
}
const dataMemo = new Map<number, Data>();
export function cohortData(seed: number, rng: Rng): Data {
  let d = dataMemo.get(seed);
  if (!d) {
    const raw = drawCohortRaw(rng);
    d = { raw, cohort: observe(raw) };
    dataMemo.set(seed, d);
  }
  return d;
}

/**
 * Bootstrap graczy kohorty → odsetek w dniu t. Gracze posortowani raz; jedno losowanie = krotności
 * (ilu razy wylosowano każdego gracza), potem jeden przebieg Kaplana–Meiera do dnia t.
 */
export function bootstrapper(s: Survival, t = DAY): (rng: Rng) => number {
  const idx = s.times.map((_, i) => i).sort((a, b) => s.times[a] - s.times[b] || s.events[b] - s.events[a]);
  const ts = idx.map((i) => s.times[i]);
  const es = idx.map((i) => s.events[i]);
  const n = ts.length;
  const w = new Int32Array(n);
  return (rng) => {
    w.fill(0);
    for (let k = 0; k < n; k++) w[rng.int(0, n - 1)]++;
    let atRisk = n;
    let surv = 1;
    let k = 0;
    while (k < n && ts[k] <= t) {
      const time = ts[k];
      let d = 0;
      let c = 0;
      while (k < n && ts[k] === time) {
        if (es[k] === 1) d += w[k];
        else c += w[k];
        k++;
      }
      if (d > 0) surv *= 1 - d / atRisk;
      atRisk -= d + c;
    }
    return surv;
  };
}

// ───────────────────────────── 200 kohort (pułapka 1, zadanie 3) ─────────────────────────────
/** Średni odsetek w dniu 7 z `BATCH` kohort dla każdego odsetka utraty logów (wspólne liczby losowe). */
export function lossRates(rng: Rng, losses: readonly number[] = LOSS_VALUES, batch = BATCH): number[] {
  const sums = losses.map(() => 0);
  for (let b = 0; b < batch; b++) {
    const raw = drawCohortRaw(rng);
    losses.forEach((q, k) => {
      sums[k] += kmAt(observe(raw, WINDOW, q), DAY);
    });
  }
  return sums.map((v) => v / batch);
}
const lossMemo = new Map<number, number[]>();
export function lossRatesFor(seed: number, rng: () => Rng): number[] {
  let r = lossMemo.get(seed);
  if (!r) {
    r = lossRates(rng());
    lossMemo.set(seed, r);
  }
  return r;
}

/** Krzywa schodkowa jako punkty (od dnia 0 do `end`), z przyciętym x do `clip`. */
export function stepPoints(rows: ReadonlyArray<{ time: number; survival: number }>, end: number, clip = end): Array<[number, number]> {
  const pts: Array<[number, number]> = [[0, 1]];
  let s = 1;
  for (const r of rows) {
    if (r.time > end) break;
    pts.push([r.time, s], [r.time, r.survival]);
    s = r.survival;
  }
  pts.push([end, s]);
  return pts.map(([x, y]) => (x > clip ? [clip, survAtPts(pts, clip)] : [x, y]));
}
function survAtPts(pts: Array<[number, number]>, x: number): number {
  let y = 1;
  for (const [px, py] of pts) if (px <= x) y = py;
  return y;
}
