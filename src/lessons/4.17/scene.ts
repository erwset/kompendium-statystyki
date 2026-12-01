/**
 * Lekcja 4.17 — budowa scen: kula teleportów (persp, obracana myszą), sfera kierunków ze stożkiem świetlika
 * i histogramem wysokości w płaszczyźnie ekranu (ortho z suwaków), trójkąt podłogi z góry (ortho).
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { BINS, CORNER, HALF, R, TRI, add, cosDeg, cross, scale, screenAxes, unit, viewDir, type UV, uvPoint } from './model';

export const ORIGIN: Vec3 = [0, 0, 0];

// ───────────────────────────── kamery ─────────────────────────────

export function orthoCam(az: number, el: number, target: Vec3 = ORIGIN, vh = 3.6, vw = 4.8): CameraSpec {
  return { mode: 'ortho', position: add(target, scale(viewDir(az, el), 40)), target, viewHeight: vh, viewWidth: vw, orbit: false };
}
export function perspCam(az: number, el: number, target: Vec3, vw: number, orbit = true): CameraSpec {
  return { mode: 'persp', position: add(target, scale(viewDir(az, el), 1.35 * vw)), target, fov: 40, viewWidth: vw, orbit };
}
/** Kamera sfery: sfera po lewej, histogram po prawej stronie ekranu. */
export const sphereCam = (az: number, el: number): CameraSpec => orthoCam(az, el, scale(screenAxes(az, el).right, 1.15));
export const TOP_CAM: CameraSpec = { mode: 'ortho', position: [-1.5, 40, 0], target: [-1.5, 0, 0], viewHeight: 11, viewWidth: 23, orbit: false };

// ───────────────────────────── punkty ─────────────────────────────

const dotCache = new WeakMap<readonly Vec3[], Map<string, BlockItem[]>>();
export function dotItems(pts: readonly Vec3[], size: number, color: Color = 'blue', offset: Vec3 = ORIGIN): BlockItem[] {
  const key = `${size}|${color}|${offset.join(',')}`;
  let m = dotCache.get(pts);
  if (!m) dotCache.set(pts, (m = new Map()));
  let items = m.get(key);
  if (!items) {
    items = pts.map((p, i) => ({ key: i, pos: add(p, offset), size, color, tags: ['punkty'] }));
    m.set(key, items);
  }
  return items;
}
export const dotsActor = (id: string, pts: readonly Vec3[], size: number, offset: Vec3 = ORIGIN, shape: 'sphere' | 'box' = 'sphere'): ActorSpec =>
  ({ kind: 'blocks', id, shape, items: dotItems(pts, size, 'blue', offset) });

// ───────────────────────────── linie ─────────────────────────────

/** Okrąg o środku c, w płaszczyźnie prostopadłej do `n`. */
export function circle(c: Vec3, n: Vec3, r: number, k = 48): Vec3[] {
  const a = unit(Math.abs(n[1]) < 0.9 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0]));
  const b = cross(unit(n), a);
  return Array.from({ length: k + 1 }, (_, i) => {
    const t = (2 * Math.PI * i) / k;
    return add(c, add(scale(a, r * Math.cos(t)), scale(b, r * Math.sin(t))));
  });
}
/** Siatka sfery: równoleżniki co 30° i 6 południków (`grid`). */
export function sphereGrid(id: string, c: Vec3, r: number, opacity = 0.55): ActorSpec {
  const series: LineSeries[] = [];
  for (const lat of [-60, -30, 0, 30, 60]) series.push({ key: `r${lat}`, points: circle(add(c, [0, r * Math.sin((lat * Math.PI) / 180), 0]), [0, 1, 0], r * cosDeg(lat)), color: 'grid', width: 1, opacity });
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 6;
    series.push({ key: `p${i}`, points: circle(c, [Math.cos(a), 0, Math.sin(a)], r), color: 'grid', width: 1, opacity });
  }
  return { kind: 'lines', id, series };
}
/** Stożek o kącie `deg` wokół osi: obręcz i 8 tworzących (`accent`). */
export function coneActor(id: string, axis: Vec3, deg: number, length = 1.35, opacity = 1): ActorSpec {
  const rim = circle(scale(axis, length * cosDeg(deg)), axis, length * Math.sin((deg * Math.PI) / 180));
  const series: LineSeries[] = [{ key: 'obrecz', points: rim, color: 'accent', width: 2, opacity, tags: ['obszar'] }];
  for (let i = 0; i < 8; i++) series.push({ key: `t${i}`, points: [ORIGIN, rim[i * 6]], color: 'accent', width: 1, opacity: 0.7 * opacity, tags: ['obszar'] });
  return { kind: 'lines', id, series };
}
/** Obręcze 8 czap o promieniu CORNER° wokół kierunków narożnikowych sześcianu. */
export function cornerCaps(id: string): ActorSpec {
  const series: LineSeries[] = [];
  for (let i = 0; i < 8; i++) {
    const n = unit([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
    series.push({ key: i, points: circle(scale(n, cosDeg(CORNER)), n, Math.sin((CORNER * Math.PI) / 180)), color: 'accent', width: 2, tags: ['obszar'] });
  }
  return { kind: 'lines', id, series };
}
const CUBE_EDGES: Array<[number, number]> = [];
for (let i = 0; i < 8; i++) for (let b = 0; b < 3; b++) if (!((i >> b) & 1)) CUBE_EDGES.push([i, i | (1 << b)]);
const corner = (i: number, h: number, c: Vec3): Vec3 => add(c, [i & 1 ? h : -h, i & 2 ? h : -h, i & 4 ? h : -h]);
export function cubeActor(id: string, half: number, c: Vec3 = ORIGIN, opacity = 0.8, color: Color = 'ink'): ActorSpec {
  return { kind: 'lines', id, series: CUBE_EDGES.map(([i, j], k) => ({ key: k, points: [corner(i, half, c), corner(j, half, c)], color, width: 1.5, opacity })) };
}

// ───────────────────────────── histogram w płaszczyźnie ekranu ─────────────────────────────

const X0 = 1.4;
const MAX_BAR = 1.5;
/** Histogram wysokości obok sfery: koszyk = pas wysokości, słupek w prawo; nadwyżka ponad 1,5 raza — pomarańczowa. */
export function histActors(id: string, counts: readonly number[], az: number, el: number, title: string): ActorSpec[] {
  const { right, upv, d } = screenAxes(az, el);
  const at = (sx: number, sy: number): Vec3 => add(add(scale(right, sx), scale(upv, sy)), scale(d, 1.5));
  const n = counts.reduce((a, b) => a + b, 0);
  const exp = n / BINS;
  const k = 0.5 / exp;
  const yOf = (i: number): number => -1 + (2 * (i + 0.5)) / BINS;
  const series: LineSeries[] = counts.map((c, i) => ({
    key: i, points: [at(X0, yOf(i)), at(X0 + Math.max(0.005, Math.min(MAX_BAR, c * k)), yOf(i))],
    color: c > 1.5 * exp ? 'orange' : 'blue', width: 11, tags: ['histogram'],
  }));
  series.push({ key: 'rowno', points: [at(X0 + 0.5, -1), at(X0 + 0.5, 1)], color: 'accent', width: 1.5, dashed: true, tags: ['rowno'] });
  const items: LabelItem[] = counts.map((c, i) => ({ key: `c${i}`, pos: at(X0 + Math.min(MAX_BAR, c * k) + 0.05, yOf(i)), text: fmtInt(c), style: 'muted', anchor: 'left' }));
  items.push(
    { key: 'lo', pos: at(X0 - 0.06, -1 + 1 / BINS), text: '−1', style: 'muted', anchor: 'right' },
    { key: 'hi', pos: at(X0 - 0.06, 1 - 1 / BINS), text: '1', style: 'muted', anchor: 'right' },
    { key: 'tytul', pos: at(X0, 1.22), text: title, style: 'muted', anchor: 'left' },
    { key: 'rowno', pos: at(X0 + 0.5, -1.08), text: `równo: ${fmtInt(Math.round(exp))}`, style: 'muted', color: 'accent', anchor: 'top' },
  );
  return [{ kind: 'lines', id: `${id}-slupki`, series }, { kind: 'labels', id: `${id}-podpisy`, items }];
}
/** Licznik nad sferą (w płaszczyźnie ekranu). */
export function sphereCounter(id: string, text: string, az: number, el: number): ActorSpec {
  const { upv, d } = screenAxes(az, el);
  return { kind: 'labels', id, items: [{ key: 'licznik', pos: add(scale(upv, 1.52), scale(d, 1.5)), text, style: 'value', color: 'accent', anchor: 'bottom', keepLit: true }] };
}
export const countText = (what: string, k: number, n: number): string => `${what}: ${fmtInt(k)} z ${fmtInt(n)} (${fmtPct(k / n, 1)})`;
/** Krótszy licznik (bez „z n”) — tam, gdzie obok stoi drugi. */
export const shortCount = (what: string, k: number, n: number): string => `${what}: ${fmtInt(k)} (${fmtPct(k / n, 1)})`;

// ───────────────────────────── kula teleportów ─────────────────────────────

export const BALL_DOT = 0.16;
/** Kula (siatka), mała kula o połowie promienia (`accent`) i podpisy: licznik nad, nazwa przepisu pod. */
export function ballFrame(prefix: string, c: Vec3, counter: string, name: string, opacity = 1): ActorSpec[] {
  return [
    sphereGrid(`${prefix}-siatka`, c, R, 0.45 * opacity),
    { kind: 'blocks', id: `${prefix}-mala`, shape: 'sphere', items: [{ key: 'm', pos: c, size: 2 * HALF, color: 'accent', opacity: 0.28 * opacity, tags: ['obszar'], info: `kula o promieniu ${fmtNum(HALF)} m` }] },
    { kind: 'labels', id: `${prefix}-podpisy`, items: [
      { key: 'licznik', pos: add(c, [0, R + 0.9, 0]), text: counter, style: 'value', color: 'accent', anchor: 'bottom', opacity },
      { key: 'nazwa', pos: add(c, [0, -R - 0.5, 0]), text: name, style: 'normal', anchor: 'top', opacity },
    ].filter((it) => it.text !== '') as LabelItem[] },
  ];
}
export const floorActor = (width: number): ActorSpec => ({ kind: 'plane', id: 'podloga', center: [0, -R - 0.05, 0], size: [width, 14], normal: 'y', color: 'floor', opacity: 0.35 });

// ───────────────────────────── trójkąt ─────────────────────────────

/** Przesunięcia trójkątów: lewy (wagi przez sumę), prawy (u, v z odbiciem — druga połowa równoległoboku wystaje w prawo). */
export const TRI_L = -8;
export const TRI_R = 1;
export const TRI_DOT = 0.09;
export const flat = (p: readonly number[], dx: number): Vec3 => [p[0] + dx, 0, p[1]];
const CEN = [(TRI[0][0] + TRI[1][0] + TRI[2][0]) / 3, (TRI[0][1] + TRI[1][1] + TRI[2][1]) / 3];
const mid = (i: number, j: number): [number, number] => [(TRI[i][0] + TRI[j][0]) / 2, (TRI[i][1] + TRI[j][1]) / 2];
/** Obrys trójkąta (`ink`), trójkąt środkowy (`accent`), opcjonalnie druga połowa równoległoboku (przerywana). */
export function triFrame(prefix: string, dx: number, counter: string, name: string, parallelogram = 0): ActorSpec[] {
  const t = [...TRI, TRI[0]].map((p) => flat(p, dx));
  const m = [mid(0, 1), mid(1, 2), mid(2, 0), mid(0, 1)].map((p) => flat(p, dx));
  const series: LineSeries[] = [
    { key: 'obrys', points: t, color: 'ink', width: 2 },
    { key: 'srodek', points: m, color: 'accent', width: 2, tags: ['obszar'] },
  ];
  if (parallelogram > 0) {
    const far = flat(uvPoint({ u: 1, v: 1 } as UV), dx);
    series.push({ key: 'rownoleglobok', points: [flat(TRI[1], dx), far, flat(TRI[2], dx)], color: 'muted', width: 1.5, dashed: true, opacity: parallelogram });
  }
  return [
    { kind: 'lines', id: `${prefix}-linie`, series },
    { kind: 'labels', id: `${prefix}-podpisy`, items: [
      ...(counter ? [{ key: 'licznik', pos: [dx, 0, -4.2], text: counter, style: 'value', color: 'accent', anchor: 'bottom' } as LabelItem] : []),
      { key: 'nazwa', pos: [dx, 0, 3.0], text: name, style: 'normal', anchor: 'top' },
      ...TRI.map((p, i): LabelItem => ({ key: 'ABC'[i], pos: flat([p[0] + (p[0] - CEN[0]) * 0.12, p[1] + (p[1] - CEN[1]) * 0.12], dx), text: 'ABC'[i], style: 'muted' })),
    ] },
  ];
}
