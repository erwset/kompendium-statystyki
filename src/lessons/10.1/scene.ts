/**
 * Lekcja 10.1 — sceny. Kroki i piaskownica: [3D] pięć płyt w głąb (z = 0 szereg, −4 trend, −8 rytm tygodniowy,
 * −12 rytm dobowy, −16 reszta), wspólna oś czasu i wspólna skala pionowa. Pułapki i zadania: wykres płaski (ortho).
 * Kolory: ink = szereg, accent = trend (wyłowiony przez metodę), blueSoft = rytm tygodniowy, blue = rytm dobowy,
 * neutral = reszta, przerywana muted = prawda z generatora.
 */
import { fmtInt } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, CameraSpec, Color, LabelItem, LinesSpec, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { DAYS, DAY_H, HOURS, WEEK_H } from './model';

export const XL = -10.5, XR = 10.5, K = 0.018;
export const Z_LAYERS = [0, -4, -8, -12, -16] as const;
export const LAYER_COLORS: Color[] = ['ink', 'accent', 'blueSoft', 'blue', 'neutral'];
export const LAYER_NAMES = ['szereg', 'trend', 'rytm tygodniowy', 'rytm dobowy', 'reszta'];
export const X = (t: number): number => XL + ((XR - XL) * t) / (HOURS - 1);
export const Y = (v: number): number => v * K;
const PY0 = -1.5, PY1 = 4.4, PLATE_W = XR - XL + 0.8;
const elev = (38 * Math.PI) / 180, DIST = 39;
const TARGET: Vec3 = [-0.4, 1.2, -8];
export const CAM_OBLIQUE: CameraSpec = { mode: 'persp', position: [TARGET[0], TARGET[1] + DIST * Math.sin(elev), TARGET[2] + DIST * Math.cos(elev)], target: TARGET, fov: 40, viewWidth: 34 };
export const CAM_FRONT: CameraSpec = { mode: 'persp', position: [TARGET[0], 1.4, 34], target: [TARGET[0], 1.4, -8], fov: 40, viewWidth: 28, orbit: false };

export interface LayerLine { key: string; z: number; values?: ArrayLike<number>; points?: Vec3[]; color: Color; width?: number; dashed?: boolean; opacity?: number; tags?: string[] }
export interface CutItem { key: string; layer: number; text: string }
export interface LayerOpts {
  frontName: string;
  lines: LayerLine[];
  cut?: { hour: number; items: CutItem[] } | null;
  window?: { center: number; opacity: number } | null;
  overlay?: OverlaySpec | null;
  camera?: CameraSpec;
  names?: string[];
  caption: string;
}
const DUMMY: Vec3[] = [[XL, 0, 0], [XL, 0, 0]];
/** Punkty linii: godziny z wartością skończoną → [x, y, z]. */
const pointCache = new WeakMap<object, Map<number, Vec3[]>>();
export function linePoints(values: ArrayLike<number>, z: number): Vec3[] {
  const byZ = pointCache.get(values as object), hit = byZ?.get(z);
  if (hit) return hit;
  const pts = pointsOf(values, z);
  if (!(Z_LAYERS as readonly number[]).includes(z)) return pts;   // kopie w locie: bez pamięci
  if (byZ) byZ.set(z, pts); else pointCache.set(values as object, new Map([[z, pts]]));
  return pts;
}
function pointsOf(values: ArrayLike<number>, z: number): Vec3[] {
  const pts: Vec3[] = [];
  for (let t = 0; t < values.length; t++) if (Number.isFinite(values[t])) pts.push([X(t), Y(values[t]), z]);
  return pts.length >= 2 ? pts : DUMMY;
}
const series = (l: LayerLine): LinesSpec['series'][number] => ({
  key: l.key, points: l.points ?? linePoints(l.values ?? [], l.z), color: l.color, width: l.width ?? 2, dashed: l.dashed, opacity: l.opacity, tags: l.tags,
});
export const WEEK_TICKS: AxisTick[] = Array.from({ length: DAYS / 7 }, (_, k) => ({ t: (WEEK_H / 2 + k * WEEK_H) / (HOURS - 1), label: `tydz. ${k + 1}` }));

/** Scena [3D] warstw — zawsze ten sam zestaw aktorów (płynne przejścia i animacje). */
export function layerScene(o: LayerOpts): SceneSpec {
  const names = o.names ?? LAYER_NAMES;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [XR + 0.3, 0, 0], to: [XR + 0.3, Y(200), 0], ticks: [{ t: 0, label: '0' }, { t: 0.5, label: fmtInt(100) }, { t: 1, label: fmtInt(200) }], tickDir: [1, 0, 0] },
    { kind: 'axis', id: 'os-x', from: [XL, PY0, 0], to: [XR, PY0, 0], ticks: WEEK_TICKS, tickDir: [0, -1, 0] },
    { kind: 'lines', id: 'polnoce', series: Array.from({ length: DAYS - 1 }, (_, d) => ({ key: `p${d}`, points: [[X((d + 1) * DAY_H), PY0, 0.01], [X((d + 1) * DAY_H), PY0 + 0.25, 0.01]] as Vec3[], color: 'grid' as Color, width: 1 })) },
    ...Z_LAYERS.map((z, i): ActorSpec => ({ kind: 'plane', id: `plyta-${i}`, center: [(XL + XR) / 2, (PY0 + PY1) / 2, z - 0.02], size: [PLATE_W, PY1 - PY0], normal: 'z', color: LAYER_COLORS[i] === 'ink' ? 'floor' : LAYER_COLORS[i], opacity: 0.07, outline: true })),
    { kind: 'lines', id: 'zera', series: Z_LAYERS.slice(1).map((z, i) => ({ key: `z${i + 1}`, points: [[XL, 0, z], [XR, 0, z]] as Vec3[], color: 'grid' as Color, width: 1 })) },
    { kind: 'lines', id: 'warstwy', series: o.lines.map(series) },
    { kind: 'plane', id: 'okno', center: [X(o.window?.center ?? WEEK_H / 2), (PY0 + PY1) / 2, 0.03], size: [X(WEEK_H) - X(0), PY1 - PY0], normal: 'z', color: 'accent', opacity: o.window?.opacity ?? 0 },
    { kind: 'plane', id: 'przekroj', center: [X(o.cut?.hour ?? 0), (PY0 + PY1) / 2, -8], size: [17, PY1 - PY0], normal: 'x', color: 'highlight', opacity: o.cut ? 0.14 : 0, outline: !!o.cut },
  ];
  const front = o.camera === CAM_FRONT;   // widok z przodu: warstwy na sobie, podpisy tylko dla szeregu
  const items: LabelItem[] = Z_LAYERS.filter((_, i) => !front || i === 0).map((z, i) => ({ key: `n${i}`, pos: [XL - 0.3, 0, z] as Vec3, text: i === 0 ? o.frontName : names[i], anchor: 'right' as const, color: LAYER_COLORS[i], style: 'normal' as const }));
  if (o.cut) for (const c of o.cut.items.filter((x) => !front || x.layer === 0)) items.push({ key: `c-${c.key}`, pos: [X(o.cut.hour) + 0.2, PY1 + 0.5, Z_LAYERS[c.layer]], text: c.text, anchor: 'left', style: 'value', color: LAYER_COLORS[c.layer] });
  actors.push({ kind: 'labels', id: 'podpisy', items });
  return { camera: o.camera ?? CAM_OBLIQUE, actors, overlays: o.overlay ? [o.overlay] : [], caption: o.caption };
}

// ───────────── wykres płaski (pułapki, zadania) ─────────────

export interface Frame { w: number; h: number }
export const F_TRAP: Frame = { w: 22.2, h: 15 };
export const F_TASK: Frame = { w: 20.8, h: 15.7 };
export interface FlatLine { key: string; values: ArrayLike<number>; color: Color; width?: number; dashed?: boolean; opacity?: number }
export interface Panel { domain: [number, number]; ticks: number; title: string; lines: FlatLine[]; zero?: boolean; fmt?: (v: number) => string }
export interface FlatOpts { f: Frame; panels: Panel[]; marks?: { key: string; hour: number; color: Color }[]; labels?: (geo: FlatGeo) => LabelItem[]; caption: string }
export interface FlatGeo { x: (t: number) => number; y: (panel: number, v: number) => number; x0: number; x1: number; top: (panel: number) => number }

export function flatScene(o: FlatOpts): SceneSpec {
  const { f } = o, x0 = -f.w / 2 + 3.6, x1 = f.w / 2 - 0.8, yb = -f.h / 2 + 1.6, yt = f.h / 2 - 1.5, gap = 1.6;
  const ph = (yt - yb - gap * (o.panels.length - 1)) / o.panels.length;
  const lo = (i: number): number => yt - (i + 1) * ph - i * gap;
  const geo: FlatGeo = {
    x: (t) => x0 + ((x1 - x0) * t) / (HOURS - 1),
    y: (i, v) => { const [a, b] = o.panels[i].domain; return lo(i) + ((Math.min(b, Math.max(a, v)) - a) / (b - a)) * ph; },
    x0, x1, top: (i) => lo(i) + ph,
  };
  const actors: ActorSpec[] = [];
  o.panels.forEach((p, i) => {
    actors.push({ kind: 'axis', id: `os-y${i}`, from: [x0, lo(i), 0], to: [x0, lo(i) + ph, 0], ticks: axisTicks(p.domain, p.ticks, p.fmt ?? fmtInt), tickDir: [-1, 0, 0], title: p.title });
    const ser: LinesSpec['series'] = p.lines.map((l) => {
      const pts: Vec3[] = [];
      for (let t = 0; t < l.values.length; t++) if (Number.isFinite(l.values[t])) pts.push([geo.x(t), geo.y(i, l.values[t]), 0.1]);
      return { key: l.key, points: pts.length >= 2 ? pts : [[x0, lo(i), 0], [x0, lo(i), 0]], color: l.color, width: l.width ?? 2, dashed: l.dashed, opacity: l.opacity };
    });
    if (p.zero) ser.unshift({ key: 'zero', points: [[x0, geo.y(i, 0), 0], [x1, geo.y(i, 0), 0]], color: 'grid', width: 1 });
    actors.push({ kind: 'lines', id: `linie${i}`, series: ser });
  });
  actors.push({ kind: 'axis', id: 'os-x', from: [x0, yb, 0], to: [x1, yb, 0], ticks: WEEK_TICKS, tickDir: [0, -1, 0] });
  actors.push({ kind: 'lines', id: 'kreski', series: (o.marks ?? []).map((m) => ({ key: m.key, points: [[geo.x(m.hour), yb, 0.05], [geo.x(m.hour), yt, 0.05]] as Vec3[], color: m.color, width: 2, dashed: true })) });
  actors.push({ kind: 'labels', id: 'podpisy', items: o.labels ? o.labels(geo) : [] });
  return { camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w }, actors, caption: o.caption };
}
