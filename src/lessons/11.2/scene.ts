/**
 * Lekcja 11.2 — sceny. Kroki i piaskownica: [3D] dwa pasy szeregu jeden za drugim w głąb:
 * przedni (z = +2) — świat, który się wydarzył; tylny (z = −2) — świat bez zmiany.
 * Kolory: blue = bez zmiany / przed, orange = ze zmianą / po, przerywana muted = prawda z generatora
 * („tylko w symulacji”), accent = zastępstwo świata bez zmiany i szczeble efektu, blueSoft = pas niepewności.
 * Pułapki i zadania: wykres płaski (ortho) z jednym pasem.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { mean } from '../../stats/describe';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LinesSpec, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BUILD, WEEK } from './model';

export const XL = -10, XR = 10, H = 5.5, Z_FRONT = 2, Z_BACK = -2;
export const LESSON_DOMAIN: [number, number] = [17, 22.5];
const TARGET: Vec3 = [0, 2.4, 0];
const DIST = 36, YAW = (35 * Math.PI) / 180, ELEV = (20 * Math.PI) / 180;
export const CAM_FRONT: CameraSpec = { mode: 'persp', position: [TARGET[0], TARGET[1], DIST], target: TARGET, fov: 40, viewWidth: 26, orbit: false };
export const CAM_OBLIQUE: CameraSpec = {
  mode: 'persp', target: TARGET, fov: 40, viewWidth: 27, orbit: true,
  position: [TARGET[0] + DIST * Math.cos(ELEV) * Math.sin(YAW), TARGET[1] + DIST * Math.sin(ELEV), TARGET[2] + DIST * Math.cos(ELEV) * Math.cos(YAW)],
};

export interface SubLine { key: string; values: readonly number[]; opacity: number; reveal?: number }
export interface Look {
  cam: CameraSpec;
  zBack: number;          // tylny pas: z (animacja „wyjeżdża w głąb” z +2 do −2)
  backOp: number;         // tylny pas dni przed zmianą
  backPostOp: number;     // tylny pas dni po zmianie (prawda z generatora)
  rungOp: number;         // szczeble efektu
  frontMeanOp: number;    // średnie przed/po na przednim pasie
  backMeanOp: number;     // średnie na tylnym pasie
  subs: SubLine[];        // linie zastępcze (stały zestaw kluczy)
  band: { lo: readonly number[]; hi: readonly number[]; opacity: number } | null;
  overlay: OverlaySpec | null;
  caption: string;
}
export interface WorldData { observed: readonly number[]; noChange: readonly number[]; deploy: number; n: number; domain: [number, number] }

const xOf = (n: number) => (d: number): number => XL + ((XR - XL) * d) / (n - 1);
const yOf = ([a, b]: [number, number]) => (v: number): number => ((Math.min(b, Math.max(a, v)) - a) / (b - a)) * H;
const DUMMY: Vec3[] = [[XL, 0, 0], [XL, 0, 0]];
function pts(values: readonly number[], from: number, to: number, x: (d: number) => number, y: (v: number) => number, z: number): Vec3[] {
  const out: Vec3[] = [];
  for (let t = from; t < to; t++) if (Number.isFinite(values[t])) out.push([x(t), y(values[t]), z]);
  return out.length >= 2 ? out : DUMMY;
}
/** Linia rysowana od lewej: punkty za czubkiem zbiegają do czubka (stała liczba punktów). */
function revealed(p: Vec3[], r: number): Vec3[] {
  if (r >= 1) return p;
  const k = Math.max(0, r) * (p.length - 1), i = Math.floor(k), f = k - i;
  const tip: Vec3 = i + 1 < p.length ? [lerp(p[i][0], p[i + 1][0], f), lerp(p[i][1], p[i + 1][1], f), p[i][2]] : p[i];
  return p.map((q, j) => (j <= i ? q : tip));
}
export function weekTicks(n: number): AxisTick[] {
  const out: AxisTick[] = [];
  for (let k = 0; (k + 1) * WEEK <= n; k++) out.push({ t: (k * WEEK + 3) / (n - 1), label: `${k + 1}` });
  return out;
}
/** Dziedzina osi z danych: pełne pół milisekundy z zapasem. */
export function domainOf(...series: ReadonlyArray<readonly number[]>): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (const v of s) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return [Math.floor((lo - 0.2) * 2) / 2, Math.ceil((hi + 0.2) * 2) / 2];
}

/** Scena [3D] dwóch światów — zawsze ten sam zestaw aktorów (płynne przejścia). */
export function worldScene(w: WorldData, look: Look, names: { front: string; back: string; frontMeans?: [string, string]; backMeans?: [string, string] }): SceneSpec {
  const { observed: obs, noChange: cf, deploy, n } = w;
  const x = xOf(n), y = yOf(w.domain), zb = look.zBack;
  const mid = (a: number, b: number): number => x((a + b - 1) / 2);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [XL - 0.6, 0, Z_FRONT], to: [XL - 0.6, H, Z_FRONT], ticks: axisTicks(w.domain, w.domain[1] - w.domain[0] > 6 ? 3 : 5, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-x', from: [XL, 0, Z_FRONT + 0.6], to: [XR, 0, Z_FRONT + 0.6], ticks: weekTicks(n), tickDir: [0, -1, 0], title: 'tydzień' },
  ];
  for (let k = 0; k * WEEK + 5 < n; k++) {
    const a = x(k * WEEK + 4.5), b = x(Math.min(k * WEEK + 6.5, n - 0.5));
    actors.push({ kind: 'plane', id: `weekend-${k}`, center: [(a + b) / 2, -0.02, 0], size: [b - a, 6], normal: 'y', color: 'muted', opacity: 0.12 });
  }
  actors.push({ kind: 'plane', id: 'build', center: [x(deploy - 0.5), H / 2, 0], size: [6, H + 0.4], normal: 'x', color: 'neutral', opacity: 0.16, outline: true });
  actors.push({ kind: 'lines', id: 'przod', series: [
    { key: 'przed', points: pts(obs, 0, deploy, x, y, Z_FRONT), color: 'blue', width: 2.5 },
    { key: 'po', points: pts(obs, deploy, n, x, y, Z_FRONT), color: 'orange', width: 2.5 },
  ] });
  const dots: BlockItem[] = obs.map((v, t) => ({ key: `d${t}`, pos: [x(t), y(v), Z_FRONT], size: 0.16, color: (t < deploy ? 'blue' : 'orange') as Color, info: `dzień ${t}: ${fmtFixed(v, 1)} ms` }));
  actors.push({ kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots });
  actors.push({ kind: 'lines', id: 'tyl', series: [
    { key: 'przed', points: pts(cf, 0, deploy, x, y, zb), color: 'blue', width: 2.5, opacity: look.backOp },
    { key: 'po', points: pts(cf, deploy, n, x, y, zb), color: 'muted', width: 2.5, dashed: true, opacity: look.backPostOp },
  ] });
  actors.push({ kind: 'lines', id: 'efekt', series: Array.from({ length: n - deploy }, (_, i) => {
    const t = deploy + i;
    return { key: `e${t}`, points: [[x(t), y(obs[t]), Z_FRONT], [x(t), y(cf[t]), zb]] as Vec3[], color: 'accent' as Color, width: 1.5, opacity: look.rungOp };
  }) });
  const meanLine = (key: string, a: number, b: number, v: number, z: number, color: Color, op: number): LinesSpec['series'][number] =>
    ({ key, points: [[x(a), y(v), z], [x(b - 1), y(v), z]], color, width: 3, opacity: op });
  const pre = mean(obs.slice(0, deploy)), post = mean(obs.slice(deploy)), cfPost = mean(cf.slice(deploy));
  actors.push({ kind: 'lines', id: 'srednie', series: [
    meanLine('m-przed', 0, deploy, pre, Z_FRONT + 0.05, 'blue', look.frontMeanOp),
    meanLine('m-po', deploy, n, post, Z_FRONT + 0.05, 'orange', look.frontMeanOp),
    meanLine('b-przed', 0, deploy, pre, zb + 0.05, 'blue', look.backMeanOp),
    meanLine('b-po', deploy, n, cfPost, zb + 0.05, 'muted', look.backMeanOp),
  ] });
  actors.push({ kind: 'lines', id: 'zastepstwa', series: look.subs.map((s) => ({
    key: s.key, points: revealed(pts(s.values, deploy, n, x, y, zb + 0.08), s.reveal ?? 1), color: 'accent' as Color, width: 3, dashed: true, opacity: s.opacity,
  })) });
  const bandItems: BlockItem[] = [];
  if (look.band) for (let t = deploy; t < n; t++) {
    const lo = y(look.band.lo[t]), hi = y(look.band.hi[t]);
    bandItems.push({ key: `p${t}`, pos: [x(t), (lo + hi) / 2, zb], size: [(XR - XL) / (n - 1), Math.max(0.01, hi - lo), 0.05], color: 'blueSoft', opacity: 0.35 * look.band.opacity });
  }
  actors.push({ kind: 'blocks', id: 'pas', shape: 'box', items: bandItems });
  const items: LabelItem[] = [
    { key: 'n-przod', pos: [XL, H + 0.45, Z_FRONT], text: names.front, anchor: 'left', color: 'ink' },
    { key: 'n-tyl', pos: [XL, H + 1.2, zb], text: names.back, anchor: 'left', color: 'muted', opacity: look.backOp },
    { key: 'build', pos: [x(deploy - 0.5), H + 0.45, Z_FRONT + 3], text: `build ${BUILD}`, anchor: 'left', style: 'muted' },
  ];
  if (names.frontMeans) items.push(
    { key: 'm-przed', pos: [mid(0, deploy), 0.3, Z_FRONT], text: names.frontMeans[0], style: 'value', color: 'blue', opacity: look.frontMeanOp },
    { key: 'm-po', pos: [mid(deploy, n), 0.3, Z_FRONT], text: names.frontMeans[1], style: 'value', color: 'orange', opacity: look.frontMeanOp });
  if (names.backMeans) items.push(
    { key: 'b-przed', pos: [mid(0, deploy), 0.3, zb], text: names.backMeans[0], style: 'value', color: 'blue', opacity: look.backMeanOp },
    { key: 'b-po', pos: [mid(deploy, n), 0.3, zb], text: names.backMeans[1], style: 'value', color: 'muted', opacity: look.backMeanOp });
  actors.push({ kind: 'labels', id: 'podpisy', items });
  return { camera: look.cam, actors, overlays: look.overlay ? [look.overlay] : [], caption: look.caption };
}

// ───────────── wykres płaski (pułapki, zadania) ─────────────

export interface Frame { w: number; h: number }
export const F_TRAP: Frame = { w: 22.2, h: 15 };
export const F_TASK: Frame = { w: 20.8, h: 15.7 };
export interface FlatLine { key: string; values: readonly number[]; color: Color; width?: number; dashed?: boolean; opacity?: number }
export interface FlatOpts { f: Frame; n: number; deploy: number; domain: [number, number]; lines: FlatLine[]; windows?: { key: string; from: number; to: number; color: Color }[]; labels?: LabelItem[]; caption: string }
export interface FlatGeo { x: (d: number) => number; y: (v: number) => number; x0: number; x1: number; y0: number; y1: number }
export function flatGeo(f: Frame, n: number, domain: [number, number]): FlatGeo {
  const x0 = -f.w / 2 + 3.4, x1 = f.w / 2 - 0.8, y0 = -f.h / 2 + 2.8, y1 = f.h / 2 - 2.2;
  const [a, b] = domain;
  return { x: (d) => x0 + ((x1 - x0) * d) / (n - 1), y: (v) => y0 + ((Math.min(b, Math.max(a, v)) - a) / (b - a)) * (y1 - y0), x0, x1, y0, y1 };
}
export function flatScene(o: FlatOpts): SceneSpec {
  const g = flatGeo(o.f, o.n, o.domain);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [g.x0 - 0.3, g.y0, 0], to: [g.x0 - 0.3, g.y1, 0], ticks: axisTicks(o.domain, 5, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-x', from: [g.x0, g.y0 - 0.3, 0], to: [g.x1, g.y0 - 0.3, 0], ticks: weekTicks(o.n), tickDir: [0, -1, 0], title: 'tydzień' },
  ];
  for (const wdw of o.windows ?? []) {
    const a = g.x(wdw.from - 0.5), b = g.x(wdw.to - 0.5);
    actors.push({ kind: 'plane', id: `okno-${wdw.key}`, center: [(a + b) / 2, (g.y0 + g.y1) / 2, -0.05], size: [b - a, g.y1 - g.y0], normal: 'z', color: wdw.color, opacity: 0.12 });
  }
  actors.push({ kind: 'lines', id: 'build', series: [{ key: 'b', points: [[g.x(o.deploy - 0.5), g.y0, 0.05], [g.x(o.deploy - 0.5), g.y1, 0.05]], color: 'neutral', width: 2, dashed: true }] });
  actors.push({ kind: 'lines', id: 'linie', series: o.lines.map((l) => {
    const p: Vec3[] = [];
    for (let t = 0; t < l.values.length; t++) if (Number.isFinite(l.values[t])) p.push([g.x(t), g.y(l.values[t]), 0.1]);
    return { key: l.key, points: p.length >= 2 ? p : [[g.x0, g.y0, 0], [g.x0, g.y0, 0]], color: l.color, width: l.width ?? 2, dashed: l.dashed, opacity: l.opacity };
  }) });
  actors.push({ kind: 'labels', id: 'podpisy', items: [
    { key: 'build', pos: [g.x(o.deploy - 0.5), g.y1 + 0.5, 0], text: 'wdrożenie', anchor: 'left', style: 'muted' },
    ...(o.labels ?? []),
  ] });
  return { camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: o.f.h, viewWidth: o.f.w }, actors, caption: o.caption };
}
