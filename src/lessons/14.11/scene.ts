/**
 * 14.11 — obraz: górny panel (gracze na osi szansy, próg, obszar „wysyłamy bonus”), tabela pomyłek w rogu,
 * dolny panel (koszt łączny w funkcji progu z minimum i liniami „nikomu” / „wszystkim”).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { ConfusionMatrix } from '../../stats/predict';
import { GRID, LEVEL20, N20, P20, Y20, type Curve, type Pop } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
/** Kamera scen zadań (sam górny panel). */
export const CAM_TOP: CameraSpec = { mode: 'ortho', position: [0, 2.6, 20], target: [0, 2.6, 0], viewHeight: 9, viewWidth: 22 };

const X0 = -7.2, X1 = 9.8;
export const xOf = (t: number): number => X0 + Math.min(1, Math.max(0, t)) * (X1 - X0);
const TB = 0.8, TT = 5.4, LINE_TOP = 5.6;
const BB = -7.6, BT = -3.0;
const BLOCK = 0.7, LEVEL_H = 1.35;
const BINS = 20, BW = 1 / BINS;

export const T_DIGITS = 2;
export const fmtT = (t: number): string => fmtFixed(t, T_DIGITS);
export const fmtZl = (v: number): string => `${fmtInt(Math.round(v))} zł`;

/** Pole tabeli pomyłek, do którego trafia gracz (tag łączący klocek z komórką tabeli i wzorem). */
export function cellTag(score: number, churned: number, t: number): 'tp' | 'fp' | 'fn' | 'tn' {
  const flagged = score >= t;
  return flagged ? (churned ? 'tp' : 'fp') : churned ? 'fn' : 'tn';
}

export interface Players20 { reveal: boolean; threshold: number | null; opacity?: number }
export interface CostPanel { curve: Curve; progress?: number; opacity?: number }
export interface SceneOpts {
  players20?: Players20;
  pop?: { pop: Pop; threshold: number | null; grow?: number; yMax?: number };
  threshold: number | null;
  /** Etykieta uchwytu (np. „nikomu”), gdy próg leży poza osią. */
  handle?: string;
  table?: ConfusionMatrix | null;
  cost?: CostPanel | null;
  caption?: string;
  camera?: CameraSpec;
}

function topAxis(): ActorSpec {
  return { kind: 'axis', id: 'os-szansy', from: [X0, TB, 0], to: [X1, TB, 0], ticks: axisTicks([0, 1], 10, (v) => fmtFixed(v, 1)), title: 'szansa odejścia według modelu' };
}

function players20Actors(o: Players20): ActorSpec[] {
  const op = o.opacity ?? 1;
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (let i = 0; i < N20; i++) {
    const x = xOf(P20[i]);
    const y = TB + 0.1 + LEVEL20[i] * LEVEL_H + BLOCK / 2;
    const tags: string[] = [];
    if (o.threshold !== null) tags.push(P20[i] >= o.threshold ? 'wskazani' : 'niewskazani');
    if (o.reveal) tags.push(Y20[i] ? 'odeszli' : 'zostali');
    if (o.reveal && o.threshold !== null) tags.push(cellTag(P20[i], Y20[i], o.threshold));
    const fate = o.reveal ? (Y20[i] ? 'odszedł' : 'został') : 'los nieznany';
    blocks.push({ key: `g${i}`, pos: [x, y, 0], size: [BLOCK, BLOCK, 0.3], color: o.reveal ? (Y20[i] ? 'orange' : 'blue') : 'neutral', opacity: op, tags, info: `gracz ${i + 1}: szansa ${fmtT(P20[i])}, ${fate}` });
    labels.push({ key: `g${i}`, pos: [x, y + BLOCK / 2 + 0.05, 0.2], text: fmtT(P20[i]), style: 'muted', anchor: 'bottom', opacity: op, tags });
  }
  return [{ kind: 'blocks', id: 'gracze', shape: 'box', items: blocks }, { kind: 'labels', id: 'podpisy-graczy', items: labels }];
}

/** Liczby graczy w koszykach co 0,05 (bez podziału progiem) — do skali osi. */
export function binTotals(pop: Pop): number[] {
  const c = new Array<number>(BINS).fill(0);
  for (let i = 0; i < pop.n; i++) c[Math.min(BINS - 1, Math.floor(pop.score[i] * BINS))]++;
  return c;
}
export function popYMax(pop: Pop): number {
  const m = Math.max(1, ...binTotals(pop));
  const ticks = niceTicks(0, m, 4);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : m;
  return Math.ceil(m / step) * step;
}

/** Słupki: w każdym koszyku odeszli (pomarańczowi) na dole, zostali (niebiescy) na górze; koszyk z progiem dzielimy. */
function popActors(pop: Pop, t: number | null, grow: number, yMax: number): ActorSpec[] {
  // części koszyków: [od, do) z liczbami odeszłych i zostałych
  const tt = t === null ? 2 : t;
  const parts: Array<{ a: number; b: number; left: number; stay: number }> = [];
  for (let k = 0; k < BINS; k++) {
    const a = k * BW, b = k === BINS - 1 ? 1 : (k + 1) * BW;
    if (tt > a && tt < b) { parts.push({ a, b: tt, left: 0, stay: 0 }, { a: tt, b, left: 0, stay: 0 }); } else parts.push({ a, b, left: 0, stay: 0 });
  }
  for (let i = 0; i < pop.n; i++) {
    const s = pop.score[i];
    let j = 0;
    while (j < parts.length - 1 && s >= parts[j].b) j++;
    if (pop.churned[i]) parts[j].left++; else parts[j].stay++;
  }
  const h = (TT - TB) / yMax;
  const items: BlockItem[] = [];
  parts.forEach((q) => {
    const flagged = q.a >= tt;
    const w = Math.max(0.001, (q.b - q.a) * (X1 - X0) - 0.06);
    const x = xOf((q.a + q.b) / 2);
    const key = `${Math.round(q.a * 1000)}`;
    const hl = Math.max(0.001, q.left * h * grow), hs = Math.max(0.001, q.stay * h * grow);
    const range = `${fmtT(q.a)}–${fmtT(q.b)}`;
    items.push({ key: `o${key}`, pos: [x, TB + hl / 2, 0], size: [w, hl, 0.3], color: 'orange', tags: [flagged ? 'tp' : 'fn', flagged ? 'wskazani' : 'niewskazani', 'odeszli'], info: `szansa ${range}: ${fmtInt(q.left)} odeszło` });
    items.push({ key: `z${key}`, pos: [x, TB + hl + hs / 2, 0], size: [w, hs, 0.3], color: 'blue', tags: [flagged ? 'fp' : 'tn', flagged ? 'wskazani' : 'niewskazani', 'zostali'], info: `szansa ${range}: ${fmtInt(q.stay)} zostało` });
  });
  return [
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'axis', id: 'os-graczy', from: [X0 - 0.3, TB, 0], to: [X0 - 0.3, TT, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'graczy w koszyku', opacity: grow > 0.05 ? 1 : 0 },
  ];
}

function thresholdActors(t: number, handle: string | undefined, withCost: boolean): ActorSpec[] {
  const x = xOf(t);
  const series = [{ key: 'gora', points: [[x, TB, 0.3], [x, LINE_TOP, 0.3]] as Vec3[], color: 'accent' as const, width: 3, tags: ['prog'] }];
  if (withCost) series.push({ key: 'dol', points: [[x, BB, 0.3], [x, BT, 0.3]] as Vec3[], color: 'accent', width: 2, tags: ['prog'] });
  const w = Math.max(0.001, X1 - x);
  return [
    { kind: 'plane', id: 'bonus', center: [x + w / 2, (TB + TT) / 2, -0.3], size: [w, TT - TB], normal: 'z', color: 'orangeSoft', opacity: 0.35, tags: ['wskazani'] },
    { kind: 'lines', id: 'prog', series },
    { kind: 'labels', id: 'uchwyt', items: [{ key: 'u', pos: [x, LINE_TOP, 0.3], text: handle ?? `próg ${fmtT(t)}`, style: 'value', color: 'accent', anchor: t < 0.6 ? 'left' : 'right', tags: ['prog'] }] },
  ];
}

function tableOverlay(cm: ConfusionMatrix): OverlaySpec {
  return {
    kind: 'table', id: 'pomylki', columns: ['', 'odszedł', 'został'], placement: 'corner',
    rows: [
      { header: 'wskazany (bonus)', cells: [{ text: `${fmtInt(cm.tp)} trafione`, tag: 'tp' }, { text: `${fmtInt(cm.fp)} fałszywe alarmy`, tag: 'fp' }] },
      { header: 'niewskazany', cells: [{ text: `${fmtInt(cm.fn)} przeoczenia`, tag: 'fn' }, { text: `${fmtInt(cm.tn)} spokojnie zostawieni`, tag: 'tn' }] },
    ],
  };
}

/** Dziedzina osi kosztu: okrągłe wartości wokół krzywej i obu linii odniesienia. */
export function costDomain(curve: Curve): [number, number] {
  const lo = Math.min(curve.bestCost, curve.none, curve.all), hi = Math.max(curve.none, curve.all, ...curve.cost);
  const ticks = niceTicks(lo * 0.9, hi, 4);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : Math.max(1, hi);
  const d0 = Math.floor((lo * 0.9) / step) * step, d1 = Math.ceil(hi / step) * step;
  return [d0, d1 > d0 ? d1 : d0 + step];
}

function costActors(c: CostPanel, t: number | null): ActorSpec[] {
  const { curve } = c;
  const prog = c.progress ?? 1, op = c.opacity ?? 1;
  const [d0, d1] = costDomain(curve);
  const yOf = (v: number): number => BB + ((v - d0) / (d1 - d0)) * (BT - BB);
  const kMax = Math.round(prog * (GRID.length - 1));
  const pts: Vec3[] = GRID.map((_, k) => { const kk = Math.min(k, kMax); return [xOf(GRID[kk]), yOf(curve.cost[kk]), 0.2]; });
  const end = prog >= 0.999 ? 1 : 0;
  const bx = xOf(curve.best), by = yOf(curve.bestCost);
  const items: LabelItem[] = [
    { key: 'wszystkim', pos: [X0 + 0.15, yOf(curve.all) + 0.35, 0.2], text: `wszystkim ${fmtZl(curve.all)}`, style: 'muted', anchor: 'left', opacity: op },
    { key: 'nikomu', pos: [X1, yOf(curve.none) + 0.35, 0.2], text: `nikomu ${fmtZl(curve.none)}`, style: 'muted', anchor: 'right', opacity: op },
  ];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-progu', from: [X0, BB, 0], to: [X1, BB, 0], ticks: axisTicks([0, 1], 10, (v) => fmtFixed(v, 1)), title: 'próg', opacity: op },
    { kind: 'axis', id: 'os-kosztu', from: [X0 - 0.3, BB, 0], to: [X0 - 0.3, BT, 0], ticks: axisTicks([d0, d1], 4, fmtInt), tickDir: [-1, 0, 0], title: 'koszt łączny [zł]', opacity: op },
    { kind: 'lines', id: 'odniesienia', series: [
      { key: 'wszystkim', points: [[X0, yOf(curve.all), 0.1], [X1, yOf(curve.all), 0.1]], color: 'neutral', dashed: true, opacity: op },
      { key: 'nikomu', points: [[X0, yOf(curve.none), 0.1], [X1, yOf(curve.none), 0.1]], color: 'neutral', dashed: true, opacity: op },
    ] },
    { kind: 'lines', id: 'krzywa', series: [{ key: 'koszt', points: pts, color: 'ink', width: 3, opacity: op, tags: ['koszt'] }] },
    { kind: 'blocks', id: 'minimum', shape: 'sphere', items: [{ key: 'min', pos: [bx, by, 0.4], size: 0.35, color: 'highlight', opacity: end * op, tags: ['minimum'], info: `najtańszy próg ${fmtT(curve.best)}: ${fmtZl(curve.bestCost)}` }] },
    { kind: 'labels', id: 'podpisy-kosztu', items },
  ];
  if (t !== null && t <= 1) {
    const k = Math.round(Math.min(1, Math.max(0, t)) * 100);
    actors.push({ kind: 'blocks', id: 'koszt-progu', shape: 'sphere', items: [{ key: 'k', pos: [xOf(t), yOf(curve.cost[k]), 0.5], size: 0.28, color: 'accent', opacity: end * op, tags: ['prog'], info: `koszt przy progu ${fmtT(GRID[k])}: ${fmtZl(curve.cost[k])}` }] });
  }
  return actors;
}

export function buildScene(o: SceneOpts): SceneSpec {
  const actors: ActorSpec[] = [topAxis()];
  if (o.pop) actors.push(...popActors(o.pop.pop, o.pop.threshold, o.pop.grow ?? 1, o.pop.yMax ?? popYMax(o.pop.pop)));
  if (o.players20) actors.push(...players20Actors(o.players20));
  if (o.threshold !== null) actors.push(...thresholdActors(o.threshold, o.handle, !!o.cost));
  if (o.cost) actors.push(...costActors(o.cost, o.threshold));
  const spec: SceneSpec = { camera: o.camera ?? CAM, actors };
  if (o.table) spec.overlays = [tableOverlay(o.table)];
  if (o.caption) spec.caption = o.caption;
  return spec;
}
