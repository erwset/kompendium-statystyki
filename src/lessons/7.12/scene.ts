/**
 * Lekcja 7.12 — scena płaska: oś różnicy „po − przed”, pas marginesu, przedziały jako poziome odcinki.
 * Kolory (przegląd części 7): pas marginesu niebieski blady („równoważne”), obszar pogorszenia pomarańczowy blady,
 * przedziały pomarańczowe (gruby = 90%, cienki = 95%), dzwony sceptyków niebieskie, wynik fioletowy (`accent`).
 */
import { fmtFixed, fmtNum, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { normalPdf } from '../../stats/prob';
import { MARGIN, type Verdict } from './model';

export interface Layout { cam: CameraSpec; yAxis: number; yTop: number }
const cam = (h: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: h, viewWidth: 22 });
/** Kroki i piaskownica (684 × 631), pułapki (667 × 450), zadania (624 × 470). */
export const L_STEPS: Layout = { cam: cam(20.3), yAxis: -2.5, yTop: 8.6 };
export const L_TRAP: Layout = { cam: cam(14.85), yAxis: -4.4, yTop: 4.4 };
export const L_TASK: Layout = { cam: cam(16.6), yAxis: -5, yTop: 5 };

export const WIDE: [number, number] = [-2.5, 2.5];
export const ZOOM: [number, number] = [-0.6, 0.6];
const X0 = -9, X1 = 9;

/** Liczby w ms ze znakiem, dwa miejsca („+1,73”, „−0,08”). */
export const ms2 = (v: number): string => fmtSigned(v, 2);
export const range2 = (lo: number, hi: number): string => `${ms2(lo)} … ${ms2(hi)}`;
export const fmtSe = (se: number): string => fmtFixed(se, 3);
export const fmtMargin = (m: number): string => fmtFixed(m, 2);

/** Werdykt z tabeli kroku 6, krótko (podpisy). */
export const VERDICT_TEXT: Record<Verdict, string> = {
  rownowazne: 'równoważne, różnicy nie wykazano',
  'rozne-i-rownowazne': 'różne i równoważne',
  gorzej: 'istotnie gorzej',
  lepiej: 'istotnie lepiej',
  nierozstrzygniete: 'nierozstrzygnięte',
};

export interface Row {
  key: string; y: number; text: string;
  lo90?: number; hi90?: number; lo95?: number; hi95?: number;
  color?: Color; tags?: string[];
}
export interface Thin { lo: number; hi: number; ok: boolean }
export interface SceneOpts {
  layout: Layout; domain: [number, number]; margin?: number;
  /** Obszar „pogorszenie, które się liczy” (i lustrzany „poprawa”, gdy `better`). */
  worse: boolean; better?: boolean; bandLabel?: boolean;
  rows: Row[];
  many?: Thin[];
  bells?: { se: number; labels: [string, string] };
  marker?: { value: number; text: string };
  caption: string; overlays?: OverlaySpec[]; emphasize?: string[];
}

const BELL_POINTS = 61;

export function sceneOf(o: SceneOpts): SceneSpec {
  const { layout: L, domain: [d0, d1] } = o;
  const m = o.margin ?? MARGIN;
  const xRaw = (v: number): number => X0 + ((v - d0) / (d1 - d0)) * (X1 - X0);
  const xOf = (v: number): number => Math.min(X1, Math.max(X0, xRaw(v)));
  const yMid = (L.yAxis + L.yTop) / 2, hBand = L.yTop - L.yAxis;
  const step = d1 - d0 <= 1.5 ? 0.2 : d1 - d0 <= 3 ? 0.5 : 1;
  const ticks = axisTicks([d0, d1], Math.round((d1 - d0) / step), (v) => fmtNum(v, 2));
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'pas', center: [(xOf(-m) + xOf(m)) / 2, yMid, -0.3], size: [Math.max(0.01, xOf(m) - xOf(-m)), hBand], normal: 'z', color: 'blueSoft', opacity: 0.45, tags: ['margines'] },
    { kind: 'plane', id: 'gorzej', center: [(xOf(m) + X1) / 2, yMid, -0.35], size: [Math.max(0.01, X1 - xOf(m)), hBand], normal: 'z', color: 'orangeSoft', opacity: o.worse ? 0.4 : 0, tags: ['gorzej'] },
    { kind: 'plane', id: 'lepiej', center: [(X0 + xOf(-m)) / 2, yMid, -0.35], size: [Math.max(0.01, xOf(-m) - X0), hBand], normal: 'z', color: 'orangeSoft', opacity: o.better ? 0.25 : 0, tags: ['gorzej'] },
    { kind: 'axis', id: 'os', from: [X0, L.yAxis, 0], to: [X1, L.yAxis, 0], ticks, tickDir: [0, -1, 0], title: 'różnica czasu klatki: po − przed (ms)' },
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[xOf(0), L.yAxis, 0.05], [xOf(0), L.yTop, 0.05]], color: 'ink', width: 1.5, dashed: true }] },
  ];
  const lines: Array<{ key: string; points: Vec3[]; color: Color; width: number; tags?: string[]; opacity?: number }> = [];
  for (const r of o.rows) {
    const color = r.color ?? 'orange';
    if (r.lo95 !== undefined && r.hi95 !== undefined) lines.push({ key: `${r.key}-95`, points: [[xOf(r.lo95), r.y, 0.1], [xOf(r.hi95), r.y, 0.1]], color, width: 2, tags: r.tags });
    if (r.lo90 !== undefined && r.hi90 !== undefined) lines.push({ key: `${r.key}-90`, points: [[xOf(r.lo90), r.y, 0.15], [xOf(r.hi90), r.y, 0.15]], color, width: 7, tags: r.tags });
  }
  if (lines.length) actors.push({ kind: 'lines', id: 'przedzialy', series: lines });
  if (o.many && o.many.length) {
    const top = L.yTop - 2.4, bottom = L.yAxis + 0.6, gap = (top - bottom) / Math.max(1, o.many.length - 1);
    actors.push({ kind: 'lines', id: 'wiele', series: o.many.map((t, i) => ({
      key: `b${i}`, points: [[xOf(t.lo), top - i * gap, 0.1], [xOf(t.hi), top - i * gap, 0.1]] as Vec3[],
      color: (t.ok ? 'orange' : 'neutral') as Color, width: 1.5, opacity: t.ok ? 1 : 0.7, tags: [t.ok ? 'wykazane' : 'nie-wykazane'],
    })) });
  }
  const labels: LabelItem[] = [];
  if (o.bandLabel !== false) labels.push({ key: 'pas', pos: [(xOf(-m) + xOf(m)) / 2, L.yTop + 0.5, 0.2], text: 'równoważne', style: 'muted', color: 'blue', tags: ['margines'] });
  if (o.worse) labels.push({ key: 'gorzej', pos: [X1, L.yTop + 1.15, 0.2], text: 'pogorszenie, które się liczy', style: 'muted', color: 'orange', anchor: 'right', tags: ['gorzej'] });
  if (o.bells) {
    const s = o.bells.se, scaleY = 3.2 / normalPdf(0, 0, s), base = L.yAxis + 0.4;
    const bell = (c: number): Vec3[] => Array.from({ length: BELL_POINTS }, (_, i) => {
      const v = c - 3.5 * s + (7 * s * i) / (BELL_POINTS - 1);
      return [xOf(v), base + normalPdf(v, c, s) * scaleY, 0.05] as Vec3;
    });
    actors.push({ kind: 'lines', id: 'dzwony', series: [
      { key: 'gorzej', points: bell(m), color: 'blue', width: 2.5, tags: ['sceptyk'] },
      { key: 'lepiej', points: bell(-m), color: 'blue', width: 2.5, tags: ['sceptyk'] },
    ] });
    labels.push(
      { key: 'sceptyk-1', pos: [X1, base + 3.75, 0.2], text: o.bells.labels[0], style: 'normal', color: 'blue', anchor: 'right', tags: ['sceptyk'] },
      { key: 'sceptyk-2', pos: [X0, base + 3.75, 0.2], text: o.bells.labels[1], style: 'normal', color: 'blue', anchor: 'left', tags: ['sceptyk'] },
    );
  }
  if (o.marker) {
    actors.push({ kind: 'blocks', id: 'wynik', shape: 'sphere', items: [{ key: 'w', pos: [xOf(o.marker.value), L.yAxis + 0.4, 0.3], size: [0.45, 0.45, 0.45], color: 'accent', glow: true, tags: ['wynik'], info: o.marker.text }] });
    labels.push({ key: 'wynik', pos: [xOf(o.marker.value), L.yAxis + 0.95, 0.3], text: o.marker.text, style: 'value', color: 'accent', tags: ['wynik'] });
  }
  for (const r of o.rows) labels.push({ key: `r-${r.key}`, pos: [X0 - 1.2, r.y + 0.5, 0.2], text: r.text, style: 'normal', anchor: 'left', tags: r.tags });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: L.cam, actors, overlays: o.overlays, emphasize: o.emphasize, caption: o.caption };
}
