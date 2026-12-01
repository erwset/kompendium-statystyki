/**
 * Lekcja 9.7 — obraz (scena płaska, kamera ortograficzna).
 * Widok „sektory”: oś x = miejsce w tygodniu 1 (od najszybszego), oś y = czas klatki. Tydzień 1 `blue`, tydzień 2 `orange`
 * (przed / po), pionowe kreski `muted` = droga kropki, średnia Stacji `muted`, wybrane sektory z obwódką `accent`,
 * prawda: krótkie przerywane kreski `ink`. Widok „punkty”: tydzień 1 × tydzień 2, przekątna `ink` przerywana, prosta regresji `orange`.
 * Widok „histogram”: rozkład „poprawy” wybranych w wielu tygodniach (piaskownica).
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { MU, slopeOf, type World } from './model';

export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const s2 = (x: number): string => fmtSigned(x, 2);
export const ms2 = (x: number): string => `${f2(x)} ms`;
/** Zaokrąglenie do pokazanych miejsc — wyniki wzorów liczymy z pokazanych liczb. */
const roundTo = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + 1e-12))) / 10 ** d;
export const r2 = (x: number): number => roundTo(x, 2);
export const r1 = (x: number): number => roundTo(x, 1);

// ───────────── układ ─────────────

/** Kroki i piaskownica (684 × 631 px, ok. 45 px na jednostkę). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 15.2 };
/** Pułapki (667 × 450) i zadania (624 × 470). */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 14.8 };

export interface Layout { cam: CameraSpec; left: number; right: number; bot: number; top: number }
/** Kroki: nad wykresem miejsce na tabelę w lewym górnym rogu. */
export const L_STEPS: Layout = { cam: CAM, left: -5.4, right: 7.0, bot: -5.2, top: 2.4 };
export const L_SCATTER: Layout = { cam: CAM, left: -3.4, right: 5.4, bot: -5.2, top: 2.4 };
export const L_SMALL: Layout = { cam: CAM_SMALL, left: -5.4, right: 6.6, bot: -3.4, top: 3.6 };

/** Zakres osi czasu: co najmniej 14–28 ms, szerszy, gdy dane wychodzą poza niego. */
export function domainOf(w: World, extra: readonly number[] = []): [number, number] {
  const all = [...w.w1, ...w.w2, ...w.level, ...extra];
  return [Math.min(14, Math.floor(Math.min(...all) - 0.3)), Math.max(28, Math.ceil(Math.max(...all) + 0.3))];
}
const tickStep = (lo: number, hi: number): number => (hi - lo > 24 ? 4 : 2);
function msTicks(lo: number, hi: number): Array<{ t: number; label: string }> {
  const st = tickStep(lo, hi), out: Array<{ t: number; label: string }> = [];
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push({ t: (v - lo) / (hi - lo), label: fmtInt(v) });
  return out;
}

interface Frame { L: Layout; lo: number; hi: number }
const yOf = (f: Frame, ms: number): number => f.L.bot + ((ms - f.lo) / (f.hi - f.lo)) * (f.L.top - f.L.bot);
const xOfMs = (f: Frame, ms: number): number => f.L.left + ((ms - f.lo) / (f.hi - f.lo)) * (f.L.right - f.L.left);

// ───────────── widok „sektory” ─────────────

export interface SectorOpts {
  w: World;
  L?: Layout;
  /** Postęp tygodnia 2: null = brak; 0…1 = kropki w drodze. */
  week2?: number | null;
  /** Tydzień 2 inny niż w świecie (losowa połowa naprawiona). */
  w2?: readonly number[];
  outline?: readonly number[];
  /** Druga grupa z obwódką (np. naprawiona połowa) — jaśniejsza. */
  outline2?: readonly number[];
  truth?: boolean;
  truthLabel?: boolean;
  /** Pokazany tydzień 1 (pułapka 3: dowolny tydzień); kolejność sektorów zawsze z tygodnia 1 świata. */
  shown?: readonly number[];
  domain?: [number, number];
  overlays?: OverlaySpec[];
  caption: string;
  xTitle?: string;
  /** Bez kropek (stan przed krokiem 1). */
  empty?: boolean;
  extraLabels?: LabelItem[];
}

/** Środek kropki sektora na miejscu `r` (do podpisów spoza sceny). */
export function sectorPoint(o: { w: World; L?: Layout; domain?: [number, number] }, r: number, ms: number): Vec3 {
  const L = o.L ?? L_STEPS, [lo, hi] = o.domain ?? domainOf(o.w), n = o.w.w1.length;
  return [L.left + (r + 0.5) * ((L.right - L.left) / n), yOf({ L, lo, hi }, ms), 0.4];
}

export function sectorScene(o: SectorOpts): SceneSpec {
  const L = o.L ?? L_STEPS, w = o.w, n = w.w1.length;
  const [lo, hi] = o.domain ?? domainOf(w);
  const f: Frame = { L, lo, hi };
  const dx = (L.right - L.left) / n, size = Math.min(0.24, dx * 1.5);
  const xOf = (r: number): number => L.left + (r + 0.5) * dx;
  const rank = new Array<number>(n);
  w.order.forEach((i, r) => (rank[i] = r));
  const one = o.shown ?? w.w1, two = o.w2 ?? w.w2, p = o.week2 ?? null;
  const at2 = (i: number): number => (p === null ? one[i] : lerp(one[i], two[i], p));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [L.left, L.bot, 0], to: [L.left, L.top, 0], ticks: msTicks(lo, hi), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'axis', id: 'os-x', from: [L.left, L.bot, 0], to: [L.right, L.bot, 0], ticks: [{ t: 0.5 / n, label: '1' }, { t: (n - 0.5) / n, label: fmtInt(n) }], title: o.xTitle ?? 'sektory od najszybszego w tygodniu 1' },
    { kind: 'lines', id: 'srednia', series: [{ key: 'm', points: [[L.left, yOf(f, MU), -0.1], [L.right, yOf(f, MU), -0.1]], color: 'muted', width: 2, tags: ['srednia'] }] },
  ];
  const labels: LabelItem[] = [{ key: 'm', pos: [L.left + 0.15, yOf(f, MU) + 0.3, 0.3], text: `średnia Stacji ${fmtInt(MU)} ms`, style: 'muted', anchor: 'left', tags: ['srednia'] }];
  const ring = (idx: readonly number[] | undefined, key: string, opacity: number, tag: string): BlockItem[] => (idx ?? []).map((i) => ({
    key: `${key}${i}`, pos: [xOf(rank[i]), yOf(f, one[i]), -0.2], size: size * 1.9, color: 'accent', opacity, tags: [tag],
  }));
  const rings = [...ring(o.outline, 'o', 0.55, 'wybrane'), ...ring(o.outline2, 'h', 0.3, 'naprawione')];
  if (rings.length) actors.push({ kind: 'blocks', id: 'obwodki', shape: 'sphere', items: rings });
  if (o.truth) {
    const series: LineSeries[] = [];
    w.order.forEach((i, r) => {
      series.push({ key: `p${i}`, points: [[xOf(r) - dx * 0.45, yOf(f, w.level[i]), 0.1], [xOf(r) + dx * 0.45, yOf(f, w.level[i]), 0.1]], color: 'ink', width: 2, dashed: true, tags: ['poziom'] });
      series.push({ key: `s${i}`, points: [[xOf(r), yOf(f, w.level[i]), 0.05], [xOf(r), yOf(f, one[i]), 0.05]], color: 'blueSoft', width: 2, tags: ['szum'] });
    });
    actors.push({ kind: 'lines', id: 'prawda', series });
    if (o.truthLabel !== false) labels.push({ key: 'p', pos: [L.right, L.bot + 0.35, 0.3], text: 'kreski: prawdziwy poziom, tylko w symulacji', style: 'muted', anchor: 'right', tags: ['poziom'] });
  }
  if (p !== null) {
    actors.push({ kind: 'lines', id: 'drogi', series: w.order.map((i, r) => ({
      key: `d${i}`, points: [[xOf(r), yOf(f, one[i]), 0], [xOf(r), yOf(f, at2(i)), 0]] as Vec3[], color: 'muted' as const, width: 1.5, tags: ['zmiana'],
    })) });
  }
  if (!o.empty) actors.push({ kind: 'blocks', id: 'tydzien1', shape: 'sphere', items: w.order.map((i, r) => ({
    key: `a${i}`, pos: [xOf(r), yOf(f, one[i]), 0.2], size, color: 'blue', tags: ['tydzien1'], info: `sektor ${i + 1}: ${f1(one[i])} ms`,
  })) });
  for (const l of o.extraLabels ?? []) labels.push(l);
  if (p !== null) {
    actors.push({ kind: 'blocks', id: 'tydzien2', shape: 'sphere', items: w.order.map((i, r) => ({
      key: `b${i}`, pos: [xOf(r), yOf(f, at2(i)), 0.25], size, color: 'orange', tags: ['tydzien2'], info: `sektor ${i + 1}: tydzień 2 ${f1(two[i])} ms`,
    })) });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: L.cam, actors, overlays: o.overlays, caption: o.caption };
}

// ───────────── widok „punkty”: tydzień 1 × tydzień 2 ─────────────

/** Odcinek prostej y = a + b·x przycięty do kwadratu [lo, hi]². */
function clipLine(a: number, b: number, lo: number, hi: number): [number, number][] {
  const pts: [number, number][] = [];
  for (const x of [lo, hi]) { const y = a + b * x; if (y >= lo - 1e-9 && y <= hi + 1e-9) pts.push([x, y]); }
  if (b !== 0) for (const y of [lo, hi]) { const x = (y - a) / b; if (x > lo && x < hi) pts.push([x, y]); }
  pts.sort((p, q) => p[0] - q[0]);
  return pts.length >= 2 ? [pts[0], pts[pts.length - 1]] : [[lo, MU], [hi, MU]];
}

export interface ScatterOpts { w: World; L?: Layout; overlays?: OverlaySpec[]; caption: string; fit?: boolean }
export function scatterScene(o: ScatterOpts): SceneSpec {
  const L = o.L ?? L_SCATTER, w = o.w, [lo, hi] = domainOf(w);
  const f: Frame = { L, lo, hi };
  const P = (x: number, y: number, z: number): Vec3 => [xOfMs(f, x), yOf(f, y), z];
  const n = w.w1.length, size = n > 100 ? 0.14 : 0.2;
  const fit = slopeOf(w), seg = clipLine(fit.intercept, fit.slope, lo, hi);
  const series: LineSeries[] = [{ key: 'diag', points: [P(lo, lo, 0.1), P(hi, hi, 0.1)], color: 'ink', width: 2, dashed: true, tags: ['przekatna'] }];
  if (o.fit !== false) series.push({ key: 'fit', points: [P(seg[0][0], seg[0][1], 0.3), P(seg[1][0], seg[1][1], 0.3)], color: 'orange', width: 4, tags: ['prosta'] });
  const labels: LabelItem[] = [{ key: 'diag', pos: [xOfMs(f, hi) - 0.2, yOf(f, hi) - 0.1, 0.4], text: 'tydzień 2 = tydzień 1', style: 'normal', color: 'ink', anchor: 'right', tags: ['przekatna'] }];
  if (o.fit !== false) labels.push({ key: 'fit', pos: [xOfMs(f, seg[1][0]) - 0.1, yOf(f, seg[1][1]) - 0.45, 0.4], text: 'prosta regresji', style: 'normal', color: 'orange', anchor: 'right', tags: ['prosta'] });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [L.left, L.bot, 0], to: [L.left, L.top, 0], ticks: msTicks(lo, hi), tickDir: [-1, 0, 0], title: 'tydzień 2 [ms]' },
    { kind: 'axis', id: 'os-x', from: [L.left, L.bot, 0], to: [L.right, L.bot, 0], ticks: msTicks(lo, hi), title: 'tydzień 1 [ms]' },
    { kind: 'lines', id: 'proste', series },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: w.w1.map((x, i) => ({ key: `s${i}`, pos: P(x, w.w2[i], 0.2), size, color: 'blue', opacity: 0.85, tags: ['sektor'], info: `sektor ${i + 1}: ${f1(x)} → ${f1(w.w2[i])} ms` })) },
    { kind: 'labels', id: 'podpisy-prostych', items: labels },
  ];
  return { camera: L.cam, actors, overlays: o.overlays, caption: o.caption };
}

// ───────────── widok „histogram” (piaskownica) ─────────────

export function histogramScene(changes: readonly number[], expected: number, caption: string, overlays?: OverlaySpec[]): SceneSpec {
  const L = L_STEPS, lo = Math.min(-6, Math.floor(Math.min(...changes))), hi = Math.max(2, Math.ceil(Math.max(...changes))), bins = (hi - lo) * 2;
  const counts = new Array<number>(bins).fill(0);
  for (const c of changes) counts[Math.min(bins - 1, Math.max(0, Math.floor((c - lo) * 2)))]++;
  const top = Math.max(...counts, 1), xOf = (v: number): number => L.left + ((v - lo) / (hi - lo)) * (L.right - L.left), bw = (L.right - L.left) / bins;
  const h = (c: number): number => Math.max(0.001, (c / top) * (L.top - L.bot));
  const xt = axisTicks([lo, hi], 6, fmtInt);
  return {
    camera: L.cam, overlays, caption,
    actors: [
      { kind: 'axis', id: 'os-x', from: [L.left, L.bot, 0], to: [L.right, L.bot, 0], ticks: xt, title: '„poprawa” wybranych: tydzień 2 − tydzień 1 [ms]' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: counts.map((c, b) => ({ key: `h${b}`, pos: [L.left + (b + 0.5) * bw, L.bot + h(c) / 2, 0], size: [bw * 0.9, h(c), 0.1], color: 'blueSoft', tags: ['tygodnie'], info: `${fmtInt(c)} tygodni` })) },
      { kind: 'lines', id: 'znaczniki', series: [
        { key: 'zero', points: [[xOf(0), L.bot, 0.2], [xOf(0), L.top, 0.2]], color: 'ink', width: 2, dashed: true, tags: ['zero'] },
        { key: 'ocz', points: [[xOf(expected), L.bot, 0.25], [xOf(expected), L.top, 0.25]], color: 'orange', width: 3, tags: ['oczekiwana'] },
      ] },
      { kind: 'labels', id: 'podpisy-znacznikow', items: [
        { key: 'zero', pos: [xOf(0) + 0.15, L.top - 0.3, 0.3], text: 'zero', style: 'normal', color: 'ink', anchor: 'left', tags: ['zero'] },
        { key: 'ocz', pos: [xOf(expected) - 0.15, L.top - 0.3, 0.3], text: `ze wzoru ${s2(expected)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['oczekiwana'] },
      ] },
    ],
  };
}

// ───────────── liczby do pokazania (z pokazanych zaokrągleń) ─────────────

export interface Shown { m1: number; m2: number; change: number; sum1: number; noise1: number; noise2: number; level: number }
/** Średnie grupy do pokazania: suma do 2 miejsc, średnia z pokazanej sumy, zmiana i poziom z pokazanych średnich. */
export function shownGroup(w: World, idx: readonly number[], w2: readonly number[] = w.w2): Shown {
  let s1 = 0, s2v = 0, n1 = 0, n2 = 0;
  for (const i of idx) { s1 += w.w1[i]; s2v += w2[i]; n1 += w.w1[i] - w.level[i]; n2 += w2[i] - w.level[i]; }
  const k = idx.length, m1 = r2(r2(s1) / k), m2 = r2(r2(s2v) / k), noise1 = r2(n1 / k);
  return { m1, m2, change: r2(m2 - m1), sum1: r2(s1), noise1, noise2: r2(n2 / k), level: r2(m1 - noise1) };
}

// ───────────── tabele ─────────────

export interface Row { name: string; cells: string[]; tag?: string; strong?: boolean }
export function table(id: string, title: string, columns: string[], rows: readonly Row[], placement: 'corner' | 'corner-left' = 'corner-left'): OverlaySpec {
  return { kind: 'table', id, title, columns, placement, rows: rows.map((r) => ({ header: r.name, cells: r.cells.map((text) => ({ text, tag: r.tag, strong: r.strong })) })) };
}
