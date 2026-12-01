/**
 * Lekcja 12.7 — obraz. Dwa kadry z tym samym kompletem aktorów (puste listy zamiast braku aktora):
 *   Stacja — bryły stref, pomarańczowe kropki błędów, nad strefami słupki „na m³” (orangeSoft) i „na godzinę” (orange
 *            z przedziałem `ink`), płaszczyzna `accent` = średnio w Stacji;
 *   Arena  — schody, balkon, tablica; niebieskie punkty kontrolne, pomarańczowe błędy, kule o promieniu r (orangeSoft),
 *            nad tylną ścianą płaski wykres L(r) − r (dane `accent`, koperty `blueSoft`), woksele z obwódką `accent`.
 */
import { axisTicks } from '../../engine/scales';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtRuns, gridRuns } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { ZONES, zoneBox, type ZoneId } from '../../world';
import { BALCONY, RADII, STAIRS, X0, X1, Y1, Z0, Z1, centerOf, stairY, type Correction, type World, type ZoneRow } from './model';

// ───────────────────────────── teksty ─────────────────────────────

export const bledow = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
export const wokseli = (n: number): string => fmtCount(n, 'woksel', 'woksele', 'wokseli');
export const volText = (x: number): string => fmtFixed(x, 3);
export const rateText = (x: number): string => fmtFixed(x, 2);
export const hText = (h: number): string => `${fmtFixed(h, 2)} h`;
export const ciText = (lo: number, hi: number): string => `${fmtFixed(lo, 2)}–${fmtFixed(hi, 2)}`;
export const rText = (r: number): string => `${fmtNum(r)} m`;
/** Zakres promieni: „przy promieniach od 0,25 do 1 m”, „przy promieniu 0,5 m”, pusty → „przy żadnym promieniu”. */
export const radiiText = (rs: readonly number[]): string => {
  const runs = fmtRuns(gridRuns([...rs], RADII), { unit: 'm' });
  return rs.length === 0 ? 'przy żadnym promieniu' : rs.length === RADII.length ? `przy każdym promieniu (${runs})` : rs.length === 1 ? `przy promieniu ${runs}` : `przy promieniach ${runs}`;
};
/** „, na schodach” / „, oba na schodach” / „, wszystkie na schodach” — dopisek do liczby wokseli (n ≥ 1). */
export const allOnStairs = (n: number): string => (n === 1 ? ', na schodach' : n === 2 ? ', oba na schodach' : ', wszystkie na schodach');
export const zoneName =(id: ZoneId): string => ZONES.find((z) => z.id === id)!.name;

// ───────────────────────────── kamery ─────────────────────────────

export const CAM_STATION: CameraSpec = { mode: 'persp', position: [3, 25, 25], target: [1, 3, 0], fov: 38, viewWidth: 25, orbit: true };
export const CAM_ARENA: CameraSpec = { mode: 'persp', position: [12, 10, 12], target: [3, 5, -7], fov: 40, viewWidth: 16.5, orbit: true };
/** Płaskie obrazy pułapek i zadań. */
export const CAM_FLAT_STATION: CameraSpec = { mode: 'ortho', position: [0, 30, 0.01], target: [0, 0, 0], viewHeight: 22, viewWidth: 30 };
export const CAM_FLAT_CHART: CameraSpec = { mode: 'ortho', position: [3, 9, 20], target: [3, 9, -10.3], viewHeight: 6, viewWidth: 15 };
export const CAM_FLAT_ARENA: CameraSpec = { mode: 'ortho', position: [3, 30, -6.99], target: [3, 0, -7], viewHeight: 8, viewWidth: 16 };

// ───────────────────────────── opis obrazu ─────────────────────────────

export interface View {
  w: World;
  mode: 'station' | 'arena';
  caption: string;
  camera?: CameraSpec;
  table?: OverlaySpec;
  /** Stacja: słupki na m³ (0…1 — wzrost), na godzinę (0…1), przedziały i płaszczyzna średniej. */
  vol?: number; rate?: number; ci?: boolean; plane?: boolean;
  /** Własne liczby słupków (pokaz pułapki: wartości oczekiwane zamiast losowania). */
  rows?: ZoneRow[]; overall?: number;
  /** Arena: część pokazanych punktów kontrolnych (0…1), promień kul (0 = brak), wykres L(r) − r, woksele; sam wykres bez podpisów Areny. */
  controls?: number; sphere?: number; grow?: number;
  chart?: { r: number; uni: boolean; mot: boolean } | null;
  voxels?: Correction | null;
  chartOnly?: boolean;
}

const controlCache = new WeakMap<World, BlockItem[]>();
function controlItems(w: World): BlockItem[] {
  let items = controlCache.get(w);
  if (!items) {
    items = w.arena.controls.map((p, i) => ({ key: `k${i}`, pos: p, size: 0.08, color: 'blue', opacity: 0.3, tags: ['kontrolne'] }));
    controlCache.set(w, items);
  }
  return items;
}

const BAR_Y = 6.4, BAR_H = 4.5;
const CH = { x0: -3, x1: 9, y0: 6.9, y1: 10.9, z: Z0 - 0.3 };

const boxPath = (lo: Vec3, hi: Vec3): Vec3[] => {
  const v = (a: number, b: number, c: number): Vec3 => [a ? hi[0] : lo[0], b ? hi[1] : lo[1], c ? hi[2] : lo[2]];
  return [v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1), v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0)];
};

function stationActors(v: View, A: Record<string, ActorSpec>): void {
  const rows = v.rows ?? v.w.week.rows, overall = v.overall ?? v.w.week.overall;
  const volMax = Math.max(...rows.map((r) => r.perVolume), 1e-9), rateMax = Math.max(...rows.map((r) => (v.ci ? r.hi : r.rate)), overall, 1e-9);
  const zones: BlockItem[] = [], bars: BlockItem[] = [], ci: LineSeries[] = [], labels: LabelItem[] = [];
  for (const r of rows) {
    const b = zoneBox(r.id), c: Vec3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
    zones.push({ key: r.id, pos: c, size: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]], color: 'neutral', opacity: 0.1, tags: [r.id], info: `${r.name}: ${fmtInt(r.volume)} m³` });
    labels.push({ key: r.id, pos: [c[0], 0, c[2]], text: r.name, style: 'muted', tags: [r.id] });
    const hv = Math.max(0.001, (r.perVolume / volMax) * BAR_H * (v.vol ?? 0)), hr = Math.max(0.001, (r.rate / rateMax) * BAR_H * (v.rate ?? 0));
    if (v.vol) bars.push({ key: `v-${r.id}`, pos: [c[0] - 0.5, BAR_Y + hv / 2, c[2]], size: [0.9, hv, 0.9], color: 'orangeSoft', tags: [r.id, 'objetosc'], info: `${r.name}: ${volText(r.perVolume)} błędu na m³` });
    if (v.rate) bars.push({ key: `r-${r.id}`, pos: [c[0] + 0.5, BAR_Y + hr / 2, c[2]], size: [0.9, hr, 0.9], color: 'orange', tags: [r.id, 'tempo'], info: `${r.name}: ${rateText(r.rate)} błędu na godzinę obecności (${ciText(r.lo, r.hi)})` });
    if (v.ci && v.rate) {
      const y = (x: number): number => BAR_Y + (x / rateMax) * BAR_H;
      ci.push({ key: `ci-${r.id}`, points: [[c[0] + 0.5, y(r.lo), c[2] + 0.55], [c[0] + 0.5, y(r.hi), c[2] + 0.55]], color: 'ink', width: 2.5, tags: [r.id, 'tempo'] });
    }
  }
  A.strefy = { kind: 'blocks', id: 'strefy', shape: 'box', items: zones };
  A.slupki = { kind: 'blocks', id: 'slupki', shape: 'box', items: bars };
  A.przedzialy = { kind: 'lines', id: 'przedzialy', series: ci };
  if (v.plane && v.rate) {
    const y = BAR_Y + (overall / rateMax) * BAR_H * (v.rate ?? 0);
    A.srednia = { kind: 'plane', id: 'srednia', center: [0, y, 0], size: [21, 21], normal: 'y', color: 'accent', opacity: 0.14, outline: true, tags: ['srednia'] };
  }
  if (!v.rows) {
    const items: BlockItem[] = v.w.week.positions.map((e, i) => ({ key: `e${i}`, pos: e.pos, size: 0.2, color: 'orange', tags: ['blad', e.zone] }));
    v.w.arena.points.forEach((p, i) => items.push({ key: `a${i}`, pos: p, size: 0.2, color: 'orange', tags: ['blad', 'arena'] }));
    A.bledy = { kind: 'blocks', id: 'bledy', shape: 'sphere', items };
  }
  A.podpisy = { kind: 'labels', id: 'podpisy', items: labels };
}

function arenaActors(v: View, A: Record<string, ActorSpec>): void {
  const w = v.w, grow = v.grow ?? 1;
  A.podloga = { kind: 'plane', id: 'podloga', center: [(X0 + X1) / 2, 0, (Z0 + Z1) / 2], size: [X1 - X0, Z1 - Z0], normal: 'y', color: 'floor', opacity: 0.6 };
  const steps: BlockItem[] = [];
  const nSteps = 8, dx = (STAIRS.x1 - STAIRS.x0) / nSteps;
  for (let i = 0; i < nSteps; i++) {
    const x = STAIRS.x1 - (i + 0.5) * dx, h = stairY(STAIRS.x1 - (i + 1) * dx);
    steps.push({ key: `s${i}`, pos: [x, h / 2, (STAIRS.z0 + STAIRS.z1) / 2], size: [dx, Math.max(0.01, h), STAIRS.z1 - STAIRS.z0], color: 'neutral', opacity: 0.35, tags: ['schody'], info: `stopień na wysokości ${fmtFixed(h, 1)} m` });
  }
  steps.push({ key: 'balkon', pos: [(BALCONY.x0 + BALCONY.x1) / 2, BALCONY.y - 0.05, (BALCONY.z0 + BALCONY.z1) / 2], size: [BALCONY.x1 - BALCONY.x0, 0.1, BALCONY.z1 - BALCONY.z0], color: 'neutral', opacity: 0.3, tags: ['balkon'], info: 'balkon' });
  A.schody = { kind: 'blocks', id: 'schody', shape: 'box', items: steps };
  A.tablica = { kind: 'plane', id: 'tablica', center: [X1 - 0.02, 2.6, -6.5], size: [2.4, 1.4], normal: 'x', color: 'muted', opacity: 0.7, outline: true };
  const lines: LineSeries[] = [{ key: 'szkielet', points: boxPath([X0, 0, Z0], [X1, Y1, Z1]), color: 'grid', width: 1.5 }];
  const labels: LabelItem[] = v.chartOnly ? [] : [
    { key: 'tablica', pos: [X1, 3.5, -6.5], text: 'tablica wyników', style: 'muted', anchor: v.camera?.mode === 'ortho' ? 'right' : 'bottom' },
    { key: 'schody', pos: [STAIRS.x1 + 0.2, 0.2, STAIRS.z1], text: 'schody', style: 'muted', anchor: 'left' },
  ];
  // punkty kontrolne pojawiają się po kolei (część listy z pamięci) — klatka animacji nie buduje 2000 klocków od nowa
  const all = controlItems(w), shown = Math.round(Math.min(1, Math.max(0, v.controls ?? 0)) * all.length);
  A.kontrolne = { kind: 'blocks', id: 'kontrolne', shape: 'sphere', items: shown === all.length ? all : all.slice(0, shown) };
  A.bledy = { kind: 'blocks', id: 'bledy', shape: 'sphere', items: w.arena.points.map((p, i) => ({ key: `a${i}`, pos: p, size: 0.17, color: 'orange', tags: ['blad'], info: `błąd w (${fmtNum(p[0], 1)}; ${fmtNum(p[1], 1)}; ${fmtNum(p[2], 1)}) m` })) };
  const r = (v.sphere ?? 0) * grow;
  A.kule = { kind: 'blocks', id: 'kule', shape: 'sphere', items: r > 0 ? w.arena.points.map((p, i) => ({ key: `q${i}`, pos: p, size: 2 * r, color: 'orangeSoft', opacity: 0.16, tags: ['kule'] })) : [] };
  // woksele: p < 0,05 bez poprawki (orangeSoft), po poprawce — obwódka accent
  const vox: BlockItem[] = [], outlines: LineSeries[] = [];
  if (v.voxels) {
    const g = w.vox.grid, s = g.cellSize, idx = new Map(w.vox.cells.map((c, i) => [c, i]));
    const kept = new Set(w.vox.hot[v.voxels]);
    for (const c of w.vox.hot.none) {
      const i = idx.get(c)!, ctr = centerOf(g, c);
      vox.push({ key: `w${c}`, pos: ctr, size: s * 0.94, color: 'orangeSoft', opacity: 0.45, tags: ['woksel'], info: `woksel (${fmtNum(ctr[0])}; ${fmtNum(ctr[1])}; ${fmtNum(ctr[2])}) m: ${bledow(w.vox.obs[c])} przy oczekiwanych ${fmtFixed(w.vox.expected[i], 2)}` });
      if (kept.has(c)) outlines.push({ key: `o${c}`, points: boxPath([ctr[0] - s / 2, ctr[1] - s / 2, ctr[2] - s / 2], [ctr[0] + s / 2, ctr[1] + s / 2, ctr[2] + s / 2]), color: 'accent', width: 3, tags: ['goracy'] });
    }
  }
  A.woksele = { kind: 'blocks', id: 'woksele', shape: 'box', items: vox };
  A.obwodki = { kind: 'lines', id: 'obwodki', series: outlines };
  if (v.chart) chartActors(v, A, lines, labels);
  A.arena = { kind: 'lines', id: 'arena', series: lines };
  A.podpisy = { kind: 'labels', id: 'podpisy', items: labels };
}

/** Wykres L(r) − r nad tylną ścianą Areny (płaski, w płaszczyźnie z = const). */
function chartActors(v: View, A: Record<string, ActorSpec>, lines: LineSeries[], _labels: LabelItem[]): void {
  const rp = v.w.ripley, c = v.chart!;
  const curves = [rp.L, ...(c.uni ? [rp.uniLo, rp.uniHi] : []), ...(c.mot ? [rp.motLo, rp.motHi] : [])].map((L) => L.map((l, i) => l - RADII[i]));
  const lo = Math.min(0, ...curves.flat()), hi = Math.max(0.1, ...curves.flat());
  const ticks = axisTicks([lo, hi], 4, (x) => fmtNum(x, 1));
  const tv = ticks.map((t) => lo + t.t * (hi - lo));
  const yMin = Math.min(lo, ...tv), yMax = Math.max(hi, ...tv);
  const X = (r: number): number => CH.x0 + (r / 3) * (CH.x1 - CH.x0), Y = (d: number): number => CH.y0 + ((d - yMin) / (yMax - yMin)) * (CH.y1 - CH.y0);
  const pts = (L: number[]): Vec3[] => L.map((l, i) => [X(RADII[i]), Y(l - RADII[i]), CH.z]);
  A.tlo = { kind: 'plane', id: 'tlo', center: [(CH.x0 + CH.x1) / 2 + 0.3, (CH.y0 + CH.y1) / 2 + 0.2, CH.z - 0.05], size: [CH.x1 - CH.x0 + 1.6, CH.y1 - CH.y0 + 1.2], normal: 'z', color: 'floor', opacity: 0.85 };
  A['os-r'] = { kind: 'axis', id: 'os-r', from: [CH.x0, CH.y0, CH.z], to: [CH.x1, CH.y0, CH.z], ticks: [0, 1, 2, 3].map((r) => ({ t: r / 3, label: fmtInt(r) })), title: 'promień r [m]' };
  A['os-l'] = { kind: 'axis', id: 'os-l', from: [CH.x0, CH.y0, CH.z], to: [CH.x0, CH.y1, CH.z], ticks: tv.map((d, i) => ({ t: (d - yMin) / (yMax - yMin), label: ticks[i].label })), tickDir: [-1, 0, 0], title: 'L(r) − r [m]' };
  lines.push({ key: 'zero', points: [[X(0), Y(0), CH.z], [X(3), Y(0), CH.z]], color: 'grid', width: 1 });
  if (c.uni) lines.push({ key: 'u-lo', points: pts(rp.uniLo), color: 'blueSoft', width: 2, dashed: true, tags: ['rownomierna'] }, { key: 'u-hi', points: pts(rp.uniHi), color: 'blueSoft', width: 2, dashed: true, tags: ['rownomierna'] });
  if (c.mot) lines.push({ key: 'm-lo', points: pts(rp.motLo), color: 'blueSoft', width: 3, tags: ['ruch'] }, { key: 'm-hi', points: pts(rp.motHi), color: 'blueSoft', width: 3, tags: ['ruch'] });
  lines.push({ key: 'dane', points: pts(rp.L), color: 'accent', width: 3.5, tags: ['dane'] });
  if (c.r >= 0) lines.push({ key: 'r', points: [[X(c.r), CH.y0, CH.z + 0.02], [X(c.r), CH.y1, CH.z + 0.02]], color: 'ink', width: 1.5, dashed: true, tags: ['r'] });
}

const ACTOR_ORDER = ['strefy', 'slupki', 'przedzialy', 'srednia', 'podloga', 'schody', 'tablica', 'tlo', 'os-r', 'os-l', 'arena', 'kontrolne', 'bledy', 'kule', 'woksele', 'obwodki', 'podpisy'];

/** Obraz z opisu: zawsze ten sam komplet aktorów (puste, gdy niepotrzebne). */
export function sceneOf(v: View): SceneSpec {
  const A: Record<string, ActorSpec> = {};
  if (v.mode === 'station') stationActors(v, A);
  else arenaActors(v, A);
  const actors = ACTOR_ORDER.map((id): ActorSpec => A[id] ?? (id === 'srednia' || id === 'podloga' || id === 'tablica' || id === 'tlo'
    ? { kind: 'plane', id, center: [0, -50, 0], size: [0.01, 0.01], normal: 'y', color: 'accent', opacity: 0 }
    : id === 'os-r' || id === 'os-l' ? { kind: 'axis', id, from: [0, -50, 0], to: [0.01, -50, 0], ticks: [], opacity: 0 }
      : id === 'arena' || id === 'przedzialy' || id === 'obwodki' ? { kind: 'lines', id, series: [] }
        : id === 'podpisy' ? { kind: 'labels', id, items: [] } : { kind: 'blocks', id, shape: id === 'kule' || id === 'kontrolne' || id === 'bledy' ? 'sphere' : 'box', items: [] }));
  return { camera: v.camera ?? (v.mode === 'station' ? CAM_STATION : CAM_ARENA), actors, overlays: v.table ? [v.table] : undefined, caption: v.caption };
}

// ───────────────────────────── tabele ─────────────────────────────

export type Column = 'bledy' | 'objetosc' | 'naM3' | 'godziny' | 'tempo' | 'przedzial' | 'rr';
const COL_NAME: Record<Column, string> = { bledy: 'błędy', objetosc: 'm³', naM3: 'na m³', godziny: 'obecność', tempo: 'na godz.', przedzial: 'przedział', rr: 'ryzyko wzgl.' };
const cell = (r: ZoneRow, c: Column): string =>
  c === 'bledy' ? fmtInt(r.events) : c === 'objetosc' ? fmtInt(r.volume) : c === 'naM3' ? volText(r.perVolume) : c === 'godziny' ? hText(r.hours)
    : c === 'tempo' ? rateText(r.rateShown) : c === 'przedzial' ? ciText(r.lo, r.hi) : fmtFixed(r.rr, 2);

export function zoneTable(rows: ZoneRow[], cols: Column[], strong: ZoneId[] = [], title?: string): OverlaySpec {
  return { kind: 'table', id: 'strefy', title, columns: ['strefa', ...cols.map((c) => COL_NAME[c])], placement: 'corner',
    rows: rows.map((r) => ({ header: r.name, cells: cols.map((c) => ({ text: cell(r, c), strong: strong.includes(r.id), tag: r.id })) })) };
}
