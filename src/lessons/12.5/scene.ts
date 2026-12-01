/**
 * Lekcja 12.5 — sceny: Stacja ze ścianami i drzwiami, prawdziwa trasa (ink), zapis build 1.5 (niebieski)
 * i build 1.6 (pomarańczowy, 0,05 m wyżej), okno krętości (accent), krążki postojów; płaska wstawka z „smyczą”.
 */
import { fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, ColorRole, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { DOORS, ZONES, zoneBox, type Track } from '../../world';
import { PAIRS, ROUTE_A, ROUTE_B, SPHERES_MAX, thin } from './model';

export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [0, 27, 24.5], target: [0, 0.5, 2.2], fov: 36, viewWidth: 25 };
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, 42, 1.5], target: [0, 0, 1.5], fov: 36, viewWidth: 25 };
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };
export const camOf = (top: boolean): CameraSpec => (top ? CAM_TOP : CAM_MAIN);

const WALL_T = 0.12, WALL_MAX = 3;
/** uniesienie zapisu build 1.6 nad zapisem 1.5 (m) */
export const LIFT = 0.05;

/** Ściany każdej strefy jako cienkie klocki z przerwami na drzwi (liczone raz). */
const WALLS: BlockItem[] = (() => {
  const out: BlockItem[] = [];
  for (const z of ZONES) {
    const b = zoneBox(z.id), h = Math.min(WALL_MAX, b.max[1] - b.min[1]);
    for (const axis of [0, 2] as const) {
      const side = axis === 0 ? 2 : 0;
      for (const plane of [b.min[axis], b.max[axis]]) {
        let spans: Array<[number, number]> = [[b.min[side], b.max[side]]];
        for (const d of DOORS) {
          if (d.axis !== axis || Math.abs(d.plane - plane) > 1e-9 || !d.zones.includes(z.id)) continue;
          spans = spans.flatMap(([lo, hi]) => [[lo, Math.min(hi, d.min[side])], [Math.max(lo, d.max[side]), hi]] as Array<[number, number]>).filter(([lo, hi]) => hi - lo > 1e-6);
        }
        spans.forEach(([lo, hi], i) => {
          const pos: Vec3 = [0, h / 2, 0], size: Vec3 = [0, h, 0];
          pos[axis] = plane; size[axis] = WALL_T;
          pos[side] = (lo + hi) / 2; size[side] = hi - lo;
          out.push({ key: `${z.id}-${axis}-${plane}-${i}`, pos, size, color: 'neutral', opacity: 0.22 });
        });
      }
    }
  }
  return out;
})();

const STATION: ActorSpec[] = [
  ...ZONES.map((z): ActorSpec => {
    const b = zoneBox(z.id);
    return { kind: 'plane', id: `podloga-${z.id}`, center: [(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2], size: [b.max[0] - b.min[0], b.max[2] - b.min[2]], normal: 'y', color: 'floor', outline: true };
  }),
  { kind: 'blocks', id: 'sciany', shape: 'box', items: WALLS },
  { kind: 'labels', id: 'strefy', items: ZONES.map((z): LabelItem => {
    const b = zoneBox(z.id);
    const pos: Vec3 = z.id === 'tunel' ? [0, 0.05, -1] : z.id === 'arena' ? [6.5, 0.05, -8.6] : [(b.min[0] + b.max[0]) / 2, 0.05, b.max[2] - 1.2];
    return { key: z.id, pos, text: z.name, style: 'muted' };
  }) },
];

const thinCache = new WeakMap<object, Vec3[]>();
const drawn = (track: Track): Vec3[] => {
  let t = thinCache.get(track);
  if (!t) thinCache.set(track, (t = thin(track.positions)));
  return t;
};

export interface RecordLayer {
  track: Track;
  color: 'blue' | 'orange' | 'neutral';
  /** id aktorów: `${id}-linia`, `${id}-kulki` */
  id: string;
  /** przezroczystość kulki i (animacja) */
  opacity?: (i: number) => number;
  /** linia zastępcza (animacja) */
  line?: readonly Vec3[];
  lift?: number;
}

export interface Layers {
  truth?: Track;
  records?: readonly RecordLayer[];
  /** okno krętości: punkty prawdy w oknie, początek i koniec okna z zapisu */
  tube?: { path: readonly Vec3[]; from: Vec3; to: Vec3 };
  /** krążki postojów */
  stops?: ReadonlyArray<{ id: string; color: 'blue' | 'orange'; items: ReadonlyArray<{ start: number; end: number; pos: Vec3 }> }>;
  table?: OverlaySpec;
}

const tag = (c: string): string[] => [c === 'blue' ? 'przed' : c === 'orange' ? 'po' : 'zapis'];
const up = (p: Vec3, d: number): Vec3 => [p[0], p[1] + d, p[2]];

export function recordActors(L: RecordLayer): ActorSpec[] {
  const lift = L.lift ?? (L.color === 'orange' ? LIFT : 0);
  const pts = L.line ?? L.track.positions;
  const line: ActorSpec = { kind: 'lines', id: `${L.id}-linia`, series: [{ key: 'l', points: (pts.length > SPHERES_MAX ? thin(pts) : pts).map((p) => up(p, lift)), color: L.color, width: 2, tags: tag(L.color) }] };
  const base = sphereItems(L.track, L.color, lift), op = L.opacity;
  const items: BlockItem[] = op ? base.map((item, i) => ({ ...item, opacity: op(i) })) : base;
  return [line, { kind: 'blocks', id: `${L.id}-kulki`, shape: 'sphere', items }];
}

/** Kulki zapisu (liczone raz na zapis, kolor i uniesienie — animacja zmienia tylko przezroczystość). */
const sphereCache = new WeakMap<Track, Map<string, BlockItem[]>>();
function sphereItems(track: Track, color: RecordLayer['color'], lift: number): BlockItem[] {
  let m = sphereCache.get(track);
  if (!m) sphereCache.set(track, (m = new Map()));
  const key = `${color}|${lift}`;
  let items = m.get(key);
  if (!items) {
    items = track.positions.length > SPHERES_MAX ? [] : track.positions.map((p, i) => {
      const t = track.times[i];
      return { key: `t${Math.round(t * 20)}`, pos: up(p, lift), size: color === 'blue' ? 0.1 : 0.2, color, tags: tag(color), info: `próbka: ${fmtNum(t, 2)} s` };
    });
    m.set(key, items);
  }
  return items;
}

export function stationScene(L: Layers, caption: string, top = false): SceneSpec {
  // tabela na dole zasłania podpisy stref przy przedniej krawędzi — wtedy bez podpisów stref
  const actors: ActorSpec[] = L.table?.placement === 'bottom' ? STATION.filter((a) => a.id !== 'strefy') : [...STATION];
  if (L.truth) actors.push({ kind: 'lines', id: 'prawda', series: [{ key: 'p', points: drawn(L.truth), color: 'ink', width: 1, opacity: 0.6, tags: ['prawda'] }] });
  for (const r of L.records ?? []) actors.push(...recordActors(r));
  if (L.tube) actors.push({ kind: 'lines', id: 'okno', series: [
    { key: 'tubus', points: L.tube.path.map((p) => up(p, 0.1)), color: 'accent', width: 12, opacity: 0.3, tags: ['okno'] },
    { key: 'przem', points: [up(L.tube.from, 0.1), up(L.tube.to, 0.1)], color: 'accent', width: 3, dashed: true, tags: ['okno'] },
  ] });
  if (L.stops) actors.push({ kind: 'blocks', id: 'postoje', shape: 'cylinder', items: L.stops.flatMap((g) => g.items.map((s, i): BlockItem => {
    const d = Math.min(1.6, 0.3 + 0.12 * Math.sqrt(s.end - s.start));
    return { key: `${g.id}${i}`, pos: [s.pos[0], g.color === 'blue' ? 0.02 : 0.06, s.pos[2]], size: [d, 0.03, d], color: g.color, opacity: 0.7, tags: tag(g.color),
      info: `postój od ${fmtNum(s.start, 1)} s do ${fmtNum(s.end, 1)} s: ${fmtNum(s.end - s.start, 1)} s` };
  })) });
  return { camera: camOf(top), actors, overlays: L.table ? [L.table] : undefined, caption };
}

// ───────────────────────────── wstawka płaska: smycz ─────────────────────────────

const FX = (x: number): number => -6 + 4 * x;
const FY = (y: number): number => -3 + 3 * y;
const flat = (p: readonly [number, number]): Vec3 => [FX(p[0]), FY(p[1]), 0];

/** Trasy A i B na płasko, „smycz” między parami; najdłuższa w kolorze accent. `show` = ile par widać (animacja). */
export function leashScene(show: number = PAIRS.length, withValues = true): SceneSpec {
  const longest = Math.max(...PAIRS.map((p) => p.d));
  const route = (pts: typeof ROUTE_A, key: string, color: ColorRole): BlockItem[] => pts.map((p, i) => ({ key: `${key}${i}`, pos: flat(p), size: 0.45, color, info: `trasa ${key.toUpperCase()}, punkt ${i + 1}: (${fmtNum(p[0])}; ${fmtNum(p[1])}) m` }));
  const leash = PAIRS.map((p, k) => ({ key: `s${k}`, points: [flat(ROUTE_A[p.i]), flat(ROUTE_B[p.j])], color: (p.d === longest ? 'accent' : 'neutral') as ColorRole, width: p.d === longest ? 4 : 2, opacity: k < show ? 1 : 0, tags: [p.d === longest ? 'wynik' : 'smycz'] }));
  const labels: LabelItem[] = [
    { key: 'a', pos: [FX(0) - 0.6, FY(0), 0], text: 'trasa A', anchor: 'right', color: 'blue' },
    { key: 'b', pos: [FX(0) - 0.6, FY(1), 0], text: 'trasa B', anchor: 'right', color: 'orange' },
    { key: 'skala', pos: [0, FY(0) - 1.6, 0], text: 'odstęp punktów: 1 m', style: 'muted' },
  ];
  if (withValues) PAIRS.forEach((p, k) => labels.push({ key: `d${k}`, pos: [FX(ROUTE_A[p.i][0]) + 0.25, (FY(ROUTE_A[p.i][1]) + FY(ROUTE_B[p.j][1])) / 2, 0], text: `${fmtNum(p.d)} m`, anchor: 'left', style: 'value', color: p.d === longest ? 'accent' : undefined, opacity: k < show ? 1 : 0 }));
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'lines', id: 'trasy', series: [
        { key: 'a', points: ROUTE_A.map(flat), color: 'blue', width: 2 },
        { key: 'b', points: ROUTE_B.map(flat), color: 'orange', width: 2 },
      ] },
      { kind: 'blocks', id: 'punkty', shape: 'sphere', items: [...route(ROUTE_A, 'a', 'blue'), ...route(ROUTE_B, 'b', 'orange')] },
      { kind: 'lines', id: 'smycz', series: leash },
      { kind: 'labels', id: 'smycz-podpisy', items: labels },
    ],
    caption: 'Dwie osoby idą po trasach A i B, każda tylko naprzód. Odcinki między nimi to smycz w kolejnych chwilach.',
  };
}
