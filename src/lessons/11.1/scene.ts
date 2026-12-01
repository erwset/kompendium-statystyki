/**
 * Scena 11.1: klocki-sesje w dwóch prostokątach (z mapą / bez mapy), diagram mechanizmu u góry,
 * szary prostokąt sesji spoza logu (świat D), histogram różnic z wielu dni (świat E).
 */
import { lerp } from '../../engine/anim';
import { fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { makeEnv } from '../../engine/env';
import { N_DAY, STREAM_CELLS, mapRate, noRate, shuffled, total, type Tab, type World, type WorldData } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 2.7, 20], target: [0, 2.7, 0], viewHeight: 14.9, viewWidth: 22 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 2, 20], target: [0, 2, 0], viewHeight: 16.5, viewWidth: 22 };

const Y0 = 4.6, CELL90 = 0.62;
const RECTS = { L: { x0: -7, width: 3.72 }, R: { x0: -2.2, width: 6.2 }, G: { x0: 5, width: 5 } } as const;
type RectKey = keyof typeof RECTS;
const NODE: Record<string, Vec3> = { mapa: [-5, 8.4, 0], ukonczenie: [3, 8.4, 0], staz: [-1, 9.7, 0], log: [-1, 7.1, 0], los: [-1, 8.4, 0] };

/** Co narysować. `split` 0…1 — rozsunięcie na nowych i weteranów; `gray` — sesje spoza logu (D). */
export interface Picture {
  data: WorldData;
  seed: number;
  /** Liczba sesji, od której zależy rozmiar klocka (90 → siatki 6 × 5 i 10 × 6). */
  nRef: number;
  colored: boolean;
  diagram: World | 'pytanie' | null;
  split: number;
  gray: 'brak' | 'poza' | 'stacja';
  hist?: { days: readonly number[]; shown: number; threshold: number; title: string };
  overlay?: OverlaySpec;
  caption: string;
  camera?: CameraSpec;
}

// ───────────── kolejność klocków: zależy tylko od ziarna (pamięć podręczna) ─────────────
const permCache = new Map<string, number[]>();
function perm(seed: number, key: RectKey, n: number): number[] {
  const id = `${seed}/${key}/${n}`;
  let p = permCache.get(id);
  if (!p) {
    p = shuffled(n, makeEnv(seed, {}).rng(STREAM_CELLS * 10 + Object.keys(RECTS).indexOf(key)));
    if (permCache.size > 200) permCache.clear();
    permCache.set(id, p);
  }
  return p;
}

interface Sess { done: boolean; nowy: boolean }
/** Sesje prostokąta w stałym porządku: ukończone-nowi, ukończone-weterani, nieukończone-nowi, nieukończone-weterani. */
function sessions(n: number, done: number, newDone: number, newNot: number): Sess[] {
  return Array.from({ length: n }, (_, j) => j < done ? { done: true, nowy: j < newDone } : { done: false, nowy: j - done < newNot });
}

function rectItems(key: RectKey, list: Sess[], pic: Picture, cell: number, vetY: number, color: (s: Sess) => BlockItem['color'], opacity = 1): BlockItem[] {
  const { x0, width } = RECTS[key];
  const cols = Math.max(1, Math.round(width / cell));
  const order = perm(pic.seed, key, list.length);
  // pozycja w pasie: ranga miejsca w siatce wśród sesji tego samego pasa
  const bandRank = new Array<number>(list.length);
  for (const band of [true, false]) {
    const idx = list.map((_s, j) => j).filter((j) => list[j].nowy === band).sort((a, b) => order[a] - order[b]);
    idx.forEach((j, r) => (bandRank[j] = r));
  }
  const size = cell * 0.8;
  return list.map((s, j) => {
    const flat: [number, number] = [x0 + (order[j] % cols) * cell, Y0 - Math.floor(order[j] / cols) * cell];
    const r = bandRank[j], top = s.nowy ? Y0 : vetY;
    const band: [number, number] = [x0 + (r % cols) * cell, top - Math.floor(r / cols) * cell];
    return {
      key: `${key}${j}`, pos: [lerp(flat[0], band[0], pic.split), lerp(flat[1], band[1], pic.split), 0], size: [size, size, size * 0.4],
      color: color(s), opacity, tags: [s.done ? 'ukonczone' : 'nieukonczone'],
    };
  });
}

function arrow(key: string, from: Vec3, to: Vec3): LineSeries[] {
  const ang = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const head = (sign: number): Vec3 => [to[0] - 0.3 * Math.cos(ang + sign * (25 * Math.PI) / 180), to[1] - 0.3 * Math.sin(ang + sign * (25 * Math.PI) / 180), 0];
  return [
    { key: `${key}-s`, points: [from, to], color: 'ink', width: 2 },
    { key: `${key}-g1`, points: [head(1), to], color: 'ink', width: 2 },
    { key: `${key}-g2`, points: [head(-1), to], color: 'ink', width: 2 },
  ];
}

function diagram(kind: Picture['diagram']): { lines: LineSeries[]; labels: LabelItem[] } {
  if (kind === null) return { lines: [], labels: [] };
  const node = (key: string, text: string): LabelItem => ({ key: `w-${key}`, pos: NODE[key], text, style: 'title', color: 'ink' });
  const labels = [node('mapa', 'mapa'), node('ukonczenie', 'ukończenie')];
  const lines: LineSeries[] = [];
  const [m, u] = [NODE.mapa, NODE.ukonczenie];
  if (kind === 'pytanie') labels.push({ key: 'w-los', pos: NODE.los, text: '?', style: 'title', color: 'muted' });
  if (kind === 'A') lines.push(...arrow('a', [m[0] + 0.9, m[1], 0], [u[0] - 1.6, u[1], 0]));
  if (kind === 'B') {
    lines.push(...arrow('b', [u[0] - 1.6, u[1], 0], [m[0] + 0.9, m[1], 0]));
    labels.push({ key: 'w-opis', pos: [-1, 9.1, 0], text: 'utknięcie otwiera mapę', style: 'muted' });
  }
  if (kind === 'C') {
    labels.push(node('staz', 'staż'));
    lines.push(...arrow('c1', [-1.6, 9.45, 0], [m[0] + 0.5, m[1] + 0.35, 0]), ...arrow('c2', [-0.4, 9.45, 0], [u[0] - 0.9, u[1] + 0.35, 0]));
  }
  if (kind === 'D') {
    labels.push(node('log', 'pełny log'));
    lines.push(...arrow('d1', [m[0] + 0.5, m[1] - 0.35, 0], [-2.4, 7.3, 0]), ...arrow('d2', [u[0] - 0.9, u[1] - 0.35, 0], [0.4, 7.3, 0]));
  }
  if (kind === 'E') labels.push({ key: 'w-los', pos: NODE.los, text: 'los', style: 'title', color: 'muted' });
  return { lines, labels };
}

const H_X0 = 1.2, H_W = 9, H_BASE = -8, H_H = 3.6, H_MIN = -40, H_MAX = 40, BIN = 10 / 3;
const xOfPts = (d: number): number => H_X0 + ((Math.min(H_MAX, Math.max(H_MIN, d)) - H_MIN) / (H_MAX - H_MIN)) * H_W;
const NBINS = Math.round((H_MAX - H_MIN) / BIN);
export function binsOf(days: readonly number[], shown: number): number[] {
  const c = new Array<number>(NBINS).fill(0);
  for (let i = 0; i < shown; i++) c[Math.min(NBINS - 1, Math.max(0, Math.floor((days[i] - H_MIN) / BIN + 1e-9)))]++;
  return c;
}

function histogram(h: NonNullable<Picture['hist']>): { actors: ActorSpec[]; labels: LabelItem[] } {
  const all = binsOf(h.days, h.days.length), now = binsOf(h.days, h.shown), top = Math.max(1, ...all);
  const bw = H_W / NBINS;
  const items: BlockItem[] = now.map((c, i) => {
    const center = H_MIN + (i + 0.5) * BIN, hh = Math.max(0.001, (c / top) * H_H);
    const outside = Math.abs(center) >= Math.abs(h.threshold);
    return { key: `h${i}`, pos: [H_X0 + (i + 0.5) * bw, H_BASE + hh / 2, 0], size: [bw * 0.85, hh, 0.1], color: outside ? 'accent' : 'neutral', tags: [outside ? 'skrajne' : 'zwykle'], info: `${fmtInt(c)} dni` };
  });
  const ticks = [-40, -20, 0, 20, 40].map((v) => ({ t: (v - H_MIN) / (H_MAX - H_MIN), label: v === 0 ? '0' : fmtSigned(v, 0) }));
  const th = Math.abs(h.threshold), wide = xOfPts(th) > H_X0 + H_W - 1.5; // przy skrajnym progu podpisy do środka
  return {
    actors: [
      { kind: 'blocks', id: 'histogram', shape: 'box', items },
      { kind: 'axis', id: 'os-hist', from: [H_X0, H_BASE, 0], to: [H_X0 + H_W, H_BASE, 0], ticks, title: 'różnica odsetków [punkty]' },
      { kind: 'lines', id: 'progi', series: [-th, th].map((v, i) => ({ key: `p${i}`, points: [[xOfPts(v), H_BASE, 0.1], [xOfPts(v), H_BASE + H_H + 0.3, 0.1]] as Vec3[], color: 'accent', width: 2, tags: ['prog'] })) },
    ],
    labels: [
      { key: 'h-tytul', pos: [H_X0 + H_W / 2, H_BASE + H_H + 1.3, 0], text: h.title, style: 'muted' },
      { key: 'h-p0', pos: [xOfPts(-th), H_BASE + H_H + 0.6, 0.1], text: fmtSigned(-th, 1), style: 'muted', color: 'accent', anchor: wide ? 'left' : 'right' },
      { key: 'h-p1', pos: [xOfPts(th), H_BASE + H_H + 0.6, 0.1], text: fmtSigned(th, 1), style: 'muted', color: 'accent', anchor: wide ? 'right' : 'left' },
    ],
  };
}

const pct = (x: number): string => fmtPct(x, 1);
/** Wartość p; bardzo małe słowami: „około 2,5 na milion”. */
export const pWords = (p: number): string => (p >= 0.001 ? fmtP(p) : p >= 1e-7 ? `około ${fmtNum(p * 1e6, 1)} na milion` : 'poniżej 1 na 10 milionów');

export function sceneOf(pic: Picture): SceneSpec {
  const { tab, strata, station } = pic.data;
  const cell = CELL90 * Math.sqrt(N_DAY / Math.max(pic.nRef, N_DAY));
  const [nw, vt] = strata;
  const left = sessions(tab.mapN, tab.mapDone, nw.mapDone, nw.mapN - nw.mapDone);
  const right = sessions(tab.noN, tab.noDone, nw.noDone, nw.noN - nw.noDone);
  const rows = (n: number, k: RectKey): number => Math.ceil(n / Math.max(1, Math.round(RECTS[k].width / cell)));
  const vetY = Y0 - Math.max(rows(nw.mapN, 'L'), rows(nw.noN, 'R'), 1) * cell - 0.5;
  const color = (s: Sess): BlockItem['color'] => (!pic.colored ? 'neutral' : s.done ? 'orange' : 'blue');
  const items = [...rectItems('L', left, pic, cell, vetY, color), ...rectItems('R', right, pic, cell, vetY, color)];
  const lost = station ? total(station) - total(tab) : 0;
  if (pic.gray !== 'brak' && lost > 0) {
    const g: Sess[] = Array.from({ length: lost }, () => ({ done: false, nowy: false }));
    items.push(...rectItems('G', g, { ...pic, split: 0 }, cell, vetY, () => (pic.gray === 'stacja' ? 'blue' : 'neutral'), pic.gray === 'stacja' ? 1 : 0.35));
  }
  const cx = (k: RectKey): number => RECTS[k].x0 + RECTS[k].width / 2 - cell / 2;
  const stationOn = pic.gray === 'stacja' && station !== undefined;
  const rightTab: Tab = stationOn ? station! : tab;
  const labels: LabelItem[] = [
    { key: 'n-l', pos: [cx('L'), Y0 + 0.8, 0], text: `z mapą (${fmtInt(tab.mapN)})`, style: 'normal' },
    { key: 'n-r', pos: [cx('R'), Y0 + 0.8, 0], text: `bez mapy (${fmtInt(rightTab.noN)})`, style: 'normal' },
    { key: 'leg-o', pos: [10.6, 9.7, 0], text: 'pomarańczowy: ukończył', style: 'muted', color: 'orange', anchor: 'right' },
    { key: 'leg-b', pos: [10.6, 9.1, 0], text: 'niebieski: nie ukończył', style: 'muted', color: 'blue', anchor: 'right' },
  ];
  if (pic.colored) {
    labels.push(
      { key: 'o-l', pos: [cx('L'), -1, 0], text: pct(mapRate(tab)), style: 'value', color: 'orange', tags: ['odsetek'] },
      { key: 'o-r', pos: [cx('R'), -1, 0], text: pct(noRate(rightTab)), style: 'value', color: 'orange', tags: ['odsetek'] },
      { key: 'f-l', pos: [cx('L'), -1.75, 0], text: `${fmtInt(tab.mapDone)} / ${fmtInt(tab.mapN)}`, style: 'muted' },
      { key: 'f-r', pos: [cx('R'), -1.75, 0], text: `${fmtInt(rightTab.noDone)} / ${fmtInt(rightTab.noN)}`, style: 'muted' },
    );
  }
  if (pic.gray !== 'brak' && lost > 0) {
    labels.push({ key: 'n-g', pos: [cx('G'), Y0 + 0.8, 0], text: pic.gray === 'stacja' ? `dołożone z serwera (${fmtInt(lost)})` : `nie trafiły do logu (${fmtInt(lost)})`, style: 'muted' });
  }
  if (pic.split > 0.5) {
    const rx = RECTS.R.x0 + RECTS.R.width;
    labels.push(
      { key: 'p-n', pos: [RECTS.L.x0 - 0.5, Y0 - cell, 0], text: 'nowi', style: 'normal', anchor: 'right' },
      { key: 'p-w', pos: [RECTS.L.x0 - 0.5, vetY - cell, 0], text: 'weterani', style: 'normal', anchor: 'right' },
      { key: 'p-no', pos: [rx, Y0 - cell, 0], text: `${pct(mapRate(nw))} i ${pct(noRate(nw))}`, style: 'value', color: 'orange', anchor: 'left' },
      { key: 'p-wo', pos: [rx, vetY - cell, 0], text: `${pct(mapRate(vt))} i ${pct(noRate(vt))}`, style: 'value', color: 'orange', anchor: 'left' },
    );
  }
  const d = diagram(pic.diagram);
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'klocki', shape: 'box', items },
    { kind: 'lines', id: 'strzalki', series: d.lines },
  ];
  if (pic.hist) {
    const h = histogram(pic.hist);
    actors.push(...h.actors);
    labels.push(...h.labels);
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: [...labels, ...d.labels] });
  return { camera: pic.camera ?? CAM, actors, overlays: pic.overlay ? [pic.overlay] : undefined, caption: pic.caption };
}
