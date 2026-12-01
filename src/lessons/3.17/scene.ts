/**
 * Lekcja 3.17 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * `chartActors` rysuje wykres w prostokącie (histogram ze słupkami złożonymi z grup, krzywe-funkcje, pionowe
 * znaczniki, pole powyżej progu) i ZAWSZE zwraca tych samych aktorów — ukryty wykres ma puste listy i przezroczyste
 * osie, więc przejścia nie migają. Główna scena kroków: z lewej maszyna dwustopniowa, z prawej histogram,
 * pod nim (krok 7) dystrybuanty. Pułapki, zadania i piaskownica używają samego `chartActors`.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { normalCdf, normalPdf } from '../../stats/prob';
import { BIN, BUDGET, DOMAIN, M_STRONG, M_WEAK, N, SD, W_WEAK, binGroups, compPdf, mixMean, mixSd, type Data, type Mix } from './model';

// ───────────────────────────── teksty i liczby ─────────────────────────────

export const ms1 = (x: number): string => `${fmtFixed(x, 1)} ms`;
export const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
export const pct1 = (x: number): string => `${fmtFixed(100 * x, 1)}%`;
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
export const GROUP_NAME = ['słaby', 'średni', 'mocny'] as const;
export const GROUP_COLOR: Color[] = ['orange', 'blueSoft', 'blue'];
/** Kolor składnika k mieszanki (dwie grupy: słaby i mocny; trzy: słaby, średni, mocny). */
export const compColor = (k: number, n: number): Color => (n === 2 ? (k === 0 ? 'orange' : 'blue') : GROUP_COLOR[k]);
export const COLOR_NOTE = 'Kolory to podgląd prawdy z generatora: w prawdziwej tabeli kolumny ze sprzętem nie ma.';

// ───────────────────────────── wykres ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
}
export interface Curve {
  key: string;
  f: (x: number) => number;
  color: Color;
  width?: number;
  dashed?: boolean;
  tag?: string;
}
export interface Marker {
  key: string;
  x: number;
  color: Color;
  text?: string;
  row?: number;
  anchor?: 'left' | 'right';
  dashed?: boolean;
  tag?: string;
}
export interface Chart {
  id: string;
  box: Box;
  domain: [number, number];
  yMax: number;
  xStep: number;
  xTitle?: string;
  yTitle?: string;
  yFmt?: (v: number) => string;
  yTicks?: number[];
  /** Liczebności koszyków osobno dla grup 0, 1, 2 (słupki złożone). */
  bins?: number[][] | null;
  binW?: number;
  color?: boolean;
  /** Nazwy grup 0, 1, 2 w opisach słupków (domyślnie słaby, średni, mocny). */
  names?: readonly string[];
  curves?: Curve[];
  markers?: Marker[];
  /** Poziome kreski (np. 0,95 na dystrybuancie). */
  levels?: Marker[];
  shadeFrom?: number | null;
  hidden?: boolean;
}

const K_CURVE = 104;
const ROW = 0.62;

export function chartActors(c: Chart): ActorSpec[] {
  const { box, domain } = c;
  const xOf = (x: number): number => box.x0 + ((x - domain[0]) / (domain[1] - domain[0])) * (box.x1 - box.x0);
  const yOf = (y: number): number => box.y0 + (Math.min(Math.max(y, 0), c.yMax) / c.yMax) * box.h;
  const op = c.hidden ? 0 : 1;
  const xTicks = niceTicks(domain[0], domain[1], Math.round((domain[1] - domain[0]) / c.xStep)).filter((v) => v >= domain[0] && v <= domain[1]);
  const yTickVals = c.yTicks ?? niceTicks(0, c.yMax, 4).filter((v) => v <= c.yMax + 1e-9);
  const yFmt = c.yFmt ?? fmtInt;
  const bars: BlockItem[] = [];
  if (!c.hidden && c.bins) {
    const bw = c.binW ?? BIN;
    const w = ((box.x1 - box.x0) * bw) / (domain[1] - domain[0]);
    c.bins[0].forEach((_, j) => {
      let base = 0;
      for (const g of [2, 1, 0]) {
        const k = c.bins![g][j];
        if (k === 0) continue;
        const y0 = yOf(base);
        const y1 = yOf(base + k);
        base += k;
        if (y1 - y0 < 1e-6) continue;
        const lo = domain[0] + j * bw;
        bars.push({
          key: `b${j}g${g}`,
          pos: [xOf(lo + bw / 2), (y0 + y1) / 2, 0],
          size: [w * 0.92, y1 - y0, 0.1],
          color: c.color ? GROUP_COLOR[g] : 'neutral',
          tags: ['slupki'],
          info: `${fmtNum(lo, 1)}–${fmtNum(lo + bw, 1)} ms: ${fmtInt(k)}${c.color ? ` (${(c.names ?? GROUP_NAME)[g]})` : ''}`,
        });
      }
    });
  }
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  if (!c.hidden) {
    for (const cv of c.curves ?? []) {
      const pts: Vec3[] = Array.from({ length: K_CURVE + 1 }, (_, i) => {
        const x = domain[0] + ((domain[1] - domain[0]) * i) / K_CURVE;
        return [xOf(x), yOf(cv.f(x)), 0.15];
      });
      series.push({ key: cv.key, points: pts, color: cv.color, width: cv.width ?? 2, dashed: cv.dashed, ...(cv.tag ? { tags: [cv.tag] } : {}) });
    }
    for (const m of c.markers ?? []) {
      if (m.x < domain[0] || m.x > domain[1]) continue;
      const x = xOf(m.x);
      series.push({ key: m.key, points: [[x, box.y0, 0.2], [x, box.y0 + box.h + 0.15, 0.2]], color: m.color, width: 2.5, dashed: m.dashed, ...(m.tag ? { tags: [m.tag] } : {}) });
      if (m.text) labels.push({ key: m.key, pos: [x, box.y0 + box.h + 0.4 - (m.row ?? 0) * ROW, 0.2], text: m.text, style: 'normal', color: m.color, anchor: m.anchor ?? 'left', ...(m.tag ? { tags: [m.tag] } : {}) });
    }
    for (const l of c.levels ?? []) {
      const y = yOf(l.x);
      series.push({ key: l.key, points: [[box.x0, y, 0.2], [box.x1, y, 0.2]], color: l.color, width: 2, dashed: l.dashed });
      if (l.text) labels.push({ key: l.key, pos: [box.x0 + 0.1, y + 0.3, 0.2], text: l.text, style: 'normal', color: l.color, anchor: 'left' });
    }
  }
  const xb = c.shadeFrom ?? null;
  const shadeOn = !c.hidden && xb !== null && xb < domain[1];
  const sx0 = shadeOn ? xOf(Math.max(xb!, domain[0])) : box.x1;
  return [
    { kind: 'plane', id: `${c.id}-pole`, center: [(sx0 + box.x1) / 2, box.y0 + box.h / 2, -0.05], size: [Math.max(box.x1 - sx0, 0), box.h], normal: 'z', color: 'highlight', opacity: shadeOn ? 0.14 : 0, tags: ['budzet'] },
    {
      kind: 'axis', id: `${c.id}-os-x`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], opacity: op,
      ticks: xTicks.map((v) => ({ t: (v - domain[0]) / (domain[1] - domain[0]), label: fmtNum(v, 1) })),
      ...(c.xTitle ? { title: c.xTitle } : {}),
    },
    {
      kind: 'axis', id: `${c.id}-os-y`, from: [box.x0 - 0.2, box.y0, 0], to: [box.x0 - 0.2, box.y0 + box.h, 0], tickDir: [-1, 0, 0], opacity: op,
      ticks: yTickVals.map((v) => ({ t: v / c.yMax, label: yFmt(v) })),
      ...(c.yTitle ? { title: c.yTitle } : {}),
    },
    { kind: 'blocks', id: `${c.id}-slupki`, shape: 'box', items: bars },
    { kind: 'lines', id: `${c.id}-krzywe`, series },
    { kind: 'labels', id: `${c.id}-podpisy`, items: labels },
  ];
}

/** Okrągła górna granica osi liczebności, nie niższa niż `raw`. */
export function niceMax(raw: number): number {
  const t = niceTicks(0, Math.max(raw, 1), 4);
  const top = t[t.length - 1];
  return top >= raw ? top : top + (t[1] - t[0]);
}

/** Krzywe mieszanki w jednostkach „sesje w koszyku”: składniki z wagami (cienkie), całość (`ink`), dzwon całości. */
export function mixCurves(mix: Mix, scale: number, opts: { comps?: boolean; total?: boolean; bell?: boolean; prefix?: string } = {}): Curve[] {
  const p = opts.prefix ?? '';
  const out: Curve[] = [];
  const n = mix.comps.length;
  if (opts.comps !== false) mix.comps.forEach((_, k) => out.push({ key: `${p}k${k}`, f: (x) => scale * compPdf(mix, k, x), color: compColor(k, n), width: 1.6, tag: 'skladniki' }));
  if (opts.total !== false) out.push({ key: `${p}calosc`, f: (x) => scale * mix.comps.reduce((s, _, k) => s + compPdf(mix, k, x), 0), color: 'ink', width: 3, tag: 'calosc' });
  if (opts.bell) {
    const m = mixMean(mix);
    const s = mixSd(mix);
    out.push({ key: `${p}dzwon`, f: (x) => scale * normalPdf(x, m, s), color: 'muted', width: 2, dashed: true, tag: 'dzwon' });
  }
  return out;
}

// ───────────────────────────── główna scena kroków ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 };
export const HIST: Box = { x0: -2.4, x1: 11.2, y0: -0.6, h: 9.4 };
export const CDF_BOX: Box = { x0: -2.4, x1: 11.2, y0: -8.6, h: 3.8 };
export const Y_MAX = 80;
const MX0 = -11.2;
const MX1 = -5.6;
const BAR_Y = 8.1;
const MINI_Y = 2.6;
const MINI_H = 3;
const miniX = (ms: number): number => MX0 + ((ms - DOMAIN[0]) / (DOMAIN[1] - DOMAIN[0])) * (MX1 - MX0);
const histX = (ms: number): number => HIST.x0 + ((ms - DOMAIN[0]) / (DOMAIN[1] - DOMAIN[0])) * (HIST.x1 - HIST.x0);
const histY = (count: number): number => HIST.y0 + (Math.min(count, Y_MAX) / Y_MAX) * HIST.h;

/** Klocek w drodze z maszyny na histogram (krok 1). */
export interface Falling {
  value: number;
  group: number;
  /** 0…1: najpierw wskaźnik wybiera grupę (do 0,4), potem klocek spada. */
  t: number;
  /** Ile sesji z tego koszyka już leży (wysokość, na którą spada). */
  under: number;
  /** Miejsce wskaźnika na pasku (0…1). */
  pick: number;
}
export interface MainView {
  data: Data | null;
  shown: number;
  color: boolean;
  mix: Mix | null;
  bell: boolean;
  budget: boolean;
  markers?: Marker[];
  cdf: { markers: Marker[] } | null;
  falling?: Falling | null;
  last?: string;
  note?: string;
  caption: string;
}

function machineActors(v: MainView): ActorSpec[] {
  const barW = MX1 - MX0;
  const split = MX0 + barW * W_WEAK;
  const f = v.falling ?? null;
  const items: BlockItem[] = [
    { key: 'pasek-w', pos: [(MX0 + split) / 2, BAR_Y, 0], size: [split - MX0, 0.5, 0.1], color: 'orange', tags: ['pasek'], info: `słaby sprzęt: ${fmtPct(W_WEAK)} sesji` },
    { key: 'pasek-s', pos: [(split + MX1) / 2, BAR_Y, 0], size: [MX1 - split, 0.5, 0.1], color: 'blue', tags: ['pasek'], info: `mocny sprzęt: ${fmtPct(1 - W_WEAK)} sesji` },
  ];
  if (f) {
    items.push({ key: 'wskaznik', pos: [MX0 + barW * f.pick, BAR_Y + 0.55, 0.1], size: [0.18, 0.35, 0.1], color: 'accent', tags: ['wskaznik'] });
    if (f.t > 0.4) {
      const u = Math.min(1, (f.t - 0.4) / 0.6);
      const from: Vec3 = [miniX(f.value), MINI_Y + 0.2, 0.3];
      const to: Vec3 = [histX(f.value), histY(f.under) + 0.15, 0.3];
      items.push({ key: 'klocek', pos: [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, 0.3], size: [0.3, 0.3, 0.1], color: GROUP_COLOR[f.group], glow: true, tags: ['klocek'] });
    }
  }
  const bell = (m: number, color: Color, key: string): LineSeries => ({
    key,
    color,
    width: 2,
    points: Array.from({ length: 61 }, (_, i): Vec3 => {
      const x = DOMAIN[0] + ((DOMAIN[1] - DOMAIN[0]) * i) / 60;
      return [miniX(x), MINI_Y + (normalPdf(x, m, SD) / normalPdf(0, 0, SD)) * MINI_H, 0];
    }),
  });
  const pickGroup = f && f.t > 0 ? (f.group === 0 ? 'słaby' : 'mocny') : null;
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [MX0, 10.2, 0], text: 'Maszyna', style: 'title', anchor: 'left' },
    { key: 'krok1', pos: [MX0, 9.3, 0], text: '1. losuj grupę', style: 'muted', anchor: 'left' },
    { key: 'slaby', pos: [(MX0 + split) / 2, BAR_Y - 0.75, 0], text: `słaby ${fmtPct(W_WEAK)}`, color: 'orange' },
    { key: 'mocny', pos: [(split + MX1) / 2, BAR_Y - 0.75, 0], text: `mocny ${fmtPct(1 - W_WEAK)}`, color: 'blue' },
    { key: 'krok2', pos: [MX0, 6.4, 0], text: '2. losuj czas z dzwonu grupy', style: 'muted', anchor: 'left' },
    { key: 'ostatnia', pos: [MX0, 0.9, 0], text: v.last ?? (pickGroup ? `wybrano: ${pickGroup}` : ''), style: 'value', anchor: 'left', opacity: v.last || pickGroup ? 1 : 0 },
  ];
  if (v.note) labels.push({ key: 'uwaga', pos: [MX0, -0.4, 0], text: v.note, style: 'value', color: 'accent', anchor: 'left' });
  return [
    { kind: 'blocks', id: 'maszyna', shape: 'box', items },
    { kind: 'lines', id: 'maszyna-dzwony', series: [bell(M_WEAK, 'orange', 'w'), bell(M_STRONG, 'blue', 's')] },
    { kind: 'axis', id: 'maszyna-os', from: [MX0, MINI_Y, 0], to: [MX1, MINI_Y, 0], ticks: [10, 20, 30].map((x) => ({ t: (x - DOMAIN[0]) / (DOMAIN[1] - DOMAIN[0]), label: fmtInt(x) })) },
    { kind: 'labels', id: 'maszyna-podpisy', items: labels.filter((l) => l.text !== '') },
  ];
}

export function mainScene(v: MainView): SceneSpec {
  const bins = v.data ? binGroups(v.data.values, v.data.hw, DOMAIN, BIN, v.shown) : null;
  const markers: Marker[] = [...(v.budget ? [{ key: 'budzet', x: BUDGET, color: 'accent' as Color, text: `budżet ${fmtInt(BUDGET)} ms`, tag: 'budzet' }] : []), ...(v.markers ?? [])];
  const hist = chartActors({
    id: 'hist', box: HIST, domain: DOMAIN, yMax: Y_MAX, xStep: 4, xTitle: 'średni czas klatki sesji [ms]', yTitle: 'sesje w koszyku',
    bins, color: v.color, curves: v.mix ? mixCurves(v.mix, N * BIN, { bell: v.bell }) : [], markers, shadeFrom: v.budget ? BUDGET : null,
  });
  const cdfMix = v.mix;
  const cdf = chartActors({
    id: 'cdf', box: CDF_BOX, domain: DOMAIN, yMax: 1, xStep: 4, yTitle: 'szansa poniżej', yTicks: [0, 0.5, 1], yFmt: (y) => fmtNum(y, 1), hidden: !v.cdf || !cdfMix,
    curves: cdfMix
      ? [
          { key: 'w', f: (x) => normalCdf(x, cdfMix.comps[0].m, cdfMix.sd), color: 'orange', width: 1.6 },
          { key: 's', f: (x) => normalCdf(x, cdfMix.comps[cdfMix.comps.length - 1].m, cdfMix.sd), color: 'blue', width: 1.6 },
          { key: 'c', f: (x) => cdfMix.comps.reduce((s, c) => s + c.w * normalCdf(x, c.m, cdfMix.sd), 0), color: 'ink', width: 3 },
        ]
      : [],
    markers: v.cdf?.markers ?? [],
    levels: [{ key: 'poziom95', x: 0.95, color: 'accent', dashed: true, text: fmtNum(0.95) }],
  });
  return { camera: CAM, actors: [...machineActors(v), ...hist, ...cdf], caption: v.caption };
}

/** Kamera wykresu na całą szerokość (pułapki, zadania, piaskownica). */
export const WIDE_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 11, viewWidth: 16 };
export const WIDE_BOX: Box = { x0: -6.2, x1: 7.4, y0: -3.6, h: 7.4 };
export const SAND_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 16 };
export const SAND_BOX: Box = { x0: -6.2, x1: 7.4, y0: -5, h: 10.6 };
