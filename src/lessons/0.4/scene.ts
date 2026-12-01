/**
 * Lekcja 0.4 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna). Na dole wykres główny: oś czasu klatki, nad nią klocki-sesje —
 * najpierw w luźnej chmurze, potem w kolumnach koszyków. Klocek ma szerokość 0,9 koszyka i wysokość
 * (wysokość obszaru) / (najwyższy słupek), więc oś pionowa przelicza się przy każdej szerokości.
 * Nad wykresem pas odczytów, a wyżej (w krokach o szumie) mały „drugi dzień" na tej samej osi poziomej.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, LiveFormula } from '../../engine/types';
import { PROM_MIN, PROM_PCT, binOf, leftEdge, round2, tallest, type Bins, type Peak } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Dopełniacz: „z 1 sesji", „z 300 sesji". */
/** Miejscownik: „przy 30 sesjach", „przy 1 sesji". */
export const sesjach = (n: number): string => `${fmtInt(n)} ${n === 1 ? "sesji" : "sesjach"}`;
export const garbow = (n: number): string => fmtCount(n, 'garb', 'garby', 'garbów');
export const koszykow = (n: number): string => fmtCount(n, 'koszyk', 'koszyki', 'koszyków');
export const poczatkow = (n: number): string => fmtCount(n, 'początek', 'początki', 'początków');
export const losowan = (n: number): string => fmtCount(n, 'losowanie', 'losowania', 'losowań');
/** Milisekundy bez zbędnych zer: „2 ms", „0,25 ms", „21,37 ms". */
export const ms = (x: number, digits = 2): string => `${fmtNum(x, digits)} ms`;
/** Przedział koszyka: „20–22 ms". */
export const binRange = (b: Bins, k: number): string => `${fmtNum(leftEdge(b, k))}–${fmtNum(leftEdge(b, k + 1))} ms`;
/** „2”, „2 i 4”, „2, 3 i 4”. */
export function lista(items: readonly string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} i ${items[items.length - 1]}`;
}
/** Przedziały szerokości słowami: „od 1,25 do 3,5 ms", „2 ms”. */
export function rangesText(runs: Array<[number, number]>): string {
  return lista(runs.map(([a, b]) => (a === b ? ms(a) : `od ${fmtNum(a)} do ${ms(b)}`)));
}
/** Odsetek z jednym miejscem po przecinku. */
export const pct1 = (x: number): string => fmtPct(x, 1);

// ───────────────────────────── układ ─────────────────────────────

export interface Frame {
  x0: number;
  x1: number;
  /** Podstawa (oś pozioma) i wysokość obszaru słupków. */
  y0: number;
  h: number;
}

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px). */
export const CAM_MAIN: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
/** Kamera pułapek (ok. 667 × 450 px) i zadań (ok. 624 × 470 px). */
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.8, viewWidth: 23.4 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.6, viewWidth: 23.4 };

export const MAIN: Frame = { x0: -9.6, x1: 10.4, y0: -8.2, h: 9.5 };
/** Drugi dzień: ta sama oś pozioma, mniejsza wysokość. */
export const DAY2: Frame = { x0: -9.6, x1: 10.4, y0: 4.9, h: 3.4 };
/** Pas odczytów nad wykresem głównym. */
export const READ_Y = 3.3;
/** Chmura: pas nad osią, w którym unoszą się klocki (od – do, licząc od podstawy). */
export const CLOUD = { from: 0.9, to: 6.5, size: 0.22 };

export const TRAP: Frame = { x0: -9.6, x1: 10.4, y0: -5.3, h: 7.2 };
export const TASK: Frame = { x0: -9.6, x1: 10.4, y0: -6.3, h: 7.6 };

/** Dziedzina osi poziomej: od `lo` do co najmniej 36 ms, z zapasem na ostatni koszyk (do parzystej liczby). */
export function domainFor(lo: number, end: number): [number, number] {
  return [lo, Math.max(36, Math.ceil(end / 2 - 1e-9) * 2)];
}

export const xScale = (f: Frame, domain: [number, number]) => linearScale(domain, [f.x0, f.x1]);

/** Kreski osi czasu klatki: co 2 ms (co 4, gdy oś jest długa). */
export function xTicks(domain: [number, number]): AxisTick[] {
  const [lo, hi] = domain;
  const step = hi - lo > 34 ? 4 : 2;
  const out: AxisTick[] = [];
  const first = Math.ceil(lo / step) * step;
  for (let v = first; v <= hi + 1e-9; v += step) out.push({ t: (v - lo) / (hi - lo), label: fmtNum(v) });
  return out;
}

export function xAxis(f: Frame, domain: [number, number], title = 'średni czas klatki w sesji (ms)', id = 'os-x'): ActorSpec {
  return { kind: 'axis', id, from: [f.x0, f.y0, 0], to: [f.x1, f.y0, 0], ticks: xTicks(domain), title };
}

/** Oś pionowa: od 0 do `top` (wartość na szczycie obszaru); `fmt` formatuje podpisy kresek. */
export function yAxis(f: Frame, top: number, title: string, fmt: (v: number) => string = (v) => fmtInt(v), id = 'os-y', opacity = 1): ActorSpec {
  const ticks: AxisTick[] = top > 0 ? niceTicks(0, top, 4).map((v) => ({ t: v / top, label: fmt(v) })) : [];
  return { kind: 'axis', id, from: [f.x0, f.y0, 0], to: [f.x0, f.y0 + f.h, 0], ticks, ...(title ? { title } : {}), tickDir: [-1, 0, 0], opacity };
}

// ───────────────────────────── klocki ─────────────────────────────

export interface SessionLook {
  /** Sesja wyróżniona (pomarańczowa) albo −1. */
  highlight: number;
  /** Prefiks kluczy (dwie grupy w jednej scenie). */
  prefix?: string;
  color?: Color;
  opacity?: number;
  /** Opis po najechaniu: „sesja 17: 21,37 ms". */
  what?: string;
  /** Sesje wyróżnione grupą (1 = pomarańczowa, np. sesje z zacięciem) i ich etykieta. */
  marked?: ArrayLike<number>;
  markedTag?: string;
}

const isMarked = (i: number, look: SessionLook): boolean => i === look.highlight || (look.marked !== undefined && look.marked[i] === 1);
const infoOf = (i: number, v: number, look: SessionLook, extra = ''): string => `${look.what ?? 'sesja'} ${fmtInt(i + 1)}: ${ms(v)}${extra}`;
const colorOf = (i: number, look: SessionLook): Color => (isMarked(i, look) ? 'orange' : (look.color ?? 'blue'));
const tagsOf = (i: number, look: SessionLook): string[] =>
  i === look.highlight ? ['sesje', 'wskazana'] : isMarked(i, look) ? ['sesje', look.markedTag ?? 'wyroznione'] : ['sesje'];

/** Klocki w chmurze: położenie poziome = wartość, wysokość losowa w pasie (`jitter` 0…1). */
export function cloudBlocks(values: ArrayLike<number>, jitter: ArrayLike<number>, f: Frame, domain: [number, number], look: SessionLook): BlockItem[] {
  const x = xScale(f, domain);
  const out: BlockItem[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = Math.min(domain[1], Math.max(domain[0], values[i]));
    out.push({
      key: `${look.prefix ?? 's'}${i}`,
      pos: [x(v), f.y0 + CLOUD.from + jitter[i] * (CLOUD.to - CLOUD.from), 0.1],
      size: [CLOUD.size, CLOUD.size, 0.2],
      color: colorOf(i, look),
      opacity: look.opacity,
      tags: tagsOf(i, look),
      info: infoOf(i, values[i], look),
    });
  }
  return out;
}

/** Wysokość jednego klocka (jednej sesji) w kolumnach: obszar / najwyższy słupek. */
export const unitHeight = (f: Frame, top: number): number => f.h / Math.max(1, top);

/**
 * Położenia klocków w kolumnach koszyków. `order` — kolejność układania (pierwszy leży na dole kolumny).
 * Sesje spoza zakresu nie dostają miejsca (zwracane jako null).
 */
export function columnPlaces(values: ArrayLike<number>, b: Bins, f: Frame, domain: [number, number], order: readonly number[], top: number): Array<{ x: number; y: number; w: number; u: number; bin: number } | null> {
  const x = xScale(f, domain);
  const u = unitHeight(f, top);
  const w = (x(b.origin + b.width) - x(b.origin)) * 0.9;
  const rank = new Array<number>(b.count).fill(0);
  const out: Array<{ x: number; y: number; w: number; u: number; bin: number } | null> = new Array(values.length).fill(null);
  for (const i of order) {
    const k = binOf(b, values[i]);
    if (k < 0) continue;
    const r = rank[k]++;
    out[i] = { x: x(leftEdge(b, k) + b.width / 2), y: f.y0 + (r + 0.5) * u, w, u, bin: k };
  }
  return out;
}

/** Klocki w kolumnach (jeden klocek = jedna sesja). */
export function columnBlocks(values: ArrayLike<number>, b: Bins, f: Frame, domain: [number, number], order: readonly number[], top: number, look: SessionLook): BlockItem[] {
  const places = columnPlaces(values, b, f, domain, order, top);
  const out: BlockItem[] = [];
  for (let i = 0; i < values.length; i++) {
    const p = places[i];
    if (!p) continue;
    out.push({
      key: `${look.prefix ?? 's'}${i}`,
      pos: [p.x, p.y, 0.1],
      size: [p.w, p.u * 0.86, 0.2],
      color: colorOf(i, look),
      opacity: look.opacity,
      tags: tagsOf(i, look),
      info: infoOf(i, values[i], look, `, koszyk ${binRange(b, p.bin)}`),
    });
  }
  return out;
}

/** Słupki (jeden klocek na koszyk) — przy tysiącach sesji i w małym „drugim dniu". */
export function barBlocks(b: Bins, f: Frame, domain: [number, number], top: number, color: Color, prefix: string, unitName = 'sesji', opacity?: number, widthShare = 0.9): BlockItem[] {
  const x = xScale(f, domain);
  const u = unitHeight(f, top);
  const w = (x(b.origin + b.width) - x(b.origin)) * widthShare;
  const out: BlockItem[] = [];
  b.counts.forEach((c, k) => {
    if (c <= 0) return;
    out.push({
      key: `${prefix}${k}`,
      pos: [x(leftEdge(b, k) + b.width / 2), f.y0 + (c * u) / 2, 0.05],
      size: [w, c * u, 0.2],
      color,
      opacity,
      tags: ['slupki'],
      info: `koszyk ${binRange(b, k)}: ${fmtInt(c)} ${unitName}`,
    });
  });
  return out;
}

/** Krawędzie koszyków: cienkie pionowe linie przez cały obszar wykresu. */
export function edgeLines(b: Bins, f: Frame, domain: [number, number], opacity = 1): LineSeries[] {
  const x = xScale(f, domain);
  const out: LineSeries[] = [];
  for (let k = 0; k <= b.count; k++) {
    const e = leftEdge(b, k);
    if (e < domain[0] - 1e-9 || e > domain[1] + 1e-9) continue;
    out.push({ key: `e${k}`, points: [[x(e), f.y0, -0.1], [x(e), f.y0 + f.h, -0.1]], color: 'grid', width: 1, opacity, tags: ['krawedzie'] });
  }
  return out;
}

/** Liczby nad słupkami (bez zer). */
export function countLabels(b: Bins, f: Frame, domain: [number, number], top: number, prefix = 'n'): LabelItem[] {
  const x = xScale(f, domain);
  const u = unitHeight(f, top);
  const out: LabelItem[] = [];
  b.counts.forEach((c, k) => {
    if (c <= 0) return;
    out.push({ key: `${prefix}${k}`, pos: [x(leftEdge(b, k) + b.width / 2), f.y0 + c * u + 0.12, 0.2], text: fmtInt(c), style: 'muted', anchor: 'bottom', tags: ['wysokosci'] });
  });
  return out;
}

/** Strzałki nad garbami (accent): grot tuż nad słupkiem, trzon w górę. `lift` — dodatkowy odstęp (nad liczbami). */
export function humpArrows(b: Bins, peaks: readonly Peak[], f: Frame, domain: [number, number], top: number, prefix = 'g', lift = 0): LineSeries[] {
  const x = xScale(f, domain);
  const u = unitHeight(f, top);
  const out: LineSeries[] = [];
  peaks.forEach((p, j) => {
    const cx = x(leftEdge(b, p.index) + b.width / 2);
    const tip = f.y0 + p.height * u + 0.2 + lift;
    out.push(
      { key: `${prefix}${j}-trzon`, points: [[cx, tip + 0.85, 0.3], [cx, tip, 0.3]], color: 'accent', width: 3, tags: ['garby'] },
      { key: `${prefix}${j}-grot`, points: [[cx - 0.22, tip + 0.3, 0.3], [cx, tip, 0.3], [cx + 0.22, tip + 0.3, 0.3]], color: 'accent', width: 3, tags: ['garby'] },
    );
  });
  return out;
}

/** Podpis-odczyt w pasie nad wykresem. */
export function readLabel(key: string, x: number, y: number, text: string, anchor: 'left' | 'right' | 'center', color?: Color, tags?: string[]): LabelItem {
  return { key, pos: [x, y, 0.3], text, style: 'value', anchor, ...(color ? { color } : {}), ...(tags ? { tags } : {}) };
}

/** Odczyt liczby garbów: „garbów według reguły: 2”. */
export const humpText = (k: number): string => `garbów według reguły: ${fmtInt(k)}`;
/** Odczyt najwyższego słupka. */
export const topText = (top: number): string => `najwyższy słupek: ${sesji(top)}`;

/** Odsetek z liczbą miejsc dobraną do wielkości (do podpisów osi): „0%”, „2,5%”, „10%”. */
export const pctTick = (x: number): string => `${fmtNum(x * 100, 1)}%`;

/** Liczba z ustaloną liczbą miejsc (do wzorów, gdzie zapis musi być dokładny). */
export const fx = (x: number, d: number): string => fmtFixed(x, d);

// ───────────────────────────── cała scena histogramu ─────────────────────────────

export interface HistSceneOptions {
  camera: CameraSpec;
  frame: Frame;
  values: ArrayLike<number>;
  domain: [number, number];
  /** Koszyki (krawędzie); null — bez krawędzi. */
  bins: Bins | null;
  /** 'cloud' — klocki w chmurze (wymaga `jitter`); 'columns' — klocki w kolumnach; 'bars' — słupki. */
  layout: 'cloud' | 'columns' | 'bars';
  jitter?: ArrayLike<number>;
  order?: readonly number[];
  look: SessionLook;
  /** Oś pionowa: tytuł i format podpisów (null — oś schowana). */
  yAxis: { title: string; fmt?: (v: number) => string; scale?: number } | null;
  countLabels?: boolean;
  /** Garby do strzałek (null — bez strzałek). */
  peaks?: readonly Peak[] | null;
  /** Mały drugi dzień nad wykresem. */
  day2?: { bins: Bins; peaks: readonly Peak[]; title: string } | null;
  labels: LabelItem[];
  caption: string;
  unitLabel?: string;
}

/** Stała lista aktorów (te same id w każdym stanie — silnik płynnie przechodzi między krokami). */
export function histScene(o: HistSceneOptions): { camera: CameraSpec; actors: ActorSpec[]; caption: string } {
  const f = o.frame;
  const b = o.bins;
  const top = b ? Math.max(1, ...b.counts) : 1;
  const order = o.order ?? Array.from({ length: o.values.length }, (_, i) => i);
  let blocks: BlockItem[] = [];
  if (o.layout === 'cloud' || !b) blocks = cloudBlocks(o.values, o.jitter ?? new Float64Array(o.values.length).fill(0.5), f, o.domain, o.look);
  else if (o.layout === 'columns') blocks = columnBlocks(o.values, b, f, o.domain, order, top, o.look);
  else blocks = barBlocks(b, f, o.domain, top, o.look.color ?? 'blue', 'b');
  const lines: LineSeries[] = b ? edgeLines(b, f, o.domain) : [];
  const arrows: LineSeries[] = b && o.peaks ? humpArrows(b, o.peaks, f, o.domain, top, 'g', o.countLabels ? 0.55 : 0) : [];
  const labels: LabelItem[] = [...o.labels];
  if (b && o.countLabels && o.layout !== 'cloud') labels.push(...countLabels(b, f, o.domain, top));
  if (o.unitLabel) labels.push({ key: 'jednostka', pos: [f.x1, f.y0 - 2.2, 0.3], text: o.unitLabel, style: 'muted', anchor: 'right' });
  const d2: BlockItem[] = [];
  const d2lines: LineSeries[] = [];
  if (o.day2) {
    const t2 = Math.max(1, ...o.day2.bins.counts);
    d2.push(...barBlocks(o.day2.bins, DAY2, o.domain, t2, 'blueSoft', 'd'));
    d2lines.push({ key: 'podstawa', points: [[DAY2.x0, DAY2.y0, 0], [DAY2.x1, DAY2.y0, 0]], color: 'ink', width: 1.5 });
    d2lines.push(...humpArrows(o.day2.bins, o.day2.peaks, DAY2, o.domain, t2, 'h'));
    labels.push({ key: 'dzien2', pos: [DAY2.x0, DAY2.y0 + DAY2.h + 1.5, 0.3], text: o.day2.title, style: 'title', anchor: 'left', tags: ['dzien2'] });
  }
  const ya = o.yAxis;
  return {
    camera: o.camera,
    actors: [
      xAxis(f, o.domain),
      { kind: 'lines', id: 'krawedzie', series: lines },
      ya ? yAxis(f, top * (ya.scale ?? 1), ya.title, ya.fmt) : yAxis(f, 0, '', undefined, 'os-y', 0),
      { kind: 'blocks', id: 'sesje', shape: 'box', items: blocks },
      { kind: 'lines', id: 'garby', series: arrows },
      { kind: 'blocks', id: 'dzien2', shape: 'box', items: d2 },
      { kind: 'lines', id: 'dzien2-linie', series: d2lines },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: o.caption,
  };
}
// ───────────────────────────── wzory ─────────────────────────────

export function binCountFormula(b: Bins): LiveFormula {
  return {
    result: { label: 'liczba koszyków', value: b.count, text: fmtInt(b.count), tag: 'krawedzie' },
    expr: ['(', { label: 'koniec', value: b.end, text: fmtNum(b.end) }, '−', { label: 'początek', value: b.origin, text: fmtNum(b.origin) }, ')', '/', { label: 'szerokość', value: b.width, text: fmtNum(b.width) }],
    note: `Koniec ${ms(b.end)} to pierwsza krawędź nad najdłuższym czasem.`,
  };
}

/** Wzory numeru koszyka wyróżnionej sesji: ułamek → numer → lewa krawędź. */
export function binNumberFormulas(v: number, b: Bins, tag = 'wskazana'): LiveFormula[] {
  const shown = round2(v);
  const q = (shown - b.origin) / b.width;
  const full = Math.floor(q);
  const valTerm = { label: 'czas klatki sesji', value: shown, text: fmtNum(shown), tag };
  const origin = { label: 'początek', value: b.origin, text: fmtNum(b.origin) };
  const width = { label: 'szerokość', value: b.width, text: fmtNum(b.width) };
  return [
    {
      result: { label: 'szerokości koszyka od początku do sesji', value: q, text: fmtNum(q, 4), tag },
      expr: ['(', valTerm, '−', origin, ')', '/', width],
    },
    {
      result: { label: 'pełne koszyki przed sesją', value: full, text: fmtInt(full), tag },
      expr: ['część całkowita z', { label: 'szerokości od początku', value: q, text: fmtNum(q, 4), tag }],
      note: 'Część całkowita: odcinamy wszystko po przecinku (zaokrąglenie w dół).',
    },
    {
      result: { label: 'numer koszyka', value: full + 1, text: fmtInt(full + 1), tag },
      expr: [{ label: 'pełne koszyki przed sesją', value: full, text: fmtInt(full), tag }, '+', '1'],
    },
    {
      result: { label: 'lewa krawędź koszyka', value: b.origin + full * b.width, text: fmtNum(b.origin + full * b.width), tag },
      expr: [origin, '+', { label: 'pełne koszyki przed sesją', value: full, text: fmtInt(full), tag }, '×', width],
      note: `Koszyk ${binRange(b, full)}: lewą krawędź obejmuje, prawej już nie.`,
    },
  ];
}

export function thresholdFormula(b: Bins): LiveFormula {
  const top = tallest(b.counts);
  const part = (PROM_PCT / 100) * top;
  const thr = Math.max(PROM_MIN, part);
  return {
    result: { label: `${fmtInt(PROM_PCT)}% najwyższego słupka`, value: part, text: fmtNum(part, 2), tag: 'garby' },
    expr: [{ label: 'udział', value: PROM_PCT / 100, text: fmtNum(PROM_PCT / 100) }, '×', { label: 'najwyższy słupek', value: top, text: fmtInt(top) }],
    note: `Próg wybitności to większa z liczb ${fmtInt(PROM_MIN)} i ${fmtNum(part, 2)}, czyli ${fmtNum(thr, 2)}: o tyle sesji słupki muszą opaść po obu stronach garbu.`,
  };
}
