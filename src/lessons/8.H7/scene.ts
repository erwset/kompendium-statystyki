/**
 * Lekcja 8.H7 — scena. Kamera szablonu karty jest ortograficzna, więc „widok z góry pod kątem” robimy sami
 * (jak w 8.H6): x w prawo, głębokość z w dół ekranu (× KZ), wysokość w górę (× KH). Skala: 1 m = 4 jednostki.
 * Pas górny: Warsztat z 30 głowami, elipsoidy, strzałka różnicy; od kroku „odległość” widok obraca się tak, że
 * przekątna chmury leży poziomo, a „w poprzek” jest w pionie. Pas środkowy: rzuty na trzy osie (szary odczyt),
 * potem rzut w poprzek chmury, a w kroku energetycznym histogram tasowań.
 * Piaskownica ma prawdziwą scenę 3D (kamera perspektywiczna, obracana myszą).
 */
import { fmtFixed } from '../../engine/format';
import { binCounts } from '../../engine/scales';
import { BANDS, valueAxis } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { AFTER, AXES, AXIS_P, BEFORE, H, SHAPE, meanOf, type Energy, type Hotelling, type Pt, type Shape } from './model';

const S = 4;
const KZ = 0.6;
const KH = 0.8;
const TOP = BANDS.top;
const MID = BANDS.middle;
const BX = (TOP.x0 + TOP.x1) / 2;
const BY = (TOP.y0 + TOP.y1) / 2 - 0.1;
const C0 = meanOf([...BEFORE, ...AFTER]);
const MX = (MID.x0 + MID.x1) / 2;
/** Skala rzutów w pasie środkowym: 1 m = 8 jednostek. */
const SS = 8;

export type Pane = 'osie' | 'poprzek' | 'energia';
export interface Look {
  /** Postęp obrotu widoku (0 — z góry, 1 — przekątna chmury poziomo). */
  rot: number;
  /** Elipsoidy, środki i strzałka różnicy. */
  ellipsoids: boolean;
  /** Dwie miarki przy strzałce („w metrach”, „w rozrzutach”). */
  gauges: boolean;
  /** Który widok w pasie środkowym; `mix` — jego krycie przy przejściu osie → poprzek. */
  pane: Pane;
  mix: number;
  /** Odcinki odległości (krok energetyczny). */
  pairs: boolean;
  energy: Energy | null;
}
export const LOOK0: Look = { rot: 0, ellipsoids: false, gauges: false, pane: 'osie', mix: 0, pairs: false, energy: null };

const cs = (a: number): number => Math.cos(a);
const sn = (a: number): number => Math.sin(a);

/** Rzut punktu świata (x, wysokość, z) na scenę. */
function proj(p: readonly number[], rot: number, sh: Shape = SHAPE): Vec3 {
  const psi = rot * sh.theta;
  const dx = p[0] - C0[0], dz = p[2] - C0[2];
  const sx = cs(psi) * dx + sn(psi) * dz;
  const down = -sn(psi) * dx + cs(psi) * dz;
  return [BX + S * sx, BY - S * KZ * down + S * KH * (p[1] - C0[1]), 0.1 + 0.01 * down];
}

const plus = (m: readonly number[], a: number, u: readonly number[], b = 0, v: readonly number[] = [0, 0, 0]): number[] => [m[0] + a * u[0] + b * v[0], m[1] + a * u[1] + b * v[1], m[2] + a * u[2] + b * v[2]];
const U3 = (sh: Shape): number[] => [sh.along[0], 0, sh.along[1]];
const W3 = (sh: Shape): number[] => [sh.across[0], 0, sh.across[1]];
const Y3 = [0, 1, 0];

function ring(center: readonly number[], a: readonly number[], ra: number, b: readonly number[], rb: number, rot: number): Vec3[] {
  return Array.from({ length: 49 }, (_, i) => {
    const t = (2 * Math.PI * i) / 48;
    return proj(plus(center, ra * cs(t), a, rb * sn(t), b), rot);
  });
}

const m2 = (x: number): string => fmtFixed(x, 2);
const lift = (v: Vec3): Vec3 => [v[0], v[1], 0.8];

/** Obraz kroków: pas górny i środkowy (szablon dokłada świat bez efektu pod spodem). */
export function keyImage(look: Look, h: Hotelling = H): ActorSpec[] {
  const sh = SHAPE;
  const { rot } = look;
  const u = U3(sh), w = W3(sh);
  const actors: ActorSpec[] = [];
  const M = C0 as number[];
  // podłoga, konsola (krawędź stołu) i sąsiedni stół — równolegle do przekątnej chmury
  const edge = (off: number, a0: number, a1: number): Vec3[] => [proj(plus(M, a0, u, off, w), rot), proj(plus(M, a1, u, off, w), rot)];
  actors.push({ kind: 'plane', id: 'podloga', center: [BX, BY, -0.5], size: [TOP.x1 - TOP.x0 - 0.2, TOP.y1 - TOP.y0 - 0.2], normal: 'z', color: 'floor', outline: true });
  actors.push({
    kind: 'lines', id: 'meble',
    series: [
      { key: 'stol', points: edge(-0.55, -0.8, 0.8), color: 'neutral', width: 4 },
      { key: 'konsola', points: edge(-0.55, -0.2, 0.2), color: 'ink', width: 9 },
      { key: 'sasiad', points: edge(0.65, -0.8, 0.8), color: 'muted', width: 4, dashed: true },
    ],
  });
  const rings: LineSeries[] = [];
  const centers = [meanOf(BEFORE), meanOf(AFTER)];
  [0, 1].forEach((g) => {
    const col: Color = g === 0 ? 'blueSoft' : 'orangeSoft';
    const o = look.ellipsoids ? 1 : 0;
    const sd = [sh.sdAlong, sh.sdAcross, sh.sdVert].map((v) => 2 * v);
    rings.push(
      { key: `p${g}a`, points: ring(centers[g], u, sd[0], w, sd[1], rot), color: col, width: 3, opacity: o, tags: ['elipsoida'] },
      { key: `p${g}b`, points: ring(centers[g], u, sd[0], Y3, sd[2], rot), color: col, width: 2, opacity: o, tags: ['elipsoida'] },
      { key: `p${g}c`, points: ring(centers[g], w, sd[1], Y3, sd[2], rot), color: col, width: 2, opacity: o, tags: ['elipsoida'] },
    );
  });
  actors.push({ kind: 'lines', id: 'elipsoidy', series: rings });
  const items: BlockItem[] = [];
  [BEFORE, AFTER].forEach((g, gi) =>
    g.forEach((p, i) => items.push({
      key: `${gi === 0 ? 'b' : 'a'}${i}`, pos: proj(p, rot), size: 0.22, color: gi === 0 ? 'blue' : 'orange', tags: [gi === 0 ? 'przed' : 'po'],
      info: `${gi === 0 ? 'przed' : 'po'} ${i + 1}: x ${fmtFixed(p[0], 2)} m, wysokość ${fmtFixed(p[1], 2)} m, z ${fmtFixed(p[2], 2)} m`,
    })),
  );
  centers.forEach((c, gi) => {
    const pos = proj(c, rot);
    items.push({ key: gi === 0 ? 'sb' : 'sa', pos: [pos[0], pos[1], 0.6], size: 0.5, color: gi === 0 ? 'blue' : 'orange', opacity: look.ellipsoids ? 1 : 0, tags: ['srodek'], info: `środek ${gi === 0 ? 'przed' : 'po'}` });
  });
  actors.push({ kind: 'blocks', id: 'glowy', shape: 'sphere', items });

  // strzałka różnicy środków
  const p0 = proj(centers[0], rot), p1 = proj(centers[1], rot);
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dx, dy) || 1;
  const ex = dx / len, ey = dy / len, hd = 0.3;
  const head = (sgn: number): Vec3 => [p1[0] - hd * (ex * 0.87 - sgn * ey * 0.5), p1[1] - hd * (ey * 0.87 + sgn * ex * 0.5), 0.7];
  const ao = look.ellipsoids ? 1 : 0;
  actors.push({
    kind: 'lines', id: 'strzalka',
    series: [
      { key: 'trzon', points: [[p0[0], p0[1], 0.7], [p1[0], p1[1], 0.7]], color: 'accent', width: 4, opacity: ao, tags: ['roznica'] },
      { key: 'grot', points: [head(1), [p1[0], p1[1], 0.7], head(-1)], color: 'accent', width: 4, opacity: ao, tags: ['roznica'] },
    ],
  });

  const labels: LabelItem[] = [
    { key: 'przed', pos: [TOP.x0 + 0.35, TOP.y1 - 0.4, 0.8], text: 'przed', style: 'title', color: 'blue', anchor: 'left', keepLit: true },
    { key: 'po', pos: [TOP.x0 + 2.7, TOP.y1 - 0.4, 0.8], text: 'po', style: 'title', color: 'orange', anchor: 'left', keepLit: true },
    { key: 'konsola', pos: lift(edge(-0.55, -0.8, -0.8)[0]), text: 'konsola', style: 'muted', anchor: 'right' },
    { key: 'sasiad', pos: lift(proj(plus(M, 0.4, u, 0.65, w), rot)), text: 'sąsiedni stół', style: 'muted', anchor: 'bottom' },
    { key: 'm', pos: [TOP.x1 - 0.2, TOP.y0 + 0.5, 0.8], text: look.gauges ? `${m2(Math.hypot(...h.d))} m, czyli ${m2(h.mahal)} rozrzutu` : `${m2(Math.hypot(...h.d))} m`, style: 'value', color: 'accent', anchor: 'right', opacity: look.ellipsoids ? 1 : 0, tags: ['roznica'] },
  ];
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  actors.push(...pairActors(look, rot));
  actors.push(...midActors(look));
  return actors;
}

// ───────────────────────────── przykładowe odcinki odległości ─────────────────────────────

const d3 = (p: Pt, q: Pt): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const pairMemo = new Map<string, [Pt, Pt]>();
function pairNear(a: readonly Pt[], b: readonly Pt[], target: number): [Pt, Pt] {
  const key = `${a === b ? 's' : 'd'}${a.length}-${b.length}-${a === BEFORE ? 'p' : 'o'}-${target}`;
  const hit = pairMemo.get(key);
  if (hit) return hit;
  let best: [Pt, Pt] = [a[0], b[a === b ? 1 : 0]];
  let gap = Infinity;
  a.forEach((p, i) => b.forEach((q, j) => {
    if (a === b && j <= i) return;
    const g = Math.abs(d3(p, q) - target);
    if (g < gap) { gap = g; best = [p, q]; }
  }));
  pairMemo.set(key, best);
  return best;
}

function pairActors(look: Look, rot: number): ActorSpec[] {
  const o = look.pairs && look.energy ? 1 : 0;
  const e = look.energy;
  const specs: Array<[string, Color, [Pt, Pt]]> = [
    ['ab', 'accent', pairNear(BEFORE, AFTER, e?.ab ?? 0)],
    ['aa', 'blue', pairNear(BEFORE, BEFORE, e?.aa ?? 0)],
    ['bb', 'orange', pairNear(AFTER, AFTER, e?.bb ?? 0)],
  ];
  const series: LineSeries[] = specs.map(([k, color, [p, q]]) => {
    const a = proj(p, rot), b = proj(q, rot);
    return { key: k, points: [[a[0], a[1], 0.5], [b[0], b[1], 0.5]], color, width: 3, opacity: o };
  });
  const names: Record<string, string> = { ab: 'przed–po', aa: 'przed–przed', bb: 'po–po' };
  const labels: LabelItem[] = specs.map(([k, color], i) => ({ key: k, pos: [TOP.x0 + 0.35, TOP.y1 - 1.2 - 0.8 * i, 0.9] as Vec3, text: names[k], style: 'value' as const, color, anchor: 'left' as const, opacity: o }));
  return [{ kind: 'lines', id: 'pary', series }, { kind: 'labels', id: 'pary-podpisy', items: labels }];
}

// ───────────────────────────── pas środkowy ─────────────────────────────

const ROW_Y = (i: number): number => MID.y1 - 0.75 - i * 1.05;

function midActors(look: Look): ActorSpec[] {
  const out: ActorSpec[] = [];
  // przejście: najpierw gasną rzuty na osie, potem wchodzi rzut w poprzek (nigdy oba naraz)
  const oAxes = look.pane === 'osie' ? 1 : look.pane === 'poprzek' ? Math.max(0, 1 - 2 * look.mix) : 0;
  const oAcross = look.pane === 'poprzek' ? Math.max(0, 2 * look.mix - 1) : 0;
  const mean = C0;
  // trzy rzuty na osie (szary odczyt)
  const items: BlockItem[] = [];
  [BEFORE, AFTER].forEach((g, gi) => g.forEach((p, i) => [0, 1, 2].forEach((k) => items.push({
    key: `o${k}${gi === 0 ? 'b' : 'a'}${i}`, pos: [MX + SS * (p[k] - mean[k]), ROW_Y(k) + (gi === 0 ? -0.1 : 0.1), 0.1], size: 0.2, color: gi === 0 ? 'blue' : 'orange', opacity: oAxes,
  }))));
  out.push({ kind: 'blocks', id: 'rzuty', shape: 'box', items });
  const lab: LabelItem[] = [];
  [0, 1, 2].forEach((k) => {
    lab.push({ key: `n${k}`, pos: [MID.x0 + 0.1, ROW_Y(k), 0.3], text: AXES[k], style: 'muted', anchor: 'left', opacity: oAxes });
    lab.push({ key: `p${k}`, pos: [MID.x1 - 0.1, ROW_Y(k), 0.3], text: `p = ${fmtFixed(AXIS_P[k], 2)}`, style: 'value', color: 'muted', anchor: 'right', opacity: oAxes });
  });
  out.push({ kind: 'labels', id: 'rzuty-podpisy', items: lab });
  out.push({ kind: 'lines', id: 'rzuty-linie', series: [0, 1, 2].map((k) => ({ key: `l${k}`, points: [[MID.x0 + 2.2, ROW_Y(k) - 0.32, 0], [MID.x1 - 2.2, ROW_Y(k) - 0.32, 0]] as Vec3[], color: 'grid' as Color, width: 1, opacity: oAxes })) });

  // rzut w poprzek chmury
  const wv = SHAPE.across;
  const across = (p: Pt): number => (p[0] - C0[0]) * wv[0] + (p[2] - C0[2]) * wv[1];
  const ya = MID.y1 - 2.15;
  const pts: BlockItem[] = [];
  [BEFORE, AFTER].forEach((g, gi) => g.forEach((p, i) => pts.push({ key: `w${gi === 0 ? 'b' : 'a'}${i}`, pos: [MX + SS * across(p), ya + (gi === 0 ? -0.13 : 0.13), 0.1], size: 0.22, color: gi === 0 ? 'blue' : 'orange', opacity: oAcross, tags: ['poprzek'] })));
  out.push({ kind: 'blocks', id: 'poprzek', shape: 'box', items: pts });
  const mb = across(meanOf(BEFORE)), ma = across(meanOf(AFTER));
  const sd = SHAPE.sdAcross;
  const yd = MID.y1 - 1.5, ys = MID.y1 - 2.75;
  const tick = (x: number, y: number, c: Color, k: string): LineSeries => ({ key: k, points: [[x, y - 0.12, 0.2], [x, y + 0.12, 0.2]], color: c, width: 2, opacity: oAcross });
  out.push({
    kind: 'lines', id: 'poprzek-miary',
    series: [
      { key: 'przes', points: [[MX + SS * mb, yd, 0.2], [MX + SS * ma, yd, 0.2]], color: 'accent', width: 3, opacity: oAcross, tags: ['roznica'] },
      tick(MX + SS * mb, yd, 'accent', 'tb'), tick(MX + SS * ma, yd, 'accent', 'ta'),
      { key: 'rozrzut', points: [[MX + SS * (mb - sd), ys, 0.2], [MX + SS * (mb + sd), ys, 0.2]], color: 'blue', width: 3, opacity: oAcross, tags: ['rozrzut'] },
      tick(MX + SS * (mb - sd), ys, 'blue', 'rb0'), tick(MX + SS * (mb + sd), ys, 'blue', 'rb1'),
    ],
  });
  out.push({
    kind: 'labels', id: 'poprzek-podpisy',
    items: [
      { key: 'tyt', pos: [MID.x0 + 0.1, MID.y1 - 0.3, 0.3], text: 'w poprzek chmury', style: 'title', anchor: 'left', opacity: oAcross, keepLit: true },
      { key: 'przes', pos: [MX + SS * (ma + mb) / 2, yd + 0.45, 0.3], text: `przesunięcie ${fmtFixed(SHAPE.dAcross, 3)} m`, style: 'value', color: 'accent', anchor: 'center', opacity: oAcross, tags: ['roznica'] },
      { key: 'rozrzut', pos: [MX + SS * (mb + sd) + 0.2, ys, 0.3], text: `rozrzut ${fmtFixed(sd, 3)} m`, style: 'value', color: 'blue', anchor: 'left', opacity: oAcross, tags: ['rozrzut'] },
    ],
  });

  // histogram energetyczny
  out.push(...energyHistogram(look));
  return out;
}

const BINS = 30;
function energyHistogram(look: Look): ActorSpec[] {
  const e = look.energy;
  if (!e) return [];
  const o = look.pane === 'energia' ? 1 : 0;
  const hi = Math.max(...e.values, e.stat) * 1.1;
  const counts = binCounts(e.values, { min: 0, max: hi, bins: BINS });
  const peak = Math.max(1, ...counts);
  const axisY = MID.y0 + 0.9, topY = MID.y1 - 0.9;
  const x = (v: number): number => MID.x0 + 0.4 + ((MID.x1 - MID.x0 - 0.8) * v) / hi;
  const w = ((MID.x1 - MID.x0 - 0.8) / BINS) * 0.92;
  const items: BlockItem[] = counts.map((c, i) => {
    const mid = ((i + 0.5) * hi) / BINS;
    const hh = Math.max(0.001, (c / peak) * (topY - axisY));
    return { key: `e${i}`, pos: [x(mid), axisY + hh / 2, 0], size: [w, hh, 0.02], color: mid >= e.stat ? 'orangeSoft' : 'blueSoft', opacity: c > 0 ? o * 0.85 : 0 };
  });
  const ox = x(e.stat);
  return [
    { kind: 'blocks', id: 'en-hist', shape: 'box', items },
    { ...valueAxis('en-os', [0, hi], MID.x0 + 0.4, MID.x1 - 0.4, axisY, '', (v) => fmtFixed(v, 1)), opacity: o },
    { kind: 'lines', id: 'en-znak', series: [{ key: 'obs', points: [[ox, axisY, 0.1], [ox, topY + 0.2, 0.1]], color: 'accent', width: 3, opacity: o }] },
    { kind: 'labels', id: 'en-podpisy', items: [{ key: 'tyt', pos: [MID.x1 - 0.1, MID.y1 - 0.3, 0.2], text: 'tasowania etykiet', style: 'title', anchor: 'right', opacity: o, keepLit: true }, { key: 'obs', pos: [Math.min(ox, MID.x1 - 3.3), topY + 0.5, 0.2], text: `miara = ${fmtFixed(e.stat, 2)}`, style: 'value', color: 'accent', anchor: 'center', opacity: o }] },
  ];
}

// ───────────────────────────── widoki płaskie: pułapki ─────────────────────────────

export interface PlanGroup {
  pts: readonly Pt[];
  color: Color;
  name: string;
}
/** Widok z góry (x w prawo, z w dół ekranu): punkty-klocki, środki-krzyżyki i legenda. Skala 1 m = `scale` jednostek. */
export function planActors(id: string, groups: readonly PlanGroup[], at: { cx: number; cy: number; scale: number }, legendAt: [number, number]): ActorSpec[] {
  const all = groups.flatMap((g) => g.pts);
  const c = meanOf(all);
  const X = (p: Pt): number => at.cx + at.scale * (p[0] - c[0]);
  const Y = (p: Pt): number => at.cy - at.scale * (p[2] - c[2]);
  const items: BlockItem[] = groups.flatMap((g, gi) => g.pts.map((p, i) => ({ key: `${id}${gi}-${i}`, pos: [X(p), Y(p), 0.1] as Vec3, size: 0.22, color: g.color, opacity: 0.9, tags: [g.name] })));
  const series: LineSeries[] = groups.map((g, gi) => {
    const m = meanOf(g.pts);
    const x = X([m[0], 0, m[2]]), y = Y([m[0], 0, m[2]]);
    return { key: `${id}m${gi}`, points: [[x - 0.4, y, 0.5], [x + 0.4, y, 0.5], [x, y, 0.5], [x, y - 0.4, 0.5], [x, y + 0.4, 0.5]] as Vec3[], color: g.color, width: 4 };
  });
  const labels: LabelItem[] = groups.map((g, gi) => ({ key: `${id}n${gi}`, pos: [legendAt[0] + gi * 2.2, legendAt[1], 0.8] as Vec3, text: g.name, style: 'title' as const, color: g.color, anchor: 'left' as const, keepLit: true }));
  return [
    { kind: 'blocks', id: `${id}-punkty`, shape: 'box', items },
    { kind: 'lines', id: `${id}-srodki`, series },
    { kind: 'labels', id: `${id}-legenda`, items: labels },
  ];
}

export interface RateBar {
  key: string;
  name: string;
  /** Odsetek 0…1; null — jeszcze nie policzony. */
  value: number | null;
  color: Color;
}
/** Słupki odsetków alarmów w prawej części kadru pułapek. */
export function rateBars(bars: readonly RateBar[], at: { x0: number; x1: number; y0: number; y1: number }, title: string): ActorSpec[] {
  const step = (at.x1 - at.x0) / bars.length;
  const hMax = at.y1 - at.y0 - 1.4;
  const items: BlockItem[] = bars.map((b, i) => {
    const hh = Math.max(0.001, (b.value ?? 0) * hMax);
    return { key: `rb-${b.key}`, pos: [at.x0 + step * (i + 0.5), at.y0 + hh / 2, 0.1], size: [Math.min(1.6, step * 0.6), hh, 0.1], color: b.color, opacity: b.value === null ? 0 : 1 };
  });
  const labels: LabelItem[] = bars.flatMap((b, i) => [
    { key: `rv-${b.key}`, pos: [at.x0 + step * (i + 0.5), at.y0 + (b.value ?? 0) * hMax + 0.35, 0.2] as Vec3, text: b.value === null ? '—' : `${Math.round(100 * b.value)}%`, style: 'value' as const, anchor: 'center' as const },
    { key: `rn-${b.key}`, pos: [at.x0 + step * (i + 0.5), at.y0 - 0.4, 0.2] as Vec3, text: b.name, style: 'normal' as const, anchor: 'center' as const },
  ]);
  labels.push({ key: 'rt', pos: [(at.x0 + at.x1) / 2, at.y1 + 0.1, 0.2], text: title, style: 'title', anchor: 'center', keepLit: true });
  return [
    { kind: 'blocks', id: 'rb-slupki', shape: 'box', items },
    { kind: 'lines', id: 'rb-os', series: [{ key: 'o', points: [[at.x0, at.y0, 0], [at.x1, at.y0, 0]], color: 'grid', width: 2 }] },
    { kind: 'labels', id: 'rb-podpisy', items: labels },
  ];
}

// ───────────────────────────── piaskownica: prawdziwe 3D ─────────────────────────────

/** Kamera piaskownicy dopasowana do rozmiaru chmur (perspektywa, obracana myszą). */
export function sandboxCamera(reach: number): CameraSpec {
  return { mode: 'persp', position: [0, 0.9 * reach, 1.6 * reach], target: [0, 0, 0], fov: 40, viewWidth: 2.2 * reach, orbit: true };
}
/** Zasięg poziomy chmur w jednostkach sceny (najdalszy punkt od środka, najmniej 6). */
export function sandboxReach(a: readonly Pt[], b: readonly Pt[]): number {
  const all = [...a, ...b];
  const c = meanOf(all);
  return Math.max(6, S * Math.max(...all.map((p) => Math.hypot(p[0] - c[0], p[2] - c[2]))) + 1.5);
}

/** Scena 3D: podłoga, głowy, środki, elipsoidy i strzałka różnicy. Dane w metrach, scena ×4 wokół środka. */
export function sandboxActors(a: readonly Pt[], b: readonly Pt[], h: Hotelling, sh: Shape): ActorSpec[] {
  const all = [...a, ...b];
  const c = meanOf(all);
  const P = (p: readonly number[]): Vec3 => [S * (p[0] - c[0]), S * (p[1] - c[1]), S * (p[2] - c[2])];
  const u = U3(sh), w = W3(sh);
  const ringOf = (m: readonly number[], p: readonly number[], rp: number, q: readonly number[], rq: number): Vec3[] =>
    Array.from({ length: 49 }, (_, i) => P(plus(m, rp * cs((2 * Math.PI * i) / 48), p, rq * sn((2 * Math.PI * i) / 48), q)));
  const sds = [sh.sdAlong, sh.sdAcross, sh.sdVert].map((v) => 2 * v);
  const items: BlockItem[] = [];
  [a, b].forEach((g, gi) => g.forEach((p, i) => items.push({ key: `${gi === 0 ? 'b' : 'a'}${i}`, pos: P(p), size: 0.22, color: gi === 0 ? 'blue' : 'orange', tags: [gi === 0 ? 'przed' : 'po'], info: `${gi === 0 ? 'przed' : 'po'} ${i + 1}: x ${fmtFixed(p[0], 2)} m, wysokość ${fmtFixed(p[1], 2)} m, z ${fmtFixed(p[2], 2)} m` })));
  const series: LineSeries[] = [];
  [a, b].forEach((g, gi) => {
    const m = meanOf(g);
    const col: Color = gi === 0 ? 'blueSoft' : 'orangeSoft';
    series.push({ key: `p${gi}a`, points: ringOf(m, u, sds[0], w, sds[1]), color: col, width: 3 }, { key: `p${gi}b`, points: ringOf(m, u, sds[0], Y3, sds[2]), color: col, width: 2 }, { key: `p${gi}c`, points: ringOf(m, w, sds[1], Y3, sds[2]), color: col, width: 2 });
    items.push({ key: gi === 0 ? 'sb' : 'sa', pos: P(m), size: 0.5, color: gi === 0 ? 'blue' : 'orange', info: `środek ${gi === 0 ? 'przed' : 'po'}` });
  });
  series.push({ key: 'strzalka', points: [P(meanOf(a)), P(meanOf(b))], color: 'accent', width: 5 });
  const floor = S * (Math.min(...all.map((p) => p[1])) - c[1]) - 0.8;
  const reach = sandboxReach(a, b);
  return [
    { kind: 'plane', id: 'podloga', center: [0, floor, 0], size: [2 * reach, 2 * reach], normal: 'y', color: 'floor', outline: true },
    { kind: 'blocks', id: 'glowy', shape: 'sphere', items },
    { kind: 'lines', id: 'elipsoidy', series },
    { kind: 'labels', id: 'podpisy', items: [{ key: 'diff', pos: [0, floor + 0.2, reach], text: `różnica środków ${fmtFixed(Math.hypot(...h.d), 2)} m = ${fmtFixed(h.mahal, 2)} rozrzutu`, style: 'value', color: 'accent', anchor: 'center' }] },
  ];
}
