/**
 * Lekcja 6.8 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena główna (kamera przestrzenna, ok. 30° nad poziomem): trzy warstwy w głąb.
 *   przód  (z = Z_SAMPLE) — nasza próba: szare klocki jako wykres kropkowy na osi 0–80 min (koszyk „80+” na końcu);
 *   środek (z = Z_DRAW)   — jedno losowanie: każda sesja ma swoje miejsce (ta sama kolumna co z przodu, rząd w głąb
 *                           = piętro z przodu); wylosowana k razy — słupek z k niebieskich klocków; niewylosowana — pusty ślad;
 *   tył    (z = Z_RESULT) — wyniki: pomarańczowe klocki, histogram na własnej osi miary (np. mediana 0–30 min).
 * Zestaw aktorów jest zawsze ten sam (puste, gdy nic nie ma) — przejścia między krokami są płynne.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { LONG_MIN, PCT, type Measure } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const losowan = (n: number): string => fmtCount(n, 'losowanie', 'losowania', 'losowań');
export const wynikow = (n: number): string => fmtCount(n, 'wynik', 'wyniki', 'wyników');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
/** „1 różna sesja”, „23 różne sesje”, „27 różnych sesji”. */
export const rozneSesje = (n: number): string => fmtCount(n, 'różna sesja', 'różne sesje', 'różnych sesji');
/** „przy 40 sesjach”, „przy 1 sesji”. */
export const przySesjach = (n: number): string => (n === 1 ? `${fmtInt(n)} sesji` : `${fmtInt(n)} sesjach`);
/** Minuty z dwoma miejscami: „11,25 min”. */
export const minutes = (x: number, d = 2): string => `${fmtFixed(x, d)} min`;

export interface MeasureText {
  /** „mediana”, „90. percentyl”, „odsetek sesji dłuższych niż 30 min”, „średnia”, „odchylenie standardowe”. */
  name: string;
  /** Krótka nazwa do podpisów: „mediana”, „p90”, „odsetek > 30 min”. */
  short: string;
  /** Dopełniacz l. mn.: „histogram median”. */
  genPl: string;
  /** Mianownik l. mn. do tytułu wyników: „mediany z 10 000 losowań”. */
  plural: string;
  /** Linijka „policz” w kodzie Pythona. */
  code: string;
}

export const MEASURE_TEXT: Record<Measure, MeasureText> = {
  median: { name: 'mediana', short: 'mediana', genPl: 'median', plural: 'mediany', code: 'np.median(x[idx], axis=1)' },
  p90: { name: `${fmtInt(PCT)}. percentyl`, short: `p${fmtInt(PCT)}`, genPl: `${fmtInt(PCT)}. percentyli`, plural: `p${fmtInt(PCT)}`, code: `np.percentile(x[idx], ${PCT}, axis=1)` },
  share: { name: `odsetek sesji dłuższych niż ${fmtInt(LONG_MIN)} min`, short: `odsetek > ${fmtInt(LONG_MIN)} min`, genPl: 'odsetków', plural: 'odsetki', code: 'np.mean(x[idx] > 30, axis=1)' },
  mean: { name: 'średnia', short: 'średnia', genPl: 'średnich', plural: 'średnie', code: 'np.mean(x[idx], axis=1)' },
  sd: { name: 'odchylenie standardowe', short: 'odchylenie', genPl: 'odchyleń', plural: 'odchylenia', code: 'np.std(x[idx], axis=1, ddof=1)' },
};

/** Jednostka miary: odsetek w procentach, reszta w minutach. */
export const unitOf = (m: Measure): string => (m === 'share' ? '%' : 'min');
/** Wartość miary z jednostką: „11,25 min” albo „15,0%”. */
export const valText = (m: Measure, v: number): string => (m === 'share' ? fmtPct(v / 100, 1) : minutes(v));
/** Sama liczba (bez jednostki) z tą samą liczbą miejsc co valText. */
export const numText = (m: Measure, v: number): string => fmtFixed(v, m === 'share' ? 1 : 2);
/** Miejsca po przecinku dla miary. */
export const digitsOf = (m: Measure): number => (m === 'share' ? 1 : 2);

// ───────────────────────────── układ ─────────────────────────────

export const X0 = -9;
export const X1 = 9;
export const Z_SAMPLE = 7.5;
export const Z_DRAW = 0;
export const Z_RESULT = -8.5;
/** Oś długości sesji (min); dłuższe stoją w ostatniej kolumnie „80+”. */
export const AXIS: [number, number] = [0, 80];
export const SAMPLE_H = 2.4;
export const DRAW_H = 2.0;
export const RESULT_H = 3.0;
const MAX_STACK = 18;
const PITCH = 0.32;
/** Najwięcej miejsca w głąb na rzędy środkowej warstwy. */
const DRAW_DEPTH = 2.6;
const BLOCK = 0.28;

export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [0, 21, 23], target: [0, 1, -0.8], fov: 40, viewWidth: 21.5 };

export type Domain = [number, number];

/** Oś wyników dla miary: zakres i szerokość koszyka. */
export const RESULT_AXIS: Record<Measure, { domain: Domain; bin: number }> = {
  median: { domain: [0, 30], bin: 0.5 },
  mean: { domain: [0, 40], bin: 0.5 },
  p90: { domain: [0, 80], bin: 2 },
  share: { domain: [0, 60], bin: 2.5 },
  sd: { domain: [0, 60], bin: 1 },
};

export const xScale = (domain: Domain) => linearScale(domain, [X0, X1]);
const xs = xScale(AXIS);
const clampAxis = (v: number): number => Math.min(AXIS[1], Math.max(AXIS[0], v));

/** Podziałka osi długości: 0, 10, …, 70 i „80+”. */
export function durationTicks(): AxisTick[] {
  return axisTicks(AXIS, 9, (v) => fmtNum(v)).map((t) => (t.t >= 0.999 ? { t: t.t, label: `${fmtNum(AXIS[1])}+` } : t));
}

// ───────────────────────────── przód: próba ─────────────────────────────

export interface DotLayout {
  /** Kolumna (x) i piętro każdej sesji. */
  x: Float64Array;
  rank: Uint8Array;
  rise: number;
  size: number;
  /** Odstęp rzędów w głąb w środkowej warstwie. */
  zPitch: number;
}

const dotCache = new WeakMap<ArrayLike<number>, DotLayout>();

/** Wykres kropkowy próby: kolumny szerokości klocka; w kolumnie sesje od najkrótszej. Liczone raz na tablicę. */
export function dotLayout(values: ArrayLike<number>): DotLayout {
  const hit = dotCache.get(values);
  if (hit) return hit;
  const n = values.length;
  const col = (v: number): number => Math.round((xs(clampAxis(v)) - X0) / PITCH);
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
  const counts = new Map<number, number>();
  const rank = new Uint8Array(n);
  const x = new Float64Array(n);
  for (const i of order) {
    const c = col(values[i]);
    const r = counts.get(c) ?? 0;
    counts.set(c, r + 1);
    rank[i] = r;
    x[i] = X0 + c * PITCH;
  }
  const tallest = Math.max(1, ...counts.values());
  const rise = Math.min(PITCH, SAMPLE_H / tallest);
  const out = { x, rank, rise, size: Math.min(BLOCK, rise / 1.08), zPitch: Math.min(PITCH, DRAW_DEPTH / tallest) };
  dotCache.set(values, out);
  return out;
}

const sampleInfo = (i: number, v: number): string => `sesja ${fmtInt(i + 1)}: ${fmtNum(v, 1)} min`;

const sampleCache = new WeakMap<ArrayLike<number>, BlockItem[]>();

/** Szare klocki próby (z przodu). */
export function sampleBlocks(values: ArrayLike<number>): BlockItem[] {
  const hit = sampleCache.get(values);
  if (hit) return hit;
  const L = dotLayout(values);
  const out: BlockItem[] = [];
  for (let i = 0; i < values.length; i++) {
    out.push({ key: `s${i}`, pos: [L.x[i], L.size / 2 + L.rank[i] * L.rise, Z_SAMPLE], size: L.size, color: 'neutral', tags: ['proba'], info: sampleInfo(i, values[i]) });
  }
  sampleCache.set(values, out);
  return out;
}

/** Miejsce sesji i w środkowej warstwie (podstawa słupka). */
export function drawSpot(values: ArrayLike<number>, i: number): Vec3 {
  const L = dotLayout(values);
  return [L.x[i], 0, Z_DRAW - L.rank[i] * L.zPitch];
}

/** Wysokość jednego klocka w słupku losowania. */
export const DRAW_RISE = 0.3;

/**
 * Środkowa warstwa: puste ślady wszystkich sesji i słupki wylosowanych. `hits[i]` — ile razy sesja i trafiła;
 * `partial` (animacja) — ile klocków już stoi (kolejność losowania z `order`).
 */
export function drawBlocks(values: ArrayLike<number>, hits: ArrayLike<number> | null, opts: { glowRepeats?: boolean } = {}): BlockItem[] {
  const L = dotLayout(values);
  const out: BlockItem[] = [];
  for (let i = 0; i < values.length; i++) {
    const [x, , z] = drawSpot(values, i);
    out.push({ key: `f${i}`, pos: [x, 0.01, z], size: [L.size, 0.02, L.size], color: 'neutral', opacity: 0.45, tags: ['slad'], info: `${sampleInfo(i, values[i])} — miejsce w losowaniu` });
  }
  if (!hits) return out;
  for (let i = 0; i < values.length; i++) {
    const [x, , z] = drawSpot(values, i);
    const h = hits[i];
    for (let c = 0; c < h; c++) {
      out.push({
        key: `d${i}-${c}`,
        pos: [x, L.size / 2 + c * DRAW_RISE, z],
        size: L.size,
        color: 'blue',
        tags: ['losowanie'],
        glow: !!opts.glowRepeats && h > 1 && c === h - 1,
        info: `${sampleInfo(i, values[i])} — w losowaniu ${fmtCount(h, 'raz', 'razy', 'razy')}`,
      });
    }
  }
  return out;
}

// ───────────────────────────── tył: wyniki ─────────────────────────────

/** Numer koszyka (od lewego końca osi), wartości spoza osi — do skrajnego koszyka. */
export function binOf(v: number, domain: Domain, bin: number): number {
  const last = Math.round((domain[1] - domain[0]) / bin) - 1;
  return Math.min(last, Math.max(0, Math.floor((v - domain[0]) / bin + 1e-9)));
}

export function binCounts(values: ArrayLike<number>, count: number, domain: Domain, bin: number): Uint32Array {
  const nb = Math.round((domain[1] - domain[0]) / bin);
  const out = new Uint32Array(nb);
  const n = Math.min(count, values.length);
  for (let i = 0; i < n; i++) out[binOf(values[i], domain, bin)]++;
  return out;
}

/** Ile wyników na klocek, żeby najwyższy stos miał najwyżej MAX_STACK klocków. */
export function resultUnit(peak: number): number {
  for (const u of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) if (peak / u <= MAX_STACK) return u;
  return 10_000;
}

const hgtOf = (domain: Domain, bin: number): number => {
  const nb = Math.round((domain[1] - domain[0]) / bin);
  const w = ((X1 - X0) / nb) * 0.86;
  return Math.min(w * 1.4, RESULT_H / MAX_STACK);
};

export function resultBlocks(
  counts: Uint32Array,
  m: Measure,
  unit: number,
  inside: ((center: number) => boolean) | null,
): BlockItem[] {
  const { domain, bin } = RESULT_AXIS[m];
  const x = xScale(domain);
  const nb = counts.length;
  const w = ((X1 - X0) / nb) * 0.86;
  const hgt = hgtOf(domain, bin);
  const pitch = hgt * 1.08;
  const u = unitOf(m);
  const items: BlockItem[] = [];
  const range = (b: number): string => `od ${fmtNum(domain[0] + b * bin, 2)} do ${fmtNum(domain[0] + (b + 1) * bin, 2)} ${u}`;
  for (let b = 0; b < nb; b++) {
    const c = counts[b];
    if (c === 0) continue;
    const center = domain[0] + (b + 0.5) * bin;
    const color: Color = inside && !inside(center) ? 'orangeSoft' : 'orange';
    const full = Math.floor(c / unit);
    const rest = c - full * unit;
    const cx = x(center);
    for (let k = 0; k < full; k++) {
      items.push({ key: `r${b}-${k}`, pos: [cx, hgt / 2 + k * pitch, Z_RESULT], size: [w, hgt, w], color, tags: ['wyniki'], info: `${wynikow(unit)}: ${range(b)}` });
    }
    if (rest > 0) {
      const h = Math.max(0.04, (hgt * rest) / unit);
      items.push({ key: `r${b}-${full}`, pos: [cx, full * pitch + h / 2, Z_RESULT], size: [w, h, w], color, tags: ['wyniki'], info: `${fmtInt(rest)} z ${fmtInt(unit)} wyników na klocek: ${range(b)}` });
    }
  }
  return items;
}

/** Cienki, półprzezroczysty histogram wyników maszyny z lekcji 6.1 — ta sama skala co klocki bootstrapu. */
export function machineBlocks(counts: Uint32Array | null, m: Measure, unit: number, opacity = 0.4): BlockItem[] {
  if (!counts) return [];
  const { domain, bin } = RESULT_AXIS[m];
  const x = xScale(domain);
  const nb = counts.length;
  const w = ((X1 - X0) / nb) * 0.86;
  const pitch = hgtOf(domain, bin) * 1.08;
  const out: BlockItem[] = [];
  for (let b = 0; b < nb; b++) {
    if (counts[b] === 0) continue;
    const h = (counts[b] / unit) * pitch;
    out.push({ key: `m${b}`, pos: [x(domain[0] + (b + 0.5) * bin), h / 2, Z_RESULT - 0.55], size: [w, h, 0.12], color: 'neutral', opacity, tags: ['maszyna'], info: `${fmtInt(counts[b])} nowych prób z prawdziwego rozkładu` });
  }
  return out;
}

// ───────────────────────────── cała scena ─────────────────────────────

export interface MainOptions {
  sample: ArrayLike<number>;
  sampleTitle: string;
  /** Przerywana kreska mediany próby z przodu (i z tyłu, gdy `back`). */
  sampleMedian: { value: number; text: string; back: boolean } | null;
  /** Środek: ile razy trafiła każda sesja (null — pusto) i jej klocki (gdy już ułożone, np. w animacji). */
  draw: { hits: ArrayLike<number> | null; blocks?: BlockItem[]; title: string; mark: { value: number; text: string; opacity?: number } | null };
  results: { values: ArrayLike<number>; count: number; measure: Measure; title: string; unit: number };
  /** Granice przedziału (koszyki poza — jaśniejsze) z podpisem. */
  interval?: { lo: number; hi: number; text: string } | null;
  /** Klamra odchylenia wyników wokół ich środka. */
  spread?: { center: number; half: number; text: string } | null;
  /** Maszyna z 6.1: półprzezroczysty histogram i prawdziwa wartość miary. */
  machine?: { values: ArrayLike<number>; truth: number; truthText: string } | null;
  caption: string;
  camera?: CameraSpec;
}

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'value', ...extra });

/** Podpis przy kresce: w prawo, a gdy się nie mieści (ok. 0,27 jednostki na znak) — w lewo. */
function sideLabel(key: string, x: number, y: number, z: number, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  const right = x + 0.15 + text.length * 0.27 <= X1 + 0.6;
  return label(key, [right ? x + 0.15 : x - 0.15, y, z], text, { anchor: right ? 'left' : 'right', ...extra });
}

export function mainScene(o: MainOptions): { camera: CameraSpec; actors: ActorSpec[]; caption: string } {
  const m = o.results.measure;
  const ax = RESULT_AXIS[m];
  const xr = xScale(ax.domain);
  const counts = binCounts(o.results.values, o.results.count, ax.domain, ax.bin);
  const inside = o.interval ? (c: number) => c >= o.interval!.lo - ax.bin / 2 && c <= o.interval!.hi + ax.bin / 2 : null;
  const lines: LineSeries[] = [{ key: 'podstawa-losowania', points: [[X0, 0, Z_DRAW + 0.3], [X1, 0, Z_DRAW + 0.3]], color: 'grid', width: 1.5 }];
  const labels: LabelItem[] = [
    label('tytul-proba', [X0, SAMPLE_H + 0.6, Z_SAMPLE], o.sampleTitle, { style: 'title', anchor: 'left', tags: ['proba'], keepLit: true }),
    label('tytul-losowanie', [X0, DRAW_H + 0.3, Z_DRAW], o.draw.title, { style: 'title', anchor: 'left', tags: ['losowanie'], keepLit: true }),
    label('tytul-wyniki', [X0, RESULT_H + 1.4, Z_RESULT], o.results.title, { style: 'title', anchor: 'left', tags: ['wyniki'], keepLit: true }),
  ];
  if (o.results.count > 0) labels.push(label('jednostka', [X1, RESULT_H + 1.4, Z_RESULT], o.results.unit === 1 ? 'klocek = 1 wynik' : `klocek = ${wynikow(o.results.unit)}`, { style: 'muted', anchor: 'right', tags: ['wyniki'] }));
  if (o.sampleMedian) {
    const xm = xs(o.sampleMedian.value);
    lines.push({ key: 'mediana-proby', points: [[xm, 0, Z_SAMPLE + 0.4], [xm, SAMPLE_H + 0.15, Z_SAMPLE + 0.4]], color: 'ink', width: 2.5, dashed: true, tags: ['mediana-proby'] });
    labels.push(sideLabel('mediana-proby', xm, SAMPLE_H + 0.15, Z_SAMPLE + 0.4, o.sampleMedian.text, { tags: ['mediana-proby'] }));
    if (o.sampleMedian.back) {
      const xb = xr(o.sampleMedian.value);
      lines.push({ key: 'mediana-proby-tyl', points: [[xb, 0, Z_RESULT + 0.45], [xb, RESULT_H + 0.2, Z_RESULT + 0.45]], color: 'ink', width: 2.5, dashed: true, tags: ['mediana-proby'] });
    }
  }
  if (o.draw.mark) {
    const xm = xs(o.draw.mark.value);
    const op = o.draw.mark.opacity ?? 1;
    lines.push({ key: 'mediana-losowania', points: [[xm, 0, Z_DRAW + 0.35], [xm, DRAW_H - 0.3, Z_DRAW + 0.35]], color: 'orange', width: 3.5, opacity: op, tags: ['mediana-losowania'] });
    labels.push(sideLabel('mediana-losowania', xm, DRAW_H - 0.3, Z_DRAW + 0.35, o.draw.mark.text, { color: 'orange', opacity: op, tags: ['mediana-losowania'] }));
  }
  if (o.interval) {
    const a = xr(o.interval.lo);
    const b = xr(o.interval.hi);
    const y = RESULT_H + 0.35;
    lines.push(
      { key: 'przedzial', points: [[a, y, Z_RESULT + 0.5], [b, y, Z_RESULT + 0.5]], color: 'orange', width: 3.5, tags: ['granice'] },
      { key: 'przedzial-l', points: [[a, 0, Z_RESULT + 0.5], [a, y, Z_RESULT + 0.5]], color: 'orange', width: 2, tags: ['granice'] },
      { key: 'przedzial-p', points: [[b, 0, Z_RESULT + 0.5], [b, y, Z_RESULT + 0.5]], color: 'orange', width: 2, tags: ['granice'] },
    );
    labels.push(sideLabel('przedzial', b, y, Z_RESULT + 0.5, o.interval.text, { color: 'orange', tags: ['granice'] }));
  }
  if (o.spread) {
    const a = xr(o.spread.center - o.spread.half);
    const b = xr(o.spread.center + o.spread.half);
    const y = RESULT_H * 0.45;
    lines.push(
      { key: 'odchylenie', points: [[a, y, Z_RESULT + 0.6], [b, y, Z_RESULT + 0.6]], color: 'ink', width: 3, tags: ['odchylenie'] },
      { key: 'odchylenie-l', points: [[a, y - 0.2, Z_RESULT + 0.6], [a, y + 0.2, Z_RESULT + 0.6]], color: 'ink', width: 2, tags: ['odchylenie'] },
      { key: 'odchylenie-p', points: [[b, y - 0.2, Z_RESULT + 0.6], [b, y + 0.2, Z_RESULT + 0.6]], color: 'ink', width: 2, tags: ['odchylenie'] },
    );
    labels.push(sideLabel('odchylenie', b + 0.1, y, Z_RESULT + 0.6, o.spread.text, { tags: ['odchylenie'] }));
  }
  let machine: BlockItem[] = [];
  if (o.machine) {
    machine = machineBlocks(binCounts(o.machine.values, o.machine.values.length, ax.domain, ax.bin), m, o.results.unit);
    const xt = xr(o.machine.truth);
    lines.push({ key: 'prawda', points: [[xt, 0, Z_RESULT - 0.6], [xt, RESULT_H + 0.2, Z_RESULT - 0.6]], color: 'neutral', width: 2.5, dashed: true, tags: ['maszyna'] });
    labels.push(sideLabel('prawda', xt, -0.75, Z_RESULT - 0.6, o.machine.truthText, { color: 'neutral', tags: ['maszyna'] }));
  }
  const resTicks = axisTicks(ax.domain, 7, (v) => fmtNum(v));
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [0, -0.02, -0.4], size: [X1 - X0 + 2, 19.5], normal: 'y', color: 'floor', opacity: 0.6 },
    { kind: 'blocks', id: 'maszyna', shape: 'box', items: machine },
    { kind: 'blocks', id: 'proba', shape: 'box', items: sampleBlocks(o.sample) },
    { kind: 'blocks', id: 'losowanie', shape: 'box', items: o.draw.blocks ?? drawBlocks(o.sample, o.draw.hits) },
    { kind: 'blocks', id: 'wyniki', shape: 'box', items: resultBlocks(counts, m, o.results.unit, inside) },
    { kind: 'axis', id: 'os', from: [X0, 0, Z_SAMPLE + 0.9], to: [X1, 0, Z_SAMPLE + 0.9], ticks: durationTicks(), title: 'długość sesji (min)' },
    { kind: 'axis', id: 'os-wynikow', from: [X0, 0, Z_RESULT + 0.75], to: [X1, 0, Z_RESULT + 0.75], ticks: resTicks },
    { kind: 'lines', id: 'kreski', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: o.camera ?? CAM_MAIN, actors, caption: o.caption };
}

/** Jednostka klocka dla pełnego zestawu wyników (stała w trakcie animacji). */
export function unitFor(values: ArrayLike<number>, m: Measure): number {
  const ax = RESULT_AXIS[m];
  const c = binCounts(values, values.length, ax.domain, ax.bin);
  let peak = 1;
  for (let b = 0; b < c.length; b++) peak = Math.max(peak, c[b]);
  return resultUnit(peak);
}

// ───────────────────────────── sceny płaskie (pułapki, zadania) ─────────────────────────────

export const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0.4, 0], viewHeight: 11, viewWidth: 21 };
export const HX0 = -8.5;
export const HX1 = 8.5;

export interface FlatHistOptions {
  id: string;
  values: ArrayLike<number>;
  domain: Domain;
  bin: number;
  y0: number;
  height: number;
  color: (center: number) => Color;
  tag: string;
  unit: string;
  /** Wysokość najwyższego słupka w liczbie wyników (wspólna skala kilku histogramów). */
  peak?: number;
}

/** Histogram płaski: jeden prostopadłościan na koszyk. */
export function flatHist(o: FlatHistOptions): BlockItem[] {
  const counts = binCounts(o.values, o.values.length, o.domain, o.bin);
  const peak = o.peak ?? Math.max(1, ...counts);
  const x = linearScale(o.domain, [HX0, HX1]);
  const w = ((HX1 - HX0) / counts.length) * 0.9;
  const out: BlockItem[] = [];
  for (let b = 0; b < counts.length; b++) {
    const c = counts[b];
    const lo = o.domain[0] + b * o.bin;
    const h = Math.max(0.001, (o.height * c) / peak);
    out.push({ key: `${o.id}${b}`, pos: [x(lo + o.bin / 2), o.y0 + h / 2, 0], size: [w, h, 0.3], color: o.color(lo + o.bin / 2), opacity: c > 0 ? 1 : 0, tags: [o.tag], info: `${wynikow(c)} od ${fmtNum(lo, 2)} do ${fmtNum(lo + o.bin, 2)} ${o.unit}` });
  }
  return out;
}

export function flatAxis(id: string, domain: Domain, y: number, title?: string, count = 9): ActorSpec {
  return { kind: 'axis', id, from: [HX0, y, 0], to: [HX1, y, 0], ticks: axisTicks(domain, count, (v) => fmtNum(v, 2)), ...(title ? { title } : {}) };
}

/** Klamra pozioma z dwiema kreskami na końcach. */
export function bracket(key: string, x0: number, x1: number, y: number, color: Color, tag: string, z = 0.3): LineSeries[] {
  return [
    { key, points: [[x0, y, z], [x1, y, z]], color, width: 3, tags: [tag] },
    { key: `${key}-l`, points: [[x0, y - 0.2, z], [x0, y + 0.2, z]], color, width: 2, tags: [tag] },
    { key: `${key}-p`, points: [[x1, y - 0.2, z], [x1, y + 0.2, z]], color, width: 2, tags: [tag] },
  ];
}
