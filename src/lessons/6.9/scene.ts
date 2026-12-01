/**
 * Lekcja 6.9 — budowa obrazu. Czyste funkcje: dane → SceneSpec. Scena płaska (kamera ortograficzna).
 *
 * Zawsze ten sam zestaw aktorów (puste, gdy dana część ich nie używa) — przejścia między krokami są płynne:
 *   tlo (podświetlenia kolumn / bloki czasu), kropki (próbki, sesje), hist-tlo (półprzezroczysty histogram prawdy),
 *   hist-szary (metoda odradzana), hist-pom (metoda zalecana), lampki (chybione przedziały), osie i podpisy.
 * Część A: u góry kolumny sesji (kropki próbek na osi czasu klatki), pod spodem dwa histogramy na wspólnej osi.
 * Część B: u góry szereg minut z wylosowanymi blokami, pod nim sklejony szereg, na dole dwa histogramy.
 * Część C: (a) próba 30 długości sesji i histogram maksimów; (b) 100 przedziałów z małych prób.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { LEVEL, type Interval } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const losowan = (n: number): string => fmtCount(n, 'losowanie', 'losowania', 'losowań');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
export const probek = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
export const minut = (n: number): string => fmtCount(n, 'minuta', 'minuty', 'minut');
export const blokow = (n: number): string => fmtCount(n, 'blok', 'bloki', 'bloków');
export const badan = (n: number): string => fmtCount(n, 'badanie', 'badania', 'badań');
export const razy = (n: number): string => fmtCount(n, 'raz', 'razy', 'razy');
/** „z 1 losowania”, „z 2 000 losowań”. */
export const zLosowan = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'losowania' : 'losowań'}`;
/** Milisekundy: „19,90 ms”. */
export const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
/** Przedział: „19,55–20,24 ms”. */
export const ivText = (lo: number, hi: number, d = 2, unit = 'ms'): string => `${fmtFixed(lo, d)}–${fmtFixed(hi, d)} ${unit}`;

// ───────────────────────────── kamera i układ ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, -0.35, 30], target: [0, -0.35, 0], viewHeight: 21.7, viewWidth: 22.6 };
/** Lewy brzeg podpisów (kadr kończy się ok. −11,4). */
export const LEFT = -11;
export const RIGHT = 11;

/** Histogramy na dole: oś x i dwa pasy. */
export const HX0 = -9.6;
export const HX1 = 10.4;
export const ROW_GREY = { y0: -3.9, top: -1.2, title: -0.5 };
export const ROW_ORANGE = { y0: -8.3, top: -5.1, title: -4.5 };
export const AXIS_Y = -8.3;

/** Część A: kolumny sesji. */
const XC0 = -8.3;
const XC1 = 10.1;
const YT0 = 2.6;
const YT1 = 9.1;
export const FRAME_DOMAIN: [number, number] = [5, 35];
export const A_DOMAIN: [number, number] = [17, 23];
export const A_BIN = 0.1;

/** Część B: szereg minut. */
const XB0 = -9.9;
const XB1 = 10.6;
const SERIES_DOMAIN: [number, number] = [14, 26];
const TOP_STRIP: [number, number] = [6.2, 9.2];
const MID_STRIP: [number, number] = [0.4, 2.6];
export const B_DOMAIN: [number, number] = [18.5, 21.5];
export const B_BIN = 0.05;

type Domain = [number, number];

// ───────────────────────────── klocki ─────────────────────────────

export interface HistOptions {
  id: string;
  values: ArrayLike<number> | null;
  count: number;
  domain: Domain;
  bin: number;
  y0: number;
  height: number;
  color: Color | ((center: number) => Color);
  tag: string;
  unit: string;
  /** Wspólna skala wysokości (liczba wyników najwyższego słupka). */
  peak?: number;
  opacity?: number;
  /** Głębokość (z) — histogram „za” innym. */
  z?: number;
}

export function binCounts(values: ArrayLike<number> | null, count: number, domain: Domain, bin: number): Uint32Array {
  const nb = Math.round((domain[1] - domain[0]) / bin);
  const out = new Uint32Array(nb);
  if (!values) return out;
  const n = Math.min(count, values.length);
  for (let i = 0; i < n; i++) out[Math.min(nb - 1, Math.max(0, Math.floor((values[i] - domain[0]) / bin + 1e-9)))]++;
  return out;
}

export const peakOf = (c: Uint32Array): number => Math.max(1, ...c);

/** Histogram płaski: jeden prostopadłościan na koszyk (stałe klucze; puste koszyki niewidoczne). */
export function hist(o: HistOptions): BlockItem[] {
  const counts = binCounts(o.values, o.count, o.domain, o.bin);
  const peak = o.peak ?? peakOf(counts);
  const x = linearScale(o.domain, [HX0, HX1]);
  const w = ((HX1 - HX0) / counts.length) * 0.9;
  const out: BlockItem[] = [];
  for (let b = 0; b < counts.length; b++) {
    const c = counts[b];
    const lo = o.domain[0] + b * o.bin;
    const h = Math.max(0.001, (o.height * c) / peak);
    const color = typeof o.color === 'function' ? o.color(lo + o.bin / 2) : o.color;
    out.push({
      key: `${o.id}${b}`,
      pos: [x(lo + o.bin / 2), o.y0 + h / 2, o.z ?? 0],
      size: [w, h, 0.2],
      color,
      opacity: c > 0 ? (o.opacity ?? 1) : 0,
      tags: [o.tag],
      info: `${fmtCount(c, 'wynik', 'wyniki', 'wyników')} od ${fmtNum(lo, 2)} do ${fmtNum(lo + o.bin, 2)} ${o.unit}`,
    });
  }
  return out;
}

const hiddenAxis = (id: string): AxisSpec => ({ kind: 'axis', id, from: [0, 0, 0], to: [1, 0, 0], ticks: [], opacity: 0 });

export function bottomAxis(domain: Domain, title: string, opacity = 1, count = 7): AxisSpec {
  return { kind: 'axis', id: 'os-dol', from: [HX0, AXIS_Y, 0], to: [HX1, AXIS_Y, 0], ticks: axisTicks(domain, count, (v) => fmtNum(v, 2)), title, opacity };
}

export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'value', ...extra });

/** Podpis przy pionowej kresce: w prawo, a gdy się nie mieści — w lewo (ok. 0,3 jednostki na znak). */
export function sideLabel(key: string, x: number, y: number, text: string, extra: Partial<LabelItem> = {}, perChar = 0.3): LabelItem {
  const right = x + 0.15 + text.length * perChar <= RIGHT + 0.3;
  return label(key, [right ? x + 0.15 : x - 0.15, y, 0.3], text, { anchor: right ? 'left' : 'right', ...extra });
}

// ───────────────────────────── skład sceny ─────────────────────────────

export interface Parts {
  tlo?: BlockItem[];
  kropki?: BlockItem[];
  histTlo?: BlockItem[];
  szary?: BlockItem[];
  pom?: BlockItem[];
  lampki?: BlockItem[];
  osPion?: AxisSpec;
  osGora?: AxisSpec;
  osDol?: AxisSpec;
  lines?: LineSeries[];
  labels?: LabelItem[];
  caption: string;
  emphasize?: string[];
}

/** Pełna scena: zawsze te same aktorzy w tej samej kolejności. */
export function compose(p: Parts): SceneSpec {
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'tlo', shape: 'box', items: p.tlo ?? [] },
    { kind: 'blocks', id: 'hist-tlo', shape: 'box', items: p.histTlo ?? [] },
    { kind: 'blocks', id: 'hist-szary', shape: 'box', items: p.szary ?? [] },
    { kind: 'blocks', id: 'hist-pom', shape: 'box', items: p.pom ?? [] },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: p.kropki ?? [], glowMinSize: 0.32 },
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: p.lampki ?? [], glowMinSize: 0.2 },
    { ...(p.osPion ?? hiddenAxis('os-pion')), id: 'os-pion' },
    { ...(p.osGora ?? hiddenAxis('os-gora')), id: 'os-gora' },
    { ...(p.osDol ?? hiddenAxis('os-dol')), id: 'os-dol' },
    { kind: 'lines', id: 'kreski', series: p.lines ?? [] },
    { kind: 'labels', id: 'podpisy', items: p.labels ?? [] },
  ];
  return { camera: CAM, actors, caption: p.caption, ...(p.emphasize ? { emphasize: p.emphasize } : {}) };
}

// ───────────────────────────── część A: kolumny sesji ─────────────────────────────

const yFrame = linearScale(FRAME_DOMAIN, [YT0, YT1]);
const clampFrame = (v: number): number => Math.min(FRAME_DOMAIN[1], Math.max(FRAME_DOMAIN[0], v));

export function columnX(g: number, s: number): number {
  return g === 1 ? (XC0 + XC1) / 2 : XC0 + ((XC1 - XC0) * s) / (g - 1);
}
const columnHalf = (g: number): number => (g === 1 ? 0.4 : Math.min(0.4, ((XC1 - XC0) / (g - 1)) * 0.42));

/** Ticks numerów sesji (1, 5, 10, …). */
function sessionTicks(g: number): AxisTick[] {
  if (g === 1) return [{ t: 0.5, label: '1' }];
  const vals = g <= 20 ? [1, 5, 10, 15, 20].filter((v) => v <= g) : [1, ...niceTicks(1, g, 5).filter((v) => v > 1 && v <= g)];
  return vals.map((v) => ({ t: (v - 1) / (g - 1), label: fmtInt(v) }));
}

export interface ColumnsOptions {
  values: ArrayLike<number>;
  g: number;
  /** Średnie sesji (kreski `ink`). */
  means: ArrayLike<number>;
  /** Ile kropek z każdej sesji pokazać (domyślnie wszystkie). */
  perSession?: number;
  /** Numery wierszy podświetlonych w tym losowaniu (lampki). */
  picked?: ArrayLike<number> | null;
  /** Ile razy każda sesja trafiła do losowania (podświetlenie kolumny i licznik „×2”). */
  colHits?: ArrayLike<number> | null;
  /** Pasy użytkowników (piaskownica): numer użytkownika każdej sesji. */
  userOf?: ((s: number) => number) | null;
}

export interface ColumnsParts {
  tlo: BlockItem[];
  kropki: BlockItem[];
  lines: LineSeries[];
  labels: LabelItem[];
  osPion: AxisSpec;
  osGora: AxisSpec;
}

const dotCache = new WeakMap<object, Map<string, BlockItem[]>>();

/** Kropki próbek — liczone raz na tablicę wartości (podświetlenia nakładane osobno). */
function baseDots(values: ArrayLike<number>, g: number, per: number): BlockItem[] {
  const key = `${g}|${per}`;
  let byKey = dotCache.get(values as object);
  if (!byKey) {
    byKey = new Map();
    dotCache.set(values as object, byKey);
  }
  const hit = byKey.get(key);
  if (hit) return hit;
  const m = values.length / g;
  const half = columnHalf(g);
  const size = Math.min(0.14, half * 0.55);
  const out: BlockItem[] = [];
  for (let s = 0; s < g; s++) {
    const cx = columnX(g, s);
    for (let j = 0; j < Math.min(per, m); j++) {
      const i = s * m + j;
      const v = values[i];
      const dx = ((((j * 7) % 9) - 4) / 4) * half * 0.75;
      out.push({ key: `p${i}`, pos: [cx + dx, yFrame(clampFrame(v)), 0.1], size, color: 'blue', tags: ['probki'], info: `sesja ${fmtInt(s + 1)}, próbka ${fmtInt(j + 1)}: ${ms(v, 1)}` });
    }
  }
  byKey.set(key, out);
  return out;
}

export function columns(o: ColumnsOptions): ColumnsParts {
  const g = o.g;
  const m = o.values.length / g;
  const per = o.perSession ?? m;
  const half = columnHalf(g);
  let kropki = baseDots(o.values, g, per);
  if (o.picked && o.picked.length > 0) {
    const set = new Set<number>();
    for (let k = 0; k < o.picked.length; k++) set.add(o.picked[k]);
    kropki = kropki.map((b) => (set.has(Number(String(b.key).slice(1))) ? { ...b, glow: true, color: 'orange' as Color, tags: ['losowanie'] } : b));
  }
  const tlo: BlockItem[] = [];
  const labels: LabelItem[] = [];
  if (o.userOf) {
    for (let s = 0; s < g; s++) {
      const u = o.userOf(s);
      if (u % 2 === 1) tlo.push({ key: `u${s}`, pos: [columnX(g, s), (YT0 + YT1) / 2, -0.3], size: [half * 2.3, YT1 - YT0, 0.05], color: 'blueSoft', opacity: 0.35, tags: ['uzytkownicy'], info: `sesja ${fmtInt(s + 1)}: użytkownik ${fmtInt(u + 1)}` });
    }
  }
  if (o.colHits) {
    for (let s = 0; s < g; s++) {
      const h = o.colHits[s];
      tlo.push({ key: `c${s}`, pos: [columnX(g, s), (YT0 + YT1) / 2, -0.2], size: [half * 2.2, YT1 - YT0, 0.05], color: 'orangeSoft', opacity: h > 0 ? 0.55 : 0, tags: ['losowanie'], info: `sesja ${fmtInt(s + 1)}: w losowaniu ${razy(h)}` });
      if (h > 1) labels.push(label(`x${s}`, [columnX(g, s), YT1 + 0.3, 0.3], `×${fmtInt(h)}`, { style: 'normal', color: 'orange', tags: ['losowanie'] }));
    }
  }
  const lines: LineSeries[] = [];
  for (let s = 0; s < g; s++) {
    const y = yFrame(clampFrame(o.means[s]));
    lines.push({ key: `poziom${s}`, points: [[columnX(g, s) - half, y, 0.4], [columnX(g, s) + half, y, 0.4]], color: 'ink', width: 2.5, tags: ['poziom'] });
  }
  const osPion: AxisSpec = {
    kind: 'axis',
    id: 'os-pion',
    from: [XC0 - 0.95, YT0, 0],
    to: [XC0 - 0.95, YT1, 0],
    ticks: axisTicks(FRAME_DOMAIN, 6, (v) => fmtInt(v)),
    title: 'czas klatki (ms)',
    tickDir: [-1, 0, 0],
  };
  const osGora: AxisSpec = { kind: 'axis', id: 'os-gora', from: [columnX(g, 0), YT0 - 0.3, 0], to: [columnX(g, g - 1), YT0 - 0.3, 0], ticks: sessionTicks(g), title: 'numer sesji' };
  return { tlo, kropki, lines, labels, osPion, osGora };
}

// ───────────────────────────── histogramy na dole (części A i B) ─────────────────────────────

export interface RowSpec {
  values: ArrayLike<number> | null;
  count: number;
  title: string;
  /** Przedział (granice) z podpisem po prawej. */
  iv?: { lo: number; hi: number } | null;
  /** Półprzezroczysty histogram w tle tego pasa (np. prawda z generatora). */
  ghost?: ArrayLike<number> | null;
  color: Color;
  tag: string;
  opacity?: number;
}

export interface HistPairOptions {
  domain: Domain;
  bin: number;
  grey: RowSpec;
  orange: RowSpec;
  truth: { value: number; text: string } | null;
  axisTitle: string;
  digits: number;
}

export function histPair(o: HistPairOptions): Pick<Parts, 'histTlo' | 'szary' | 'pom' | 'osDol' | 'lines' | 'labels'> {
  const x = linearScale(o.domain, [HX0, HX1]);
  const lines: LineSeries[] = [
    { key: 'podstawa-szara', points: [[HX0, ROW_GREY.y0, 0], [HX1, ROW_GREY.y0, 0]], color: 'grid', width: 1.5 },
  ];
  const labels: LabelItem[] = [];
  const ghost: BlockItem[] = [];
  const row = (r: RowSpec, geo: typeof ROW_GREY, id: string): BlockItem[] => {
    const cMain = binCounts(r.values, r.count, o.domain, o.bin);
    const cGhost = r.ghost ? binCounts(r.ghost, r.ghost.length, o.domain, o.bin) : null;
    // każdy histogram we własnej skali: porównujemy szerokości, a liczby wyników w obu bywają różne
    const peak = peakOf(cMain);
    labels.push(label(`tytul-${id}`, [LEFT, geo.title, 0], r.title, { style: 'title', anchor: 'left', keepLit: true, tags: [r.tag] }));
    if (r.iv) {
      labels.push(label(`przedzial-${id}`, [RIGHT, geo.title, 0], `${LEVEL_TEXT}: ${ivText(r.iv.lo, r.iv.hi, o.digits)}`, { anchor: 'right', color: r.color === 'neutral' ? 'neutral' : 'orange', tags: [r.tag] }));
      const yb = geo.top + 0.35;
      const a = x(Math.max(o.domain[0], r.iv.lo));
      const b = x(Math.min(o.domain[1], r.iv.hi));
      lines.push(
        { key: `klamra-${id}`, points: [[a, yb, 0.3], [b, yb, 0.3]], color: r.color, width: 3, tags: [r.tag] },
        { key: `klamra-${id}-l`, points: [[a, yb - 0.2, 0.3], [a, yb + 0.2, 0.3]], color: r.color, width: 2, tags: [r.tag] },
        { key: `klamra-${id}-p`, points: [[b, yb - 0.2, 0.3], [b, yb + 0.2, 0.3]], color: r.color, width: 2, tags: [r.tag] },
      );
    }
    if (cGhost) ghost.push(...hist({ id: `${id}g`, values: r.ghost!, count: r.ghost!.length, domain: o.domain, bin: o.bin, y0: geo.y0, height: geo.top - geo.y0, color: 'neutral', tag: 'prawda', unit: 'ms', peak: peakOf(cGhost), opacity: 0.35, z: -0.4 }));
    return hist({ id, values: r.values, count: r.count, domain: o.domain, bin: o.bin, y0: geo.y0, height: geo.top - geo.y0, color: r.color, tag: r.tag, unit: 'ms', peak, opacity: r.opacity });
  };
  const szary = row(o.grey, ROW_GREY, 's');
  const pom = row(o.orange, ROW_ORANGE, 'o');
  if (o.truth) {
    const xt = x(o.truth.value);
    lines.push({ key: 'prawda', points: [[xt, AXIS_Y, 0.5], [xt, ROW_GREY.top + 0.1, 0.5]], color: 'ink', width: 2.5, dashed: true, tags: ['prawda'] });
    labels.push(label('prawda', [RIGHT, ROW_GREY.top - 0.45, 0.3], `przerywana: ${o.truth.text}`, { style: 'muted', anchor: 'right', tags: ['prawda'] }));
  }
  return { histTlo: ghost, szary, pom, osDol: bottomAxis(o.domain, o.axisTitle), lines, labels };
}

export const LEVEL_TEXT = `${fmtInt(LEVEL)}%`;

// ───────────────────────────── część B: szereg minut ─────────────────────────────

const xMin = linearScale([0, 480], [XB0, XB1]);
const yTop = linearScale(SERIES_DOMAIN, TOP_STRIP);
const yMid = linearScale(SERIES_DOMAIN, MID_STRIP);
const clampSeries = (v: number): number => Math.min(SERIES_DOMAIN[1], Math.max(SERIES_DOMAIN[0], v));

const seriesCache = new WeakMap<ArrayLike<number>, Vec3[]>();
function topLine(series: ArrayLike<number>): Vec3[] {
  let p = seriesCache.get(series);
  if (!p) {
    p = Array.from({ length: series.length }, (_, t) => [xMin(t + 0.5), yTop(clampSeries(series[t])), 0.3] as Vec3);
    seriesCache.set(series, p);
  }
  return p;
}

export interface SeriesOptions {
  series: ArrayLike<number>;
  L: number;
  /** Początki bloków pierwszego losowania. */
  starts: ArrayLike<number>;
  /** Ile bloków już doklejono (animacja); domyślnie wszystkie. */
  pasted?: number;
  /** Ułamek doklejania bieżącego bloku (animacja). */
  title: string;
  midTitle: string;
}

export function seriesParts(o: SeriesOptions): Pick<Parts, 'tlo' | 'lines' | 'labels' | 'osGora' | 'osPion'> {
  const n = o.series.length;
  const k = o.starts.length;
  const pasted = Math.min(k, o.pasted ?? k);
  const tlo: BlockItem[] = [];
  const h = TOP_STRIP[1] - TOP_STRIP[0];
  for (let i = 0; i < k; i++) {
    const a = o.starts[i];
    const len = Math.min(o.L, n - i * o.L);
    const x0 = xMin(a);
    const x1 = xMin(a + len);
    const current = i === pasted - 1 && pasted < k;
    tlo.push({
      key: `blok${i}`,
      pos: [(x0 + x1) / 2, (TOP_STRIP[0] + TOP_STRIP[1]) / 2, -0.2],
      size: [Math.max(0.03, x1 - x0), h, 0.05],
      color: current ? 'orangeSoft' : 'blueSoft',
      opacity: i < pasted ? (current ? 0.8 : 0.4) : 0,
      tags: ['bloki'],
      info: `blok ${fmtInt(i + 1)}: minuty ${fmtInt(a + 1)}–${fmtInt(a + len)}`,
    });
  }
  const mid: Vec3[] = [];
  let t = 0;
  for (let i = 0; i < pasted && t < n; i++) {
    for (let j = 0; j < o.L && t < n; j++, t++) mid.push([xMin(t + 0.5), yMid(clampSeries(o.series[o.starts[i] + j])), 0.3]);
  }
  const lines: LineSeries[] = [
    { key: 'szereg', points: topLine(o.series), color: 'blue', width: 1.5, tags: ['szereg'] },
    { key: 'sklejony', points: mid.length > 1 ? mid : [[XB0, yMid(20), 0.3], [XB0 + 0.001, yMid(20), 0.3]], color: 'blue', width: 1.5, opacity: mid.length > 1 ? 1 : 0, tags: ['bloki'] },
    { key: 'podstawa-sklejony', points: [[XB0, MID_STRIP[0] - 0.15, 0], [XB1, MID_STRIP[0] - 0.15, 0]], color: 'grid', width: 1.5 },
  ];
  if (o.L >= 5) {
    for (let i = 1; i < Math.min(pasted, k); i++) {
      const x = xMin(i * o.L);
      lines.push({ key: `szew${i}`, points: [[x, MID_STRIP[0] - 0.15, 0.2], [x, MID_STRIP[1], 0.2]], color: 'grid', width: 1, tags: ['bloki'] });
    }
  }
  const labels: LabelItem[] = [
    label('tytul-gora', [LEFT, 10.0, 0], o.title, { style: 'title', anchor: 'left', keepLit: true }),
    label('tytul-srodek', [LEFT, 3.2, 0], o.midTitle, { style: 'title', anchor: 'left', keepLit: true, tags: ['bloki'] }),
  ];
  const osGora: AxisSpec = {
    kind: 'axis',
    id: 'os-gora',
    from: [XB0, TOP_STRIP[0], 0],
    to: [XB1, TOP_STRIP[0], 0],
    ticks: axisTicks([0, 480], 8, (v) => fmtInt(v)),
    title: 'minuta testu',
  };
  const osPion: AxisSpec = { kind: 'axis', id: 'os-pion', from: [XB0, TOP_STRIP[0], 0], to: [XB0, TOP_STRIP[1], 0], ticks: axisTicks(SERIES_DOMAIN, 3, (v) => fmtInt(v)), tickDir: [-1, 0, 0] };
  return { tlo, lines, labels, osGora, osPion };
}

// ───────────────────────────── część C ─────────────────────────────

/** Oś długości sesji: od 0 do okrągłej liczby nad najdłuższą sesją tygodnia. */
export function durationDomain(weekMax: number): Domain {
  const step = weekMax > 300 ? 100 : 50;
  return [0, Math.ceil((weekMax * 1.04) / step) * step];
}

export interface MaxOptions {
  sample: ArrayLike<number>;
  sampleMax: number;
  weekMax: number;
  maxima: ArrayLike<number>;
  count: number;
  iv: { lo: number; hi: number } | null;
  title: string;
  histTitle: string;
  caption: string;
}

export function maxScene(o: MaxOptions): SceneSpec {
  const domain = durationDomain(o.weekMax);
  const bin = (domain[1] - domain[0]) / 60;
  const x = linearScale(domain, [HX0, HX1]);
  const stack = new Map<number, number>();
  const order = Array.from(o.sample, (_, i) => i).sort((a, b) => o.sample[a] - o.sample[b] || a - b);
  const kropki: BlockItem[] = [];
  for (const i of order) {
    const b = Math.min(59, Math.floor(o.sample[i] / bin));
    const r = stack.get(b) ?? 0;
    stack.set(b, r + 1);
    kropki.push({ key: `p${i}`, pos: [x((b + 0.5) * bin), 6.45 + r * 0.32, 0.1], size: 0.28, color: 'blue', tags: ['proba'], info: `sesja ${fmtInt(i + 1)}: ${fmtNum(o.sample[i], 1)} min` });
  }
  const xw = x(o.weekMax);
  const xs = x(o.sampleMax);
  const lines: LineSeries[] = [
    { key: 'prawda', points: [[xw, AXIS_Y, 0.5], [xw, 8.6, 0.5]], color: 'ink', width: 2.5, dashed: true, tags: ['prawda'] },
  ];
  const labels: LabelItem[] = [
    label('tytul-gora', [LEFT, 10.0, 0], o.title, { style: 'title', anchor: 'left', keepLit: true }),
    sideLabel('prawda', xw, 8.95, `najdłuższa w tygodniu: ${fmtFixed(o.weekMax, 1)} min`, { tags: ['prawda'] }),
    sideLabel('max-proby', xs + 0.2, 6.45, `najdłuższa w próbie: ${fmtFixed(o.sampleMax, 1)} min`, { color: 'blue', tags: ['proba'] }),
    label('tytul-o', [LEFT, -0.5, 0], o.histTitle, { style: 'title', anchor: 'left', keepLit: true, tags: ['maksima'] }),
  ];
  if (o.iv) labels.push(label('przedzial-o', [RIGHT, -0.5, 0], `${LEVEL_TEXT}: ${ivText(o.iv.lo, o.iv.hi, 1, 'min')}`, { anchor: 'right', color: 'orange', tags: ['maksima'] }));
  const osGora: AxisSpec = { kind: 'axis', id: 'os-gora', from: [HX0, 6.1, 0], to: [HX1, 6.1, 0], ticks: axisTicks(domain, 6, (v) => fmtInt(v)), title: 'długość sesji w próbie (min)' };
  return compose({
    kropki,
    pom: hist({ id: 'o', values: o.maxima, count: o.count, domain, bin, y0: AXIS_Y, height: 6.6, color: 'orange', tag: 'maksima', unit: 'min' }),
    osGora,
    osDol: bottomAxis(domain, 'najdłuższa sesja w losowaniu (min)', 1, 6),
    lines,
    labels,
    caption: o.caption,
  });
}

export const S_DOMAIN: Domain = [12, 28];

export function smallScene(intervals: readonly Interval[], truth: number, title: string, truthText: string, caption: string, domain: Domain = S_DOMAIN, axisTitle = 'średni czas klatki w próbie (ms)'): SceneSpec {
  const x = linearScale(domain, [HX0, HX1]);
  const cl = (v: number): number => Math.min(domain[1], Math.max(domain[0], v));
  const pitch = 0.16;
  const y = (k: number): number => -7.9 + k * pitch;
  const lines: LineSeries[] = intervals.map((iv, k) => ({
    key: `p${k}`,
    points: [[x(cl(iv.lo)), y(k), 0.2], [x(cl(iv.hi)), y(k), 0.2]],
    color: 'orange',
    width: iv.hit ? 1 : 2.5,
    opacity: iv.hit ? 0.45 : 1,
    tags: [iv.hit ? 'trafienie' : 'chybienie'],
  }));
  const xt = x(truth);
  lines.push({ key: 'prawda', points: [[xt, AXIS_Y, 0.5], [xt, 8.2, 0.5]], color: 'ink', width: 2.5, dashed: true, tags: ['prawda'] });
  const lampki: BlockItem[] = intervals.map((iv, k) => ({ key: `l${k}`, pos: [HX1 + 0.4, y(k), 0.2], size: 0.12, color: 'orange', opacity: iv.hit ? 0 : 1, glow: !iv.hit, tags: ['chybienie'] }));
  return compose({
    lampki,
    osDol: bottomAxis(domain, axisTitle),
    lines,
    labels: [label('tytul-gora', [LEFT, 9.9, 0], title, { style: 'title', anchor: 'left', keepLit: true }), sideLabel('prawda', xt, 8.6, truthText, { tags: ['prawda'] })],
    caption,
  });
}

/** Siatka do przeliczeń w testach i animacjach. */
export const _layout = { XC0, XC1, YT0, YT1, XB0, XB1, TOP_STRIP, MID_STRIP };
