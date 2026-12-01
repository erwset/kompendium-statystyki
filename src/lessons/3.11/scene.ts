/**
 * Lekcja 3.11 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna), układ jak w 3.10:
 *   - góra: OSIE CZASU 10 graczy — interakcje to pomarańczowe kreski, przerwy między nimi niebieskie odcinki,
 *     kółko `accent` na kresce kończącej zadanie; w kroku 3 pas „okno” i podświetlone rzędy;
 *   - pasek pod osiami (krok 1): przerwy gracza 1 ułożone jedna za drugą — jego długość to czas ukończenia;
 *   - dół: HISTOGRAM czasów (koszyki = długość osi / 32), krzywa `ink` = rozkład teoretyczny, krzywe `muted`
 *     przerywane = model do porównania, znaczniki `accent`, przerywany pomarańczowy obrys = reszta czekania (krok 5).
 * Oś czasu u góry i oś histogramu mają ten sam zakres i tę samą szerokość, więc okno 4 minut pasuje do obu.
 * Wszyscy aktorzy są w każdym obrazie (czasem pusto), żeby przejścia i animacje nie migały.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { NB, ROWS, tickDigits } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const graczy = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
export const interakcji = (n: number): string => fmtCount(n, 'interakcja', 'interakcje', 'interakcji');
/** „po 5 interakcjach” (miejscownik po „po”). */
export const poInterakcjach = (n: number): string => fmtCountCase(n, 'interakcji', 'interakcjach');
export const doczytan = (n: number): string => fmtCount(n, 'doczytanie', 'doczytania', 'doczytań');
/** Minuty ze stałą liczbą miejsc („2,50 min”). */
export const minText = (x: number, d = 2): string => `${fmtFixed(x, d)} min`;
export const secText = (x: number, d = 2): string => `${fmtFixed(x, d)} s`;
export const p3 = (x: number): string => fmtFixed(x, 3);
export const p4 = (x: number): string => fmtFixed(x, 4);
/** Tempo na ekranie: „2”, „0,5”. */
export const rateText = (r: number): string => fmtNum(r, 1);

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── układ ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
}

export interface Layout {
  cam: CameraSpec;
  left: number;
  right: number;
  titleY: number;
  legendY: number;
  /** Rzędy osi czasu: wysokość pierwszego rzędu i odstęp. */
  rows: { top: number; step: number };
  axisY: number;
  barY: number;
  box: Box;
}

/** Kroki i piaskownica (obszar ok. 684 × 631 px). */
export const STEP_LAYOUT: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 },
  left: -11.2,
  right: 11.2,
  titleY: 10.15,
  legendY: 9.4,
  rows: { top: 8.55, step: 0.55 },
  axisY: 3.1,
  barY: 1.55,
  box: { x0: -9.3, x1: 10.4, y0: -8.0, h: 8.4 },
};

/** Bez osi czasu graczy (doczytywanie, piaskownica gamma): histogram na całą wysokość. */
export const BIG_LAYOUT: Layout = { ...STEP_LAYOUT, box: { x0: -9.3, x1: 10.4, y0: -8.0, h: 13.2 } };

const rowY = (L: Layout, i: number): number => L.rows.top - i * L.rows.step;

// ───────────────────────────── histogram ─────────────────────────────

export interface Marker {
  key: string;
  value: number;
  text: string;
  /** Rząd podpisu nad wykresem (0 najniżej). */
  row: number;
  tag?: string;
}

/** Słupek w ruchu (krok 5): kopia koszyka przesuwana o czas czekania w lewo i przeskalowywana. */
export interface Moving {
  key: string;
  bin: number;
  h: number;
  opacity: number;
}

/** Krzywa modelu: wysokość = n × szerokość koszyka × gęstość(x). */
export interface Curve {
  key: string;
  n: number;
  pdf: (x: number) => number;
  color: 'ink' | 'muted';
  dashed?: boolean;
  opacity?: number;
}

export interface HistLook {
  /** Długość osi (jednostki danych); koszyk = span / NB. */
  span: number;
  counts: number[];
  /** Koszyki od tego numeru pomarańczowe (ogon, o który pada pytanie). */
  orangeFrom?: number | null;
  curves?: Curve[];
  resid?: { heights: number[]; opacity: number } | null;
  moving?: Moving[];
  vline?: { x: number; text: string; opacity?: number } | null;
  markers: Marker[];
  top: number;
  xTitle: string;
  yTitle: string;
  /** Opis słupka: „(3 gracze)”. */
  item?: (n: number) => string;
  opacity?: number;
}

export const EMPTY_HIST: HistLook = { span: 8, counts: new Array<number>(NB).fill(0), markers: [], top: 1, xTitle: '', yTitle: '', opacity: 0 };

const CURVE_POINTS = 90;

/** Skala pionowa: najwyższy słupek albo punkt krzywej (krzywa przy zerze może być nieskończona, więc najwyżej 1,6 × słupek). */
export function histTop(counts: number[], span: number, curves: Curve[] = [], extra: number[] = [], min = 1): number {
  const bw = span / NB;
  let m = Math.max(min, ...counts, ...extra);
  for (const c of curves) {
    let peak = 0;
    for (let k = 0; k <= CURVE_POINTS; k++) {
      const v = c.n * bw * c.pdf((span * k) / CURVE_POINTS);
      if (Number.isFinite(v)) peak = Math.max(peak, v);
    }
    m = Math.max(m, Math.min(peak, 1.6 * m));
  }
  return m * 1.08;
}

const ROW = 0.75;

export function histActors(box: Box, o: HistLook): { actors: ActorSpec[]; labels: LabelItem[] } {
  const bw = o.span / NB;
  const ux = (box.x1 - box.x0) / o.span;
  const X = (v: number): number => box.x0 + Math.min(o.span, Math.max(0, v)) * ux;
  const Y = (c: number): number => box.y0 + Math.min(box.h, (box.h * c) / o.top);
  const bwU = bw * ux;
  const op = o.opacity ?? 1;
  const item = o.item ?? ((n: number) => graczy(n));
  const digits = tickDigits(o.span);
  const items: BlockItem[] = [];
  o.counts.forEach((c, i) => {
    if (c <= 0) return;
    const hgt = Y(c) - box.y0;
    const orange = o.orangeFrom !== null && o.orangeFrom !== undefined && i >= o.orangeFrom;
    items.push({
      key: `b${i}`,
      pos: [box.x0 + (i + 0.5) * bwU, box.y0 + hgt / 2, 0],
      size: [bwU * 0.88, hgt, 0.3],
      color: orange ? 'orange' : 'blue',
      opacity: op,
      tags: [orange ? 'ogon' : 'dane'],
      info: `${fmtFixed(bw * i, digits + 1)}–${fmtFixed(bw * (i + 1), digits + 1)}: ${item(c)}`,
    });
  });
  const moving: BlockItem[] = (o.moving ?? [])
    .filter((m) => m.h > 0)
    .map((m) => {
      const hgt = Y(m.h) - box.y0;
      return { key: m.key, pos: [box.x0 + (m.bin + 0.5) * bwU, box.y0 + hgt / 2, 0.2], size: [bwU * 0.7, hgt, 0.2], color: 'orange', opacity: m.opacity * op, tags: ['reszta'] };
    });
  const series: LineSeries[] = [];
  for (const c of o.curves ?? []) {
    const pts: Vec3[] = [];
    for (let k = 0; k <= CURVE_POINTS; k++) {
      const x = (o.span * k) / CURVE_POINTS;
      const v = c.n * bw * c.pdf(x);
      pts.push([X(x), Y(Number.isFinite(v) ? v : o.top), 0.5]);
    }
    series.push({ key: `krzywa-${c.key}`, points: pts, color: c.color, width: c.color === 'ink' ? 2.5 : 2, dashed: c.dashed, opacity: (c.opacity ?? 1) * op, tags: [c.color === 'ink' ? 'wzor' : 'porownanie'] });
  }
  if (o.resid) {
    const pts: Vec3[] = [[box.x0, box.y0, 0.55]];
    o.resid.heights.forEach((c, i) => pts.push([box.x0 + i * bwU, Y(c), 0.55], [box.x0 + (i + 1) * bwU, Y(c), 0.55]));
    pts.push([box.x1, box.y0, 0.55]);
    series.push({ key: 'reszta', points: pts, color: 'orange', width: 2.5, dashed: true, opacity: o.resid.opacity * op, tags: ['reszta'] });
  }
  const labels: LabelItem[] = [];
  const markTop = box.y0 + box.h + 0.5;
  for (const m of o.markers) {
    const x = X(m.value);
    const y = markTop + m.row * ROW;
    series.push({ key: `m-${m.key}`, points: [[x, box.y0, 0.6], [x, y - 0.25, 0.6]], color: 'accent', width: 2.5, opacity: op, tags: [m.tag ?? m.key] });
    const right = x > box.x0 + (box.x1 - box.x0) * 0.6;
    labels.push(label(`m-${m.key}`, [right ? x - 0.1 : Math.max(x + 0.1, box.x0 + 2.4), y, 0], m.text, { style: 'value', color: 'accent', anchor: right ? 'right' : 'left', tags: [m.tag ?? m.key], opacity: op }));
  }
  if (o.vline) {
    const x = X(o.vline.x);
    const vo = (o.vline.opacity ?? 1) * op;
    const y = box.y0 + box.h * 0.62;
    series.push({ key: 'prog', points: [[x, box.y0, 0.6], [x, box.y0 + box.h * 0.7, 0.6]], color: 'accent', width: 2.5, dashed: true, opacity: vo, tags: ['okno'] });
    labels.push(label('prog', [x + 0.12, y, 0], o.vline.text, { style: 'value', color: 'accent', anchor: 'left', tags: ['okno'], opacity: vo }));
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'blocks', id: 'ruch', shape: 'box', items: moving },
    { kind: 'lines', id: 'linie', series },
    { kind: 'axis', id: 'os-x', from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: axisTicks([0, o.span], 6, (v) => fmtFixed(v, digits)), title: o.xTitle, opacity: op },
    { kind: 'axis', id: 'os-y', from: [box.x0 - 0.3, box.y0, 0], to: [box.x0 - 0.3, box.y0 + box.h, 0], ticks: axisTicks([0, o.top], 4, fmtInt), tickDir: [-1, 0, 0], title: o.yTitle, opacity: op },
  ];
  return { actors, labels };
}

// ───────────────────────────── osie czasu graczy ─────────────────────────────

export interface TimelineLook {
  /** Chwile interakcji graczy (jednostki osi) do końca osi. */
  rows: number[][];
  /** Ile interakcji kończy zadanie. */
  k: number;
  span: number;
  /** Do której chwili czas już upłynął. */
  until: number;
  /** Okno od 0 do `win`: pas na osiach i podświetlone rzędy z najwyżej k − 1 interakcjami w oknie. */
  win?: number | null;
  /** 0…1: jak mocno świecą rzędy (animacja kroku 3). */
  winOn?: number;
}

export interface BarLook {
  /** Przerwy gracza 1 (jednostki osi). */
  gaps: number[];
  /** 0…1: jak daleko każda przerwa zjechała z osi do paska. */
  lift: number[];
  text: string;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function timelineActors(L: Layout, t: TimelineLook | null, bar: BarLook | null): { actors: ActorSpec[]; labels: LabelItem[] } {
  const { x0, x1 } = L.box;
  const ticks: BlockItem[] = [];
  const gaps: BlockItem[] = [];
  const marks: BlockItem[] = [];
  const strips: BlockItem[] = [];
  const barItems: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const top = rowY(L, 0) + 0.35;
  const bottom = rowY(L, ROWS - 1) - 0.3;
  let winW = 0.01;
  if (t) {
    const tx = (s: number): number => x0 + (Math.min(t.span, s) / t.span) * (x1 - x0);
    t.rows.forEach((times, i) => {
      const y = rowY(L, i);
      times.forEach((at, j) => {
        if (at <= t.until) ticks.push({ key: `${i}-${j}`, pos: [tx(at), y + 0.08, 0.2], size: [0.07, 0.36, 0.1], color: 'orange', opacity: j < t.k ? 1 : 0.3, tags: ['interakcje'], info: `gracz ${i + 1}: interakcja ${j + 1} w ${fmtFixed(at, 2)} min` });
      });
      for (let j = 0; j < t.k; j++) {
        const start = j === 0 ? 0 : times[j - 1];
        if (start === undefined) break;
        const end = times[j] ?? t.span;
        const e = Math.min(end, t.until);
        if (e - start <= 0.001) continue;
        const done = times[j] !== undefined && times[j] <= t.until;
        const a = tx(start) + 0.03;
        const b = Math.max(a + 0.02, tx(e) - 0.03);
        gaps.push({ key: `${i}-${j}`, pos: [(a + b) / 2, y - 0.2, 0], size: [b - a, 0.12, 0.1], color: done ? 'blue' : 'blueSoft', tags: ['dane'], info: done ? `przerwa ${j + 1}: ${fmtFixed(end - start, 2)} min` : 'przerwa trwa' });
      }
      const fin = times[t.k - 1];
      if (fin !== undefined && fin <= t.until) marks.push({ key: i, pos: [tx(fin), y + 0.08, 0.35], size: 0.34, color: 'accent', tags: ['ukonczone'], info: `gracz ${i + 1}: zadanie ukończone po ${fmtFixed(fin, 2)} min` });
      if (t.win !== null && t.win !== undefined && (t.winOn ?? 1) > 0 && times.filter((v) => v <= t.win!).length <= t.k - 1) {
        strips.push({ key: i, pos: [(x0 + x1) / 2, y, -0.05], size: [x1 - x0, 0.5, 0.05], color: 'orangeSoft', opacity: 0.6 * (t.winOn ?? 1), tags: ['okno'], info: `gracz ${i + 1}: w oknie najwyżej ${t.k - 1} interakcji` });
      }
    });
    if (t.win !== null && t.win !== undefined) winW = Math.max(0.01, tx(t.win) - x0);
    if (t.rows.length > 0) labels.push(label('gracz1', [x0 - 0.2, rowY(L, 0), 0], 'gracz 1', { style: 'muted', anchor: 'right' }));
  }
  if (bar) {
    const sx = (s: number): number => x0 + (s / (t ? t.span : 1)) * (x1 - x0);
    let c = 0;
    bar.gaps.forEach((g, j) => {
      const lift = bar.lift[j] ?? 0;
      const a = sx(c) + 0.03;
      c += g;
      const b = Math.max(a + 0.02, sx(c) - 0.03);
      barItems.push({ key: j, pos: [(a + b) / 2, lerp(rowY(L, 0) - 0.2, L.barY, lift), 0.1], size: [b - a, lerp(0.12, 0.36, lift), 0.1], color: 'blue', tags: ['dane'], info: `przerwa ${j + 1}: ${fmtFixed(g, 2)} min` });
    });
    const lifted = bar.lift.length ? bar.lift.reduce((s, v) => s + v, 0) / bar.lift.length : 0;
    if (lifted > 0.05) labels.push(label('pasek', [x1, L.barY - 0.65, 0], bar.text, { style: 'value', color: 'blue', anchor: 'right', tags: ['dane'], opacity: lifted }));
  }
  const axTicks = t ? axisTicks([0, t.span], 6, (v) => fmtFixed(v, tickDigits(t.span))) : [];
  if (axTicks.length) axTicks[axTicks.length - 1] = { ...axTicks[axTicks.length - 1], label: `${axTicks[axTicks.length - 1].label} min` };
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'okno', center: [x0 + winW / 2, (top + bottom) / 2, -0.1], size: [winW, top - bottom], normal: 'z', color: 'accent', opacity: t && t.win !== null && t.win !== undefined ? 0.13 : 0, outline: true, tags: ['okno'] },
    { kind: 'blocks', id: 'pasy', shape: 'box', items: strips },
    { kind: 'blocks', id: 'interakcje', shape: 'box', items: ticks },
    { kind: 'blocks', id: 'przerwy', shape: 'box', items: gaps },
    { kind: 'blocks', id: 'ukonczone', shape: 'sphere', items: marks },
    { kind: 'blocks', id: 'pasek', shape: 'box', items: barItems },
    { kind: 'axis', id: 'os-czasu', from: [x0, L.axisY, 0], to: [x1, L.axisY, 0], ticks: axTicks, opacity: t ? 1 : 0 },
  ];
  return { actors, labels };
}

// ───────────────────────────── cała scena kroków ─────────────────────────────

export interface Look {
  title: string;
  legend: string;
  counter?: string;
  caption: string;
  timeline: TimelineLook | null;
  bar?: BarLook | null;
  hist: HistLook | null;
}

export function sceneOf(o: Look, L: Layout = STEP_LAYOUT): SceneSpec {
  const h = histActors(L.box, o.hist ?? EMPTY_HIST);
  const tl = timelineActors(L, o.timeline, o.bar ?? null);
  const labels: LabelItem[] = [...h.labels, ...tl.labels];
  labels.push(label('tytul', [L.left, L.titleY, 0], o.title, { style: 'title', anchor: 'left', keepLit: true }));
  labels.push(label('legenda', [L.left, L.legendY, 0], o.legend, { style: 'muted', anchor: 'left' }));
  if (o.counter) labels.push(label('licznik', [L.right, L.titleY, 0], o.counter, { style: 'value', color: 'orange', anchor: 'right', tags: ['dane'] }));
  const actors: ActorSpec[] = [...tl.actors, ...h.actors, { kind: 'labels', id: 'podpisy', items: labels }];
  return { camera: L.cam, actors, caption: o.caption };
}
