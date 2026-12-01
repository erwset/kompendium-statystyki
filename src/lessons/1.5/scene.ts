/**
 * Lekcja 1.5 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Układ (scena płaska, kamera ortograficzna):
 *   góra — oś czasu klatki 8–24 ms, chmura „wszystkich sesji” (szare kropki), przerywana linia prawdziwej
 *          średniej (accent), klocki jednej próby (niebieskie) i ciągła linia ich średniej (accent);
 *          w kroku 4 kwadraty odchyleń: ciągłe od średniej z próby, przerywane od prawdziwej średniej;
 *   dół  — oś wyników (wariancja w ms² albo odchylenie w ms) z dwoma histogramami obok siebie w każdym
 *          koszyku: „przez liczbę” pomarańczowy (lewa połowa), „przez liczbę − 1” niebieski (prawa połowa),
 *          pionowa linia prawdy (ink) i znaczniki średnich obu histogramów.
 * Dwa układy: L_STEPS (Kroki, Piaskownica: 684×631) i L_SMALL (Pułapki 667×450, Zadania 624×470).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, binCounts, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { BINS, CLOUD, MS_AXIS, SD_AXIS, TRUE_MEAN, TRUE_SD, TRUE_VAR, VAR_AXIS, sumOf } from './model';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
/** Dopełniacz/miejscownik: „z 10 000 prób”, „przy 5 sesjach”. */
export const probGen = (n: number): string => fmtCountCase(n, 'próby', 'prób');
export const sesjach = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
/** Liczba ms / ms² z cyframi: całkowite bez przecinka. */
export const fx = (x: number, d = 2): string => (Math.abs(x - Math.round(x)) < 1e-9 ? fmtInt(x) : fmtNum(x, d));
export const ms = (x: number, d = 2): string => `${fx(x, d)} ms`;
export const ms2 = (x: number, d = 2): string => `${fx(x, d)} ms²`;
/** Odsetek z jednym miejscem tylko wtedy, gdy nie jest całkowity: „80%”, „96,7%”. */
export function pctAuto(x: number): string {
  const p = x * 100;
  return Math.abs(p - Math.round(p)) < 1e-9 ? `${fmtInt(p)}%` : `${fmtFixed(p, 1)}%`;
}

// ───────────────────────────── układy ─────────────────────────────

export interface Layout {
  cam: CameraSpec;
  /** Góra: oś, pas chmury, rząd klocków, wiersze podpisów [średnia z próby, prawda]. */
  topAxis: number;
  cloud: [number, number];
  row: number;
  block: number;
  topRows: [number, number];
  /** Dół: oś, największa wysokość słupka, wiersze podpisów [pomarańczowy, niebieski, prawda]. */
  botAxis: number;
  barMax: number;
  botRows: [number, number, number];
}

const cam = (vh: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: vh, viewWidth: 23.4 });

export const L_STEPS: Layout = {
  cam: cam(21.6),
  topAxis: 2.0,
  cloud: [2.35, 4.35],
  row: 4.95,
  block: 0.4,
  topRows: [9.35, 10.05],
  botAxis: -8.4,
  barMax: 5.0,
  botRows: [-2.85, -2.15, -1.45],
};

export const L_SMALL: Layout = {
  cam: cam(17.6),
  topAxis: 2.4,
  cloud: [2.7, 4.0],
  row: 4.55,
  block: 0.36,
  topRows: [6.15, 6.9],
  botAxis: -6.4,
  barMax: 3.0,
  botRows: [-2.8, -2.05, -1.3],
};

const TOP_X: [number, number] = [-9, 9];
const BOT_X: [number, number] = [-9.5, 9.5];
export const xMs = linearScale(MS_AXIS, TOP_X);
/** Jednostki sceny na 1 ms osi górnej (boki kwadratów). */
export const UNIT_PER_MS = (TOP_X[1] - TOP_X[0]) / (MS_AXIS[1] - MS_AXIS[0]);
const clampMs = (v: number): number => Math.min(MS_AXIS[1], Math.max(MS_AXIS[0], v));

// ───────────────────────────── góra ─────────────────────────────

export interface TopLook {
  cloud: { xs: ArrayLike<number>; jitter: ArrayLike<number> };
  cloudOpacity: number;
  /** Klocki jednej próby (ms) albo null. */
  sample: ArrayLike<number> | null;
  /** Kwadraty odchyleń (krok 4). */
  squares: boolean;
  sampleTitle?: string;
}

const cloudCache = new WeakMap<object, Map<string, BlockItem[]>>();

function cloudItems(L: Layout, c: TopLook['cloud'], opacity: number): BlockItem[] {
  let m = cloudCache.get(c.xs as object);
  if (!m) cloudCache.set(c.xs as object, (m = new Map()));
  const key = `${L.topAxis}|${opacity}`;
  const hit = m.get(key);
  if (hit) return hit;
  const out: BlockItem[] = [];
  for (let i = 0; i < Math.min(CLOUD, c.xs.length); i++) {
    const y = L.cloud[0] + (L.cloud[1] - L.cloud[0]) * c.jitter[i];
    out.push({ key: `c${i}`, pos: [xMs(clampMs(c.xs[i])), y, 0], size: 0.17, color: 'neutral', opacity, tags: ['chmura'] });
  }
  m.set(key, out);
  return out;
}

/** Klocki próby: przy wielu sesjach te, które wypadają w tej samej kolumnie, stoją jeden na drugim. */
function sampleItems(L: Layout, xs: ArrayLike<number>): BlockItem[] {
  const pitch = L.block * 1.05;
  const heights = new Map<number, number>();
  const out: BlockItem[] = [];
  const many = xs.length > 8;
  const size = many ? L.block * 0.8 : L.block;
  for (let i = 0; i < xs.length; i++) {
    const x = xMs(clampMs(xs[i]));
    const col = Math.round(x / pitch);
    const h = many ? (heights.get(col) ?? 0) : 0;
    heights.set(col, h + 1);
    out.push({ key: `s${i}`, pos: [many ? col * pitch : x, L.row + h * size * 1.05, 0.1], size, color: 'blue', tags: ['proba'], info: `sesja ${fmtInt(i + 1)}: ${ms(xs[i])}` });
  }
  return out;
}

function squareSeries(L: Layout, xs: ArrayLike<number>, center: number, dashed: boolean, key: string, tag: string): LineSeries[] {
  const base = L.row + L.block / 2;
  const cx = xMs(center);
  const out: LineSeries[] = [];
  for (let i = 0; i < xs.length; i++) {
    const x = xMs(xs[i]);
    const side = Math.abs(x - cx);
    if (side < 1e-9) continue;
    const pts: Vec3[] = [
      [x, base, 0.05],
      [cx, base, 0.05],
      [cx, base + side, 0.05],
      [x, base + side, 0.05],
      [x, base, 0.05],
    ];
    out.push({ key: `${key}${i}`, points: pts, color: dashed ? 'accent' : 'blue', dashed, width: 2, tags: [tag] });
  }
  return out;
}

export function topActors(L: Layout, look: TopLook): ActorSpec[] {
  const lineTop = L.topRows[0] - 0.35;
  const truthX = xMs(TRUE_MEAN);
  const lines: LineSeries[] = [
    { key: 'prawda', points: [[truthX, L.topAxis, 0], [truthX, L.topRows[1] - 0.35, 0]], color: 'accent', dashed: true, width: 2, tags: ['prawda'] },
  ];
  const labels: LabelItem[] = [];
  const s = look.sample;
  const mean = s && s.length > 0 ? sumOf(s) / s.length : TRUE_MEAN;
  const sampleRight = mean >= TRUE_MEAN;
  labels.push({
    key: 'prawda',
    pos: [truthX, L.topRows[1], 0],
    text: `prawdziwa średnia: ${ms(TRUE_MEAN)}`,
    color: 'accent',
    anchor: s ? (sampleRight ? 'right' : 'left') : 'center',
    tags: ['prawda'],
    keepLit: true,
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-ms', from: [TOP_X[0], L.topAxis, 0], to: [TOP_X[1], L.topAxis, 0], ticks: axisTicks(MS_AXIS, 8, fmtInt), title: 'średni czas klatki sesji (ms)' },
    { kind: 'blocks', id: 'chmura', shape: 'sphere', items: cloudItems(L, look.cloud, look.cloudOpacity) },
  ];
  if (s) {
    const mx = xMs(clampMs(mean));
    lines.push({ key: 'srednia', points: [[mx, L.cloud[1], 0.1], [mx, lineTop, 0.1]], color: 'accent', width: 3, tags: ['srednia-proby'] });
    labels.push({
      key: 'srednia',
      pos: [mx, L.topRows[0], 0],
      text: `${look.sampleTitle ?? 'średnia z próby'}: ${ms(mean)}`,
      color: 'accent',
      anchor: sampleRight ? 'left' : 'right',
      tags: ['srednia-proby'],
      keepLit: true,
    });
    actors.push({ kind: 'blocks', id: 'proba', shape: 'box', items: sampleItems(L, s) });
    if (look.squares) {
      lines.push(...squareSeries(L, s, mean, false, 'kp', 'kw-proba'), ...squareSeries(L, s, TRUE_MEAN, true, 'kt', 'kw-prawda'));
    }
  } else {
    actors.push({ kind: 'blocks', id: 'proba', shape: 'box', items: [] });
  }
  actors.push({ kind: 'lines', id: 'gora-linie', series: lines }, { kind: 'labels', id: 'gora-podpisy', items: labels });
  return actors;
}

// ───────────────────────────── dół: histogramy ─────────────────────────────

export interface Marker {
  key: string;
  value: number;
  text: string;
  color: Color;
  /** Wiersz podpisu: 0, 1 albo 2 (L.botRows). */
  row: number;
  opacity?: number;
  tag?: string;
}

export interface HistLook {
  mode: 'var' | 'sd';
  orange: ArrayLike<number> | null;
  blue: ArrayLike<number> | null;
  /** Ile pierwszych wyników wziąć (histogram narastający). */
  count?: number;
  blueOpacity?: number;
  /** Wysokość, która odpowiada najwyższemu słupkowi (liczba prób). */
  scaleMax: number;
  markers: Marker[];
  /** Pojedynczy wynik zaznaczony kropką na osi (krok 2, pułapka 2). */
  dot?: { value: number; text: string; opacity?: number; color: Color };
}

export const domainOf = (mode: HistLook['mode']): [number, number] => (mode === 'var' ? VAR_AXIS : SD_AXIS);
export const truthOf = (mode: HistLook['mode']): number => (mode === 'var' ? TRUE_VAR : TRUE_SD);

/** Liczebności koszyków osi wyników. */
export function histCounts(values: ArrayLike<number>, mode: HistLook['mode'], count?: number): number[] {
  const [min, max] = domainOf(mode);
  return binCounts(values, { min, max, bins: BINS, count });
}

export function histActors(L: Layout, h: HistLook): ActorSpec[] {
  const domain = domainOf(h.mode);
  const x = linearScale(domain, BOT_X);
  const bw = (BOT_X[1] - BOT_X[0]) / BINS;
  const bars: BlockItem[] = [];
  const addBars = (vals: ArrayLike<number> | null, side: 0 | 1, color: Color, opacity: number, tag: string): void => {
    if (!vals || opacity <= 0) return;
    const c = histCounts(vals, h.mode, h.count);
    c.forEach((k, i) => {
      if (k === 0) return;
      const hgt = (k / Math.max(1, h.scaleMax)) * L.barMax;
      const cx = BOT_X[0] + bw * (i + (side === 0 ? 0.27 : 0.73));
      bars.push({ key: `${tag}:${i}`, pos: [cx, L.botAxis + hgt / 2, 0], size: [bw * 0.44, hgt, 0.05], color, opacity, tags: [tag], info: `${fmtInt(k)} ${k === 1 ? 'próba' : 'prób'}` });
    });
  };
  addBars(h.orange, 0, 'orange', 1, 'przez-n');
  addBars(h.blue, 1, 'blue', h.blueOpacity ?? 1, 'przez-n1');
  const truth = truthOf(h.mode);
  const unit = h.mode === 'var' ? 'ms²' : 'ms';
  const lines: LineSeries[] = [
    { key: 'prawda', points: [[x(truth), L.botAxis, 0.1], [x(truth), L.botRows[2] - 0.35, 0.1]], color: 'ink', width: 2, tags: ['prawda-wynik'] },
  ];
  const labels: LabelItem[] = [
    { key: 'prawda', pos: [x(truth), L.botRows[2], 0], text: `prawda: ${fx(truth)} ${unit}`, anchor: 'left', tags: ['prawda-wynik'], keepLit: true },
  ];
  for (const m of h.markers) {
    const op = m.opacity ?? 1;
    const mx = x(Math.min(domain[1], Math.max(domain[0], m.value)));
    lines.push({ key: m.key, points: [[mx, L.botAxis, 0.12], [mx, L.botRows[m.row] - 0.35, 0.12]], color: m.color, width: 3, opacity: op, tags: m.tag ? [m.tag] : undefined });
    labels.push({ key: m.key, pos: [mx, L.botRows[m.row], 0], text: m.text, color: m.color, anchor: 'left', opacity: op, tags: m.tag ? [m.tag] : undefined, keepLit: true });
  }
  const dots: BlockItem[] = [];
  if (h.dot) {
    const op = h.dot.opacity ?? 1;
    const dx = x(Math.min(domain[1], Math.max(domain[0], h.dot.value)));
    dots.push({ key: 'kropka', pos: [dx, L.botAxis + 0.3, 0.2], size: 0.42, color: h.dot.color, opacity: op, tags: ['wynik'] });
    labels.push({ key: 'kropka', pos: [dx, L.botRows[0], 0], text: h.dot.text, color: h.dot.color, anchor: 'left', opacity: op, tags: ['wynik'], keepLit: true });
    lines.push({ key: 'kropka', points: [[dx, L.botAxis + 0.55, 0.12], [dx, L.botRows[0] - 0.35, 0.12]], color: h.dot.color, width: 1, dashed: true, opacity: op });
  }
  return [
    {
      kind: 'axis',
      id: 'os-wynik',
      from: [BOT_X[0], L.botAxis, 0],
      to: [BOT_X[1], L.botAxis, 0],
      ticks: axisTicks(domain, 8, fmtInt),
      title: h.mode === 'var' ? 'wariancja z próby (ms²)' : 'odchylenie standardowe z próby (ms)',
    },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'kropka', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'dol-linie', series: lines },
    { kind: 'labels', id: 'dol-podpisy', items: labels },
  ];
}

/** Najwyższy słupek z kilku zestawów wyników (do wspólnej skali wysokości). */
export function maxBin(mode: HistLook['mode'], ...sets: Array<ArrayLike<number> | null>): number {
  let m = 1;
  for (const s of sets) if (s) for (const c of histCounts(s, mode)) m = Math.max(m, c);
  return m;
}

export function scene(L: Layout, top: TopLook, hist: HistLook | null, caption: string, extra: ActorSpec[] = []): SceneSpec {
  return { camera: L.cam, actors: [...topActors(L, top), ...(hist ? histActors(L, hist) : []), ...extra], caption };
}

/** Średnia z pierwszych `count` wyników. */
export const meanFirst = (xs: ArrayLike<number>, count = xs.length): number => (count > 0 ? sumOf(xs, count) / count : NaN);
