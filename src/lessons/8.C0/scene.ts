/**
 * Lekcja 8.C0 — scena płaska: dwa rzędy klocków-graczy (przed niebieski u góry, po pomarańczowy niżej) nad osią ms,
 * nitki par (ink = poprawa, accent = pogorszenie) i pas „różnice w parach” (szare klocki, kreska 0, średnia accent)
 * w TEJ SAMEJ skali (1 ms = ta sama długość). Układ liczony w pikselach obszaru; kamera: 1 jednostka = PPU px.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtNum, fmtSigned, NO_VALUE } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { AXIS_DIFF, AXIS_MS, rowLevels } from './model';

const PPU = 40;
const BLOCK_PX = 10;

export interface Layout {
  area: PixelArea;
  /** Oś górna: piksele od lewej (początek i koniec dziedziny), wysokość górnego pasa i osi. */
  rowsL: number;
  rowsR: number;
  rowsTop: number;
  rowsAxis: number;
  /** Pas różnic: nazwa u góry, oś niżej, środek dziedziny w poziomie. */
  diffTop: number;
  diffAxis: number;
  diffCenter: number;
  domain: [number, number];
  diffDomain: [number, number];
}

export const STEP_LAYOUT: Layout = {
  area: SCENE_AREA.kroki, rowsL: 30, rowsR: 368, rowsTop: 40, rowsAxis: 300, diffTop: 382, diffAxis: 556, diffCenter: 342, domain: AXIS_MS, diffDomain: AXIS_DIFF,
};
/**
 * Układ bez nakładki (piaskownica, pułapki, zadania): obie osie na całą szerokość i w tej samej skali.
 * Oś górna obejmuje wszystkie czasy (co najmniej 14–27 ms); oś różnic jest symetryczna wokół 0 i tak samo długa,
 * a gdy różnice są szersze niż oś górna, obie się poszerzają.
 */
export function flatLayout(area: PixelArea, values: readonly number[], maxAbsDiff: number): Layout {
  let lo = Math.min(AXIS_MS[0], Math.floor(Math.min(...values))), hi = Math.max(AXIS_MS[1], Math.ceil(Math.max(...values)));
  const need = 2 * Math.ceil(maxAbsDiff + 0.5);
  if (need > hi - lo) {
    const extra = need - (hi - lo);
    lo -= Math.floor(extra / 2);
    hi += Math.ceil(extra / 2);
  }
  const half = (hi - lo) / 2;
  const axis = Math.round(area.H * 0.46);
  return { area, rowsL: 40, rowsR: area.W - 40, rowsTop: 14, rowsAxis: axis, diffTop: axis + 80, diffAxis: area.H - 70, diffCenter: area.W / 2, domain: [lo, hi], diffDomain: [-half, half] };
}

export function cameraFor(area: PixelArea): CameraSpec {
  return { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: area.H / PPU, viewWidth: area.W / PPU };
}

export interface PairPicture {
  pre: readonly number[];
  post: readonly number[];
  /** Kolejność „po” dla każdego „przed” (domyślnie ta sama jednostka). */
  pairing?: readonly number[];
  levelsPre: readonly number[];
  levelsPost: readonly number[];
  levelsDiff: readonly number[];
  /** Znaczniki średnich i klamra (0…1). */
  means: number;
  /** Nitki: jak daleko urosły (0…1) i przezroczystość. */
  grow: number;
  threads: number;
  /** Pas różnic (0…1). */
  diffs: number;
  /** Zsuwanie nitek do pasa różnic (0…1); 0 = kopie niewidoczne. */
  slide?: number;
  layout: Layout;
  table?: OverlaySpec;
  caption?: string;
  emphasize?: string[];
}

/** Przeliczniki pikseli na jednostki dla układu. */
export function geometry(L: Layout): {
  X: (px: number) => number; Y: (py: number) => number; xTop: (ms: number) => number; xDiff: (d: number) => number; ppm: number; u: number;
} {
  const { W, H } = L.area;
  const ppm = (L.rowsR - L.rowsL) / (L.domain[1] - L.domain[0]);
  const zero = L.diffCenter - ((L.diffDomain[0] + L.diffDomain[1]) / 2) * ppm;
  const X = (px: number): number => (px - W / 2) / PPU;
  const Y = (py: number): number => (H / 2 - py) / PPU;
  return { X, Y, xTop: (ms) => X(L.rowsL + (ms - L.domain[0]) * ppm), xDiff: (d) => X(zero + d * ppm), ppm, u: 1 / PPU };
}

/** Pionowe położenia (px) w układzie. */
function rowsPx(L: Layout): { preName: number; pre: (lvl: number) => number; poName: number; po: (lvl: number) => number; bracket: number; step: number } {
  const h = L.rowsAxis - L.rowsTop;
  const step = Math.min(13, h * 0.05);
  return {
    preName: L.rowsTop + 2, pre: (lvl) => L.rowsTop + h * 0.13 + lvl * step,
    poName: L.rowsTop + h * 0.44, po: (lvl) => L.rowsTop + h * 0.56 + lvl * step,
    bracket: L.rowsTop + h * 0.84, step,
  };
}

/** Poziomy klocków w pionie (z ziarna): rząd przed, rząd po, pas różnic. Klocki stykające się w poziomie — różne poziomy. */
export function levelsFor(rng: Rng, L: Layout, pre: readonly number[], post: readonly number[], diffs: readonly number[]): { levelsPre: number[]; levelsPost: number[]; levelsDiff: number[] } {
  const gap = (BLOCK_PX + 2) / geometry(L).ppm;
  return { levelsPre: rowLevels(pre, rng, gap), levelsPost: rowLevels(post, rng, gap), levelsDiff: rowLevels(diffs, rng, gap) };
}

const thinLine =(key: string, a: Vec3, b: Vec3, color: Color, opacity: number, width = 2, tags?: string[]): LineSeries => ({ key, points: [a, b], color, width, opacity, ...(tags ? { tags } : {}) });

export function pairScene(p: PairPicture): SceneSpec {
  const L = p.layout;
  const g = geometry(L);
  const r = rowsPx(L);
  const n = p.pre.length;
  const pairing = p.pairing ?? p.pre.map((_, i) => i);
  const half = (BLOCK_PX / 2) * g.u;
  const size = BLOCK_PX * g.u;
  const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const mPre = mean(p.pre), mPost = mean(p.post);
  const diffs = p.pre.map((v, i) => p.post[pairing[i]] - v);
  const mDiff = mean(diffs);

  const prePos = (i: number): Vec3 => [g.xTop(p.pre[i]), g.Y(r.pre(p.levelsPre[i])), 0];
  const postPos = (j: number): Vec3 => [g.xTop(p.post[j]), g.Y(r.po(p.levelsPost[j])), 0];
  const diffY = (lvl: number): number => g.Y(L.diffTop + 52 + lvl * r.step);
  const diffPos = (i: number): Vec3 => [g.xDiff(diffs[i]), diffY(p.levelsDiff[i]), 0];

  const blocks: BlockItem[] = [];
  for (let i = 0; i < n; i++) blocks.push({ key: `b${i}`, pos: prePos(i), size: [size, size, size], color: 'blue', tags: ['przed'], info: `gracz ${i + 1}, przed: ${fmtFixed(p.pre[i], 1)} ms` });
  for (let j = 0; j < n; j++) blocks.push({ key: `a${j}`, pos: postPos(j), size: [size, size, size], color: 'orange', tags: ['po'], info: `gracz ${j + 1}, po: ${fmtFixed(p.post[j], 1)} ms` });
  const diffBlocks: BlockItem[] = diffs.map((d, i) => ({
    key: `d${i}`, pos: diffPos(i), size: [size, size, size], color: 'neutral', opacity: p.diffs, tags: ['roznice'], info: `para ${i + 1}: ${fmtSigned(d, 1)} ms`,
  }));

  const threadColor = (d: number): Color => (d < 0 ? 'ink' : d > 0 ? 'accent' : 'muted');
  const threads: LineSeries[] = [];
  const copies: LineSeries[] = [];
  const s = p.slide ?? 0;
  for (let i = 0; i < n; i++) {
    const a = prePos(i), b = postPos(pairing[i]);
    const tip: Vec3 = [lerp(a[0], b[0], p.grow), lerp(a[1], b[1], p.grow), -0.05];
    threads.push(thinLine(`n${i}`, [a[0], a[1], -0.05], tip, threadColor(diffs[i]), p.threads, 2, ['nitki']));
    const d = diffPos(i);
    const da: Vec3 = [d[0], d[1] + half, -0.05], db: Vec3 = [d[0], d[1] - half, -0.05];
    const fade = s <= 0 ? 0 : Math.min(1, s / 0.1, (1 - s) / 0.15);
    copies.push(thinLine(`k${i}`, [lerp(a[0], da[0], s), lerp(a[1], da[1], s), -0.05], [lerp(b[0], db[0], s), lerp(b[1], db[1], s), -0.05], threadColor(diffs[i]), Math.max(0, fade), 2));
  }

  // znaczniki średnich i klamra zmiany
  const preTop = g.Y(r.pre(0) - 12), preBot = g.Y(r.pre(2) + 12), poTop = g.Y(r.po(0) - 12), poBot = g.Y(r.po(2) + 12);
  const yb = g.Y(r.bracket), tick = 5 * g.u;
  const marks: LineSeries[] = [
    thinLine('mp', [g.xTop(mPre), preTop, 0.1], [g.xTop(mPre), preBot, 0.1], 'ink', p.means, 3, ['srednie']),
    thinLine('mo', [g.xTop(mPost), poTop, 0.1], [g.xTop(mPost), poBot, 0.1], 'ink', p.means, 3, ['srednie']),
    thinLine('kl', [g.xTop(mPost), yb, 0.1], [g.xTop(mPre), yb, 0.1], 'ink', p.means, 2, ['zmiana']),
    thinLine('kl0', [g.xTop(mPost), yb - tick, 0.1], [g.xTop(mPost), yb + tick, 0.1], 'ink', p.means, 2, ['zmiana']),
    thinLine('kl1', [g.xTop(mPre), yb - tick, 0.1], [g.xTop(mPre), yb + tick, 0.1], 'ink', p.means, 2, ['zmiana']),
  ];
  // pas różnic: kreska zera i średnia
  const dTop = g.Y(L.diffTop + 30), dBot = g.Y(L.diffAxis);
  const diffMarks: LineSeries[] = [
    thinLine('zero', [g.xDiff(0), dTop, 0.1], [g.xDiff(0), dBot, 0.1], 'ink', p.diffs, 2, ['roznice']),
    thinLine('md', [g.xDiff(mDiff), g.Y(L.diffTop + 40), 0.12], [g.xDiff(mDiff), g.Y(L.diffTop + 52 + 2 * r.step + 12), 0.12], 'accent', p.diffs, 3, ['srednia-roznic']),
  ];

  const xMid = (g.xTop(mPre) + g.xTop(mPost)) / 2;
  const labels: LabelItem[] = [
    { key: 'przed', pos: [g.X(L.rowsL), g.Y(r.preName), 0], text: 'przed', style: 'title', color: 'blue', anchor: 'left', keepLit: true },
    { key: 'po', pos: [g.X(L.rowsL), g.Y(r.poName), 0], text: 'po', style: 'title', color: 'orange', anchor: 'left', keepLit: true },
    { key: 'zmiana', pos: [xMid, yb - 4 * g.u, 0.1], text: `zmiana średniej ${fmtSigned(mPost - mPre, 1)} ms`, style: 'value', anchor: 'top', opacity: p.means, tags: ['zmiana'] },
    { key: 'roznice', pos: [g.X(L.rowsL - 16), g.Y(L.diffTop), 0], text: 'różnice w parach: po − przed', style: 'title', color: 'ink', anchor: 'left', opacity: p.diffs, keepLit: true },
    { key: 'sr-roznic', pos: [g.xDiff(mDiff), g.Y(L.diffTop + 26), 0.12], text: `średnia różnic ${fmtSigned(mDiff, 1)} ms`, style: 'value', color: 'accent', anchor: 'center', opacity: p.diffs, tags: ['srednia-roznic'] },
  ];

  const yAxis = g.Y(L.rowsAxis), yDiffAxis = g.Y(L.diffAxis);
  const fmtTick = (v: number): string => fmtNum(v, 1);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-ms', from: [g.xTop(L.domain[0]), yAxis, 0], to: [g.xTop(L.domain[1]), yAxis, 0], ticks: axisTicks(L.domain, 7, fmtTick), title: 'średni czas klatki gracza [ms]' },
    { kind: 'blocks', id: 'gracze', shape: 'box', items: blocks },
    { kind: 'lines', id: 'nitki', series: threads },
    { kind: 'lines', id: 'kopie', series: copies },
    { kind: 'lines', id: 'srednie', series: marks },
    { kind: 'axis', id: 'os-roznic', from: [g.xDiff(L.diffDomain[0]), yDiffAxis, 0], to: [g.xDiff(L.diffDomain[1]), yDiffAxis, 0], ticks: axisTicks(L.diffDomain, 6, fmtTick), title: 'różnica w parze [ms]', opacity: p.diffs },
    { kind: 'blocks', id: 'roznice', shape: 'box', items: diffBlocks },
    { kind: 'lines', id: 'pas-roznic', series: diffMarks },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return {
    camera: cameraFor(L.area), actors,
    ...(p.table ? { overlays: [p.table] } : {}),
    ...(p.caption ? { caption: p.caption } : {}),
    ...(p.emphasize ? { emphasize: p.emphasize } : {}),
  };
}

// ───────────────────────────── pomocniki tekstów ─────────────────────────────

/** Wartość p: od 0,1 dwa miejsca („0,53”), niżej dwie cyfry znaczące („0,067”, „0,0014”), poniżej 0,0001 „< 0,0001”. */
export function pText(p: number): string {
  if (!Number.isFinite(p)) return NO_VALUE;
  if (p >= 0.1) return fmtFixed(p, 2);
  if (p < 0.0001) return '< 0,0001';
  return fmtFixed(p, Math.min(4, 1 - Math.floor(Math.log10(p))));
}
export const changeText = (x: number): string => fmtSigned(x, 1);
export const varText = (x: number): string => fmtFixed(x, 4);
/** Kowariancja po „− 2 ×”: liczba ujemna w nawiasie („− 2 × (−1,9415)”). */
export const covText = (x: number): string => (x < 0 ? `(${varText(x)})` : varText(x));
export const seText = (x: number): string => fmtFixed(x, 4);
export const sdText = (x: number): string => fmtFixed(x, 2);
export const sdDiffText = (x: number): string => fmtFixed(x, 4);
export const tText = (x: number): string => fmtFixed(x, 2);
export const rhoText = (x: number): string => fmtFixed(x, 3);

/** Nakładka „grupy / pary” (kolumna par pusta, dopóki `pairs` = null). */
export function compareTable(groups: { change: number; se: number; t: number; p: number } | null, pairs: { change: number; se: number; t: number; p: number } | null): OverlaySpec {
  const col = (v: typeof groups, f: (x: NonNullable<typeof groups>) => string): string => (v ? f(v) : NO_VALUE);
  const row = (header: string, f: (x: NonNullable<typeof groups>) => string, tag: string): { header: string; cells: Array<{ text: string; tag?: string }> } => ({
    header, cells: [{ text: col(groups, f), tag: `${tag}-grupy` }, { text: col(pairs, f), tag: `${tag}-pary` }],
  });
  return {
    kind: 'table', id: 'grupy-pary', title: 'Grupy kontra pary', placement: 'corner', columns: ['grupy', 'pary'],
    rows: [row('zmiana', (v) => changeText(v.change), 'zmiana'), row('szum', (v) => seText(v.se), 'szum'), row('t', (v) => tText(v.t), 't'), row('p', (v) => pText(v.p), 'p')],
  };
}
