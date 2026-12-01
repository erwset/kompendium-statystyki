/**
 * Lekcja 7.11 — scena płaska: górny pas „jak wyglądają dane” (pierwszy eksperyment), dolny pas — siatka
 * 100 eksperymentów (fioletowe = alarm) i słupki rzeczywistego odsetka alarmów z kreską obietnicy 5%.
 * Wszystkie obrazy mają ten sam zestaw aktorów (puste, gdy niepotrzebne) — animacje nie migają.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, binCounts, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec } from '../../engine/types';
import { ALPHA, EXPERIMENTS, SZEREG, groupSizes, type Alarms, type Scenario, type World } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 22, viewHeight: 20.3 };

const PX0 = -7.4;
const PX1 = 10.4;
const PY0 = 3.6;
const PY1 = 8.4;
const RX0 = -9.8;
const ROW_BEFORE = 7.2;
const ROW_AFTER = 4.9;
/** Rysujemy najwyżej tyle sesji na grupę i próbek na sesję (reszta liczy się w teście, nie mieści się na pasie). */
export const MAX_DRAW_SESSIONS = 40;
export const MAX_DRAW_SAMPLES = 25;

export interface Bar {
  key: string;
  label: string;
  /** Ułamek 0…1 albo null (jeszcze nie policzony). */
  rate: number | null;
  color: Color;
}

export interface ViewSpec {
  strip: { s: Scenario; w: World } | { hist: ArrayLike<number>; axisTitle: string; note: string } | null;
  grid: { alarms: Alarms; shown: number; title: string } | null;
  bars: Bar[];
  barsTitle: string;
  ranking: boolean;
  caption: string;
  overlays?: OverlaySpec[];
}

function niceDomain(lo: number, hi: number): { domain: [number, number]; digits: number } {
  if (!(hi > lo)) {
    lo -= 1;
    hi += 1;
  }
  const t = niceTicks(lo, hi, 5);
  const step = t.length > 1 ? t[1] - t[0] : 1;
  return { domain: [Math.floor(lo / step) * step, Math.ceil(hi / step) * step], digits: step >= 1 ? 0 : 1 };
}

function extent(...arrs: ArrayLike<number>[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const a of arrs) for (let i = 0; i < a.length; i++) {
    lo = Math.min(lo, a[i]);
    hi = Math.max(hi, a[i]);
  }
  return [lo, hi];
}

const emptyAxis = (id: string): AxisSpec => ({ kind: 'axis', id, from: [0, 0, 0], to: [0.001, 0, 0], ticks: [], opacity: 0 });
const jitter = (i: number): number => (((i * 7) % 5) - 2) * 0.17;
const groupColor = (g: 0 | 1): Color => (g === 0 ? 'blue' : 'orange');

/** Górny pas: dane pierwszego eksperymentu w kształcie zależnym od naruszenia. */
function stripActors(strip: ViewSpec['strip']): ActorSpec[] {
  const dots: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  let xAxis: AxisSpec = emptyAxis('dane-os-x');
  let yAxis: AxisSpec = emptyAxis('dane-os-y');
  const bins: BlockItem[] = [];
  if (strip && 'hist' in strip) {
    const { domain, digits } = niceDomain(...extent(strip.hist));
    const k = 30;
    const counts = binCounts(strip.hist, { min: domain[0], max: domain[1], bins: k });
    const top = Math.max(...counts);
    const bw = (PX1 - RX0) / k;
    counts.forEach((c, i) => {
      const h = Math.max(0.001, (c / top) * (PY1 - PY0));
      bins.push({ key: `h${i}`, pos: [RX0 + (i + 0.5) * bw, PY0 + h / 2, 0], size: [bw * 0.9, h, 0.1], color: 'blue', info: `${fmtInt(c)} sesji` });
    });
    xAxis = { kind: 'axis', id: 'dane-os-x', from: [RX0, PY0, 0], to: [PX1, PY0, 0], ticks: axisTicks(domain, 6, (v) => fmtNum(v, digits)), title: strip.axisTitle };
    labels.push({ key: 'pas', pos: [10.6, 9.6, 0.1], text: strip.note, style: 'muted', anchor: 'right', keepLit: true });
  } else if (strip) {
    const { s, w } = strip;
    if (s.v === 'probki') {
      const m = w.m;
      const sessions = w.before.length / m;
      const drawS = Math.min(sessions, MAX_DRAW_SESSIONS);
      const drawM = Math.min(m, MAX_DRAW_SAMPLES);
      const { domain, digits } = niceDomain(...extent(w.before, w.after));
      const yOf = (v: number): number => PY0 + ((v - domain[0]) / (domain[1] - domain[0])) * (PY1 - PY0);
      yAxis = { kind: 'axis', id: 'dane-os-y', from: [PX0, PY0, 0], to: [PX0, PY1, 0], ticks: axisTicks(domain, 4, (v) => fmtNum(v, digits)), tickDir: [-1, 0, 0], title: 'czas klatki próbki [ms]' };
      const dx = (PX1 - PX0 - 0.6) / (2 * drawS);
      const size = Math.min(0.2, dx * 0.7);
      ([0, 1] as const).forEach((g) => {
        const xs = g === 0 ? w.before : w.after;
        for (let i = 0; i < drawS; i++) {
          const x = PX0 + 0.5 + (g * drawS + i) * dx;
          for (let j = 0; j < drawM; j++) {
            dots.push({ key: `d${g}-${i}-${j}`, pos: [x, yOf(xs[i * m + j]), 0.1], size, color: groupColor(g), tags: [g === 0 ? 'przed' : 'po'] });
          }
        }
      });
      const more = sessions > drawS || m > drawM ? ` (na pasie: ${fmtInt(drawS)} × ${fmtInt(drawM)})` : '';
      labels.push(
        { key: 'g0', pos: [PX0 + 0.5, PY0 - 0.55, 0.1], text: `przed: ${fmtInt(sessions)} × ${fmtInt(m)}${more}`, style: 'muted', color: 'blue', anchor: 'left' },
        { key: 'g1', pos: [PX1, PY0 - 0.55, 0.1], text: `po: ${fmtInt(sessions)} × ${fmtInt(m)}`, style: 'muted', color: 'orange', anchor: 'right' },
      );
    } else if (s.v === 'szereg') {
      const n = w.before.length;
      const { domain, digits } = niceDomain(...extent(w.before, w.after));
      const yOf = (v: number): number => PY0 + ((v - domain[0]) / (domain[1] - domain[0])) * (PY1 - PY0);
      const xOf = (t: number): number => PX0 + 0.3 + (t / (2 * n - 1)) * (PX1 - PX0 - 0.3);
      yAxis = { kind: 'axis', id: 'dane-os-y', from: [PX0, PY0, 0], to: [PX0, PY1, 0], ticks: axisTicks(domain, 4, (v) => fmtNum(v, digits)), tickDir: [-1, 0, 0], title: 'czas klatki w minucie [ms]' };
      lines.push(
        { key: 'przed', points: Array.from(w.before, (v, t) => [xOf(t), yOf(v), 0.1]), color: 'blue', width: 2, tags: ['przed'] },
        { key: 'po', points: Array.from(w.after, (v, t) => [xOf(n + t), yOf(v), 0.1]), color: 'orange', width: 2, tags: ['po'] },
        { key: 'wdrozenie', points: [[xOf(n - 0.5), PY0, 0.05], [xOf(n - 0.5), PY1, 0.05]], color: 'ink', width: 1.5, dashed: true },
      );
      labels.push(
        { key: 'g0', pos: [PX0 + 0.5, PY0 - 0.55, 0.1], text: `${fmtInt(SZEREG.minutes)} minut przed`, style: 'muted', color: 'blue', anchor: 'left' },
        { key: 'g1', pos: [PX1, PY0 - 0.55, 0.1], text: `${fmtInt(SZEREG.minutes)} minut po`, style: 'muted', color: 'orange', anchor: 'right' },
        { key: 'wdr', pos: [xOf(n - 0.5), PY0 - 0.55, 0.1], text: 'wdrożenie', style: 'muted', anchor: 'center' },
      );
    } else {
      const unit = s.v === 'ksztalt' ? 'min' : 'ms';
      const { domain, digits } = niceDomain(...extent(w.before, w.after));
      const xOf = (v: number): number => RX0 + ((v - domain[0]) / (domain[1] - domain[0])) * (PX1 - RX0);
      xAxis = { kind: 'axis', id: 'dane-os-x', from: [RX0, PY0, 0], to: [PX1, PY0, 0], ticks: axisTicks(domain, 6, (v) => fmtNum(v, digits)), title: s.v === 'ksztalt' ? 'długość sesji [min]' : 'średni czas klatki sesji [ms]' };
      const [nb, na] = groupSizes(s);
      ([0, 1] as const).forEach((g) => {
        const xs = g === 0 ? w.before : w.after;
        const row = g === 0 ? ROW_BEFORE : ROW_AFTER;
        for (let i = 0; i < xs.length; i++) {
          dots.push({ key: `d${g}-${i}-0`, pos: [xOf(xs[i]), row + jitter(i), 0.1], size: 0.26, color: groupColor(g), opacity: 0.85, tags: [g === 0 ? 'przed' : 'po'], info: `${g === 0 ? 'przed' : 'po'}, sesja ${fmtInt(i + 1)}: ${fmtFixed(xs[i], 1)} ${unit}` });
        }
        labels.push({ key: `g${g}`, pos: [RX0, row + 0.85, 0.1], text: `${g === 0 ? 'przed' : 'po'}: ${fmtInt(g === 0 ? nb : na)} sesji`, style: 'muted', color: groupColor(g), anchor: 'left' });
      });
    }
    labels.push({ key: 'pas', pos: [10.6, 9.6, 0.1], text: `eksperyment 1 z ${fmtInt(EXPERIMENTS)}`, style: 'muted', anchor: 'right', keepLit: true });
  }
  return [
    xAxis,
    yAxis,
    { kind: 'blocks', id: 'dane-kropki', shape: 'sphere', items: dots },
    { kind: 'blocks', id: 'dane-histogram', shape: 'box', items: bins },
    { kind: 'lines', id: 'dane-linie', series: lines },
    { kind: 'labels', id: 'dane-podpisy', items: labels },
  ];
}

const GX0 = -9.8;
const GY0 = 0;
/** Wysokość tytułów dolnego pasa (pod tytułem osi górnego pasa także w mniejszym kadrze pułapek). */
const LOW_TITLE_Y = 0.7;
const PITCH = 0.74;

function gridActors(grid: ViewSpec['grid']): ActorSpec[] {
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  if (grid) {
    const { alarms, shown } = grid;
    let count = 0;
    for (let k = 0; k < EXPERIMENTS; k++) {
      const done = k < shown && k < alarms.length;
      const hit = done && alarms[k];
      if (hit) count++;
      items.push({
        key: `e${k}`,
        pos: [GX0 + (k % 10) * PITCH, GY0 - Math.floor(k / 10) * PITCH, 0],
        size: [PITCH * 0.82, PITCH * 0.82, 0.1],
        color: !done ? 'muted' : hit ? 'accent' : 'neutral',
        opacity: done ? 1 : 0.25,
        glow: hit,
        tags: ['eksperymenty', hit ? 'alarm' : 'cisza'],
        info: done ? `eksperyment ${fmtInt(k + 1)}: ${hit ? `alarm (p < ${fmtNum(ALPHA)})` : 'bez alarmu'}` : `eksperyment ${fmtInt(k + 1)}: jeszcze nie policzony`,
      });
    }
    labels.push(
      { key: 'siatka', pos: [GX0 - 0.37, LOW_TITLE_Y, 0.1], text: grid.title, style: 'title', anchor: 'left', keepLit: true },
      { key: 'licznik', pos: [GX0 - 0.37, GY0 - 9 * PITCH - 0.95, 0.1], text: `alarmy: ${fmtInt(count)} na ${fmtInt(Math.min(shown, EXPERIMENTS))}`, style: 'value', color: 'accent', anchor: 'left', tags: ['alarm'] },
    );
  }
  return [
    { kind: 'blocks', id: 'siatka', shape: 'box', items },
    { kind: 'labels', id: 'siatka-podpisy', items: labels },
  ];
}

function barsActors(v: ViewSpec): ActorSpec[] {
  const f = v.ranking ? { x0: -7.4, x1: 8.2, y0: -8.4, h: 15, titleAt: [-10.6, 9.6] as const } : { x0: -1.0, x1: 8.2, y0: -6.4, h: 6.4, titleAt: [-1.4, LOW_TITLE_Y] as const };
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'tytul', pos: [f.titleAt[0], f.titleAt[1], 0.1], text: v.barsTitle, style: 'title', anchor: 'left', keepLit: true }];
  const slot = (f.x1 - f.x0 - 0.3) / Math.max(1, v.bars.length);
  const width = Math.min(1.6, slot * 0.62);
  v.bars.forEach((b, i) => {
    const x = f.x0 + 0.3 + slot * (i + 0.5);
    const h = Math.max(0.02, (b.rate ?? 0) * f.h);
    items.push({ key: b.key, pos: [x, f.y0 + h / 2, 0], size: [width, h, 0.2], color: b.color, opacity: b.rate === null ? 0.2 : 0.9, tags: [`slupek-${b.key}`], info: b.rate === null ? `${b.label}: jeszcze nie policzony` : `${b.label}: ${fmtPct(b.rate)}` });
    labels.push({ key: `n-${b.key}`, pos: [x, f.y0 - 0.45, 0.1], text: b.label, style: 'muted', anchor: 'center' });
    if (b.rate !== null) labels.push({ key: `v-${b.key}`, pos: [x, f.y0 + h + 0.35, 0.1], text: fmtPct(b.rate), style: 'value', color: b.color === 'blueSoft' ? 'blue' : b.color, anchor: 'center', tags: [`slupek-${b.key}`] });
  });
  labels.push({ key: 'obietnica', pos: [f.x1 + 0.2, f.y0 + ALPHA * f.h, 0.1], text: 'obietnica', style: 'muted', anchor: 'left', keepLit: true });
  return [
    { kind: 'axis', id: 'slupki-os', from: [f.x0, f.y0, 0], to: [f.x0, f.y0 + f.h, 0], ticks: axisTicks([0, 100], v.ranking ? 4 : 2, (p) => `${fmtNum(p)}%`), tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'lines', id: 'obietnica', series: [{ key: 'piec', points: [[f.x0, f.y0 + ALPHA * f.h, 0.2], [f.x1, f.y0 + ALPHA * f.h, 0.2]], color: 'ink', width: 1.5, dashed: true, tags: ['obietnica'] }] },
    { kind: 'labels', id: 'slupki-podpisy', items: labels },
  ];
}

export function sceneOf(v: ViewSpec): SceneSpec {
  return { camera: CAM, actors: [...stripActors(v.strip), ...gridActors(v.grid), ...barsActors(v)], overlays: v.overlays, caption: v.caption };
}

// ───────────────────────────── pułapka 3: mapa 5 × 5 ─────────────────────────────

export const CAM_MAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 22, viewHeight: 14.9 };

export interface MapCell {
  row: number;
  col: number;
  rate: number;
  selected: boolean;
}

const mapPct = (r: number): string => fmtPct(r, r < 0.01 ? 1 : 0);

/** Mapa rzeczywistego odsetka fałszywych alarmów: wiersze — stosunek odchyleń (góra = największy), kolumny — liczebności. */
export function mapScene(cells: MapCell[], rowLabels: string[], colLabels: string[], total: number, caption: string): SceneSpec {
  const C = 2.1;
  const x0 = -3.6;
  const yTop = 4.6;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (const c of cells) {
    const x = x0 + c.col * C;
    const y = yTop - (rowLabels.length - 1 - c.row) * C;
    const warm = c.rate > ALPHA * 1.2;
    const cold = c.rate < ALPHA * 0.6;
    items.push({ key: `m${c.row}-${c.col}`, pos: [x, y, 0], size: [C * 0.92, C * 0.92, 0.1], color: warm ? 'orange' : cold ? 'blue' : 'neutral', opacity: warm ? Math.min(1, 0.3 + c.rate * 2) : cold ? 0.35 : 0.3, glow: c.selected, tags: c.selected ? ['wybrane'] : [], info: `${rowLabels[c.row]}, ${colLabels[c.col]}: ${mapPct(c.rate)}` });
    labels.push({ key: `t${c.row}-${c.col}`, pos: [x, y, 0.2], text: mapPct(c.rate), style: c.selected ? 'value' : 'muted', anchor: 'center' });
  }
  rowLabels.forEach((t, r) => labels.push({ key: `r${r}`, pos: [x0 - C / 2 - 0.3, yTop - (rowLabels.length - 1 - r) * C, 0.2], text: t, style: 'muted', anchor: 'right' }));
  colLabels.forEach((t, c) => labels.push({ key: `c${c}`, pos: [x0 + c * C, yTop - (rowLabels.length - 1) * C - C / 2 - 0.45, 0.2], text: t, style: 'muted', anchor: 'center' }));
  labels.push(
    { key: 'os-x', pos: [x0 + 2 * C, yTop - (rowLabels.length - 1) * C - C / 2 - 1.2, 0.2], text: `liczebności przed : po (razem ${fmtInt(total)} sesji)`, style: 'normal', anchor: 'center', keepLit: true },
    { key: 'os-y', pos: [x0 - C / 2 - 0.3, yTop + C / 2 + 0.5, 0.2], text: 'odchylenie po / przed', style: 'normal', anchor: 'right', keepLit: true },
  );
  return { camera: CAM_MAP, actors: [{ kind: 'blocks', id: 'mapa', shape: 'box', items }, { kind: 'labels', id: 'mapa-podpisy', items: labels }], caption };
}
