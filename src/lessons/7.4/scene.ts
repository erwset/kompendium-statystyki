/**
 * Lekcja 7.4 — budowa sceny. Jedna funkcja dla kroków, piaskownicy, pokazów pułapek i zadań:
 * zawsze ten sam zestaw aktorów (puste listy, gdy czegoś nie ma), więc przejścia i animacje nie migają.
 *
 * Układ (z góry na dół): mały pas sesji „przed” / „po” ze średnimi; główny rysunek — histogram
 * (tasowań albo wyników eksperymentów) z dzwonem przybliżenia lub trzy dzwony mocy; oś różnicy;
 * pod osią pomarańczowe pasy obszaru odrzucenia z wartościami granic.
 */
import { fmtInt, fmtSigned } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { type Data, type Variant, afterOf, beforeOf } from './model';

export interface Layout {
  cam: CameraSpec;
  /** Wysokość osi różnicy. */
  base: number;
  /** Wysokość rysunku nad osią. */
  hMax: number;
  /** Połowa zakresu osi różnicy (ms). */
  dom: number;
}

const ortho = (viewHeight: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight, viewWidth: 22 });
export const L_STEPS: Layout = { cam: ortho(20.3), base: -5, hMax: 8, dom: 4 };
export const L_SANDBOX: Layout = { ...L_STEPS, dom: 7 };
export const L_TRAP: Layout = { cam: ortho(14.9), base: -3, hMax: 6.2, dom: 5.5 };
export const L_TASK: Layout = { cam: ortho(16.6), base: -4.5, hMax: 8, dom: 4 };

const X_HALF = 9.5;
const BINS = 40;
const BELL_POINTS = 81;
const ROW_MS: [number, number] = [8, 34];
const ROW_X: [number, number] = [-8, 9.5];
const ROW_Y = [8.6, 7.6];
const MS_AXIS_Y = 6.9;
const PEAK = 0.85;

const xOf = (L: Layout, ms: number): number => (Math.max(-L.dom, Math.min(L.dom, ms)) / L.dom) * X_HALF;
const rowX = (ms: number): number => ROW_X[0] + ((Math.max(ROW_MS[0], Math.min(ROW_MS[1], ms)) - ROW_MS[0]) / (ROW_MS[1] - ROW_MS[0])) * (ROW_X[1] - ROW_X[0]);
const gauss = (x: number, c: number, sd: number): number => Math.exp(-0.5 * ((x - c) / sd) ** 2);
const vh = (L: Layout): number => L.cam.viewHeight ?? 12;
const bandY = (L: Layout): number => L.base - 0.07 * vh(L) - 1.05;

export interface HistOpts {
  /** Wartości (różnice z tasowań albo wyniki eksperymentów). */
  values: ArrayLike<number>;
  /** Ile pierwszych wartości narysować (animacja serii). */
  k?: number;
  /** Czy wartość numer i świeci (liczy się do p / jest alarmem). */
  hit: (i: number) => boolean;
  /** Liczba wartości, dla której dzwon sięga szczytu rysunku (stała skala w animacji). */
  scaleN: number;
  /** Szerokość dzwonu (ms). */
  sd: number;
  bell: boolean;
  /** 0…1 — wzrost słupków (animacja kroku 1). */
  grow?: number;
  /** Opis klocka po najechaniu, np. „tasowania”. */
  what: string;
}

export interface BellOpts {
  se: number;
  effect: number;
  variant: Variant;
  alpha: number;
  bands: { left: number | null; right: number | null };
}

export interface SceneOpts {
  rows?: Data | null;
  hist?: HistOpts | null;
  bells?: BellOpts | null;
  bands?: { left: number | null; right: number | null } | null;
  marker?: { at: number; text: string } | null;
  ci?: [number, number] | null;
  caption: string;
}

function histBlocks(L: Layout, h: HistOpts): { items: BlockItem[]; bell: Vec3[] } {
  const w = (2 * L.dom) / BINS;
  const all = new Array<number>(BINS).fill(0);
  const hits = new Array<number>(BINS).fill(0);
  const k = Math.min(h.k ?? h.values.length, h.values.length);
  for (let i = 0; i < k; i++) {
    const b = Math.max(0, Math.min(BINS - 1, Math.floor((h.values[i] + L.dom) / w)));
    all[b]++;
    if (h.hit(i)) hits[b]++;
  }
  const peakCount = (h.scaleN * w) / (h.sd * Math.sqrt(2 * Math.PI));
  const unit = (PEAK * L.hMax) / peakCount;
  const grow = h.grow ?? 1;
  const bw = ((2 * X_HALF) / BINS) * 0.9;
  const items: BlockItem[] = [];
  for (let b = 0; b < BINS; b++) {
    const x = xOf(L, -L.dom + (b + 0.5) * w);
    const hHit = Math.max(0.001, hits[b] * unit * grow);
    const hRest = Math.max(0.001, (all[b] - hits[b]) * unit * grow);
    const range = `${fmtSigned(-L.dom + b * w, 2)} … ${fmtSigned(-L.dom + (b + 1) * w, 2)} ms`;
    items.push(
      { key: `g${b}`, pos: [x, L.base + hHit / 2, 0], size: [bw, hHit, 0.2], color: 'accent', glow: hits[b] > 0, tags: ['skrajne'], info: `${range}: ${fmtInt(hits[b])} świecących` },
      { key: `h${b}`, pos: [x, L.base + hHit + hRest / 2, 0], size: [bw, hRest, 0.2], color: 'blue', opacity: 0.85, tags: ['tasowania'], info: `${range}: ${fmtInt(all[b])} — ${h.what}` },
    );
  }
  const bell: Vec3[] = h.bell
    ? Array.from({ length: BELL_POINTS }, (_, i) => {
        const ms = -L.dom + (2 * L.dom * i) / (BELL_POINTS - 1);
        return [xOf(L, ms), L.base + PEAK * L.hMax * gauss(ms, 0, h.sd) * grow, 0.15] as Vec3;
      })
    : [];
  return { items, bell };
}

function bellCurves(L: Layout, o: BellOpts): { series: LineSeries[]; area: BlockItem[]; labels: LabelItem[] } {
  const centers: Array<{ key: string; c: number; color: 'blue' | 'orange' | 'orangeSoft'; text: string }> = [
    { key: 'zero', c: 0, color: 'blue', text: 'świat bez efektu' },
    { key: 'lewy', c: -o.effect, color: 'orange', text: `efekt ${fmtSigned(-o.effect, 1)} ms` },
    { key: 'prawy', c: o.effect, color: 'orangeSoft', text: `efekt ${fmtSigned(o.effect, 1)} ms` },
  ];
  const top = L.base + PEAK * L.hMax;
  const series: LineSeries[] = centers.map((b) => ({
    key: b.key,
    color: b.color,
    width: b.key === 'zero' ? 2 : 3,
    tags: b.key === 'zero' ? ['zero'] : ['moc'],
    points: Array.from({ length: BELL_POINTS }, (_, i) => {
      const ms = -L.dom + (2 * L.dom * i) / (BELL_POINTS - 1);
      return [xOf(L, ms), L.base + PEAK * L.hMax * gauss(ms, b.c, o.se), 0.15] as Vec3;
    }),
  }));
  const area: BlockItem[] = [];
  const SLICES = 120;
  const sw = (2 * L.dom) / SLICES;
  for (const b of centers.slice(1)) {
    for (let i = 0; i < SLICES; i++) {
      const ms = -L.dom + (i + 0.5) * sw;
      const inside = (o.bands.left !== null && ms <= o.bands.left) || (o.bands.right !== null && ms >= o.bands.right);
      const hh = PEAK * L.hMax * gauss(ms, b.c, o.se);
      if (!inside || hh < 0.02) continue;
      area.push({ key: `${b.key}${i}`, pos: [xOf(L, ms), L.base + hh / 2, 0], size: [((2 * X_HALF) / SLICES) * 0.95, hh, 0.1], color: b.color, opacity: 0.55, tags: ['moc'] });
    }
  }
  const labels: LabelItem[] = centers.map((b) => ({ key: `dzwon-${b.key}`, pos: [xOf(L, b.c), top + 0.5, 0.2], text: b.text, style: 'normal', color: b.color === 'orangeSoft' ? 'orange' : b.color, anchor: 'center' }));
  return { series, area, labels };
}

export function sceneOf(L: Layout, o: SceneOpts): SceneSpec {
  const labels: LabelItem[] = [];
  const lines: LineSeries[] = [];
  const top = L.base + L.hMax;

  // pas sesji
  const sessions: BlockItem[] = [];
  const means: LineSeries[] = [];
  if (o.rows) {
    const groups = [beforeOf(o.rows), afterOf(o.rows)];
    groups.forEach((g, gi) => {
      let s = 0;
      g.forEach((v, i) => {
        s += v;
        sessions.push({ key: `${gi}-${i}`, pos: [rowX(v), ROW_Y[gi], 0], size: 0.28, color: gi === 0 ? 'blue' : 'orange', opacity: 0.7, tags: [gi === 0 ? 'przed' : 'po'] });
      });
      const m = rowX(s / g.length);
      means.push({ key: `m${gi}`, points: [[m, ROW_Y[gi] - 0.4, 0.3], [m, ROW_Y[gi] + 0.4, 0.3]], color: gi === 0 ? 'blue' : 'orange', width: 4, tags: [gi === 0 ? 'przed' : 'po'] });
    });
    labels.push(
      { key: 'naglowek', pos: [-10.5, 9.6, 0], text: 'sesje: średni czas klatki [ms], kreska = średnia', style: 'muted', anchor: 'left' },
      { key: 'przed', pos: [-8.3, ROW_Y[0], 0], text: 'przed', style: 'normal', color: 'blue', anchor: 'right' },
      { key: 'po', pos: [-8.3, ROW_Y[1], 0], text: 'po', style: 'normal', color: 'orange', anchor: 'right' },
    );
  }

  // histogram albo dzwony mocy
  let blocks: BlockItem[] = [];
  let area: BlockItem[] = [];
  if (o.hist) {
    const h = histBlocks(L, o.hist);
    blocks = h.items;
    if (h.bell.length) lines.push({ key: 'dzwon', points: h.bell, color: 'ink', width: 2, opacity: 0.7, tags: ['dzwon'] });
  }
  if (o.bells) {
    const b = bellCurves(L, o.bells);
    lines.push(...b.series);
    area = b.area;
    labels.push(...b.labels);
  }

  // obszar odrzucenia
  const bandsNow = o.bells ? o.bells.bands : o.bands;
  const by = bandY(L);
  const plane = (id: string, from: number | null, to: number): ActorSpec => {
    const on = from !== null;
    const x0 = on ? xOf(L, from) : 0;
    const x1 = on ? xOf(L, to) : 0.01;
    return { kind: 'plane', id, center: [(x0 + x1) / 2, by, 0], size: [Math.max(0.01, Math.abs(x1 - x0)), 0.5], normal: 'z', color: 'orange', opacity: on ? 0.45 : 0, tags: ['granica'] };
  };
  const bandL = bandsNow?.left ?? null;
  const bandR = bandsNow?.right ?? null;
  if (bandL !== null || bandR !== null) {
    labels.push({ key: 'obszar', pos: [-X_HALF, by - 1.45, 0], text: 'pomarańczowy pas = obszar odrzucenia', style: 'muted', anchor: 'left' });
    for (const [key, b] of [['l', bandL], ['r', bandR]] as const) {
      if (b === null) continue;
      const x = xOf(L, b);
      lines.push({ key: `granica-${key}`, points: [[x, by - 0.25, 0.2], [x, top, 0.2]], color: 'ink', width: 1.5, dashed: true, opacity: 0.8, tags: ['granica'] });
      labels.push({ key: `granica-${key}`, pos: [x, by - 0.75, 0.2], text: `${fmtSigned(b, 2)} ms`, style: 'value', color: 'orange', anchor: key === 'l' ? 'right' : 'left', tags: ['granica'] });
    }
  }

  // wynik
  if (o.marker) {
    const x = xOf(L, o.marker.at);
    lines.push({ key: 'wynik', points: [[x, L.base, 0.3], [x, top + 0.2, 0.3]], color: 'accent', width: 3, tags: ['wynik'] });
    labels.push({ key: 'wynik', pos: [x, top + 0.65, 0.3], text: o.marker.text, style: 'value', color: 'accent', anchor: x <= 0 ? 'left' : 'right', tags: ['wynik'] });
  }
  if (o.ci) lines.push({ key: 'przedzial', points: [[xOf(L, o.ci[0]), top - 0.3, 0.35], [xOf(L, o.ci[1]), top - 0.3, 0.35]], color: 'orange', width: 5, tags: ['przedzial'] });

  const ticks = Array.from({ length: 2 * L.dom + 1 }, (_, i) => i - L.dom)
    .filter((v) => Number.isInteger(v))
    .map((v) => ({ t: (xOf(L, v) + X_HALF) / (2 * X_HALF), label: fmtSigned(v, 0) }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-ms', from: [ROW_X[0], MS_AXIS_Y, 0], to: [ROW_X[1], MS_AXIS_Y, 0], opacity: o.rows ? 1 : 0, ticks: [10, 15, 20, 25, 30].map((v) => ({ t: (rowX(v) - ROW_X[0]) / (ROW_X[1] - ROW_X[0]), label: fmtInt(v) })) },
    { kind: 'blocks', id: 'sesje', shape: 'sphere', items: sessions },
    { kind: 'blocks', id: 'hist', shape: 'box', items: blocks },
    { kind: 'blocks', id: 'moc', shape: 'box', items: area },
    plane('pas-l', bandL === null ? null : -L.dom, bandL ?? 0),
    plane('pas-p', bandR, L.dom),
    { kind: 'lines', id: 'kreski', series: [...means, ...lines] },
    { kind: 'axis', id: 'os', from: [-X_HALF, L.base, 0], to: [X_HALF, L.base, 0], ticks, title: o.bells ? 'różnica średnich „po − przed” [ms]' : o.hist?.what === 'tasowania' ? 'różnica średnich z tasowania [ms]' : 'różnica średnich w eksperymencie [ms]' },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: L.cam, actors, caption: o.caption };
}
