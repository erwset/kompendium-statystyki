/**
 * Lekcja 9.10 — model (bez tekstów). Generator lokalny: 400 sesji Galerii, obiekty w kadrze (setki) równomiernie 2–10,
 * czas klatki = 10 + 1,0 × obiekty + szum o odchyleniu 0,5 × obiekty (lejek). Zależy od ziarna (strumień STREAM_DATA).
 * Te same dane w krokach, pułapkach i zadaniach; piaskownica ma własny generator z tymi samymi regułami.
 */
import { mean, percentile, sortedCopy } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { quantileRegression, simpleRegression } from '../../stats/models';
import type { Rng } from '../../stats/rng';

export const N = 400;
export const X_MIN = 2, X_MAX = 10, X_MEAN = (X_MIN + X_MAX) / 2;
export const A0 = 10, B0 = 1, FUNNEL = 0.5;
export const BUDGET = 25, TAU = 0.95, TAU_LOW = 0.05, TAU_MID = 0.5;
export const MIN_MS = 1;
/** Poziom, od którego rysujemy koszyki i pytamy „ile przy 900 obiektach”. */
export const X_ASK = 9, X_LOW = 3;
export const BINS = [2, 4, 6, 8, 10] as const;
export const DEFAULT_SEED_910 = 570;
export const STREAM_DATA = 1, STREAM_TASK = 2, STREAM_SAND = 3, STREAM_BOT = 4;
/** Ile sesji to „5% najwolniejszych” (pułapka 2). */
export const TAIL_N = Math.round(N * (1 - TAU));
/** Odstęp od linii liczony jako „nad”, gdy większy niż tyle (sesje dokładnie na linii nie liczą się jako nad). */
export const EPS = 1e-9;
/** Sesja bota (piaskownica): 60 ms przy 800 obiektach, dopisana do 30 sesji. */
export const BOT = { x: 8, y: 60 }, BOT_BASE_N = 30;
/**
 * Zakresy z 300 losowań po 400 sesji (5–95%, policzone poza aplikacją, numpy + scipy.optimize.linprog, dwa niezależne przeliczenia:
 * nachylenie p95 1,58–2,01 i 1,61–2,04; granica budżetu 780–887 i 772–885 obiektów; nachylenie przez 20 najwolniejszych −0,24–1,33 i −0,19–1,36).
 * Granica budżetu liczona z każdej pary (przesunięcie, nachylenie) osobno, bo oba współczynniki są ujemnie związane. Test porównuje z generatorem lekcji.
 */
export const SLOPE_RANGE_OFFLINE = { runs: 300, lo: 1.61, hi: 2.04, objLo: 770, objHi: 885, tailLo: -0.2, tailHi: 1.4 };

export const STEP_ORDER = ['srednia', 'koszyki', 'strata', 'prosta', 'wachlarz', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface Sessions { x: number[]; y: number[] }
export interface Noise { grow: boolean; funnel: number }
export const NOISE0: Noise = { grow: true, funnel: FUNNEL };
export interface LineFit { a: number; b: number }
export interface QFit extends LineFit { tau: number; loss: number; above: number }

/** Odchylenie szumu przy x setkach obiektów: rośnie z obiektami (lejek) albo stałe (siła × średnia z obiektów). */
export const noiseSd = (x: number, noise: Noise): number => (noise.grow ? noise.funnel * x : noise.funnel * X_MEAN);

/** Losuje n sesji: x równomiernie, czas klatki = 10 + x + szum; czas obcięty od dołu do 1 ms (tylko przy skrajnym lejku). */
export function drawSessions(r: Rng, n: number, noise: Noise = NOISE0): Sessions {
  const x: number[] = [], y: number[] = [];
  for (let i = 0; i < n; i++) {
    const xi = X_MIN + (X_MAX - X_MIN) * r.float();
    x.push(xi);
    y.push(Math.max(MIN_MS, A0 + B0 * xi + r.normal(0, noiseSd(xi, noise))));
  }
  return { x, y };
}

/** Prawdziwa prosta kwantyla rzędu tau (bez losowania). Przy szumie stałym zmienia się przesunięcie, nie nachylenie. */
export function trueLine(tau: number, noise: Noise = NOISE0): LineFit {
  const z = normalQuantile(tau);
  return noise.grow ? { a: A0, b: B0 + z * noise.funnel } : { a: A0 + z * noise.funnel * X_MEAN, b: B0 };
}
export const TRUTH_P95 = trueLine(TAU), TRUTH_MED = trueLine(TAU_MID), TRUTH_P5 = trueLine(TAU_LOW);
export const lineAt = (l: LineFit, x: number): number => l.a + l.b * x;
/** Obiekty (setki), przy których prosta osiąga budżet; NaN, gdy nachylenie 0. */
export const objectsAt = (l: LineFit, budget: number = BUDGET): number => (l.b > 0 ? (budget - l.a) / l.b : NaN);
export const TRUTH_OBJECTS = objectsAt(TRUTH_P95);

// ───────────── dopasowania ─────────────

export function meanFit(s: Sessions): LineFit & { residualSd: number } {
  const f = simpleRegression(s.x, s.y);
  return { a: f.intercept, b: f.slope, residualSd: f.residualSd };
}

export interface Gaps { above: number; below: number; sumAbove: number; sumBelow: number }
/** Odstępy sesji od linii: ile leży nad nią, ile nie nad nią (pod albo na niej) i suma odstępów po obu stronach. */
export function gaps(s: Sessions, a: number, b: number): Gaps {
  let above = 0, sumAbove = 0, sumBelow = 0;
  for (let i = 0; i < s.x.length; i++) {
    const e = s.y[i] - (a + b * s.x[i]);
    if (e > EPS) { above++; sumAbove += e; } else if (e < 0) sumBelow -= e;
  }
  return { above, below: s.x.length - above, sumAbove, sumBelow };
}
/** Strata kwantylowa: tau × suma odstępów nad linią + (1 − tau) × suma odstępów pod linią. */
export const lossOf = (g: Gaps, tau: number): number => tau * g.sumAbove + (1 - tau) * g.sumBelow;

export function fitQuantile(s: Sessions, tau: number): QFit {
  const f = quantileRegression([s.x], s.y, tau);
  const g = gaps(s, f.coefficients[0], f.coefficients[1]);
  return { a: f.coefficients[0], b: f.coefficients[1], tau, loss: f.loss, above: g.above };
}

export interface Fits { mean: LineFit & { residualSd: number }; p95: QFit; med: QFit; p5: QFit }
export const fitAll = (s: Sessions): Fits => ({ mean: meanFit(s), p95: fitQuantile(s, TAU), med: fitQuantile(s, TAU_MID), p5: fitQuantile(s, TAU_LOW) });

/** Poziomy (stała linia) o najmniejszej stracie dla tau: odcinek między k-tą a (k + 1)-szą sesją w kolejności rosnącej, k = n × tau. */
export function flatBottom(ys: readonly number[], tau: number): { k: number; lo: number; hi: number; level: number } {
  const sorted = sortedCopy(ys), k = Math.round(ys.length * tau);
  return { k, lo: sorted[k - 1], hi: sorted[k], level: percentile(ys, tau * 100) };
}

// ───────────── koszyki ─────────────

export interface BinStat { lo: number; hi: number; n: number; mean: number; p95: number }
export const binOf = (x: number): number => Math.min(BINS.length - 2, Math.max(0, Math.floor((x - BINS[0]) / (BINS[1] - BINS[0]))));
export function binStats(s: Sessions): BinStat[] {
  return Array.from({ length: BINS.length - 1 }, (_, k) => {
    const ys = s.y.filter((_, i) => binOf(s.x[i]) === k);
    return { lo: BINS[k], hi: BINS[k + 1], n: ys.length, mean: mean(ys), p95: percentile(ys, TAU * 100) };
  });
}
/** Ile sesji z koszyka k leży nad linią (a, b). */
export function aboveInBins(s: Sessions, a: number, b: number): number[] {
  const out = new Array<number>(BINS.length - 1).fill(0);
  s.y.forEach((y, i) => { if (y - (a + b * s.x[i]) > EPS) out[binOf(s.x[i])]++; });
  return out;
}
/** Miejsce percentyla w koszyku: 1 + (liczba sesji − 1) × p / 100. */
export const placeOf = (n: number, p: number): number => 1 + ((n - 1) * p) / 100;

/** „Średnia plus parę ms” — nazwana pomyłka kroku 2. */
export const MISTAKE_ADD = 2.5;
export function guessVerdict(g: number, p95: number, meanMs: number, calc: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.min(Math.abs(g - p95), Math.abs(g - calc));
  if (d <= 1) return 'trafione';
  if (Math.abs(g - (meanMs + MISTAKE_ADD)) < d) return 'daleko'; // nazwana pomyłka nigdy nie jest „blisko”
  return d <= 2.5 ? 'blisko' : 'daleko';
}

/** Pas z pułapki 1: prosta średniej + 1,645 × odchylenie reszt. */
export const BAND_Z = normalQuantile(TAU);
export function bandLine(f: LineFit & { residualSd: number }): LineFit & { add: number } {
  const add = BAND_Z * f.residualSd;
  return { a: f.a + add, b: f.b, add };
}

/** Prosta średniej przez TAIL_N najwolniejszych sesji (pułapka 2). */
export function tailIndices(s: Sessions, k: number = TAIL_N): number[] {
  return s.y.map((_, i) => i).sort((p, q) => s.y[q] - s.y[p] || p - q).slice(0, k);
}
export function tailFit(s: Sessions, k: number = TAIL_N): LineFit & { idx: number[] } {
  const idx = tailIndices(s, k), f = simpleRegression(idx.map((i) => s.x[i]), idx.map((i) => s.y[i]));
  return { a: f.intercept, b: f.slope, idx };
}

/** Piaskownica: sesje według ustawień; bot — 30 sesji + jedna z 60 ms przy 800 obiektach. */
export function sandboxSessions(r: Rng, n: number, noise: Noise, bot: boolean): { s: Sessions; base: Sessions } {
  const base = drawSessions(r, bot ? BOT_BASE_N : n, noise);
  return { base, s: bot ? { x: [...base.x, BOT.x], y: [...base.y, BOT.y] } : base };
}
