/**
 * Lekcja 5.20 — sceny płaskie (ortho).
 * 1. Wykres planu: poziomo liczebność próby (skala logarytmiczna 100–100 000), pionowo dokładność (±2 błędy standardowe
 *    w punktach procentowych). Krzywa odsetka awarii pomarańczowa: ciągła z poprawką na tydzień, przerywana bez poprawki;
 *    kreska celu `accent`, kreska „cały tydzień” `ink` przerywana.
 * 2. Kalkulator: słupki poziome o długości ∝ log liczebności + tabela pod spodem.
 * 3. Histogramy 500 oszacowań (pułapki).
 * Kolory części 5: pomarańczowy = próba (plan), niebieski = populacja, ink przerywana = prawda / cały tydzień, accent = cel.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { CRASH, N_NOW, WEEK_N, marginProp, n0Prop } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };

/** Dokładność / błąd w punktach procentowych: zawsze dwa miejsca („±1,18”, jednostka „punktu procentowego” dopisywana w pm i w tytułach osi). */
export const pkt = (x: number): string => fmtFixed(x * 100, 2);
export const pm = (x: number): string => `±${pkt(x)} punktu procentowego`;
/** Częstość próbkowania i część tygodnia: jedno miejsce („22,7%”). */
export const pct1 = (x: number): string => fmtPct(x, 1);

// ───────────── wykres planu ─────────────

const X0 = -7.5, X1 = 9, Y0 = -5.5, Y1 = 5.5, Y_MAX = 4, N_LO = 100, N_HI = 100_000;
export const xOf = (n: number): number => X0 + ((Math.log10(n) - Math.log10(N_LO)) / Math.log10(N_HI / N_LO)) * (X1 - X0);
export const yOf = (pts: number): number => Y0 + (Math.min(pts, Y_MAX) / Y_MAX) * (Y1 - Y0);
const K = 48;
/** Krzywa zaczyna się tam, gdzie dokładność spada do 4 punktów procentowych (wyżej oś się kończy). */
const N_START = n0Prop(CRASH, Y_MAX / 100);

function curve(nEnd: number, fpc: boolean): Vec3[] {
  return Array.from({ length: K }, (_, i) => {
    const n = N_START * (nEnd / N_START) ** (i / (K - 1));
    return [xOf(n), yOf(100 * marginProp(CRASH, n, fpc ? WEEK_N : Infinity)), 0] as Vec3;
  });
}

export interface Mark { key: string; n: number; margin: number; text: string; color?: Color; anchor?: 'left' | 'right'; dy?: number }

export interface ChartOpts {
  /** 0…1: jaka część krzywych jest narysowana (animacja kroku 1); null = bez krzywych. */
  curves: number | null;
  target: number | null;
  marks: Mark[];
  caption: string;
}

export function chartScene(o: ChartOpts): SceneSpec {
  const fmtTick = (v: number): string => fmtInt(v);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-n', from: [X0, Y0, 0], to: [X1, Y0, 0], ticks: axisTicks([N_LO, N_HI], 4, fmtTick, 'log'), tickDir: [0, -1, 0], title: 'sesje w próbie (skala logarytmiczna)' },
    { kind: 'axis', id: 'os-d', from: [X0, Y0, 0], to: [X0, Y1, 0], ticks: axisTicks([0, Y_MAX], 4, fmtTick), tickDir: [-1, 0, 0], title: '± punkty procentowe' },
    { kind: 'lines', id: 'tydzien', series: [{ key: 't', points: [[xOf(WEEK_N), Y0, 0], [xOf(WEEK_N), Y1 + 0.4, 0]], color: 'ink', width: 2, dashed: true, tags: ['tydzien'] }] },
  ];
  const labels: LabelItem[] = [
    { key: 'tydzien', pos: [xOf(WEEK_N) + 0.2, Y1 + 0.9, 0.2], text: `cały tydzień: ${fmtInt(WEEK_N)}`, style: 'muted', anchor: 'right', tags: ['tydzien'] },
  ];
  if (o.curves !== null) {
    const g = Math.max(1e-3, o.curves);
    actors.push({
      kind: 'lines', id: 'krzywe', series: [
        { key: 'bez', points: curve(N_START * ((N_HI / N_START) ** g), false), color: 'orange', width: 2, dashed: true, tags: ['bez-poprawki'] },
        { key: 'z', points: curve(N_START * ((WEEK_N / N_START) ** g), true), color: 'orange', width: 3, tags: ['z-poprawka'] },
      ],
    });
  }
  if (o.target !== null) {
    const y = yOf(100 * o.target);
    actors.push({ kind: 'lines', id: 'cel', series: [{ key: 'c', points: [[X0, y, 0.1], [X1, y, 0.1]], color: 'accent', width: 2, tags: ['cel'] }] });
    labels.push({ key: 'cel', pos: [X0 + 3.3, Y1 + 0.9, 0.2], text: `cel: ±${pkt(o.target)}` /* jednostka w tytule osi */, style: 'value', color: 'accent', anchor: 'left', tags: ['cel'] });
  }
  actors.push({
    kind: 'blocks', id: 'znaczniki', shape: 'sphere',
    items: o.marks.map((m): BlockItem => ({ key: m.key, pos: [xOf(m.n), yOf(100 * m.margin), 0.3], size: 0.32, color: m.color ?? 'orange', tags: [m.key], info: m.text })),
  });
  for (const m of o.marks) {
    const right = m.anchor === 'right';
    labels.push({ key: m.key, pos: [xOf(m.n) + (right ? -0.3 : 0.3), yOf(100 * m.margin) + (m.dy ?? 0.45), 0.3], text: m.text, style: 'value', color: m.color ?? 'orange', anchor: m.anchor ?? 'left', tags: [m.key] });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: o.caption };
}

/** Znacznik obecnej próby (5% tygodnia, z poprawką). */
export const nowMark = (dy?: number): Mark => ({ key: 'obecnie', n: N_NOW, margin: marginProp(CRASH, N_NOW, WEEK_N), text: `obecnie ${fmtInt(N_NOW)}: ±${pkt(marginProp(CRASH, N_NOW, WEEK_N))}` /* jednostka w tytule osi */, dy });

// ───────────── kalkulator: słupki ─────────────

export interface BarRow { key: string; label: string; n: number; color?: Color }
export interface BarOpts { rows: BarRow[]; domain: [number, number]; lines: Array<{ key: string; n: number; text: string; color: Color }>; title: string; table?: OverlaySpec; caption: string }

const CX0 = -4.6, CX1 = 9.4, ROW0 = 7.9, ROW_DY = 0.95, BAR_H = 0.55, ROWS_MAX = 8;
const AXIS_Y = ROW0 - (ROWS_MAX - 1) * ROW_DY - 0.7;

export function barsScene(o: BarOpts): SceneSpec {
  const [lo, hi] = o.domain;
  const xc = (n: number): number => CX0 + ((Math.log10(Math.min(hi, Math.max(lo, n))) - Math.log10(lo)) / Math.log10(hi / lo)) * (CX1 - CX0);
  const labels: LabelItem[] = [];
  const items: BlockItem[] = o.rows.map((r, i) => {
    const len = Math.max(0.05, xc(r.n) - CX0), y = ROW0 - i * ROW_DY;
    labels.push({ key: `r-${r.key}`, pos: [CX0 - 0.25, y, 0.2], text: r.label, style: 'normal', anchor: 'right', tags: [r.key] });
    if (r.n > hi) labels.push({ key: `poza-${r.key}`, pos: [CX1 - 0.2, y, 0.3], text: `> ${fmtInt(hi)}`, style: 'muted', anchor: 'right', tags: [r.key] });
    return { key: r.key, pos: [CX0 + len / 2, y, 0], size: [len, BAR_H, 0.2], color: r.color ?? 'orange', tags: [r.key], info: `${r.label}: ${fmtInt(r.n)}` };
  });
  const top = ROW0 + 0.6;
  const series = o.lines.map((l) => ({ key: l.key, points: [[xc(l.n), AXIS_Y, 0.1], [xc(l.n), top, 0.1]] as Vec3[], color: l.color, width: 2, dashed: true, tags: [l.key] }));
  o.lines.forEach((l, i) => labels.push({ key: `l-${l.key}`, pos: [xc(l.n), top + 0.35 + 0.75 * i, 0.2], text: l.text, style: 'muted', anchor: i === o.lines.length - 1 && xc(l.n) > CX1 - 2 ? 'right' : 'center', tags: [l.key] }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-n', from: [CX0, AXIS_Y, 0], to: [CX1, AXIS_Y, 0], ticks: axisTicks([lo, hi], 6, (v) => fmtInt(v), 'log'), tickDir: [0, -1, 0] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'lines', id: 'kreski', series },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, overlays: o.table ? [o.table] : undefined, caption: `${o.title}. ${o.caption}` };
}

// ───────────── histogram 500 oszacowań (pułapki) ─────────────

export interface HistSeries { key: string; values: readonly number[]; truth: number; truthText: string; label: string; color: Color }
export interface HistOpts { series: HistSeries[]; domain: [number, number]; bin: number; band: number; unit: string; digits: number; yMax: number; caption: string }

const HX0 = -8.5, HX1 = 9.5, HY0 = -4.6, HH = 8.4;

export function histScene(o: HistOpts): SceneSpec {
  const [lo, hi] = o.domain, bins = Math.round((hi - lo) / o.bin), w = (HX1 - HX0) / bins;
  const hx = (v: number): number => HX0 + ((v - lo) / (hi - lo)) * (HX1 - HX0);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [HX0, HY0, 0], to: [HX1, HY0, 0], ticks: axisTicks([lo, hi], 8, (v) => fmtNum(v, o.digits)), tickDir: [0, -1, 0], title: o.unit },
    { kind: 'axis', id: 'os-y', from: [HX0, HY0, 0], to: [HX0, HY0 + HH, 0], ticks: axisTicks([0, o.yMax], 4, (v) => fmtInt(v)), tickDir: [-1, 0, 0], title: 'liczba prób' },
  ];
  const labels: LabelItem[] = [];
  const bands: ActorSpec[] = [];
  const lines: Array<{ key: string; points: Vec3[]; color: Color; width: number; dashed: boolean; tags: string[] }> = [];
  o.series.forEach((s) => {
    const counts = new Array<number>(bins).fill(0);
    for (const v of s.values) { const b = Math.floor((v - lo) / o.bin + 1e-9); if (b >= 0 && b < bins) counts[b]++; }
    const items: BlockItem[] = [];
    counts.forEach((c, b) => {
      if (c === 0) return;
      const h = (Math.min(c, o.yMax) / o.yMax) * HH;
      items.push({ key: `${s.key}${b}`, pos: [HX0 + (b + 0.5) * w, HY0 + h / 2, 0], size: [w * 0.9, h, 0.2], color: s.color, tags: [s.key], info: `${fmtNum(lo + b * o.bin, o.digits)}–${fmtNum(lo + (b + 1) * o.bin, o.digits)} ${o.unit}: ${fmtInt(c)} prób` });
    });
    actors.push({ kind: 'blocks', id: `h-${s.key}`, shape: 'box', items });
    bands.push({ kind: 'plane', id: `pas-${s.key}`, center: [hx(s.truth), HY0 + HH / 2, -0.2], size: [hx(s.truth + o.band) - hx(s.truth - o.band), HH], normal: 'z', color: 'accent', opacity: 0.18, tags: ['pas'] });
    lines.push({ key: `p-${s.key}`, points: [[hx(s.truth), HY0, 0.2], [hx(s.truth), HY0 + HH + 0.2, 0.2]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    labels.push({ key: `t-${s.key}`, pos: [hx(s.truth) + 0.25, HY0 + HH + 0.55, 0.2], text: s.truthText, style: 'muted', anchor: 'left', tags: ['prawda'] });
    labels.push({ key: `n-${s.key}`, pos: [hx(s.truth) - 0.25, HY0 + HH - 0.4, 0.2], text: s.label, style: 'value', color: s.color, anchor: 'right', tags: [s.key] });
  });
  actors.push(...bands, { kind: 'lines', id: 'prawdy', series: lines }, { kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: o.caption };
}
