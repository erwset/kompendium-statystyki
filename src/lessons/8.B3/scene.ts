/**
 * Lekcja 8.B3 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — dwa rzędy klocków-sesji (niebieski przed, pomarańczowy po), znaczniki średnich, klamra różnicy, wąsy ± błąd standardowy,
 *   MIDDLE — „sygnał przez szum”: dwa prostopadłe odcinki szumu składają się w przeciwprostokątną (błąd standardowy różnicy),
 *            obok odcinek sygnału z podziałką co jeden szum — ile szumów mieści się w sygnale.
 * Pas BOTTOM (świat bez efektu) rysuje szablon.
 */
import { lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtNum } from '../../engine/format';
import { BANDS, dotRows, type Band } from '../../engine/testCard';
import type { ActorSpec, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { BUILDS, meanOf } from './model';

export const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;

export interface Noise {
  se1: number;
  se2: number;
  signal: number;
}

export function noiseOf(before: ArrayLike<number>, after: ArrayLike<number>): Noise {
  const v = (xs: ArrayLike<number>): number => {
    const m = meanOf(xs);
    let ss = 0;
    for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
    return ss / (xs.length - 1);
  };
  return { se1: Math.sqrt(v(before) / before.length), se2: Math.sqrt(v(after) / after.length), signal: meanOf(after) - meanOf(before) };
}

/** Dziedzina osi wartości: okrągłe granice co 2 ms, co najmniej 10–32 ms. */
export function domainOf(...groups: Array<ArrayLike<number>>): [number, number] {
  let lo = 10;
  let hi = 32;
  for (const g of groups) for (let i = 0; i < g.length; i++) {
    lo = Math.min(lo, Math.floor(g[i] / 2) * 2);
    hi = Math.max(hi, Math.ceil(g[i] / 2) * 2);
  }
  return [lo, hi];
}

export interface DataBandOptions {
  marks: boolean;
  whiskers: boolean;
  band?: Band;
  id?: string;
}

/** Rzędy sesji ze znacznikami średnich, klamrą różnicy i wąsami ± błąd standardowy średniej. */
export function dataBand(before: ArrayLike<number>, after: ArrayLike<number>, o: DataBandOptions): ActorSpec[] {
  const id = o.id ?? 'dane';
  const band = o.band ?? BANDS.top;
  const rows = dotRows({
    id,
    groups: [
      { values: before, color: 'blue', name: `przed (build ${BUILDS[0]})` },
      { values: after, color: 'orange', name: `po (build ${BUILDS[1]})` },
    ],
    domain: domainOf(before, after),
    band,
    axisTitle: 'średni czas klatki sesji (ms)',
  });
  const n = noiseOf(before, after);
  const means = [meanOf(before), meanOf(after)];
  const ses = [n.se1, n.se2];
  const colors = ['blue', 'orange'] as const;
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  means.forEach((m, g) => {
    const x = rows.x(m);
    const top = rows.rowTop[g] + 0.25;
    series.push({ key: `mean${g}`, points: [[x, rows.rowBase[g] - 0.1, 0.05], [x, top, 0.05]], color: 'ink', width: 3, opacity: o.marks ? 1 : 0, tags: [`srednia${g}`] });
    const wy = top + 0.15;
    series.push({ key: `whisk${g}`, points: [[rows.x(m - ses[g]), wy, 0.06], [rows.x(m + ses[g]), wy, 0.06]], color: colors[g], width: 4, opacity: o.whiskers ? 1 : 0, tags: [`szum${g}`] });
  });
  // średnie i różnica w jednym podpisie u góry pasa (podpisy przy znacznikach nachodziłyby na nazwy rzędów)
  const summary = o.whiskers
    ? `${fmtNum(means[0], 1)} ± ${fmtFixed(ses[0], 2)} → ${fmtNum(means[1], 1)} ± ${fmtFixed(ses[1], 2)} ms`
    : `średnie ${fmtNum(means[0], 1)} → ${fmtNum(means[1], 1)} ms`;
  labels.push({ key: 'means', pos: [band.x1, band.y1 + 0.2, 0], text: summary, style: 'value', anchor: 'right', opacity: o.marks ? 1 : 0, tags: ['srednia0', 'srednia1'] });
  const by = rows.rowBase[0] - 0.35;
  series.push({ key: 'signal', points: [[rows.x(means[0]), by, 0.07], [rows.x(means[1]), by, 0.07]], color: 'accent', width: 4, opacity: o.marks ? 1 : 0, tags: ['sygnal'] });
  labels.push({ key: 'signal', pos: [band.x1, by, 0], text: `różnica ${fmtFixed(n.signal, 1)} ms`, style: 'value', color: 'accent', anchor: 'right', opacity: o.marks ? 1 : 0, tags: ['sygnal'] });
  return [...rows.actors, { kind: 'lines', id: `${id}-marks`, series }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

export interface TriangleOptions {
  /** 0 = odcinki szumu ułożone w jedną linię (suma), 1 = prostopadle (trójkąt). */
  fold: number;
  /** Krycie przeciwprostokątnej i sygnału. */
  hyp: number;
  signal: number;
  /** Krycie podziałki „ile szumów”. */
  count: number;
  band?: Band;
  id?: string;
  /** Jednostek sceny na 1 ms. */
  scale?: number;
  /** Miejsca po przecinku w podpisie szumu różnicy (domyślnie 3). */
  seDigits?: number;
}

/** Trójkąt szumów i odcinek sygnału z podziałką co jeden błąd standardowy różnicy. */
export function triangle(n: Noise, o: TriangleOptions): ActorSpec[] {
  const id = o.id ?? 'tri';
  const band = o.band ?? BANDS.middle;
  const k = o.scale ?? 2;
  const ox = band.x0 + 0.3;
  const oy = band.y0 + 0.75;
  const a = n.se1 * k;
  const b = n.se2 * k;
  const ang = (Math.PI / 2) * o.fold;
  const c: Vec3 = [ox + a, oy, 0];
  const d: Vec3 = [c[0] + b * Math.cos(ang), oy + b * Math.sin(ang), 0];
  const se = Math.hypot(n.se1, n.se2);
  // sygnał na prawo od trójkąta (za podpisem drugiego odcinka), podpis szumu różnicy nad trójkątem
  const sx0 = ox + Math.max(a + b * Math.cos(ang), a) + 2.0;
  const sy = oy + 0.5;
  const len = Math.abs(n.signal) * k;
  const series: LineSeries[] = [
    { key: 'a', points: [[ox, oy, 0], c], color: 'blue', width: 5, tags: ['szum0'] },
    { key: 'b', points: [c, d], color: 'orange', width: 5, tags: ['szum1'] },
    { key: 'h', points: [[ox, oy, 0.01], d], color: 'ink', width: 3, opacity: o.hyp, tags: ['szum'] },
    { key: 's', points: [[sx0, sy, 0], [sx0 + len, sy, 0]], color: 'accent', width: 5, opacity: o.signal, tags: ['sygnal'] },
  ];
  const ticks = Math.floor(Math.abs(n.signal) / se);
  for (let i = 0; i <= 6; i++) {
    const x = sx0 + Math.min(i * se * k, len);
    series.push({ key: `tick${i}`, points: [[x, sy - 0.3, 0.02], [x, sy + 0.3, 0.02]], color: 'ink', width: 2, opacity: i <= ticks ? o.count : 0 });
  }
  const scaleY = band.y0 + 0.2;
  series.push({ key: 'scale', points: [[sx0, scaleY, 0], [sx0 + k, scaleY, 0]], color: 'muted', width: 3 });
  const labels: LabelItem[] = [
    { key: 'a', pos: [ox + a / 2, oy - 0.45, 0], text: fmtFixed(n.se1, 2), style: 'value', color: 'blue', anchor: 'center', tags: ['szum0'] },
    { key: 'b', pos: [lerp(c[0], d[0], 0.5) + 0.2, lerp(c[1], d[1], 0.5) + (o.fold > 0.5 ? 0 : 0.45), 0], text: fmtFixed(n.se2, 2), style: 'value', color: 'orange', anchor: 'left', tags: ['szum1'] },
    { key: 'h', pos: [ox, Math.max(Math.max(d[1], oy + b) + 0.6, sy + 1.52), 0], text: `szum różnicy ${fmtFixed(se, o.seDigits ?? 3)}`, style: 'value', anchor: 'left', opacity: o.hyp, tags: ['szum'] },
    { key: 's', pos: [sx0, sy + 0.72, 0], text: `sygnał ${fmtFixed(Math.abs(n.signal), 1)} ms`, style: 'value', color: 'accent', anchor: 'left', opacity: o.signal, tags: ['sygnal'] },
    { key: 'count', pos: [sx0 + len + 0.1, sy, 0], text: `= ${fmtFixed(Math.abs(n.signal) / se, 2)} szumu`, style: 'value', anchor: 'left', opacity: o.count, tags: ['t'] },
    { key: 'scale', pos: [sx0 + k + 0.1, scaleY, 0], text: 'skala: 1 ms', style: 'muted', anchor: 'left' },
    { key: 'title', pos: [band.x1, band.y1 - 0.3, 0], text: 'sygnał przez szum', style: 'title', anchor: 'right', keepLit: true },
  ];
  return [{ kind: 'lines', id: `${id}-lines`, series }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

/** Klatka animacji składania szumów (krok 3): najpierw obrót drugiego odcinka, potem przeciwprostokątna. */
export function foldFrame(n: Noise, t: number): ActorSpec[] {
  return triangle(n, { fold: phase(t, 0.1, 0.7), hyp: phase(t, 0.65, 1), signal: 0, count: 0 });
}
