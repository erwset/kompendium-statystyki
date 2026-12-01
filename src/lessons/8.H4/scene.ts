/**
 * Lekcja 8.H4 — scena: Arena w rzucie 3D na płaską scenę (szablon karty ma stałą kamerę ortograficzną, więc
 * „widok z ukosa” to obrót samej bryły przed rzutem), sześciany wokseli w kolorze odchylenia, telebim, wyróżnienie
 * woksela i jego sąsiadów oraz wykres Morana (odchylenie woksela kontra średnie odchylenie sąsiadów).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { ARENA, DIGITS, SCREEN, VOXEL_M, centerOf, neighbors, quadrants, type Hood, type Moran } from './model';

export interface View3 {
  yaw: number;
  pitch: number;
}

export const VIEW_OBLIQUE: View3 = { yaw: -0.45, pitch: 0.5 };
const CENTER: Vec3 = [0, 1, 2].map((k) => (ARENA.min[k] + ARENA.max[k]) / 2) as Vec3;

function rotate(p: Vec3, v: View3): Vec3 {
  const x = p[0] - CENTER[0];
  const y = p[1] - CENTER[1];
  const z = p[2] - CENTER[2];
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const x1 = x * c + z * s;
  const z1 = -x * s + z * c;
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
}

const CORNERS: Vec3[] = [];
for (const x of [ARENA.min[0], ARENA.max[0]]) for (const y of [ARENA.min[1], ARENA.max[1]]) for (const z of [ARENA.min[2], ARENA.max[2]]) CORNERS.push([x, y, z]);
const EDGES: Array<[number, number]> = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

export type Projector = (p: Vec3) => Vec3;

/** Rzut Areny do ramki: skala dopasowana tak, żeby cała bryła (z zapasem na pół woksela) mieściła się w ramce. */
export function projector(frame: Band, view: View3 = VIEW_OBLIQUE): { proj: Projector; scale: number } {
  const pts = CORNERS.map((p) => rotate(p, view));
  const u0 = Math.min(...pts.map((p) => p[0]));
  const u1 = Math.max(...pts.map((p) => p[0]));
  const v0 = Math.min(...pts.map((p) => p[1]));
  const v1 = Math.max(...pts.map((p) => p[1]));
  const scale = Math.min((frame.x1 - frame.x0) / (u1 - u0), (frame.y1 - frame.y0) / (v1 - v0));
  const fx = (frame.x0 + frame.x1) / 2;
  const fy = (frame.y0 + frame.y1) / 2;
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  return { proj: (p) => { const r = rotate(p, view); return [fx + scale * (r[0] - cu), fy + scale * (r[1] - cv), scale * r[2]]; }, scale };
}

const cubeEdges = (c: Vec3, h: number): Array<[Vec3, Vec3]> => {
  const pts: Vec3[] = [];
  for (const x of [c[0] - h, c[0] + h]) for (const y of [c[1] - h, c[1] + h]) for (const z of [c[2] - h, c[2] + h]) pts.push([x, y, z]);
  return EDGES.map(([a, b]) => [pts[a], pts[b]]);
};

/** Krycie sześcianu: 0,15 przy odchyleniu 0 do 0,9 przy 4 ms i więcej. */
export const cubeOpacity = (dev: number): number => 0.15 + 0.75 * Math.min(1, Math.abs(dev) / 4);
export const devColor = (dev: number): Color => (dev > 0 ? 'orange' : 'blue');
export const CUBE_M = 1.6;

export interface ArenaOpts {
  proj: Projector;
  scale: number;
  /** Wyróżniony woksel (obrys `accent`), jego sąsiedzi (obrys przerywany) i odcinki do nich; krycie 0 = schowane. */
  select?: { voxel: number; hood: Hood; opacity: number };
  /** Krycie kostek (animacje). */
  opacity?: number;
}

/** Aktorzy Areny: obrys bryły, telebim, sześciany wokseli, wyróżnienie. Stałe id aktorów. */
export function arenaActors(values: readonly number[], o: ArenaOpts): ActorSpec[] {
  const { proj, scale } = o;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const box: LineSeries[] = EDGES.map(([a, b], i) => ({ key: `b${i}`, points: [proj(CORNERS[a]), proj(CORNERS[b])], color: 'ink', width: 1.5, opacity: 0.7 }));
  // telebim: prostokąt na wschodniej ścianie (x = max) i kilka poziomych kresek jako wypełnienie
  const x = ARENA.max[0];
  const sy = [SCREEN[1] - 0.8, SCREEN[1] + 0.8];
  const sz = [SCREEN[2] - 1.5, SCREEN[2] + 1.5];
  const screen: LineSeries[] = [0, 1, 2, 3, 4].map((k) => {
    const y = sy[0] + ((sy[1] - sy[0]) * k) / 4;
    return { key: `t${k}`, points: [proj([x, y, sz[0]]), proj([x, y, sz[1]])], color: 'neutral', width: k === 0 || k === 4 ? 2.5 : 1.5, opacity: 0.9, tags: ['telebim'] };
  });
  screen.push(...sz.map((z, k): LineSeries => ({ key: `s${k}`, points: [proj([x, sy[0], z]), proj([x, sy[1], z])], color: 'neutral', width: 2.5, opacity: 0.9, tags: ['telebim'] })));
  const op = o.opacity ?? 1;
  const cubes: BlockItem[] = values.map((v, i) => ({
    key: `v${i}`,
    pos: proj(centerOf(i)),
    size: CUBE_M * scale,
    color: devColor(v - mean),
    opacity: cubeOpacity(v - mean) * op,
    tags: ['woksel', v > mean ? 'wolny' : 'szybki'],
    info: `${fmtFixed(v, DIGITS)} ms (odchylenie ${fmtNum(v - mean, 2)} ms)`,
  }));
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'arena-obrys', series: box },
    { kind: 'lines', id: 'telebim', series: screen },
    { kind: 'blocks', id: 'woksele', shape: 'box', items: cubes },
  ];
  const sel = o.select ?? { voxel: 0, hood: 'sciana' as Hood, opacity: 0 };
  const nb = neighbors(sel.hood).list[sel.voxel];
  const h = (VOXEL_M / 2) * 0.95;
  const own: LineSeries[] = cubeEdges(centerOf(sel.voxel), h).map(([a, b], i) => ({ key: `w${i}`, points: [proj(a), proj(b)], color: 'accent', width: 3, opacity: sel.opacity, tags: ['wybrany'] }));
  // stała liczba serii (6 sąsiadów × 12 krawędzi) — brakujący sąsiedzi schowani
  const others: LineSeries[] = [];
  const spokes: LineSeries[] = [];
  for (let k = 0; k < 6; k++) {
    const j = nb[k];
    const c = j === undefined ? centerOf(sel.voxel) : centerOf(j);
    const visible = j === undefined ? 0 : sel.opacity;
    cubeEdges(c, h * 0.9).forEach(([a, b], i) => others.push({ key: `n${k}-${i}`, points: [proj(a), proj(b)], color: 'accent', width: 1.5, dashed: true, opacity: visible, tags: ['sasiad'] }));
    spokes.push({ key: `o${k}`, points: [proj(centerOf(sel.voxel)), proj(c)], color: 'accent', width: 2.5, opacity: visible, tags: ['sasiad'] });
  }
  actors.push(
    { kind: 'lines', id: 'wybrany', series: own },
    { kind: 'lines', id: 'sasiedzi', series: others },
    { kind: 'lines', id: 'odcinki', series: spokes },
  );
  return actors;
}

/** Punkt telebimu na scenie (do podpisu). */
export const screenAt = (proj: Projector): Vec3 => proj([ARENA.max[0], SCREEN[1] + 0.8, SCREEN[2]]);

// ───────────────────────────── wykres Morana ─────────────────────────────

export const PLOT_X: [number, number] = [-4, 4];
export const PLOT_Y: [number, number] = [-3, 3];

export interface PlotOpts {
  /** Prostokąt samego wykresu (osie na jego brzegach), jednostki sceny. */
  plot: Band;
  /** Lewy brzeg kolumny podpisów (legenda ćwiartek) i jej górna linia. */
  legendX: number;
  legendTop: number;
  legendStep: number;
  opacity: number;
  slopeOpacity: number;
  /** Woksel do podpisania na wykresie (przykład z kroku). */
  example?: { voxel: number; text: string } | null;
}

const clampTo = (v: number, [a, b]: [number, number]): number => Math.min(b, Math.max(a, v));

export function moranPlotActors(m: Moran, o: PlotOpts): ActorSpec[] {
  const { plot } = o;
  const sx = (v: number): number => plot.x0 + ((clampTo(v, PLOT_X) - PLOT_X[0]) / (PLOT_X[1] - PLOT_X[0])) * (plot.x1 - plot.x0);
  const sy = (v: number): number => plot.y0 + ((clampTo(v, PLOT_Y) - PLOT_Y[0]) / (PLOT_Y[1] - PLOT_Y[0])) * (plot.y1 - plot.y0);
  const op = o.opacity;
  const dots: BlockItem[] = m.dev.map((d, i) => ({
    key: `k${i}`,
    pos: [sx(d), sy(m.lag[i]), 0.1],
    size: 0.2,
    color: devColor(d),
    opacity: op,
    tags: ['kropka', d > 0 ? 'wolny' : 'szybki'],
    info: `woksel ${fmtFixed(m.mean + d, DIGITS)} ms: odchylenie ${fmtNum(d, 2)}, sąsiedzi ${fmtNum(m.lag[i], 2)}`,
  }));
  // prosta przez zero o nachyleniu I, przycięta do prostokąta wykresu
  const xEnd = Math.abs(m.I) * PLOT_X[1] > PLOT_Y[1] ? PLOT_Y[1] / Math.abs(m.I) : PLOT_X[1];
  const zero: LineSeries[] = [
    { key: 'zx', points: [[sx(PLOT_X[0]), sy(0), 0.02], [sx(PLOT_X[1]), sy(0), 0.02]], color: 'grid', width: 1.5, opacity: op },
    { key: 'zy', points: [[sx(0), sy(PLOT_Y[0]), 0.02], [sx(0), sy(PLOT_Y[1]), 0.02]], color: 'grid', width: 1.5, opacity: op },
  ];
  const slope: LineSeries[] = [{ key: 'I', points: [[sx(-xEnd), sy(-xEnd * m.I), 0.15], [sx(xEnd), sy(xEnd * m.I), 0.15]], color: 'accent', width: 3, opacity: o.slopeOpacity, tags: ['prosta'] }];
  const q = quadrants(m);
  const names = ['wolny, wolni sąsiedzi', 'szybki, szybcy sąsiedzi', 'wolny, szybcy sąsiedzi', 'szybki, wolni sąsiedzi'];
  const labels: LabelItem[] = names.map((n, k) => ({
    key: `q${k}`,
    pos: [o.legendX, o.legendTop - k * o.legendStep, 0],
    text: `${n}: ${fmtInt(q[k])}`,
    style: 'normal',
    color: k === 0 || k === 2 ? 'orange' : 'blue',
    anchor: 'left',
    opacity: op,
    tags: ['cwiartki'],
  }));
  labels.push({ key: 'I', pos: [o.legendX, o.legendTop - 4.4 * o.legendStep, 0], text: `nachylenie = ${fmtFixed(m.I, 3)}`, style: 'value', color: 'accent', anchor: 'left', opacity: o.slopeOpacity, tags: ['prosta'] });
  const ex = o.example;
  labels.push({
    key: 'ex',
    pos: ex ? [sx(m.dev[ex.voxel]) - 0.15, sy(m.lag[ex.voxel]), 0.2] : [plot.x0, plot.y0, 0],
    text: ex ? ex.text : 'przykład',
    style: 'muted',
    anchor: 'right',
    opacity: ex ? op : 0,
    tags: ['przyklad'],
  });
  const fmtTick = (v: number): string => fmtNum(v);
  return [
    { kind: 'lines', id: 'moran-zero', series: zero },
    { kind: 'axis', id: 'moran-os-x', from: [plot.x0, plot.y0, 0], to: [plot.x1, plot.y0, 0], ticks: axisTicks(PLOT_X, 8, fmtTick), title: 'odchylenie woksela (ms)', opacity: op },
    { kind: 'axis', id: 'moran-os-y', from: [plot.x0, plot.y0, 0], to: [plot.x0, plot.y1, 0], ticks: axisTicks(PLOT_Y, 6, fmtTick), tickDir: [-1, 0, 0], title: 'średnie odchylenie sąsiadów (ms)', opacity: op },
    { kind: 'blocks', id: 'moran-kropki', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'moran-prosta', series: slope },
    { kind: 'labels', id: 'moran-podpisy', items: labels },
  ];
}

