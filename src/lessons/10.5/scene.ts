/**
 * Scena 10.5: szereg dzienny (historia niebieska, po wdrożeniu pomarańczowa), weekendy jako szare pasy,
 * prognoza `accent`, pas `blueSoft`; w kroku 6 drugi wykres pod spodem (szereg bez rytmu, trzy pasy).
 */
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, OverlaySpec, Vec3 } from '../../engine/types';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 15 };
/** Pułapki i zadania (niższy kadr): sam wykres, bez miejsca na tabelę. */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, -1.15, 20], target: [0, -1.15, 0], viewHeight: 8.1, viewWidth: 15.2 };
export const REGION_SMALL: [number, number] = [-4.2, 2.4];
const X_LEFT = -5.1, X_RIGHT = 6.7;
/** Pionowy zakres głównego wykresu (jednostki sceny): pełny i ściśnięty (krok 6). */
export const REGION_FULL: [number, number] = [-5.2, 2.4];
export const REGION_TOP: [number, number] = [0.1, 2.4];
const LOWER: [number, number] = [-5.4, -2.0];
export const Y_RANGE: [number, number] = [16.5, 23];
export const WEEKDAY_SHORT = ['pn', 'wt', 'śr', 'czw', 'pt', 'sb', 'nd'] as const;
export const WEEKDAY_ACC = ['poniedziałek', 'wtorek', 'środę', 'czwartek', 'piątek', 'sobotę', 'niedzielę'] as const;

export const fmtMs = (v: number): string => `${fmtFixed(v, 1)} ms`;
export const fmt2 = (v: number): string => fmtFixed(v, 2);
export const fmt3 = (v: number): string => fmtFixed(v, 3);
export const fmtDiff = (v: number): string => fmtSigned(v, 2);

export interface Band {
  mean: ArrayLike<number>;
  lower?: ArrayLike<number>;
  upper?: ArrayLike<number>;
}
export interface ChartOpts {
  history: readonly number[];
  horizon: number;
  forecast?: Band | null;
  /** Linia średniej przez całą historię (krok 2). */
  histMean?: number | null;
  /** Ile dni historii widać (animacja kroku 1; domyślnie wszystkie, 0 = żadnego). */
  historyShown?: number;
  post?: readonly number[] | null;
  /** Ile kropek „po” widać (animacja; ułamek = rosnąca kropka). */
  postShown?: number;
  outside?: readonly boolean[] | null;
  /** Które dni „po” rysować (domyślnie wszystkie). */
  postMask?: readonly boolean[] | null;
  yRange: [number, number];
  region: [number, number];
  legend?: { forecast: string; band?: string } | null;
  xTitle?: boolean;
  deployLabel?: string;
}

const tickDigits = (ticks: number[]): number => (ticks.length > 1 && Math.abs(ticks[1] - ticks[0]) < 1 - 1e-9 ? 1 : 0);

/** Przeliczenie (dzień, ms) → współrzędne sceny dla wykresu o danej długości i zakresie. */
export function chartMap(n: number, horizon: number, yRange: [number, number], region: [number, number]): { dx: number; xOf: (d: number) => number; yOf: (v: number) => number } {
  const total = n + horizon, dx = (X_RIGHT - X_LEFT) / (total - 1);
  const [y0, y1] = region, [v0, v1] = yRange;
  return { dx, xOf: (d) => X_LEFT + d * dx, yOf: (v) => y0 + ((Math.min(v1, Math.max(v0, v)) - v0) / (v1 - v0)) * (y1 - y0) };
}

export function chartActors(o: ChartOpts): ActorSpec[] {
  const n = o.history.length, total = n + o.horizon;
  const { dx, xOf, yOf } = chartMap(n, o.horizon, o.yRange, o.region);
  const [y0, y1] = o.region, [v0, v1] = o.yRange;
  const ticks = niceTicks(v0, v1, Math.max(2, Math.min(6, Math.floor((y1 - y0) / 0.75)))).filter((t) => t >= v0 - 1e-9 && t <= v1 + 1e-9);
  const dig = tickDigits(ticks);
  const axFrom = xOf(0) - 0.35, axTo = xOf(total - 1) + 0.2;
  const weekStep = total > 70 ? 14 : 7;
  const weekTicks: number[] = [];
  for (let d = 0; d < total; d += weekStep) weekTicks.push(d);
  const weekends: Array<{ c: number }> = [];
  for (let d = 5; d < total; d += 7) weekends.push({ c: Math.min(d + 0.5, total - 1) });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [axFrom, y0, 0], to: [axTo, y0, 0], ticks: weekTicks.map((d) => ({ t: (xOf(d) - axFrom) / (axTo - axFrom), label: fmtInt(d) })), title: o.xTitle === false ? undefined : 'dzień (kreski: poniedziałki)' },
    { kind: 'axis', id: 'os-y', from: [axFrom, y0, 0], to: [axFrom, y1, 0], ticks: ticks.map((t) => ({ t: (t - v0) / (v1 - v0), label: fmtFixed(t, dig) })), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
    ...weekends.map((w, i): ActorSpec => ({ kind: 'plane', id: `weekend-${i}`, center: [xOf(w.c), (y0 + y1) / 2, -0.05], size: [2 * dx, y1 - y0], normal: 'z', color: 'neutral', opacity: 0.13, tags: ['weekend'] })),
    { kind: 'lines', id: 'build', series: [{ key: 'b', points: [[xOf(n - 0.5), y0, 0.05], [xOf(n - 0.5), y1, 0.05]], color: 'muted', width: 2, dashed: true }] },
  ];
  const hs = Math.min(n, o.historyShown ?? n);
  if (hs > 0) {
    const last = Math.max(0, Math.ceil(hs) - 1);
    const at = (t: number): Vec3 => {
      if (t <= last) return [xOf(t), yOf(o.history[t]), 0.1];
      return [xOf(last), yOf(o.history[last]), 0.1]; // jeszcze nienarysowane punkty czekają na ostatnim
    };
    const grow = (t: number): number => Math.max(0, Math.min(1, hs - t));
    actors.push(
      { kind: 'lines', id: 'historia-linia', series: [{ key: 'h', points: o.history.map((_, t) => at(t)), color: 'blue', width: 2, tags: ['historia'] }] },
      { kind: 'blocks', id: 'historia', shape: 'sphere', items: o.history.flatMap((v, t) => (grow(t) > 0 ? [{ key: `h${t}`, pos: [xOf(t), yOf(v), 0.12] as Vec3, size: 0.11 * grow(t), color: 'blue' as Color, tags: ['historia'], info: `dzień ${t}: ${fmtMs(v)}` }] : [])) },
    );
  }
  const xb = xOf(n - 0.5), nearLegend = xb < 2.6; // krótka historia: kreska wdrożenia w strefie legendy
  const labels: LabelItem[] = [{ key: 'build', pos: [nearLegend ? xb + 0.1 : xb - 0.1, nearLegend ? y1 - 1.05 : y1 - 0.15, 0.2], text: o.deployLabel ?? 'build 1.6', style: 'muted', anchor: nearLegend ? 'left' : 'right' }];
  if (o.histMean != null) {
    actors.push({ kind: 'lines', id: 'srednia-historii', series: [{ key: 'm', points: [[xOf(0), yOf(o.histMean), 0.08], [xOf(n - 1), yOf(o.histMean), 0.08]], color: 'accent', width: 2, dashed: true, tags: ['prognoza'] }] });
  }
  const f = o.forecast;
  if (f) {
    const fx = (i: number): number => xOf(n + i);
    if (f.lower && f.upper) {
      const lo = f.lower, up = f.upper;
      actors.push({ kind: 'blocks', id: 'pas', shape: 'box', items: Array.from({ length: o.horizon }, (_, i) => {
        const a = yOf(lo[i]), b = yOf(up[i]);
        return { key: `p${i}`, pos: [fx(i), (a + b) / 2, -0.02] as Vec3, size: [dx, Math.max(0.001, b - a), 0.01] as Vec3, color: 'blueSoft' as Color, opacity: 0.55, tags: ['pas'], info: `dzień ${n + i}: pas ${fmt2(lo[i])}–${fmt2(up[i])} ms` };
      }) });
    }
    actors.push({ kind: 'lines', id: 'prognoza', series: [{ key: 'f', points: Array.from({ length: o.horizon }, (_, i): Vec3 => [fx(i), yOf(f.mean[i]), 0.1]), color: 'accent', width: 3, tags: ['prognoza'] }] });
  }
  if (o.post) {
    const shown = o.postShown ?? o.post.length;
    const grow = (i: number): number => (o.postMask && !o.postMask[i] ? 0 : Math.max(0, Math.min(1, shown - i)));
    const post = o.post;
    actors.push({ kind: 'blocks', id: 'poza', shape: 'sphere', items: post.flatMap((v, i) => (o.outside?.[i] && grow(i) > 0 ? [{ key: `o${i}`, pos: [xOf(n + i), yOf(v), 0.14] as Vec3, size: 0.22 * grow(i), color: 'accent' as Color, tags: ['poza'] }] : [])) });
    actors.push({ kind: 'blocks', id: 'po', shape: 'sphere', items: post.flatMap((v, i) => (grow(i) > 0 ? [{ key: `a${i}`, pos: [xOf(n + i), yOf(v), 0.18] as Vec3, size: 0.13 * grow(i), color: 'orange' as Color, tags: ['po'], info: `dzień ${n + i}: ${fmtMs(v)}${o.outside?.[i] ? ' (poza pasem)' : ''}` }] : [])) });
  }
  if (o.legend) {
    const lx = xOf(0) + 0.1;
    labels.push({ key: 'leg-f', pos: [lx, y1 - 0.15, 0.2], text: `— ${o.legend.forecast}`, style: 'value', color: 'accent', anchor: 'left', tags: ['prognoza'] });
    if (o.legend.band) labels.push({ key: 'leg-b', pos: [lx, y1 - 0.65, 0.2], text: `▮ ${o.legend.band}`, style: 'value', color: 'blue', anchor: 'left', tags: ['pas'] });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return actors;
}

// ───────────────────────── krok 6: szereg bez rytmu i trzy kształty pasa ─────────────────────────

export interface LowerOpts {
  series: readonly number[];
  horizon: number;
  mean: Band;
  ar: Band;
  naive: Band;
  legend: [string, string, string];
  opacity?: number;
}
const LOWER_RANGE: [number, number] = [-3.6, 3.6];

export function lowerActors(o: LowerOpts): ActorSpec[] {
  const op = o.opacity ?? 1;
  const n = o.series.length, total = n + o.horizon;
  const dx = (X_RIGHT - X_LEFT) / (total - 1);
  const xOf = (d: number): number => X_LEFT + d * dx;
  const [y0, y1] = LOWER, [v0, v1] = LOWER_RANGE;
  const yOf = (v: number): number => y0 + ((Math.min(v1, Math.max(v0, v)) - v0) / (v1 - v0)) * (y1 - y0);
  const axFrom = xOf(0) - 0.35, axTo = xOf(total - 1) + 0.2;
  const band = (id: string, b: Band, color: Color, z: number, tag: string): ActorSpec => ({ kind: 'blocks', id, shape: 'box', items: Array.from({ length: o.horizon }, (_, i) => {
    const a = yOf(b.lower![i]), c = yOf(b.upper![i]);
    return { key: `${id}${i}`, pos: [xOf(n + i), (a + c) / 2, z] as Vec3, size: [dx, Math.max(0.001, c - a), 0.01] as Vec3, color, opacity: 0.5 * op, tags: [tag] };
  }) });
  const edge = (b: Band, key: string, which: 'lower' | 'upper'): { key: string; points: Vec3[]; color: Color; width: number; opacity: number; tags: string[] } =>
    ({ key, points: Array.from({ length: o.horizon }, (_, i): Vec3 => [xOf(n + i), yOf(b[which]![i]), 0.1]), color: 'blue', width: 3, opacity: op, tags: ['ar'] });
  const lx = xOf(0) + 0.1;
  return [
    { kind: 'axis', id: 'dol-os-x', from: [axFrom, y0, 0], to: [axTo, y0, 0], ticks: [0, 14, 28, 42].map((d) => ({ t: (xOf(d) - axFrom) / (axTo - axFrom), label: fmtInt(d) })), title: 'dzień', opacity: op },
    { kind: 'axis', id: 'dol-os-y', from: [axFrom, y0, 0], to: [axFrom, y1, 0], ticks: [-3, 0, 3].map((v) => ({ t: (v - v0) / (v1 - v0), label: fmtSigned(v, 0) })), tickDir: [-1, 0, 0], title: 'bez rytmu (ms)', opacity: op },
    band('dol-naiwna', o.naive, 'orangeSoft', -0.03, 'naiwna'),
    band('dol-srednia', o.mean, 'blueSoft', -0.02, 'srednia'),
    { kind: 'lines', id: 'dol-ar', series: [edge(o.ar, 'lo', 'lower'), edge(o.ar, 'up', 'upper')] },
    { kind: 'lines', id: 'dol-szereg', series: [{ key: 's', points: o.series.map((v, t): Vec3 => [xOf(t), yOf(v), 0.1]), color: 'blue', width: 2, opacity: op, tags: ['historia'] }] },
    { kind: 'labels', id: 'dol-legenda', items: [
      { key: 'l-s', pos: [lx, y1 - 0.05, 0.2], text: o.legend[0], style: 'value', color: 'blue', anchor: 'left', opacity: op, tags: ['srednia'] },
      { key: 'l-a', pos: [lx, y1 - 0.5, 0.2], text: o.legend[1], style: 'value', color: 'blue', anchor: 'left', opacity: op, tags: ['ar'] },
      { key: 'l-n', pos: [lx, y1 - 0.95, 0.2], text: o.legend[2], style: 'value', color: 'orange', anchor: 'left', opacity: op, tags: ['naiwna'] },
    ] },
  ];
}

// ───────────────────────── tabela metod ─────────────────────────

export interface TableRow {
  name: string;
  sigma: number;
  halfFirst: number;
  halfLast: number;
  outside: string;
  diff: string;
  strong?: boolean;
}
export function methodTable(rows: TableRow[], horizon: number, title: string): OverlaySpec {
  return {
    kind: 'table', id: 'metody', placement: 'corner', title,
    columns: ['σ', 'pas 1. dnia', `pas ${fmtInt(horizon)}. dnia`, 'poza pasem', 'średnia różnica'],
    rows: rows.map((r) => ({ header: r.name, cells: [
      { text: fmt3(r.sigma) }, { text: `±${fmt2(r.halfFirst)}` }, { text: `±${fmt2(r.halfLast)}` }, { text: r.outside, strong: r.strong }, { text: r.diff, strong: r.strong },
    ] })),
  };
}
