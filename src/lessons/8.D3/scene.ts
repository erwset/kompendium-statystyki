/**
 * Lekcja 8.D3 — kluczowy obraz karty (lewa kolumna kadru kroków, pasy TOP i MIDDLE razem):
 *   górny panel — trzy tory (Hol, Galeria, Taras) na osi czasu ładowania 0–6 s i 14–16 s (przerwa 6–14 s z zygzakiem);
 *                 klocki `neutral`, kreski średnich `muted` (szare — miara odradzana) i median `ink`;
 *   dolny panel — te same sesje we wspólnym szeregu rang 1…N (równe odstępy), tor zostaje; kafelek z rangą przy klocku
 *                 (rangi nieparzyste nad klockiem, parzyste pod nim — żeby podpisy się nie nakładały);
 *                 od kroku 3: kreska średniej rangi toru, pionowa kreska środka (N + 1) / 2, odcinek środek–średnia
 *                 (pomarańczowy, między grupami) i odcinki klocek–średnia toru (niebieskie, wewnątrz) — jak w 8.D1.
 * Pas BOTTOM (rozkład chi-kwadrat i histogram tasowań) rysuje szablon karty.
 */
import { lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { frameBounds, unitsPerPixel } from '../../engine/pixels';
import { CARD_AREA, CARD_CAMERA } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { ZONE_NAMES, ZONE_TAGS, meanOf, medianOf, rankParts } from './model';

const UPP = unitsPerPixel(CARD_CAMERA, CARD_AREA);
const FB = frameBounds(CARD_CAMERA, CARD_AREA);
/** Piksele kadru kroków (od lewej / od góry) → jednostki sceny. */
const X = (px: number): number => FB.left + px * UPP;
const Y = (px: number): number => FB.top - px * UPP;

const LEFT = 14;
const PLOT0 = 86;
const PLOT1 = 362;
const RIGHT = 368;
/** Oś czasu: 0–6 s i 14–16 s, między nimi przerwa. */
const SEG1: [number, number] = [0, 6];
const SEG2: [number, number] = [14, 16];
/** Przerwa osi czasu (s): od … do. */
export const AXIS_BREAK: [number, number] = [SEG1[1], SEG2[0]];
const SEG1_END = 300;
const SEG2_START = 322;
const TIME_ROWS = [58, 80, 102];
const TIME_AXIS = 122;
const RANK_TITLE = 168;
const RANK_ROWS = [205, 259, 313];
const TIME_BLOCK = 9 * UPP;
const RANK_BLOCK = 10 * UPP;

/** Położenie (px) wartości na przerwanej osi czasu. */
export function timePx(v: number): number {
  if (v <= SEG1[1]) return PLOT0 + ((Math.max(v, SEG1[0]) - SEG1[0]) / (SEG1[1] - SEG1[0])) * (SEG1_END - PLOT0);
  if (v >= SEG2[0]) return SEG2_START + ((Math.min(v, SEG2[1]) - SEG2[0]) / (SEG2[1] - SEG2[0])) * (PLOT1 - SEG2_START);
  return SEG1_END + ((v - SEG1[1]) / (SEG2[0] - SEG1[1])) * (SEG2_START - SEG1_END);
}
const rankPx = (r: number, N: number): number => PLOT0 + ((r - 1) / Math.max(1, N - 1)) * (PLOT1 - PLOT0);

export interface KeyImageOptions {
  /** Krycie panelu rang (0 przed krokiem 2). */
  ranks: number;
  /** Krycie znaczników średnich rang i odcinków (od kroku 3). */
  marks: number;
  /** Postęp animacji kroku 2 (null = bez animacji: klocki rang na swoich torach). */
  move?: number | null;
}

/** Cały kluczowy obraz: górny panel czasów i dolny panel rang. */
export function keyImage(groups: readonly (readonly number[])[], o: KeyImageOptions): ActorSpec[] {
  return [...timePanel(groups), ...rankPanel(groups, o)];
}

function timePanel(groups: readonly (readonly number[])[]): ActorSpec[] {
  const blocks: BlockItem[] = [];
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [X(LEFT), Y(34), 0], text: 'czas ładowania (s)', style: 'title', anchor: 'left', keepLit: true },
    { key: 'leg-sr', pos: [X(RIGHT), Y(34), 0], text: 'średnia', style: 'muted', anchor: 'right', tags: ['srednia'] },
    { key: 'leg-med', pos: [X(RIGHT - 66), Y(34), 0], text: 'mediana', style: 'normal', color: 'ink', anchor: 'right', tags: ['mediana'] },
  ];
  groups.forEach((g, gi) => {
    const y = Y(TIME_ROWS[gi]);
    labels.push({ key: `nazwa${gi}`, pos: [X(LEFT), y, 0], text: ZONE_NAMES[gi], style: 'title', anchor: 'left', keepLit: true, tags: [ZONE_TAGS[gi]] });
    g.forEach((v, i) => {
      blocks.push({ key: `t${gi}-${i}`, pos: [X(timePx(v)), y, 0], size: [TIME_BLOCK * 0.8, TIME_BLOCK, 0.1], color: 'neutral', tags: [ZONE_TAGS[gi], 'czas'], info: `${ZONE_NAMES[gi]}: ${fmtNum(v, 1)} s` });
      if (v > SEG1[1]) labels.push({ key: `dlugie${gi}-${i}`, pos: [X(timePx(v) - 7), y, 0], text: fmtNum(v, 1), style: 'value', anchor: 'right', tags: [ZONE_TAGS[gi]] });
    });
    const tick = (key: string, v: number, color: 'muted' | 'ink', tag: string): LineSeries => ({ key, points: [[X(timePx(v)), y - 0.28, 0.05], [X(timePx(v)), y + 0.28, 0.05]], color, width: 3, tags: [tag] });
    series.push(tick(`sr${gi}`, meanOf(g), 'muted', 'srednia'), tick(`med${gi}`, medianOf(g), 'ink', 'mediana'));
  });
  // zygzak przerwy na osi
  const ay = Y(TIME_AXIS);
  const zx = (k: number): number => X(SEG1_END + ((SEG2_START - SEG1_END) * k) / 6);
  const zig: Vec3[] = [0, 1, 2, 3, 4, 5, 6].map((k) => [zx(k), ay + (k === 0 || k === 6 ? 0 : k % 2 ? 0.12 : -0.12), 0]);
  series.push({ key: 'przerwa', points: zig, color: 'muted', width: 2 });
  const ticks = (seg: [number, number], step: number) => {
    const out = [];
    for (let v = seg[0]; v <= seg[1] + 1e-9; v += step) out.push({ t: (v - seg[0]) / (seg[1] - seg[0]), label: fmtInt(v) });
    return out;
  };
  return [
    { kind: 'blocks', id: 'czasy', shape: 'box', items: blocks },
    { kind: 'axis', id: 'os-czas', from: [X(PLOT0), ay, 0], to: [X(SEG1_END), ay, 0], ticks: ticks(SEG1, 1) },
    { kind: 'axis', id: 'os-czas-2', from: [X(SEG2_START), ay, 0], to: [X(PLOT1), ay, 0], ticks: ticks(SEG2, 2) },
    { kind: 'lines', id: 'czasy-znaczniki', series },
    { kind: 'labels', id: 'czasy-podpisy', items: labels },
  ];
}

/** Położenie klocka rangi: na swoim torze, w kolejce (jeden szereg) albo w drodze z panelu czasów. */
function rankPos(v: number, r: number, gi: number, N: number, move: number | null): Vec3 {
  const home: Vec3 = [X(rankPx(r, N)), Y(RANK_ROWS[gi]), 0.02];
  if (move === null) return home;
  const start: Vec3 = [X(timePx(v)), Y(TIME_ROWS[gi]), 0.02];
  const queue: Vec3 = [home[0], Y(RANK_ROWS[1]), 0.02];
  const a = phase(move, 0, 0.5);
  const b = phase(move, 0.6, 0.9);
  if (b <= 0) return [lerp(start[0], queue[0], a), lerp(start[1], queue[1], a), 0.02];
  return [queue[0], lerp(queue[1], home[1], b), 0.02];
}

function rankPanel(groups: readonly (readonly number[])[], o: KeyImageOptions): ActorSpec[] {
  const p = rankParts(groups);
  const move = o.move ?? null;
  const tileOpacity = move === null ? o.ranks : phase(move, 0.85, 1);
  const blocks: BlockItem[] = [];
  const marks: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const cx = X(rankPx(p.center, p.N));
  const title =
    o.marks > 0.5
      ? `średnie rangi ${p.means.map((m) => fmtFixed(m, 2)).join(' / ')}, środek ${fmtNum(p.center, 2)}`
      : `wspólny szereg rang 1–${fmtInt(p.N)} (od najkrótszego)`;
  labels.push({ key: 'tytul', pos: [X(LEFT), Y(RANK_TITLE), 0], text: title, style: 'normal', color: 'ink', anchor: 'left', opacity: o.ranks, tags: o.marks > 0.5 ? ['srednia-rang'] : ['rangi'] });
  groups.forEach((g, gi) => {
    const y = Y(RANK_ROWS[gi]);
    const mx = X(rankPx(p.means[gi], p.N));
    labels.push({ key: `nazwa${gi}`, pos: [X(LEFT), y, 0], text: ZONE_NAMES[gi], style: 'title', anchor: 'left', opacity: o.ranks, keepLit: true, tags: [ZONE_TAGS[gi]] });
    g.forEach((v, i) => {
      const r = p.ranks[gi][i];
      const pos = rankPos(v, r, gi, p.N, move);
      blocks.push({ key: `r${gi}-${i}`, pos, size: [RANK_BLOCK, RANK_BLOCK, 0.1], color: 'neutral', opacity: move === null ? o.ranks : 1, tags: [ZONE_TAGS[gi], 'rangi'], info: `${ZONE_NAMES[gi]}: ${fmtNum(v, 1)} s, ranga ${fmtNum(r, 1)}` });
      const above = Math.round(r) % 2 === 1;
      labels.push({ key: `ranga${gi}-${i}`, pos: [pos[0], pos[1] + (above ? 1 : -1) * (RANK_BLOCK / 2), 0.03], text: fmtNum(r, 1), style: 'normal', color: 'ink', anchor: above ? 'bottom' : 'top', opacity: tileOpacity, tags: [ZONE_TAGS[gi], 'rangi'] });
      marks.push({ key: `w${gi}-${i}`, points: [[pos[0], y, -0.03], [mx, y + 0.3, -0.03]], color: 'blue', width: 1.5, opacity: o.marks * 0.8, tags: ['wewnatrz'] });
    });
    marks.push({ key: `m${gi}`, points: [[cx, y, -0.02], [mx, y, -0.02]], color: 'orange', width: 5, opacity: o.marks, tags: ['miedzy'] });
    marks.push({ key: `sr${gi}`, points: [[mx, y - 0.35, 0.04], [mx, y + 0.35, 0.04]], color: 'ink', width: 3, opacity: o.marks, tags: ['srednia-rang'] });
  });
  marks.push({ key: 'srodek', points: [[cx, Y(RANK_ROWS[0]) - 0.45 + 0.9, -0.04], [cx, Y(RANK_ROWS[2]) - 0.45, -0.04]], color: 'muted', width: 2, dashed: true, opacity: o.marks, tags: ['srodek'] });
  return [
    { kind: 'blocks', id: 'rangi', shape: 'box', items: blocks },
    { kind: 'lines', id: 'rangi-znaczniki', series: marks },
    { kind: 'labels', id: 'rangi-podpisy', items: labels },
  ];
}
