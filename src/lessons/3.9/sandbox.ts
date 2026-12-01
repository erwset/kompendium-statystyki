/**
 * Lekcja 3.9 — piaskownica: średnia (5–30 ms), odchylenie (0,2–6 ms), liczba wpływów (1–12), próg (ms),
 * przełącznik „piki 2%”; ziarno. Klatki: ta sama maszyna (strumień STREAM_SB) przeliczona na wybraną średnią
 * i odchylenie; przy pikach te same 2% klatek dostaje czas 30–60 ms. Krzywa: dzwon z suwaków.
 * Odczyty: odsetek ponad progiem, wynik z progu, klatek na minutę przy 80 FPS, p95 i p99 — z dzwonu i z danych.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import { normalPdf } from '../../stats/prob';
import { normalSf, uniformDist } from '../../stats/dist';
import { FPS_RUN, K_MAX, MU, N, SB, SD, SEC_PER_MIN, SPIKES, STREAM_SB, THRESH, Z95, Z99, countAbove, dataStats, drawInfluences, frameTimes, onGrid, round, stepNo } from './model';
import { type Box, STEP_CAM, barsOf, bellPoints, chartActors, frame, term } from './scene';

export interface SandboxState {
  mu: number;
  sd: number;
  k: number;
  thr: number;
  spikes: boolean;
  w: Float64Array;
  /** Dla każdej klatki: liczba 0–1 decydująca o piku i druga — jego długości. */
  u: Float64Array;
}

const BOX: Box = { x0: -9.0, x1: 10.9, y0: -6.8, h: 13.4 };
const BINS = 60;

const valCache = new WeakMap<Float64Array, Map<string, Float64Array>>();
export function sbValues(s: SandboxState): Float64Array {
  let m = valCache.get(s.w);
  if (!m) valCache.set(s.w, (m = new Map()));
  const key = `${s.mu}|${s.sd}|${s.k}|${s.spikes}`;
  let v = m.get(key);
  if (!v) {
    const base = frameTimes(s.w, s.k, s.mu, s.sd);
    v = s.spikes ? base.map((x, i) => (s.u[2 * i] < SPIKES.share ? SPIKES.lo + (SPIKES.hi - SPIKES.lo) * s.u[2 * i + 1] : x)) : base;
    if (m.size > 60) m.clear();
    m.set(key, v);
  }
  return v;
}

export function domainOf(s: SandboxState): [number, number] {
  const lo = Math.min(s.mu - 4.5 * s.sd, s.thr - 1);
  const hi = Math.max(s.mu + 4.5 * s.sd, s.thr + 1, s.spikes ? SPIKES.hi + 2 : -Infinity);
  return [lo, hi];
}

const perMin = (p: number): number => p * FPS_RUN * SEC_PER_MIN;

/** Odsetek klatek krótszych niż 0 ms — niemożliwych; maszyna nie obcina dzwonu, więc mówimy o nich wprost. */
export function negativeShare(v: ArrayLike<number>): number {
  let c = 0;
  for (let i = 0; i < v.length; i++) if (v[i] < 0) c++;
  return c / v.length;
}


export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'srednia', label: 'Średnia (ms)', kind: 'slider', default: MU, min: SB.mu.min, max: SB.mu.max, step: SB.mu.step, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'odchylenie', label: 'Odchylenie (ms)', kind: 'slider', default: SD, min: SB.sd.min, max: SB.sd.max, step: SB.sd.step, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'wplywy', label: 'Liczba wpływów', kind: 'slider', default: K_MAX, min: SB.k.min, max: SB.k.max, step: 1, format: (v) => fmtInt(v) },
    { id: 'prog', label: 'Próg (ms)', kind: 'slider', default: THRESH, min: SB.thr.min, max: SB.thr.max, step: SB.thr.step, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'piki', label: `Piki: ${fmtInt(100 * SPIKES.share)}% klatek po ${fmtInt(SPIKES.lo)}–${fmtInt(SPIKES.hi)} ms`, kind: 'toggle', default: false },
  ],
  intro: `Sprawdź trzy rzeczy. Średnia i odchylenie przesuwają i rozciągają dzwon, a wynik z progu mówi, jak daleko w ogonie leży próg. Przy jednym albo dwóch wpływach kształt nie jest dzwonem, więc wzór i dane rozjeżdżają się w ogonie. Piki psują wzór najbardziej: porównaj p99 z dzwonu i z danych. Piaskownica losuje nowe klatki, więc liczby z danych różnią się od kroków.`,
  init(env) {
    return {
      mu: onGrid(env.params.srednia, SB.mu, MU),
      sd: onGrid(env.params.odchylenie, SB.sd, SD),
      k: Math.round(onGrid(env.params.wplywy, SB.k, K_MAX)),
      thr: onGrid(env.params.prog, SB.thr, THRESH),
      spikes: env.params.piki === true,
      w: drawInfluences(env, STREAM_SB),
      u: uniformDist(0, 1).sampleMany(env.rng(STREAM_SB + 1).fork(), 2 * N),
    };
  },
  view(s) {
    const v = sbValues(s);
    const domain = domainOf(s);
    const bw = (domain[1] - domain[0]) / BINS;
    const counts = new Array<number>(BINS).fill(0);
    for (const x of v) {
      const b = Math.floor((x - domain[0]) / bw);
      if (b >= 0 && b < BINS) counts[b]++;
    }
    const scale = N * bw;
    const peak = scale * normalPdf(0, 0, s.sd);
    const top = 1.25 * Math.max(peak, ...counts);
    const st = dataStats(v);
    const p99b = s.mu + Z99 * s.sd;
    const ch = chartActors({
      id: 'sb-',
      box: BOX,
      visible: true,
      domain,
      top,
      bars: barsOf(counts, domain[0], bw, (c, a, b) => `${fmtNum(a, 1)}–${fmtNum(b, 1)} ms: ${fmtInt(c)}`).map((b) => ({ ...b, h: b.h > 0 ? Math.max(b.h, 0.012 * top) : 0 })),
      lines: [{ key: 'dzwon', points: bellPoints(domain, s.mu, s.sd, scale), color: 'ink', width: 2.5, tags: ['dzwon'] }],
      fills: [{ key: 'ogon', lo: s.thr, hi: domain[1], f: (x) => scale * normalPdf(x, s.mu, s.sd), color: 'orange', opacity: 0.7, tag: 'prog' }],
      markers: [
        { key: 'prog', value: s.thr, text: `próg ${fmtNum(s.thr, 1)}`, row: 0, tag: 'prog' },
        { key: 'p99b', value: p99b, text: `p99 z dzwonu ${fmtFixed(p99b, 1)}`, row: 1, dashed: true, tag: 'p99' },
        { key: 'p99d', value: st.p99, text: `p99 z danych ${fmtFixed(st.p99, 1)}`, row: 2, color: 'blue', dashed: true, tag: 'p99' },
      ],
      xTicks: niceTicks(domain[0], domain[1], 7),
      xFmt: (x) => fmtNum(x, 1),
      yTicks: niceTicks(0, top, 4),
      yFmt: fmtInt,
      xTitle: 'czas klatki (ms)',
      yTitle: 'klatki',
    });
    const title = `Średnia ${fmtNum(s.mu, 1)} ms, odchylenie ${fmtNum(s.sd, 1)} ms, ${fmtInt(s.k)} ${s.k === 1 ? 'wpływ' : s.k <= 4 ? 'wpływy' : 'wpływów'}${s.spikes ? ', z pikami' : ''}`;
    const neg = negativeShare(v);
    const caption = `Słupki: symulacja. Kreski: próg i p99 z dzwonu i z danych.${neg > 0 ? ` Część klatek wyszła poniżej 0 ms — przy tak małej średniej i dużym odchyleniu dzwon nie opisuje czasu klatki (krok ${fmtInt(stepNo('ladowanie'))}).` : ''}`;
    return frame(STEP_CAM, ch.actors, ch.labels, title, 'słupki: klatki z maszyny · krzywa: dzwon z suwaków · pomarańczowe pole: dzwon ponad progiem', caption);
  },
  readouts(s): Readout[] {
    const v = sbValues(s);
    const st = dataStats(v);
    const pf = normalSf(s.thr, s.mu, s.sd);
    const pd = countAbove(v, s.thr) / N;
    const z = (s.thr - s.mu) / s.sd;
    const r2 = (x: number): number => round(x, 2);
    const neg = negativeShare(v);
    return [
      { label: 'klatki krótsze niż 0 ms (niemożliwe)', text: pct2(neg), value: round(neg, 4), strong: neg > 0 },
      { label: 'wynik z progu', text: fmtFixed(z, 2), value: r2(z), tag: 'prog' },
      { label: 'odsetek ponad progiem — dzwon', text: pct2(pf), value: round(pf, 4), strong: true, tag: 'prog' },
      { label: 'odsetek ponad progiem — dane', text: pct2(pd), value: round(pd, 4), strong: true },
      { label: `klatek na minutę przy ${fmtInt(FPS_RUN)} FPS — dzwon`, text: fmtFixed(perMin(pf), 1), value: round(perMin(pf), 1) },
      { label: `klatek na minutę przy ${fmtInt(FPS_RUN)} FPS — dane`, text: fmtFixed(perMin(pd), 1), value: round(perMin(pd), 1) },
      { label: 'p95 — dzwon (ms)', text: fmtFixed(s.mu + Z95 * s.sd, 1), value: round(s.mu + Z95 * s.sd, 1) },
      { label: 'p95 — dane (ms)', text: fmtFixed(st.p95, 1), value: round(st.p95, 1) },
      { label: 'p99 — dzwon (ms)', text: fmtFixed(s.mu + Z99 * s.sd, 1), value: round(s.mu + Z99 * s.sd, 1), tag: 'p99' },
      { label: 'p99 — dane (ms)', text: fmtFixed(st.p99, 1), value: round(st.p99, 1), tag: 'p99' },
    ];
  },
  formulas(s): LiveFormula[] {
    const z = round((s.thr - s.mu) / s.sd, 2);
    return [
      { result: term('wynik z progu', z, fmtFixed(z, 2), 'prog'), expr: ['(', term('próg', s.thr, fmtNum(s.thr, 1)), '−', term('średnia', s.mu, fmtNum(s.mu, 1)), ')', '/', term('odchylenie', s.sd, fmtNum(s.sd, 1))] },
      { result: term('p99 z dzwonu (ms)', s.mu + Z99 * s.sd, fmtFixed(s.mu + Z99 * s.sd, 2), 'p99'), expr: [term('średnia', s.mu, fmtNum(s.mu, 1)), '+', term('wynik z dla p99', Z99, fmtFixed(Z99, 3)), '×', term('odchylenie', s.sd, fmtNum(s.sd, 1))], note: 'Ten przepis działa tylko wtedy, gdy kształt jest dzwonem. Przy pikach porównaj go z p99 z danych.' },
    ];
  },
};

const pct2 = (x: number): string => `${fmtFixed(100 * x, 2)}%`;
