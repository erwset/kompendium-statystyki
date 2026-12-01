/**
 * Lekcja 5.3 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena główna (płaska, kamera ortograficzna):
 *   z lewej  — siatka 20 × 20 klocków-sesji; wysokość klocka w komórce = czas wykonania zadania;
 *              niebieski = sesja w populacji, pomarańczowy = wylosowana, lampka = wylosowana drugi raz;
 *   z prawej u góry — pasek „100 miejsc w próbie” (4 × 25 pól); kopia wylosowanego klocka ląduje w polu;
 *   z prawej u dołu — dwa histogramy średnich z prób na wspólnej osi 13,5–16,5 min: górny ze zwracaniem,
 *              dolny bez; przerywana kreska `ink` = prawdziwa średnia populacji.
 * Zestaw aktorów jest zawsze ten sam (puste, gdy nic nie ma), klucze klocków stałe — przejścia są płynne.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { AXIS, BIN, binCountsOf } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const nagran = (n: number): string => fmtCount(n, 'nagranie', 'nagrania', 'nagrań');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
export const srednich = (n: number): string => fmtCount(n, 'średnia', 'średnie', 'średnich');
export const losowan = (n: number): string => fmtCount(n, 'losowanie', 'losowania', 'losowań');
export const powtorzen = (n: number): string => fmtCount(n, 'powtórzenie', 'powtórzenia', 'powtórzeń');
/** Minuty z d miejscami: „0,346 min”. */
export const minF = (x: number, d: number): string => `${fmtFixed(x, d)} min`;

// ───────────────────────────── układ ─────────────────────────────

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px). */
export const CAM_MAIN: CameraSpec = { mode: 'ortho', position: [0, 2.75, 30], target: [0, 2.75, 0], viewHeight: 22, viewWidth: 24 };

/** Siatka populacji: 20 kolumn, lewa krawędź x0, górna krawędź top. */
export const GRID = { cols: 20, pitch: 0.54, x0: -11.6, top: 7.8, fill: 0.78 };
/** Pasek próby: 4 rzędy po 25 pól. */
export const BAR = { cols: 25, pitch: 0.44, x0: 0.6, top: 9.52, size: 0.36 };
/** Histogramy: lewy i prawy koniec osi, podstawy i największa wysokość słupka. */
export const HIST = { x0: 1.2, x1: 11.0, up: 3.2, down: -1.3, height: 3.0, axisY: -1.5, right: 11.6 };

export const histX = linearScale(AXIS, [HIST.x0, HIST.x1]);

/** Lewy dolny róg komórki siatki dla sesji i (wiersze od góry). */
export function cellOf(i: number): { x: number; y: number } {
  const c = i % GRID.cols;
  const r = Math.floor(i / GRID.cols);
  return { x: GRID.x0 + GRID.pitch * (c + 0.5), y: GRID.top - GRID.pitch * (r + 1) };
}

/** Wymiary klocka-sesji o czasie t (wysokość proporcjonalna do t, najwyższy wypełnia komórkę). */
export function blockSize(t: number, maxTime: number, pitch = GRID.pitch): Vec3 {
  const w = pitch * GRID.fill;
  const h = Math.max(0.04, (pitch * 0.92 * t) / maxTime);
  return [w, h, 0.2];
}

/** Środek klocka sesji i w siatce. */
export function gridPos(i: number, t: number, maxTime: number): Vec3 {
  const { x, y } = cellOf(i);
  const h = blockSize(t, maxTime)[1];
  return [x, y + 0.02 + h / 2, 0];
}

/** Środek pola k paska próby. */
export function slotPos(k: number): Vec3 {
  const c = k % BAR.cols;
  const r = Math.floor(k / BAR.cols);
  return [BAR.x0 + BAR.pitch * (c + 0.5), BAR.top - BAR.pitch * (r + 0.5), 0];
}

/** Kopia klocka w polu paska: ta sama proporcja wysokości co w siatce, podstawa przy dolnej krawędzi pola. */
export function copyPlace(k: number, t: number, maxTime: number): { pos: Vec3; size: Vec3 } {
  const [x, y] = slotPos(k);
  const h = Math.max(0.04, (BAR.size * t) / maxTime);
  return { pos: [x, y - BAR.size / 2 + h / 2, 0.1], size: [BAR.size * 0.8, h, 0.2] };
}

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'value', ...extra });

// ───────────────────────────── klocki ─────────────────────────────

export const sessionInfo = (i: number, t: number): string => `sesja ${fmtInt(i + 1)}: zadanie ${fmtNum(t, 1)} min`;

/** Klocki populacji. `hits[i]` — ile razy sesja wypadła; `glowRepeats` — lampka nad wylosowanymi więcej niż raz. */
export function gridBlocks(time: ArrayLike<number>, maxTime: number, hits: ArrayLike<number> | null, glowRepeats: boolean, blink = true): BlockItem[] {
  const out: BlockItem[] = new Array(time.length);
  for (let i = 0; i < time.length; i++) {
    const h = hits ? hits[i] : 0;
    const info = sessionInfo(i, time[i]);
    out[i] = {
      key: i,
      pos: gridPos(i, time[i], maxTime),
      size: blockSize(time[i], maxTime),
      color: h > 0 ? 'orange' : 'blue',
      tags: h > 1 ? ['populacja', 'w-probie', 'powtorka'] : h > 0 ? ['populacja', 'w-probie'] : ['populacja'],
      glow: glowRepeats && h > 1 && blink,
      info: h > 1 ? `${info} — wylosowana ${fmtInt(h)} razy` : h > 0 ? `${info} — w próbie` : info,
    };
  }
  return out;
}

/** Puste pola paska próby. */
export const SLOTS: BlockItem[] = Array.from({ length: 100 }, (_, k) => ({
  key: k,
  pos: slotPos(k),
  size: [BAR.size, BAR.size, 0.05] as Vec3,
  color: 'grid' as Color,
  opacity: 0.45,
  tags: ['miejsca'],
}));

export interface CopyItem {
  /** Pole paska. */
  k: number;
  /** Numer sesji. */
  i: number;
  /** Czy to powtórka (sesja była już w próbie). */
  repeat: boolean;
  /** 0…1: 0 = klocek w siatce, 1 = w polu paska (lot w animacji). */
  p?: number;
}

/** Kopie wylosowanych klocków w pasku (albo w locie z siatki do paska). */
export function copyBlocks(copies: readonly CopyItem[], time: ArrayLike<number>, maxTime: number, blink = true): BlockItem[] {
  return copies.map(({ k, i, repeat, p = 1 }) => {
    const dest = copyPlace(k, time[i], maxTime);
    const from = gridPos(i, time[i], maxTime);
    const fromSize = blockSize(time[i], maxTime);
    const q = Math.min(1, Math.max(0, p));
    const pos: Vec3 = [from[0] + (dest.pos[0] - from[0]) * q, from[1] + (dest.pos[1] - from[1]) * q, 0.3];
    const size: Vec3 = [fromSize[0] + (dest.size[0] - fromSize[0]) * q, fromSize[1] + (dest.size[1] - fromSize[1]) * q, 0.2];
    return {
      key: `c${k}`,
      pos,
      size,
      color: 'orange',
      glow: repeat && blink && q >= 1,
      tags: repeat ? ['kopie', 'powtorka'] : ['kopie'],
      info: `miejsce ${fmtInt(k + 1)}: ${sessionInfo(i, time[i])}${repeat ? ' — ta sesja jest już w próbie' : ''}`,
    };
  });
}

// ───────────────────────────── histogramy średnich ─────────────────────────────

/** Najwyższy słupek obu histogramów (wspólna podziałka). */
export function histPeak(...sets: Array<ArrayLike<number> | null>): number {
  let peak = 1;
  for (const s of sets) {
    if (!s) continue;
    const { counts } = binCountsOf(s, s.length);
    for (let k = 0; k < counts.length; k++) peak = Math.max(peak, counts[k]);
  }
  return peak;
}

/** Słupki histogramu średnich: jeden klocek na koszyk (stałe klucze), pierwsze `count` wartości. */
export function histBlocks(id: string, values: ArrayLike<number> | null, count: number, base: number, peak: number, tag: string): BlockItem[] {
  const { counts } = binCountsOf(values ?? [], values ? count : 0);
  const w = ((HIST.x1 - HIST.x0) / (counts.length - 1)) * 0.86;
  const out: BlockItem[] = [];
  for (let k = 0; k < counts.length; k++) {
    const c = counts[k];
    const h = c > 0 ? Math.max(0.03, (HIST.height * c) / peak) : 0.01;
    const center = AXIS[0] + k * BIN;
    out.push({
      key: `${id}${k}`,
      pos: [histX(center), base + h / 2, 0],
      size: [w, h, 0.2],
      color: 'orange',
      opacity: c > 0 ? 1 : 0,
      tags: [tag],
      info: `${srednich(c)} od ${fmtFixed(center - BIN / 2, 2)} do ${fmtFixed(center + BIN / 2, 2)} min`,
    });
  }
  return out;
}

export function histAxis(opacity = 1): AxisSpec {
  return {
    kind: 'axis',
    id: 'os',
    from: [HIST.x0, HIST.axisY, 0],
    to: [HIST.x1, HIST.axisY, 0],
    ticks: axisTicks(AXIS, 7, (v) => fmtNum(v, 1)),
    title: 'średnia z próby (min)',
    opacity,
  };
}

// ───────────────────────────── cała scena główna ─────────────────────────────

export interface StageOptions {
  time: Float64Array;
  maxTime: number;
  hits: ArrayLike<number> | null;
  glowRepeats: boolean;
  copies: readonly CopyItem[];
  /** Kursor-„ręka” nad klockiem sesji (numer) albo brak. */
  hand: number | null;
  /** Napis obok tytułu paska (np. „zajęte: 37 z 100”). */
  counter: string;
  up: { values: ArrayLike<number>; count: number; read: string } | null;
  down: { values: ArrayLike<number>; count: number; read: string } | null;
  peak: number;
  /** Kreska średniej bieżącej próby na dolnym histogramie. */
  mark: { value: number; text: string } | null;
  /** Podpis średniej populacji pod siatką (od kroku 1). */
  popMean: string | null;
  /** Tytuł siatki. */
  title: string;
  /** Tytuł paska próby. */
  barTitle: string;
  caption: string;
  blink?: boolean;
  camera?: CameraSpec;
  /** Gotowe klocki siatki i kopii (pamięć podręczna klatek animacji) — zamiast liczenia z `hits` i `copies`. */
  gridItems?: BlockItem[];
  copyItems?: BlockItem[];
}

/** Kreska prawdy (przerywana, ink) przez oba histogramy. */
function truthLine(value: number): LineSeries {
  const x = histX(value);
  return { key: 'prawda', points: [[x, HIST.axisY, 0.4], [x, HIST.up + HIST.height + 0.25, 0.4]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] };
}

export function stage(o: StageOptions, truth: number): { camera: CameraSpec; actors: ActorSpec[]; caption: string } {
  const blink = o.blink ?? true;
  const hand: BlockItem[] = [];
  if (o.hand !== null) {
    const p = gridPos(o.hand, o.time[o.hand], o.maxTime);
    hand.push({ key: 'reka', pos: [p[0], p[1], 0.6], size: GRID.pitch * 1.25, color: 'accent', opacity: 0.45, tags: ['reka'], info: 'kursor losowania' });
  }
  const lines: LineSeries[] = [
    truthLine(truth),
    { key: 'podstawa-gora', points: [[HIST.x0 - 0.3, HIST.up, 0], [HIST.x1 + 0.3, HIST.up, 0]], color: 'grid', width: 1.5 },
  ];
  const labels: LabelItem[] = [
    label('tytul-siatki', [GRID.x0, GRID.top + 0.6, 0], o.title, { style: 'title', anchor: 'left', tags: ['populacja'], keepLit: true }),
    label('legenda-siatki', [GRID.x0, GRID.top - GRID.pitch * 20 - 0.55, 0], 'wysokość klocka = czas wykonania zadania', { style: 'muted', anchor: 'left' }),
    label('tytul-paska', [BAR.x0, BAR.top + 0.42, 0], o.barTitle, { style: 'title', anchor: 'left', tags: ['kopie'], keepLit: true }),
    label('licznik', [HIST.right, BAR.top + 0.42, 0], o.counter, { style: 'normal', anchor: 'right', tags: ['kopie'] }),
    label('tytul-gora', [BAR.x0, HIST.up + HIST.height + 0.75, 0], 'ze zwracaniem', { style: 'title', anchor: 'left', tags: ['hist-ze'], keepLit: true }),
    label('tytul-dol', [BAR.x0, HIST.down + HIST.height + 0.75, 0], 'bez zwracania', { style: 'title', anchor: 'left', tags: ['hist-bez'], keepLit: true }),
    label('legenda-prawdy', [HIST.right, HIST.axisY - 2.8, 0], `przerywana kreska: prawdziwa średnia ${fmtFixed(truth, 1)} min`, { style: 'muted', anchor: 'right', tags: ['prawda'] }),
  ];
  if (o.up?.read) labels.push(label('odczyt-gora', [HIST.right, HIST.up + HIST.height + 0.75, 0], o.up.read, { style: 'normal', anchor: 'right', tags: ['hist-ze'] }));
  if (o.down?.read) labels.push(label('odczyt-dol', [HIST.right, HIST.down + HIST.height + 0.75, 0], o.down.read, { style: 'normal', anchor: 'right', tags: ['hist-bez'] }));
  if (o.popMean) labels.push(label('srednia-pop', [GRID.x0, GRID.top - GRID.pitch * 20 - 1.3, 0], o.popMean, { anchor: 'left', color: 'blue', tags: ['populacja'] }));
  if (o.mark) {
    const xm = histX(Math.min(AXIS[1], Math.max(AXIS[0], o.mark.value)));
    lines.push({ key: 'srednia-proby', points: [[xm, HIST.axisY, 0.5], [xm, HIST.down + HIST.height, 0.5]], color: 'orange', width: 3.5, tags: ['srednia-proby'] });
    const right = xm < (HIST.x0 + HIST.x1) / 2;
    labels.push(label('srednia-proby', [right ? xm + 0.2 : xm - 0.2, HIST.down + HIST.height - 0.3, 0], o.mark.text, { anchor: right ? 'left' : 'right', color: 'orange', tags: ['srednia-proby'] }));
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'populacja', shape: 'box', items: o.gridItems ?? gridBlocks(o.time, o.maxTime, o.hits, o.glowRepeats, blink), glowMinSize: 0.32 },
    { kind: 'blocks', id: 'miejsca', shape: 'box', items: SLOTS },
    { kind: 'blocks', id: 'kopie', shape: 'box', items: o.copyItems ?? copyBlocks(o.copies, o.time, o.maxTime, blink), glowMinSize: 0.3 },
    { kind: 'blocks', id: 'reka', shape: 'sphere', items: hand },
    { kind: 'blocks', id: 'hist-ze', shape: 'box', items: histBlocks('u', o.up?.values ?? null, o.up?.count ?? 0, HIST.up, o.peak, 'hist-ze') },
    { kind: 'blocks', id: 'hist-bez', shape: 'box', items: histBlocks('d', o.down?.values ?? null, o.down?.count ?? 0, HIST.down, o.peak, 'hist-bez') },
    histAxis(),
    { kind: 'lines', id: 'kreski', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: o.camera ?? CAM_MAIN, actors, caption: o.caption };
}

// ───────────────────────────── sceny płaskie (piaskownica, pułapki, zadania) ─────────────────────────────

/** Kamera pułapek (ok. 667 × 450 px). */
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15, viewWidth: 22.4 };
/** Kamera zadań (ok. 624 × 470 px). */
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 21.4 };

export interface FlatHist {
  id: string;
  values: ArrayLike<number>;
  domain: [number, number];
  bins: number;
  x0: number;
  x1: number;
  y0: number;
  height: number;
  tag: string;
  color?: Color;
  /** Wspólna podziałka kilku histogramów (najwyższy słupek); bez — własna. */
  peak?: number;
}

/** Liczby w równych koszykach osi `domain` (wartości spoza — pominięte). */
export function flatCounts(values: ArrayLike<number>, domain: [number, number], bins: number): Uint32Array {
  const c = new Uint32Array(bins);
  const w = (domain[1] - domain[0]) / bins;
  for (let i = 0; i < values.length; i++) {
    const k = Math.floor((values[i] - domain[0]) / w + 1e-9);
    if (k >= 0 && k < bins) c[k]++;
    else if (k === bins && values[i] <= domain[1] + 1e-9) c[bins - 1]++;
  }
  return c;
}

/** Płaski histogram: jeden klocek na koszyk, stałe klucze. */
export function flatHist(o: FlatHist): BlockItem[] {
  const c = flatCounts(o.values, o.domain, o.bins);
  const peak = o.peak ?? Math.max(1, ...c);
  const x = linearScale(o.domain, [o.x0, o.x1]);
  const bw = (o.domain[1] - o.domain[0]) / o.bins;
  const w = ((o.x1 - o.x0) / o.bins) * 0.88;
  const out: BlockItem[] = [];
  for (let k = 0; k < o.bins; k++) {
    const h = c[k] > 0 ? Math.max(0.03, (o.height * c[k]) / peak) : 0.01;
    const lo = o.domain[0] + k * bw;
    out.push({
      key: `${o.id}${k}`,
      pos: [x(lo + bw / 2), o.y0 + h / 2, 0],
      size: [w, h, 0.2],
      color: o.color ?? 'orange',
      opacity: c[k] > 0 ? 1 : 0,
      tags: [o.tag],
      info: `${srednich(c[k])} od ${fmtNum(lo, 2)} do ${fmtNum(lo + bw, 2)} min`,
    });
  }
  return out;
}

/** Oś pozioma sceny płaskiej. */
export function flatAxis(id: string, domain: [number, number], x0: number, x1: number, y: number, title?: string, digits = 1, count = 7): AxisSpec {
  return { kind: 'axis', id, from: [x0, y, 0], to: [x1, y, 0], ticks: axisTicks(domain, count, (v) => fmtNum(v, digits)), ...(title ? { title } : {}) };
}

/** Pionowa kreska (np. prawda, średnia próby) na osi sceny płaskiej. */
export function vline(key: string, x: number, y0: number, y1: number, color: Color, dashed = false, tags: string[] = [key]): LineSeries {
  return { key, points: [[x, y0, 0.3], [x, y1, 0.3]], color, width: dashed ? 2 : 3, dashed, tags };
}

export { label };
