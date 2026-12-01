/**
 * Lekcja 3.5 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna):
 *   - góra: OŚ CZASU pierwszej godziny (podziałka co minutę) — błędy jako pomarańczowe kreski w swoich chwilach;
 *     pod osią w każdej minucie słupek małych niebieskich klocków = liczba błędów tej minuty, minuta bez błędu
 *     dostaje płaską kreskę `accent`; w kroku 3 nad osią pasek przykładowej minuty pocięty na plasterki;
 *   - dół: HISTOGRAM „liczba błędów w minucie (oknie)”: jeden klocek na okno (piaskownica — jeden słupek na koszyk),
 *     obrys `ink` = Poisson, obrys przerywany pomarańczowy = dwumianowy z plasterków, znaczniki `accent` (średnia, ± odchylenie).
 * Wszyscy aktorzy są w każdym obrazie (czasem pusto), żeby przejścia i animacje nie migały.
 * `histActors` i `timelineActors` rysują w dowolnym prostokącie — korzystają z nich pułapki, piaskownica i zadania.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, PlaneSpec, SceneSpec, Vec3 } from '../../engine/types';
import { type Bins, HOUR, binCounts, dropTimes, expectedBins, expectedBinsBinomial, round } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const bledow = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
/** Dopełniacz: „1 błędu”, „7 błędów”. */
export const bledowGen = (n: number): string => fmtCountCase(n, 'błędu', 'błędów');
export const minut = (n: number): string => fmtCount(n, 'minuta', 'minuty', 'minut');
/** Dopełniacz: „z 1 minuty”, „z 60 minut”. */
export const minutGen = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'minuty' : 'minut'}`;
export const okien = (n: number): string => fmtCount(n, 'okno', 'okna', 'okien');
/** Ułamek z określoną liczbą miejsc i „minuty” jak przy ułamku („4,9 minuty”) albo całkowite („5 minut”). */
export const minutNum = (x: number, d = 1): string => {
  const t = fmtNum(x, d);
  return t.includes(',') ? `${t} minuty` : minut(Number(round(x, d)));
};
/** Tempo i średnie na ekranie: do jednego miejsca, bez zbędnych zer. */
export const rateText = (r: number): string => fmtNum(r, 2);
/** Szansa z trzema miejscami. */
export const p3 = (x: number): string => fmtFixed(round(x, 3), 3);
export const p4 = (x: number): string => fmtFixed(round(x, 4), 4);
/** Okno: „1 min”, „10 min”. */
export const winText = (w: number): string => `${fmtInt(w)} min`;

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── układ ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
}

export interface Layout {
  cam: CameraSpec;
  /** Lewy brzeg podpisów, wiersze tytułu i legendy, prawy brzeg licznika. */
  left: number;
  right: number;
  titleY: number;
  legendY: number;
  /** Oś czasu: od x0 do x1, na wysokości y; słupki minut od colTop w dół, najniżej do colBottom. */
  tl: { x0: number; x1: number; y: number; colTop: number; colBottom: number };
  /** Pasek plasterków (krok 3). */
  stripY: number;
  box: Box;
}

/** Kroki i piaskownica (obszar ok. 684 × 631 px). */
export const STEP_LAYOUT: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 },
  left: -11.2,
  right: 11.2,
  titleY: 10.15,
  legendY: 9.4,
  tl: { x0: -10, x1: 10, y: 6.95, colTop: 5.95, colBottom: 3.1 },
  stripY: 8.45,
  box: { x0: -9.3, x1: 10.4, y0: -7.7, h: 8.4 },
};

// ───────────────────────────── histogram ─────────────────────────────

export interface Marker {
  key: string;
  value: number;
  text: string;
  /** Rząd podpisu nad wykresem (0 najniżej). */
  row: number;
  tag?: string;
  dashed?: boolean;
}

export interface HistLook {
  bins: Bins;
  values: ArrayLike<number>;
  /** Ile pierwszych okien leży już na histogramie. */
  shown: number;
  /** Skala: liczba okien w koszyku, która sięga pełnej wysokości. */
  top: number;
  /** Obrys Poissona: liczba okien i średnia (null = bez obrysu). */
  poisson: { n: number; mean: number; opacity?: number } | null;
  /** Obrys dwumianowy (krok 3): liczba okien, plasterki, szansa w plasterku. */
  binom?: { n: number; s: number; p: number } | null;
  /** Okna z co najmniej tyloma błędami pomarańczowe. */
  orangeFrom?: number | null;
  markers: Marker[];
  /** Krok 4 i 5: odcinek średnia ± odchylenie. */
  spread?: { mean: number; sd: number } | null;
  /** Jeden słupek na koszyk zamiast klocka na okno (tysiące okien). */
  bars?: boolean;
  xTitle: string;
  yTitle: string;
}

/** Przeliczenia: wartość → x (liczby całkowite w środkach koszyków o szerokości 1). */
export function histGeom(box: Box, b: Bins) {
  const unit = (box.x1 - box.x0) / (b.nb * b.bw);
  return { unit, x: (v: number): number => box.x0 + (v - b.lo + 0.5) * unit, binX0: (i: number): number => box.x0 + i * b.bw * unit };
}

/** Skala pionowa: najwyższy koszyk danych albo obrysu, z zapasem. */
export function histTop(values: ArrayLike<number>, b: Bins, shown: number, model: Array<{ n: number; mean: number }>): number {
  let m = Math.max(...binCounts(values, b, shown), 1);
  for (const md of model) m = Math.max(m, ...expectedBins(md.n, md.mean, b));
  return m * 1.08;
}

function binTicks(b: Bins): AxisTick[] {
  const span = b.nb * b.bw;
  const pos = (v: number): number => (v - b.lo + 0.5) / span;
  if (span <= 20) return Array.from({ length: span }, (_, i) => ({ t: pos(b.lo + i), label: fmtInt(b.lo + i) }));
  return niceTicks(b.lo, b.lo + span - 1, 7)
    .filter((v) => Number.isInteger(v) && v >= b.lo && v <= b.lo + span - 1)
    .map((v) => ({ t: pos(v), label: fmtInt(v) }));
}

function stepLine(box: Box, b: Bins, heights: number[], top: number, z: number): Vec3[] {
  const g = histGeom(box, b);
  const y = (c: number): number => box.y0 + Math.min(box.h, (box.h * c) / top);
  const pts: Vec3[] = [[g.binX0(0), box.y0, z]];
  heights.forEach((c, i) => pts.push([g.binX0(i), y(c), z], [g.binX0(i + 1), y(c), z]));
  pts.push([g.binX0(b.nb), box.y0, z]);
  return pts;
}

const infoCache = new WeakMap<object, string[]>();
/** Opisy klocków (po najechaniu) liczone raz na tablicę danych — klatki animacji ich nie formatują od nowa. */
function infoOf(values: ArrayLike<number>, i: number): string {
  let c = infoCache.get(values as object);
  if (!c) infoCache.set(values as object, (c = []));
  const v = values[i];
  const n = i + 1;
  return (c[i] ??= `okno ${n < 1000 ? String(n) : fmtInt(n)}: ${v < 1000 ? String(v) : fmtInt(v)} ${plural(v, 'błąd', 'błędy', 'błędów')}`);
}

const TAG_TAIL = ['ogon'];
const TAG_ZERO = ['cisza'];
const TAG_DATA = ['dane'];
const stackCache = new WeakMap<object, Map<string, { k: Int16Array; j: Int32Array }>>();
/** Koszyk i miejsce w stosie każdego okna (stos rośnie w kolejności okien, więc nie zależy od tego, ile ich widać). */
function stackOf(values: ArrayLike<number>, b: Bins): { k: Int16Array; j: Int32Array } {
  let m = stackCache.get(values as object);
  if (!m) stackCache.set(values as object, (m = new Map()));
  const key = `${b.lo}|${b.bw}|${b.nb}`;
  let s = m.get(key);
  if (!s) {
    const stack = new Array(b.nb).fill(0);
    s = { k: new Int16Array(values.length), j: new Int32Array(values.length) };
    for (let i = 0; i < values.length; i++) {
      const k = Math.min(b.nb - 1, Math.max(0, Math.floor((values[i] - b.lo) / b.bw)));
      s.k[i] = k;
      s.j[i] = stack[k]++;
    }
    m.set(key, s);
  }
  return s;
}

const binName = (b: Bins, i: number): string => (b.bw === 1 ? fmtInt(b.lo + i) : `${fmtInt(b.lo + i * b.bw)}–${fmtInt(b.lo + (i + 1) * b.bw - 1)}`);

export function histActors(box: Box, o: HistLook, id = ''): { actors: ActorSpec[]; labels: LabelItem[] } {
  const b = o.bins;
  const g = histGeom(box, b);
  const bw = b.bw * g.unit;
  const unitY = box.h / o.top;
  const items: BlockItem[] = [];
  const isOrange = (v: number): boolean => o.orangeFrom !== null && o.orangeFrom !== undefined && v >= o.orangeFrom;
  if (o.bars) {
    const c = binCounts(o.values, b, o.shown);
    c.forEach((n, i) => {
      if (n === 0) return;
      const hgt = Math.min(box.h, n * unitY);
      const v0 = b.lo + i * b.bw;
      const orange = isOrange(v0);
      items.push({ key: `${id}k${i}`, pos: [g.binX0(i) + bw / 2, box.y0 + hgt / 2, 0], size: [bw * 0.88, hgt, 0.3], color: orange ? 'orange' : 'blue', tags: [orange ? 'ogon' : v0 === 0 ? 'cisza' : 'dane'], info: `${binName(b, i)}: ${okien(n)}` });
    });
  } else {
    const sk = stackOf(o.values, b);
    for (let i = 0; i < o.shown; i++) {
      const v = o.values[i];
      const orange = isOrange(v);
      items.push({
        key: `${id}${i}`,
        pos: [g.binX0(sk.k[i]) + bw / 2, box.y0 + (sk.j[i] + 0.5) * unitY, 0],
        size: [bw * 0.86, unitY, 0.3],
        color: orange ? 'orange' : 'blue',
        tags: orange ? TAG_TAIL : v === 0 ? TAG_ZERO : TAG_DATA,
        info: infoOf(o.values, i),
      });
    }
  }
  const series: LineSeries[] = [];
  if (o.poisson) series.push({ key: `${id}poisson`, points: stepLine(box, b, expectedBins(o.poisson.n, o.poisson.mean, b), o.top, 0.5), color: 'ink', width: 2, opacity: o.poisson.opacity ?? 1, tags: ['wzor'] });
  if (o.binom) series.push({ key: `${id}dwumian`, points: stepLine(box, b, expectedBinsBinomial(o.binom.n, o.binom.s, o.binom.p, b), o.top, 0.55), color: 'orange', width: 2.5, dashed: true, tags: ['dwumian'] });
  const labels: LabelItem[] = [];
  const markTop = box.y0 + box.h + 0.5;
  const ROW = 0.75;
  for (const m of o.markers) {
    const x = g.x(m.value);
    const y = markTop + m.row * ROW;
    series.push({ key: `${id}m-${m.key}`, points: [[x, box.y0, 0.6], [x, y - 0.25, 0.6]], color: 'accent', width: 2.5, dashed: m.dashed, tags: [m.tag ?? m.key] });
    const right = x > box.x0 + (box.x1 - box.x0) * 0.6;
    // przy lewej krawędzi podpis odsuwa się od tytułu osi pionowej
    labels.push(label(`${id}m-${m.key}`, [right ? x - 0.1 : Math.max(x + 0.1, box.x0 + 2.4), y, 0], m.text, { style: 'value', color: 'accent', anchor: right ? 'right' : 'left', tags: [m.tag ?? m.key] }));
  }
  if (o.spread) {
    const y = box.y0 + box.h * 0.82;
    const xa = g.x(o.spread.mean - o.spread.sd);
    const xb = g.x(o.spread.mean + o.spread.sd);
    series.push({ key: `${id}rozrzut`, points: [[xa, y, 0.6], [xb, y, 0.6]], color: 'accent', width: 3, dashed: true, tags: ['rozrzut'] });
    labels.push(label(`${id}rozrzut`, [xb + 0.15, y, 0], `średnia ± ${fmtFixed(round(o.spread.sd, 2), 2)}`, { style: 'value', color: 'accent', anchor: 'left', tags: ['rozrzut'] }));
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${id}klocki`, shape: 'box', items },
    { kind: 'lines', id: `${id}linie`, series },
    { kind: 'axis', id: `${id}os-x`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: binTicks(b), title: o.xTitle },
    { kind: 'axis', id: `${id}os-y`, from: [box.x0 - 0.3, box.y0, 0], to: [box.x0 - 0.3, box.y0 + box.h, 0], ticks: axisTicks([0, o.top], 4, fmtInt), tickDir: [-1, 0, 0], title: o.yTitle },
  ];
  return { actors, labels };
}

// ───────────────────────────── oś czasu ─────────────────────────────

export interface TimelineLook {
  /** Liczby błędów w kolejnych minutach (używamy pierwszych 60). */
  counts: ArrayLike<number>;
  pos: Float64Array;
  /** Do której chwili (w minutach od 0 do 60) kreski już spadły; 60 = cała godzina. */
  until: number;
  /** Paczki: tyle błędów w jednej chwili (kreski jedna nad drugą). */
  batch?: number;
  /** Podświetlona minuta (animacja kroku 1). */
  current?: number | null;
  opacity?: number;
}

const dropCache = new WeakMap<object, Map<string, number[]>>();
/** Posortowane chwile kropli minuty — liczone raz na pulę i minutę (klatki animacji ich nie sortują od nowa). */
function sortedDrops(t: TimelineLook, i: number, n: number): number[] {
  let m = dropCache.get(t.pos);
  if (!m) dropCache.set(t.pos, (m = new Map()));
  const key = `${i}|${n}`;
  let d = m.get(key);
  if (!d) m.set(key, (d = dropTimes(t.pos, i, n)));
  return d;
}

const DROP_H = 0.45;
const DROP_FALL = 1.6;
const DROP_LAG = 0.6;

/** Kreski błędów, słupki minut, oś i podświetlenie minuty. Aktorzy zawsze obecni (przy `t === null` — puści). */
export function timelineActors(L: Layout, t: TimelineLook | null): ActorSpec[] {
  const { x0, x1, y, colTop, colBottom } = L.tl;
  const mw = (x1 - x0) / HOUR;
  const tx = (m: number): number => x0 + m * mw;
  const drops: BlockItem[] = [];
  const cols: BlockItem[] = [];
  const batch = Math.max(1, t?.batch ?? 1);
  let maxC = 1;
  if (t) for (let i = 0; i < HOUR; i++) maxC = Math.max(maxC, t.counts[i]);
  const cell = Math.min(0.28, (colTop - colBottom) / maxC);
  const op = t?.opacity ?? 1;
  if (t) {
    for (let i = 0; i < HOUR; i++) {
      if (i > t.until) break;
      const c = t.counts[i];
      const times = sortedDrops(t, i, c / batch);
      let landed = 0;
      times.forEach((f, b) => {
        const at = i + f;
        if (at > t.until) return;
        const fall = t.until >= HOUR ? 1 : Math.min(1, (t.until - at) / DROP_LAG);
        for (let j = 0; j < batch; j++) {
          const yBase = y + DROP_H / 2 + 0.02 + j * 0.16;
          drops.push({ key: `${i}-${b}-${j}`, pos: [tx(at), yBase + (1 - fall) * DROP_FALL, 0.2], size: [0.07, DROP_H, 0.1], color: 'orange', opacity: op, tags: ['krople'], info: `minuta ${fmtInt(i + 1)}: błąd` });
        }
        if (fall >= 1) landed += batch;
      });
      const done = i + 1 <= t.until;
      const shownC = done ? c : landed;
      for (let j = 0; j < shownC; j++) {
        cols.push({ key: `${i}-${j}`, pos: [tx(i + 0.5), colTop - (j + 0.5) * cell, 0], size: [mw * 0.72, cell * 0.82, 0.1], color: 'blue', opacity: op, tags: ['dane'], info: `minuta ${fmtInt(i + 1)}: ${bledow(c)}` });
      }
      if (done && c === 0) cols.push({ key: `${i}-0`, pos: [tx(i + 0.5), colTop - 0.06, 0.1], size: [mw * 0.8, 0.09, 0.1], color: 'accent', opacity: op, tags: ['cisza'], info: `minuta ${fmtInt(i + 1)}: bez błędu` });
    }
  }
  const cur = t?.current ?? null;
  const plane: PlaneSpec = {
    kind: 'plane',
    id: 'minuta',
    center: [cur === null ? tx(0.5) : tx(cur + 0.5), (y + DROP_FALL + DROP_H + colBottom) / 2, -0.3],
    size: [mw, y + DROP_FALL + DROP_H - colBottom],
    normal: 'z',
    color: 'accent',
    opacity: cur === null ? 0 : 0.14,
  };
  const ticks: AxisTick[] = Array.from({ length: HOUR + 1 }, (_, m) => ({ t: m / HOUR, ...(m % 10 === 0 ? { label: fmtInt(m) } : {}) }));
  return [
    plane,
    { kind: 'blocks', id: 'krople', shape: 'box', items: drops },
    { kind: 'blocks', id: 'kolumny', shape: 'box', items: cols },
    { kind: 'axis', id: 'os-czasu', from: [x0, y, 0], to: [x1, y, 0], ticks, opacity: t ? op : 0 },
  ];
}

// ───────────────────────────── pasek plasterków ─────────────────────────────

export function stripActors(L: Layout, flags: Uint8Array | null): ActorSpec {
  const items: BlockItem[] = [];
  if (flags) {
    const n = flags.length;
    const w = (L.tl.x1 - L.tl.x0) / n;
    for (let j = 0; j < n; j++) {
      const hit = flags[j] === 1;
      items.push({ key: `${n}-${j}`, pos: [L.tl.x0 + (j + 0.5) * w, L.stripY, 0], size: [Math.max(0.012, w * (n > 100 ? 1 : 0.86)), 0.5, 0.1], color: hit ? 'orange' : 'neutral', tags: [hit ? 'plaster-blad' : 'plaster'], info: `plasterek ${fmtInt(j + 1)} z ${fmtInt(n)}: ${hit ? 'błąd' : 'bez błędu'}` });
    }
  }
  return { kind: 'blocks', id: 'plasterki', shape: 'box', items };
}

// ───────────────────────────── cała scena kroków ─────────────────────────────

export interface Look {
  title: string;
  legend: string;
  counter?: string;
  caption: string;
  timeline: TimelineLook | null;
  strip: Uint8Array | null;
  hist: HistLook;
  /** Gotowy histogram (klatki animacji liczą go raz). */
  histCache?: ReturnType<typeof histActors>;
  /** Gotowa oś czasu (klatki animacji kroku 2 liczą ją raz). */
  timelineCache?: ActorSpec[];
}

export function sceneOf(o: Look, L: Layout = STEP_LAYOUT): SceneSpec {
  const h = o.histCache ?? histActors(L.box, o.hist);
  const labels: LabelItem[] = [...h.labels];
  labels.push(label('tytul', [L.left, L.titleY, 0], o.title, { style: 'title', anchor: 'left', keepLit: true }));
  labels.push(label('legenda', [L.left, L.legendY, 0], o.legend, { style: 'muted', anchor: 'left' }));
  if (o.counter) labels.push(label('licznik', [L.right, L.titleY, 0], o.counter, { style: 'value', color: 'orange', anchor: 'right', tags: ['krople'] }));
  const actors: ActorSpec[] = [...(o.timelineCache ?? timelineActors(L, o.timeline)), stripActors(L, o.strip), ...h.actors, { kind: 'labels', id: 'podpisy', items: labels }];
  return { camera: L.cam, actors, caption: o.caption };
}
