/**
 * Lekcja 3.16 — budowa obrazu. Czyste funkcje: dane → SceneSpec. Scena płaska (kamera ortograficzna).
 *
 * Lewa strona: taśma sesji (klocki na osi czasu klatki, kreska normy `ink`, kreska średniej `accent`, odcinki do normy,
 * kwadraty i słupek sumy kwadratów) albo wykres „granica 95% a liczba sesji”. Prawa strona: histogram miary
 * (niebieskie klocki, wyniki za granicą pomarańczowe, krzywa `ink` = rozkład teoretyczny, `muted` przerywana = dzwon standardowy).
 * `histActors` rysuje histogram w dowolnym prostokącie i zawsze zwraca tych samych aktorów (ukryty — puste, osie przezroczyste).
 */
import { clamp01, ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { MU, edgesOf, histCounts, round } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const powtorzen = (n: number): string => fmtCount(n, 'powtórzenie', 'powtórzenia', 'powtórzeń');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** „o 4 stopniach swobody”, „przy 1 stopniu swobody” (miejscownik) i „dla 4 stopni swobody” (dopełniacz). */
export const dfLoc = (df: number): string => fmtCountCase(df, 'stopniu swobody', 'stopniach swobody');
export const dfGen = (df: number): string => fmtCountCase(df, 'stopnia swobody', 'stopni swobody');
export const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
export const pct1 = (x: number): string => `${fmtFixed(100 * x, 1)}%`;
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── histogram ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
}
export interface Marker {
  key: string;
  value: number;
  text: string;
  row: number;
  color?: Color;
  dashed?: boolean;
  tag?: string;
}
export interface Curve {
  key: string;
  /** Gęstość na jednostkę osi x. */
  f: (x: number) => number;
  color: Color;
  width?: number;
  dashed?: boolean;
  opacity?: number;
  tag?: string;
}
export interface HistSpec {
  id: string;
  box: Box;
  visible: boolean;
  domain: [number, number];
  /** Szerokość zwykłego koszyka. */
  width: number;
  /** Czy wartości poza zakresem wpadają do koszyków skrajnych. */
  collect: boolean;
  values: ArrayLike<number>;
  /** Ile pierwszych wartości jest na histogramie (animacja). */
  upTo: number;
  /** Dodatkowe brzegi koszyków: granice kolorowania. */
  cuts: readonly number[];
  orange: (lo: number, hi: number) => boolean;
  /** Wysokość osi pionowej (liczba powtórzeń na koszyk). */
  top: number;
  curves: readonly Curve[];
  /** Ile powtórzeń przyjmuje krzywa (zwykle = upTo). */
  curveCount: number;
  markers: readonly Marker[];
  xTicks: readonly number[];
  xFmt: (v: number) => string;
  xTitle: string;
  yTitle: string;
  /** Opis jednostki słupka w podpowiedzi: np. „wynik z”. */
  unit: string;
}

export const ROW = 0.7;
const CURVE_POINTS = 160;
const inside = (v: number, d: readonly [number, number]): boolean => v >= d[0] - 1e-9 && v <= d[1] + 1e-9;

export function histActors(h: HistSpec): { actors: ActorSpec[]; labels: LabelItem[] } {
  const { box, id, domain } = h;
  const X = (v: number): number => box.x0 + ((v - domain[0]) / (domain[1] - domain[0])) * (box.x1 - box.x0);
  const Y = (c: number): number => box.y0 + Math.min(1.04, Math.max(0, c / h.top)) * box.h;
  const items: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const op = h.visible ? 1 : 0;
  if (h.visible) {
    const edges = edgesOf(domain[0], domain[1], h.width, h.cuts);
    const counts = histCounts(h.values, h.upTo, edges, h.collect);
    counts.forEach((c, i) => {
      const lo = edges[i];
      const hi = edges[i + 1];
      const hgt = Y((c * h.width) / (hi - lo)) - box.y0;
      if (hgt < 0.005) return;
      items.push({
        key: `${id}b${i}`,
        pos: [(X(lo) + X(hi)) / 2, box.y0 + hgt / 2, 0],
        size: [(X(hi) - X(lo)) * 0.9, hgt, 0.3],
        color: h.orange(lo, hi) ? 'orange' : 'blue',
        tags: [h.orange(lo, hi) ? 'alarm' : 'dane'],
        info: `${h.unit} od ${fmtNum(lo, 2)} do ${fmtNum(hi, 2)}: ${powtorzen(c)}`,
      });
    });
    for (const c of h.curves) {
      const pts: Vec3[] = [];
      for (let i = 0; i <= CURVE_POINTS; i++) {
        const x = domain[0] + ((domain[1] - domain[0]) * i) / CURVE_POINTS;
        const v = c.f(x) * h.curveCount * h.width;
        pts.push([X(x), Y(Number.isFinite(v) ? v : h.top * 2), 0.5]);
      }
      series.push({ key: `${id}c-${c.key}`, points: pts, color: c.color, width: c.width ?? 2.5, dashed: c.dashed, opacity: c.opacity, tags: [c.tag ?? c.key] });
    }
    const markTop = box.y0 + box.h + 0.35;
    for (const m of h.markers) {
      if (!inside(m.value, domain)) continue;
      const x = X(m.value);
      const y = markTop + m.row * ROW;
      const color = m.color ?? 'accent';
      series.push({ key: `${id}m-${m.key}`, points: [[x, box.y0, 0.6], [x, y - 0.05, 0.6]], color, width: 2, dashed: m.dashed, tags: [m.tag ?? m.key] });
      // blisko osi pionowej podpis zaczyna się przy kresce, żeby nie wchodzić pod tytuł osi
      const nearAxis = x - (box.x0 - 0.3) < 3.6;
      labels.push(label(`${id}m-${m.key}`, [x, nearAxis ? y + 0.4 : y, 0], m.text, { style: 'muted', color, anchor: nearAxis ? 'left' : 'bottom', tags: [m.tag ?? m.key] }));
    }
  }
  const span = domain[1] - domain[0];
  const xt: AxisTick[] = h.xTicks.filter((v) => inside(v, domain)).map((v) => ({ t: (v - domain[0]) / span, label: h.xFmt(v) }));
  const yt: AxisTick[] = niceTicks(0, h.top, 4).filter((v) => v <= h.top).map((v) => ({ t: v / h.top, label: fmtInt(v) }));
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${id}slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}linie`, series },
    { kind: 'axis', id: `${id}os-x`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: xt, title: h.xTitle, opacity: op },
    { kind: 'axis', id: `${id}os-y`, from: [box.x0 - 0.3, box.y0, 0], to: [box.x0 - 0.3, box.y0 + box.h, 0], ticks: yt, tickDir: [-1, 0, 0], title: h.yTitle, opacity: op },
  ];
  return { actors, labels };
}

// ───────────────────────────── taśma sesji ─────────────────────────────

export const TAPE = { x0: -10.6, x1: -3.4, lo: 8, hi: 17 };
export const tapeX = (ms: number, dx = 0): number => dx + TAPE.x0 + ((Math.min(TAPE.hi, Math.max(TAPE.lo, ms)) - TAPE.lo) / (TAPE.hi - TAPE.lo)) * (TAPE.x1 - TAPE.x0);

export interface TapeLook {
  id: string;
  vals: readonly number[];
  color: Color;
  /** Środek pierwszego wiersza (y) i odstęp między wierszami. */
  top: number;
  step: number;
  blockH: number;
  axisY: number;
  /** Kreska normy (ink) i jej podpis. */
  norm: boolean;
  normText: string;
  /** Kreska średniej (accent) i jej podpis (pusty = bez podpisu). */
  mean: number | null;
  meanText: string;
  /** Wiersze podpisów nad taśmą (y). */
  normLabelY: number;
  meanLabelY: number;
  /** Odcinki od sesji do `segTo` (ms) do długości segP (0…1). */
  segTo: number | null;
  segP: number;
  rowLabels: readonly string[] | null;
  visible: boolean;
  /** Przesunięcie całej taśmy w poziomie (sceny zadań wyśrodkowują taśmę). */
  dx?: number;
}

export function tapeActors(t: TapeLook): { actors: ActorSpec[]; labels: LabelItem[] } {
  const op = t.visible ? 1 : 0;
  const dx = t.dx ?? 0;
  const X = (ms: number): number => tapeX(ms, dx);
  const blocks: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const bottom = t.axisY;
  const topY = t.top + t.step * 0.7;
  t.vals.forEach((v, i) => {
    const y = t.top - i * t.step;
    blocks.push({ key: `${t.id}s${i}`, pos: [X(v), y, 0.3], size: [0.26, t.blockH, 0.2], color: t.color, opacity: op, tags: ['sesja'], info: `sesja ${i + 1}: ${ms2(v)}` });
    const end = t.segTo === null ? X(v) : X(v) + (X(t.segTo) - X(v)) * Math.max(0.001, clamp01(t.segP));
    series.push({ key: `${t.id}o${i}`, points: [[X(v), y, 0.1], [end, y, 0.1]], color: 'muted', width: 2.5, opacity: t.segTo !== null && t.segP > 0 ? op : 0, tags: ['odcinek'] });
    if (t.rowLabels && t.visible) labels.push(label(`${t.id}r${i}`, [dx + TAPE.x1 + 0.4, y, 0], t.rowLabels[i] ?? '', { anchor: 'left', tags: ['odcinek'] }));
  });
  series.push({ key: `${t.id}norma`, points: [[X(MU), topY, 0.2], [X(MU), bottom, 0.2]], color: 'ink', width: 2.5, opacity: t.norm ? op : 0, tags: ['norma'] });
  const m = t.mean ?? MU;
  const meanTop = t.meanText ? t.meanLabelY - 0.05 : topY;
  series.push({ key: `${t.id}srednia`, points: [[X(m), meanTop, 0.25], [X(m), bottom, 0.25]], color: 'accent', width: 3, opacity: t.mean === null ? 0 : op, tags: ['srednia'] });
  if (t.visible && t.norm) labels.push(label(`${t.id}norma`, [X(MU), t.normLabelY, 0], t.normText, { style: 'muted', color: 'ink', anchor: 'bottom', tags: ['norma'] }));
  if (t.visible && t.mean !== null && t.meanText) labels.push(label(`${t.id}srednia`, [X(m), t.meanLabelY, 0], t.meanText, { style: 'muted', color: 'accent', anchor: 'bottom', tags: ['srednia'] }));
  const ticks: AxisTick[] = [];
  for (let v = TAPE.lo; v <= TAPE.hi; v++) ticks.push({ t: (v - TAPE.lo) / (TAPE.hi - TAPE.lo), label: fmtInt(v) });
  return {
    actors: [
      { kind: 'blocks', id: `${t.id}-sesje`, shape: 'box', items: blocks },
      { kind: 'lines', id: `${t.id}-linie`, series },
      { kind: 'axis', id: `${t.id}-os`, from: [dx + TAPE.x0, t.axisY, 0], to: [dx + TAPE.x1, t.axisY, 0], ticks: t.visible ? ticks : [], title: t.visible ? 'czas klatki sesji (ms)' : undefined, opacity: op },
    ],
    labels,
  };
}

// ───────────────────────────── kwadraty i słupek sumy ─────────────────────────────

export const SQ = { y0: -5.4, c: 0.5, x0: -10.2, dx: 1.45, colX: -2.9, colW: 0.8 };

/** Kwadraty o boku proporcjonalnym do |z| (sqP: 0…1) i ułożone z nich słupek (stackP: 0…1), pole zachowane. */
export function squareActors(zs: readonly number[], sqP: number, stackP: number, visible: boolean): { actors: ActorSpec[]; labels: LabelItem[] } {
  const squares: BlockItem[] = [];
  const stack: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const side = (z: number): number => SQ.c * Math.abs(z);
  let base = 0;
  zs.forEach((z, i) => {
    const sp = visible ? ease(clamp01(sqP)) : 0;
    const s = Math.max(0.001, side(z) * sp);
    squares.push({ key: `kw${i}`, pos: [SQ.x0 + i * SQ.dx, SQ.y0 + s / 2, 0.2], size: [s, s, 0.2], color: 'blue', opacity: sp > 0 ? 0.9 : 0, tags: ['kwadrat'], info: `z² = ${fmtFixed(round(z, 2) ** 2, 2)}` });
    const hh = Math.max(0.001, ((side(z) * side(z)) / SQ.colW) * (visible ? ease(clamp01(stackP)) : 0));
    stack.push({ key: `sl${i}`, pos: [SQ.colX, SQ.y0 + base + hh / 2, 0.2], size: [SQ.colW * 0.96, Math.max(0.001, hh - 0.04), 0.2], color: i % 2 === 0 ? 'blue' : 'blueSoft', opacity: stackP > 0 && visible ? 1 : 0, tags: ['suma'], info: `z² = ${fmtFixed(round(z, 2) ** 2, 2)}` });
    base += hh;
  });
  return { actors: [{ kind: 'blocks', id: 'kwadraty', shape: 'box', items: squares }, { kind: 'blocks', id: 'slupek-sumy', shape: 'box', items: stack }], labels };
}

// ───────────────────────────── wykres „granica a liczba sesji” ─────────────────────────────

export const LIM = { x0: -7.6, x1: -2.0, y0: -4.4, h: 9.0, nLo: 3, nHi: 100, vLo: 1.8, vHi: 4.5 };
const limY = (v: number): number => LIM.y0 + ((v - LIM.vLo) / (LIM.vHi - LIM.vLo)) * LIM.h;
const LIM_STEPS: Lay = { x0: LIM.x0, x1: LIM.x1 };
interface Lay {
  x0: number;
  x1: number;
}

/** Granica 95% rozkładu t (limitOf(n)) dla n = 3…100 sesji, przerywana 1,96 z dzwonu, punkt dla bieżącego n. `lay` — położenie w poziomie. */
export function limitActors(n: number, limitOf: (n: number) => number, limText: string, visible: boolean, zLimit: number, lay: Lay = LIM_STEPS): { actors: ActorSpec[]; labels: LabelItem[] } {
  const op = visible ? 1 : 0;
  const limX = (k: number): number => lay.x0 + ((Math.log(k) - Math.log(LIM.nLo)) / (Math.log(LIM.nHi) - Math.log(LIM.nLo))) * (lay.x1 - lay.x0);
  const curve: Vec3[] = [];
  for (let k = LIM.nLo; k <= LIM.nHi; k++) curve.push([limX(k), limY(limitOf(k)), 0.2]);
  const cur = limitOf(n);
  const series: LineSeries[] = [
    { key: 'granica-t', points: curve, color: 'ink', width: 2.5, opacity: op, tags: ['granica'] },
    { key: 'granica-z', points: [[lay.x0, limY(zLimit), 0.2], [lay.x1, limY(zLimit), 0.2]], color: 'muted', width: 2.5, dashed: true, opacity: op, tags: ['dzwon'] },
  ];
  const dot: BlockItem = { key: 'punkt', pos: [limX(n), limY(cur), 0.4], size: [0.4, 0.4, 0.2], color: 'accent', opacity: op, tags: ['granica'], info: limText };
  const labels: LabelItem[] = [];
  if (visible) {
    const right = n > 40;
    const side = n < 8; // przy małej liczbie sesji punkt leży tuż pod tytułem osi pionowej: podpis obok punktu
    labels.push(label('lim-punkt', side ? [limX(n) + 0.35, limY(cur), 0] : [limX(n) + (right ? -0.1 : 0), limY(cur) + 0.5, 0], limText, { style: 'value', color: 'accent', anchor: side ? 'left' : right ? 'right' : 'bottom', tags: ['granica'] }));
    labels.push(label('lim-z', [lay.x1, limY(zLimit) - 0.55, 0], `dzwon: ${fmtNum(zLimit, 2)}`, { style: 'muted', anchor: 'right', tags: ['dzwon'] }));
  }
  const xt: AxisTick[] = [3, 5, 10, 30, 100].map((v) => ({ t: (Math.log(v) - Math.log(LIM.nLo)) / (Math.log(LIM.nHi) - Math.log(LIM.nLo)), label: fmtInt(v) }));
  const yt: AxisTick[] = [2, 3, 4].map((v) => ({ t: (v - LIM.vLo) / (LIM.vHi - LIM.vLo), label: fmtInt(v) }));
  return {
    actors: [
      { kind: 'lines', id: 'granica-linie', series },
      { kind: 'blocks', id: 'granica-punkt', shape: 'sphere', items: [dot] },
      { kind: 'axis', id: 'granica-os-x', from: [lay.x0, LIM.y0, 0], to: [lay.x1, LIM.y0, 0], ticks: visible ? xt : [], title: 'liczba sesji (skala logarytmiczna)', opacity: op },
      { kind: 'axis', id: 'granica-os-y', from: [lay.x0 - 0.3, LIM.y0, 0], to: [lay.x0 - 0.3, LIM.y0 + LIM.h, 0], ticks: visible ? yt : [], tickDir: [-1, 0, 0], title: 'granica 95%', opacity: op },
    ],
    labels,
  };
}

// ───────────────────────────── układ ─────────────────────────────

export const STEP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
export const TOP = { left: -11.3, titleY: 10.1, legendY: 9.35 };
export const BOX_R: Box = { x0: 1.3, x1: 10.9, y0: -5.2, h: 10.2 };
/** Piaskownica: histogram na prawie całą szerokość. */
export const BOX_S: Box = { x0: -8, x1: 10.9, y0: -5.2, h: 10.2 };
/** Pułapki i zadania: kadr o proporcjach ok. 1,45 : 1, wykres na całą szerokość. */
export const SMALL_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 23.4 };
export const SMALL_TOP = { left: -11.3, titleY: 7.3, legendY: 6.6 };
export const BOX_SMALL: Box = { x0: -8.2, x1: 10.9, y0: -5, h: 8.2 };

export function frame(cam: CameraSpec, actors: ActorSpec[], labels: LabelItem[], title: string, legend: string, caption: string, top = TOP): SceneSpec {
  const all: LabelItem[] = [
    ...labels,
    label('tytul', [top.left, top.titleY, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [top.left, top.legendY, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  return { camera: cam, actors: [...actors, { kind: 'labels', id: 'podpisy', items: all }], caption };
}

// ───────────────────────────── histogram samodzielny (piaskownica, pułapki) ─────────────────────────────

export interface PlainHist {
  /** Klucz pamięci podręcznej osi (miara + ustawienia). */
  key: string;
  values: Float64Array;
  domain: [number, number];
  width: number;
  collect: boolean;
  cuts: readonly number[];
  orange: (lo: number, hi: number) => boolean;
  curves: readonly Curve[];
  markers: readonly Marker[];
  xTicks: readonly number[];
  xTitle: string;
  unit: string;
}

const topCache = new WeakMap<object, Map<string, number>>();

/** Wysokość osi: 1,18 × (największy słupek albo szczyt krzywej), liczona raz dla pełnych danych. */
export function histTop(h: PlainHist): number {
  let m = topCache.get(h.values);
  if (!m) topCache.set(h.values, (m = new Map()));
  const hit = m.get(h.key);
  if (hit !== undefined) return hit;
  const n = h.values.length;
  const edges = edgesOf(h.domain[0], h.domain[1], h.width, h.cuts);
  const counts = histCounts(h.values, n, edges, h.collect);
  let peak = 1;
  counts.forEach((c, i) => (peak = Math.max(peak, (c * h.width) / (edges[i + 1] - edges[i]))));
  for (const cv of h.curves) {
    for (let i = 0; i <= 160; i++) {
      const v = cv.f(h.domain[0] + ((h.domain[1] - h.domain[0]) * i) / 160) * n * h.width;
      if (Number.isFinite(v) && v < 3 * peak) peak = Math.max(peak, v);
    }
  }
  const nice = niceTicks(0, 1.18 * peak, 4);
  const top = Math.max(nice[nice.length - 1], 1.18 * peak);
  m.set(h.key, top);
  return top;
}

/** Histogram w podanym prostokącie z tytułem i legendą; `n` = liczba powtórzeń (do skali krzywej). */
export function plainHistScene(h: PlainHist, cam: CameraSpec, box: Box, top: { left: number; titleY: number; legendY: number }, title: string, legend: string, caption: string): SceneSpec {
  const out = histActors({
    id: 'h-',
    box,
    visible: true,
    domain: h.domain,
    width: h.width,
    collect: h.collect,
    values: h.values,
    upTo: h.values.length,
    cuts: h.cuts,
    orange: h.orange,
    top: histTop(h),
    curves: h.curves,
    curveCount: h.values.length,
    markers: h.markers,
    xTicks: h.xTicks,
    xFmt: (v) => fmtNum(v, 1),
    xTitle: h.xTitle,
    yTitle: 'powtórzeń',
    unit: h.unit,
  });
  return frame(cam, out.actors, out.labels, title, legend, caption, top);
}
