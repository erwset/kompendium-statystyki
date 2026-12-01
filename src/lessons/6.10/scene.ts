/**
 * Lekcja 6.10 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Kroki 1–4 (płasko, kamera ortograficzna):
 *   góra — oś czasu klatki, niebieskie klocki pomiarów, pomarańczowy dzwon kandydata, pionowe kreski
 *          od klocka do krzywej (wysokość krzywej nad pomiarem),
 *   dół  — log-wiarygodność w funkcji parametru (ta sama podziałka osi co u góry, gdy parametrem jest średnia),
 *   pas u dołu — tabela wysokości i ich logarytmów.
 * Kroki 5–7, piaskownica, zadanie 1 (przestrzennie): wzgórze log-wiarygodności nad płaszczyzną dwóch
 * parametrów, siatka linii 41 × 41, ucięta od dołu CLIP poniżej szczytu; kulka = kandydat, przerywany pręt = szczyt.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, Vec3 } from '../../engine/types';
import { CLIP, CONTOURS, GRID, MEAN_RANGE, SD_RANGE, TIME_AXIS, bellHeight, contour, surface, type LL2 } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Miejscownik: „przy 10 sesjach", „przy 1 sesji". */
export const sesjachLoc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'sesji' : 'sesjach'}`;
export const ms1 = (x: number): string => `${fmtFixed(x, 1)} ms`;
export const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
/** Log-wiarygodność: zawsze dwa miejsca po przecinku. */
export const ll2 = (x: number): string => fmtFixed(x, 2);

// ───────────────────────────── kamery ─────────────────────────────

/** Scena płaska: ok. 29 px na jednostkę w obszarze kroków (684 × 631). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0.4, 0, 30], target: [0.4, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
/** Wzgórze: 35° nad podłogą, od strony małych odchyleń (przód sceny). */
const ANG = (35 * Math.PI) / 180;
const DIST = 20;
const TGT: Vec3 = [0, 1.4, 0.3];
export const CAM_HILL: CameraSpec = { mode: 'persp', position: [0, TGT[1] + DIST * Math.sin(ANG), TGT[2] + DIST * Math.cos(ANG)], target: TGT, fov: 40, viewWidth: 17 };
/** To samo wzgórze z góry (poziomice). */
export const CAM_HILL_TOP: CameraSpec = { mode: 'persp', position: [0, 26, 0.3], target: [0, 0, 0.3], fov: 40, viewWidth: 17 };
/** Start animacji kroku 5: kamera perspektywiczna ustawiona jak płaska (ten sam kadr co CAM_FLAT). */
export const CAM_FRONT: CameraSpec = { mode: 'persp', position: [0.4, 0, 29.7], target: [0.4, 0, 0], fov: 40, viewWidth: 23.4 };

// ───────────────────────────── układ płaski ─────────────────────────────

/** Podziałka poziomu wspólna dla górnego i dolnego wykresu: czas klatki (ms) → x sceny. */
export const msX = linearScale(TIME_AXIS, [-8.6, 9.4]);
export const TOP = { y0: 4.1, h: 5.0 };
export const LOW = { y0: -3.9, y1: 0.4 };
/** Dolny wykres dla średniej: ta sama podziałka co oś czasu (średnia 13–19 ms leży pod danymi). */
export const LOW_X: [number, number] = [msX(MEAN_RANGE[0]), msX(MEAN_RANGE[1])];
const BLOCK = 0.26;
const Z_DOT = 0.3;

export interface Bell {
  mean: number;
  sd: number;
}

/** Klocki pomiarów na osi (powtórzone wartości piętrzą się). */
export function dataBlocks(xs: readonly number[], toX: (v: number) => number, y0: number, info: (i: number) => string, glow?: (i: number) => boolean): BlockItem[] {
  const seen = new Map<string, number>();
  return xs.map((v, i) => {
    const k = v.toFixed(3);
    const level = seen.get(k) ?? 0;
    seen.set(k, level + 1);
    return {
      key: `d${i}`,
      pos: [toX(v), y0 + BLOCK / 2 + level * BLOCK * 1.1, Z_DOT] as Vec3,
      size: [BLOCK, BLOCK, BLOCK] as Vec3,
      color: 'blue' as Color,
      tags: ['dane', `pomiar-${i}`],
      info: info(i),
      ...(glow?.(i) ? { glow: true } : {}),
    };
  });
}

/** Oś czasu klatki (ms) górnego wykresu. */
export function timeAxis(title = 'czas klatki sesji (ms)'): ActorSpec {
  return {
    kind: 'axis',
    id: 'os-czas',
    from: [msX(TIME_AXIS[0]), TOP.y0, 0],
    to: [msX(TIME_AXIS[1]), TOP.y0, 0],
    ticks: axisTicks(TIME_AXIS, 6, fmtInt),
    title,
  };
}

/** Skala wysokości gęstości dla górnego wykresu: największa wysokość `max` sięga TOP.h nad osią. */
export const densityY = (max: number) => (d: number): number => TOP.y0 + (d / max) * TOP.h;
/** Wspólna skala gęstości dzwonów (odchylenie 2 ms ma szczyt ok. 0,2). */
export const BELL_MAX = 0.21;

/** Dzwon kandydata (160 punktów) i pionowe kreski od klocków do krzywej. */
export function bellLines(xs: readonly number[], bell: Bell, opacity = 1, withSticks = true): LineSeries[] {
  return curveLines(xs, (v) => bellHeight(v, bell.mean, bell.sd), msX, TIME_AXIS, BELL_MAX, opacity, withSticks);
}

/** Dowolna krzywa gęstości nad osią górnego wykresu (160 punktów) i pionowe kreski od klocków do krzywej. */
export function curveLines(
  xs: readonly number[],
  dens: (v: number) => number,
  toX: (v: number) => number,
  dom: [number, number],
  max: number,
  opacity = 1,
  withSticks = true,
): LineSeries[] {
  const y = densityY(max);
  const cap = (d: number): number => Math.min(y(d), TOP.y0 + TOP.h * 1.08);
  const pts: Vec3[] = [];
  const K = 160;
  for (let k = 0; k <= K; k++) {
    const v = dom[0] + ((dom[1] - dom[0]) * k) / K;
    pts.push([toX(v), cap(dens(v)), 0.1]);
  }
  const out: LineSeries[] = [{ key: 'dzwon', points: pts, color: 'orange', width: 2.5, opacity, tags: ['krzywa'] }];
  if (withSticks) {
    xs.forEach((v, i) => {
      out.push({ key: `kreska-${i}`, points: [[toX(v), TOP.y0 + BLOCK, 0.2], [toX(v), cap(dens(v)), 0.2]], color: 'ink', width: 1.5, opacity, tags: ['wysokosc', `pomiar-${i}`] });
    });
  }
  return out;
}

/** Tabela w pasie u dołu: pomiary, wysokości krzywej, (opcjonalnie) logarytmy. */
export function heightTable(xs: readonly number[], heights: readonly number[], logs: boolean): OverlaySpec {
  const rows = [{ header: 'wysokość krzywej', cells: heights.map((h, i) => ({ text: fmtFixed(h, 3), tag: `pomiar-${i}` })) }];
  if (logs) rows.push({ header: 'logarytm (ln)', cells: heights.map((h, i) => ({ text: fmtFixed(Math.log(h), 3), tag: `pomiar-${i}` })) });
  return { kind: 'table', id: 'wysokosci', placement: 'bottom', columns: xs.map((v) => fmtFixed(v, 1)), rows };
}

// ───────────────────────────── dolny wykres: krzywa log-wiarygodności ─────────────────────────────

export interface CurveChart {
  /** Siatka parametru i wartości log-wiarygodności. */
  grid: readonly number[];
  values: readonly number[];
  /** Parametr → x sceny. */
  toX: (v: number) => number;
  ticks: AxisTick[];
  xTitle: string;
  yTitle: string;
  /** Rysuj ślad tylko do tej wartości parametru (włącznie). */
  upTo?: number;
  dot?: { at: number; value: number; text: string };
  peak?: { at: number; value: number; text: string };
  /** Przedział „spadek o 1,92": końce w jednostkach parametru. */
  band?: [number, number];
  y?: { y0: number; y1: number };
  /** Najniższa pokazana wartość osi (domyślnie z danych). */
  floor?: number;
}

/** Zakres osi log-wiarygodności: od pełnej dziesiątki poniżej najniższej wartości do pełnej liczby nad szczytem. */
export function llDomain(values: readonly number[], floor?: number): [number, number] {
  const finite = values.filter((v) => Number.isFinite(v));
  const lo = floor ?? Math.min(...finite);
  const hi = Math.max(...finite);
  const ticks = niceTicks(lo, hi, 4);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  return [Math.floor(lo / step) * step, Math.ceil(hi / step + 0.15) * step];
}

export function curveChart(c: CurveChart): { actors: ActorSpec[]; labels: LabelItem[] } {
  const yr = c.y ?? LOW;
  const dom = llDomain(c.values, c.floor);
  const yOf = linearScale(dom, [yr.y0, yr.y1]);
  const x0 = c.toX(c.grid[0]);
  const x1 = c.toX(c.grid[c.grid.length - 1]);
  const yc = (v: number): number => Math.max(yr.y0, yOf(v));
  const pts: Vec3[] = [];
  c.grid.forEach((g, i) => {
    if (c.upTo === undefined || g <= c.upTo + 1e-9) pts.push([c.toX(g), Number.isFinite(c.values[i]) ? yc(c.values[i]) : yr.y0, 0.1]);
  });
  // stała liczba punktów: reszta śladu stoi w ostatnim punkcie (animacje i przejścia bez skoków)
  while (pts.length < c.grid.length) pts.push(pts.length > 0 ? pts[pts.length - 1] : [x0, yr.y0, 0.1]);
  const series: LineSeries[] = [{ key: 'slad', points: pts, color: 'orange', width: 2.5, tags: ['slad'] }];
  const labels: LabelItem[] = [];
  const blocks: BlockItem[] = [];
  if (c.peak) {
    const px = c.toX(c.peak.at);
    series.push({ key: 'szczyt', points: [[px, yr.y0, 0.15], [px, yc(c.peak.value), 0.15]], color: 'ink', width: 1.5, dashed: true, tags: ['szczyt'] });
    labels.push({ key: 'szczyt', pos: [px, yc(c.peak.value) + 0.35, 0.3], text: c.peak.text, style: 'value', anchor: 'bottom', tags: ['szczyt'] });
  }
  if (c.band) {
    const yb = yr.y0 + 0.12;
    series.push({ key: 'pas', points: [[c.toX(c.band[0]), yb, 0.12], [c.toX(c.band[1]), yb, 0.12]], color: 'ink', width: 5, opacity: 0.6, tags: ['przedzial'] });
  }
  if (c.dot) {
    const p: Vec3 = [c.toX(c.dot.at), yc(c.dot.value), Z_DOT];
    blocks.push({ key: 'kandydat', pos: p, size: 0.32, color: 'accent', tags: ['kandydat'], info: c.dot.text });
    const right = p[0] < (x0 + x1) / 2;
    labels.push({ key: 'kandydat', pos: [p[0] + (right ? 0.3 : -0.3), p[1] - 0.05, Z_DOT], text: c.dot.text, style: 'value', color: 'accent', anchor: right ? 'left' : 'right', tags: ['kandydat'] });
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-param', from: [x0, yr.y0, 0], to: [x1, yr.y0, 0], ticks: c.ticks, title: c.xTitle },
    {
      kind: 'axis',
      id: 'os-ll',
      from: [x1, yr.y0, 0],
      to: [x1, yr.y1, 0],
      ticks: axisTicks(dom, 3, fmtInt),
      title: c.yTitle,
      tickDir: [1, 0, 0],
      grid: { dir: [-1, 0, 0], length: x1 - x0 },
    },
    { kind: 'lines', id: 'slad', series },
    { kind: 'blocks', id: 'kropka', shape: 'sphere', items: blocks },
  ];
  return { actors, labels };
}

// ───────────────────────────── wzgórze ─────────────────────────────

export const HILL = { x0: -6, x1: 6, z0: 3.5, z1: -3.5, h: 4.4 };

export interface Hill {
  f: LL2;
  /** Klucz pamięci podręcznej siatki (np. tablica danych). */
  key: object;
  ra: [number, number];
  rb: [number, number];
  peak: [number, number];
  peakLL: number;
  cand?: [number, number];
  showPeak: boolean;
  peakText?: string;
  candText?: string;
  aTitle: string;
  bTitle: string;
  fmtA: (v: number) => string;
  fmtB: (v: number) => string;
  /** Poziomica przedziału (spadek 1,92) — wyróżniona. */
  band?: number;
  /** Droga „wspinaczki" (do pokazania: pierwsze `pathUpTo` punktów). */
  path?: number[][];
  /** 0…1: wysokość wzgórza (animacja wyrastania). */
  grow?: number;
  top?: boolean;
}

const gridCache = new WeakMap<object, Map<string, Float64Array[]>>();
const contourCache = new WeakMap<object, Map<string, Array<Array<[number, number]>>>>();

function cachedSurface(h: Hill): Float64Array[] {
  const id = `${h.ra.join()}|${h.rb.join()}`;
  let m = gridCache.get(h.key);
  if (!m) gridCache.set(h.key, (m = new Map()));
  let s = m.get(id);
  if (!s) m.set(id, (s = surface(h.f, h.ra, h.rb)));
  return s;
}

function cachedContours(h: Hill, levels: readonly number[]): Array<Array<[number, number]>> {
  const id = `${h.ra.join()}|${h.rb.join()}|${levels.join()}`;
  let m = contourCache.get(h.key);
  if (!m) contourCache.set(h.key, (m = new Map()));
  let s = m.get(id);
  if (!s) m.set(id, (s = levels.map((lv) => contour(h.f, h.peak[0], h.peak[1], h.ra, h.rb, lv))));
  return s;
}

export function hillScene(h: Hill): { actors: ActorSpec[]; labels: LabelItem[] } {
  const grow = h.grow ?? 1;
  const ax = linearScale(h.ra, [HILL.x0, HILL.x1]);
  const bz = linearScale(h.rb, [HILL.z0, HILL.z1]);
  const height = (ll: number): number => (Number.isFinite(ll) ? Math.max(0, (ll - (h.peakLL - CLIP)) / CLIP) * HILL.h * grow : 0);
  const S = cachedSurface(h);
  const av = (i: number): number => h.ra[0] + ((h.ra[1] - h.ra[0]) * i) / (GRID - 1);
  const bv = (j: number): number => h.rb[0] + ((h.rb[1] - h.rb[0]) * j) / (GRID - 1);
  const series: LineSeries[] = [];
  for (let j = 0; j < GRID; j++) {
    series.push({ key: `b${j}`, points: Array.from({ length: GRID }, (_, i) => [ax(av(i)), height(S[i][j]), bz(bv(j))] as Vec3), color: 'orangeSoft', width: 1, tags: ['wzgorze'] });
  }
  for (let i = 0; i < GRID; i++) {
    series.push({ key: `a${i}`, points: Array.from({ length: GRID }, (_, j) => [ax(av(i)), height(S[i][j]), bz(bv(j))] as Vec3), color: 'orangeSoft', width: 1, tags: ['wzgorze'] });
  }
  const levels = h.band !== undefined ? [...CONTOURS, h.band] : [...CONTOURS];
  const cs = cachedContours(h, levels);
  cs.forEach((c, k) => {
    const isBand = h.band !== undefined && k === cs.length - 1;
    series.push({
      key: `poziomica-${k}`,
      points: c.map(([a, b]) => [ax(a), 0.02, bz(b)] as Vec3),
      color: isBand ? 'ink' : 'muted',
      width: isBand ? 2.5 : 1,
      opacity: isBand ? 1 : 0.8,
      tags: [isBand ? 'przedzial' : 'poziomice'],
    });
  });
  const labels: LabelItem[] = [];
  const blocks: BlockItem[] = [];
  const peakH = height(h.peakLL);
  const pk: Vec3 = [ax(h.peak[0]), peakH, bz(h.peak[1])];
  if (h.showPeak) {
    series.push({ key: 'szczyt', points: [[pk[0], 0, pk[2]], [pk[0], peakH + 0.9, pk[2]]], color: 'ink', width: 2, dashed: true, tags: ['szczyt'] });
    // podpis po stronie dalszej od pionowej osi (lewy tył): przy szczycie w lewej połowie — na prawo od pręta
    const right = pk[0] < (HILL.x0 + HILL.x1) / 2 + 1;
    if (h.peakText && h.top) labels.push({ key: 'szczyt', pos: [pk[0], peakH + 0.9, pk[2] - 0.3], text: h.peakText, style: 'value', anchor: 'bottom', tags: ['szczyt'] });
    else if (h.peakText) labels.push({ key: 'szczyt', pos: [pk[0] + (right ? 0.15 : -0.15), peakH + 0.9, pk[2]], text: h.peakText, style: 'value', anchor: right ? 'left' : 'right', tags: ['szczyt'] });
  }
  if (h.path && h.path.length > 0) {
    series.push({
      key: 'droga',
      points: h.path.map(([a, b]) => [ax(a), height(h.f(a, b)) + 0.12, bz(b)] as Vec3),
      color: 'orange',
      width: 2.5,
      tags: ['wspinaczka'],
    });
  }
  if (h.cand) {
    const [a, b] = h.cand;
    const p: Vec3 = [ax(a), height(h.f(a, b)) + 0.22, bz(b)];
    blocks.push({ key: 'kandydat', pos: p, size: 0.45, color: 'orange', tags: ['kandydat'], info: h.candText ?? '' });
    if (h.candText) labels.push({ key: 'kandydat', pos: [p[0], p[1] + 0.45, p[2]], text: h.candText, style: 'value', color: 'orange', anchor: 'bottom', tags: ['kandydat'] });
  }
  const llDom: [number, number] = [h.peakLL - CLIP, h.peakLL];
  const llTicks = niceTicks(llDom[0], llDom[1], 3)
    .filter((v) => v >= llDom[0] && v <= llDom[1])
    .map((v) => ({ t: (v - llDom[0]) / CLIP, label: fmtInt(v) }));
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [0, -0.01, (HILL.z0 + HILL.z1) / 2], size: [HILL.x1 - HILL.x0, HILL.z0 - HILL.z1], normal: 'y', color: 'floor', opacity: 0.6 },
    { kind: 'axis', id: 'os-a', from: [HILL.x0, 0, HILL.z0], to: [HILL.x1, 0, HILL.z0], ticks: axisTicks(h.ra, 6, h.fmtA), title: h.aTitle, tickDir: [0, 0, 1] },
    { kind: 'axis', id: 'os-b', from: [HILL.x1, 0, HILL.z0], to: [HILL.x1, 0, HILL.z1], ticks: axisTicks(h.rb, 4, h.fmtB), title: h.bTitle, tickDir: [1, 0, 0] },
    {
      kind: 'axis',
      id: 'os-ll3',
      from: [HILL.x0, 0, HILL.z1],
      to: [HILL.x0, HILL.h * grow + 1e-3, HILL.z1],
      ticks: grow > 0.05 && !h.top ? llTicks : [],
      title: 'log-wiarygodność',
      tickDir: [-1, 0, 0],
      opacity: h.top ? 0 : grow,
    },
    { kind: 'lines', id: 'wzgorze', series },
    { kind: 'blocks', id: 'kulka', shape: 'sphere', items: blocks },
  ];
  labels.push({ key: 'uciete', pos: [HILL.x0 + 0.25, 0.05, HILL.z1 - 0.35], text: `niżej niż szczyt − ${fmtInt(CLIP)}: ucięte`, style: 'muted', anchor: 'left', opacity: h.top ? 0 : grow });
  return { actors, labels };
}

/** Wzgórze rozkładu normalnego (średnia × odchylenie) w zakresach suwaków lekcji. */
export const NORMAL_AXES = { ra: MEAN_RANGE, rb: SD_RANGE, aTitle: 'średnia kandydata (ms)', bTitle: 'odchylenie kandydata (ms)', fmtA: fmtInt, fmtB: (v: number) => fmtNum(v, 1) };
