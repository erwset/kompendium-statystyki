/**
 * Lekcja 4.15 — sceny. Każdy obraz ma ten sam zestaw aktorów (puste listy, gdy części nie ma),
 * więc animacje przechodzą płynnie między krokami. Części: rząd 40 sesji z tacką próby (krok 1),
 * zbiornik nad taśmą strumienia (kroki 2–3), drabina ułamków (krok 4), histogram zachowań (kroki 5–6).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { type Swap } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 20, viewWidth: 22 };
/** Pułapki i zadania (kadr szerszy niż wysoki). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, -3, 30], target: [0, -3, 0], viewHeight: 14.6, viewWidth: 22 };

/** Format kresek osi: tyle miejsc po przecinku, ile wymaga krok (ok. jednej czwartej zakresu). */
const tickFmt = (yMax: number) => (v: number): string => fmtFixed(v, Math.max(0, Math.ceil(-Math.log10(yMax / 4))));

type Line = { key: string; points: Vec3[]; color: Color; width: number; opacity: number; dashed?: boolean };

// ───────── krok 1: rząd sesji ─────────

export interface PopSpec { n: number; k: number; swaps: readonly Swap[]; done: number; order: readonly number[]; moving?: { swap: Swap; f: number }; opacity?: number }
const POP_COLS = 20, POP_Y = 5, POP_DY = 1.7;
const popXY = (p: number): [number, number] => [((p % POP_COLS) - (POP_COLS - 1) / 2) * 1.0, POP_Y - Math.floor(p / POP_COLS) * POP_DY];

function popActors(pop: PopSpec | null): ActorSpec[] {
  const blocks: BlockItem[] = [], labels: LabelItem[] = [], tray: BlockItem[] = [], arcs: Line[] = [];
  if (pop) {
    const op = pop.opacity ?? 1, pos = pop.order.map((_, p) => popXY(p));
    if (pop.moving) {
      const { swap: { i, j }, f } = pop.moving, [xi, yi] = popXY(i), [xj, yj] = popXY(j), lift = Math.sin(Math.PI * f) * 1.2;
      pos[i] = [xi + (xj - xi) * f, yi + (yj - yi) * f + lift];
      if (i !== j) pos[j] = [xj + (xi - xj) * f, yj + (yi - yj) * f - lift * 0.5];
      arcs.push({ key: 'luk', points: Array.from({ length: 15 }, (_, s) => { const t = s / 14; return [xi + (xj - xi) * t, yi + (yj - yi) * t + 0.7 + Math.sin(Math.PI * t) * 1.2, 0.4]; }), color: 'accent', width: 3, opacity: op * Math.sin(Math.PI * Math.min(1, f * 1.2)) });
    }
    pop.order.forEach((e, p) => {
      const [x, y] = pos[p], inSample = p < pop.done, current = pop.moving && (p === pop.moving.swap.i || p === pop.moving.swap.j);
      blocks.push({ key: `s${e}`, pos: [x, y, 0], size: [0.8, 0.8, 0.2], color: current ? 'accent' : inSample ? 'blue' : 'blueSoft', opacity: op, tags: [inSample ? 'proba' : 'sesja'], info: `sesja ${e + 1}: miejsce ${p + 1}${inSample ? ' (w próbie)' : ''}` });
      labels.push({ key: `s${e}`, pos: [x, y, 0.3], text: fmtInt(e + 1), style: 'normal', opacity: current ? 0 : op }); // lecący klocek bez numeru — nie nachodzi na sąsiadów
    });
    const [x0] = popXY(0), [x1] = popXY(pop.k - 1);
    tray.push({ key: 'tacka', pos: [(x0 + x1) / 2, POP_Y, -0.3], size: [x1 - x0 + 1.1, 1.2, 0.05], color: 'neutral', opacity: 0.35 * op, tags: ['proba'], info: `tacka próby: miejsca 1–${pop.k}` });
    labels.push({ key: 'tacka', pos: [(x0 + x1) / 2, POP_Y + 1.05, 0.3], text: `próba: ${fmtInt(pop.k)} miejsc`, style: 'muted', opacity: op });
  }
  return [
    { kind: 'blocks', id: 'tacka', shape: 'box', items: tray },
    { kind: 'blocks', id: 'sesje', shape: 'box', items: blocks },
    { kind: 'lines', id: 'luk', series: arcs },
    { kind: 'labels', id: 'sesje-podpisy', items: labels },
  ];
}

// ───────── kroki 2–3: zbiornik i taśma ─────────

/** Kolor klocka na taśmie: w zbiorniku, wypadł, przejechał, jeszcze nie przyszedł, bieżący. */
export type ItemState = 'in' | 'out' | 'pass' | 'wait' | 'now';
export interface StreamSpec {
  k: number;
  /** Zawartość przegródek (numer zgłoszenia, 0 = pusta). */
  slots: readonly number[];
  items: readonly ItemState[];
  heading?: string;
  title: string;
  /** Lecący klocek: zgłoszenie (numer) z taśmy do przegródki, postęp 0…1. */
  flying?: { item: number; slot: number; f: number };
  opacity?: number;
}
const SLOT_Y = 7.2, SLOT_DX = 1.5, BELT_COLS = 15, BELT_DX = 1.3, BELT_Y = 2.6, BELT_DY = 1.7;
const slotX = (s: number, k: number): number => (s - (k - 1) / 2) * SLOT_DX;
const beltXY = (item: number): [number, number] => [(((item - 1) % BELT_COLS) - (BELT_COLS - 1) / 2) * BELT_DX, BELT_Y - Math.floor((item - 1) / BELT_COLS) * BELT_DY];
const ITEM_COLOR: Record<ItemState, Color> = { in: 'blue', out: 'orange', pass: 'neutral', wait: 'grid', now: 'accent' };
const ITEM_INFO: Record<ItemState, string> = { in: 'w zbiorniku', out: 'wypadło ze zbiornika', pass: 'przejechało dalej', wait: 'jeszcze nie przyszło', now: 'przychodzi teraz' };

function streamActors(st: StreamSpec | null): ActorSpec[] {
  const frames: BlockItem[] = [], held: BlockItem[] = [], belt: BlockItem[] = [], strip: BlockItem[] = [], fly: BlockItem[] = [], labels: LabelItem[] = [];
  if (st) {
    const op = st.opacity ?? 1;
    for (let s = 0; s < st.k; s++) {
      const x = slotX(s, st.k);
      frames.push({ key: `p${s}`, pos: [x, SLOT_Y, -0.3], size: [1.25, 1.25, 0.05], color: 'neutral', opacity: 0.35 * op, tags: ['zbiornik'], info: `przegródka ${s + 1}` });
      const v = st.slots[s] ?? 0;
      if (v > 0) {
        held.push({ key: `z${s}`, pos: [x, SLOT_Y, 0], size: [0.95, 0.95, 0.2], color: 'blue', opacity: op, tags: ['zbiornik'], info: `przegródka ${s + 1}: zgłoszenie ${v}` });
        labels.push({ key: `z${s}`, pos: [x, SLOT_Y, 0.3], text: fmtInt(v), style: 'normal', opacity: op });
      }
    }
    labels.push({ key: 'tytul', pos: [0, SLOT_Y + 1.25, 0.3], text: st.title, style: 'title', opacity: op });
    for (let r = 0; r * BELT_COLS < st.items.length; r++) {
      strip.push({ key: `t${r}`, pos: [0, BELT_Y - r * BELT_DY - 0.62, -0.3], size: [BELT_COLS * BELT_DX + 0.4, 0.14, 0.05], color: 'neutral', opacity: 0.5 * op });
    }
    st.items.forEach((s, idx) => {
      const [x, y] = beltXY(idx + 1);
      belt.push({ key: `b${idx + 1}`, pos: [x, y, 0], size: [0.95, 0.95, 0.2], color: ITEM_COLOR[s], opacity: op * (s === 'wait' ? 0.45 : 1), glow: s === 'now', tags: [s === 'out' ? 'wypadle' : s === 'in' ? 'zbiornik' : 'strumien'], info: `zgłoszenie ${idx + 1}: ${ITEM_INFO[s]}` });
      labels.push({ key: `b${idx + 1}`, pos: [x, y, 0.3], text: fmtInt(idx + 1), style: s === 'wait' ? 'muted' : 'normal', opacity: op });
    });
    if (st.flying) {
      const { item, slot, f } = st.flying, [bx, by] = beltXY(item), sx = slotX(slot, st.k);
      fly.push({ key: 'lot', pos: [bx + (sx - bx) * f, by + (SLOT_Y - by) * f, 0.5], size: [0.95, 0.95, 0.2], color: 'accent', opacity: op, glow: true, tags: ['strumien'], info: `zgłoszenie ${item} wchodzi do przegródki ${slot + 1}` });
    }
    if (st.heading) labels.push({ key: 'naglowek', pos: [0, (SLOT_Y + BELT_Y) / 2 + 0.25, 0.3], text: st.heading, style: 'value', color: 'accent', opacity: op });
  }
  return [
    { kind: 'blocks', id: 'przegrodki', shape: 'box', items: frames },
    { kind: 'blocks', id: 'zbiornik', shape: 'box', items: held },
    { kind: 'blocks', id: 'tasma-tlo', shape: 'box', items: strip },
    { kind: 'blocks', id: 'tasma', shape: 'box', items: belt },
    { kind: 'blocks', id: 'lot', shape: 'box', items: fly },
    { kind: 'labels', id: 'strumien-podpisy', items: labels },
  ];
}

// ───────── krok 4: drabina ułamków ─────────

/** Komórka drabiny: ułamek (licznik, mianownik), cała liczba albo wielokropek; które części się skracają. */
export type Cell = { num: number; den: number; cutNum: boolean; cutDen: boolean } | { whole: number } | { dots: true };
export interface LadderRow { title: string; cells: Cell[]; result: string }
export interface LadderSpec { rows: LadderRow[]; strike: number; opacity?: number }
const LAD_X0 = -8.4, LAD_DX = 2.7, LAD_Y = [5.6, -0.8];

function ladderActors(lad: LadderSpec | null): ActorSpec[] {
  const labels: LabelItem[] = [], bars: Line[] = [], cuts: Line[] = [];
  if (lad) {
    const op = lad.opacity ?? 1;
    lad.rows.forEach((row, r) => {
      const y = LAD_Y[r];
      labels.push({ key: `t${r}`, pos: [0, y + 1.75, 0.3], text: row.title, style: 'title', opacity: op });
      const nCut = row.cells.reduce((a, c) => a + ('num' in c ? Number(c.cutNum) + Number(c.cutDen) : 0), 0);
      let cutNo = 0;
      const cut = (key: string, x: number, yy: number): void => {
        const o = op * Math.max(0, Math.min(1, lad.strike * nCut - cutNo++));
        cuts.push({ key, points: [[x - 0.6, yy - 0.22, 0.5], [x + 0.6, yy + 0.22, 0.5]], color: 'orange', width: 2.5, opacity: o });
      };
      row.cells.forEach((c, i) => {
        const x = LAD_X0 + i * LAD_DX;
        if (i > 0) labels.push({ key: `x${r}-${i}`, pos: [x - LAD_DX / 2, y, 0.3], text: '×', style: 'normal', opacity: op });
        if ('dots' in c) labels.push({ key: `d${r}-${i}`, pos: [x, y, 0.3], text: '…', style: 'normal', opacity: op });
        else if ('whole' in c) labels.push({ key: `w${r}-${i}`, pos: [x, y, 0.3], text: fmtInt(c.whole), style: 'value', opacity: op });
        else {
          labels.push({ key: `n${r}-${i}`, pos: [x, y + 0.5, 0.3], text: fmtInt(c.num), style: 'normal', opacity: op });
          labels.push({ key: `m${r}-${i}`, pos: [x, y - 0.5, 0.3], text: fmtInt(c.den), style: 'normal', opacity: op });
          bars.push({ key: `f${r}-${i}`, points: [[x - 0.75, y, 0.2], [x + 0.75, y, 0.2]], color: 'ink', width: 1.5, opacity: op });
          if (c.cutDen) cut(`cm${r}-${i}`, x, y - 0.5);
          if (c.cutNum) cut(`cn${r}-${i}`, x, y + 0.5);
        }
      });
      labels.push({ key: `r${r}`, pos: [0, y - 1.6, 0.3], text: row.result, style: 'value', color: 'accent', opacity: op * Math.max(0, Math.min(1, lad.strike * 1.5 - 0.5)) });
    });
  }
  return [
    { kind: 'lines', id: 'drabina-kreski', series: bars },
    { kind: 'lines', id: 'drabina-skreslenia', series: cuts },
    { kind: 'labels', id: 'drabina', items: labels },
  ];
}

// ───────── kroki 5–6: histogram zachowań ─────────

export interface HistSpec {
  n: number;
  /** Średnia liczba zachowań na numer w każdym koszyku. */
  means: readonly number[];
  fair: number;
  fairText: string;
  yMax: number;
  color?: Color;
  binLabel: (b: number) => string;
  opacity?: number;
  heading?: string;
  /** Pionowe położenie: podstawa i wysokość osi. */
  base?: number;
  height?: number;
}
const H_X0 = -7.6, H_X1 = 9.8;

function histActors(h: HistSpec | null): ActorSpec[] {
  const bars: BlockItem[] = [], fair: Line[] = [], labels: LabelItem[] = [];
  let axes: ActorSpec[] = [
    { kind: 'axis', id: 'hist-os-y', from: [H_X0, -8, 0], to: [H_X0, -7, 0], ticks: [], opacity: 0 },
    { kind: 'axis', id: 'hist-os-x', from: [H_X0, -8, 0], to: [H_X0, -7, 0], ticks: [], opacity: 0 },
  ];
  if (h) {
    const op = h.opacity ?? 1, base = h.base ?? -8, H = h.height ?? 9, nb = h.means.length, w = (H_X1 - H_X0 - 0.4) / nb;
    const yOf = (v: number): number => base + (Math.min(v, h.yMax) / h.yMax) * H;
    h.means.forEach((m, b) => {
      const hh = Math.max(0.02, yOf(m) - base);
      bars.push({ key: `h${b}`, pos: [H_X0 + 0.2 + (b + 0.5) * w, base + hh / 2, 0], size: [w * 0.8, hh, 0.2], color: h.color ?? 'blue', opacity: op, tags: ['zachowania'], info: h.binLabel(b) });
    });
    const yf = yOf(h.fair);
    fair.push({ key: 'uczciwie', points: [[H_X0, yf, 0.3], [H_X1, yf, 0.3]], color: 'accent', width: 2.5, dashed: true, opacity: op });
    labels.push({ key: 'uczciwie', pos: [H_X1, yf + 0.45, 0.4], text: h.fairText, style: 'muted', color: 'accent', anchor: 'right', opacity: op });
    if (h.heading) labels.push({ key: 'naglowek', pos: [0, base + H + 2.1, 0.3], text: h.heading, style: 'value', opacity: op });
    const tickNums = [1, ...[0.25, 0.5, 0.75, 1].map((q) => Math.round(q * h.n))].filter((v, i, a) => a.indexOf(v) === i);
    axes = [
      { kind: 'axis', id: 'hist-os-y', from: [H_X0, base, 0], to: [H_X0, base + H, 0], ticks: axisTicks([0, h.yMax], 4, tickFmt(h.yMax)), tickDir: [-1, 0, 0], title: 'zachowań na numer', opacity: op },
      { kind: 'axis', id: 'hist-os-x', from: [H_X0, base, 0], to: [H_X1, base, 0], ticks: tickNums.map((v) => ({ t: (0.2 + ((v - 0.5) / h.n) * (H_X1 - H_X0 - 0.4)) / (H_X1 - H_X0), label: fmtInt(v) })), tickDir: [0, -1, 0], title: 'numer zgłoszenia w godzinie', opacity: op },
    ];
  }
  return [
    ...axes,
    { kind: 'blocks', id: 'hist', shape: 'box', items: bars },
    { kind: 'lines', id: 'hist-uczciwie', series: fair },
    { kind: 'labels', id: 'hist-podpisy', items: labels },
  ];
}

export interface SceneParts {
  pop?: PopSpec | null;
  stream?: StreamSpec | null;
  ladder?: LadderSpec | null;
  hist?: HistSpec | null;
  caption: string;
  camera?: CameraSpec;
  overlays?: OverlaySpec[];
}

export function sceneOf(p: SceneParts): SceneSpec {
  return {
    camera: p.camera ?? CAM,
    actors: [...popActors(p.pop ?? null), ...streamActors(p.stream ?? null), ...ladderActors(p.ladder ?? null), ...histActors(p.hist ?? null)],
    caption: p.caption,
    ...(p.overlays ? { overlays: p.overlays } : {}),
  };
}

// ───────── sceny pułapek i zadań: słupki z kreską ─────────

export interface BarsSpec {
  values: readonly number[];
  colors: readonly Color[];
  labels: readonly string[];
  infos: readonly string[];
  line?: number;
  lineText?: string;
  yMax: number;
  yTitle: string;
  xTitle: string;
  heading: string;
  /** Kropki nad słupkami (np. zachowane zgłoszenia): pozycja słupka (ułamkowa) i kolor. */
  marks?: ReadonlyArray<{ at: number; color: Color; info: string }>;
}

/** Wykres słupkowy w kadrze pułapek/zadań (CAM_FLAT). */
export function barsScene(b: BarsSpec, caption: string): SceneSpec {
  const base = -8.4, H = 7, x0 = -7.4, x1 = 9.6, n = b.values.length, w = (x1 - x0) / n;
  const yOf = (v: number): number => base + (Math.min(v, b.yMax) / b.yMax) * H;
  const bars: BlockItem[] = b.values.map((v, i) => {
    const h = Math.max(0.02, yOf(v) - base);
    return { key: `s${i}`, pos: [x0 + (i + 0.5) * w, base + h / 2, 0], size: [w * 0.75, h, 0.2], color: b.colors[i], tags: [b.colors[i] === 'orange' ? 'obciazenie' : 'slupek'], info: b.infos[i] };
  });
  const marks: BlockItem[] = (b.marks ?? []).map((m, i) => ({ key: `k${i}`, pos: [x0 + m.at * w, base + H + 0.5 + (i % 2) * 0.45, 0.2], size: [0.32, 0.32, 0.32], color: m.color, tags: ['zachowane'], info: m.info }));
  const step = Math.max(1, Math.ceil(n / 12));
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'axis', id: 'os-y', from: [x0, base, 0], to: [x0, base + H, 0], ticks: axisTicks([0, b.yMax], 4, tickFmt(b.yMax)), tickDir: [-1, 0, 0], title: b.yTitle },
      { kind: 'axis', id: 'os-x', from: [x0, base, 0], to: [x1, base, 0], ticks: b.labels.map((l, i) => ({ t: (i + 0.5) / n, label: i % step === 0 ? l : undefined })), tickDir: [0, -1, 0], title: b.xTitle },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: marks },
      { kind: 'lines', id: 'kreska', series: b.line === undefined ? [] : [{ key: 'k', points: [[x0, yOf(b.line), 0.3], [x1, yOf(b.line), 0.3]], color: 'accent', width: 2.5, dashed: true }] },
      { kind: 'labels', id: 'podpisy', items: [
        ...(b.line === undefined ? [] : [{ key: 'kreska', pos: [x1, yOf(b.line) + 0.45, 0.4] as Vec3, text: b.lineText ?? '', style: 'muted' as const, color: 'accent' as const, anchor: 'right' as const }]),
        { key: 'naglowek', pos: [0, base + H + 1.7, 0.3], text: b.heading, style: 'value' },
      ] },
    ],
    caption,
  };
}
