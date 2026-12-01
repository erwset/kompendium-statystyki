/**
 * Lekcja 14.1 — obraz: chmura graczy w trzech osiach (x = minuty w Arenie, y = teleporty, z = długość sesji),
 * środki skupisk (sześciany `accent` z numerem), gracz P z odcinkami do środków, wykres łokcia i sylwetki
 * pod chmurą. Każdy obraz ma ten sam komplet aktorów (puste, gdy niepotrzebne).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import type { ActorSpec, BlockItem, CameraSpec, ColorRole, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { SECONDS, type Fit, type Vec } from './model';

// ───────────────────────────── teksty ─────────────────────────────

export const graczy = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
export const v3 = (v: readonly number[], d = 0): string => `(${v.map((x) => fmtFixed(x, d)).join('; ')})`;
export const sil2 = (s: number): string => fmtFixed(s, 2);
export const pct = (x: number): string => `${fmtFixed(x * 100, 1)}%`;

// ───────────────────────────── geometria ─────────────────────────────

const SX = 0.2, SY = 0.2, SZ = 0.1;
export const XL = 40 * SX, YL = 30 * SY, ZL = 70 * SZ;
export const at = (v: readonly number[]): Vec3 => [v[0] * SX, v[1] * SY, v[2] * SZ];
export const CLUSTER_COLORS: ColorRole[] = ['blue', 'orange', 'neutral', 'blueSoft', 'orangeSoft', 'muted', 'ink', 'highlight'];

const TARGET: Vec3 = [XL / 2 + 0.6, YL / 2 - 0.4, ZL / 2];
/** Widok z ukosa, ok. 35° nad podłogą; obracanie włączone. */
export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [TARGET[0] + 15, TARGET[1] + 14.8, TARGET[2] + 15], target: TARGET, fov: 32, viewWidth: 14, orbit: true };
/** Płaskie ujęcie z przodu: chmura (Arena × teleporty) i wykresy pod nią. */
export const CAM_CHART: CameraSpec = { mode: 'ortho', position: [4.4, -0.9, 40], target: [4.4, -0.9, 0], viewHeight: 16.5, viewWidth: 14 };
/** Płaskie ujęcie z ukosa (pułapki i zadania): rzut prostokątny chmury. */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [TARGET[0] + 15, TARGET[1] + 15.6, TARGET[2] + 15], target: [TARGET[0], TARGET[1] + 0.8, TARGET[2]], viewHeight: 14, viewWidth: 15 };

// ───────────────────────────── wykres pod chmurą ─────────────────────────────

export interface ChartData {
  curve: readonly Fit[];
  /** Druga krzywa sylwetki (dane bez struktury) — gdy pokazana. */
  none?: readonly Fit[] | null;
  k: number;
}
const CH_Y0 = -7.2, CH_H = 4.6, CH_W = 3.4, CH1 = 0, CH2 = 5.2, CH_Z = ZL;
const kx = (x0: number, k: number): number => x0 + ((k - 1) / 5) * CH_W;

function chartActors(c: ChartData | null): ActorSpec[] {
  const on = c !== null;
  const curve = c?.curve ?? [];
  const wMax = Math.max(1, ...curve.map((f) => f.wcss));
  const wTop = Math.ceil(wMax / 500) * 500;
  const wy = (w: number): number => CH_Y0 + (w / wTop) * CH_H;
  const sy = (s: number): number => CH_Y0 + Math.max(0, s) * CH_H;
  const kTicks = on ? [1, 2, 3, 4, 5, 6].map((k) => ({ t: (k - 1) / 5, label: fmtInt(k) })) : [];
  const sils = (fs: readonly Fit[]): Vec3[] => fs.filter((f) => f.k > 1).map((f) => [kx(CH2, f.k), sy(f.sil), CH_Z]);
  const series: LineSeries[] = on
    ? [
        { key: 'w', points: curve.map((f) => [kx(CH1, f.k), wy(f.wcss), CH_Z]), color: 'blue', width: 3, tags: ['wcss'] },
        { key: 's', points: sils(curve), color: 'orange', width: 3, tags: ['sylwetka'] },
        { key: 's0', points: sils(c?.none ?? curve), color: 'neutral', width: 3, dashed: true, opacity: c?.none ? 1 : 0, tags: ['bez-struktury'] },
      ]
    : [];
  const marks: BlockItem[] = [];
  if (c) {
    const f = curve.find((x) => x.k === c.k);
    if (f) {
      marks.push({ key: 'mw', pos: [kx(CH1, c.k), wy(f.wcss), CH_Z + 0.05], size: 0.28, color: 'highlight', info: `k = ${c.k}: suma kwadratów ${fmtFixed(f.wcss, 0)}` });
      if (c.k > 1) marks.push({ key: 'ms', pos: [kx(CH2, c.k), sy(f.sil), CH_Z + 0.05], size: 0.28, color: 'highlight', info: `k = ${c.k}: sylwetka ${sil2(f.sil)}` });
    }
  }
  const op = on ? 1 : 0;
  return [
    { kind: 'axis', id: 'w-k', from: [CH1, CH_Y0, CH_Z], to: [CH1 + CH_W, CH_Y0, CH_Z], ticks: kTicks, title: on ? 'liczba skupisk k' : undefined, opacity: op },
    { kind: 'axis', id: 'w-y', from: [CH1, CH_Y0, CH_Z], to: [CH1, CH_Y0 + CH_H, CH_Z], ticks: on ? axisTicks([0, wTop], 4, fmtInt) : [], tickDir: [-1, 0, 0], title: on ? 'suma kwadratów' : undefined, opacity: op },
    { kind: 'axis', id: 's-k', from: [CH2, CH_Y0, CH_Z], to: [CH2 + CH_W, CH_Y0, CH_Z], ticks: kTicks, title: on ? 'liczba skupisk k' : undefined, opacity: op },
    { kind: 'axis', id: 's-y', from: [CH2, CH_Y0, CH_Z], to: [CH2, CH_Y0 + CH_H, CH_Z], ticks: on ? axisTicks([0, 1], 4, (v) => fmtNum(v, 2)) : [], tickDir: [-1, 0, 0], title: on ? 'średnia sylwetka' : undefined, opacity: op },
    { kind: 'lines', id: 'wykres', series },
    { kind: 'blocks', id: 'wykres-znacznik', shape: 'box', items: marks },
  ];
}


// ───────────────────────────── podpisy bez nakładania ─────────────────────────────

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V): V => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const crossV = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Rzut punktu sceny na piksele (to samo dopasowanie kamery co silnik) — do pomijania nachodzących numerów środków. */
function projector(cam: CameraSpec, area: PixelArea): (p: Vec3) => [number, number] {
  const { W, H } = area, aspect = W / H, fov = ((cam.fov ?? 40) * Math.PI) / 180;
  let pos = [...cam.position] as V;
  const target = [...cam.target] as V;
  let vh = cam.viewHeight ?? 12;
  if (cam.mode === 'ortho') { if (cam.viewWidth) vh = Math.max(vh, cam.viewWidth / aspect); }
  else if (cam.viewWidth) {
    const visible = 2 * Math.hypot(...sub(pos, target)) * Math.tan(fov / 2) * aspect;
    if (visible < cam.viewWidth) { const k = cam.viewWidth / visible; pos = [0, 1, 2].map((j) => target[j] + (pos[j] - target[j]) * k) as V; }
  }
  const f = norm(sub(target, pos)), r = norm(crossV(f, [0, 1, 0])), u = crossV(r, f), t = Math.tan(fov / 2);
  return (p) => {
    const d = sub(p as V, pos);
    if (cam.mode === 'ortho') return [W / 2 + (dot(d, r) * H) / vh, H / 2 - (dot(d, u) * H) / vh];
    const z = dot(d, f);
    return [W / 2 + (dot(d, r) / (z * t * aspect)) * (W / 2), H / 2 - (dot(d, u) / (z * t)) * (H / 2)];
  };
}
const CHAR: Record<string, [number, number]> = { value: [8.8, 15], muted: [6.6, 12], normal: [7, 13] };
type Box = [number, number, number, number];
function boxOf(at: [number, number], l: LabelItem): Box {
  const [c, font] = CHAR[l.style ?? 'normal'] ?? CHAR.normal, w = l.text.length * c + 10, h = font * 1.25 + 2;
  let x0 = at[0] - w / 2, y0 = at[1] - h / 2;
  if (l.anchor === 'left') x0 = at[0] + 4;
  if (l.anchor === 'right') x0 = at[0] - 4 - w;
  if (l.anchor === 'top') y0 = at[1] + 3;
  if (l.anchor === 'bottom') y0 = at[1] - 3 - h;
  return [x0 - 3, y0 - 3, x0 + w + 3, y0 + h + 3];
}
const hits = (a: Box, b: Box): boolean => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1]);
/** Zostawia stałe podpisy, a z opcjonalnych (numery środków) tylko te, które na nic nie nachodzą i mieszczą się w kadrze. */
function declutter(fixed: LabelItem[], optional: LabelItem[], obstacles: Vec3[], cam: CameraSpec, area: PixelArea): LabelItem[] {
  const pr = projector(cam, area);
  const boxes: Box[] = fixed.map((l) => boxOf(pr(l.pos), l));
  for (const p of obstacles) { const [x, y] = pr(p); boxes.push([x - 30, y - 12, x + 30, y + 12]); }
  const out = [...fixed];
  for (const l of optional) {
    const b = boxOf(pr(l.pos), l);
    if (b[0] < 0 || b[1] < 0 || b[2] > area.W || b[3] > area.H || boxes.some((x) => hits(x, b))) continue;
    boxes.push(b);
    out.push(l);
  }
  return out;
}

// ───────────────────────────── chmura ─────────────────────────────

export interface CloudOpts {
  rows: readonly number[][];
  /** Numer skupiska każdego gracza; null = przed przypisaniem (wszyscy `neutral`). */
  labels: readonly number[] | null;
  /** Do animacji: gracz i pokolorowany, gdy colored(i). */
  colored?: (i: number) => boolean;
  centers?: readonly (readonly number[])[] | null;
  /** Gracz P: null = schowany; liczba = numer skupiska (kolor), −1 = przed przypisaniem. */
  p?: { pos: readonly number[]; label: number } | null;
  /** Przykładowe środki A, B, C (krok 2). */
  hand?: Record<string, Vec> | null;
  /** Odcinki od P do punktów (w minutach). */
  segments?: { to: readonly number[]; strong: boolean }[];
  seconds?: boolean;
  chart?: ChartData | null;
  camera?: CameraSpec;
  /** Obszar sceny w pikselach (do pomijania nachodzących numerów środków). */
  area?: PixelArea;
  table?: OverlaySpec | null;
  caption: string;
  emphasize?: string[];
}

/** Tytuły osi jako podpisy przy końcach osi (tytuł w środku skośnej osi zachodziłby na kreski). */
function axisTitles(chartMode: boolean, seconds: boolean): LabelItem[] {
  return [
    { key: 'x', pos: [XL + 0.3, 0.15, ZL], text: 'Arena [min/sesję]', style: 'muted', anchor: 'left' },
    { key: 'y', pos: [0, YL + 0.75, 0], text: 'teleporty na sesję', style: 'muted', anchor: 'bottom' },
    { key: 'z', pos: [XL, 0.15, -0.3], text: seconds ? 'sesja [s]' : 'sesja [min]', style: 'muted', anchor: 'left', opacity: chartMode ? 0 : 1 },
  ];
}

export function cloudScene(o: CloudOpts): SceneSpec {
  const chartMode = !!o.chart;
  const items: BlockItem[] = o.rows.map((r, i) => {
    const l = o.labels && (!o.colored || o.colored(i)) ? o.labels[i] : -1;
    return { key: `g${i}`, pos: at(r), size: 0.13, color: l >= 0 ? CLUSTER_COLORS[l % CLUSTER_COLORS.length] : 'neutral', opacity: 0.85, tags: l >= 0 ? [`s${l}`] : ['gracze'] };
  });
  const centers: BlockItem[] = (o.centers ?? []).map((c, i) => ({ key: `c${i}`, pos: at(c), size: 0.38, color: 'accent', tags: ['srodek'], info: `środek ${i + 1}: Arena ${fmtFixed(c[0], 1)} min, teleporty ${fmtFixed(c[1], 1)}, sesja ${fmtFixed(c[2], 1)} min` }));
  const numbers: LabelItem[] = (o.centers ?? []).map((c, i) => {
    const p = at(c);
    return { key: `n${i}`, pos: [p[0], p[1] + 0.3, p[2]], text: fmtInt(i + 1), style: 'value', anchor: 'bottom', color: 'accent', tags: ['srodek'] };
  });
  const labels: LabelItem[] = [];
  const extra: BlockItem[] = [];
  if (o.p) {
    const p = at(o.p.pos);
    extra.push({ key: 'P', pos: p, size: 0.26, color: o.p.label >= 0 ? CLUSTER_COLORS[o.p.label] : 'ink', tags: ['gracz-p'], info: `gracz P ${v3(o.p.pos)}` });
    labels.push({ key: 'P', pos: [p[0], p[1] - 0.2, p[2]], text: 'P', style: 'value', anchor: 'top', tags: ['gracz-p'] });
  }
  for (const [name, v] of Object.entries(o.hand ?? {})) {
    const p = at(v);
    extra.push({ key: name, pos: p, size: 0.3, color: 'muted', tags: ['reka'], info: `środek ${name} ${v3(v)}` });
    labels.push({ key: name, pos: [p[0] + 0.22, p[1], p[2]], text: name, style: 'value', anchor: 'left', tags: ['reka'] });
  }
  const segs: LineSeries[] = o.p ? (o.segments ?? []).map((s, i) => ({ key: `d${i}`, points: [at(o.p!.pos), at(s.to)], color: s.strong ? 'ink' : 'muted', width: s.strong ? 3 : 2, dashed: !s.strong, tags: ['odleglosc'] })) : [];
  const zTicks = (o.seconds ? axisTicks([0, 70 * SECONDS], 4, fmtInt) : axisTicks([0, 70], 4, fmtInt)).filter((t) => t.t < 0.75).map((t) => (t.t === 0 ? { t: 0 } : t));
  const camera = o.camera ?? (chartMode ? CAM_CHART : CAM_MAIN);
  labels.push(...axisTitles(chartMode, !!o.seconds).filter((l) => (l.opacity ?? 1) > 0));
  // kreski osi jako przeszkody dla numerów środków
  const tickPoints: Vec3[] = [
    ...[0, 10, 20, 30, 40].map((v): Vec3 => [v * SX, 0, ZL]),
    ...[10, 20, 30].map((v): Vec3 => [0, v * SY, 0]),
    ...(chartMode ? [] : [20, 40].map((v): Vec3 => [XL, 0, v * SZ])),
  ];
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [XL / 2, -0.01, ZL / 2], size: [XL, ZL], normal: 'y', color: 'floor', opacity: chartMode ? 0 : 1 },
    { kind: 'axis', id: 'os-x', from: [0, 0, ZL], to: [XL, 0, ZL], ticks: axisTicks([0, 40], 4, fmtInt), tickDir: [0, -1, 0] },
    { kind: 'axis', id: 'os-y', from: [0, 0, 0], to: [0, YL, 0], ticks: axisTicks([0, 30], 3, fmtInt).map((t) => (t.t === 0 ? { t: 0 } : t)), tickDir: [-1, 0, 0] },
    { kind: 'axis', id: 'os-z', from: [XL, 0, 0], to: [XL, 0, ZL], ticks: chartMode ? [] : zTicks, tickDir: [1, 0, 0], opacity: chartMode ? 0 : 1 },
    { kind: 'blocks', id: 'gracze', shape: 'sphere', items },
    { kind: 'blocks', id: 'wyroznione', shape: 'sphere', items: extra },
    { kind: 'blocks', id: 'srodki', shape: 'box', items: centers },
    { kind: 'lines', id: 'odcinki', series: segs },
    { kind: 'labels', id: 'podpisy', items: declutter(labels, numbers, tickPoints, camera, o.area ?? SCENE_AREA.kroki) },
    ...chartActors(o.chart ?? null),
  ];
  return { camera, actors, overlays: o.table ? [o.table] : [], caption: o.caption, emphasize: o.emphasize };
}

/** Panel „skupisko — liczba graczy — środek". */
export function clusterTable(labels: readonly number[], centers: readonly (readonly number[])[], seconds = false): OverlaySpec {
  const sizes = centers.map((_, c) => labels.filter((l) => l === c).length);
  return {
    kind: 'table', id: 'skupiska', placement: 'corner', title: 'Skupiska',
    columns: ['graczy', seconds ? 'środek (Arena; tel.; sesja s)' : 'środek (Arena; tel.; sesja)'],
    rows: centers.map((c, i) => ({ header: `${i + 1}`, cells: [{ text: fmtInt(sizes[i]) }, { text: v3(seconds ? [c[0], c[1], c[2] * SECONDS] : c, seconds ? 0 : 1) }] })),
  };
}
