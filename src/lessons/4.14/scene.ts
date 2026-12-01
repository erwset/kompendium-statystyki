/**
 * Lekcja 4.14 — sceny. Wszystkie obrazy mają ten sam zestaw aktorów (puste listy, gdy części nie ma),
 * więc animacje przechodzą płynnie między dowolnymi krokami.
 * Góra: rząd stref nad numerami miejsc; środek/dół: drzewo ścieżek 3 stref albo macierze częstości.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { DIGITS, NORM_BAND, type Swap, TOY_PERMS, type ToyTree, nameOf, toyLabel } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 20, viewWidth: 21.7 };
/** Pułapki i zadania: same macierze (bez rzędu stref). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0.4, 30], target: [0, 0.4, 0], viewHeight: 12.6, viewWidth: 21.7 };
/** Sam rząd stref (zadanie liczbowe). */
export const CAM_ROW: CameraSpec = { mode: 'ortho', position: [0, 7, 30], target: [0, 7, 0], viewHeight: 5, viewWidth: 17 };

const ROW_Y = 7.6, ROW_DX = 2.5, BLOCK: Vec3 = [2.2, 1.1, 0.3];
const xOf = (p: number, n: number): number => (p - (n - 1) / 2) * ROW_DX;

export interface RowSpec {
  /** Element na każdym miejscu (przed bieżącą zamianą). */
  order: readonly number[];
  /** Miejsca „gotowe" (szare tło). */
  done?: readonly boolean[];
  /** Bieżąca zamiana i jej postęp 0…1. */
  moving?: { swap: Swap; f: number };
  /** Podpisy „i = …" pod numerami miejsc. */
  showIndex?: boolean;
  opacity?: number;
  /** Przejście z innego ułożenia: każda strefa jedzie ze swojego miejsca w `from` (postęp f). */
  shift?: { from: readonly number[]; f: number };
}

export interface Grid { title: string; m: readonly number[]; exact?: boolean }
export interface MatrixSpec { n: number; grids: Grid[]; top: number; opacity?: number }

const arcPoints = (x0: number, x1: number, y: number, h: number): Vec3[] =>
  Array.from({ length: 15 }, (_, s) => {
    const t = s / 14;
    return [x0 + (x1 - x0) * t, y + Math.sin(Math.PI * t) * h, 0.4];
  });

function rowActors(row: RowSpec | null): ActorSpec[] {
  const blocks: BlockItem[] = [], labels: LabelItem[] = [], done: BlockItem[] = [];
  const arcs: Array<{ key: string; points: Vec3[]; color: Color; width: number; opacity: number }> = [];
  if (row) {
    const n = row.order.length, op = row.opacity ?? 1;
    const sh = row.shift;
    const pos = row.order.map((e, p): [number, number] => [sh ? xOf(sh.from.indexOf(e), n) + (xOf(p, n) - xOf(sh.from.indexOf(e), n)) * sh.f : xOf(p, n), ROW_Y]);
    if (row.moving) {
      const { swap: { i, j }, f } = row.moving, d = Math.abs(i - j), lift = Math.sin(Math.PI * f) * (0.9 + 0.15 * d);
      pos[i] = [xOf(i, n) + (xOf(j, n) - xOf(i, n)) * f, ROW_Y + lift];
      if (i !== j) pos[j] = [xOf(j, n) + (xOf(i, n) - xOf(j, n)) * f, ROW_Y - lift * 0.6];
      const x0 = xOf(Math.min(i, j), n), x1 = xOf(Math.max(i, j), n);
      arcs.push({ key: 'luk', points: i === j ? arcPoints(x0 - 0.5, x0 + 0.5, ROW_Y + 0.6, 0.7) : arcPoints(x0, x1, ROW_Y + 0.6, 0.6 + 0.18 * d), color: 'accent', width: 3, opacity: op * Math.sin(Math.PI * Math.min(1, f * 1.2)) });
    }
    row.order.forEach((e, p) => {
      const [x, y] = pos[p];
      blocks.push({ key: `e${e}`, pos: [x, y, 0], size: BLOCK, color: 'blue', opacity: op, tags: ['strefa'], info: `${nameOf(e)}: miejsce ${p + 1}` });
      labels.push({ key: `e${e}`, pos: [x, y, 0.3], text: nameOf(e), style: 'normal', opacity: op });
    });
    for (let p = 0; p < n; p++) {
      labels.push({ key: `m${p}`, pos: [xOf(p, n), ROW_Y - 1.1, 0.3], text: fmtInt(p + 1), style: 'normal', opacity: op });
      if (row.showIndex) labels.push({ key: `i${p}`, pos: [xOf(p, n), ROW_Y - 1.75, 0.3], text: `i = ${fmtInt(p)}`, style: 'muted', opacity: op });
      if (row.done?.[p]) done.push({ key: `g${p}`, pos: [xOf(p, n), ROW_Y - 0.55, -0.3], size: [2.4, 2.6, 0.05], color: 'neutral', opacity: 0.35 * op, tags: ['gotowe'], info: `miejsce ${p + 1}: gotowe` });
    }
  }
  return [
    { kind: 'blocks', id: 'gotowe', shape: 'box', items: done },
    { kind: 'blocks', id: 'rzad', shape: 'box', items: blocks },
    { kind: 'lines', id: 'luk', series: arcs },
    { kind: 'labels', id: 'rzad-podpisy', items: labels },
  ];
}

const countColor = (c: number, avg: number): Color => (c > avg + 1e-9 ? 'orange' : c < avg - 1e-9 ? 'orangeSoft' : 'blue');

function treeActors(tree: ToyTree | null, opacity = 1): ActorSpec[] {
  const nodes: BlockItem[] = [], edges: Array<{ key: string; points: Vec3[]; color: Color; width: number; opacity: number }> = [];
  const letters: LabelItem[] = [], bars: BlockItem[] = [], tally: LabelItem[] = [];
  const avgLine: Array<{ key: string; points: Vec3[]; color: Color; width: number; dashed: boolean; opacity: number }> = [];
  if (tree && opacity > 0) {
    const L = tree.levels.length, m = tree.leaves.length, avg = m / TOY_PERMS.length;
    const dx = m > 1 ? Math.min(3, 19.5 / (m - 1)) : 0, leafX = (t: number): number => (t - (m - 1) / 2) * dx;
    const yAt = (d: number): number => 4.2 - d * (7.2 / L);
    const per = tree.levels.map((_, d) => tree.levels.slice(d).reduce((a, b) => a * b, 1)).concat(1);
    const nodeX = (d: number, t: number): number => (leafX(t * per[d]) + leafX((t + 1) * per[d] - 1)) / 2;
    let count = 1;
    for (let d = 0; d <= L; d++) {
      for (let t = 0; t < count; t++) {
        const x = nodeX(d, t), y = yAt(d);
        if (d < L) nodes.push({ key: `w${d}-${t}`, pos: [x, y, 0], size: [0.3, 0.3, 0.3], color: 'neutral', opacity });
        if (d > 0) {
          const parent = Math.floor(t / tree.levels[d - 1]);
          edges.push({ key: `k${d}-${t}`, points: [[nodeX(d - 1, parent), yAt(d - 1), -0.1], [x, y, -0.1]], color: 'grid', width: 1.5, opacity });
        }
        if (d === L) {
          const perm = tree.leaves[t], c = tree.counts.get(perm.join('')) ?? 0;
          nodes.push({ key: `l${t}`, pos: [x, y, 0], size: [Math.min(0.55, dx * 0.8), 0.32, 0.2], color: countColor(c, avg), opacity, tags: ['lisc'], info: `ścieżka ${t + 1}: ${toyLabel(perm)}` });
          perm.forEach((e, p) => letters.push({ key: `l${t}-${p}`, pos: [x, y - 0.6 - 0.65 * p, 0.3], text: nameOf(e)[0], style: 'muted', opacity }));
        }
      }
      if (d < L) count *= tree.levels[d];
    }
    TOY_PERMS.forEach((perm, q) => {
      const c = tree.counts.get(perm.join('')) ?? 0, h = Math.max(0.02, c * 0.4), x = (q - 2.5) * 2.6;
      bars.push({ key: `z${q}`, pos: [x, -8.9 + h / 2, 0], size: [1.2, h, 0.2], color: countColor(c, avg), opacity, tags: ['zestawienie'], info: `${toyLabel(perm)}: ${fmtInt(c)} z ${fmtInt(m)} ścieżek` });
      tally.push({ key: `zl${q}`, pos: [x, -9.05, 0.3], text: toyLabel(perm), style: 'normal', anchor: 'top', opacity });
      tally.push({ key: `zc${q}`, pos: [x, -8.8 + h, 0.3], text: fmtInt(c), style: 'value', anchor: 'bottom', opacity });
    });
    const yAvg = -8.9 + avg * 0.4;
    avgLine.push({ key: 'sr', points: [[-7.5, yAvg, 0.3], [7.5, yAvg, 0.3]], color: 'accent', width: 2, dashed: true, opacity });
    tally.push({ key: 'sr', pos: [7.7, yAvg, 0.3], text: `równo: ${fmtNum(avg, 1)}`, style: 'muted', anchor: 'left', opacity });
  }
  return [
    { kind: 'lines', id: 'drzewo-krawedzie', series: edges },
    { kind: 'blocks', id: 'drzewo', shape: 'box', items: nodes },
    { kind: 'labels', id: 'drzewo-podpisy', items: letters },
    { kind: 'blocks', id: 'zestawienie', shape: 'box', items: bars },
    { kind: 'lines', id: 'zestawienie-srednia', series: avgLine },
    { kind: 'labels', id: 'zestawienie-podpisy', items: tally },
  ];
}

/** Kolor komórki: powyżej 1/n o więcej niż 2 punkty proc. — pomarańczowy, poniżej — bladopomarańczowy, w normie — niebieski. */
export const cellClass = (v: number, n: number): 'nad' | 'pod' | 'norma' => (v > 1 / n + NORM_BAND ? 'nad' : v < 1 / n - NORM_BAND ? 'pod' : 'norma');

function matrixActors(spec: MatrixSpec | null): ActorSpec[] {
  const tiles: BlockItem[] = [], bars: BlockItem[] = [], labels: LabelItem[] = [];
  const ideal: Array<{ key: string; points: Vec3[]; color: Color; width: number; dashed: boolean; opacity: number }> = [];
  if (spec) {
    const { n, grids, top } = spec, op = spec.opacity ?? 1;
    const gridW = 8.8, cw = gridW / n, rh = 1.6, gTop = top - 1.15, inner = rh - 0.3;
    const lefts = grids.length === 1 ? [-3.4] : [-8.2, 1.8];
    const scale = Math.max(2 / n, ...grids.flatMap((g) => g.m));
    grids.forEach((g, gi) => {
      const left = lefts[gi], tag = `m${gi}`;
      labels.push({ key: `${tag}-t`, pos: [left + gridW / 2, top, 0.3], text: g.title, style: 'title', opacity: op });
      for (let p = 0; p < n; p++) labels.push({ key: `${tag}-c${p}`, pos: [left + (p + 0.5) * cw, top - 0.6, 0.3], text: fmtInt(p + 1), style: 'muted', opacity: op });
      for (let e = 0; e < n; e++) {
        const base = gTop - (e + 1) * rh + 0.15;
        if (gi === 0) labels.push({ key: `r${e}`, pos: [left - 0.15, gTop - (e + 0.5) * rh, 0.3], text: nameOf(e), style: 'normal', anchor: 'right', opacity: op });
        for (let p = 0; p < n; p++) {
          const v = g.m[e * n + p], cls = cellClass(v, n), x = left + (p + 0.5) * cw, h = Math.max(0.04, (v / scale) * inner);
          const info = `${nameOf(e)} na miejscu ${p + 1}: ${fmtFixed(v, DIGITS)}${g.exact ? ' (rachunek dokładny)' : ' (symulacja)'}`;
          tiles.push({ key: `${tag}-${e}-${p}`, pos: [x, gTop - (e + 0.5) * rh, -0.2], size: [cw * 0.94, rh * 0.94, 0.05], color: cls === 'norma' ? 'grid' : cls === 'nad' ? 'orange' : 'orangeSoft', opacity: op * (cls === 'norma' ? 0.25 : cls === 'nad' ? 0.25 : 0.6), info });
          bars.push({ key: `${tag}-${e}-${p}`, pos: [x, base + h / 2, 0], size: [cw * 0.55, h, 0.2], color: cls === 'norma' ? 'blue' : cls === 'nad' ? 'orange' : 'orangeSoft', opacity: op, tags: [cls === 'norma' ? 'norma' : 'obciazenie'], info });
        }
        const yi = base + (1 / n / scale) * inner;
        ideal.push({ key: `${tag}-${e}`, points: [[left + 0.05, yi, 0.25], [left + gridW - 0.05, yi, 0.25]], color: 'accent', width: 1.5, dashed: true, opacity: op });
      }
    });
  }
  return [
    { kind: 'blocks', id: 'macierz-tlo', shape: 'box', items: tiles },
    { kind: 'blocks', id: 'macierz', shape: 'box', items: bars },
    { kind: 'lines', id: 'macierz-ideal', series: ideal },
    { kind: 'labels', id: 'macierz-podpisy', items: labels },
  ];
}

/** Górny brzeg macierzy: pod rzędem stref albo (bez rzędu) wyżej. */
export const MATRIX_TOP_UNDER_ROW = 4.9, MATRIX_TOP_ALONE = 6.6, MATRIX_TOP_FLAT = 5.7;

export function sceneOf(parts: { row?: RowSpec | null; tree?: ToyTree | null; treeOpacity?: number; matrix?: MatrixSpec | null; caption: string; camera?: CameraSpec }): SceneSpec {
  return {
    camera: parts.camera ?? CAM,
    actors: [...rowActors(parts.row ?? null), ...treeActors(parts.tree ?? null, parts.treeOpacity ?? 1), ...matrixActors(parts.matrix ?? null)],
    caption: parts.caption,
  };
}
