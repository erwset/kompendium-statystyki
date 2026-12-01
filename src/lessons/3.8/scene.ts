/**
 * Lekcja 3.8 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna):
 *   - kroki 1–2: WYKRES generatora (oś 0–1, potem 0–300 ms) — słupki niebieskie, obrys `ink` = prostokąt modelu;
 *   - kroki 3–8: OŚ CZASU u góry (szare kreski zapisów co 100 ms, pomarańczowe zdarzenia, niebieskie strzałki do zapisu),
 *     pod nią histogram spóźnień (na całą szerokość albo z lewej), z prawej — dystrybuanta (krok 5) albo histogram
 *     błędu przy najbliższym zapisie (kroki 6–8), w tej samej skali.
 * `chartActors` rysuje dowolny wykres w prostokącie i zawsze zwraca tych samych aktorów (ukryty wykres — puści, osie
 * przezroczyste), żeby przejścia nie migały. Korzystają z niej pułapki, piaskownica i zadania.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, PlaneSpec, SceneSpec, Vec3 } from '../../engine/types';
import { CYCLE, TL_SPAN, round } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const liczb = (n: number): string => fmtCount(n, 'liczba', 'liczby', 'liczb');
export const zdarzen = (n: number): string => fmtCount(n, 'zdarzenie', 'zdarzenia', 'zdarzeń');
/** Milisekundy z jednym miejscem po przecinku (gdy trzeba). */
export const ms = (x: number, d = 1): string => `${fmtNum(x, d)} ms`;
export const ms1 = (x: number): string => `${fmtFixed(round(x, 1), 1)} ms`;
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
  tags?: string[];
  info: string;
}

export interface Marker {
  key: string;
  value: number;
  text: string;
  row: number;
  tag?: string;
  dashed?: boolean;
  /** Kolor kreski i podpisu (domyślnie accent). */
  color?: Color;
}

export interface Chart {
  /** Przedrostek id aktorów i kluczy. */
  id: string;
  box: Box;
  visible: boolean;
  /** Zakres osi x i wysokość, która sięga góry prostokąta. */
  domain: [number, number];
  top: number;
  bars: Bar[];
  /** Linie w jednostkach danych (obrys modelu, dystrybuanta, odczyt). */
  lines?: Array<{ key: string; points: Array<[number, number]>; color: Color; width?: number; dashed?: boolean; opacity?: number; tags?: string[] }>;
  markers?: Marker[];
  /** Odcinek średnia ± odchylenie (w danych). */
  spread?: { mean: number; sd: number; text: string };
  /** Pomarańczowe pole: odcinek, o który pada pytanie. */
  region?: { lo: number; hi: number; text?: string } | null;
  xTicks: number[];
  xFmt?: (v: number) => string;
  yTicks: number[];
  yFmt: (v: number) => string;
  xTitle: string;
  yTitle: string;
  /** Podpisy w jednostkach danych (x, y w skali wykresu). */
  notes?: Array<{ key: string; x: number; y: number; text: string; anchor?: LabelItem['anchor']; color?: Color; style?: LabelItem['style']; tags?: string[] }>;
}

export function chartGeom(c: Pick<Chart, 'box' | 'domain' | 'top'>) {
  const { box, domain, top } = c;
  const X = (v: number): number => box.x0 + ((v - domain[0]) / (domain[1] - domain[0])) * (box.x1 - box.x0);
  const Y = (h: number): number => box.y0 + Math.min(1.04, Math.max(0, h / top)) * box.h;
  return { X, Y };
}

const ROW = 0.75;

export function chartActors(c: Chart): { actors: ActorSpec[]; labels: LabelItem[] } {
  const { box, id } = c;
  const { X, Y } = chartGeom(c);
  const items: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const planes: PlaneSpec[] = [];
  const op = c.visible ? 1 : 0;
  if (c.visible) {
    c.bars.forEach((b, i) => {
      const hgt = Math.max(0.02, Y(b.h) - box.y0);
      items.push({ key: `${id}${i}`, pos: [(X(b.lo) + X(b.hi)) / 2, box.y0 + hgt / 2, 0], size: [(X(b.hi) - X(b.lo)) * 0.88, hgt, 0.3], color: b.color ?? 'blue', tags: b.tags ?? ['dane'], info: b.info });
    });
    for (const l of c.lines ?? []) series.push({ key: `${id}${l.key}`, points: l.points.map(([x, y]) => [X(x), Y(y), 0.5] as Vec3), color: l.color, width: l.width ?? 2, dashed: l.dashed, opacity: l.opacity, tags: l.tags });
    const markTop = box.y0 + box.h + 0.5;
    for (const m of c.markers ?? []) {
      const x = X(m.value);
      const y = markTop + m.row * ROW;
      const color = m.color ?? 'accent';
      series.push({ key: `${id}m-${m.key}`, points: [[x, box.y0, 0.6], [x, y - 0.25, 0.6]], color, width: 2.5, dashed: m.dashed, tags: [m.tag ?? m.key] });
      const right = x > (box.x0 + box.x1) / 2 + (box.x1 - box.x0) * 0.1;
      labels.push(label(`${id}m-${m.key}`, [right ? x + 0.1 : Math.max(x - 0.1, box.x0 + 1.9), y, 0], m.text, { style: 'value', color, anchor: right ? 'right' : 'left', tags: [m.tag ?? m.key] }));
    }
    if (c.spread) {
      const y = box.y0 + box.h * 0.84;
      const xa = X(c.spread.mean - c.spread.sd);
      const xb = X(c.spread.mean + c.spread.sd);
      series.push({ key: `${id}rozrzut`, points: [[xa, y, 0.6], [xb, y, 0.6]], color: 'accent', width: 3, dashed: true, tags: ['rozrzut'] });
      labels.push(label(`${id}rozrzut`, [(xa + xb) / 2, y + 0.15, 0], c.spread.text, { style: 'value', color: 'accent', anchor: 'bottom', tags: ['rozrzut'] }));
    }
    for (const n of c.notes ?? []) labels.push(label(`${id}${n.key}`, [X(n.x), Y(n.y), 0], n.text, { anchor: n.anchor ?? 'left', color: n.color, style: n.style ?? 'muted', tags: n.tags }));
  }
  const r = c.visible && c.region ? c.region : null;
  planes.push({
    kind: 'plane',
    id: `${id}pole`,
    center: r ? [(X(r.lo) + X(r.hi)) / 2, box.y0 + box.h / 2, -0.3] : [(box.x0 + box.x1) / 2, box.y0 + box.h / 2, -0.3],
    size: [r ? Math.max(0.01, X(r.hi) - X(r.lo)) : 0.01, box.h],
    normal: 'z',
    color: 'orange',
    opacity: r ? 0.16 : 0,
    tags: ['pytanie'],
  });
  // podpis pola zostaje w obrębie wykresu (szacunek: ok. 0,16 jednostki sceny na pół znaku podpisu)
  const half = r?.text ? r.text.length * 0.16 : 0;
  const mid = r ? Math.min(box.x1 - half, Math.max(box.x0 + half, (X(r.lo) + X(r.hi)) / 2)) : 0;
  if (r?.text) labels.push(label(`${id}pole`, [mid, box.y0 + box.h * 0.93, 0], r.text, { style: 'value', color: 'orange', anchor: 'center', tags: ['pytanie'] }));
  const fmtX = c.xFmt ?? ((v: number) => fmtInt(v));
  const xt: AxisTick[] = c.xTicks.map((v) => ({ t: (v - c.domain[0]) / (c.domain[1] - c.domain[0]), label: fmtX(v) }));
  const yt: AxisTick[] = c.yTicks.filter((v) => v <= c.top).map((v) => ({ t: v / c.top, label: c.yFmt(v) }));
  const actors: ActorSpec[] = [
    ...planes,
    { kind: 'blocks', id: `${id}slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}linie`, series },
    { kind: 'axis', id: `${id}os-x`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: xt, title: c.xTitle, opacity: op },
    { kind: 'axis', id: `${id}os-y`, from: [box.x0 - 0.3, box.y0, 0], to: [box.x0 - 0.3, box.y0 + box.h, 0], ticks: yt, tickDir: [-1, 0, 0], title: c.yTitle, opacity: op },
  ];
  return { actors, labels };
}

/** Kreski osi y: okrągłe wartości do `top`. */
export const yTicksFor = (top: number, n = 4): number[] => niceTicks(0, top, n);

/** Linia obrysu „schodkami” z wysokości koszyków (w danych). */
export function stepOutline(edges: number[], heights: number[]): Array<[number, number]> {
  const pts: Array<[number, number]> = [[edges[0], 0]];
  heights.forEach((h, i) => pts.push([edges[i], h], [edges[i + 1], h]));
  pts.push([edges[edges.length - 1], 0]);
  return pts;
}

/** Słupki z liczebności koszyków od lo do hi. */
export function barsOf(counts: number[], lo: number, hi: number, scale: number, info: (i: number, c: number, a: number, b: number) => string, color?: (a: number, b: number) => Color): Bar[] {
  const w = (hi - lo) / counts.length;
  return counts.map((c, i) => {
    const a = lo + i * w;
    const b = a + w;
    return { lo: a, hi: b, h: c * scale, info: info(i, c, a, b), ...(color ? { color: color(a, b) } : {}) };
  });
}

// ───────────────────────────── oś czasu ─────────────────────────────

export interface TimelineLook {
  /** Chwile zdarzeń (ms) — rysujemy te w pierwszych TL_SPAN ms. */
  t: Float64Array;
  /** 'last' — strzałka do ostatniego zapisu; 'near' — do najbliższego; null — bez strzałek. */
  mode: 'last' | 'near' | null;
  /** Do której chwili (ms) zdarzenia już spadły (animacja); domyślnie całe okno. */
  until?: number;
  /** Animacja kroku 6: od tej chwili (ms) strzałki już wskazują najbliższy zapis. */
  flipUntil?: number;
  visible: boolean;
}

export interface TimelineGeom {
  x0: number;
  x1: number;
  y: number;
}

const visCache = new WeakMap<Float64Array, number[]>();
/** Indeksy zdarzeń w pierwszych TL_SPAN ms, w kolejności czasu. */
export function visibleEvents(t: Float64Array): number[] {
  let v = visCache.get(t);
  if (!v) {
    v = [];
    for (let i = 0; i < t.length; i++) if (t[i] < TL_SPAN) v.push(i);
    v.sort((a, b) => t[a] - t[b]);
    visCache.set(t, v);
  }
  return v;
}

const REC_H = 1.5;
const EV_H = 0.9;

export function timelineActors(g: TimelineGeom, o: TimelineLook): ActorSpec[] {
  const tx = (m: number): number => g.x0 + (m / TL_SPAN) * (g.x1 - g.x0);
  const recs: BlockItem[] = [];
  const evs: BlockItem[] = [];
  const series: LineSeries[] = [];
  if (o.visible) {
    for (let m = 0; m <= TL_SPAN; m += CYCLE) recs.push({ key: m, pos: [tx(m), g.y + REC_H / 2, 0], size: [0.06, REC_H, 0.1], color: 'neutral', tags: ['zapis'], info: `zapis pozycji: ${fmtInt(m)} ms` });
    const until = o.until ?? TL_SPAN;
    visibleEvents(o.t).forEach((i, k) => {
      const t = o.t[i];
      if (t > until) return;
      const fall = Math.min(1, (until - t) / 60);
      evs.push({ key: i, pos: [tx(t), g.y + EV_H / 2 + (1 - fall) * 1.2, 0.2], size: [0.09, EV_H, 0.1], color: 'orange', tags: ['zdarzenie'], info: `zdarzenie w ${fmtFixed(t, 1)} ms` });
      if (!o.mode || fall < 1) return;
      const last = CYCLE * Math.floor(t / CYCLE);
      const near = t - last <= CYCLE / 2 ? last : last + CYCLE;
      const useNear = o.mode === 'near' && (o.flipUntil === undefined || t <= o.flipUntil);
      const rec = useNear ? near : last;
      const y = g.y + EV_H + 0.25 + (k % 3) * 0.22;
      const xe = tx(t);
      const xr = tx(rec);
      const dir = xr < xe ? 1 : -1;
      const head = Math.min(0.18, Math.abs(xe - xr) * 0.5);
      series.push({
        key: `s${i}`,
        points: [[xe, g.y + EV_H, 0.3], [xe, y, 0.3], [xr, y, 0.3]],
        color: 'blue',
        width: 2,
        tags: ['strzalka'],
      });
      series.push({ key: `g${i}`, points: [[xr + dir * head, y + head * 0.6, 0.3], [xr, y, 0.3], [xr + dir * head, y - head * 0.6, 0.3]], color: 'blue', width: 2, tags: ['strzalka'] });
    });
  }
  const ticks: AxisTick[] = Array.from({ length: TL_SPAN / CYCLE + 1 }, (_, k) => ({ t: (k * CYCLE) / TL_SPAN, label: k * CYCLE === TL_SPAN ? `${fmtInt(TL_SPAN)} ms` : fmtInt(k * CYCLE) }));
  return [
    { kind: 'blocks', id: 'tl-zapisy', shape: 'box', items: recs },
    { kind: 'blocks', id: 'tl-zdarzenia', shape: 'box', items: evs },
    { kind: 'lines', id: 'tl-strzalki', series },
    { kind: 'axis', id: 'tl-os', from: [g.x0, g.y, 0], to: [g.x1, g.y, 0], ticks, opacity: o.visible ? 1 : 0 },
  ];
}

// ───────────────────────────── układ kroków ─────────────────────────────

export const STEP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
export const TOP = { left: -11.2, titleY: 10.1, legendY: 9.35 };
export const TL: TimelineGeom = { x0: -10, x1: 10, y: 6.0 };
export const BOX_GEN: Box = { x0: -9.0, x1: 10.6, y0: -8.0, h: 14.2 };
export const BOX_FULL: Box = { x0: -9.0, x1: 10.6, y0: -8.0, h: 9.2 };
export const BOX_LEFT: Box = { x0: -9.0, x1: -0.9, y0: -8.0, h: 9.2 };
export const BOX_RIGHT: Box = { x0: 2.6, x1: 10.7, y0: -8.0, h: 9.2 };

export function frame(cam: CameraSpec, actors: ActorSpec[], labels: LabelItem[], title: string, legend: string, caption: string, top = TOP): SceneSpec {
  const all: LabelItem[] = [
    ...labels,
    label('tytul', [top.left, top.titleY, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [top.left, top.legendY, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  return { camera: cam, actors: [...actors, { kind: 'labels', id: 'podpisy', items: all }], caption };
}
