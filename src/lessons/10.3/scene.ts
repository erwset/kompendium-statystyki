// Lekcja 10.3 — sceny: główny wykres pulpitu i panel (spokój / odpowiedź na skok / krzywa kompromisu).
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { JUMP_AT, LEVEL, N_MIN, TARGET_SD, W_MAX, Y_DOMAIN, calm, lagForCalm, response, type Kind } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 15 };
/** Kamera pokazów pułapek i scen zadań (obszar niższy i szerszy). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 18 };

export interface Box { x0: number; x1: number; y0: number; y1: number }
export const MAIN: Box = { x0: -5.2, x1: 7.0, y0: -5.4, y1: 0.4 };
export const PANEL: Box = { x0: 0.6, x1: 6.4, y0: 2.6, y1: 5.8 };
export const FLAT_MAIN: Box = { x0: -6.4, x1: 8.2, y0: -4, y1: 3.4 };
export const FLAT_PANEL: Box = { x0: -4.5, x1: 6.5, y0: -3.6, y1: 3.4 };
const Z = 0.1;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const map = (v: number, [d0, d1]: [number, number], a: number, b: number): number => a + ((clamp(v, d0, d1) - d0) / (d1 - d0)) * (b - a);
export const fmtCalm = (v: number): string => fmtFixed(v, 3);
export const fmtAlpha = (v: number): string => fmtFixed(v, 3);
export const fmtLag = (v: number): string => fmtFixed(v, 1);

// ───────────── główny wykres ─────────────
export interface MainOpts {
  raw: readonly number[];
  lines?: Array<{ key: string; ys: readonly number[]; color: Color }>;
  /** null — bez pionowej linii wdrożenia. */
  jumpAt?: number | null;
  levels?: [number, number] | null;
  threshold?: number | null;
  crossMinute?: number | null;
  /** 0…1 — ile minut pokazać (animacja wejścia). */
  grow?: number;
  box?: Box;
}
export function mainActors(o: MainOpts): ActorSpec[] {
  const b = o.box ?? MAIN, at = o.jumpAt === undefined ? JUMP_AT : o.jumpAt;
  const mx = (m: number): number => map(m, [0, N_MIN], b.x0, b.x1);
  const my = (v: number): number => map(v, Y_DOMAIN, b.y0, b.y1);
  const g = o.grow ?? 1, last = Math.max(0, Math.round((N_MIN - 1) * g));
  const pts = (ys: readonly number[]): Vec3[] => ys.map((_v, i) => { const k = Math.min(i, last); return [mx(k), my(ys[k]), Z] as Vec3; });
  const series: LineSeries[] = [{ key: 'surowe', points: pts(o.raw), color: 'ink', width: 1, opacity: 0.45, tags: ['surowe'] }];
  for (const l of o.lines ?? []) series.push({ key: l.key, points: pts(l.ys), color: l.color, width: 3.5, tags: ['gladka'] });
  const guides: LineSeries[] = at === null ? [] : [{ key: 'wdrozenie', points: [[mx(at), b.y0, Z], [mx(at), b.y1, Z]], color: 'muted', width: 1.5, dashed: true, tags: ['wdrozenie'] }];
  const cut = at ?? N_MIN;
  if (o.levels) o.levels.forEach((v, i) => guides.push({ key: `poziom${i}`, points: i === 0 ? [[b.x0, my(v), Z], [mx(cut), my(v), Z]] : [[mx(cut), my(v), Z], [b.x1, my(v), Z]], color: 'muted', width: 2, dashed: true, tags: ['prawda'] }));
  if (o.threshold != null) guides.push({ key: 'prog', points: [[b.x0, my(o.threshold), Z], [b.x1, my(o.threshold), Z]], color: 'highlight', width: 2, dashed: true, tags: ['prog'] });
  if (o.crossMinute != null) guides.push({ key: 'przekroczenie', points: [[mx(o.crossMinute), b.y0, Z], [mx(o.crossMinute), my(o.threshold ?? LEVEL), Z]], color: 'accent', width: 2, dashed: true, tags: ['przekroczenie'] });
  const dots: BlockItem[] = o.raw.map((v, i) => ({ key: `m${i}`, pos: [mx(i), my(v), Z], size: [0.07, 0.07, 0.07], color: 'ink', opacity: i <= last ? 0.7 : 0, tags: ['surowe'] }));
  const labels: LabelItem[] = at === null ? [] : [{ key: 'wdrozenie', pos: [mx(at) + 0.05, b.y1 - 0.25, Z], text: 'wdrożenie', style: 'muted', anchor: 'left', tags: ['wdrozenie'] }];
  if (o.threshold != null) labels.push({ key: 'prog', pos: [b.x1 - 0.1, my(o.threshold) + 0.22, Z], text: `próg ${fmtFixed(o.threshold, 2)} ms`, color: 'highlight', anchor: 'right', tags: ['prog'] });
  return [
    { kind: 'axis', id: 'os-minuta', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: axisTicks([0, N_MIN], 4, fmtInt), title: 'minuta' },
    { kind: 'axis', id: 'os-ms', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: axisTicks(Y_DOMAIN, 5, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'linie', series },
    { kind: 'lines', id: 'prowadnice', series: guides },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}
/** Czy któraś surowa minuta wychodzi poza oś (rysujemy ją wtedy na brzegu). */
export const clipped = (raw: readonly number[]): boolean => raw.some((v) => v < Y_DOMAIN[0] || v > Y_DOMAIN[1]);

export function legend(items: Array<{ text: string; color: Color }>, x = -7.3, y = 6.3): ActorSpec {
  return { kind: 'labels', id: 'legenda', items: items.map((it, i) => ({ key: `l${i}`, pos: [x, y - i * 0.6, Z], text: it.text, color: it.color, anchor: 'left', keepLit: true })) };
}

// ───────────── panel ─────────────
interface PanelParts { xTicks: ActorSpec; yTicks: ActorSpec; series: LineSeries[]; dots: BlockItem[]; labels: LabelItem[]; band?: ActorSpec }
function panelActors(p: PanelParts): ActorSpec[] {
  const out: ActorSpec[] = [p.xTicks, p.yTicks];
  if (p.band) out.push(p.band);
  out.push({ kind: 'lines', id: 'p-linie', series: p.series }, { kind: 'blocks', id: 'p-kropki', shape: 'sphere', items: p.dots }, { kind: 'labels', id: 'p-podpisy', items: p.labels });
  return out;
}
const px = (b: Box, d: [number, number]) => (v: number): number => map(v, d, b.x0, b.x1);
const py = (b: Box, d: [number, number]) => (v: number): number => map(v, d, b.y0, b.y1);
const dot = (key: string, pos: Vec3, color: Color, size = 0.16): BlockItem => ({ key, pos, size: [size, size, size], color, tags: [key] });

/** Spokój średniej kroczącej w zależności od okna, kropka przy bieżącym oknie. */
export function calmPanel(w: number, b: Box = PANEL): ActorSpec[] {
  const xd: [number, number] = [1, W_MAX], yd: [number, number] = [0, 1], X = px(b, xd), Y = py(b, yd);
  const curve: Vec3[] = Array.from({ length: W_MAX }, (_, i) => [X(i + 1), Y(calm('ma', i + 1)), Z]);
  return panelActors({
    xTicks: { kind: 'axis', id: 'p-osx', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: axisTicks(xd, 4, fmtInt), title: 'okno (minuty)' },
    yTicks: { kind: 'axis', id: 'p-osy', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: axisTicks(yd, 2, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'odchylenie linii (ms)' },
    series: [
      { key: 'krzywa', points: curve, color: 'blue', width: 3, tags: ['spokoj'] },
      { key: 'cel', points: [[b.x0, Y(TARGET_SD), Z], [b.x1, Y(TARGET_SD), Z]], color: 'muted', width: 1.5, dashed: true, tags: ['cel'] },
    ],
    dots: [dot('teraz', [X(w), Y(calm('ma', w)), Z + 0.05], 'accent', 0.22)],
    labels: [{ key: 'cel', pos: [b.x1, Y(TARGET_SD) + 0.05, Z], text: `wymaganie ${fmtNum(TARGET_SD)}`, style: 'muted', anchor: 'bottom' }],
  });
}

export const STEP_X: [number, number] = [0, 30];
const STEP_PTS = 61;
export interface StepCurve { kind: Kind; param: number; progress?: number; marks?: number[] }
/** Odpowiedź na skok: surowe schodki, krzywe metod (z postępem rysowania), kreski 50% i 90%. */
export function stepPanel(curves: StepCurve[], b: Box = PANEL, extra: { deadline?: number } = {}): ActorSpec[] {
  const yd: [number, number] = [0, 1], X = px(b, STEP_X), Y = py(b, yd);
  const series: LineSeries[] = [
    { key: 'surowe', points: [[X(0), Y(0), Z], [X(0), Y(1), Z], [X(STEP_X[1]), Y(1), Z]], color: 'ink', width: 1.5, tags: ['surowe'] },
    { key: 'p50', points: [[b.x0, Y(0.5), Z], [b.x1, Y(0.5), Z]], color: 'muted', width: 1.5, dashed: true, tags: ['p50'] },
    { key: 'p90', points: [[b.x0, Y(0.9), Z], [b.x1, Y(0.9), Z]], color: 'muted', width: 1.5, dashed: true, tags: ['p90'] },
  ];
  const dots: BlockItem[] = [];
  for (const c of curves) {
    const color: Color = c.kind === 'ma' ? 'blue' : 'orange', reach = STEP_X[1] * (c.progress ?? 1);
    series.push({ key: c.kind, points: Array.from({ length: STEP_PTS }, (_, i) => { const x = Math.min((i / (STEP_PTS - 1)) * STEP_X[1], reach); return [X(x), Y(response(c.kind, c.param, x)), Z + 0.02] as Vec3; }), color, width: 3, tags: [c.kind] });
    for (const j of new Set(c.marks ?? [])) if (j <= reach && j <= STEP_X[1]) dots.push(dot(`${c.kind}-${j}`, [X(j), Y(response(c.kind, c.param, j)), Z + 0.05], color));
  }
  if (extra.deadline !== undefined) series.push({ key: 'termin', points: [[X(extra.deadline), b.y0, Z], [X(extra.deadline), b.y1, Z]], color: 'highlight', width: 2, dashed: true, tags: ['termin'] });
  return panelActors({
    xTicks: { kind: 'axis', id: 'p-osx', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: axisTicks(STEP_X, 3, fmtInt), title: 'minuty po skoku' },
    yTicks: { kind: 'axis', id: 'p-osy', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: [{ t: 0, label: '0%' }, { t: 0.5, label: '50%' }, { t: 1, label: '100%' }], tickDir: [-1, 0, 0], title: 'część skoku' },
    series, dots,
    labels: [{ key: 'p90', pos: [b.x1 + 0.05, Y(0.9), Z], text: '90%', style: 'muted', anchor: 'left' }],
  });
}

export const TRADE_X: [number, number] = [0.1, 1], TRADE_Y: [number, number] = [0, 40];
const TRADE_PTS = 100;
/** Krzywa kompromisu: spokój (oś x) a średnie opóźnienie (oś y); kropka bieżącego ustawienia; pas wymagania. */
export function tradePanel(s: number, b: Box = PANEL): ActorSpec[] {
  const X = px(b, TRADE_X), Y = py(b, TRADE_Y), sMin = 1 / Math.sqrt(2 * TRADE_Y[1] + 1);
  const curve = (dz: number): Vec3[] => Array.from({ length: TRADE_PTS }, (_, i) => { const v = sMin + (i / (TRADE_PTS - 1)) * (TRADE_X[1] - sMin); return [X(v), Y(lagForCalm(v)), Z + dz] as Vec3; });
  const bandW = X(TARGET_SD) - X(TRADE_X[0]);
  return panelActors({
    xTicks: { kind: 'axis', id: 'p-osx', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: axisTicks(TRADE_X, 4, (v) => fmtNum(v, 1)), title: 'odchylenie linii (ms)' },
    yTicks: { kind: 'axis', id: 'p-osy', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: axisTicks(TRADE_Y, 4, fmtInt), tickDir: [-1, 0, 0], title: 'średnie opóźnienie (min)' },
    band: { kind: 'plane', id: 'p-pas', center: [b.x0 + bandW / 2, (b.y0 + b.y1) / 2, 0], size: [bandW, b.y1 - b.y0], normal: 'z', color: 'blueSoft', opacity: 0.45, tags: ['wymaganie'] },
    series: [
      { key: 'ma', points: curve(0.02), color: 'blue', width: 5, tags: ['ma'] },
      { key: 'ew', points: curve(0.04), color: 'orange', width: 2, dashed: true, tags: ['ew'] },
    ],
    dots: [dot('teraz', [X(s), Y(lagForCalm(s)), Z + 0.06], 'accent', 0.24)],
    labels: [{ key: 'pas', pos: [X(TARGET_SD) + 0.1, b.y1 - 0.3, Z], text: `wymaganie: ≤ ${fmtNum(TARGET_SD)}`, color: 'blue', anchor: 'left' }],
  });
}
