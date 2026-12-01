/**
 * Lekcja 3.10 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: błędy serwera Areny przychodzą ze stałym tempem (jak w 3.5), niezależnie od siebie. Przerwa między
 * kolejnymi błędami ma wtedy rozkład wykładniczy o średniej 60 s / tempo. Losujemy przez odwracanie dystrybuanty:
 *   przerwa = −ln(1 − u) × średnia   (u z generatora; exponentialDist(tempo).quantile(u)),
 * więc przy zmianie tempa suwakiem te same u dają przerwy przeskalowane, a obraz zmienia się płynnie.
 * Pierwszy błąd stoi w chwili 0, kolejne w sumach narastających przerw. Doba przy tempie 2 / min = 2 880 przerw.
 * Pułapka 2: czasy ładowania z rozkładu gamma (kształt 3, skala 0,8 s — z 3.11), gammaDist ze src/stats/dist.ts.
 * src/world nie ma generatora zdarzeń na osi czasu (jest tylko w przestrzeni) — stąd pula u tutaj.
 */
import type { Env } from '../../engine/types';
import { median as medianOf, sdPopulation } from '../../stats/describe';
import { exponentialDist, gammaDist } from '../../stats/dist';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Tempo błędów (na minutę) i sekundy w minucie. */
export const RATE0 = 2;
export const SEC = 60;
/** Średnia przerwa przy tempie z pytania (s). */
export const MEAN0 = SEC / RATE0;
/** Doba w minutach i liczba przerw w dobie przy tempie z pytania. */
export const DAY_MIN = 1440;
export const DAY_GAPS = DAY_MIN * RATE0;
/** Oś czasu u góry: 10 minut. */
export const TL_MIN = 10;
/** Histogram: koszyki co 10 s od 0 do 180 s. */
export const BIN_W = 10;
export const HIST_MAX = 180;
export const NB = HIST_MAX / BIN_W;
/** „Minuta ciszy” z pytania i próg alarmu „2 minuty ciszy” (s). */
export const WAIT = 60;
export const ALARM = 120;
/** Mnożnik mediany: ln 2 do trzech miejsc (tak pokazujemy na ekranie). */
export const LN2_SHOWN = 0.693;
/** Krok 5: okno „najbliższych sekund”. */
export const NEXT = 10;
/** Krzywa odsetka „dłużej niż t”: punkty co 5 s, obcięta, gdy zostaje mniej niż 10 przerw. */
export const SURV_STEP = 5;
export const SURV_MIN_LEFT = 10;
/** Oś logarytmiczna krzywej: od 0,1% do 100%. */
export const LOG_MIN = 0.001;
export const RATE_SLIDER = { min: 0.2, max: 10, step: 0.1 };

/** Pułapka 2: ładowanie sceny — gamma (kształt 3, skala 0,8 s), czekanie 3 s, „najbliższa sekunda”. */
export const LOAD = { shape: 3, scale: 0.8, wait: 3, next: 1, bw: 0.5, nb: 16 };
/** Piaskownica. */
export const SB = { wait: { min: 0, max: 300, step: 5 }, thr: { min: 10, max: 600, step: 10 }, pool: DAY_MIN * RATE_SLIDER.max };
/** Pułapka 1: suwak progu. */
export const TRAP_THR = { min: 30, max: 600, step: 10 };

/** Zadanie 1: teleporty co 12 s, okno 6 s. */
export const Z1 = { mean: 12, t: 6 };
/** Zadanie 2: awaria raz na 50 h; 1 000 przerw; „trafione” 58–68%. */
export const Z2 = { mean: 50, n: 1000, lo: 58, hi: 68, bw: 12.5, nb: 20 };
/** Zadanie 3: 800 przerw w Warsztacie ze średniej 8 s; warunek ±0,3 s; suwak 2–20 s. */
export const Z3 = { mean: 8, n: 800, tol: 0.3, slider: { min: 2, max: 20, step: 0.1 }, start: 4, bw: 2, nb: 20 };
/** Zadanie 5: błędy co 30 s, cisza 3 minuty. */
export const Z5 = { silenceMin: 3 };

/**
 * Ziarno domyślne, dobrane skryptem (tests/lessons/3.10.test.ts: „przebieg domyślny”): w pierwszych 10 minutach
 * 17–23 przerwy, a najwyższy słupek tych przerw to 0–10 s; w dobie 46–60 przerw dłuższych niż 120 s (wzór 52,7),
 * średnia 29–31 s, średnie dalsze czekanie po 60 s 28,5–31,5 s.
 */
export const DEFAULT_SEED = 3;

/** Strumienie generatora. */
export const STREAM_MAIN = 0;
export const STREAM_SB = 300;
export const STREAM_TRAP = 200;
export const STREAM_LOAD = 210;
export const STREAM_Z2 = 400;
export const STREAM_Z3 = 500;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'doba', 'rozrzut', 'pamiec', 'dlaczego', 'alarm', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

/** n liczb z generatora (potomek strumienia). */
export function drawUniforms(env: Env, n: number, stream: number): Float64Array {
  const r = env.rng(stream).fork();
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = r.float();
  return out;
}

const gapCache = new WeakMap<Float64Array, Map<number, Float64Array>>();
/** Przerwy (s) z puli u przy średniej `mean` (s): odwracanie dystrybuanty wykładniczej. Zapamiętane. */
export function gapsOf(u: Float64Array, mean: number, n: number = u.length): Float64Array {
  let m = gapCache.get(u);
  if (!m) gapCache.set(u, (m = new Map()));
  const key = mean * 1e6 + n;
  const hit = m.get(key);
  if (hit) return hit;
  const d = exponentialDist(1 / mean);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = d.quantile(u[i]);
  if (m.size > 300) m.clear();
  m.set(key, out);
  return out;
}

/** Czasy ładowania (s) z rozkładu gamma — pułapka 2. */
export function drawLoads(env: Env, n: number): Float64Array {
  return gammaDist(LOAD.shape, LOAD.scale).sampleMany(env.rng(STREAM_LOAD).fork(), n);
}

/** Średnia przerwa (s) przy tempie (na minutę). */
export const meanOf = (rate: number): number => SEC / rate;

// ───────────────────────────── oś czasu ─────────────────────────────

/** Chwile błędów (s) od 0 do `limit` s: pierwszy w 0, kolejne po przerwach. Liczba pełnych przerw = chwile − 1. */
export function errorTimes(g: ArrayLike<number>, limit: number): number[] {
  const out = [0];
  let t = 0;
  for (let i = 0; i < g.length; i++) {
    t += g[i];
    if (t > limit) break;
    out.push(t);
  }
  return out;
}

// ───────────────────────────── z danych ─────────────────────────────

export interface Summary {
  n: number;
  sum: number;
  mean: number;
  median: number;
  sd: number;
}

const sumCache = new WeakMap<ArrayLike<number>, Summary>();
export function summary(g: ArrayLike<number>): Summary {
  const hit = sumCache.get(g);
  if (hit) return hit;
  let sum = 0;
  for (let i = 0; i < g.length; i++) sum += g[i];
  const n = g.length;
  const s = { n, sum, mean: n ? sum / n : 0, median: n ? medianOf(g) : 0, sd: n ? sdPopulation(g) : 0 };
  sumCache.set(g, s);
  return s;
}

export function countAbove(g: ArrayLike<number>, x: number): number {
  let c = 0;
  for (let i = 0; i < g.length; i++) if (g[i] > x) c++;
  return c;
}

/** Przerwy dłuższe niż `wait`: ile ich jest, suma nadwyżek ponad `wait`, ile skończyło się w (wait, wait + next]. */
export function residual(g: ArrayLike<number>, wait: number, next = NEXT): { n: number; excess: number; within: number } {
  let n = 0;
  let excess = 0;
  let within = 0;
  for (let i = 0; i < g.length; i++) {
    if (g[i] <= wait) continue;
    n++;
    excess += g[i] - wait;
    if (g[i] <= wait + next) within++;
  }
  return { n, excess, within };
}

/** Liczby w koszykach [lo + i·bw, lo + (i+1)·bw); wartości poza zakresem pomijane. */
export function binCounts(g: ArrayLike<number>, bw: number, nb: number, shift = 0): number[] {
  const out = new Array(nb).fill(0);
  for (let i = 0; i < g.length; i++) {
    const v = g[i] - shift;
    if (v < 0) continue;
    const k = Math.floor(v / bw);
    if (k < nb) out[k]++;
  }
  return out;
}

/** Odsetek przerw dłuższych niż t w punktach co `step` (od 0), dopóki zostaje co najmniej `minLeft` przerw. */
export function survivalPoints(g: ArrayLike<number>, tMax: number, step = SURV_STEP, minLeft = SURV_MIN_LEFT): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let t = 0; t <= tMax + 1e-9; t += step) {
    const c = countAbove(g, t);
    if (c < minLeft) break;
    out.push([t, c / g.length]);
  }
  return out;
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

/** Szansa czekania dłużej niż t przy średniej m. */
export const sfExp = (t: number, m: number): number => Math.exp(-t / m);
export const pdfExp = (t: number, m: number): number => Math.exp(-t / m) / m;
/** Zaokrąglenie „połówka w górę” odporne na zapis binarny. */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
}

/** Ładowanie (gamma): szansa końca w (w, w + next] pod warunkiem, że trwa dłużej niż w; średnio zostaje. */
const LOAD_DIST = gammaDist(LOAD.shape, LOAD.scale);
export const loadDist = LOAD_DIST;
export function loadEndChance(w: number, next = LOAD.next): number {
  return (LOAD_DIST.cdf(w + next) - LOAD_DIST.cdf(w)) / LOAD_DIST.sf(w);
}
/** Średnio zostaje po czekaniu w: całka z sf od w do ∞ / sf(w) (prosta suma Simpsona, do 40 s). */
export function loadMeanLeft(w: number): number {
  const top = 40;
  const n = 4000;
  const h = (top - w) / n;
  let s = LOAD_DIST.sf(w) + LOAD_DIST.sf(top);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * LOAD_DIST.sf(w + i * h);
  return (s * h) / 3 / LOAD_DIST.sf(w);
}

/** Liczby z rachunków na ekranie (zaokrąglone tak, jak je pokazujemy). */
export const P60 = round(sfExp(WAIT, MEAN0), 3);
export const P10 = round(sfExp(BIN_W, MEAN0), 3);
export const P120 = round(sfExp(ALARM, MEAN0), 4);
export const ALARMS = round(DAY_GAPS * P120, 1);
export const MEDIAN0 = round(MEAN0 * LN2_SHOWN, 1);
export const NEXT_P = round(1 - sfExp(NEXT, MEAN0), 3);

export const Z1_ANSWER = 1 - sfExp(Z1.t, Z1.mean);
export const Z1_HALF = Z1.t / Z1.mean;
export const Z1_LONGER = sfExp(Z1.t, Z1.mean);
export const Z2_TRUTH = 100 * (1 - Math.exp(-1));
export const Z5_SILENCE = round(DAY_GAPS * sfExp(Z5.silenceMin * SEC, MEAN0), 1);
/** Zadanie 5: odsetek przerw dłuższych niż średnia (e^(−1)). */
export const Z5_OVER_MEAN = sfExp(MEAN0, MEAN0);

/** Zadanie 3: warunek na siatce suwaka (co 0,1 s) — porównanie na liczbach całkowitych. */
export function z3Fits(slider: number, dataMean: number): boolean {
  return Math.abs(Math.round(slider * 10) - 10 * dataMean) <= Z3.tol * 10 + 1e-9;
}
