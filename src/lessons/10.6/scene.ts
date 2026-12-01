// Lekcja 10.6 — sceny: tydzień obserwacji z pasem normy, alarmy, miniatura okresu bazowego, panel CUSUM.
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { DAY_NAMES, H_DAY, H_WEEK, STEP_HOUR, hourName, type Limits } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.8, viewWidth: 16 };
/** Pułapki i zadania: obszar niższy. */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 11, viewWidth: 16 };

export interface Box { x0: number; x1: number; y0: number; y1: number }
export interface Layout { main: Box; mini: Box; cus: Box }
export const LAYOUT: Layout = {
  main: { x0: -6.0, x1: 7.4, y0: -1.4, y1: 3.0 },
  mini: { x0: -6.0, x1: 0.4, y0: 4.4, y1: 6.3 },
  cus: { x0: -6.0, x1: 7.4, y0: -6.8, y1: -3.9 },
};
export const LAYOUT_FLAT: Layout = {
  main: { x0: -6.0, x1: 7.4, y0: -1.0, y1: 3.6 },
  mini: { x0: -6.0, x1: 0.4, y0: 4.1, y1: 5.0 },
  cus: { x0: -6.0, x1: 7.4, y0: -4.9, y1: -2.9 },
};
export const Y_DOMAIN: [number, number] = [17.5, 23.5];
const Z = 0.1;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const map = (v: number, d0: number, d1: number, a: number, b: number): number => a + ((clamp(v, d0, d1) - d0) / (d1 - d0)) * (b - a);
export const fmtMs = (v: number): string => fmtFixed(v, 2);

export interface Band { lim: Limits; k: number }
export interface Cusum { upper: readonly number[]; lower: readonly number[]; alarms: readonly number[]; h: number; progress?: number }
export interface ChartOpts {
  obs: readonly number[];
  band?: Band | null;
  /** Granice z drugiej metody (cienkie przerywane linie), np. z odchylenia przy incydencie. */
  ghost?: Band | null;
  alarms?: readonly number[];
  stepLine?: string | null;
  mini?: { values: readonly number[]; marks: readonly number[]; text: string; opacity?: number } | null;
  cusum?: Cusum | null;
  table?: OverlaySpec | null;
  caption: string;
  flat?: boolean;
}

function hourTicks(): Array<{ t: number; label?: string }> {
  return Array.from({ length: H_WEEK / 6 + 1 }, (_, i) => {
    const h = i * 6;
    return h % H_DAY === 12 ? { t: h / H_WEEK, label: DAY_NAMES[Math.floor(h / H_DAY)] } : { t: h / H_WEEK };
  });
}

/** Cała scena: oś godzin, dane, pas normy, alarmy, opcjonalnie miniatura i panel CUSUM. */
export function chartScene(o: ChartOpts): SceneSpec {
  const L = o.flat ? LAYOUT_FLAT : LAYOUT, b = L.main;
  const mx = (t: number): number => map(t, 0, H_WEEK - 1, b.x0 + 0.1, b.x1 - 0.1);
  const my = (v: number): number => map(v, Y_DOMAIN[0], Y_DOMAIN[1], b.y0, b.y1);
  const dx = (b.x1 - b.x0 - 0.2) / (H_WEEK - 1);
  const yTicks = [18, 19, 20, 21, 22, 23].map((v) => ({ t: (v - Y_DOMAIN[0]) / (Y_DOMAIN[1] - Y_DOMAIN[0]), label: fmtInt(v) }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-godzina', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: hourTicks(), title: 'godzina tygodnia obserwacji' },
    { kind: 'axis', id: 'os-ms', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: yTicks, tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
  ];
  if (o.band) {
    const { lim, k } = o.band;
    const items: BlockItem[] = Array.from({ length: H_WEEK }, (_, t) => {
      const c = lim.center[t % H_DAY], s = lim.spread[t % H_DAY], lo = my(c - k * s), hi = my(c + k * s);
      return { key: `p${t}`, pos: [mx(t), (lo + hi) / 2, 0], size: [dx * 1.02, Math.max(0.001, hi - lo), 0.01], color: 'blueSoft', opacity: 0.55, tags: ['pas'] };
    });
    actors.push({ kind: 'blocks', id: 'pas', shape: 'box', items },
      { kind: 'lines', id: 'srodek', series: [{ key: 's', points: Array.from({ length: H_WEEK }, (_, t) => [mx(t), my(lim.center[t % H_DAY]), Z * 0.5] as Vec3), color: 'accent', width: 1.5, tags: ['srodek'] }] });
  }
  if (o.ghost) {
    const { lim, k } = o.ghost;
    const edge = (sign: number): Vec3[] => Array.from({ length: H_WEEK }, (_, t) => [mx(t), my(lim.center[t % H_DAY] + sign * k * lim.spread[t % H_DAY]), Z * 0.6] as Vec3);
    actors.push({ kind: 'lines', id: 'granice-odchylenie', series: [
      { key: 'g', points: edge(1), color: 'muted', width: 1.2, dashed: true, tags: ['granice-odchylenie'] },
      { key: 'd', points: edge(-1), color: 'muted', width: 1.2, dashed: true, tags: ['granice-odchylenie'] },
    ] });
  }
  if (o.obs.length) {
    actors.push(
      { kind: 'lines', id: 'dane', series: [{ key: 'd', points: o.obs.map((v, t) => [mx(t), my(v), Z] as Vec3), color: 'blue', width: 1.2, opacity: 0.7, tags: ['dane'] }] },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: o.obs.map((v, t) => ({ key: `k${t}`, pos: [mx(t), my(v), Z], size: [0.07, 0.07, 0.07], color: 'blue', tags: ['dane'], info: `${hourName(t)}: ${fmtMs(v)} ms` })) },
    );
  }
  const alarms = o.alarms ?? [];
  if (alarms.length) {
    actors.push(
      { kind: 'blocks', id: 'alarmy', shape: 'sphere', items: alarms.map((t) => ({ key: `a${t}`, pos: [mx(t), my(o.obs[t]), Z + 0.05], size: [0.18, 0.18, 0.18], color: 'orange', tags: ['alarm'], info: `alarm: ${hourName(t)}` })) },
      { kind: 'lines', id: 'alarm-kreski', series: alarms.map((t) => ({ key: `a${t}`, points: [[mx(t), b.y0, Z], [mx(t), my(o.obs[t]), Z]] as Vec3[], color: 'orange' as Color, width: 1.2, tags: ['alarm'] })) },
    );
    // podpisy w dwóch rzędach u góry wykresu, bez nachodzenia (co najmniej 20 godzin odstępu w rzędzie)
    const last = [-Infinity, -Infinity], items: LabelItem[] = [];
    for (const t of alarms) {
      const row = t - last[0] >= 20 ? 0 : t - last[1] >= 20 ? 1 : -1;
      if (row < 0) continue;
      last[row] = t;
      items.push({ key: `a${t}`, pos: [mx(t), b.y1 - 0.25 - row * 0.45, Z], text: hourName(t), style: 'muted', color: 'orange', tags: ['alarm'] });
    }
    actors.push({ kind: 'labels', id: 'alarm-podpisy', items });
  }
  if (o.stepLine) {
    actors.push(
      { kind: 'lines', id: 'zmiana', series: [{ key: 'z', points: [[mx(STEP_HOUR), b.y0, Z], [mx(STEP_HOUR), b.y1, Z]], color: 'ink', width: 1.5, dashed: true, tags: ['zmiana'] }] },
      { kind: 'labels', id: 'zmiana-podpis', items: [{ key: 'z', pos: [mx(STEP_HOUR), b.y0 + 0.3, Z], text: o.stepLine, style: 'muted', anchor: 'left', tags: ['zmiana'] }] },
    );
  }
  if (o.mini) actors.push(...miniActors(o.mini, L.mini));
  if (o.cusum) actors.push(...cusumActors(o.cusum, L.cus, mx));
  const out: SceneSpec = { camera: o.flat ? CAM_FLAT : CAM, actors, caption: o.caption };
  if (o.table) out.overlays = [o.table];
  return out;
}

function miniActors(m: NonNullable<ChartOpts['mini']>, b: Box): ActorSpec[] {
  const n = m.values.length, op = m.opacity ?? 1;
  const mx = (t: number): number => map(t, 0, n - 1, b.x0, b.x1), my = (v: number): number => map(v, Y_DOMAIN[0], Y_DOMAIN[1], b.y0, b.y1);
  const out: ActorSpec[] = [
    { kind: 'plane', id: 'mini-tlo', center: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, -0.05], size: [b.x1 - b.x0 + 0.2, b.y1 - b.y0 + 0.2], normal: 'z', color: 'floor', opacity: 0.5 * op, outline: true, tags: ['mini'] },
    { kind: 'lines', id: 'mini', series: [{ key: 'm', points: m.values.map((v, t) => [mx(t), my(v), 0] as Vec3), color: 'blue', width: 1, opacity: 0.8 * op, tags: ['mini'] }] },
    { kind: 'labels', id: 'mini-podpis', items: [{ key: 'm', pos: [b.x0, b.y1 + 0.35, Z], text: m.text, style: 'muted', anchor: 'left', opacity: op, tags: ['mini'] }] },
  ];
  if (m.marks.length) out.push({ kind: 'blocks', id: 'mini-incydent', shape: 'sphere', items: m.marks.map((t) => ({ key: `i${t}`, pos: [mx(t), my(m.values[t]), Z], size: [0.12, 0.12, 0.12], color: 'orange', opacity: op, tags: ['incydent'] })) });
  return out;
}

function cusumActors(c: Cusum, b: Box, mx: (t: number) => number): ActorSpec[] {
  const yMax = Math.max(8, Math.ceil(c.h * 1.6));
  const my = (v: number): number => map(v, 0, yMax, b.y0, b.y1);
  const last = Math.round((c.upper.length - 1) * (c.progress ?? 1));
  const path = (ys: readonly number[], dz: number): Vec3[] => ys.map((_v, t) => { const i = Math.min(t, last); return [mx(i), my(ys[i]), Z + dz]; });
  const series: LineSeries[] = [
    { key: 'h', points: [[b.x0, my(c.h), Z], [b.x1, my(c.h), Z]], color: 'muted', width: 1.5, dashed: true, tags: ['h'] },
    { key: 'gorna', points: path(c.upper, 0.02), color: 'orange', width: 2.5, tags: ['gorna'] },
    { key: 'dolna', points: path(c.lower, 0.01), color: 'blue', width: 2, tags: ['dolna'] },
  ];
  const shown = c.alarms.filter((t) => t <= last);
  const out: ActorSpec[] = [
    { kind: 'axis', id: 'cus-os-x', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: hourTicks().map((t) => ({ t: t.t })) },
    { kind: 'axis', id: 'cus-os-y', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: [0, c.h].map((v) => ({ t: v / yMax, label: fmtNum(v, 2) })), tickDir: [-1, 0, 0], title: 'suma CUSUM' },
    { kind: 'lines', id: 'cus', series },
    { kind: 'labels', id: 'cus-podpisy', items: [
      { key: 'h', pos: [b.x1, my(c.h) + 0.2, Z], text: `próg ${fmtNum(c.h, 2)}`, style: 'muted', anchor: 'right' },
      { key: 'g', pos: [b.x0 + 0.15, b.y1 - 0.05, Z], text: 'suma górna', color: 'orange', anchor: 'left', keepLit: true },
      { key: 'd', pos: [b.x0 + 2.4, b.y1 - 0.05, Z], text: 'suma dolna', color: 'blue', anchor: 'left', keepLit: true },
    ] },
  ];
  out.push({ kind: 'blocks', id: 'cus-alarmy', shape: 'sphere', items: (shown.length ? shown : [0]).map((t) => ({
    key: shown.length ? `c${t}` : 'brak', pos: [mx(t), my(Math.min(yMax, Math.max(c.upper[t], c.lower[t]))), Z + 0.05], size: [0.2, 0.2, 0.2], color: 'orange', opacity: shown.length ? 1 : 0, tags: ['alarm'],
  })) });
  return out;
}

/** Pułapka 3: dwa słupki — alarmy prawdziwe i fałszywe na tydzień (wartości oczekiwane). */
export function shareScene(trueA: number, falseA: number, table: OverlaySpec, caption: string): SceneSpec {
  const yMax = 8, y0 = -3.6, H = 6.4, yOf = (v: number): number => y0 + (Math.min(v, yMax) / yMax) * H;
  const bars: Array<[string, number, Color, number, string]> = [['prawdziwe', trueA, 'orange', -3.2, 'prawdziwe'], ['falszywe', falseA, 'orangeSoft', -0.4, 'fałszywe']];
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'axis', id: 'os-alarmy', from: [-5, y0, 0], to: [-5, y0 + H, 0], ticks: [0, 2, 4, 6, 8].map((v) => ({ t: v / yMax, label: fmtInt(v) })), tickDir: [-1, 0, 0], title: 'alarmy na tydzień' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars.map(([key, v, color, x]) => {
        const h = Math.max(0.001, yOf(v) - y0);
        return { key, pos: [x, y0 + h / 2, 0], size: [1.8, h, 0.2], color, tags: [key], info: `${key}: ${fmtFixed(v, 3)}` };
      }) },
      { kind: 'labels', id: 'slupki-podpisy', items: bars.flatMap(([key, v, , x, text]) => [
        { key: `n${key}`, pos: [x, y0 - 0.45, Z], text, style: 'normal' as const },
        { key: `v${key}`, pos: [x, yOf(v) + 0.35, Z], text: fmtFixed(v, 3), style: 'value' as const },
      ]) },
    ],
    overlays: [table],
    caption,
  };
}

/** Licznik w rogu: próg, oczekiwanie ze wzoru, alarmy z danych. */
export function counter(rows: Array<[string, string, boolean?]>, title = 'Licznik alarmów'): OverlaySpec {
  return { kind: 'table', id: 'licznik', placement: 'corner', title, columns: ['', 'wartość'], rows: rows.map(([h, v, strong]) => ({ header: h, cells: [{ text: v, strong: strong ?? false }] })) };
}
