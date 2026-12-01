/**
 * Lekcja 3.18 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena 3D: Warsztat w prawdziwych współrzędnych (x −10…−4, y 0…3, z −8…0): obrys i podłoga, stół jako obrys po skosie,
 * pozycje (niebieskie kulki), glitch (pomarańczowa kulka z lampką), środek chmury (`accent`), elipsoidy jako trzy elipsy
 * w płaszczyznach osi, cienie na trzech ścianach (`muted`) i dzwony brzegowe (`ink`). Ten sam komplet aktorów w każdym
 * obrazie (puste listy zamiast brakujących aktorów), żeby przejścia nie migały.
 * Scena płaska (pułapki, zadania): kamera ortograficzna, widok z góry: w prawo x, do góry −z.
 */
import { fmtCount, fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { symmetricEigen } from '../../stats/dist';
import { zoneBox } from '../../world';
import {
  K_RULE,
  LEVEL,
  MU,
  R95_1,
  R95_2,
  R95_3,
  TABLE_ANGLE,
  ellipsoidAxes,
  insideShare,
  projectionEllipse,
  type Mat,
  type View,
} from './model';

// ───────────────────────────── odmiany i skróty ─────────────────────────────

export const pozycji = (n: number): string => fmtCount(n, 'pozycja', 'pozycje', 'pozycji');
export const odchylen = (n: number): string => fmtCount(n, 'odchylenie', 'odchylenia', 'odchyleń');
export const glitchy = (n: number): string => fmtCount(n, 'glitch', 'glitche', 'glitchy');
/** Metry: „1,20 m”. */
export const m2 = (x: number): string => `${fmtFixed(x, 2)} m`;
export const m1 = (x: number): string => `${fmtFixed(x, 1)} m`;
export const f2 = (x: number): string => fmtFixed(x, 2);
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
export const pct1 = (x: number): string => fmtPct(x, 1);
/** Poziom elipsoidy w procentach („95%”). */
export const P95 = fmtPct(LEVEL, 0);
export const wymiarow = (n: number): string => fmtCount(n, 'wymiar', 'wymiary', 'wymiarów');

// ───────────────────────────── kamera ─────────────────────────────

export const TARGET: Vec3 = [-7, 1.6, -4];
const ROOM = zoneBox('warsztat');
const FOV = 24;
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Odległość kamery: z bliska przy widokach poziomych (chmura większa), z daleka z góry i z ukosa (widać cały Warsztat). */
export const distOf = (v: View): number => (v.el > 10 ? 22 : 15);

export function cameraFor(v: View, dist: number = distOf(v), orbit = true): CameraSpec {
  const a = rad(v.az);
  const e = rad(v.el);
  return {
    mode: 'persp',
    position: [TARGET[0] + dist * Math.sin(a) * Math.cos(e), TARGET[1] + dist * Math.sin(e), TARGET[2] + dist * Math.cos(a) * Math.cos(e)],
    target: TARGET,
    fov: FOV,
    viewWidth: 6,
    orbit,
  };
}

/** Kamera pośrednia między dwoma widokami (kąt, wysokość i odległość po prostej). */
export function cameraBetween(a: View, b: View, p: number, orbit = true): CameraSpec {
  const k = (x: number, y: number): number => x + (y - x) * p;
  return cameraFor({ az: k(a.az, b.az), el: k(a.el, b.el) }, k(distOf(a), distOf(b)), orbit);
}

// ───────────────────────────── elementy stałe ─────────────────────────────

const [X0, Y0, Z0] = ROOM.min;
const [X1, Y1, Z1] = ROOM.max;

function loopOf(y: number): Vec3[] {
  return [[X0, y, Z0], [X1, y, Z0], [X1, y, Z1], [X0, y, Z1], [X0, y, Z0]];
}
const ROOM_LINES: LineSeries[] = [
  { key: 'dol', points: loopOf(Y0), color: 'grid', width: 1.5 },
  { key: 'gora', points: loopOf(Y1), color: 'grid', width: 1.5 },
  ...([[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]] as const).map(([x, z], i): LineSeries => ({ key: `slup${i}`, points: [[x, Y0, z], [x, Y1, z]], color: 'grid', width: 1.5 })),
];

/** Stół: obrys blatu (3,6 × 0,9 m na wysokości 0,75 m) obrócony jak główna oś chmury i cztery nogi. */
const TABLE_LINES: LineSeries[] = (() => {
  const a = rad(TABLE_ANGLE);
  const u: [number, number] = [Math.cos(a), Math.sin(a)];
  const w: [number, number] = [-u[1], u[0]];
  const L = 1.8;
  const W = 0.45;
  const H = 0.75;
  const corner = (s: number, t: number, y: number): Vec3 => [MU[0] + s * L * u[0] + t * W * w[0], y, MU[2] + s * L * u[1] + t * W * w[1]];
  const cs: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  return [
    { key: 'blat', points: [...cs, cs[0]].map(([s, t]) => corner(s, t, H)), color: 'muted', width: 2 },
    ...cs.map(([s, t], i): LineSeries => ({ key: `noga${i}`, points: [corner(s, t, 0.02), corner(s, t, H)], color: 'muted', width: 1.5 })),
  ];
})();

// ───────────────────────────── pozycje, cienie, dzwony ─────────────────────────────

const INFO = new WeakMap<readonly Vec3[], string[]>();
function infoOf(pts: readonly Vec3[]): string[] {
  let v = INFO.get(pts);
  if (!v) {
    v = pts.map((p, i) => `pozycja ${i + 1}: (${fmtFixed(p[0], 2)}; ${fmtFixed(p[1], 2)}; ${fmtFixed(p[2], 2)}) m`);
    INFO.set(pts, v);
  }
  return v;
}

export interface Cloud {
  pts: readonly Vec3[];
  /** Numery pozycji do wyróżnienia na pomarańczowo (oznaczone regułą, pas przekroju). */
  hot?: ReadonlySet<number>;
  hotTag?: string;
  size?: number;
  /** Opisy po najechaniu: tylko dla niewielkich chmur i niezmieniających się klatek. */
  info?: boolean;
}

function ballItems(c: Cloud): BlockItem[] {
  const size = c.size ?? 0.08;
  const info = c.info === false || c.pts.length > 1000 ? null : infoOf(c.pts);
  return c.pts.map((p, i) => {
    const hot = c.hot?.has(i) ?? false;
    return { key: `p${i}`, pos: p, size, color: hot ? 'orange' : 'blue', tags: [hot ? (c.hotTag ?? 'oznaczone') : 'pozycje'], ...(info ? { info: info[i] } : {}) };
  });
}

/** Cienie chmury na trzech ścianach: tylnej (x–y), bocznej (y–z) i podłodze (x–z). `p` — krycie 0…1. */
function shadowActors(pts: readonly Vec3[], p: number): ActorSpec[] {
  const dot = (key: string, at: Vec3): BlockItem => ({ key, pos: at, size: 0.045, color: 'muted', opacity: 0.75 * p });
  const on = p > 0;
  return [
    { kind: 'blocks', id: 'cien-tyl', shape: 'sphere', items: on ? pts.map((q, i) => dot(`t${i}`, [q[0], q[1], Z0 + 0.02])) : [] },
    { kind: 'blocks', id: 'cien-bok', shape: 'sphere', items: on ? pts.map((q, i) => dot(`b${i}`, [X0 + 0.02, q[1], q[2]])) : [] },
    { kind: 'blocks', id: 'cien-podloga', shape: 'sphere', items: on ? pts.map((q, i) => dot(`d${i}`, [q[0], Y0 + 0.02, q[2]])) : [] },
  ];
}

const BELL_H = 0.55;
const bellAt = (v: number, mean: number, sd: number): number => BELL_H * Math.exp(-0.5 * ((v - mean) / sd) ** 2);
/** Dzwony brzegowe (zwykły dzwon każdej współrzędnej) wzdłuż krawędzi ścian: x na tylnej, z na bocznej, y na bocznej przy tylnej krawędzi. */
function bellSeries(mean: Vec3, sd: Vec3): LineSeries[] {
  const grid = (c: number, s: number): number[] => Array.from({ length: 49 }, (_, i) => c + (-3 + (6 * i) / 48) * s);
  return [
    { key: 'dzwon-x', points: grid(mean[0], sd[0]).map((x): Vec3 => [x, Y0 + bellAt(x, mean[0], sd[0]), Z0 + 0.03]), color: 'ink', width: 2 },
    { key: 'dzwon-y', points: grid(mean[1], sd[1]).map((y): Vec3 => [X0 + 0.03, y, Z0 + bellAt(y, mean[1], sd[1])]), color: 'ink', width: 2 },
    { key: 'dzwon-z', points: grid(mean[2], sd[2]).map((z): Vec3 => [X0 + 0.03, Y0 + bellAt(z, mean[2], sd[2]), z]), color: 'ink', width: 2 },
  ];
}

// ───────────────────────────── elipsoidy, pudełko, rzut ─────────────────────────────

export interface EllSpec {
  key: string;
  center: Vec3;
  cov: Mat;
  radius: number;
  color: Color;
  dashed?: boolean;
  width?: number;
}

const loop = (c: Vec3, u: Vec3, v: Vec3, ru: number, rv: number, n = 72): Vec3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    return [0, 1, 2].map((k) => c[k] + u[k] * ru * Math.cos(t) + v[k] * rv * Math.sin(t)) as Vec3;
  });

/** Elipsoida jako trzy elipsy w płaszczyznach par osi głównych. */
export function ellipsoidSeries(e: EllSpec): LineSeries[] {
  const ax = ellipsoidAxes(e.cov, e.radius);
  const pairs: Array<[number, number]> = [[0, 1], [0, 2], [1, 2]];
  return pairs.map(([i, j], k) => ({ key: `${e.key}${k}`, points: loop(e.center, ax[i].dir, ax[j].dir, ax[i].half, ax[j].half), color: e.color, width: e.width ?? 2, dashed: e.dashed, tags: [e.key] }));
}

/** Elipsa na podłodze (krok 1): kowariancja x–z, promień w odchyleniach. */
export function floorEllipse(key: string, center: [number, number], cxx: number, cxz: number, czz: number, radius: number, color: Color): LineSeries {
  const { values, vectors } = symmetricEigen([[cxx, cxz], [cxz, czz]]);
  const u: Vec3 = [vectors[0][0], 0, vectors[0][1]];
  const v: Vec3 = [vectors[1][0], 0, vectors[1][1]];
  return { key, points: loop([center[0], 0.03, center[1]], u, v, radius * Math.sqrt(values[0]), radius * Math.sqrt(values[1])), color, width: 2.5 };
}

/** Pudełko reguły osi: środek ± K_RULE odchyleń na każdej osi (12 krawędzi w 6 liniach). */
export function ruleBox(mean: readonly number[], sd: readonly number[], key = 'regula'): LineSeries[] {
  const lo = [0, 1, 2].map((k) => mean[k] - K_RULE * sd[k]);
  const hi = [0, 1, 2].map((k) => mean[k] + K_RULE * sd[k]);
  const ring = (y: number): Vec3[] => [[lo[0], y, lo[2]], [hi[0], y, lo[2]], [hi[0], y, hi[2]], [lo[0], y, hi[2]], [lo[0], y, lo[2]]];
  const posts = ([[lo[0], lo[2]], [hi[0], lo[2]], [hi[0], hi[2]], [lo[0], hi[2]]] as const).map(([x, z], i): LineSeries => ({ key: `${key}-s${i}`, points: [[x, lo[1], z], [x, hi[1], z]], color: 'muted', width: 1.5, dashed: true }));
  return [
    { key: `${key}-d`, points: ring(lo[1]), color: 'muted', width: 1.5, dashed: true },
    { key: `${key}-g`, points: ring(hi[1]), color: 'muted', width: 1.5, dashed: true },
    ...posts,
  ];
}

// ───────────────────────────── scena 3D ─────────────────────────────

export interface Scene3 {
  camera: CameraSpec;
  cloud: Cloud;
  /** Krycie cieni 0…1 (0 = brak). */
  shadow?: number;
  ellipsoids?: EllSpec[];
  floorEll?: LineSeries[];
  rule?: LineSeries[];
  glitch?: Vec3 | null;
  /** Skupisko glitchów: punkty i które z nich mają zapaloną lampkę. */
  cluster?: { pts: readonly Vec3[]; lit: readonly boolean[] } | null;
  along?: Vec3 | null;
  center?: Vec3 | null;
  bells?: { mean: Vec3; sd: Vec3 } | null;
  slice?: { x: number; zMean: number; zSd: number } | null;
  proj?: { cov: Mat; view: View } | null;
  overlays?: OverlaySpec[];
  caption?: string;
  labels?: LabelItem[];
}

export function buildScene3(o: Scene3): SceneSpec {
  const p = o.shadow ?? 0;
  const slice = o.slice;
  const labels: LabelItem[] = [...(o.labels ?? [])];
  if (o.glitch) labels.push({ key: 'glitch', pos: o.glitch, text: 'glitch', style: 'value', color: 'orange', anchor: 'top' });
  if (o.along) labels.push({ key: 'wzdluz', pos: o.along, text: 'wzdłuż stołu', style: 'normal', color: 'ink', anchor: 'bottom' });
  const glitchItems: BlockItem[] = [];
  if (o.glitch) glitchItems.push({ key: 'glitch', pos: o.glitch, size: 0.17, color: 'orange', glow: true, tags: ['glitch'], info: 'glitch: kamera wpadła tam, gdzie nikt nie stoi' });
  (o.cluster?.pts ?? []).forEach((q, i) => glitchItems.push({ key: `k${i}`, pos: q, size: 0.1, color: 'orange', glow: o.cluster!.lit[i], tags: ['skupisko'] }));
  const sliceSeries: LineSeries[] = slice
    ? [
        { key: 'sr', points: [[slice.x, 0.8, slice.zMean], [slice.x, 2.4, slice.zMean]], color: 'accent', width: 3, tags: ['przekroj'] },
        { key: 'sd1', points: [[slice.x, 0.8, slice.zMean - slice.zSd], [slice.x, 2.4, slice.zMean - slice.zSd]], color: 'muted', width: 2, dashed: true, tags: ['przekroj'] },
        { key: 'sd2', points: [[slice.x, 0.8, slice.zMean + slice.zSd], [slice.x, 2.4, slice.zMean + slice.zSd]], color: 'muted', width: 2, dashed: true, tags: ['przekroj'] },
      ]
    : [];
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [(X0 + X1) / 2, Y0, (Z0 + Z1) / 2], size: [X1 - X0, Z1 - Z0], normal: 'y', color: 'floor', opacity: 0.55, outline: true },
    { kind: 'lines', id: 'pokoj', series: ROOM_LINES },
    { kind: 'lines', id: 'stol', series: TABLE_LINES },
    ...shadowActors(o.cloud.pts, p),
    { kind: 'lines', id: 'dzwony', series: p > 0 && o.bells ? bellSeries(o.bells.mean, o.bells.sd) : [] },
    { kind: 'plane', id: 'przekroj', center: [slice?.x ?? TARGET[0], 1.5, TARGET[2]], size: [Z1 - Z0, Y1 - Y0], normal: 'x', color: 'accent', opacity: slice ? 0.1 : 0 },
    { kind: 'lines', id: 'przekroj-linie', series: sliceSeries },
    { kind: 'blocks', id: 'pozycje', shape: 'sphere', items: ballItems(o.cloud) },
    { kind: 'blocks', id: 'glitch', shape: 'sphere', items: glitchItems, glowMinSize: 0.12 },
    { kind: 'blocks', id: 'wzdluz', shape: 'sphere', items: o.along ? [{ key: 'wz', pos: o.along, size: 0.14, color: 'blue', tags: ['wzdluz'], info: 'punkt wzdłuż stołu' }] : [] },
    { kind: 'blocks', id: 'srodek', shape: 'sphere', items: o.center ? [{ key: 'srodek', pos: o.center, size: 0.15, color: 'accent', tags: ['srodek'], info: 'środek ciężkości chmury' }] : [] },
    { kind: 'lines', id: 'elipsoidy', series: [...(o.ellipsoids ?? []).flatMap(ellipsoidSeries), ...(o.floorEll ?? [])] },
    { kind: 'lines', id: 'regula', series: o.rule ?? [] },
    {
      kind: 'lines',
      id: 'rzut',
      series: o.proj ? [{ key: 'rzut', points: projectionEllipse(o.proj.cov, o.proj.view, TARGET), color: 'accent', width: 3, tags: ['rzut'] }] : [],
    },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: o.camera, actors, ...(o.overlays ? { overlays: o.overlays } : {}), ...(o.caption ? { caption: o.caption } : {}) };
}

// ───────────────────────────── tabele (panele) ─────────────────────────────

/** Dziewięć liczb opisujących chmurę: środek, odchylenie i korelacje każdej osi. */
export function paramTable(cov: Mat): OverlaySpec {
  const names = ['x', 'y', 'z'];
  const sd = [0, 1, 2].map((i) => Math.sqrt(cov[i][i]));
  return {
    kind: 'table',
    id: 'parametry',
    title: 'Opis chmury',
    placement: 'corner',
    columns: ['środek [m]', 'odchylenie [m]', 'korelacja z x', 'z y', 'z z'],
    rows: names.map((n, i) => ({
      header: n,
      cells: [
        { text: fmtNum(MU[i], 2) },
        { text: fmtNum(sd[i], 2) },
        ...[0, 1, 2].map((j) => ({ text: fmtFixed(cov[i][j] / (sd[i] * sd[j]), 2), strong: i !== j })),
      ],
    })),
  };
}

/** Elipsoida „2 odchylenia” i granica 95% w jednym, dwóch i trzech wymiarach. */
export function coverageTable(): OverlaySpec {
  const dims: Array<[number, string, number]> = [[1, wymiarow(1), R95_1], [2, wymiarow(2), R95_2], [3, wymiarow(3), R95_3]];
  return {
    kind: 'table',
    id: 'pokrycie',
    title: 'Ile chmury obejmuje elipsoida',
    placement: 'corner',
    columns: [`wewnątrz ${K_RULE} odchyleń`, `granica ${P95}`],
    rows: dims.map(([d, name, r]) => ({ header: name, cells: [{ text: fmtPct(insideShare(d), 1), strong: d === 3 }, { text: fmtFixed(r, 2), strong: d === 3 }] })),
  };
}

/** Dwie reguły wobec glitcha, punktu wzdłuż stołu i zwykłych pozycji. */
export function rulesTable(flags: { glitchAxis: boolean; glitchDist: boolean; alongAxis: boolean; alongDist: boolean; ordAxis: string; ordDist: string }): OverlaySpec {
  const yn = (b: boolean): string => (b ? 'oznaczony' : 'przepuszczony');
  return {
    kind: 'table',
    id: 'reguly',
    title: 'Dwie reguły',
    placement: 'corner',
    columns: ['glitch', 'wzdłuż stołu', 'zwykłe pozycje'],
    rows: [
      { header: 'reguła osi', cells: [{ text: yn(flags.glitchAxis), strong: !flags.glitchAxis }, { text: yn(flags.alongAxis) }, { text: flags.ordAxis }] },
      { header: 'odległość', cells: [{ text: yn(flags.glitchDist) }, { text: yn(flags.alongDist) }, { text: flags.ordDist }] },
    ],
  };
}

// ───────────────────────────── scena płaska (pułapki, zadania) ─────────────────────────────

export interface Mark {
  key: string;
  at: [number, number];
  color: Color;
  size: number;
  glow?: boolean;
  label?: string;
  anchor?: LabelItem['anchor'];
}
export interface Flat {
  cx: number;
  cz: number;
  viewHeight: number;
  viewWidth: number;
  pts: readonly Vec3[];
  size?: number;
  /** Numery pozycji na pomarańczowo. */
  hot?: ReadonlySet<number>;
  /** Elipsy: środek (x, z), kowariancja x–z, promień. */
  ellipses?: Array<{ key: string; center: [number, number]; cxx: number; cxz: number; czz: number; radius: number; color: Color; dashed?: boolean }>;
  marks?: Mark[];
  lines?: Array<{ key: string; a: [number, number]; b: [number, number]; color: Color; dashed?: boolean; width?: number }>;
  /** Prostokąt Warsztatu / Galerii: x0, z0, x1, z1. */
  frame?: [number, number, number, number];
  scale?: { at: [number, number] };
  labels?: LabelItem[];
  caption?: string;
}

export function flatScene(o: Flat): SceneSpec {
  const X = (x: number): number => x - o.cx;
  const Y = (z: number): number => o.cz - z;
  const at = (x: number, z: number): Vec3 => [X(x), Y(z), 0];
  const size = o.size ?? 0.08;
  const marks = o.marks ?? [];
  const labels: LabelItem[] = [...(o.labels ?? [])];
  for (const k of marks) if (k.label) labels.push({ key: `m-${k.key}`, pos: at(k.at[0], k.at[1]), text: k.label, style: 'value', color: k.color === 'orange' ? 'orange' : 'ink', anchor: k.anchor ?? 'top' });
  if (o.scale) {
    const [sx, sz] = o.scale.at;
    labels.push({ key: 'skala', pos: at(sx + 0.5, sz), text: '1 m', style: 'muted', anchor: 'top' });
  }
  const lineSeries: LineSeries[] = (o.lines ?? []).map((l) => ({ key: l.key, points: [at(l.a[0], l.a[1]), at(l.b[0], l.b[1])], color: l.color, width: l.width ?? 2, dashed: l.dashed }));
  if (o.scale) lineSeries.push({ key: 'skala', points: [at(o.scale.at[0], o.scale.at[1]), at(o.scale.at[0] + 1, o.scale.at[1])], color: 'ink', width: 3 });
  const ellSeries: LineSeries[] = (o.ellipses ?? []).map((e) => {
    const { values, vectors } = symmetricEigen([[e.cxx, e.cxz], [e.cxz, e.czz]]);
    const pts: Vec3[] = Array.from({ length: 73 }, (_, i) => {
      const t = (2 * Math.PI * i) / 72;
      const a = e.radius * Math.sqrt(values[0]) * Math.cos(t);
      const b = e.radius * Math.sqrt(values[1]) * Math.sin(t);
      return at(e.center[0] + a * vectors[0][0] + b * vectors[1][0], e.center[1] + a * vectors[0][1] + b * vectors[1][1]);
    });
    return { key: e.key, points: pts, color: e.color, width: 3, dashed: e.dashed };
  });
  const f = o.frame;
  const frameSeries: LineSeries[] = f ? [{ key: 'ramka', points: [at(f[0], f[1]), at(f[2], f[1]), at(f[2], f[3]), at(f[0], f[3]), at(f[0], f[1])], color: 'grid', width: 1.5 }] : [];
  const items: BlockItem[] = o.pts.map((q, i) => ({ key: `p${i}`, pos: at(q[0], q[2]), size, color: o.hot?.has(i) ? 'orange' : 'blue', tags: [o.hot?.has(i) ? 'oznaczone' : 'pozycje'] }));
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'ramka', series: frameSeries },
    { kind: 'blocks', id: 'pozycje', shape: 'sphere', items },
    { kind: 'lines', id: 'elipsy', series: ellSeries },
    { kind: 'lines', id: 'linie', series: lineSeries },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: marks.map((k) => ({ key: k.key, pos: at(k.at[0], k.at[1]), size: k.size, color: k.color, glow: k.glow, tags: [k.key] })), glowMinSize: 0.12 },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return {
    camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: o.viewHeight, viewWidth: o.viewWidth, orbit: false },
    actors,
    ...(o.caption ? { caption: o.caption } : {}),
  };
}
