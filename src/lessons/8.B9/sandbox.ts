/**
 * Lekcja 8.B9 — piaskownica: test dla percentyli na świecie Areny z suwakami. Przy ustawieniach domyślnych to dane, bootstrap
 * i tasowanie z kroków (te same strumienie: dane 1, bootstrap 2, tasowanie = strumień symulacji szablonu).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { SIM_STREAM, flatCamera, isExtreme, permutationDraw } from '../../engine/testCard';
import type { Demo, Env, ParamDef, Readout, SceneSpec } from '../../engine/types';
import { median, percentileSorted } from '../../stats/describe';
import { welchTTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import {
  BOOT, CL_FRAMES, N, P, PERM, STREAM_BOOT, STREAM_DATA, STREAM_FRAMES, STREAM_WORLDS, WEAK_EFFECT,
  bootDiffs, drawCounts, drawGroup, excludesZero, framePool, pctDiff, pctInterval, r2, weightedPct, type FramePool,
} from './model';
import { histActors, pText, stripActors } from './scene';

export const N_VALUES = [30, 60, 100, 200, 400, 1000];
export const P_VALUES = [50, 75, 90, 95, 99];
export const FRAME_VALUES = [1, 5, 10, 20, CL_FRAMES];
export const WORLDS = 400;
const WORLD_BOOT = 400;
/** Budżet kroków rachunku na jedno przeliczenie (bootstrap i tasowanie osobno). */
const BUDGET = 4_000_000;

export interface Cfg {
  nB: number;
  nA: number;
  p: number;
  weak: number;
  all: number;
  frames: number;
  byFrames: boolean;
}

export function cfgOf(env: Env): Cfg {
  const q = env.params;
  return {
    nB: Number(q.nPrzed ?? N),
    nA: Number(q.nPo ?? N),
    p: Number(q.percentyl ?? P),
    weak: Number(q.slaby ?? WEAK_EFFECT),
    all: Number(q.wszyscy ?? 0),
    frames: Number(q.klatki ?? 1),
    byFrames: q.poKlatkach === true,
  };
}

interface World {
  levelsB: number[];
  levelsA: number[];
  /** Wartości, z których liczymy percentyl (sesje albo klatki), posortowane, z numerami sesji. */
  poolB: FramePool;
  poolA: FramePool;
}

function drawWorld(c: Cfg, rngData: Rng, rngFrames: Rng): World {
  const gB = drawGroup(c.nB, rngData.fork(), 0);
  const gA = drawGroup(c.nA, rngData.fork(), c.weak, c.all);
  return { levelsB: gB.ms, levelsA: gA.ms, poolB: framePool(gB.ms, c.frames, rngFrames), poolA: framePool(gA.ms, c.frames, rngFrames) };
}

/** Koszt (w krokach) jednego losowania bootstrapowego obu grup. */
const bootCost = (c: Cfg, w: World): number => {
  const tail = (m: number): number => m * (1 - c.p / 100) + 2;
  const one = (pool: FramePool): number => tail(pool.sorted.length) + (c.frames > 1 && !c.byFrames ? pool.sessions : 0);
  return one(w.poolB) + one(w.poolA);
};

/** Bootstrap dwóch prób: po klatkach (każda klatka osobno) albo po sesjach (sesja wnosi wszystkie swoje klatki). */
function bootstrap(c: Cfg, w: World, B: number, rng: Rng): Float64Array {
  if (c.frames === 1 || c.byFrames) return bootDiffs(w.poolB.sorted, w.poolA.sorted, c.p, B, rng);
  const out = new Float64Array(B);
  const cb = new Uint16Array(w.poolB.sessions);
  const ca = new Uint16Array(w.poolA.sessions);
  for (let r = 0; r < B; r++) {
    const b = weightedPct(w.poolB, drawCounts(w.poolB.sessions, rng, cb), c.p);
    out[r] = weightedPct(w.poolA, drawCounts(w.poolA.sessions, rng, ca), c.p) - b;
  }
  return out;
}

/** Jedno tasowanie: po klatkach / przy jednej klatce na sesję — etykiety wartości; po sesjach — etykiety całych sesji. */
function permutationFor(c: Cfg, w: World): (rng: Rng) => number {
  if (c.frames === 1) return permutationDraw(w.levelsB, w.levelsA, pctDiff(c.p));
  if (c.byFrames) return permutationDraw(w.poolB.sorted, w.poolA.sorted, pctDiff(c.p));
  const bySession: number[][] = [];
  const add = (pool: FramePool, offset: number): void => {
    for (let i = 0; i < pool.sorted.length; i++) (bySession[offset + pool.session[i]] ??= []).push(pool.sorted[i]);
  };
  add(w.poolB, 0);
  add(w.poolA, w.poolB.sessions);
  const order = bySession.map((_, i) => i);
  const nB = w.poolB.sessions;
  return (rng) => {
    for (let i = 0; i < nB; i++) {
      const j = rng.int(i, order.length - 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    const b = Float64Array.from(order.slice(0, nB).flatMap((s) => bySession[s])).sort();
    const a = Float64Array.from(order.slice(nB).flatMap((s) => bySession[s])).sort();
    return percentileSorted(a, c.p) - percentileSorted(b, c.p);
  };
}

export interface Tally {
  done: number;
  excl: number;
}

export interface SandboxState {
  levelsB: number[];
  levelsA: number[];
  pctB: number;
  pctA: number;
  observed: number;
  aboveB: number;
  aboveA: number;
  dist: Float64Array;
  lower: number;
  upper: number;
  pPerm: number;
  usedBoot: number;
  usedPerm: number;
  medDiff: number;
  welchP: number;
  tally: Tally | null;
}

const above = (sorted: Float64Array, v: number): number => {
  let k = 0;
  for (let i = sorted.length - 1; i >= 0 && sorted[i] > v; i--) k++;
  return k;
};

function init(env: Env): SandboxState {
  const c = cfgOf(env);
  const w = drawWorld(c, env.rng(STREAM_DATA), env.rng(STREAM_FRAMES));
  const pctB = percentileSorted(w.poolB.sorted, c.p);
  const pctA = percentileSorted(w.poolA.sorted, c.p);
  const observed = r2(r2(pctA) - r2(pctB));
  const usedBoot = Math.max(50, Math.min(BOOT, Math.floor(BUDGET / bootCost(c, w))));
  const dist = bootstrap(c, w, usedBoot, env.rng(STREAM_BOOT));
  const iv = pctInterval(dist);
  const total = w.poolB.sorted.length + w.poolA.sorted.length;
  const usedPerm = Math.max(20, Math.min(PERM, Math.floor(BUDGET / (total * 5))));
  const draw = permutationFor(c, w);
  const rng = env.rng(SIM_STREAM);
  let extreme = 0;
  for (let i = 0; i < usedPerm; i++) if (isExtreme(draw(rng), observed, 'two-sided', 0)) extreme++;
  return {
    levelsB: w.levelsB,
    levelsA: w.levelsA,
    pctB,
    pctA,
    observed,
    aboveB: above(w.poolB.sorted, pctB),
    aboveA: above(w.poolA.sorted, pctA),
    dist,
    lower: iv.lower,
    upper: iv.upper,
    pPerm: (extreme + 1) / (usedPerm + 1),
    usedBoot,
    usedPerm,
    medDiff: r2(r2(median(w.poolA.sorted)) - r2(median(w.poolB.sorted))),
    welchP: welchTTest(w.levelsB, w.levelsA).pValue,
    tally: null,
  };
}

/** Akcja „400 światów”: nowe dane z tymi samymi ustawieniami, przedział bootstrapowy, czy wyklucza zero. */
function* worldsRun(s: SandboxState, c: Cfg, rng: Rng): Generator<SandboxState, SandboxState> {
  let tally: Tally = { done: 0, excl: 0 };
  let spent = 0;
  for (let k = 0; k < WORLDS; k++) {
    const w = drawWorld(c, rng.fork(), rng);
    const cost = bootCost(c, w);
    const B = Math.max(50, Math.min(WORLD_BOOT, Math.floor(BUDGET / cost)));
    const d = bootstrap(c, w, B, rng);
    tally = { done: tally.done + 1, excl: tally.excl + (excludesZero(d) ? 1 : 0) };
    spent += cost * B + (w.poolA.sorted.length + w.poolB.sorted.length) * 50;
    if (spent > BUDGET / 30 && k < WORLDS - 1) {
      spent = 0;
      yield { ...s, tally };
    }
  }
  return { ...s, tally };
}

const params: ParamDef[] = [
  { id: 'nPrzed', label: 'Sesji przed', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
  { id: 'nPo', label: 'Sesji po', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
  { id: 'percentyl', label: 'Percentyl', kind: 'slider', default: P, values: P_VALUES, format: (v) => `p${fmtInt(v)}` },
  { id: 'slaby', label: 'Efekt na słabym sprzęcie', kind: 'slider', default: WEAK_EFFECT, min: -2, max: 5, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms` },
  { id: 'wszyscy', label: 'Efekt na wszystkich sesjach', kind: 'slider', default: 0, min: -2, max: 2, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms` },
  { id: 'klatki', label: 'Klatek na sesję', help: '1 = sesja to jedna liczba (jej średni czas klatki)', kind: 'slider', default: 1, values: FRAME_VALUES, format: (v) => fmtInt(v) },
  { id: 'poKlatkach', label: 'Losuj klatki zamiast sesji', kind: 'toggle', default: false },
];

const CAM = flatCamera(18, 12, [0, 0, 0]);
const TOP = { x0: -8.3, x1: 8.3, y0: 0.6, y1: 5.7 };
const BOTTOM = { x0: -8.3, x1: 8.3, y0: -5.4, y1: -0.8 };

function histDomain(s: SandboxState): [number, number] {
  const lo = Math.min(-0.5, s.lower - 1.5);
  const hi = Math.max(0.5, s.upper + 1.5);
  return [Math.floor(lo), Math.ceil(hi)];
}

function view(s: SandboxState, env: Env): SceneSpec {
  const c = cfgOf(env);
  return {
    camera: CAM,
    actors: [
      ...stripActors({ before: s.levelsB, after: s.levelsA, band: TOP, p: c.p, marks: c.frames === 1, big: c.frames === 1, ci: null, pointer: null }),
      ...histActors({
        dist: s.dist,
        count: s.dist.length,
        band: BOTTOM,
        domain: histDomain(s),
        lower: s.lower,
        upper: s.upper,
        showIv: true,
        observed: s.observed,
        title: `różnice p${fmtInt(c.p)} z bootstrapu${c.frames > 1 ? (c.byFrames ? ' (klatki)' : ' (sesje)') : ''}`,
      }),
    ],
    caption: c.frames > 1 ? 'Kropki to sesje (ich średni czas klatki); percentyl liczymy ze wszystkich klatek.' : 'Klamra: przedział 95% z bootstrapu; przerywana kreska: różnica z danych; pionowa kreska bez przerw: zero.',
  };
}

/** p z tasowań; gdy żadne tasowanie nie było skrajne, p to tylko najmniejsza możliwa wartość 1 / (tasowania + 1). */
function permText(s: SandboxState): string {
  const floor = 1 / (s.usedPerm + 1);
  if (Math.round(s.pPerm / floor) > 1) return fmtP(s.pPerm);
  return floor < 0.001 ? '< 0,001' : `≤ ${fmtP(floor)} (najmniejsze możliwe przy ${fmtInt(s.usedPerm)} tasowaniach)`;
}

function readouts(s: SandboxState, env: Env): Readout[] {
  const c = cfgOf(env);
  const unit: [string, string, string] = c.frames > 1 ? ['klatka', 'klatki', 'klatek'] : ['sesja', 'sesje', 'sesji'];
  const zero = s.lower <= 0 && 0 <= s.upper;
  const out: Readout[] = [
    { label: `p${fmtInt(c.p)} przed / po`, text: `${fmtFixed(r2(s.pctB), 2)} / ${fmtFixed(r2(s.pctA), 2)} ms` },
    { label: 'różnica (po − przed)', text: `${fmtFixed(s.observed, 2)} ms`, value: s.observed, tag: 'wynik', strong: true },
    { label: 'przedział 95% (bootstrap)', text: `${fmtFixed(s.lower, 2)} … ${fmtFixed(s.upper, 2)} ms${zero ? ' — z zerem' : ' — bez zera'}`, tag: 'przedzial' },
    { label: 'p z tasowań', text: permText(s) },
    { label: `nad percentylem przed / po`, text: `${fmtCount(s.aboveB, ...unit)} / ${fmtCount(s.aboveA, ...unit)}` },
    { label: 'losowań / tasowań', text: s.usedBoot < BOOT || s.usedPerm < PERM ? `${fmtInt(s.usedBoot)} / ${fmtInt(s.usedPerm)} (przycięte — bardzo dużo wartości)` : `${fmtInt(s.usedBoot)} / ${fmtInt(s.usedPerm)}` },
    { label: 'różnica median (inne pytanie)', text: `${fmtFixed(s.medDiff, 2)} ms`, value: s.medDiff },
    { label: 'Welch dla średnich (inne pytanie)', text: pText(s.welchP, '=') },
  ];
  if (s.tally) {
    const kind = c.weak === 0 && c.all === 0 ? 'fałszywe alarmy' : 'moc';
    out.push({ label: `przedziały bez zera (${fmtCount(s.tally.done, 'świat', 'światy', 'światów')}) — ${kind}`, text: fmtPct(s.tally.excl / s.tally.done, 1), value: s.tally.excl / s.tally.done, strong: true });
  } else out.push({ label: 'przedziały bez zera', text: `uruchom „${fmtInt(WORLDS)} światów”` });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params,
  init,
  view,
  readouts,
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: (s, env) => worldsRun(s, cfgOf(env), env.rng(STREAM_WORLDS)),
      progress: (s) => (s.tally ? s.tally.done / WORLDS : 0),
    },
  ],
  intro: `Zmieniaj liczebności, percentyl, efekty buildu i liczbę klatek na sesję; pole „Ziarno” pod sceną losuje inne sesje. Przy ustawieniach domyślnych to dane z kroków. Akcja „${fmtInt(WORLDS)} światów” losuje tyle nowych porównań z tymi samymi ustawieniami i liczy, jak często przedział wyklucza zero: przy obu efektach równych 0 to fałszywe alarmy, inaczej moc. Ustaw percentyl ${fmtNum(99)} i ${fmtInt(N_VALUES[0])} sesji albo kilkadziesiąt klatek z losowaniem klatek — i patrz na fałszywe alarmy.`,
};
