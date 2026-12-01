/**
 * Lekcja 8.C4 — kluczowy obraz karty (pasy autora na szablonie karty testu):
 *   TOP    — gracze przed (niebieski) i po (pomarańczowy), nitki `ink` (poprawa) / `accent` (pogorszenie);
 *            przy odwróceniu klocki gracza zamieniają się miejscami (górny rząd zawsze „przed”), nitka zmienia kierunek;
 *            od kroku „Dowolna miara” zamiast graczy tabela trzech miar (wynik i p),
 *   MIDDLE — różnice po − przed (szare klocki) na osi z przerwą, znacznik miary `accent`; przy ucinanej odrzucone `muted`,
 *   BOTTOM — histogram miary ze wszystkich układów znaków (`blueSoft`, ogony `accent`), znacznik wyniku i lustro;
 *            od kroku symulacji pas należy do szablonu (histogram losowych odwróceń).
 * Ids aktorów i klucze stałe między krokami.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { BANDS, dotRows, valueAxis, type Band } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { BIN, BUILDS } from './model';

export const VALUE_DOMAIN: [number, number] = [15, 29];
export const threadColor = (d: number): Color => (d < 0 ? 'ink' : d > 0 ? 'accent' : 'neutral');

/** Pas TOP: rzędy przed / po z nitkami. `opacity` — przygaszenie całości (0 = niewidoczne). */
export function topBand(before: readonly number[], after: readonly number[], opacity = 1, band: Band = BANDS.top): ActorSpec[] {
  const rows = dotRows({
    id: 'gracze',
    groups: [
      { values: before, color: 'blue', name: `przed (build ${BUILDS[0]})` },
      { values: after, color: 'orange', name: `po (build ${BUILDS[1]})` },
    ],
    domain: VALUE_DOMAIN,
    band,
    axisTitle: 'średni czas klatki gracza (ms)',
  });
  const y0 = rows.rowBase[0] - 0.04;
  const y1 = rows.rowTop[1] + 0.04;
  const series: LineSeries[] = before.map((b, i) => ({
    key: `n${i}`,
    points: [[rows.x(b), y0, 0.03], [rows.x(after[i]), y1, 0.03]],
    color: threadColor(after[i] - b),
    width: after[i] - b > 1 ? 3 : 2,
    opacity,
    tags: ['nitki'],
  }));
  const fade = (a: ActorSpec): ActorSpec => {
    if (a.kind === 'blocks') return { ...a, items: a.items.map((it) => ({ ...it, opacity: opacity * (it.opacity ?? 1) })) };
    if (a.kind === 'labels') return { ...a, items: a.items.map((it) => ({ ...it, opacity: opacity * (it.opacity ?? 1) })) };
    if (a.kind === 'axis') return { ...a, opacity };
    return a;
  };
  return [...rows.actors.map(fade), { kind: 'lines', id: 'gracze-nitki', series }];
}

/** Pas TOP od kroku „Dowolna miara”: tabela trzech miar (miara · wynik · p), wybrana pogrubiona kolorem akcentu. */
export function measureTable(rows: Array<{ name: string; value: string; p: string; selected: boolean }>, opacity: number, band: Band = BANDS.top): ActorSpec {
  const cols = [band.x0, band.x0 + 5, band.x0 + 8.1];
  const items: LabelItem[] = [];
  const head = ['miara', 'wynik (ms)', 'p'];
  head.forEach((h, j) => items.push({ key: `h${j}`, pos: [cols[j], band.y1 - 0.15, 0], text: h, style: 'muted', anchor: 'left', opacity, keepLit: true }));
  rows.forEach((r, i) => {
    const y = band.y1 - 0.75 - i * 0.6;
    const color: Color = r.selected ? 'accent' : 'ink';
    [r.name, r.value, r.p].forEach((t, j) => items.push({ key: `r${i}c${j}`, pos: [cols[j], y, 0], text: t, style: 'normal', color, anchor: 'left', opacity, tags: r.selected ? ['miara'] : [] }));
  });
  return { kind: 'labels', id: 'tabela-miar', items };
}

// ───────────────────────────── oś różnic z przerwą ─────────────────────────────

const LEFT_FRAC = 0.74;
const GAP_END = 0.82;
const CORE: [number, number] = [-2, 2];

/** Lewy odcinek −2…2 (kreski co 1 ms); gdy największa różnica wychodzi za 2 ms — przerwa i odcinek od pełnego ms pod nią. */
export function axisLayout(big: number, x0: number, x1: number): { x: (v: number) => number; ticks: AxisTick[]; breakX: number | null } {
  const W = x1 - x0;
  const brk = big > CORE[1] + 0.5;
  const leftW = brk ? W * LEFT_FRAC : W;
  const [lo, hi] = CORE;
  const rLo = brk ? Math.floor(big) : 0;
  const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
  const x = (v: number): number => {
    if (!brk || v <= hi) return x0 + ((clamp(v, lo, hi) - lo) / (hi - lo)) * leftW;
    if (v < rLo) return x0 + leftW + ((v - hi) / (rLo - hi)) * W * (GAP_END - LEFT_FRAC);
    return x0 + W * GAP_END + clamp(v - rLo, 0, 1) * W * (1 - GAP_END);
  };
  const ticks: AxisTick[] = [];
  for (let v = lo; v <= hi; v++) ticks.push({ t: Math.min(1, Math.max(0, (x(v) - x0) / W)), label: fmtNum(v, 0) });
  if (brk) for (const v of [rLo, rLo + 1]) ticks.push({ t: Math.min(1, Math.max(0, (x(v) - x0) / W)), label: fmtNum(v, 0) });
  return { x, ticks, breakX: brk ? x0 + W * ((LEFT_FRAC + GAP_END) / 2) : null };
}

export interface DiffRowOptions {
  /** Wartość miary (znacznik `accent`). */
  marker: number;
  /** Indeksy par odrzuconych przez miarę (przygaszone) i wyróżnionych (odwrócone w kroku 3). */
  muted?: readonly number[];
  marked?: readonly number[];
  /** Największa różnica do układu osi (stała w animacji). */
  big: number;
  title: string;
  summary: string;
  band?: Band;
}

const DOT = 0.26;
const PITCH = 0.28;

/** Pas MIDDLE: klocki różnic na osi (stałe klucze `r<para>`), znacznik miary, przerwa osi. */
export function diffRow(diffs: readonly number[], o: DiffRowOptions): ActorSpec[] {
  const band = o.band ?? BANDS.middle;
  const ax0 = band.x0 + 0.3;
  const ax1 = band.x1 - 0.2;
  const lay = axisLayout(o.big, ax0, ax1);
  const axisY = band.y0 + 1.05;
  const level = new Map<number, number>();
  const items: BlockItem[] = diffs.map((d, i) => {
    const col = Math.round((lay.x(d) - ax0) / PITCH);
    const l = level.get(col) ?? 0;
    level.set(col, l + 1);
    const muted = o.muted?.includes(i) ?? false;
    const color: Color = muted ? 'muted' : o.marked?.includes(i) ? 'ink' : 'neutral';
    const pos: Vec3 = [lay.x(d), axisY + 0.04 + DOT / 2 + l * (DOT + 0.03), 0];
    return { key: `r${i}`, pos, size: [DOT, DOT, 0.1], color, opacity: muted ? 0.45 : 1, tags: muted ? ['odrzucone'] : ['roznica'], info: `gracz ${fmtInt(i + 1)}: ${fmtNum(d, 2)} ms` };
  });
  const mx = lay.x(o.marker);
  const series: LineSeries[] = [
    { key: 'zero', points: [[lay.x(0), axisY, 0.04], [lay.x(0), axisY + 0.95, 0.04]], color: 'ink', width: 2, dashed: true },
    { key: 'miara', points: [[mx, axisY - 0.05, 0.06], [mx, axisY + 1.0, 0.06]], color: 'accent', width: 3, tags: ['miara'] },
  ];
  const bx = lay.breakX ?? ax0;
  for (const k of [0, 1]) {
    const x = bx + (k - 0.5) * 0.2;
    series.push({ key: `przerwa${k}`, points: [[x - 0.07, axisY - 0.18, 0.05], [x + 0.07, axisY + 0.18, 0.05]], color: 'ink', width: 3, opacity: lay.breakX === null ? 0 : 1 });
  }
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [band.x0, band.y1 - 0.12, 0], text: o.title, style: 'title', anchor: 'left', keepLit: true },
    { key: 'miara', pos: [band.x1, band.y1 - 0.12, 0], text: o.summary, style: 'normal', color: 'accent', anchor: 'right', tags: ['miara'] },
  ];
  return [
    { kind: 'blocks', id: 'roznice-blocks', shape: 'box', items },
    { kind: 'axis', id: 'roznice-axis', from: [ax0, axisY, 0], to: [ax1, axisY, 0], ticks: lay.ticks },
    { kind: 'lines', id: 'roznice-marks', series },
    { kind: 'labels', id: 'roznice-labels', items: labels },
  ];
}

// ───────────────────────────── histogram układów ─────────────────────────────

export interface HistOptions {
  band?: Band;
  domain: [number, number];
  /** Ile pierwszych wartości pokazać (animacja). */
  count: number;
  obs: number;
  eps: number;
  title: string;
  axisTitle: string;
  /** Podpis po prawej (licznik, p). */
  note: string;
  binWidth?: number;
  /** Liczebność odpowiadająca pełnej wysokości (domyślnie największy koszyk wszystkich wartości — histogram rośnie bez skakania skali). */
  peak?: number;
  /** Krycie całości (0 — pas przejął histogram symulacji szablonu; aktorzy zostają, żeby nie migać). */
  opacity?: number;
}

/** Histogram miary (koszyki szerokości BIN): część niebędąca skrajną `blueSoft`, skrajna `accent` (nad nią); znacznik wyniku i lustro. */
export function histActors(values: ArrayLike<number>, o: HistOptions): ActorSpec[] {
  const band = o.band ?? BANDS.bottom;
  const bw = o.binWidth ?? BIN;
  const [d0, d1] = o.domain;
  const bins = Math.round((d1 - d0) / bw);
  const W = band.x1 - band.x0;
  const x = (v: number): number => band.x0 + ((v - d0) / (d1 - d0)) * W;
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 1.6;
  const all = new Float64Array(bins);
  const calm = new Float64Array(bins);
  const tail = new Float64Array(bins);
  const far = Math.abs(o.obs) - o.eps;
  for (let i = 0; i < values.length; i++) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor((values[i] - d0) / bw)));
    all[b]++;
    if (i < o.count) {
      if (Math.abs(values[i]) >= far) tail[b]++;
      else calm[b]++;
    }
  }
  const peak = o.peak ?? Math.max(1, ...all);
  const op = o.opacity ?? 1;
  const h = (c: number): number => (c / peak) * (top - axisY);
  const w = (W / bins) * 0.9;
  const items: BlockItem[] = [];
  for (let b = 0; b < bins; b++) {
    const cx = x(d0 + (b + 0.5) * bw);
    const hc = Math.max(h(calm[b]), 0.001);
    const ht = Math.max(h(tail[b]), 0.001);
    items.push({ key: `c${b}`, pos: [cx, axisY + hc / 2, 0], size: [w, hc, 0.05], color: 'blueSoft', opacity: calm[b] > 0 ? 0.9 * op : 0 });
    items.push({ key: `t${b}`, pos: [cx, axisY + h(calm[b]) + ht / 2, 0], size: [w, ht, 0.05], color: 'accent', opacity: tail[b] > 0 ? 0.9 * op : 0, tags: ['ogon'] });
  }
  const clampX = (v: number): number => Math.min(band.x1, Math.max(band.x0, x(v)));
  const markTop = top + 0.35;
  const series: LineSeries[] = [
    { key: 'obs', points: [[clampX(o.obs), axisY, 0.02], [clampX(o.obs), markTop, 0.02]], color: 'accent', width: 3, opacity: op, tags: ['wynik'] },
    { key: 'mirror', points: [[clampX(-o.obs), axisY, 0.02], [clampX(-o.obs), markTop, 0.02]], color: 'accent', width: 2, dashed: true, opacity: Math.abs(o.obs) > 1e-9 ? 0.8 * op : 0 },
  ];
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [band.x0, band.y1, 0], text: o.title, style: 'title', anchor: 'left', keepLit: true },
    { key: 'obs', pos: [clampX(o.obs), markTop + 0.35, 0], text: fmtFixed(o.obs, 2), style: 'value', color: 'accent', anchor: 'center', tags: ['wynik'] },
  ];
  if (op < 1) for (const l of labels) l.opacity = op;
  if (o.note) labels.push({ key: 'note', pos: [band.x1, band.y1, 0], text: o.note, style: 'value', color: 'accent', anchor: 'right', opacity: op, tags: ['p'] });
  return [
    { kind: 'blocks', id: 'uklady-hist', shape: 'box', items },
    { ...valueAxis('uklady-axis', o.domain, band.x0, band.x1, axisY, o.axisTitle, (v) => fmtNum(v, 1)), opacity: op },
    { kind: 'lines', id: 'uklady-marks', series },
    { kind: 'labels', id: 'uklady-labels', items: labels },
  ];
}
