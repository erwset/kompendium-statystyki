// Lekcja 10.7 — sceny: górny wykres dni (kropki, średnie odcinków, odchylenia), dolina kosztu, szanse dat, drzewo podziałów.
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, TreeNode, Vec3 } from '../../engine/types';
import { CONF, type SegNode, type SegResult } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 18.5, viewWidth: 20 };
/** Pułapki i zadania: kadr niższy. */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.6, viewWidth: 20 };

interface Box { y0: number; y1: number }
export const X0 = -6.6, X1 = 9.4;
const Z = 0.1;
const LAYOUT = { top: { y0: 2.4, y1: 8.0 }, mid: { y0: -3.2, y1: 0.2 }, bot: { y0: -8.0, y1: -5.6 } };
/** Trzy panele w oknie zadania. */
export const FRAME_TASK = { camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20, viewWidth: 22 } as CameraSpec, layout: { top: { y0: 3.0, y1: 8.4 }, mid: { y0: -3.0, y1: -0.2 }, bot: { y0: -8.7, y1: -5.6 } } };
export const LAYOUT_FLAT = { top: { y0: 2.2, y1: 5.6 }, mid: { y0: -2.2, y1: 0.2 }, bot: { y0: -5.5, y1: -4.0 } };

export const fmtV = (v: number): string => fmtFixed(v, 2);
export const fmtDays = (lo: number, hi: number): string => (lo === hi ? `dzień ${fmtInt(lo)}` : `dni ${fmtInt(lo)}–${fmtInt(hi)}`);

export interface ChartOpts {
  xs: readonly number[];
  /** Liczba dni na osi (60). */
  axisDays: number;
  /** Ile pierwszych dni ma pełną widoczność; dni dalej mają przezroczystość `appear` (animacja dochodzenia). */
  shown?: number;
  appear?: number;
  /** Podział(y): pierwsze dni „po”. Jeden podział → przed = niebieski, po = pomarańczowy; więcej → na przemian. */
  changes?: readonly number[];
  deviations?: boolean;
  meanLabels?: boolean;
  /** Dolina kosztu: koszt dla każdego dnia podziału, bieżący dzień i ile punktów linii już narysowano. */
  valley?: { cost: ArrayLike<number>; lo: number; hi: number; tau: number; upto?: number } | null;
  /** Szanse dat i przedział 95%. */
  probs?: { p: ArrayLike<number>; lo?: number; hi?: number; title?: string } | null;
  /** Prawdziwe dni zmian z generatora (przerywana `muted`). */
  truth?: readonly number[];
  /** Zakres zaznaczony przez użytkownika (zadanie 1, po odpowiedzi). */
  guess?: [number, number] | null;
  tree?: OverlaySpec | null;
  yDomain?: [number, number];
  unit?: string;
  yTitle?: string;
  flat?: boolean;
  /** Własny kadr i układ paneli (zadanie 1 po odpowiedzi: trzy panele w niższym oknie). */
  frame?: { camera: CameraSpec; layout: { top: Box; mid: Box; bot: Box } };
  caption: string;
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const map = (v: number, d0: number, d1: number, a: number, b: number): number => a + ((clamp(v, d0, d1) - d0) / (d1 - d0)) * (b - a);

export function chartScene(o: ChartOpts): SceneSpec {
  const L = o.frame?.layout ?? (o.flat ? LAYOUT_FLAT : LAYOUT), top = L.top;
  const n = o.axisDays, dx = (X1 - X0 - 0.6) / (n - 1), tickStep = n <= 100 ? 10 : 25;
  const mx = (t: number): number => X0 + 0.3 + t * dx;
  const yd = o.yDomain ?? [17.5, 21.5], unit = o.unit ?? 'ms';
  const my = (v: number): number => map(v, yd[0], yd[1], top.y0, top.y1);
  const dayTicks = (labels: boolean): Array<{ t: number; label?: string }> =>
    Array.from({ length: Math.floor((n - 1) / tickStep) + 1 }, (_, i) => ({ t: (mx(i * tickStep) - X0) / (X1 - X0), label: labels ? fmtInt(i * tickStep) : undefined }));
  const shown = o.shown ?? o.xs.length, appear = o.appear ?? 0;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-dzien', from: [X0, top.y0, 0], to: [X1, top.y0, 0], ticks: dayTicks(true), title: 'dzień' },
    { kind: 'axis', id: 'os-wartosc', from: [X0, top.y0, 0], to: [X0, top.y1, 0], ticks: axisTicks(yd, 4, (v) => fmtFixed(v, 0)), tickDir: [-1, 0, 0], title: o.yTitle ?? 'czas klatki (ms)' },
  ];
  const items: BlockItem[] = [];
  o.xs.forEach((v, t) => {
    const op = t < shown ? 1 : appear;
    if (op > 0) items.push({ key: `d${t}`, pos: [mx(t), my(v), Z], size: [0.16, 0.16, 0.16], color: 'blue', opacity: op, tags: ['dane'], info: `dzień ${fmtInt(t)}: ${fmtFixed(v, 1)} ${unit}` });
  });
  actors.push({ kind: 'blocks', id: 'kropki', shape: 'sphere', items });

  const ch = o.changes ?? [];
  if (ch.length) {
    const visible = o.xs;
    const bounds = [0, ...ch, visible.length];
    const segColor = (i: number): Color => (ch.length === 1 ? (i === 0 ? 'blue' : 'orange') : i % 2 === 0 ? 'blue' : 'orange');
    const segTag = (i: number): string => (ch.length === 1 ? (i === 0 ? 'przed' : 'po') : `odcinek${i + 1}`);
    const means: number[] = [];
    const segs: LineSeries[] = [], devs: LineSeries[] = [], labels: LabelItem[] = [];
    for (let i = 0; i + 1 < bounds.length; i++) {
      const a = bounds[i], b = bounds[i + 1];
      let s = 0;
      for (let t = a; t < b; t++) s += visible[t];
      const m = s / (b - a);
      means.push(m);
      segs.push({ key: `s${i}`, points: [[mx(a) - dx / 2, my(m), Z], [mx(b - 1) + dx / 2, my(m), Z]], color: segColor(i), width: 3, tags: [segTag(i)] });
      if (o.deviations) for (let t = a; t < b; t++) devs.push({ key: `o${t}`, points: [[mx(t), my(m), Z * 0.5], [mx(t), my(visible[t]), Z * 0.5]], color: segColor(i), width: 1, opacity: 0.55, tags: [segTag(i), 'odchylenia'] });
      if (o.meanLabels) labels.push({ key: `m${i}`, pos: [clamp((mx(a) + mx(b - 1)) / 2, X0 + 1.4, X1 - 1.4), top.y1 - 0.25 - (i % 2) * 0.8, Z], text: `${fmtV(m)} ${unit}`, style: 'value', color: segColor(i), tags: [segTag(i)] });
    }
    actors.push({ kind: 'lines', id: 'srednie', series: segs });
    if (o.deviations) actors.push({ kind: 'lines', id: 'odchylenia', series: devs });
    actors.push({ kind: 'lines', id: 'podzial', series: ch.map((c, i) => ({ key: `p${i}`, points: [[mx(c) - dx / 2, top.y0, Z], [mx(c) - dx / 2, top.y1, Z]] as Vec3[], color: 'accent' as Color, width: 2, tags: ['podzial'] })) });
    if (ch.length === 1) labels.push({ key: 'p', pos: [mx(ch[0]) - dx / 2 + 0.1, top.y0 + 0.3, Z], text: `podział przed dniem ${fmtInt(ch[0])}`, style: 'muted', anchor: 'left', color: 'accent', tags: ['podzial'] });
    actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  }
  if (o.truth?.length) actors.push({ kind: 'lines', id: 'prawda', series: o.truth.map((c, i) => ({ key: `t${i}`, points: [[mx(c) - dx / 2, top.y0, Z * 0.3], [mx(c) - dx / 2, top.y1, Z * 0.3]] as Vec3[], color: 'muted' as Color, width: 1.5, dashed: true, tags: ['prawda'] })) });
  if (o.guess) {
    const lo = Math.min(...o.guess), hi = Math.max(...o.guess);
    actors.push({ kind: 'plane', id: 'zakres', center: [(mx(lo) + mx(hi)) / 2, (top.y0 + top.y1) / 2, -0.2], size: [mx(hi) - mx(lo) + dx, top.y1 - top.y0], normal: 'z', color: 'orangeSoft', opacity: 0.3, tags: ['zakres'] });
  }
  if (o.valley) actors.push(...valleyActors(o.valley, L.mid, mx));
  if (o.probs) actors.push(...probActors(o.probs, L.bot, mx, dx, n));
  const out: SceneSpec = { camera: o.frame?.camera ?? (o.flat ? CAM_FLAT : CAM), actors, caption: o.caption };
  if (o.tree) out.overlays = [o.tree];
  return out;
}

function valleyActors(v: NonNullable<ChartOpts['valley']>, b: Box, mx: (t: number) => number): ActorSpec[] {
  let lo = Infinity, hi = -Infinity;
  for (let t = v.lo; t <= v.hi; t++) { lo = Math.min(lo, v.cost[t]); hi = Math.max(hi, v.cost[t]); }
  const d: [number, number] = [Math.floor(lo), Math.ceil(hi + 0.01)];
  const my = (c: number): number => map(c, d[0], d[1], b.y0, b.y1);
  const upto = v.upto ?? v.hi;
  const pts: Vec3[] = [];
  for (let t = v.lo; t <= v.hi; t++) { const k = Math.min(t, upto); pts.push([mx(k), my(v.cost[k]), Z]); }
  const cur = clamp(v.tau, v.lo, upto);
  return [
    { kind: 'axis', id: 'os-koszt', from: [X0, b.y0, 0], to: [X0, b.y1, 0], ticks: axisTicks(d, 4, (c) => fmtFixed(c, 0)), tickDir: [-1, 0, 0], title: 'koszt podziału' },
    { kind: 'axis', id: 'os-koszt-dzien', from: [X0, b.y0, 0], to: [X1, b.y0, 0], ticks: [] },
    { kind: 'lines', id: 'dolina', series: [{ key: 'k', points: pts, color: 'ink', width: 2, tags: ['koszt'] }] },
    { kind: 'blocks', id: 'biezacy', shape: 'sphere', items: [{ key: 'b', pos: [mx(cur), my(v.cost[cur]), Z + 0.05], size: [0.26, 0.26, 0.26], color: 'accent', tags: ['koszt'], info: `podział przed dniem ${fmtInt(cur)}: koszt ${fmtV(v.cost[cur])}` }] },
    { kind: 'labels', id: 'koszt-podpis', items: [{ key: 'b', pos: [Math.max(mx(cur), X0 + 1.9), my(v.cost[cur]) - 0.45, Z], text: `koszt ${fmtV(v.cost[cur])}`, style: 'value', color: 'accent', tags: ['koszt'] }] },
  ];
}

function probActors(p: NonNullable<ChartOpts['probs']>, b: Box, mx: (t: number) => number, dx: number, n: number): ActorSpec[] {
  let pmax = 0;
  for (let t = 0; t < p.p.length; t++) pmax = Math.max(pmax, p.p[t]);
  const yMax = pmax <= 0.35 ? 0.35 : Math.ceil(pmax * 5) / 5;
  const h = (v: number): number => (Math.min(v, yMax) / yMax) * (b.y1 - b.y0);
  const bars: BlockItem[] = [];
  for (let t = 0; t < Math.min(n, p.p.length); t++) {
    if (!(p.p[t] > 0.0005)) continue;
    const hh = Math.max(0.001, h(p.p[t]));
    bars.push({ key: `b${t}`, pos: [mx(t), b.y0 + hh / 2, 0], size: [dx * 0.8, hh, 0.1], color: 'blueSoft', tags: ['szansa'], info: `dzień ${fmtInt(t)}: szansa ${fmtPct(p.p[t])}` });
  }
  const out: ActorSpec[] = [
    { kind: 'axis', id: 'os-szansa', from: [X0, b.y0, 0], to: [X0, b.y1, 0], ticks: axisTicks([0, yMax], 3, (v) => fmtPct(v)), tickDir: [-1, 0, 0], title: p.title ?? 'szansa daty' },
    { kind: 'axis', id: 'os-szansa-dzien', from: [X0, b.y0, 0], to: [X1, b.y0, 0], ticks: [] },
    { kind: 'blocks', id: 'szanse', shape: 'box', items: bars },
  ];
  if (p.lo === undefined || p.hi === undefined) return out;
  const yb = b.y1 + 0.35, x0 = mx(p.lo) - dx / 2, x1 = mx(p.hi) + dx / 2;
  return [
    ...out,
    { kind: 'lines', id: 'klamra', series: [
      { key: 'k', points: [[x0, yb, Z], [x1, yb, Z]], color: 'accent', width: 2.5, tags: ['przedzial'] },
      { key: 'l', points: [[x0, yb, Z], [x0, yb - 0.25, Z]], color: 'accent', width: 2.5, tags: ['przedzial'] },
      { key: 'p', points: [[x1, yb, Z], [x1, yb - 0.25, Z]], color: 'accent', width: 2.5, tags: ['przedzial'] },
    ] },
    { kind: 'labels', id: 'klamra-podpis', items: [{
      key: 'k', text: `przedział ${fmtPct(CONF)}: ${fmtDays(p.lo, p.hi)}`, style: 'value', color: 'accent', tags: ['przedzial'],
      ...(x1 < 3 ? { pos: [x1 + 0.2, yb, Z] as Vec3, anchor: 'left' as const } : x0 > -1.5 ? { pos: [x0 - 0.2, yb, Z] as Vec3, anchor: 'right' as const } : { pos: [(x0 + x1) / 2, yb + 0.4, Z] as Vec3 }),
    }] },
  ];
}

/** Ta sama scena przygaszona do przezroczystości `p` (przejście między różnymi danymi w animacji). */
export function fadeScene(spec: SceneSpec, p: number): SceneSpec {
  const actors = spec.actors.map((a): ActorSpec => {
    if (a.kind === 'blocks') return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * p })) };
    if (a.kind === 'lines') return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * p })) };
    if (a.kind === 'labels') return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * p })) };
    return a;
  });
  return { ...spec, actors };
}

/** Drzewo podziałów: węzeł „dni a–b”, przy nim podział i zysk; odrzucone — `muted`. */
export function treeOverlay(r: SegResult, title = 'Drzewo podziałów'): OverlaySpec {
  const node = (s: SegNode): TreeNode => {
    const label = fmtDays(s.a, s.b - 1);
    if (s.tau === null) return { label, value: 'za krótki do podziału', color: 'muted' };
    if (!s.accepted) return { label, value: `przed ${fmtInt(s.tau)}: zysk ${fmtV(s.gain)} ≤ kara`, color: 'muted' };
    return { label, value: `podział przed ${fmtInt(s.tau)}: zysk ${fmtV(s.gain)}`, color: 'accent', tag: 'podzial', children: s.children.map(node) };
  };
  return { kind: 'tree', id: 'drzewo', title: `${title} (kara ${fmtV(r.penalty)})`, placement: 'bottom', root: node(r.root) };
}
