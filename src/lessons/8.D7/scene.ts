/**
 * Lekcja 8.D7 — sceny. Kluczowy obraz kroków: siatka „tester × build” z sumami kolumn (słupki) i wierszy (liczby);
 * wiersze ze stałą odpowiedzią gasną i schodzą za linię; tasowanie „tak” wewnątrz wierszy.
 * Układ liczony w pikselach obszaru kroków, tylko w lewej kolumnie (nakładka karty zajmuje prawy górny róg).
 * Piaskownica i pułapka: uproszczona siatka bez podpisów wierszy (`miniGrid`).
 */
import { ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtPct, plural } from '../../engine/format';
import { unitsPerPixel } from '../../engine/pixels';
import { CARD_AREA, CARD_CAMERA, bandFromPx, type CardCtx } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { BUILDS, K, STREAM_ANIM, isVariable, qParts, rowSums, shuffleRow, type Data } from './model';

const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
const FRAME = bandFromPx(0, CARD_AREA.W, 0, CARD_AREA.H);
const X = (px: number): number => FRAME.x0 + px * U;
const Y = (py: number): number => FRAME.y1 - py * U;

const COL_DX = 80;
const COL_X = [110, 110 + COL_DX, 110 + 2 * COL_DX];
const CELL_W = 64;
const CELL_H = 13;
const ROW0 = 126;
const PITCH = 16.5;
const GAP = 16;
const SUM_X = 330;
const BAR_BASE = 108;
const BAR_PER_TESTER = 3;
const BAR_W = 40;
const SHUFFLES = 8;

/** Liczba testerów w mianowniku: „1 tester”, „3 testerzy”, „12 testerów”. */
export const testers = (n: number): string => `${fmtInt(n)} ${plural(n, 'tester', 'testerzy', 'testerów')}`;

export type Placement = number[][];

/** Kolumny jedynek każdego wiersza w danych (rosnąco). */
export const originalCols = (rows: readonly (readonly number[])[]): Placement => rows.map((r) => r.flatMap((v, j) => (v === 1 ? [j] : [])));

/** Sumy kolumn z (także ułamkowych) położeń kafli: kafel między kolumnami dzieli się proporcjonalnie. */
function sumsOf(cols: Placement): number[] {
  const s = new Array<number>(K).fill(0);
  for (const row of cols) {
    for (const x of row) {
      const lo = Math.min(K - 1, Math.floor(x));
      const w = x - lo;
      s[lo] += 1 - w;
      if (w > 1e-9) s[lo + 1] += w;
    }
  }
  return s;
}

export interface KeyOptions {
  /** 0 = wszystkie wiersze na swoich miejscach, 1 = wiersze ze stałą odpowiedzią przygaszone i za linią. */
  settle?: number;
  /** Położenia kafli (kolumny, także ułamkowe) zamiast danych — tasowanie. */
  cols?: Placement;
  /** Q bieżącego ułożenia i jego widoczność (tylko w animacji tasowania). */
  q?: { value: number; opacity: number };
}

/** Kluczowy obraz kroków. Klucze aktorów stałe między krokami. */
export function keyImage(c: CardCtx<Data>, o: KeyOptions = {}): ActorSpec[] {
  const rows = c.data.rows;
  const n = rows.length;
  const p = o.settle ?? (c.reached('kto') ? 1 : 0);
  const cols = o.cols ?? originalCols(rows);
  const R = rowSums(rows);
  const variable = rows.map(isVariable);
  const m = variable.filter(Boolean).length;
  const finalSlot = (r: number): number => {
    let before = 0;
    for (let i = 0; i < r; i++) if (variable[i] === variable[r]) before++;
    return variable[r] ? before : m + before;
  };
  const rowY = (r: number): number => lerp(ROW0 + r * PITCH, ROW0 + finalSlot(r) * PITCH + (variable[r] ? 0 : GAP), p);
  const gapY = ROW0 + (m - 1) * PITCH + (PITCH + GAP) / 2;
  const sums = sumsOf(cols);
  // w czasie przesuwania wierszy ich podpisy się mijają, więc na ten czas znikają (wracają na nowych miejscach)
  const moving = Math.min(1, Math.max(0, p <= 0.5 ? 1 - p / 0.04 : (p - 0.96) / 0.04));

  const tiles: BlockItem[] = [];
  const muted: BlockItem[] = [];
  const outlines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  rows.forEach((_, r) => {
    const y = rowY(r);
    const fade = variable[r] ? 1 : lerp(1, 0.4, p);
    const tag = fade * moving;
    COL_X.forEach((cx, j) => {
      const l = cx - CELL_W / 2;
      const rr = cx + CELL_W / 2;
      const t = y - CELL_H / 2;
      const b = y + CELL_H / 2;
      outlines.push({ key: `o${r}-${j}`, points: [[X(l), Y(t), 0], [X(rr), Y(t), 0], [X(rr), Y(b), 0], [X(l), Y(b), 0], [X(l), Y(t), 0]], color: 'neutral', width: 1, opacity: fade });
    });
    cols[r].forEach((cj, i) => {
      const tile = { pos: [X(COL_X[0] + cj * COL_DX), Y(y), 0.05] as [number, number, number], size: [(CELL_W - 4) * U, (CELL_H - 3) * U, 0.08] as [number, number, number] };
      const info = `tester T${r + 1}: przycięcie w jednym z buildów (wiersz ma ich ${fmtInt(R[r])})`;
      tiles.push({ key: `t${r}-${i}`, ...tile, color: 'orange', opacity: variable[r] ? 1 : 1 - p, info });
      if (!variable[r]) muted.push({ key: `q${r}-${i}`, ...tile, color: 'muted', opacity: p, info });
    });
    labels.push({ key: `r${r}`, pos: [X(20), Y(y), 0], text: `T${r + 1}`, style: 'muted', anchor: 'left', opacity: tag });
    labels.push({ key: `R${r}`, pos: [X(SUM_X), Y(y), 0], text: fmtInt(R[r]), style: 'muted', color: 'ink', opacity: tag });
  });

  BUILDS.forEach((v, j) => {
    const h = sums[j] * BAR_PER_TESTER;
    labels.push({ key: `c${j}`, pos: [X(COL_X[j]), Y(50), 0], text: `build ${v}`, style: 'normal' });
    labels.push({ key: `s${j}`, pos: [X(COL_X[j]), Y(BAR_BASE - h - 11), 0], text: `${fmtInt(Math.round(sums[j]))} · ${fmtPct(Math.round(sums[j]) / n)}`, style: 'muted', color: 'orange', tags: ['suma'] });
  });
  labels.push({ key: 'razem', pos: [X(SUM_X), Y(50), 0], text: 'razem', style: 'muted' });
  labels.push({ key: 'nic', pos: [X(360), Y(gapY), 0], text: 'nic nie mówią', style: 'muted', anchor: 'right', opacity: Math.min(1, Math.max(0, (p - 0.96) / 0.04)) });
  if (o.q) labels.push({ key: 'qnow', pos: [X(SUM_X), Y(78), 0], text: `Q = ${fmtFixed(o.q.value, 1)}`, style: 'muted', color: 'accent', opacity: o.q.opacity });

  const bars: BlockItem[] = BUILDS.map((_, j) => {
    const h = Math.max(sums[j] * BAR_PER_TESTER, 0.01);
    return { key: `b${j}`, pos: [X(COL_X[j]), Y(BAR_BASE - h / 2), 0.02], size: [BAR_W * U, h * U, 0.05], color: 'orange', tags: ['suma'], info: `build ${BUILDS[j]}: ${fmtInt(Math.round(sums[j]))} przycięć` };
  });

  return [
    { kind: 'lines', id: 'komorki', series: outlines },
    { kind: 'lines', id: 'przerwa', series: [{ key: 'l', points: [[X(14), Y(gapY), 0], [X(360), Y(gapY), 0]], color: 'muted', width: 1, dashed: true, opacity: p }] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'kafle', shape: 'box', items: tiles },
    { kind: 'blocks', id: 'kafle-szare', shape: 'box', items: muted },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}

// ───────────────────────────── tasowanie wewnątrz wierszy (animacja kroku „świat bez efektu”) ─────────────────────────────

/** Kolejne ułożenia: dane → kilka losowych tasowań → dane. Wszystko z jednego strumienia, więc klatka zależy tylko od t. */
export function shuffleSequence(c: CardCtx<Data>): Placement[] {
  const rng = c.env.rng(STREAM_ANIM);
  const rows = c.data.rows;
  const R = rowSums(rows);
  const original = originalCols(rows);
  const seq: Placement[] = [original];
  for (let k = 0; k < SHUFFLES - 1; k++) seq.push(rows.map((r, i) => (isVariable(r) ? shuffleRow(R[i], K, rng) : original[i])));
  seq.push(original);
  return seq;
}

export function shuffleFrame(c: CardCtx<Data>, t: number): ActorSpec[] {
  const seq = shuffleSequence(c);
  const pos = t * (seq.length - 1);
  const k = Math.min(seq.length - 2, Math.floor(pos));
  const e = ease(pos - k);
  const cols = seq[k].map((row, r) => row.map((x, i) => lerp(x, seq[k + 1][r][i], e)));
  const near = seq[e < 0.5 ? k : k + 1];
  return keyImage(c, { cols, q: { value: qParts(near.map((row) => Array.from({ length: K }, (_, j) => (row.includes(j) ? 1 : 0)))).Q, opacity: Math.min(1, Math.min(t, 1 - t) * 8) } });
}

// ───────────────────────────── piaskownica i pułapka ─────────────────────────────

export interface MiniOptions {
  /** Środek siatki w poziomie (jednostki sceny). */
  cx: number;
  top: number;
  height: number;
  id: string;
}

/** Uproszczona siatka: kafle „tak” w trzech kolumnach i słupki sum kolumn z podpisami. Bez podpisów wierszy. */
export function miniGrid(rows: readonly (readonly number[])[], o: MiniOptions): ActorSpec[] {
  const n = Math.max(1, rows.length);
  const pitch = Math.min(0.62, o.height / n);
  const colDx = 3.4;
  const barMax = 2.6;
  const sums = Array.from({ length: K }, (_, j) => rows.reduce((a, r) => a + r[j], 0));
  const tiles: BlockItem[] = [];
  const outlines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const bars: BlockItem[] = [];
  const left = (j: number): number => o.cx + (j - 1) * colDx;
  const showOutline = pitch >= 0.3;
  rows.forEach((row, r) => {
    const y = o.top - (r + 0.5) * pitch;
    row.forEach((v, j) => {
      if (showOutline) outlines.push({ key: `o${r}-${j}`, points: [[left(j) - 1.5, y - pitch * 0.4, 0], [left(j) + 1.5, y - pitch * 0.4, 0], [left(j) + 1.5, y + pitch * 0.4, 0], [left(j) - 1.5, y + pitch * 0.4, 0], [left(j) - 1.5, y - pitch * 0.4, 0]], color: 'neutral', width: 1 });
      tiles.push({ key: `t${r}-${j}`, pos: [left(j), y, 0.05], size: [2.8, Math.max(0.05, pitch * 0.72), 0.08], color: 'orange', opacity: v === 1 ? 1 : 0 });
    });
  });
  BUILDS.forEach((v, j) => {
    const h = Math.max(0.02, (sums[j] / n) * barMax);
    bars.push({ key: `b${j}`, pos: [left(j), o.top + 0.6 + h / 2, 0.02], size: [1.6, h, 0.05], color: 'orange', info: `build ${v}: ${fmtInt(sums[j])} z ${fmtInt(n)}` });
    labels.push({ key: `s${j}`, pos: [left(j), o.top + 0.6 + h + 0.5, 0], text: `${fmtInt(sums[j])} · ${fmtPct(sums[j] / n)}`, style: 'muted', color: 'orange' });
    labels.push({ key: `c${j}`, pos: [left(j), o.top - n * pitch - 0.55, 0], text: `build ${v}`, style: 'normal' });
  });
  return [
    { kind: 'lines', id: `${o.id}-komorki`, series: outlines },
    { kind: 'blocks', id: `${o.id}-slupki`, shape: 'box', items: bars },
    { kind: 'blocks', id: `${o.id}-kafle`, shape: 'box', items: tiles },
    { kind: 'labels', id: `${o.id}-podpisy`, items: labels },
  ];
}
