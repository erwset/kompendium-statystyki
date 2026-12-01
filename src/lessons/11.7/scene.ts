/**
 * Lekcja 11.7 — scena płaska (ortho). Góra: kropki dni (przed blue, po orange), weekendy jako szare pasy,
 * pionowa przerywana „build” w dniu wdrożenia, linia dopasowana (ink), jej przedłużenie (accent, przerywane)
 * z pasem blueSoft (±2 błędy linii), odcinki efektu (accent), prawda z generatora (muted, przerywana).
 * Dół (tylko kroki i piaskownica): słupki reszt (neutral) albo histogram fałszywych skoków z kreską prawdziwego (accent).
 * Zawsze ten sam zestaw aktorów i kluczy — przejścia są płynne.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtNum, fmtSigned } from '../../engine/format';
import { axisTicks, binCounts } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BUILD, WEEK } from './model';

export interface Frame { w: number; h: number; bottom: boolean }
export const F_STEP: Frame = { w: 22, h: (22 * 631) / 684, bottom: true };
export const F_TRAP: Frame = { w: 22, h: (22 * 450) / 667, bottom: false };
export const F_TASK: Frame = { w: 22, h: (22 * 470) / 624, bottom: false };
export const LESSON_DOMAIN: [number, number] = [17, 22.5];
export const HIST_RANGE: [number, number] = [-1.5, 1.5];
const HIST_BINS = 30, RES_MAX = 1;
export const WEEKDAY_NAMES = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'] as const;
export const WEEKDAY_SHORT = ['pn', 'wt', 'śr', 'cz', 'pt', 'sob', 'nd'] as const;

export interface Look {
  preOp: number; postOp: number; extReveal: number; bandOp: number; rungOp: number; meansOp: number; truthOp: number;
  residOp: number; histOp: number; histCount: number; marker: number | null;
}
export const LOOK0: Look = { preOp: 0, postOp: 0, extReveal: 0, bandOp: 0, rungOp: 0, meansOp: 0, truthOp: 0, residOp: 0, histOp: 0, histCount: 0, marker: null };
export interface ChartData {
  y: readonly number[]; deploy: number; domain: [number, number];
  fitted: ArrayLike<number>; cf: ArrayLike<number>; bandHalf: ArrayLike<number>; resid: ArrayLike<number>; r: number;
  noChange: readonly number[] | null; jumps: readonly number[]; actual: number; pre: number; post: number;
}

/** Dziedzina osi z danych (pełne pół milisekundy z zapasem). */
export function domainOf(...series: ReadonlyArray<ArrayLike<number>>): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (let i = 0; i < s.length; i++) { const v = s[i]; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  return [Math.floor((lo - 0.2) * 2) / 2, Math.ceil((hi + 0.2) * 2) / 2];
}
function weekTicks(n: number): AxisTick[] {
  const out: AxisTick[] = [];
  const every = n > 70 ? 2 : 1;
  for (let k = 0; k * WEEK + 3 <= n - 1; k++) out.push({ t: (k * WEEK + 3) / (n - 1), label: k % every === 0 ? `${k + 1}` : undefined });
  return out;
}
/** Linia rysowana od lewej: punkty za czubkiem zbiegają do czubka (stała liczba punktów). */
function revealed(p: Vec3[], r: number): Vec3[] {
  if (r >= 1) return p;
  const k = Math.max(0, r) * (p.length - 1), i = Math.floor(k), f = k - i;
  const tip: Vec3 = i + 1 < p.length ? [lerp(p[i][0], p[i + 1][0], f), lerp(p[i][1], p[i + 1][1], f), p[i][2]] : p[i];
  return p.map((q, j) => (j <= i ? q : tip));
}

export interface Geo { x: (d: number) => number; y: (v: number) => number; hx: (v: number) => number; xL: number; xR: number; yT0: number; yT1: number; yB0: number; yB1: number }
export function geo(f: Frame, n: number, domain: [number, number]): Geo {
  const xL = -f.w / 2 + 3.7, xR = f.w / 2 - 0.9;
  const yT0 = f.bottom ? -1.9 : -f.h / 2 + 2.6, yT1 = f.bottom ? f.h / 2 - 4.85 : f.h / 2 - 1.5;
  const yB0 = -f.h / 2 + 2.9, yB1 = -5;
  const [a, b] = domain;
  return {
    x: (d) => xL + ((xR - xL) * d) / (n - 1),
    y: (v) => yT0 + ((Math.min(b, Math.max(a, v)) - a) / (b - a)) * (yT1 - yT0),
    hx: (v) => xL + ((Math.min(HIST_RANGE[1], Math.max(HIST_RANGE[0], v)) - HIST_RANGE[0]) / (HIST_RANGE[1] - HIST_RANGE[0])) * (xR - xL),
    xL, xR, yT0, yT1, yB0, yB1,
  };
}

export function chartScene(f: Frame, d: ChartData, L: Look, opts: { overlay?: OverlaySpec | null; caption: string; extLabel?: string }): SceneSpec {
  const n = d.y.length, g = geo(f, n, d.domain), dep = d.deploy;
  const pts = (vals: ArrayLike<number>, a: number, b: number, z: number): Vec3[] => {
    const out: Vec3[] = [];
    for (let t = a; t < b; t++) out.push([g.x(t), g.y(vals[t]), z]);
    return out.length >= 2 ? out : [[g.xL, g.yT0, z], [g.xL, g.yT0, z]];
  };
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [g.xL - 0.5, g.yT0, 0], to: [g.xL - 0.5, g.yT1, 0], ticks: axisTicks(d.domain, 5, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-x', from: [g.xL, g.yT0 - 0.3, 0], to: [g.xR, g.yT0 - 0.3, 0], ticks: weekTicks(n), tickDir: [0, -1, 0], title: 'tydzień' },
  ];
  for (let k = 0; k * WEEK + 5 < n; k++) {
    const a = g.x(k * WEEK + 4.5), b = g.x(Math.min(k * WEEK + 6.5, n - 0.5));
    actors.push({ kind: 'plane', id: `weekend-${k}`, center: [(a + b) / 2, (g.yT0 + g.yT1) / 2, -0.1], size: [b - a, g.yT1 - g.yT0], normal: 'z', color: 'muted', opacity: 0.12 });
  }
  const xb = g.x(dep - 0.5);
  actors.push({ kind: 'lines', id: 'build', series: [{ key: 'b', points: [[xb, g.yT0, 0.05], [xb, g.yT1, 0.05]], color: 'ink', width: 1.5, dashed: true }] });
  const band: BlockItem[] = [];
  const w = (g.xR - g.xL) / (n - 1);
  for (let t = dep; t < n; t++) {
    const lo = g.y(d.cf[t] - d.bandHalf[t]), hi = g.y(d.cf[t] + d.bandHalf[t]);
    const on = n - dep <= 1 ? 1 : Math.min(1, Math.max(0, (L.extReveal * (n - dep) - (t - dep)) + 1));
    band.push({ key: `p${t}`, pos: [g.x(t), (lo + hi) / 2, -0.05], size: [w, Math.max(0.01, hi - lo), 0.02], color: 'blueSoft', opacity: 0.4 * L.bandOp * on });
  }
  actors.push({ kind: 'blocks', id: 'pas', shape: 'box', items: band });
  actors.push({ kind: 'lines', id: 'srednie', series: [
    { key: 'm-przed', points: [[g.x(0), g.y(d.pre), 0.08], [g.x(dep - 1), g.y(d.pre), 0.08]], color: 'blue', width: 3, opacity: L.meansOp },
    { key: 'm-po', points: [[g.x(dep), g.y(d.post), 0.08], [g.x(n - 1), g.y(d.post), 0.08]], color: 'orange', width: 3, opacity: L.meansOp },
  ] });
  actors.push({ kind: 'lines', id: 'efekt', series: Array.from({ length: n - dep }, (_, i) => {
    const t = dep + i;
    return { key: `e${t}`, points: [[g.x(t), g.y(d.fitted[t]), 0.06], [g.x(t), g.y(d.cf[t]), 0.06]] as Vec3[], color: 'accent' as Color, width: 2, opacity: L.rungOp };
  }) });
  actors.push({ kind: 'lines', id: 'linie', series: [
    { key: 'przed', points: pts(d.fitted, 0, dep, 0.1), color: 'ink', width: 2.5, opacity: L.preOp },
    { key: 'po', points: pts(d.fitted, dep, n, 0.1), color: 'ink', width: 2.5, opacity: L.postOp },
    { key: 'ext', points: revealed(pts(d.cf, dep - 1, n, 0.12), L.extReveal), color: 'accent', width: 3, dashed: true, opacity: L.extReveal > 0 ? 1 : 0 },
    { key: 'prawda', points: pts(d.noChange ?? d.cf, dep - 1, n, 0.11), color: 'muted', width: 2, dashed: true, opacity: d.noChange ? L.truthOp : 0 },
  ] });
  actors.push({ kind: 'blocks', id: 'kropki', shape: 'sphere', items: d.y.map((v, t) => ({
    key: `d${t}`, pos: [g.x(t), g.y(v), 0.2], size: 0.17, color: (t < dep ? 'blue' : 'orange') as Color, info: `dzień ${t}: ${fmtFixed(v, 1)} ms`,
  })) });
  const xm = L.marker === null ? g.xL : g.x(L.marker - 0.5);
  actors.push({ kind: 'lines', id: 'falszywa', series: [{ key: 'f', points: [[xm, g.yT0, 0.15], [xm, g.yT1, 0.15]], color: 'accent', width: 2, dashed: true, opacity: L.marker === null ? 0 : 1 }] });
  const labels: LabelItem[] = [
    { key: 'build', pos: [xb, g.yT0 + 0.35, 0.3], text: `build ${BUILD}`, anchor: 'left', style: 'muted' },
    { key: 'm-przed', pos: [g.x((dep - 1) / 2), g.y(d.pre) + 0.5, 0.3], text: `średnia przed ${fmtFixed(d.pre, 2)} ms`, style: 'value', color: 'blue', opacity: L.meansOp },
    { key: 'm-po', pos: [g.x((dep + n - 1) / 2), g.y(d.post) - 0.5, 0.3], text: `średnia po ${fmtFixed(d.post, 2)} ms`, style: 'value', color: 'orange', opacity: L.meansOp },
    { key: 'ext', pos: [g.xR, g.yT1 - 0.85, 0.3], text: opts.extLabel ?? 'świat bez zmiany z modelu', anchor: 'right', color: 'accent', opacity: L.extReveal >= 1 ? 1 : 0 },
    { key: 'prawda', pos: [g.xR, g.yT1 - 0.2, 0.3], text: 'prawda: tylko w symulacji', anchor: 'right', style: 'muted', opacity: d.noChange ? L.truthOp : 0 },
    { key: 'falszywa', pos: [xm, g.yT1 - 0.2, 0.3], text: L.marker === null ? 'fałszywa data' : `fałszywa data: dzień ${L.marker}`, anchor: 'left', color: 'accent', opacity: L.marker === null ? 0 : 1 },
  ];
  if (f.bottom) {
    const z0 = (g.yB0 + g.yB1) / 2, half = (g.yB1 - g.yB0) / 2;
    actors.push({ kind: 'axis', id: 'os-reszty', from: [g.xL - 0.5, g.yB0, 0], to: [g.xL - 0.5, g.yB1, 0], ticks: [-1, 0, 1].map((v) => ({ t: (v + RES_MAX) / (2 * RES_MAX), label: v === 0 ? '0' : fmtSigned(v, 0) })), tickDir: [-1, 0, 0], title: 'reszta [ms]', opacity: L.residOp });
    actors.push({ kind: 'blocks', id: 'reszty', shape: 'box', items: Array.from({ length: n }, (_, t) => {
      const v = Math.max(-RES_MAX, Math.min(RES_MAX, d.resid[t])), hgt = Math.max(0.005, (Math.abs(v) / RES_MAX) * half);
      return { key: `r${t}`, pos: [g.x(t), z0 + (Math.sign(v) * hgt) / 2, 0], size: [w * 0.7, hgt, 0.02], color: 'neutral', opacity: L.residOp, info: `dzień ${t}: reszta ${fmtSigned(d.resid[t], 2)} ms` };
    }) });
    const counts = binCounts(d.jumps, { min: HIST_RANGE[0], max: HIST_RANGE[1], bins: HIST_BINS, count: L.histCount });
    const unit = (g.yB1 - g.yB0) / Math.max(6, Math.max(...binCounts(d.jumps, { min: HIST_RANGE[0], max: HIST_RANGE[1], bins: HIST_BINS })) + 1);
    const bw = (g.xR - g.xL) / HIST_BINS;
    actors.push({ kind: 'axis', id: 'os-hist', from: [g.xL, g.yB0 - 0.2, 0], to: [g.xR, g.yB0 - 0.2, 0], ticks: axisTicks(HIST_RANGE, 6, (v) => fmtNum(v, 1)), tickDir: [0, -1, 0], title: 'skok przy fałszywej dacie [ms]', opacity: L.histOp });
    actors.push({ kind: 'blocks', id: 'hist', shape: 'box', items: counts.map((c, i) => {
      const hgt = Math.max(0.005, c * unit);
      return { key: `h${i}`, pos: [g.xL + (i + 0.5) * bw, g.yB0 + hgt / 2, 0], size: [bw * 0.85, hgt, 0.02], color: 'neutral', opacity: L.histOp, info: `${c} dat` };
    }) });
    const xa = g.hx(d.actual);
    actors.push({ kind: 'lines', id: 'dol-linie', series: [
      { key: 'zero', points: [[g.xL, z0, 0.01], [g.xR, z0, 0.01]], color: 'grid', width: 1, opacity: L.residOp },
      { key: 'prawdziwy', points: [[xa, g.yB0, 0.05], [xa, g.yB1, 0.05]], color: 'accent', width: 3, opacity: L.histOp },
    ] });
    labels.push(
      { key: 'r', pos: [g.xR, g.yB1 + 0.3, 0.3], text: `autokorelacja r = ${fmtFixed(d.r, 2)}`, anchor: 'right', style: 'value', opacity: L.residOp },
      { key: 'prawdziwy', pos: [xa, g.yB1 + 0.3, 0.3], text: `prawdziwy skok ${fmtFixed(d.actual, 2)} ms`, anchor: 'left', style: 'value', color: 'accent', opacity: L.histOp },
    );
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const camera: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w };
  return { camera, actors, overlays: opts.overlay ? [opts.overlay] : [], caption: opts.caption };
}
