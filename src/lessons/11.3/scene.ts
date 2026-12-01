/**
 * Lekcja 11.3 — sceny płaskie (ortho). Lewo: siatka 200 sesji tygodnia (kolumny dni, szerokość ∝ ruch).
 * Prawo: tablica równowagi (paski stare / nowe). Dół: histogramy nierównowagi albo słupki fałszywych alarmów.
 * Kolory części 11: blue = stare oświetlenie (bez zmiany), orange = nowe, neutral = bez przydziału,
 * ink = kropka słabego sprzętu, accent = obwódka nowego gracza i kreska 5%, blueSoft = pas typowej nierównowagi.
 */
import { fmtFixed, fmtInt, fmtNum, fmtSigned, plural } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LiveFormula, OverlaySpec, SceneSpec } from '../../engine/types';
import { DAY_NAMES, type Hist, HIST_BIN, type Pair, type Week, typicalImbalance } from './model';

const VW = 25;
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: VW, viewHeight: 20 };
/** Pułapki (667 × 450) i zadania (624 × 470): sama górna część — siatka i tablica. */
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 3.2, 20], target: [0, 3.2, 0], viewWidth: VW, viewHeight: 12 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 3.4, 20], target: [0, 3.4, 0], viewWidth: 22.5, viewHeight: 12 };

// ── siatka ──
const GX0 = -11.9, PITCH = 0.48, GAP = 0.18, TOP = 10.1, ROW = 0.75, BW = 0.38, BH = 0.55, ROWS = 10;
const HEAD_Y = 10.95, DAYS_Y = 2.6, LEGEND_Y = 1.9;
export interface GridLook { week: Week; colors: readonly Color[]; showUltra: boolean; marks: boolean }
const layoutMemo = new WeakMap<readonly number[], { x: number[]; y: number[]; dayX: number[] }>();
function layout(day: readonly number[]): { x: number[]; y: number[]; dayX: number[] } {
  const hit = layoutMemo.get(day);
  if (hit) return hit;
  const x: number[] = [], y: number[] = [], dayX: number[] = [];
  let col = 0, k = 0;
  for (let i = 0; i < day.length; k++) {
    let j = i;
    while (j < day.length && day[j] === day[i]) j++;
    const cols = Math.ceil((j - i) / ROWS), x0 = GX0 + col * PITCH + k * GAP;
    for (let m = 0; m < j - i; m++) { x.push(x0 + Math.floor(m / ROWS) * PITCH); y.push(TOP - (m % ROWS) * ROW); }
    dayX.push(x0 + ((cols - 1) * PITCH) / 2);
    col += cols; i = j;
  }
  const out = { x, y, dayX };
  layoutMemo.set(day, out);
  return out;
}
/** Numer kolumny klocka (do animacji „kolumnami”). */
export function columnOf(week: Week): number[] {
  const { x } = layout(week.day);
  const xs = [...new Set(x)].sort((a, b) => a - b);
  return x.map((v) => xs.indexOf(v));
}

function gridActors(g: GridLook, title: string): ActorSpec[] {
  const { x, y, dayX } = layout(g.week.day);
  const h = (i: number): number => (g.showUltra && g.week.ultra[i] === 1 ? BH * 1.3 : BH);
  const blocks: BlockItem[] = [], rims: BlockItem[] = [], dots: BlockItem[] = [];
  g.week.day.forEach((_, i) => {
    const hi = h(i), yc = y[i] - BH / 2 + hi / 2;
    blocks.push({ key: `s${i}`, pos: [x[i], yc, 0], size: [BW, hi, 0.1], color: g.colors[i], tags: ['sesja'] });
    if (g.week.fresh[i] === 1) rims.push({ key: `o${i}`, pos: [x[i], yc, -0.05], size: [BW + 0.1, hi + 0.1, 0.05], color: 'accent', opacity: g.marks ? 1 : 0, tags: ['nowi'] });
    if (g.week.hw[i] === 0) dots.push({ key: `k${i}`, pos: [x[i], yc, 0.1], size: [0.14, 0.14, 0.05], color: 'ink', opacity: g.marks ? 1 : 0, tags: ['slaby'] });
  });

  return [
    { kind: 'blocks', id: 'obwodki', shape: 'box', items: rims },
    { kind: 'blocks', id: 'sesje', shape: 'box', items: blocks },
    { kind: 'blocks', id: 'kropki', shape: 'box', items: dots },
    { kind: 'labels', id: 'siatka-podpisy', items: [
      { key: 'tytul', pos: [GX0 - 0.2, HEAD_Y, 0.2], text: title, style: 'title', anchor: 'left' },
      ...dayX.map((dx, d) => ({ key: `d${d}`, pos: [dx, DAYS_Y, 0.2] as [number, number, number], text: DAY_NAMES[d % 7], style: 'muted' as const })),
      { key: 'legenda', pos: [GX0 - 0.2, LEGEND_Y, 0.2], text: 'kropka = słaby sprzęt · obwódka = nowy gracz', style: 'muted', anchor: 'left', opacity: g.marks ? 1 : 0 },
      { key: 'legenda-ultra', pos: [GX0 - 0.2, LEGEND_Y - 0.65, 0.2], text: 'wyższy klocek = ultra', style: 'muted', anchor: 'left', opacity: g.showUltra ? 1 : 0 },
    ] },
  ];
}

// ── tablica równowagi ──
export type RowKey = 'weak' | 'fresh' | 'ultra';
export const ROW_TITLE: Record<RowKey, string> = { weak: 'słaby sprzęt', fresh: 'nowi gracze', ultra: 'ultra (niewidoczne w logach)' };
export interface BoardRow { key: RowKey; pair: Pair }
export interface BoardLook { rows: BoardRow[]; x: number; title: string; grow?: number }
const ROW_Y = [10.1, 7.3, 4.5], BAR_SCALE = 8, BAR_H = 0.48, BAR_MAX = 0.75;
/** Odsetek z jednym miejscem (procenty) — ta sama liczba w tablicy, wzorach i tekstach. */
export const pct1 = (share: number): number => Math.round(share * 1000 + 1e-9) / 10;
export const pctText = (share: number): string => `${fmtFixed(pct1(share), 1)}%`;
/** Różnica nowe − stare z POKAZANYCH odsetków, w punktach procentowych. */
export const diffPts = (p: Pair): number => Math.round((pct1(p[1]) - pct1(p[0])) * 10) / 10;
/** Po liczbie z przecinkiem („+2,0”) zawsze dopełniacz l. poj.: „punktu procentowego”. */
export const ptsText = (d: number, digits = 1): string =>
  `${fmtSigned(d, digits)} ${digits > 0 ? 'punktu procentowego' : plural(Math.round(d), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}`;

function boardActors(b: BoardLook): ActorSpec[] {
  const grow = b.grow ?? 1;
  const bars: BlockItem[] = [], labels: LabelItem[] = [{ key: 'tytul', pos: [b.x - 0.2, HEAD_Y, 0.2], text: b.title, style: 'title', anchor: 'left' }];
  b.rows.forEach((r, k) => {
    const y0 = ROW_Y[k];
    labels.push({ key: `${r.key}-t`, pos: [b.x - 0.2, y0, 0.2], text: ROW_TITLE[r.key], anchor: 'left' });
    r.pair.forEach((p, g) => {
      const len = Math.max(0.001, Math.min(BAR_MAX, p) * BAR_SCALE * grow), yb = y0 - 0.72 * (g + 1);
      bars.push({ key: `${r.key}-${g}`, pos: [b.x + len / 2, yb, 0], size: [len, BAR_H, 0.1], color: g === 0 ? 'blue' : 'orange', tags: [r.key] });
      labels.push({ key: `${r.key}-${g}`, pos: [b.x + len + 0.1, yb, 0.2], text: `${g === 0 ? 'stare' : 'nowe'} ${pctText(p * grow)}`, anchor: 'left', opacity: grow });
    });
    labels.push({ key: `${r.key}-d`, pos: [b.x - 0.2, y0 - 2.16, 0.2], text: `różnica: ${ptsText(diffPts([r.pair[0] * grow, r.pair[1] * grow]))}`, style: 'muted', anchor: 'left', opacity: grow });
  });
  return [{ kind: 'blocks', id: 'tablica', shape: 'box', items: bars }, { kind: 'labels', id: 'tablica-podpisy', items: labels }];
}

// ── dół: histogramy ──
const HX = 0.5, HSCALE = 10, BAND_H = 4.2;
export interface HistLook { a: Hist; b: Hist | null; labelA: string; labelB: string; axisTitle: string; grow: number }
const sd1 = (x: number): string => fmtFixed(x, 1);
function histActors(h: HistLook): ActorSpec[] {
  const actors: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  const parts: Array<[string, Hist, number, string, number]> = h.b ? [['a', h.a, -3.0, h.labelA, 0.6], ['b', h.b, -9.0, h.labelB, -4.6]] : [['b', h.a, -9.0, h.labelA, 0.6]];
  parts.forEach(([k, hist, base, name, ly]) => {
    const total = hist.counts.reduce((s, c) => s + c, 0) + hist.out;
    actors.push(
      { kind: 'plane', id: `pas-${k}`, center: [0, base + BAND_H / 2, -0.3], size: [Math.max(0.01, 2 * hist.truth * HX), BAND_H], normal: 'z', color: 'blueSoft', opacity: 0.55, tags: ['pas'] },
      { kind: 'blocks', id: `hist-${k}`, shape: 'box', items: hist.counts.map((c, i) => {
        const hh = Math.max(0.001, (c / total) * HSCALE * h.grow), cx = (hist.lo + (i + 0.5) * HIST_BIN) * HX;
        return { key: `b${i}`, pos: [cx, base + hh / 2, 0], size: [HIST_BIN * HX * 0.85, hh, 0.1], color: 'neutral', tags: ['podzialy'] };
      }) },
      { kind: 'axis', id: `os-${k}`, from: [-10, base, 0], to: [10, base, 0], tickDir: [0, -1, 0],
        ticks: [-20, -10, 0, 10, 20].map((v) => ({ t: (v + 20) / 40, label: v === 0 ? '0' : fmtSigned(v, 0) })),
        ...(k === 'b' ? { title: h.axisTitle } : {}) },
    );
    const out = hist.out > 0 ? ` · poza osią: ${hist.out}` : '';
    labels.push(
      { key: `${k}-n`, pos: [-12.2, ly, 0.2], text: name, style: 'title', anchor: 'left' },
      { key: `${k}-sd`, pos: [12.2, ly, 0.2], text: `typowo: wzór ±${sd1(hist.truth)} · w tym losowaniu ±${sd1(hist.sd)}${out}`, anchor: 'right', opacity: h.grow >= 1 ? 1 : 0 },
    );
  });
  actors.push({ kind: 'labels', id: 'hist-podpisy', items: labels });
  return actors;
}

// ── dół: słupki „odsetek tygodni z p < 0,05” ──
export interface BarItem { key: string; label: string; share: number; text: string; truth: string }
export interface BarsLook { title: string; items: BarItem[]; alpha: number }
const BASE = -9.6, BSCALE = 8;
const BAR_X = (n: number, i: number): number => (n === 1 ? 0 : -8.4 + (16.8 * i) / (n - 1));
function barActors(b: BarsLook): ActorSpec[] {
  const items: BlockItem[] = [], labels: LabelItem[] = [{ key: 'tytul', pos: [-12.2, 0.6, 0.2], text: b.title, style: 'title', anchor: 'left' }];
  b.items.forEach((it, i) => {
    const x = BAR_X(b.items.length, i), hh = Math.max(0.001, it.share * BSCALE), top = BASE + hh;
    items.push({ key: it.key, pos: [x, BASE + hh / 2, 0], size: [2.4, hh, 0.1], color: 'neutral', tags: ['alarmy'] });
    labels.push(
      { key: `${it.key}-v`, pos: [x, top + 0.5, 0.2], text: it.text, style: 'value' },
      { key: `${it.key}-r`, pos: [x, top + 1.2, 0.2], text: it.truth, style: 'muted' },
      { key: `${it.key}-n`, pos: [x, BASE - 0.7, 0.2], text: it.label },
    );
  });
  const ya = BASE + b.alpha * BSCALE;
  labels.push({ key: 'alfa', pos: [-11.4, ya, 0.2], text: `${fmtFixed(b.alpha * 100, 0)}%`, style: 'muted', anchor: 'right', color: 'accent' });
  return [
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'lines', id: 'alfa', series: [{ key: 'a', points: [[-11, ya, 0.2], [11, ya, 0.2]], color: 'accent', width: 2, dashed: true, tags: ['alfa'] }] },
    { kind: 'labels', id: 'slupki-podpisy', items: labels },
  ];
}

export interface Look {
  cam: CameraSpec;
  grid: GridLook | null;
  gridTitle?: string;
  board: BoardLook | null;
  hists: HistLook | null;
  bars: BarsLook | null;
  extra?: LabelItem[];
  overlay?: OverlaySpec | null;
  caption: string;
}
export function sceneOf(l: Look): SceneSpec {
  const actors: ActorSpec[] = [];
  if (l.grid) actors.push(...gridActors(l.grid, l.gridTitle ?? ''));
  if (l.board) actors.push(...boardActors(l.board));
  if (l.hists) actors.push(...histActors(l.hists));
  if (l.bars) actors.push(...barActors(l.bars));
  if (l.extra) actors.push({ kind: 'labels', id: 'dodatki', items: l.extra });
  return { camera: l.cam, actors, ...(l.overlay ? { overlays: [l.overlay] } : {}), caption: l.caption };
}

// ── wzory (wspólne dla kroków i piaskownicy) ──
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
export function imbalanceFormula(p: number, nA: number, nB: number, what: string, pDigits = 2): LiveFormula {
  const v = typicalImbalance(p, nA, nB);
  return {
    result: term(`typowa nierównowaga (${what})`, v, fmtFixed(v, 3)),
    expr: ['pierwiastek z (', term(`odsetek: ${what}`, p, fmtNum(p, pDigits)), '× (1 −', term(`odsetek: ${what}`, p, fmtNum(p, pDigits)), ') × (1 /', term('liczba w grupie starej', nA, fmtInt(nA)), '+ 1 /', term('liczba w grupie nowej', nB, fmtInt(nB)), '))'],
    note: `czyli ±${fmtFixed(100 * v, 1)} punktu procentowego`,
  };
}
export function diffFormula(p: Pair, what: string): LiveFormula {
  const d = diffPts(p);
  return { result: term(`różnica: ${what}`, d, ptsText(d)), expr: [term(`${what}: grupa nowa`, p[1], pctText(p[1]), 'nowe'), '−', term(`${what}: grupa stara`, p[0], pctText(p[0]), 'stare')] };
}
