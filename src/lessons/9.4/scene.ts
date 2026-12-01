/**
 * Lekcja 9.4 — sceny: sześcian osi (x — obiekty, w głąb — wynik testu sprzętu, w górę — czas klatki),
 * chmura sesji, prosta, pasmo przekroju, płaszczyzna jako siatka linii 9 × 9, odstępy pionowe do płaszczyzny,
 * cień chmury na podłodze; płaski wykres reszt (krok 7) w tym samym prostokącie z przodu.
 */
import { lerp, lerp3 } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { mean } from '../../stats/describe';
import { UNIT, type Data } from './model';

export const X0 = -5, WX = 10, Y0 = -3, HY = 7, DZ = 8;
export const X_TITLE = 'obiekty w kadrze (setki)', Z_TITLE = 'wynik sprzętu (tys. pkt)', Y_TITLE = 'czas klatki (ms)';
export type View = 'przod' | 'bok' | 'ukos';
export const VIEWS: ReadonlyArray<{ value: View; label: string }> = [
  { value: 'ukos', label: 'z ukosa' }, { value: 'przod', label: 'z przodu' }, { value: 'bok', label: 'z boku' },
];

// ───────────── kamery ─────────────

const TGT: Vec3 = [0, 0.6, -DZ / 2];
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0.6, 30], target: [0, 0.6, 0], viewHeight: 10.5, viewWidth: 15 };
/** Kamera perspektywiczna z wąskim kątem — prawie to samo co CAM_FLAT (start i koniec przejazdów). */
export const CAM_FLAT_P: CameraSpec = { mode: 'persp', position: [0, 0.6, 50], target: [0, 0.6, 0], fov: 12, viewWidth: 15, orbit: true };
export const CAMS: Record<View, CameraSpec> = {
  przod: { mode: 'persp', position: [TGT[0], TGT[1], TGT[2] + 54], target: TGT, fov: 12, viewWidth: 15, orbit: true },
  bok: { mode: 'persp', position: [TGT[0] + 54, TGT[1], TGT[2]], target: TGT, fov: 12, viewWidth: 14, orbit: true },
  ukos: { mode: 'persp', position: [14, 8, 10], target: [1, 0, -DZ / 2], fov: 40, viewWidth: 18, orbit: true },
};
/** Zadania i pułapki: płasko (ortho), ale z ukosa — widać głębokość. */
export const CAM_FLAT_UKOS: CameraSpec = { mode: 'ortho', position: [16, 11, 12], target: [0, 0.2, -DZ / 2], viewHeight: 13, viewWidth: 17 };
export const viewOf = (v: unknown): View => (v === 'przod' || v === 'bok' ? v : 'ukos');

// ───────────── skale ─────────────

export interface Box3 { x: [number, number]; z: [number, number]; y: [number, number] }
function niceDomain(lo: number, hi: number): [number, number] {
  if (!(hi > lo)) return [Math.floor(lo) - 1, Math.floor(lo) + 1];
  const t = niceTicks(lo, hi, 4), step = t.length > 1 ? t[1] - t[0] : 1;
  return [Math.floor(lo / step + 1e-9) * step, Math.ceil(hi / step - 1e-9) * step];
}
const ext = (xs: ArrayLike<number>): [number, number] => {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < xs.length; i++) { lo = Math.min(lo, xs[i]); hi = Math.max(hi, xs[i]); }
  return [lo, hi];
};
const boxCache = new WeakMap<object, Box3>();
export function boxOf(d: Data): Box3 {
  const hit = boxCache.get(d.frame);
  if (hit) return hit;
  const b: Box3 = { x: niceDomain(...ext(d.obj)), z: niceDomain(...ext(d.w)), y: niceDomain(...ext(d.frame)) };
  boxCache.set(d.frame, b);
  return b;
}
/** Pudełko osi dla danych bez wyniku sprzętu (zadanie 1: klasy sprzętu jako warstwy). */
export const boxXY = (obj: readonly number[], frame: readonly number[]): Box3 => ({ x: niceDomain(...ext(obj)), z: [0, 1], y: niceDomain(...ext(frame)) });
const cl = (v: number, [a, b]: [number, number]): number => Math.min(b, Math.max(a, v));
export const sx = (b: Box3, obj: number): number => X0 + ((obj - b.x[0]) / (b.x[1] - b.x[0])) * WX;
export const sz = (b: Box3, w: number): number => -((w - b.z[0]) / (b.z[1] - b.z[0])) * DZ;
export const sy = (b: Box3, ms: number): number => Y0 + ((cl(ms, b.y) - b.y[0]) / (b.y[1] - b.y[0])) * HY;

const tickFmt = (dom: [number, number], n: number): ((v: number) => string) => {
  const t = niceTicks(dom[0], dom[1], n), step = t.length > 1 ? t[1] - t[0] : 1;
  // Tyle miejsc, ile ma krok (0,005 → 3), żeby sąsiednie podpisy nigdy się nie powtarzały.
  let d = 0;
  while (d < 6 && Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) > 1e-6 * 10 ** d) d++;
  return (v) => (d === 0 ? fmtInt(v) : fmtFixed(v, d));
};
const ticks = (dom: [number, number], n: number): ReturnType<typeof axisTicks> => axisTicks(dom, n, tickFmt(dom, n));

/** Osie: x z przodu na dole, y z przodu po lewej, głębia po prawej na podłodze (bez kreski w rogu). */
export function axes3(b: Box3, o: { view: View | 'flat'; zOpacity?: number; xTitle?: string; yTitle?: string; xDom?: [number, number]; yDom?: [number, number] }): AxisSpec[] {
  const xo = o.view === 'bok' ? 0 : 1, zo = o.view === 'flat' || o.view === 'przod' ? 0 : (o.zOpacity ?? 1);
  return [
    { kind: 'axis', id: 'os-x', from: [X0, Y0, 0], to: [X0 + WX, Y0, 0], ticks: o.view === 'flat' || o.view === 'przod' ? ticks(o.xDom ?? b.x, 5) : ticks(o.xDom ?? b.x, 5).filter((k) => k.t < 0.01 || k.t > 0.99), title: o.xTitle ?? X_TITLE, opacity: xo },
    { kind: 'axis', id: 'os-y', from: [X0, Y0, 0], to: [X0, Y0 + HY, 0], ticks: ticks(o.yDom ?? b.y, 4), tickDir: [-1, 0, 0], title: o.yTitle ?? Y_TITLE },
    { kind: 'axis', id: 'os-z', from: [X0 + WX, Y0, 0], to: [X0 + WX, Y0, -DZ], ticks: ticks(b.z, 3).filter((k) => k.t > 0.01),
      tickDir: o.view === 'bok' ? [0, -1, 0] : [1, 0, 0], title: Z_TITLE, opacity: zo },
  ];
}

// ───────────── chmura i dodatki ─────────────

export interface Plane { a: number; bo: number; bw: number }
const planeAt = (p: Plane, obj: number, w: number): number => p.a + p.bo * obj + p.bw * w;
/** Prosta y = a + b × x przycięta do pudełka osi (zawsze dwa punkty), na głębokości z. */
export function line3(b: Box3, a: number, s: number, z: number, key: string, color: Color, o: { opacity?: number; width?: number; tags?: string[]; xRange?: [number, number] } = {}): LineSeries {
  let lo = o.xRange?.[0] ?? b.x[0], hi = o.xRange?.[1] ?? b.x[1];
  let visible = true;
  if (s === 0) visible = a >= b.y[0] && a <= b.y[1];
  else {
    const xa = (b.y[0] - a) / s, xb = (b.y[1] - a) / s;
    lo = Math.max(lo, Math.min(xa, xb)); hi = Math.min(hi, Math.max(xa, xb));
  }
  if (!(hi > lo)) { visible = false; hi = lo; }
  const pt = (x: number): Vec3 => [sx(b, x), sy(b, a + s * x), z];
  return { key, points: [pt(lo), pt(hi)], color, width: o.width ?? 3, opacity: visible ? (o.opacity ?? 1) : 0, tags: o.tags ?? ['prosta'] };
}

/** Obszar siatki płaszczyzny: średnia ± 1,5 odchylenia każdej kolumny, w granicach osi. */
function gridRange(xs: readonly number[], dom: [number, number]): [number, number] {
  const m = mean(xs);
  let s = 0; for (const v of xs) s += (v - m) ** 2;
  const h = 1.5 * Math.sqrt(s / xs.length);
  return [Math.max(dom[0], m - h), Math.min(dom[1], m + h)];
}
const G = 9;
function planeGrid(d: Data, b: Box3, p: Plane, o: { lift: number; opacity: number; along: number }): LineSeries[] {
  const [o0, o1] = gridRange(d.obj, b.x), [w0, w1] = gridRange(d.w, b.z);
  const os = Array.from({ length: G }, (_, k) => o0 + ((o1 - o0) * k) / (G - 1)), ws = Array.from({ length: G }, (_, k) => w0 + ((w1 - w0) * k) / (G - 1));
  const pt = (ob: number, w: number): Vec3 => [sx(b, ob), sy(b, planeAt(p, ob, w)) + o.lift, sz(b, w)];
  return [
    ...ws.map((w, k) => ({ key: `w${k}`, points: os.map((ob) => pt(ob, w)), color: 'orange' as Color, width: o.along > 0 ? 1.5 + 1.5 * o.along : 1.5, opacity: o.opacity, tags: ['plaszczyzna', 'wzdluz'] })),
    ...os.map((ob, k) => ({ key: `o${k}`, points: ws.map((w) => pt(ob, w)), color: 'orange' as Color, width: 1.5, opacity: o.opacity * (1 - 0.6 * o.along), tags: ['plaszczyzna'] })),
  ];
}

export interface CloudOpts {
  cam: CameraSpec;
  view: View | 'flat';
  caption: string;
  /** 0 — wszystkie kulki z przodu (z = 0), 1 — na głębokości wyniku sprzętu. */
  depth?: number;
  zOpacity?: number;
  simple?: { a: number; b: number; opacity?: number } | null;
  band?: { lo: number; hi: number; opacity?: number; line?: { a: number; b: number } | null } | null;
  plane?: (Plane & { lift?: number; opacity?: number; along?: number }) | null;
  resid?: number;
  shadow?: number;
  /** Przykład z kroku 5: dwa punkty na płaszczyźnie. */
  example?: { obj: number; w: number; opacity?: number } | null;
  /** Wykres reszt (krok 7): 0 — chmura, 1 — punkty (reszta obiektów, reszta czasu) z przodu. */
  resChart?: { m: number; rx: ArrayLike<number>; ry: ArrayLike<number>; slope: number; line: number } | null;
  title?: string | null;
  titleOpacity?: number;
}

const RES_DOM = (v: ArrayLike<number>): [number, number] => { const [lo, hi] = ext(v); const m = Math.max(Math.abs(lo), Math.abs(hi)); return niceDomain(-m, m); };

export function cloudScene(d: Data, o: CloudOpts): SceneSpec {
  const b = boxOf(d), depth = o.depth ?? 1, n = d.obj.length;
  const band = o.band, rc = o.resChart;
  const rb: Box3 | null = rc ? { x: RES_DOM(rc.rx), z: b.z, y: RES_DOM(rc.ry) } : null;
  const inside = (i: number): boolean => !band || (d.w[i] >= band.lo && d.w[i] <= band.hi);
  const dimBand = band?.opacity ?? 1;
  const items: BlockItem[] = [];
  for (let i = 0; i < n; i++) {
    let pos: Vec3 = [sx(b, d.obj[i]), sy(b, d.frame[i]), depth * sz(b, d.w[i])];
    if (rc && rb) pos = lerp3(pos, [sx(rb, rc.rx[i]), sy(rb, rc.ry[i]), 0], rc.m);
    const dim = !inside(i);
    items.push({ key: `s${i}`, pos, size: 0.25, color: dim ? 'muted' : 'blue', opacity: dim ? lerp(1, 0.25, dimBand) : 1, tags: ['sesja'],
      info: `sesja ${i + 1}: ${fmtInt(d.obj[i] * UNIT)} obiektów, wynik sprzętu ${fmtFixed(d.w[i], 2)} tys. pkt, ${fmtFixed(d.frame[i], 1)} ms` });
  }
  const actors: ActorSpec[] = rc && rb && rc.m >= 1
    ? axes3(rb, { view: 'flat', xTitle: 'reszta obiektów (setki)', yTitle: 'reszta czasu klatki (ms)', xDom: rb.x, yDom: rb.y })
    : axes3(b, { view: o.view, zOpacity: (o.zOpacity ?? 1) * (rc ? 1 - rc.m : 1) });
  actors.push({ kind: 'blocks', id: 'sesje', shape: 'sphere', items });
  if (o.shadow && o.shadow > 0) {
    actors.push({ kind: 'blocks', id: 'cien', shape: 'sphere', items: d.obj.map((x, i) => ({ key: `c${i}`, pos: [sx(b, x), Y0 + 0.01, depth * sz(b, d.w[i])] as Vec3, size: [0.2, 0.01, 0.2] as Vec3, color: 'muted' as Color, opacity: 0.35 * o.shadow! })) });
  }
  if (o.simple) actors.push({ kind: 'lines', id: 'prosta', series: [line3(b, o.simple.a, o.simple.b, 0.05, 'p', 'orange', { opacity: o.simple.opacity ?? 1 })] });
  if (band) {
    const zl = sz(b, band.lo), zh = sz(b, band.hi), op = band.opacity ?? 1;
    actors.push({ kind: 'blocks', id: 'pasmo', shape: 'box', items: [{ key: 'p', pos: [X0 + WX / 2, Y0 + HY / 2, (zl + zh) / 2], size: [WX, HY, Math.max(0.02, Math.abs(zl - zh))], color: 'accent', opacity: 0.16 * op, tags: ['pasmo'] }] });
    if (band.line) actors.push({ kind: 'lines', id: 'prosta-pasma', series: [line3(b, band.line.a, band.line.b, (zl + zh) / 2, 'pp', 'orange', { opacity: op, tags: ['pasmo'] })] });
  }
  if (o.plane) {
    const p = o.plane;
    actors.push({ kind: 'lines', id: 'plaszczyzna', series: planeGrid(d, b, p, { lift: p.lift ?? 0, opacity: p.opacity ?? 0.85, along: p.along ?? 0 }) });
    if (o.resid !== undefined) {
      actors.push({ kind: 'lines', id: 'odstepy', series: d.obj.map((x, i) => {
        const y = sy(b, d.frame[i]), yp = sy(b, planeAt(p, x, d.w[i])), z = depth * sz(b, d.w[i]);
        return { key: `r${i}`, points: [[sx(b, x), y, z], [sx(b, x), lerp(y, yp, o.resid!), z]] as Vec3[], color: 'orangeSoft' as Color, width: 1, opacity: 0.7 * Math.min(1, o.resid! * 3), tags: ['odstep'] };
      }) });
    }
  }
  if (o.example && o.plane) {
    const e = o.example, p = o.plane, op = e.opacity ?? 1;
    const at = (ob: number): Vec3 => [sx(b, ob), sy(b, planeAt(p, ob, e.w)) + 0.12, sz(b, e.w)];
    actors.push({ kind: 'blocks', id: 'przyklad', shape: 'sphere', items: [
      { key: 'a', pos: at(e.obj), size: 0.42, color: 'accent', opacity: op, tags: ['przyklad'], info: `${fmtInt(e.obj * UNIT)} obiektów, wynik ${fmtNum(e.w)}: ${fmtFixed(planeAt(p, e.obj, e.w), 2)} ms` },
      { key: 'b', pos: at(e.obj + 1), size: 0.42, color: 'accent', opacity: op, tags: ['przyklad'], info: `${fmtInt((e.obj + 1) * UNIT)} obiektów, wynik ${fmtNum(e.w)}: ${fmtFixed(planeAt(p, e.obj + 1, e.w), 2)} ms` },
    ] });
  }
  if (rc && rb) {
    const k = Math.max(0, Math.min(1, rc.line));
    const s = line3(rb, 0, rc.slope, 0.05, 'r', 'orange', { opacity: k, tags: ['oczyszczone'] });
    s.points = [s.points[0], lerp3(s.points[0], s.points[1], k)];
    actors.push({ kind: 'lines', id: 'prosta-reszt', series: [s] });
  }
  if (o.title) {
    const lab: LabelItem = { key: 't', pos: [X0 + WX, Y0 + HY + 0.9, 0], text: o.title, style: 'title', anchor: 'right', opacity: o.titleOpacity ?? 1 };
    actors.push({ kind: 'labels', id: 'podpisy', items: [lab] });
  }
  return { camera: o.cam, actors, caption: o.caption };
}

// ───────────── słupki współczynników (pułapki) ─────────────

export interface Bar { key: string; label: string; value: number; text: string; color: Color }
export const CAM_BARS: CameraSpec = { mode: 'ortho', position: [0, 0.3, 20], target: [0, 0.3, 0], viewHeight: 9, viewWidth: 14 };
const BX0 = -4.2, BY0 = -3, BH = 6.2;

export function barsScene(bars: readonly Bar[], o: { axisTitle: string; caption: string; ref?: { value: number; text: string } | null }): SceneSpec {
  const vals = [0, ...bars.map((b) => b.value), ...(o.ref ? [o.ref.value] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1e-12) hi = lo + 1;
  const pad = (hi - lo) * 0.15;
  const dom = niceDomain(lo - (lo < 0 ? pad : 0), hi + pad);
  const yv = (v: number): number => BY0 + ((v - dom[0]) / (dom[1] - dom[0])) * BH;
  const step = 7.6 / Math.max(1, bars.length);
  const xOf = (i: number): number => BX0 + 1.2 + step * (i + 0.5);
  const labels: LabelItem[] = [];
  const items: BlockItem[] = bars.map((b, i) => {
    const y0 = yv(0), y1 = yv(b.value), h = Math.max(0.02, Math.abs(y1 - y0));
    labels.push({ key: `v${i}`, pos: [xOf(i), Math.max(y0, y1) + 0.35, 0.2], text: b.text, style: 'value', color: b.color, tags: [b.key] });
    labels.push({ key: `n${i}`, pos: [xOf(i), BY0 - 0.45, 0.2], text: b.label, style: 'muted', tags: [b.key] });
    return { key: b.key, pos: [xOf(i), (y0 + y1) / 2, 0], size: [Math.min(1.8, step * 0.55), h, 0.3] as Vec3, color: b.color, tags: [b.key], info: `${b.label}: ${b.text}` };
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [BX0, BY0, 0], to: [BX0, BY0 + BH, 0], ticks: ticks(dom, 4), tickDir: [-1, 0, 0], title: o.axisTitle },
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[BX0, yv(0), 0.1], [BX0 + 9, yv(0), 0.1]], color: 'ink', width: 1.5, opacity: 0.7 }] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
  ];
  if (o.ref) {
    actors.push({ kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[BX0, yv(o.ref.value), 0.3], [BX0 + 9, yv(o.ref.value), 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] });
    labels.push({ key: 'prawda', pos: [BX0 + 0.1, yv(o.ref.value) + 0.3, 0.3], text: o.ref.text, style: 'muted', anchor: 'left', tags: ['prawda'] });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM_BARS, actors, caption: o.caption };
}
