/**
 * Lekcja 5.24 — sceny. Kroki i piaskownica: [3D] Arena (przezroczyste ściany), rzeźba, kontur kuli efektu (`ink`),
 * losowe punkty (pomarańczowe: pełne = trafienie, blade = pudło), od kroku 3 płaszczyzna x = 3 m i siatka komórek (`accent`),
 * pod Areną histogramy oszacowań z powtórzeń (kreska prawdy — `ink`, przerywana). Krok 4: Tunel z paskami czasów, krok 5: strefa
 * testowa i sześcian losowania. Zbiór aktorów jest w każdym obrazie ten sam (puste listy, krycie 0), więc przejścia są płynne.
 * Pułapki i zadania: sceny płaskie (ortho, widok z góry i wykresy).
 */
import { ease, lerp, lerp3, lerpCamera, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtFixed, fmtNum } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, LinesSpec, OverlaySpec, PlaneSpec, SceneSpec, Vec3 } from '../../engine/types';
import { zoneBox, type Box3 } from '../../world';
import { ARENA, BALL_C, BINS, CFG0, SCREEN, VIEWER, X_SPLIT, histAxis, problemOf, type Axis, type Cfg, type Sim } from './model';

export const CAM_ARENA: CameraSpec = { mode: 'persp', position: [-7.7, 15.9, 14.9], target: [3, 1, -3.5], fov: 40, viewWidth: 20 };
export const CAM_TUNNEL: CameraSpec = { mode: 'persp', position: [-7.2, 14.5, 13.5], target: [2.5, 0.8, -3.2], fov: 40, viewWidth: 19 };
export const CAM_ZONE: CameraSpec = { mode: 'persp', position: [-7.5, 14.5, 13], target: [1.8, 1, -3.8], fov: 40, viewWidth: 19 };
export const CAM_TOP: CameraSpec = { mode: 'ortho', position: [3, 30, -7], target: [3, 0, -7], viewHeight: 10, viewWidth: 17 };
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 17 };

const [AX0, AY0, AZ0] = ARENA.min, [AX1, AY1, AZ1] = ARENA.max;
const HZ = 1.2, HMAX = 2;                    // histogram: stoi na z = 1,2, najwyższy słupek 2 m
const H_ONE: [number, number] = [-3.5, 8.5];
const H_TWO: Array<[number, number]> = [[-3.5, 1.5], [3, 8]];
export const BAR_SCALE = 0.5;                // Tunel: 1 s czasu = 0,5 m paska
const TUNNEL = zoneBox('tunel');

const edges = (b: Box3): Vec3[][] => {
  const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max;
  const c: Vec3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  return [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].map(([a, b2]) => [c[a], c[b2]]);
};
const inArena = (p: Vec3): boolean => p[0] >= AX0 - 1e-9 && p[0] <= AX1 + 1e-9 && p[1] >= AY0 - 1e-9 && p[1] <= AY1 + 1e-9 && p[2] >= AZ0 - 1e-9 && p[2] <= AZ1 + 1e-9;

/** Kontur kuli: trzy wielkie okręgi, bez fragmentów poza Areną (podłoga i ściany ucinają kulę). */
function ballOutline(r: number): LineSeries[] {
  const out: LineSeries[] = [];
  const planes: Array<[string, (a: number) => Vec3]> = [
    ['xy', (a) => [BALL_C[0] + r * Math.cos(a), BALL_C[1] + r * Math.sin(a), BALL_C[2]]],
    ['xz', (a) => [BALL_C[0] + r * Math.cos(a), BALL_C[1], BALL_C[2] + r * Math.sin(a)]],
    ['yz', (a) => [BALL_C[0], BALL_C[1] + r * Math.sin(a), BALL_C[2] + r * Math.cos(a)]],
  ];
  for (const [name, at] of planes) {
    let run: Vec3[] = [], k = 0;
    const flush = (): void => { if (run.length > 1) out.push({ key: `kula-${name}-${k++}`, points: run, color: 'ink', width: 1.5, opacity: 0.8, tags: ['kula'] }); run = []; };
    for (let i = 0; i <= 48; i++) {
      const p = at(-Math.PI / 2 + (2 * Math.PI * i) / 48);
      if (inArena(p)) run.push(p); else flush();
    }
    flush();
  }
  return out;
}

/** Siatka komórek na podłodze, ścianie zachodniej i tylnej (żeby było widać podział, nie zasłaniając środka). */
function cellLines(grid: Vec3): LineSeries[] {
  const s: LineSeries[] = [];
  const cx = (i: number): number => AX0 + ((AX1 - AX0) * i) / grid[0], cy = (i: number): number => AY0 + ((AY1 - AY0) * i) / grid[1], cz = (i: number): number => AZ0 + ((AZ1 - AZ0) * i) / grid[2];
  const add = (key: string, a: Vec3, b: Vec3): void => { s.push({ key, points: [a, b], color: 'accent', width: 1, opacity: 0.4, tags: ['komorki'] }); };
  for (let i = 0; i <= grid[0]; i++) { add(`fx${i}`, [cx(i), 0.02, AZ0], [cx(i), 0.02, AZ1]); add(`bx${i}`, [cx(i), AY0, AZ0], [cx(i), AY1, AZ0]); }
  for (let i = 0; i <= grid[2]; i++) { add(`fz${i}`, [AX0, 0.02, cz(i)], [AX1, 0.02, cz(i)]); add(`wz${i}`, [AX0, AY0, cz(i)], [AX0, AY1, cz(i)]); }
  for (let i = 0; i <= grid[1]; i++) { add(`by${i}`, [AX0, cy(i), AZ0], [AX1, cy(i), AZ0]); add(`wy${i}`, [AX0, cy(i), AZ0], [AX0, cy(i), AZ1]); }
  return s;
}

// ───────────────────────────── histogramy pod Areną ─────────────────────────────

export interface Panel { counts: readonly number[]; axis: Axis; truth: number; unit: string; digits: number; title: string; first: number | null }
const withUnit = (text: string, unit: string): string => (unit === '%' ? `${text}%` : `${text} ${unit}`);

function histActors(panels: readonly Panel[]): ActorSpec[] {
  const ids = ['a', 'b'];
  const maxC = Math.max(1, ...panels.flatMap((p) => p.counts));
  const actors: ActorSpec[] = [];
  const bars: BlockItem[] = [], truthLines: LineSeries[] = [], firstLines: LineSeries[] = [], labels: LabelItem[] = [];
  for (let i = 0; i < 2; i++) {
    const pn = panels[i];
    const [x0, x1] = panels.length === 1 ? H_ONE : H_TWO[i];
    const lo = pn ? pn.axis.lo : 0, hi = pn ? pn.axis.hi : 1, xOf = (v: number): number => x0 + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (x1 - x0);
    let ticks: AxisTick[] = [];
    if (pn) {
      const approx = panels.length === 1 ? 5 : 3, list = niceTicks(lo, hi, approx), step = list.length > 1 ? list[1] - list[0] : 1;
      const digits = Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
      ticks = axisTicks([lo, hi], approx, (v) => fmtFixed(v, digits));
    }
    actors.push({ kind: 'axis', id: `os-${ids[i]}`, from: [x0, 0, HZ + 0.35], to: [x1, 0, HZ + 0.35], ticks, tickDir: [0, 0, 1], opacity: pn ? 1 : 0 });
    if (!pn) continue;
    const w = ((x1 - x0) / BINS) * 0.88;
    pn.counts.forEach((c, b) => {
      const h = Math.max(0.001, (c / maxC) * HMAX);
      bars.push({ key: `${ids[i]}${b}`, pos: [x0 + ((b + 0.5) * (x1 - x0)) / BINS, h / 2, HZ], size: [w, h, 0.4], color: i === 0 && panels.length > 1 ? 'orangeSoft' : 'orange', opacity: c > 0 ? 0.9 : 0, tags: ['oszacowania'] });
    });
    const tx = xOf(pn.truth);
    truthLines.push({ key: `p${ids[i]}`, points: [[tx, 0, HZ], [tx, HMAX + 0.4, HZ]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    if (pn.first !== null && pn.first >= lo && pn.first <= hi) firstLines.push({ key: `e${ids[i]}`, points: [[xOf(pn.first), 0, HZ + 0.25], [xOf(pn.first), 1.1, HZ + 0.25]], color: 'orange', width: 4, tags: ['szacunek'] });
    labels.push({ key: `t${ids[i]}`, pos: [x0, 0, HZ + 1.9], text: pn.title, style: 'muted', anchor: 'left' });
    if (i === 0) labels.push({ key: 'prawda', pos: [tx, HMAX + 0.8, HZ], text: `prawda ${withUnit(fmtFixed(pn.truth, pn.digits), pn.unit)}`, style: 'value', color: 'ink', tags: ['prawda'] });
  }
  actors.push({ kind: 'blocks', id: 'slupki', shape: 'box', items: bars });
  actors.push({ kind: 'lines', id: 'prawda', series: truthLines });
  actors.push({ kind: 'lines', id: 'szacunek', series: firstLines });
  actors.push({ kind: 'labels', id: 'podpisy-hist', items: labels });
  return actors;
}

// ───────────────────────────── Arena ─────────────────────────────

export interface View {
  cam: CameraSpec;
  cfg: Cfg;
  /** Co poza Areną: 'tunel' — paski czasów, 'widzenie' — ekran i kula kierunków. */
  extra: 'brak' | 'tunel' | 'widzenie';
  pts: readonly number[];
  ball: boolean;
  plane: boolean;
  cells: Vec3 | null;
  cube: Box3 | null;
  zone: Box3 | null;
  walk: readonly number[] | null;
  panels: readonly Panel[];
  caption: string;
  overlays?: OverlaySpec[];
}

/** Widok Areny z ustawieniami domyślnymi (kula, bez punktów i histogramów). */
export const baseView = (over: Partial<View> = {}): View => ({
  cam: CAM_ARENA, cfg: CFG0, extra: 'brak', pts: [], ball: true, plane: false, cells: null, cube: null, zone: null, walk: null, panels: [], caption: '', ...over,
});

/** Panel histogramu z wyniku symulacji: wysokości jako odsetek powtórzeń (różne liczby powtórzeń da się porównać), oś z n punktów jednostajnych. */
export function panelOf(sim: Sim, cfg: Cfg, axisN: number, title: string): Panel {
  const pr = problemOf(cfg);
  return { counts: sim.counts.map((c) => c / sim.reps), axis: histAxis(pr, axisN), truth: pr.truth, unit: pr.unit, digits: pr.digits, title, first: sim.first };
}

export function pointItems(pts: readonly number[], size = 1): BlockItem[] {
  const items: BlockItem[] = [];
  for (let i = 0; i + 3 < pts.length; i += 4) {
    const hit = pts[i + 3] > 0;
    items.push({ key: `p${i / 4}`, pos: [pts[i], pts[i + 1], pts[i + 2]], size: (hit ? 0.34 : 0.2) * size, color: 'orange', opacity: hit ? 0.95 : 0.28, tags: hit ? ['trafienie', 'punkty'] : ['pudlo', 'punkty'] });
  }
  return items;
}

export function arenaScene(v: View): SceneSpec {
  const grid: LineSeries[] = [];
  for (let x = AX0 + 1; x < AX1; x++) grid.push({ key: `gx${x}`, points: [[x, 0.01, AZ0], [x, 0.01, AZ1]], color: 'grid', width: 1, opacity: 0.5 });
  for (let z = AZ0 + 1; z < AZ1; z++) grid.push({ key: `gz${z}`, points: [[AX0, 0.01, z], [AX1, 0.01, z]], color: 'grid', width: 1, opacity: 0.5 });
  const walk = v.walk ?? [];
  const bars: BlockItem[] = [], means: BlockItem[] = [];
  for (let i = 0; i < walk.length / 3; i++) {
    const [tA, tB] = [walk[3 * i + 1], walk[3 * i + 2]];
    const xs = [-0.9 + 0.4 * i, -0.7 + 0.4 * i];
    [tA, tB].forEach((t, j) => bars.push({ key: `b${2 * i + j}`, pos: [xs[j], 0.12, TUNNEL.min[2] + (t * BAR_SCALE) / 2], size: [0.14, 0.12, t * BAR_SCALE], color: j === 0 ? 'orange' : 'orangeSoft', tags: ['przechodzien'] }));
    means.push({ key: `m${i}`, pos: [(xs[0] + xs[1]) / 2, 0.5, TUNNEL.min[2] + (((tA + tB) / 2) * BAR_SCALE)], size: 0.24, color: 'accent', tags: ['para'] });
  }
  const zT = TUNNEL.min[2] + (v.panels[0]?.truth ?? 0) * BAR_SCALE;   // prawdziwy średni czas jako kreska w poprzek Tunelu
  const lineT: LineSeries[] = v.extra === 'tunel'
    ? [{ key: 'tp', points: [[TUNNEL.min[0], 0.1, zT], [TUNNEL.max[0], 0.1, zT]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }]
    : [];
  const screen: PlaneSpec = { kind: 'plane', id: 'ekran', center: [VIEWER[0] + SCREEN.d, VIEWER[1], VIEWER[2]], size: [SCREEN.w, SCREEN.h], normal: 'x', color: 'blue', opacity: v.extra === 'widzenie' ? 0.55 : 0, outline: true, tags: ['ekran'] };
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [(AX0 + AX1) / 2, 0, (AZ0 + AZ1) / 2], size: [AX1 - AX0, AZ1 - AZ0], normal: 'y', color: 'floor', opacity: 0.6 },
    { kind: 'lines', id: 'siatka-podlogi', series: grid },
    { kind: 'lines', id: 'krawedzie', series: edges(ARENA).map(([a, b], i) => ({ key: `e${i}`, points: [a, b], color: 'neutral' as Color, width: 1.5, opacity: 0.6 })) },
    { kind: 'blocks', id: 'rzezba', shape: 'cylinder', items: [{ key: 'r', pos: BALL_C, size: [0.7, 3, 0.7], color: 'muted', opacity: 0.55, info: 'rzeźba z efektami cząsteczkowymi' }] },
    { kind: 'lines', id: 'kula', series: v.ball ? ballOutline(v.cfg.r) : [] },
    { kind: 'plane', id: 'podzial', center: [X_SPLIT, 3, (AZ0 + AZ1) / 2], size: [AZ1 - AZ0, AY1 - AY0], normal: 'x', color: 'accent', opacity: v.plane ? 0.18 : 0, outline: true, tags: ['granica'] },
    { kind: 'lines', id: 'komorki', series: v.cells ? cellLines(v.cells) : [] },
    { kind: 'lines', id: 'szescian', series: v.cube ? edges(v.cube).map(([a, b], i) => ({ key: `c${i}`, points: [a, b], color: 'accent' as Color, width: 2, dashed: true, tags: ['szescian'] })) : [] },
    { kind: 'lines', id: 'strefa', series: v.zone ? edges(v.zone).map(([a, b], i) => ({ key: `z${i}`, points: [a, b], color: 'ink' as Color, width: 2, tags: ['strefa'] })) : [] },
    { kind: 'lines', id: 'tunel', series: v.extra === 'tunel' ? [...edges(TUNNEL).map(([a, b], i) => ({ key: `t${i}`, points: [a, b], color: 'neutral' as Color, width: 1.5, opacity: 0.7 })), ...lineT] : [] },
    { kind: 'blocks', id: 'paski', shape: 'box', items: bars },
    { kind: 'blocks', id: 'srednie-par', shape: 'sphere', items: means },
    screen,
    { kind: 'blocks', id: 'widz', shape: 'sphere', items: v.extra === 'widzenie' ? [{ key: 'w', pos: VIEWER, size: 0.4, color: 'ink', tags: ['widz'] }] : [] },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: pointItems(v.pts) },
    { kind: 'labels', id: 'polowy', items: v.plane ? [
      { key: 'w', pos: [(AX0 + X_SPLIT) / 2, AY1 + 0.6, AZ0], text: 'zachód', style: 'muted' },
      { key: 'e', pos: [(X_SPLIT + AX1) / 2, AY1 + 0.6, AZ0], text: 'wschód', style: 'muted' },
    ] : [] },
    ...histActors(v.panels),
  ];
  return { camera: v.cam, actors, caption: v.caption, ...(v.overlays ? { overlays: v.overlays } : {}) };
}

// ───────────────────────────── przejścia ─────────────────────────────

function mixLines(a: LinesSpec | undefined, b: LinesSpec, p: number): LinesSpec {
  const prev = new Map((a?.series ?? []).map((s) => [s.key, s]));
  const seen = new Set<string | number>();
  const series = b.series.map((s): LineSeries => {
    seen.add(s.key);
    const o = prev.get(s.key);
    if (!o) return { ...s, opacity: (s.opacity ?? 1) * p };
    const points = o.points.length === s.points.length ? s.points.map((q, i) => lerp3(o.points[i], q, p)) : s.points;
    return { ...s, points, opacity: lerp(o.opacity ?? 1, s.opacity ?? 1, p) };
  });
  for (const o of a?.series ?? []) if (!seen.has(o.key)) series.push({ ...o, opacity: (o.opacity ?? 1) * (1 - p) });
  return { ...b, series };
}

/** Klatka przejścia między dwoma obrazami o tym samym zbiorze aktorów; p ∈ (0, 1) już po wygładzeniu. */
export function mixScenes(prev: SceneSpec, next: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return prev;
  if (p >= 1) return next;
  const before = new Map(prev.actors.map((a) => [`${a.kind}:${a.id}`, a]));
  const actors = next.actors.map((b): ActorSpec => {
    const a = before.get(`${b.kind}:${b.id}`);
    switch (b.kind) {
      case 'blocks': return { ...b, items: mixBlocks(a && a.kind === 'blocks' ? a.items : [], b.items, p) };
      case 'labels': return { ...b, items: mixLabels(a && a.kind === 'labels' ? a.items : [], b.items, p) };
      case 'lines': return mixLines(a && a.kind === 'lines' ? a : undefined, b, p);
      case 'plane': return a && a.kind === 'plane' ? { ...b, opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) } : b;
      case 'axis': return a && a.kind === 'axis' ? { ...b, opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) } : b;
    }
  });
  return { ...next, camera: lerpCamera(prev.camera, next.camera, p), actors };
}
/** Klatka animacji kroku: wygładzony postęp t i mieszanie obrazów. */
export const frameOf = (prev: SceneSpec, next: SceneSpec, t: number): SceneSpec => (t <= 0 ? prev : t >= 1 ? next : mixScenes(prev, next, ease(t)));

// ───────────────────────────── sceny płaskie: widok z góry ─────────────────────────────

export interface TopView {
  pts?: readonly number[];
  ball?: number | null;
  plane?: boolean;
  zone?: Box3 | null;
  cube?: Box3 | null;
  caption: string;
}
const rectXZ = (b: Box3, y = 0.05): Vec3[] => [[b.min[0], y, b.min[2]], [b.max[0], y, b.min[2]], [b.max[0], y, b.max[2]], [b.min[0], y, b.max[2]], [b.min[0], y, b.min[2]]];

/** Arena z góry (góra obrazu = −z): kontur, kula (okrąg), podział na połowy, strefa, sześcian, punkty. */
export function topScene(v: TopView): SceneSpec {
  const circle: Vec3[] = [];
  if (v.ball) for (let i = 0; i <= 64; i++) { const a = (2 * Math.PI * i) / 64; circle.push([BALL_C[0] + v.ball * Math.cos(a), 0.06, BALL_C[2] + v.ball * Math.sin(a)]); }
  const items: BlockItem[] = pointItems(v.pts ?? [], 0.9).map((it) => ({ ...it, pos: [it.pos[0], 0.3, it.pos[2]] as Vec3 }));
  return {
    camera: CAM_TOP,
    actors: [
      { kind: 'plane', id: 'podloga', center: [(AX0 + AX1) / 2, -0.05, (AZ0 + AZ1) / 2], size: [AX1 - AX0, AZ1 - AZ0], normal: 'y', color: 'floor', opacity: 0.6 },
      { kind: 'lines', id: 'kontur', series: [{ key: 'a', points: rectXZ(ARENA), color: 'neutral', width: 2 }] },
      { kind: 'lines', id: 'kula', series: v.ball ? [{ key: 'k', points: circle, color: 'ink', width: 2, tags: ['kula'] }] : [] },
      { kind: 'lines', id: 'granica', series: v.plane ? [{ key: 'g', points: [[X_SPLIT, 0.1, AZ0], [X_SPLIT, 0.1, AZ1]], color: 'accent', width: 3, dashed: true, tags: ['granica'] }] : [] },
      { kind: 'lines', id: 'strefa', series: v.zone ? [{ key: 'z', points: rectXZ(v.zone, 0.08), color: 'ink', width: 2.5, tags: ['strefa'] }] : [] },
      { kind: 'lines', id: 'szescian', series: v.cube ? [{ key: 'c', points: rectXZ(v.cube, 0.08), color: 'accent', width: 2, dashed: true, tags: ['szescian'] }] : [] },
      { kind: 'blocks', id: 'punkty', shape: 'sphere', items },
      { kind: 'labels', id: 'polowy', items: v.plane ? [
        { key: 'w', pos: [(AX0 + X_SPLIT) / 2, 0.2, AZ0 - 0.6], text: 'zachód', style: 'muted' },
        { key: 'e', pos: [(X_SPLIT + AX1) / 2, 0.2, AZ0 - 0.6], text: 'wschód', style: 'muted' },
      ] : [] },
    ],
    caption: v.caption,
  };
}

// ───────────────────────────── sceny płaskie: wykresy ─────────────────────────────

export interface Bar { key: string; label: string; value: number; text: string; color: Color; tags?: string[] }
export interface HLine { key: string; value: number; text: string; color: Color; dashed?: boolean; tags?: string[] }

/** Wykres słupkowy (ortho): słupki od dołu osi, poziome linie odniesienia z podpisami po prawej. */
export function barScene(bars: readonly Bar[], lines: readonly HLine[], yMax: number, axisTitle: string, caption: string, tickStep: number, tickDigits = 0): SceneSpec {
  const X0 = -5.5, H = 6.5, Y0 = -3.6, DX = Math.min(3.2, 8 / bars.length), yOf = (v: number): number => Y0 + (Math.min(v, yMax) / yMax) * H;
  const right = X0 + 0.6 + bars.length * DX;
  const ticks: AxisTick[] = [];
  for (let v = 0; v <= yMax + 1e-9; v += tickStep) ticks.push({ t: v / yMax, label: fmtFixed(v, tickDigits) });
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'axis', id: 'os-y', from: [X0, Y0, 0], to: [X0, Y0 + H, 0], ticks, tickDir: [-1, 0, 0], title: axisTitle },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars.map((b, i) => {
        const h = Math.max(0.001, yOf(b.value) - Y0);
        return { key: b.key, pos: [X0 + 0.6 + (i + 0.5) * DX, Y0 + h / 2, 0], size: [DX * 0.6, h, 0.2], color: b.color, tags: b.tags, info: `${b.label}: ${b.text}` };
      }) },
      { kind: 'lines', id: 'odniesienia', series: lines.map((l) => ({ key: l.key, points: [[X0, yOf(l.value), 0.3], [right, yOf(l.value), 0.3]], color: l.color, width: 2.5, dashed: l.dashed, tags: l.tags })) },
      { kind: 'labels', id: 'podpisy', items: [
        ...bars.map((b, i) => ({ key: `n-${b.key}`, pos: [X0 + 0.6 + (i + 0.5) * DX, Y0 - 0.45, 0] as Vec3, text: b.label, style: 'normal' as const })),
        ...bars.map((b, i) => ({ key: `v-${b.key}`, pos: [X0 + 0.6 + (i + 0.5) * DX, yOf(b.value) + 0.4, 0] as Vec3, text: b.text, style: 'value' as const, color: b.color, tags: b.tags })),
        ...lines.map((l) => ({ key: `l-${l.key}`, pos: [right + 0.2, yOf(l.value), 0.3] as Vec3, text: l.text, style: 'value' as const, color: l.color, anchor: 'left' as const, tags: l.tags })),
      ] },
    ],
    caption,
  };
}

/** Wykres czasu przejścia od losowej liczby u: krzywa, pary (u, 1 − u) i średnie par. Czasy przekazuje wywołujący. */
export function pairsScene(curve: readonly Vec3[], pairs: readonly { u: number; tA: number; tB: number }[], truth: number, caption: string): SceneSpec {
  const X0 = -4.6, W = 9.2, Y0 = -3.4, H = 6.4, T0 = 3, T1 = 6.5;
  const px = (u: number): number => X0 + W * u, py = (t: number): number => Y0 + ((t - T0) / (T1 - T0)) * H;
  const pts = curve.map((c) => [px(c[0]), py(c[1]), 0] as Vec3);
  const yTicks: AxisTick[] = [3, 4, 5, 6].map((t) => ({ t: (t - T0) / (T1 - T0), label: fmtFixed(t, 0) }));
  const xTicks: AxisTick[] = [0, 0.5, 1].map((u) => ({ t: u, label: fmtNum(u, 1) }));
  const single: BlockItem[] = [], means: BlockItem[] = [], links: LineSeries[] = [];
  pairs.forEach((p, i) => {
    single.push({ key: `a${i}`, pos: [px(p.u), py(p.tA), 0.1], size: 0.28, color: 'orange', tags: ['przechodzien'] });
    single.push({ key: `b${i}`, pos: [px(1 - p.u), py(p.tB), 0.1], size: 0.28, color: 'orangeSoft', tags: ['przechodzien'] });
    links.push({ key: `l${i}`, points: [[px(p.u), py(p.tA), 0.05], [px(1 - p.u), py(p.tB), 0.05]], color: 'muted', width: 1, opacity: 0.7 });
    means.push({ key: `m${i}`, pos: [px(0.5), py((p.tA + p.tB) / 2), 0.2], size: 0.3, color: 'accent', tags: ['para'] });
  });
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'axis', id: 'os-y', from: [X0, Y0, 0], to: [X0, Y0 + H, 0], ticks: yTicks, tickDir: [-1, 0, 0], title: 'czas przejścia [s]' },
      { kind: 'axis', id: 'os-x', from: [X0, Y0, 0], to: [X0 + W, Y0, 0], ticks: xTicks, tickDir: [0, -1, 0] },
      { kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: pts, color: 'blue', width: 3 }] },
      { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[X0, py(truth), 0.1], [X0 + W, py(truth), 0.1]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] },
      { kind: 'lines', id: 'pary', series: links },
      { kind: 'blocks', id: 'przechodnie', shape: 'sphere', items: single },
      { kind: 'blocks', id: 'srednie', shape: 'sphere', items: means },
      { kind: 'labels', id: 'podpisy', items: [{ key: 'u', pos: [X0 + W / 2, Y0 - 1.2, 0], text: 'losowa liczba u (prędkość rośnie w prawo)', style: 'muted' }] },
    ],
    caption,
  };
}
