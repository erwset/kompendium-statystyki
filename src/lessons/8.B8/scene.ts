/**
 * Lekcja 8.B8 — kluczowy obraz karty:
 *   TOP    — dwa schodki (niebieski build 1.4 = przed, pomarańczowy build 1.5 = po), odcinek D (accent), budżet 60 kl./s,
 *   MIDDLE — pas różnicy schodków (1.4 − 1.5) jako cienkie słupki co 1 ms; największe podświetlone (accent),
 *   BOTTOM — kreska granicy 5% na osi histogramu tasowań (histogram rysuje szablon).
 * Te same funkcje rysują piaskownicę i pokazy pułapek (inny pas i kamera).
 */
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import { BANDS, valueAxis, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { ALPHA, BUDGET_MS, BUILDS, FPS, countAtMost, ksScan } from './model';

/** Oś histogramu tasowań: 48 przedziałów po 1/60, każda możliwa wartość D (co 0,05) w dolnej ćwiartce swojego przedziału. */
export const SIM_DOMAIN: [number, number] = [-1 / 240, 48 / 60 - 1 / 240];

/** Dziedzina osi czasu: co najmniej 10–45 ms, rozszerzana co 5 ms. */
export function domainOf(...groups: Array<ArrayLike<number>>): [number, number] {
  let lo = 10;
  let hi = 45;
  for (const g of groups) for (let i = 0; i < g.length; i++) {
    lo = Math.min(lo, Math.floor(g[i] / 5) * 5);
    hi = Math.max(hi, Math.ceil(g[i] / 5) * 5);
  }
  return [lo, hi];
}

export interface ChartOptions {
  band: Band;
  /** Pas różnicy schodków (bez — bez słupków). */
  diffBand?: Band;
  id?: string;
  /** Linia przesuwana po osi (animacja kroku 2) i słupki tylko do niej; null — wszystkie słupki. */
  sweep?: number | null;
  /** Krycie słupków różnicy i odcinka D. */
  bars?: number;
  dMark?: number;
  /** Krycie kreski budżetu 60 kl./s. */
  budget?: number;
  names?: [string, string];
  axisTitle?: string;
  /** Tytuł osi pionowej (domyślnie „odsetek sesji ≤ x”). */
  yTitle?: string;
}

/** Schodki dwóch grup z odcinkiem D, budżetem i (opcjonalnie) pasem różnicy. */
export function ecdfChart(a: ArrayLike<number>, b: ArrayLike<number>, o: ChartOptions): ActorSpec[] {
  const id = o.id ?? 'ks';
  const band = o.band;
  const domain = domainOf(a, b);
  const s = ksScan(a, b);
  const sa = Float64Array.from(a).sort();
  const sb = Float64Array.from(b).sort();
  const px0 = band.x0 + 0.95;
  const x = linearScale(domain, [px0, band.x1]);
  const axisY = band.y0 + 0.9;
  const yTop = band.y1 - 0.75;
  const y = (p: number): number => axisY + p * (yTop - axisY);
  const stairs = (xs: Float64Array, key: string, color: 'blue' | 'orange'): LineSeries => {
    const pts: Vec3[] = [[x(domain[0]), y(0), 0.02]];
    let prev = 0;
    for (let k = 0; k < xs.length; k++) {
      if (k + 1 < xs.length && xs[k + 1] === xs[k]) continue;
      const f = (k + 1) / xs.length;
      pts.push([x(xs[k]), y(prev), 0.02], [x(xs[k]), y(f), 0.02]);
      prev = f;
    }
    pts.push([x(domain[1]), y(prev), 0.02]);
    return { key, points: pts, color, width: 3, tags: [key] };
  };
  const loc = s.locations[0] ?? domain[0];
  const after = s.points.find((p) => p.x > loc)?.x ?? loc;
  const xd = x((loc + after) / 2);
  const fa = countAtMost(sa, loc) / sa.length;
  const fb = countAtMost(sb, loc) / sb.length;
  const dOp = o.dMark ?? 1;
  const budgetOp = o.budget ?? 1;
  const series: LineSeries[] = [
    { key: 'g05', points: [[px0, y(0.5), 0], [band.x1, y(0.5), 0]], color: 'grid', width: 1 },
    { key: 'g1', points: [[px0, y(1), 0], [band.x1, y(1), 0]], color: 'grid', width: 1 },
    { key: 'yaxis', points: [[px0, axisY, 0], [px0, y(1.05), 0]], color: 'muted', width: 1 },
    stairs(sa, 'a', 'blue'),
    stairs(sb, 'b', 'orange'),
    { key: 'budget', points: [[x(BUDGET_MS), axisY, 0.01], [x(BUDGET_MS), y(1.05), 0.01]], color: 'ink', width: 2, dashed: true, opacity: budgetOp, tags: ['budzet'] },
    { key: 'd', points: [[xd, y(Math.min(fa, fb)), 0.05], [xd, y(Math.max(fa, fb)), 0.05]], color: 'accent', width: 5, opacity: dOp, tags: ['wynik'] },
    { key: 'sweep', points: [[x(o.sweep ?? domain[0]), axisY, 0.04], [x(o.sweep ?? domain[0]), y(1.05), 0.04]], color: 'ink', width: 2, opacity: o.sweep == null ? 0 : 1 },
  ];
  const [nameA, nameB] = o.names ?? [`build ${BUILDS[0]} (przed)`, `build ${BUILDS[1]} (po)`];
  const labels: LabelItem[] = [
    { key: 'ytitle', pos: [band.x0, band.y1 - 0.05, 0], text: o.yTitle ?? 'odsetek sesji ≤ x', style: 'title', anchor: 'left', keepLit: true },
    { key: 't05', pos: [px0 - 0.08, y(0.5), 0], text: fmtNum(0.5), style: 'muted', anchor: 'right' },
    { key: 't1', pos: [px0 - 0.08, y(1), 0], text: fmtNum(1), style: 'muted', anchor: 'right' },
    { key: 'nameA', pos: [band.x1, y(0.42), 0], text: nameA, style: 'normal', color: 'blue', anchor: 'right', tags: ['a'] },
    { key: 'nameB', pos: [band.x1, y(0.2), 0], text: nameB, style: 'normal', color: 'orange', anchor: 'right', tags: ['b'] },
    { key: 'budget', pos: [x(BUDGET_MS) + 0.08, y(0.08), 0], text: `${fmtNum(BUDGET_MS)} ms = ${fmtNum(FPS)} kl./s`, style: 'muted', anchor: 'left', opacity: budgetOp, tags: ['budzet'] },
    { key: 'd', pos: [xd + 0.1, y(Math.max(fa, fb)) + 0.3, 0], text: `D = ${fmtFixed(s.d, 2)}`, style: 'value', color: 'accent', anchor: 'left', opacity: dOp, tags: ['wynik'] },
  ];
  const actors: ActorSpec[] = [
    { kind: 'lines', id: `${id}-lines`, series },
    valueAxis(`${id}-axis`, domain, px0, band.x1, axisY, o.axisTitle ?? 'czas klatki sesji (ms)'),
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
  if (o.diffBand) actors.push(...diffBars(sa, sb, s.d, domain, x, o.diffBand, id, o.sweep ?? null, o.bars ?? 1));
  return actors;
}

/** Pas różnicy schodków: słupek co 1 ms (odsetek 1.4 ≤ x − odsetek 1.5 ≤ x); największe |różnice| w kolorze accent. */
function diffBars(sa: Float64Array, sb: Float64Array, d: number, domain: [number, number], x: (v: number) => number, band: Band, id: string, sweep: number | null, op: number): ActorSpec[] {
  const m = sa.length;
  const n = sb.length;
  const zeroY = band.y0 + 0.9;
  const room = band.y1 - 0.75 - zeroY;
  const grid: Array<{ v: number; gap: number }> = [];
  for (let v = domain[0]; v <= domain[1]; v++) grid.push({ v, gap: countAtMost(sa, v) * n - countAtMost(sb, v) * m });
  const maxGap = Math.max(...grid.map((g) => Math.abs(g.gap)));
  const scale = room / Math.max(0.35, d, maxGap / (m * n));
  const w = Math.max(0.06, (x(domain[0] + 1) - x(domain[0])) * 0.45);
  const items: BlockItem[] = grid.map((g, k) => {
    const val = g.gap / (m * n);
    const shown = sweep === null || g.v <= sweep;
    const hh = Math.max(Math.abs(val) * scale, 0.001);
    const top = maxGap > 0 && Math.abs(g.gap) === maxGap;
    return {
      key: `r${k}`,
      pos: [x(g.v), zeroY + (val >= 0 ? hh / 2 : -hh / 2), 0],
      size: [w, shown ? hh : 0.001, 0.05],
      color: top ? 'accent' : val >= 0 ? 'blueSoft' : 'orangeSoft',
      opacity: shown && val !== 0 ? op : 0,
      tags: top ? ['wynik'] : ['roznica'],
      info: `${fmtNum(g.v)} ms: ${fmtFixed(val, 2)}`,
    };
  });
  return [
    { kind: 'blocks', id: `${id}-diff`, shape: 'box', items },
    { kind: 'lines', id: `${id}-zero`, series: [{ key: 'zero', points: [[x(domain[0]), zeroY, 0], [x(domain[1]), zeroY, 0]], color: 'muted', width: 1 }] },
    { kind: 'labels', id: `${id}-diff-labels`, items: [{ key: 'title', pos: [band.x0, band.y1 - 0.2, 0], text: `odstęp: build ${BUILDS[0]} − build ${BUILDS[1]}`, style: 'title', anchor: 'left', keepLit: true }] },
  ];
}

/** Kreska granicy 5% na osi histogramu tasowań (pas BOTTOM szablonu, oś własna symulacji). */
export function criticalMark(d: number, opacity: number, band: Band = BANDS.bottom): ActorSpec[] {
  const x = linearScale(SIM_DOMAIN, [band.x0, band.x1]);
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 1.6;
  return [
    { kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[x(d), axisY, 0.03], [x(d), top + 0.3, 0.03]], color: 'ink', width: 2, dashed: true, opacity, tags: ['granica'] }] },
    { kind: 'labels', id: 'granica-labels', items: [{ key: 'g', pos: [x(d) + 0.12, axisY + 0.62 * (top - axisY), 0], text: `granica ${fmtPct(ALPHA)}: ${fmtFixed(d, 2)}`, style: 'value', anchor: 'left', opacity, tags: ['granica'] }] },
  ];
}
