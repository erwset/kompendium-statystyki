/**
 * Lekcja 3.14 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna), trzy panele (kroki i piaskownica):
 *   - góra-lewo: SIATKA UŻYTKOWNIKÓW 40 × 25, jeden klocek na osobę; odejście = klocek gaśnie (w dniu odejścia pomarańczowy);
 *   - dół-lewo: KRZYWA PRZETRWANIA, oś x dni 0–90, oś y odsetek pozostałych; schodki z danych `blue`, model `ink`,
 *     wykładniczy o tej samej medianie przerywany `muted`, znaczniki `accent`;
 *   - prawa: SŁUPKI RYZYKA DNIA (dni 1–60), słupki z danych `orange`, krzywa modelu `ink`.
 * Wszyscy aktorzy są w każdym obrazie (czasem pusto), żeby przejścia i animacje nie migały.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { COLS, HAZ_DAYS, MIN_RISK, ROWS, dayOf, hazData, isTourist, lifeOf, survData } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
export const osob = (n: number): string => fmtCount(n, 'osoba', 'osoby', 'osób');
/** Przypadki zależne: „w 30 dniach”, „z 245 osób”. */
export const dniach = (n: number): string => fmtCountCase(n, 'dniu', 'dniach');
export const osobGen = (n: number): string => fmtCountCase(n, 'osoby', 'osób');
/** Procent z jednym miejscem po przecinku („30,1%”) — dla liczb ze wzoru. */
export const pct1 = (x: number): string => fmtPct(x, 1);
export const p3 = (x: number): string => fmtFixed(x, 3);
export const p4 = (x: number): string => fmtFixed(x, 4);
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── układ ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
}

/** Kroki i piaskownica (obszar ok. 684 × 631 px). */
export const STEP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.4, viewWidth: 23.2 };
export const GRID_BOX = { x0: -10.6, x1: 0.2, top: 8.8 };
export const SURV_BOX: Box = { x0: -8.4, x1: 0.2, y0: -8.2, h: 8.6 };
export const HAZ_BOX: Box = { x0: 3.8, x1: 11.0, y0: -8.2, h: 15.4 };
const LEFT = -11.2;
const TITLE_Y = 10.2;
const LEGEND_Y = 9.5;

const ticksEvery = (max: number, step: number, fmt: (v: number) => string = fmtInt): AxisTick[] =>
  Array.from({ length: Math.floor(max / step) + 1 }, (_, k) => ({ t: (k * step) / max, label: fmt(k * step) }));
const pctTick = (v: number): string => `${fmtInt(v)}%`;

// ───────────────────────────── siatka użytkowników ─────────────────────────────

export interface GridLook {
  /** Czasy odejścia (dni) wszystkich osób; pokazane są pierwsze COLS × ROWS. */
  times: ArrayLike<number>;
  /** Dwa odcienie niebieskiego: turyści jaśniejsi (pułapka 1). */
  groups?: boolean;
  /** Dzień, do którego klocki zgasły. */
  day: number;
  /** Klocki osób, które odchodzą w dniach (od, do], świecą na pomarańczowo (w dniu odejścia albo z wyprzedzeniem). */
  hot?: [number, number] | null;
  opacity?: number;
}

export function gridActor(box: { x0: number; x1: number; top: number }, o: GridLook, id = 'siatka'): ActorSpec {
  const pitch = (box.x1 - box.x0) / COLS;
  const items: BlockItem[] = [];
  const n = Math.min(o.times.length, COLS * ROWS);
  for (let i = 0; i < n; i++) {
    const d = dayOf(o.times[i]);
    const present = d > o.day;
    const hot = o.hot ? d > o.hot[0] && d <= o.hot[1] : false;
    const color: Color = hot ? 'orange' : present ? (o.groups && isTourist(i) ? 'blueSoft' : 'blue') : 'muted';
    items.push({
      key: i,
      pos: [box.x0 + ((i % COLS) + 0.5) * pitch, box.top - (Math.floor(i / COLS) + 0.5) * pitch, 0],
      size: [pitch * 0.82, pitch * 0.82, 0.1],
      color,
      opacity: (present || hot ? 1 : 0.55) * (o.opacity ?? 1),
      tags: [hot ? 'odchodzi' : present ? 'obecni' : 'odeszli'],
    });
  }
  return { kind: 'blocks', id, shape: 'box', items };
}

// ───────────────────────────── krzywa przetrwania ─────────────────────────────

export interface Mark {
  key: string;
  /** Dzień (oś x), na którym stoi znacznik. */
  day: number;
  text: string;
  /** Rząd podpisu od góry wykresu (0 najwyżej). */
  row: number;
  /** Wysokość punktu 0…1; domyślnie z modelu. */
  y?: number;
  tag?: string;
}

export interface SurvLook {
  xMax: number;
  xTitle: string;
  xStep: number;
  /** Dane (czasy odejścia w dniach) i dzień, do którego schodki już opadły. */
  times?: ArrayLike<number> | null;
  upTo?: number;
  dataOpacity?: number;
  /** Okno obserwacji: schodki urwane w tym dniu, dalej podpis „dalej nie wiemy”. */
  window?: number | null;
  model?: ((t: number) => number) | null;
  /** Wykładniczy o tej samej medianie — przerywany `muted`. */
  ref?: ((t: number) => number) | null;
  marks?: Mark[];
  opacity?: number;
}

const CURVE_N = 120;

export function survActors(box: Box, o: SurvLook | null, id = ''): { actors: ActorSpec[]; labels: LabelItem[] } {
  const op = o ? (o.opacity ?? 1) : 0;
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const dots: BlockItem[] = [];
  let xTicks: AxisTick[] = [];
  let yTicks: AxisTick[] = [];
  if (o) {
    const X = (t: number): number => box.x0 + (Math.min(o.xMax, Math.max(0, t)) / o.xMax) * (box.x1 - box.x0);
    const Y = (p: number): number => box.y0 + box.h * Math.min(1, Math.max(0, p));
    // próbki gęściej przy zerze: model Weibulla z kształtem < 1 opada tam bardzo stromo
    const curve = (f: (t: number) => number, z: number): Vec3[] =>
      Array.from({ length: CURVE_N + 1 }, (_, k) => {
        const t = o.xMax * (k / CURVE_N) ** 2;
        return [X(t), Y(f(t)), z] as Vec3;
      });
    if (o.ref) series.push({ key: `${id}ref`, points: curve(o.ref, 0.45), color: 'muted', width: 2, dashed: true, opacity: op, tags: ['wykladniczy'] });
    if (o.model) series.push({ key: `${id}model`, points: curve(o.model, 0.5), color: 'ink', width: 2, opacity: op, tags: ['model'] });
    if (o.times) {
      const life = lifeOf(o.times);
      const upTo = o.upTo ?? o.xMax;
      const last = o.window ? Math.min(o.window, o.xMax) : o.xMax;
      const pts: Vec3[] = [[X(0), Y(1), 0.55]];
      for (let d = 1; d <= last; d++) pts.push([X(d), Y(survData(life, Math.min(d - 1, upTo))), 0.55], [X(d), Y(survData(life, Math.min(d, upTo))), 0.55]);
      series.push({ key: `${id}dane`, points: pts, color: 'blue', width: 3, opacity: (o.dataOpacity ?? 1) * op, tags: ['dane'] });
      if (o.window) {
        const x = X(last);
        series.push({ key: `${id}okno`, points: [[x, box.y0, 0.4], [x, box.y0 + box.h, 0.4]], color: 'muted', width: 2, dashed: true, opacity: op, tags: ['dane'] });
        labels.push(label(`${id}okno`, [x + 0.12, box.y0 + box.h * 0.6, 0], 'dalej nie wiemy', { style: 'muted', anchor: 'left', opacity: op, tags: ['dane'] }));
      }
    }
    for (const m of o.marks ?? []) {
      const x = X(m.day);
      const yv = m.y ?? (o.model ? o.model(m.day) : o.times ? survData(lifeOf(o.times), m.day) : 0.5);
      series.push({ key: `${id}z-${m.key}`, points: [[x, box.y0, 0.6], [x, Y(yv), 0.6]], color: 'accent', width: 2.5, dashed: true, opacity: op, tags: [m.tag ?? m.key] });
      dots.push({ key: `${id}${m.key}`, pos: [x, Y(yv), 0.7], size: 0.34, color: 'accent', opacity: op, tags: [m.tag ?? m.key] });
      const right = x > box.x0 + (box.x1 - box.x0) * 0.62;
      labels.push(label(`${id}z-${m.key}`, [right ? x - 0.15 : x + 0.15, box.y0 + box.h - 0.45 - m.row * 0.85, 0], m.text, { style: 'value', color: 'accent', anchor: right ? 'right' : 'left', tags: [m.tag ?? m.key], opacity: op }));
    }
    xTicks = ticksEvery(o.xMax, o.xStep);
    yTicks = axisTicks([0, 100], 4, pctTick);
  }
  const actors: ActorSpec[] = [
    { kind: 'lines', id: `${id}krzywa`, series },
    { kind: 'blocks', id: `${id}punkty`, shape: 'sphere', items: dots },
    { kind: 'axis', id: `${id}os-x-p`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: xTicks, title: o ? o.xTitle : undefined, opacity: op },
    { kind: 'axis', id: `${id}os-y-p`, from: [box.x0 - 0.3, box.y0, 0], to: [box.x0 - 0.3, box.y0 + box.h, 0], ticks: yTicks, tickDir: [-1, 0, 0], title: o ? 'pozostali (%)' : undefined, opacity: op },
  ];
  return { actors, labels };
}

// ───────────────────────────── słupki ryzyka dnia ─────────────────────────────

export interface HazLook {
  times?: ArrayLike<number> | null;
  /** Słupki z danych dla dni 1…upTo. */
  upTo?: number;
  model?: ((d: number) => number) | null;
  /** Poziome linie (pułapka 1): ryzyko każdej grupy osobno. */
  lines?: Array<{ key: string; value: number; color: Color; text: string }>;
  /** Oś pionowa 0…top (w procentach). */
  top: number;
  /** Podpisy „dzień d” nad słupkami (kroki). */
  marks?: Array<{ day: number; text: string }>;
  opacity?: number;
}

/** Oś ryzyka: co najmniej 25%, w górę do pełnych 5 punktów procentowych. */
export const hazTop = (maxFraction: number): number => Math.min(100, Math.max(25, Math.ceil((100 * maxFraction) / 5) * 5));

export function hazActors(box: Box, o: HazLook | null, id = ''): { actors: ActorSpec[]; labels: LabelItem[] } {
  const op = o ? (o.opacity ?? 1) : 0;
  const bars: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  let xTicks: AxisTick[] = [];
  let yTicks: AxisTick[] = [];
  if (o) {
    const pitch = (box.x1 - box.x0) / HAZ_DAYS;
    const X = (d: number): number => box.x0 + d * pitch;
    const Y = (f: number): number => box.y0 + Math.min(box.h, (box.h * 100 * f) / o.top);
    const life = o.times ? lifeOf(o.times) : null;
    if (life) {
      for (let d = 1; d <= Math.min(o.upTo ?? HAZ_DAYS, HAZ_DAYS); d++) {
        const h = hazData(life, d);
        if (h === null || life.remain[d - 1] < MIN_RISK || h <= 0) continue;
        const hgt = Y(h) - box.y0;
        bars.push({ key: d, pos: [X(d - 0.5), box.y0 + hgt / 2, 0], size: [pitch * 0.8, hgt, 0.2], color: 'orange', opacity: op, tags: ['ryzyko'], info: `dzień ${fmtInt(d)}: ${fmtInt(life.left[d])} z ${fmtInt(life.remain[d - 1])}` });
      }
    }
    if (o.model) {
      const f = o.model;
      series.push({ key: `${id}model`, points: Array.from({ length: HAZ_DAYS }, (_, k) => [X(k + 0.5), Y(f(k + 1)), 0.5] as Vec3), color: 'ink', width: 2, opacity: op, tags: ['model'] });
    }
    for (const l of o.lines ?? []) {
      series.push({ key: `${id}l-${l.key}`, points: [[box.x0, Y(l.value), 0.5], [box.x1, Y(l.value), 0.5]], color: l.color, width: 2.5, opacity: op, tags: [l.key] });
      labels.push(label(`${id}l-${l.key}`, [box.x1, Y(l.value) + 0.4, 0], l.text, { style: 'value', color: l.color, anchor: 'right', tags: [l.key], opacity: op }));
    }
    for (const m of o.marks ?? []) {
      const base = o.model ? o.model(m.day) : life ? (hazData(life, m.day) ?? 0) : 0;
      const right = m.day > HAZ_DAYS * 0.6;
      labels.push(label(`${id}d-${m.day}`, [X(m.day - 0.5) + (right ? -0.12 : 0.12), Y(base) + 0.55, 0], m.text, { style: 'value', color: 'accent', anchor: right ? 'right' : 'left', opacity: op }));
    }
    xTicks = ticksEvery(HAZ_DAYS, 10);
    yTicks = axisTicks([0, o.top], 5, pctTick);
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${id}slupki`, shape: 'box', items: bars },
    { kind: 'lines', id: `${id}linie`, series },
    { kind: 'axis', id: `${id}os-x`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: xTicks, title: o ? 'dzień' : undefined, opacity: op },
    { kind: 'axis', id: `${id}os-y`, from: [box.x0 - 0.3, box.y0, 0], to: [box.x0 - 0.3, box.y0 + box.h, 0], ticks: yTicks, tickDir: [-1, 0, 0], title: o ? 'ryzyko dnia (%)' : undefined, opacity: op },
  ];
  return { actors, labels };
}

// ───────────────────────────── cała scena kroków ─────────────────────────────

export interface Look {
  title: string;
  legend: string;
  caption: string;
  grid: GridLook;
  surv: SurvLook;
  haz: HazLook;
}

export const SURV_X = { xMax: 90, xTitle: 'dni od startu', xStep: 10 };

export function sceneOf(o: Look): SceneSpec {
  const s = survActors(SURV_BOX, o.surv);
  const h = hazActors(HAZ_BOX, o.haz);
  const labels: LabelItem[] = [
    label('tytul', [LEFT, TITLE_Y, 0], o.title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], o.legend, { style: 'muted', anchor: 'left' }),
    ...s.labels,
    ...h.labels,
  ];
  return { camera: STEP_CAM, actors: [gridActor(GRID_BOX, o.grid), ...s.actors, ...h.actors, { kind: 'labels', id: 'podpisy', items: labels }], caption: o.caption };
}

/** Liczba dni (z ułamkiem) z jednym miejscem po przecinku: „10,0”, „12,5”. */
export const n1 = (x: number): string => fmtFixed(x, 1);
