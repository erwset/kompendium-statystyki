/**
 * Scena 14.4: dwa pasy sesji (górny — słaby sprzęt, dolny — mocny) ułożone jak histogram z klocków wzdłuż
 * osi czasu klatki. Niebieski = wartość widoczna, `orangeSoft` (półprzezroczysty) = brak. Klocki z awarią
 * są wyższe. Bez „prawdy” brakujące klocki trafiają do pasa „brak wartości” z prawej strony.
 * Znaczniki (`accent`): prawda — linia ciągła, średnia z pełnych wierszy — przerywana,
 * po przeliczeniu na skład — kropki. Tabela w pasie u dołu kadru (najwyżej 3 wiersze), nad nią wolne miejsce.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { DIGITS } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 13 };
export const MS_MAX = 70, BIN_MS = 0.5;
const X0 = -5.6, X1 = 4.6, U = (X1 - X0) / MS_MAX;
export const xOf = (ms: number): number => X0 + Math.min(Math.max(ms, 0), MS_MAX) * U;
const LANE_H = 2.2, BASE_WEAK = 1.6, BASE_STRONG = -0.9, AXIS_Y = -1.1;
const POCKET_X0 = 5.05, POCKET_W = 1.25;
const LINE_BOTTOM = BASE_STRONG - 0.05;
const LABEL_Y = { truth: 5.45, cc: 4.9, rew: 4.35 } as const;
const CRASH_TALL = 1.6, BW = BIN_MS * U * 0.86;

export interface Rows { values: readonly number[]; weak: readonly number[]; crash: readonly number[] }
export interface Markers { truth?: number | null; cc?: number | null; rew?: number | null }
export interface LaneView {
  rows: Rows;
  observed: ArrayLike<number>;
  showTruth: boolean;
  markers: Markers;
  table?: OverlaySpec | null;
  caption: string;
  /** Pułapka 3: brakujące wiersze dostają tę wartość (wstawiona średnia) i stoją w histogramie. */
  imputed?: number | null;
}

const binOf = (ms: number): number => Math.floor(Math.min(Math.max(ms, 0), MS_MAX - 1e-9) / BIN_MS);

/** Najwyższy stos (w wysokościach klocka) przy wszystkich wierszach w histogramie. Pamięć podręczna po danych. */
const stackCache = new WeakMap<object, Map<string, number>>();
function maxStack(rows: Rows, imputed: number | null, observed: ArrayLike<number> | null): number {
  const key = imputed === null ? 'all' : `imp${imputed}`;
  let m = stackCache.get(rows.values);
  if (!m) { m = new Map(); stackCache.set(rows.values, m); }
  if (m.has(key) && imputed === null) return m.get(key)!;
  const h = new Map<number, number>();
  let best = 1;
  for (let i = 0; i < rows.values.length; i++) {
    const v = imputed !== null && observed && !observed[i] ? imputed : rows.values[i];
    const k = binOf(v) * 2 + rows.weak[i];
    const s = (h.get(k) ?? 0) + (rows.crash[i] ? CRASH_TALL : 1);
    h.set(k, s);
    if (s > best) best = s;
  }
  if (imputed === null) m.set(key, best);
  return best;
}

/** Opisy klocków po najechaniu — liczone raz na dane (klatki animacji ich nie przeliczają). */
const infoCache = new WeakMap<object, { seen: string[]; missing: string[]; imputed: string[] }>();
function infoOf(rows: Rows): { seen: string[]; missing: string[]; imputed: string[] } {
  let c = infoCache.get(rows.values);
  if (c) return c;
  const head = rows.values.map((_, i) => `sesja ${fmtInt(i + 1)}: ${rows.weak[i] ? 'słaby' : 'mocny'} sprzęt${rows.crash[i] ? ', awaria' : ''}`);
  c = { seen: head.map((h, i) => `${h}, ${fmtFixed(rows.values[i], DIGITS)} ms`), missing: head.map((h) => `${h}, brak wartości`), imputed: head.map((h) => `${h}, wstawiona średnia`) };
  infoCache.set(rows.values, c);
  return c;
}

/** Przy pokazanej prawdzie położenia klocków nie zależą od braków: układ liczony raz na dane, zmieniają się tylko kolory. */
const layoutCache = new WeakMap<object, { items: BlockItem[]; row: number[] }>();
function truthBlocks(rows: Rows, observed: ArrayLike<number>): BlockItem[] {
  let lay = layoutCache.get(rows.values);
  if (!lay) {
    const all = blocksOf({ rows, observed: new Uint8Array(rows.values.length).fill(1), showTruth: true, markers: {}, caption: '' }, false).items;
    lay = { items: all, row: all.map((b) => Number(String(b.key).slice(1))) };
    layoutCache.set(rows.values, lay);
  }
  const infos = infoOf(rows), row = lay.row;
  return lay.items.map((b, j) => {
    const i = row[j];
    return observed[i] === 1 ? b : { ...b, color: 'orangeSoft', opacity: 0.35, tags: [rows.weak[i] ? 'slaby' : 'mocny', 'brak'], info: infos.missing[i] };
  });
}

function blocksOf(v: LaneView, fast = true): { items: BlockItem[]; pocketCount: [number, number] } {
  const { rows, observed, showTruth } = v;
  const imputed = v.imputed ?? null;
  if (fast && showTruth && imputed === null) return { items: truthBlocks(rows, observed), pocketCount: [0, 0] };
  const n = rows.values.length;
  const infos = infoOf(rows);
  const unit = Math.min(0.12, LANE_H / maxStack(rows, imputed, observed));
  const heights = new Map<number, number>();
  const items: BlockItem[] = [];
  const pocket: number[][] = [[], []];
  // najpierw sesje bez awarii, potem z awarią (wyższe klocki na wierzchu stosu)
  for (const pass of [0, 1]) for (let i = 0; i < n; i++) {
    if (rows.crash[i] !== pass) continue;
    const seen = observed[i] === 1;
    const lane = rows.weak[i];
    if (!seen && imputed === null && !showTruth) { pocket[lane].push(i); continue; }
    const value = !seen && imputed !== null ? imputed : rows.values[i];
    const k = binOf(value) * 2 + lane;
    const y0 = heights.get(k) ?? 0, hh = unit * (rows.crash[i] ? CRASH_TALL : 1);
    heights.set(k, y0 + hh);
    const base = lane ? BASE_WEAK : BASE_STRONG;
    const x = X0 + (binOf(value) + 0.5) * BIN_MS * U;
    items.push({
      key: `s${i}`, pos: [x, base + y0 + hh / 2, 0], size: [BW, hh * 0.9, 0.05],
      color: seen ? 'blue' : imputed !== null ? 'orange' : 'orangeSoft',
      opacity: seen || imputed !== null ? 1 : 0.35,
      tags: [lane ? 'slaby' : 'mocny', ...(seen ? [] : ['brak'])],
      info: seen ? infos.seen[i] : imputed !== null ? infos.imputed[i] : infos.missing[i],
    });
  }
  // pas „brak wartości”: siatka dopasowana do liczby klocków
  for (const lane of [0, 1]) {
    const list = pocket[lane];
    if (list.length === 0) continue;
    const cell = Math.min(0.104, Math.sqrt((POCKET_W * LANE_H) / list.length));
    const cols = Math.max(1, Math.floor(POCKET_W / cell));
    const base = lane ? BASE_WEAK : BASE_STRONG;
    list.forEach((i, j) => items.push({
      key: `s${i}`, pos: [POCKET_X0 + (j % cols + 0.5) * cell, base + (Math.floor(j / cols) + 0.5) * cell, 0],
      size: [cell * 0.85, cell * 0.85, 0.05], color: 'orangeSoft', opacity: 0.6, tags: [lane ? 'slaby' : 'mocny', 'brak'],
      info: infos.missing[i],
    }));
  }
  return { items, pocketCount: [pocket[0].length, pocket[1].length] };
}

const axisActor = (): ActorSpec => ({
  kind: 'axis', id: 'os', from: [xOf(0), AXIS_Y, 0], to: [xOf(MS_MAX), AXIS_Y, 0],
  ticks: axisTicks([0, MS_MAX], 7, (v) => fmtInt(v)), tickDir: [0, -1, 0], title: 'czas klatki sesji [ms]',
});

export function markerActors(m: Markers): ActorSpec[] {
  const series = [], dots: BlockItem[] = [], labels: LabelItem[] = [];
  const ms = (x: number): string => `${fmtFixed(x, DIGITS)} ms`;
  if (m.truth != null && Number.isFinite(m.truth)) {
    series.push({ key: 'prawda', points: [[xOf(m.truth), LINE_BOTTOM, 0.2], [xOf(m.truth), LABEL_Y.truth - 0.2, 0.2]] as Vec3[], color: 'accent' as const, width: 3, tags: ['prawda'] });
    labels.push({ key: 'prawda', pos: [xOf(m.truth), LABEL_Y.truth, 0.2], text: `prawda ${ms(m.truth)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['prawda'] });
  }
  if (m.cc != null && Number.isFinite(m.cc)) {
    series.push({ key: 'pelne', points: [[xOf(m.cc), LINE_BOTTOM, 0.25], [xOf(m.cc), LABEL_Y.cc - 0.2, 0.25]] as Vec3[], color: 'accent' as const, width: 2, dashed: true, tags: ['pelne'] });
    labels.push({ key: 'pelne', pos: [xOf(m.cc), LABEL_Y.cc, 0.2], text: `z pełnych wierszy ${ms(m.cc)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['pelne'] });
  }
  if (m.rew != null && Number.isFinite(m.rew)) {
    const x = xOf(m.rew), top = LABEL_Y.rew - 0.2;
    for (let k = 0; k <= 20; k++) dots.push({ key: `k${k}`, pos: [x, LINE_BOTTOM + ((top - LINE_BOTTOM) * k) / 20, 0.3], size: 0.07, color: 'accent', tags: ['sklad'] });
    labels.push({ key: 'sklad', pos: [x, LABEL_Y.rew, 0.2], text: `po przeliczeniu ${ms(m.rew)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['sklad'] });
  }
  return [
    { kind: 'lines', id: 'srednie', series },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'srednie-podpisy', items: labels },
  ];
}

export function laneScene(v: LaneView): SceneSpec {
  const { items, pocketCount } = blocksOf(v);
  const nWeak = v.rows.weak.reduce((a, b) => a + b, 0), nStrong = v.rows.weak.length - nWeak;
  const laneLabels: LabelItem[] = [
    { key: 'slaby', pos: [-6.35, BASE_WEAK + LANE_H - 0.1, 0], text: `słaby sprzęt: ${fmtInt(nWeak)}`, style: 'muted', anchor: 'left' },
    { key: 'mocny', pos: [-6.35, BASE_STRONG + LANE_H - 0.1, 0], text: `mocny sprzęt: ${fmtInt(nStrong)}`, style: 'muted', anchor: 'left' },
  ];
  if (pocketCount[0] + pocketCount[1] > 0) laneLabels.push({ key: 'brak', pos: [6.4, BASE_WEAK + LANE_H + 0.15, 0], text: 'brak wartości', style: 'muted', color: 'orange', anchor: 'right' });
  const actors: ActorSpec[] = [
    axisActor(),
    { kind: 'blocks', id: 'klocki', shape: 'box', items },
    { kind: 'labels', id: 'pasy', items: laneLabels },
    ...markerActors(v.markers),
  ];
  return { camera: CAM, actors, overlays: v.table ? [{ ...v.table, placement: 'bottom' }] : [], caption: v.caption };
}

/** Słupki odsetka braków w grupach (pułapka 2). */
export function missingBarsScene(groups: Array<{ label: string; rows: number; missing: number }>, caption: string): SceneSpec {
  const top = 0.5, H = 6, x0 = -4.6, dx = 10 / Math.max(groups.length, 1), y0 = -2.5;
  const yOf = (share: number): number => y0 + (share / top) * H;
  const items: BlockItem[] = [], labels: LabelItem[] = [];
  groups.forEach((g, i) => {
    const share = g.rows > 0 ? g.missing / g.rows : 0, h = Math.max(0.001, yOf(share) - y0), x = x0 + (i + 0.5) * dx;
    items.push({ key: `g${i}`, pos: [x, y0 + h / 2, 0], size: [dx * 0.6, h, 0.1], color: 'orange', info: `${g.label}: ${fmtInt(g.missing)} z ${fmtInt(g.rows)}` });
    labels.push({ key: `v${i}`, pos: [x, y0 + h + 0.3, 0.1], text: fmtPct(share), style: 'value', color: 'orange' });
    labels.push({ key: `n${i}`, pos: [x, y0 - 0.45, 0.1], text: g.label, style: 'normal' });
  });
  const ticks = niceTicks(0, top, 5).map((t) => ({ t: t / top, label: fmtPct(t) }));
  return {
    camera: CAM, caption,
    actors: [
      { kind: 'axis', id: 'os-y', from: [x0 - 0.4, y0, 0], to: [x0 - 0.4, y0 + H, 0], ticks, tickDir: [-1, 0, 0], title: 'odsetek braków' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
  };
}

/** Histogram średnich z pełnych wierszy ze 100 tygodni (piaskownica) obok prawdy. */
export function weeksScene(means: readonly number[], truth: number, caption: string): SceneSpec {
  const dev = Math.max(1, ...means.map((m) => Math.abs(m - truth)));
  const half = Math.ceil(dev + 0.25);
  const lo = truth - half, hi = truth + half, bins = 24, w = (hi - lo) / bins;
  const counts = new Array<number>(bins).fill(0);
  for (const m of means) counts[Math.min(bins - 1, Math.max(0, Math.floor((m - lo) / w)))]++;
  const peak = Math.max(1, ...counts), H = 5, y0 = -0.9;
  const xw = (v: number): number => X0 + ((v - lo) / (hi - lo)) * (X1 - X0);
  const items: BlockItem[] = counts.map((c, b) => {
    const h = Math.max(0.001, (c / peak) * H);
    return { key: `w${b}`, pos: [xw(lo + (b + 0.5) * w), y0 + h / 2, 0], size: [((X1 - X0) / bins) * 0.9, h, 0.05], color: 'orange', info: `${fmtInt(c)} tygodni` };
  });
  const digits = half <= 2 ? 1 : 0;
  const ticks = niceTicks(lo, hi, 6).filter((t) => t >= lo - 1e-9 && t <= hi + 1e-9).map((t) => ({ t: Math.min(1, Math.max(0, (t - lo) / (hi - lo))), label: fmtFixed(t, digits) }));
  return {
    camera: CAM, caption,
    actors: [
      { kind: 'axis', id: 'os', from: [X0, AXIS_Y, 0], to: [X1, AXIS_Y, 0], ticks, tickDir: [0, -1, 0], title: 'średnia z pełnych wierszy w tygodniu [ms]' },
      { kind: 'blocks', id: 'klocki', shape: 'box', items },
      { kind: 'lines', id: 'srednie', series: [{ key: 'prawda', points: [[xw(truth), LINE_BOTTOM, 0.2], [xw(truth), LABEL_Y.truth - 0.2, 0.2]], color: 'accent', width: 3 }] },
      { kind: 'labels', id: 'srednie-podpisy', items: [{ key: 'prawda', pos: [xw(truth), LABEL_Y.truth, 0.2], text: `prawda ${fmtFixed(truth, DIGITS)} ms`, style: 'value', color: 'accent', anchor: 'left' }] },
    ],
  };
}
