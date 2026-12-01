/**
 * Lekcja 14.2 — obraz: chmura graczy w trzech osiach (kolejno osie cech i osie składowych), elipsoida rozrzutu,
 * strzałki składowych (1. pomarańczowa, 2. niebieska, 3. `muted`), cienie na płaszczyźnie, osypisko, przykład 2D
 * i płaskie wykresy słupkowe do pułapek i zadań. Wszystkie obrazy kroków mają ten sam komplet aktorów
 * (puste, gdy niepotrzebne), więc nic nie znika skokiem.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, ColorRole, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { CORR, FEATURES, N2D, PAIR_NAMES, PLAYER_Z, SEG, rotate, rotationAt, spread2d, type Analysis, type Plane2D, type Shown } from './model';

// ───────────────────────────── teksty ─────────────────────────────

export const graczy = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
/** Odsetek już zaokrąglony do jednego miejsca (liczba w procentach) → „73,5%”. */
export const pct1 = (x: number): string => `${fmtFixed(x, 1)}%`;
export const c2 = (x: number): string => fmtFixed(x, 2);
export const skladowych = (k: number): string => `${fmtInt(k)} ${plural(k, 'składowa', 'składowe', 'składowych')}`;
/** „(1,5; 1,0; 0,5)”. */
export const PLAYER_TEXT = `(${PLAYER_Z.map((x) => fmtFixed(x, 1)).join('; ')})`;
export const COMP_COLOR: ColorRole[] = ['orange', 'blue', 'muted'];
const COMP_LABEL_COLOR: ColorRole[] = ['orange', 'blue', 'neutral'];
const compTag = (k: number): string => `sk${k + 1}`;

// ───────────────────────────── kamery ─────────────────────────────

/** Półdługości osi: w osiach cech i w osiach składowych (oś pozioma dłuższa, bo chmura jest wydłużona wzdłuż 1. składowej). */
const AX_FEAT = [4, 4, 4], AX_COMP = [5, 3.2, 3];
/** Widok z ukosa, obracanie włączone. */
export const CAM_3D: CameraSpec = { mode: 'persp', position: [9.9, 7.65, 12.6], target: [0, 0, 0], fov: 34, viewWidth: 11.6, orbit: true };
/** To samo, z miejscem pod chmurą na osypisko. */
export const CAM_CHART: CameraSpec = { mode: 'persp', position: [11, 6.7, 14], target: [0, -1.8, 0], fov: 34, viewWidth: 13, orbit: true };
export const CAM_2D: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 9, viewWidth: 9 };
/** Płaski rzut chmury (pułapki i zadania). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [11, 8.5, 14], target: [0, 0, 0], viewHeight: 13, viewWidth: 13 };
const A2 = 3.6;

// ───────────────────────────── komplet aktorów ─────────────────────────────

const empty: Record<string, () => ActorSpec> = {
  plaszczyzna: () => ({ kind: 'plane', id: 'plaszczyzna', center: [0, 0, 0], size: [10, 6], normal: 'z', color: 'blueSoft', opacity: 0 }),
  'os-x': () => ({ kind: 'axis', id: 'os-x', from: [-1, 0, 0], to: [1, 0, 0], ticks: [], opacity: 0 }),
  'os-y': () => ({ kind: 'axis', id: 'os-y', from: [0, -1, 0], to: [0, 1, 0], ticks: [], tickDir: [-1, 0, 0], opacity: 0 }),
  'os-z': () => ({ kind: 'axis', id: 'os-z', from: [0, 0, -1], to: [0, 0, 1], ticks: [], tickDir: [-1, 0, 0], opacity: 0 }),
  gracze: () => ({ kind: 'blocks', id: 'gracze', shape: 'sphere', items: [] }),
  cienie: () => ({ kind: 'blocks', id: 'cienie', shape: 'sphere', items: [] }),
  groty: () => ({ kind: 'blocks', id: 'groty', shape: 'sphere', items: [] }),
  slupki: () => ({ kind: 'blocks', id: 'slupki', shape: 'box', items: [] }),
  'gracz-g': () => ({ kind: 'blocks', id: 'gracz-g', shape: 'sphere', items: [] }),
  punkty2d: () => ({ kind: 'blocks', id: 'punkty2d', shape: 'sphere', items: [] }),
  cienie2d: () => ({ kind: 'blocks', id: 'cienie2d', shape: 'sphere', items: [] }),
  elipsoida: () => ({ kind: 'lines', id: 'elipsoida', series: [] }),
  strzalki: () => ({ kind: 'lines', id: 'strzalki', series: [] }),
  odcinki: () => ({ kind: 'lines', id: 'odcinki', series: [] }),
  'rozrzut-cech': () => ({ kind: 'lines', id: 'rozrzut-cech', series: [] }),
  'osypisko-linia': () => ({ kind: 'lines', id: 'osypisko-linia', series: [] }),
  'gracz-linie': () => ({ kind: 'lines', id: 'gracz-linie', series: [] }),
  prosta2d: () => ({ kind: 'lines', id: 'prosta2d', series: [] }),
  odcinki2d: () => ({ kind: 'lines', id: 'odcinki2d', series: [] }),
  podpisy: () => ({ kind: 'labels', id: 'podpisy', items: [] }),
};
/** Wszystkie aktory (te nieopisane — puste) w stałej kolejności. */
const full = (given: ActorSpec[]): ActorSpec[] => {
  const byId = new Map(given.map((a) => [a.id, a]));
  return Object.keys(empty).map((id) => byId.get(id) ?? empty[id]());
};

const ticksFor = (half: number): Array<{ t: number }> => Array.from({ length: 2 * Math.floor(half) + 1 }, (_, i) => ({ t: (i - Math.floor(half) + half) / (2 * half) }));

// ───────────────────────────── słupki (osypisko i wykresy płaskie) ─────────────────────────────

export interface BarSpec { key: string; x: number; value: number; color: ColorRole; name: string; text: string; opacity?: number; tags?: string[]; info?: string }
interface Geom { y0: number; z: number; unit: number; width: number }

const barItems = (bars: readonly BarSpec[], g: Geom): BlockItem[] => bars.map((b) => {
  const h = Math.max(0.001, b.value * g.unit);
  return { key: b.key, pos: [b.x, g.y0 + h / 2, g.z], size: [g.width, h, 0.3], color: b.color, opacity: b.opacity ?? 1, tags: b.tags, info: b.info };
});
const barLabels = (bars: readonly BarSpec[], g: Geom, prefix: string): LabelItem[] => bars.flatMap((b) => [
  { key: `${prefix}-w-${b.key}`, pos: [b.x, g.y0 + Math.max(0.001, b.value * g.unit) + 0.12, g.z] as Vec3, text: b.text, style: 'value' as const, anchor: 'bottom' as const, opacity: b.opacity ?? 1 },
  { key: `${prefix}-n-${b.key}`, pos: [b.x, g.y0 - 0.15, g.z] as Vec3, text: b.name, style: 'muted' as const, anchor: 'top' as const },
]);

// ───────────────────────────── geometria chmury ─────────────────────────────

const RAD = 2;
const LOOP = 48;
const SCREE: Geom = { y0: -7, z: 2, unit: 3, width: 0.9 };
const SCREE_X = [-4, -2.6, -1.2];

interface PlayerMark { text: string }
export interface CloudOpts {
  a: Analysis;
  /** Obrót: 0 = osie cech, 1 = osie składowych. */
  t?: number;
  ellipsoid?: number;
  arrows?: number;
  /** Krok 2: odcinki ±1 odchylenie na osiach cech. */
  spread?: boolean;
  chart?: { share: readonly number[] } | null;
  /** Ile składowych zostawiamy (jasne słupki); reszta przygasa. */
  keep?: number | null;
  shadow?: { k: number; p: number } | null;
  player?: PlayerMark | null;
  overlays?: OverlaySpec[];
  caption: string;
  camera?: CameraSpec;
  /** Skala kulek (do wykresów płaskich). */
  ball?: number;
}

const loop = (u: number[], v: number[], ru: number, rv: number, m: number[][]): Vec3[] => Array.from({ length: LOOP + 1 }, (_, i) => {
  const th = (2 * Math.PI * i) / LOOP, c = Math.cos(th), s = Math.sin(th);
  return rotate(m, [0, 1, 2].map((j) => u[j] * ru * c + v[j] * rv * s));
});

export function cloudScene(o: CloudOpts): SceneSpec {
  const { a } = o, t = o.t ?? 1, m = rotationAt(a.vectors, t), n = a.pts.length;
  const sh = o.shadow, k = sh?.k ?? 3, p = sh ? sh.p : 0, fadeS = Math.min(1, p * 4) * (k < 3 ? 1 : 0);
  const pos: Vec3[] = a.pts.map((q) => rotate(m, q));
  const feat = Math.max(0, Math.min(1, 1 - 2 * t)), comp = Math.max(0, Math.min(1, 2 * t - 1));
  const ball = o.ball ?? 0.11;
  const L = AX_FEAT.map((f, i) => f + (AX_COMP[i] - f) * t);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [-L[0], 0, 0], to: [L[0], 0, 0], ticks: ticksFor(L[0]), tickDir: [0, -1, 0] },
    { kind: 'axis', id: 'os-y', from: [0, -L[1], 0], to: [0, L[1], 0], ticks: ticksFor(L[1]), tickDir: [-1, 0, 0] },
    { kind: 'axis', id: 'os-z', from: [0, 0, -L[2]], to: [0, 0, L[2]], ticks: ticksFor(L[2]), tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: 'gracze', shape: 'sphere', items: pos.map((q, i) => ({ key: `g${i}`, pos: q, size: ball, color: 'neutral', opacity: 0.8, tags: ['gracze'] })) },
  ];
  // elipsoida rozrzutu: trzy elipsy w płaszczyznach par osi, półosie = RAD × pierwiastek z rozrzutu składowej
  const half = a.values.map((v) => RAD * Math.sqrt(Math.max(0, v)) * a.scale);
  const pairs: Array<[number, number]> = [[0, 1], [0, 2], [1, 2]];
  actors.push({ kind: 'lines', id: 'elipsoida', series: pairs.map(([i, j], s): LineSeries => ({ key: `e${s}`, points: loop(a.vectors[i], a.vectors[j], half[i], half[j], m), color: 'blueSoft', width: 2, opacity: 0.8 * (o.ellipsoid ?? 1) })) });
  const tips: Vec3[] = a.vectors.map((v, i) => rotate(m, v.map((x) => x * half[i])));
  actors.push(
    { kind: 'lines', id: 'strzalki', series: tips.map((tip, i): LineSeries => ({ key: `a${i}`, points: [[0, 0, 0], tip], color: COMP_COLOR[i], width: 4, opacity: o.arrows ?? 0, tags: [compTag(i)] })) },
    { kind: 'blocks', id: 'groty', shape: 'sphere', items: tips.map((tip, i) => ({ key: `t${i}`, pos: tip, size: 0.22, color: COMP_COLOR[i], opacity: o.arrows ?? 0, tags: [compTag(i)], info: `${i + 1}. składowa` })) },
  );
  if (o.spread) {
    actors.push({ kind: 'lines', id: 'rozrzut-cech', series: [0, 1, 2].map((i): LineSeries => ({ key: `r${i}`, points: [0, 1].map((e) => [0, 1, 2].map((j) => (j === i ? (e ? 1 : -1) * a.scale : 0)) as Vec3), color: 'accent', width: 5, tags: ['rozrzut'] })) });
  }
  // osypisko
  const labels: LabelItem[] = [];
  const axisEnds: Array<[Vec3, 'left' | 'bottom']> = [[[L[0] - 0.2, 0.1, 0], 'bottom'], [[0, L[1] + 0.4, 0], 'bottom'], [[0, 0, L[2] + 0.3], 'left']];
  axisEnds.forEach(([at, anchor], i) => {
    labels.push(
      { key: `of${i}`, pos: at, text: FEATURES[i].label, style: 'muted', anchor, opacity: feat },
      { key: `op${i}`, pos: at, text: `${i + 1}. składowa`, style: 'value', color: COMP_LABEL_COLOR[i], anchor, opacity: comp },
    );
  });
  if (o.chart) {
    const s = o.chart;
    const bars: BarSpec[] = [0, 1, 2].map((i) => ({
      key: `b${i}`, x: SCREE_X[i], value: s.share[i] / 100, color: COMP_COLOR[i], name: `${i + 1}.`, text: pct1(s.share[i]),
      opacity: o.keep == null || i < o.keep ? 1 : 0.35, tags: [compTag(i)], info: `${i + 1}. składowa: ${pct1(s.share[i])} rozrzutu`,
    }));
    actors.push(
      { kind: 'blocks', id: 'slupki', shape: 'box', items: barItems(bars, SCREE) },
      { kind: 'lines', id: 'osypisko-linia', series: [
        { key: 'baza', points: [[SCREE_X[0] - 0.8, SCREE.y0, SCREE.z], [SCREE_X[2] + 0.8, SCREE.y0, SCREE.z]], color: 'muted', width: 2 },
        { key: 'opadanie', points: bars.map((b): Vec3 => [b.x, SCREE.y0 + b.value * SCREE.unit, SCREE.z]), color: 'ink', width: 2, dashed: true, opacity: 0.6 },
      ] },
    );
    labels.push(...barLabels(bars, SCREE, 'osyp'), { key: 'osyp-tytul', pos: [(SCREE_X[0] + SCREE_X[2]) / 2, SCREE.y0 - 1.7, SCREE.z], text: 'osypisko: udział rozrzutu', style: 'muted', anchor: 'top' });
  }
  // cienie
  if (sh) {
    const ease = sh.p;
    const shadowPos = (q: Vec3): Vec3 => [q[0], k >= 2 ? q[1] : 0, k >= 3 ? q[2] : 0];
    const sp: Vec3[] = pos.map((q) => { const s2 = shadowPos(q); return [q[0] + (s2[0] - q[0]) * ease, q[1] + (s2[1] - q[1]) * ease, q[2] + (s2[2] - q[2]) * ease]; });
    actors.push(
      { kind: 'blocks', id: 'cienie', shape: 'sphere', items: sp.map((q, i) => ({ key: `c${i}`, pos: q, size: 0.08, color: 'muted', opacity: 0.7 * fadeS, tags: ['cienie'] })) },
      { kind: 'lines', id: 'odcinki', series: Array.from({ length: SEG }, (_, j): LineSeries => {
        const i = Math.floor((j * n) / SEG);
        return { key: `o${j}`, points: [pos[i], sp[i]], color: 'ink', width: 1.5, opacity: 0.55 * fadeS, tags: ['cienie'] };
      }) },
      { kind: 'plane', id: 'plaszczyzna', center: [0, 0, 0], size: [2 * AX_COMP[0] + 1, 2 * AX_COMP[1]], normal: 'z', color: 'blueSoft', opacity: k === 2 ? 0.14 * Math.min(1, p * 2) : 0, outline: true },
    );
  }
  // gracz z kroku 6
  if (o.player) {
    const g = rotate(a.vectors, PLAYER_Z.map((x) => x * a.scale));
    const below = g[1] <= 0;
    actors.push(
      { kind: 'blocks', id: 'gracz-g', shape: 'sphere', items: [{ key: 'G', pos: g, size: 0.24, color: 'highlight', tags: ['gracz'], info: `gracz z wynikami z ${PLAYER_TEXT}` }] },
      { kind: 'lines', id: 'gracz-linie', series: [{ key: 'rzut', points: [g, [g[0], 0, 0]], color: 'ink', width: 2, dashed: true, tags: ['gracz'] }] },
    );
    labels.push(
      { key: 'G', pos: g, text: `gracz ${PLAYER_TEXT}`, style: 'normal', anchor: below ? 'top' : 'bottom', tags: ['gracz'] },
      { key: 'Gw', pos: [g[0], 0, 0], text: o.player.text, style: 'value', anchor: below ? 'bottom' : 'top', color: 'orange', tags: ['gracz'] },
    );
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: o.camera ?? (o.chart ? CAM_CHART : CAM_3D), actors: full(actors), overlays: o.overlays ?? [], caption: o.caption };
}

// ───────────────────────────── przykład 2D (krok 3) ─────────────────────────────

/** Prosta przez środek pod kątem `deg`; kulki rzucają na nią cienie; `deg` może być ułamkiem (animacja). */
export function planeScene(d: Plane2D, deg: number, caption: string): SceneSpec {
  const rad = (deg * Math.PI) / 180, u: Vec3 = [Math.cos(rad), Math.sin(rad), 0], w: Vec3 = [-u[1], u[0], 0];
  const foot = (q: readonly [number, number]): Vec3 => { const s = q[0] * u[0] + q[1] * u[1]; return [s * u[0], s * u[1], 0.02]; };
  const step = Math.max(1, Math.floor(N2D / 40));
  const shown = d.pts.filter((_, i) => i % step === 0).slice(0, 40);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [-A2, 0, 0], to: [A2, 0, 0], ticks: ticksFor(3), tickDir: [0, -1, 0] },
    { kind: 'axis', id: 'os-y', from: [0, -A2, 0], to: [0, A2, 0], ticks: ticksFor(3), tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: 'punkty2d', shape: 'sphere', items: d.pts.map((q, i) => ({ key: `q${i}`, pos: [q[0], q[1], 0] as Vec3, size: 0.12, color: 'neutral', opacity: 0.8, tags: ['gracze'] })) },
    { kind: 'blocks', id: 'cienie2d', shape: 'sphere', items: d.pts.map((q, i) => ({ key: `c${i}`, pos: foot(q), size: 0.1, color: 'orange', opacity: 0.85, tags: ['cienie'] })) },
    { kind: 'lines', id: 'odcinki2d', series: shown.map((q, i): LineSeries => ({ key: `l${i}`, points: [[q[0], q[1], 0], foot(q)], color: 'muted', width: 1, opacity: 0.6 })) },
    { kind: 'lines', id: 'prosta2d', series: [
      { key: 'prosta', points: [[-u[0] * 4.4, -u[1] * 4.4, 0.03], [u[0] * 4.4, u[1] * 4.4, 0.03]], color: 'orange', width: 3, tags: ['prosta'] },
      { key: 'prostopadla', points: [[-w[0] * 3.2, -w[1] * 3.2, 0.03], [w[0] * 3.2, w[1] * 3.2, 0.03]], color: 'blue', width: 2, dashed: true, opacity: 0.7, tags: ['prosta'] },
    ] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'x', pos: [A2 + 0.2, 0, 0], text: 'sesje', style: 'muted', anchor: 'left' },
      { key: 'y', pos: [0, A2 + 0.2, 0], text: 'minuty', style: 'muted', anchor: 'bottom' },
    ] },
  ];
  return { camera: CAM_2D, actors: full(actors), caption };
}

/** Rozrzut cieni w kącie `deg` jako liczba z dwoma miejscami (do podpisu). */
export const spreadText = (d: Plane2D, deg: number): string => fmtFixed(spread2d(d.pts, deg), 2);

// ───────────────────────────── panele ─────────────────────────────

export function corrTable(a: Analysis): OverlaySpec {
  const at = [[0, 1], [0, 2], [1, 2]];
  return {
    kind: 'table', id: 'korelacje', placement: 'corner', title: 'Korelacje cech', columns: ['w próbie', 'naprawdę'],
    rows: PAIR_NAMES.map((name, i) => ({ header: name, cells: [{ text: c2(a.sampleCorr[at[i][0]][at[i][1]]) }, { text: fmtNum(CORR[i]) }] })),
  };
}

export function spreadTable(): OverlaySpec {
  return {
    kind: 'table', id: 'rozrzut', placement: 'corner', title: 'Rozrzut po standaryzacji', columns: ['rozrzut'],
    rows: [...FEATURES.map((f) => ({ header: f.label, cells: [{ text: '1' }] })), { header: 'całość', cells: [{ text: fmtInt(FEATURES.length), strong: true }] }],
  };
}

export function screeTable(s: Shown): OverlaySpec {
  return {
    kind: 'table', id: 'skladowe', placement: 'corner', title: 'Składowe', columns: ['rozrzut', 'udział', 'narastająco'],
    rows: [0, 1, 2].map((i) => ({ header: `${i + 1}. składowa`, cells: [{ text: fmtFixed(s.lam[i], 3) }, { text: pct1(s.share[i]), strong: i === 0 }, { text: pct1(s.cum[i]) }] })),
  };
}

export function recipeTable(s: Shown): OverlaySpec {
  const row = (header: string, xs: readonly number[], strong = false) => ({ header, cells: xs.map((x) => ({ text: c2(x), strong })) });
  return {
    kind: 'table', id: 'przepis', placement: 'corner', title: 'Przepis i ładunek', columns: FEATURES.map((f) => f.label),
    rows: [row('1. przepis', s.w[0], true), row('1. ładunek', s.load[0]), row('2. przepis', s.w[1], true), row('2. ładunek', s.load[1])],
  };
}

export function keepTable(s: Shown, k: number): OverlaySpec {
  return {
    kind: 'table', id: 'zachowany', placement: 'corner', title: 'Zachowany rozrzut', columns: ['udział'],
    rows: [1, 2, 3].map((kk) => ({ header: skladowych(kk), cells: [{ text: pct1(s.cum[kk - 1]), strong: kk === k }] })),
  };
}

// ───────────────────────────── płaskie wykresy słupkowe (pułapki, zadania) ─────────────────────────────

export interface BarGroup { id: string; title: string; bars: BarSpec[] }
export interface BarsOpts {
  groups: BarGroup[];
  y0?: number;
  unit: number;
  /** Poziom przerywanej linii (wartość jak słupków) i jej podpis. */
  line?: { value: number; text: string; x: number };
  caption: string;
  camera: CameraSpec;
  /** Wysokość, na której stoją tytuły grup. */
  titleY: number;
}

export function barsScene(o: BarsOpts): SceneSpec {
  const g: Geom = { y0: o.y0 ?? -3, z: 0, unit: o.unit, width: 0.8 };
  const all = o.groups.flatMap((gr) => gr.bars);
  const left = Math.min(...all.map((b) => b.x)) - 0.7, right = Math.max(...all.map((b) => b.x)) + 0.7;
  const labels: LabelItem[] = o.groups.flatMap((gr) => {
    const xs = gr.bars.map((b) => b.x);
    return [...barLabels(gr.bars, g, gr.id), { key: `${gr.id}-tytul`, pos: [(Math.min(...xs) + Math.max(...xs)) / 2, o.titleY, 0] as Vec3, text: gr.title, style: 'muted' as const, anchor: 'center' as const }];
  });
  const series: LineSeries[] = [{ key: 'baza', points: [[left, g.y0, 0], [right, g.y0, 0]], color: 'muted', width: 2 }];
  if (o.line) {
    const y = g.y0 + o.line.value * g.unit;
    series.push({ key: 'poziom', points: [[left, y, 0], [right, y, 0]], color: 'accent', width: 2, dashed: true });
    labels.push({ key: 'poziom', pos: [o.line.x, y + 0.1, 0], text: o.line.text, style: 'value', color: 'ink', anchor: 'bottom' });
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'slupki', shape: 'box', items: o.groups.flatMap((gr) => barItems(gr.bars, g)) },
    { kind: 'lines', id: 'linie', series },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: o.camera, actors, caption: o.caption };
}
