/**
 * Lekcja 8.H3 — scena: bryła Warsztatu w rzucie 3D na płaską scenę (szablon karty ma stałą kamerę ortograficzną,
 * więc widok „z ukosa” to obrót bryły przed rzutem), przycięcia jako kulki, kula wokół jednego z nich,
 * oraz wykres L(r) − r z kopertą (kroki, piaskownica, pułapki).
 */
import { fmtNum } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import { bandFromPx, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LineSeries, Vec3 } from '../../engine/types';
import type { Box3 } from '../../world';
import { R_MAX, RADII, TABLE_SIZE, TABLE_XZ, TABLE_Y, WARSZTAT } from './model';

// ───────────────────────────── rzut 3D → płaska scena ─────────────────────────────

export interface View3 {
  yaw: number;
  pitch: number;
}
/** Widok z ukosa (trzeci wymiar widać: kulki wiszą nad podłogą, kula łapie sąsiadów nad i pod). */
export const VIEW: View3 = { yaw: -0.6, pitch: 0.55 };

const centerOf = (b: Box3): Vec3 => [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) as Vec3;

function rotate(p: Vec3, v: View3, c: Vec3): Vec3 {
  const x = p[0] - c[0];
  const y = p[1] - c[1];
  const z = p[2] - c[2];
  const x1 = x * Math.cos(v.yaw) + z * Math.sin(v.yaw);
  const z1 = -x * Math.sin(v.yaw) + z * Math.cos(v.yaw);
  return [x1, y * Math.cos(v.pitch) - z1 * Math.sin(v.pitch), y * Math.sin(v.pitch) + z1 * Math.cos(v.pitch)];
}

function corners(b: Box3): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push([x, y, z]);
  return out;
}

function extent(b: Box3, v: View3): { u0: number; u1: number; v0: number; v1: number } {
  const c = centerOf(b);
  const pts = corners(b).map((p) => rotate(p, v, c));
  return { u0: Math.min(...pts.map((p) => p[0])), u1: Math.max(...pts.map((p) => p[0])), v0: Math.min(...pts.map((p) => p[1])), v1: Math.max(...pts.map((p) => p[1])) };
}

/** Skala (jednostki sceny na metr), przy której bryła mieści się w ramce. */
export function fitScale(frame: Band, box: Box3, v: View3 = VIEW): number {
  const e = extent(box, v);
  return Math.min((frame.x1 - frame.x0) / (e.u1 - e.u0), (frame.y1 - frame.y0) / (e.v1 - e.v0));
}

export type Projector = (p: Vec3) => Vec3;

export function projector(frame: Band, box: Box3, scale: number, v: View3 = VIEW): Projector {
  const e = extent(box, v);
  const c = centerOf(box);
  const cu = (e.u0 + e.u1) / 2;
  const cv = (e.v0 + e.v1) / 2;
  const fx = (frame.x0 + frame.x1) / 2;
  const fy = (frame.y0 + frame.y1) / 2;
  return (p) => {
    const r = rotate(p, v, c);
    return [fx + scale * (r[0] - cu), fy + scale * (r[1] - cv), scale * r[2] * 0.05];
  };
}

const EDGES: Array<[number, number]> = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/** Wypukła otoczka punktów płaskich (łańcuch Andrewa) — do sprawdzenia, czy punkt obrysu kuli leży poza rzutem bryły. */
function hull(pts: Array<[number, number]>): Array<[number, number]> {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const build = (list: Array<[number, number]>): Array<[number, number]> => {
    const h: Array<[number, number]> = [];
    for (const p of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...build(s), ...build([...s].reverse())];
}
const insideHull = (h: Array<[number, number]>, p: [number, number]): boolean => h.every((a, i) => {
  const b = h[(i + 1) % h.length];
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9;
});

const ARCS = 48;

export interface ZoneOpts {
  id: string;
  box: Box3;
  proj: Projector;
  scale: number;
  points: readonly Vec3[];
  tables?: boolean;
  /** Pomarańczowe kulki (np. sąsiedzi w kuli). */
  highlight?: ReadonlySet<number>;
  /** Kula wokół zdarzenia `index` o promieniu r (r ≤ 0 — brak). */
  sphere?: { index: number; r: number };
  /** Mnożnik krycia całości 0…1 (płynne gaśnięcie w animacji). */
  fade?: number;
  ballSize?: number;
  info?: (i: number) => string;
}

/** Aktorzy strefy: obrys bryły, siatka podłogi, stoły, słupki do podłogi, kula z obrysem i kulki zdarzeń. */
export function zoneActors(o: ZoneOpts): ActorSpec[] {
  const { box, proj } = o;
  const fade = o.fade ?? 1;
  const c = corners(box);
  const outline: LineSeries[] = EDGES.map(([a, b], i) => ({ key: `b${i}`, points: [proj(c[a]), proj(c[b])], color: 'ink', width: 1.5, opacity: 0.75 * fade }));
  const floor: LineSeries[] = [];
  const y = box.min[1];
  for (let x = Math.ceil(box.min[0] + 1e-9); x < box.max[0] - 1e-9; x++) floor.push({ key: `fx${x}`, points: [proj([x, y, box.min[2]]), proj([x, y, box.max[2]])], color: 'floor', width: 1, opacity: 0.9 * fade });
  for (let z = Math.ceil(box.min[2] + 1e-9); z < box.max[2] - 1e-9; z++) floor.push({ key: `fz${z}`, points: [proj([box.min[0], y, z]), proj([box.max[0], y, z])], color: 'floor', width: 1, opacity: 0.9 * fade });
  const tables: LineSeries[] = TABLE_XZ.map(([tx, tz], i) => {
    const hx = TABLE_SIZE[0] / 2;
    const hz = TABLE_SIZE[1] / 2;
    const ring: Vec3[] = [[tx - hx, TABLE_Y, tz - hz], [tx + hx, TABLE_Y, tz - hz], [tx + hx, TABLE_Y, tz + hz], [tx - hx, TABLE_Y, tz + hz], [tx - hx, TABLE_Y, tz - hz]];
    return { key: `t${i}`, points: ring.map(proj), color: 'neutral', width: 3, opacity: (o.tables === false ? 0 : 0.8) * fade };
  });
  const drops: LineSeries[] = o.points.map((p, i) => ({ key: `d${i}`, points: [proj(p), proj([p[0], y, p[2]])], color: 'floor', width: 1, opacity: 0.5 * fade }));
  const sp = o.sphere && o.sphere.r > 0 ? o.sphere : null;
  const centre = sp ? o.points[sp.index] : o.points[0];
  const radius = sp ? sp.r : 0.001;
  const cp = proj(centre);
  const ring = hull(c.map((p) => [proj(p)[0], proj(p)[1]] as [number, number]));
  const arcs: LineSeries[] = Array.from({ length: ARCS }, (_, i) => {
    const a0 = (2 * Math.PI * i) / ARCS;
    const a1 = (2 * Math.PI * (i + 1)) / ARCS;
    const pt = (a: number): Vec3 => [cp[0] + radius * o.scale * Math.cos(a), cp[1] + radius * o.scale * Math.sin(a), 0.2];
    const mid = pt((a0 + a1) / 2);
    const out = !insideHull(ring, [mid[0], mid[1]]);
    return { key: `a${i}`, points: [pt(a0), pt(a1)], color: (out ? 'muted' : 'blue') as Color, width: out ? 2.5 : 2, dashed: out, opacity: sp ? 0.9 * fade : 0 };
  });
  const sphere: BlockItem = { key: 'kula', pos: [cp[0], cp[1], -0.2], size: Math.max(2 * radius * o.scale, 0.001), color: 'blueSoft', opacity: sp ? 0.15 * fade : 0 };
  const ball = (o.ballSize ?? 0.12) * o.scale;
  const balls: BlockItem[] = o.points.map((p, i) => {
    const mark = sp !== null && sp.index === i;
    const item: BlockItem = { key: `k${i}`, pos: proj(p), size: mark ? ball * 1.6 : ball, color: o.highlight?.has(i) ? 'orange' : 'blue', opacity: fade, tags: ['przyciecie'] };
    if (o.info) item.info = o.info(i);
    return item;
  });
  return [
    { kind: 'lines', id: `${o.id}-podloga`, series: floor },
    { kind: 'lines', id: `${o.id}-obrys`, series: outline },
    { kind: 'lines', id: `${o.id}-stoly`, series: tables },
    { kind: 'lines', id: `${o.id}-slupki`, series: drops },
    { kind: 'blocks', id: `${o.id}-kula`, shape: 'sphere', items: [sphere] },
    { kind: 'lines', id: `${o.id}-obrys-kuli`, series: arcs },
    { kind: 'blocks', id: `${o.id}-kulki`, shape: 'sphere', items: balls },
  ];
}

// ───────────────────────────── wykres L(r) − r z kopertą ─────────────────────────────

export interface ChartOpts {
  id: string;
  /** Pole wykresu: x0…x1 to promienie 0…R_MAX, y0…y1 to wartości domain[0]…domain[1]. */
  plot: Band;
  domain: [number, number];
  /** L − r danych (NaN — brak punktu). */
  curve?: readonly number[];
  /** Ile punktów krzywej widać (0…liczba promieni; ułamek — kolejny punkt jeszcze blady). */
  reveal?: number;
  band?: { lower: readonly number[]; upper: readonly number[]; opacity?: number } | null;
  /** Cienkie krzywe z rozsiań i ile pierwszych widać. */
  sims?: { curves: readonly number[][]; shown: number; hot?: readonly boolean[] } | null;
  /** Punkty nad kopertą (pomarańczowe). */
  above?: readonly boolean[];
  /** Pionowy znacznik przy promieniu (przekrój). */
  marker?: number | null;
  yTitle?: string;
  xTitle?: string;
  dot?: number;
  fade?: number;
}

export interface Chart {
  actors: ActorSpec[];
  x: (r: number) => number;
  y: (v: number) => number;
}

export function chartActors(o: ChartOpts): Chart {
  const { plot, domain } = o;
  const fade = o.fade ?? 1;
  const x = (r: number): number => plot.x0 + (r / R_MAX) * (plot.x1 - plot.x0);
  const y = (v: number): number => plot.y0 + ((Math.min(Math.max(v, domain[0]), domain[1]) - domain[0]) / (domain[1] - domain[0])) * (plot.y1 - plot.y0);
  const step = x(RADII[0]) - x(0);
  const curve = o.curve ?? RADII.map(() => NaN);
  const reveal = o.reveal ?? 0;
  const vis = (k: number): number => Math.min(1, Math.max(0, reveal - k)) * fade;
  const ok = (k: number): boolean => Number.isFinite(curve[k]);
  const yTicks = niceTicks(domain[0], domain[1], 5);
  const actors: ActorSpec[] = [
    {
      kind: 'axis',
      id: `${o.id}-os-y`,
      from: [plot.x0, plot.y0, 0],
      to: [plot.x0, plot.y1, 0],
      ticks: yTicks.map((v) => ({ t: (v - domain[0]) / (domain[1] - domain[0]), label: fmtNum(v, 2) })),
      tickDir: [-1, 0, 0],
      title: o.yTitle ?? 'L(r) − r [m]',
      opacity: fade,
    },
    {
      kind: 'axis',
      id: `${o.id}-os-x`,
      from: [plot.x0, plot.y0, 0],
      to: [plot.x1, plot.y0, 0],
      ticks: [0, 0.5, 1, 1.5, 2, 2.5, 3].map((r) => ({ t: r / R_MAX, label: fmtNum(r, 1) })),
      title: o.xTitle ?? 'promień r [m]',
      opacity: fade,
    },
    { kind: 'lines', id: `${o.id}-zero`, series: [{ key: 'zero', points: [[plot.x0, y(0), 0.01], [plot.x1, y(0), 0.01]], color: 'ink', width: 1.5, dashed: true, opacity: 0.8 * fade }] },
  ];
  const band = o.band;
  actors.push({
    kind: 'blocks',
    id: `${o.id}-koperta`,
    shape: 'box',
    items: RADII.map((r, k): BlockItem => {
      const lo = band ? band.lower[k] : 0;
      const hi = band ? band.upper[k] : 0;
      const good = band !== null && band !== undefined && Number.isFinite(lo) && Number.isFinite(hi);
      const h = good ? Math.max(y(hi) - y(lo), 0.001) : 0.001;
      return { key: `p${k}`, pos: [x(r), good ? (y(hi) + y(lo)) / 2 : y(0), -0.01], size: [step * 0.98, h, 0.01], color: 'blueSoft', opacity: good ? (band!.opacity ?? 0.7) * fade : 0, tags: ['koperta'] };
    }),
  });
  const sims = o.sims;
  actors.push({
    kind: 'lines',
    id: `${o.id}-sym`,
    series: Array.from({ length: sims ? sims.curves.length : 0 }, (_, i): LineSeries => ({
      key: `c${i}`,
      points: RADII.map((r, k): Vec3 => [x(r), y(sims!.curves[i][k]), 0.005]),
      color: sims?.hot?.[i] ? 'orange' : 'muted',
      width: sims?.hot?.[i] ? 1.5 : 1,
      opacity: sims && i < sims.shown ? (sims.hot?.[i] ? 0.85 : 0.45) * fade : 0,
      tags: ['koperta'],
    })),
  });
  actors.push({
    kind: 'lines',
    id: `${o.id}-krzywa`,
    series: RADII.slice(0, -1).map((r, k): LineSeries => ({
      key: `s${k}`,
      points: [[x(r), ok(k) ? y(curve[k]) : y(0), 0.02], [x(RADII[k + 1]), ok(k + 1) ? y(curve[k + 1]) : y(0), 0.02]],
      color: 'blue',
      width: 3,
      opacity: ok(k) && ok(k + 1) ? vis(k + 1) : 0,
      tags: ['krzywa'],
    })),
  });
  actors.push({
    kind: 'blocks',
    id: `${o.id}-punkty`,
    shape: 'sphere',
    items: RADII.map((r, k): BlockItem => ({
      key: `q${k}`,
      pos: [x(r), ok(k) ? y(curve[k]) : y(0), 0.03],
      size: o.dot ?? 0.3,
      color: o.above?.[k] ? 'orange' : 'blue',
      opacity: ok(k) ? vis(k) : 0,
      tags: ['krzywa'],
      info: ok(k) ? `r = ${fmtNum(r, 2)} m: L − r = ${fmtNum(curve[k], 2)} m` : undefined,
    })),
  });
  const m = o.marker ?? null;
  actors.push({
    kind: 'lines',
    id: `${o.id}-przekroj`,
    series: [{ key: 'm', points: [[x(m ?? 0), plot.y0, 0.04], [x(m ?? 0), plot.y1, 0.04]], color: 'accent', width: 2.5, dashed: true, opacity: m === null ? 0 : fade, tags: ['przekroj'] }],
  });
  return { actors, x, y };
}

// ───────────────────────────── układ kroków karty ─────────────────────────────

/** Lewa kolumna kroków (pod nakładką nic nie rysujemy): ramka bryły i dwa wiersze podpisów nad nią. */
export const STEP_FRAME: Band = bandFromPx(22, 360, 66, 330);
export const STEP_TITLE_Y = bandFromPx(0, 1, 20, 21).y1;
export const STEP_NOTE_Y = bandFromPx(0, 1, 42, 43).y1;
export const STEP_LEFT = bandFromPx(14, 15, 0, 1).x0;
export const STEP_SCALE = fitScale(STEP_FRAME, WARSZTAT);
export const STEP_PROJ = projector(STEP_FRAME, WARSZTAT, STEP_SCALE);
/** Wykres w lewej kolumnie: od pionowej osi (104 px) do 352 px, wartości od −0,5 do 0,8 m. */
export const STEP_PLOT: Band = bandFromPx(104, 352, 94, 268);
export const STEP_DOMAIN: [number, number] = [-0.5, 0.8];
