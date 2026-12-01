/**
 * Lekcja 7.7 — sceny (płaskie). Kroki i piaskownica: lewy rysunek — dwa dzwony w szerokościach dzwonu
 * (błąd standardowy różnicy) z granicą i klamrami; prawy — potrzebna liczebność na grupę w funkcji efektu
 * (oś pionowa logarytmiczna); u dołu tabela kalkulatora. Pułapki i zadanie 3 mają własne, mniejsze sceny.
 * Kolory: niebieski = świat bez efektu, pomarańczowy = świat z efektem, accent = bieżące ustawienie i alarmy.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { type Plan, type Sides, zCrit, zPower } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20, viewWidth: 21.6 };
const AXIS_Y = -2.0, PLOT_H = 8.2, BELL_H = 6.5;
const U0 = -3, U1 = 7.5, LX0 = -10.2, LX1 = -1.2, RX0 = 2.8, RX1 = 10.3;
const ux = (u: number): number => LX0 + ((Math.min(U1, Math.max(U0, u)) - U0) / (U1 - U0)) * (LX1 - LX0);
const SQRT_2PI = Math.sqrt(2 * Math.PI);
const pdf = (u: number): number => Math.exp(-0.5 * u * u) / SQRT_2PI;
const BELL_K = BELL_H * SQRT_2PI;
const N_LO = 10, N_HI = 100_000;
const ny = (n: number): number => AXIS_Y + ((Math.log10(Math.min(N_HI, Math.max(N_LO, n))) - 1) / 4) * PLOT_H;
const CURVE_PTS = 100, BAR_DU = 0.1, BARS = Math.round((U1 - U0) / BAR_DU), DOT_DU = 0.25;

export interface CurveView {
  xMin: number; xMax: number; ticks: number[]; tickDigits: number; title: string;
  /** Potrzebna liczebność dla wartości efektu na osi poziomej. */
  nOf: (x: number) => number;
  point: [number, number] | null;
  perDay: number;
}
export interface CalcView {
  plan: Plan;
  /** Błąd standardowy różnicy w jednostkach efektu (do podpisów granicy i efektu). */
  se: number;
  unit: string;
  unitDigits: number;
  brackets: boolean;
  curve: CurveView | null;
  /** Miary testowe eksperymentów (kropki na lewym rysunku) i ile z nich pokazać. */
  dots: null | { zs: readonly number[]; shown: number };
  table: OverlaySpec | null;
  caption: string;
}

const bracket = (key: string, a: number, b: number, y: number, color: 'ink' | 'orange' | 'blue'): { key: string; points: Vec3[]; color: typeof color; width: number } =>
  ({ key, points: [[a, y + 0.25, 0.3], [a, y, 0.3], [b, y, 0.3], [b, y + 0.25, 0.3]], color, width: 2 });

function rightPlot(c: CurveView): ActorSpec[] {
  const rx = (x: number): number => RX0 + ((Math.min(c.xMax, Math.max(c.xMin, x)) - c.xMin) / (c.xMax - c.xMin)) * (RX1 - RX0);
  const pts: Vec3[] = Array.from({ length: CURVE_PTS }, (_, i) => {
    const x = c.xMin + ((c.xMax - c.xMin) * i) / (CURVE_PTS - 1);
    return [rx(x), ny(c.nOf(x)), 0.1];
  });
  const week = c.perDay * 7, wy = ny(week);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-efekt', from: [RX0, AXIS_Y, 0], to: [RX1, AXIS_Y, 0], tickDir: [0, -1, 0], title: c.title,
      ticks: c.ticks.map((v) => ({ t: (v - c.xMin) / (c.xMax - c.xMin), label: fmtFixed(v, c.tickDigits) })) },
    { kind: 'axis', id: 'os-n', from: [RX0, AXIS_Y, 0], to: [RX0, AXIS_Y + PLOT_H, 0], tickDir: [-1, 0, 0], title: 'sesji na grupę',
      ticks: [10, 100, 1000, 10_000, 100_000].map((v, i) => ({ t: i / 4, label: fmtInt(v) })) },
    { kind: 'lines', id: 'krzywa', series: [
      { key: 'n', points: pts, color: 'orange', width: 3, tags: ['liczebnosc'] },
      { key: 'tydzien', points: [[RX0, wy, 0.05], [RX1, wy, 0.05]], color: 'ink', width: 1.5, dashed: true, tags: ['dni'] },
    ] },
  ];
  const labels: LabelItem[] = [
    { key: 'tydzien', pos: [RX1, wy + 0.4, 0.3], text: `${fmtInt(c.perDay)} sesji dziennie × 7 dni`, style: 'muted', anchor: 'right', tags: ['dni'] },
  ];
  const p = c.point ?? [c.xMin, N_LO];
  actors.push({ kind: 'blocks', id: 'punkt', shape: 'sphere', items: [{ key: 'p', pos: [rx(p[0]), ny(p[1]), 0.4], size: [0.4, 0.4, 0.4], color: 'accent', glow: true,
    opacity: c.point ? 1 : 0, tags: ['liczebnosc'], info: `efekt ${fmtNum(p[0], 3)}: ${fmtInt(p[1])} sesji na grupę` }] });
  actors.push({ kind: 'labels', id: 'podpisy-prawe', items: labels });
  return actors;
}

export function calcScene(v: CalcView): SceneSpec {
  const zc = zCrit(v.plan), zp = Math.max(0, zPower(v.plan)), center = zc + zp, two = v.plan.sides === 2;
  const bars = (key: string, centerU: number, color: 'blue' | 'orange', tag: string): BlockItem[] => Array.from({ length: BARS }, (_, i) => {
    const u = U0 + BAR_DU * (i + 0.5), on = u > zc || (two && u < -zc), h = on ? Math.max(0.001, pdf(u - centerU) * BELL_K) : 0.001;
    return { key: `${key}${i}`, pos: [ux(u), AXIS_Y + h / 2, key === 'b' ? 0.05 : 0.15], size: [BAR_DU * 0.857 * 0.9, h, 0.05], color, opacity: on ? 0.55 : 0, tags: [tag] };
  });
  const curve = (c: number): Vec3[] => Array.from({ length: 141 }, (_, i) => {
    const u = U0 + ((U1 - U0) * i) / 140;
    return [ux(u), AXIS_Y + pdf(u - c) * BELL_K, 0.2];
  });
  const fmtU = (x: number): string => `${fmtFixed(x, v.unitDigits)}${v.unit}`;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-u', from: [LX0, AXIS_Y, 0], to: [LX1, AXIS_Y, 0], tickDir: [0, -1, 0],
      ticks: [{ t: -U0 / (U1 - U0), label: '0' }, { t: (zc - U0) / (U1 - U0) }, { t: (center - U0) / (U1 - U0) }] },
    { kind: 'blocks', id: 'pola', shape: 'box', items: [...bars('b', 0, 'blue', 'alarm'), ...bars('o', center, 'orange', 'moc')] },
    { kind: 'lines', id: 'dzwony', series: [
      { key: 'bez', points: curve(0), color: 'blue', width: 2.5, tags: ['bez'] },
      { key: 'z', points: curve(center), color: 'orange', width: 2.5, tags: ['z'] },
      { key: 'granica', points: [[ux(zc), AXIS_Y, 0.3], [ux(zc), AXIS_Y + BELL_H + 0.3, 0.3]], color: 'ink', width: 2, dashed: true, tags: ['granica'] },
      { key: 'granica-l', points: [[ux(-zc), AXIS_Y, 0.3], [ux(-zc), AXIS_Y + BELL_H + 0.3, 0.3]], color: 'ink', width: 2, dashed: true, opacity: two ? 1 : 0, tags: ['granica'] },
    ] },
    { kind: 'lines', id: 'klamry', series: [
      bracket('k1', ux(0), ux(zc), AXIS_Y - 0.95, 'blue'),
      bracket('k2', ux(zc), ux(center), AXIS_Y - 0.95, 'orange'),
      bracket('k3', ux(0), ux(center), AXIS_Y - 1.85, 'ink'),
    ].map((s) => ({ ...s, opacity: v.brackets ? 1 : 0, tags: ['klamry'] })) },
  ];
  const bo = v.brackets ? 1 : 0;
  const labels: LabelItem[] = [
    { key: 'bez', pos: [ux(0) - 0.3, AXIS_Y + BELL_H + 0.5, 0.3], text: 'bez efektu', style: 'muted', color: 'blue', anchor: 'right', tags: ['bez'] },
    { key: 'z', pos: [ux(center) + 0.3, AXIS_Y + BELL_H + 0.5, 0.3], text: 'z efektem', style: 'muted', color: 'orange', anchor: 'left', tags: ['z'] },
    { key: 'granica', pos: [ux(zc), AXIS_Y + BELL_H + 1.4, 0.3], text: `granica ${fmtU(zc * v.se)}`, style: 'muted', tags: ['granica'] },
    { key: 'efekt', pos: [ux(center), AXIS_Y + BELL_H + 2.3, 0.3], text: `efekt ${fmtU(center * v.se)}`, style: 'value', color: 'orange', tags: ['z'] },
    { key: 'k1', pos: [ux(zc) - 0.1, AXIS_Y - 1.4, 0.3], text: fmtFixed(zc, 2), color: 'blue', anchor: 'right', opacity: bo, tags: ['klamry'] },
    { key: 'k2', pos: [ux(zc) + 0.1, AXIS_Y - 1.4, 0.3], text: fmtFixed(zp, 2), color: 'orange', anchor: 'left', opacity: bo, tags: ['klamry'] },
    { key: 'k3', pos: [ux(center / 2), AXIS_Y - 2.3, 0.3], text: `${fmtFixed(center, 2)} szerokości = efekt`, opacity: bo, tags: ['klamry'] },
  ];
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  if (v.dots) {
    const stack = new Map<number, number>(), dh = BELL_K / (v.dots.zs.length * DOT_DU);
    actors.push({ kind: 'blocks', id: 'eksperymenty', shape: 'box', items: v.dots.zs.map((z, i) => {
      const b = Math.round(Math.min(U1, Math.max(U0, z)) / DOT_DU), h = stack.get(b) ?? 0;
      stack.set(b, h + 1);
      const hit = z > zc || (two && z < -zc);
      return { key: i, pos: [ux(b * DOT_DU), AXIS_Y + dh * (h + 0.5), 0.5], size: [DOT_DU * 0.857 * 0.85, dh * 0.85, 0.05],
        color: hit ? 'accent' : 'orangeSoft', opacity: i < v.dots!.shown ? 0.95 : 0, tags: [hit ? 'wykrycie' : 'przeoczenie'],
        info: `eksperyment ${i + 1}: miara testowa ${fmtFixed(z, 2)}` };
    }) });
  }
  if (v.curve) actors.push(...rightPlot(v.curve));
  const spec: SceneSpec = { camera: CAM, actors, caption: v.caption };
  if (v.table) spec.overlays = [v.table];
  return spec;
}

/** Tabela kalkulatora: cztery wejścia i cztery wyniki. */
export function calcTable(rows: Array<[string, string, string, string]>): OverlaySpec {
  return { kind: 'table', id: 'kalkulator', placement: 'bottom', columns: ['wejście', 'wynik', 'wartość'],
    rows: rows.map(([h, a, b, c], i) => ({ header: h, cells: [{ text: a }, { text: b }, { text: c, strong: i === 1 }] })) };
}

export const sidesText = (s: Sides): string => (s === 2 ? 'dwustronnie' : 'jednostronnie');

// ───────────────────────────── małe sceny (pułapki, zadanie 3) ─────────────────────────────

export const SMALL_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 14.8 };
const SX0 = -5, SX1 = 6.4, SY0 = -3, SY1 = 3.4;

/** Oś pozioma i pionowa małej sceny z kreskami w jednostkach danych. */
function smallAxes(xd: [number, number], xt: number[], xTitle: string, xDig: number, yd: [number, number], yt: number[], yTitle: string, yFmt: (v: number) => string): ActorSpec[] {
  return [
    { kind: 'axis', id: 'os-x', from: [SX0, SY0, 0], to: [SX1, SY0, 0], tickDir: [0, -1, 0], title: xTitle,
      ticks: xt.map((v) => ({ t: (v - xd[0]) / (xd[1] - xd[0]), label: fmtFixed(v, xDig) })) },
    { kind: 'axis', id: 'os-y', from: [SX0, SY0, 0], to: [SX0, SY1, 0], tickDir: [-1, 0, 0], title: yTitle,
      ticks: yt.map((v) => ({ t: (v - yd[0]) / (yd[1] - yd[0]), label: yFmt(v) })) },
  ];
}
const sx = (x: number, d: [number, number]): number => SX0 + ((Math.min(d[1], Math.max(d[0], x)) - d[0]) / (d[1] - d[0])) * (SX1 - SX0);
const sy = (y: number, d: [number, number]): number => SY0 + ((Math.min(d[1], Math.max(d[0], y)) - d[0]) / (d[1] - d[0])) * (SY1 - SY0);

/** Pułapka 1: wartość p eksperymentu a „moc po fakcie”. */
export function postHocScene(points: ReadonlyArray<{ p: number; power: number; effect: boolean }>, curve: ReadonlyArray<[number, number]>, showCurve: boolean, caption: string): SceneSpec {
  const xd: [number, number] = [0, 1], yd: [number, number] = [0, 1];
  return { camera: SMALL_CAM, caption, actors: [
    ...smallAxes(xd, [0, 0.2, 0.4, 0.6, 0.8, 1], 'wartość p eksperymentu', 1, yd, [0, 0.5, 1], 'moc po fakcie', (v) => `${fmtNum(v * 100)}%`),
    { kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: curve.map(([p, w]) => [sx(p, xd), sy(w, yd), 0.1] as Vec3), color: 'ink', width: 2, opacity: showCurve ? 0.8 : 0 }] },
    { kind: 'blocks', id: 'eksperymenty', shape: 'box', items: points.map((q, i) => ({ key: i, pos: [sx(q.p, xd), sy(q.power, yd), 0.2], size: [0.1, 0.1, 0.05],
      color: q.effect ? 'orange' : 'blue', opacity: 0.85, tags: [q.effect ? 'z' : 'bez'], info: `p = ${fmtFixed(q.p, 3)}, moc po fakcie ${fmtFixed(q.power * 100, 1)}%` })) },
  ] };
}

/** Pułapka 2: najmniejszy wykrywalny efekt przy danym efekcie schematu (słupek) na tle celu buildu i 30 + 30 sesji. */
export function deffScene(mde: number, goal: number, sessionsMde: number, sessions: number, caption: string): SceneSpec {
  const yd: [number, number] = [0, 3.2], x = 0.7, h = sy(mde, yd) - SY0;
  const line = (key: string, y: number, color: 'ink' | 'blue'): { key: string; points: Vec3[]; color: typeof color; width: number; dashed: boolean } =>
    ({ key, points: [[SX0, sy(y, yd), 0.1], [SX1, sy(y, yd), 0.1]], color, width: 1.5, dashed: true });
  return { camera: SMALL_CAM, caption, actors: [
    { kind: 'axis', id: 'os-y', from: [SX0, SY0, 0], to: [SX0, SY1, 0], tickDir: [-1, 0, 0], title: 'wykrywalne od (ms)',
      ticks: [0, 1, 2, 3].map((v) => ({ t: v / 3.2, label: fmtNum(v) })) },
    { kind: 'axis', id: 'os-x', from: [SX0, SY0, 0], to: [SX1, SY0, 0], tickDir: [0, -1, 0], ticks: [] },
    { kind: 'blocks', id: 'slupek', shape: 'box', items: [{ key: 'm', pos: [x, SY0 + Math.max(0.001, h) / 2, 0], size: [1.6, Math.max(0.001, h), 0.2], color: 'orange', tags: ['mde'] }] },
    { kind: 'lines', id: 'linie', series: [line('cel', goal, 'ink'), line('sesje', sessionsMde, 'blue')] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'm', pos: [x, SY0 + h + 0.35, 0.3], text: `${fmtFixed(mde, 2)} ms`, style: 'value', color: 'orange' },
      { key: 'cel', pos: [SX1, sy(goal, yd) + 0.3, 0.3], text: `cel buildu ${fmtFixed(goal, 2)} ms`, style: 'muted', anchor: 'right' },
      { key: 'sesje', pos: [SX0 + 0.2, sy(sessionsMde, yd) + 0.3, 0.3], text: `${fmtInt(sessions)} + ${fmtInt(sessions)} sesji: ${fmtFixed(sessionsMde, 2)} ms`, style: 'muted', color: 'blue', anchor: 'left' },
    ] },
  ] };
}

/** Pułapka 3: wyniki pilotów (skrócenie klatki, ms) w słupkach co 0,25 ms; istotne podświetlone. */
export function pilotsScene(diffs: ReadonlyArray<{ diff: number; significant: boolean }>, onlySig: boolean, truth: number, sigMean: number | null, caption: string): SceneSpec {
  const xd: [number, number] = [-2.5, 5], bin = 0.25, dh = 0.17, stack = new Map<number, number>();
  const items: BlockItem[] = diffs.map((q, i) => {
    const b = Math.round(Math.min(xd[1], Math.max(xd[0], q.diff)) / bin), h = stack.get(b) ?? 0;
    stack.set(b, h + 1);
    return { key: i, pos: [sx(b * bin, xd), SY0 + dh * (h + 0.5), 0.2], size: [0.2, dh * 0.85, 0.05], color: q.significant ? 'accent' : 'orangeSoft',
      opacity: onlySig && !q.significant ? 0.08 : 0.9, glow: q.significant, tags: [q.significant ? 'istotny' : 'nieistotny'], info: `pilot ${i + 1}: ${fmtFixed(q.diff, 2)} ms` };
  });
  const vline = (key: string, x: number, color: 'ink' | 'accent', op: number): { key: string; points: Vec3[]; color: typeof color; width: number; dashed: boolean; opacity: number } =>
    ({ key, points: [[sx(x, xd), SY0, 0.3], [sx(x, xd), SY1 - 0.5, 0.3]], color, width: 2, dashed: color === 'ink', opacity: op });
  const sm = sigMean ?? truth;
  return { camera: SMALL_CAM, caption, actors: [
    { kind: 'axis', id: 'os-x', from: [SX0, SY0, 0], to: [SX1, SY0, 0], tickDir: [0, -1, 0], title: 'skrócenie klatki w pilocie (ms)',
      ticks: [-2, -1, 0, 1, 2, 3, 4, 5].map((v) => ({ t: (v - xd[0]) / (xd[1] - xd[0]), label: fmtNum(v) })) },
    { kind: 'blocks', id: 'piloty', shape: 'box', items },
    { kind: 'lines', id: 'linie', series: [vline('prawda', truth, 'ink', 1), vline('istotne', sm, 'accent', sigMean === null ? 0 : 1)] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'prawda', pos: [sx(truth, xd) - 0.1, SY1 - 0.3, 0.3], text: `prawda ${fmtFixed(truth, 2)} ms`, style: 'muted', anchor: 'right' },
      { key: 'istotne', pos: [sx(sm, xd) + 0.1, SY1 - 0.3, 0.3], text: `średnia istotnych ${fmtFixed(sm, 2)} ms`, style: 'muted', color: 'accent', anchor: 'left', opacity: sigMean === null ? 0 : 1 },
    ] },
  ] };
}

/** Zadanie 3: moc przy wybranej liczbie tygodni (jeden słupek) i linia 80%. */
export function weeksScene(weeks: number, maxWeeks: number, power: number, target: number, caption: string): SceneSpec {
  const xd: [number, number] = [0.5, maxWeeks + 0.5], yd: [number, number] = [0, 1], h = Math.max(0.001, sy(power, yd) - SY0);
  return { camera: SMALL_CAM, caption, actors: [
    ...smallAxes(xd, Array.from({ length: maxWeeks }, (_, i) => i + 1), 'tygodnie zbierania na każdą stronę', 0, yd, [0, 0.2, 0.4, 0.6, 0.8, 1], 'moc', (v) => `${fmtNum(v * 100)}%`),
    { kind: 'blocks', id: 'slupek', shape: 'box', items: [{ key: 'w', pos: [sx(weeks, xd), SY0 + h / 2, 0], size: [1.2, h, 0.2], color: power >= target ? 'orange' : 'orangeSoft', tags: ['moc'] }] },
    { kind: 'lines', id: 'cel', series: [{ key: 'c', points: [[SX0, sy(target, yd), 0.1], [SX1, sy(target, yd), 0.1]], color: 'ink', width: 1.5, dashed: true }] },
    { kind: 'labels', id: 'podpisy', items: [{ key: 'w', pos: [sx(weeks, xd), SY0 + h + 0.3, 0.3], text: `${fmtNum(power * 100, 0)}%`, style: 'value', color: 'orange' }] },
  ] };
}
