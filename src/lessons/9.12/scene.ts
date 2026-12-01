/**
 * Lekcja 9.12 — budowa scen: wykres punktowy (oś x: metry od wejścia do Tunelu, oś y: czas klatki w ms),
 * próbki, prosta z 9.1, krzywa z lokalnej regresji, krzywa sklejana (kawałki na przemian), węzły, okno z wagami
 * przy wybranym metrze oraz prawdziwa krzywa generatora. Każdy obraz ma te same aktory (stałe id), a ukryte
 * mają krycie 0 albo puste listy, więc animacje i przejścia nie migają.
 */
import { clamp01, ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { GRID, X_MAX, localWindow, loessCurve, truthAt, type LocalWindow, type SplineFit, type Tunnel } from './model';

export interface Chart { x0: number; y0: number; w: number; h: number; xDom: [number, number]; yDom: [number, number] }
export const CH: Chart = { x0: -6, y0: -3, w: 11, h: 7, xDom: [0, X_MAX], yDom: [5, 30] };
export const CAM: CameraSpec = { mode: 'ortho', position: [-0.5, 0.6, 30], target: [-0.5, 0.6, 0], viewHeight: 10, viewWidth: 16 };
export const X_TITLE = 'odległość od wejścia do Tunelu (m)';
export const Y_TITLE = 'czas klatki (ms)';

/** Wykres z osią y dopasowaną do danych (piaskownica: szum i garb mogą wyjść poza 5–30 ms), ale nie węższą niż 5–30. */
export function chartFor(ys: readonly number[]): Chart {
  let lo = Infinity, hi = -Infinity;
  for (const v of ys) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return { ...CH, yDom: [Math.min(5, Math.floor(lo / 5) * 5), Math.max(30, Math.ceil(hi / 5) * 5)] };
}

const sx = (c: Chart, x: number): number => c.x0 + ((x - c.xDom[0]) / (c.xDom[1] - c.xDom[0])) * c.w;
const sy = (c: Chart, y: number): number => c.y0 + ((Math.min(c.yDom[1], Math.max(c.yDom[0], y)) - c.yDom[0]) / (c.yDom[1] - c.yDom[0])) * c.h;

export interface WindowView {
  w: LocalWindow;
  /** 0…1: jak mocno wyróżnione jest okno (sąsiedzi większe, reszta przygaszona, pas, kreska punktu). */
  emph: number;
  /** 0…1: krycie sąsiadów przechodzi od 1 do ich wagi. */
  weights: number;
  /** 0…1: jak daleko narysowana jest lokalna prosta (od środka na oba końce okna). */
  line: number;
  /** 0…1: wielkość kwadratu z wartością lokalnej prostej w punkcie. */
  square: number;
  /** Podpis kwadratu (np. „22,5 ms”). */
  squareText?: string;
}
export interface CurveView {
  values: ArrayLike<number>;
  /** Od którego do którego metra krzywa jest narysowana (domyślnie cały Tunel). */
  from?: number;
  reveal?: number;
  color?: Color;
  width?: number;
  dashed?: boolean;
  opacity?: number;
}
export interface SplineView { fit: SplineFit; dashed?: boolean; opacity?: number }
export interface PlotOpts {
  chart?: Chart;
  data: Tunnel | null;
  /** 0…1: próbki spadają na wykres (animacja pierwszego kroku). */
  appear?: number;
  ols?: { a: number; b: number } | null;
  loess?: CurveView | null;
  /** Druga krzywa tego samego rodzaju (pułapka 2: lokalna średnia obok lokalnej prostej). */
  loess2?: CurveView | null;
  spline?: SplineView | null;
  /** Wysokość garbu prawdziwej krzywej (rysujemy ją przerywaną); null — ukryta. */
  truth?: number | null;
  window?: WindowView | null;
  /** Pas pokazujący znalezione miejsce garbu. */
  zone?: { lo: number; hi: number } | null;
  caption: string;
}

const Z = { dots: 0.05, ols: 0.1, curve: 0.12, local: 0.18, square: 0.25 };

function dotItems(c: Chart, d: Tunnel, appear: number, win: WindowView | null | undefined): BlockItem[] {
  const n = d.x.length, base = n > 700 ? 0.08 : n > 400 ? 0.11 : 0.14;
  const wt = new Map<number, number>();
  win?.w.members.forEach((idx, j) => wt.set(idx, win.w.weights[j]));
  const emph = win?.emph ?? 0, wb = win?.weights ?? 0;
  return d.x.map((x, i) => {
    const w = wt.get(i);
    let size = base, opacity = 0.8;
    if (emph > 0) {
      if (w !== undefined) { size = lerp(base, base * 1.9, emph); opacity = lerp(0.8, lerp(1, Math.max(0.08, w), wb), emph); }
      else opacity = lerp(0.8, 0.28, emph);
    }
    const local = appear >= 1 ? 1 : clamp01(appear * 1.6 - (i / n) * 0.6);
    const lift = appear >= 1 ? 0 : (1 - ease(local)) * 3;
    return {
      key: `s${i}`, pos: [sx(c, x), sy(c, d.y[i]) + lift, Z.dots] as Vec3, size, color: 'blue' as Color,
      opacity: appear >= 1 ? opacity : opacity * Math.min(1, local * 4), tags: ['probki'],
      info: `próbka ${fmtInt(i + 1)}: ${fmtNum(x, 0)} m, ${fmtFixed(d.y[i], 1)} ms${w !== undefined && emph > 0 ? `, waga ${fmtFixed(w, 2)}` : ''}`,
    };
  });
}

const gridLine = (c: Chart, values: ArrayLike<number>, z: number, from: number = 0, reveal: number = X_MAX): Vec3[] => {
  const first = Math.max(0, Math.ceil(from)), last = Math.max(first, Math.min(GRID.length - 1, Math.floor(reveal)));
  return GRID.map((g) => { const i = Math.min(last, Math.max(first, g)); return [sx(c, i), sy(c, values[i]), z] as Vec3; });
};

function splinePieces(c: Chart, sp: SplineView | null | undefined): LineSeries[] {
  const hidden: Vec3[] = [[sx(c, 0), c.y0, Z.curve], [sx(c, 0), c.y0, Z.curve]];
  const bounds = sp ? [0, ...sp.fit.knots, X_MAX] : [];
  return Array.from({ length: 10 }, (_, j) => {
    const color: Color = j % 2 === 0 ? 'orange' : 'orangeSoft';
    if (!sp || j >= bounds.length - 1) return { key: `p${j}`, points: hidden, color, width: 4.5, opacity: 0, tags: ['krzywa'] };
    const pts: Vec3[] = [];
    sp.fit.at.forEach((m, i) => { if (m >= bounds[j] - 1e-9 && m <= bounds[j + 1] + 1e-9) pts.push([sx(c, m), sy(c, sp.fit.values[i]), Z.curve]); });
    return { key: `p${j}`, points: pts.length >= 2 ? pts : hidden, color, width: 4.5, opacity: sp.opacity ?? 1, dashed: sp.dashed, tags: ['krzywa'] };
  });
}

export function plotScene(o: PlotOpts): SceneSpec {
  const c = o.chart ?? CH, win = o.window, top = c.y0 + c.h;
  const hid: Vec3[] = [[sx(c, 0), c.y0, 0], [sx(c, 0), c.y0, 0]];
  const labels: LabelItem[] = [];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [c.x0, c.y0, 0], to: [c.x0 + c.w, c.y0, 0], ticks: axisTicks(c.xDom, 4, fmtInt), title: X_TITLE },
    { kind: 'axis', id: 'os-y', from: [c.x0, c.y0, 0], to: [c.x0, top, 0], ticks: axisTicks(c.yDom, 5, fmtInt), tickDir: [-1, 0, 0], title: Y_TITLE },
  ];

  // pas: okno przy wybranym metrze albo znalezione miejsce garbu
  let band: { lo: number; hi: number; opacity: number } | null = null;
  if (win && win.emph > 0) band = { lo: Math.max(0, win.w.x0 - win.w.maxDist), hi: Math.min(X_MAX, win.w.x0 + win.w.maxDist), opacity: 0.16 * win.emph };
  else if (o.zone) band = { lo: o.zone.lo, hi: o.zone.hi, opacity: 0.16 };
  actors.push({ kind: 'plane', id: 'pas', center: [band ? (sx(c, band.lo) + sx(c, band.hi)) / 2 : sx(c, 0), c.y0 + c.h / 2, -0.05], size: [band ? Math.max(0, sx(c, band.hi) - sx(c, band.lo)) : 0, c.h], normal: 'z', color: 'muted', opacity: band?.opacity ?? 0, outline: true, tags: ['okno'] });

  // węzły (do dziewięciu kresek)
  const knots = o.spline?.fit.knots ?? [];
  actors.push({ kind: 'lines', id: 'wezly', series: Array.from({ length: 9 }, (_, j) => (j < knots.length
    ? { key: `w${j}`, points: [[sx(c, knots[j]), c.y0, 0.02], [sx(c, knots[j]), top, 0.02]] as Vec3[], color: 'muted' as Color, width: 1.5, dashed: true, opacity: 1, tags: ['wezly'] }
    : { key: `w${j}`, points: hid, color: 'muted' as Color, width: 1.5, dashed: true, opacity: 0, tags: ['wezly'] })) });

  actors.push({ kind: 'blocks', id: 'probki', shape: 'sphere', items: o.data ? dotItems(c, o.data, o.appear ?? 1, win) : [] });

  const ols = o.ols;
  actors.push({ kind: 'lines', id: 'prosta', series: [{
    key: 'p', points: ols ? [[sx(c, 0), sy(c, ols.a), Z.ols], [sx(c, X_MAX), sy(c, ols.a + ols.b * X_MAX), Z.ols]] as Vec3[] : hid,
    color: 'orangeSoft', width: 2.5, opacity: ols ? 1 : 0, tags: ['prosta'] }] });
  if (ols) labels.push({ key: 'prosta', pos: [sx(c, X_MAX), sy(c, ols.a + ols.b * X_MAX) - 0.75, 0.3], text: 'prosta z lekcji 9.1', style: 'muted', anchor: 'right', tags: ['prosta'] });

  actors.push({ kind: 'lines', id: 'prawda', series: [{
    key: 't', points: o.truth !== null && o.truth !== undefined ? GRID.map((g) => [sx(c, g), sy(c, truthAt(g, o.truth!)), 0.08] as Vec3) : GRID.map(() => hid[0]),
    color: 'ink', width: 2, dashed: true, opacity: o.truth !== null && o.truth !== undefined ? 1 : 0, tags: ['prawda'] }] });
  if (o.truth !== null && o.truth !== undefined) labels.push({ key: 'prawda', pos: [sx(c, X_MAX), sy(c, truthAt(X_MAX, o.truth)) + 0.75, 0.3], text: 'prawda (tylko w symulacji)', style: 'muted', anchor: 'right', tags: ['prawda'] });

  const lo = o.loess;
  actors.push({ kind: 'lines', id: 'krzywa', series: [{
    key: 'k', points: lo ? gridLine(c, lo.values, Z.curve, lo.from, lo.reveal) : GRID.map(() => hid[0]),
    color: lo?.color ?? 'orange', width: lo?.width ?? 4.5, dashed: lo?.dashed, opacity: lo ? (lo.opacity ?? 1) : 0, tags: ['krzywa'] }] });
  const l2 = o.loess2;
  actors.push({ kind: 'lines', id: 'krzywa2', series: [{
    key: 'k', points: l2 ? gridLine(c, l2.values, Z.curve - 0.01, l2.from, l2.reveal) : GRID.map(() => hid[0]),
    color: l2?.color ?? 'orangeSoft', width: l2?.width ?? 4.5, dashed: l2?.dashed, opacity: l2 ? (l2.opacity ?? 1) : 0, tags: ['krzywa'] }] });
  actors.push({ kind: 'lines', id: 'sklejana', series: splinePieces(c, o.spline) });

  // okno: kreska punktu, lokalna prosta, kwadrat z jej wartością
  const on = !!win && win.emph > 0;
  const px = win ? sx(c, win.w.x0) : 0;
  actors.push({ kind: 'lines', id: 'cel', series: [{ key: 'c', points: on ? [[px, c.y0, 0.04], [px, top, 0.04]] as Vec3[] : hid, color: 'accent', width: 2.5, opacity: on ? win!.emph : 0, tags: ['okno'] }] });
  const showLine = !!win && win.line > 0;
  const xl = win ? win.w.x0 - (win.w.x0 - win.w.xLo) * win.line : 0, xh = win ? win.w.x0 + (win.w.xHi - win.w.x0) * win.line : 0;
  const lineY = (x: number): number => win!.w.value + win!.w.slope * (x - win!.w.x0);
  actors.push({ kind: 'lines', id: 'lokalna', series: [{ key: 'l', points: showLine ? [[sx(c, xl), sy(c, lineY(xl)), Z.local], [sx(c, xh), sy(c, lineY(xh)), Z.local]] as Vec3[] : hid, color: 'orange', width: 3.5, dashed: true, opacity: showLine ? 1 : 0, tags: ['lokalna'] }] });
  const showSq = !!win && win.square > 0;
  actors.push({ kind: 'blocks', id: 'punkt', shape: 'box', items: showSq ? [{ key: 'p', pos: [px, sy(c, win!.w.value), Z.square] as Vec3, size: [0.36 * win!.square, 0.36 * win!.square, 0.1] as Vec3, color: 'orange', tags: ['punkt'], info: `lokalna prosta przy ${fmtNum(win!.w.x0, 0)} m: ${fmtFixed(win!.w.value, 1)} ms` }] : [] });
  if (on) labels.push({ key: 'cel', pos: [px + (win!.w.x0 < X_MAX / 2 ? 0.12 : -0.12), top - 0.3, 0.3], text: `${fmtNum(win!.w.x0, 0)} m`, style: 'normal', anchor: win!.w.x0 < X_MAX / 2 ? 'left' : 'right', tags: ['okno'], opacity: win!.emph });
  if (showSq && win!.squareText) labels.push({ key: 'punkt', pos: [px + 0.4, sy(c, win!.w.value) + 0.45, 0.3], text: win!.squareText, style: 'value', color: 'orange', anchor: 'left', tags: ['punkt'], opacity: win!.square });
  if (o.zone) labels.push({ key: 'garb', pos: [(sx(c, o.zone.lo) + sx(c, o.zone.hi)) / 2, top + 0.35, 0.3], text: `garb: ${fmtInt(o.zone.lo)}–${fmtInt(o.zone.hi)} m`, style: 'muted', anchor: 'bottom', tags: ['okno'] });

  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: o.caption };
}

/** Okno przy metrze x0 z wagami, lokalną prostą i jej wartością (podpis: wartość krzywej z lokalnej regresji przy x0). */
export const windowAt = (d: Tunnel, x0: number, span: number, parts: Partial<WindowView> = {}, degree: 0 | 1 = 1): WindowView =>
  ({ w: localWindow(d, x0, span, degree), emph: 1, weights: 1, line: 1, square: 1, squareText: `${fmtFixed(loessCurve(d, span, degree)[Math.round(x0)], 1)} ms`, ...parts });
