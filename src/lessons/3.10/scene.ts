/**
 * Lekcja 3.10 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna):
 *   - góra: OŚ CZASU 10 minut — błędy jako pomarańczowe kreski, przerwy między nimi jako niebieskie odcinki pod osią;
 *   - dół: HISTOGRAM PRZERW (koszyki co 10 s, 0–180 s): słupki niebieskie (pomarańczowe — przerwy dłuższe niż próg),
 *     krzywa `ink` = rozkład wykładniczy (liczba przerw × szerokość koszyka × gęstość), znaczniki `accent`,
 *     przerywany pomarańczowy obrys = histogram „reszty czekania” przeskalowany do udziałów;
 *   - albo (krok 6 i 7, piaskownica) KRZYWA „odsetek przerw dłuższych niż t”, oś pionowa liniowa albo logarytmiczna.
 * Wszyscy aktorzy są w każdym obrazie (czasem pusto, osie przezroczyste), żeby przejścia i animacje nie migały.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtCountCase } from '../../engine/format';
import { axisTicks, logAxisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { LOG_MIN, SEC, TL_MIN } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const przerw = (n: number): string => fmtCount(n, 'przerwa', 'przerwy', 'przerw');
/** Dopełniacz/miejscownik: „z 1 przerwy”, „z 391 przerw”. */
export const przerwGen = (n: number): string => fmtCountCase(n, 'przerwy', 'przerw');
export const bledow = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
/** Sekundy z jednym miejscem po przecinku (stała liczba miejsc). */
export const s1 = (x: number): string => `${fmtFixed(x, 1)} s`;
/** Liczba sekund bez zbędnych zer („30 s”, „20,8 s”). */
export const sek = (x: number, d = 1): string => `${fmtNum(x, d)} s`;
/** Szansa z trzema / czterema miejscami. */
export const p3 = (x: number): string => fmtFixed(x, 3);
export const p4 = (x: number): string => fmtFixed(x, 4);
/** Szansa ogona z pięcioma miejscami: × 2 880 przerw daje błąd zaokrąglenia < 0,02 alarmu. */
export const p5 = (x: number): string => fmtFixed(x, 5);
/** Tempo na ekranie: „2”, „0,7”. */
export const rateText = (r: number): string => fmtNum(r, 1);
/** Procent bez zbędnych zer na osi („0,1%”, „10%”). */
export const pctTick = (v: number): string => `${fmtNum(v * 100, 1)}%`;

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── układ ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
}

export interface Layout {
  cam: CameraSpec;
  left: number;
  right: number;
  titleY: number;
  legendY: number;
  /** Oś czasu: od x0 do x1 na wysokości y; odcinki przerw na wysokości lane. */
  tl: { x0: number; x1: number; y: number; lane: number };
  box: Box;
}

/** Kroki i piaskownica (obszar ok. 684 × 631 px). */
export const STEP_LAYOUT: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 },
  left: -11.2,
  right: 11.2,
  titleY: 10.15,
  legendY: 9.4,
  tl: { x0: -10, x1: 10, y: 7.2, lane: 5.85 },
  box: { x0: -9.3, x1: 10.4, y0: -7.7, h: 10 },
};

// ───────────────────────────── histogram ─────────────────────────────

export interface Marker {
  key: string;
  value: number;
  text: string;
  /** Rząd podpisu nad wykresem (0 najniżej). */
  row: number;
  tag?: string;
}

/** Słupek w ruchu (krok 4): kopia koszyka przesuwana o próg w lewo i przeskalowywana. */
export interface Moving {
  key: string;
  /** Lewy brzeg w jednostkach koszyka (może być ułamkowy w trakcie ruchu). */
  bin: number;
  h: number;
  opacity: number;
}

export interface HistLook {
  bw: number;
  nb: number;
  counts: number[];
  /** Koszyki od tego numeru pomarańczowe (przerwy dłuższe niż próg). */
  orangeFrom?: number | null;
  /** Koszyki o numerach mniejszych niż ta liczba pomarańczowe (przerwy krótsze niż próg). */
  orangeBelow?: number | null;
  /** Krzywa modelu: wysokość = n × bw × gęstość(x). */
  model?: { n: number; pdf: (x: number) => number; opacity?: number } | null;
  /** Przerywany obrys (już przeskalowany). */
  resid?: { heights: number[]; opacity: number } | null;
  moving?: Moving[];
  vline?: { x: number; text: string; opacity?: number } | null;
  markers: Marker[];
  top: number;
  xTitle: string;
  yTitle: string;
  /** Format podpisów osi x. */
  xFmt?: (v: number) => string;
  opacity?: number;
}

export const EMPTY_HIST: HistLook = { bw: 1, nb: 1, counts: [0], markers: [], top: 1, xTitle: '', yTitle: '', opacity: 0 };

/**
 * Skala pionowa: najwyższy słupek (albo słupek obrysu z `extra`); krzywa przy zerze może sięgać wyżej,
 * ale najwyżej do 1,6 × najwyższy słupek (przy wąskiej średniej krzywa przy zerze jest dużo wyżej niż koszyk) — dalej jest ucięta.
 */
export function histTop(counts: number[], model?: { n: number; pdf: (x: number) => number } | null, bw = 1, extra: number[] = []): number {
  let m = Math.max(1, ...counts, ...extra);
  if (model) m = Math.max(m, Math.min(model.n * bw * model.pdf(0), 1.6 * m));
  return m * 1.08;
}

const ROW = 0.75;

export function histActors(box: Box, o: HistLook, id = ''): { actors: ActorSpec[]; labels: LabelItem[] } {
  const span = o.bw * o.nb;
  const ux = (box.x1 - box.x0) / span;
  const X = (v: number): number => box.x0 + Math.min(span, Math.max(0, v)) * ux;
  const Y = (c: number): number => box.y0 + Math.min(box.h, (box.h * c) / o.top);
  const bwU = o.bw * ux;
  const op = o.opacity ?? 1;
  const items: BlockItem[] = [];
  o.counts.forEach((c, i) => {
    if (c <= 0) return;
    const hgt = Y(c) - box.y0;
    const orange = (o.orangeFrom !== null && o.orangeFrom !== undefined && i >= o.orangeFrom) || (o.orangeBelow !== null && o.orangeBelow !== undefined && i < o.orangeBelow);
    const a = o.bw * i;
    items.push({
      key: `${id}b${i}`,
      pos: [box.x0 + (i + 0.5) * bwU, box.y0 + hgt / 2, 0],
      size: [bwU * 0.88, hgt, 0.3],
      color: orange ? 'orange' : 'blue',
      opacity: op,
      tags: [orange ? 'ogon' : 'dane'],
      info: `${fmtNum(a, 2)}–${fmtNum(a + o.bw, 2)}: ${przerw(c)}`,
    });
  });
  const moving: BlockItem[] = (o.moving ?? [])
    .filter((m) => m.h > 0)
    .map((m) => {
      const hgt = Y(m.h) - box.y0;
      return { key: `${id}${m.key}`, pos: [box.x0 + (m.bin + 0.5) * bwU, box.y0 + hgt / 2, 0.2], size: [bwU * 0.7, hgt, 0.2], color: 'orange', opacity: m.opacity * op, tags: ['reszta'] };
    });
  const series: LineSeries[] = [];
  if (o.model) {
    const pts: Vec3[] = [];
    const N = 90;
    for (let k = 0; k <= N; k++) {
      const x = (span * k) / N;
      pts.push([X(x), Y(o.model.n * o.bw * o.model.pdf(x)), 0.5]);
    }
    series.push({ key: `${id}model`, points: pts, color: 'ink', width: 2, opacity: (o.model.opacity ?? 1) * op, tags: ['wzor'] });
  }
  if (o.resid) {
    const pts: Vec3[] = [[box.x0, box.y0, 0.55]];
    o.resid.heights.forEach((c, i) => pts.push([box.x0 + i * bwU, Y(c), 0.55], [box.x0 + (i + 1) * bwU, Y(c), 0.55]));
    pts.push([box.x1, box.y0, 0.55]);
    series.push({ key: `${id}reszta`, points: pts, color: 'orange', width: 2.5, dashed: true, opacity: o.resid.opacity * op, tags: ['reszta'] });
  }
  const labels: LabelItem[] = [];
  const markTop = box.y0 + box.h + 0.5;
  for (const m of o.markers) {
    const x = X(m.value);
    const y = markTop + m.row * ROW;
    series.push({ key: `${id}m-${m.key}`, points: [[x, box.y0, 0.6], [x, y - 0.25, 0.6]], color: 'accent', width: 2.5, opacity: op, tags: [m.tag ?? m.key] });
    const right = x > box.x0 + (box.x1 - box.x0) * 0.6;
    labels.push(label(`${id}m-${m.key}`, [right ? x - 0.1 : Math.max(x + 0.1, box.x0 + 2.4), y, 0], m.text, { style: 'value', color: 'accent', anchor: right ? 'right' : 'left', tags: [m.tag ?? m.key], opacity: op }));
  }
  if (o.vline) {
    const x = X(o.vline.x);
    const vo = (o.vline.opacity ?? 1) * op;
    const y = box.y0 + box.h * 0.62;
    series.push({ key: `${id}prog`, points: [[x, box.y0, 0.6], [x, box.y0 + box.h * 0.7, 0.6]], color: 'accent', width: 2.5, dashed: true, opacity: vo, tags: ['cisza'] });
    labels.push(label(`${id}prog`, [x + 0.12, y, 0], o.vline.text, { style: 'value', color: 'accent', anchor: 'left', tags: ['cisza'], opacity: vo }));
  }
  const fmt = o.xFmt ?? ((v: number) => fmtInt(v));
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${id}slupki`, shape: 'box', items },
    { kind: 'blocks', id: `${id}ruch`, shape: 'box', items: moving },
    { kind: 'lines', id: `${id}linie`, series },
    { kind: 'axis', id: `${id}os-x`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: axisTicks([0, span], 6, fmt), title: o.xTitle, opacity: op },
    { kind: 'axis', id: `${id}os-y`, from: [box.x0 - 0.3, box.y0, 0], to: [box.x0 - 0.3, box.y0 + box.h, 0], ticks: axisTicks([0, o.top], 4, fmtInt), tickDir: [-1, 0, 0], title: o.yTitle, opacity: op },
  ];
  return { actors, labels };
}

// ───────────────────────────── krzywa „dłużej niż t” ─────────────────────────────

export interface SurvLook {
  tMax: number;
  log: boolean;
  /** Punkty z danych [t, odsetek]. */
  data: Array<[number, number]>;
  /** Średnia modelu (s). */
  mean: number;
  thr?: { t: number; text: string } | null;
  xTitle: string;
  opacity?: number;
}

export function survActors(box: Box, o: SurvLook | null, id = ''): { actors: ActorSpec[]; labels: LabelItem[] } {
  const op = o ? (o.opacity ?? 1) : 0;
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  let xTicks: ReturnType<typeof axisTicks> = [];
  let yTicks: ReturnType<typeof axisTicks> = [];
  if (o) {
    const X = (t: number): number => box.x0 + (Math.min(o.tMax, Math.max(0, t)) / o.tMax) * (box.x1 - box.x0);
    const Y = (p: number): number => {
      if (!o.log) return box.y0 + box.h * Math.min(1, Math.max(0, p));
      const lp = Math.log10(Math.max(LOG_MIN, Math.min(1, p)));
      const l0 = Math.log10(LOG_MIN);
      return box.y0 + (box.h * (lp - l0)) / -l0;
    };
    const model: Vec3[] = [];
    const N = 90;
    for (let k = 0; k <= N; k++) {
      const t = (o.tMax * k) / N;
      model.push([X(t), Y(Math.exp(-t / o.mean)), 0.5]);
    }
    series.push({ key: `${id}s-model`, points: model, color: 'ink', width: 2, opacity: op, tags: ['wzor'] });
    if (o.data.length > 1) series.push({ key: `${id}s-dane`, points: o.data.map(([t, p]) => [X(t), Y(p), 0.55] as Vec3), color: 'blue', width: 3, opacity: op, tags: ['dane'] });
    if (o.thr && o.thr.t <= o.tMax) {
      const x = X(o.thr.t);
      const yp = Y(Math.exp(-o.thr.t / o.mean));
      series.push({ key: `${id}s-prog`, points: [[x, box.y0, 0.6], [x, box.y0 + box.h * 0.75, 0.6]], color: 'accent', width: 2.5, dashed: true, opacity: op, tags: ['ogon'] });
      labels.push(label(`${id}s-prog`, [x + 0.12, Math.min(box.y0 + box.h * 0.85, Math.max(yp + 0.6, box.y0 + box.h * 0.45)), 0], o.thr.text, { style: 'value', color: 'accent', anchor: 'left', tags: ['ogon'], opacity: op }));
    }
    xTicks = axisTicks([0, o.tMax], 6, (v) => fmtInt(v));
    yTicks = o.log ? logAxisTicks([LOG_MIN, 1], 4, pctTick) : axisTicks([0, 1], 4, (v) => `${fmtInt(v * 100)}%`);
  }
  const actors: ActorSpec[] = [
    { kind: 'lines', id: `${id}krzywa`, series },
    { kind: 'axis', id: `${id}os-x-p`, from: [box.x0, box.y0, 0], to: [box.x1, box.y0, 0], ticks: xTicks, title: o ? o.xTitle : undefined, opacity: op },
    {
      kind: 'axis',
      id: `${id}os-y-p`,
      from: [box.x0 - 0.3, box.y0, 0],
      to: [box.x0 - 0.3, box.y0 + box.h, 0],
      ticks: yTicks,
      tickDir: [-1, 0, 0],
      title: o ? (o.log ? 'odsetek (log)' : 'odsetek przerw') : undefined,
      opacity: op,
    },
  ];
  return { actors, labels };
}

// ───────────────────────────── oś czasu ─────────────────────────────

export interface TimelineLook {
  /** Chwile błędów (s) w oknie 0…600 s. */
  times: number[];
  /** Do której chwili (s) czas już upłynął. */
  until: number;
  /** Przerwy dłuższe niż ta liczba sekund pomarańczowe na osi (krok 4); null — wszystkie niebieskie. */
  orangeOver?: number | null;
}

const SPAN_S = TL_MIN * SEC;

export function timelineActors(L: Layout, t: TimelineLook | null): ActorSpec[] {
  const { x0, x1, y, lane } = L.tl;
  const tx = (s: number): number => x0 + (Math.min(SPAN_S, s) / SPAN_S) * (x1 - x0);
  const ticks: BlockItem[] = [];
  const gaps: BlockItem[] = [];
  if (t) {
    t.times.forEach((at, j) => {
      if (at > t.until) return;
      ticks.push({ key: j, pos: [tx(at), y + 0.32, 0.2], size: [0.07, 0.55, 0.1], color: 'orange', tags: ['bledy'], info: `błąd w ${fmtNum(at, 1)} s` });
      const end = t.times[j + 1];
      if (end === undefined) return;
      const done = end <= t.until;
      const e = done ? end : Math.min(t.until, end);
      if (e - at <= 0.01) return;
      const len = end - at;
      const orange = done && t.orangeOver !== null && t.orangeOver !== undefined && len > t.orangeOver;
      const a = tx(at) + 0.04;
      const b = Math.max(a + 0.02, tx(e) - (done ? 0.04 : 0));
      gaps.push({
        key: j,
        pos: [(a + b) / 2, lane, 0],
        size: [b - a, 0.3, 0.1],
        color: done ? (orange ? 'orange' : 'blue') : 'blueSoft',
        tags: [orange ? 'ogon' : 'dane'],
        info: done ? `przerwa ${fmtInt(j + 1)}: ${fmtNum(len, 1)} s` : 'przerwa trwa',
      });
    });
  }
  const axTicks = Array.from({ length: TL_MIN + 1 }, (_, m) => ({ t: m / TL_MIN, label: m === TL_MIN ? `${fmtInt(m)} min` : fmtInt(m) }));
  return [
    { kind: 'blocks', id: 'bledy', shape: 'box', items: ticks },
    { kind: 'blocks', id: 'przerwy', shape: 'box', items: gaps },
    { kind: 'axis', id: 'os-czasu', from: [x0, y, 0], to: [x1, y, 0], ticks: axTicks, opacity: t ? 1 : 0 },
  ];
}

// ───────────────────────────── cała scena kroków ─────────────────────────────

export interface Look {
  title: string;
  legend: string;
  counter?: string;
  caption: string;
  timeline: TimelineLook | null;
  hist: HistLook | null;
  surv: SurvLook | null;
  /** Gotowa oś czasu (klatki animacji liczą ją raz). */
  timelineCache?: ActorSpec[];
}

export function sceneOf(o: Look, L: Layout = STEP_LAYOUT): SceneSpec {
  const h = histActors(L.box, o.hist ?? EMPTY_HIST);
  const sv = survActors(L.box, o.surv);
  const labels: LabelItem[] = [...h.labels, ...sv.labels];
  labels.push(label('tytul', [L.left, L.titleY, 0], o.title, { style: 'title', anchor: 'left', keepLit: true }));
  labels.push(label('legenda', [L.left, L.legendY, 0], o.legend, { style: 'muted', anchor: 'left' }));
  if (o.counter) labels.push(label('licznik', [L.right, L.titleY, 0], o.counter, { style: 'value', color: 'orange', anchor: 'right', tags: ['bledy'] }));
  const actors: ActorSpec[] = [...(o.timelineCache ?? timelineActors(L, o.timeline)), ...h.actors, ...sv.actors, { kind: 'labels', id: 'podpisy', items: labels }];
  return { camera: L.cam, actors, caption: o.caption };
}
