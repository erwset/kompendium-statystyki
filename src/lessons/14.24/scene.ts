/**
 * Sceny 14.24: kolejka do serwerów wejścia (okienka, klocki-gracze, paski postępu) i wykresy pod nią:
 * krzywa „ściany”, słupki szansy długiego czekania, histogram temp szczytu, pasek celu.
 * Kolory: niebieski = gracz obsłużony bez długiego czekania, pomarańczowy = czekał dłużej niż próg, neutralny = czeka krócej.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct, verbFor } from '../../engine/format';
import { axisTicks, binCounts, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Env, LabelItem, OverlaySpec, Vec3 } from '../../engine/types';
import { waitingCurve } from '../../stats/forecast';
import { CLOCK_S, LIMIT_S, SERVICE_RATE, SHARE, WALL_MAX_S, qcalc, queueSim, snapshot, wallWaitS } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };

// ───────────── napisy ─────────────
export const fmtSec = (s: number): string => fmtFixed(s, 1);
/** Szansa w procentach: dwa miejsca po przecinku, „100%” dla pewności, „< 0,01%” poniżej dokładności zapisu. */
export const fmtShare = (p: number): string => (p >= 1 ? '100%' : p < 0.00005 ? '< 0,01%' : fmtPct(p, 2));
export const fmtClock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const players = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
export const servers = (n: number): string => fmtCount(n, 'serwer wejścia', 'serwery wejścia', 'serwerów wejścia');
/** Dopełniacz („dla 4 serwerów wejścia”) i miejscownik („przy 4 serwerach wejścia”). */
export const serversOf = (n: number): string => fmtCountCase(n, 'serwera wejścia', 'serwerów wejścia');
export const serversAt = (n: number): string => fmtCountCase(n, 'serwerze wejścia', 'serwerach wejścia');
/** Czasownik przy liczbie serwerów: „1 serwer daje”, „3 serwery dają”, „5 serwerów daje”. */
export const vb = (n: number, sg: string, pl: string): string => verbFor(n, sg, pl, sg);

// ───────────── kolejka ─────────────
export const CY_FREE = 0.8, CY_TOP = 5.2, CY_SMALL = 3.0;
const XW = -4, WW = 2.4, BAR_X0 = XW - WW / 2 + 0.95, BAR_W = 1.2;
const SLOT_X0 = -6.1, DXQ = 0.55, DYQ = 0.55, ROWS = 10, MAXQ = 60;

export interface QueueOpts { lam: number; c: number; mu?: number; tS: number; cy: number; limitS?: number }

export function queueActors(env: Env, o: QueueOpts): ActorSpec[] {
  const mu = o.mu ?? SERVICE_RATE, limit = o.limitS ?? LIMIT_S, c = Math.max(1, Math.round(o.c));
  const sim = queueSim(env, o.lam, c, mu, CLOCK_S), snap = snapshot(sim, o.tS, limit);
  const sp = Math.min(1, 6 / c), wh = sp * 0.82, hs = c * sp, cy = o.cy;
  const winY = (k: number): number => cy + hs / 2 - (k + 0.5) * sp;
  const slot = (k: number): Vec3 => [SLOT_X0 - Math.floor(k / ROWS) * DXQ, cy + ((ROWS - 1) / 2 - (k % ROWS)) * DYQ, 0.2];
  const gracze: BlockItem[] = [];
  snap.waiting.slice(0, MAXQ).forEach((i, k) => {
    const el = o.tS - sim.arr[i], long = el > limit;
    gracze.push({ key: `g${i}`, pos: slot(k), size: 0.46, color: long ? 'orange' : 'neutral', tags: [long ? 'dlugo' : 'czeka'], info: `gracz ${i + 1}: czeka już ${fmtSec(el)} s` });
  });
  for (const { i, server } of snap.serving) {
    const wait = sim.start[i] - sim.arr[i], long = wait > limit;
    gracze.push({ key: `g${i}`, pos: [XW - WW / 2 + 0.45, winY(server), 0.2], size: Math.min(0.5, wh * 0.7), color: long ? 'orange' : 'blue', tags: [long ? 'dlugo' : 'obsluga'], info: `gracz ${i + 1}: czekał ${fmtSec(wait)} s` });
  }
  const okna: BlockItem[] = Array.from({ length: c }, (_, k) => ({ key: `w${k}`, pos: [XW, winY(k), -0.1] as Vec3, size: [WW, wh, 0.05] as Vec3, color: 'muted', opacity: 0.3, info: `serwer wejścia ${k + 1}` }));
  const postep: BlockItem[] = snap.serving.map(({ server, progress }) => {
    const w = Math.max(0.001, BAR_W * progress);
    return { key: `p${server}`, pos: [BAR_X0 + w / 2, winY(server), 0.1] as Vec3, size: [w, Math.max(0.05, wh * 0.22), 0.05] as Vec3, color: 'blueSoft' };
  });
  const yTop = cy + Math.max(hs, ROWS * DYQ) / 2, yBot = cy - Math.max(hs, ROWS * DYQ) / 2;
  const extra = snap.waiting.length - MAXQ;
  const labels: LabelItem[] = [
    { key: 'kolejka', pos: [SLOT_X0 - (Math.ceil(MAXQ / ROWS) - 1) * (DXQ / 2), yTop + 0.5, 0], text: 'kolejka', style: 'muted', keepLit: true },
    { key: 'serwery', pos: [XW, yTop + 0.5, 0], text: 'serwery wejścia', style: 'muted', keepLit: true },
    { key: 'licznik', pos: [-10.6, yBot - 0.45, 0], text: `czas ${fmtClock(o.tS)} · przyszło ${fmtInt(snap.arrived)} · w kolejce ${fmtInt(snap.waiting.length)}`, anchor: 'left' },
    { key: 'dlugo', pos: [-10.6, yBot - 1.15, 0], text: `czekało dłużej niż ${fmtInt(limit)} s: ${fmtInt(snap.longWait)} z ${fmtInt(snap.arrived)}`, anchor: 'left', color: 'orange', tags: ['dlugo'] },
  ];
  if (extra > 0) labels.push({ key: 'reszta', pos: [SLOT_X0 - Math.ceil(MAXQ / ROWS) * DXQ - 0.2, cy, 0], text: `+${fmtInt(extra)}`, style: 'value' });
  return [
    { kind: 'blocks', id: 'okna', shape: 'box', items: okna },
    { kind: 'blocks', id: 'postep', shape: 'box', items: postep },
    { kind: 'blocks', id: 'gracze', shape: 'box', items: gracze },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}

// ───────────── tabela w rogu ─────────────
export function tableOverlay(id: string, title: string | undefined, columns: string[], rows: Array<{ header: string; cells: string[]; strong?: boolean }>): OverlaySpec {
  return { kind: 'table', id, title, columns, rows: rows.map((r) => ({ header: r.header, cells: r.cells.map((text) => ({ text, strong: r.strong })) })) };
}

// ───────────── wykresy ─────────────
export interface Box { x0: number; x1: number; y0: number; y1: number }
export const BOX_BIG: Box = { x0: -7.8, x1: 9, y0: -7.6, y1: -1.2 };
export const BOX_SMALL: Box = { x0: -7.8, x1: 9, y0: -5.4, y1: 5.2 };
const at = (b: Box, fx: number, fy: number, z = 0): Vec3 => [b.x0 + fx * (b.x1 - b.x0), b.y0 + fy * (b.y1 - b.y0), z];

export interface CurveOpts {
  dots: Array<{ key: string; u: number; text?: string; below?: boolean }>;
  line?: number;
  five: boolean;
  /** 0…1: jak daleko dorysowana jest krzywa (kropka i linia stoją na bieżącym u). */
  grow?: number;
  fade?: number;
}
const U_MIN = 0.02, U_MAX = 0.985, CURVE_N = 60;

/** Krzywa „ściany”: średnie czekanie w zależności od wykorzystania (jeden serwer; opcjonalnie pięć). */
export function curveActors(b: Box, o: CurveOpts): ActorSpec[] {
  const fade = o.fade ?? 1, grow = o.grow ?? 1, uGrow = U_MIN + grow * (U_MAX - U_MIN);
  const us = Array.from({ length: CURVE_N }, (_, j) => Math.min(U_MIN + (j / (CURVE_N - 1)) * (U_MAX - U_MIN), uGrow));
  const pts = (c: number): Vec3[] => {
    const w = waitingCurve(SERVICE_RATE, c, us).meanWait;
    return us.map((u, j) => at(b, u, Math.min(w[j] * 60, WALL_MAX_S) / WALL_MAX_S, 0.1));
  };
  const yOf = (s: number): number => b.y0 + (Math.min(s, WALL_MAX_S) / WALL_MAX_S) * (b.y1 - b.y0);
  const series: Array<{ key: string; points: Vec3[]; color: 'orange' | 'blue' | 'accent' | 'muted'; width: number; opacity: number; dashed?: boolean }> = [
    { key: 'k1', points: pts(1), color: 'orange', width: 3, opacity: fade },
    { key: 'sciana', points: [at(b, 1, 0), at(b, 1, 1)], color: 'muted', width: 1.5, opacity: 0.8 * fade, dashed: true },
  ];
  if (o.five) series.push({ key: 'k5', points: pts(5), color: 'blue', width: 3, opacity: fade });
  if (o.line !== undefined) series.push({ key: 'pion', points: [at(b, o.line, 0, 0.1), at(b, o.line, 1, 0.1)], color: 'accent', width: 2, opacity: fade, dashed: true });
  const dots: BlockItem[] = [], labels: LabelItem[] = [
    { key: 'sciana', pos: [b.x1, b.y1 + 0.05, 0], text: 'ściana', style: 'muted', anchor: 'bottom', opacity: fade, keepLit: true },
    { key: 'l1', pos: at(b, 0.03, 0.94), text: 'jeden serwer wejścia', color: 'orange', anchor: 'left', opacity: fade, keepLit: true },
  ];
  if (o.five) labels.push({ key: 'l5', pos: at(b, 0.03, 0.84), text: `${servers(5)}`, color: 'blue', anchor: 'left', opacity: fade, keepLit: true });
  for (const d of o.dots) {
    const w = wallWaitS(d.u), x = b.x0 + d.u * (b.x1 - b.x0), y = yOf(w);
    dots.push({ key: d.key, pos: [x, y, 0.3], size: 0.4, color: 'accent', opacity: fade });
    const text = d.text ?? `${fmtInt(d.u * 100)}%: ${fmtSec(w)} s`, out = w > WALL_MAX_S ? ' (poza wykresem)' : '';
    const right = d.below ? d.u < 0.7 : d.u < 0.3, dy = d.below ? -0.5 : y > b.y1 - 0.7 ? -0.5 : 0.45;
    labels.push({ key: d.key, pos: [x + (right ? 0.3 : -0.3), y + dy, 0], text: text + out, style: 'value', anchor: right ? 'left' : 'right', opacity: fade });
  }
  return [
    { kind: 'axis', id: 'os-x', from: at(b, 0, 0), to: at(b, 1, 0), ticks: [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => ({ t: u, label: `${fmtInt(u * 100)}%` })), title: 'wykorzystanie serwerów', opacity: fade },
    { kind: 'axis', id: 'os-y', from: at(b, 0, 0), to: at(b, 0, 1), ticks: [0, 30, 60, 90, 120].map((v) => ({ t: v / WALL_MAX_S, label: fmtInt(v) })), title: 'średnie czekanie [s]', tickDir: [-1, 0, 0], opacity: fade },
    { kind: 'lines', id: 'krzywe', series },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'podpisy-wykresu', items: labels },
  ];
}

/** Słupki szansy czekania dłużej niż próg dla kilku liczb serwerów (krok 4). */
export function barsActors(b: Box, items: Array<{ c: number; p: number }>): ActorSpec[] {
  const yMax = 0.12, n = items.length;
  const x = (k: number): number => b.x0 + ((k + 0.5) / n) * (b.x1 - b.x0), y = (p: number): number => b.y0 + (Math.min(p, yMax) / yMax) * (b.y1 - b.y0);
  const bars: BlockItem[] = items.map(({ c, p }, k) => {
    const h = Math.max(0.001, y(p) - b.y0);
    return { key: `c${c}`, pos: [x(k), b.y0 + h / 2, 0.1], size: [1.8, h, 0.1], color: p > SHARE ? 'orange' : 'blue', tags: [p > SHARE ? 'ponad-cel' : 'w-celu'], info: `${servers(c)}: ${fmtShare(p)}` };
  });
  const labels: LabelItem[] = items.map(({ c, p }, k) => (p >= yMax
    ? { key: `v${c}`, pos: [x(k) + 1.0, y(p) - 0.3, 0.2] as Vec3, text: fmtShare(p), style: 'value' as const, anchor: 'left' as const }
    : { key: `v${c}`, pos: [x(k), y(p) + 0.1, 0.2] as Vec3, text: fmtShare(p), style: 'value' as const, anchor: 'bottom' as const }));
  labels.push({ key: 'cel', pos: [b.x1, y(SHARE) + 0.3, 0.2], text: `cel: ${fmtPct(SHARE)}`, anchor: 'right', color: 'accent', keepLit: true });
  return [
    { kind: 'axis', id: 'os-x', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: items.map(({ c }, k) => ({ t: (k + 0.5) / n, label: fmtInt(c) })), title: 'liczba serwerów wejścia' },
    { kind: 'axis', id: 'os-y', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: [0, 0.05, 0.1].map((v) => ({ t: v / yMax, label: fmtPct(v) })), title: `czeka dłużej niż ${fmtInt(LIMIT_S)} s`, tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'linie', series: [{ key: 'cel', points: [[b.x0, y(SHARE), 0.15], [b.x1, y(SHARE), 0.15]], color: 'accent', width: 2, dashed: true }] },
    { kind: 'labels', id: 'podpisy-wykresu', items: labels },
  ];
}

export interface HistLine { key: string; v: number; color: 'neutral' | 'accent'; text: string; anchor: 'left' | 'right'; yFrac: number }
export interface HistOpts { rates: readonly number[]; shown: number; lines: HistLine[]; threshold?: number }
const BINS = 36;

export function histDomain(rates: readonly number[]): [number, number] {
  const lo = Math.min(...rates), hi = Math.max(...rates), pad = 0.1 * (hi - lo) + 1;
  return [Math.floor(lo - pad), Math.ceil(hi + pad)];
}

/** Histogram temp szczytu: słupki rosną w miarę „wpadania” godzin (shown z wszystkich). */
export function histActors(b: Box, o: HistOpts): ActorSpec[] {
  const [lo, hi] = histDomain(o.rates), w = (b.x1 - b.x0) / BINS, bw = (hi - lo) / BINS;
  const full = binCounts(o.rates, { min: lo, max: hi, bins: BINS }), counts = binCounts(o.rates, { min: lo, max: hi, bins: BINS, count: o.shown });
  const yMax = Math.max(...full) * 1.1, X = (v: number): number => b.x0 + ((v - lo) / (hi - lo)) * (b.x1 - b.x0);
  const bars: BlockItem[] = counts.map((n, k) => {
    const h = Math.max(0.001, (n / yMax) * (b.y1 - b.y0)), center = lo + (k + 0.5) * bw, hot = o.threshold !== undefined && center > o.threshold;
    return { key: `b${k}`, pos: [b.x0 + (k + 0.5) * w, b.y0 + h / 2, 0.1], size: [w * 0.9, h, 0.1], color: hot ? 'orange' : 'blue', tags: [hot ? 'ponad-granica' : 'godziny'], info: `${fmtInt(n)} godzin z tempem ${fmtFixed(lo + k * bw, 1)}–${fmtFixed(lo + (k + 1) * bw, 1)}` };
  });
  const lines = o.lines.map((l) => ({ key: l.key, points: [[X(l.v), b.y0, 0.2], [X(l.v), b.y1, 0.2]] as Vec3[], color: l.color, width: 2.5, dashed: false }));
  const labels: LabelItem[] = o.lines.map((l) => ({ key: l.key, pos: [X(l.v) + (l.anchor === 'left' ? 0.15 : -0.15), b.y0 + l.yFrac * (b.y1 - b.y0), 0.3], text: l.text, anchor: l.anchor, color: l.color, keepLit: true }));
  if (o.threshold !== undefined && o.threshold > lo && o.threshold < hi) {
    lines.push({ key: 'granica', points: [[X(o.threshold), b.y0, 0.2], [X(o.threshold), b.y1, 0.2]], color: 'accent', width: 2.5, dashed: true });
    const left = (o.threshold - lo) / (hi - lo) < 0.5;
    labels.push({ key: 'granica', pos: [X(o.threshold) + (left ? 0.15 : -0.15), b.y0 + 0.76 * (b.y1 - b.y0), 0.3], text: `granica ${fmtFixed(o.threshold, 1)}`, anchor: left ? 'left' : 'right', color: 'accent', keepLit: true });
  }
  return [
    { kind: 'axis', id: 'os-x', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: niceTicks(lo, hi, 6).map((v) => ({ t: (v - lo) / (hi - lo), label: fmtInt(v) })), title: 'tempo napływu w godzinie szczytu [graczy na minutę]' },
    { kind: 'axis', id: 'os-y', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: axisTicks([0, yMax], 4, fmtInt), title: 'liczba godzin', tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'labels', id: 'podpisy-wykresu', items: labels },
  ];
}

/** Pasek „szansa długiego czekania” z kreską celu (pułapki, zadania). */
export function gaugeActors(x0: number, x1: number, y: number, p: number): ActorSpec[] {
  const X = (v: number): number => x0 + v * (x1 - x0), h = Math.max(0.001, X(Math.min(p, 1)) - x0);
  const right = p > 0.5;
  return [
    { kind: 'axis', id: 'os-celu', from: [x0, y, 0], to: [x1, y, 0], ticks: [0, 0.25, 0.5, 0.75, 1].map((v) => ({ t: v, label: fmtPct(v) })), title: `szansa, że gracz czeka dłużej niż ${fmtInt(LIMIT_S)} s` },
    { kind: 'blocks', id: 'pasek', shape: 'box', items: [{ key: 'p', pos: [x0 + h / 2, y + 0.45, 0.1], size: [h, 0.6, 0.1], color: p > SHARE ? 'orange' : 'blue', tags: [p > SHARE ? 'ponad-cel' : 'w-celu'] }] },
    { kind: 'lines', id: 'kreska-celu', series: [{ key: 'cel', points: [[X(SHARE), y, 0.2], [X(SHARE), y + 1, 0.2]], color: 'accent', width: 2.5 }] },
    { kind: 'labels', id: 'podpisy-celu', items: [
      { key: 'cel', pos: [X(SHARE), y + 1.35, 0], text: `cel: ${fmtPct(SHARE)}`, color: 'accent', keepLit: true },
      { key: 'wynik', pos: right ? [X(p), y + 1.35, 0] : [X(p) + 0.2, y + 0.45, 0], text: fmtShare(p), style: 'value', anchor: right ? 'right' : 'left' },
    ] },
  ];
}

/** Mała scena pułapek i zadań: kolejka w górnej części i pasek celu pod nią. */
export function queueGaugeActors(env: Env, o: { lam: number; c: number; tS: number }): ActorSpec[] {
  return [...queueActors(env, { lam: o.lam, c: o.c, tS: o.tS, cy: CY_SMALL }), ...gaugeActors(-6, 6, -4.4, qcalc(o.lam, o.c).pLong)];
}
