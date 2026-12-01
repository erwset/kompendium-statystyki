/**
 * Lekcja 9.13 — budowa scen. Górny wykres: sesje (oś x: awatary w Arenie, oś y: czas klatki), krzywa wielomianu, odstępy,
 * wiązki krzywych, prawda. Dolny wykres: średni kwadrat odstępu albo R² w zależności od stopnia (lub tabela walidacji).
 * Każdy obraz ma te same aktory (stałe id); ukryte mają krycie 0 albo zdegenerowane punkty, więc animacje nie migają.
 * Układ wynika z rozmiaru obszaru sceny w pikselach (kroki, piaskownica, pułapki, zadania mają różne).
 */
import { clamp01, ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt } from '../../engine/format';
import { frameBounds, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { AVATARS, BUNDLE_X, CURVE_X, MAX_DEGREE, X_MIN, curveAt, truthAt, type DegreeRow, type Sets } from './model';

// ───────────────────────────── układ ─────────────────────────────

export interface Chart { x0: number; y0: number; w: number; h: number; xDom: [number, number]; yDom: [number, number] }
export interface Frame { cam: CameraSpec; area: PixelArea; u: number; X: (px: number) => number; Y: (py: number) => number }

const LEFT_PX = 110, RIGHT_PX = 30;
export function frameOf(area: PixelArea): Frame {
  const cam: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: (22 * area.H) / area.W, viewWidth: 22 };
  const b = frameBounds(cam, area), u = unitsPerPixel(cam, area);
  return { cam, area, u, X: (px) => b.left + px * u, Y: (py) => b.top - py * u };
}
const chartAt = (f: Frame, topPx: number, axisPx: number, xDom: [number, number], yDom: [number, number]): Chart =>
  ({ x0: f.X(LEFT_PX), y0: f.Y(axisPx), w: (f.area.W - LEFT_PX - RIGHT_PX) * f.u, h: (axisPx - topPx) * f.u, xDom, yDom });
/** Dwa wykresy jeden pod drugim (górny 60% miejsca, dolny 40%) albo jeden na całą wysokość. */
export function layout(f: Frame, split: boolean, yDom: [number, number]): { up: Chart; low: Chart | null; lowTopPx: number } {
  const H = f.area.H, top = 0.03 * H + 30, bottom = 0.93 * H - 24;
  if (!split) return { up: chartAt(f, top, bottom, [0, 65], yDom), low: null, lowTopPx: bottom };
  const avail = bottom - top - (0.1 * H + 47), upH = 0.6 * avail, lowTop = top + upH + 0.1 * H + 47;
  return { up: chartAt(f, top, top + upH, [0, 65], yDom), low: chartAt(f, lowTop, bottom, [0.5, MAX_DEGREE + 0.5], [0, 3]), lowTopPx: lowTop };
}
export const sx = (c: Chart, v: number): number => c.x0 + ((v - c.xDom[0]) / (c.xDom[1] - c.xDom[0])) * c.w;
export const sy = (c: Chart, v: number): number => c.y0 + ((Math.min(c.yDom[1], Math.max(c.yDom[0], v)) - c.yDom[0]) / (c.yDom[1] - c.yDom[0])) * c.h;
const hidden = (c: Chart): Vec3[] => [[c.x0, c.y0, 0], [c.x0, c.y0, 0]];

/** Oś y górnego wykresu: co najmniej 5–30 ms, szersza, gdy dane wychodzą poza (piaskownica z dużym szumem). */
export function yDomFor(sets: Sets | null): [number, number] {
  if (!sets) return [5, 30];
  const all = [...sets.y1, ...sets.y2];
  return [Math.min(5, Math.floor(Math.min(...all) / 5) * 5), Math.max(30, Math.ceil(Math.max(...all) / 5) * 5)];
}

// ───────────────────────────── wykres stopni (dolny) ─────────────────────────────

export type SeriesId = 'ucz' | 't2' | 'cv';
export interface PlotSeries {
  values: readonly number[];
  color: Color;
  dashed?: boolean;
  /** 0…1: jak daleko narysowana. */
  reveal: number;
  label: string;
  /** Tylko te stopnie (zadanie z ręcznym liczeniem walidacji); domyślnie wszystkie. */
  only?: readonly number[];
}
export interface PlotCfg {
  yDom: [number, number];
  yTitle: string;
  yFmt: (v: number) => string;
  /** Przybliżona liczba kresek osi y (domyślnie 4). */
  yTicks?: number;
  xTitle: string;
  series: Record<SeriesId, PlotSeries | null>;
  /** Stopnie z pionową kreską (kolor accent). */
  markers: number[];
  /** Zapis wartości wystających ponad oś (np. „107,329”). */
  valueFmt: (v: number) => string;
  shown: boolean;
}
const SERIES_IDS: SeriesId[] = ['ucz', 't2', 'cv'];
const xDeg = (c: Chart, d: number): number => sx(c, d);
const DEGS: readonly number[] = Array.from({ length: MAX_DEGREE }, (_, i) => i + 1);

/** Linia łamana przez punkty (stopień, wartość) narysowana do ułamka `reveal` długości; zawsze MAX_DEGREE punktów (końcowe się powtarzają). */
function revealPoints(c: Chart, degs: readonly number[], vals: readonly number[], reveal: number, z: number): Vec3[] {
  const r = clamp01(reveal) * (degs.length - 1), k = Math.floor(r);
  const at = (i: number): [number, number] => [xDeg(c, degs[i]), sy(c, vals[degs[i] - 1])];
  const [ex, ey] = k >= degs.length - 1 ? at(degs.length - 1) : (() => { const [ax, ay] = at(k), [bx, by] = at(k + 1); return [lerp(ax, bx, r - k), lerp(ay, by, r - k)] as [number, number]; })();
  return Array.from({ length: MAX_DEGREE }, (_, i) => (i <= k && i < degs.length ? ([...at(i), z] as Vec3) : ([ex, ey, z] as Vec3)));
}

function plotActors(c: Chart, f: Frame, p: PlotCfg, labels: LabelItem[]): ActorSpec[] {
  const op = p.shown ? 1 : 0, top = c.y0 + c.h;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-bx', from: [c.x0, c.y0, 0], to: [c.x0 + c.w, c.y0, 0], ticks: Array.from({ length: MAX_DEGREE }, (_, i) => ({ t: (i + 0.5) / MAX_DEGREE, label: fmtInt(i + 1) })), title: p.xTitle, opacity: op },
    { kind: 'axis', id: 'os-by', from: [c.x0, c.y0, 0], to: [c.x0, top, 0], ticks: axisTicks(p.yDom, p.yTicks ?? 4, p.yFmt), tickDir: [-1, 0, 0], title: p.yTitle, opacity: op },
  ];
  const lines: LineSeries[] = [], dots: BlockItem[] = [];
  SERIES_IDS.forEach((id, j) => {
    const s = p.shown ? p.series[id] : null, degs = s ? (s.only ? [...s.only].sort((a, b) => a - b) : DEGS) : [], on = !!s && s.reveal > 0 && degs.length > 0;
    lines.push({ key: id, points: on ? revealPoints(c, degs, s!.values, s!.reveal, 0.1 + 0.01 * j) : DEGS.map(() => hidden(c)[0]), color: s?.color ?? 'muted', width: 3.5, dashed: s?.dashed, opacity: on ? 1 : 0, tags: [`linia-${id}`] });
    const R = on ? clamp01(s!.reveal) * (degs.length - 1) : -1;
    for (let d = 1; d <= MAX_DEGREE; d++) {
      const idx = degs.indexOf(d), shown = on && idx >= 0;
      dots.push({ key: `${id}${d}`, pos: [xDeg(c, d), s ? sy(c, s.values[d - 1]) : c.y0, 0.15 + 0.01 * j], size: 0.2, color: s?.color ?? 'muted', opacity: shown ? clamp01(R - idx + 1) : 0, tags: [`linia-${id}`],
        info: s && shown ? `${s.label}, stopień ${d}: ${p.valueFmt(s.values[d - 1])}` : undefined });
    }
    // wartości wystające ponad oś: w każdym ciągu sąsiednich stopni podpisana jest tylko największa
    if (s && on && s.reveal >= 0.999) {
      let run: number[] = [];
      const flush = (): void => {
        if (!run.length) return;
        const d = run.reduce((best, k) => (s.values[k - 1] > s.values[best - 1] ? k : best), run[0]);
        labels.push({ key: `w-${id}-${d}`, pos: [xDeg(c, d), top + 1 * f.u, 0.3], text: p.valueFmt(s.values[d - 1]), style: 'muted', color: s.color, anchor: d === MAX_DEGREE ? 'right' : 'bottom', tags: [`linia-${id}`] });
        run = [];
      };
      for (let d = 1; d <= MAX_DEGREE; d++) { if (degs.includes(d) && s.values[d - 1] > p.yDom[1]) run.push(d); else flush(); }
      flush();
    }
  });
  actors.push({ kind: 'lines', id: 'b-linie', series: lines });
  actors.push({ kind: 'blocks', id: 'b-punkty', shape: 'sphere', items: dots });
  actors.push({ kind: 'lines', id: 'b-kreski', series: [0, 1].map((j) => (p.shown && j < p.markers.length
    ? { key: `m${j}`, points: [[xDeg(c, p.markers[j]), c.y0, 0.05], [xDeg(c, p.markers[j]), top, 0.05]] as Vec3[], color: 'accent' as Color, width: 2.5, opacity: 1, tags: ['stopien'] }
    : { key: `m${j}`, points: hidden(c), color: 'accent' as Color, width: 2.5, opacity: 0, tags: ['stopien'] })) });
  // legenda nad wykresem: kolorowe napisy obok tytułu osi
  if (p.shown) {
    let px = 220;
    for (const id of SERIES_IDS) {
      const s = p.series[id];
      if (!s || s.reveal <= 0) continue;
      labels.push({ key: `leg-${id}`, pos: [f.X(px), top + (0.03 * f.area.H + 15) * f.u, 0.3], text: s.label, style: 'muted', color: s.color, anchor: 'left', tags: [`linia-${id}`] });
      px += s.label.length * 6.6 + 22;
    }
  }
  return actors;
}

// ───────────────────────────── wykres sesji (górny) ─────────────────────────────

export interface Seg { x: number; y0: number; y1: number }
export interface SceneOpts {
  area: PixelArea;
  /** Dwa wykresy (sesje + stopnie) albo sam wykres sesji. */
  split: boolean;
  sets: Sets | null;
  /** Kulki tygodnia 1 (dane uczące) i 0…1: jak mocno pojawiły się kulki tygodnia 2. */
  show1?: boolean;
  week2?: number;
  /** Indeksy sesji uczących wyróżnionych jako odłożone: kolor i lampka. */
  held?: { idx: number[]; color: Color; glow: boolean } | null;
  /** Numer części (od 0) każdej sesji uczącej, do podpisów nad kulkami. */
  parts?: number[] | null;
  curve?: { values: readonly number[]; color?: Color; dashed?: boolean } | null;
  segs?: Seg[] | null;
  bundleA?: number[][] | null;
  bundleB?: number[][] | null;
  truth?: boolean;
  plot: PlotCfg | null;
  overlays?: OverlaySpec[];
  caption: string;
}
/** Odstępy sesji (o wysokościach `y`, na awatarach z tablicy) od krzywej; `grow` 0…1: od zera do pełnej długości. */
export const segsOf = (curve: readonly number[], y: readonly number[], grow = 1): Seg[] => AVATARS.map((x, i) => ({ x, y0: lerp(curveAt(curve, x), y[i], grow), y1: curveAt(curve, x) }));
const SEG_MAX = 20, BUNDLE_MAX = 20;
const Z = { ring: 0.04, dots2: 0.05, dots1: 0.06, seg: 0.08, truth: 0.09, curve: 0.12 };

export function lessonScene(o: SceneOpts): SceneSpec {
  const f = frameOf(o.area), yDom = yDomFor(o.sets), { up, low } = layout(f, o.split, yDom), top = up.y0 + up.h;
  const n = o.sets?.x.length ?? 0, base = n <= 20 ? 0.34 : Math.max(0.1, 0.34 * Math.sqrt(20 / n) * 1.1);
  const labels: LabelItem[] = [];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [up.x0, up.y0, 0], to: [up.x0 + up.w, up.y0, 0], ticks: axisTicks(up.xDom, 4, fmtInt), title: 'awatary w Arenie' },
    { kind: 'axis', id: 'os-y', from: [up.x0, up.y0, 0], to: [up.x0, top, 0], ticks: axisTicks(up.yDom, 5, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
  ];
  const held = new Set(o.held?.idx ?? []);
  const dots1: BlockItem[] = o.sets && o.show1 !== false ? o.sets.x.map((x, i) => ({
    key: `a${i}`, pos: [sx(up, x), sy(up, o.sets!.y1[i]), Z.dots1] as Vec3, size: base, color: held.has(i) ? o.held!.color : 'blue' as Color, glow: held.has(i) && o.held!.glow, tags: ['tydzien1'],
    info: `tydzień 1, sesja ${i + 1}: ${fmtInt(Math.round(x))} awatarów, ${fmtFixed(o.sets!.y1[i], 1)} ms` })) : [];
  const w2 = clamp01(o.week2 ?? 0), e2 = ease(w2);
  const dots2: BlockItem[] = [], rings: BlockItem[] = [];
  if (o.sets) o.sets.x2.forEach((x, i) => {
    const pos = [sx(up, x), sy(up, o.sets!.y2[i])] as const, info = `tydzień 2, sesja ${i + 1}: ${fmtInt(Math.round(x))} awatarów, ${fmtFixed(o.sets!.y2[i], 1)} ms`;
    rings.push({ key: `r${i}`, pos: [...pos, Z.ring], size: base * 1.5 * e2, color: 'blue', opacity: w2, tags: ['tydzien2'], info });
    dots2.push({ key: `b${i}`, pos: [...pos, Z.dots2], size: base * 1.05 * e2, color: 'blueSoft', opacity: w2, tags: ['tydzien2'], info });
  });
  actors.push({ kind: 'blocks', id: 'tydzien2-obw', shape: 'sphere', items: rings }, { kind: 'blocks', id: 'tydzien2', shape: 'sphere', items: dots2 }, { kind: 'blocks', id: 'tydzien1', shape: 'sphere', items: dots1 });

  const segs = o.segs ?? [];
  actors.push({ kind: 'lines', id: 'odstepy', series: Array.from({ length: SEG_MAX }, (_, i) => (i < segs.length
    ? { key: `o${i}`, points: [[sx(up, segs[i].x), sy(up, segs[i].y0), Z.seg], [sx(up, segs[i].x), sy(up, segs[i].y1), Z.seg]] as Vec3[], color: 'orangeSoft' as Color, width: 3, opacity: 1, tags: ['odstepy'] }
    : { key: `o${i}`, points: hidden(up), color: 'orangeSoft' as Color, width: 3, opacity: 0, tags: ['odstepy'] })) });
  const bundle = (id: string, curves: number[][] | null | undefined, color: Color, width: number, opacity: number): ActorSpec => ({ kind: 'lines', id, series: Array.from({ length: BUNDLE_MAX }, (_, i) => (curves && i < curves.length
    ? { key: `w${i}`, points: curves[i].map((v, j) => [sx(up, BUNDLE_X[j]), sy(up, v), Z.curve - 0.01] as Vec3), color, width, opacity, tags: ['wiazka'] }
    : { key: `w${i}`, points: BUNDLE_X.map(() => hidden(up)[0]), color, width, opacity: 0, tags: ['wiazka'] })) });
  actors.push(bundle('wiazka-a', o.bundleA, 'orange', 2, 0.55), bundle('wiazka-b', o.bundleB, 'orangeSoft', 2.5, 0.9));
  actors.push({ kind: 'lines', id: 'prawda', series: [{ key: 't', points: o.truth ? CURVE_X.map((a) => [sx(up, a), sy(up, truthAt(a)), Z.truth] as Vec3) : CURVE_X.map(() => hidden(up)[0]), color: 'ink', width: 2, dashed: true, opacity: o.truth ? 1 : 0, tags: ['prawda'] }] });
  if (o.truth) labels.push({ key: 'prawda', pos: [sx(up, X_MIN + 2), sy(up, truthAt(X_MIN)) + 1.1, 0.3], text: 'prawda (tylko w symulacji)', style: 'muted', anchor: 'left', tags: ['prawda'] });
  const cv = o.curve;
  actors.push({ kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: cv ? CURVE_X.map((a, j) => [sx(up, a), sy(up, cv.values[j]), Z.curve] as Vec3) : CURVE_X.map(() => hidden(up)[0]), color: cv?.color ?? 'orange', width: 4.5, dashed: cv?.dashed, opacity: cv ? 1 : 0, tags: ['krzywa'] }] });
  if (o.parts && o.sets) o.parts.forEach((p, i) => labels.push({ key: `cz${i}`, pos: [sx(up, o.sets!.x[i]), sy(up, o.sets!.y1[i]) + 0.62, 0.3], text: fmtInt(p + 1), style: 'muted', anchor: 'center', tags: ['czesc'] }));

  if (low) actors.push(...plotActors(low, f, o.plot ?? EMPTY_PLOT, labels));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: f.cam, actors, overlays: o.overlays, caption: o.caption };
}
const EMPTY_PLOT: PlotCfg = { yDom: [0, 3], yTitle: 'średni kwadrat odstępu (ms²)', yFmt: fmtInt, xTitle: 'stopień wielomianu', series: { ucz: null, t2: null, cv: null }, markers: [], valueFmt: (v) => fmtFixed(v, 3), shown: false };

// ───────────────────────────── pojedynczy wykres stopni na całą wysokość (pułapka 1) ─────────────────────────────

export function degreeScene(area: PixelArea, plot: PlotCfg, caption: string): SceneSpec {
  const f = frameOf(area), H = area.H, top = 0.03 * H + 30, bottom = 0.93 * H - 24;
  const c: Chart = { ...chartAt(f, top, bottom, [0.5, MAX_DEGREE + 0.5], plot.yDom) };
  const labels: LabelItem[] = [];
  return { camera: f.cam, actors: [...plotActors(c, f, plot, labels), { kind: 'labels', id: 'podpisy', items: labels }], caption };
}

// ───────────────────────────── słupki (pułapka 2) ─────────────────────────────

export interface Bar { value: number; color: Color; tick: string; info: string }
/** Dwie grupy po trzy słupki: walidacja po sesjach, po graczach i prawda dla nowych graczy. */
export function barsScene(area: PixelArea, groups: { title: string; bars: Bar[] }[], caption: string, fmt: (v: number) => string): SceneSpec {
  const f = frameOf(area), H = area.H, top = 0.03 * H + 30, bottom = 0.93 * H - 24, g = groups.length, per = groups[0].bars.length;
  const hi = Math.max(3, Math.ceil(Math.max(...groups.flatMap((gr) => gr.bars.map((b) => b.value))))), c = chartAt(f, top, bottom, [0, g * (per + 1)], [0, hi]);
  const slot = (gi: number, bi: number): number => gi * (per + 1) + bi + 0.5 + 0.5;
  const ticks = groups.flatMap((gr, gi) => gr.bars.map((b, bi) => ({ t: slot(gi, bi) / (g * (per + 1)), label: b.tick })));
  const items: BlockItem[] = [], labels: LabelItem[] = [];
  groups.forEach((gr, gi) => gr.bars.forEach((b, bi) => {
    const h = Math.max(0.001, sy(c, b.value) - c.y0), x = sx(c, slot(gi, bi));
    items.push({ key: `s${gi}-${bi}`, pos: [x, c.y0 + h / 2, 0.1], size: [(c.w / (g * (per + 1))) * 0.8, h, 0.2], color: b.color, info: b.info });
    labels.push({ key: `v${gi}-${bi}`, pos: [x, c.y0 + h + 4 * f.u, 0.3], text: fmt(b.value), style: 'value', anchor: 'bottom', tags: ['slupek'] });
  }));
  for (let gi = 0; gi < g; gi++) labels.push({ key: `g${gi}`, pos: [sx(c, slot(gi, (per - 1) / 2)), c.y0 - (0.095 * H) * f.u, 0.3], text: groups[gi].title, style: 'normal', anchor: 'center', tags: ['grupa'] });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [c.x0, c.y0, 0], to: [c.x0 + c.w, c.y0, 0], ticks },
    { kind: 'axis', id: 'os-y', from: [c.x0, c.y0, 0], to: [c.x0, c.y0 + c.h, 0], ticks: axisTicks([0, hi], 4, fmtInt), tickDir: [-1, 0, 0], title: 'średni kwadrat odstępu (ms²)' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: f.cam, actors, caption };
}


// ───────────────────────────── ustawienia dolnego wykresu ─────────────────────────────

/** Dolny wykres z wierszy tabeli stopni; liczby 0…1 to jak daleko narysowana jest dana linia (0 — ukryta). */
export function stepsPlot(rows: readonly DegreeRow[], o: { ucz?: number; t2?: number; cv?: number; cvOnly?: readonly number[]; markers: number[]; shown: boolean; t2Label?: string; yTop?: number }): PlotCfg {
  const series = (key: 'train' | 'test' | 'cv', reveal: number | undefined, color: Color, label: string, dashed?: boolean): PlotSeries | null =>
    (reveal ?? 0) > 0 ? { values: rows.map((r) => r[key]), color, dashed, reveal: reveal!, label, only: key === 'cv' ? o.cvOnly : undefined } : null;
  return {
    yDom: [0, o.yTop ?? 3], yTitle: 'średni kwadrat odstępu (ms²)', yFmt: fmtInt, xTitle: 'stopień wielomianu', markers: o.markers, shown: o.shown,
    valueFmt: (v) => fmtFixed(v, 3),
    series: { ucz: series('train', o.ucz, 'blue', 'dane uczące'), t2: series('test', o.t2, 'orange', o.t2Label ?? 'tydzień 2', true), cv: series('cv', o.cv, 'orange', 'walidacja') },
  };
}
