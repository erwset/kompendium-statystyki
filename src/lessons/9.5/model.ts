/**
 * Lekcja 9.5 „Diagnostyka” — stałe i czyste obliczenia (bez tekstów).
 *
 * Zestawy danych:
 *   sesje  — 17 sesji Areny: 15 zwykłych (bez związku obiektów z czasem klatki), sesja A (16 setek obiektów, 33 ms:
 *            automatyczny test wydajności) i sesja B (5 setek, 30 ms: doczytywanie zasobów); obiekty w setkach;
 *   anscombe — czwórka Anscombe’a przebrana jak w 1.10 (y + 10 = czas klatki);
 *   lejek  — 40 sesji, rozrzut czasu klatki rośnie z liczbą obiektów, prawdziwe nachylenie 0;
 *   wspol  — 40 sesji z dwiema prawie jednakowymi kolumnami (obiekty i trójkąty, korelacja 0,98).
 * Odchylenie reszt w tej lekcji: przez (liczba sesji − 2), jak w 9.3 (szacowanie całości z próby).
 */
import { mean, pearson } from '../../stats/describe';
import { tQuantile } from '../../stats/dist';
import { coefficientTable, linearRegression, regressionDiagnostics, robustCovariance, varianceInflation } from '../../stats/models';
import type { Rng } from '../../stats/rng';
import { ANSCOMBE_QUARTET } from '../../world';

export const STREAM_FUNNEL = 1, STREAM_COL = 2, STREAM_BOOT = 3, STREAM_SIM = 4, STREAM_TRAP = 5;
export const DEFAULT_SEED_95 = 22;

export const STEP_ORDER = ['anscombe', 'dzwignia', 'wplyw', 'lejek', 'wspolliniowosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── 17 sesji Areny ─────────────────────────────

export interface Data {
  x: number[];
  y: number[];
}

/** 15 zwykłych sesji: obiekty w setkach i czas klatki w ms (przepis 23 ms + szum; bez związku). */
const BASE_X: readonly number[] = [3.0, 3.4, 3.8, 4.0, 4.3, 4.6, 4.9, 5.0, 5.2, 5.5, 5.8, 6.1, 6.4, 6.8, 7.0];
const BASE_Y: readonly number[] = [21.1, 24.5, 23.0, 23.8, 25.8, 22.2, 22.5, 23.3, 20.2, 23.5, 21.5, 24.9, 24.1, 22.7, 21.9];
/** Sesja A (test wydajności: bardzo duża scena) i sesja B (doczytywanie zasobów); numery sesji liczone od 0. */
export const A_AT: readonly [number, number] = [16, 33], B_AT: readonly [number, number] = [5, 30];
export const IDX_A = BASE_X.length, IDX_B = BASE_X.length + 1, N17 = BASE_X.length + 2;
/** Pytanie lekcji: zwykłe sesje mają 300–700 obiektów; A ma 1 600. */
export const TYPICAL_RANGE: readonly [number, number] = [BASE_X[0] * 100, BASE_X[BASE_X.length - 1] * 100];

/** 17 sesji; sesję A można przestawić (suwaki piaskownicy). */
export function sessions17(a: readonly [number, number] = A_AT): Data {
  return { x: [...BASE_X, a[0], B_AT[0]], y: [...BASE_Y, a[1], B_AT[1]] };
}
export const DATA17 = sessions17();

/** Kolejność słupków wpływu: według liczby obiektów (remis — numer sesji). */
export const BAR_ORDER: number[] = DATA17.x.map((_, i) => i).sort((a, b) => DATA17.x[a] - DATA17.x[b] || a - b);

// ───────────────────────────── dopasowanie prostej ─────────────────────────────

export interface Fit {
  /** Numery sesji wziętych do prostej (od 0); tablice poniżej mają ich kolejność. */
  keep: number[];
  n: number;
  intercept: number;
  slope: number;
  se: number;
  p: number;
  r2: number;
  sigma: number;
  meanX: number;
  /** Suma kwadratów odchyleń x od średniej. */
  ssx: number;
  fitted: number[];
  residuals: number[];
  leverage: number[];
  stdRes: number[];
  cook: number[];
}

/** Prosta bez sesji z listy `removed`: nachylenie, błąd i p, dźwignie, reszty, odległości Cooka. */
export function fitOn(d: Data, removed: readonly number[] = []): Fit {
  const gone = new Set(removed);
  const keep = d.x.map((_, i) => i).filter((i) => !gone.has(i));
  const x = keep.map((i) => d.x[i]), y = keep.map((i) => d.y[i]);
  const f = linearRegression([x], y);
  const dg = regressionDiagnostics(f);
  const m = mean(x);
  let ssx = 0;
  for (const v of x) ssx += (v - m) ** 2;
  return {
    keep, n: keep.length, intercept: f.coefficients[0], slope: f.coefficients[1], se: f.table[1].standardError, p: f.table[1].pValue, r2: f.rSquared,
    sigma: f.sigma, meanX: m, ssx, fitted: Array.from(f.fitted), residuals: Array.from(f.residuals), leverage: Array.from(f.leverage),
    stdRes: Array.from(dg.standardizedResiduals), cook: Array.from(dg.cooksDistance),
  };
}

/** Najmniej sesji, które muszą zostać w modelu, żeby prosta i odległości Cooka były określone. */
export const MIN_KEPT = 4;
/**
 * Które z żądanych usunięć można wykonać: zostają co najmniej MIN_KEPT sesje, x-y nie są wszystkie równe,
 * a żadna sesja nie ma dźwigni 1 (wtedy odległość Cooka nie istnieje). Reszta jest ignorowana (piaskownica to opisuje).
 */
export function acceptedRemovals(d: Data, removed: readonly number[]): { used: number[]; ignored: number[] } {
  const used: number[] = [], ignored: number[] = [];
  for (const i of [...removed].sort((a, b) => a - b)) {
    let ok = false;
    try {
      ok = d.x.length - used.length - 1 >= MIN_KEPT && fitOn(d, [...used, i]).leverage.every((h) => h < 0.999);
    } catch {
      ok = false;
    }
    (ok ? used : ignored).push(i);
  }
  return { used, ignored };
}

/** Prosta bez każdej sesji z osobna (animacja i wykres wpływu kroku 3). */
export const LOO: Fit[] = DATA17.x.map((_, i) => fitOn(DATA17, [i]));
export const FULL = fitOn(DATA17);
export const posIn = (f: Fit, session: number): number => f.keep.indexOf(session);

/** dźwignia = 1 / liczba sesji + (x − średnia x)² / suma kwadratów odchyleń x. */
export const leverageOf = (x: number, xs: readonly number[]): number => {
  const m = mean(xs);
  let ssx = 0;
  for (const v of xs) ssx += (v - m) ** 2;
  return 1 / xs.length + (x - m) ** 2 / ssx;
};
/** Części wzoru na dźwignię przy x: 1 / liczba i (x − średnia)² / suma kwadratów. */
export function leverageParts(x: number, xs: readonly number[]): { base: number; far: number; total: number; mean: number; ssx: number } {
  const m = mean(xs);
  let ssx = 0;
  for (const v of xs) ssx += (v - m) ** 2;
  const base = 1 / xs.length, far = (x - m) ** 2 / ssx;
  return { base, far, total: base + far, mean: m, ssx };
}
/** Odległość Cooka z reszty standaryzowanej i dźwigni: r² / 2 × h / (1 − h) (dwa współczynniki: przesunięcie i nachylenie). */
export const cookOf = (stdRes: number, h: number): number => (stdRes * stdRes) / 2 * (h / (1 - h));

/** Usuwanie kolejno sesji z największą resztą (pułapka 1): `fits[k]` to prosta po k usunięciach. */
export function removalPath(d: Data, steps: number): { removed: number[]; fits: Fit[] } {
  const removed: number[] = [];
  const fits = [fitOn(d)];
  for (let k = 0; k < steps; k++) {
    const f = fits[k];
    let best = 0;
    f.residuals.forEach((e, j) => {
      if (Math.abs(e) > Math.abs(f.residuals[best])) best = j; // remis: pierwsza z kolejności (przy tych danych remisów nie ma)
    });
    removed.push(f.keep[best]);
    fits.push(fitOn(d, removed));
  }
  return { removed, fits };
}

// ───────────────────────────── czwórka Anscombe’a ─────────────────────────────

export const ANSCOMBE = ANSCOMBE_QUARTET.map((q) => ({ name: q.name, x: [...q.x], y: q.y.map((v) => round(v + 10, 2)) }));
export interface Line {
  intercept: number;
  slope: number;
  r2: number;
  residuals: number[];
}
export function lineOf(d: Data): Line {
  const f = linearRegression([d.x], d.y);
  return { intercept: f.coefficients[0], slope: f.coefficients[1], r2: f.rSquared, residuals: Array.from(f.residuals) };
}
export const ANSCOMBE_LINES = ANSCOMBE.map(lineOf);
/** Numer punktu, który w zbiorze III (największa reszta) i IV (jedyny daleko w x) „robi” prostą. */
export const ANSCOMBE_PICK = [-1, -1, 2, 7] as const;
export const leverages = (x: readonly number[]): number[] => x.map((v) => leverageOf(v, x));

// ───────────────────────────── lejek ─────────────────────────────

export const FUNNEL_N = 40, FUNNEL_SHARE = 0.8, FUNNEL_NOISE = 0.5, FUNNEL_BASE = 20, FUNNEL_X_REF = 3.5;
export const FUNNEL_LOW: readonly [number, number] = [2, 5], FUNNEL_HIGH: readonly [number, number] = [5, 10];
/**
 * 40 sesji: `share` z 2–5 setkami obiektów, reszta z 5–10; prawdziwe nachylenie 0.
 * Rozrzut czasu klatki = 0,5 ms × setki obiektów przy sile 1, stały (0,5 × 3,5 ms) przy sile 0.
 */
export function drawFunnel(rng: Rng, strength: number, share: number = FUNNEL_SHARE): Data {
  const nLow = Math.round(FUNNEL_N * share);
  const x: number[] = [], y: number[] = [];
  for (let i = 0; i < FUNNEL_N; i++) {
    const [lo, hi] = i < nLow ? FUNNEL_LOW : FUNNEL_HIGH;
    const xi = round(lo + rng.float() * (hi - lo), 1);
    const sd = FUNNEL_NOISE * (strength * xi + (1 - strength) * FUNNEL_X_REF);
    x.push(xi);
    y.push(round(FUNNEL_BASE + rng.normal(0, sd), 1));
  }
  return { x, y };
}

export interface SeTable {
  slope: number;
  seOrdinary: number;
  pOrdinary: number;
  seHc3: number;
  pHc3: number;
  /** Ile razy błąd odporny jest większy od zwykłego. */
  ratio: number;
}
/** Nachylenie, zwykły błąd standardowy i błąd odporny HC3 (z bibliotecznych funkcji). */
export function seTable(d: Data): SeTable {
  const f = linearRegression([d.x], d.y);
  const hc = coefficientTable(f.names, f.coefficients, robustCovariance(f, 'HC3'), f.dfResidual)[1];
  const o = f.table[1];
  return { slope: o.estimate, seOrdinary: o.standardError, pOrdinary: o.pValue, seHc3: hc.standardError, pHc3: hc.pValue, ratio: hc.standardError / o.standardError };
}

/** To samo wprost wzorami (szybko, do symulacji): nachylenie i dwa błędy standardowe. */
export function slopeErrors(x: readonly number[], y: readonly number[]): { slope: number; seOrdinary: number; seHc3: number } {
  const n = x.length, mx = mean(x), my = mean(y);
  let ssx = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    ssx += (x[i] - mx) ** 2;
    sxy += (x[i] - mx) * (y[i] - my);
  }
  const slope = sxy / ssx, a = my - slope * mx;
  let rss = 0, meat = 0;
  for (let i = 0; i < n; i++) {
    const e = y[i] - a - slope * x[i], h = 1 / n + (x[i] - mx) ** 2 / ssx;
    rss += e * e;
    meat += (x[i] - mx) ** 2 * (e / (1 - h)) ** 2;
  }
  return { slope, seOrdinary: Math.sqrt(rss / (n - 2) / ssx), seHc3: Math.sqrt(meat) / ssx };
}

/** Ile razy (z `runs` losowań) nachylenie wyszło „istotne” przy p < 0,05, choć prawdziwe nachylenie to 0. */
export function falseAlarms(rng: Rng, runs: number, strength: number, share: number = FUNNEL_SHARE): { ordinary: number; hc3: number } {
  const crit = tQuantile(0.975, FUNNEL_N - 2);
  let ordinary = 0, hc3 = 0;
  for (let r = 0; r < runs; r++) {
    const d = drawFunnel(rng, strength, share), e = slopeErrors(d.x, d.y);
    if (Math.abs(e.slope / e.seOrdinary) > crit) ordinary++;
    if (Math.abs(e.slope / e.seHc3) > crit) hc3++;
  }
  return { ordinary, hc3 };
}
/** Wynik 10 000 symulacji policzonych poza aplikacją (Python): odsetki fałszywych alarmów. */
export const FUNNEL_OFFLINE = {
  runs: 10000,
  unequal: { ordinary: 0.21, hc3: 0.08 },
  equal: { ordinary: 0.09, hc3: 0.06 },
} as const;

// ───────────────────────────── współliniowość ─────────────────────────────

export const COL_N = 40, COL_R = 0.98, COL_B = 0.5, COL_NOISE = 1, COL_BASE = 15, COL_MEAN = 5, COL_SD = 1.5, BOOT_RUNS = 20;
export interface CollData {
  x1: number[];
  x2: number[];
  y: number[];
}
const standardize = (v: number[]): number[] => {
  const m = mean(v);
  let s = 0;
  for (const a of v) s += (a - m) ** 2;
  const sd = Math.sqrt(s / (v.length - 1));
  return v.map((a) => (a - m) / sd);
};
/**
 * 40 sesji: obiekty (setki) i trójkąty (dziesiątki tysięcy) o DOKŁADNEJ korelacji `r` w próbie;
 * czas klatki = 15 + 0,5 × obiekty + 0,5 × trójkąty + szum 1 ms.
 */
export function drawCollinear(rng: Rng, r: number, n: number = COL_N): CollData {
  const z1 = Array.from({ length: n }, () => rng.normal()), z2 = Array.from({ length: n }, () => rng.normal());
  const u1 = standardize(z1);
  const m2 = mean(z2);
  const dot = u1.reduce((s, v, i) => s + v * (z2[i] - m2), 0) / (n - 1);
  const u2 = standardize(z2.map((v, i) => v - m2 - dot * u1[i]));
  const x1 = u1.map((v) => COL_MEAN + COL_SD * v);
  const x2 = u2.map((v, i) => COL_MEAN + COL_SD * (r * u1[i] + Math.sqrt(1 - r * r) * v));
  const y = x1.map((v, i) => COL_BASE + COL_B * v + COL_B * x2[i] + rng.normal(0, COL_NOISE));
  return { x1, x2, y };
}
export interface CollFit {
  b1: number;
  b2: number;
  se1: number;
  se2: number;
  p1: number;
  p2: number;
  r2: number;
  corr: number;
  vif: number;
  /** Błąd standardowy współczynnika przy obiektach, gdyby kolumny były niezależne: błąd / √czynnik. */
  se1Independent: number;
}
export interface Boot {
  b1: number;
  b2: number;
}
export function collFit(c: CollData): CollFit {
  const f = linearRegression([c.x1, c.x2], c.y);
  const vif = varianceInflation([c.x1, c.x2])[0];
  const t = f.table;
  return { b1: t[1].estimate, b2: t[2].estimate, se1: t[1].standardError, se2: t[2].standardError, p1: t[1].pValue, p2: t[2].pValue, r2: f.rSquared, corr: pearson(c.x1, c.x2), vif, se1Independent: t[1].standardError / Math.sqrt(vif) };
}
/** Bootstrap par: `runs` razy losujemy ze zwracaniem 40 sesji i liczymy oba współczynniki. */
export function bootstrapCoefficients(c: CollData, rng: Rng, runs: number = BOOT_RUNS): Boot[] {
  const n = c.y.length, out: Boot[] = [];
  while (out.length < runs) {
    const idx = Array.from({ length: n }, () => rng.int(0, n - 1));
    try {
      const f = linearRegression([idx.map((i) => c.x1[i]), idx.map((i) => c.x2[i])], idx.map((i) => c.y[i]));
      out.push({ b1: f.coefficients[1], b2: f.coefficients[2] });
    } catch {
      // próbka zdegenerowana (prawie niemożliwa przy 40 sesjach) — losujemy jeszcze raz
    }
  }
  return out;
}
export const rangeOf = (v: readonly number[]): [number, number] => [Math.min(...v), Math.max(...v)];

// ───────────────────────────── Arena z awatarami (pułapka 2) ─────────────────────────────

/** Arena z lekcji 9.2: awatary co 3 od 5 do 62 i czas klatki (ms); prawda 10 + 0,004 × awatary² (tylko w symulacji). */
export const ARENA: Data = {
  x: Array.from({ length: 20 }, (_, i) => 5 + 3 * i),
  y: [9.4, 10.3, 11.2, 11.3, 11.0, 11.7, 12.3, 13.3, 13.7, 13.5, 14.4, 15.4, 16.4, 17.7, 17.9, 20.0, 21.5, 22.8, 23.7, 26.4],
};
export const ARENA_LINE = fitOn(ARENA);
export const ARENA_SE = seTable(ARENA);

// ───────────────────────────── pamięć podręczna (części niezależne od t) ─────────────────────────────

const fitMemo = new WeakMap<Data, Fit>(), seMemo = new WeakMap<Data, SeTable>(), collMemo = new WeakMap<CollData, CollFit>();
export function fitCached(d: Data): Fit {
  let f = fitMemo.get(d);
  if (!f) fitMemo.set(d, (f = fitOn(d)));
  return f;
}
export function seCached(d: Data): SeTable {
  let f = seMemo.get(d);
  if (!f) seMemo.set(d, (f = seTable(d)));
  return f;
}
export function collFitCached(c: CollData): CollFit {
  let f = collMemo.get(c);
  if (!f) collMemo.set(c, (f = collFit(c)));
  return f;
}
