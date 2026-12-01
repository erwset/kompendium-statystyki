/**
 * Lekcja 6.2 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna), dwa piętra na tej samej skali osi poziomej:
 *   góra — sesje jednej próby (niebieskie kropki; przy odsetku: pomarańczowe = przycięcie, niebieskie = gładko),
 *          pomarańczowy znacznik średniej z próby i poziomy odcinek `ink` ± jedno odchylenie danych;
 *   dół  — histogram wyników z prób (pomarańczowe słupki), przerywana `ink` = prawda, odcinek ± błąd standardowy
 *          z symulacji (`ink`) i — od kroku 4 — odcinek szacunku z jednej próby (pomarańczowy);
 *          w kroku 5 obok histogramu stos 20 kresek: szacunek błędu z każdej z 20 prób.
 * Tryb „pary” (krok 2): u góry histogram pojedynczych sesji, na dole histogram sum dwóch sesji, oba
 * jako odległość od środka, z odcinkami ± odchylenie.
 * Dwa układy: L_STEPS (Kroki, Piaskownica: 684×631) i L_SMALL (Pułapki 667×450, Zadania 624×470).
 * Id aktorów są stałe we wszystkich trybach (silnik animuje po nich).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks, binCounts, linearScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import { MEAN_BIN, MS_AXIS } from './model';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
/** Dopełniacz i miejscownik: „z 25 sesji”, „przy 100 sesjach”. */
export const sesjiGen = (n: number): string => fmtCountCase(n, 'sesji', 'sesji');
export const sesjach = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
export const probGen = (n: number): string => fmtCountCase(n, 'próby', 'prób');
export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const f3 = (x: number): string => fmtFixed(x, 3);
export const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
/** Odsetek z jednym miejscem tylko wtedy, gdy nie jest całkowity. */
export function pct(x: number): string {
  const p = x * 100;
  return Math.abs(p - Math.round(p)) < 1e-9 ? `${fmtInt(p)}%` : `${fmtFixed(p, 1)}%`;
}
/** Punkty procentowe z jednym miejscem: „9,2 punktu procentowego”. */
export const pp = (x: number, d = 1): string => `${fmtFixed(x * 100, d)} ${fmtFixed(x * 100, d).includes(',') ? 'punktu procentowego' : 'punktów procentowych'}`;

// ───────────────────────────── układy ─────────────────────────────

export interface Layout {
  cam: CameraSpec;
  topAxis: number;
  /** Pas kropek (dół, góra). */
  band: [number, number];
  /** Odcinek ± odchylenie danych i podpis średniej z próby. */
  topSeg: number;
  topLabel: number;
  botAxis: number;
  barMax: number;
  /** Wiersze odcinków: szacunek z jednej próby, symulacja; podpis prawdy. */
  estRow: number;
  simRow: number;
  truthRow: number;
  dot: number;
  /** Szerokość znaku podpisu w jednostkach sceny (ok. 7,2 px przy najwęższym obszarze tego układu). */
  char: number;
}

const cam = (vh: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: vh, viewWidth: 23.4 });

export const L_STEPS: Layout = { cam: cam(21.6), topAxis: 2.6, band: [3.0, 6.6], topSeg: 7.15, topLabel: 7.95, botAxis: -8.2, barMax: 4.6, estRow: -2.85, simRow: -2.1, truthRow: -1.2, dot: 0.3, char: 0.25 };
export const L_SMALL: Layout = { cam: cam(17.6), topAxis: 2.5, band: [2.85, 5.0], topSeg: 5.45, topLabel: 6.2, botAxis: -6.2, barMax: 2.7, estRow: -3.08, simRow: -2.3, truthRow: -1.45, dot: 0.26, char: 0.272 };

const X: [number, number] = [-9.5, 9.5];
/** Odsetek: oś 0…100% z marginesem, ta sama u góry i na dole. */
export const PROP_AXIS: [number, number] = [-0.1, 1.1];
/** Tytuł górnej osi przy odsetku. */
export const PROP_TOP_TITLE = `przycięcie przy wejściu (${fmtPct(0)} = gładko, ${fmtPct(1)} = przycięcie)`;
export type Mode = 'mean' | 'prop';
export const domainOf = (m: Mode): [number, number] => (m === 'mean' ? MS_AXIS : PROP_AXIS);
export const xOf = (m: Mode): ((v: number) => number) => linearScale(domainOf(m), X);

function ticksOf(m: Mode): AxisTick[] {
  if (m === 'mean') return axisTicks(MS_AXIS, 11, fmtInt);
  const x = linearScale(PROP_AXIS, [0, 1]);
  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => ({ t: x(v), label: fmtPct(v) }));
}

// ───────────────────────────── kawałki ─────────────────────────────

/** Szacunkowa szerokość znaku podpisu w jednostkach sceny i granica kadru (najwęższy obszar: Zadania). */
const EDGE = 11.6;

/** Podpis obok odcinka [a, b]: z prawej, a gdy się nie mieści — z lewej. */
function besideLabel(L: Layout, a: number, b: number, text: string): { x: number; anchor: 'left' | 'right' } {
  const w = text.length * L.char;
  if (b + 0.25 + w <= EDGE) return { x: b + 0.25, anchor: 'left' };
  if (a - 0.25 - w >= -EDGE) return { x: a - 0.25, anchor: 'right' };
  return { x: EDGE - 0.05, anchor: 'right' };
}

/** Poziomy odcinek ± połowa z kreskami na końcach. */
function segment(key: string, x0: number, x1: number, y: number, color: Color, tags: string[], dashed = false, width = 3): LineSeries[] {
  const h = 0.18;
  return [
    { key, points: [[x0, y, 0.2], [x1, y, 0.2]], color, width, dashed, tags },
    { key: `${key}-l`, points: [[x0, y - h, 0.2], [x0, y + h, 0.2]], color, width: 2, tags },
    { key: `${key}-p`, points: [[x1, y - h, 0.2], [x1, y + h, 0.2]], color, width: 2, tags },
  ];
}

/** Kropki sesji ułożone w kolumny (koszyk `bin` na osi), od dołu pasa w górę; przy wielu sesjach mniejsze. */
export function dotItems(L: Layout, m: Mode, xs: ArrayLike<number>, color: (i: number) => Color, info: (i: number) => string, tags: (i: number) => string[]): BlockItem[] {
  const x = xOf(m);
  const [lo, hi] = domainOf(m);
  const bin = m === 'mean' ? 0.5 : 0.04;
  const counts = new Map<number, number>();
  for (let i = 0; i < xs.length; i++) {
    const c = Math.round(Math.min(hi, Math.max(lo, xs[i])) / bin);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const perRow = m === 'mean' ? 1 : 5;
  let tallest = 1;
  for (const c of counts.values()) tallest = Math.max(tallest, Math.ceil(c / perRow));
  const pitch = Math.min(L.dot * 1.15, (L.band[1] - L.band[0]) / tallest);
  const size = pitch * 0.85;
  const used = new Map<number, number>();
  const out: BlockItem[] = [];
  for (let i = 0; i < xs.length; i++) {
    const c = Math.round(Math.min(hi, Math.max(lo, xs[i])) / bin);
    const k = used.get(c) ?? 0;
    used.set(c, k + 1);
    const col = k % perRow;
    const row = Math.floor(k / perRow);
    const cx = m === 'mean' ? x(c * bin) : x(c * bin) + (col - (perRow - 1) / 2) * pitch;
    out.push({ key: `d${i}`, pos: [cx, L.band[0] + pitch / 2 + row * pitch, 0.1], size, color: color(i), tags: tags(i), info: info(i) });
  }
  return out;
}

export interface HistSpec {
  values: ArrayLike<number>;
  /** Ile pierwszych wartości (histogram narastający). */
  count?: number;
  color: Color;
  /** Liczba wyników odpowiadająca pełnej wysokości słupka. */
  scaleMax: number;
  tag: string;
  opacity?: number;
}

/** Koszyki: średnie co MEAN_BIN ms; odsetki co 0,02 (środki koszyków na wielokrotnościach 0,02). */
export function binsOf(m: Mode): { min: number; max: number; bins: number; width: number } {
  if (m === 'mean') return { min: MS_AXIS[0], max: MS_AXIS[1], bins: Math.round((MS_AXIS[1] - MS_AXIS[0]) / MEAN_BIN), width: MEAN_BIN };
  return { min: -0.01, max: 1.01, bins: 51, width: 0.02 };
}

export const histCounts = (values: ArrayLike<number>, m: Mode, count?: number): number[] => binCounts(values, { ...binsOf(m), count });

export function maxBin(m: Mode, values: ArrayLike<number>): number {
  return Math.max(1, ...histCounts(values, m));
}

export function barItems(L: Layout, m: Mode, h: HistSpec, keyPrefix = 'b'): BlockItem[] {
  const b = binsOf(m);
  const x = xOf(m);
  const w = Math.abs(x(b.min + b.width) - x(b.min)) * 0.9;
  const out: BlockItem[] = [];
  histCounts(h.values, m, h.count).forEach((k, i) => {
    if (k === 0) return;
    const hgt = (k / h.scaleMax) * L.barMax;
    out.push({ key: `${keyPrefix}${i}`, pos: [x(b.min + (i + 0.5) * b.width), L.botAxis + hgt / 2, 0], size: [w, hgt, 0.05], color: h.color, opacity: h.opacity ?? 1, tags: [h.tag], info: `${prob(k)}` });
  });
  return out;
}

// ───────────────────────────── obraz główny ─────────────────────────────

export interface Seg {
  center: number;
  half: number;
  text: string;
  opacity?: number;
}

export interface Look {
  mode: Mode;
  /** Sesje próby u góry (wartości na osi) i ich kolor. */
  dots: { xs: ArrayLike<number>; color: (i: number) => Color; info: (i: number) => string } | null;
  /** Znacznik średniej z próby i odcinek ± odchylenie danych. */
  sample: { mean: number; meanText: string; sd: number; sdText: string } | null;
  hist: HistSpec | null;
  /** Druga seria słupków (np. porównanie dwóch liczebności), jaśniejsza. */
  hist2?: HistSpec | null;
  truth: { value: number; text: string } | null;
  sim: Seg | null;
  est: Seg | null;
  /** Krok 5: połowy długości 20 kresek i podpis stosu. */
  dashes?: { halves: number[]; center: number; text: string; opacity?: number } | null;
  topTitle: string;
  botTitle: string;
  caption: string;
}

export function scene(L: Layout, look: Look): SceneSpec {
  const m = look.mode;
  const x = xOf(m);
  const [lo, hi] = domainOf(m);
  const clamp = (v: number): number => Math.min(hi, Math.max(lo, v));
  const topLines: LineSeries[] = [];
  const topLabels: LabelItem[] = [];
  const botLines: LineSeries[] = [];
  const botLabels: LabelItem[] = [];
  const dots: BlockItem[] = look.dots
    ? dotItems(L, m, look.dots.xs, look.dots.color, look.dots.info, () => ['proba'])
    : [];
  if (look.sample) {
    const s = look.sample;
    const mx = x(clamp(s.mean));
    topLines.push({ key: 'srednia', points: [[mx, L.topAxis, 0.15], [mx, L.topLabel - 0.4, 0.15]], color: 'orange', width: 3, tags: ['srednia-proby'] });
    topLabels.push({ key: 'srednia', pos: [mx, L.topLabel, 0], text: s.meanText, color: 'orange', anchor: 'center', tags: ['srednia-proby'], keepLit: true });
    const a = x(clamp(s.mean - s.sd));
    const b = x(clamp(s.mean + s.sd));
    topLines.push(...segment('rozrzut', a, b, L.topSeg, 'ink', ['rozrzut']));
    const side = besideLabel(L, a, b, s.sdText);
    topLabels.push({ key: 'rozrzut', pos: [side.x, L.topSeg, 0], text: s.sdText, anchor: side.anchor, tags: ['rozrzut'], keepLit: true });
  }
  const bars = look.hist ? barItems(L, m, look.hist) : [];
  const bars2 = look.hist2 ? barItems(L, m, look.hist2, 'c') : [];
  if (look.truth) {
    const tx = x(clamp(look.truth.value));
    botLines.push({ key: 'prawda', points: [[tx, L.botAxis, 0.12], [tx, L.truthRow - 0.35, 0.12]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    const left = tx - 0.15 - look.truth.text.length * L.char >= -EDGE;
    botLabels.push({ key: 'prawda', pos: [left ? tx - 0.15 : tx + 0.15, L.truthRow, 0], text: look.truth.text, anchor: left ? 'right' : 'left', tags: ['prawda'], keepLit: true });
  }
  const seg = (key: string, s: Seg | null, y: number, color: Color, tag: string): void => {
    if (!s) return;
    const a = x(clamp(s.center - s.half));
    const b = x(clamp(s.center + s.half));
    for (const l of segment(key, a, b, y, color, [tag])) botLines.push({ ...l, opacity: s.opacity ?? 1 });
    const side = besideLabel(L, a, b, s.text);
    botLabels.push({ key, pos: [side.x, y, 0], text: s.text, anchor: side.anchor, color, tags: [tag], keepLit: true, opacity: s.opacity ?? 1 });
  };
  seg('sym', look.sim, L.simRow, 'ink', 'blad-symulacja');
  seg('szac', look.est, L.estRow, 'orange', 'blad-proba');
  const dashLines: LineSeries[] = [];
  if (look.dashes) {
    const d = look.dashes;
    const op = d.opacity ?? 1;
    const cx = x(d.center);
    const step = (L.barMax - 1.3) / Math.max(1, d.halves.length);
    d.halves.forEach((h, i) => {
      const y = L.botAxis + 0.3 + i * step;
      dashLines.push({ key: `k${i}`, points: [[x(d.center - h), y, 0.2], [x(d.center + h), y, 0.2]], color: 'orange', width: 3, opacity: op, tags: ['szacunki'] });
    });
    dashLines.push({ key: 'k-os', points: [[cx, L.botAxis, 0.15], [cx, L.botAxis + L.barMax - 1.1, 0.15]], color: 'grid', width: 1, opacity: op });
    botLabels.push({ key: 'kreski', pos: [cx, L.botAxis + L.barMax - 0.7, 0], text: d.text, anchor: 'center', color: 'orange', tags: ['szacunki'], keepLit: true, opacity: op });
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-gora', from: [X[0], L.topAxis, 0], to: [X[1], L.topAxis, 0], ticks: ticksOf(m), title: look.topTitle },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'gora-linie', series: topLines },
    { kind: 'labels', id: 'gora-podpisy', items: topLabels },
    { kind: 'axis', id: 'os-dol', from: [X[0], L.botAxis, 0], to: [X[1], L.botAxis, 0], ticks: ticksOf(m), title: look.botTitle },
    { kind: 'blocks', id: 'slupki2', shape: 'box', items: bars2 },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'kreski', series: dashLines },
    { kind: 'lines', id: 'dol-linie', series: botLines },
    { kind: 'labels', id: 'dol-podpisy', items: botLabels },
  ];
  return { camera: L.cam, actors, caption: look.caption };
}

// ───────────────────────────── tryb „pary” (krok 2) ─────────────────────────────

/** Oś odległości od środka (ms) w kroku 2. */
export const DEV_AXIS: [number, number] = [-20, 20];
const DEV_BIN = 1;

const pairBarCache = new WeakMap<object, Map<string, BlockItem[]>>();
const pairTopCache = new WeakMap<object, number>();

export interface PairLook {
  /** Odległości pojedynczych sesji od średniej populacji. */
  single: ArrayLike<number>;
  /** Odległości sum dwóch sesji od ich środka. */
  sums: ArrayLike<number>;
  sumCount?: number;
  sdSingle: number;
  sdSum: number;
  singleText: string;
  sumText: string;
  /** Gdyby rozrzut rósł dwa razy (podpis i krycie). */
  doubleText: string;
  segOpacity: number;
  caption: string;
}

export function pairScene(L: Layout, p: PairLook): SceneSpec {
  const x = linearScale(DEV_AXIS, X);
  const bins = (DEV_AXIS[1] - DEV_AXIS[0]) / DEV_BIN;
  const hist = (vals: ArrayLike<number>, base: number, max: number, color: Color, tag: string, prefix: string, count?: number): BlockItem[] => {
    const key = `${base}|${count ?? 'all'}`;
    const memo = pairBarCache.get(vals as object)?.get(key);
    if (memo) return memo;
    const c = binCounts(vals, { min: DEV_AXIS[0], max: DEV_AXIS[1], bins, count });
    let top = pairTopCache.get(vals as object);
    if (top === undefined) pairTopCache.set(vals as object, (top = Math.max(1, ...binCounts(vals, { min: DEV_AXIS[0], max: DEV_AXIS[1], bins }))));
    const w = (x(DEV_BIN) - x(0)) * 0.9;
    const out: BlockItem[] = [];
    c.forEach((k, i) => {
      if (k === 0) return;
      const h = (k / top) * max;
      out.push({ key: `${prefix}${i}`, pos: [x(DEV_AXIS[0] + (i + 0.5) * DEV_BIN), base + h / 2, 0], size: [w, h, 0.05], color, tags: [tag], info: `${fmtInt(k)}` });
    });
    if (count === undefined || vals !== p.sums) {
      let m = pairBarCache.get(vals as object);
      if (!m) pairBarCache.set(vals as object, (m = new Map()));
      m.set(key, out);
    }
    return out;
  };
  const topMax = L.band[1] - L.topAxis;
  const single = hist(p.single, L.topAxis, topMax, 'neutral', 'sesje', 's');
  const sums = hist(p.sums, L.botAxis, L.barMax, 'orange', 'sumy', 'p', p.sumCount);
  const topLines: LineSeries[] = segment('rozrzut', x(-p.sdSingle), x(p.sdSingle), L.topSeg, 'ink', ['rozrzut-jednej']);
  const lab = (key: string, half: number, y: number, text: string, tags: string[], color?: Color, opacity = 1): LabelItem => {
    const side = besideLabel(L, x(-half), x(half), text);
    return { key, pos: [side.x, y, 0], text, anchor: side.anchor, tags, keepLit: true, opacity, ...(color ? { color } : {}) };
  };
  const topLabels: LabelItem[] = [lab('rozrzut', p.sdSingle, L.topSeg, p.singleText, ['rozrzut-jednej'])];
  const botLines: LineSeries[] = [
    ...segment('sym', x(-p.sdSum), x(p.sdSum), L.simRow, 'ink', ['rozrzut-sumy']).map((l) => ({ ...l, opacity: p.segOpacity })),
    ...segment('szac', x(-2 * p.sdSingle), x(2 * p.sdSingle), L.estRow, 'neutral', ['podwojony'], true, 2).map((l) => ({ ...l, opacity: p.segOpacity })),
  ];
  const botLabels: LabelItem[] = [lab('sym', p.sdSum, L.simRow, p.sumText, ['rozrzut-sumy'], undefined, p.segOpacity), lab('szac', 2 * p.sdSingle, L.estRow, p.doubleText, ['podwojony'], 'neutral', p.segOpacity)];
  const ticks = axisTicks(DEV_AXIS, 8, (v) => (v > 0 ? `+${fmtInt(v)}` : fmtInt(v)));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-gora', from: [X[0], L.topAxis, 0], to: [X[1], L.topAxis, 0], ticks, title: 'jedna sesja: odległość od średniej (ms)' },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: [] },
    { kind: 'lines', id: 'gora-linie', series: topLines },
    { kind: 'labels', id: 'gora-podpisy', items: topLabels },
    { kind: 'axis', id: 'os-dol', from: [X[0], L.botAxis, 0], to: [X[1], L.botAxis, 0], ticks, title: 'suma dwóch sesji: odległość od średniej (ms)' },
    { kind: 'blocks', id: 'slupki2', shape: 'box', items: single },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: sums },
    { kind: 'lines', id: 'kreski', series: [] },
    { kind: 'lines', id: 'dol-linie', series: botLines },
    { kind: 'labels', id: 'dol-podpisy', items: botLabels },
  ];
  return { camera: L.cam, actors, caption: p.caption };
}
