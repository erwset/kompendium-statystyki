// Lekcja 10.2 — budowa scen (pas szeregu, korelogram, histogram średnich dób, trzy korelogramy).
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, Vec3 } from '../../engine/types';
import { MIN_PER_HOUR } from './model';

export interface Box { x0: number; x1: number; y0: number; y1: number }
export const CAM_STEPS: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 16.2, viewWidth: 24 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 18, viewWidth: 24 };
/** Układ kroków: pas szeregu u góry, korelogram w lewym dole, histogram w prawym dole. */
export const TOP: Box = { x0: -8.5, x1: 11, y0: 2, y1: 8.5 };
export const CORR: Box = { x0: -8.5, x1: 1.5, y0: -8.5, y1: -2 };
export const HIST: Box = { x0: 4, x1: 11, y0: -8.5, y1: -1.2 };

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const fmtMs1 = (v: number): string => fmtFixed(v, 1);
export const fmtHalf = (v: number): string => fmtFixed(v, 3);
export const fmtR = (v: number): string => fmtFixed(v, 2);

// ───────────── pas szeregu ─────────────
export interface SeriesOpts {
  /** Długość osi w minutach. */
  span: number;
  /** Ile minut przypada na jeden punkt (1 — minuty, 10 — bloki, 30 — co 30. minuta). */
  stepMin: number;
  domain: [number, number];
  mode: 'line' | 'blocks' | 'dots';
  grow?: number;
  mean?: number | null;
  naive?: number | null;
  honest?: number | null;
  shift?: number | null;
  /** Pełny szereg minut w tle (przy blokach i kropkach). */
  faint?: readonly number[] | null;
}
export function seriesActors(p: string, xs: readonly number[], b: Box, o: SeriesOpts): ActorSpec[] {
  const [lo, hi] = o.domain;
  const X = (minute: number): number => b.x0 + (minute / o.span) * (b.x1 - b.x0);
  const Y = (v: number): number => b.y0 + clamp01((v - lo) / (hi - lo)) * (b.y1 - b.y0);
  const centre = o.mean ?? (lo + hi) / 2, g = o.grow ?? 1;
  const hours = o.span / MIN_PER_HOUR;
  const hourTicks = niceTicks(0, hours, 8).filter((h) => h <= hours + 1e-9);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${p}os-y`, from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: axisTicks(o.domain, 3, fmtMs1), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
    { kind: 'axis', id: `${p}os-x`, from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: hourTicks.map((h) => ({ t: (h * MIN_PER_HOUR) / o.span, label: fmtNum(h, 1) })), tickDir: [0, -1, 0], title: 'godzina doby' },
  ];
  const lineOf = (vals: readonly number[], step: number, offset: number): Vec3[] => {
    const every = Math.max(1, Math.ceil(vals.length / 1440));
    const pts: Vec3[] = [];
    for (let i = 0; i < vals.length; i += every) pts.push([X(i * step + offset), Y(centre + (vals[i] - centre) * g), 0.05]);
    return pts;
  };
  if (o.faint && o.faint.length > 1) actors.push({ kind: 'lines', id: `${p}tlo`, series: [{ key: 'tlo', points: lineOf(o.faint, 1, 0), color: 'blueSoft', width: 1, opacity: 0.6 }] });
  if (o.mode === 'line' && xs.length > 1) actors.push({ kind: 'lines', id: `${p}szereg`, series: [{ key: 'szereg', points: lineOf(xs, o.stepMin, 0), color: 'blue', width: 1.5, tags: ['szereg'] }] });
  if (o.mode === 'blocks') {
    const w = (o.stepMin / o.span) * (b.x1 - b.x0) * 0.8;
    actors.push({ kind: 'blocks', id: `${p}bloki`, shape: 'box', items: xs.map((v, i): BlockItem => {
      const h = Math.max(0.001, Y(v) - b.y0);
      return { key: `b${i}`, pos: [X(i * o.stepMin + o.stepMin / 2), b.y0 + h / 2, 0], size: [w, h, 0.05], color: 'blue', tags: ['szereg'], info: `blok ${i + 1}: ${fmtFixed(v, 2)} ms` };
    }) });
  }
  if (o.mode === 'dots') actors.push({ kind: 'blocks', id: `${p}kropki`, shape: 'sphere', items: xs.map((v, i): BlockItem => ({ key: `k${i}`, pos: [X(i * o.stepMin), Y(v), 0.1], size: 0.2, color: 'blue', tags: ['szereg'], info: `minuta ${fmtInt(i * o.stepMin)}: ${fmtFixed(v, 2)} ms` })) });
  if (o.shift != null && o.shift > 0 && xs.length > o.shift + 1) {
    actors.push({ kind: 'lines', id: `${p}kopia`, series: [{ key: 'kopia', points: lineOf(xs.slice(0, xs.length - o.shift), o.stepMin, o.shift * o.stepMin), color: 'neutral', width: 1, opacity: 0.7, tags: ['kopia'] }] });
  }
  const band = (id: string, half: number, color: Color, opacity: number, tag: string): void => {
    if (o.mean == null) return;
    const h = Math.max(0.02, Y(o.mean + half) - Y(o.mean - half));
    actors.push({ kind: 'plane', id: `${p}${id}`, center: [(b.x0 + b.x1) / 2, Y(o.mean), -0.05], size: [b.x1 - b.x0, h], normal: 'z', color, opacity, tags: [tag] });
  };
  if (o.honest != null) band('pas-uczciwy', o.honest, 'blueSoft', 0.45, 'uczciwy');
  if (o.naive != null) band('pas-naiwny', o.naive, 'orangeSoft', 0.8, 'naiwny');
  if (o.mean != null) actors.push({ kind: 'lines', id: `${p}srednia`, series: [{ key: 'm', points: [[b.x0, Y(o.mean), 0.1], [b.x1, Y(o.mean), 0.1]], color: 'ink', width: 1.5, dashed: true, tags: ['srednia'] }] });
  return actors;
}

// ───────────── korelogram ─────────────
export interface CorrOpts {
  maxLag: number;
  rDomain: [number, number];
  band: number;
  truth?: ((k: number) => number) | null;
  /** Słupki 1…accentUntil zakreślone (suma do pierwszej niedodatniej). */
  accentUntil?: number;
  /** Wyróżnione opóźnienie (suwak). */
  mark?: number | null;
  lagTicks: number[];
  lagTitle: string;
  yAxis?: boolean;
}
export function correlogramActors(p: string, r: readonly number[], b: Box, o: CorrOpts): ActorSpec[] {
  const [lo, hi] = o.rDomain, K = o.maxLag, w = b.x1 - b.x0;
  const X = (k: number): number => b.x0 + (k / K) * w;
  const Y = (v: number): number => b.y0 + clamp01((v - lo) / (hi - lo)) * (b.y1 - b.y0);
  const y0 = Y(0);
  const actors: ActorSpec[] = [
    { kind: 'plane', id: `${p}szum`, center: [b.x0 + w / 2, y0, -0.05], size: [w, Math.max(0.02, Y(o.band) - Y(-o.band))], normal: 'z', color: 'neutral', opacity: 0.3, tags: ['szum'] },
    { kind: 'lines', id: `${p}zero`, series: [{ key: 'zero', points: [[b.x0, y0, 0], [b.x1, y0, 0]], color: 'ink', width: 1 }] },
    { kind: 'axis', id: `${p}os-lag`, from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: o.lagTicks.map((k) => ({ t: k / K, label: fmtInt(k) })), tickDir: [0, -1, 0], title: o.lagTitle },
    { kind: 'blocks', id: `${p}slupki`, shape: 'box', items: Array.from({ length: Math.min(K, r.length - 1) }, (_, i): BlockItem => {
      const k = i + 1, v = r[k], h = Math.max(0.001, Math.abs(Y(v) - y0));
      const color: Color = o.mark === k ? 'highlight' : o.accentUntil && k <= o.accentUntil ? 'accent' : 'blue';
      return { key: `r${k}`, pos: [X(k), (Y(v) + y0) / 2, 0.02], size: [Math.max(0.04, (w / K) * 0.55), h, 0.04], color, tags: [o.accentUntil && k <= o.accentUntil ? 'suma' : 'korelogram'], info: `opóźnienie ${fmtInt(k)}: ${fmtR(v)}` };
    }) },
  ];
  if (o.yAxis) actors.push({ kind: 'axis', id: `${p}os-r`, from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: axisTicks(o.rDomain, 3, (v) => fmtFixed(v, 1)), tickDir: [-1, 0, 0], title: 'autokorelacja' });
  if (o.truth) {
    const pts: Vec3[] = Array.from({ length: K }, (_, i) => [X(i + 1), Y(o.truth!(i + 1)), 0.1]);
    actors.push({ kind: 'lines', id: `${p}prawda`, series: [{ key: 'prawda', points: pts, color: 'muted', width: 1.5, dashed: true, tags: ['prawda'] }] });
  }
  return actors;
}

// ───────────── histogram średnich dób ─────────────
export interface HistOpts { domain: [number, number]; bins: number; truth: number; naive: number; honest: number; scaleMax: number; labels?: boolean }
export function binIndex(v: number, domain: [number, number], bins: number): number {
  return Math.min(bins - 1, Math.max(0, Math.floor(((v - domain[0]) / (domain[1] - domain[0])) * bins)));
}
export function histCounts(means: readonly number[], domain: [number, number], bins: number): number[] {
  const c = new Array<number>(bins).fill(0);
  for (const m of means) c[binIndex(m, domain, bins)]++;
  return c;
}
export function histogramActors(p: string, means: readonly number[], b: Box, o: HistOpts): ActorSpec[] {
  const [lo, hi] = o.domain, w = b.x1 - b.x0, bw = w / o.bins;
  const X = (v: number): number => b.x0 + clamp01((v - lo) / (hi - lo)) * w;
  const counts = histCounts(means, o.domain, o.bins), room = b.y1 - b.y0 - 1.6;
  const yN = b.y1 - 0.2, yH = b.y1 - 0.9;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${p}os-h`, from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: axisTicks(o.domain, 2, fmtMs1), tickDir: [0, -1, 0], title: 'średnia doby (ms)' },
    { kind: 'blocks', id: `${p}hist`, shape: 'box', items: counts.map((c, i): BlockItem => {
      const h = Math.max(0.001, (c / Math.max(1, o.scaleMax)) * room);
      return { key: `h${i}`, pos: [b.x0 + (i + 0.5) * bw, b.y0 + h / 2, 0], size: [bw * 0.9, h, 0.05], color: 'blue', tags: ['doby'], info: `${fmtFixed(lo + (i * (hi - lo)) / o.bins, 2)}–${fmtFixed(lo + ((i + 1) * (hi - lo)) / o.bins, 2)} ms: ${fmtInt(c)}` };
    }) },
    { kind: 'lines', id: `${p}klamry`, series: [
      { key: 'prawda', points: [[X(o.truth), b.y0, 0.1], [X(o.truth), yN, 0.1]], color: 'accent', width: 2, tags: ['prawda'] },
      { key: 'naiwny', points: [[X(o.truth - o.naive), yN, 0.12], [X(o.truth + o.naive), yN, 0.12]], color: 'orange', width: 5, tags: ['naiwny'] },
      { key: 'uczciwy', points: [[X(o.truth - o.honest), yH, 0.12], [X(o.truth + o.honest), yH, 0.12]], color: 'blue', width: 5, tags: ['uczciwy'] },
    ] },
  ];
  if (o.labels !== false) {
    const items: LabelItem[] = [
      { key: 'n', pos: [X(o.truth - o.naive) - 0.1, yN, 0.2], text: `naiwny ±${fmtHalf(o.naive)}`, color: 'orange', anchor: 'right', tags: ['naiwny'] },
      { key: 'u', pos: [X(o.truth - o.honest) - 0.1, yH, 0.2], text: `uczciwy ±${fmtHalf(o.honest)}`, color: 'blue', anchor: 'right', tags: ['uczciwy'] },
      { key: 'p', pos: [X(o.truth), b.y1 + 0.5, 0.2], text: `prawda ${fmtMs1(o.truth)}`, color: 'accent', tags: ['prawda'] },
    ];
    actors.push({ kind: 'labels', id: `${p}hist-podpisy`, items });
  }
  return actors;
}

// ───────────── miniatura szeregu (krok 6) ─────────────
export function miniSeries(p: string, xs: readonly number[], b: Box, color: Color = 'blue'): ActorSpec {
  const lo = Math.min(...xs), hi = Math.max(...xs), span = hi - lo || 1;
  const every = Math.max(1, Math.ceil(xs.length / 720));
  const pts: Vec3[] = [];
  for (let i = 0; i < xs.length; i += every) pts.push([b.x0 + (i / (xs.length - 1)) * (b.x1 - b.x0), b.y0 + ((xs[i] - lo) / span) * (b.y1 - b.y0), 0]);
  return { kind: 'lines', id: `${p}mini`, series: [{ key: 'mini', points: pts, color, width: 1 }] };
}
