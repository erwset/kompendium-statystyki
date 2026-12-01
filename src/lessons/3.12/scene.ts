/**
 * Lekcja 3.12 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna):
 *   - z lewej MASZYNA: 12 torów-mnożników od ×0,67 do ×1,49 (wskaźnik pomarańczowy, gdy mnożnik > 1, niebieski,
 *     gdy < 1), pod nimi pasek długości sesji, który rośnie i kurczy się po każdym mnożeniu;
 *   - z prawej HISTOGRAM długości sesji (minuty: 0–90 co 2 min i koszyk „> 90”; albo skala logarytmiczna:
 *     koszyki równej szerokości w ln minut i druga oś „wynik z”), krzywa `ink`, znaczniki `accent`,
 *     pomarańczowe pole = ogon > 60 min.
 * `chartActors` zawsze zwraca tych samych aktorów (ukryty wykres — puste listy), żeby przejścia nie migały.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { niceTicks } from '../../engine/scales';
import { normalPdf } from '../../stats/prob';
import { DOMAIN, FACTORS, HALF, K_MAX, LOG_DOMAIN, MED, MULT_HI, MULT_LO, OVER, binCounts } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const min1 = (x: number): string => `${fmtFixed(x, 1)} min`;
export const pct1 = (x: number): string => `${fmtFixed(100 * x, 1)}%`;
export const mult = (x: number): string => `×${fmtFixed(x, 2)}`;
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
export interface Fill {
  key: string;
  lo: number;
  hi: number;
  f: (x: number) => number;
  color: Color;
  opacity?: number;
  tag?: string;
}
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
  /** Krycie słupków, krzywych i podpisów (przejście minuty ↔ skala logarytmiczna). */
  opacity?: number;
  domain: [number, number];
  top: number;
  bars: Bar[];
  blocks?: BlockItem[];
  lines?: Array<{ key: string; points: Array<[number, number]>; color: Color; width?: number; dashed?: boolean; tags?: string[] }>;
  markers?: Marker[];
  fills?: Fill[];
  spans?: Span[];
  notes?: Array<{ key: string; x: number; y: number; text: string; anchor?: LabelItem['anchor']; color?: Color; style?: LabelItem['style']; tags?: string[] }>;
  xTicks: number[];
  xFmt: (v: number) => string;
  yTicks: number[];
  yFmt: (v: number) => string;
  xTitle: string;
  yTitle: string;
  /** Druga oś pod spodem: wynik z = (ln wartości − ln mediany) / σ (wykres w ln minut). */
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
  const fade = c.opacity ?? 1;
  if (c.visible) {
    c.bars.forEach((b, i) => {
      const hgt = Y(b.h) - box.y0;
      if (hgt < 0.005) return;
      items.push({ key: `${id}${i}`, pos: [(X(b.lo) + X(b.hi)) / 2, box.y0 + hgt / 2, 0], size: [(X(b.hi) - X(b.lo)) * 0.86, hgt, 0.3], color: b.color ?? 'blue', opacity: fade, tags: ['dane'], info: b.info });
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
        fillItems.push({ key: `${f.key}${Math.round((x - domain[0]) / step)}`, pos: [(X(x) + X(xm)) / 2, box.y0 + hgt / 2, 0.4], size: [X(xm) - X(x), hgt, 0.1], color: f.color, opacity: (f.opacity ?? 0.5) * fade, tags: [f.tag ?? f.key] });
      }
    }
    for (const l of c.lines ?? []) {
      const pts = l.points.filter(([x]) => inside(x, domain));
      if (pts.length > 1) series.push({ key: `${id}${l.key}`, points: pts.map(([x, y]) => [X(x), Y(y), 0.5] as Vec3), color: l.color, width: l.width ?? 2, dashed: l.dashed, opacity: fade, tags: l.tags });
    }
    const markTop = box.y0 + box.h + 0.35;
    for (const m of c.markers ?? []) {
      if (!inside(m.value, domain)) continue;
      const x = X(m.value);
      const y = markTop + m.row * ROW;
      const color = m.color ?? 'accent';
      series.push({ key: `${id}m-${m.key}`, points: [[x, box.y0, 0.6], [x, y - 0.05, 0.6]], color, width: 2, dashed: m.dashed, opacity: fade, tags: [m.tag ?? m.key] });
      const nearLeft = x - box.x0 < 2.6;
      labels.push(label(`${id}m-${m.key}`, [nearLeft ? Math.max(x, box.x0 + 1) : x, nearLeft ? y + 0.25 : y, 0], m.text, { style: 'muted', color, anchor: nearLeft ? 'left' : 'bottom', opacity: fade, tags: [m.tag ?? m.key] }));
    }
    for (const s of c.spans ?? []) {
      const y = box.y0 + s.y * box.h;
      const xa = X(Math.max(s.lo, domain[0]));
      const xb = X(Math.min(s.hi, domain[1]));
      series.push({ key: `${id}s-${s.key}`, points: [[xa, y, 0.6], [xb, y, 0.6]], color: 'accent', width: 2.5, opacity: fade, tags: [s.tag ?? s.key] });
      for (const xe of [xa, xb]) series.push({ key: `${id}s-${s.key}-${xe === xa ? 'a' : 'b'}`, points: [[xe, y - 0.18, 0.6], [xe, y + 0.18, 0.6]], color: 'accent', width: 2.5, opacity: fade, tags: [s.tag ?? s.key] });
      const hw = 0.14 * s.text.length + 0.2;
      const xl = Math.min(box.x1 - hw, Math.max(box.x0 + hw, (xa + xb) / 2));
      labels.push(label(`${id}s-${s.key}`, [xl, y + 0.08, 0], s.text, { style: 'value', color: 'accent', anchor: 'bottom', opacity: fade, tags: [s.tag ?? s.key] }));
    }
    for (const n of c.notes ?? []) labels.push(label(`${id}${n.key}`, [X(n.x), Y(n.y), 0], n.text, { anchor: n.anchor ?? 'left', color: n.color, style: n.style ?? 'muted', opacity: fade, tags: n.tags }));
  }
  const span = domain[1] - domain[0];
  const xt: AxisTick[] = c.xTicks.filter((v) => inside(v, domain)).map((v) => ({ t: (v - domain[0]) / span, label: c.xFmt(v) }));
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
    const every = Math.max(1, Math.ceil(1 / ((c.z.sd / span) * (box.x1 - box.x0))));
    for (let z = -4; z <= 4; z++) {
      const v = c.z.mu + z * c.z.sd;
      if (inside(v, domain) && z % every === 0) zt.push({ t: (v - domain[0]) / span, label: fmtInt(z) });
    }
    actors.push({ kind: 'axis', id: `${id}os-z`, from: [box.x0, c.z.y, 0], to: [box.x1, c.z.y, 0], ticks: zv ? zt : [], title: 'wynik z', opacity: zv ? 1 : 0 });
  }
  return { actors, labels };
}

/** Punkty krzywej f w dziedzinie. */
export function curvePoints(domain: [number, number], f: (x: number) => number, n = 200): Array<[number, number]> {
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = domain[0] + ((domain[1] - domain[0]) * i) / n;
    return [x, f(x)] as [number, number];
  });
}
/** Gęstość logarytmiczno-normalna (na minutę) i gęstość ln minut (dzwon). */
export const logNormalPdf = (x: number, med: number, sig: number): number => (x <= 0 ? 0 : normalPdf(Math.log(x), Math.log(med), sig) / x);
export const lnPdf = (u: number, med: number, sig: number): number => normalPdf(u, Math.log(med), sig);

/** Podziałki osi: minuty i skala logarytmiczna (pozycje w ln minut, podpisy w minutach). */
export const MIN_TICKS = [0, 15, 30, 45, 60, 75, 90];
export const LOG_TICKS = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].map(Math.log).filter((u) => u >= LOG_DOMAIN[0] && u <= LOG_DOMAIN[1]);
export const fmtLogTick = (u: number): string => fmtNum(Math.exp(u), 1);
export const OVER_TEXT = `> ${fmtInt(OVER)}`;

// ───────────────────────────── histogram długości sesji ─────────────────────────────

export interface SessionChartOpts {
  id: string;
  box: Box;
  v: Float64Array;
  /** Parametry krzywej (mediana, σ). */
  med: number;
  sig: number;
  log: boolean;
  visible?: boolean;
  /** Ile pierwszych sesji w histogramie (domyślnie wszystkie); 0 — puste koszyki. */
  shown?: number;
  /** Czy rysować krzywą rozkładu (ink). */
  curve?: boolean;
  /** Dzwon o tej samej średniej i odchyleniu (muted, przerywany). */
  bell?: { mean: number; sd: number } | null;
  /** Pomarańczowe pole: ogon powyżej progu (min). */
  tail?: number | null;
  markers?: Marker[];
  spans?: Span[];
  blocks?: BlockItem[];
  /** Położenie osi wyniku z i czy ją pokazać (domyślnie: na skali logarytmicznej). */
  zY?: number;
  zShow?: boolean;
  opacity?: number;
  /** Najmniejsza wysokość osi y (klocki w kroku 1). */
  minTop?: number;
  /** Ile sesji przypada na krzywą (domyślnie shown). */
  scaleN?: number;
}

const NB_MIN = Math.round((DOMAIN[1] - DOMAIN[0]) / 2);
const NB_LOG = Math.round((LOG_DOMAIN[1] - LOG_DOMAIN[0]) / 0.125);

export function sessionChart(o: SessionChartOpts): Chart {
  const visible = o.visible ?? true;
  const shown = o.shown ?? o.v.length;
  const nScale = o.scaleN ?? shown;
  const bin = o.log ? 0.125 : 2;
  const lo = o.log ? LOG_DOMAIN[0] : DOMAIN[0];
  const { counts, outside } = visible && shown > 0 ? binCounts(o.v, lo, bin, o.log ? NB_LOG : NB_MIN, shown, !o.log, o.log ? Math.log : undefined) : { counts: [] as number[], outside: 0 };
  const f = o.log ? (u: number): number => nScale * bin * lnPdf(u, o.med, o.sig) : (x: number): number => nScale * bin * logNormalPdf(x, o.med, o.sig);
  const peak = o.log ? nScale * bin * lnPdf(Math.log(o.med), o.med, o.sig) : nScale * bin * logNormalPdf(o.med * Math.exp(-o.sig * o.sig), o.med, o.sig);
  const curve = o.curve ?? shown > 0;
  const top = Math.max(o.minTop ?? 10, 1.15 * Math.max(0, ...counts), curve ? 1.12 * peak : 0);
  const cDomain: [number, number] = o.log ? LOG_DOMAIN : [0.05, OVER];
  const lines: NonNullable<Chart['lines']> = [];
  if (curve) lines.push({ key: 'krzywa', points: curvePoints(cDomain, f), color: 'ink', width: 2.5, tags: ['krzywa'] });
  if (o.bell) {
    const b = o.bell;
    const g = o.log ? (u: number): number => nScale * bin * normalPdf(Math.exp(u), b.mean, b.sd) * Math.exp(u) : (x: number): number => nScale * bin * normalPdf(x, b.mean, b.sd);
    lines.push({ key: 'dzwon', points: curvePoints(cDomain, g), color: 'muted', width: 2.5, dashed: true, tags: ['dzwon'] });
  }
  const bars: Bar[] = counts.map((c, i) => {
    const a = lo + i * bin;
    const over = !o.log && i === counts.length - 1;
    const info = o.log ? `${fmtNum(Math.exp(a), 1)}–${fmtNum(Math.exp(a + bin), 1)} min: ${sesji(c)}` : over ? `ponad ${fmtInt(OVER)} min: ${sesji(c)}` : `${fmtInt(a)}–${fmtInt(a + bin)} min: ${sesji(c)}`;
    return { lo: a, hi: a + bin, h: c, info, ...(over ? { color: 'blueSoft' as Color } : {}) };
  });
  const notes: NonNullable<Chart['notes']> = [];
  if (visible && shown > 0 && !o.log) notes.push({ key: 'over', x: OVER + 1, y: counts[counts.length - 1] + 0.05 * top, text: OVER_TEXT, anchor: 'bottom' });
  if (visible && o.log && outside > 0) notes.push({ key: 'poza', x: LOG_DOMAIN[1], y: 0.5 * top, text: `poza osią: ${sesji(outside)}`, anchor: 'right' });
  const fills: Fill[] = [];
  if (o.tail != null) fills.push({ key: 'ogon', lo: o.log ? Math.log(o.tail) : o.tail, hi: o.log ? LOG_DOMAIN[1] : OVER, f, color: 'orange', opacity: 0.7, tag: 'ogon' });
  return {
    id: o.id,
    box: o.box,
    visible,
    opacity: o.opacity,
    domain: o.log ? LOG_DOMAIN : DOMAIN,
    top,
    bars,
    blocks: o.blocks,
    lines,
    markers: o.markers,
    fills,
    spans: o.spans,
    notes,
    xTicks: o.log ? LOG_TICKS : MIN_TICKS,
    xFmt: o.log ? fmtLogTick : (x) => fmtInt(x),
    yTicks: niceTicks(0, top, 4),
    yFmt: fmtInt,
    xTitle: o.log ? 'długość sesji (min, skala logarytmiczna)' : 'długość sesji (min)',
    yTitle: 'sesje',
    ...(o.zY !== undefined ? { z: { mu: Math.log(o.med), sd: o.sig, visible: (o.zShow ?? o.log) && o.log && visible, y: o.zY } } : {}),
  };
}

/** Znaczniki w minutach przeliczone na oś wykresu (ln minut na skali logarytmicznej). */
export const onAxis = (log: boolean, ms: Marker[]): Marker[] => (log ? ms.map((m) => ({ ...m, value: Math.log(m.value) })) : ms);

// ───────────────────────────── maszyna ─────────────────────────────

export interface MachineLook {
  /** Pokazane mnożniki (2 miejsca); null — mnożnik jeszcze nie działa (wskaźnik w środku). */
  mults: Array<number | null>;
  /** Tekst pod paskiem długości. */
  result: string;
  visible: boolean;
}

const M = { nameX: -11.3, bx0: -7.9, bx1: -4.9, valX: -4.65, rowTop: 6.2, rowStep: 0.95, headY: 7.05 };
/** Pasek długości: od 0 do CAP minut (dłuższe sesje — pasek do końca toru). */
export const CAP = 48;
export const MACHINE_SUM_Y = M.rowTop - K_MAX * M.rowStep - 0.35;
const RESULT_Y = MACHINE_SUM_Y - 1.1;
const wx = (m: number): number => M.bx0 + ((Math.log(m) + HALF) / (2 * HALF)) * (M.bx1 - M.bx0);
const multColor = (m: number): Color => (m > 1 ? 'orange' : m < 1 ? 'blue' : 'neutral');

export function machineActors(o: MachineLook): { actors: ActorSpec[]; labels: LabelItem[] } {
  const tracks: LineSeries[] = [];
  const marks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  if (o.visible) {
    labels.push(label('m-naglowek', [M.nameX, M.headY, 0], `mnożniki (każdy od ${mult(MULT_LO)} do ${mult(MULT_HI)})`, { style: 'muted', anchor: 'left' }));
    let value = MED;
    for (let j = 0; j < K_MAX; j++) {
      const y = M.rowTop - j * M.rowStep;
      const m = o.mults[j];
      const on = m !== null;
      if (on) value *= m;
      tracks.push({ key: `t${j}`, points: [[M.bx0, y, 0], [M.bx1, y, 0]], color: on ? 'ink' : 'muted', width: 1.5, opacity: on ? 0.55 : 0.35 });
      tracks.push({ key: `z${j}`, points: [[(M.bx0 + M.bx1) / 2, y - 0.22, 0], [(M.bx0 + M.bx1) / 2, y + 0.22, 0]], color: on ? 'ink' : 'muted', width: 1.5, opacity: on ? 0.7 : 0.35 });
      labels.push(label(`m-n${j}`, [M.nameX, y, 0], FACTORS[j], { style: 'muted', anchor: 'left' }));
      marks.push({ key: `w${j}`, pos: [on ? wx(m) : (M.bx0 + M.bx1) / 2, y, 0.2], size: [0.2, 0.5, 0.1], color: on ? multColor(m) : 'muted', opacity: on ? 1 : 0.4, tags: ['mnoznik'], info: `${FACTORS[j]}: ${on ? mult(m) : '—'}` });
      labels.push(label(`m-v${j}`, [M.valX, y, 0], on ? mult(m) : '—', { anchor: 'left', style: on ? 'normal' : 'muted', tags: ['mnoznik'] }));
    }
    const y = MACHINE_SUM_Y;
    const w = (Math.min(value, CAP) / CAP) * (M.bx1 - M.bx0);
    tracks.push({ key: 'tsum', points: [[M.bx0, y, 0], [M.bx1, y, 0]], color: 'ink', width: 2, opacity: 0.55 });
    tracks.push({ key: 'zsum', points: [[M.bx0, y - 0.22, 0], [M.bx0, y + 0.22, 0]], color: 'ink', width: 1.5, opacity: 0.7 });
    marks.push({ key: 'dlugosc', pos: [M.bx0 + w / 2, y, 0.2], size: [Math.max(0.06, w), 0.42, 0.1], color: 'blue', tags: ['sesja'] });
    labels.push(label('m-n-dl', [M.nameX, y, 0], 'długość', { anchor: 'left' }));
    labels.push(label('m-v-dl', [M.valX, y, 0], min1(value), { anchor: 'left', tags: ['sesja'] }));
    labels.push(label('m-wynik', [M.nameX, RESULT_Y, 0], o.result, { anchor: 'left', tags: ['sesja'] }));
  }
  return {
    actors: [
      { kind: 'lines', id: 'm-tory', series: tracks },
      { kind: 'blocks', id: 'm-wskazniki', shape: 'box', items: marks },
    ],
    labels,
  };
}

// ───────────────────────────── układ ─────────────────────────────

export const STEP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
export const TOP = { left: -11.3, titleY: 10.1, legendY: 9.35 };
export const BOX_FRAME: Box = { x0: -0.4, x1: 10.9, y0: -5.2, h: 11.6 };
export const Z_AXIS_Y = -7.7;
/** Pułapki i zadania: kadr o proporcjach ok. 1,45 : 1, wykres na całą szerokość. */
export const SMALL_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 23.4 };
export const SMALL_TOP = { left: -11.3, titleY: 7.3, legendY: 6.6 };
export const BOX_SMALL: Box = { x0: -8.2, x1: 10.9, y0: -4.4, h: 8.2 };
export const Z_SMALL_Y = -6.5;
/** Piaskownica: wykres na cały kadr kroków. */
export const BOX_SB: Box = { x0: -9.0, x1: 10.9, y0: -5.2, h: 11.2 };

export function frame(cam: CameraSpec, actors: ActorSpec[], labels: LabelItem[], title: string, legend: string, caption: string, top = TOP): SceneSpec {
  const all: LabelItem[] = [
    ...labels,
    label('tytul', [top.left, top.titleY, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [top.left, top.legendY, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  return { camera: cam, actors: [...actors, { kind: 'labels', id: 'podpisy', items: all }], caption };
}
