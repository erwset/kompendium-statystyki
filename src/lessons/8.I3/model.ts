/**
 * Lekcja 8.I3 „Model Coxa” — stałe i czyste obliczenia (bez tekstów).
 * Kohorta 300 graczy z dwóch premier (165 z buildu 1.5, 135 z 1.6). Czas do odejścia: ryzyko skumulowane Weibulla
 * (dni / 12)^0,7 odwracane przy wykładniczej(1), ryzyko × mnożnik za słaby sprzęt i × mnożnik za build 1.6;
 * dołączenia jednostajne w oknie 30 dni, eksport na końcu okna (czas obserwacji = okno × liczba jednostajna).
 * Słabych graczy jest w każdym buildzie dokładnie tyle, ile mówi udział (zaokrąglony do całości); który — losuje ziarno.
 * Model Coxa liczy coxRegression z src/stats; „pokazane” liczby (`shownRow`) liczone są z zaokrąglonych współczynników,
 * żeby składniki wzoru dawały pokazany wynik.
 */
import { normalSf, openUniform } from '../../stats/dist';
import { invertMatrix } from '../../stats/htest-core';
import { Rng, streamSeed } from '../../stats/rng';
import { kaplanMeier, logRankTest } from '../../stats/survival';

export const BUILD_A = 'v1.5';
export const BUILD_B = 'v1.6';
export const N_ALL = 300;
export const N_A = 165;
export const N_B = N_ALL - N_A;
export const SHARE_A = 0.11;
export const SHARE_B = 0.45;
export const HR_WEAK = 2;
export const HR_BUILD = 0.7;
export const SHAPE = 0.7;
export const SCALE = 12;
export const WINDOW = 30;
export const DAY = 7;
export const DAY2 = 14;
export const ALPHA = 0.05;
export const Z95 = 1.96;
export const DEFAULT_SEED_I3 = 249;

export const STREAM_COHORT = 1;
export const STREAM_TRAP = 2;
export const STREAM_AVG = 3;
// pułapka 2: wpływ samouczka tylko w pierwszym tygodniu
export const FADE_DAY = 7;
export const FADE_EARLY = 0.5;
export const FADE_LATE = 1;
export const AVG_COHORTS = 200;
/** Wynik fadeAverage() policzony offline (test lekcji sprawdza zgodność) — żeby nie liczyć 200 kohort przy każdym starcie. */
export const FADE_AVG_OFFLINE = 0.6413;
// pułapka 1 i krok 4: przykład z okrągłymi liczbami i dni na suwaku
export const EXAMPLE_SURVIVAL = 0.5;
export const EXAMPLE_HR = 2;
export const TRAP_DAYS = [1, 3, 7, 14, 30, 60, 90];
export const TRAP_LONG_DAY = 60;
export const TASK_SURVIVAL = 0.6;
export const TASK_HR = 2;

export interface Setup {
  n: number;
  hrWeak: number;
  hrBuild: number;
  shareA: number;
  shareB: number;
  fade: boolean;
}
export const DEFAULT_SETUP: Setup = { n: N_ALL, hrWeak: HR_WEAK, hrBuild: HR_BUILD, shareA: SHARE_A, shareB: SHARE_B, fade: false };

export interface Cohort {
  /** 1 — gracz z buildu 1.6. */
  build16: number[];
  /** 1 — słaby sprzęt. */
  weak: number[];
  times: number[];
  events: number[];
}

const H0 = (t: number): number => (t / SCALE) ** SHAPE;
const H0inv = (h: number): number => SCALE * h ** (1 / SHAPE);

/** Czas do odejścia z ryzyka skumulowanego e ~ wykładnicza(1). */
export function timeFrom(e: number, weak: boolean, build16: boolean, s: Setup): number {
  const h = e / (weak ? s.hrWeak : 1);
  if (!build16) return H0inv(h);
  if (!s.fade) return H0inv(h / s.hrBuild);
  const h7 = H0(FADE_DAY);
  const early = s.hrBuild * h7;
  return h <= early ? H0inv(h / s.hrBuild) : H0inv(h7 + (h - early));
}
/** Prawdziwy odsetek przetrwania w dniu t przy mnożniku ryzyka `mult` (bez losowania). */
export const trueSurvival = (t: number, mult: number): number => Math.exp(-mult * H0(t));

/** Surowe losowanie grupy: ryzyko skumulowane, ułamek okna obserwacji i klucz wyboru słabych. */
export interface GroupRaw {
  e: number[];
  u: number[];
  k: number[];
}
export function drawGroup(rng: Rng, n: number): GroupRaw {
  const e: number[] = [];
  const u: number[] = [];
  const k: number[] = [];
  for (let i = 0; i < n; i++) e.push(-Math.log(openUniform(rng)));
  for (let i = 0; i < n; i++) u.push(rng.float());
  for (let i = 0; i < n; i++) k.push(rng.float());
  return { e, u, k };
}
export interface Raw {
  a: GroupRaw;
  b: GroupRaw;
}
export function drawRaw(rng: Rng, s: Setup = DEFAULT_SETUP): Raw {
  const nA = groupSizes(s.n)[0];
  return { a: drawGroup(rng, nA), b: drawGroup(rng, s.n - nA) };
}
export const groupSizes = (n: number): [number, number] => {
  const a = Math.round((n * N_A) / N_ALL);
  return [a, n - a];
};

/** Kohorta z surowych losowań: słabi to `liczba` graczy o najmniejszych kluczach. */
export function observe(raw: Raw, s: Setup = DEFAULT_SETUP): Cohort {
  const c: Cohort = { build16: [], weak: [], times: [], events: [] };
  ([[raw.a, 0, s.shareA], [raw.b, 1, s.shareB]] as const).forEach(([g, b, share]) => {
    const count = Math.round(share * g.e.length);
    const order = g.k.map((_, i) => i).sort((i, j) => g.k[i] - g.k[j]);
    const weak = new Set(order.slice(0, count));
    for (let i = 0; i < g.e.length; i++) {
      const t = timeFrom(g.e[i], weak.has(i), b === 1, s);
      const limit = WINDOW * g.u[i];
      c.build16.push(b);
      c.weak.push(weak.has(i) ? 1 : 0);
      c.times.push(Math.min(t, limit));
      c.events.push(t <= limit ? 1 : 0);
    }
  });
  return c;
}
const cohortMemo = new Map<number, Cohort>();
/** Kohorta kroków (ustawienia domyślne) dla ziarna — pamięć podręczna na ziarno. */
export function cohortData(seed: number, rng: Rng): Cohort {
  let c = cohortMemo.get(seed);
  if (!c) {
    c = observe(drawRaw(rng));
    cohortMemo.set(seed, c);
  }
  return c;
}

// ───────────────────────────── podzbiory i krzywe ─────────────────────────────
export interface Survival {
  times: number[];
  events: number[];
}
export function subset(c: Cohort, pick: (build16: number, weak: number) => boolean): Survival {
  const s: Survival = { times: [], events: [] };
  c.times.forEach((t, i) => {
    if (pick(c.build16[i], c.weak[i])) {
      s.times.push(t);
      s.events.push(c.events[i]);
    }
  });
  return s;
}
export const countOf = (c: Cohort, pick: (build16: number, weak: number) => boolean): number => subset(c, pick).times.length;
export const countEvents = (s: Survival): number => s.events.reduce((a, b) => a + b, 0);
/** Odsetek przetrwania z krzywej Kaplana–Meiera (pusta grupa: NaN). */
export const kmAt = (s: Survival, t: number): number => (s.times.length === 0 ? NaN : kaplanMeier(s.times, s.events).survivalAt(t));
export function stepPoints(s: Survival, end: number): Array<[number, number]> {
  const rows = kaplanMeier(s.times, s.events).rows;
  const pts: Array<[number, number]> = [[0, 1]];
  let v = 1;
  for (const r of rows) {
    if (r.time > end) break;
    pts.push([r.time, v], [r.time, r.survival]);
    v = r.survival;
  }
  pts.push([end, v]);
  return pts;
}
/** Log-rank między buildami (bez sprzętu): z i p dwustronne. */
export function buildLogRank(c: Cohort): { z: number; p: number } {
  const a = subset(c, (b) => b === 0);
  const b = subset(c, (bb) => bb === 1);
  const r = logRankTest(a.times, a.events, b.times, b.events);
  return { z: r.statistic, p: r.pValue };
}

// ───────────────────────────── model Coxa ─────────────────────────────
export interface Fit {
  coef: number[];
  se: number[];
  p: number[];
}
/**
 * Model Coxa dla cech 0/1 (remisy: Breslow; ten sam rachunek co coxRegression z src/stats, ale w jednym przebiegu po
 * czasach malejących — O(n) na krok zamiast O(n²), bo piaskownica liczy do 2 000 graczy). Zgodność sprawdza test lekcji.
 */
export function coxFit(times: readonly number[], events: readonly number[], X: ReadonlyArray<readonly number[]>): Fit {
  const n = times.length;
  const p = X[0].length;
  const order = times.map((_, i) => i).sort((i, j) => times[j] - times[i]);
  const zeros = (): number[] => new Array<number>(p).fill(0);
  const evaluate = (beta: number[]) => {
    let ll = 0;
    const grad = zeros();
    const info = Array.from({ length: p }, zeros);
    let s0 = 0;
    const s1 = zeros();
    const s2 = Array.from({ length: p }, zeros);
    for (let k = 0; k < n; ) {
      const t = times[order[k]];
      let d = 0;
      let sumEta = 0;
      const sumX = zeros();
      for (; k < n && times[order[k]] === t; k++) {
        const x = X[order[k]];
        let eta = 0;
        for (let a = 0; a < p; a++) eta += x[a] * beta[a];
        const w = Math.exp(eta);
        s0 += w;
        for (let a = 0; a < p; a++) {
          s1[a] += w * x[a];
          for (let b = 0; b < p; b++) s2[a][b] += w * x[a] * x[b];
        }
        if (events[order[k]] === 1) {
          d++;
          sumEta += eta;
          for (let a = 0; a < p; a++) sumX[a] += x[a];
        }
      }
      if (d === 0) continue;
      ll += sumEta - d * Math.log(s0);
      for (let a = 0; a < p; a++) {
        grad[a] += sumX[a] - (d * s1[a]) / s0;
        for (let b = 0; b < p; b++) info[a][b] += d * (s2[a][b] / s0 - (s1[a] * s1[b]) / (s0 * s0));
      }
    }
    return { ll, grad, info };
  };
  let beta = zeros();
  let cur = evaluate(beta);
  for (let it = 0; it < 50; it++) {
    const inv = invertMatrix(cur.info);
    if (!inv) break;
    let stepVec = inv.map((row) => row.reduce((acc, v, j) => acc + v * cur.grad[j], 0));
    let next = beta.map((b, j) => b + stepVec[j]);
    let cand = evaluate(next);
    for (let h = 0; h < 30 && cand.ll < cur.ll - 1e-12; h++) {
      stepVec = stepVec.map((v) => v / 2);
      next = beta.map((b, j) => b + stepVec[j]);
      cand = evaluate(next);
    }
    beta = next;
    cur = cand;
    if (Math.max(...stepVec.map(Math.abs)) < 1e-10) break;
  }
  const inv = invertMatrix(cur.info);
  const se = beta.map((_, j) => (inv ? Math.sqrt(inv[j][j]) : NaN));
  const bad = !inv || beta.some((b) => !Number.isFinite(b) || Math.abs(b) > 20) || se.some((x) => !Number.isFinite(x));
  if (bad) return { coef: beta.map(() => NaN), se: beta.map(() => NaN), p: beta.map(() => NaN) };
  return { coef: beta, se, p: beta.map((b, j) => Math.min(1, 2 * normalSf(Math.abs(b / se[j])))) };
}
/** Model z cechami [słaby sprzęt, build 1.6] albo tylko [build 1.6]. Brak zmienności cechy albo rozdzielenie → NaN. */
export function fitModel(c: Cohort, withHardware: boolean): Fit {
  return coxFit(c.times, c.events, c.times.map((_, i) => (withHardware ? [c.weak[i], c.build16[i]] : [c.build16[i]])));
}
export const hasBothHardware = (c: Cohort): boolean => c.weak.some((w) => w === 1) && c.weak.some((w) => w === 0);

const r3 = (x: number): number => Math.round(x * 1000) / 1000;
/** Wiersz tabeli z liczb pokazanych: współczynnik i błąd do 3 miejsc, iloraz = e^(współczynnik), granice = e^(współczynnik ∓ 1,96 × błąd). */
export interface ShownRow {
  coef: number;
  se: number;
  hr: number;
  lowArg: number;
  highArg: number;
  lower: number;
  upper: number;
  p: number;
}
export function shownRow(f: Fit, j: number): ShownRow {
  const coef = r3(f.coef[j]);
  const se = r3(f.se[j]);
  const lowArg = r3(coef - Z95 * se);
  const highArg = r3(coef + Z95 * se);
  return { coef, se, hr: Math.exp(coef), lowArg, highArg, lower: Math.exp(lowArg), upper: Math.exp(highArg), p: f.p[j] };
}
/** Przeliczenie ilorazu na odsetki z pokazanych liczb (odsetek odniesienia do 2 miejsc, iloraz do 2 miejsc). */
export function powerOf(survival: number, hr: number): { s: number; hr: number; value: number } {
  const s = Math.round(survival * 100) / 100;
  const h = Math.round(hr * 100) / 100;
  return { s, hr: h, value: Math.round(s ** h * 100) / 100 };
}

// ───────────────────────────── pułapka 1: ilorazy a odsetki ─────────────────────────────
/** Odsetki odeszłych w dniu t przy prawdziwych krzywych: mocny sprzęt (ryzyko ×1) i słaby (ryzyko × hr). */
export function leftShares(t: number, hr: number): { strong: number; weak: number; ratio: number } {
  const s = trueSurvival(t, 1);
  const strong = 1 - s;
  const weak = 1 - s ** hr;
  return { strong, weak, ratio: weak / strong };
}

// ───────────────────────────── pułapka 2: wpływ zanika ─────────────────────────────
export const FADE_SETUP: Setup = { ...DEFAULT_SETUP, hrBuild: FADE_EARLY, fade: true };
const avgMemo: { value: number | null } = { value: null };
/** Średni iloraz buildu z modelu [sprzęt, build] z AVG_COHORTS kohort po 300 graczy, gdy wpływ zanika (ziarna 1…AVG_COHORTS). */
export function fadeAverage(): number {
  if (avgMemo.value === null) {
    let sum = 0;
    for (let k = 1; k <= AVG_COHORTS; k++) {
      const f = fitModel(observe(drawRaw(new Rng(streamSeed(k, STREAM_AVG), STREAM_AVG), FADE_SETUP), FADE_SETUP), true);
      sum += Math.exp(f.coef[1]);
    }
    avgMemo.value = sum / AVG_COHORTS;
  }
  return avgMemo.value;
}

// ───────────────────────────── liczby stałe (ziarno domyślne) dla zadań i pułapek ─────────────────────────────
/** Kohorta ziarna domyślnego — ta sama, którą pokazują kroki (env.rng(s) = new Rng(ziarno, s)). */
export const defaultCohort = (): Cohort => cohortData(DEFAULT_SEED_I3, new Rng(DEFAULT_SEED_I3, STREAM_COHORT));
export interface DefaultTable {
  weak: ShownRow;
  build: ShownRow;
  one: ShownRow;
  /** p log-rank między buildami. */
  lrP: number;
}
const tableMemo: { value: DefaultTable | null } = { value: null };
export function defaultTable(): DefaultTable {
  if (tableMemo.value === null) {
    const c = defaultCohort();
    const both = fitModel(c, true);
    tableMemo.value = { weak: shownRow(both, 0), build: shownRow(both, 1), one: shownRow(fitModel(c, false), 0), lrP: buildLogRank(c).p };
  }
  return tableMemo.value;
}
