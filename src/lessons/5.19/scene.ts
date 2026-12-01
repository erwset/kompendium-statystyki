/**
 * Lekcja 5.19 — sceny. Kroki i piaskownica: [3D] podłoga Areny jako teren (wysokość = czas klatki), kule pomiarów
 * na terenie, płaszczyzny prawdy i oszacowań, a przed podłogą histogram błędów, wykres albo słupki.
 * Kolory: pomarańczowe — 1 000 punktów w grupkach, fioletowe (`accent`) — 100 punktów rozrzuconych,
 * `ink` — prawda znana tylko generatorowi. Pułapki: sceny płaskie (ortho).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BASE_MS, HIST_BINS, NODES_X, NODES_Z, NODE_STEP, X0, X1, Z0, Z1, valueAt, type Field, type PointSet } from './model';

export const DIGITS_MS = 2;   // średnie, oszacowania, błędy i rozrzut w ms
export const ms = (x: number): string => `${fmtFixed(x, DIGITS_MS)} ms`;
export const CAM_3D: CameraSpec = { mode: 'persp', position: [3, 12.2, 12.05], target: [3, 1.2, -7], fov: 40, viewWidth: 18 };

const Y_BASE = 2.2, MAX_DRAWN = 1500;
/** Wysokość terenu: 20 ms leży na 2,2 m, a jedno odchylenie pola to 0,8 m. */
export const yAt = (dev: number, sd: number): number => Y_BASE + (dev * 0.8) / sd;
const CX = (X0 + X1) / 2, CZ = (Z0 + Z1) / 2;

// ───────────────────────────── teren ─────────────────────────────

const terrainCache = new WeakMap<Field, ActorSpec>();
/** Siatka linii: 25 wierszy po 57 punktów i 57 kolumn po 25 punktów (węzły co 0,25 m). */
export function terrainActor(f: Field): ActorSpec {
  const hit = terrainCache.get(f);
  if (hit) return hit;
  const y: number[][] = [];
  for (let i = 0; i < NODES_X; i++) {
    y.push([]);
    for (let j = 0; j < NODES_Z; j++) y[i].push(yAt(valueAt(f, X0 + i * NODE_STEP, Z0 + j * NODE_STEP), f.sd));
  }
  const series = [];
  for (let j = 0; j < NODES_Z; j++) series.push({ key: `w${j}`, points: y.map((col, i) => [X0 + i * NODE_STEP, col[j], Z0 + j * NODE_STEP] as Vec3), color: 'blue' as Color, width: 1, opacity: 0.7, tags: ['teren'] });
  for (let i = 0; i < NODES_X; i++) series.push({ key: `k${i}`, points: y[i].map((v, j) => [X0 + i * NODE_STEP, v, Z0 + j * NODE_STEP] as Vec3), color: 'blue' as Color, width: 1, opacity: 0.7, tags: ['teren'] });
  const a: ActorSpec = { kind: 'lines', id: 'teren', series };
  terrainCache.set(f, a);
  return a;
}

function baseActors(f: Field): ActorSpec[] {
  const ticks = [-2, -1, 0, 1, 2].map((k, i) => ({ t: i / 4, label: k === 2 ? `${fmtNum(BASE_MS + k * f.sd, 1)} ms` : fmtNum(BASE_MS + k * f.sd, 1) }));
  return [
    { kind: 'plane', id: 'podloga', center: [CX, 0, CZ], size: [X1 - X0, Z1 - Z0], normal: 'y', color: 'floor', opacity: 0.5, outline: true },
    terrainActor(f),
    { kind: 'axis', id: 'os-ms', from: [X0 - 0.2, yAt(-2 * f.sd, f.sd), Z0], to: [X0 - 0.2, yAt(2 * f.sd, f.sd), Z0], ticks, tickDir: [-1, 0, 0] },
  ];
}

// ───────────────────────────── punkty i płaszczyzny ─────────────────────────────

export interface ShownSet { id: 'grupki' | 'rozrzucone' | 'siatka'; set: PointSet; color: Color; size: number; name: string }
export const SET_COLOR: Record<ShownSet['id'], Color> = { grupki: 'orange', rozrzucone: 'accent', siatka: 'orange' };

const itemsCache = new WeakMap<PointSet, { key: string; f: Field; items: BlockItem[] }>();
/** Kule zestawu (policzone raz na zestaw: klatka animacji i odświeżenie sceny ich nie przeliczają). */
export function setItems(s: ShownSet, f: Field): BlockItem[] {
  const key = `${s.id}|${s.color}|${s.size}`, hit = itemsCache.get(s.set);
  if (hit && hit.key === key && hit.f === f) return hit.items;
  const n = s.set.pts.x.length, every = Math.max(1, Math.ceil(n / MAX_DRAWN)), out: BlockItem[] = [];
  for (let i = 0; i < n; i += every) {
    const v = s.set.values[i];
    out.push({ key: `${s.id}${i}`, pos: [s.set.pts.x[i], yAt(v, f.sd) + 0.04, s.set.pts.z[i]], size: s.size, color: s.color, tags: [s.id], info: `punkt ${fmtInt(i + 1)}: ${ms(BASE_MS + v)}` });
  }
  itemsCache.set(s.set, { key, f, items: out });
  return out;
}

export function drawnCount(n: number): number { return Math.ceil(n / Math.max(1, Math.ceil(n / MAX_DRAWN))); }

// ───────────────────────────── panel przed podłogą ─────────────────────────────

const HZ = -1.6, HMAX = 2.4;
type LineSeries = Extract<ActorSpec, { kind: 'lines' }>['series'];
type LabelItems = Extract<ActorSpec, { kind: 'labels' }>['items'];
export interface HistPanel { id: string; counts: readonly number[]; half: number; color: Color; title: string; tag: string }
export interface CurvePanel { xs: readonly number[]; ys: readonly number[]; xMax: number; yMax: number; at: { x: number; y: number }; limit: number | null; limitText: string; text: string; xTitle: string }
export interface BarsPanel { bars: Array<{ id: string; value: number; text: string; color: Color; tag: string }>; yMax: number; text: string }
export type Front = { kind: 'hist'; panels: HistPanel[] } | { kind: 'curve'; c: CurvePanel } | { kind: 'bars'; b: BarsPanel };

/** Histogramy błędów: dwa panele (lewy 3 m od lewej ściany, prawy po prawej), wspólna skala wysokości. */
function histActors(panels: readonly HistPanel[], grow: number): ActorSpec[] {
  const pw = 5.8, starts = [X0 + 0.6, X1 - pw - 0.7], maxC = Math.max(1, ...panels.flatMap((p) => p.counts));
  const bars: BlockItem[] = [], lines: LineSeries = [], ax: ActorSpec[] = [], labels: LabelItems = [];
  panels.forEach((p, k) => {
    const x0 = panels.length === 1 ? CX - pw / 2 : starts[k], bw = (pw / HIST_BINS) * 0.9, cx = x0 + pw / 2;
    p.counts.forEach((c, b) => {
      const h = Math.max(0.001, (c / maxC) * HMAX * grow);
      bars.push({ key: `${p.id}${b}`, pos: [x0 + ((b + 0.5) * pw) / HIST_BINS, h / 2, HZ], size: [bw, h, 0.3], color: p.color, opacity: c > 0 ? 0.9 : 0, tags: [p.tag], info: `${fmtInt(c)} powtórzeń` });
    });
    lines.push({ key: `z${p.id}`, points: [[cx, 0, HZ], [cx, HMAX + 0.2, HZ]] as Vec3[], color: 'ink' as Color, width: 2, dashed: true, tags: ['prawda'] });
    ax.push({ kind: 'axis', id: `os-${p.id}`, from: [x0, 0, HZ + 0.25], to: [x0 + pw, 0, HZ + 0.25], tickDir: [0, 0, 1],
      ticks: [-1, -0.5, 0, 0.5, 1].map((u, i) => ({ t: i / 4, label: u === 1 ? `${fmtNum(u * p.half, 1)} ms` : fmtNum(u * p.half, 1) })) });
    labels.push({ key: `t${p.id}`, pos: [cx, HMAX + 0.55, HZ] as Vec3, text: p.title, style: 'value' as const, color: p.color, tags: [p.tag] });
  });
  return [...ax, { kind: 'blocks', id: 'slupki', shape: 'box', items: bars }, { kind: 'lines', id: 'zero', series: lines }, { kind: 'labels', id: 'podpisy-wykresu', items: labels }];
}

function curveActors(c: CurvePanel): ActorSpec[] {
  const px0 = X0 + 1.7, px1 = X1 - 0.8, fx = (m: number): number => px0 + (m / c.xMax) * (px1 - px0), fy = (v: number): number => Math.min(HMAX + 0.1, (v / c.yMax) * HMAX);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y-wykresu', from: [px0 - 0.1, 0, HZ], to: [px0 - 0.1, HMAX, HZ], ticks: axisTicks([0, c.yMax], 4, fmtInt), tickDir: [-1, 0, 0] },
    { kind: 'axis', id: 'os-x-wykresu', from: [px0, 0, HZ + 0.25], to: [px1, 0, HZ + 0.25], tickDir: [0, 0, 1], title: c.xTitle,
      ticks: [0, 0.25, 0.5, 0.75, 1].map((u, i) => ({ t: i / 4, label: fmtInt(u * c.xMax) })) },
    { kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: c.xs.map((m, i) => [fx(m), fy(c.ys[i]), HZ] as Vec3), color: 'orange', width: 3, tags: ['krzywa'] }] },
    { kind: 'blocks', id: 'biezacy', shape: 'sphere', items: [{ key: 'b', pos: [fx(c.at.x), fy(c.at.y), HZ], size: 0.34, color: 'orange', tags: ['krzywa'], info: c.text }] },
  ];
  const labels: LabelItems = [{ key: 'tekst', pos: [px0, HMAX + 0.8, HZ], text: c.text, style: 'value', color: 'orange', anchor: 'left', tags: ['krzywa'] }];
  if (c.limit !== null) {
    actors.push({ kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[px0, fy(c.limit), HZ], [px1, fy(c.limit), HZ]], color: 'ink', width: 2, dashed: true, tags: ['granica'] }] });
    labels.push({ key: 'granica', pos: [px1, fy(c.limit) + 0.3, HZ], text: c.limitText, style: 'value', color: 'ink', anchor: 'right', tags: ['granica'] });
  }
  actors.push({ kind: 'labels', id: 'podpisy-wykresu', items: labels });
  return actors;
}

function barsActors(b: BarsPanel): ActorSpec[] {
  const centers = [CX - 3.5, CX + 3.5], bars: BlockItem[] = [], labels: LabelItems = [{ key: 'tekst', pos: [CX, HMAX + 0.8, HZ], text: b.text, style: 'value', color: 'ink' }];
  b.bars.forEach((x, i) => {
    const h = Math.max(0.001, Math.min(HMAX * 0.8, (x.value / b.yMax) * HMAX * 0.8));
    bars.push({ key: x.id, pos: [centers[i], h / 2, HZ], size: [2.4, h, 0.5], color: x.color, tags: [x.tag] });
    labels.push({ key: `n${x.id}`, pos: [centers[i], h + 0.35, HZ], text: x.text, style: 'value', color: x.color, tags: [x.tag] });
  });
  return [{ kind: 'axis', id: 'os-baza', from: [CX - 6, 0, HZ + 0.25], to: [CX + 6, 0, HZ + 0.25], tickDir: [0, 0, 1], ticks: [] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars }, { kind: 'labels', id: 'podpisy-wykresu', items: labels }];
}

// ───────────────────────────── scena 3D ─────────────────────────────

export interface Estimate { text: string; dev: number; color: Color; tag: string }
export interface ArenaView {
  field: Field;
  truth: number | null;
  sets: ShownSet[];
  /** płaszczyzny oszacowań (pomarańczowa / fioletowa) i ich podpisy; płaszczyzna prawdy jest przy `truth` */
  estimates: Estimate[];
  front: Front | null;
  caption: string;
  rings?: boolean;
  overlays?: OverlaySpec[];
}

function ringActors(f: Field): ActorSpec[] {
  const [px, pz] = [CX, CZ], circle = (r: number): Vec3[] => Array.from({ length: 65 }, (_, i) => [px + r * Math.cos((i / 64) * 2 * Math.PI), 0.03, pz + r * Math.sin((i / 64) * 2 * Math.PI)] as Vec3);
  const top = yAt(valueAt(f, px, pz), f.sd);
  return [
    { kind: 'lines', id: 'pierscienie', series: [
      { key: 'r1', points: circle(1), color: 'ink', width: 2, dashed: true, tags: ['odleglosc'] },
      { key: 'r2', points: circle(2), color: 'ink', width: 2, dashed: true, tags: ['odleglosc'] },
      { key: 'slup', points: [[px, 0.03, pz], [px, top, pz]], color: 'accent', width: 2, dashed: true, tags: ['odleglosc'] },
    ] },
    { kind: 'blocks', id: 'wzorzec', shape: 'sphere', items: [{ key: 'p', pos: [px, top + 0.04, pz], size: 0.34, color: 'accent', tags: ['odleglosc'], info: 'punkt odniesienia' }] },
    { kind: 'labels', id: 'podpisy-pierscieni', items: [1, 2].map((r) => ({ key: `r${r}`, pos: [px, 0.03, pz + r] as Vec3, text: `${fmtInt(r)} m`, style: 'value' as const, color: 'ink' as Color, tags: ['odleglosc'] })) },
  ];
}

export function arenaScene(v: ArenaView, grow = 1): SceneSpec {
  const actors: ActorSpec[] = baseActors(v.field);
  if (v.rings) actors.push(...ringActors(v.field));
  const sd = v.field.sd;
  v.sets.forEach((s) => actors.push({ kind: 'blocks', id: `punkty-${s.id}`, shape: 'sphere', items: setItems(s, v.field) }));
  if (v.truth !== null) {
    const labels = [{ key: 'prawda', pos: [X1, 6.5, Z0] as Vec3, text: `prawdziwa średnia podłogi: ${ms(BASE_MS + v.truth)}`, style: 'value' as const, color: 'ink' as Color, anchor: 'right' as const, tags: ['prawda'] }];
    actors.push({ kind: 'plane', id: 'plaszczyzna-prawdy', center: [CX, yAt(v.truth, sd), CZ], size: [X1 - X0, Z1 - Z0], normal: 'y', color: 'ink', opacity: 0.12, outline: true, tags: ['prawda'] });
    v.estimates.forEach((e, i) => {
      actors.push({ kind: 'plane', id: `plaszczyzna-${e.tag}`, center: [CX, yAt(e.dev, sd), CZ], size: [X1 - X0, Z1 - Z0], normal: 'y', color: e.color, opacity: 0.16, outline: true, tags: [e.tag] });
      labels.push({ key: e.tag, pos: [X1, 5.7 - i * 0.8, Z0], text: e.text, style: 'value', color: e.color, anchor: 'right', tags: [e.tag] });
    });
    actors.push({ kind: 'labels', id: 'legenda', items: labels });
  }
  if (v.front) {
    if (v.front.kind === 'hist') actors.push(...histActors(v.front.panels, grow));
    else if (v.front.kind === 'curve') actors.push(...curveActors(v.front.c));
    else actors.push(...barsActors(v.front.b));
  }
  return { camera: CAM_3D, actors, overlays: v.overlays, caption: v.caption };
}

// ───────────────────────────── sceny płaskie (pułapki) ─────────────────────────────

export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 17 };
export interface Band { half: number; color: Color; text: string; tag: string }

/** Histogram (ortho): słupki od osi, pionowa kreska prawdy w zerze, pasy ±granica z podpisami u góry. */
export function flatHist(counts: readonly number[], half: number, color: Color, bands: readonly Band[], axisTitle: string, caption: string): SceneSpec {
  const L = -6, R = 6, Y0 = -3.4, H = 6, maxC = Math.max(1, ...counts), fx = (e: number): number => L + ((e + half) / (2 * half)) * (R - L), bw = ((R - L) / HIST_BINS) * 0.9;
  const bars: BlockItem[] = counts.map((c, b) => {
    const h = Math.max(0.001, (c / maxC) * H * 0.6);
    return { key: `b${b}`, pos: [L + ((b + 0.5) * (R - L)) / HIST_BINS, Y0 + h / 2, 0], size: [bw, h, 0.2], color, opacity: c > 0 ? 0.9 : 0, tags: ['powtorzenia'], info: `${fmtInt(c)} powtórzeń` };
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [L, Y0, 0], to: [R, Y0, 0], title: axisTitle, tickDir: [0, -1, 0],
      ticks: [-1, -0.5, 0, 0.5, 1].map((u, i) => ({ t: i / 4, label: u === 1 ? `${fmtNum(u * half, 1)} ms` : fmtNum(u * half, 1) })) },
  ];
  bands.forEach((b, i) => actors.push(
    { kind: 'plane', id: `pas-${b.tag}`, center: [(fx(-b.half) + fx(b.half)) / 2, Y0 + H / 2, -0.2], size: [Math.max(0.05, fx(b.half) - fx(-b.half)), H], normal: 'z', color: b.color, opacity: 0.14, tags: [b.tag] },
    { kind: 'lines', id: `granice-${b.tag}`, series: [-1, 1].map((sgn) => ({ key: `g${sgn}`, points: [[fx(sgn * b.half), Y0, 0.1], [fx(sgn * b.half), Y0 + H - i * 0.7, 0.1]] as Vec3[], color: b.color, width: 2, dashed: true, tags: [b.tag] })) },
    { kind: 'labels', id: `podpis-${b.tag}`, items: [{ key: 'p', pos: [R, Y0 + H - i * 0.7, 0], text: b.text, style: 'value', color: b.color, anchor: 'right', tags: [b.tag] }] },
  ));
  actors.push({ kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[fx(0), Y0, 0.2], [fx(0), Y0 + H * 0.7, 0.2]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] },
    { kind: 'labels', id: 'podpis-zera', items: [{ key: 'z', pos: [fx(0), Y0 + H * 0.7 + 0.3, 0], text: 'prawda', style: 'value', color: 'ink', tags: ['prawda'] }] });
  return { camera: CAM_FLAT, actors, caption };
}
