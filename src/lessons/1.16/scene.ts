/**
 * Lekcja 1.16 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna): jeden wykres z osiami. Szereg dzienny: oś pozioma dzień 0…55 z kreską
 * co tydzień (poniedziałki) i podpisami tygodni, oś pionowa czas klatki w ms; szare pasy w tle na weekendach;
 * pionowa przerywana kreska w dniu wdrożenia. Surowy szereg: cienka linia z kropkami; linia wygładzona: gruba
 * fioletowa (`accent` = średnia); część przewidywalna: przerywana szara (`muted`). Okno średniej kroczącej:
 * półprzezroczysty niebieski prostokąt. Krok 7 rysuje na tych samych osiach wykres godzin doby (0…23).
 * Każdy obraz ma ten sam zestaw aktorów (stałe id) — niewidoczne mają krycie 0.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, parseNumber, plural } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { WEEKLY_PATTERN } from '../../world';
import { AMPLITUDE, BUILD, DAYS, HOURS, WEEK, WEEKS, isWeekend } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

/** „1 dzień”, „3 dni”, „6,5 dnia”. */
export function dni(n: number, digits = 1): string {
  const text = fmtNum(n, digits);
  return `${text} ${plural(parseNumber(text) ?? n, 'dzień', 'dni', 'dni', 'dnia')}`;
}
/** „1 godzina”, „3 godziny”, „6,5 godziny”. */
export function godzin(n: number, digits = 1): string {
  const text = fmtNum(n, digits);
  return `${text} ${plural(parseNumber(text) ?? n, 'godzina', 'godziny', 'godzin', 'godziny')}`;
}
/** Dopełniacz: „z 1 dnia”, „z 7 dni”, „z 6,5 dnia”. */
export const dniDop = (n: number, digits = 1): string => fmtCountCase(n, 'dnia', 'dni', 'dnia', digits);
/** Miejscownik po „po”: „po 1 dniu”, „po 7 dniach”, „po 6,5 dnia”. */
export const dniMsc = (n: number, digits = 1): string => fmtCountCase(n, 'dniu', 'dniach', 'dnia', digits);
/** Miejscownik: „przy 1 dniu”, „przy 7 dniach”. */
export const dniLoc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'dniu' : 'dniach'}`;
/** Milisekundy z dwoma miejscami po przecinku (jak w logu). */
export const ms = (x: number): string => fmtFixed(x, 2);
export const sesji = (n: number): string => `${fmtInt(n)} ${plural(Math.round(n), 'sesja', 'sesje', 'sesji')}`;

// ───────────────────────────── kamera i ramki ─────────────────────────────

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
/** Kamera pułapek (ok. 667 × 450 px) i zadań (ok. 624 × 470 px). */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.4, viewWidth: 22.4 };

export interface Chart {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  xDomain: [number, number];
  yDomain: [number, number];
}

export const Y_DOMAIN: [number, number] = [15, 23];
export const DAY_CHART: Chart = { x0: -9.4, x1: 10.6, y0: -7.2, y1: 6.6, xDomain: [-0.5, DAYS - 0.5], yDomain: Y_DOMAIN };
export const HOUR_CHART: Chart = { ...DAY_CHART, xDomain: [-0.5, HOURS - 0.5], yDomain: [0, 400] };
/** Ramka w scenach pułapek i zadań. */
export const SMALL_CHART: Chart = { x0: -8.9, x1: 10.4, y0: -5.0, y1: 4.2, xDomain: [-0.5, DAYS - 0.5], yDomain: Y_DOMAIN };

/** Pasy podpisów nad wykresem (y) w kamerze kroków. */
export const ROW = { title: 9.7, legend: 8.6 };
export const ROW_SMALL = { title: 6.9, legend: 5.95 };

export const xOf = (c: Chart, v: number): number => linearScale(c.xDomain, [c.x0, c.x1])(v);
export function yOf(c: Chart, v: number): number {
  const y = linearScale(c.yDomain, [c.y0, c.y1])(v);
  return Math.min(c.y1, Math.max(c.y0, y));
}
export const pt = (c: Chart, x: number, v: number, z = 0.05): Vec3 => [xOf(c, x), yOf(c, v), z];

/** Zakres osi pionowej dopasowany do danych (piaskownica): całe ms, z marginesem. */
export function fitDomain(values: ArrayLike<number>[], pad = 0.4): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const xs of values) for (let i = 0; i < xs.length; i++) if (Number.isFinite(xs[i])) (lo = Math.min(lo, xs[i])), (hi = Math.max(hi, xs[i]));
  if (!Number.isFinite(lo)) return Y_DOMAIN;
  const a = Math.floor(lo - pad);
  const b = Math.ceil(hi + pad);
  return b - a < 4 ? [a, a + 4] : [a, b];
}

// ───────────────────────────── kreski osi ─────────────────────────────

/** Kreski osi dni: co tydzień (poniedziałki), podpisane numerem dnia. */
export function dayTicks(c: Chart): AxisTick[] {
  const out: AxisTick[] = [];
  const span = c.xDomain[1] - c.xDomain[0];
  for (let d = 0; d <= c.xDomain[1]; d += WEEK) out.push({ t: (d - c.xDomain[0]) / span, label: fmtInt(d) });
  return out;
}
export function hourTicks(c: Chart): AxisTick[] {
  const span = c.xDomain[1] - c.xDomain[0];
  const out: AxisTick[] = [];
  for (let h = 0; h < HOURS; h += 3) out.push({ t: (h - c.xDomain[0]) / span, label: `${fmtInt(h)}:00` });
  return out;
}
/** Miejsca po przecinku dobrane do kroku kresek: najmniej tyle, żeby krok był liczbą „całą” (1 → 0, 0,5 → 1, 0,25 → 2). */
export function tickDigits(domain: [number, number], count: number): number {
  const t = niceTicks(Math.min(...domain), Math.max(...domain), count);
  const step = t.length > 1 ? Math.abs(t[1] - t[0]) : 1;
  for (let d = 0; d < 3; d++) {
    const scaled = step * 10 ** d;
    if (Math.abs(scaled - Math.round(scaled)) < 1e-6) return d;
  }
  return 3;
}
/** Kreski osi wartości; liczba miejsc po przecinku wynika z kroku kresek („17,5 · 18,0 · 18,5”), chyba że podano ją wprost. */
export const valueTicks = (c: Chart, count = 8, digits?: number): AxisTick[] => {
  const d = digits ?? tickDigits(c.yDomain, count);
  return axisTicks(c.yDomain, count, (v) => fmtFixed(v, d));
};

// ───────────────────────────── linie ─────────────────────────────

/**
 * Łamana szeregu o stałej liczbie punktów (n): punkty bez wartości (NaN — np. przed pełnym oknem) i punkty
 * dalej niż `upTo` dostają położenie najbliższego punktu z wartością. Dzięki stałej liczbie punktów klatki
 * animacji nie przebudowują geometrii.
 */
export function linePoints(c: Chart, xs: ArrayLike<number>, upTo = xs.length - 1, z = 0.05): Vec3[] {
  const n = xs.length;
  const firstValid = Array.from({ length: n }, (_, i) => i).find((i) => Number.isFinite(xs[i]) && i <= upTo);
  if (firstValid === undefined) return Array.from({ length: n }, () => pt(c, 0, c.yDomain[0], z));
  const out: Vec3[] = [];
  let last = pt(c, firstValid, xs[firstValid], z);
  for (let i = 0; i < n; i++) {
    if (i >= firstValid && i <= upTo && Number.isFinite(xs[i])) last = pt(c, i, xs[i], z);
    out.push(i < firstValid ? pt(c, firstValid, xs[firstValid], z) : last);
  }
  return out;
}

/** Schodki części przewidywalnej: każdy dzień to poziomy odcinek od d − 0,5 do d + 0,5. */
export function stepPoints(c: Chart, xs: ArrayLike<number>, z = 0.03): Vec3[] {
  const out: Vec3[] = [];
  for (let d = 0; d < xs.length; d++) out.push(pt(c, d - 0.5, xs[d], z), pt(c, d + 0.5, xs[d], z));
  return out;
}

export function series(key: string, points: Vec3[], color: Color, width: number, extra: Partial<LineSeries> = {}): LineSeries {
  return { key, points, color, width, ...extra };
}

/** Pionowa przerywana kreska wdrożenia (między dniem przed a dniem wdrożenia). */
export function buildLine(c: Chart, day: number, opacity = 1): LineSeries {
  const x = xOf(c, day - 0.5);
  return { key: 'build', points: [[x, c.y0, 0.02], [x, c.y1, 0.02]], color: 'ink', width: 1.5, dashed: true, opacity, tags: ['build'] };
}

/** Kropki surowych dni. */
export function dayDots(c: Chart, xs: ArrayLike<number>, opts: { color?: Color; size?: number; opacity?: number; highlight?: (d: number) => Color | null; upTo?: number } = {}): BlockItem[] {
  const out: BlockItem[] = [];
  const upTo = opts.upTo ?? xs.length - 1;
  for (let d = 0; d < xs.length; d++) {
    const hl = opts.highlight?.(d) ?? null;
    out.push({
      key: `d${d}`,
      pos: pt(c, d, xs[d], 0.1),
      size: hl ? (opts.size ?? 0.2) * 1.6 : opts.size ?? 0.2,
      color: hl ?? opts.color ?? 'ink',
      opacity: d <= upTo ? opts.opacity ?? 1 : 0,
      tags: ['surowe', ...(hl ? ['wyrozniony'] : [])],
      info: `dzień ${fmtInt(d)}: ${ms(xs[d])} ms`,
    });
  }
  return out;
}

// ───────────────────────────── tło: weekendy, okno ─────────────────────────────

/** Szare pasy weekendów — zawsze tyle samo aktorów (stałe id), niewidoczne mają krycie 0. */
export function weekendBands(c: Chart, opacity: number): ActorSpec[] {
  const out: ActorSpec[] = [];
  for (let w = 0; w < WEEKS; w++) {
    const days = Array.from({ length: WEEK }, (_, i) => w * WEEK + i).filter((d) => isWeekend(d));
    const a = days[0] - 0.5;
    const b = days[days.length - 1] + 0.5;
    const x0 = xOf(c, Math.max(a, c.xDomain[0]));
    const x1 = xOf(c, Math.min(b, c.xDomain[1]));
    out.push({
      kind: 'plane',
      id: `weekend-${w}`,
      center: [(x0 + x1) / 2, (c.y0 + c.y1) / 2, -0.1],
      size: [Math.max(x1 - x0, 1e-3), c.y1 - c.y0],
      normal: 'z',
      color: 'grid',
      opacity: x1 > x0 ? opacity : 0,
      tags: ['weekend'],
    });
  }
  return out;
}

/** Okno średniej kroczącej: prostokąt nad dniami [from, to]. */
export function windowPlane(c: Chart, from: number, to: number, opacity: number): ActorSpec {
  const x0 = xOf(c, Math.max(from, c.xDomain[0] + 0.5) - 0.5);
  const x1 = xOf(c, to + 0.5);
  return {
    kind: 'plane',
    id: 'okno',
    center: [(x0 + x1) / 2, (c.y0 + c.y1) / 2, -0.06],
    size: [Math.max(x1 - x0, 1e-3), c.y1 - c.y0],
    normal: 'z',
    color: 'blueSoft',
    opacity,
    outline: opacity > 0,
    tags: ['okno'],
  };
}

/** Podpisy tygodni nad osią dni (w środku wykresu, przy dolnej krawędzi). */
export function weekLabels(c: Chart, opacity = 1, prefix = 'tydz.'): LabelItem[] {
  const out: LabelItem[] = [];
  const y = c.y0 + 0.4;
  for (let w = 0; w < WEEKS; w++) out.push({ key: `tydz-${w}`, pos: [xOf(c, w * WEEK + (WEEK - 1) / 2), y, 0.12], text: `${prefix} ${fmtInt(w + 1)}`, style: 'muted', opacity });
  return out;
}

/** Podpis kreski wdrożenia. */
export function buildLabel(c: Chart, day: number, opacity = 1): LabelItem {
  const x = xOf(c, day - 0.5);
  // przy lewej osi podpis stoi na prawo od kreski, żeby nie wchodził na tytuł osi pionowej
  const nearAxis = x - c.x0 < 4.5;
  return { key: 'build', pos: [nearAxis ? x + 0.1 : x, c.y1 + 0.35, 0.12], text: `build ${BUILD}`, style: 'muted', anchor: nearAxis ? 'left' : 'bottom', opacity, tags: ['build'] };
}

// ───────────────────────────── cały wykres ─────────────────────────────

export interface ChartContent {
  chart: Chart;
  hours?: boolean;
  /** Własne kreski osi poziomej (np. szereg godzinowy w piaskownicy). */
  ticks?: AxisTick[];
  xTitle: string;
  yTitle: string;
  yDigits?: number;
  bands: number;
  window?: { from: number; to: number } | null;
  series: LineSeries[];
  dots: BlockItem[];
  labels: LabelItem[];
}

/**
 * Aktorzy wykresu w stałej kolejności i o stałych id: pasy weekendów, okno, dwie osie, linie, kropki, podpisy.
 */
export function chartActors(k: ChartContent): ActorSpec[] {
  const c = k.chart;
  const win = k.window;
  return [
    ...weekendBands(c, k.hours ? 0 : k.bands),
    win ? windowPlane(c, win.from, win.to, 0.32) : windowPlane(c, 0, 0, 0),
    {
      kind: 'axis',
      id: 'os-x',
      from: [c.x0, c.y0, 0],
      to: [c.x1, c.y0, 0],
      ticks: k.ticks ?? (k.hours ? hourTicks(c) : dayTicks(c)),
      title: k.xTitle,
    },
    {
      kind: 'axis',
      id: 'os-y',
      from: [c.x0, c.y0, 0],
      to: [c.x0, c.y1, 0],
      ticks: valueTicks(c, 8, k.yDigits),
      title: k.yTitle,
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: c.x1 - c.x0 },
    },
    { kind: 'lines', id: 'linie', series: k.series },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: k.dots },
    { kind: 'labels', id: 'podpisy', items: k.labels },
  ];
}

/** Podpis w pasie nad wykresem. */
export function rowLabel(key: string, x: number, y: number, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos: [x, y, 0.12], text, style: 'normal', ...extra };
}

export const DAY_X_TITLE = 'dzień (kreska co tydzień, w poniedziałek)';
export const MS_Y_TITLE = 'czas klatki, ms';

// ───────────────────────────── legenda i gotowy wykres szeregu ─────────────────────────────

export interface LegendItem {
  key: string;
  text: string;
  color?: Color;
  tags?: string[];
}

/** Najmniejsza liczba pikseli na jednostkę sceny w obszarach lekcji (zadania: ok. 470 / 16,9). */
const MIN_PPU = 27.5;

/** Podpisy legendy w jednym wierszu, od lewej krawędzi wykresu, jeden za drugim. */
export function legendRow(items: LegendItem[], x0: number, y: number): LabelItem[] {
  let x = x0;
  return items.map((it) => {
    const l: LabelItem = { key: `leg-${it.key}`, pos: [x, y, 0.12], text: it.text, style: 'normal', anchor: 'left', ...(it.color ? { color: it.color } : {}), ...(it.tags ? { tags: it.tags } : {}) };
    x += (it.text.length * 7 + 14) / MIN_PPU + 0.5;
    return l;
  });
}

export interface Smooth {
  xs: ArrayLike<number>;
  upTo?: number;
}

export interface TimeView {
  chart: Chart;
  cam: CameraSpec;
  rows: { title: number; legend: number };
  title: string;
  legend: LegendItem[];
  raw: ArrayLike<number>;
  /** Kropki pomiarów (false — bez kropek). */
  dots?: false | { highlight?: (d: number) => Color | null; upTo?: number };
  rawUpTo?: number;
  truth?: { xs: ArrayLike<number>; opacity: number };
  smooth?: Smooth | null;
  smooth2?: Smooth | null;
  window?: { from: number; to: number } | null;
  bands: number;
  buildDay: number | null;
  weekLabels?: number;
  ticks?: AxisTick[];
  xTitle?: string;
  yTitle?: string;
  extra?: LabelItem[];
  caption: string;
}

/**
 * Wykres szeregu w czasie: zawsze ten sam zestaw linii (surowe, część przewidywalna, dwie wygładzone,
 * wdrożenie) — nieużywane mają krycie 0, żeby przejścia między krokami były płynne.
 */
export function timeScene(v: TimeView): SceneSpec {
  const c = v.chart;
  const n = v.raw.length;
  const truth = v.truth ?? { xs: v.raw, opacity: 0 };
  const smoothLine = (key: string, sm: Smooth | null | undefined, color: Color, width: number, dashed: boolean): LineSeries =>
    series(key, linePoints(c, sm ? sm.xs : v.raw, sm?.upTo), color, width, { opacity: sm ? 1 : 0, dashed, tags: [key] });
  const lines: LineSeries[] = [
    // schodki (dwa punkty na pomiar) tylko przy krótkich szeregach — linie mają najwyżej ok. 2 000 punktów
    series('prawda', truth.xs.length <= 200 ? stepPoints(c, truth.xs) : linePoints(c, truth.xs), 'muted', 2, { dashed: true, opacity: truth.opacity, tags: ['prawda'] }),
    series('surowe', linePoints(c, v.raw, v.rawUpTo), 'ink', 1.2, { tags: ['surowe'] }),
    smoothLine('wygladzona', v.smooth, 'accent', 4, false),
    smoothLine('wygladzona-2', v.smooth2, 'orange', 3, true),
    buildLine(c, v.buildDay ?? 0, v.buildDay === null ? 0 : 1),
  ];
  const dots = v.dots === false ? [] : dayDots(c, v.raw, { size: n > 100 ? 0.1 : 0.2, highlight: v.dots?.highlight, upTo: v.dots?.upTo ?? v.rawUpTo });
  const labels: LabelItem[] = [
    rowLabel('tytul', (c.x0 + c.x1) / 2, v.rows.title, v.title, { style: 'title', keepLit: true }),
    ...legendRow(v.legend, c.x0, v.rows.legend),
    ...(v.buildDay === null ? [] : [buildLabel(c, v.buildDay)]),
    ...(v.weekLabels ? weekLabels(c, v.weekLabels) : []),
    ...(v.extra ?? []),
  ];
  return {
    camera: v.cam,
    actors: chartActors({
      chart: c,
      ticks: v.ticks,
      xTitle: v.xTitle ?? DAY_X_TITLE,
      yTitle: v.yTitle ?? MS_Y_TITLE,
      bands: v.bands,
      window: v.window ?? null,
      series: lines,
      dots,
      labels,
    }),
    caption: v.caption,
  };
}

/** Suma rytmu w tygodniu jako działanie: „2 × 0,8 + 0 − 4 × 0,4 = 0”. */
export const WEEK_SUM_TEXT: string = (() => {
  const groups: Array<{ v: number; n: number }> = [];
  for (const p of WEEKLY_PATTERN) {
    const v = AMPLITUDE * p;
    const g = groups.find((x) => Math.abs(x.v - v) < 1e-12);
    if (g) g.n += 1;
    else groups.push({ v, n: 1 });
  }
  // dodatnie najpierw, ujemne jako odejmowanie: „2 × 0,8 + 0 − 4 × 0,4 = 0” (bez nawiasów przy liczbach ujemnych)
  groups.sort((a, b) => Math.sign(b.v) - Math.sign(a.v));
  let text = '';
  groups.forEach((g, j) => {
    const t = `${g.n === 1 ? '' : `${fmtInt(g.n)} × `}${fmtNum(Math.abs(g.v), 2)}`;
    text += j === 0 ? t : `${g.v < 0 ? ' − ' : ' + '}${t}`;
  });
  const total = groups.reduce((a, g) => a + g.n * g.v, 0);
  return `${text} = ${fmtNum(Math.round(total * 100) / 100, 2)}`;
})();
