/**
 * Lekcja 11.5 — model: trzy lokalne światy diagramów przyczynowych (bez tekstów).
 * Świat 1 (zmienna zakłócająca): sprzęt → cienie, sprzęt → klatka, cienie → klatka.
 * Świat 2 (pośrednik): build → pamięć GPU → klatka (+ opcjonalna droga bezpośrednia w piaskownicy).
 * Świat 3 (zderzak): ładowanie → zgłoszenie ← klatka; ładowanie i klatka niezależne.
 * Światy 1 i 2: szum kwantylowy (jak 1.14) — średnie komórek dokładne przy każdym ziarnie, ziarno tasuje rozrzut.
 * Świat 3: zwykłe losowanie (związek wśród zgłoszonych powstaje z kształtu chmury).
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { mean, pearson } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { linearRegression } from '../../stats/models';
import { normalCdf } from '../../stats/prob';
import { HARDWARE_SHARES, zoneFrameMs } from '../../world';

export const DEFAULT_SEED_X = 113;   // przebieg domyślny: korelacja zgłoszonych ok. −0,63, efekt bezpośredni i filtr „i” blisko 0
export const STREAM_W1 = 1, STREAM_W2 = 2, STREAM_W3 = 3;
export const r2 = (x: number): number => Math.round(x * 100 + Math.sign(x) * 1e-9) / 100;

// ───────────── świat 1: zmienna zakłócająca ─────────────
export const N1 = 1200, SD1 = 2, SHADOW_EFFECT = 2, SHARE_GAP = 60;   // punkty procentowe: mocny − słaby
export const HW_SHARES: readonly number[] = HARDWARE_SHARES;
export const HW_BASE: readonly number[] = [0, 1, 2].map((h) => zoneFrameMs('arena', h as 0 | 1 | 2));
/** Udział wysokich cieni w klasie: słaby 50 − połowa różnicy, średni 50, mocny 50 + połowa różnicy (%). */
export const highShares = (gapPts: number): number[] => [0.5 - gapPts / 200, 0.5, 0.5 + gapPts / 200];
export interface Cfg1 { n: number; effect: number; gap: number }
export const CFG1: Cfg1 = { n: N1, effect: SHADOW_EFFECT, gap: SHARE_GAP };
export interface World1 { hw: number[]; high: number[]; ms: number[]; jit: number[] }

/** Wartości średnia + odchylenie × kwantyl dzwonu z pozycji (i − 0,5)/n, potasowane. */
function quantNoise(m: number, mu: number, sdv: number, rng: Rng): number[] {
  const v = Array.from({ length: m }, (_, j) => mu + sdv * normalQuantile((j + 0.5) / m));
  return rng.shuffle(v);
}
const jitter = (rng: Rng): number => (rng.float() - 0.5) * 0.6;

export function drawWorld1(cfg: Cfg1, rng: Rng): World1 {
  const hs = highShares(cfg.gap);
  const out: World1 = { hw: [], high: [], ms: [], jit: [] };
  for (let h = 0; h < 3; h++) {
    const nh = Math.round(cfg.n * HW_SHARES[h]), nHigh = Math.round(nh * hs[h]);
    for (const hi of [1, 0]) {
      const m = hi ? nHigh : nh - nHigh;
      for (const v of quantNoise(m, HW_BASE[h] + (hi ? cfg.effect : 0), SD1, rng)) {
        out.hw.push(h); out.high.push(hi); out.ms.push(v); out.jit.push(jitter(rng));
      }
    }
  }
  return out;
}
export interface Stats1 {
  n: number; nHigh: number; nLow: number; sumHigh: number; sumLow: number; meanHigh: number; meanLow: number; naive: number;
  layers: { n: number; nHigh: number; nLow: number; share: number; meanHigh: number; meanLow: number; diff: number }[];
  adjusted: number;
}
export function stats1(w: World1): Stats1 {
  const n = w.ms.length;
  const cell = (h: number | null, hi: number): number[] => w.ms.filter((_, i) => w.high[i] === hi && (h === null || w.hw[i] === h));
  const H = cell(null, 1), L = cell(null, 0);
  const sumOf = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
  const layers = [0, 1, 2].map((h) => {
    const a = cell(h, 1), b = cell(h, 0), mh = a.length ? mean(a) : NaN, ml = b.length ? mean(b) : NaN;
    return { n: a.length + b.length, nHigh: a.length, nLow: b.length, share: (a.length + b.length) / n, meanHigh: mh, meanLow: ml, diff: mh - ml };
  });
  const meanHigh = mean(H), meanLow = mean(L);
  return { n, nHigh: H.length, nLow: L.length, sumHigh: sumOf(H), sumLow: sumOf(L), meanHigh, meanLow, naive: meanHigh - meanLow,
    layers, adjusted: layers.reduce((a, l) => a + l.share * l.diff, 0) };
}

// ───────────── świat 2: pośrednik ─────────────
export const N2 = 1000, MEM_OLD = 4, MEM_MOVE = 1, MEM_SD = 0.5, FRAME_BASE2 = 12, MEM_EFFECT = 2, DIRECT = 0, SD2 = 1.5;
export const SLICE_HALF = 0.1;
export interface Cfg2 { n: number; move: number; memEffect: number; direct: number }
export const CFG2: Cfg2 = { n: N2, move: MEM_MOVE, memEffect: MEM_EFFECT, direct: DIRECT };
export interface World2 { build: number[]; mem: number[]; ms: number[]; jit: number[] }
export const sliceCenter = (cfg: Cfg2): number => MEM_OLD - cfg.move / 2;

export function drawWorld2(cfg: Cfg2, rng: Rng): World2 {
  const n = 2 * Math.round(cfg.n / 2), half = n / 2;
  const out: World2 = { build: [], mem: [], ms: [], jit: [] };
  for (const b of [0, 1]) {
    const mem = quantNoise(half, MEM_OLD - b * cfg.move, MEM_SD, rng);
    const noise = quantNoise(half, 0, SD2, rng);
    for (let j = 0; j < half; j++) {
      out.build.push(b); out.mem.push(mem[j]);
      out.ms.push(FRAME_BASE2 + cfg.memEffect * mem[j] + cfg.direct * b + noise[j]); out.jit.push(jitter(rng));
    }
  }
  return out;
}
export interface Stats2 {
  meanOld: number; meanNew: number; total: number; memOld: number; memNew: number;
  slice: { lo: number; hi: number; nOld: number; nNew: number; meanOld: number; meanNew: number; diff: number };
  direct: number;
}
export function stats2(w: World2, center: number): Stats2 {
  const by = (b: number, arr: number[]): number[] => arr.filter((_, i) => w.build[i] === b);
  const lo = center - SLICE_HALF, hi = center + SLICE_HALF;
  const inS = (b: number): number[] => w.ms.filter((_, i) => w.build[i] === b && w.mem[i] >= lo && w.mem[i] <= hi);
  const so = inS(0), sn = inS(1);
  const mo = so.length ? mean(so) : NaN, mn = sn.length ? mean(sn) : NaN;
  const fit = linearRegression([w.build, w.mem], w.ms);
  const meanOld = mean(by(0, w.ms)), meanNew = mean(by(1, w.ms));
  return { meanOld, meanNew, total: meanNew - meanOld, memOld: mean(by(0, w.mem)), memNew: mean(by(1, w.mem)),
    slice: { lo, hi, nOld: so.length, nNew: sn.length, meanOld: mo, meanNew: mn, diff: mn - mo }, direct: fit.coefficients[1] };
}

// ───────────── świat 3: zderzak ─────────────
export const N3 = 2000, LOAD_MEAN = 6, LOAD_SD = 1.5, FRAME3_MEAN = 20, FRAME3_SD = 3;
export const THR_LOAD = 8, THR_FRAME = 24, TASK_THR_LOAD = 7, TASK_THR_FRAME = 21;
/** Kotwice bez losowania: symulacja offline, 400 000 sesji (numpy). */
export const OFFLINE_CORR_OR = -0.63, OFFLINE_SLOPE_OR = -1.26, OFFLINE_CORR_AND = -0.01;
/** Zakres korelacji wśród zgłoszonych przy 2 000 sesjach, ziarna 1–300 (sprawdzany w teście lekcji). */
export const CORR_RANGE = [-0.7, -0.56] as const;
export type Rule = 'lub' | 'i';
export interface Cfg3 { n: number; thrLoad: number; thrFrame: number; rule: Rule }
export const CFG3: Cfg3 = { n: N3, thrLoad: THR_LOAD, thrFrame: THR_FRAME, rule: 'lub' };
export const CFG3_TASK: Cfg3 = { n: N3, thrLoad: TASK_THR_LOAD, thrFrame: TASK_THR_FRAME, rule: 'i' };
export interface World3 { load: number[]; ms: number[] }
export function drawWorld3(n: number, rng: Rng): World3 {
  const load: number[] = [], ms: number[] = [];
  for (let i = 0; i < n; i++) { load.push(rng.normal(LOAD_MEAN, LOAD_SD)); ms.push(rng.normal(FRAME3_MEAN, FRAME3_SD)); }
  return { load, ms };
}
export const reportedOf = (w: World3, c: Cfg3): boolean[] =>
  w.load.map((l, i) => (c.rule === 'lub' ? l > c.thrLoad || w.ms[i] > c.thrFrame : l > c.thrLoad && w.ms[i] > c.thrFrame));
/** Szansa zgłoszenia z rozkładów (bez losowania). */
export function reportChance(c: Cfg3): number {
  const pl = normalCdf((c.thrLoad - LOAD_MEAN) / LOAD_SD), pf = normalCdf((c.thrFrame - FRAME3_MEAN) / FRAME3_SD);
  return c.rule === 'lub' ? 1 - pl * pf : (1 - pl) * (1 - pf);
}
export interface Fit { n: number; corr: number; slope: number; intercept: number }
export function fitOf(x: readonly number[], y: readonly number[]): Fit {
  const n = x.length;
  if (n < 3) return { n, corr: NaN, slope: NaN, intercept: NaN };
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  const slope = sxy / sxx;
  return { n, corr: pearson(x, y), slope, intercept: my - slope * mx };
}
export interface Stats3 { all: Fit; rep: Fit; rep_n: number }
export function stats3(w: World3, rep: readonly boolean[]): Stats3 {
  const xs: number[] = [], ys: number[] = [];
  rep.forEach((r, i) => { if (r) { xs.push(w.load[i]); ys.push(w.ms[i]); } });
  return { all: fitOf(w.load, w.ms), rep: fitOf(xs, ys), rep_n: xs.length };
}

// ───────────── dane lekcji (ziarno → trzy światy) ─────────────
export interface Worlds { w1: World1; s1: Stats1; w2: World2; s2: Stats2; w3: World3; rep: boolean[]; s3: Stats3 }
const CACHE = new Map<number, Worlds>();
export function worldsOf(env: Env): Worlds {
  const hit = CACHE.get(env.seed);
  if (hit) return hit;
  const w1 = drawWorld1(CFG1, env.rng(STREAM_W1)), w2 = drawWorld2(CFG2, env.rng(STREAM_W2)), w3 = drawWorld3(N3, env.rng(STREAM_W3));
  const rep = reportedOf(w3, CFG3);
  const out: Worlds = { w1, s1: stats1(w1), w2, s2: stats2(w2, sliceCenter(CFG2)), w3, rep, s3: stats3(w3, rep) };
  if (CACHE.size > 40) CACHE.clear();
  CACHE.set(env.seed, out);
  return out;
}

// ───────────── oceny predykcji ─────────────
export type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Korelacja wśród zgłoszonych (krok 5): „0 — brak związku w całości” to nazwana pomyłka → zawsze „daleko”. */
export function corrVerdict(g: number, truth: number): Verdict {
  const d = Math.abs(g - truth);
  if (d <= 0.1) return 'trafione';
  if (Math.abs(g) <= 0.2) return 'daleko';
  return d <= 0.25 ? 'blisko' : 'daleko';
}
/** Zadanie z regułą „i”: prawda bliska 0; „ok. −0,6 jak przy »lub«” to nazwana pomyłka. */
export function andVerdict(g: number, truth: number): Verdict {
  if (g <= -0.45) return 'daleko';
  const d = Math.abs(g - truth);
  return d <= 0.15 ? 'trafione' : d <= 0.3 ? 'blisko' : 'daleko';
}
