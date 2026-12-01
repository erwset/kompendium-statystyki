/**
 * Lekcja 8.H6 — scena: cała Stacja z ukosa od południa na płaskiej scenie karty (kamera szablonu jest ortograficzna,
 * więc rzut robimy sami: x w prawo, głębokość z w górę ekranu, wysokość słupka też w górę).
 * Podłogi stref (`floor`), nad każdą para słupków przed / po albo słupek różnicy (w górę / pod podłogę),
 * rząd 24 klocków-sesji nad Stacją, drobna siatka 2 m w Galerii i na Tarasie ze słupkami komórek i obrysem skupisk.
 */
import { fmtFixed, fmtSigned } from '../../engine/format';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { ZONES, zoneBox } from '../../world';
import { CELL_M, FINE_CELLS, GAL, K, N_GROUP, SAMPLES, TAR, ZONE_NAMES } from './model';

export interface Proj {
  cx: number;
  y0: number;
  s: number;
}
/** Rzut dla kroków karty: Stacja w lewej kolumnie (x −11,2…0,9; y −5,1…5,1 jednostki). */
export const PROJ_CARD: Proj = { cx: -5.15, y0: 4.14, s: 0.55 };
const KZ = 0.5;
const KH = 0.9;
/** Skala słupków: udział strefy 1 m = 10%, różnica komórki 1 m = 2 punkty procentowe. */
export const ZONE_M_PER_SHARE = 10;
export const CELL_M_PER_SHARE = 50;

const sx = (p: Proj, x: number): number => p.cx + p.s * x;
const sy = (p: Proj, z: number, h = 0): number => p.y0 - p.s * KZ * z + p.s * KH * h;
const depth = (z: number): number => 0.1 + 0.02 * z;

export type StationMode = 'pairs' | 'diff' | 'cells';
export interface StationOpts {
  mode: StationMode;
  /** Udziały stref (ułamki). */
  before: readonly number[];
  after: readonly number[];
  /** Różnice stref (ułamki) — w trybie 'diff' (np. różnice jednego podziału z tasowania). */
  diff: readonly number[];
  /** Różnice 30 komórek (ułamki) — tryb 'cells'. */
  cellDiff?: readonly number[];
  /** Komórki skupisk: obrys `accent` (mocny — istotne, słaby — pozostałe). */
  clusters?: Array<{ cells: number[]; strong: boolean }>;
  /** Strefy obrysowane `accent` (np. istotne z poprawką maksimum). */
  marked?: readonly boolean[];
  /** Rząd klocków-sesji: etykiety 0 = przed, 1 = po; null — bez rzędu. */
  sessions: Uint8Array | null;
  /** Podpisy przy Galerii i Tarasie (linia wartości i linia p) i podpis zbiorczy pod Stacją. */
  galText?: string;
  tarText?: string;
  galP?: string;
  tarP?: string;
  bottomText?: string;
  /** Mnożnik wysokości słupków (wzrost w animacji). */
  grow?: number;
}

/** Kamera piaskownicy: ten sam rzut co w krokach, kadr dopasowany do obszaru 684 × 631. */
export const SANDBOX_CAM = { mode: 'ortho' as const, position: [PROJ_CARD.cx, PROJ_CARD.y0 - 0.15, 20] as Vec3, target: [PROJ_CARD.cx, PROJ_CARD.y0 - 0.15, 0] as Vec3, viewWidth: 12.8, viewHeight: 11.8 };

export interface BarSpec {
  key: string;
  name: string;
  /** Wartość w % (null — jeszcze nie policzona). */
  value: number | null;
  color: Color;
}
/**
 * Prosty wykres słupkowy (pułapki, zadania): słupki z podpisem wartości nad i nazwą pod, opcjonalna kreska progu.
 * Kadr flatCamera(14, 9.4) wokół (0, 0,6).
 */
export function barChart(bars: readonly BarSpec[], o: { max: number; threshold?: { value: number; text: string }; title: string; digits?: number }): ActorSpec[] {
  const base = -2.6;
  const H = 5.4;
  const h = (v: number): number => (Math.min(v, o.max) / o.max) * H;
  const step = 11 / bars.length;
  const x = (i: number): number => -5.5 + step * (i + 0.5);
  const items: BlockItem[] = bars.map((b, i) => ({ key: b.key, pos: [x(i), base + Math.max(0.001, h(b.value ?? 0)) / 2, 0], size: [Math.min(2.4, step * 0.6), Math.max(0.001, h(b.value ?? 0)), 0.1], color: b.color, opacity: b.value === null ? 0 : 1 }));
  const labels: LabelItem[] = bars.flatMap((b, i) => [
    { key: `w-${b.key}`, pos: [x(i), base + h(b.value ?? 0) + 0.4, 0.2] as Vec3, text: b.value === null ? '—' : `${fmtFixed(b.value, o.digits ?? 1)}%`, style: 'value' as const, anchor: 'center' as const },
    { key: `n-${b.key}`, pos: [x(i), base - 0.55, 0.2] as Vec3, text: b.name, style: 'normal' as const, anchor: 'center' as const },
  ]);
  labels.push({ key: 'tytul', pos: [0, base + H + 1.2, 0.2], text: o.title, style: 'title', anchor: 'center', keepLit: true });
  const actors: ActorSpec[] = [{ kind: 'blocks', id: 'wykres', shape: 'box', items }];
  const thr = o.threshold;
  actors.push({ kind: 'lines', id: 'prog', series: [{ key: 'p', points: [[-5.8, base + h(thr?.value ?? 0), 0.1], [5.8, base + h(thr?.value ?? 0), 0.1]], color: 'ink', width: 2, dashed: true, opacity: thr ? 1 : 0 }] });
  if (thr) labels.push({ key: 'prog', pos: [5.9, base + h(thr.value) + 0.3, 0.2], text: thr.text, style: 'muted', anchor: 'right' });
  actors.push({ kind: 'labels', id: 'wykres-podpisy', items: labels });
  actors.push({ kind: 'lines', id: 'os', series: [{ key: 'o', points: [[-5.8, base, 0], [5.8, base, 0]], color: 'grid', width: 2 }] });
  return actors;
}
export const BAR_CAM = { mode: 'ortho' as const, position: [0, 0.6, 20] as Vec3, target: [0, 0.6, 0] as Vec3, viewWidth: 14, viewHeight: 9.4 };

function rect(p: Proj, x0: number, x1: number, z0: number, z1: number, d: number): Vec3[] {
  return [
    [sx(p, x0), sy(p, z0), d],
    [sx(p, x1), sy(p, z0), d],
    [sx(p, x1), sy(p, z1), d],
    [sx(p, x0), sy(p, z1), d],
    [sx(p, x0), sy(p, z0), d],
  ];
}

const ZONE_BOXES = ZONES.map((z) => zoneBox(z.id));
const cellBox = (i: number): { x0: number; z0: number } => {
  const c = FINE_CELLS[i];
  return { x0: ZONE_BOXES[c.zone].min[0] + CELL_M * c.gx, z0: ZONE_BOXES[c.zone].min[2] + CELL_M * c.gz };
};
export const zoneCenterX = (k: number, p: Proj = PROJ_CARD): number => sx(p, ZONES[k].center[0]);

/** Pozycje rzędu klocków-sesji i podpisów. */
const sessY = (p: Proj): number => p.y0 + 4.2;
const SESS_PITCH = 0.44;
export const sessionX = (i: number, p: Proj = PROJ_CARD): number => p.cx - 5.35 + i * SESS_PITCH + (i >= N_GROUP ? 0.3 : 0);

export function stationActors(o: StationOpts, p: Proj = PROJ_CARD): ActorSpec[] {
  const grow = o.grow ?? 1;
  const actors: ActorSpec[] = [];
  ZONES.forEach((z, k) => {
    const b = ZONE_BOXES[k];
    const w = b.max[0] - b.min[0];
    const dz = b.max[2] - b.min[2];
    actors.push({
      kind: 'plane', id: `podloga-${z.id}`, center: [sx(p, z.center[0]), sy(p, z.center[2]), -0.3], size: [p.s * w, p.s * KZ * dz], normal: 'z', color: 'floor', outline: true, tags: [z.id],
    });
  });
  const items: BlockItem[] = [];
  const bar = (key: string, x: number, z: number, h: number, width: number, color: Color, opacity: number, tags: string[], info: string): void => {
    const hh = Math.max(0.001, Math.abs(h));
    const base = sy(p, z);
    items.push({ key, pos: [x, h >= 0 ? base + hh / 2 : base - hh / 2, depth(z)], size: [width, hh, 0.05], color, opacity, tags, info });
  };
  const zoneOn = o.mode === 'cells' ? 0 : 1;
  for (let k = 0; k < K; k++) {
    const x = zoneCenterX(k, p);
    const z = ZONES[k].center[2];
    const id = ZONES[k].id;
    const pairs = o.mode === 'pairs' ? 1 : 0;
    const hb = o.before[k] * ZONE_M_PER_SHARE * p.s * KH * grow;
    const ha = o.after[k] * ZONE_M_PER_SHARE * p.s * KH * grow;
    bar(`b-${id}`, x - 0.24, z, hb, 0.42, 'blue', pairs, [id, 'przed'], `${ZONE_NAMES[k]} przed: ${fmtFixed(100 * o.before[k], 1)}%`);
    bar(`a-${id}`, x + 0.24, z, ha, 0.42, 'orange', pairs, [id, 'po'], `${ZONE_NAMES[k]} po: ${fmtFixed(100 * o.after[k], 1)}%`);
    const d = o.diff[k];
    const hd = d * ZONE_M_PER_SHARE * p.s * KH * grow;
    bar(`d-${id}`, x, z, hd, 0.6, d >= 0 ? 'orange' : 'blue', o.mode === 'diff' ? zoneOn : 0, [id, 'roznica'], `${ZONE_NAMES[k]}: ${fmtSigned(100 * d, 1)} pp`);
  }
  FINE_CELLS.forEach((c, i) => {
    const { x0, z0 } = cellBox(i);
    const d = o.cellDiff?.[i] ?? 0;
    const h = d * CELL_M_PER_SHARE * p.s * KH * grow;
    bar(`c-${i}`, sx(p, x0 + CELL_M / 2), z0 + CELL_M / 2, h, 0.5, d >= 0 ? 'orange' : 'blue', o.mode === 'cells' ? 1 : 0, [ZONES[c.zone].id, 'komorka'], `komórka ${ZONE_NAMES[c.zone]}: ${fmtSigned(100 * d, 2)} pp`);
  });
  for (let i = 0; i < 2 * N_GROUP; i++) {
    const after = o.sessions ? o.sessions[i] === 1 : i >= N_GROUP;
    items.push({ key: `s-${i}`, pos: [sessionX(i, p), sessY(p), 0.2], size: [0.36, 0.36, 0.05], color: after ? 'orange' : 'blue', opacity: o.sessions ? 1 : 0, tags: ['sesje'], info: `sesja ${i + 1}: ${SAMPLES} próbek` });
  }
  actors.push({ kind: 'blocks', id: 'slupki', shape: 'box', items });

  // obrysy: strefy wyróżnione, siatka komórek, skupiska
  const series: LineSeries[] = ZONES.map((z, k) => {
    const b = ZONE_BOXES[k];
    return { key: `z-${z.id}`, points: rect(p, b.min[0], b.max[0], b.min[2], b.max[2], -0.2), color: 'accent' as Color, width: 3, opacity: o.marked?.[k] ? 1 : 0, tags: [z.id] };
  });
  FINE_CELLS.forEach((_, i) => {
    const { x0, z0 } = cellBox(i);
    const cl = o.clusters?.find((q) => q.cells.includes(i));
    const inCells = o.mode === 'cells';
    series.push({ key: `g-${i}`, points: rect(p, x0, x0 + CELL_M, z0, z0 + CELL_M, -0.25), color: 'grid', width: 1, opacity: inCells ? 1 : 0 });
    series.push({ key: `k-${i}`, points: rect(p, x0 + 0.15, x0 + CELL_M - 0.15, z0 + 0.15, z0 + CELL_M - 0.15, -0.2), color: 'accent', width: 3, opacity: inCells && cl ? (cl.strong ? 1 : 0.35) : 0, tags: ['skupisko'] });
  });
  actors.push({ kind: 'lines', id: 'obrysy', series });

  const front = sy(p, 10);
  const labels: LabelItem[] = ZONES.map((z, k) => {
    const b = ZONE_BOXES[k];
    const atFront = b.max[2] >= 10;
    const y = atFront ? front - 0.3 : z.id === 'tunel' ? sy(p, -3.6) : sy(p, b.max[2]) + 0.25;
    return { key: `n-${z.id}`, pos: [sx(p, z.center[0]), y, 0.3], text: z.name, style: 'muted', anchor: 'center', tags: [z.id] };
  });
  const valY = front + 0.45;
  labels.push(
    { key: 'v-gal', pos: [zoneCenterX(GAL, p), valY, 0.3], text: o.galText ?? '', style: 'value', color: 'ink', anchor: 'center', tags: ['galeria'], opacity: o.galText ? 1 : 0 },
    { key: 'v-tar', pos: [zoneCenterX(TAR, p), valY, 0.3], text: o.tarText ?? '', style: 'value', color: 'ink', anchor: 'center', tags: ['taras'], opacity: o.tarText ? 1 : 0 },
    { key: 'p-gal', pos: [zoneCenterX(GAL, p), front - 1.0, 0.3], text: o.galP ?? '', style: 'value', color: 'accent', anchor: 'center', tags: ['galeria'], opacity: o.galP ? 1 : 0 },
    { key: 'p-tar', pos: [zoneCenterX(TAR, p), front - 1.0, 0.3], text: o.tarP ?? '', style: 'value', color: 'accent', anchor: 'center', tags: ['taras'], opacity: o.tarP ? 1 : 0 },
    { key: 'dol', pos: [p.cx, front - 1.95, 0.3], text: o.bottomText ?? '', style: 'value', color: 'accent', anchor: 'center', tags: ['tv'], opacity: o.bottomText ? 1 : 0 },
    { key: 'skala', pos: [sessionX(2 * N_GROUP - 1, p) + 0.18, sessY(p) + 0.5, 0.3], text: o.mode === 'cells' ? '1 m = 2 pp (komórki)' : o.mode === 'diff' ? '1 m = 10 pp' : '1 m = 10% czasu', style: 'muted', anchor: 'right' },
    { key: 'przed', pos: [sessionX(0, p), sessY(p) + 0.5, 0.3], text: o.sessions ? `sesje (po ${SAMPLES} próbek)` : '', style: 'muted', anchor: 'left', opacity: o.sessions ? 1 : 0, tags: ['sesje'] },
  );
  actors.push({ kind: 'labels', id: 'podpisy', items: labels.filter((l) => l.text !== '') });
  const by = front - 1.5;
  const gx = zoneCenterX(GAL, p);
  const tx = zoneCenterX(TAR, p);
  actors.push({
    kind: 'lines', id: 'klamra',
    series: [{ key: 'k', points: [[gx, by + 0.12, 0.3], [gx, by, 0.3], [tx, by, 0.3], [tx, by + 0.12, 0.3]], color: 'accent', width: 2, opacity: o.bottomText ? 1 : 0, tags: ['tv'] }],
  });
  return actors;
}
export const TASK_BAR_CAM = { ...BAR_CAM, viewWidth: 12.6 };
