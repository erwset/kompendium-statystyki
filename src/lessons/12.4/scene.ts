/**
 * Lekcja 12.4 — obraz: Arena jako szkielet (podłoga, płyta balkonu, schody, dwie tablice), woksele 0,5 m jako kostki.
 * Pomarańczowe = więcej „po”, niebieskie = mniej „po” (krycie rośnie z |różnicą|); szare = za mało danych dla ilorazu;
 * obwódka `accent` = woksel „istotny”, obrys bryły = skupisko. W głębi (nad tylną ścianą) histogram z tasowań (`blueSoft`).
 * Każdy obraz ma ten sam komplet aktorów (puste listy zamiast braku aktora) — przejścia nie migają.
 */
import { binCounts } from '../../engine/scales';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { cellCenter, type Grid } from '../../stats/spatial';
import { ALPHA, BALCONY, MAX_CUBES, NEW_BOARD, OLD_BOARD, SHOW_MIN, STAIRS, X0, X1, Y1, Z0, Z1, regionOf, regionShift, shiftedTraffic, type Analysis } from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** Udział w procentach z dwoma miejscami: „0,13%”. */
export const pct = (share: number): string => `${fmtFixed(share * 100, 2)}%`;
/** Różnica udziałów w punktach procentowych ze znakiem: „+1,32 punktu procentowego” (liczba z przecinkiem → dopełniacz). */
export const pp = (share: number, d = 2): string => `${fmtSigned(share * 100, d)} punktu procentowego`;
/** Bez znaku: „0,20 punktu procentowego”. */
export const ppAbs = (share: number, d = 2): string => `${fmtFixed(Math.abs(share) * 100, d)} punktu procentowego`;
/** Masa skupiska (suma |różnic|) z jednym miejscem. */
export const massText = (mass: number, sign = 0): string => (sign ? pp(sign * mass, 1) : ppAbs(mass, 1));
export const pText = (p: number): string => fmtFixed(p, 3);
export const wokseli = (n: number): string => fmtCount(n, 'woksel', 'woksele', 'wokseli');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const probek = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
export const tasowan = (n: number): string => fmtCount(n, 'tasowanie', 'tasowania', 'tasowań');

// ───────────────────────────── kamery ─────────────────────────────

export type Widok = '3d' | 'gora' | 'podloga' | 'balkon';
export const WIDOK_OPTIONS = [
  { value: '3d', label: '3D (z ukosa)' }, { value: 'gora', label: 'z góry' },
  { value: 'podloga', label: 'przekrój podłogi' }, { value: 'balkon', label: 'przekrój balkonu' },
];
const TARGET: Vec3 = [3, 2.6, -7];
/** Od południowego wschodu, 30° w dół. */
export const CAM_3D: CameraSpec = { mode: 'persp', position: [17.6, 13.6, 7.6], target: TARGET, fov: 34, viewWidth: 21, orbit: true };
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [3, 30, -6.99], target: [3, 0, -7], fov: 34, viewWidth: 17, orbit: true };
/** Płaskie obrazy pułapek i zadań: z góry, ortograficznie. */
export const CAM_FLAT_TOP: CameraSpec = { mode: 'ortho', position: [3, 30, -6.99], target: [3, 0, -7], viewHeight: 9.5, viewWidth: 17 };
/** Płaski widok z boku (od południa): wysokość widać wprost. */
export const CAM_FLAT_SIDE: CameraSpec = { mode: 'ortho', position: [3, 3, 30], target: [3, 3, -7], viewHeight: 8.5, viewWidth: 17 };

export function cameraOf(w: Widok): CameraSpec {
  return w === '3d' ? CAM_3D : CAM_TOP;
}
/** Przekroje: podłoga = woksele poniżej płyty balkonu, balkon = powyżej. */
export function inSection(w: Widok, y: number): boolean {
  return w === 'podloga' ? y < BALCONY.floorY : w === 'balkon' ? y >= BALCONY.floorY : true;
}

// ───────────────────────────── opis obrazu ─────────────────────────────

export interface Cube { cell: number; color: Color; opacity: number; info: string; outline?: boolean; rank: number }
export interface ClusterMark { key: string; cells: number[]; color: Color; name: string; mass: string; sub: string }
export interface HistSpec { values: ArrayLike<number>; observed: number[]; title: string; scale: number; digits: number }
export interface View {
  grid: Grid;
  cubes: Cube[];
  clusters?: ClusterMark[];
  hist?: HistSpec | null;
  ratioLegend?: boolean;
  caption: string;
  table?: OverlaySpec;
  widok: Widok;
  /** Postęp pojawiania się obrysów skupisk i ich podpisów (animacja kroku 6). */
  fade?: number;
  camera?: CameraSpec;
  /** Bez szkieletu i tablic (płaskie obrazy z boku). */
  maxCubes?: number;
}

const cubePath = (c: Vec3, h: Vec3): Vec3[] => {
  const v = (sx: number, sy: number, sz: number): Vec3 => [c[0] + sx * h[0], c[1] + sy * h[1], c[2] + sz * h[2]];
  const [a, b, cc, d, e, f, g, k] = [v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1), v(-1, 1, -1), v(1, 1, -1), v(1, 1, 1), v(-1, 1, 1)];
  return [a, b, cc, d, a, e, f, b, f, g, cc, g, k, d, k, e];
};

function arenaLines(): LineSeries[] {
  const c: Vec3 = [(X0 + X1) / 2, Y1 / 2, (Z0 + Z1) / 2], h: Vec3 = [(X1 - X0) / 2, Y1 / 2, (Z1 - Z0) / 2];
  const sy = BALCONY.floorY;
  return [
    { key: 'szkielet', points: cubePath(c, h), color: 'grid', width: 1.5 },
    { key: 'schody', points: [[STAIRS.xLow, 0, STAIRS.z - 0.4], [STAIRS.xHigh, sy, STAIRS.z - 0.4], [STAIRS.xHigh, sy, STAIRS.z + 0.4], [STAIRS.xLow, 0, STAIRS.z + 0.4], [STAIRS.xLow, 0, STAIRS.z - 0.4]], color: 'neutral', width: 2 },
  ];
}

const BOARD_LABEL_OLD: Vec3 = [X1, 3.6, OLD_BOARD[2]];
const BOARD_LABEL_NEW: Vec3 = [NEW_BOARD[0], Y1 + 0.5, Z0];
const HIST = { x0: X0 + 0.5, x1: X1 - 0.5, y0: Y1 + 1.6, h: 2.6, z: Z0 - 0.2, bins: 26 };
const RATIO_LEGEND = [
  { t: '×1/4', color: 'blue' as Color, o: 1 }, { t: '×1/2', color: 'blue' as Color, o: 0.55 }, { t: '×1', color: 'neutral' as Color, o: 0.15 },
  { t: '×2', color: 'orange' as Color, o: 0.55 }, { t: '×4', color: 'orange' as Color, o: 1 }, { t: '∞', color: 'orange' as Color, o: 1 },
];

/** Obraz z opisu: zawsze ten sam komplet aktorów. */
export function sceneOf(v: View): SceneSpec {
  const g = v.grid, s = g.cellSize, fade = v.fade ?? 1, top = v.widok !== '3d';
  const shown = v.cubes
    .filter((q) => inSection(v.widok, cellCenter(g, q.cell)[1]))
    .sort((a, b) => b.rank - a.rank || a.cell - b.cell)
    .slice(0, v.maxCubes ?? MAX_CUBES);
  const blocks: BlockItem[] = shown.map((q) => {
    const p = cellCenter(g, q.cell) as Vec3;
    return { key: `v${q.cell}`, pos: p, size: s * 0.92, color: q.color, opacity: q.opacity, info: q.info, tags: [q.color === 'blue' ? 'mniej' : q.color === 'orange' ? 'wiecej' : 'tlo'] };
  });
  const outlines: LineSeries[] = shown.filter((q) => q.outline).map((q) => ({
    key: `o${q.cell}`, points: cubePath(cellCenter(g, q.cell) as Vec3, [s / 2, s / 2, s / 2]), color: 'accent', width: 2, tags: ['istotne'],
  }));
  const clusterLines: LineSeries[] = [];
  // podpisy tablic — tylko gdy nie ma podpisów skupisk (te same miejsca, podpis skupiska nazywa strefę)
  const labels: LabelItem[] = v.clusters?.length ? [] : [
    { key: 'stara', pos: BOARD_LABEL_OLD, text: 'stara tablica (do buildu 1.6)', style: 'muted', anchor: top || v.camera?.mode === 'ortho' ? 'right' : 'bottom' },
    { key: 'nowa', pos: BOARD_LABEL_NEW, text: 'nowa tablica (build 1.7)', style: 'muted', anchor: 'bottom' },
  ];
  for (const cl of v.clusters ?? []) {
    const cs = cl.cells.filter((c) => inSection(v.widok, cellCenter(g, c)[1])).map((c) => cellCenter(g, c));
    if (!cs.length) continue;
    const lo = [0, 1, 2].map((d) => Math.min(...cs.map((p) => p[d])) - s / 2), hi = [0, 1, 2].map((d) => Math.max(...cs.map((p) => p[d])) + s / 2);
    const c: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    clusterLines.push({ key: cl.key, points: cubePath(c, [(hi[0] - lo[0]) / 2 + 0.05, (hi[1] - lo[1]) / 2 + 0.05, (hi[2] - lo[2]) / 2 + 0.05]), color: 'accent', width: 3, opacity: fade, tags: ['skupisko'] });
    // z góry: podpis obok bryły, w stronę środka Areny (wschodnia połowa — na lewo, zachodnia — na prawo)
    const east = c[0] > (X0 + X1) / 2, side = east ? 'right' : 'left';
    const at: Vec3 = top ? [east ? lo[0] - 0.1 : hi[0] + 0.1, hi[1], c[2] - 0.3] : [c[0], hi[1] + 0.4, c[2]];
    // w 3D dwa wiersze („strefa: masa”, „wokseli, p”); z góry trzy krótsze, bo podpis leży obok bryły
    const rows = top ? [cl.name, cl.mass, cl.sub] : [`${cl.name}: ${cl.mass}`, cl.sub];
    rows.forEach((text, i) => labels.push({
      key: `${cl.key}-${i}`, pos: top ? [at[0], at[1], at[2] - 0.3 + i * 0.6] : [at[0], at[1] + (rows.length - 1 - i) * 0.95, at[2]],
      text, style: i === 0 ? 'value' : 'normal', color: cl.color, anchor: top ? side : 'bottom', opacity: fade, tags: ['skupisko'],
    }));
  }
  // histogram z tasowań (tylko w widoku 3D — z góry płaska ściana jest niewidoczna)
  const histBlocks: BlockItem[] = [], histLines: LineSeries[] = [];
  if (v.hist && !top) {
    const hs = v.hist, vmax = Math.max(...hs.observed, ...Array.from(hs.values)) * 1.08 || 1;
    const counts = binCounts(Array.from(hs.values), { min: 0, max: vmax, bins: HIST.bins });
    const cmax = Math.max(...counts, 1), bw = (HIST.x1 - HIST.x0) / HIST.bins;
    counts.forEach((n, i) => {
      const h = Math.max(0.001, (n / cmax) * HIST.h);
      histBlocks.push({ key: `h${i}`, pos: [HIST.x0 + (i + 0.5) * bw, HIST.y0 + h / 2, HIST.z], size: [bw * 0.9, h, 0.05], color: 'blueSoft', tags: ['tasowania'], info: `${fmtInt(n)} z ${tasowan(hs.values.length)}` });
    });
    const xOf = (m: number): number => HIST.x0 + (m / vmax) * (HIST.x1 - HIST.x0);
    histLines.push({ key: 'h-os', points: [[HIST.x0, HIST.y0, HIST.z], [HIST.x1, HIST.y0, HIST.z]], color: 'ink', width: 1.5 });
    hs.observed.forEach((m, i) => histLines.push({ key: `h-wynik${i}`, points: [[xOf(m), HIST.y0, HIST.z + 0.05], [xOf(m), HIST.y0 + HIST.h, HIST.z + 0.05]], color: 'accent', width: 3, tags: ['wynik'] }));
    labels.push(
      { key: 'h-tytul', pos: [HIST.x0 + 4, HIST.y0 + HIST.h + 0.25, HIST.z], text: hs.title, style: 'title', anchor: 'bottom', keepLit: true },
      { key: 'h-max', pos: [HIST.x1, HIST.y0 - 0.15, HIST.z], text: fmtFixed(vmax * hs.scale, hs.digits), style: 'muted', anchor: 'top' },
    );
  }
  const legendBlocks: BlockItem[] = [];
  if (v.ratioLegend) {
    RATIO_LEGEND.forEach((r, i) => {
      const p: Vec3 = [X0 + 1 + i * 1.6, 0.25, Z1 + 1.2];
      legendBlocks.push({ key: `l${i}`, pos: p, size: 0.45, color: r.color, opacity: r.o, tags: ['legenda'] });
      labels.push({ key: `l${i}`, pos: [p[0], p[1] - 0.35, p[2] + 0.4], text: r.t, style: 'muted', anchor: 'top' });
    });
  }
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [(X0 + X1) / 2, 0, (Z0 + Z1) / 2], size: [X1 - X0, Z1 - Z0], normal: 'y', color: 'floor', opacity: 0.6 },
    { kind: 'blocks', id: 'balkon', shape: 'box', items: [{ key: 'plyta', pos: [(BALCONY.x[0] + BALCONY.x[1]) / 2 - 0.2, BALCONY.floorY - 0.05, (BALCONY.z[0] + BALCONY.z[1]) / 2 - 0.1], size: [BALCONY.x[1] - BALCONY.x[0] + 0.8, 0.1, 2], color: 'neutral', opacity: 0.25, info: 'płyta balkonu' }] },
    { kind: 'plane', id: 'tablica-stara', center: [X1 - 0.02, 2.4, OLD_BOARD[2]], size: [2, 1.2], normal: 'x', color: 'muted', opacity: 0.7, outline: true },
    { kind: 'plane', id: 'tablica-nowa', center: [NEW_BOARD[0], 5.4, Z0 + 0.02], size: [2, 1], normal: 'z', color: 'muted', opacity: 0.7, outline: true },
    { kind: 'lines', id: 'arena', series: arenaLines() },
    { kind: 'blocks', id: 'woksele', shape: 'box', items: blocks },
    { kind: 'lines', id: 'obwodki', series: outlines },
    { kind: 'lines', id: 'skupiska', series: clusterLines },
    { kind: 'blocks', id: 'histogram', shape: 'box', items: histBlocks },
    { kind: 'lines', id: 'histogram-linie', series: histLines },
    { kind: 'blocks', id: 'legenda', shape: 'box', items: legendBlocks },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: v.camera ?? cameraOf(v.widok), actors, overlays: v.table ? [v.table] : undefined, caption: v.caption };
}

// ───────────────────────────── kolory map ─────────────────────────────

/** Kostka mapy różnic: kolor ze znaku, krycie od 0,15 (próg pokazu) do 1 (1 punkt procentowy i więcej). */
export function diffCube(cell: number, d: number, info: string, outline = false): Cube {
  return { cell, color: d > 0 ? 'orange' : 'blue', opacity: Math.min(1, 0.15 + 0.85 * Math.min(1, Math.abs(d) / 0.01)), info, outline, rank: Math.abs(d) + (outline ? 1 : 0) };
}
/** Kostka ilorazu: skala logarytmiczna (×4 i ∞ — pełny kolor), szara poniżej progu obecności. */
export function ratioCube(cell: number, ratio: number, present: boolean, info: string): Cube {
  const l = Number.isFinite(ratio) ? Math.log2(Math.max(ratio, 1 / 64)) : 6;
  if (!present) return { cell, color: 'muted', opacity: 0.45, info, rank: Math.abs(l) };
  return { cell, color: l > 0 ? 'orange' : 'blue', opacity: Math.min(1, 0.15 + 0.425 * Math.abs(l)), info, rank: Math.abs(l) + 10 };
}
export const absCube = (cell: number, share: number, info: string): Cube => ({ cell, color: 'blue', opacity: Math.min(1, 0.08 + share / 0.004), info, rank: share });

// ───────────────────────────── obrazy map ─────────────────────────────

/** Strefy: z przyimkiem („przy starej tablicy”) i w mianowniku (podpis skupiska). */
export const REGION_AT = ['na podłodze', 'na balkonie', 'na schodach', 'przy starej tablicy', 'przy nowej tablicy'] as const;
export const REGION_NAME = ['podłoga', 'balkon', 'schody', 'stara tablica', 'nowa tablica (balkon)'] as const;
/** Strefa większości komórek (remis → niższy numer strefy). */
export function regionOfCells(grid: Grid, cells: readonly number[]): number {
  const n = [0, 0, 0, 0, 0];
  for (const c of cells) n[regionOf(grid, c)]++;
  return n.indexOf(Math.max(...n));
}
/** Udział w procentach zaokrąglony tak, jak go pokazujemy (dwa miejsca). */
export const shownPct = (share: number): number => Number(fmtFixed(share * 100, 2).replace(',', '.').replace('−', '-'));
/** Różnica w punktach procentowych liczona z POKAZANYCH udziałów (wzór i podpisy się zgadzają). */
export const shownDiff = (a: Analysis, c: number): number => Math.round((shownPct(a.after[c]) - shownPct(a.before[c])) * 100) / 100;
export const ppShown = (x: number): string => `${fmtSigned(x, 2)} punktu procentowego`;

export function cellInfo(a: Analysis, c: number): string {
  const [x, y, z] = cellCenter(a.grid, c);
  return `woksel (${fmtNum(x)}; ${fmtNum(y)}; ${fmtNum(z)}) m, ${REGION_AT[regionOf(a.grid, c)]}: przed ${pct(a.before[c])}, po ${pct(a.after[c])}, różnica ${ppShown(shownDiff(a, c))}`;
}

const DIFF_CAPTION = 'Pomarańczowe = więcej czasu „po”, niebieskie = mniej „po”; im mocniejszy kolor, tym większa różnica.';

export function absView(a: Analysis, okres: 'przed' | 'po', widok: Widok): View {
  const m = okres === 'przed' ? a.before : a.after;
  return {
    grid: a.grid, widok, maxCubes: 1000,
    cubes: Array.from(a.active).filter((c) => m[c] > 0).map((c) => absCube(c, m[c], cellInfo(a, c))),
    caption: `Mapa udziałów ${okres === 'przed' ? 'przed buildem 1.7' : 'po buildzie 1.7'}: im mocniejszy niebieski, tym więcej czasu w wokselu.`,
  };
}

export function diffView(a: Analysis, widok: Widok, table?: OverlaySpec): View {
  return {
    grid: a.grid, widok, table,
    cubes: Array.from(a.active).filter((c) => Math.abs(a.diff[c]) >= SHOW_MIN).map((c) => diffCube(c, a.diff[c], cellInfo(a, c))),
    caption: `${DIFF_CAPTION} Pokazane woksele z |różnicą| od ${ppAbs(SHOW_MIN, 1)}.`,
  };
}

export function ratioView(a: Analysis, presence: number, widok: Widok): View {
  const cubes: Cube[] = [];
  for (const c of a.active) {
    const b = a.countB[c], f = a.countA[c], r = b > 0 ? f / b : Infinity;
    if (!(r >= 2 || r <= 0.5)) continue;
    const present = a.before[c] >= presence && a.after[c] >= presence;
    cubes.push(ratioCube(c, r, present, `${cellInfo(a, c)}, iloraz ${Number.isFinite(r) ? fmtFixed(r, 1) : '∞'} (${probek(f)} po, ${probek(b)} przed)`));
  }
  return { grid: a.grid, widok, cubes, ratioLegend: true, caption: `Iloraz po / przed w skali logarytmicznej (pomarańczowe = wzrost, niebieskie = spadek). Szare: udział przed albo po poniżej progu obecności ${pct(presence)}.` };
}

export function pView(a: Analysis, which: 'unc' | 'max', widok: Widok, label: string): View {
  const p = which === 'unc' ? a.pUnc : a.pMax;
  const cubes = Array.from(a.active).filter((c) => p[c] < ALPHA).map((c) => diffCube(c, a.diff[c], `${cellInfo(a, c)}, p = ${pText(p[c])}`, true));
  let mx = 0;
  for (const c of a.active) mx = Math.max(mx, Math.abs(a.diff[c]));
  return {
    grid: a.grid, widok, cubes,
    hist: which === 'max' ? { values: a.permMax, observed: [mx], title: 'tasowania: największa |różnica| na mapie', scale: 100, digits: 2 } : null,
    caption: `${label}: woksele z p < 0,05 (obwódka). ${DIFF_CAPTION}`,
  };
}

export function clusterView(a: Analysis, thr: number, widok: Widok, label: string, fade = 1): View {
  const { clusters, permLargest } = a.clustersAt(thr);
  const cubes: Cube[] = [], marks: ClusterMark[] = [];
  for (const cl of clusters) {
    const sig = cl.p < ALPHA;
    for (const c of cl.cells) {
      const info = `${cellInfo(a, c)}, skupisko: ${massText(cl.mass, cl.sign)}, p = ${pText(cl.p)}`;
      cubes.push(sig ? diffCube(c, a.diff[c], info) : { cell: c, color: 'muted', opacity: 0.35, info, rank: 0 });
    }
    if (sig) marks.push({ key: `s${cl.cells[0]}`, cells: cl.cells, color: cl.sign > 0 ? 'orange' : 'blue', name: REGION_NAME[regionOfCells(a.grid, cl.cells)], mass: massText(cl.mass, cl.sign), sub: `${wokseli(cl.cells.length)}, p = ${pText(cl.p)}` });
  }
  return {
    grid: a.grid, widok, cubes, clusters: marks, fade,
    hist: { values: permLargest, observed: clusters.filter((c) => c.p < ALPHA).map((c) => c.mass), title: 'tasowania: największa masa skupiska', scale: 100, digits: 1 },
    caption: `${label}: skupiska przy progu ${ppAbs(thr)} (obrys = p < 0,05, szare = skupiska nieistotne). ${DIFF_CAPTION}`,
  };
}

/** Przesunięty ruch w procentach liczony z pokazanej sumy |różnic| (dwa miejsca), pokazywany z jednym miejscem. */
export const tvShown = (sumAbsShare: number): { sum: number; tv: number } => {
  const sum = Math.round(sumAbsShare * 10000) / 100;
  return { sum, tv: sum / 2 };
};
export const tvText = (x: number): string => `${fmtFixed(x, 1)}%`;
export const voxelTv = (a: Analysis): { sum: number; tv: number } => tvShown(shiftedTraffic(a.diff) * 2);
export const zoneTv = (a: Analysis): { sum: number; tv: number } => tvShown(regionShift(a).tv * 2);
