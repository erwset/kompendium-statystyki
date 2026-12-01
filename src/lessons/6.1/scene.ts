/**
 * Lekcja 6.1 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena główna (kamera przestrzenna, ok. 30° nad poziomem): trzy warstwy w głąb na wspólnej osi x.
 *   przód  (z = Z_POP)    — populacja: 2 000 szarych klocków-plasterków ułożonych w histogram (koszyk 0,5 ms);
 *   środek (z = Z_SAMPLE) — bieżąca próba: niebieskie klocki jako wykres kropkowy, pomarańczowa kreska średniej;
 *   tył    (z = Z_RESULT) — wyniki z prób: pomarańczowe klocki (koszyk 0,25 ms; przy wielu próbach klocek = k wyników).
 * Zestaw aktorów jest zawsze ten sam (puste, gdy nic nie ma) — przejścia między krokami są płynne.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { HARDWARE } from '../../world';
import { PCT, type Measure, type PopKind } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
/** Dopełniacz: „z 25 sesji”, „z 4 sesji”, „z 1 sesji”. */
export const zSesji = (n: number): string => `${fmtInt(n)} sesji`;
/** „przy 25 sesjach”, „przy 1 sesji”. */
export const przySesjach = (n: number): string => (n === 1 ? `${fmtInt(n)} sesji` : `${fmtInt(n)} sesjach`);
/** Milisekundy z dwoma miejscami: „19,90 ms”. */
export const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;

export interface MeasureText {
  /** „średnia”, „mediana”, „90. percentyl”, „odsetek powyżej progu”. */
  name: string;
  /** Formy przy liczbie wyników: [1, 2–4, 5+]. */
  forms: [string, string, string];
  /** Dopełniacz l. mn.: „rozkład średnich”. */
  genPl: string;
}

export const MEASURE_TEXT: Record<Measure, MeasureText> = {
  mean: { name: 'średnia', forms: ['średnia', 'średnie', 'średnich'], genPl: 'średnich' },
  median: { name: 'mediana', forms: ['mediana', 'mediany', 'median'], genPl: 'median' },
  p90: { name: `${fmtInt(PCT)}. percentyl`, forms: [`${fmtInt(PCT)}. percentyl`, `${fmtInt(PCT)}. percentyle`, `${fmtInt(PCT)}. percentyli`], genPl: `${fmtInt(PCT)}. percentyli` },
  share: { name: 'odsetek sesji ponad progiem', forms: ['odsetek', 'odsetki', 'odsetków'], genPl: 'odsetków' },
};

export const resultsCount = (n: number, m: Measure): string => fmtCount(n, ...MEASURE_TEXT[m].forms);

/** Jednostka wartości populacji. */
export const UNIT: Record<PopKind, string> = { arena: 'ms', mocny: 'ms', dlugosc: 'min' };

// ───────────────────────────── układ ─────────────────────────────

export const X0 = -9;
export const X1 = 9;
export const Z_POP = 7;
export const Z_SAMPLE = 0;
export const Z_RESULT = -8.5;
/** Najwyższy słupek populacji, najwyższy stos próby i wyników (jednostki sceny). */
export const POP_H = 3.2;
export const SAMPLE_H = 2.2;
export const RESULT_H = 3.0;
/** Najwięcej klocków w stosie wyników (powyżej — klocek oznacza kilka wyników). */
const MAX_STACK = 14;

export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [0, 17.5, 27], target: [0, 1.6, 0], fov: 40, viewWidth: 21.5 };

export type Domain = [number, number];

export const xScale = (domain: Domain) => linearScale(domain, [X0, X1]);

// ───────────────────────────── przód: populacja ─────────────────────────────

/** Numer koszyka (od lewego końca osi), wartości spoza osi — do skrajnego koszyka. */
export function binOf(v: number, domain: Domain, bin: number): number {
  const last = Math.round((domain[1] - domain[0]) / bin) - 1;
  return Math.min(last, Math.max(0, Math.floor((v - domain[0]) / bin + 1e-9)));
}

export interface PopLayout {
  pos: Vec3[];
  size: Vec3;
}

const popCache = new WeakMap<object, Map<string, PopLayout>>();

/** Położenia klocków populacji: w każdym koszyku stos płaskich klocków, najwyższy stos ma POP_H. Liczone raz na tablicę. */
export function popLayout(values: Float64Array, domain: Domain, bin: number): PopLayout {
  const key = `${domain[0]}|${domain[1]}|${bin}`;
  let byKey = popCache.get(values);
  if (!byKey) {
    byKey = new Map();
    popCache.set(values, byKey);
  }
  const hit = byKey.get(key);
  if (hit) return hit;
  const x = xScale(domain);
  const nb = Math.round((domain[1] - domain[0]) / bin);
  const counts = new Uint32Array(nb);
  for (let i = 0; i < values.length; i++) counts[binOf(values[i], domain, bin)]++;
  const peak = Math.max(1, ...counts);
  const h = POP_H / peak;
  const w = ((X1 - X0) / nb) * 0.88;
  const rank = new Uint32Array(nb);
  const pos: Vec3[] = new Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const b = binOf(values[i], domain, bin);
    pos[i] = [x(domain[0] + (b + 0.5) * bin), h * (rank[b] + 0.5), Z_POP];
    rank[b]++;
  }
  const out = { pos, size: [w, h * 0.9, w] as Vec3 };
  byKey.set(key, out);
  return out;
}

const HW_NAME = (k: number): string => HARDWARE[k]?.name ?? '';

export function popInfo(kind: PopKind, i: number, v: number, hw: number): string {
  if (kind === 'dlugosc') return `sesja ${fmtInt(i + 1)}: ${fmtNum(v, 1)} min`;
  return `sesja ${fmtInt(i + 1)}: ${fmtNum(v, 1)} ms, sprzęt ${HW_NAME(hw)}`;
}

const baseCache = new WeakMap<object, Map<string, BlockItem[]>>();

/** Szare klocki populacji — liczone raz na tablicę wartości i układ osi (klatki animacji tylko podmieniają kilka). */
function basePopBlocks(kind: PopKind, values: Float64Array, hw: Uint8Array, domain: Domain, bin: number): BlockItem[] {
  const key = `${kind}|${domain[0]}|${domain[1]}|${bin}`;
  let byKey = baseCache.get(values);
  if (!byKey) {
    byKey = new Map();
    baseCache.set(values, byKey);
  }
  const hit = byKey.get(key);
  if (hit) return hit;
  const L = popLayout(values, domain, bin);
  const out: BlockItem[] = new Array(values.length);
  for (let i = 0; i < values.length; i++) {
    out[i] = { key: `p${i}`, pos: L.pos[i], size: L.size, color: 'neutral', tags: ['populacja'], info: popInfo(kind, i, values[i], hw[i]) };
  }
  byKey.set(key, out);
  return out;
}

/** Klocki populacji; sesje z `inSample` — niebieskie. */
export function popBlocks(kind: PopKind, values: Float64Array, hw: Uint8Array, domain: Domain, bin: number, inSample: ReadonlySet<number>): BlockItem[] {
  const base = basePopBlocks(kind, values, hw, domain, bin);
  if (inSample.size === 0) return base;
  const out = base.slice();
  for (const i of inSample) {
    const b = base[i];
    out[i] = { ...b, color: 'blue', tags: ['populacja', 'w-probie'], info: `${b.info} — w bieżącej próbie` };
  }
  return out;
}

// ───────────────────────────── środek: próba ─────────────────────────────

/** Wykres kropkowy próby: kolumny szerokości klocka, klocki z jednej kolumny jeden na drugim. */
export function sampleDots(values: ArrayLike<number>, domain: Domain): { pos: Vec3[]; size: number } {
  const x = xScale(domain);
  const block = 0.3;
  const pitch = block * 1.08;
  const col = (v: number): number => Math.round((x(v) - X0) / pitch);
  const counts = new Map<number, number>();
  let tallest = 1;
  for (let i = 0; i < values.length; i++) {
    const c = (counts.get(col(values[i])) ?? 0) + 1;
    counts.set(col(values[i]), c);
    tallest = Math.max(tallest, c);
  }
  const rise = Math.min(pitch, SAMPLE_H / tallest);
  const size = Math.min(block, rise / 1.06);
  const rank = new Map<number, number>();
  const pos: Vec3[] = [];
  for (let i = 0; i < values.length; i++) {
    const c = col(values[i]);
    const r = rank.get(c) ?? 0;
    rank.set(c, r + 1);
    pos.push([X0 + c * pitch, size / 2 + r * rise, Z_SAMPLE]);
  }
  return { pos, size };
}

export function sampleBlocks(values: ArrayLike<number>, popIdx: ArrayLike<number>, domain: Domain, unit: string): BlockItem[] {
  const d = sampleDots(values, domain);
  const out: BlockItem[] = [];
  for (let k = 0; k < values.length; k++) {
    out.push({ key: `m${k}`, pos: d.pos[k], size: d.size, color: 'blue', tags: ['proba'], info: `sesja ${fmtInt(popIdx[k] + 1)} w próbie: ${fmtNum(values[k], 1)} ${unit}` });
  }
  return out;
}

// ───────────────────────────── tył: wyniki z prób ─────────────────────────────

/** Ile wyników na klocek, żeby najwyższy stos miał najwyżej MAX_STACK klocków. */
export function resultUnit(peak: number): number {
  for (const u of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) if (peak / u <= MAX_STACK) return u;
  return 2000;
}

export function resultBlocks(values: ArrayLike<number>, count: number, domain: Domain, bin: number, unitName: string, unit?: number): { items: BlockItem[]; unit: number } {
  const x = xScale(domain);
  const nb = Math.round((domain[1] - domain[0]) / bin);
  const counts = new Uint32Array(nb);
  const n = Math.min(count, values.length);
  for (let i = 0; i < n; i++) counts[binOf(values[i], domain, bin)]++;
  let peak = 1;
  for (let b = 0; b < nb; b++) peak = Math.max(peak, counts[b]);
  const u = unit ?? resultUnit(peak);
  const w = ((X1 - X0) / nb) * 0.86;
  const hgt = Math.min(w * 1.4, RESULT_H / MAX_STACK);
  const pitch = hgt * 1.08;
  const items: BlockItem[] = [];
  const range = (b: number): string => `od ${fmtNum(domain[0] + b * bin, 2)} do ${fmtNum(domain[0] + (b + 1) * bin, 2)} ${unitName}`;
  for (let b = 0; b < nb; b++) {
    const c = counts[b];
    if (c === 0) continue;
    const full = Math.floor(c / u);
    const rest = c - full * u;
    const cx = x(domain[0] + (b + 0.5) * bin);
    for (let k = 0; k < full; k++) {
      items.push({ key: `r${b}-${k}`, pos: [cx, hgt / 2 + k * pitch, Z_RESULT], size: [w, hgt, w], color: 'orange', tags: ['wyniki'], info: `${fmtInt(u)} ${u === 1 ? 'wynik' : 'wyników'}: ${range(b)}` });
    }
    if (rest > 0) {
      const h = Math.max(0.04, (hgt * rest) / u);
      items.push({ key: `r${b}-${full}`, pos: [cx, full * pitch + h / 2, Z_RESULT], size: [w, h, w], color: 'orange', tags: ['wyniki'], info: `${fmtInt(rest)} z ${fmtInt(u)} wyników na klocek: ${range(b)}` });
    }
  }
  return { items, unit: u };
}

// ───────────────────────────── cała scena ─────────────────────────────

export interface LayersOptions {
  kind: PopKind;
  domain: Domain;
  popBin: number;
  resultBin: number;
  /** Oś wyników, gdy inna niż oś populacji (odsetek). */
  resultDomain?: Domain;
  pop: Float64Array;
  hw: Uint8Array;
  popTitle: string;
  /** Sesje bieżącej próby (numery w populacji) — niebieskie w populacji. */
  inSample: ReadonlySet<number>;
  /** Klocki próby (już ułożone; w animacji — w trakcie lotu). */
  sample: BlockItem[];
  sampleTitle: string;
  /** Kreska miary próby (pomarańczowa) z podpisem. */
  sampleMark: { value: number; text: string; opacity?: number } | null;
  results: { values: ArrayLike<number>; count: number; title: string; unit?: number };
  /** Prawda: przerywana kreska z przodu (i z tyłu, gdy `back`). */
  truth: { value: number; text: string; back: boolean; backValue?: number } | null;
  guess?: [number, number] | null;
  /** Klamry „odchylenie” wokół środka: przy populacji i przy wynikach. */
  brackets?: { pop: { center: number; half: number; text: string }; res: { center: number; half: number; text: string } } | null;
  /** Kreska na histogramie wyników (np. wynik pierwszej próby). */
  resultMark?: { value: number; text: string } | null;
  /** Pas ±d wokół prawdy na histogramie wyników. */
  band?: { lo: number; hi: number } | null;
  caption: string;
  camera?: CameraSpec;
}

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'value', ...extra });

function bracket(key: string, x0: number, x1: number, y: number, z: number, color: Color): LineSeries[] {
  return [
    { key, points: [[x0, y, z], [x1, y, z]], color, width: 3, tags: [key] },
    { key: `${key}-l`, points: [[x0, y - 0.2, z], [x0, y + 0.2, z]], color, width: 2, tags: [key] },
    { key: `${key}-p`, points: [[x1, y - 0.2, z], [x1, y + 0.2, z]], color, width: 2, tags: [key] },
  ];
}

export function layersScene(o: LayersOptions): { spec: { camera: CameraSpec; actors: ActorSpec[]; caption: string }; unit: number } {
  const x = xScale(o.domain);
  const rDomain = o.resultDomain ?? o.domain;
  const xr = xScale(rDomain);
  const unitName = UNIT[o.kind];
  const res = resultBlocks(o.results.values, o.results.count, rDomain, o.resultBin, o.resultDomain ? '' : unitName, o.results.unit);
  const lines: LineSeries[] = [
    // podstawa warstwy próby
    { key: 'podstawa-proby', points: [[X0, 0, Z_SAMPLE], [X1, 0, Z_SAMPLE]], color: 'grid', width: 1.5 },
  ];
  const labels: LabelItem[] = [
    label('tytul-pop', [X0, POP_H + 0.75, Z_POP], o.popTitle, { style: 'title', anchor: 'left', tags: ['populacja'], keepLit: true }),
    label('tytul-proba', [X0, SAMPLE_H, Z_SAMPLE + 1.5], o.sampleTitle, { style: 'title', anchor: 'left', tags: ['proba'], keepLit: true }),
    label('tytul-wyniki', [X0, RESULT_H + 0.75, Z_RESULT], o.results.title, { style: 'title', anchor: 'left', tags: ['wyniki'], keepLit: true }),
    label('jednostka', [X1, RESULT_H + 0.75, Z_RESULT], res.unit === 1 ? '1 klocek = 1 wynik' : `1 klocek = ${fmtInt(res.unit)} wyników`, { style: 'muted', anchor: 'right', tags: ['wyniki'] }),
  ];
  const planes: ActorSpec[] = [];
  if (o.truth) {
    const xt = x(o.truth.value);
    lines.push({ key: 'prawda', points: [[xt, 0, Z_POP + 0.5], [xt, POP_H + 0.4, Z_POP + 0.5]], color: 'ink', width: 2.5, dashed: true, tags: ['prawda'] });
    // podpis w prawo od kreski; gdy nie zmieściłby się w kadrze (kreska przy prawym końcu osi) — w lewo
    // (szacunek: ok. 0,27 jednostki sceny na znak przy przedniej warstwie)
    const right = xt + 0.15 + o.truth.text.length * 0.27 <= X1 + 0.6;
    labels.push(label('prawda', [right ? xt + 0.15 : xt - 0.15, POP_H + 0.4, Z_POP + 0.5], o.truth.text, { anchor: right ? 'left' : 'right', tags: ['prawda'] }));
    if (o.truth.back) {
      const xb = xr(o.truth.backValue ?? o.truth.value);
      lines.push({ key: 'prawda-tyl', points: [[xb, 0, Z_RESULT + 0.4], [xb, RESULT_H + 0.3, Z_RESULT + 0.4]], color: 'ink', width: 2.5, dashed: true, tags: ['prawda'] });
    }
  }
  if (o.sampleMark) {
    const xm = x(o.sampleMark.value);
    const op = o.sampleMark.opacity ?? 1;
    lines.push({ key: 'miara-proby', points: [[xm, 0, Z_SAMPLE + 0.3], [xm, SAMPLE_H + 0.2, Z_SAMPLE + 0.3]], color: 'orange', width: 3.5, opacity: op, tags: ['miara-proby'] });
    const right = xm + 0.15 + o.sampleMark.text.length * 0.3 <= X1 + 0.6;
    labels.push(label('miara-proby', [right ? xm + 0.15 : xm - 0.15, SAMPLE_H + 0.2, Z_SAMPLE + 0.3], o.sampleMark.text, { anchor: right ? 'left' : 'right', color: 'orange', opacity: op, tags: ['miara-proby'] }));
  }
  if (o.guess) {
    const lo = Math.max(rDomain[0], Math.min(o.guess[0], o.guess[1]));
    const hi = Math.min(rDomain[1], Math.max(o.guess[0], o.guess[1]));
    if (hi > lo) {
      planes.push({ kind: 'plane', id: 'typ', center: [(xr(lo) + xr(hi)) / 2, RESULT_H / 2, Z_RESULT - 0.3], size: [xr(hi) - xr(lo), RESULT_H + 0.2], normal: 'z', color: 'accent', opacity: 0.16, outline: true, tags: ['typ'] });
      // podpis obok pasa: z prawej, z lewej albo (pas prawie na całą oś) w środku
      const W = 3.2;
      const at: [number, 'left' | 'right' | 'center'] = xr(hi) + W <= X1 ? [xr(hi) + 0.15, 'left'] : xr(lo) - W >= X0 ? [xr(lo) - 0.15, 'right'] : [(xr(lo) + xr(hi)) / 2, 'center'];
      labels.push(label('typ', [at[0], RESULT_H * 0.85, Z_RESULT], 'Twój zakres', { style: 'muted', color: 'accent', anchor: at[1], tags: ['typ'] }));
    }
  }
  if (o.band) {
    planes.push({ kind: 'plane', id: 'pas', center: [(xr(o.band.lo) + xr(o.band.hi)) / 2, RESULT_H / 2, Z_RESULT - 0.35], size: [xr(o.band.hi) - xr(o.band.lo), RESULT_H + 0.2], normal: 'z', color: 'accent', opacity: 0.12, outline: true, tags: ['pas'] });
  }
  if (o.brackets) {
    const p = o.brackets.pop;
    const r = o.brackets.res;
    const yp = POP_H * 0.45;
    const yr = RESULT_H * 0.35;
    lines.push(...bracket('odch-pop', x(p.center - p.half), x(p.center + p.half), yp, Z_POP + 0.6, 'ink'));
    lines.push(...bracket('odch-wyn', xr(r.center - r.half), xr(r.center + r.half), yr, Z_RESULT + 0.6, 'ink'));
    labels.push(label('odch-pop', [x(p.center + p.half) + 0.2, yp, Z_POP + 0.6], p.text, { anchor: 'left', tags: ['odch-pop'] }));
    labels.push(label('odch-wyn', [xr(r.center + r.half) + 0.2, yr, Z_RESULT + 0.6], r.text, { anchor: 'left', tags: ['odch-wyn'] }));
  }
  if (o.resultMark) {
    const xm = xr(o.resultMark.value);
    lines.push({ key: 'wynik-pierwszej', points: [[xm, 0, Z_RESULT + 0.5], [xm, RESULT_H + 0.2, Z_RESULT + 0.5]], color: 'blue', width: 3.5, tags: ['pierwsza'] });
    labels.push(label('wynik-pierwszej', [xm - 0.15, -0.5, Z_RESULT + 0.5], o.resultMark.text, { anchor: 'right', color: 'blue', tags: ['pierwsza'] }));
  }
  const ticksFor = (d: Domain, withLabels: boolean) =>
    axisTicks(d, 11, (v) => fmtNum(v, 2)).map((t) => (withLabels ? t : { t: t.t }));
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [0, -0.02, 0], size: [X1 - X0 + 2, 18], normal: 'y', color: 'floor', opacity: 0.6 },
    ...planes,
    { kind: 'blocks', id: 'populacja', shape: 'box', items: popBlocks(o.kind, o.pop, o.hw, o.domain, o.popBin, o.inSample) },
    { kind: 'blocks', id: 'proba', shape: 'box', items: o.sample },
    { kind: 'blocks', id: 'wyniki', shape: 'box', items: res.items },
    { kind: 'axis', id: 'os', from: [X0, 0, Z_POP + 0.9], to: [X1, 0, Z_POP + 0.9], ticks: ticksFor(o.domain, true), title: o.kind === 'dlugosc' ? 'długość sesji (min)' : 'czas klatki sesji (ms)' },
    { kind: 'axis', id: 'os-wynikow', from: [X0, 0, Z_RESULT + 0.7], to: [X1, 0, Z_RESULT + 0.7], ticks: ticksFor(rDomain, !!o.resultDomain) },
    { kind: 'lines', id: 'kreski', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  // plaszczyzny pomocnicze zawsze obecne (stały zestaw aktorów): pusty pas = zerowa przezroczystość
  if (!planes.some((p) => p.id === 'typ')) actors.splice(1, 0, { kind: 'plane', id: 'typ', center: [0, 0, Z_RESULT - 0.3], size: [0.01, 0.01], normal: 'z', color: 'accent', opacity: 0 });
  if (!planes.some((p) => p.id === 'pas')) actors.splice(1, 0, { kind: 'plane', id: 'pas', center: [0, 0, Z_RESULT - 0.35], size: [0.01, 0.01], normal: 'z', color: 'accent', opacity: 0 });
  return { spec: { camera: o.camera ?? CAM_MAIN, actors, caption: o.caption }, unit: res.unit };
}

// ───────────────────────────── sceny płaskie (pułapki, zadania) ─────────────────────────────

export interface FlatHistOptions {
  id: string;
  values: ArrayLike<number>;
  domain: Domain;
  bin: number;
  x0: number;
  x1: number;
  y0: number;
  height: number;
  color: (center: number) => Color;
  tag: string;
  info: (count: number, lo: number, hi: number) => string;
}

/** Histogram płaski: jeden prostopadłościan na koszyk, najwyższy ma `height`. */
export function flatHist(o: FlatHistOptions): BlockItem[] {
  const nb = Math.round((o.domain[1] - o.domain[0]) / o.bin);
  const counts = new Uint32Array(nb);
  for (let i = 0; i < o.values.length; i++) counts[binOf(o.values[i], o.domain, o.bin)]++;
  const peak = Math.max(1, ...counts);
  const x = linearScale(o.domain, [o.x0, o.x1]);
  const w = ((o.x1 - o.x0) / nb) * 0.9;
  const out: BlockItem[] = [];
  for (let b = 0; b < nb; b++) {
    const c = counts[b];
    const lo = o.domain[0] + b * o.bin;
    const h = Math.max(0.001, (o.height * c) / peak);
    out.push({ key: `${o.id}${b}`, pos: [x(lo + o.bin / 2), o.y0 + h / 2, 0], size: [w, h, 0.3], color: o.color(lo + o.bin / 2), opacity: c > 0 ? 1 : 0, tags: [o.tag], info: o.info(c, lo, lo + o.bin) });
  }
  return out;
}

export function flatAxis(id: string, domain: Domain, x0: number, x1: number, y: number, title?: string): ActorSpec {
  return { kind: 'axis', id, from: [x0, y, 0], to: [x1, y, 0], ticks: axisTicks(domain, 11, (v) => fmtNum(v, 2)), ...(title ? { title } : {}) };
}
