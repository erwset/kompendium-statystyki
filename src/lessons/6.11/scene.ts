/**
 * Lekcja 6.11 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna): histogram danych (niebieskie słupki, wysokość = gęstość, czyli udział
 * pomiarów w koszyku / szerokość koszyka), na nim krzywe: pomarańczowa — dopasowanie metodą momentów, szara
 * przerywana — dopasowanie największą wiarygodnością, cienka przerywana w kolorze osi — prawdziwy rozkład.
 * Odstający pomiar to pomarańczowy klocek na drugim, krótkim odcinku osi (za przerwą „≈”).
 * Tabela w rogu: liczby z danych obok liczb krzywej. Pod osią legenda kolorów.
 * Id aktorów są stałe (puste listy, gdy czegoś nie ma), więc przejścia między krokami są płynne.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { betaDist, gammaDist, type ContinuousDistribution } from '../../stats/dist';
import { FIT, LOAD_AXIS, LOAD_BIN, SHARE_AXIS, SHARE_BIN, TRUE_A, TRUE_B, TRUE_SCALE, TRUE_SHAPE } from './model';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

export const doczytow = (n: number): string => fmtCount(n, 'doczyt', 'doczyty', 'doczytów');
export const pomiarow = (n: number): string => fmtCount(n, 'pomiar', 'pomiary', 'pomiarów');
export const uzytkownikow = (n: number): string => fmtCount(n, 'użytkownik', 'użytkownicy', 'użytkowników');
export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const f3 = (x: number): string => fmtFixed(x, 3);
export const sec = (x: number, d = 2): string => `${fmtFixed(x, d)} s`;
export const pct1 = (x: number): string => `${fmtFixed(100 * x, 1)}%`;
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── układ ─────────────────────────────

export interface Layout {
  cam: CameraSpec;
  /** Ramka wykresu. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Wysokość pierwszego wiersza legendy. */
  legendY: number;
  /** Odstęp wierszy legendy. */
  legendGap: number;
}

const cam = (vh: number, vw = 23.4): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: vh, viewWidth: vw });

/** Kroki i piaskownica (684 × 631 px). */
export const L_STEPS: Layout = { cam: cam(21.6), x0: -10, x1: 10.6, y0: -5.6, y1: 4.6, legendY: -8.5, legendGap: 0.75 };
/** Pułapki (667 × 450 px). */
export const L_TRAP: Layout = { cam: cam(15.8), x0: -10, x1: 10.6, y0: -3.9, y1: 3.0, legendY: -6.05, legendGap: 0.72 };

// ───────────────────────────── opis obrazu ─────────────────────────────

export type CurveKey = 'fit' | 'mle' | 'prawda';

export interface Look {
  /** 'czas' — doczyty w sekundach (oś 0–10 s), 'udzial' — udziały 0–1. */
  kind: 'czas' | 'udzial';
  data: ArrayLike<number>;
  /** Oś danych i szerokość koszyka. */
  axis: [number, number];
  bin: number;
  axisTitle: string;
  /** Odstający pomiar (klocek za przerwą osi) albo null. */
  outlier: number | null;
  /** Krzywe (null = brak); opacity do animacji. */
  curves: Partial<Record<CurveKey, ContinuousDistribution | null>>;
  /** Górna granica osi gęstości. */
  yMax: number;
  table: OverlaySpec | null;
  caption: string;
  /** Krycie klocka odstającego (animacja). */
  outlierOpacity?: number;
  /** Inny opis pomarańczowej krzywej w legendzie (np. krzywa z suwaków). */
  fitLegend?: string;
  /** 0…1: jak bardzo oś jest już rozcięta na dwa odcinki (animacja; domyślnie 1). */
  split?: number;
}

const COLORS: Record<CurveKey, { color: 'orange' | 'neutral' | 'ink'; width: number; dashed: boolean; legend: string; tag: string }> = {
  fit: { color: 'orange', width: 3, dashed: false, legend: 'pomarańczowa linia: metoda momentów', tag: 'krzywa' },
  mle: { color: 'neutral', width: 2.4, dashed: true, legend: 'szara przerywana: największa wiarygodność', tag: 'mle' },
  prawda: { color: 'ink', width: 1.3, dashed: true, legend: 'cienka przerywana: prawdziwy rozkład', tag: 'prawda' },
};

/** Punkty krzywej (stała liczba punktów — animacje nie przebudowują geometrii). */
export const CURVE_POINTS = 161;

/** Położenie poziome: pierwszy odcinek osi = dane, drugi (za przerwą) = okolica odstającego pomiaru. */
export function xMapOf(L: Layout, axis: [number, number], outlier: number | null, split = 1): { x: (v: number) => number; xa: number; xb: number; seg2: [number, number] | null } {
  if (outlier === null) return { x: linearScale(axis, [L.x0, L.x1]), xa: L.x1, xb: L.x1, seg2: null };
  const w = L.x1 - L.x0;
  const xa = L.x1 - split * 0.2 * w;
  const xb = L.x1 - Math.max(0.05, split * 0.13 * w);
  const seg2: [number, number] = [Math.floor(outlier) - 1, Math.floor(outlier) + 1];
  const a = linearScale(axis, [L.x0, xa]);
  const b = linearScale(seg2, [xb, L.x1]);
  return { x: (v) => (v <= axis[1] ? a(v) : b(v)), xa, xb, seg2 };
}

/** Liczby w koszykach histogramu (koszyk domknięty z lewej, ostatni z obu stron). */
export function binCountsOf(data: ArrayLike<number>, axis: [number, number], bin: number): number[] {
  const k = Math.round((axis[1] - axis[0]) / bin);
  const out = new Array<number>(k).fill(0);
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (!(v >= axis[0] && v <= axis[1])) continue;
    out[Math.min(k - 1, Math.floor((v - axis[0]) / bin + 1e-9))]++;
  }
  return out;
}

/** Najwyższy słupek gęstości. */
export function histPeak(data: ArrayLike<number>, axis: [number, number], bin: number, n: number = data.length): number {
  return Math.max(...binCountsOf(data, axis, bin)) / (n * bin);
}

/** Okrągła górna granica osi gęstości. */
export function niceMax(v: number): number {
  const step = v > 2 ? 0.5 : v > 0.8 ? 0.2 : 0.1;
  return Math.ceil((v * 1.08) / step) * step;
}

function curvePoints(d: ContinuousDistribution, look: Look, x: (v: number) => number, y: (v: number) => number): { pts: Vec3[]; clipped: boolean } {
  const [a, b] = look.axis;
  const pts: Vec3[] = [];
  let clipped = false;
  for (let i = 0; i < CURVE_POINTS; i++) {
    const v = a + ((b - a) * Math.max(i, 0.15)) / (CURVE_POINTS - 1);
    const dv = Math.min(b - 1e-6, v);
    let h = d.pdf(dv);
    if (!Number.isFinite(h) || h > look.yMax) {
      clipped = clipped || h > look.yMax * 1.001;
      h = look.yMax;
    }
    pts.push([x(dv), y(h), 0.05]);
  }
  return { pts, clipped };
}

export function scene(L: Layout, look: Look): SceneSpec {
  const n = look.data.length + (look.outlier === null ? 0 : 1);
  const split = look.split ?? 1;
  const { x, xa, xb, seg2 } = xMapOf(L, look.axis, look.outlier, split);
  const y = linearScale([0, look.yMax], [L.y0, L.y1]);
  const step = (xa - L.x0) / ((look.axis[1] - look.axis[0]) / look.bin);
  const unit = look.kind === 'czas' ? ' s' : '';
  const fmtV = (v: number): string => fmtFixed(v, 2);

  // słupki
  const bars: BlockItem[] = [];
  binCountsOf(look.data, look.axis, look.bin).forEach((c, i) => {
    if (c === 0) return;
    const h = y(c / (n * look.bin)) - L.y0;
    const lo = look.axis[0] + i * look.bin;
    bars.push({
      key: `b${i}`,
      pos: [L.x0 + (i + 0.5) * step, L.y0 + h / 2, 0],
      size: [step * 0.9, Math.max(h, 0.02), 0.05],
      color: 'blue',
      tags: ['dane'],
      info: `${fmtV(lo)}–${fmtV(lo + look.bin)}${unit}: ${look.kind === 'czas' ? doczytow(c) : uzytkownikow(c)}`,
    });
  });
  const odd: BlockItem[] = [];
  const labels: LabelItem[] = [];
  if (look.outlier !== null) {
    const h = y(1 / (n * look.bin)) - L.y0;
    const op = look.outlierOpacity ?? 1;
    odd.push({ key: 'odstajacy', pos: [x(look.outlier), L.y0 + h / 2, 0], size: [step * 0.9, h, 0.05], color: 'orange', opacity: op, tags: ['odstajacy'], info: `zerwany doczyt: ${sec(look.outlier, 1)}` });
    labels.push({ key: 'odstajacy', pos: [x(look.outlier) + step, L.y0 + h + 0.45, 0], text: `zerwany doczyt ${sec(look.outlier, 0)}`, color: 'orange', anchor: 'right', opacity: op, tags: ['odstajacy'] });
    labels.push({ key: 'przerwa', pos: [(xa + xb) / 2, L.y0, 0], text: '≈', style: 'muted', keepLit: true, opacity: split });
  }

  // krzywe
  const series: LineSeries[] = [];
  const legend: Array<{ key: string; text: string; color: 'blue' | 'orange' | 'neutral' | 'ink' }> = [{ key: 'dane', text: look.kind === 'czas' ? 'niebieskie słupki: zmierzone doczyty' : 'niebieskie słupki: udziały użytkowników', color: 'blue' }];
  let clipped = false;
  for (const k of ['prawda', 'mle', 'fit'] as CurveKey[]) {
    const d = look.curves[k];
    const c = COLORS[k];
    if (!d) {
      series.push({ key: k, points: [], color: c.color, width: c.width, dashed: c.dashed, tags: [c.tag] });
      continue;
    }
    const cp = curvePoints(d, look, x, y);
    if (k === 'fit') clipped = cp.clipped;
    series.push({ key: k, points: cp.pts, color: c.color, width: c.width, dashed: c.dashed, tags: [c.tag] });
    legend.push({ key: k, text: k === 'fit' && look.fitLegend ? look.fitLegend : c.legend, color: c.color });
  }
  if (clipped) labels.push({ key: 'poza', pos: [x(look.axis[0]) + 0.35, L.y1 - 0.3, 0], text: 'pomarańczowa krzywa wychodzi tu poza wykres', color: 'orange', anchor: 'left', style: 'muted', tags: ['krzywa'] });

  // legenda: dwie kolumny
  legend.forEach((it, i) => {
    labels.push({ key: `legenda-${it.key}`, pos: [L.x0 - 0.4 + (i % 2) * 10.8, L.legendY - Math.floor(i / 2) * L.legendGap, 0], text: it.text, color: it.color, anchor: 'left', style: 'muted', keepLit: true });
  });

  // osie
  const yTicks = axisTicks([0, look.yMax], 4, (v) => fmtNum(v, 1));
  const xTicks = axisTicks(look.axis, look.kind === 'czas' ? 6 : 5, (v) => fmtNum(v, 1));
  const axes: AxisSpec[] = [
    { kind: 'axis', id: 'os-y', from: [L.x0, L.y0, 0], to: [L.x0, L.y1, 0], ticks: yTicks, tickDir: [-1, 0, 0], title: 'gęstość' },
    { kind: 'axis', id: 'os-x', from: [L.x0, L.y0, 0], to: [xa, L.y0, 0], ticks: xTicks, title: look.axisTitle },
    seg2
      ? { kind: 'axis', id: 'os-x2', from: [xb, L.y0, 0], to: [L.x1, L.y0, 0], ticks: [{ t: 0.5, label: fmtInt(look.outlier as number) }], opacity: split }
      : { kind: 'axis', id: 'os-x2', from: [L.x1 - 0.05, L.y0, 0], to: [L.x1, L.y0, 0], ticks: [], opacity: 0 },
  ];
  const actors: ActorSpec[] = [
    ...axes,
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'odstajacy', shape: 'box', items: odd },
    { kind: 'lines', id: 'krzywe', series },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: L.cam, actors, ...(look.table ? { overlays: [look.table] } : {}), caption: look.caption };
}

// ───────────────────────────── tabela ─────────────────────────────

export interface Cell {
  text: string;
  strong?: boolean;
  tag?: string;
}

export function table(title: string, columns: string[], rows: Array<{ header: string; cells: Cell[] }>): OverlaySpec {
  return { kind: 'table', id: 'tabela', title, placement: 'corner', columns: ['', ...columns], rows };
}

// ───────────────────────────── wysokość osi gęstości ─────────────────────────────

/** Oś gęstości doczytów: nad najwyższym słupkiem i szczytami prawdziwej i dopasowanej krzywej (stała w krokach). */
export function yLoad(load: ArrayLike<number>): number {
  const truth = gammaDist(TRUE_SHAPE, TRUE_SCALE);
  const fit = gammaDist(FIT.shape, FIT.scale);
  return niceMax(Math.max(histPeak(load, LOAD_AXIS, LOAD_BIN), truth.pdf((TRUE_SHAPE - 1) * TRUE_SCALE), fit.pdf((FIT.shape - 1) * FIT.scale)));
}

/** Oś gęstości udziałów. */
export function yShare(share: ArrayLike<number>): number {
  return niceMax(Math.max(histPeak(share, SHARE_AXIS, SHARE_BIN), betaDist(TRUE_A, TRUE_B).pdf((TRUE_A - 1) / (TRUE_A + TRUE_B - 2))));
}
