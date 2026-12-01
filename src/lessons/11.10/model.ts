/**
 * Lekcja 11.10 — stałe i czyste obliczenia (bez tekstów).
 * Szereg stały: czas ładowania Tarasu, 70 dni (dzień 0 = poniedziałek), nowa kompresja od dnia 42
 * (numpy, ziarno 106: 6,0 + 0,03 × dzień − 0,6 od dnia 42 + szum z pamięcią, bez rytmu tygodnia).
 * Wynik porównania w oknie: różnica średnich albo skok między prostymi (`rdFit`; w testach porównany z `discontinuityInTime`).
 * Piaskownica i symulacje: szeregi z `generateSeries` plus lokalne dodatki (zakrzywienie, przebudowa pamięci, restart).
 */
import type { Env } from '../../engine/types';
import { mean, sd, variance } from '../../stats/describe';
import { tQuantile } from '../../stats/dist';
import { WEEKLY_PATTERN, generateSeries } from '../../world';

type Rng = ReturnType<Env['rng']>;
export const DAYS = 70, T0 = 42, LEVEL = 0.95, WEEK = 7;
export const EFFECT = -0.6, TREND = 0.03, NOISE_SD = 0.15, PHI = 0.5, BASE = 6.0;
export const W_MIN = 3, W_MAX = 28, W_DEFAULT = 14, W_REPORT = 28, W_QUICK = 3;
export const W_GRID: readonly number[] = [3, 5, 7, 10, 14, 18, 21, 25, 28];
export const W_FIVE: readonly number[] = [28, 21, 14, 7, 3];
export const W_SIM: readonly number[] = [3, 7, 14, 28];
/** Od tej szerokości stosujemy poprawkę z autokorelacji reszt (z 6 reszt przy oknie 3 dni nie da się jej oszacować). */
export const ADJ_FROM_W = 7;
/** Od tej szerokości skok z prostych jest w panelu „stabilny” (okna od tej szerokości do największej). */
export const W_STABLE = 7;
/** Liczba współczynników modelu z dwiema prostymi: wartość i nachylenie po każdej stronie progu. */
export const COEFS = 4;
export const SIM_RUNS = 100;
export const CACHE_FX: readonly number[] = [0.4, 0.2];   // przebudowa pamięci podręcznej: dni 42 i 43
export const RESTART_FX = -0.3;                           // restart serwera: od dnia 42 do końca
export const RHYTHM_AMP = 0.25;                           // weekend +0,2 s, dni robocze −0,1 s
export const rnd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;
export const rFactor = (r: number): number => (r > 0 ? Math.sqrt((1 + r) / (1 - r)) : 1);

export const Y: readonly number[] = [
  6.13, 6.14, 6.18, 6.13, 6.26, 6.02, 6.26, 6.21, 6.22, 6.12, 6.01, 6.13, 6.35, 6.42,
  6.55, 6.48, 6.52, 6.51, 6.40, 6.49, 6.50, 6.68, 6.66, 6.68, 6.78, 6.90, 6.84, 6.82,
  6.86, 7.01, 6.85, 6.76, 7.25, 7.11, 7.09, 6.82, 6.90, 7.00, 7.01, 7.05, 7.11, 7.22,
  6.77, 6.58, 6.50, 6.71, 6.78, 6.69, 6.60, 6.64, 6.78, 6.95, 7.09, 7.15, 6.96, 7.24,
  7.26, 7.18, 7.15, 7.29, 7.20, 7.19, 7.25, 7.46, 7.22, 7.42, 7.14, 7.17, 7.34, 7.54,
];

/** Szereg z lekcji 11.2 (czas klatki Areny, 56 dni, build 1.6 od dnia 35): kopia stałej tablicy; pułapka 2. */
export const ARENA: readonly number[] = [
  20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7,
  20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
  19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2,
  18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0,
];
export const ARENA_T0 = 35, ARENA_TRUTH = -1.2, ARENA_TREND = -0.02;   // trend szeregu Areny z lekcji 11.2 [ms na dzień]
/** Szereg bez rytmu tygodnia: od wartości odejmujemy znany wzór tygodnia (lekcja 10.1; suma wzoru = 0). */
export const derhythm = (y: readonly number[]): number[] => y.map((v, t) => v - WEEKLY_PATTERN[t % WEEK]);

// ── wynik porównania w oknie: różnica średnich ──
export interface MeanFit { w: number; pre: number; post: number; diff: number; se: number; df: number; tq: number; lo: number; hi: number }
const slice = (y: ArrayLike<number>, a: number, b: number): number[] => Array.from({ length: b - a }, (_, i) => y[a + i]);
/** Różnica średnich okien po − przed (w dni po każdej stronie progu t0) z przedziałem Welcha. */
export function meanFit(y: ArrayLike<number>, w: number, t0: number = T0): MeanFit {
  const a = slice(y, t0 - w, t0), b = slice(y, t0, t0 + w);
  const va = variance(a, 1) / w, vb = variance(b, 1) / w, se = Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / ((va * va) / (w - 1) + (vb * vb) / (w - 1));
  const tq = tQuantile(0.5 + LEVEL / 2, df), diff = mean(b) - mean(a);
  return { w, pre: mean(a), post: mean(b), diff, se, df, tq, lo: diff - tq * se, hi: diff + tq * se };
}

// ── wynik porównania w oknie: dwie proste i skok w dniu progu ──
export interface Line { at: number; slope: number }   // wartość w dniu progu [s], nachylenie [s na dzień]
export interface RdFit {
  w: number; jump: number; seRaw: number; r: number; df: number; tq: number; factor: number; se: number; lo: number; hi: number;
  corrected: boolean; pre: Line; post: Line;
}
interface Side { line: Line; n: number; ubar: number; suu: number; resid: number[]; rss: number }
function side(y: ArrayLike<number>, from: number, to: number, t0: number): Side {
  const n = to - from;
  let su = 0, sy = 0;
  for (let t = from; t < to; t++) { su += t - t0; sy += y[t]; }
  const ubar = su / n, ybar = sy / n;
  let suu = 0, suy = 0;
  for (let t = from; t < to; t++) { suu += (t - t0 - ubar) ** 2; suy += (t - t0 - ubar) * (y[t] - ybar); }
  const slope = suy / suu, at = ybar - slope * ubar;
  const resid = Array.from({ length: n }, (_, i) => y[from + i] - (at + slope * (from + i - t0)));
  return { line: { at, slope }, n, ubar, suu, resid, rss: resid.reduce((a, e) => a + e * e, 0) };
}
/** Osobna prosta po każdej stronie progu t0 (dni t0 − w … t0 − 1 i t0 … t0 + w − 1); skok = prosta „po” − prosta „przed” w dniu t0. */
export function rdFit(y: ArrayLike<number>, w: number, t0: number = T0): RdFit {
  const A = side(y, t0 - w, t0, t0), B = side(y, t0, t0 + w, t0);
  const df = 2 * w - COEFS, s2 = (A.rss + B.rss) / df;
  const seRaw = Math.sqrt(s2 * (1 / A.n + A.ubar ** 2 / A.suu + 1 / B.n + B.ubar ** 2 / B.suu));
  const e = [...A.resid, ...B.resid];
  let num = 0, den = 0;
  for (let i = 0; i < e.length; i++) { den += e[i] * e[i]; if (i > 0) num += e[i] * e[i - 1]; }
  const r = den > 0 ? num / den : 0, corrected = w >= ADJ_FROM_W && r > 0, factor = corrected ? rFactor(r) : 1;
  const jump = B.line.at - A.line.at, tq = tQuantile(0.5 + LEVEL / 2, df), se = seRaw * factor;
  return { w, jump, seRaw, r, df, tq, factor, se, lo: jump - tq * se, hi: jump + tq * se, corrected, pre: A.line, post: B.line };
}

// ── zdarzenia dokładane do szeregu ──
export interface Events { cache: boolean; restart: boolean }
export function addEvents(y: readonly number[], ev: Events, t0: number = T0): number[] {
  return y.map((v, t) => {
    let x = v;
    if (ev.cache && t >= t0 && t - t0 < CACHE_FX.length) x += CACHE_FX[t - t0];
    if (ev.restart && t >= t0) x += RESTART_FX;
    return x;
  });
}
/** Wpływ samego zjawiska na skok z prostych (rachunek bez szumu): zera plus dodatek. */
export const eventJump = (ev: Events, w: number): number => rdFit(addEvents(new Array<number>(DAYS).fill(0), ev), w).jump;
export const EV_NONE: Events = { cache: false, restart: false };

// ── liczby pokazywane w krokach: zaokrąglone raz, działania liczone z pokazanych liczb ──
export interface Shown {
  w: number; pre: number; post: number; diff: number;
  pre42: number; post42: number; jump: number; slopePre: number; slopePost: number;
  se: number; r: number; fact: number; sea: number; tm: number; lo: number; hi: number; corrected: boolean;
}
export function shown(y: ArrayLike<number>, w: number, t0: number = T0): Shown {
  const m = meanFit(y, w, t0), f = rdFit(y, w, t0);
  const pre = rnd(m.pre, 3), post = rnd(m.post, 3), pre42 = rnd(f.pre.at, 3), post42 = rnd(f.post.at, 3);
  const se = rnd(f.seRaw, 3), r = rnd(f.r, 2), fact = f.corrected ? rnd(rFactor(r), 3) : 1, sea = f.corrected ? rnd(se * fact, 3) : se, tm = rnd(f.tq, 3);
  const jump = rnd(post42 - pre42, 2);
  return {
    w, pre, post, diff: rnd(post - pre, 2), pre42, post42, jump, slopePre: rnd(f.pre.slope, 3), slopePost: rnd(f.post.slope, 3),
    se, r, fact, sea, tm, lo: rnd(jump - tm * sea, 2), hi: rnd(jump + tm * sea, 2), corrected: f.corrected,
  };
}

/** Pokazane liczby dla szeregu stałego (pamięć podręczna na szerokość okna). */
const SHOWN_Y = new Map<number, Shown>();
export const S = (w: number): Shown => { let s = SHOWN_Y.get(w); if (!s) { s = shown(Y, w); SHOWN_Y.set(w, s); } return s; };
export const CACHE_ONLY: Events = { cache: true, restart: false }, RESTART_ONLY: Events = { cache: false, restart: true };
/** Dodatki do skoku od zdarzeń (przebudowa pamięci, restart), zaokrąglone raz. */
export const evFx = (ev: Events, w: number): [number, number] => [ev.cache ? rnd(eventJump(CACHE_ONLY, w), 2) : 0, ev.restart ? rnd(eventJump(RESTART_ONLY, w), 2) : 0];
/** Skok z okna w przy zdarzeniach, z pokazanych liczb (skok bez zdarzeń + dodatki), żeby tekst, tabela i wzór się zgadzały. */
export const jumpWith = (ev: Events, w: number): number => { const [c, r] = evFx(ev, w); return rnd(S(w).jump + c + r, 2); };

// ── panel „wynik od szerokości okna” ──
export interface PanelData { w: number[]; mean: MeanFit[]; line: RdFit[]; truth: number; domain: [number, number] }
export function panelData(y: ArrayLike<number>, truth: number, t0: number = T0): PanelData {
  const mean_ = W_GRID.map((w) => meanFit(y, w, t0)), line = W_GRID.map((w) => rdFit(y, w, t0));
  const vals = [truth, 0, ...mean_.flatMap((m) => [m.lo, m.hi]), ...line.flatMap((l) => [l.lo, l.hi])].map((v) => Math.max(-6, Math.min(4, v)));
  return { w: [...W_GRID], mean: mean_, line, truth, domain: [Math.floor((Math.min(...vals) - 0.1) * 2) / 2, Math.ceil((Math.max(...vals) + 0.1) * 2) / 2] };
}

// ── generator (piaskownica, symulacje, zadanie 2) ──
export const STREAM_SANDBOX = 1, STREAM_SIM = 2, STREAM_TASK = 3;
export interface WorldCfg extends Events { effect: number; trend: number; curv: number; sd: number; phi: number; rhythm: boolean }
export const DEFAULT_WORLD: WorldCfg = { effect: EFFECT, trend: TREND, curv: 0, sd: NOISE_SD, phi: PHI, rhythm: false, cache: false, restart: false };
/** Tempo trendu w okolicy progu: nachylenie w środku okresu między okien (dzień t0 − 0,5), przy zakrzywieniu c × t² / 2. */
export const tempoOf = (cfg: Pick<WorldCfg, 'trend' | 'curv'>): number => cfg.trend + cfg.curv * (T0 - 0.5);
export function drawWorld(cfg: WorldCfg, rng: Rng): number[] {
  const s = generateSeries({
    points: DAYS, level: BASE, trendPerDay: cfg.trend, weeklyAmplitude: cfg.rhythm ? RHYTHM_AMP : 0,
    noiseSd: cfg.sd, noiseAutocorrelation: cfg.phi, stepAt: T0, stepSize: cfg.effect,
  }, rng);
  return addEvents(Array.from(s.value, (v, t) => v + (cfg.curv * t * t) / 2), cfg);
}
/** Wyniki obu metod dla szerokości `W_SIM` na jednym szeregu (bez przedziałów). */
export interface SimRow { w: number; diff: number[]; line: number[] }
export function simChunk(cfg: WorldCfg, rng: Rng, runs: number, acc: SimRow[] = W_SIM.map((w) => ({ w, diff: [], line: [] }))): SimRow[] {
  const out = acc.map((r) => ({ w: r.w, diff: [...r.diff], line: [...r.line] }));
  for (let i = 0; i < runs; i++) {
    const y = drawWorld(cfg, rng);
    for (const row of out) {
      const a = mean(y.slice(T0 - row.w, T0)), b = mean(y.slice(T0, T0 + row.w));
      row.diff.push(b - a);
      row.line.push(rdFit(y, row.w).jump);
    }
  }
  return out;
}
export const simStats = (xs: readonly number[]): { mean: number; sd: number } => ({ mean: mean(xs), sd: sd(xs, 0) });

// ── predykcja kroku 2 ──
export const FIT_AT = (w: number): MeanFit => meanFit(Y, w);
export const TRUTH_14 = FIT_AT(14).diff;
export function windowVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - TRUTH_14), nameless = [EFFECT, FIT_AT(W_REPORT).diff];   // „okno nie ma znaczenia”: −0,6 albo +0,23
  if (d <= 0.1) return 'trafione';
  if (nameless.some((m) => Math.abs(g - m) < d)) return 'daleko';
  return d <= 0.25 ? 'blisko' : 'daleko';
}

// ── zadanie 2: restart serwera, metoda „proste”, okno 7 dni ──
export const TASK2_W = 7, TASK2_CFG: WorldCfg = { ...DEFAULT_WORLD, restart: true };
export const TASK2_TRUTH = EFFECT + RESTART_FX;
export function task2Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - TASK2_TRUTH);
  if (Math.abs(g - EFFECT) < d) return 'daleko';            // „wąskie okno oddziela efekt”
  if (d <= 0.15) return 'trafione';
  return d <= 0.3 ? 'blisko' : 'daleko';
}

/** Ziarno domyślne (przebieg domyślny): zadanie 2 daje skok −0,95 (rachunek: −0,90), piaskownica przy oknie 14 dni skok −0,60 i różnicę średnich −0,18. */
export const DEFAULT_SEED_X = 35;
