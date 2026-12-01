/**
 * Lekcja 8.B9 — sceny: pas TOP (dwa paski kropek-sesji z medianą, p95 i wymaganiem 27 ms), pas MIDDLE (histogram różnic p95
 * z bootstrapu z przedziałem), słupki odsetków alarmów (pułapki). Pas BOTTOM (tasowanie) rysuje szablon karty.
 * Wszyscy aktorzy są zawsze obecni (to, czego jeszcze nie widać, ma przezroczystość 0) — stałe id między krokami.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { binCounts, linearScale } from '../../engine/scales';
import { valueAxis, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { percentileSorted } from '../../stats/describe';
import { BUILDS, REQ_MS, r2, sortAsc } from './model';

/** Wartość p z jednym znakiem relacji: „p < 0,001” albo „p ≈ 0,013” / „p = 0,635”. */
export const pText = (p: number, rel: '=' | '≈' = '≈'): string => (p < 0.001 ? 'p < 0,001' : `p ${rel} ${fmtP(p)}`);

export const DATA_DOMAIN: [number, number] = [12, 36];
export const BOOT_DOMAIN: [number, number] = [-2, 7];
const BINS = 36;
const GOLD = 0.618034;

export const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
export const groupName = (g: 0 | 1): string => (g === 0 ? `build ${BUILDS[0]} przed` : `build ${BUILDS[1]} po`);

export interface StripOpts {
  before: ArrayLike<number>;
  after: ArrayLike<number>;
  band: Band;
  /** Percentyl znaczników (95 w krokach). */
  p: number;
  /** Kreski mediany i percentyla. */
  marks: boolean;
  /** Kropki powyżej percentyla powiększone. */
  big: boolean;
  /** Przedziały percentyla każdej grupy (6.7), null = ukryte. */
  ci: [[number, number], [number, number]] | null;
  /** Wskaźnik na k-tej (od 0) posortowanej sesji obu grup (animacja miejsca); null = ukryty. */
  pointer: number | null;
  /** Kreska wymagania 27 ms. */
  requirement?: boolean;
}

/** Dwa paski kropek-sesji (niebieski przed, pomarańczowy po) nad wspólną osią czasu klatki. */
export function stripActors(o: StripOpts): ActorSpec[] {
  const { band } = o;
  const x = linearScale(DATA_DOMAIN, [band.x0, band.x1]);
  const cx = (v: number): number => x(Math.min(DATA_DOMAIN[1], Math.max(DATA_DOMAIN[0], v)));
  const axisY = band.y0 + 0.9;
  const rowsBottom = axisY + 0.25;
  const rowsTop = band.y1 - 0.6;
  const total = (rowsTop - rowsBottom) / 2;
  const dh = total - 0.5;
  const items: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  ([o.before, o.after] as const).forEach((xs, g) => {
    const color: Color = g === 0 ? 'blue' : 'orange';
    const base = rowsBottom + (1 - g) * total;
    const sorted = sortAsc(xs);
    const pct = percentileSorted(sorted, o.p);
    const med = percentileSorted(sorted, 50);
    for (let i = 0; i < xs.length; i++) {
      const big = o.big && xs[i] > pct;
      const size = big ? 0.22 : 0.12;
      items.push({ key: `s${g}-${i}`, pos: [cx(xs[i]), base + 0.1 + ((i * GOLD) % 1) * (dh - 0.2), 0], size: [size, size, size], color, tags: [`grupa${g}`], info: `${groupName(g as 0 | 1)}: ${fmtNum(xs[i], 2)} ms` });
    }
    const mark = o.marks ? 1 : 0;
    series.push(
      { key: `med${g}`, points: [[cx(med), base - 0.05, 0.05], [cx(med), base + 0.45 * dh, 0.05]], color: 'ink', width: 3, opacity: mark, tags: ['mediana'] },
      { key: `pct${g}`, points: [[cx(pct), base - 0.12, 0.05], [cx(pct), base + dh + 0.1, 0.05]], color, width: 4, opacity: mark, tags: ['p95'] },
    );
    const k = o.pointer ?? 0;
    series.push({ key: `ptr${g}`, points: [[cx(sorted[Math.min(k, sorted.length - 1)]), base - 0.12, 0.06], [cx(sorted[Math.min(k, sorted.length - 1)]), base + dh + 0.1, 0.06]], color: 'accent', width: 3, opacity: o.pointer === null ? 0 : 1 });
    const ci = o.ci ? o.ci[g] : [pct, pct];
    const ciY = base + dh + 0.2;
    series.push({ key: `ci${g}`, points: [[cx(ci[0]), ciY, 0.06], [cx(ci[1]), ciY, 0.06]], color: 'accent', width: 3, opacity: o.ci ? 1 : 0, tags: ['przedzial'] });
    const text = o.pointer !== null ? `miejsce ${fmtInt(Math.min(k, sorted.length - 1) + 1)} (build ${BUILDS[g]})` : o.marks ? `${groupName(g as 0 | 1)}: p${o.p} ${fmtFixed(r2(pct), 2)}` : groupName(g as 0 | 1);
    labels.push({ key: `name${g}`, pos: [band.x0, base + total - 0.22, 0], text, style: 'title', color, anchor: 'left', keepLit: true });
  });
  const req = o.requirement ?? true;
  series.push({ key: 'req', points: [[cx(REQ_MS), axisY, 0.04], [cx(REQ_MS), rowsTop + 0.15, 0.04]], color: 'ink', width: 2, dashed: true, opacity: req ? 0.8 : 0, tags: ['wymaganie'] });
  labels.push({ key: 'req', pos: [cx(REQ_MS) + 0.12, band.y1 - 0.25, 0], text: `wymaganie ${fmtInt(REQ_MS)} ms`, style: 'muted', anchor: 'left', opacity: req ? 1 : 0, tags: ['wymaganie'] });
  return [
    { kind: 'blocks', id: 'dane-kropki', shape: 'sphere', items },
    valueAxis('dane-os', DATA_DOMAIN, band.x0, band.x1, axisY, 'czas klatki sesji (ms)', (v) => fmtNum(v)),
    { kind: 'lines', id: 'dane-kreski', series },
    { kind: 'labels', id: 'dane-podpisy', items: labels },
  ];
}

export interface HistOpts {
  dist: ArrayLike<number>;
  /** Ile pierwszych losowań pokazać (0 = histogram ukryty). */
  count: number;
  band: Band;
  domain?: [number, number];
  /** Przedział (bez = ukryty) i jego widoczność. */
  lower: number;
  upper: number;
  showIv: boolean;
  /** Tytuł bez liczby losowań, np. „bootstrap: różnice p95”. */
  title: string;
  color?: Color;
  /** Kreska wyniku z danych (null = bez). */
  observed?: number | null;
  /** Odmiana nazwy losowania. */
  unit?: [string, string, string];
}

/** Histogram wyników losowań z kreską zera, klamrą przedziału i licznikiem (pas MIDDLE kroków, piaskownica). */
export function histActors(o: HistOpts): ActorSpec[] {
  const { band } = o;
  const domain = o.domain ?? BOOT_DOMAIN;
  const x = linearScale(domain, [band.x0, band.x1]);
  const cx = (v: number): number => x(Math.min(domain[1], Math.max(domain[0], v)));
  const axisY = band.y0 + 0.55;
  const top = band.y1 - 1.15;
  const all = binCounts(o.dist, { min: domain[0], max: domain[1], bins: BINS });
  const shown = binCounts(o.dist, { min: domain[0], max: domain[1], bins: BINS, count: o.count });
  const peak = Math.max(1, ...all) / Math.max(1, o.dist.length);
  const k = Math.max(1, o.count);
  const w = (band.x1 - band.x0) / BINS;
  const binW = (domain[1] - domain[0]) / BINS;
  const items: BlockItem[] = shown.map((c, i) => {
    const h = Math.max(0.001, Math.min(1.1, c / k / peak) * (top - axisY));
    return { key: `h${i}`, pos: [x(domain[0] + (i + 0.5) * binW), axisY + h / 2, 0], size: [w * 0.9, h, 0.02], color: o.color ?? 'orange', opacity: o.count > 0 && c > 0 ? 0.8 : 0, tags: ['losowania'] };
  });
  const vis = o.count > 0 ? 1 : 0;
  const iv = o.showIv ? 1 : 0;
  const brY = top + 0.2;
  const obs = o.observed ?? 0;
  const series: LineSeries[] = [
    { key: 'zero', points: [[cx(0), axisY, 0.04], [cx(0), brY, 0.04]], color: 'ink', width: 2, opacity: vis, tags: ['zero'] },
    { key: 'br', points: [[cx(o.lower), brY, 0.05], [cx(o.upper), brY, 0.05]], color: 'accent', width: 3, opacity: iv, tags: ['przedzial'] },
    { key: 'brL', points: [[cx(o.lower), brY - 0.15, 0.05], [cx(o.lower), brY + 0.15, 0.05]], color: 'accent', width: 3, opacity: iv, tags: ['przedzial'] },
    { key: 'brR', points: [[cx(o.upper), brY - 0.15, 0.05], [cx(o.upper), brY + 0.15, 0.05]], color: 'accent', width: 3, opacity: iv, tags: ['przedzial'] },
    { key: 'obs', points: [[cx(obs), axisY, 0.05], [cx(obs), top, 0.05]], color: 'accent', width: 2, dashed: true, opacity: o.observed === undefined || o.observed === null ? 0 : vis, tags: ['wynik'] },
  ];
  const ivText = `${fmtFixed(o.lower, 2)} … ${fmtFixed(o.upper, 2)}`;
  // podpis klamry: po prawej, jeśli się mieści (ok. 9 px na znak ≈ 0,31 jednostki), inaczej po lewej
  const unitsPerChar = 0.31;
  const fitsRight = cx(o.upper) + 0.15 + ivText.length * unitsPerChar <= band.x1;
  const labels: LabelItem[] = [
    { key: 'title', pos: [band.x0, band.y1 - 0.15, 0], text: `${o.title}, ${fmtCount(o.count, ...(o.unit ?? ['losowanie', 'losowania', 'losowań']))}`, style: 'title', anchor: 'left', opacity: vis, keepLit: true },
    { key: 'iv', pos: [fitsRight ? cx(o.upper) + 0.15 : cx(o.lower) - 0.15, brY, 0], text: ivText, style: 'value', color: 'accent', anchor: fitsRight ? 'left' : 'right', opacity: iv, tags: ['przedzial'] },
  ];
  return [
    { kind: 'blocks', id: 'boot-slupki', shape: 'box', items },
    { ...valueAxis('boot-os', domain, band.x0, band.x1, axisY, '', (v) => fmtNum(v)), opacity: vis },
    { kind: 'lines', id: 'boot-kreski', series },
    { kind: 'labels', id: 'boot-podpisy', items: labels },
  ];
}

export interface RateBar {
  label: string;
  rate: number;
  current: boolean;
}

/** Słupki odsetka alarmów (pułapki): podpis wartości nad słupkiem, nazwa ustawienia pod nim, przerywane progi. */
export function rateBars(band: Band, bars: RateBar[], maxRate: number, refs: Array<{ value: number; label: string }>, title: string): ActorSpec[] {
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 1.1;
  const h = (r: number): number => (Math.min(r, maxRate) / maxRate) * (top - axisY);
  const right = band.x1 - 2.6; // prawy margines na podpisy progów
  const step = (right - band.x0) / bars.length;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'title', pos: [band.x0, band.y1 - 0.2, 0], text: title, style: 'title', anchor: 'left', keepLit: true }];
  bars.forEach((b, i) => {
    const cxp = band.x0 + (i + 0.5) * step;
    const hh = Math.max(0.001, h(b.rate));
    items.push({ key: `b${i}`, pos: [cxp, axisY + hh / 2, 0], size: [step * 0.55, hh, 0.05], color: b.current ? 'orange' : 'orangeSoft', tags: b.current ? ['biezace'] : [] });
    labels.push(
      { key: `v${i}`, pos: [cxp, axisY + hh + 0.3, 0], text: fmtPct(b.rate, 1), style: 'value', anchor: 'center', color: b.current ? 'orange' : 'ink' },
      { key: `n${i}`, pos: [cxp, axisY - 0.45, 0], text: b.label, style: b.current ? 'value' : 'normal', anchor: 'center' },
    );
  });
  const series: LineSeries[] = refs.map((r, i) => ({ key: `ref${i}`, points: [[band.x0, axisY + h(r.value), 0.06], [band.x1, axisY + h(r.value), 0.06]], color: i === 0 ? 'ink' : 'accent', width: 2, dashed: true }));
  refs.forEach((r, i) => labels.push({ key: `ref${i}`, pos: [band.x1, axisY + h(r.value) + 0.25, 0], text: r.label, style: 'muted', anchor: 'right' }));
  return [
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'lines', id: 'progi', series: [{ key: 'os', points: [[band.x0, axisY, 0], [band.x1, axisY, 0]], color: 'grid', width: 2 }, ...series] },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}
