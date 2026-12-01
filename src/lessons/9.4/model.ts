/**
 * Lekcja 9.4 — dane i rachunki (bez tekstów).
 * Generator lokalny: wynik testu sprzętu (tys. pkt) ~ dzwon 6 ± 1,5; obiekty w kadrze (setki) = 5 + związek × (wynik − 6) + szum;
 * czas klatki = 20 + wpływ obiektów × (obiekty − 5) + wpływ sprzętu × (wynik − 6) + szum 1,2 ms.
 * Odmiany do pułapek: ukryte ustawienia jakości q (obiekty + 0,5 × q, klatka + 1,0 × q) i pośrednik — trójkąty
 * (= 40 × obiekty + szum, tys.; klatka zależy od obiektów tylko przez trójkąty). Każda sesja zużywa zawsze
 * tyle samo losowań, więc przełączniki nie zmieniają pozostałych kolumn.
 */
import type { Env } from '../../engine/types';
import { mean, pearson, sd } from '../../stats/describe';
import { addedVariable, dummyCode, linearRegression, simpleRegression } from '../../stats/models';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, zoneFrameMs } from '../../world';

export const N = 300, UNIT = 100;
export const STREAM_DATA = 1, STREAM_Z1 = 4;
export const DEFAULT_SEED_94 = 872;
export const W_MEAN = 6, W_SD = 1.5, OBJ_MID = 5, FRAME_MID = 20, FRAME_NOISE = 1.2;
export const GEN = { rel: 1.0, bObj: 1.0, bHw: -2.5, noiseObj: 0.8 };
/** Przesunięcie płaszczyzny generatora: 20 − wpływ obiektów × 5 − wpływ sprzętu × 6. */
export const genIntercept = (g: Pick<Gen, 'bObj' | 'bHw'>): number => FRAME_MID - g.bObj * OBJ_MID - g.bHw * W_MEAN;
export const Q_TO_OBJ = 0.5, Q_TO_FRAME = 1.0, TRI_PER = 40, TRI_SD = 20;
export const BAND: readonly [number, number] = [5.5, 6.5];
/** Przykład z kroku 5: 700 obiektów i wynik 8 tys. pkt. */
export const EX_OBJ = 7, EX_W = 8;

export const STEP_ORDER = ['prosta', 'glebia', 'przekroj', 'plaszczyzna', 'czytanie', 'znak', 'oczysc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface Gen { n: number; rel: number; bObj: number; bHw: number; noiseObj: number; quality?: boolean; mediator?: boolean }
export interface Data { w: number[]; obj: number[]; frame: number[]; tri: number[]; clipped: number }

const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

export function drawData(rng: Rng, g: Gen): Data {
  const w: number[] = [], obj: number[] = [], frame: number[] = [], tri: number[] = [];
  let clipped = 0;
  for (let i = 0; i < g.n; i++) {
    const wi = rng.normal(W_MEAN, W_SD), u = rng.normal(0, g.noiseObj), q = rng.normal(), t = rng.normal(0, TRI_SD), e = rng.normal(0, FRAME_NOISE);
    let o = OBJ_MID + g.rel * (wi - W_MEAN) + u + (g.quality ? Q_TO_OBJ * q : 0);
    if (o < 0) { o = 0; clipped++; }
    const tr = Math.max(0, TRI_PER * o + t);
    const load = g.mediator ? tr / TRI_PER : o;
    let f = FRAME_MID + g.bObj * (load - OBJ_MID) + g.bHw * (wi - W_MEAN) + (g.quality ? Q_TO_FRAME * q : 0) + e;
    if (f < 1) { f = 1; clipped++; }
    w.push(round(wi, 2)); obj.push(round(o, 2)); frame.push(round(f, 1)); tri.push(round(tr, 1));
  }
  return { w, obj, frame, tri, clipped };
}

export const drawMain = (env: Env, g: Partial<Gen> = {}): Data => drawData(env.rng(STREAM_DATA), { n: N, ...GEN, ...g });

// ───────────── dopasowania (pamięć podręczna po tablicy danych) ─────────────

export interface Line { intercept: number; slope: number; r2: number }
export interface Fits {
  simple: Line & { sxy: number; sxx: number };
  plane: { a: number; bo: number; bw: number; r2: number };
  /** Nachylenie prostej „wynik sprzętu od obiektów” (tys. pkt na 100 obiektów). */
  delta: number;
  corr: number;
  objOnW: Line; frameOnW: Line;
  av: { rx: Float64Array; ry: Float64Array; slope: number };
  sdObj: number; sdW: number;
}

const line = (x: readonly number[], y: readonly number[]): Line => {
  const f = simpleRegression(x, y);
  return { intercept: f.intercept, slope: f.slope, r2: f.rSquared };
};

const cache = new WeakMap<object, Fits>();
export function fitsOf(d: Data): Fits {
  const hit = cache.get(d.frame);
  if (hit) return hit;
  const s = simpleRegression(d.obj, d.frame);
  const p = linearRegression([d.obj, d.w], d.frame);
  const av = addedVariable([d.obj, d.w], d.frame, 0);
  const out: Fits = {
    simple: { intercept: s.intercept, slope: s.slope, r2: s.rSquared, sxy: s.sxy, sxx: s.sxx },
    plane: { a: p.coefficients[0], bo: p.coefficients[1], bw: p.coefficients[2], r2: p.rSquared },
    delta: line(d.obj, d.w).slope, corr: pearson(d.obj, d.w),
    objOnW: line(d.w, d.obj), frameOnW: line(d.w, d.frame),
    av: { rx: av.xResidual, ry: av.yResidual, slope: av.slope },
    sdObj: sd(d.obj, 0), sdW: sd(d.w, 0),
  };
  cache.set(d.frame, out);
  return out;
}

/** Indeksy sesji w paśmie wyniku sprzętu [lo, hi]. */
export const inBand = (d: Data, lo: number, hi: number): number[] => d.w.flatMap((v, i) => (v >= lo && v <= hi ? [i] : []));

/** Prosta w paśmie; null, gdy w paśmie są mniej niż 3 sesje albo jednakowe obiekty. */
export function bandLine(d: Data, lo: number, hi: number): (Line & { n: number }) | null {
  const idx = inBand(d, lo, hi);
  if (idx.length < 3) return null;
  const x = idx.map((i) => d.obj[i]), y = idx.map((i) => d.frame[i]);
  if (Math.max(...x) === Math.min(...x)) return null;
  return { ...line(x, y), n: idx.length };
}

/** Płaszczyzna z trzema kolumnami (pułapka 1: obiekty, wynik, trójkąty) — współczynnik obiektów. */
export function planeWithTri(d: Data): { bo: number; bw: number; bt: number } {
  const c = linearRegression([d.obj, d.w, d.tri], d.frame).coefficients;
  return { bo: c[1], bw: c[2], bt: c[3] };
}

// ───────────── prawda generatora ─────────────

const varObj = (g: Pick<Gen, 'rel' | 'noiseObj'>): number => g.rel ** 2 * W_SD ** 2 + g.noiseObj ** 2;
export const truthCorr = (g: Pick<Gen, 'rel' | 'noiseObj'>): number => (g.rel * W_SD) / Math.sqrt(varObj(g));
export const truthDelta = (g: Pick<Gen, 'rel' | 'noiseObj'>): number => (g.rel * W_SD ** 2) / varObj(g);
export const truthSimple = (g: Omit<Gen, 'n'>): number => g.bObj + g.bHw * truthDelta(g);
function truthVarFrame(g: Omit<Gen, 'n'>): number {
  return (g.bObj * g.rel + g.bHw) ** 2 * W_SD ** 2 + g.bObj ** 2 * g.noiseObj ** 2 + FRAME_NOISE ** 2;
}
export const truthR2Plane = (g: Omit<Gen, 'n'>): number => 1 - FRAME_NOISE ** 2 / truthVarFrame(g);
export function truthR2Simple(g: Omit<Gen, 'n'>): number {
  const cov = (g.bObj * g.rel + g.bHw) * g.rel * W_SD ** 2 + g.bObj * g.noiseObj ** 2;
  return cov ** 2 / (truthVarFrame(g) * varObj(g));
}
/** Pułapka 2: współczynnik obiektów w płaszczyźnie bez q = 1,0 + 1,0 × 0,5 / (0,5² + 0,8²). */
export const truthQualityCoef = (): number => GEN.bObj + (Q_TO_FRAME * Q_TO_OBJ) / (Q_TO_OBJ ** 2 + GEN.noiseObj ** 2);

// ───────────── zadanie 1: trzy klasy sprzętu ─────────────

export const Z1_OBJ = [3, 5, 7] as const, Z1_OBJ_SD = 0.8, Z1_B = 1.0;
/** Stałe klas: średni czas klatki klasy w Arenie − 1,0 × średnie obiekty klasy (22 / 15 / 9 ms). */
export const Z1_CONST = [0, 1, 2].map((h) => round(zoneFrameMs('arena', h as 0 | 1 | 2) - Z1_B * Z1_OBJ[h], 2));
export interface ClassData { hw: number[]; obj: number[]; frame: number[] }

export function drawClasses(rng: Rng, n: number = N): ClassData {
  const hw: number[] = [], obj: number[] = [], frame: number[] = [];
  const [s0, s1] = HARDWARE_SHARES;
  for (let i = 0; i < n; i++) {
    const u = rng.float(), h = u < s0 ? 0 : u < s0 + s1 ? 1 : 2;
    const o = Math.max(0, Z1_OBJ[h] + rng.normal(0, Z1_OBJ_SD));
    hw.push(h); obj.push(round(o, 2)); frame.push(round(Z1_CONST[h] + Z1_B * o + rng.normal(0, FRAME_NOISE), 1));
  }
  return { hw, obj, frame };
}

const classCache = new WeakMap<object, { simple: Line; withClass: number; within: Array<{ intercept: number; slope: number }> }>();
export function classFits(c: ClassData): { simple: Line; withClass: number; within: Array<{ intercept: number; slope: number }> } {
  const hit = classCache.get(c.frame);
  if (hit) return hit;
  const dummies = dummyCode(c.hw).columns;
  const withClass = linearRegression([c.obj, ...dummies], c.frame).coefficients[1];
  const within = [0, 1, 2].map((h) => {
    const idx = c.hw.flatMap((v, i) => (v === h ? [i] : []));
    const x = idx.map((i) => c.obj[i]), y = idx.map((i) => c.frame[i]);
    return { intercept: mean(y) - withClass * mean(x), slope: withClass };
  });
  const out = { simple: line(c.obj, c.frame), withClass, within };
  classCache.set(c.frame, out);
  return out;
}
export const drawZ1 = (env: Env): ClassData => drawClasses(env.rng(STREAM_Z1));
