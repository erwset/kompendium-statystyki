/**
 * Scena 14.8 (płaska): u góry trójkąt kohort (wiersz = kohorta, kolumna = dzień od startu, ciemniejszy niebieski =
 * wyższy odsetek aktywnych), na dole wykres retencji: kropki z danych, krzywa (ciągła w danych, przerywana dalej),
 * pas niepewności, pole pod krzywą. Po prawej od trójkąta krótkie odczyty.
 * Układ w pikselach (684 × 631, ok. 47 px na jednostkę): oś pionowa wykresu ok. 106 px od lewej krawędzi.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import {
  type Counts, type Fit, type Params, type Shape, type World, type WorldCfg,
  HIGH_PCT, LOW_PCT, cellActive, curveAt, retentionBand, truthRetention,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 13.4, viewWidth: 14.5 };
/** Kadr samego wykresu (bez trójkąta kohort): pułapki i zadania mają niższe sceny niż kroki. */
export const CAM_COMPACT: CameraSpec = { mode: 'ortho', position: [0, -2.2, 20], target: [0, -2.2, 0], viewHeight: 10.3, viewWidth: 14.5 };

const TX0 = -5, TW = 7.2, TTOP = 5.75, TH = 3.3;
const PX0 = -5, PX1 = 6.9, PY0 = -5, PY1 = 0.6, YMAX = 0.5;
const LABEL_X = 2.5, LEGEND_X = -0.2;
const BAND_STRIPS = 60, CURVE_POINTS = 40;

// ───────────────────────────── teksty wspólne dla lekcji ─────────────────────────────

export const zl = (v: number): string => `${fmtFixed(v, 2)} zł`;
export const d3 = (v: number): string => fmtFixed(v, 3);
export const pct1 = (r: number): string => `${fmtFixed(r * 100, 1)}%`;
export const range2 = (lo: number, hi: number): string => `[${fmtFixed(lo, 2)}; ${fmtFixed(hi, 2)}]`;

export const LEG_DATA = { text: '● dane (większa = więcej graczy)', color: 'blue' } as const;
export const LEG_POWER = { text: '— krzywa potęgowa', color: 'orange' } as const;
export const LEG_EXP = { text: '— krzywa wykładnicza', color: 'neutral' } as const;
export const LEG_EXT = { text: '- - przedłużenie poza dane', color: 'orange' } as const;
export const LEG_BAND = { text: `▮ pas: środkowe ${HIGH_PCT - LOW_PCT}% prób`, color: 'orange' } as const;
export const LEG_AREA = { text: '▮ pole = dni aktywne (dzień 0 ucięty)', color: 'blue' } as const;
export const LEG_TRUTH = { text: '— prawda', color: 'accent' } as const;

export const dayX = (day: number, xMax: number): number => PX0 + (day / xMax) * (PX1 - PX0);
export const retY = (r: number): number => PY0 + (Math.min(Math.max(r, 0), YMAX) / YMAX) * (PY1 - PY0);

export interface CurveOpt { key: string; fit: Fit; color: Color; solidTo: number; to: number }
export interface BandOpt { key: string; params: Params; model: Shape; color: Color; opacity: number; to: number; /** Pełny zasięg siatki pasa (stała w animacji, dzięki czemu pas liczy się raz). */ full?: number; z?: number }
export interface AreaOpt { fn: (t: number) => number; days: number; opacity: number; labels?: boolean }
export interface Frame { c0: number; c1: number; a0: number; a1: number }
export interface ChartOpts {
  w: World | null;
  today: number;
  frame?: Frame | null;
  xMax: number;
  /** Sam wykres w niższym kadrze: odczyty po prawej, legenda po lewej, nad krzywymi. */
  compact?: boolean;
  centerTicks?: boolean;
  counts?: Counts | null;
  curves?: CurveOpt[];
  bands?: BandOpt[];
  area?: AreaOpt | null;
  truth?: { cfg: WorldCfg; to: number } | null;
  vline?: { day: number; text: string } | null;
  lines?: string[];
  legend?: Array<{ text: string; color: Color }>;
  caption: string;
  emphasize?: string[];
}

// ───────────────────────────── trójkąt kohort ─────────────────────────────

const triMemo = new WeakMap<World, Map<number, BlockItem[]>>();

function triangleItems(w: World, today: number): BlockItem[] {
  let m = triMemo.get(w);
  if (!m) { m = new Map(); triMemo.set(w, m); }
  const hit = m.get(today);
  if (hit) return hit;
  const cells = cellActive(w, today), { cohorts, perDay } = w.cfg, cw = TW / today, rh = TH / cohorts, items: BlockItem[] = [];
  for (let c = 0; c < cohorts; c++) {
    for (let a = 0; a <= today - 1 - c; a++) {
      const k = cells[c * today + a], frac = k / perDay;
      items.push({
        key: `${c}-${a}`, pos: [TX0 + (a + 0.5) * cw, TTOP - (c + 0.5) * rh, 0], size: [cw * 0.96, rh * 0.9, 0.05], color: 'blue',
        opacity: a === 0 ? 0.9 : 0.1 + 0.8 * Math.min(1, frac / YMAX), tags: ['trojkat'],
        info: `kohorta ${c}, dzień ${a}: ${fmtInt(k)} z ${fmtInt(perDay)} aktywnych`,
      });
    }
  }
  m.set(today, items);
  return items;
}

function frameLine(f: Frame, today: number, cohorts: number): Vec3[] {
  const cw = TW / today, rh = TH / cohorts;
  const l = TX0 + f.a0 * cw - 0.03, r = TX0 + (f.a1 + 1) * cw + 0.03, t = TTOP - f.c0 * rh + 0.03, b = TTOP - (f.c1 + 1) * rh - 0.03;
  return [[l, t, 0.1], [r, t, 0.1], [r, b, 0.1], [l, b, 0.1], [l, t, 0.1]];
}

// ───────────────────────────── wykres retencji ─────────────────────────────

function strips(area: AreaOpt, xMax: number): { items: BlockItem[]; labels: LabelItem[] } {
  const g = Math.ceil(area.days / 100), items: BlockItem[] = [], labels: LabelItem[] = [];
  for (let s = 0, j = 0; s < area.days; s += g, j++) {
    const e = Math.min(area.days, s + g);
    let v = 0;
    for (let t = s; t < e; t++) v += area.fn(t);
    v /= e - s;
    const x0 = dayX(s, xMax), x1 = dayX(e, xMax), h = retY(v) - PY0;
    items.push({ key: `p${j}`, pos: [(x0 + x1) / 2, PY0 + h / 2, -0.02], size: [Math.max(0.001, (x1 - x0) * 0.96), Math.max(0.001, h), 0.02], color: 'blueSoft', opacity: area.opacity, tags: ['pole'], info: `dzień ${s}: szansa ${fmtFixed(v * 100, 1)}%` });
    if (area.labels) labels.push({ key: `v${j}`, pos: [(x0 + x1) / 2, Math.min(PY0 + h + 0.3, PY1 - 0.35), 0.1], text: `${fmtFixed(v * 100, 1)}%`, color: 'ink', tags: ['pole'] });
  }
  return { items, labels };
}

function curveSeries(c: CurveOpt, xMax: number): LineSeries[] {
  const solid: Vec3[] = [];
  for (let t = 1; t <= c.solidTo; t++) solid.push([dayX(t, xMax), retY(curveAt(c.fit, t)), 0.15]);
  const out: LineSeries[] = [{ key: `${c.key}-dane`, points: solid, color: c.color, width: 3, tags: ['krzywa'] }];
  if (c.to > c.solidTo) {
    const dashed: Vec3[] = [];
    for (let i = 0; i < CURVE_POINTS; i++) {
      const t = c.solidTo + ((c.to - c.solidTo) * i) / (CURVE_POINTS - 1);
      dashed.push([dayX(t, xMax), retY(curveAt(c.fit, t)), 0.15]);
    }
    out.push({ key: `${c.key}-dalej`, points: dashed, color: c.color, width: 3, dashed: true, tags: ['krzywa'] });
  }
  return out;
}

/** Siatka dni pasa dla zasięgu `full` (te same dni = ten sam wpis w pamięci podręcznej). */
export const bandDays = (full: number): number[] => Array.from({ length: BAND_STRIPS }, (_, j) => 1 + ((j + 0.5) * (full - 1)) / BAND_STRIPS);

function bandItems(b: BandOpt, xMax: number): BlockItem[] {
  const full = b.full ?? b.to;
  if (full <= 1) return [];
  const len = full - 1, days = bandDays(full);
  const band = retentionBand(b.params, b.model, days), wDays = len / BAND_STRIPS;
  return band.flatMap(([lo, hi], j) => (days[j] > b.to ? [] : [[lo, hi, j] as const])).map(([lo, hi, j]) => {
    const y0 = retY(lo), y1 = Math.max(retY(hi), y0 + 0.02);
    return { key: `${b.key}-${j}`, pos: [dayX(days[j], xMax), (y0 + y1) / 2, b.z ?? -0.01], size: [Math.max(0.001, (dayX(wDays, xMax) - PX0) * 1.02), y1 - y0, 0.02], color: b.color, opacity: b.opacity, tags: ['pas'] } as BlockItem;
  });
}

export function sceneOf(o: ChartOpts): SceneSpec {
  const { xMax } = o, actors: ActorSpec[] = [], labels: LabelItem[] = [];
  const lowTicks: AxisTick[] = o.centerTicks
    ? Array.from({ length: xMax }, (_, d) => ({ t: (d + 0.5) / xMax, label: fmtInt(d) }))
    : axisTicks([0, xMax], 5, fmtInt);

  if (o.w) {
    const cohorts = o.w.cfg.cohorts;
    actors.push({ kind: 'blocks', id: 'trojkat', shape: 'box', items: triangleItems(o.w, o.today) });
    actors.push({ kind: 'axis', id: 'os-kohort', from: [TX0 - 0.05, TTOP, 0], to: [TX0 - 0.05, TTOP - TH, 0], ticks: [{ t: 0, label: '0' }, { t: 1, label: fmtInt(cohorts - 1) }], tickDir: [-1, 0, 0] });
    actors.push({ kind: 'axis', id: 'os-wieku', from: [TX0, TTOP - TH - 0.05, 0], to: [TX0 + TW, TTOP - TH - 0.05, 0], ticks: axisTicks([0, o.today], 4, fmtInt), tickDir: [0, -1, 0], title: 'dzień od startu' });
    labels.push({ key: 'tytul-trojkata', pos: [TX0, 6.3, 0], text: 'kohorty: wiersz = dzień startu, kolumna = dzień od startu', style: 'muted', anchor: 'left', keepLit: true });
    actors.push({ kind: 'lines', id: 'ramka', series: o.frame ? [{ key: 'r', points: frameLine(o.frame, o.today, cohorts), color: 'accent', width: 3, tags: ['ramka'] }] : [] });
  }
  actors.push({ kind: 'axis', id: 'os-x', from: [PX0, PY0, 0], to: [PX1, PY0, 0], ticks: lowTicks, tickDir: [0, -1, 0], title: 'dzień od startu' });
  actors.push({ kind: 'axis', id: 'os-y', from: [PX0, PY0, 0], to: [PX0, PY1, 0], ticks: axisTicks([0, YMAX], 5, (v) => fmtPct(v)), tickDir: [-1, 0, 0], title: 'retencja' });

  const area = o.area ? strips(o.area, xMax) : { items: [], labels: [] };
  actors.push({ kind: 'blocks', id: 'pole', shape: 'box', items: area.items });
  actors.push({ kind: 'blocks', id: 'pas', shape: 'box', items: (o.bands ?? []).flatMap((b) => bandItems(b, xMax)) });
  const dots: BlockItem[] = [];
  if (o.counts) {
    const c = o.counts;
    for (let t = 1; t < c.atRisk.length && t <= xMax; t++) {
      if (c.atRisk[t] === 0) continue;
      const r = c.active[t] / c.atRisk[t];
      dots.push({ key: `d${t}`, pos: [dayX(t, xMax), retY(r), 0.1], size: 0.09 + 0.16 * Math.sqrt(c.atRisk[t] / c.atRisk[0]), color: 'blue', opacity: 0.9, tags: ['dane'], info: `dzień ${t}: ${fmtInt(c.active[t])} z ${fmtInt(c.atRisk[t])} graczy (${fmtFixed(r * 100, 1)}%)` });
    }
  }
  actors.push({ kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots });
  const series = (o.curves ?? []).flatMap((c) => curveSeries(c, xMax));
  if (o.truth) {
    const pts: Vec3[] = [];
    for (let t = 1; t <= o.truth.to; t++) pts.push([dayX(t, xMax), retY(truthRetention(o.truth.cfg, t)), 0.2]);
    series.push({ key: 'prawda', points: pts, color: 'accent', width: 3, tags: ['prawda'] });
  }
  actors.push({ kind: 'lines', id: 'krzywe', series: series.filter((s) => s.points.length >= 2) });
  actors.push({ kind: 'lines', id: 'horyzont', series: o.vline ? [{ key: 'h', points: [[dayX(o.vline.day, xMax), PY0, 0.05], [dayX(o.vline.day, xMax), PY1, 0.05]], color: 'muted', width: 2, dashed: true, tags: ['horyzont'] }] : [] });
  if (o.vline) {
    const late = o.vline.day > xMax * 0.75;   // blisko prawej krawędzi podpis idzie na lewo od linii
    labels.push({ key: 'horyzont', pos: [dayX(o.vline.day, xMax) + (late ? -0.1 : 0.1), -2.4, 0], text: o.vline.text, style: 'muted', anchor: late ? 'right' : 'left', tags: ['horyzont'] });
  }

  labels.push(...area.labels);
  (o.lines ?? []).forEach((text, i) => labels.push({ key: `o${i}`, pos: o.compact ? [2.6, 0.3 - i * 0.6, 0] : [LABEL_X, 5.55 - i * 0.65, 0], text, style: i === 0 ? 'title' : 'value', anchor: 'left', keepLit: true }));
  (o.legend ?? []).forEach((l, i) => labels.push({ key: `l${i}`, pos: o.compact ? [-3.3, 0.3 - i * 0.45, 0] : [LEGEND_X, 0.15 - i * 0.5, 0], text: l.text, color: l.color, style: 'muted', anchor: 'left', keepLit: true }));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: o.compact ? CAM_COMPACT : CAM, actors, caption: o.caption, ...(o.emphasize ? { emphasize: o.emphasize } : {}) };
}

// ───────────────────────────── słupki (pułapka 1) ─────────────────────────────

export interface Bar { key: string; label: string; value: number; text: string; color: Color }
export interface BarsOpts { bars: Bar[]; yMax: number; ref?: { value: number; text: string } | null; lines?: string[]; caption: string }

export function barsScene(o: BarsOpts): SceneSpec {
  const x = (i: number): number => -2.4 + i * 3.6, h = (v: number): number => (Math.min(Math.max(v, 0), o.yMax) / o.yMax) * (PY1 - PY0);
  const labels: LabelItem[] = [];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [PX0, PY0, 0], to: [PX0, PY1, 0], ticks: axisTicks([0, o.yMax], 5, (v) => fmtFixed(v, 2)), tickDir: [-1, 0, 0], title: 'zł na gracza' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: o.bars.map((b, i) => ({ key: b.key, pos: [x(i), PY0 + Math.max(0.001, h(b.value)) / 2, 0], size: [2.2, Math.max(0.001, h(b.value)), 0.2], color: b.color, tags: [b.key], info: `${b.label}: ${b.text}` })) },
    { kind: 'lines', id: 'wzorzec', series: o.ref ? [{ key: 'ref', points: [[PX0, PY0 + h(o.ref.value), 0.3], [PX1, PY0 + h(o.ref.value), 0.3]], color: 'accent', width: 3, dashed: true, tags: ['prawda'] }] : [] },
  ];
  o.bars.forEach((b, i) => {
    labels.push({ key: `w${b.key}`, pos: [x(i), PY0 + h(b.value) + 0.35, 0.3], text: b.text, style: 'value', tags: [b.key] });
    labels.push({ key: `n${b.key}`, pos: [x(i), PY0 - 0.5, 0], text: b.label, style: 'muted', keepLit: true });
  });
  if (o.ref) labels.push({ key: 'ref', pos: [PX1, PY0 + h(o.ref.value) + 0.35, 0.3], text: o.ref.text, style: 'value', color: 'accent', anchor: 'right', tags: ['prawda'] });
  (o.lines ?? []).forEach((text, i) => labels.push({ key: `o${i}`, pos: [-3, 1.9 - i * 0.6, 0], text, style: i === 0 ? 'title' : 'value', anchor: 'left', keepLit: true }));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM_COMPACT, actors, caption: o.caption };
}
