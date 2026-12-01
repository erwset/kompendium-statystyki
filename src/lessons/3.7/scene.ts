/**
 * Lekcja 3.7 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna), obszar ok. 684 × 631 px:
 *   - góra-lewo: MASZYNA — pasek 0…1 pocięty na sześć odcinków punktów startu (dwa odcinki Holu obok siebie),
 *     wskaźnik u z generatora, kulki-awatary lecące do kubełków; w kroku 5 w tym miejscu KALENDARZ 1000 dni
 *     (komórka pomarańczowa = dzień, w którym któraś strefa wyszła poza ±2 odchylenia);
 *   - góra-prawo: PIĘĆ KUBEŁKÓW stref z licznikami;
 *   - dół: pięć małych HISTOGRAMÓW „starty w strefie w dniu” (wspólna oś 0–70, obrys dwumianowy `ink`),
 *     w kroku 3 zamiast nich WYKRES ROZRZUTU Hol–Arena, w kroku 4 KOLEJKI małego zestawu.
 * Wszyscy aktorzy są w każdym obrazie (czasem pusto), żeby przejścia i animacje nie migały.
 * `histActors` rysuje pięć histogramów w dowolnych prostokątach — korzystają z niego piaskownica, pułapki i zadania.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, PlaneSpec, SceneSpec, Vec3 } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import { AXIS_MAX, HOL, K, N_POINTS, POINT_ZONE, P_OUT_ZONE, SD_K, ZONE_NAMES, pointOf, round } from './model';

/** Napisy ze stałych: próg w odchyleniach, zakres osi histogramów, odsetek alarmów jednej strefy. */
export const SDK = fmtInt(SD_K);
export const AX = `0–${fmtInt(AXIS_MAX)}`;
export const ONE_PCT = fmtPct(P_OUT_ZONE[HOL], 0);

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const startow = (n: number): string => fmtCount(n, 'start', 'starty', 'startów');
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
export const awatarow = (n: number): string => fmtCount(n, 'awatar', 'awatary', 'awatarów');
/** Szansa z czterema miejscami (szanse stref we wzorach). */
export const p4 = (x: number): string => fmtFixed(round(x, 4), 4);
export const p3 = (x: number): string => fmtFixed(round(x, 3), 3);
export const f2 = (x: number): string => fmtFixed(round(x, 2), 2);
/** Liczba ze znakiem i dwoma miejscami: „+2,32”, „−1,47”. */
export const signed2 = (x: number): string => (round(x, 2) > 0 ? '+' : '') + f2(x);
/** Pierwsze litery stref — do kolejek awatarów. */
export const LETTERS = ZONE_NAMES.map((n) => n[0]);

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });
export const zoneTag = (z: number): string => `strefa-${z}`;

// ───────────────────────────── układ ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
}

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
export const LEFT = -11.2;
export const RIGHT = 11.2;
export const TITLE_Y = 10.15;
export const LEGEND_Y = 9.4;
/** Pasek maszyny. */
const BAR = { x0: -11, x1: 0.6, y: 6.3, h: 0.5 };
const BAR_TOP = BAR.y + BAR.h / 2;
export const barX = (u: number): number => BAR.x0 + u * (BAR.x1 - BAR.x0);
/** Kubełki. */
const BUCKET = { x: 2.75, pitch: 1.9, w: 1.5, y0: 1.6, h: 5.4 };
export const bucketX = (z: number): number => BUCKET.x + z * BUCKET.pitch;
const BUCKET_UNIT = BUCKET.h / AXIS_MAX;
/** Histogramy stref (kroki). */
export const STEP_BOXES: Box[] = Array.from({ length: K }, (_, i) => ({ x0: -10.9 + i * 4.55, x1: -10.9 + i * 4.55 + 4.05, y0: -8.2, h: 5.9 }));
/** Kalendarz dni (krok 5) — w miejscu paska maszyny. */
export const CAL_BOX = { x0: -11, x1: 0.6, y0: 2.0, y1: 8.1 };

// ───────────────────────────── histogramy stref ─────────────────────────────

export interface Bins {
  lo: number;
  bw: number;
  nb: number;
}
export const STEP_BINS: Bins = { lo: 0, bw: 1, nb: AXIS_MAX + 1 };
/** Koszyki obejmujące [lo, hi] w najwyżej ok. `max` koszykach (szerokość całkowita). */
export function binsFor(lo: number, hi: number, max = 50): Bins {
  const bw = Math.max(1, Math.ceil((hi - lo + 1) / max));
  const l = Math.floor(lo / bw) * bw;
  return { lo: l, bw, nb: Math.max(1, Math.floor((hi - l) / bw) + 1) };
}
const binOf = (v: number, b: Bins): number => Math.min(b.nb - 1, Math.max(0, Math.floor((v - b.lo) / b.bw)));

/** Liczby dni w koszykach dla strefy z, z dni wybranych przez `pick` (domyślnie pierwszych `shown`). */
export function zoneBins(counts: ArrayLike<number>, z: number, b: Bins, shown: number, pick?: (d: number) => boolean): number[] {
  const out = new Array(b.nb).fill(0);
  for (let d = 0; d < shown; d++) if (!pick || pick(d)) out[binOf(counts[d * K + z], b)]++;
  return out;
}

const pmfCache = new Map<string, number[]>();
/** Szansa każdego koszyka w rozkładzie dwumianowym (n, p) — obrys; liczone raz na ustawienie. */
export function binnedPmf(n: number, p: number, b: Bins): number[] {
  const key = `${n}|${p}|${b.lo}|${b.bw}|${b.nb}`;
  let r = pmfCache.get(key);
  if (!r) {
    r = new Array(b.nb).fill(0);
    const sd = Math.sqrt(n * p * (1 - p));
    const a = Math.max(0, Math.floor(n * p - 9 * sd - 1));
    const c = Math.min(n, Math.ceil(n * p + 9 * sd + 1));
    for (let v = a; v <= c; v++) {
      const k = Math.floor((v - b.lo) / b.bw);
      if (k >= 0 && k < b.nb) r[k] += binomialPmf(v, n, p);
    }
    pmfCache.set(key, r);
  }
  return r;
}

export interface HistMarker {
  z: number;
  value: number;
  text?: string;
  color?: Color;
  dashed?: boolean;
  tag?: string;
}

export interface HistLook {
  bins: Bins;
  /** Liczby dni w koszykach, strefa po strefie. */
  heights: number[][];
  /** Wysokość, która sięga do góry prostokąta. */
  top: number;
  /** Obrys dwumianowy: liczba dni, starty w dniu, szanse stref (null = bez obrysu). */
  outline: { days: number; n: number; probs: number[]; opacity?: number; only?: boolean[] } | null;
  /** Koszyk pomarańczowy (np. poza ±2 odchylenia). */
  orange?: (z: number, v: number) => boolean;
  markers: HistMarker[];
  titles: string[];
  titleColors?: Array<Color | undefined>;
  /** Liczba podpisanych kresek osi (domyślnie co 20). */
  tickStep?: number;
  /** Przy szerokich koszykach opis koszyka w podpowiedzi. */
  binInfo?: (z: number, k: number, n: number) => string;
}

/** Skala: najwyższy koszyk danych albo obrysu (z zapasem). */
export function histTop(heights: number[][], outline: HistLook['outline'], b: Bins): number {
  let m = 1;
  for (const h of heights) for (const x of h) m = Math.max(m, x);
  if (outline) outline.probs.forEach((p) => binnedPmf(outline.n, p, b).forEach((q) => (m = Math.max(m, q * outline.days))));
  return m * 1.08;
}

function binTicks(b: Bins, step: number): AxisTick[] {
  const span = b.nb * b.bw;
  const first = Math.ceil(b.lo / step) * step;
  const out: AxisTick[] = [];
  for (let v = first; v < b.lo + span; v += step) {
    const t = (v - b.lo + b.bw / 2) / span;
    if (t <= 0.9) out.push({ t, label: fmtInt(v) });
  }
  return out;
}

const binText = (b: Bins, k: number): string => (b.bw === 1 ? startow(b.lo + k) : `${fmtInt(b.lo + k * b.bw)}–${fmtInt(b.lo + (k + 1) * b.bw - 1)} startów`);

/** Pięć histogramów w prostokątach `boxes`; aktorzy o stałych id (z przedrostkiem `id`). */
export function histActors(boxes: Box[], o: HistLook, id = ''): { actors: ActorSpec[]; labels: LabelItem[] } {
  const b = o.bins;
  const items: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const axes: ActorSpec[] = [];
  boxes.forEach((box, z) => {
    const unit = (box.x1 - box.x0) / b.nb;
    const yOf = (c: number): number => box.y0 + Math.min(box.h, (box.h * c) / o.top);
    o.heights[z].forEach((n, k) => {
      if (n === 0) return;
      const hh = yOf(n) - box.y0;
      const v = b.lo + k * b.bw;
      const orange = o.orange?.(z, v) ?? false;
      items.push({
        key: `${id}${z}-${k}`,
        pos: [box.x0 + (k + 0.5) * unit, box.y0 + hh / 2, 0],
        size: [unit * (b.nb > 40 ? 0.96 : 0.86), hh, 0.3],
        color: orange ? 'orange' : 'blue',
        tags: [orange ? 'ogon' : 'dane', zoneTag(z)],
        info: o.binInfo ? o.binInfo(z, k, n) : `${ZONE_NAMES[z]}: ${binText(b, k)} — ${dni(n)}`,
      });
    });
    if (o.outline && (o.outline.only?.[z] ?? true)) {
      const ex = binnedPmf(o.outline.n, o.outline.probs[z], b);
      const pts: Vec3[] = [[box.x0, box.y0, 0.5]];
      ex.forEach((q, k) => pts.push([box.x0 + k * unit, yOf(q * o.outline!.days), 0.5], [box.x0 + (k + 1) * unit, yOf(q * o.outline!.days), 0.5]));
      pts.push([box.x1, box.y0, 0.5]);
      series.push({ key: `${id}obrys-${z}`, points: pts, color: 'ink', width: 2, opacity: o.outline.opacity ?? 1, tags: ['wzor', zoneTag(z)] });
    }
    axes.push({ kind: 'axis', id: `${id}os-${z}`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: binTicks(b, o.tickStep ?? 20) });
    labels.push(label(`${id}tytul-${z}`, [box.x0, box.y0 + box.h + 1.2, 0], o.titles[z], { style: 'title', anchor: 'left', color: o.titleColors?.[z], tags: [zoneTag(z)], keepLit: true }));
  });
  for (const m of o.markers) {
    const box = boxes[m.z];
    const unit = (box.x1 - box.x0) / b.nb;
    const x = box.x0 + ((m.value - b.lo) / b.bw + 0.5) * unit;
    const tag = m.tag ?? zoneTag(m.z);
    series.push({ key: `${id}m-${m.z}-${m.tag ?? 'm'}`, points: [[x, box.y0, 0.6], [x, box.y0 + box.h + 0.15, 0.6]], color: m.color ?? 'accent', width: 2.5, dashed: m.dashed, tags: [tag] });
    if (m.text) {
      const right = x > (box.x0 + box.x1) / 2;
      labels.push(label(`${id}m-${m.z}-${m.tag ?? 'm'}`, [right ? x - 0.08 : x + 0.08, box.y0 + box.h + 0.5, 0], m.text, { style: 'value', color: m.color ?? 'accent', anchor: right ? 'right' : 'left', tags: [tag] }));
    }
  }
  return { actors: [{ kind: 'blocks', id: `${id}slupki`, shape: 'box', items }, { kind: 'lines', id: `${id}obrysy`, series }, ...axes], labels };
}

// ───────────────────────────── maszyna i kubełki ─────────────────────────────

export interface Flight {
  key: number;
  u: number;
  /** 0…1: od paska do kubełka. */
  f: number;
}

export interface MachineLook {
  /** Pasek widoczny (poza krokiem 5). */
  bar: boolean;
  /** Wskaźnik: liczba u i jej podpis (null = bez wskaźnika); `drop` 0…1 — spadanie z góry na pasek. */
  pointer: { u: number; text: string; drop?: number } | null;
  flights: Flight[];
  /** Liczby w kubełkach. */
  buckets: number[];
  bucketColors?: Array<Color | undefined>;
  /** Podpis nad kubełkami (np. „wczoraj”). */
  bucketNote?: string;
}

/** Strefa punktu i środek jego odcinka. */
const segmentOf = pointOf;

export function machineActors(m: MachineLook): { actors: ActorSpec[]; labels: LabelItem[] } {
  const segW = (BAR.x1 - BAR.x0) / N_POINTS;
  const seg: BlockItem[] = [];
  const labels: LabelItem[] = [];
  if (m.bar) {
    for (let i = 0; i < N_POINTS; i++) {
      const z = POINT_ZONE[i];
      const hit = m.pointer !== null && (m.pointer.drop ?? 1) >= 1 && segmentOf(m.pointer.u) === i;
      seg.push({ key: i, pos: [BAR.x0 + (i + 0.5) * segW, BAR.y, 0], size: [segW * 0.94, BAR.h, 0.2], color: hit ? 'orange' : 'blueSoft', tags: [zoneTag(z)], info: `punkt startu ${fmtInt(i + 1)}: ${ZONE_NAMES[z]}, odcinek od ${p3(i / N_POINTS)} do ${p3((i + 1) / N_POINTS)}` });
      labels.push(label(`odc-${i}`, [BAR.x0 + (i + 0.5) * segW, BAR.y - 0.75, 0], ZONE_NAMES[z], { style: 'muted', tags: [zoneTag(z)] }));
    }
  }
  const ptr: BlockItem[] = [];
  if (m.bar && m.pointer) {
    const x = barX(m.pointer.u);
    const drop = m.pointer.drop ?? 1;
    const y = BAR_TOP + 0.35 + (1 - drop) * 1.6;
    ptr.push({ key: 'u', pos: [x, y, 0.4], size: [0.09, 0.7, 0.1], color: 'accent', tags: ['u'] });
    labels.push(label('u', [Math.min(1.5, Math.max(-10.1, x)), BAR_TOP + 1.75, 0], m.pointer.text, { style: 'value', color: 'accent', tags: ['u'] }));
  }
  const balls: BlockItem[] = m.flights.map((f) => {
    const x0 = barX(f.u);
    const z = POINT_ZONE[segmentOf(f.u)];
    const x1 = bucketX(z);
    const y0 = BAR_TOP + 0.2;
    const y1 = BUCKET.y0 + BUCKET.h;
    const peak = 8.6;
    const s = f.f;
    // krzywa Béziera przez punkt kontrolny nad środkiem drogi
    const cx = (x0 + x1) / 2;
    const x = (1 - s) * (1 - s) * x0 + 2 * (1 - s) * s * cx + s * s * x1;
    const y = (1 - s) * (1 - s) * y0 + 2 * (1 - s) * s * peak + s * s * y1;
    return { key: f.key, pos: [x, y, 0.6], size: 0.32, color: 'orange', tags: ['awatar', zoneTag(z)] };
  });
  const fill: BlockItem[] = [];
  const planes: PlaneSpec[] = [];
  for (let z = 0; z < K; z++) {
    const x = bucketX(z);
    const c = m.buckets[z];
    const hh = Math.max(0.02, Math.min(BUCKET.h, c * BUCKET_UNIT));
    const col = m.bucketColors?.[z] ?? 'blue';
    fill.push({ key: z, pos: [x, BUCKET.y0 + hh / 2, 0], size: [BUCKET.w * 0.9, hh, 0.2], color: col, opacity: c > 0 ? 1 : 0, tags: [zoneTag(z)], info: `${ZONE_NAMES[z]}: ${startow(c)}` });
    planes.push({ kind: 'plane', id: `kubelek-${z}`, center: [x, BUCKET.y0 + BUCKET.h / 2, -0.2], size: [BUCKET.w, BUCKET.h], normal: 'z', color: 'floor', opacity: 0.55, outline: true, tags: [zoneTag(z)] });
    labels.push(label(`ile-${z}`, [x, BUCKET.y0 + BUCKET.h + 0.45, 0], fmtInt(c), { style: 'value', color: col === 'orange' ? 'orange' : undefined, tags: [zoneTag(z)] }));
    labels.push(label(`kub-${z}`, [x, BUCKET.y0 - 0.55, 0], ZONE_NAMES[z], { style: 'muted', tags: [zoneTag(z)] }));
  }
  if (m.bucketNote) labels.push(label('kub-nota', [RIGHT, BUCKET.y0 + BUCKET.h + 1.25, 0], m.bucketNote, { style: 'muted', anchor: 'right' }));
  const ticks: AxisTick[] = Array.from({ length: N_POINTS + 1 }, (_, i) => ({ t: i / N_POINTS, ...(i === 0 || i === N_POINTS ? { label: fmtInt(i / N_POINTS) } : {}) }));
  return {
    actors: [
      ...planes,
      { kind: 'blocks', id: 'odcinki', shape: 'box', items: seg },
      { kind: 'axis', id: 'pasek-os', from: [BAR.x0, BAR_TOP, 0], to: [BAR.x1, BAR_TOP, 0], ticks, tickDir: [0, 1, 0], opacity: m.bar ? 1 : 0 },
      { kind: 'blocks', id: 'wskaznik', shape: 'box', items: ptr },
      { kind: 'blocks', id: 'wypelnienie', shape: 'box', items: fill },
      { kind: 'blocks', id: 'kulki', shape: 'sphere', items: balls },
    ],
    labels,
  };
}

// ───────────────────────────── kalendarz dni ─────────────────────────────

/** Komórki dni: `flags[d]` = 1, gdy w dniu d któraś strefa wyszła poza ±2 odchylenia; widać pierwszych `shown`. */
export function calendarActor(box: { x0: number; x1: number; y0: number; y1: number }, flags: ArrayLike<number> | null, shown: number, cols: number, id = 'kalendarz'): ActorSpec {
  const items: BlockItem[] = [];
  if (flags) {
    const rows = Math.ceil(flags.length / cols);
    const cw = (box.x1 - box.x0) / cols;
    const rh = (box.y1 - box.y0) / rows;
    for (let d = 0; d < Math.min(shown, flags.length); d++) {
      const r = Math.floor(d / cols);
      const c = d % cols;
      const hit = flags[d] === 1;
      items.push({ key: d, pos: [box.x0 + (c + 0.5) * cw, box.y1 - (r + 0.5) * rh, 0], size: [cw * 0.8, rh * 0.8, 0.1], color: hit ? 'orange' : 'blueSoft', glow: hit, tags: [hit ? 'alarm' : 'dzien'], info: `dzień ${fmtInt(d + 1)}: ${hit ? `któraś strefa poza ±${SDK} odchylenia` : 'wszystkie strefy w paśmie'}` });
    }
  }
  return { kind: 'blocks', id, shape: 'box', items, glowMinSize: 0.22 };
}

// ───────────────────────────── wykres rozrzutu Hol–Arena ─────────────────────────────

const SC = { x0: -8.6, x1: 1.6, y0: -8.2, y1: -2.3, dx: [18, 62] as [number, number], dy: [4, 38] as [number, number] };
const scX = (v: number): number => SC.x0 + ((v - SC.dx[0]) / (SC.dx[1] - SC.dx[0])) * (SC.x1 - SC.x0);
const scY = (v: number): number => SC.y0 + ((v - SC.dy[0]) / (SC.dy[1] - SC.dy[0])) * (SC.y1 - SC.y0);
const clampTo = (v: number, [a, b]: [number, number]): number => Math.min(b, Math.max(a, v));

export interface ScatterLook {
  xs: ArrayLike<number>;
  ys: ArrayLike<number>;
  jitter: ArrayLike<number>;
  /** Linia „średnio w Arenie, gdy Hol ma h”: y = (n − h) × a. */
  line: { n: number; a: number } | null;
  notes: string[];
  xTitle: string;
  yTitle: string;
}

export function scatterActors(s: ScatterLook | null): { actors: ActorSpec[]; labels: LabelItem[] } {
  const pts: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  if (s) {
    for (let d = 0; d < s.xs.length; d++) {
      const x = clampTo(s.xs[d] + s.jitter[2 * d], SC.dx);
      const y = clampTo(s.ys[d] + s.jitter[2 * d + 1], SC.dy);
      pts.push({ key: d, pos: [scX(x), scY(y), 0], size: 0.13, color: 'blue', opacity: 0.7, tags: ['dane'], info: `dzień ${fmtInt(d + 1)}: Hol ${fmtInt(s.xs[d])}, Arena ${fmtInt(s.ys[d])}` });
    }
    if (s.line) {
      const { n, a } = s.line;
      series.push({ key: 'srednio', points: [SC.dx[0], SC.dx[1]].map((h) => [scX(h), scY(clampTo((n - h) * a, SC.dy)), 0.5] as Vec3), color: 'ink', width: 2, dashed: true, tags: ['wzor'] });
    }
    s.notes.forEach((t, i) => labels.push(label(`ch-${i}`, [SC.x1 + 0.8, SC.y1 - 0.4 - i * 0.85, 0], t, { style: i === 0 ? 'value' : 'muted', anchor: 'left', color: i === 0 ? 'accent' : undefined, tags: i === 0 ? ['korelacja'] : [] })));
  }
  const op = s ? 1 : 0;
  return {
    actors: [
      { kind: 'blocks', id: 'chmura', shape: 'sphere', items: pts },
      { kind: 'lines', id: 'chmura-linie', series },
      { kind: 'axis', id: 'chmura-os-x', from: [SC.x0, SC.y0, 0], to: [SC.x1, SC.y0, 0], ticks: axisTicks(SC.dx, 5, fmtInt), title: s?.xTitle ?? '', opacity: op },
      { kind: 'axis', id: 'chmura-os-y', from: [SC.x0, SC.y0, 0], to: [SC.x0, SC.y1, 0], ticks: axisTicks(SC.dy, 4, fmtInt), tickDir: [-1, 0, 0], title: s?.yTitle ?? '', opacity: op },
    ],
    labels,
  };
}

// ───────────────────────────── kolejki małego zestawu ─────────────────────────────

export function queueLabels(queues: number[][] | null, head: string, key: string): LabelItem[] {
  if (!queues) return [];
  const out: LabelItem[] = [label('kol-naglowek', [LEFT, -1.0, 0], head, { style: 'title', anchor: 'left', keepLit: true })];
  queues.forEach((q, i) => {
    const c = Math.floor(i / 6);
    const r = i % 6;
    out.push(label(`kol-${i}`, [-10.5 + c * 5.6, -2.2 - r * 0.95, 0], q.map((z) => LETTERS[z]).join(' '), { anchor: 'left', tags: ['kolejka'] }));
  });
  out.push(label('kol-klucz', [LEFT, -8.3, 0], key, { style: 'muted', anchor: 'left' }));
  return out;
}

// ───────────────────────────── cała scena kroków ─────────────────────────────

export interface Look {
  title: string;
  legend: string;
  counter?: string;
  caption: string;
  machine: MachineLook;
  calendar: { flags: ArrayLike<number>; shown: number } | null;
  hist: HistLook | null;
  scatter: ScatterLook | null;
  queues: { list: number[][]; head: string; key: string } | null;
  footer?: string;
  emphasize?: string[];
  /** Gotowe części (klatki animacji liczą je raz). */
  histCache?: ReturnType<typeof histActors>;
  scatterCache?: ReturnType<typeof scatterActors>;
}

/** Histogram „pusty” — te same id aktorów, bez klocków i z niewidocznymi osiami. */
function emptyHist(): { actors: ActorSpec[]; labels: LabelItem[] } {
  const h = histActors(STEP_BOXES, { bins: STEP_BINS, heights: STEP_BOXES.map(() => []), top: 1, outline: null, markers: [], titles: STEP_BOXES.map(() => '') });
  return { actors: h.actors.map((a) => (a.kind === 'axis' ? { ...a, opacity: 0 } : a)), labels: [] };
}

export function sceneOf(o: Look): SceneSpec {
  const h = o.histCache ?? (o.hist ? histActors(STEP_BOXES, o.hist) : emptyHist());
  const sc = o.scatterCache ?? scatterActors(o.scatter);
  const m = machineActors(o.machine);
  const labels: LabelItem[] = [...m.labels, ...h.labels, ...sc.labels];
  if (o.queues) labels.push(...queueLabels(o.queues.list, o.queues.head, o.queues.key));
  labels.push(label('tytul', [LEFT, TITLE_Y, 0], o.title, { style: 'title', anchor: 'left', keepLit: true }));
  labels.push(label('legenda', [LEFT, LEGEND_Y, 0], o.legend, { style: 'muted', anchor: 'left' }));
  if (o.counter) labels.push(label('licznik', [RIGHT, TITLE_Y, 0], o.counter, { style: 'value', color: 'orange', anchor: 'right', tags: ['alarm'] }));
  if (o.footer) labels.push(label('stopka', [LEFT, -9.75, 0], o.footer, { style: 'muted', anchor: 'left' }));
  const actors: ActorSpec[] = [
    ...m.actors,
    calendarActor(CAL_BOX, o.calendar?.flags ?? null, o.calendar?.shown ?? 0, 40),
    ...h.actors,
    ...sc.actors,
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, caption: o.caption, ...(o.emphasize ? { emphasize: o.emphasize } : {}) };
}
