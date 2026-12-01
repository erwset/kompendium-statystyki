/**
 * Lekcja 2.11 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna): oś pozioma „czas klatki”, nad nią słupki (klocki-kolumny),
 * gładka krzywa gęstości (`ink`), zacieniowane pole pod krzywą (`orangeSoft`) i znaczniki (`accent`).
 * Każdy obraz ma tę samą listę aktorów (stałe id), więc silnik płynnie przechodzi między krokami,
 * a animacje kroków mogą je mieszać bez skoków.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { MS_PER_S, binDensity, binFrac, fracDigits, height, type Bins } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const klatek = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
/** Milisekundy bez zbędnych zer: „20 ms”, „19,995 ms”. */
export const ms = (x: number, d = 3): string => `${fmtNum(x, d)} ms`;
/** Przedział: „15–20 ms”. */
export const rangeMs = (a: number, b: number, d = 3): string => `${fmtNum(a, d)}–${fmtNum(b, d)} ms`;
/** Część klatek k / n zapisana dokładnie (przy n = 10 000 — cztery miejsca). */
export const fracText = (k: number, n: number): string => fmtFixed(k / n, fracDigits(n));
/** Gęstość i pole: cztery miejsca. */
export const f4 = (x: number): string => fmtFixed(x, 4);
/** Pole pod krzywą z trzema miejscami (jak w specyfikacji: 0,375). */
export const f3 = (x: number): string => fmtFixed(x, 3);

// ───────────────────────────── układ ─────────────────────────────

export interface Frame {
  x0: number;
  x1: number;
  /** Podstawa (oś pozioma) i wysokość obszaru wykresu. */
  y0: number;
  h: number;
}

/** Kroki i piaskownica (ok. 684 × 631 px), pułapki (ok. 667 × 450), zadania (ok. 624 × 470). */
export const CAM_MAIN: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.8, viewWidth: 23.4 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.6, viewWidth: 23.4 };

export const MAIN: Frame = { x0: -7.4, x1: 10.6, y0: -7.8, h: 11.6 };
export const TRAP: Frame = { x0: -7.4, x1: 10.6, y0: -5.0, h: 7.0 };
export const TASK: Frame = { x0: -7.4, x1: 10.6, y0: -5.6, h: 7.6 };
/** Wiersze odczytów nad wykresem (wysokość nad szczytem obszaru). */
export const ROW1 = 2.0;
export const ROW2 = 3.15;

export const xScale = (f: Frame, dom: [number, number]) => linearScale(dom, [f.x0, f.x1]);
/** Wysokość w jednostkach sceny dla wartości v przy szczycie osi `top` (przycięta do obszaru). */
export const yOf = (f: Frame, top: number, v: number): number => Math.min(f.h * 1.04, Math.max(0, (v / top) * f.h));

export type Unit = 'ms' | 's';

/** Podpis wartości osi czasu w wybranej jednostce. */
export const timeText = (x: number, unit: Unit): string => (unit === 'ms' ? fmtNum(x, 3) : fmtNum(x / MS_PER_S, 6));

/** Kreski osi czasu: co 5 ms na całej osi, co 0,5 ms w powiększeniu. */
export function xTicks(dom: [number, number], unit: Unit): AxisTick[] {
  const [lo, hi] = dom;
  return niceTicks(lo, hi, 8).map((v) => ({ t: (v - lo) / (hi - lo), label: timeText(v, unit) }));
}

export function xAxis(f: Frame, dom: [number, number], unit: Unit = 'ms'): ActorSpec {
  return { kind: 'axis', id: 'os-x', from: [f.x0, f.y0, 0], to: [f.x1, f.y0, 0], ticks: xTicks(dom, unit), title: `czas klatki [${unit}]` };
}

export interface YAxisLook {
  top: number;
  title: string;
  fmt: (v: number) => string;
  opacity?: number;
}

export function yAxis(f: Frame, id: string, look: YAxisLook | null): ActorSpec {
  if (!look || !(look.top > 0)) return { kind: 'axis', id, from: [f.x0, f.y0, 0], to: [f.x0, f.y0 + f.h, 0], ticks: [], tickDir: [-1, 0, 0], opacity: 0 };
  const ticks = niceTicks(0, look.top, 5)
    .filter((v) => v <= look.top + 1e-12)
    .map((v) => ({ t: v / look.top, label: look.fmt(v) }));
  return { kind: 'axis', id, from: [f.x0, f.y0, 0], to: [f.x0, f.y0 + f.h, 0], ticks, title: look.title, tickDir: [-1, 0, 0], opacity: look.opacity ?? 1 };
}

// ───────────────────────────── osie pionowe: trzy odczyty jednej wysokości ─────────────────────────────

export type YMode = 'liczebnosc' | 'czesc' | 'gestosc';

/** Tytuł osi pionowej w danym trybie (jednostka czasu w gęstości). */
export function yTitle(mode: YMode, unit: Unit = 'ms', irregular = false): string {
  if (mode === 'liczebnosc') return 'liczba klatek';
  if (mode === 'czesc') return 'część klatek';
  return irregular ? `gęstość (na 1 ${unit})` : `część klatek na 1 ${unit} (gęstość)`;
}

/** Podpis kreski osi pionowej. */
export function yFmt(mode: YMode): (v: number) => string {
  return mode === 'liczebnosc' ? (v) => fmtInt(v) : (v) => fmtNum(v, 4);
}

/** Wartość słupka w danym trybie: liczba, część albo gęstość (gęstość w jednostce `unit`). */
export function barValue(b: Bins, k: number, mode: YMode, unit: Unit = 'ms'): number {
  if (mode === 'liczebnosc') return b.counts[k];
  if (mode === 'czesc') return binFrac(b, k);
  return binDensity(b, k) * (unit === 's' ? MS_PER_S : 1);
}

// ───────────────────────────── słupki, krzywa, pole ─────────────────────────────

export interface BarLook {
  color: (k: number) => Color;
  opacity?: number;
  info?: (k: number) => string;
  tags?: (k: number) => string[];
}

/** Słupki-klocki (jeden klocek na koszyk), przycięte do dziedziny osi. */
export function barItems(b: Bins, f: Frame, dom: [number, number], top: number, value: (k: number) => number, look: BarLook, prefix: string, share = 0.9): BlockItem[] {
  const x = xScale(f, dom);
  const out: BlockItem[] = [];
  for (let k = 0; k + 1 < b.edges.length; k++) {
    const e0 = Math.max(dom[0], b.edges[k]);
    const e1 = Math.min(dom[1], b.edges[k + 1]);
    if (!(e1 > e0)) continue;
    const hgt = yOf(f, top, value(k));
    if (hgt <= 0) continue;
    const w = (x(e1) - x(e0)) * share;
    out.push({
      key: `${prefix}${k}`,
      pos: [(x(e0) + x(e1)) / 2, f.y0 + hgt / 2, 0.05],
      size: [w, hgt, 0.2],
      color: look.color(k),
      opacity: look.opacity,
      tags: look.tags ? look.tags(k) : ['slupki'],
      info: look.info ? look.info(k) : `koszyk ${rangeMs(b.edges[k], b.edges[k + 1])}: ${klatek(b.counts[k])}`,
    });
  }
  return out;
}

/** Punkty krzywej gęstości (stała liczba punktów — linie w animacji mieszają się punkt po punkcie). */
export function curvePoints(f: Frame, dom: [number, number], top: number, scale = 1, n = 240): Vec3[] {
  const x = xScale(f, dom);
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const v = dom[0] + ((dom[1] - dom[0]) * i) / (n - 1);
    pts.push([x(v), f.y0 + yOf(f, top, height(v) * scale), 0.3]);
  }
  return pts;
}

export function curveSeries(f: Frame, dom: [number, number], top: number, scale = 1, opacity = 1): LineSeries {
  return { key: 'krzywa', points: curvePoints(f, dom, top, scale), color: 'ink', width: 2.5, opacity, tags: ['krzywa'] };
}

/** Pole pod krzywą nad [a, b]: wąskie paski pod krzywą (bardzo wąskie pole zostaje widoczne jako kreska). */
export function areaItems(f: Frame, dom: [number, number], top: number, a: number, b: number, color: Color, prefix: string, scale = 1, tag = 'pole', opacity = 1): BlockItem[] {
  const lo = Math.max(dom[0], Math.min(a, b));
  const hi = Math.min(dom[1], Math.max(a, b));
  if (!(hi > lo)) return [];
  const x = xScale(f, dom);
  const span = x(hi) - x(lo);
  const n = Math.max(1, Math.min(60, Math.ceil(span / 0.15)));
  const minW = 0.07;
  const out: BlockItem[] = [];
  for (let i = 0; i < n; i++) {
    const v = lo + ((hi - lo) * (i + 0.5)) / n;
    const hgt = yOf(f, top, height(v) * scale);
    if (hgt <= 0) continue;
    const w = Math.max(span / n, n === 1 ? minW : 0);
    out.push({ key: `${prefix}${i}`, pos: [x(lo) + (span * (i + 0.5)) / n, f.y0 + hgt / 2, -0.2], size: [w, hgt, 0.1], color, opacity, tags: [tag] });
  }
  return out;
}

/** Pionowa kreska od osi do góry obszaru (albo do wysokości `upTo`). */
export function vline(key: string, f: Frame, dom: [number, number], at: number, color: Color, opts: { dashed?: boolean; upTo?: number; width?: number; tag?: string; opacity?: number } = {}): LineSeries {
  const x = xScale(f, dom)(at);
  return {
    key,
    points: [
      [x, f.y0, 0.35],
      [x, f.y0 + (opts.upTo ?? f.h), 0.35],
    ],
    color,
    width: opts.width ?? 2,
    dashed: opts.dashed,
    opacity: opts.opacity,
    tags: opts.tag ? [opts.tag] : undefined,
  };
}

export function label(key: string, x: number, y: number, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos: [x, y, 0.4], text, style: 'value', ...extra };
}

/** Odczyt w pasie nad wykresem: lewy albo prawy, wiersz 1 albo 2. */
export function bandLabel(f: Frame, key: string, side: 'left' | 'right', row: 1 | 2, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return label(key, side === 'left' ? f.x0 : f.x1, f.y0 + f.h + (row === 1 ? ROW1 : ROW2), text, { anchor: side, ...extra });
}

// ───────────────────────────── cała scena ─────────────────────────────

export interface PlotOptions {
  camera: CameraSpec;
  f: Frame;
  dom: [number, number];
  unit?: Unit;
  /** Główna oś pionowa i druga (do przenikania przy zmianie podziałki); null — schowana. */
  axisY: YAxisLook | null;
  axisG?: YAxisLook | null;
  area?: BlockItem[];
  bars?: BlockItem[];
  curve?: LineSeries[];
  marks?: LineSeries[];
  labels?: LabelItem[];
  caption: string;
}

/** Stała lista aktorów: te same id w każdym obrazie lekcji. */
export function plotScene(o: PlotOptions): SceneSpec {
  return {
    camera: o.camera,
    actors: [
      xAxis(o.f, o.dom, o.unit ?? 'ms'),
      yAxis(o.f, 'os-y', o.axisY),
      yAxis(o.f, 'os-g', o.axisG ?? null),
      { kind: 'blocks', id: 'pole', shape: 'box', items: o.area ?? [] },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: o.bars ?? [] },
      { kind: 'lines', id: 'krzywa', series: o.curve ?? [] },
      { kind: 'lines', id: 'znaczniki', series: o.marks ?? [] },
      { kind: 'labels', id: 'podpisy', items: o.labels ?? [] },
    ],
    caption: o.caption,
  };
}

/** Zamienia aktora o danym id (klatki animacji). */
export function replaceActor(spec: SceneSpec, actor: ActorSpec): SceneSpec {
  return { ...spec, actors: spec.actors.map((a) => (a.id === actor.id ? actor : a)) };
}

export function actorOf<K extends ActorSpec['kind']>(spec: SceneSpec, id: string, kind: K): Extract<ActorSpec, { kind: K }> | undefined {
  const a = spec.actors.find((x) => x.id === id);
  return a && a.kind === kind ? (a as Extract<ActorSpec, { kind: K }>) : undefined;
}
