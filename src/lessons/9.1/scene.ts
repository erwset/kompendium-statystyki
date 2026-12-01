/**
 * Lekcja 9.1 — budowa scen: wykres (płaszczyzna z = 0, oś x w setkach obiektów, oś y w ms), prosta,
 * odstępy, kwadraty odstępów (płyty w skali osi y po obu bokach), miska błędu za wykresem na podłodze.
 */
import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, LineSeries, PlaneSpec, SceneSpec, Vec3 } from '../../engine/types';
import { mean } from '../../stats/describe';
import { ICPT, SLOPE, UNIT, X5, Y5, linspace, shownPredict, type Pair, type ShownFit } from './model';

const MX5 = mean(X5), MY5 = mean(Y5);

export interface Chart { x0: number; y0: number; w: number; h: number; xDom: [number, number]; yDom: [number, number] }
export const CH5: Chart = { x0: -6, y0: -3, w: 11, h: 7, xDom: [0, 10], yDom: [6, 26] };
export const CH_TUNEL: Chart = { ...CH5, yDom: [4, 20] };
export const CH_BIG: Chart = { ...CH5, yDom: [0, 36] };

export const sx = (c: Chart, x: number): number => c.x0 + ((x - c.xDom[0]) / (c.xDom[1] - c.xDom[0])) * c.w;
export const sy = (c: Chart, y: number): number => c.y0 + ((y - c.yDom[0]) / (c.yDom[1] - c.yDom[0])) * c.h;
const msLen = (c: Chart, ms: number): number => (ms / (c.yDom[1] - c.yDom[0])) * c.h;
const clampY = (c: Chart, y: number): number => Math.min(c.yDom[1], Math.max(c.yDom[0], y));

export const CAM_FRONT: CameraSpec = { mode: 'ortho', position: [-0.5, 0.6, 30], target: [-0.5, 0.6, 0], viewHeight: 10, viewWidth: 16 };
export const CAM_3D: CameraSpec = { mode: 'persp', position: [12, 8, 13], target: [-0.5, -0.3, -4.5], fov: 40, viewWidth: 19, orbit: true };
/** Zadania i pułapki są płaskie (ortho), ale z ukosa — widać wykres i miskę naraz. */
export const CAM_3D_FLAT: CameraSpec = { mode: 'ortho', position: [16, 12, 14], target: [-0.5, -0.5, -4.5], viewHeight: 15, viewWidth: 19 };

export const X_TITLE = 'obiekty w kadrze (setki)';
export const Y_TITLE = 'czas klatki (ms)';

export function axes(c: Chart, xTitle = X_TITLE, yTitle = Y_TITLE, xTicks = 5): ActorSpec[] {
  return [
    { kind: 'axis', id: 'os-x', from: [c.x0, c.y0, 0], to: [c.x0 + c.w, c.y0, 0], ticks: axisTicks(c.xDom, xTicks, fmtInt), title: xTitle },
    { kind: 'axis', id: 'os-y', from: [c.x0, c.y0, 0], to: [c.x0, c.y0 + c.h, 0], ticks: axisTicks(c.yDom, 4, fmtInt), tickDir: [-1, 0, 0], title: yTitle },
  ];
}

export function dots(c: Chart, xs: readonly number[], ys: readonly number[], o: { id?: string; color?: Color; size?: number; lift?: (i: number) => number; info?: (i: number) => string; opacity?: (i: number) => number } = {}): ActorSpec {
  return {
    kind: 'blocks', id: o.id ?? 'sesje', shape: 'sphere',
    items: xs.map((x, i) => ({
      key: `s${i}`, pos: [sx(c, x), sy(c, ys[i]) + (o.lift?.(i) ?? 0), 0.05] as Vec3, size: o.size ?? 0.32, color: o.color ?? 'blue',
      opacity: o.opacity?.(i) ?? 1, tags: ['sesja'], info: o.info?.(i) ?? `sesja ${i + 1}: ${fmtNum(x * 100)} obiektów, ${fmtNum(ys[i], 2)} ms`,
    })),
  };
}

/** Prosta a + b × x przycięta do ramki wykresu; zawsze dwa punkty. */
export function lineSeries(c: Chart, a: number, b: number, key: string, color: Color, o: { opacity?: number; dashed?: boolean; width?: number; tags?: string[]; xRange?: [number, number] } = {}): LineSeries {
  let lo = o.xRange?.[0] ?? c.xDom[0], hi = o.xRange?.[1] ?? c.xDom[1];
  const [y0, y1] = c.yDom;
  let visible = true;
  if (b === 0) visible = a >= y0 && a <= y1;
  else {
    const xa = (y0 - a) / b, xb = (y1 - a) / b;
    lo = Math.max(lo, Math.min(xa, xb));
    hi = Math.min(hi, Math.max(xa, xb));
  }
  if (!(hi > lo)) { visible = false; hi = lo; }
  const pt = (x: number): Vec3 => [sx(c, x), sy(c, clampY(c, a + b * x)), 0.1];
  return { key, points: [pt(lo), pt(hi)], color, width: o.width ?? 3, opacity: visible ? (o.opacity ?? 1) : 0, dashed: o.dashed, tags: o.tags ?? ['prosta'] };
}

/** Pionowe odcinki od punktów do prostej (`grow` 0…1 — jak daleko urosły). */
export function segments(c: Chart, xs: readonly number[], ys: readonly number[], a: number, b: number, grow = 1, id = 'odstepy', horizontal?: { a: number; b: number }): ActorSpec {
  return {
    kind: 'lines', id,
    series: xs.map((x, i) => {
      if (horizontal) {
        const xt = Math.min(c.xDom[1], Math.max(c.xDom[0], (ys[i] - horizontal.a) / horizontal.b));
        return { key: `o${i}`, points: [[sx(c, x), sy(c, ys[i]), 0.02], [sx(c, x + (xt - x) * grow), sy(c, ys[i]), 0.02]] as Vec3[], color: 'ink' as Color, width: 1, opacity: 0.45, tags: ['odstep'] };
      }
      const p = clampY(c, a + b * x), y = ys[i];
      return { key: `o${i}`, points: [[sx(c, x), sy(c, y), 0.02], [sx(c, x), sy(c, y + (p - y) * grow), 0.02]] as Vec3[], color: 'ink' as Color, width: 1.5, opacity: xs.length > 40 ? 0.45 : 0.9, tags: ['odstep'] };
    }),
  };
}

/** Kwadraty odstępów: bok = |odstęp| w ms, w skali osi y po obu bokach; przycięte ramką wykresu. */
export function squares(c: Chart, xs: readonly number[], ys: readonly number[], a: number, b: number, grow = 1): PlaneSpec[] {
  return xs.map((x, i) => {
    const e = ys[i] - (a + b * x), side = msLen(c, Math.abs(e)) * grow;
    const ya = sy(c, ys[i]), yb = ya - Math.sign(e) * side, xa = sx(c, x), xb = xa + side;
    const lx = Math.max(c.x0, Math.min(xa, xb)), hx = Math.min(c.x0 + c.w, Math.max(xa, xb));
    const ly = Math.max(c.y0, Math.min(ya, yb)), hy = Math.min(c.y0 + c.h, Math.max(ya, yb));
    const w = Math.max(0, hx - lx), h = Math.max(0, hy - ly);
    return { kind: 'plane', id: `kw${i}`, center: [lx + w / 2, ly + h / 2, -0.03] as Vec3, size: [w, h] as [number, number], normal: 'z', color: 'orangeSoft', opacity: 0.55, outline: true, tags: ['kwadrat'] };
  });
}

export function cross(c: Chart, x: number, y: number, opacity = 1, text?: string): ActorSpec[] {
  const px = sx(c, x), py = sy(c, y), d = 0.35;
  const out: ActorSpec[] = [{ kind: 'lines', id: 'srodek', series: [
    { key: 'h', points: [[px - d, py, 0.15], [px + d, py, 0.15]], color: 'muted', width: 2.5, opacity, tags: ['srodek'] },
    { key: 'v', points: [[px, py - d, 0.15], [px, py + d, 0.15]], color: 'muted', width: 2.5, opacity, tags: ['srodek'] },
  ] }];
  if (text) out.push({ kind: 'labels', id: 'srodek-podpis', items: [{ key: 's', pos: [px + 0.45, py - 0.55, 0.15], text, style: 'muted', anchor: 'left', opacity, tags: ['srodek'] }] });
  return out;
}

/** 200 sesji: chmura, prosta z pokazanych liczb, przewidywanie w punkcie `at`, opcjonalnie zakres danych. */
export function bigScene(p: Pair, s: ShownFit, o: { at: number; range: boolean; top: string; caption: string }): SceneSpec {
  const c = CH_BIG, pred = shownPredict(s, o.at);
  const lo = Math.min(...p.x), hi = Math.max(...p.x);
  const labels: LabelItem[] = [
    { key: 'gora', pos: [c.x0 + c.w, c.y0 + c.h + 1.25, 0], text: o.top, style: 'title', anchor: 'right' },
    { key: 'pred', pos: [sx(c, o.at) + 0.35, sy(c, pred) - 0.7, 0.2], text: `${fmtInt(o.at * UNIT)} obiektów → ${fmtFixed(pred, 2)} ms`, style: 'value', color: 'orange', anchor: 'left', tags: ['przewidywanie'] },
  ];
  const actors: ActorSpec[] = [
    ...axes(c),
    dots(c, p.x, p.y, { size: 0.16, opacity: () => 0.75, info: (i) => `sesja ${i + 1}: ${fmtInt(p.x[i] * UNIT)} obiektów, ${fmtFixed(p.y[i], 1)} ms` }),
    { kind: 'lines', id: 'prosta', series: [lineSeries(c, s.intercept, s.slope, 'p', 'orange')] },
    ...cross(c, s.meanX, s.meanY),
    { kind: 'blocks', id: 'przewidywanie', shape: 'sphere', items: [{ key: 'p', pos: [sx(c, o.at), sy(c, pred), 0.2], size: 0.34, color: 'accent', tags: ['przewidywanie'] }] },
  ];
  if (o.range) {
    actors.push({ kind: 'lines', id: 'zakres', series: [{ key: 'z', points: [[sx(c, lo), c.y0 + 0.25, 0.2], [sx(c, hi), c.y0 + 0.25, 0.2]], color: 'accent', width: 4, tags: ['zakres'] }] });
    labels.push({ key: 'zakres', pos: [sx(c, (lo + hi) / 2), c.y0 + 0.65, 0.2], text: 'zakres danych', style: 'muted' });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM_FRONT, actors, caption: o.caption };
}

// ───────────── miska błędu ─────────────

export interface BowlBox { x0: number; w: number; z0: number; depth: number; y0: number; hMax: number; aDom: [number, number]; bDom: [number, number] }
export const BOWL5: BowlBox = { x0: -6, w: 11, z0: -1.5, depth: 9, y0: -3, hMax: 4, aDom: [ICPT.min, ICPT.max], bDom: [SLOPE.min, SLOPE.max] };
const bx = (bb: BowlBox, a: number): number => bb.x0 + ((Math.min(bb.aDom[1], Math.max(bb.aDom[0], a)) - bb.aDom[0]) / (bb.aDom[1] - bb.aDom[0])) * bb.w;
const bz = (bb: BowlBox, b: number): number => bb.z0 - ((Math.min(bb.bDom[1], Math.max(bb.bDom[0], b)) - bb.bDom[0]) / (bb.bDom[1] - bb.bDom[0])) * bb.depth;
const bh = (bb: BowlBox, v: number, cap: number): number => bb.y0 + (Math.min(v, cap) / cap) * bb.hMax;

const gridCache = new WeakMap<Float64Array[], { key: string; series: LineSeries[] }>();
function gridSeries(bb: BowlBox, grid: Float64Array[], cap: number): LineSeries[] {
  const key = `${cap}|${bb.aDom}|${bb.bDom}`;
  const hit = gridCache.get(grid);
  if (hit && hit.key === key) return hit.series;
  const as = linspace(bb.aDom[0], bb.aDom[1], grid.length), bs = linspace(bb.bDom[0], bb.bDom[1], grid[0].length);
  const pt = (i: number, j: number): Vec3 => [bx(bb, as[i]), bh(bb, grid[i][j], cap), bz(bb, bs[j])];
  const series: LineSeries[] = [
    ...as.map((_, i) => ({ key: `a${i}`, points: bs.map((__, j) => pt(i, j)), color: 'blueSoft' as Color, width: 1, opacity: 0.8, tags: ['miska'] })),
    ...bs.map((_, j) => ({ key: `b${j}`, points: as.map((__, i) => pt(i, j)), color: 'blueSoft' as Color, width: 1, opacity: 0.8, tags: ['miska'] })),
  ];
  gridCache.set(grid, { key, series });
  return series;
}

/** Powierzchnia, osie podłogi, napis sufitu i kulka bieżącego ustawienia. */
export function bowlActors(bb: BowlBox, grid: Float64Array[], cap: number, capText: string, ball: { a: number; b: number; v: number }, aTitle = 'przesunięcie (ms)', opacity = 1): ActorSpec[] {
  const back = bb.z0 - bb.depth, aT = axisTicks(bb.aDom, 3, fmtInt), bT = axisTicks(bb.bDom, 3, (v) => fmtFixed(v, 1)).filter((k) => k.t <= 0.75);
  return [
    { kind: 'lines', id: 'miska', series: opacity >= 1 ? gridSeries(bb, grid, cap) : gridSeries(bb, grid, cap).map((s) => ({ ...s, opacity: (s.opacity ?? 1) * opacity })) },
    { kind: 'axis', id: 'os-a', from: [bb.x0, bb.y0, back], to: [bb.x0 + bb.w, bb.y0, back], ticks: [aT[0], aT[aT.length - 1]], tickDir: [0, -1, 0], title: aTitle, opacity },
    { kind: 'axis', id: 'os-b', from: [bb.x0 + bb.w, bb.y0, bb.z0], to: [bb.x0 + bb.w, bb.y0, back], ticks: bT, tickDir: [1, 0, 0], title: 'nachylenie', opacity },
    { kind: 'labels', id: 'miska-podpis', items: [{ key: 'sufit', pos: [bb.x0, bb.y0 + bb.hMax + 0.4, back], text: capText, style: 'muted', anchor: 'right', opacity }] },
    { kind: 'blocks', id: 'kulka-miski', shape: 'sphere', items: [{ key: 'k', pos: [bx(bb, ball.a), bh(bb, ball.v, cap) + 0.2, bz(bb, ball.b)], size: 0.42, color: 'accent', opacity, tags: ['ustawienie'], info: `przesunięcie ${fmtFixed(ball.a, 2)}, nachylenie ${fmtFixed(ball.b, 2)}: suma ${fmtFixed(ball.v, 2)}` }] },
  ];
}

// ───────────── sceny kroków z pięcioma sesjami ─────────────

export interface FiveOpts {
  drop?: number;
  line?: { a: number; b: number; opacity?: number } | null;
  seg?: number;
  sq?: number;
  sse?: number | null;
  bowl?: { grid: Float64Array[]; cap: number; ball: { a: number; b: number; v: number }; opacity?: number } | null;
  cross?: number;
  top?: string | null;
  cam: CameraSpec;
  caption: string;
}

export function fiveScene(o: FiveOpts): SceneSpec {
  const c = CH5, drop = o.drop ?? 1;
  const local = (i: number): number => Math.min(1, Math.max(0, drop * 1.6 - i * 0.15));
  const actors: ActorSpec[] = [
    ...axes(c),
    drop >= 1 ? dots(c, X5, Y5) : dots(c, X5, Y5, { lift: (i) => (1 - ease(local(i))) * 3, opacity: (i) => Math.min(1, local(i) * 4) }),
  ];
  const labels: LabelItem[] = [];
  if (o.top) labels.push({ key: 'gora', pos: [c.x0 + c.w, c.y0 + c.h + 1.25, 0], text: o.top, style: 'title', anchor: 'right' });
  if (o.line) {
    const { a, b } = o.line;
    actors.push({ kind: 'lines', id: 'prosta', series: [lineSeries(c, a, b, 'p', 'orange', { opacity: o.line.opacity })] });
    if (o.seg !== undefined) actors.push(segments(c, X5, Y5, a, b, o.seg));
    if (o.sq !== undefined) {
      actors.push(...squares(c, X5, Y5, a, b, o.sq));
      labels.push({ key: 'legenda', pos: [c.x0 + c.w - 0.1, c.y0 + c.h - 1.05, 0], text: 'kwadrat: pole w ms²', style: 'muted', anchor: 'right', opacity: Math.min(1, o.sq) });
    }
  }
  if (o.sse !== undefined && o.sse !== null) labels.push({ key: 'sse', pos: [c.x0 + c.w - 0.1, c.y0 + c.h - 0.4, 0], text: `suma kwadratów ${fmtFixed(o.sse, 2)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['kwadrat'] });
  if (o.cross !== undefined) actors.push(...cross(c, MX5, MY5, o.cross, o.cam.mode === 'ortho' ? `środek chmury (${fmtNum(MX5)}; ${fmtNum(MY5)})` : undefined));
  if (o.bowl) actors.push(...bowlActors(BOWL5, o.bowl.grid, o.bowl.cap, `wyżej niż ${fmtInt(o.bowl.cap)}`, o.bowl.ball, undefined, o.bowl.opacity ?? 1));
  if (labels.length > 0) actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: o.cam, actors, caption: o.caption };
}
