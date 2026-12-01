/**
 * Lekcja 8.F4 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — wykres punktowy: oś pozioma to kolumna „awaria” (0 = bez awarii, 1 = awaria), pionowa — czas klatki;
 *            kreski średnich obu grup i prosta przez dwie średnie (nachylenie = różnica średnich),
 *   MIDDLE — „dwa zapisy jednego testu”: tabela z kolumnami „korelacja” i „test t Studenta” zapalana wiersz po wierszu.
 * Pas BOTTOM (świat bez efektu) rysuje szablon. Układ liczony w pikselach obszaru kroków (jak w layout.ts).
 */
import { fmtFixed, fmtNum, fmtP } from '../../engine/format';
import { frameBounds, unitsPerPixel } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import { CARD_AREA, CARD_CAMERA } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { phase } from '../../engine/anim';
import { sums } from './model';

const FB = frameBounds(CARD_CAMERA, CARD_AREA);
const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
/** Piksele obszaru kroków (od lewej / od góry kadru) → jednostki sceny. */
export const X = (px: number): number => FB.left + px * U;
export const Y = (px: number): number => FB.top - px * U;

export interface ScatterBox {
  /** Piksele: oś pionowa, kolumny 0 i 1, góra i dół osi, prawy brzeg podpisów, bok klocka, pół szerokości kreski średniej, rozrzut poziomy. */
  axisX: number;
  cat0: number;
  cat1: number;
  yTop: number;
  yBottom: number;
  dot: number;
  bar: number;
  jitter: number;
}

export const STEP_BOX: ScatterBox = { axisX: 104, cat0: 160, cat1: 296, yTop: 60, yBottom: 170, dot: 8, bar: 36, jitter: 15 };
export const SAND_BOX: ScatterBox = { axisX: 110, cat0: 280, cat1: 520, yTop: 60, yBottom: 440, dot: 9, bar: 90, jitter: 70 };

/** Stały rozrzut poziomy klocków w kolumnie (złoty podział — bez losowania, ten sam dla tych samych danych). */
const jit = (i: number, spread: number): number => (((i * 0.6180339887) % 1) - 0.5) * 2 * spread;

export interface ScatterOptions {
  id: string;
  box: ScatterBox;
  fail: readonly number[];
  ok: readonly number[];
  domain: [number, number];
  /** Prosta przez dwie średnie (od kroku 2). */
  line: boolean;
  /** Ile klocków najwyżej rysować w kolumnie (piaskownica z tysiącami sesji). */
  maxDots?: number;
  /** Kolumna 1 to „awaria” (domyślnie) albo „bez awarii” (przełącznik kodowania). */
  flip?: boolean;
  /** Miejsca po przecinku w podpisie nachylenia. */
  digits?: number;
}

export const ms3 = (x: number): string => fmtNum(x, 3);

/** Wykres punktowy „awaria × czas klatki” z kreskami średnich i prostą. */
export function scatterActors(o: ScatterOptions): ActorSpec[] {
  const b = o.box;
  const [d0, d1] = o.domain;
  const y = (v: number): number => Y(b.yBottom - ((v - d0) / (d1 - d0)) * (b.yBottom - b.yTop));
  const flip = o.flip === true;
  // kolumna 0 zawsze niebieska „bez awarii”, 1 — pomarańczowa „awaria”, chyba że kodowanie odwrócone
  const col0 = flip ? o.fail : o.ok;
  const col1 = flip ? o.ok : o.fail;
  const color0 = flip ? 'orange' : 'blue';
  const color1 = flip ? 'blue' : 'orange';
  const name0 = flip ? 'awaria' : 'bez awarii';
  const name1 = flip ? 'bez awarii' : 'awaria';
  const cap = o.maxDots ?? Infinity;
  const items: BlockItem[] = [];
  const addDots = (xs: readonly number[], cx: number, color: 'blue' | 'orange', tag: string, label: string): void => {
    xs.forEach((v, i) => {
      if (i >= cap) return;
      items.push({ key: `${tag}${i}`, pos: [X(cx + jit(i, b.jitter)), y(v), 0], size: b.dot * U, color, tags: [tag], info: `${label}: ${fmtFixed(v, 1)} ms` });
    });
  };
  addDots(col0, b.cat0, color0, 'k0', `sesja, ${name0}`);
  addDots(col1, b.cat1, color1, 'k1', `sesja, ${name1}`);
  const m0 = sums(col0).mean;
  const m1 = sums(col1).mean;
  const series: LineSeries[] = [
    { key: 'mean0', points: [[X(b.cat0 - b.bar), y(m0), 0.05], [X(b.cat0 + b.bar), y(m0), 0.05]], color: 'ink', width: 3, tags: ['srednia0'] },
    { key: 'mean1', points: [[X(b.cat1 - b.bar), y(m1), 0.05], [X(b.cat1 + b.bar), y(m1), 0.05]], color: 'ink', width: 3, tags: ['srednia1'] },
    { key: 'line', points: [[X(b.cat0), y(m0), 0.04], [X(b.cat1), y(m1), 0.04]], color: 'ink', width: 2, opacity: o.line ? 1 : 0, tags: ['roznica'] },
  ];
  const axis: ActorSpec = { kind: 'axis', id: `${o.id}-axis`, from: [X(b.axisX), y(d0), 0], to: [X(b.axisX), y(d1), 0], ticks: axisTicks(o.domain, 3, (v) => fmtNum(v)), tickDir: [-1, 0, 0] };
  const labels: LabelItem[] = [
    { key: 'title', pos: [X(b.axisX), Y(b.yTop - 24), 0], text: 'czas klatki (ms)', style: 'muted', anchor: 'center', keepLit: true },
    { key: 'cat0', pos: [X(b.cat0), Y(b.yBottom + 24), 0], text: `0 = ${name0}`, style: 'title', color: color0, anchor: 'center', keepLit: true },
    { key: 'cat1', pos: [X(b.cat1), Y(b.yBottom + 24), 0], text: `1 = ${name1}`, style: 'title', color: color1, anchor: 'center', keepLit: true },
    {
      key: 'slope',
      pos: [X((b.cat0 + b.cat1) / 2), (y(m0) + y(m1)) / 2 - 24 * U, 0],
      text: `${m1 - m0 >= 0 ? '+' : '−'}${fmtFixed(Math.abs(m1 - m0), o.digits ?? 3)} ms`,
      style: 'value',
      color: 'accent',
      anchor: 'center',
      opacity: o.line ? 1 : 0,
      tags: ['roznica'],
    },
  ];
  return [axis, { kind: 'blocks', id: `${o.id}-dots`, shape: 'box', items }, { kind: 'lines', id: `${o.id}-marks`, series }, { kind: 'labels', id: `${o.id}-labels`, items: labels }];
}

// ───────────────────────────── „dwa zapisy jednego testu” ─────────────────────────────

export interface TableNumbers {
  r: number;
  t: number;
  df: number;
  p: number;
  d: number;
}

const COL = { name: 14, c1: 150, c2: 240 };
const ROW_Y = [224, 246, 267, 288, 309, 330];

/** Wiersze tabeli (bez nagłówka): nazwa i dwie komórki. */
export function tableRows(n: TableNumbers): Array<{ name: string; cells: [string, string]; same: boolean }> {
  const r = fmtFixed(n.r, 3);
  const t = fmtFixed(n.t, 2);
  return [
    { name: 'miara własna', cells: [`r = ${r}`, `t = ${t}`], same: false },
    { name: 'przeliczona', cells: [`t = ${t}`, `r = ${r}`], same: false },
    { name: 'stopnie swobody', cells: [fmtNum(n.df, 0), fmtNum(n.df, 0)], same: true },
    { name: 'wartość p', cells: [fmtP(n.p), fmtP(n.p)], same: true },
    { name: 'wielkość efektu', cells: [`r = ${r}`, `d = ${fmtFixed(n.d, 2)}`], same: false },
  ];
}

/** Tabela z krycie każdego wiersza 0…1 (nagłówek widoczny razem z pierwszym wierszem). */
export function tableActors(n: TableNumbers, rowOpacity: readonly number[]): ActorSpec[] {
  const rows = tableRows(n);
  const head = rowOpacity[0] ?? 0;
  const labels: LabelItem[] = [
    { key: 'h1', pos: [X(COL.c1), Y(ROW_Y[0]), 0], text: 'korelacja', style: 'normal', anchor: 'left', color: 'muted', opacity: head, tags: ['tabela'], keepLit: true },
    { key: 'h2', pos: [X(COL.c2), Y(ROW_Y[0]), 0], text: 'test t Studenta', style: 'normal', anchor: 'left', color: 'muted', opacity: head, tags: ['tabela'], keepLit: true },
  ];
  rows.forEach((row, i) => {
    const op = rowOpacity[i] ?? 0;
    const y = Y(ROW_Y[i + 1]);
    const color = row.same ? 'accent' : 'ink';
    labels.push({ key: `n${i}`, pos: [X(COL.name), y, 0], text: row.name, style: 'normal', anchor: 'left', color: 'muted', opacity: op, tags: ['tabela'] });
    labels.push({ key: `a${i}`, pos: [X(COL.c1), y, 0], text: row.cells[0], style: 'normal', anchor: 'left', color, opacity: op, tags: ['tabela'] });
    labels.push({ key: `b${i}`, pos: [X(COL.c2), y, 0], text: row.cells[1], style: 'normal', anchor: 'left', color, opacity: op, tags: ['tabela'] });
  });
  const rule: LineSeries = { key: 'rule', points: [[X(COL.name), Y((ROW_Y[0] + ROW_Y[1]) / 2), 0], [X(366), Y((ROW_Y[0] + ROW_Y[1]) / 2), 0]], color: 'grid', width: 1, opacity: head };
  return [{ kind: 'labels', id: 'tabela-labels', items: labels }, { kind: 'lines', id: 'tabela-rule', series: [rule] }];
}

export const ALL_ROWS = [1, 1, 1, 1, 1];
export const NO_ROWS = [0, 0, 0, 0, 0];

/** Krycie wierszy w chwili t animacji: kolejne wiersze zapalają się jeden po drugim. */
export const rowsAt = (t: number): number[] => NO_ROWS.map((_, i) => phase(t, i * 0.18, i * 0.18 + 0.22));
