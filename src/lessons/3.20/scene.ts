/**
 * Lekcja 3.20 — budowa sceny (płaska, kamera ortograficzna) i mieszanie dwóch scen (animacje).
 *
 * Histogramy z pojedynczych klocków: jeden klocek = jedna sesja, klucz klocka stały między przekształceniami,
 * więc zmiana osi „przelatuje” klockami (kolejność zostaje, odstępy się zmieniają). Jeden aktor na grupę.
 * Układ liczony w pikselach obszaru (SCENE_AREA), żeby podpisy zmieściły się w każdej zakładce.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { lerp, lerp3, mixLabels } from '../../engine/anim';
import { SCENE_AREA, visibleHeight } from '../../engine/pixels';
import { axisTicks, logMinorTicks, logScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec } from '../../engine/types';
import { BINS, binOf, posOf, shown, type Prep } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };
export type AreaKey = keyof typeof SCENE_AREA;

/** Ile wierszy tabeli rezerwujemy pod wykresem (0 — brak tabeli, np. piaskownica z odczytami). */
const RESERVE: Record<AreaKey, number> = { kroki: 7, piaskownica: 0, pulapki: 4, zadania: 4 };
const ROW = 19;

export interface Layout {
  ppu: number;
  X: (px: number) => number;
  Y: (px: number) => number;
  plotL: number;
  plotR: number;
  plotW: number;
  histH: number;
  rows: Array<{ top: number; base: number }>;
  axisY: number;
  R: number;
  /** wysokość pasa na podpisy nad histogramem (px) */
  group: number;
}

/** Układ w pikselach: `nRows` histogramów jeden pod drugim, wspólna oś pod ostatnim. */
export function layoutOf(area: AreaKey, nRows: number): Layout {
  const { W, H } = SCENE_AREA[area];
  const vh = visibleHeight(CAM, { W, H });
  const ppu = H / vh;
  const vw = (vh * W) / H;
  const R = nRows >= 3 ? 1 : area === 'kroki' || area === 'piaskownica' ? 2 : 1;
  const panel = RESERVE[area] > 0 ? Math.min(0.45 * H, 48 + (RESERVE[area] + 1) * 27) + 6 : 6;
  const zoneBottom = H - panel;
  const axisBlock = 0.07 * H + 24;
  const group = R * ROW + 6;
  const histH = (zoneBottom - 8 - axisBlock - 4 - nRows * group) / nRows;
  const rows: Layout['rows'] = [];
  for (let i = 0; i < nRows; i++) {
    const top = 8 + i * (group + histH) + group;
    rows.push({ top, base: top + histH });
  }
  return {
    ppu, X: (px) => -vw / 2 + px / ppu, Y: (px) => vh / 2 - px / ppu,
    plotL: 74, plotR: W - 40, plotW: W - 114, histH, rows, axisY: rows[nRows - 1].base + 4, R, group,
  };
}

// ───────────────────────────── osie ─────────────────────────────

/** Zostawia kreski odległe od poprzedniej o co najmniej `gap` (ułamek osi); kreski bez podpisu nie liczą się. */
function thin(ticks: AxisTick[], gap = 0.07): AxisTick[] {
  const out: AxisTick[] = [];
  let last = -1;
  for (const t of ticks) {
    if (t.label === undefined) { out.push(t); continue; }
    if (t.t - last >= gap) { out.push(t); last = t.t; }
  }
  return out;
}

const TICK_VALUES = [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000];

/** Oś logarytmiczna w sekundach: podpisane kreski 1 · 2 · 5 · 10 · 20 …, kreski pośrednie (3) bez podpisu. */
export function logSecondTicks(lo: number, hi: number): AxisTick[] {
  const pos = logScale([lo, hi], [0, 1]);
  const major: AxisTick[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
    for (const m of [1, 2, 5]) {
      const v = Number((m * 10 ** e).toPrecision(6));
      if (v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9)) major.push({ t: Math.min(1, Math.max(0, pos(v))), label: fmtNum(v, 2) });
    }
  }
  const minor = logMinorTicks([lo, hi], { multipliers: [3] });
  return thin([...major, ...minor].sort((a, b) => a.t - b.t));
}

export function ticksOf(prep: Prep): AxisTick[] {
  const { mode, lo, hi } = prep;
  if (mode === 'sek') return axisTicks([0, hi], 6, (v) => fmtNum(v, 2));
  if (mode === 'log') return logSecondTicks(lo, hi);
  if (mode === 'rangi') return axisTicks([prep.yLo, prep.yHi], 5, fmtInt);
  if (mode === 'pierw') {
    return thin(niceTicks(0, prep.yHi, 6).map((v) => ({ t: posOf(prep, v), label: fmtNum(v * v, 2) })), 0.06);
  }
  const all = TICK_VALUES.map((v) => ({ v, t: posOf(prep, Math.log1p(v)) })).filter((x) => x.t <= 1 + 1e-9);
  return thin(all.map((x) => ({ t: Math.min(1, x.t), label: fmtInt(x.v) })), 0.09);
}

export function axisTitle(prep: Prep, subject: string): string {
  if (prep.mode === 'sek') return `czas ${subject} [s]`;
  if (prep.mode === 'log') return `czas ${subject} [s], położenie = logarytm czasu`;
  if (prep.mode === 'pierw') return `czas ${subject} [s], położenie = pierwiastek z czasu`;
  if (prep.mode === 'rangi') return `miejsce w szeregu wszystkich ${subject === 'przestoju' ? 'przestojów' : 'ładowań'}`;
  return `czas ${subject} [${prep.unit}], położenie = log(1 + czas)`;
}

// ───────────────────────────── klocki ─────────────────────────────

interface Binned {
  bin: Int32Array;
  level: Int32Array;
  max: number;
  /** największy stos wśród koszy od drugiego w górę (bez kosza zerowego) */
  maxRest: number;
}
/** Kosz i piętro każdej wartości (piętra rosną w kolejności wejścia, więc klocek ma swoje miejsce w stosie). */
function binning(vals: Float64Array, prep: Prep): Binned {
  const count = new Int32Array(BINS);
  const bin = new Int32Array(vals.length);
  const level = new Int32Array(vals.length);
  for (let i = 0; i < vals.length; i++) {
    const b = binOf(posOf(prep, vals[i]));
    bin[i] = b;
    level[i] = count[b]++;
  }
  let max = 0;
  let maxRest = 0;
  count.forEach((c, b) => {
    if (c > max) max = c;
    if (b > 0 && c > maxRest) maxRest = c;
  });
  return { bin, level, max, maxRest };
}

function stackItems(prefix: string, tag: string, color: Color, bn: Binned, L: Layout, row: number, hUnit: number): BlockItem[] {
  const base = L.rows[row].base;
  const cap = Math.max(1, Math.floor(L.histH / hUnit));
  const w = (L.plotW / BINS / L.ppu) * 0.9;
  const h = (hUnit / L.ppu) * 0.92;
  const out: BlockItem[] = [];
  for (let i = 0; i < bn.bin.length; i++) {
    out.push({
      key: `${prefix}${i}`,
      pos: [L.X(L.plotL + ((bn.bin[i] + 0.5) / BINS) * L.plotW), L.Y(base - (Math.min(bn.level[i], cap - 1) + 0.5) * hUnit), 0],
      size: [w, h, 0.2],
      color,
      tags: [tag],
    });
  }
  return out;
}

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
interface Box { x0: number; x1: number; y0: number; y1: number }

export interface Marker {
  key: 'srednia' | 'mediana' | 'p95';
  y: number;
}

export interface TableSpec {
  id: string;
  title: string;
  columns: string[];
  rows: Array<{ header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> }>;
}

export function tableOverlay(t: TableSpec): OverlaySpec {
  return { kind: 'table', id: t.id, title: t.title, columns: t.columns, rows: t.rows, placement: 'bottom' };
}

export interface LoadsOpts {
  area: AreaKey;
  prep: Prep;
  /** znaczniki średniej, mediany i p95 w skali przekształcenia (true — wszystkie, tablica — wybrane) */
  markers?: boolean | Array<Marker['key']>;
  table?: TableSpec;
  caption?: string;
  subject?: string;
  titles?: [string, string];
  /** pierwszy przedział (zera) jest tak wysoki, że zasłania resztę: skala wg pozostałych, słupek zero ucięty; podpisy pod uciętymi słupkami */
  clipFirst?: [string, string];
}

const MARK_NAME = { srednia: 'średnia', mediana: 'mediana', p95: 'p95' } as const;

/** Dwa histogramy (przed — niebieski, po — pomarańczowy) na wspólnej osi przekształcenia. */
export function loadsScene(o: LoadsOpts): SceneSpec {
  const { prep } = o;
  const L = layoutOf(o.area, 2);
  const sB = shown(prep.tB);
  const sA = shown(prep.tA);
  const bB = binning(sB, prep);
  const bA = binning(sA, prep);
  const peak = o.clipFirst ? Math.max(bB.maxRest, bA.maxRest, 1) * 1.15 : Math.max(bB.max, bA.max, 1);
  const hUnit = Math.min(12, L.histH / peak);
  const titles = o.titles ?? ['przed', 'po'];
  const colors: Color[] = ['blue', 'orange'];
  const stats = [prep.stB, prep.stA];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `os-${prep.mode}`, from: [L.X(L.plotL), L.Y(L.axisY), 0], to: [L.X(L.plotR), L.Y(L.axisY), 0], ticks: ticksOf(prep), title: axisTitle(prep, o.subject ?? 'ładowania') },
    { kind: 'lines', id: 'podstawy', series: L.rows.map((r, i) => ({ key: `p${i}`, points: [[L.X(L.plotL), L.Y(r.base), 0], [L.X(L.plotR), L.Y(r.base), 0]] as LineSeries['points'], color: 'grid' as Color, width: 1 })) },
    { kind: 'blocks', id: 'ziarna-przed', shape: 'box', items: stackItems('b', 'przed', colors[0], bB, L, 0, hUnit) },
    { kind: 'blocks', id: 'ziarna-po', shape: 'box', items: stackItems('a', 'po', colors[1], bA, L, 1, hUnit) },
  ];
  const labels: LabelItem[] = [0, 1].map((g) => ({
    key: `g${g}`, pos: [L.X(L.plotR), L.Y(L.rows[g].top - (L.R - 1) * ROW - 10), 0] as LabelItem['pos'], text: titles[g], style: 'title' as const, color: colors[g], anchor: 'right' as const, keepLit: true,
  }));
  if (o.clipFirst) {
    [0, 1].forEach((g) => labels.push({ key: `z${g}`, pos: [L.X(L.plotL + 6), L.Y(L.rows[g].top + 8), 0.5], text: `bez przestoju: ${o.clipFirst![g]} (słupek ucięty)`, style: 'muted', color: 'ink', anchor: 'left' }));
  }
  if (o.markers) {
    const series: LineSeries[] = [];
    const W = SCENE_AREA[o.area].W;
    [0, 1].forEach((g) => {
      const all: Marker[] = [{ key: 'srednia', y: stats[g].mean }, { key: 'mediana', y: stats[g].median }, { key: 'p95', y: stats[g].p95 }];
      const m = Array.isArray(o.markers) ? all.filter((x) => (o.markers as Array<Marker['key']>).includes(x.key)) : all;
      // podpisy kresek układamy tak, żeby nie nachodziły na siebie ani na tytuł grupy (przeszukanie wszystkich układów)
      const tw = titles[g].length * 8 + 10;
      const ty = L.rows[g].top - (L.R - 1) * ROW - 10;
      const title: Box = { x0: L.plotR - 4 - tw, x1: L.plotR - 4, y0: ty - 10, y1: ty + 10 };
      type Slot = { row: number; anchor: 'left' | 'right' };
      const info = m.map((mk) => {
        const t = clamp01(posOf(prep, mk.y));
        const x = L.plotL + t * L.plotW;
        const prefRow = mk.key === 'srednia' ? Math.min(1, L.R - 1) : 0;
        const w = MARK_NAME[mk.key].length * 7 + 10;
        const first = mk.key === 'mediana' ? (t < 0.12 ? 'left' : 'right') : t > 0.8 ? 'right' : 'left';
        const slots: Slot[] = [];
        for (const row of [prefRow, ...Array.from({ length: L.R }, (_, r) => r).filter((r) => r !== prefRow)]) {
          for (const anchor of [first, first === 'left' ? 'right' : 'left'] as const) slots.push({ row, anchor });
        }
        const boxOf = (sl: Slot): Box => {
          const yc = L.rows[g].top - sl.row * ROW - 2 - 9;
          const x0 = sl.anchor === 'left' ? x + 4 : x - 4 - w;
          return { x0, x1: x0 + w, y0: yc - 10, y1: yc + 10 };
        };
        return { mk, x, slots, boxOf };
      });
      const clash = (u: Box, b: Box): boolean => Math.min(u.x1, b.x1) - Math.max(u.x0, b.x0) > 1 && Math.min(u.y1, b.y1) - Math.max(u.y0, b.y0) > 1;
      const place = (i: number, taken: Box[]): Slot[] | null => {
        if (i === info.length) return [];
        for (const sl of info[i].slots) {
          const b = info[i].boxOf(sl);
          if (b.x0 < 0 || b.x1 > W || taken.some((u) => clash(u, b))) continue;
          const rest = place(i + 1, [...taken, b]);
          if (rest) return [sl, ...rest];
        }
        return null;
      };
      const chosen = place(0, [title]) ?? info.map((x) => x.slots[0]);
      info.forEach(({ mk, x }, i) => {
        const slot = chosen[i];
        const top = L.rows[g].top - slot.row * ROW - 2;
        const color: Color = mk.key === 'srednia' ? 'accent' : 'ink';
        series.push({ key: `${g}-${mk.key}`, points: [[L.X(x), L.Y(L.rows[g].base), 0.5], [L.X(x), L.Y(top), 0.5]], color, width: 2, dashed: mk.key === 'p95', tags: [mk.key] });
        labels.push({ key: `m${g}-${mk.key}`, pos: [L.X(x), L.Y(top - 9), 0.5], text: MARK_NAME[mk.key], style: 'normal', color, anchor: slot.anchor, tags: [mk.key] });
      });
    });
    actors.push({ kind: 'lines', id: 'znaczniki', series });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, overlays: o.table ? [tableOverlay(o.table)] : undefined, caption: o.caption };
}

// ───────────────────────────── zliczenia (krok 4, zadanie 3) ─────────────────────────────

export interface CountsOpts {
  area: AreaKey;
  /** zliczenia na sesję w każdym wierszu */
  counts: Float64Array[];
  /** 'raw' — oś w liczbach przycięć, 'sqrt' — położenie = pierwiastek z liczby */
  mode: 'raw' | 'sqrt';
  means: readonly number[];
  caption?: string;
  /** górny koniec osi zliczeń (domyślnie 100) */
  max?: number;
  /** podpisy odchylenia przy wąsach */
  whiskers?: boolean;
}

/** Dziedzina osi zliczeń: domyślnie do 100 przycięć na sesję (średnia 64 + ponad 4 odchylenia); w pierwiastku do 10. */
const COUNT_MAX = 100;

export function countsScene(o: CountsOpts): SceneSpec {
  const n = o.counts.length;
  const CM = o.max ?? COUNT_MAX;
  const cp = (mode: 'raw' | 'sqrt', v: number): number => (mode === 'raw' ? v / CM : Math.sqrt(v) / Math.sqrt(CM));
  const L = layoutOf(o.area, n);
  const prepLike = { yLo: 0, yHi: 1 };
  const trans = (xs: Float64Array): Float64Array => (o.mode === 'raw' ? xs : Float64Array.from(xs, Math.sqrt));
  const pos = (xs: Float64Array): Float64Array => Float64Array.from(xs, (v) => cp(o.mode, v));
  const bins = o.counts.map((c) => binning(pos(shown(c)), prepLike as Prep));
  const actors: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  const whisk: LineSeries[] = [];
  const ticks: AxisTick[] = o.mode === 'raw'
    ? (CM === COUNT_MAX ? [0, 20, 40, 60, 80, 100] : niceTicks(0, CM, 5)).map((v) => ({ t: v / CM, label: fmtInt(v) }))
    : [0, 4, 16, 36, 64, 100].map((v) => ({ t: cp('sqrt', v), label: fmtInt(v) }));
  actors.push({ kind: 'axis', id: `os-zliczenia-${o.mode}`, from: [L.X(L.plotL), L.Y(L.axisY), 0], to: [L.X(L.plotR), L.Y(L.axisY), 0], ticks,
    title: o.mode === 'raw' ? 'przycięcia na sesję [liczba]' : 'przycięcia na sesję [liczba], położenie = pierwiastek z liczby' });
  actors.push({ kind: 'lines', id: 'podstawy-zliczen', series: L.rows.map((r, i) => ({ key: `p${i}`, points: [[L.X(L.plotL), L.Y(r.base), 0], [L.X(L.plotR), L.Y(r.base), 0]] as LineSeries['points'], color: 'grid' as Color, width: 1 })) });
  o.counts.forEach((c, i) => {
    const hUnit = Math.min(12, L.histH / Math.max(bins[i].max, 1));
    actors.push({ kind: 'blocks', id: `ziarna-zl${i}`, shape: 'box', items: stackItems(`c${i}-`, `zl${i}`, 'blue', bins[i], L, i, hUnit) });
    const t = trans(c);
    let m = 0;
    for (const v of t) m += v;
    m /= t.length;
    let s2 = 0;
    for (const v of t) s2 += (v - m) * (v - m);
    const sdv = Math.sqrt(s2 / t.length);
    const row = L.rows[i];
    const y = L.Y(row.top - 6);
    const pxOf = (v: number): number => L.plotL + clamp01(cp(o.mode, o.mode === 'raw' ? v : v * v)) * L.plotW;
    const pxL = pxOf(m - sdv);
    const pxR = pxOf(m + sdv);
    const xl = L.X(pxL);
    const xr = L.X(pxR);
    const cap = 4 / L.ppu;
    whisk.push({ key: `w${i}`, points: [[xl, y, 0.5], [xr, y, 0.5]], color: 'accent', width: 3, tags: ['odchylenie'] });
    whisk.push({ key: `wl${i}`, points: [[xl, y - cap, 0.5], [xl, y + cap, 0.5]], color: 'accent', width: 3, tags: ['odchylenie'] });
    whisk.push({ key: `wr${i}`, points: [[xr, y - cap, 0.5], [xr, y + cap, 0.5]], color: 'accent', width: 3, tags: ['odchylenie'] });
    const midFrac = clamp01(cp(o.mode, o.mode === 'raw' ? m : m * m));
    const rightSide = midFrac < 0.45;
    const sText = `± ${fmtFixed(sdv, o.mode === 'raw' ? 1 : 2)}`;
    const tText = `strefa ze średnią ${fmtInt(o.means[i])}`;
    // tytuł wiersza po tej samej stronie w obu trybach (inaczej w animacji skacze): przy dużej średniej wąs jest po prawej, więc tytuł na lewo
    const titleLeft = o.means[i] / CM > 0.5;
    labels.push({ key: `t${i}`, pos: [L.X(titleLeft ? L.plotL : L.plotR), L.Y(row.top - 10), 0], text: tText, style: 'title', color: 'blue', anchor: titleLeft ? 'left' : 'right', keepLit: true });
    if (o.whiskers !== false) {
      labels.push({ key: `s${i}`, pos: [rightSide ? xr + 6 / L.ppu : xl - 6 / L.ppu, y, 0.5], text: sText, style: 'value', color: 'accent', anchor: rightSide ? 'left' : 'right', tags: ['odchylenie'] });
    }
  });
  actors.push({ kind: 'lines', id: 'wasy', series: whisk });
  actors.push({ kind: 'labels', id: 'podpisy-zliczen', items: labels });
  return { camera: CAM, actors, caption: o.caption };
}

// ───────────────────────────── mieszanie scen ─────────────────────────────

const keyOf = (a: ActorSpec): string => `${a.kind}:${a.id}`;

function fade(a: ActorSpec, k: number): ActorSpec {
  if (a.kind === 'blocks') return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
  if (a.kind === 'labels') return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
  if (a.kind === 'lines') return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
  if (a.kind === 'axis') return { ...a, opacity: (a.opacity ?? 1) * k };
  return a;
}

/** Czy dwa zestawy klocków mają te same klucze w tym samym porządku (liczone raz na parę — klatka animacji jest wtedy tania). */
const alignedPairs = new WeakMap<BlockItem[], WeakMap<BlockItem[], boolean>>();
function isAligned(a: BlockItem[], b: BlockItem[]): boolean {
  let m = alignedPairs.get(a);
  if (!m) alignedPairs.set(a, (m = new WeakMap()));
  let v = m.get(b);
  if (v === undefined) {
    v = a.length === b.length && a.every((it, i) => it.key === b[i].key && Array.isArray(it.size) && Array.isArray(b[i].size));
    m.set(b, v);
  }
  return v;
}
/** Parowanie klocków dwóch zestawów po kluczach, liczone raz na parę (klatka animacji tylko interpoluje). */
interface MixPlan { both: Array<[number, number]>; onlyA: number[]; onlyB: number[] }
const mixPlans = new WeakMap<BlockItem[], WeakMap<BlockItem[], MixPlan>>();
function planOf(a: BlockItem[], b: BlockItem[]): MixPlan {
  let m = mixPlans.get(a);
  if (!m) mixPlans.set(a, (m = new WeakMap()));
  let plan = m.get(b);
  if (!plan) {
    const idx = new Map<string | number, number>();
    b.forEach((it, j) => idx.set(it.key, j));
    const used = new Uint8Array(b.length);
    plan = { both: [], onlyA: [], onlyB: [] };
    a.forEach((it, i) => {
      const j = idx.get(it.key);
      if (j === undefined) plan!.onlyA.push(i);
      else {
        used[j] = 1;
        plan!.both.push([i, j]);
      }
    });
    for (let j = 0; j < b.length; j++) if (!used[j]) plan.onlyB.push(j);
    m.set(b, plan);
  }
  return plan;
}
const size3 = (s: BlockItem['size']): BlockItem['pos'] => (Array.isArray(s) ? (s as BlockItem['pos']) : [s as number, s as number, s as number]);
/** Jak mixBlocks z silnika (ta sama kolejność i wynik), ale parowanie kluczy liczone raz na parę zestawów. */
function mixBlocksPlanned(a: BlockItem[], b: BlockItem[], p: number): BlockItem[] {
  const plan = planOf(a, b);
  const out: BlockItem[] = [];
  let k = 0;
  // kolejność jak w mixBlocks: elementy „skąd” po kolei (wspólne albo gasnące), potem nowe z „dokąd”
  const fromOut = new Array<BlockItem | undefined>(a.length);
  for (const [i, j] of plan.both) {
    const x = a[i];
    const y = b[j];
    fromOut[i] = { ...y, pos: lerp3(x.pos, y.pos, p), size: lerp3(size3(x.size), size3(y.size), p), opacity: lerp(x.opacity ?? 1, y.opacity ?? 1, p) };
  }
  for (const i of plan.onlyA) fromOut[i] = { ...a[i], opacity: (a[i].opacity ?? 1) * (1 - p) };
  for (; k < a.length; k++) out.push(fromOut[k]!);
  for (const j of plan.onlyB) out.push({ ...b[j], opacity: (b[j].opacity ?? 1) * p });
  return out;
}
/** To samo co mixBlocks z silnika, ale bez budowania słownika kluczy, gdy zestawy się pokrywają. */
function mixBlocksFast(a: BlockItem[], b: BlockItem[], p: number): BlockItem[] {
  if (p <= 0) return a;
  if (p >= 1) return b;
  if (!isAligned(a, b)) return mixBlocksPlanned(a, b, p);
  const out: BlockItem[] = new Array(b.length);
  for (let i = 0; i < b.length; i++) {
    const x = a[i];
    const y = b[i];
    out[i] = { ...y, pos: lerp3(x.pos, y.pos, p), size: lerp3(x.size as BlockItem['pos'], y.size as BlockItem['pos'], p), opacity: lerp(x.opacity ?? 1, y.opacity ?? 1, p) };
  }
  return out;
}

function mixActor(a: ActorSpec, b: ActorSpec, p: number): ActorSpec {
  if (a.kind === 'blocks' && b.kind === 'blocks') return { ...b, items: mixBlocksFast(a.items, b.items, p) };
  if (a.kind === 'labels' && b.kind === 'labels') return { ...b, items: mixLabels(a.items, b.items, p) };
  if (a.kind === 'lines' && b.kind === 'lines') {
    const target = new Map(b.series.map((s) => [s.key, s]));
    const seen = new Set<string | number>();
    const series: LineSeries[] = [];
    for (const s of a.series) {
      const t = target.get(s.key);
      if (t && t.points.length === s.points.length) {
        seen.add(s.key);
        series.push({ ...t, points: t.points.map((pt, i) => lerp3(s.points[i], pt, p)) });
      } else series.push({ ...s, opacity: (s.opacity ?? 1) * (1 - p) });
    }
    for (const s of b.series) if (!seen.has(s.key)) series.push({ ...s, opacity: (s.opacity ?? 1) * p });
    return { ...b, series };
  }
  return p < 0.5 ? a : b;
}

/**
 * Mieszanka dwóch scen w chwili p ∈ (0, 1): aktorzy o tym samym id jadą po prostej (klocki, podpisy, linie),
 * aktorzy tylko w jednej scenie gasną albo się pojawiają. Tabele i opisy pod sceną przy p > 0 znikają.
 */
export function mixScenes(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const inB = new Map(b.actors.map((x) => [keyOf(x), x]));
  const seen = new Set<string>();
  const actors: ActorSpec[] = [];
  for (const x of a.actors) {
    const y = inB.get(keyOf(x));
    if (y) {
      seen.add(keyOf(x));
      actors.push(mixActor(x, y, p));
    } else actors.push(fade(x, x.kind === 'axis' ? Math.max(0, 1 - 2 * p) : 1 - p));
  }
  // dwie osie nie świecą naraz (podpisy kresek nachodziłyby na siebie): stara gaśnie w pierwszej połowie, nowa wchodzi w drugiej
  for (const y of b.actors) if (!seen.has(keyOf(y))) actors.push(fade(y, y.kind === 'axis' ? Math.max(0, 2 * p - 1) : p));
  return { camera: b.camera, actors, caption: p < 0.5 ? a.caption : b.caption };
}
