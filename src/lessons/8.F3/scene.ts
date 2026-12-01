/**
 * Lekcja 8.F3 — kluczowy obraz karty (lewa kolumna: pasy TOP i MIDDLE szablonu):
 *   wykres punktowy „pozycja w Tunelu × czas klatki” z granicami pięciu odcinków, pod nim schemat Tunelu z kulkami sesji;
 *   od kroku 3 rozkład rozrzutu: średnie odcinków (ink), przerywana średnia ogólna, pomarańczowe odcinki „między”
 *   i odcinki „wewnątrz” (blueSoft) — znaczenia jak w 8.D1.
 * W krokach 2–3 pod nakładką (pas BOTTOM, zanim szablon narysuje świat bez związku) — mały histogram r z tasowań.
 * Od kroku „wartość p” na histogramie szablonu — przerywana kreska 95. percentyla tasowań.
 * Wszyscy aktorzy są zawsze obecni (stałe id); to, czego jeszcze nie widać, ma krycie 0.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, binCounts, linearScale } from '../../engine/scales';
import { BANDS, bandFromPx, nullFrame, valueAxis, type ContinuousNull } from '../../engine/testCard';
import type { TestResult } from '../../stats/htest';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { LEVEL, SEGMENTS, TUNNEL_M, etaNullPdf, segmentOf, sumsOf } from './model';

/** Świat bez związku dla eta kwadrat: krzywa ze wzoru F (8.D1) — beta((k − 1)/2, (n − k)/2). */
export const etaNull: ContinuousNull = {
  kind: 'continuous',
  name: () => 'eta kwadrat bez związku (krzywa ze wzoru F, zob. 8.D1)',
  short: () => 'czasy potasowane',
  axisTitle: 'eta kwadrat',
  statLabel: 'eta kwadrat',
  digits: 3,
  showFrom: 'przypadek',
  tails: 'greater',
  domain: () => [0, 1],
  pdf: (v) => etaNullPdf(v),
};

/** Punkt w jednostkach sceny kroków z pikseli (od lewej, od góry). */
const U = (xpx: number, ypx: number): [number, number] => {
  const b = bandFromPx(xpx, xpx, ypx, ypx);
  return [b.x0, b.y0];
};

export interface PlotRect {
  /** Lewa krawędź (oś pionowa), prawa krawędź, poziom osi poziomej, górna krawędź — w jednostkach sceny. */
  x0: number;
  x1: number;
  axisY: number;
  top: number;
}

export const Y_DOMAIN: [number, number] = [14, 24];
const [PX0, PAXIS] = U(85, 245);
const [PX1, PTOP] = U(360, 105);
export const STEP_PLOT: PlotRect = { x0: PX0, x1: PX1, axisY: PAXIS, top: PTOP };

export interface PlotOptions {
  id: string;
  rect: PlotRect;
  x: readonly number[];
  y: readonly number[];
  yDomain?: [number, number];
  /** Granice odcinków (k) — cienkie pionowe kreski. */
  k: number;
  color?: Color;
  size?: number;
}

/** Wykres punktowy: osie, granice odcinków, kulki sesji. Zwraca też skale. */
export function plot(o: PlotOptions): { actors: ActorSpec[]; sx: (v: number) => number; sy: (v: number) => number } {
  const r = o.rect;
  const yd = o.yDomain ?? Y_DOMAIN;
  const sx = linearScale([0, TUNNEL_M], [r.x0, r.x1]);
  const sy = linearScale(yd, [r.axisY, r.top]);
  const step = yd[1] - yd[0] > 12 ? 4 : 2;
  const bounds: LineSeries[] = Array.from({ length: 9 }, (_, i) => {
    const on = i < o.k - 1;
    const xv = on ? ((i + 1) * TUNNEL_M) / o.k : 0;
    return { key: `g${i}`, points: [[sx(xv), r.axisY, -0.02], [sx(xv), r.top, -0.02]], color: 'ink', width: 1, opacity: on ? 0.35 : 0, tags: ['odcinki'] };
  });
  const dots: BlockItem[] = o.x.map((xv, i) => ({
    key: `s${i}`, pos: [sx(xv), sy(Math.min(yd[1], Math.max(yd[0], o.y[i]))), 0.05], size: o.size ?? 0.28, color: o.color ?? 'blue', tags: ['sesja'],
    info: `${fmtNum(xv, 1)} m: ${fmtFixed(o.y[i], 1)} ms`,
  }));
  return {
    sx,
    sy,
    actors: [
      valueAxis(`${o.id}-os-x`, [0, TUNNEL_M], r.x0, r.x1, r.axisY, 'pozycja w Tunelu (m)', (v) => fmtInt(v)),
      { kind: 'axis', id: `${o.id}-os-y`, from: [r.x0, r.axisY, 0], to: [r.x0, r.top, 0], ticks: axisTicks(yd, Math.round((yd[1] - yd[0]) / step), (v) => fmtInt(v)), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
      { kind: 'lines', id: `${o.id}-odcinki`, series: bounds },
      { kind: 'blocks', id: `${o.id}-kulki`, shape: 'sphere', items: dots },
    ],
  };
}

export interface KeyOptions {
  x: readonly number[];
  /** Wysokości kulek (w kroku 2 — w trakcie tasowania). */
  y: readonly number[];
  /** Prawdziwe czasy klatki (do rozkładu rozrzutu i przygaszonych śladów). */
  yTrue: readonly number[];
  ghost: number;
  shuffled: boolean;
  gray: string;
  measure: { text: string; color: Color } | null;
  /** Krycie rozkładu rozrzutu (średnie odcinków, odcinki „między” i „wewnątrz”). */
  parts: number;
}

/** Kluczowy obraz kroków: wykres punktowy, rozkład rozrzutu, schemat Tunelu. */
export function keyImage(o: KeyOptions): ActorSpec[] {
  const p = plot({ id: 'tunel', rect: STEP_PLOT, x: o.x, y: o.y, k: SEGMENTS, color: o.shuffled ? 'blueSoft' : 'blue' });
  const { sx, sy } = p;
  const s = sumsOf(o.x, o.yTrue);
  const segW = TUNNEL_M / SEGMENTS;
  const op = o.parts;
  const series: LineSeries[] = [
    { key: 'ogolna', points: [[sx(0), sy(s.grand), 0.02], [sx(TUNNEL_M), sy(s.grand), 0.02]], color: 'ink', width: 1.5, dashed: true, opacity: 0.8 * op, tags: ['srednie'] },
  ];
  for (let g = 0; g < SEGMENTS; g++) {
    series.push({ key: `m${g}`, points: [[sx(g * segW + 0.8), sy(s.means[g]), 0.03], [sx((g + 1) * segW - 0.8), sy(s.means[g]), 0.03]], color: 'ink', width: 2.5, opacity: op, tags: ['srednie'] });
    const xm = sx(g * segW + segW / 2 + 2);
    series.push({ key: `b${g}`, points: [[xm, sy(s.grand), 0.04], [xm, sy(s.means[g]), 0.04]], color: 'orange', width: 4, opacity: op, tags: ['miedzy'] });
  }
  o.x.forEach((xv, i) => {
    const m = s.means[segmentOf(xv)];
    series.push({ key: `w${i}`, points: [[sx(xv), sy(o.yTrue[i]), 0.01], [sx(xv), sy(m), 0.01]], color: 'blueSoft', width: 2, opacity: op, tags: ['wewnatrz'] });
  });
  const ghosts: BlockItem[] = o.x.map((xv, i) => ({ key: `c${i}`, pos: [sx(xv), sy(o.yTrue[i]), 0.0], size: 0.28, color: 'blue', opacity: o.ghost }));

  // schemat Tunelu pod wykresem
  const [, sTop] = U(85, 296);
  const [, sBot] = U(85, 314);
  const [, lblY] = U(85, 325);
  const stripY = (sTop + sBot) / 2;
  const h = sTop - sBot;
  const tunnel: ActorSpec[] = [
    { kind: 'blocks', id: 'tunel-schemat', shape: 'box', items: Array.from({ length: SEGMENTS }, (_, g) => ({
      key: `t${g}`, pos: [sx(g * segW + segW / 2), stripY, -0.05], size: [sx(segW) - sx(0), h, 0.02], color: 'neutral', opacity: g % 2 === 0 ? 0.45 : 0.3, tags: ['odcinki'],
      info: `odcinek ${fmtInt(g + 1)}: ${fmtInt(g * segW)}–${fmtInt((g + 1) * segW)} m`,
    } as BlockItem)) },
    { kind: 'lines', id: 'tunel-granice', series: Array.from({ length: SEGMENTS + 1 }, (_, g) => ({ key: `e${g}`, points: [[sx(g * segW), sBot, 0.01], [sx(g * segW), sTop, 0.01]], color: 'ink', width: 1.5 } as LineSeries)) },
    { kind: 'blocks', id: 'tunel-sesje', shape: 'sphere', items: o.x.map((xv, i) => ({ key: `q${i}`, pos: [sx(xv), stripY, 0.05], size: 0.18, color: 'blue', tags: ['sesja'] } as BlockItem)) },
    { kind: 'labels', id: 'tunel-podpisy', items: [
      { key: 'we', pos: [sx(0), lblY, 0], text: 'wejście', style: 'muted', anchor: 'left' },
      { key: 'sr', pos: [sx(TUNNEL_M / 2), lblY, 0], text: 'środek', style: 'muted', anchor: 'center' },
      { key: 'wy', pos: [sx(TUNNEL_M), lblY, 0], text: 'wyjście', style: 'muted', anchor: 'right' },
    ] },
  ];

  const [lx, grayY] = U(362, 46);
  const [, measY] = U(362, 66);
  const labels: LabelItem[] = [
    { key: 'szary', pos: [lx, grayY, 0], text: o.gray, style: 'muted', anchor: 'right', tags: ['korelacje'] },
    { key: 'miara', pos: [lx, measY, 0], text: o.measure?.text ?? 'eta kwadrat', style: 'value', color: o.measure?.color ?? 'ink', anchor: 'right', opacity: o.measure ? 1 : 0, tags: ['miara'] },
  ];
  return [
    ...p.actors,
    { kind: 'blocks', id: 'tunel-slady', shape: 'sphere', items: ghosts },
    { kind: 'lines', id: 'tunel-rozklad', series },
    ...tunnel,
    { kind: 'labels', id: 'tunel-odczyty', items: labels },
  ];
}

// ───────────────────────────── mały histogram r z tasowań (pas BOTTOM, kroki 2–3) ─────────────────────────────

const R_BINS = 40;

export function rHistogram(values: Float64Array | null, obs: number, opacity: number): ActorSpec[] {
  const [x0, axisY] = U(40, 560);
  const [x1, top] = U(330, 395);
  const [, titleY] = U(40, 372);
  const sx = linearScale([-1, 1], [x0, x1]);
  const counts = values ? binCounts(values, { min: -1, max: 1, bins: R_BINS }) : new Array<number>(R_BINS).fill(0);
  const peak = Math.max(1, ...counts);
  const w = (x1 - x0) / R_BINS;
  const items: BlockItem[] = counts.map((c, i) => {
    const hh = Math.max(((top - axisY) * c) / peak, 0.001);
    return { key: `r${i}`, pos: [x0 + (i + 0.5) * w, axisY + hh / 2, 0], size: [w * 0.9, hh, 0.02], color: 'blueSoft', opacity: c > 0 ? 0.85 * opacity : 0, tags: ['tasowania-r'] };
  });
  const ox = sx(obs);
  return [
    { ...valueAxis('r-tasowania-os', [-1, 1], x0, x1, axisY, '', (v) => fmtNum(v, 1), 5), opacity },
    { kind: 'blocks', id: 'r-tasowania', shape: 'box', items },
    { kind: 'lines', id: 'r-tasowania-wynik', series: [{ key: 'obs', points: [[ox, axisY, 0.03], [ox, top + 0.2, 0.03]], color: 'neutral', width: 3, opacity, tags: ['korelacje'] }] },
    { kind: 'labels', id: 'r-tasowania-podpisy', items: [
      { key: 'tytul', pos: [x0, titleY, 0], text: `r z ${fmtInt(values?.length ?? 0)} tasowań`, style: 'title', anchor: 'left', opacity },
      { key: 'obs', pos: [ox + 0.15, top + 0.05, 0], text: `r = ${fmtFixed(obs, 3)}`, style: 'value', color: 'neutral', anchor: 'left', opacity, tags: ['korelacje'] },
    ] },
  ];
}

// ───────────────────────────── 95. percentyl na histogramie szablonu ─────────────────────────────

export function q95Marker(r: TestResult, q95: number, opacity: number): ActorSpec[] {
  const f = nullFrame(etaNull, r, BANDS.bottom);
  const x = f.x(Math.min(1, Math.max(0, q95)));
  const y = f.axisY + (f.top - f.axisY) * 0.62;
  return [
    { kind: 'lines', id: 'percentyl-95', series: [{ key: 'q', points: [[x, f.axisY, 0.03], [x, y + 0.25, 0.03]], color: 'blue', width: 2, dashed: true, opacity, tags: ['percentyl'] }] },
    { kind: 'labels', id: 'percentyl-95-podpis', items: [{ key: 'q', pos: [x + 0.1, y + 0.35, 0], text: `${fmtPct(LEVEL)} tasowań < ${fmtFixed(q95, 3)}`, style: 'value', color: 'blue', anchor: 'left', opacity, tags: ['percentyl'] }] },
  ];
}
