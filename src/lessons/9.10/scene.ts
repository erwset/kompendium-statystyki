/**
 * Lekcja 9.10 — obraz (scena płaska, kamera ortograficzna). Wykres punktowy: obiekty w kadrze (setki) w poziomie, czas klatki w pionie.
 * Kolory: sesje `blue`; prosta średniej `orangeSoft` cienka; bieżąca prosta kwantylowa `orange` gruba; budżet i prawda generatora `ink` przerywane;
 * sesje nad bieżącą linią mają obwódkę `accent`; koszyki to pasy tła `muted` na przemian, p95 koszyka to kwadrat `ink`.
 * Widok „histogram” (piaskownica): rozrzut nachylenia z wielu zbiorów.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BUDGET, X_MAX, type BinStat, type LineFit, type Sessions } from './model';

export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const ms1 = (x: number): string => `${f1(x)} ms`;
/** Zaokrąglenie do pokazanych miejsc — wyniki wzorów liczymy z pokazanych liczb. */
const roundTo = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;
export const r1 = (x: number): number => roundTo(x, 1);
export const r2 = (x: number): number => roundTo(x, 2);

// ───────────── układ ─────────────

/** Kroki i piaskownica (684 × 631 px, ok. 45 px na jednostkę); nad wykresem miejsce na tabelę. */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 15.2 };
/** Pułapki (667 × 450) i zadania (624 × 470). */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 14.8 };
export interface Layout { cam: CameraSpec; left: number; right: number; bot: number; top: number }
export const L_STEPS: Layout = { cam: CAM, left: -5.2, right: 7.0, bot: -5.4, top: 1.4 };
export const L_SMALL: Layout = { cam: CAM_SMALL, left: -5.2, right: 6.8, bot: -3.5, top: 3.2 };
/** Dziedzina osi x (setki obiektów): zaczyna się w zerze, żeby było widać przesunięcie. */
export const X_DOMAIN: [number, number] = [0, X_MAX + 1];
const Y_MIN_TOP = 40;

/** Górny kraniec osi czasu: co najmniej 40 ms, wyższy (co 10), gdy dane albo linie wychodzą wyżej. */
export function yMaxOf(ys: readonly number[], extra: readonly number[] = []): number {
  const top = Math.max(0, ...ys, ...extra);
  return Math.max(Y_MIN_TOP, Math.ceil((top + 1) / 10) * 10);
}

interface Frame { L: Layout; yMax: number }
const px = (f: Frame, x: number): number => f.L.left + ((x - X_DOMAIN[0]) / (X_DOMAIN[1] - X_DOMAIN[0])) * (f.L.right - f.L.left);
const py = (f: Frame, ms: number): number => f.L.bot + (ms / f.yMax) * (f.L.top - f.L.bot);

/** Odcinek prostej y = a + b·x przycięty do prostokąta [x0, x1] × [0, yMax]; null, gdy cała poza nim. */
export function clipLine(l: LineFit, x0: number, x1: number, yMax: number): [[number, number], [number, number]] | null {
  let lo = x0, hi = x1;
  if (Math.abs(l.b) < 1e-12) return l.a >= 0 && l.a <= yMax ? [[x0, l.a], [x1, l.a]] : null;
  const ta = (0 - l.a) / l.b, tb = (yMax - l.a) / l.b;
  lo = Math.max(lo, Math.min(ta, tb));
  hi = Math.min(hi, Math.max(ta, tb));
  if (!(lo < hi)) return null;
  return [[lo, l.a + l.b * lo], [hi, l.a + l.b * hi]];
}

// ───────────── wykres ─────────────

export interface PlotLine extends LineFit {
  key: string;
  color: Color;
  width: number;
  dashed?: boolean;
  tag?: string;
  /** Podpis przy prawym końcu linii. */
  label?: string;
  labelColor?: Color;
}

export interface PlotOpts {
  s: Sessions | null;
  L?: Layout;
  yMax?: number;
  lines?: PlotLine[];
  budget?: number | null;
  /** Indeksy sesji z obwódką (nad bieżącą linią albo wybrane). */
  rings?: readonly number[];
  bins?: { stats: BinStat[]; grow: number } | null;
  /** Pionowa kreska od osi do budżetu przy x (setki) z podpisem. */
  drop?: { x: number; label: string } | null;
  /** Rozmiar kulek: 1 = normalny, mniej = pojawiają się. */
  grow?: number;
  labels?: LabelItem[];
  overlays?: OverlaySpec[];
  caption: string;
  xTitle?: string;
}

export const pointSize = (n: number): number => (n > 1000 ? 0.07 : n > 200 ? 0.11 : 0.15);

export function plotScene(o: PlotOpts): SceneSpec {
  const L = o.L ?? L_STEPS, s = o.s, yMax = o.yMax ?? (s ? yMaxOf(s.y) : Y_MIN_TOP), f: Frame = { L, yMax };
  const P = (x: number, y: number, z: number): Vec3 => [px(f, x), py(f, y), z];
  const budget = o.budget === undefined ? BUDGET : o.budget;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [L.left, L.bot, 0], to: [L.left, L.top, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-x', from: [L.left, L.bot, 0], to: [L.right, L.bot, 0], ticks: [0, 2, 4, 6, 8, 10].map((v) => ({ t: (v - X_DOMAIN[0]) / (X_DOMAIN[1] - X_DOMAIN[0]), label: fmtInt(v) })), title: o.xTitle ?? 'obiekty w kadrze (setki)' },
  ];
  const labels: LabelItem[] = [];
  if (o.bins) {
    const { stats, grow } = o.bins;
    actors.push({ kind: 'blocks', id: 'pasy', shape: 'box', items: stats.flatMap((b, k) => (k % 2 === 0
      ? [{ key: `p${k}`, pos: [(px(f, b.lo) + px(f, b.hi)) / 2, (L.bot + L.top) / 2, -0.5] as Vec3, size: [px(f, b.hi) - px(f, b.lo), L.top - L.bot, 0.02] as Vec3, color: 'muted' as const, opacity: 0.18, tags: ['koszyk'] }] : [])) });
    actors.push({ kind: 'blocks', id: 'kwadraty', shape: 'box', items: stats.map((b, k) => ({
      key: `q${k}`, pos: P((b.lo + b.hi) / 2, b.p95, 0.5), size: [0.34 * grow, 0.34 * grow, 0.1] as Vec3, color: 'ink' as const, tags: ['p95-koszyka'], info: `p95 w koszyku ${fmtInt(b.lo * 100)}–${fmtInt(b.hi * 100)} obiektów: ${ms1(b.p95)}`,
    })) });
    if (grow >= 1) stats.forEach((b, k) => labels.push({ key: `q${k}`, pos: P((b.lo + b.hi) / 2, b.p95, 0.6).map((v, i) => (i === 1 ? v + 0.42 : v)) as Vec3, text: f1(b.p95), style: 'value', color: 'ink', tags: ['p95-koszyka'] }));
  }
  const series: LineSeries[] = [];
  const addLine = (l: PlotLine): void => {
    const seg = clipLine(l, X_DOMAIN[0], X_DOMAIN[1], yMax);
    if (!seg) return;
    series.push({ key: l.key, points: [P(seg[0][0], seg[0][1], 0.3), P(seg[1][0], seg[1][1], 0.3)], color: l.color, width: l.width, dashed: l.dashed, tags: l.tag ? [l.tag] : undefined });
    if (l.label) labels.push({ key: `l-${l.key}`, pos: [px(f, seg[1][0]) - 0.1, py(f, seg[1][1]) + 0.3, 0.7], text: l.label, style: 'normal', color: l.labelColor ?? l.color, anchor: 'right', tags: l.tag ? [l.tag] : undefined });
  };
  if (budget !== null) {
    addLine({ key: 'budzet', a: budget, b: 0, color: 'ink', width: 2, dashed: true, tag: 'budzet' });
    labels.push({ key: 'budzet', pos: [px(f, X_DOMAIN[0]) + 0.15, py(f, budget) + 0.3, 0.7], text: `budżet ${fmtNum(budget, 1)} ms`, style: 'muted', anchor: 'left', tags: ['budzet'] });
  }
  for (const l of o.lines ?? []) addLine(l);
  if (o.drop) {
    series.push({ key: 'zejscie', points: [P(o.drop.x, 0, 0.35), P(o.drop.x, budget ?? BUDGET, 0.35)], color: 'orange', width: 3, tags: ['wynik'] });
    labels.push({ key: 'zejscie', pos: P(o.drop.x, 0, 0.7).map((v, i) => (i === 1 ? v + 0.4 : v)) as Vec3, text: o.drop.label, style: 'value', color: 'orange', tags: ['wynik'] });
  }
  if (series.length) actors.push({ kind: 'lines', id: 'proste', series });
  if (s && o.rings && o.rings.length) {
    const size = pointSize(s.x.length) * 2.3;
    actors.push({ kind: 'blocks', id: 'obwodki', shape: 'sphere', items: o.rings.map((i) => ({ key: `o${i}`, pos: P(s.x[i], s.y[i], -0.1), size, color: 'accent' as const, opacity: 0.55, tags: ['nad-linia'] })) });
  }
  if (s) {
    const size = pointSize(s.x.length) * Math.max(0.001, o.grow ?? 1), info = s.x.length <= 500;
    actors.push({ kind: 'blocks', id: 'sesje', shape: 'sphere', items: s.x.map((x, i) => ({
      key: `s${i}`, pos: P(x, s.y[i], 0.2), size, color: 'blue' as const, opacity: 0.85, tags: ['sesje'], ...(info ? { info: `sesja ${i + 1}: ${fmtCount(Math.round(x * 100), 'obiekt', 'obiekty', 'obiektów')}, ${ms1(s.y[i])}` } : {}),
    })) });
  }
  for (const l of o.labels ?? []) labels.push(l);
  if (labels.length) actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: L.cam, actors, overlays: o.overlays, caption: o.caption };
}

// ───────────── widok „histogram” (piaskownica) ─────────────

/** Rozrzut nachylenia z wielu zbiorów: dwa histogramy obok siebie (kwantyl `orange`, mediana `blueSoft`), kreski prawdy `ink` przerywane. */
export function slopeHistogramScene(first: readonly number[], second: readonly number[], truth: readonly [number, number], names: readonly [string, string], caption: string, overlays?: OverlaySpec[]): SceneSpec {
  const L = L_STEPS, all = [...first, ...second, ...truth], lo = Math.floor(Math.min(...all) * 5) / 5, hi = Math.max(lo + 1, Math.ceil(Math.max(...all) * 5) / 5);
  const bins = Math.round((hi - lo) * 10), bw = (L.right - L.left) / bins, xOf = (v: number): number => L.left + ((v - lo) / (hi - lo)) * (L.right - L.left);
  const count = (xs: readonly number[]): number[] => {
    const c = new Array<number>(bins).fill(0);
    for (const v of xs) c[Math.min(bins - 1, Math.max(0, Math.floor((v - lo) * 10)))]++;
    return c;
  };
  const c1 = count(first), c2 = count(second), top = Math.max(...c1, ...c2, 1), h = (c: number): number => Math.max(0.001, (c / top) * (L.top - L.bot));
  const bars = (c: number[], key: string, shift: number, color: Color, tag: string): ActorSpec => ({ kind: 'blocks', id: key, shape: 'box', items: c.map((v, b) => ({
    key: `${key}${b}`, pos: [L.left + (b + 0.5 + shift) * bw, L.bot + h(v) / 2, 0] as Vec3, size: [bw * 0.45, h(v), 0.1] as Vec3, color, tags: [tag], info: `${fmtInt(v)} zbiorów`,
  })) });
  const ticks = axisTicks([lo, hi], 6, (v) => fmtFixed(v, 1));
  return {
    camera: L.cam, overlays, caption,
    actors: [
      { kind: 'axis', id: 'os-x', from: [L.left, L.bot, 0], to: [L.right, L.bot, 0], ticks, title: 'nachylenie [ms na 100 obiektów]' },
      bars(c1, 'kwantyl', -0.25, 'orange', 'kwantyl'),
      bars(c2, 'mediana', 0.25, 'blueSoft', 'mediana'),
      { kind: 'lines', id: 'prawda', series: truth.map((t, k) => ({ key: `t${k}`, points: [[xOf(t), L.bot, 0.2], [xOf(t), L.top, 0.2]] as Vec3[], color: 'ink' as const, width: 2, dashed: true, tags: ['prawda'] })) },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'k', pos: [L.left + 0.2, L.top - 0.2, 0.3], text: names[0], style: 'normal', color: 'orange', anchor: 'left', tags: ['kwantyl'] },
        { key: 'm', pos: [L.left + 0.2, L.top - 0.65, 0.3], text: names[1], style: 'normal', color: 'blueSoft', anchor: 'left', tags: ['mediana'] },
        { key: 'p', pos: [L.right, L.bot + 0.35, 0.3], text: 'kreski: prawda, tylko w symulacji', style: 'muted', anchor: 'right', tags: ['prawda'] },
      ] },
    ],
  };
}

// ───────────── tabele ─────────────

export interface Row { name: string; cells: string[]; tag?: string; strong?: boolean }
export function table(id: string, title: string | undefined, columns: string[], rows: readonly Row[], placement: 'corner' | 'corner-left' = 'corner-left'): OverlaySpec {
  return { kind: 'table', id, title, columns, placement, rows: rows.map((r) => ({ header: r.name, cells: r.cells.map((text) => ({ text, tag: r.tag, strong: r.strong })) })) };
}
