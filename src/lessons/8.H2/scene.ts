/**
 * Lekcja 8.H2 — scena: bryła strefy w rzucie 3D na płaską scenę (szablon karty ma stałą kamerę ortograficzną,
 * więc „obrót kamery” to obrót samej bryły przed rzutem), zdarzenia jako kulki, odcinki do najbliższego sąsiada,
 * stoły jako płaskie prostokąty (tylko orientacja).
 */
import { bandFromPx, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LineSeries, Vec3 } from '../../engine/types';
import type { Box3 } from '../../world';
import { PAIR_MAX, TABLE_SIZE, WARSZTAT } from './model';

export interface View3 {
  yaw: number;
  pitch: number;
}

export const VIEW_OBLIQUE: View3 = { yaw: -0.6, pitch: 0.55 };
/** Krótki obrót w kroku 2: w połowie animacji prawie rzut z góry. */
export const SPIN: View3 = { yaw: 0.5, pitch: 0.95 };
export const spinView = (u: number): View3 => ({ yaw: VIEW_OBLIQUE.yaw + SPIN.yaw * u, pitch: VIEW_OBLIQUE.pitch + SPIN.pitch * u });

const centerOf = (b: Box3): Vec3 => [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) as Vec3;

function rotate(p: Vec3, v: View3, c: Vec3): Vec3 {
  const x = p[0] - c[0];
  const y = p[1] - c[1];
  const z = p[2] - c[2];
  const cy = Math.cos(v.yaw);
  const sy = Math.sin(v.yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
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

/** Skala (jednostki sceny na metr), przy której bryła mieści się w ramce w każdym z widoków. */
export function fitScale(frame: Band, box: Box3, views: View3[]): number {
  return Math.min(
    ...views.map((v) => {
      const e = extent(box, v);
      return Math.min((frame.x1 - frame.x0) / (e.u1 - e.u0), (frame.y1 - frame.y0) / (e.v1 - e.v0));
    }),
  );
}

export type Projector = (p: Vec3) => Vec3;

export function projector(frame: Band, box: Box3, view: View3, scale: number): Projector {
  const e = extent(box, view);
  const c = centerOf(box);
  const cu = (e.u0 + e.u1) / 2;
  const cv = (e.v0 + e.v1) / 2;
  const fx = (frame.x0 + frame.x1) / 2;
  const fy = (frame.y0 + frame.y1) / 2;
  return (p) => {
    const r = rotate(p, view, c);
    return [fx + scale * (r[0] - cu), fy + scale * (r[1] - cv), scale * r[2] * 0.05];
  };
}

const EDGES: Array<[number, number]> = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

export interface ZoneOpts {
  id: string;
  box: Box3;
  proj: Projector;
  scale: number;
  points: readonly Vec3[];
  /** Najbliższy sąsiad każdego zdarzenia (numer) i odległość; brak = bez odcinków. */
  nb?: readonly number[];
  dist?: readonly number[];
  /** Długość odcinków 0…1 (animacja) i ich krycie. */
  grow?: number;
  segOpacity?: number;
  tables?: readonly Vec3[];
  /** Wyróżnione zdarzenia (pomarańczowe kulki, np. duplikaty). */
  marked?: readonly number[];
  ballSize?: number;
  info?: (i: number) => string;
}

/** Aktorzy strefy: obrys bryły, siatka podłogi co 1 m, stoły, odcinki do najbliższego sąsiada i kulki zdarzeń. */
export function zoneActors(o: ZoneOpts): ActorSpec[] {
  const { box, proj } = o;
  const c = corners(box);
  const outline: LineSeries[] = EDGES.map(([a, b], i) => ({ key: `b${i}`, points: [proj(c[a]), proj(c[b])], color: 'ink', width: 1.5, opacity: 0.75 }));
  const floor: LineSeries[] = [];
  const y = box.min[1];
  for (let x = Math.ceil(box.min[0] + 1e-9); x < box.max[0] - 1e-9; x++) floor.push({ key: `fx${x}`, points: [proj([x, y, box.min[2]]), proj([x, y, box.max[2]])], color: 'floor', width: 1, opacity: 0.9 });
  for (let z = Math.ceil(box.min[2] + 1e-9); z < box.max[2] - 1e-9; z++) floor.push({ key: `fz${z}`, points: [proj([box.min[0], y, z]), proj([box.max[0], y, z])], color: 'floor', width: 1, opacity: 0.9 });
  const tables: LineSeries[] = (o.tables ?? []).map((t, i) => {
    const hx = TABLE_SIZE[0] / 2;
    const hz = TABLE_SIZE[1] / 2;
    const ring: Vec3[] = [[t[0] - hx, t[1], t[2] - hz], [t[0] + hx, t[1], t[2] - hz], [t[0] + hx, t[1], t[2] + hz], [t[0] - hx, t[1], t[2] + hz], [t[0] - hx, t[1], t[2] - hz]];
    return { key: `t${i}`, points: ring.map(proj), color: 'neutral', width: 3, opacity: 0.8, tags: ['stol'] };
  });
  const grow = o.grow ?? 1;
  const segs: LineSeries[] = o.points.map((p, i) => {
    const j = o.nb?.[i] ?? i;
    const q = o.points[j];
    const end: Vec3 = [p[0] + (q[0] - p[0]) * grow, p[1] + (q[1] - p[1]) * grow, p[2] + (q[2] - p[2]) * grow];
    const close = (o.dist?.[i] ?? Infinity) < PAIR_MAX;
    return { key: `s${i}`, points: [proj(p), proj(end)], color: (close ? 'orange' : 'blue') as Color, width: close ? 3 : 2, opacity: o.nb ? (o.segOpacity ?? 1) : 0, tags: [close ? 'para' : 'odcinek'] };
  });
  const ball = (o.ballSize ?? 0.2) * o.scale;
  const marked = new Set(o.marked ?? []);
  const balls: BlockItem[] = o.points.map((p, i) => {
    const item: BlockItem = { key: `k${i}`, pos: proj(p), size: ball, color: marked.has(i) ? 'orange' : 'blue', tags: ['zdarzenie'] };
    if (o.info) item.info = o.info(i);
    return item;
  });
  return [
    { kind: 'lines', id: `${o.id}-podloga`, series: floor },
    { kind: 'lines', id: `${o.id}-obrys`, series: outline },
    { kind: 'lines', id: `${o.id}-stoly`, series: tables },
    { kind: 'lines', id: `${o.id}-odcinki`, series: segs },
    { kind: 'blocks', id: `${o.id}-kulki`, shape: 'sphere', items: balls },
  ];
}

// ───────────────────────────── układ kroków karty ─────────────────────────────

/** Lewa kolumna kroków (pod nakładką nic nie rysujemy): ramka bryły i dwa wiersze podpisów nad nią. */
export const STEP_FRAME: Band = bandFromPx(22, 360, 66, 330);
export const STEP_TITLE_Y = bandFromPx(0, 1, 20, 21).y1;
export const STEP_NOTE_Y = bandFromPx(0, 1, 42, 43).y1;
export const STEP_LEFT = bandFromPx(14, 15, 0, 1).x0;
const SPIN_VIEWS = Array.from({ length: 11 }, (_, i) => spinView(Math.sin((Math.PI * i) / 10)));
export const STEP_SCALE = fitScale(STEP_FRAME, WARSZTAT, [VIEW_OBLIQUE, ...SPIN_VIEWS, spinView(1)]);
