/**
 * Lekcja 2.15 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna wzdłuż osi z: x w prawo, y w górę). Cztery panele, w kroku widać jeden:
 *   (a) siatka 64 × 64 pól-identyfikatorów; sesja = klocek na swoim polu, kolizja — pomarańczowy klocek;
 *   (b) dwie kolumny „zostaje” / „zmienia”: dół pomarańczowy = wygrane, góra niebieska = przegrane;
 *   (c) oś czasu z sesjami jedna za drugą (szerokość = długość), chwile ankiety jako kropki `accent`;
 *   (d) kwadrat 100 × 100 klocków-sesji: pas przycięć pomarańczowy, awarie z lampką, filtr wygasza sesje.
 * Każdy obraz ma ten sam komplet aktorów o stałych id (puste, gdy panel ich nie używa) — przejścia
 * między panelami i klatki animacji nie gubią aktorów.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct, NO_VALUE } from '../../engine/format';
import { axisTicks, logAxisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import {
  CLIP_COLS,
  CRASH_ROWS,
  GRID_SIDE,
  SQ_SIDE,
  TOY,
  TOY_DUR,
  TOY_TOTAL,
  WORLD_SESSIONS,
  catOf,
  clipTotal,
  collisionChance,
  cumulativeEnds,
  freeTotal,
  mineChance,
  sessionAt,
  share,
  type BerkFlags,
  type Cat,
  type Cross,
  type RoundTally,
} from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const rund = (n: number): string => fmtCount(n, 'runda', 'rundy', 'rund');
export const chwil = (n: number): string => fmtCount(n, 'chwila', 'chwile', 'chwil');
export const par = (n: number): string => fmtCount(n, 'para', 'pary', 'par');
export const minut = (x: number, d = 1): string => `${fmtFixed(x, d)} min`;
/** Odsetek albo kreska, gdy grupa jest pusta. */
export const pctOr = (x: number, d = 1): string => (Number.isFinite(x) ? fmtPct(x, d) : NO_VALUE);
/** Ułamek „(k − 1)/k” jako napis. */
export const frac = (a: number, b: number): string => `${fmtInt(a)}/${fmtInt(b)}`;

// ───────────────────────────── kadr, kamera, skład aktorów ─────────────────────────────

export interface Frame {
  w: number;
  h: number;
}

/** Kadry: kroki i piaskownica (684×631), pułapki (667×450), zadania (624×470). */
export const F_STEP: Frame = { w: 22, h: 20.3 };
export const F_TRAP: Frame = { w: 22, h: 14.9 };
export const F_TASK: Frame = { w: 22, h: 16.6 };

export const cameraOf = (f: Frame): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: f.h, viewWidth: f.w });

export interface Parts {
  plane?: { center: Vec3; size: [number, number]; opacity?: number };
  grid?: LineSeries[];
  blocks?: BlockItem[];
  dots?: BlockItem[];
  lines?: LineSeries[];
  axisX?: Omit<AxisSpec, 'kind' | 'id'>;
  axisY?: Omit<AxisSpec, 'kind' | 'id'>;
  labels: LabelItem[];
  overlays?: OverlaySpec[];
  caption: string;
  glowMin?: number;
}

const HIDDEN_AXIS: Omit<AxisSpec, 'kind' | 'id'> = { from: [-1, -40, 0], to: [1, -40, 0], ticks: [], opacity: 0 };

/** Pełny obraz z części; zawsze ten sam zestaw aktorów (stałe id). */
export function compose(f: Frame, p: Parts): SceneSpec {
  const actors: ActorSpec[] = [
    p.plane
      ? { kind: 'plane', id: 'tlo', center: p.plane.center, size: p.plane.size, normal: 'z', color: 'floor', opacity: p.plane.opacity ?? 1 }
      : { kind: 'plane', id: 'tlo', center: [0, 0, -0.5], size: [1, 1], normal: 'z', color: 'floor', opacity: 0 },
    { kind: 'lines', id: 'siatka', series: p.grid ?? [] },
    { kind: 'blocks', id: 'klocki', shape: 'box', items: p.blocks ?? [], glowMinSize: p.glowMin ?? 0.2 },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: p.dots ?? [] },
    { kind: 'lines', id: 'linie', series: p.lines ?? [] },
    { kind: 'axis', id: 'os-x', ...(p.axisX ?? HIDDEN_AXIS) },
    { kind: 'axis', id: 'os-y', ...(p.axisY ?? HIDDEN_AXIS) },
    { kind: 'labels', id: 'podpisy', items: p.labels },
  ];
  return { camera: cameraOf(f), actors, ...(p.overlays && p.overlays.length > 0 ? { overlays: p.overlays } : {}), caption: p.caption };
}

export function lab(key: string, x: number, y: number, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos: [x, y, 0.5], text, style: 'normal', keepLit: true, ...extra };
}

const top = (f: Frame): number => f.h / 2;
const bottom = (f: Frame): number => -f.h / 2;

// ═════════════════════════════ (a) siatka identyfikatorów ═════════════════════════════

export interface GridGeom {
  side: number;
  x0: number;
  y0: number;
  cell: number;
}

export function gridGeom(f: Frame): GridGeom {
  const side = Math.min(15, f.h - 4.8);
  return { side, x0: -side / 2, y0: top(f) - 2.4, cell: side / GRID_SIDE };
}

/** Środek pola wartości v. */
export function cellCenter(g: GridGeom, v: number): [number, number] {
  const col = v % GRID_SIDE;
  const row = Math.floor(v / GRID_SIDE);
  return [g.x0 + (col + 0.5) * g.cell, g.y0 - (row + 0.5) * g.cell];
}

const gridLineCache = new Map<string, LineSeries[]>();

/** Cienka siatka: linia co 8 pól i obwódka. */
function gridLines(g: GridGeom): LineSeries[] {
  const key = `${g.side}|${g.y0}`;
  const hit = gridLineCache.get(key);
  if (hit) return hit;
  const out: LineSeries[] = [];
  const step = 8;
  for (let k = 0; k <= GRID_SIDE; k += step) {
    const x = g.x0 + k * g.cell;
    const y = g.y0 - k * g.cell;
    out.push({ key: `v${k}`, points: [[x, g.y0, 0.05], [x, g.y0 - g.side, 0.05]], color: 'grid', width: 1 });
    out.push({ key: `h${k}`, points: [[g.x0, y, 0.05], [g.x0 + g.side, y, 0.05]], color: 'grid', width: 1 });
  }
  gridLineCache.set(key, out);
  return out;
}

export interface GridOpts {
  ids: ArrayLike<number>;
  /** Kolizje: 1 = sesja trafiła w zajęte pole. */
  hit: ArrayLike<number>;
  /** Ile pierwszych sesji stoi na siatce. */
  shown: number;
  /** Ostatnia sesja w trakcie spadania: postęp 0…1 (animacja). */
  falling?: number;
  title: string;
  counter: string | null;
  legend: string;
  caption: string;
}

export function gridParts(f: Frame, o: GridOpts): Parts {
  const g = gridGeom(f);
  const blocks: BlockItem[] = [];
  for (let i = 0; i < o.shown; i++) {
    const [x, y] = cellCenter(g, o.ids[i]);
    const isHit = o.hit[i] === 1;
    const p = i === o.shown - 1 && o.falling !== undefined ? o.falling : 1;
    blocks.push({
      key: `a${i}`,
      pos: [x, y + (1 - p) * 1.5, isHit ? 0.3 : 0.15],
      size: isHit ? [g.cell * 1.25, g.cell * 1.25, 0.1] : [g.cell * 0.9, g.cell * 0.9, 0.1],
      color: isHit ? 'orange' : 'blue',
      ...(p < 1 ? { opacity: p } : {}),
      tags: isHit ? ['sesje', 'kolizja'] : ['sesje'],
      info: `sesja ${fmtInt(i + 1)}: pole ${fmtInt(o.ids[i] + 1)}${isHit ? ', pole było już zajęte' : ''}`,
    });
  }
  const labels: LabelItem[] = [
    lab('tytul', 0, top(f) - 0.7, o.title, { style: 'title' }),
    lab('legenda', 0, g.y0 - g.side - 0.65, o.legend, { style: 'muted' }),
  ];
  if (o.counter) labels.push(lab('licznik', 0, top(f) - 1.6, o.counter, { style: 'value', tags: ['kolizja'] }));
  return {
    plane: { center: [0, g.y0 - g.side / 2, -0.1], size: [g.side, g.side] },
    grid: gridLines(g),
    blocks,
    labels,
    caption: o.caption,
  };
}

// ═════════════════════════════ wykres szansy kolizji ═════════════════════════════

export interface ChartOpts {
  N: number;
  domain: [number, number];
  log: boolean;
  /** Bieżąca liczba sesji (pionowa kreska). */
  n: number;
  show: 'any' | 'mine' | 'both';
  title: string;
  caption: string;
}

const CURVE_POINTS = 160;
const curveCache = new Map<string, Array<[number, number, number]>>();

/** Punkty krzywych [n, szansa kolizji, szansa trafienia w moją sesję] — liczone raz na (N, dziedzina). */
function curvePoints(N: number, domain: [number, number], log: boolean): Array<[number, number, number]> {
  const key = `${N}|${domain.join('-')}|${log}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const [lo, hi] = domain;
  const ns: number[] = [];
  for (let k = 0; k < CURVE_POINTS; k++) {
    const u = k / (CURVE_POINTS - 1);
    ns.push(Math.round(log ? lo * Math.pow(hi / lo, u) : lo + (hi - lo) * u));
  }
  const out: Array<[number, number, number]> = [];
  if (N <= 65536) {
    // iloczyn narastający: jeden przebieg do największego n
    let p = 1;
    let m = 0;
    for (const n of ns) {
      while (m < n && p > 0) {
        p *= Math.max(0, 1 - m / N);
        m++;
      }
      out.push([n, 1 - p, mineChance(n, N)]);
    }
  } else for (const n of ns) out.push([n, collisionChance(n, N), mineChance(n, N)]);
  if (curveCache.size > 60) curveCache.clear();
  curveCache.set(key, out);
  return out;
}

export function chartParts(f: Frame, o: ChartOpts): Parts {
  const x0 = -8.6;
  const x1 = 9.6;
  const y0 = bottom(f) + 2.3;
  const y1 = top(f) - 2.6;
  const [lo, hi] = o.domain;
  const xOf = (n: number): number => (o.log ? x0 + ((Math.log(n) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * (x1 - x0) : x0 + ((n - lo) / (hi - lo)) * (x1 - x0));
  const yOf = (p: number): number => y0 + p * (y1 - y0);
  const pts = curvePoints(o.N, o.domain, o.log);
  const lines: LineSeries[] = [];
  const any = o.show !== 'mine';
  const mine = o.show !== 'any';
  lines.push({ key: 'any', points: pts.map(([n, p]) => [xOf(n), yOf(p), 0.2]), color: 'orange', width: 3, opacity: any ? 1 : 0.15, tags: ['jakakolwiek'] });
  lines.push({ key: 'mine', points: pts.map(([n, , q]) => [xOf(n), yOf(q), 0.2]), color: 'blue', width: 3, opacity: mine ? 1 : 0.15, tags: ['moja'] });
  lines.push({ key: 'pol', points: [[x0, yOf(0.5), 0.1], [x1, yOf(0.5), 0.1]], color: 'grid', width: 1, dashed: true });
  const n = Math.min(hi, Math.max(lo, o.n));
  const xn = xOf(n);
  lines.push({ key: 'n', points: [[xn, y0, 0.15], [xn, y1, 0.15]], color: 'accent', width: 2 });
  const pa = collisionChance(n, o.N);
  const pm = mineChance(n, o.N);
  const dots: BlockItem[] = [
    { key: 'd-any', pos: [xn, yOf(pa), 0.3], size: 0.32, color: 'orange', opacity: any ? 1 : 0.2, tags: ['jakakolwiek'] },
    { key: 'd-mine', pos: [xn, yOf(pm), 0.3], size: 0.32, color: 'blue', opacity: mine ? 1 : 0.2, tags: ['moja'] },
  ];
  const right = xn > (x0 + x1) / 2;
  const side = right ? -0.35 : 0.35;
  const anchor = right ? 'right' : 'left';
  const labels: LabelItem[] = [lab('tytul', 0, top(f) - 0.7, o.title, { style: 'title' })];
  // podpisy wartości przy kropkach: niższy nie schodzi pod oś, wyższy stoi co najmniej 0,9 nad niższym
  const GAP = 0.9;
  const lowP = Math.min(pa, pm);
  const highP = Math.max(pa, pm);
  const yHigh = Math.min(y1 - 0.3, Math.max(yOf(highP), y0 + 0.6 + GAP));
  const yLow = Math.min(Math.max(yOf(lowP), y0 + 0.6), yHigh - GAP);
  const ya = pa >= pm ? yHigh : yLow;
  const ym = pa >= pm ? yLow : yHigh;
  if (any) labels.push(lab('v-any', xn + side, ya, `jakakolwiek para: ${fmtFixed(pa, 3)}`, { style: 'value', color: 'orange', anchor, tags: ['jakakolwiek'] }));
  if (mine) labels.push(lab('v-mine', xn + side, ym, `ktoś trafia w moją: ${fmtFixed(pm, 3)}`, { style: 'value', color: 'blue', anchor, tags: ['moja'] }));
  const fmtN = (v: number): string => fmtInt(v);
  return {
    lines,
    dots,
    axisX: {
      from: [x0, y0, 0],
      to: [x1, y0, 0],
      ticks: o.log ? logAxisTicks([lo, hi], 5, fmtN) : axisTicks([lo, hi], 5, fmtN),
      title: 'liczba sesji',
    },
    axisY: {
      from: [x0, y0, 0],
      to: [x0, y1, 0],
      ticks: axisTicks([0, 1], 5, (v) => fmtPct(v)),
      title: 'szansa',
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: x1 - x0 },
    },
    labels,
    caption: o.caption,
  };
}

// ═════════════════════════════ (b) kolumny wygranych ═════════════════════════════

export interface BarsOpts {
  t: RoundTally;
  k: number;
  random: boolean;
  region: { top: number; bottom: number };
  /** Ile rund to pełna wysokość kolumny. */
  capacity: number;
  title: string;
  caption: string;
  overlays?: OverlaySpec[];
  /** Kreski rachunku (domyślnie widoczne). */
  theory?: boolean;
}

const BAR_X = { stay: -3.6, sw: 3.6, w: 3 };

export function barsParts(_f: Frame, o: BarsOpts, theory: { stay: number; sw: number }): Parts {
  const base = o.region.bottom + 1.3;
  const hmax = o.region.top - 2.3 - base;
  const unit = hmax / Math.max(1, o.capacity);
  const blocks: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [lab('tytul', 0, o.region.top - 0.6, o.title, { style: 'title' })];
  const groups = [
    { id: 'zostaje', x: BAR_X.stay, n: o.t.stay, win: o.t.stayWin, truth: theory.stay, name: 'zostaje' },
    { id: 'zmienia', x: BAR_X.sw, n: o.t.sw, win: o.t.swWin, truth: theory.sw, name: 'zmienia' },
  ];
  for (const g of groups) {
    const hw = g.win * unit;
    const hl = (g.n - g.win) * unit;
    blocks.push({ key: `${g.id}-w`, pos: [g.x, base + hw / 2, 0.1], size: [BAR_X.w, Math.max(hw, 0.0001), 0.2], color: 'orange', opacity: g.win > 0 ? 1 : 0, tags: [g.id, `${g.id}-wygrana`], info: `${g.name}: ${fmtInt(g.win)} wygranych` });
    blocks.push({ key: `${g.id}-l`, pos: [g.x, base + hw + hl / 2, 0.1], size: [BAR_X.w, Math.max(hl, 0.0001), 0.2], color: 'blue', opacity: g.n - g.win > 0 ? 1 : 0, tags: [g.id, `${g.id}-przegrana`], info: `${g.name}: ${fmtInt(g.n - g.win)} przegranych` });
    if (o.theory !== false && g.n > 0) {
      const y = base + g.n * g.truth * unit;
      lines.push({ key: `${g.id}-t`, points: [[g.x - BAR_X.w / 2 - 0.3, y, 0.3], [g.x + BAR_X.w / 2 + 0.3, y, 0.3]], color: 'accent', width: 3, dashed: true, tags: [g.id] });
    }
    const p = share(g.win, g.n);
    labels.push(lab(`v-${g.id}`, g.x, base + g.n * unit + 0.5, `${pctOr(p)} wygranych`, { style: 'value', color: 'orange', tags: [`${g.id}-wygrana`] }));
    labels.push(lab(`n-${g.id}`, g.x, o.region.bottom + 0.55, `${g.name} (${rund(g.n)})`, { tags: [g.id] }));
  }
  return { blocks, lines, labels, caption: o.caption, ...(o.overlays ? { overlays: o.overlays } : {}) };
}

// ═════════════════════════════ (c) oś czasu ═════════════════════════════

const TOY_X = { x0: -10, x1: 10 };

export interface ToyOpts {
  moments: ArrayLike<number>;
  /** Ile chwil już spadło (animacja); ostatnia spada z postępem `falling`. */
  shown: number;
  falling?: number;
  region: { top: number; bottom: number };
  title: string;
  opacity?: number;
}

export function toyParts(o: ToyOpts): Omit<Parts, 'caption'> {
  const axisY = o.region.bottom + 2.1;
  const scale = (TOY_X.x1 - TOY_X.x0) / TOY_TOTAL;
  const ends = cumulativeEnds(TOY_DUR);
  const counts = new Array<number>(TOY_DUR.length).fill(0);
  const dots: BlockItem[] = [];
  const op = o.opacity ?? 1;
  for (let k = 0; k < o.shown; k++) {
    const t = o.moments[k];
    const i = sessionAt(ends, t);
    counts[i]++;
    const p = k === o.shown - 1 && o.falling !== undefined ? o.falling : 1;
    dots.push({
      key: `c-m${k}`,
      pos: [TOY_X.x0 + t * scale, axisY + 1.35 + (k % 6) * 0.25 + (1 - p) * 2, 0.3],
      size: 0.2,
      color: 'accent',
      opacity: p * op,
      tags: ['chwile', i === TOY.longAt ? 'dluga' : 'krotkie'],
    });
  }
  const blocks: BlockItem[] = TOY_DUR.map((d, i) => {
    const start = ends[i] - d;
    const hit = counts[i] > 0;
    const w = d * scale - 0.08;
    return {
      key: `c-t${i}`,
      pos: [TOY_X.x0 + (start + d / 2) * scale, axisY + 0.5, 0.1],
      size: [w, 0.7, 0.2],
      color: hit ? 'orange' : 'blue',
      opacity: op,
      tags: ['sesje', i === TOY.longAt ? 'dluga' : 'krotkie'],
      info: `sesja ${fmtInt(i + 1)}: ${fmtInt(d)} min, trafiona przez ${chwil(counts[i])}`,
    };
  });
  const longStart = ends[TOY.longAt] - TOY.long;
  const longCount = counts[TOY.longAt];
  const labels: LabelItem[] = [
    lab('c-tytul', 0, o.region.top - 0.5, o.title, { style: 'title', opacity: op }),
    lab('c-dluga', TOY_X.x0 + (longStart + TOY.long / 2) * scale, axisY + 3.3, `długa sesja: ${fmtInt(longCount)} z ${chwil(o.shown)}`, { style: 'value', color: 'orange', tags: ['dluga'], opacity: op }),
    lab('c-krotkie', TOY_X.x0, axisY + 3.3, `krótkie: ${fmtInt(o.shown - longCount)}`, { anchor: 'left', tags: ['krotkie'], opacity: op }),
  ];
  const ticks = axisTicks([0, TOY_TOTAL], 6, (v) => fmtInt(v));
  return {
    blocks,
    dots,
    labels,
    axisX: { from: [TOY_X.x0, axisY, 0], to: [TOY_X.x1, axisY, 0], ticks, opacity: op },
  };
}

/** Świat: sesje w kilku wierszach, jedna za drugą. */
export const W_ROWS = 4;

interface WorldLayout {
  /** Środek (x, y) i szerokość klocka każdej sesji. */
  x: Float64Array;
  y: Float64Array;
  w: Float64Array;
  scale: number;
  /** Początek sesji w swoim wierszu (x lewej krawędzi). */
  left: Float64Array;
}

const worldCache = new WeakMap<ArrayLike<number>, Map<string, WorldLayout>>();

function worldLayout(d: ArrayLike<number>, rowTop: number): WorldLayout {
  let byKey = worldCache.get(d);
  if (!byKey) {
    byKey = new Map();
    worldCache.set(d, byKey);
  }
  const key = String(rowTop);
  const hit = byKey.get(key);
  if (hit) return hit;
  let total = 0;
  for (let i = 0; i < d.length; i++) total += d[i];
  const cap = (total / W_ROWS) * 1.04;
  const scale = (TOY_X.x1 - TOY_X.x0) / cap;
  const n = d.length;
  const L: WorldLayout = { x: new Float64Array(n), y: new Float64Array(n), w: new Float64Array(n), left: new Float64Array(n), scale };
  let row = 0;
  let pos = 0;
  for (let i = 0; i < n; i++) {
    if (pos + d[i] > cap && row < W_ROWS - 1 && pos > 0) {
      row++;
      pos = 0;
    }
    L.left[i] = TOY_X.x0 + pos * scale;
    L.w[i] = d[i] * scale;
    L.x[i] = L.left[i] + L.w[i] / 2;
    L.y[i] = rowTop - row * 1.05;
    pos += d[i];
  }
  byKey.set(key, L);
  return L;
}

export interface WorldOpts {
  d: ArrayLike<number>;
  moments: ArrayLike<number>;
  /** Ile chwil pokazać (0 = bez chwil). */
  shown: number;
  region: { top: number; bottom: number };
  title: string;
  /** Dwa odczyty pod osią (null — bez odczytów). */
  readouts: [string, string] | null;
  opacity?: number;
}

const worldPartsCache = new WeakMap<ArrayLike<number>, Map<string, Omit<Parts, 'caption'>>>();

/** Obraz świata; części przy pełnym kryciu liczone raz, przygaszanie (animacja) tylko podmienia krycie. */
export function worldParts(o: WorldOpts): Omit<Parts, 'caption'> {
  let byKey = worldPartsCache.get(o.d);
  if (!byKey) {
    byKey = new Map();
    worldPartsCache.set(o.d, byKey);
  }
  const key = `${o.shown}|${o.region.top}|${o.title}|${o.readouts?.join('|') ?? ''}`;
  let base = byKey.get(key);
  if (!base || byKey.size > 40) {
    if (byKey.size > 40) byKey.clear();
    base = worldPartsFull({ ...o, opacity: 1 });
    byKey.set(key, base);
  }
  // krycie w animacji zaokrąglone do 0,1 — każdy poziom liczony raz
  const op = Math.round((o.opacity ?? 1) * 10) / 10;
  if (op === 1) return base;
  if (op === 0) return { blocks: [], dots: [], labels: [] };
  const fadedKey = `${key}|${op}`;
  const hit = byKey.get(fadedKey);
  if (hit) return hit;
  const faded = {
    blocks: (base.blocks ?? []).map((b) => ({ ...b, opacity: op })),
    dots: (base.dots ?? []).map((b) => ({ ...b, opacity: op })),
    labels: base.labels.map((l) => ({ ...l, opacity: op })),
  };
  byKey.set(fadedKey, faded);
  return faded;
}

function worldPartsFull(o: WorldOpts): Omit<Parts, 'caption'> {
  const rowTop = o.region.top - 1.3;
  const L = worldLayout(o.d, rowTop);
  const ends = cumulativeEnds(o.d);
  const hits = new Uint8Array(o.d.length);
  const dots: BlockItem[] = [];
  const op = o.opacity ?? 1;
  for (let k = 0; k < o.shown; k++) {
    const t = o.moments[k];
    const i = sessionAt(ends, t);
    hits[i] = 1;
    const within = t - (ends[i] - o.d[i]);
    dots.push({ key: `w-m${k}`, pos: [L.left[i] + within * L.scale, L.y[i] + 0.45, 0.3], size: 0.13, color: 'accent', opacity: op, tags: ['chwile'] });
  }
  const blocks: BlockItem[] = [];
  for (let i = 0; i < o.d.length; i++) {
    blocks.push({
      key: `w${i}`,
      pos: [L.x[i], L.y[i], 0.1],
      size: [Math.max(L.w[i] - 0.004, 0.002), 0.5, 0.2],
      color: hits[i] ? 'orange' : i % 2 === 0 ? 'blue' : 'blueSoft',
      opacity: op,
      tags: hits[i] ? ['sesje', 'trafione'] : ['sesje'],
      info: `sesja ${fmtInt(i + 1)}: ${fmtFixed(o.d[i], 1)} min`,
    });
  }
  const lastRow = rowTop - (W_ROWS - 1) * 1.05;
  const labels: LabelItem[] = [lab('w-tytul', 0, o.region.top - 0.45, o.title, { style: 'title', opacity: op })];
  if (o.readouts) {
    labels.push(lab('w-logi', TOY_X.x0, lastRow - 0.95, o.readouts[0], { style: 'value', anchor: 'left', tags: ['sesje'], opacity: op }));
    labels.push(lab('w-ankieta', TOY_X.x1, lastRow - 0.95, o.readouts[1], { style: 'value', color: 'orange', anchor: 'right', tags: ['trafione'], opacity: op }));
  }
  return { blocks, dots, labels };
}

// ═════════════════════════════ (d) kwadrat zgłoszeń ═════════════════════════════

export interface SquareGeom {
  side: number;
  x0: number;
  y0: number;
  pitch: number;
}

export function squareGeom(f: Frame): SquareGeom {
  const side = Math.min(12, f.h - 5);
  return { side, x0: -f.w / 2 + 0.7, y0: top(f) - 2.2, pitch: side / SQ_SIDE };
}

/** Kategoria klocka b (numer w kolejności kolumnami): przycięcie = pierwsze kolumny, awaria = górne rzędy. */
export function blockCat(b: number): Cat {
  const col = Math.floor(b / SQ_SIDE);
  const row = b % SQ_SIDE;
  return catOf(col < CLIP_COLS ? 1 : 0, row < CRASH_ROWS ? 1 : 0);
}

const sessionMapCache = new WeakMap<Uint8Array, Int32Array>();

/** Sesja stojąca na klocku: klocki każdej kategorii dostają po kolei sesje tej samej kategorii. */
export function sessionForBlock(f: BerkFlags): Int32Array {
  const hit = sessionMapCache.get(f.cat);
  if (hit) return hit;
  const lists: number[][] = [[], [], [], []];
  for (let i = 0; i < f.cat.length; i++) lists[f.cat[i]].push(i);
  const used = [0, 0, 0, 0];
  const out = new Int32Array(SQ_SIDE * SQ_SIDE).fill(-1);
  for (let b = 0; b < out.length; b++) {
    const c = blockCat(b);
    if (used[c] < lists[c].length) out[b] = lists[c][used[c]++];
  }
  sessionMapCache.set(f.cat, out);
  return out;
}

const CAT_TEXT = ['bez wad', 'awaria, bez przycięcia', 'przycięcie, bez awarii', 'przycięcie i awaria'];
const CAT_TAGS: string[][] = [
  ['sesje', 'bez-przyciecia', 'bez-wad'],
  ['sesje', 'bez-przyciecia', 'awaria', 'awaria-bez'],
  ['sesje', 'przyciecie', 'ok-z'],
  ['sesje', 'przyciecie', 'awaria', 'awaria-z'],
];

export interface SquareOpts {
  flags: BerkFlags;
  /** Maska widocznych sesji (null — wszystkie). */
  visible: ArrayLike<number> | null;
  /** Wygaszenie niewidocznych: 0 — brak, 1 — pełne (animacja). */
  fade?: number;
  title: string;
  caption: string;
  /** Podpisy wyników po prawej (null — bez). */
  side: Cross | null;
  table?: boolean;
  tableTitle?: string;
}

export const FADED = 0.1;
const POS_CACHE = new Map<string, Vec3[]>();

function squarePositions(g: SquareGeom): Vec3[] {
  const key = `${g.side}|${g.x0}|${g.y0}`;
  const hit = POS_CACHE.get(key);
  if (hit) return hit;
  const out: Vec3[] = [];
  for (let b = 0; b < SQ_SIDE * SQ_SIDE; b++) {
    const col = Math.floor(b / SQ_SIDE);
    const row = b % SQ_SIDE;
    out.push([g.x0 + (col + 0.5) * g.pitch, g.y0 - (row + 0.5) * g.pitch, 0.1]);
  }
  POS_CACHE.set(key, out);
  return out;
}

export function squareParts(f: Frame, o: SquareOpts): Parts {
  const g = squareGeom(f);
  const pos = squarePositions(g);
  const map = sessionForBlock(o.flags);
  const size: Vec3 = [g.pitch * 0.8, g.pitch * 0.8, 0.1];
  const fade = o.fade ?? 1;
  const blocks: BlockItem[] = [];
  for (let b = 0; b < pos.length; b++) {
    const c = blockCat(b);
    const s = map[b];
    const shown = o.visible === null || (s >= 0 && o.visible[s] === 1);
    const op = shown ? 1 : 1 - (1 - FADED) * fade;
    blocks.push({
      key: `d${b}`,
      pos: pos[b],
      size,
      color: c >= 2 ? 'orange' : 'blue',
      ...(op < 1 ? { opacity: op } : {}),
      tags: CAT_TAGS[c],
      glow: c === 1 || c === 3,
      info: `sesja ${fmtInt(s + 1)}: ${CAT_TEXT[c]}${shown ? '' : ', niezgłoszona'}`,
    });
  }
  const clipW = CLIP_COLS * g.pitch;
  const labels: LabelItem[] = [
    lab('tytul', 0, top(f) - 0.7, o.title, { style: 'title' }),
    lab('pas-z', g.x0 + clipW / 2, g.y0 + 0.5, 'z przycięciem', { color: 'orange', tags: ['przyciecie'] }),
    lab('pas-bez', g.x0 + clipW + (g.side - clipW) / 2, g.y0 + 0.5, 'bez przycięcia', { color: 'blue', tags: ['bez-przyciecia'] }),
    lab('legenda', g.x0, g.y0 - g.side - 0.6, 'lampka: awaria · jeden klocek = jedna sesja', { style: 'muted', anchor: 'left' }),
  ];
  if (o.side) {
    const xr = g.x0 + g.side + 0.6;
    const yb = g.y0 - g.side;
    const c = o.side;
    labels.push(lab('r-z-t', xr, yb + 3.9, 'z przycięciem: awaria', { anchor: 'left', color: 'orange', tags: ['przyciecie'] }));
    labels.push(lab('r-z-v', xr, yb + 3.1, `${fmtInt(c.clipCrash)} / ${fmtInt(clipTotal(c))} = ${pctOr(share(c.clipCrash, clipTotal(c)))}`, { style: 'value', anchor: 'left', tags: ['awaria-z'] }));
    labels.push(lab('r-b-t', xr, yb + 1.6, 'bez przycięcia: awaria', { anchor: 'left', color: 'blue', tags: ['bez-przyciecia'] }));
    labels.push(lab('r-b-v', xr, yb + 0.8, `${fmtInt(c.freeCrash)} / ${fmtInt(freeTotal(c))} = ${pctOr(share(c.freeCrash, freeTotal(c)))}`, { style: 'value', anchor: 'left', tags: ['awaria-bez'] }));
  }
  return {
    plane: { center: [g.x0 + g.side / 2, g.y0 - g.side / 2, -0.1], size: [g.side + 0.15, g.side + 0.15], opacity: 0.7 },
    blocks,
    labels,
    caption: o.caption,
    glowMin: g.pitch * 0.9,
    ...(o.table && o.side ? { overlays: [crossTable(o.side, o.tableTitle ?? 'Widoczne sesje')] } : {}),
  };
}

/** Tabela 2×2 przycięcie × awaria z brzegami i odsetkiem awarii w wierszu. */
export function crossTable(c: Cross, title: string, placement: 'corner' | 'bottom' = 'bottom'): OverlaySpec {
  const row =(header: string, crash: number, ok: number, tag: string): { header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> } => ({
    header,
    cells: [
      { text: fmtInt(crash), tag },
      { text: fmtInt(ok) },
      { text: fmtInt(crash + ok), strong: true },
      { text: pctOr(share(crash, crash + ok)), strong: true, tag },
    ],
  });
  return {
    kind: 'table',
    id: 'tabela',
    title,
    placement,
    columns: ['awaria', 'bez awarii', 'razem', 'awarie'],
    rows: [row('z przycięciem', c.clipCrash, c.clipOk, 'awaria-z'), row('bez przycięcia', c.freeCrash, c.freeOk, 'awaria-bez'), row('razem', c.clipCrash + c.freeCrash, c.clipOk + c.freeOk, 'awaria')],
  };
}

export const colorOfCat = (c: Cat): Color => (c >= 2 ? 'orange' : 'blue');
export { WORLD_SESSIONS };
