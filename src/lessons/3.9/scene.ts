/**
 * Lekcja 3.9 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna):
 *   - z lewej MASZYNA: 12 torów-wpływów od −0,75 do +0,75 ms (wskaźnik pomarańczowy, gdy wpływ wydłuża klatkę,
 *     niebieski, gdy skraca), pod nimi pasek „suma” i wynik klatki;
 *   - z prawej HISTOGRAM czasu klatki (koszyki co 0,25 ms), krzywa `ink` = dzwon, znaczniki `accent`,
 *     pomarańczowe pole jako wąskie słupki pod krzywą, od kroku 3 druga oś „wynik z”.
 * `chartActors` rysuje dowolny wykres w prostokącie i zawsze zwraca tych samych aktorów (ukryty wykres — puści,
 * osie przezroczyste), żeby przejścia nie migały. Korzystają z niej pułapki, piaskownica i zadania.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { niceTicks } from '../../engine/scales';
import { normalPdf } from '../../stats/prob';
import { HALF_W, INFLUENCES, K_MAX, LOAD, LOAD_NEG } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const klatek = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
export const ms1 = (x: number): string => `${fmtFixed(x, 1)} ms`;
export const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
export const pct1 = (x: number): string => `${fmtFixed(100 * x, 1)}%`;
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── wykres ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
}
export interface Bar {
  lo: number;
  hi: number;
  h: number;
  color?: Color;
  info: string;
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
/** Pole pod krzywą: wąskie słupki od lo do hi o wysokości f(x) (w jednostkach osi y). */
export interface Fill {
  key: string;
  lo: number;
  hi: number;
  f: (x: number) => number;
  color: Color;
  opacity?: number;
  tag?: string;
}
/** Poziomy odcinek od lo do hi na wysokości y (ułamek wysokości prostokąta) z podpisem nad środkiem. */
export interface Span {
  key: string;
  lo: number;
  hi: number;
  y: number;
  text: string;
  tag?: string;
}

export interface Chart {
  id: string;
  box: Box;
  visible: boolean;
  domain: [number, number];
  top: number;
  bars: Bar[];
  /** Klocki gotowe (np. pojedyncze klatki w kroku 1), w jednostkach sceny. */
  blocks?: BlockItem[];
  lines?: Array<{ key: string; points: Array<[number, number]>; color: Color; width?: number; dashed?: boolean; opacity?: number; tags?: string[] }>;
  markers?: Marker[];
  fills?: Fill[];
  spans?: Span[];
  notes?: Array<{ key: string; x: number; y: number; text: string; anchor?: LabelItem['anchor']; color?: Color; style?: LabelItem['style']; tags?: string[] }>;
  xTicks: number[];
  xFmt?: (v: number) => string;
  yTicks: number[];
  yFmt: (v: number) => string;
  xTitle: string;
  yTitle: string;
  /** Druga oś pod spodem: wynik z = (wartość − średnia) / odchylenie, wyrównana z osią x. */
  z?: { mu: number; sd: number; visible: boolean; y: number };
}

export function chartGeom(c: Pick<Chart, 'box' | 'domain' | 'top'>) {
  const { box, domain, top } = c;
  const X = (v: number): number => box.x0 + ((v - domain[0]) / (domain[1] - domain[0])) * (box.x1 - box.x0);
  const Y = (h: number): number => box.y0 + Math.min(1.04, Math.max(0, h / top)) * box.h;
  return { X, Y };
}

const ROW = 0.7;
const FILL_STEPS = 160;
const inside = (v: number, d: [number, number]): boolean => v >= d[0] - 1e-9 && v <= d[1] + 1e-9;

export function chartActors(c: Chart): { actors: ActorSpec[]; labels: LabelItem[] } {
  const { box, id, domain } = c;
  const { X, Y } = chartGeom(c);
  const items: BlockItem[] = [];
  const fillItems: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const op = c.visible ? 1 : 0;
  if (c.visible) {
    c.bars.forEach((b, i) => {
      const hgt = Y(b.h) - box.y0;
      if (hgt < 0.005) return;
      items.push({ key: `${id}${i}`, pos: [(X(b.lo) + X(b.hi)) / 2, box.y0 + hgt / 2, 0], size: [(X(b.hi) - X(b.lo)) * 0.86, hgt, 0.3], color: b.color ?? 'blue', tags: ['dane'], info: b.info });
    });
    items.push(...(c.blocks ?? []));
    for (const f of c.fills ?? []) {
      const lo = Math.max(f.lo, domain[0]);
      const hi = Math.min(f.hi, domain[1]);
      const step = (domain[1] - domain[0]) / FILL_STEPS;
      for (let x = lo; x < hi - 1e-9; x += step) {
        const xm = Math.min(hi, x + step);
        const hgt = Y(f.f((x + xm) / 2)) - box.y0;
        if (hgt < 0.005) continue;
        fillItems.push({ key: `${f.key}${Math.round((x - domain[0]) / step)}`, pos: [(X(x) + X(xm)) / 2, box.y0 + hgt / 2, 0.4], size: [X(xm) - X(x), hgt, 0.1], color: f.color, opacity: f.opacity ?? 0.5, tags: [f.tag ?? f.key] });
      }
    }
    for (const l of c.lines ?? []) {
      const pts = l.points.filter(([x]) => inside(x, domain));
      if (pts.length > 1) series.push({ key: `${id}${l.key}`, points: pts.map(([x, y]) => [X(x), Y(y), 0.5] as Vec3), color: l.color, width: l.width ?? 2, dashed: l.dashed, opacity: l.opacity, tags: l.tags });
    }
    const markTop = box.y0 + box.h + 0.35;
    for (const m of c.markers ?? []) {
      if (!inside(m.value, domain)) continue;
      const x = X(m.value);
      const y = markTop + m.row * ROW;
      const color = m.color ?? 'accent';
      series.push({ key: `${id}m-${m.key}`, points: [[x, box.y0, 0.6], [x, y - 0.05, 0.6]], color, width: 2, dashed: m.dashed, tags: [m.tag ?? m.key] });
      // Przy lewym brzegu podpis odsuwamy w prawo, żeby nie wchodził na tytuł osi pionowej.
      const nearLeft = x - box.x0 < 1.6;
      labels.push(label(`${id}m-${m.key}`, [nearLeft ? Math.max(x, box.x0 + 1) : x, nearLeft ? y + 0.25 : y, 0], m.text, { style: 'muted', color, anchor: nearLeft ? 'left' : 'bottom', tags: [m.tag ?? m.key] }));
    }
    for (const s of c.spans ?? []) {
      const y = box.y0 + s.y * box.h;
      const xa = X(Math.max(s.lo, domain[0]));
      const xb = X(Math.min(s.hi, domain[1]));
      series.push({ key: `${id}s-${s.key}`, points: [[xa, y, 0.6], [xb, y, 0.6]], color: 'accent', width: 2.5, tags: [s.tag ?? s.key] });
      for (const xe of [xa, xb]) series.push({ key: `${id}s-${s.key}-${xe === xa ? 'a' : 'b'}`, points: [[xe, y - 0.18, 0.6], [xe, y + 0.18, 0.6]], color: 'accent', width: 2.5, tags: [s.tag ?? s.key] });
      labels.push(label(`${id}s-${s.key}`, [(xa + xb) / 2, y + 0.08, 0], s.text, { style: 'value', color: 'accent', anchor: 'bottom', tags: [s.tag ?? s.key] }));
    }
    for (const n of c.notes ?? []) labels.push(label(`${id}${n.key}`, [X(n.x), Y(n.y), 0], n.text, { anchor: n.anchor ?? 'left', color: n.color, style: n.style ?? 'muted', tags: n.tags }));
  }
  const fmtX = c.xFmt ?? ((v: number) => fmtNum(v, 1));
  const span = domain[1] - domain[0];
  const xt: AxisTick[] = c.xTicks.filter((v) => inside(v, domain)).map((v) => ({ t: (v - domain[0]) / span, label: fmtX(v) }));
  const yt: AxisTick[] = c.yTicks.filter((v) => v <= c.top).map((v) => ({ t: v / c.top, label: c.yFmt(v) }));
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${id}pole`, shape: 'box', items: fillItems },
    { kind: 'blocks', id: `${id}slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}linie`, series },
    { kind: 'axis', id: `${id}os-x`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: xt, title: c.xTitle, opacity: op },
    { kind: 'axis', id: `${id}os-y`, from: [box.x0 - 0.3, box.y0, 0], to: [box.x0 - 0.3, box.y0 + box.h, 0], ticks: yt, tickDir: [-1, 0, 0], title: c.yTitle, opacity: op },
  ];
  if (c.z) {
    const zv = c.visible && c.z.visible;
    const zt: AxisTick[] = [];
    for (let z = -4; z <= 4; z++) {
      const v = c.z.mu + z * c.z.sd;
      if (inside(v, domain)) zt.push({ t: (v - domain[0]) / span, label: fmtInt(z) });
    }
    actors.push({ kind: 'axis', id: `${id}os-z`, from: [box.x0, c.z.y, 0], to: [box.x1, c.z.y, 0], ticks: zv ? zt : [], title: 'wynik z', opacity: zv ? 1 : 0 });
  }
  return { actors, labels };
}

/** Dzwon (MU, SD) jako wysokość „klatek na koszyk” przy n klatkach i koszyku `bin`: punkty w dziedzinie. */
export function bellPoints(domain: [number, number], mu: number, sd: number, scale: number, n = 200): Array<[number, number]> {
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = domain[0] + ((domain[1] - domain[0]) * i) / n;
    return [x, scale * normalPdf(x, mu, sd)] as [number, number];
  });
}

/** Słupki z liczebności koszyków od lo co `width`. */
export function barsOf(counts: number[], lo: number, width: number, info: (c: number, a: number, b: number) => string, color?: (a: number, b: number) => Color): Bar[] {
  return counts.map((c, i) => {
    const a = lo + i * width;
    const b = a + width;
    return { lo: a, hi: b, h: c, info: info(c, a, b), ...(color ? { color: color(a, b) } : {}) };
  });
}

// ───────────────────────────── maszyna ─────────────────────────────

export interface MachineLook {
  /** Wartości 12 wpływów jednej klatki (ms) albo null — wskaźniki w zerze. */
  values: number[] | null;
  /** Ile wpływów działa (reszta przygaszona). */
  k: number;
  /** Tekst wyniku pod paskiem sumy. */
  result: string;
  visible: boolean;
}

const M = { nameX: -11.3, bx0: -7.9, bx1: -4.9, valX: -4.65, rowTop: 6.2, rowStep: 0.95, headY: 7.05 };
const SUM_RANGE = 4.5;
export const MACHINE_SUM_Y = M.rowTop - K_MAX * M.rowStep - 0.35;
const RESULT_Y = MACHINE_SUM_Y - 1.1;
const wx = (v: number): number => M.bx0 + ((v + HALF_W) / (2 * HALF_W)) * (M.bx1 - M.bx0);
const sx = (v: number): number => M.bx0 + ((Math.max(-SUM_RANGE, Math.min(SUM_RANGE, v)) + SUM_RANGE) / (2 * SUM_RANGE)) * (M.bx1 - M.bx0);
const signColor = (v: number): Color => (v >= 0 ? 'orange' : 'blue');

/** Wpływy pokazane na torach: zaokrąglone do 2 miejsc (suma liczona z pokazanych). */
export const shownValues = (vals: number[]): number[] => vals.map((v) => Math.round(v * 100) / 100);

export function machineActors(o: MachineLook): { actors: ActorSpec[]; labels: LabelItem[] } {
  const tracks: LineSeries[] = [];
  const marks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  if (o.visible) {
    labels.push(label('m-naglowek', [M.nameX, M.headY, 0], `wpływy (ms, każdy od ${fmtSigned(-HALF_W, 2)} do ${fmtSigned(HALF_W, 2)})`, { style: 'muted', anchor: 'left' }));
    const shown = o.values ? shownValues(o.values) : null;
    for (let j = 0; j <= K_MAX; j++) {
      const isSum = j === K_MAX;
      const y = isSum ? MACHINE_SUM_Y : M.rowTop - j * M.rowStep;
      const on = isSum || j < o.k;
      tracks.push({ key: `t${j}`, points: [[M.bx0, y, 0], [M.bx1, y, 0]], color: on ? 'ink' : 'muted', width: isSum ? 2 : 1.5, opacity: on ? 0.55 : 0.35 });
      tracks.push({ key: `z${j}`, points: [[(M.bx0 + M.bx1) / 2, y - 0.22, 0], [(M.bx0 + M.bx1) / 2, y + 0.22, 0]], color: on ? 'ink' : 'muted', width: 1.5, opacity: on ? 0.7 : 0.35 });
      labels.push(label(`m-n${j}`, [M.nameX, y, 0], isSum ? (o.k === K_MAX ? 'suma' : `suma ${fmtInt(o.k)}`) : INFLUENCES[j], { style: isSum ? 'normal' : 'muted', anchor: 'left' }));
      if (isSum) {
        const s = shown ? shown.slice(0, o.k).reduce((a, b) => a + b, 0) : 0;
        const a = sx(0);
        const b = sx(s);
        marks.push({ key: 'suma', pos: [(a + b) / 2, y, 0.2], size: [Math.max(0.06, Math.abs(b - a)), 0.42, 0.1], color: shown ? signColor(s) : 'muted', tags: ['suma'] });
        labels.push(label('m-v-suma', [M.valX, y, 0], shown ? fmtSigned(round2(s), 2) : '0', { anchor: 'left', tags: ['suma'] }));
      } else {
        const v = shown ? shown[j] : 0;
        marks.push({ key: `w${j}`, pos: [wx(v), y, 0.2], size: [0.2, 0.5, 0.1], color: shown && on ? signColor(v) : 'muted', opacity: on ? 1 : 0.4, tags: ['wplyw'], info: `${INFLUENCES[j]}: ${fmtSigned(v, 2)} ms` });
        labels.push(label(`m-v${j}`, [M.valX, y, 0], on ? (shown ? fmtSigned(v, 2) : '0') : '—', { anchor: 'left', style: on ? 'normal' : 'muted', tags: ['wplyw'] }));
      }
    }
    labels.push(label('m-wynik', [M.nameX, RESULT_Y, 0], o.result, { style: 'value', anchor: 'left', tags: ['klatka'] }));
  }
  return {
    actors: [
      { kind: 'lines', id: 'm-tory', series: tracks },
      { kind: 'blocks', id: 'm-wskazniki', shape: 'box', items: marks },
    ],
    labels,
  };
}
const round2 = (x: number): number => Math.round(x * 100) / 100;

// ───────────────────────────── układ kroków ─────────────────────────────

export const STEP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
export const TOP = { left: -11.3, titleY: 10.1, legendY: 9.35 };
/** Histogram czasu klatki (z prawej) i szeroki wykres ładowania (krok 7). */
export const BOX_FRAME: Box = { x0: -0.4, x1: 10.9, y0: -5.2, h: 11.6 };
export const BOX_WIDE: Box = { x0: -9.2, x1: 10.9, y0: -5.2, h: 11.6 };
export const Z_AXIS_Y = -7.7;

/** Pułapki i zadania: kadr o proporcjach ok. 1,45 : 1, wykres na całą szerokość. */
export const SMALL_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 23.4 };
export const SMALL_TOP = { left: -11.3, titleY: 7.3, legendY: 6.6 };
export const BOX_SMALL: Box = { x0: -8.2, x1: 10.9, y0: -5, h: 8.2 };

/** Czasy ładowania (s): histogram, dzwon o tej samej średniej i odchyleniu (przerywany), pole dzwonu poniżej zera. */
export const LOAD_DOMAIN: [number, number] = [-8, 20];
const LOAD_BIN = 0.5;
export function loadChart(load: Float64Array, visible: boolean, box: Box, bell = true): Chart {
  const counts: number[] = new Array(Math.round((LOAD_DOMAIN[1] - LOAD_DOMAIN[0]) / LOAD_BIN)).fill(0);
  if (visible) for (const x of load) {
    const b = Math.floor((x - LOAD_DOMAIN[0]) / LOAD_BIN);
    if (b >= 0 && b < counts.length) counts[b]++;
  }
  const top = 1.2 * Math.max(1, ...counts);
  const scale = LOAD.n * LOAD_BIN;
  const f = (x: number): number => scale * normalPdf(x, LOAD.mean, LOAD.sd);
  return {
    id: 'l-',
    box,
    visible,
    domain: LOAD_DOMAIN,
    top,
    bars: barsOf(counts, LOAD_DOMAIN[0], LOAD_BIN, (c, a, b) => `${fmtNum(a, 1)}–${fmtNum(b, 1)} s: ${fmtInt(c)}`),
    lines: bell ? [{ key: 'dzwon', points: bellPoints(LOAD_DOMAIN, LOAD.mean, LOAD.sd, scale), color: 'muted', width: 2.5, dashed: true, tags: ['dzwon'] }] : [],
    fills: bell ? [{ key: 'ujemne', lo: LOAD_DOMAIN[0], hi: 0, f, color: 'orange', opacity: 0.7, tag: 'ujemne' }] : [],
    markers: [
      { key: 'zero', value: 0, text: '0 s', row: 0, tag: 'ujemne' },
      { key: 'limit', value: LOAD.limit, text: `${fmtInt(LOAD.limit)} s`, row: 0, tag: 'limit' },
    ],
    notes: bell ? [{ key: 'ujemne', x: -0.4, y: 0.5 * top, text: `dzwon: ${pct1(LOAD_NEG)} < 0 s`, anchor: 'right', color: 'orange', style: 'value', tags: ['ujemne'] }] : [],
    xTicks: [-5, 0, 5, 10, 15, 20],
    xFmt: (x) => fmtInt(x),
    yTicks: niceTicks(0, top, 4),
    yFmt: fmtInt,
    xTitle: 'czas ładowania sceny (s)',
    yTitle: 'ładowania',
  };
}

export function frame(cam: CameraSpec, actors: ActorSpec[], labels: LabelItem[], title: string, legend: string, caption: string, top = TOP): SceneSpec {
  const all: LabelItem[] = [
    ...labels,
    label('tytul', [top.left, top.titleY, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [top.left, top.legendY, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  return { camera: cam, actors: [...actors, { kind: 'labels', id: 'podpisy', items: all }], caption };
}
