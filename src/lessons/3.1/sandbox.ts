/**
 * Lekcja 3.1 — piaskownica: szansa p, liczba sesji (10…2000), ziarno.
 * Te same liczby z generatora co w krokach (strumień STREAM_MAIN): przy ustawieniach domyślnych
 * kolumna jest identyczna z kolumną kroków. Akcja „losuj ponownie 100 razy” losuje nowe kolumny
 * (niezależne światy: potomkowie jednego strumienia) i rysuje histogram ich średnich — bez nazywania
 * tego rozkładu (to temat lekcji 6.1).
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, Demo, LabelItem, LineSeries, Readout, SceneSpec } from '../../engine/types';
import { histogram, sdPopulation } from '../../stats/describe';
import { N0, P0, P_SLIDER, SB_N_VALUES, SB_REPEATS, STREAM_MAIN, STREAM_SB_REPEAT, columnStats, countOnes, drawMachine, outcome, theorySd } from './model';
import { CAM, fmtShare, longVarFormula, meanFormula, sesji, shortVarFormula } from './scene';

export interface SandboxState {
  p: number;
  n: number;
  u: Float64Array;
  /** Średnie z kolejnych losowań akcji (null — akcja jeszcze nie ruszyła). */
  repeats: number[] | null;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Obszary: siatka (lewa góra), wykres słupków (prawa góra), histogram średnich (dół). */
const GA = { x0: -11, x1: -1.6, y0: 1.6, y1: 9.4 };
const BC = { x0: 2.6, len: 6.8, y0: 1.9, h: 6.6, bw: 1.1 };
const HI = { x0: -9, x1: 9, y0: -8.2, h: 5, bins: 20 };

/** Zakres osi histogramu: wokół p, szerokość z typowego rozrzutu odsetka, przycięta do 0…1. */
export function histDomain(p: number, n: number): [number, number] {
  const half = Math.max(4 * Math.sqrt((p * (1 - p)) / n), 0.05);
  let lo = Math.max(0, p - half);
  let hi = Math.min(1, p + half);
  if (hi - lo < 0.05) {
    if (lo === 0) hi = 0.05;
    else lo = 0.95;
  }
  return [lo, hi];
}

function gridItems(s: SandboxState): BlockItem[] {
  const w = GA.x1 - GA.x0;
  const h = GA.y1 - GA.y0;
  const cols = Math.max(1, Math.ceil(Math.sqrt((s.n * w) / h)));
  const rows = Math.ceil(s.n / cols);
  const pitch = Math.min(w / cols, h / rows);
  const out: BlockItem[] = [];
  for (let i = 0; i < s.n; i++) {
    const v = outcome(s.u[i], s.p);
    out.push({
      key: i,
      pos: [GA.x0 + pitch * (0.5 + (i % cols)), GA.y1 - pitch * (0.5 + Math.floor(i / cols)), 0],
      size: pitch * 0.8,
      color: v ? 'orange' : 'blue',
      tags: [v ? 'jedynki' : 'zera', 'wiersze'],
    });
  }
  return out;
}

function view(s: SandboxState): SceneSpec {
  const st = columnStats(s.n, countOnes(s.u, s.p));
  const bx = (v: number): number => BC.x0 + BC.len * v;
  const by = (share: number): number => BC.y0 + BC.h * share;
  const xm = bx(st.mean);
  const w = BC.bw / 2 + 0.14;
  const rect = (key: string, x: number, top: number): LineSeries => ({
    key,
    points: [[x - w, BC.y0, 0.5], [x + w, BC.y0, 0.5], [x + w, top, 0.5], [x - w, top, 0.5], [x - w, BC.y0, 0.5]],
    color: 'ink',
    width: 2,
    tags: ['model'],
  });
  const bars: BlockItem[] = [];
  if (st.zeros > 0) bars.push({ key: 'zera', pos: [bx(0), by(st.zeros / s.n / 2), 0], size: [BC.bw, BC.h * (st.zeros / s.n), 0.3], color: 'blue', tags: ['zera'] });
  if (st.ones > 0) bars.push({ key: 'jedynki', pos: [bx(1), by(st.mean / 2), 0], size: [BC.bw, BC.h * st.mean, 0.3], color: 'orange', tags: ['jedynki'] });
  const lines: LineSeries[] = [
    rect('model-0', bx(0), by(1 - s.p)),
    rect('model-1', bx(1), by(s.p)),
    { key: 'srednia', points: [[xm, BC.y0, 0.6], [xm, by(1) + 0.6, 0.6]], color: 'accent', width: 3, tags: ['srednia'] },
  ];
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [-6.3, 9.95, 0], text: `kolumna: ${sesji(s.n)}, p = ${fmtNum(s.p)}`, style: 'title', keepLit: true },
    { key: 'srednia', pos: [st.mean > 0.5 ? xm - 0.15 : xm + 0.15, 9.95, 0], text: `średnia ${fmtShare(st.mean)}`, style: 'value', color: 'accent', anchor: st.mean > 0.5 ? 'right' : 'left', tags: ['srednia'] },
    { key: 'slupek-0', pos: [bx(0), by(st.zeros / s.n) + 0.4, 0], text: fmtShare(st.zeros / s.n), style: 'value', color: 'blue', tags: ['zera'] },
    { key: 'slupek-1', pos: [bx(1), by(st.mean) + 0.4, 0], text: fmtShare(st.mean), style: 'value', color: 'orange', tags: ['jedynki'] },
  ];
  const dom = histDomain(s.p, s.n);
  const hx = (v: number): number => HI.x0 + ((HI.x1 - HI.x0) * (v - dom[0])) / (dom[1] - dom[0]);
  const hist: BlockItem[] = [];
  if (s.repeats && s.repeats.length > 0) {
    const h = histogram(s.repeats, { min: dom[0], max: dom[1], bins: HI.bins });
    const top = Math.max(10, ...Array.from(h.counts));
    const bw = (HI.x1 - HI.x0) / HI.bins;
    h.counts.forEach((c, b) => {
      if (c > 0) hist.push({ key: b, pos: [HI.x0 + bw * (b + 0.5), HI.y0 + (HI.h * c) / top / 2, 0], size: [bw * 0.9, (HI.h * c) / top, 0.3], color: 'blueSoft', tags: ['powtorzenia'], info: `${fmtInt(c)} losowań ze średnią w tym przedziale` });
    });
    labels.push({ key: 'hist-tytul', pos: [0, -1.7, 0], text: `średnie z ${fmtInt(s.repeats.length)} nowych losowań, każde z ${fmtCountCase(s.n, 'sesji', 'sesji')}`, style: 'title', tags: ['powtorzenia'] });
  } else {
    labels.push({ key: 'hist-tytul', pos: [0, -4.5, 0], text: `akcja „losuj ponownie ${fmtInt(SB_REPEATS)} razy” narysuje tu histogram średnich`, style: 'muted' });
  }
  lines.push({ key: 'hist-p', points: [[hx(s.p), HI.y0, 0.6], [hx(s.p), HI.y0 + HI.h + 0.3, 0.6]], color: 'accent', width: 2, dashed: true, tags: ['model'] });
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'siatka', shape: 'box', items: gridItems(s) },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'histogram', shape: 'box', items: hist },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'axis', id: 'os-x', from: [BC.x0, BC.y0, 0], to: [BC.x0 + BC.len, BC.y0, 0], ticks: [{ t: 0, label: '0' }, { t: 1, label: '1' }], title: 'wartość w kolumnie' },
    { kind: 'axis', id: 'os-y', from: [1.5, BC.y0, 0], to: [1.5, BC.y0 + BC.h, 0], ticks: [{ t: 0, label: '0' }, { t: 0.5, label: fmtNum(0.5) }, { t: 1, label: '1' }], tickDir: [-1, 0, 0] },
    { kind: 'axis', id: 'os-hist', from: [HI.x0, HI.y0, 0], to: [HI.x1, HI.y0, 0], ticks: axisTicks(dom, 5, (v) => fmtNum(v, 3)), title: 'średnia kolumny (przerywana kreska: p)' },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, caption: 'Klocki: kolumna z maszyny. Obrys: model ze wzoru. Kreska: średnia z danych. Na dole: średnie z wielu nowych losowań.' };
}

function flags(s: SandboxState): Float64Array {
  const out = new Float64Array(s.n);
  for (let i = 0; i < s.n; i++) out[i] = outcome(s.u[i], s.p);
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'p', label: 'Szansa awarii p', kind: 'slider', default: P0, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => fmtNum(v) },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N0, values: SB_N_VALUES, scale: 'log', format: fmtInt },
  ],
  intro: `Maszyna z kroków: ustawiasz szansę p i liczbę sesji. Sprawdź trzy rzeczy: czy odchylenie z danych zawsze równa się pierwiastkowi z (średnia × (1 − średnia)); jak blisko p leży średnia przy ${fmtInt(SB_N_VALUES[0])} sesjach, a jak przy ${fmtInt(SB_N_VALUES[SB_N_VALUES.length - 1])}; jak szeroki jest histogram średnich z akcji „losuj ponownie ${fmtInt(SB_REPEATS)} razy” przy małej i dużej liczbie sesji.`,
  init(env) {
    const p = Math.min(1, Math.max(0, num(env.params.p, P0)));
    const n = Math.round(num(env.params.n, N0));
    return { p, n, u: drawMachine(env, n, STREAM_MAIN), repeats: null };
  },
  view,
  readouts(s): Readout[] {
    const st = columnStats(s.n, countOnes(s.u, s.p));
    const sdData = sdPopulation(flags(s));
    const out: Readout[] = [
      { label: 'liczba jedynek', text: `${fmtInt(st.ones)} z ${fmtInt(s.n)}`, tag: 'jedynki' },
      { label: 'średnia z danych (AVG)', text: fmtShare(st.mean), value: st.mean, tag: 'srednia', strong: true },
      { label: 'średnia ze wzoru (p)', text: fmtFixed(s.p, 2), value: s.p, tag: 'model' },
      { label: 'odchylenie z danych (STDDEV_POP)', text: fmtFixed(sdData, 3), value: sdData, strong: true },
      { label: 'odchylenie ze wzoru: pierwiastek z (p × (1 − p))', text: fmtFixed(theorySd(s.p), 3), value: theorySd(s.p), tag: 'model' },
    ];
    if (s.repeats && s.repeats.length > 0) {
      out.push({ label: `średnie z ${fmtInt(s.repeats.length)} losowań`, text: `od ${fmtShare(Math.min(...s.repeats))} do ${fmtShare(Math.max(...s.repeats))}`, tag: 'powtorzenia' });
    }
    return out;
  },
  formulas(s) {
    const st = columnStats(s.n, countOnes(s.u, s.p));
    return [meanFormula(st), longVarFormula(st), shortVarFormula(st)];
  },
  actions: [
    {
      id: 'powtorz',
      label: `losuj ponownie ${fmtInt(SB_REPEATS)} razy`,
      *run(start, env) {
        const parent = env.rng(STREAM_SB_REPEAT);
        const means: number[] = [];
        for (let r = 0; r < SB_REPEATS; r++) {
          const world = parent.fork();
          let k = 0;
          for (let i = 0; i < start.n; i++) k += world.float() < start.p ? 1 : 0;
          means.push(k / start.n);
          if ((r + 1) % 10 === 0 && r + 1 < SB_REPEATS) yield { ...start, repeats: means.slice() };
        }
        return { ...start, repeats: means };
      },
      progress: (s) => (s.repeats ? s.repeats.length / SB_REPEATS : 0),
    },
  ],
};
