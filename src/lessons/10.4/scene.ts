// Lekcja 10.4 — budowa scen: dwa szeregi, zmiany, wykres punktowy, histogram korelacji, korelogram, miniatury.
import { ease, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { BAND } from './model';

export interface Box { x0: number; x1: number; y0: number; y1: number }
export const CAM_STEPS: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 16.2, viewWidth: 24 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 18, viewWidth: 24 };
/** Układ kroków i piaskownicy: szeregi u góry po lewej, zmiany na dole po lewej, wykres punktowy i histogram po prawej. */
export const TL: Box = { x0: -8.5, x1: 1.8, y0: 2.6, y1: 8.4 };
export const BL: Box = { x0: -8.5, x1: 1.8, y0: -8.6, y1: -2.8 };
export const SC: Box = { x0: 6.4, x1: 11.4, y0: 2.6, y1: 7.6 };
export const HI: Box = { x0: 6.4, x1: 11.4, y0: -8.6, y1: -3.6 };
export const HI2: Box = { x0: 6.4, x1: 11.4, y0: -7.2, y1: -2.4 };

export const fmtR = (v: number): string => fmtFixed(v, 2);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const minOf = (xs: readonly number[]): number => xs.reduce((a, b) => Math.min(a, b), Infinity);
const maxOf = (xs: readonly number[]): number => xs.reduce((a, b) => Math.max(a, b), -Infinity);

// ───────────── skale ─────────────
export interface Scale1 { domain: [number, number]; ticks: AxisTick[]; at: (v: number) => number }
function decimalsOf(domain: [number, number], approx: number): number {
  const t = niceTicks(domain[0], domain[1], approx), step = t.length > 1 ? t[1] - t[0] : 1;
  return step >= 1 - 1e-9 ? 0 : step >= 0.1 - 1e-9 ? 1 : step >= 0.01 - 1e-9 ? 2 : 3;
}
function makeScale(domain: [number, number], approx: number): Scale1 {
  const dec = decimalsOf(domain, approx);
  return { domain, ticks: axisTicks(domain, approx, (v) => fmtFixed(v, dec)), at: (v) => clamp01((v - domain[0]) / (domain[1] - domain[0])) };
}
/** Skala z lekkim zapasem; liczba miejsc podpisów dobrana do kroku kresek (żeby nie było „18 · 18”). */
export function scaleOf(lo: number, hi: number, approx = 3): Scale1 {
  const span = hi - lo > 0 ? hi - lo : 1, pad = span * 0.06;
  return makeScale([lo - pad, hi + pad], approx);
}
/** Skala symetryczna wokół zera (zmiany). */
export function symScale(maxAbs: number, approx = 3): Scale1 {
  const m = (maxAbs > 0 ? maxAbs : 1) * 1.1;
  return makeScale([-m, m], approx);
}
const dayTicks = (n: number): AxisTick[] => niceTicks(0, n - 1, 5).map((d) => ({ t: d / (n - 1), label: fmtInt(d) }));

// ───────────── górny wykres: dwa szeregi na wspólnej osi dni ─────────────
export interface LinesOpts { n: number; titleA: string; titleB: string; color2: Color; labelColor2?: Color }
export function linesPanel(p: string, a: readonly number[], b: readonly number[], box: Box, o: LinesOpts): ActorSpec[] {
  const sa = scaleOf(minOf(a), maxOf(a)), sb = scaleOf(minOf(b), maxOf(b)), w = box.x1 - box.x0, h = box.y1 - box.y0;
  const pts = (xs: readonly number[], s: Scale1): Vec3[] => xs.map((v, i) => [box.x0 + (i / (o.n - 1)) * w, box.y0 + s.at(v) * h, 0.05]);
  return [
    { kind: 'axis', id: `${p}os-a`, from: [box.x0, box.y0, 0], to: [box.x0, box.y1, 0], ticks: sa.ticks, tickDir: [-1, 0, 0] },
    { kind: 'axis', id: `${p}os-b`, from: [box.x1, box.y0, 0], to: [box.x1, box.y1, 0], ticks: sb.ticks, tickDir: [1, 0, 0] },
    { kind: 'axis', id: `${p}os-dzien`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: dayTicks(o.n), tickDir: [0, -1, 0], title: 'dzień' },
    { kind: 'lines', id: `${p}szeregi`, series: [
      { key: 'a', points: pts(a, sa), color: 'blue', width: 1.8, tags: ['gracze'] },
      { key: 'b', points: pts(b, sb), color: o.color2, width: 3.4, tags: ['druga'] },
    ] },
    { kind: 'labels', id: `${p}tytuly`, items: [
      { key: 'a', pos: [box.x0, box.y1 + 0.6, 0], text: o.titleA, color: 'blue', anchor: 'center', keepLit: true },
      { key: 'b', pos: [box.x1 + 1, box.y1 + 0.6, 0], text: o.titleB, color: o.labelColor2 ?? 'blue', anchor: 'right', keepLit: true },
    ] },
  ];
}

// ───────────── dolny wykres: zmiany (słupki albo linie przy wielu dniach) ─────────────
export interface ChangesOpts { n: number; lag: number; titleA: string; titleB: string; color2: Color; labelColor2?: Color }
export function changesPanel(p: string, da: readonly number[], db: readonly number[], box: Box, o: ChangesOpts): ActorSpec[] {
  const sa = symScale(maxOf(da.map(Math.abs))), sb = symScale(maxOf(db.map(Math.abs))), w = box.x1 - box.x0, h = box.y1 - box.y0;
  const zero = box.y0 + h / 2, X = (day: number): number => box.x0 + (day / (o.n - 1)) * w;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${p}os-a`, from: [box.x0, box.y0, 0], to: [box.x0, box.y1, 0], ticks: sa.ticks, tickDir: [-1, 0, 0] },
    { kind: 'axis', id: `${p}os-b`, from: [box.x1, box.y0, 0], to: [box.x1, box.y1, 0], ticks: sb.ticks, tickDir: [1, 0, 0] },
    { kind: 'axis', id: `${p}os-dzien`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: dayTicks(o.n), tickDir: [0, -1, 0], title: 'dzień' },
    { kind: 'lines', id: `${p}zero`, series: [{ key: 'zero', points: [[box.x0, zero, 0.02], [box.x1, zero, 0.02]], color: 'ink', width: 1 }] },
    { kind: 'labels', id: `${p}tytuly`, items: [
      { key: 'a', pos: [box.x0, box.y1 + 0.6, 0], text: o.titleA, color: 'blue', anchor: 'center', keepLit: true },
      { key: 'b', pos: [box.x1 + 1, box.y1 + 0.6, 0], text: o.titleB, color: o.labelColor2 ?? 'blue', anchor: 'right', keepLit: true },
    ] },
  ];
  if (da.length <= 160) {
    const bw = Math.max(0.03, (w / (o.n - 1)) * 0.42);
    const bars = (xs: readonly number[], s: Scale1, dx: number, color: Color, tag: string, unit: string): BlockItem[] => xs.map((v, i) => {
      const y = box.y0 + s.at(v) * h, hh = Math.max(0.001, Math.abs(y - zero));
      return { key: `${tag}${i + o.lag}`, pos: [X(i + o.lag) + dx, (y + zero) / 2, 0.04], size: [bw, hh, 0.05], color, tags: [tag], info: `dzień ${fmtInt(i + o.lag)}: ${unit} ${fmtFixed(v, 2)}` };
    });
    actors.push({ kind: 'blocks', id: `${p}slupki`, shape: 'box', items: [...bars(da, sa, -bw / 2, 'blue', 'gracze', 'zmiana graczy'), ...bars(db, sb, bw / 2, o.color2, 'druga', 'zmiana drugiej metryki')] });
  } else {
    const pts = (xs: readonly number[], s: Scale1): Vec3[] => xs.map((v, i) => [X(i + o.lag), box.y0 + s.at(v) * h, 0.05]);
    actors.push({ kind: 'lines', id: `${p}zmiany`, series: [
      { key: 'a', points: pts(da, sa), color: 'blue', width: 1.4, tags: ['gracze'] },
      { key: 'b', points: pts(db, sb), color: o.color2, width: 2.4, tags: ['druga'] },
    ] });
  }
  return actors;
}

// ───────────── wykres punktowy ─────────────
export interface ScatterOpts { xTitle: string; yTitle: string; color: Color; sym: boolean; lag: number; label: string; labelColor?: Color; r: number }
export function scatterPanel(p: string, xs: readonly number[], ys: readonly number[], box: Box, o: ScatterOpts): ActorSpec[] {
  const sx = o.sym ? symScale(maxOf(xs.map(Math.abs))) : scaleOf(minOf(xs), maxOf(xs));
  const sy = o.sym ? symScale(maxOf(ys.map(Math.abs))) : scaleOf(minOf(ys), maxOf(ys));
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  const items: BlockItem[] = xs.map((x, i) => ({ key: `d${i + o.lag}`, pos: [box.x0 + sx.at(x) * w, box.y0 + sy.at(ys[i]) * h, 0.1], size: 0.2, color: o.color, tags: ['punkty'], info: `dzień ${fmtInt(i + o.lag)}` }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${p}os-x`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: sx.ticks, tickDir: [0, -1, 0], title: o.xTitle },
    { kind: 'axis', id: `${p}os-y`, from: [box.x0, box.y0, 0], to: [box.x0, box.y1, 0], ticks: sy.ticks, tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: `${p}punkty`, shape: 'sphere', items },
    { kind: 'labels', id: `${p}podpisy`, items: [
      { key: 'y', pos: [box.x0, box.y1 + 0.55, 0], text: o.yTitle, anchor: 'center', keepLit: true },
      { key: 'r', pos: [box.x1 + 0.5, box.y0 - 2.9, 0], text: o.label, style: 'value', color: o.labelColor ?? 'accent', anchor: 'right', tags: ['korelacja'] },
    ] },
  ];
  if (o.sym) {
    const cx = box.x0 + (sx.at(0)) * w, cy = box.y0 + sy.at(0) * h;
    actors.push({ kind: 'lines', id: `${p}zera`, series: [
      { key: 'x', points: [[box.x0, cy, 0.02], [box.x1, cy, 0.02]], color: 'grid', width: 1 },
      { key: 'y', points: [[cx, box.y0, 0.02], [cx, box.y1, 0.02]], color: 'grid', width: 1 },
    ] });
  }
  return actors;
}

// ───────────── histogram korelacji wielu par ─────────────
export const HIST_BINS = 40;
export function histCounts(rs: readonly number[], bins: number = HIST_BINS): number[] {
  const c = new Array<number>(bins).fill(0);
  for (const r of rs) c[Math.min(bins - 1, Math.max(0, Math.floor(((r + 1) / 2) * bins)))]++;
  return c;
}
export interface HistOpts { shown: number; scaleMax: number; marker: number | null; title: string }
export function histPanel(p: string, rs: readonly number[], box: Box, o: HistOpts): ActorSpec[] {
  const w = box.x1 - box.x0, h = box.y1 - box.y0, bw = w / HIST_BINS, counts = histCounts(rs.slice(0, o.shown));
  const X = (r: number): number => box.x0 + clamp01((r + 1) / 2) * w;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${p}os`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: [-1, -0.5, 0, 0.5, 1].map((v) => ({ t: (v + 1) / 2, label: fmtNum(v, 1) })), tickDir: [0, -1, 0], title: 'korelacja' },
    { kind: 'plane', id: `${p}pas`, center: [X(0), box.y0 + h / 2, -0.05], size: [X(BAND) - X(-BAND), h], normal: 'z', color: 'blueSoft', opacity: 0.55, tags: ['pas'] },
    { kind: 'blocks', id: `${p}slupki`, shape: 'box', items: counts.map((c, i): BlockItem => {
      const hh = Math.max(0.001, (c / Math.max(1, o.scaleMax)) * (h - 0.4));
      return { key: `h${i}`, pos: [box.x0 + (i + 0.5) * bw, box.y0 + hh / 2, 0], size: [bw * 0.88, hh, 0.05], color: 'blue', tags: ['pary'], info: `korelacja od ${fmtFixed(-1 + (2 * i) / HIST_BINS, 2)} do ${fmtFixed(-1 + (2 * (i + 1)) / HIST_BINS, 2)}: ${fmtInt(c)} par` };
    }) },
    { kind: 'labels', id: `${p}tytul`, items: [{ key: 't', pos: [box.x1 + 0.5, box.y1 + 0.5, 0], text: o.title, anchor: 'right', keepLit: true }] },
  ];
  if (o.marker !== null) actors.push({ kind: 'lines', id: `${p}znacznik`, series: [{ key: 'm', points: [[X(o.marker), box.y0, 0.1], [X(o.marker), box.y1, 0.1]], color: 'accent', width: 3, tags: ['nasza'] }] });
  return actors;
}

// ───────────── korelogram (pułapka 1) ─────────────
export function correlogramPanel(p: string, r: readonly number[], box: Box, band: number): ActorSpec[] {
  const K = r.length - 1, w = box.x1 - box.x0, h = box.y1 - box.y0;
  const Y = (v: number): number => box.y0 + clamp01((v + 1) / 2) * h, X = (k: number): number => box.x0 + (k / K) * w, y0 = Y(0);
  return [
    { kind: 'plane', id: `${p}szum`, center: [box.x0 + w / 2, y0, -0.05], size: [w, Math.max(0.02, Y(band) - Y(-band))], normal: 'z', color: 'blueSoft', opacity: 0.55, tags: ['szum'] },
    { kind: 'lines', id: `${p}zero`, series: [{ key: 'zero', points: [[box.x0, y0, 0], [box.x1, y0, 0]], color: 'ink', width: 1 }] },
    { kind: 'axis', id: `${p}os-lag`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: Array.from({ length: K + 1 }, (_, k) => k).filter((k) => k > 0 && (k === 1 || k % 5 === 0)).map((k) => ({ t: k / K, label: fmtInt(k) })), tickDir: [0, -1, 0], title: 'opóźnienie (dni)' },
    { kind: 'axis', id: `${p}os-r`, from: [box.x0, box.y0, 0], to: [box.x0, box.y1, 0], ticks: [-1, -0.5, 0, 0.5, 1].map((v) => ({ t: (v + 1) / 2, label: fmtNum(v, 1) })), tickDir: [-1, 0, 0], title: 'autokorelacja' },
    { kind: 'blocks', id: `${p}slupki`, shape: 'box', items: Array.from({ length: K }, (_, i): BlockItem => {
      const k = i + 1, v = r[k], hh = Math.max(0.001, Math.abs(Y(v) - y0));
      return { key: `r${k}`, pos: [X(k), (Y(v) + y0) / 2, 0.02], size: [Math.max(0.05, (w / K) * 0.5), hh, 0.04], color: k === 1 ? 'accent' : 'blue', tags: ['korelogram'], info: `opóźnienie ${fmtInt(k)}: ${fmtR(v)}` };
    }) },
  ];
}

// ───────────── jeden szereg jako linia (pułapka 1) ─────────────
export function singleLine(p: string, xs: readonly number[], box: Box, o: { title: string; zeroLine: boolean }): ActorSpec[] {
  const s = scaleOf(minOf(xs), maxOf(xs)), w = box.x1 - box.x0, h = box.y1 - box.y0, n = xs.length;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${p}os-y`, from: [box.x0, box.y0, 0], to: [box.x0, box.y1, 0], ticks: s.ticks, tickDir: [-1, 0, 0], title: o.title },
    { kind: 'axis', id: `${p}os-dzien`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: dayTicks(n), tickDir: [0, -1, 0], title: 'dzień' },
    { kind: 'lines', id: `${p}szereg`, series: [{ key: 's', points: xs.map((v, i): Vec3 => [box.x0 + (i / (n - 1)) * w, box.y0 + s.at(v) * h, 0.05]), color: 'blue', width: 1.6, tags: ['szereg'] }] },
  ];
  if (o.zeroLine) {
    const y = box.y0 + s.at(0) * h;
    if (y >= box.y0 && y <= box.y1) actors.push({ kind: 'lines', id: `${p}zero`, series: [{ key: 'z', points: [[box.x0, y, 0.02], [box.x1, y, 0.02]], color: 'grid', width: 1 }] });
  }
  return actors;
}

// ───────────── przejście między dwoma obrazami (animacje kroków) ─────────────
const faded = <T extends { opacity?: number }>(x: T, o: number): T => ({ ...x, opacity: (x.opacity ?? 1) * o });
function fadeActor(a: ActorSpec, o: number): ActorSpec {
  switch (a.kind) {
    case 'blocks': return { ...a, items: a.items.map((it) => faded(it, o)) };
    case 'labels': return { ...a, items: a.items.map((it): LabelItem => faded(it, o)) };
    case 'lines': return { ...a, series: a.series.map((s): LineSeries => faded(s, o)) };
    default: return faded(a, o) as ActorSpec;
  }
}
function mixActor(a: ActorSpec, b: ActorSpec, p: number): ActorSpec {
  if (a.kind === 'blocks' && b.kind === 'blocks') return { ...b, items: mixBlocks(a.items, b.items, p) };
  if (a.kind === 'labels' && b.kind === 'labels') return { ...b, items: mixLabels(a.items, b.items, p) };
  if (a.kind === 'lines' && b.kind === 'lines') {
    const from = new Map(a.series.map((s) => [s.key, s])), seen = new Set<string | number>();
    const series: LineSeries[] = b.series.map((sb) => {
      const sa = from.get(sb.key);
      if (!sa) return faded(sb, p);
      seen.add(sb.key);
      return sa.points.length === sb.points.length ? { ...sb, points: sb.points.map((q, i) => lerp3(sa.points[i], q, p)) } : p < 0.5 ? sa : sb;
    });
    for (const sa of a.series) if (!seen.has(sa.key) && !b.series.some((s) => s.key === sa.key)) series.push(faded(sa, 1 - p));
    return { ...b, series };
  }
  if (a.kind === 'plane' && b.kind === 'plane' && a.normal === b.normal) return { ...b, center: lerp3(a.center, b.center, p), size: [a.size[0] + (b.size[0] - a.size[0]) * p, a.size[1] + (b.size[1] - a.size[1]) * p] };
  return p < 0.5 ? a : b;
}
/** Klatka animacji: wspólni aktorzy płynnie przechodzą, nowi się pojawiają, zbędni gasną. t ≤ 0 → prev, t ≥ 1 → next. */
export function mixScenes(prev: SceneSpec, next: SceneSpec, t: number): SceneSpec {
  if (t <= 0) return prev;
  if (t >= 1) return next;
  const p = ease(t), key = (a: ActorSpec): string => `${a.kind}:${a.id}`;
  const A = new Map(prev.actors.map((a) => [key(a), a])), B = new Map(next.actors.map((a) => [key(a), a]));
  const actors: ActorSpec[] = [];
  for (const [k, b] of B) { const a = A.get(k); actors.push(a ? mixActor(a, b, p) : fadeActor(b, p)); }
  for (const [k, a] of A) if (!B.has(k)) actors.push(fadeActor(a, 1 - p));
  return { camera: next.camera, actors, caption: p < 0.5 ? prev.caption : next.caption };
}
