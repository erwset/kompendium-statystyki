/**
 * Lekcja 14.17 — sceny płaskie: histogram czasów klatek (skala pionowa logarytmiczna), wykres „szansa przekroczenia"
 * (skala logarytmiczna, kropki z nagrania + krzywa z modelu ogona + pas z bootstrapu) i wykres średniej nadwyżki.
 * Wszystkie aktory mają stałe id i klucze; warstwy wyłączone mają przezroczystość 0, więc przejścia są płynne.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks, linearScale, logScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import {
  CUT, GRID_EXCESS, HIST_MAX, HIST_STEP, LEVELS, PER, REQUIRED, THRESHOLD, THRESHOLD_HIGH, bandOf, bellPerMillion, empiricalPoints, expPerMillion, histogram, levelOf, longest, lowSurvival,
  gevPerMillion, perMillion, truePerMillion,
  type Boot, type BlockResult, type ExcessPoint, type Recording, type TailFit,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.8, viewWidth: 22 };

export interface Box { x0: number; x1: number; y0: number; y1: number }
/** Układ kroków i piaskownicy: u góry histogram i tabela, na dole wykres szansy przekroczenia (albo średniej nadwyżki). */
export const HIST_BOX: Box = { x0: -7.6, x1: 3.6, y0: 2.6, y1: 8.4 };
export const SURV_BOX: Box = { x0: -7.6, x1: 10.2, y0: -7.7, y1: -1.4 };
export const SURV_BOX_TRAP: Box = { x0: -7.0, x1: 10.3, y0: -5.0, y1: 5.0 };

const X_MAX = 400, S_MIN = 1e-7, BAND_CELLS = 30, MAX_DOTS = 420;
const COUNT_FLOOR = 0.5;

export interface Layers {
  /** Ponad progiem na pomarańczowo (histogram i kropki). */
  split: boolean;
  /** Kropki z nagrania na wykresie szansy. */
  emp: boolean;
  /** Linia progu. */
  thr: boolean;
  /** Wykres średniej nadwyżki zamiast wykresu szansy. */
  excess: boolean;
  /** Krzywa z uogólnionego Pareto (z maksimów bloków, gdy `gev`). */
  model: boolean;
  band: boolean;
  alt: 'wykladniczy' | 'dzwon' | null;
  levels: boolean;
  requirement: boolean;
  truth: boolean;
  /** Linia pytania (np. 200 ms) i odczyt na krzywej. */
  ask: boolean;
  /** Krzywa z maksimów bloków (GEV) zamiast z progu. */
  gev: boolean;
  /** Histogram oszacowań z powtórzonych nagrań zamiast wykresu szansy. */
  reps: boolean;
}
export const NO_LAYERS: Layers = { split: false, emp: false, thr: false, excess: false, model: false, band: false, alt: null, levels: false, requirement: false, truth: false, ask: false, gev: false, reps: false };

export interface SceneData {
  rec: Recording;
  threshold: number;
  ask: number;
  fit: TailFit | null;
  excess: ExcessPoint[] | null;
  boot: Boot | null;
  expSigma: number | null;
  bell: { mean: number; sd: number } | null;
  truth: { xi: number; sigma: number } | null;
  gev: BlockResult | null;
  /** Oszacowania „na milion” z powtórzonych nagrań i prawda świata. */
  reps: { values: number[]; truth: number } | null;
  /** Wiersze tabeli w rogu: nazwa, wartość. */
  rows: Array<[string, string]>;
}

// ───────────────────────────── pomocniki ─────────────────────────────

const fade = (on: boolean): number => (on ? 1 : 0);
/** Podpis nie może być pusty, nawet gdy jest niewidoczny (przezroczystość 0). */
const filled = (items: LabelItem[]): LabelItem[] => items.map((l) => (l.text === '' ? { ...l, text: '–' } : l));
const z0 = 0;
const vec = (x: number, y: number, z: number = z0): Vec3 => [x, y, z];
const countText = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');

/** Podpis kreski osi szansy: 1, „1 na 10", … „1 na 10 mln". */
export function oneIn(exp10: number): string {
  if (exp10 === 0) return '1';
  const v = 10 ** exp10;
  if (v === 1_000_000) return '1 na milion';
  if (v >= 10_000_000) return `1 na ${fmtInt(v / 1_000_000)} mln`;
  return `1 na ${fmtInt(v)}`;
}
const survTicks = (): Array<{ t: number; label: string }> => Array.from({ length: 8 }, (_, e) => ({ t: e / 7, label: oneIn(7 - e) }));

/** Najwyżej MAX kropek: wszystkie z samego ogona (ostatnie 200), z reszty co którąś. */
function thin<T>(pts: T[], max: number): T[] {
  if (pts.length <= max) return pts;
  const keep = 200, rest = pts.slice(0, pts.length - keep), stride = Math.ceil(rest.length / (max - keep));
  return [...rest.filter((_, i) => i % stride === 0), ...pts.slice(pts.length - keep)];
}

function axis(id: string, from: Vec3, to: Vec3, ticks: Array<{ t: number; label?: string }>, title: string, vertical: boolean, opacity = 1): ActorSpec {
  return { kind: 'axis', id, from, to, ticks, title, tickDir: vertical ? [-1, 0, 0] : [0, -1, 0], opacity };
}

// ───────────────────────────── histogram ─────────────────────────────

export function histActors(b: Box, rec: Recording, threshold: number, split: boolean, showThr: boolean, ask: number, showAsk: boolean): ActorSpec[] {
  const { counts, beyond } = histogram(rec);
  const max = Math.max(10, ...counts), top = 10 ** Math.ceil(Math.log10(max));
  const sx = linearScale([0, HIST_MAX], [b.x0, b.x1]), sy = logScale([COUNT_FLOOR, top], [b.y0, b.y1]);
  const w = (b.x1 - b.x0) / counts.length;
  const items: BlockItem[] = counts.map((c, i) => {
    const h = c >= 1 ? Math.max(0.02, sy(c) - b.y0) : 0.001;
    const lo = i * HIST_STEP;
    return {
      key: `h${i}`, pos: vec(sx(lo) + w / 2, b.y0 + h / 2), size: [w * 0.9, h, 0.2], color: split && lo >= threshold ? 'orange' : 'blue',
      tags: lo >= threshold ? ['przekroczenia'] : ['cialo'], info: `${fmtInt(lo)}–${fmtInt(lo + HIST_STEP)} ms: ${countText(c)}`,
    };
  });
  const lines: LineSeries[] = [
    { key: 'prog', points: [vec(sx(threshold), b.y0, 0.1), vec(sx(threshold), b.y1, 0.1)], color: 'accent', width: 3, opacity: fade(showThr) },
    { key: 'ask', points: [vec(sx(Math.min(ask, HIST_MAX)), b.y0, 0.1), vec(sx(Math.min(ask, HIST_MAX)), b.y1, 0.1)], color: 'ink', width: 2, opacity: fade(showAsk && ask <= HIST_MAX) },
  ];
  const labels: LabelItem[] = [
    { key: 'prog', pos: vec(sx(threshold) + 0.1, b.y1 - 0.35, 0.1), text: `próg ${fmtInt(threshold)} ms`, anchor: 'left', color: 'accent', tags: ['prog'], opacity: fade(showThr) },
    { key: 'ask', pos: vec(sx(Math.min(ask, HIST_MAX)) + 0.1, b.y0 + 0.45, 0.1), text: `${fmtInt(ask)} ms`, anchor: 'left', color: 'ink', opacity: fade(showAsk && ask <= HIST_MAX) },
    { key: 'dalej', pos: vec(b.x1, b.y0 + 1.1, 0.1), text: `dalej: ${countText(beyond)}`, anchor: 'right', style: 'muted', opacity: fade(beyond > 0) },
  ];
  return [
    axis('h-os-y', vec(b.x0, b.y0), vec(b.x0, b.y1), axisTicks([COUNT_FLOOR, top], 5, fmtInt, 'log'), 'liczba klatek', true),
    axis('h-os-x', vec(b.x0, b.y0), vec(b.x1, b.y0), axisTicks([0, HIST_MAX], 5, fmtInt), 'czas klatki [ms]', false),
    { kind: 'blocks', id: 'h-slupki', shape: 'box', items },
    { kind: 'lines', id: 'h-linie', series: lines },
    { kind: 'labels', id: 'h-podpisy', items: labels },
  ];
}

// ───────────────────────────── wykres szansy przekroczenia ─────────────────────────────

export function survActors(b: Box, d: SceneData, L: Layers): ActorSpec[] {
  const sx = linearScale([0, X_MAX], [b.x0, b.x1]), sy = logScale([S_MIN, 1], [b.y0, b.y1]);
  const px = (x: number): number => sx(Math.min(X_MAX, Math.max(0, x)));
  const py = (s: number): number => sy(Math.min(1, Math.max(S_MIN, s)));
  const { rec, fit, threshold, ask } = d;
  const showSurv = !L.excess && !L.reps;
  const dots: BlockItem[] = thin(empiricalPoints(rec, CUT), MAX_DOTS).map(([x, s], i) => ({
    key: `e${i}`, pos: vec(px(x), py(s), 0.15), size: 0.17, color: L.split && x > threshold ? 'orange' : 'blue', tags: x > threshold ? ['przekroczenia'] : ['cialo'],
    info: `${fmtFixed(x, 1)} ms: ${fmtFixed(s * PER, s * PER < 10 ? 1 : 0)} klatek na milion nie krótszych`,
  }));
  const low = lowSurvival(rec).map(([x, s]) => vec(px(x), py(s), 0.1));
  const xEnd = Math.max(longest(rec), threshold + 1);
  const curve = (f: (x: number) => number, from: number, to: number, n: number): Vec3[] =>
    Array.from({ length: n }, (_, i) => { const x = from + ((to - from) * i) / (n - 1); return vec(px(x), py(f(x) / PER), 0.2); });
  const gridFrom = fit ? fit.threshold : threshold;
  const flat = (from: number, to: number, n: number): Vec3[] => curve(() => 0, from, to, n);
  const fitF = fit ? (x: number) => perMillion(fit, x) : null;
  const gevF = d.gev ? (x: number) => gevPerMillion(d.gev as BlockResult, x) : null;
  const drawF = L.gev ? gevF : fitF;
  const solid = drawF ? curve(drawF, gridFrom, xEnd, 20) : flat(gridFrom, xEnd, 20);
  const dashed = drawF ? curve(drawF, xEnd, X_MAX, 24) : flat(xEnd, X_MAX, 24);
  const altF = fit && L.alt === 'wykladniczy' && d.expSigma !== null ? (x: number) => expPerMillion(fit, d.expSigma as number, x)
    : L.alt === 'dzwon' && d.bell ? (x: number) => bellPerMillion(d.bell as { mean: number; sd: number }, x) : null;
  const alt = altF ? curve(altF, L.alt === 'dzwon' ? 0.5 : gridFrom, X_MAX, 30) : flat(gridFrom, X_MAX, 30);
  const truthF = d.truth ? (x: number) => truePerMillion((d.truth as { xi: number; sigma: number }).xi, (d.truth as { xi: number; sigma: number }).sigma, x) : null;
  const truth = truthF ? curve(truthF, 50, X_MAX, 30) : flat(50, X_MAX, 30);
  const lines: LineSeries[] = [
    { key: 'niskie', points: low, color: 'blue', width: 2.5, opacity: fade(showSurv && L.emp) },
    { key: 'ask', points: [vec(px(ask), b.y0, 0.1), vec(px(ask), b.y1, 0.1)], color: 'ink', width: 2, opacity: fade(showSurv && L.ask) },
    { key: 'prog', points: [vec(px(threshold), b.y0, 0.1), vec(px(threshold), b.y1, 0.1)], color: 'accent', width: 3, opacity: fade(showSurv && L.thr) },
    { key: 'milion', points: [vec(b.x0, py(1 / PER), 0.1), vec(b.x1, py(1 / PER), 0.1)], color: 'muted', width: 2, dashed: true, opacity: fade(showSurv && L.emp) },
    { key: 'wymaganie', points: [vec(b.x0, py(REQUIRED / PER), 0.1), vec(b.x1, py(REQUIRED / PER), 0.1)], color: 'ink', width: 2, dashed: true, opacity: fade(showSurv && L.requirement) },
  ];
  const curves: LineSeries[] = [
    { key: 'model', points: solid, color: 'orange', width: 3.5, opacity: fade(showSurv && L.model && drawF !== null) },
    { key: 'model-dalej', points: dashed, color: 'orange', width: 3.5, dashed: true, opacity: fade(showSurv && L.model && drawF !== null) },
    { key: 'alt', points: alt, color: 'neutral', width: 3.5, opacity: fade(showSurv && altF !== null) },
    { key: 'prawda', points: truth, color: 'accent', width: 2, opacity: fade(showSurv && L.truth && truthF !== null) },
  ];
  // pas z bootstrapu: wąskie paski
  const bx = Array.from({ length: BAND_CELLS + 1 }, (_, i) => gridFrom + ((X_MAX - gridFrom) * i) / BAND_CELLS);
  const bandMid = bx.slice(0, BAND_CELLS).map((x, i) => (x + bx[i + 1]) / 2);
  const band = L.band && d.boot ? bandOf(d.boot, gridFrom, bandMid) : null;
  const strips: ActorSpec[] = bandMid.map((_, i) => {
    const lo = band ? py(band[i][0]) : b.y0, hi = band ? py(band[i][1]) : b.y0;
    return { kind: 'plane', id: `pas${i}`, center: vec((px(bx[i]) + px(bx[i + 1])) / 2, (lo + hi) / 2, -0.05), size: [px(bx[i + 1]) - px(bx[i]) + 0.02, Math.max(0.001, hi - lo)], normal: 'z', color: 'orangeSoft', opacity: fade(showSurv && band !== null) * 0.55 };
  });
  // poziomy „raz na N klatek" i odczyt dla pytania
  const marks = LEVELS.map((N) => (fit ? levelOf(fit, N) : null));
  const markItems: BlockItem[] = LEVELS.map((N, i) => {
    const lv = marks[i];
    return { key: `n${i}`, pos: vec(px(lv ? lv.level : 0), py(1 / N), 0.3), size: 0.3, color: 'orange', opacity: fade(showSurv && L.levels && lv !== null), info: `raz na ${fmtInt(N)} klatek: ${lv ? fmtFixed(lv.level, 1) : '—'} ms` };
  });
  const askVal = drawF ? drawF(ask) : null;
  const askItems: BlockItem[] = [{ key: 'odczyt', pos: vec(px(ask), py((askVal ?? 1) / PER), 0.3), size: 0.34, color: 'orange', opacity: fade(showSurv && L.ask && L.model && askVal !== null), info: askVal !== null ? `${fmtFixed(askVal, 1)} na milion klatek` : undefined }];
  const flip = ask > 0.55 * X_MAX, side = flip ? -0.3 : 0.3, anchor = flip ? 'right' : 'left';
  const labels: LabelItem[] = [
    { key: 'milion', pos: vec(b.x0 + 0.2, py(1 / PER) + 0.45, 0.1), text: '1 na milion', anchor: 'left', style: 'muted', opacity: fade(showSurv && L.emp) },
    { key: 'wymaganie', pos: vec(b.x0 + 0.2, py(REQUIRED / PER) + 0.45, 0.1), text: `wymaganie: ${fmtInt(REQUIRED)}`, anchor: 'left', color: 'ink', opacity: fade(showSurv && L.requirement) },
    { key: 'odczyt', pos: vec(px(ask) + side, b.y1 - 0.45, 0.3), text: askVal !== null ? `${fmtFixed(askVal, 1)} na milion` : '', anchor, style: 'value', color: 'orange', opacity: fade(showSurv && L.ask && L.model && askVal !== null) },
    ...LEVELS.map((N, i): LabelItem => {
      const lv = marks[i], right = i === LEVELS.length - 1;
      return { key: `n${i}`, pos: vec(px(lv ? lv.level : 0) + (right ? -0.3 : 0.3), py(1 / N) - 0.55, 0.3), text: lv ? `raz na ${fmtInt(N)}: ${fmtFixed(lv.level, 1)} ms` : '', anchor: right ? 'right' : 'left', color: 'orange', opacity: fade(showSurv && L.levels && lv !== null) };
    }),
    { key: 'alt', pos: vec(px(ask) + side, b.y1 - 1.15, 0.3), text: altLabel(d, L), anchor, style: 'value', color: 'neutral', opacity: fade(showSurv && altF !== null) },
  ];
  return [
    axis('s-os-y', vec(b.x0, b.y0), vec(b.x0, b.y1), survTicks(), 'szansa przekroczenia', true, fade(showSurv)),
    axis('s-os-x', vec(b.x0, b.y0), vec(b.x1, b.y0), axisTicks([0, X_MAX], 4, fmtInt), 'czas klatki [ms]', false, fade(showSurv)),
    ...strips,
    { kind: 'lines', id: 's-linie', series: lines },
    { kind: 'lines', id: 's-krzywe', series: curves },
    { kind: 'blocks', id: 's-kropki', shape: 'sphere', items: dots.map((it) => ({ ...it, opacity: fade(showSurv && L.emp) })) },
    { kind: 'blocks', id: 's-poziomy', shape: 'sphere', items: markItems },
    { kind: 'blocks', id: 's-odczyt', shape: 'sphere', items: askItems },
    { kind: 'labels', id: 's-podpisy', items: filled(labels) },
  ];
}

function altLabel(d: SceneData, L: Layers): string {
  if (L.alt === 'dzwon' && d.bell) { const v = bellPerMillion(d.bell, d.ask); return `dzwon: ${v < 0.005 ? '≈ 0' : perText(v)} na milion`; }
  if (L.alt === 'wykladniczy' && d.fit && d.expSigma !== null) return `wykładniczy: ${perText(expPerMillion(d.fit, d.expSigma, d.ask))} na milion`;
  return '';
}
/** Liczba na milion: do 0,1 z dwoma miejscami; bardzo mała jako „praktycznie 0". */
export function perText(v: number): string {
  if (v < 0.005) return 'praktycznie 0';
  return fmtFixed(v, v < 10 ? 2 : 1);
}

// ───────────────────────────── wykres średniej nadwyżki ─────────────────────────────

export function excessActors(b: Box, pts: ExcessPoint[] | null, threshold: number, on: boolean): ActorSpec[] {
  const lo = 30, hi = 100, yMax = 60;
  const sx = linearScale([lo, hi], [b.x0 + 0.5, b.x1 - 0.5]), sy = linearScale([0, yMax], [b.y0, b.y1]);
  const data = pts && pts.length > 0 ? pts : null;
  const clampY = (v: number): number => sy(Math.min(yMax, Math.max(0, Number.isFinite(v) ? v : 0)));
  const rows = data ?? [];
  const GRID = 8;
  const at = (i: number): ExcessPoint => rows[Math.min(i, rows.length - 1)];
  const items: BlockItem[] = Array.from({ length: GRID }, (_, i) => {
    const p = data ? at(i) : null;
    return { key: `m${i}`, pos: vec(sx(p ? p.threshold : lo), p ? clampY(p.mean) : b.y0, 0.15), size: 0.3, color: p && p.threshold >= threshold ? 'orange' : 'blue', opacity: fade(on && data !== null), info: p ? `próg ${fmtInt(p.threshold)} ms: średnia nadwyżka ${fmtFixed(p.mean, 1)} ms (${countText(p.count)} ponad progiem)` : undefined };
  });
  const whiskers: LineSeries[] = Array.from({ length: GRID }, (_, i) => {
    const p = data ? at(i) : null;
    const x = sx(p ? p.threshold : lo), l = p && Number.isFinite(p.lower) ? p.lower : p ? p.mean : 0, u = p && Number.isFinite(p.upper) ? p.upper : p ? p.mean : 0;
    return { key: `w${i}`, points: [vec(x, p ? clampY(l) : b.y0, 0.1), vec(x, p ? clampY(u) : b.y0, 0.1)], color: 'ink', width: 2, opacity: fade(on && data !== null) };
  });
  const joined: Vec3[] = Array.from({ length: GRID }, (_, i) => { const p = data ? at(i) : null; return vec(sx(p ? p.threshold : lo), p ? clampY(p.mean) : b.y0, 0.12); });
  const labels: LabelItem[] = [GRID_EXCESS[0], THRESHOLD, THRESHOLD_HIGH].map((u, k): LabelItem => {
    const p = data ? rows.find((r) => r.threshold === u) : undefined;
    return { key: `l${k}`, pos: vec(sx(u) + 0.2, p ? clampY(p.mean) - 0.8 : b.y0, 0.3), text: p ? `${fmtFixed(p.mean, 1)} ms` : '', anchor: 'left', style: 'value', color: 'ink', opacity: fade(on && p !== undefined) };
  });
  return [
    axis('m-os-y', vec(b.x0, b.y0), vec(b.x0, b.y1), axisTicks([0, yMax], 3, fmtInt), 'średnia nadwyżka [ms]', true, fade(on)),
    axis('m-os-x', vec(b.x0 + 0.5, b.y0), vec(b.x1 - 0.5, b.y0), axisTicks([lo, hi], 7, fmtInt), 'próg [ms]', false, fade(on)),
    { kind: 'lines', id: 'm-linie', series: [
      { key: 'laczy', points: joined, color: 'muted', width: 2, opacity: fade(on && data !== null) },
      { key: 'prog', points: [vec(sx(Math.min(hi, Math.max(lo, threshold))), b.y0, 0.1), vec(sx(Math.min(hi, Math.max(lo, threshold))), b.y1, 0.1)], color: 'accent', width: 3, opacity: fade(on) },
      ...whiskers,
    ] },
    { kind: 'blocks', id: 'm-punkty', shape: 'sphere', items },
    { kind: 'labels', id: 'm-podpisy', items: filled(labels) },
  ];
}

// ───────────────────────────── histogram oszacowań z powtórzeń ─────────────────────────────

const NICE_MAX = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000];
const REP_BINS = 25;
export function repsActors(b: Box, reps: SceneData['reps'], ask: number, on: boolean): ActorSpec[] {
  const values = reps ? reps.values : [], truth = reps ? reps.truth : 1;
  const xMax = NICE_MAX.find((m) => m >= 2.5 * Math.max(truth, REQUIRED / 2)) ?? NICE_MAX[NICE_MAX.length - 1];
  const counts = new Array<number>(REP_BINS).fill(0);
  for (const v of values) counts[Math.min(REP_BINS - 1, Math.max(0, Math.floor((v / xMax) * REP_BINS)))]++;
  const yMax = Math.max(4, Math.ceil((Math.max(...counts, 1) * 1.15) / 4) * 4);
  const sx = linearScale([0, xMax], [b.x0, b.x1]), sy = linearScale([0, yMax], [b.y0, b.y1]);
  const w = (b.x1 - b.x0) / REP_BINS;
  const items: BlockItem[] = counts.map((c, i) => {
    const h = Math.max(0.001, sy(c) - b.y0), lo = (i * xMax) / REP_BINS;
    return { key: `r${i}`, pos: vec(sx(lo) + w / 2, b.y0 + h / 2), size: [w * 0.9, h, 0.2], color: 'blue', opacity: fade(on), info: `od ${fmtFixed(lo, 0)} do ${fmtFixed(lo + xMax / REP_BINS, 0)} na milion: ${fmtInt(c)} nagrań${i === REP_BINS - 1 ? ' i więcej' : ''}` };
  });
  const lines: LineSeries[] = [
    { key: 'prawda', points: [vec(sx(Math.min(truth, xMax)), b.y0, 0.1), vec(sx(Math.min(truth, xMax)), b.y1, 0.1)], color: 'accent', width: 3, opacity: fade(on && reps !== null) },
    { key: 'wymaganie', points: [vec(sx(Math.min(REQUIRED, xMax)), b.y0, 0.1), vec(sx(Math.min(REQUIRED, xMax)), b.y1, 0.1)], color: 'ink', width: 2, dashed: true, opacity: fade(on && reps !== null && REQUIRED <= xMax) },
  ];
  const labels: LabelItem[] = [
    { key: 'prawda', pos: vec(sx(Math.min(truth, xMax)) - 0.15, b.y1 - 0.4, 0.1), text: `prawda: ${fmtFixed(truth, truth < 10 ? 2 : 1)}`, anchor: 'right', color: 'accent', opacity: fade(on && reps !== null) },
    { key: 'wymaganie', pos: vec(sx(Math.min(REQUIRED, xMax)) + 0.15, b.y1 - 0.4, 0.1), text: `wymaganie: ${fmtInt(REQUIRED)}`, anchor: 'left', color: 'ink', opacity: fade(on && reps !== null && REQUIRED <= xMax) },
  ];
  return [
    axis('r-os-y', vec(b.x0, b.y0), vec(b.x0, b.y1), axisTicks([0, yMax], 4, fmtInt), 'liczba nagrań', true, fade(on)),
    axis('r-os-x', vec(b.x0, b.y0), vec(b.x1, b.y0), axisTicks([0, xMax], 5, fmtInt), `oszacowanie: klatek ponad ${fmtInt(ask)} ms na milion`, false, fade(on)),
    { kind: 'blocks', id: 'r-slupki', shape: 'box', items },
    { kind: 'lines', id: 'r-linie', series: lines },
    { kind: 'labels', id: 'r-podpisy', items: labels },
  ];
}

// ───────────────────────────── tabela i scena ─────────────────────────────

export function tableOf(rows: Array<[string, string]>): OverlaySpec[] {
  if (rows.length === 0) return [];
  return [{ kind: 'table', id: 'karta', placement: 'corner', columns: ['', 'wartość'], rows: rows.map(([header, text], i) => ({ header, cells: [{ text, strong: i === rows.length - 1 || undefined }] })) }];
}

/** Scena kroków i piaskownicy. */
export function sceneOf(d: SceneData, L: Layers, caption: string): SceneSpec {
  return {
    camera: CAM,
    actors: [
      ...histActors(HIST_BOX, d.rec, d.threshold, L.split, L.thr, d.ask, L.ask),
      ...survActors(SURV_BOX, d, L),
      ...excessActors(SURV_BOX, d.excess, d.threshold, L.excess),
      ...repsActors(SURV_BOX, d.reps, d.ask, L.reps),
    ],
    overlays: tableOf(d.rows),
    caption,
  };
}

/** Scena pułapek: tylko wykres szansy przekroczenia. */
export function trapSceneOf(d: SceneData, L: Layers, caption: string): SceneSpec {
  return { camera: CAM_TRAP, actors: survActors(SURV_BOX_TRAP, d, L), overlays: tableOf(d.rows), caption };
}

