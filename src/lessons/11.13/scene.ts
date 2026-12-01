import { lerp, lerp3 } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelsSpec, SceneSpec, Vec3 } from '../../engine/types';
import { mean } from '../../stats/describe';
import { EFFECT, type Shown, type World, analysis } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.8, viewWidth: 22 };

export const f2 = (v: number): string => fmtFixed(v === 0 ? 0 : v, 2);
export const f3 = (v: number): string => fmtFixed(v === 0 ? 0 : v, 3);
export const ivText = (s: Shown): string => `[${f2(s.lo)}; ${f2(s.hi)}]`;

// ── lewy panel: wykres rozrzutu graczy (oś 8–32 ms) albo trzy histogramy kropek ──
const SX0 = -7.8, SW = 8.4, SY0 = -4.2, SH = 8.4, D0 = 8, D1 = 32;
const sx = (v: number): number => SX0 + ((v - D0) / (D1 - D0)) * SW;
const sy = (v: number): number => SY0 + ((v - D0) / (D1 - D0)) * SH;
const HB = 0.5, HSTEP = 0.1, HRANGE = 10;
const hx = (dev: number): number => SX0 + ((Math.max(-HRANGE, Math.min(HRANGE, dev)) + HRANGE) / (2 * HRANGE)) * SW;
const BASE_A = 2.3, BASE_B = -0.9, BASE_P = SY0 + 0.05;
const DOT = 0.17;

interface DotData { sc: Vec3[]; adj: Vec3[]; ha: Vec3[]; hb: Vec3[]; hp: Vec3[]; info: string[]; meanY: number }
const dotCache = new WeakMap<World, DotData>();

function stack(values: number[], base: number): Vec3[] {
  const m = mean(values), count = new Map<number, number>();
  return values.map((v) => {
    const bin = Math.floor((v - m) / HB), k = count.get(bin) ?? 0;
    count.set(bin, k + 1);
    return [hx((bin + 0.5) * HB), base + (k + 0.5) * HSTEP, 0.1];
  });
}

function dotData(w: World): DotData {
  let d = dotCache.get(w);
  if (d) return d;
  const th = analysis(w).theta, mx = mean(w.x), n = w.x.length;
  const ha: Vec3[] = new Array(n), hb: Vec3[] = new Array(n), hp: Vec3[] = new Array(n);
  const idx = w.build.flatMap((b, i) => (b ? [i] : []));
  const sa = stack(idx.map((i) => w.x[i]), BASE_A), sb = stack(idx.map((i) => w.y[i]), BASE_B), sp = stack(idx.map((i) => w.y[i] - w.x[i]), BASE_P);
  idx.forEach((i, k) => { ha[i] = sa[k]; hb[i] = sb[k]; hp[i] = sp[k]; });
  d = {
    sc: w.x.map((x, i) => [sx(x), sy(w.y[i]), 0.1]),
    adj: w.x.map((x, i) => [sx(x), sy(w.y[i] - th * (x - mx)), 0.1]),
    ha, hb, hp,
    info: w.x.map((x, i) => `gracz ${i + 1}${w.build[i] ? ' (z buildem)' : ''}: tydzień 1 ${fmtFixed(x, 1)} ms, tydzień 2 ${fmtFixed(w.y[i], 1)} ms`),
    meanY: mean(w.y),
  };
  dotCache.set(w, d);
  return d;
}

const dot = (key: string, pos: Vec3, color: Color, opacity: number, info?: string): BlockItem =>
  ({ key, pos, size: [DOT, DOT, DOT], color, ...(opacity < 1 ? { opacity } : {}), ...(info ? { info } : {}) });

/**
 * Lewy panel. `cloud` 0…1: rozrzut → chmura po korekcie (krok 5). `hist` 0…2: 0 = rozrzut,
 * 1 = dwa histogramy tygodni, 2 = do tego histogram różnic (krok 2).
 */
export function leftActors(w: World | null, cloud: number, hist: number): ActorSpec[] {
  const scatterOp = Math.max(0, 1 - hist), histOp = Math.min(1, Math.max(0, hist - 1));
  const items: BlockItem[] = [];
  let meanY = 20;
  if (w) {
    const d = dotData(w);
    meanY = d.meanY;
    for (let i = 0; i < w.x.length; i++) {
      const color: Color = w.build[i] ? 'orange' : 'blue';
      const base = lerp3(d.sc[i], d.adj[i], cloud);
      if (hist <= 0) { items.push(dot(`p${i}`, base, color, 1, d.info[i])); continue; }
      if (!w.build[i]) { if (hist < 1) items.push(dot(`p${i}`, base, color, 1 - hist)); continue; }
      const u = Math.min(1, hist);
      items.push(dot(`a${i}`, lerp3(base, d.ha[i], u), 'blue', 1), dot(`b${i}`, lerp3(base, d.hb[i], u), 'orange', 1));
      if (hist < 1) items.push(dot(`p${i}`, base, color, 1 - hist));
      else if (hist > 1) items.push(dot(`p${i}`, lerp3(d.hb[i], d.hp[i], hist - 1), 'accent', hist - 1));
    }
  }
  const scatterTicks = [10, 15, 20, 25, 30].map((v) => ({ t: (v - D0) / (D1 - D0), label: fmtInt(v) }));
  const histTicks = [-10, -5, 0, 5, 10].map((v) => ({ t: (v + HRANGE) / (2 * HRANGE), label: fmtNum(v) }));
  const inHist = hist > 1;
  const ax: AxisSpec = { kind: 'axis', id: 'os-x', from: [SX0, SY0, 0], to: [SX0 + SW, SY0, 0], ticks: inHist ? histTicks : scatterTicks,
    title: inHist ? 'odległość od średniej wiersza [ms]' : 'tydzień 1 [ms]', ...(inHist ? (histOp < 1 ? { opacity: histOp } : {}) : (scatterOp < 1 ? { opacity: scatterOp } : {})) };
  const ay: AxisSpec = { kind: 'axis', id: 'os-y', from: [SX0, SY0, 0], to: [SX0, SY0 + SH, 0], ticks: scatterTicks, tickDir: [-1, 0, 0],
    title: cloud >= 0.5 ? 'tydzień 2 po korekcie [ms]' : 'tydzień 2 [ms]', ...(scatterOp < 1 ? { opacity: scatterOp } : {}) };
  const yl = lerp(D0, meanY, cloud), yr = lerp(D1, meanY, cloud);
  const legendOp = scatterOp, rowOp = histOp;
  const labels: LabelsSpec = { kind: 'labels', id: 'podpisy-l', items: [
    { key: 'z', pos: [SX0, 6.2, 0], text: '● z buildem', color: 'orange', anchor: 'left', ...(legendOp < 1 ? { opacity: legendOp } : {}) },
    { key: 'bez', pos: [SX0 + 4.2, 6.2, 0], text: '● bez buildu', color: 'blue', anchor: 'left', ...(legendOp < 1 ? { opacity: legendOp } : {}) },
    { key: 'ha', pos: [SX0 + SW, BASE_A + 0.3, 0], text: 'tydzień 1', style: 'muted', color: 'blue', anchor: 'right', opacity: rowOp },
    { key: 'hb', pos: [SX0 + SW, BASE_B + 0.3, 0], text: 'tydzień 2', style: 'muted', color: 'orange', anchor: 'right', opacity: rowOp },
    { key: 'hp', pos: [SX0 + SW, BASE_P + 0.3, 0], text: 'różnica 2 − 1', style: 'muted', color: 'accent', anchor: 'right', opacity: rowOp },
  ] };
  return [
    ax, ay,
    { kind: 'lines', id: 'przekatna', series: [{ key: 'd', points: [[sx(D0), sy(yl), 0], [sx(D1), sy(yr), 0]], color: 'muted', width: 1.5, opacity: scatterOp }] },
    { kind: 'blocks', id: 'gracze', shape: 'sphere', items },
    labels,
  ];
}

// ── prawy panel: drabina przedziałów ──
export interface Row { key: string; label: string; s: Shown; color: Color; slot: number }
export interface Ladder { x0: number; w: number; yTop: number; gap: number; axisY: number; domain: [number, number]; truth: boolean; title: string; titleY: number; truthAt?: number }

export function ladderDomain(values: number[], truthAt: number = EFFECT): [number, number] {
  const lo = Math.min(...values, truthAt, 0), hi = Math.max(...values, truthAt, 0);
  return [Math.floor((lo - 0.1) * 2) / 2, Math.ceil((hi + 0.1) * 2) / 2];
}

export function ladderActors(rows: Row[], g: Ladder): ActorSpec[] {
  const [d0, d1] = g.domain, lx = (v: number): number => g.x0 + ((Math.max(d0, Math.min(d1, v)) - d0) / (d1 - d0)) * g.w;
  const tv = g.truthAt ?? EFFECT, truthText = `prawda ${fmtNum(tv)} (tylko w symulacji)`, truthHalf = (truthText.length * 6.6 + 10) / 2 / 29;
  const top = g.yTop + 0.9, rowY = (r: Row): number => g.yTop - r.slot * g.gap;
  const lines: ActorSpec = { kind: 'lines', id: 'drabina', series: [
    { key: 'zero', points: [[lx(0), g.axisY, 0], [lx(0), top, 0]], color: 'ink', width: 2 },
    { key: 'prawda', points: [[lx(tv), g.axisY, 0], [lx(tv), top, 0]], color: 'muted', width: 2, dashed: true, opacity: g.truth ? 1 : 0 },
    ...rows.map((r) => ({ key: r.key, points: [[lx(r.s.lo), rowY(r), 0.05], [lx(r.s.hi), rowY(r), 0.05]] as Vec3[], color: r.color, width: 4 })),
  ] };
  const dots: ActorSpec = { kind: 'blocks', id: 'drabina-kropki', shape: 'sphere', items: rows.map((r) => ({
    key: r.key, pos: [lx(r.s.est), rowY(r), 0.1] as Vec3, size: [0.3, 0.3, 0.3] as Vec3, color: r.color, info: `${r.label}: wynik ${f2(r.s.est)} ms, przedział ${ivText(r.s)}`,
  })) };
  const axis: AxisSpec = { kind: 'axis', id: 'drabina-os', from: [g.x0, g.axisY, 0], to: [g.x0 + g.w, g.axisY, 0], ticks: axisTicks(g.domain, 4, (v) => fmtNum(v)), title: 'efekt buildu [ms]' };
  const labels: LabelsSpec = { kind: 'labels', id: 'drabina-podpisy', items: [
    { key: 'tytul', pos: [g.x0 + g.w / 2, g.titleY, 0], text: g.title, style: 'title' },
    { key: 'prawda', pos: [Math.max(-10.9 + truthHalf, Math.min(10.9 - truthHalf, lx(tv))), top + 0.5, 0], text: truthText, style: 'muted', opacity: g.truth ? 1 : 0 },
    ...rows.map((r) => ({ key: r.key, pos: [g.x0, rowY(r) + 0.5, 0] as Vec3, text: `${r.label} ${ivText(r.s)}`, style: 'muted' as const, anchor: 'left' as const, ...(r.color === 'accent' ? { color: 'accent' as const } : {}) })),
  ] };
  return [lines, dots, axis, labels];
}

export const STEP_LADDER = (domain: [number, number], truth: boolean): Ladder =>
  ({ x0: 2.4, w: 7.9, yTop: 5.6, gap: 1.5, axisY: -3.2, domain, truth, title: 'Przedziały 95% dla efektu buildu', titleY: 8.2 });

export function scene(left: ActorSpec[], right: ActorSpec[], caption: string, camera: CameraSpec = CAM): SceneSpec {
  return { camera, actors: [...left, ...right], caption };
}
