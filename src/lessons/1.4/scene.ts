/**
 * Lekcja 1.4 — budowa obrazu. Czyste funkcje: „wygląd” (liczby opisujące, co widać) → SceneSpec.
 *
 * Pas = pozioma oś czasu klatki z klockami-sesjami (niebieskie; błędny zapis pomarańczowy), trójkąt średniej
 * (`accent`) pod osią, odcinki od klocka do średniej, kwadraty na tych odcinkach (pole w ms², ta sama skala
 * w poziomie i w pionie), średni kwadrat obok osi, odcinek „średnia ± odchylenie” na osi, przerywane linie
 * kwartyli i mediany (`ink`), klamry rozstępu i IQR, odległości od mediany nad klockami.
 * Animacje kroków mieszają dwa wyglądy liczbowo (`mixLook`), więc każda klatka to zwykły render.
 * Histogram (piaskownica, pułapki) — słupki z osią liczby sesji i klamrami przedziałów nad nimi.
 */
import { lerp } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import { SCENE_AREA, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, PlaneSpec, SceneSpec, Vec3 } from '../../engine/types';
import { mean, median, quartiles, variance } from '../../stats/describe';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Miejscownik: „przy 5 sesjach”. */
export const sesjachLoc = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
/** Liczba do dwóch miejsc, bez zbędnych zer. */
export const fx = (x: number, d = 2): string => fmtNum(x, d);
export const withUnit = (x: number, unit: string, d = 2): string => `${fx(x, d)} ${unit}`;

// ───────────────────────────── kamery ─────────────────────────────

export interface View {
  cam: CameraSpec;
  area: PixelArea;
}
const cam = (viewHeight: number, cy = 0): CameraSpec => ({ mode: 'ortho', position: [0, cy, 30], target: [0, cy, 0], viewHeight, viewWidth: 22 });
/** Kroki i piaskownica (684 × 631 px), pułapki (667 × 450), zadania (624 × 470). */
export const STEPS_VIEW: View = { cam: cam(20.3), area: SCENE_AREA.kroki };
export const TRAP_VIEW: View = { cam: cam(14.84), area: SCENE_AREA.pulapki };
export const TASK_VIEW: View = { cam: cam(16.6), area: SCENE_AREA.zadania };

/** Połowa widocznej wysokości kadru (jednostki sceny). */
export const halfHeight = (v: View): number => Math.max(v.cam.viewHeight ?? 12, (v.cam.viewWidth ?? 0) / (v.area.W / v.area.H)) / 2;

// ───────────────────────────── oś pasa ─────────────────────────────

/** Odwzorowanie wartości (ms albo s) na x sceny. Skala pionowa kwadratów jest ta sama. */
export interface Track {
  d0: number;
  d1: number;
  x0: number;
  x1: number;
  unit: string;
}
export const TRACK: Track = { d0: 5, d1: 40, x0: -7, x1: 9.6, unit: 'ms' };
export const xOf = (tr: Track, v: number): number => tr.x0 + ((v - tr.d0) * (tr.x1 - tr.x0)) / (tr.d1 - tr.d0);
export const unitLen = (tr: Track): number => (tr.x1 - tr.x0) / (tr.d1 - tr.d0);

/** Kreski osi: liczby całkowite; przy wąskiej dziedzinie — z jednym miejscem. */
function trackAxis(id: string, tr: Track, y: number, opacity: number, title?: string): AxisSpec {
  const fmt = (v: number): string => fx(v, 1);
  return { kind: 'axis', id, from: [tr.x0, y, 0], to: [tr.x1, y, 0], ticks: axisTicks([tr.d0, tr.d1], 7, fmt), opacity, ...(title ? { title } : {}) };
}

// ───────────────────────────── wygląd pasa ─────────────────────────────

/** Liczby opisujące jeden pas. Wszystkie krycia 0…1; mieszane liczbowo w animacjach. */
export interface LaneLook {
  key: string;
  name: string;
  /** Położenia klocków (mieszane w animacji). */
  values: number[];
  /** Zestaw, z którego liczone są podpisy (nie mieszany). */
  shown: number[];
  orange: boolean[];
  y: number;
  alpha: number;
  meanVis: number;
  range: number;
  segs: number;
  /** Wysokość kwadratów 0…1 (0 = odcinek na osi). */
  grow: number;
  areaLabels: number;
  /** 0 = kwadraty na miejscu, 0,5 = w stosie obok osi, 1 = scalone w średni kwadrat. */
  stack: number;
  sqAlpha: number;
  sdSeg: number;
  quart: number;
  mad: number;
  /** Dzielnik wariancji: 0 → liczba wartości (domyślnie), 1 → liczba − 1 (piaskownica). */
  ddof?: 0 | 1;
}

export const baseLane = (key: string, name: string, values: readonly number[], y: number): LaneLook => ({
  key,
  name,
  values: [...values],
  shown: [...values],
  orange: values.map(() => false),
  y,
  alpha: 1,
  meanVis: 0,
  range: 0,
  segs: 0,
  grow: 0,
  areaLabels: 0,
  stack: 0,
  sqAlpha: 1,
  sdSeg: 0,
  quart: 0,
  mad: 0,
});

const NUM_FIELDS = ['y', 'alpha', 'meanVis', 'range', 'segs', 'grow', 'areaLabels', 'stack', 'sqAlpha', 'sdSeg', 'quart', 'mad'] as const;
type NumField = (typeof NUM_FIELDS)[number];

/** Mieszanka dwóch wyglądów pasa w chwili p; `over` — własne postępy dla wybranych pól. */
export function mixLane(a: LaneLook, b: LaneLook, p: number, over: Partial<Record<NumField | 'values', number>> = {}): LaneLook {
  const out: LaneLook = { ...b, values: b.values.map((v, i) => lerp(a.values[i] ?? v, v, over.values ?? p)), orange: p < 0.5 ? a.orange : b.orange, shown: p < 0.5 ? a.shown : b.shown, name: p < 0.5 ? a.name : b.name };
  for (const f of NUM_FIELDS) out[f] = lerp(a[f], b[f], over[f] ?? p);
  return out;
}

// ───────────────────────────── render pasa ─────────────────────────────

/** Wysokości elementów nad osią pasa (jednostki sceny). */
const H = { madRow: 0.65, madStep: 0.55, iqr: 1.75, medTop: 2.2, medLabel: 2.5, range: 3.0, segBase: 0.5, segStep: 0.2, devLabel: 1.6, devStep: 0.75 };
const SQ_OPACITY = 0.32;
const BLOCK = 0.38;

export interface LaneOptions {
  track: Track;
  view: View;
  /** Położenie stosu kwadratów (wartość na osi). */
  stackAt: number;
}

interface PxBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Prostokąt podpisu w jednostkach sceny (ten sam szacunek co w testach: znak ok. 7 px, wysokość ok. 18 px). */
function boxOf(v: View, l: LabelItem): PxBox {
  const u = unitsPerPixel(v.cam, v.area);
  const w = (l.text.length * (l.style === 'muted' ? 6.6 : 7) + 10) * u;
  const h = 18.5 * u;
  const [px, py] = l.pos;
  let x0 = px - w / 2;
  if (l.anchor === 'left') x0 = px + 4 * u;
  if (l.anchor === 'right') x0 = px - 4 * u - w;
  return { x0, x1: x0 + w, y0: py - h / 2, y1: py + h / 2 };
}
const overlaps = (a: PxBox, b: PxBox): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0;

export function renderLane(l: LaneLook, o: LaneOptions): ActorSpec[] {
  const tr = o.track;
  const U = unitLen(tr);
  const unit = tr.unit;
  const y = l.y;
  const a = l.alpha;
  const x = (v: number): number => xOf(tr, v);
  const vals = l.values;
  const n = vals.length;
  const m = mean(vals);
  const sdNow = Math.sqrt(variance(vals, l.ddof ?? 0));
  const order = vals.map((_, i) => i).sort((i, j) => vals[i] - vals[j] || i - j);
  const rank = new Array<number>(n);
  order.forEach((i, k) => (rank[i] = k));
  // podpisy liczone z zestawu docelowego
  const S = statsOf(l.shown, l.ddof ?? 0);

  const blocks: BlockItem[] = vals.map((v, i) => ({
    key: `${l.key}-${i}`,
    pos: [x(v), y + BLOCK / 2, 0.3],
    size: [BLOCK, BLOCK, BLOCK],
    color: l.orange[i] ? 'orange' : 'blue',
    opacity: a,
    tags: ['sesje', `s${i}`, ...(l.orange[i] ? ['blad'] : [])],
    info: `sesja ${fmtInt(i + 1)}: ${withUnit(l.shown[i] ?? v, unit)}`,
  }));

  // trójkąt średniej pod osią (pod podpisami kresek)
  const xm = x(m);
  const tri: LineSeries = {
    key: 'trojkat',
    points: [
      [xm, y - 1.1, 0.3],
      [xm + 0.24, y - 1.5, 0.3],
      [xm - 0.24, y - 1.5, 0.3],
      [xm, y - 1.1, 0.3],
    ],
    color: 'accent',
    width: 3,
    opacity: a * l.meanVis,
    tags: ['srednia'],
  };

  // odcinki od klocka do średniej, każdy na własnej wysokości
  const segs: LineSeries[] = vals.map((v, i) => {
    const yy = y + H.segBase + H.segStep * rank[i];
    return {
      key: `odc-${i}`,
      points: [
        [x(v), yy, 0.35],
        [xm, yy, 0.35],
      ],
      color: 'blue',
      width: 3,
      opacity: a * l.segs * (Math.abs(v - m) > 1e-9 ? 1 : 0),
      tags: ['odchylenia', `s${i}`],
    };
  });

  // kwadraty
  const sA = Math.min(1, Math.max(0, l.stack * 2));
  const sB = Math.min(1, Math.max(0, l.stack * 2 - 1));
  const xs = x(o.stackAt);
  const sdSide = sdNow * U;
  const planes: PlaneSpec[] = vals.map((v, i) => {
    const d = v - m;
    const side = Math.abs(d) * U;
    const sideNow = lerp(side, sdSide, sB);
    const cx = lerp((x(v) + xm) / 2, xs, sA);
    const hgt = sideNow * l.grow;
    const visible = side > 1e-9 || sB > 0 ? 1 : 0;
    const op = SQ_OPACITY * a * l.sqAlpha * visible * (i === 0 ? 1 : 1 - sB) * (l.grow > 0 ? 1 : 0);
    return { kind: 'plane', id: `kw-${l.key}-${i}`, center: [cx, y + hgt / 2, 0.1], size: [sideNow, hgt], normal: 'z', color: 'blue', opacity: Math.min(1, op), outline: true, tags: ['kwadraty', `s${i}`] };
  });

  // linie miar
  const lineY = y + 0.04;
  const qq = quartiles(vals);
  const med = median(vals);
  const mn = Math.min(...vals);
  const mx = Math.max(...vals);
  const seg = (key: string, pts: Vec3[], op: number, extra: Partial<LineSeries> = {}): LineSeries => ({ key, points: pts, color: 'ink', width: 2, opacity: a * op, ...extra });
  const measures: LineSeries[] = [
    seg(
      'rozstep',
      [
        [x(mn), y + H.range - 0.18, 0.3],
        [x(mn), y + H.range, 0.3],
        [x(mx), y + H.range, 0.3],
        [x(mx), y + H.range - 0.18, 0.3],
      ],
      l.range,
      { tags: ['rozstep'] },
    ),
    seg(
      'odchylenie',
      [
        [x(m - sdNow), lineY, 0.32],
        [x(m + sdNow), lineY, 0.32],
      ],
      l.sdSeg,
      { color: 'blue', width: 6, tags: ['odchylenie'] },
    ),
    seg(
      'q1',
      [
        [x(qq.q1), y - 0.05, 0.3],
        [x(qq.q1), y + H.iqr, 0.3],
      ],
      l.quart,
      { dashed: true, tags: ['iqr'] },
    ),
    seg(
      'q3',
      [
        [x(qq.q3), y - 0.05, 0.3],
        [x(qq.q3), y + H.iqr, 0.3],
      ],
      l.quart,
      { dashed: true, tags: ['iqr'] },
    ),
    seg(
      'iqr',
      [
        [x(qq.q1), y + H.iqr, 0.3],
        [x(qq.q3), y + H.iqr, 0.3],
      ],
      l.quart,
      { tags: ['iqr'] },
    ),
    seg(
      'mediana',
      [
        [x(med), y - 0.05, 0.3],
        [x(med), y + H.medTop, 0.3],
      ],
      l.quart,
      { dashed: true, tags: ['mediana'] },
    ),
  ];

  // podpisy
  const lab = (key: string, pos: Vec3, text: string, opacity: number, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, opacity: Math.min(1, Math.max(0, a * opacity)), ...extra });
  const meanText = `średnia ${withUnit(S.mean, unit)}${l.sdSeg > 0.5 ? ` ± ${withUnit(S.sd, unit)}` : ''}`;
  const labels: LabelItem[] = [
    lab('nazwa', [tr.x0 - 0.15, y + 0.3, 0], l.name, 1, { style: 'title', anchor: 'right', keepLit: true }),
    lab('srednia', [xm + 0.35, y - 1.35, 0.3], meanText, l.meanVis, { style: 'muted', anchor: 'left', tags: ['srednia'] }),
    lab('rozstep', [(x(mn) + x(mx)) / 2, y + H.range + 0.35, 0.3], `rozstęp ${withUnit(S.range, unit)}`, l.range, { tags: ['rozstep'] }),
    lab('iqr', [x(qq.q3) + 0.12, y + H.iqr, 0.3], `IQR ${withUnit(S.iqr, unit)}`, l.quart, { anchor: 'left', tags: ['iqr'] }),
    lab('mediana', [x(med), y + H.medLabel, 0.3], `mediana ${withUnit(S.median, unit)}`, l.quart, { style: 'muted', tags: ['mediana'] }),
    lab('sredni-kw', [xs, y + sdSide * l.grow + 0.35, 0.3], `średni kwadrat ${fx(S.variance)} ${unit}²`, l.sqAlpha * sB, { tags: ['wariancja'] }),
    lab('bok', [xs + sdSide / 2 + 0.12, y + (sdSide * l.grow) / 2, 0.3], `bok ${withUnit(S.sd, unit)}`, l.sqAlpha * sB, { anchor: 'left', tags: ['odchylenie'] }),
  ];
  vals.forEach((v, i) => {
    labels.push(lab(`odch-${i}`, [x(v), y + H.devLabel + H.devStep * (rank[i] % 2), 0.3], fmtSigned(S.devs[i] ?? 0), l.segs, { style: 'value', tags: ['odchylenia', `s${i}`] }));
    labels.push(lab(`mad-${i}`, [x(v), y + H.madRow + H.madStep * (rank[i] % 2), 0.3], fx(S.dists[i] ?? 0), l.mad, { style: 'muted', tags: ['mad', `s${i}`] }));
  });
  // pola kwadratów: duże — w środku przy górnym zewnętrznym rogu, małe — nad rogiem; kolizje pomijamy
  const areaOp = l.areaLabels * l.sqAlpha * (1 - sA);
  const placed: PxBox[] = [];
  const bySize = vals.map((_, i) => i).sort((i, j) => Math.abs(vals[j] - m) - Math.abs(vals[i] - m) || i - j);
  const areaLabels: LabelItem[] = new Array(n);
  for (const i of bySize) {
    const v = vals[i];
    const d = v - m;
    const side = Math.abs(d) * U * l.grow;
    const text = `${fx(S.squares[i] ?? 0)} ${unit}²`;
    const inside = side >= 2.2;
    const left = d < 0;
    const pos: Vec3 = inside ? [x(v) + (left ? 0.05 : -0.05), y + side - 0.35, 0.3] : [x(v) + (left ? -0.05 : 0.05), y + side + 0.3, 0.3];
    const anchor = inside === left ? 'left' : 'right';
    let item = lab(`pole-${i}`, pos, text, Math.abs(S.squares[i] ?? 0) > 1e-9 ? areaOp : 0, { anchor, tags: ['kwadraty', `s${i}`] });
    if ((item.opacity ?? 0) > 0) {
      const b = boxOf(o.view, item);
      if (placed.some((p) => overlaps(p, b))) item = { ...item, opacity: 0 };
      else placed.push(b);
    }
    areaLabels[i] = item;
  }
  labels.push(...areaLabels);

  return [
    trackAxis(`os-${l.key}`, tr, y, a),
    ...planes,
    { kind: 'blocks', id: `sesje-${l.key}`, shape: 'box', items: blocks },
    { kind: 'lines', id: `srednia-${l.key}`, series: [tri] },
    { kind: 'lines', id: `odcinki-${l.key}`, series: segs },
    { kind: 'lines', id: `miary-${l.key}`, series: measures },
    { kind: 'labels', id: `podpisy-${l.key}`, items: labels },
  ];
}

/** Statystyki zestawu do podpisów (dzielone przez liczbę). */
export interface ShownStats {
  mean: number;
  sd: number;
  variance: number;
  range: number;
  iqr: number;
  median: number;
  devs: number[];
  squares: number[];
  dists: number[];
}
export function statsOf(xs: readonly number[], ddof: 0 | 1 = 0): ShownStats {
  const m = mean(xs);
  const v = variance(xs, ddof);
  const q = quartiles(xs);
  const med = median(xs);
  return {
    mean: m,
    sd: Math.sqrt(v),
    variance: v,
    range: Math.max(...xs) - Math.min(...xs),
    iqr: q.q3 - q.q1,
    median: med,
    devs: xs.map((x) => x - m),
    squares: xs.map((x) => (x - m) ** 2),
    dists: xs.map((x) => Math.abs(x - med)),
  };
}

export function lanesScene(lanes: LaneLook[], o: LaneOptions & { caption: string; overlays?: OverlaySpec[] }): SceneSpec {
  return {
    camera: o.view.cam,
    actors: lanes.flatMap((l) => renderLane(l, o)),
    ...(o.overlays ? { overlays: o.overlays } : {}),
    caption: o.caption,
  };
}

// ───────────────────────────── histogram ─────────────────────────────

export interface HistOptions {
  view: View;
  track: Track;
  /** Oś pozioma i górna granica słupków (y sceny). */
  y0: number;
  y1: number;
  bins: number;
  title: string;
  /** Przedziały nad słupkami: [od, do, podpis, kolor]. */
  intervals: Array<{ key: string; lo: number; hi: number; label: string; color: 'blue' | 'ink' | 'orange'; dashed?: boolean }>;
  mean: number;
  meanLabel: string;
  axisTitle: string;
}

/** Słupki liczebności w równych koszykach dziedziny osi; wartości spoza dziedziny trafiają do skrajnych koszyków. */
export function histogramScene(values: ArrayLike<number>, o: HistOptions, caption: string): SceneSpec {
  const tr = o.track;
  const counts = new Array<number>(o.bins).fill(0);
  const w = (tr.d1 - tr.d0) / o.bins;
  for (let i = 0; i < values.length; i++) {
    const k = Math.min(o.bins - 1, Math.max(0, Math.floor((values[i] - tr.d0) / w)));
    counts[k]++;
  }
  const top = Math.max(1, ...counts);
  const yMax = niceTicks(0, top, 4).at(-1)! < top ? top : niceTicks(0, top, 4).at(-1)!;
  const barTop = o.y1 - 0.85 * o.intervals.length - 0.4;
  const hOf = (c: number): number => ((barTop - o.y0) * c) / yMax;
  const bw = (tr.x1 - tr.x0) / o.bins;
  const bars: BlockItem[] = counts.map((c, k) => ({
    key: `k${k}`,
    pos: [tr.x0 + (k + 0.5) * bw, o.y0 + Math.max(0.01, hOf(c)) / 2, 0],
    size: [bw * 0.92, Math.max(0.01, hOf(c)), 0.2],
    color: 'blueSoft',
    tags: ['sesje'],
    info: `od ${fx(tr.d0 + k * w)} do ${withUnit(tr.d0 + (k + 1) * w, tr.unit)}: ${sesji(c)}`,
  }));
  const yAxis: AxisSpec = {
    kind: 'axis',
    id: 'os-liczba',
    from: [tr.x0, o.y0, 0],
    to: [tr.x0, barTop, 0],
    ticks: axisTicks([0, yMax], 4, (v) => fmtInt(v)),
    tickDir: [-1, 0, 0],
  };
  const xm = xOf(tr, Math.min(tr.d1, Math.max(tr.d0, o.mean)));
  const tri: LineSeries = {
    key: 'trojkat',
    points: [
      [xm, o.y0 - 1.1, 0.3],
      [xm + 0.24, o.y0 - 1.5, 0.3],
      [xm - 0.24, o.y0 - 1.5, 0.3],
      [xm, o.y0 - 1.1, 0.3],
    ],
    color: 'accent',
    width: 3,
    tags: ['srednia'],
  };
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [{ key: 'tytul', pos: [(tr.x0 + tr.x1) / 2, o.y1 + 0.75, 0], text: o.title, style: 'title', keepLit: true }];
  const clampX = (v: number): number => xOf(tr, Math.min(tr.d1, Math.max(tr.d0, v)));
  o.intervals.forEach((iv, k) => {
    const yy = o.y1 - 0.35 - k * 0.85;
    const xa = clampX(iv.lo);
    const xb = clampX(iv.hi);
    lines.push({
      key: iv.key,
      points: [
        [xa, yy - 0.15, 0.4],
        [xa, yy, 0.4],
        [xb, yy, 0.4],
        [xb, yy - 0.15, 0.4],
      ],
      color: iv.color,
      width: 3,
      dashed: iv.dashed ?? false,
      tags: [iv.key],
    });
    labels.push({ key: iv.key, pos: [(xa + xb) / 2, yy + 0.32, 0.4], text: iv.label, color: iv.color === 'ink' ? 'ink' : iv.color, tags: [iv.key] });
  });
  labels.push({ key: 'srednia', pos: [xm + 0.35, o.y0 - 1.35, 0.3], text: o.meanLabel, style: 'muted', anchor: 'left', tags: ['srednia'] });
  labels.push({ key: 'os-tytul', pos: [tr.x1, o.y0 - 1.35, 0], text: o.axisTitle, style: 'muted', anchor: 'right' });
  return {
    camera: o.view.cam,
    actors: [
      { kind: 'axis', id: 'os-x', from: [tr.x0, o.y0, 0], to: [tr.x1, o.y0, 0], ticks: axisTicks([tr.d0, tr.d1], 7, (v) => fx(v, 1)) },
      yAxis,
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 'przedzialy', series: lines },
      { kind: 'lines', id: 'srednia', series: [tri] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption,
  };
}
