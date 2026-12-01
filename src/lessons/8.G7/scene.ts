/**
 * Lekcja 8.G7 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   górna część lewej kolumny — wykres punktowy: gracze × czas klatki (niebieskie sesje przed, pomarańczowe po),
 *     jedna prosta (ink), reszty, dwie proste (niebieska, pomarańczowa), odcinek różnicy przy 40 graczach,
 *   dolna część — w kroku 1 średnie przed/po z przedziałami (szary odczyt testu t), potem słupki sum kwadratów reszt:
 *     jedna prosta (szary) kontra dwie proste (przed + po jeden na drugim) i zysk (klamra accent).
 * Pas na dole (świat bez efektu, rozkład F) rysuje szablon. Budowniczowie są też w piaskownicy i pułapkach.
 */
import { phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { axisTicks, linearScale } from '../../engine/scales';
import { bandFromPx, CARD_AREA, CARD_CAMERA, cardRectPx, type CardCtx } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries } from '../../engine/types';
import { tQuantile } from '../../stats/dist';
import { welchTTest } from '../../stats/htest';
import { BREAK, BUILDS, fitLine, valueAt, type Data } from './model';

export interface PxFrame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const bounds = (xs: ArrayLike<number>, from: number, to: number): [number, number] => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = from; i < to; i++) {
    lo = Math.min(lo, xs[i]);
    hi = Math.max(hi, xs[i]);
  }
  return [lo, hi];
};

export const X_DOMAIN: [number, number] = [5, 42];
export const Y_DOMAIN: [number, number] = [13, 23];

// ───────────────────────────── wykres punktowy z prostymi ─────────────────────────────

export interface PlotOptions {
  id?: string;
  cam: CameraSpec;
  area: PixelArea;
  frame: PxFrame;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  /** Sesje o numerze mniejszym niż trueSplit są „przed” (niebieskie). */
  trueSplit: number;
  /** Podział użyty do dwóch prostych (domyślnie trueSplit). */
  fitSplit?: number;
  xDomain: [number, number];
  yDomain: [number, number];
  /** Reszty: brak, do jednej prostej albo do dwóch. */
  resid: 'none' | 'pooled' | 'two';
  /** Krycie jednej prostej i dwóch prostych (0…1). */
  pooled: number;
  two: number;
  legend: boolean;
  /** Odcinek różnicy przewidywań dwóch prostych przy tej liczbie graczy (accent) i jego podpis. */
  effect?: { at: number; text: string } | null;
  titles: { x: string; y: string };
  /** Średnica kropki w px. */
  dot?: number;
}

export function plotActors(o: PlotOptions): ActorSpec[] {
  const id = o.id ?? 'wykres';
  const u = unitsPerPixel(o.cam, o.area);
  const band = bandFromPx(o.frame.left, o.frame.right, o.frame.top, o.frame.bottom, o.cam, o.area);
  const x0 = band.x0 + 44 * u;
  const x1 = band.x1 - 8 * u;
  const yTop = band.y1 - 36 * u;
  const yBot = band.y0 + 52 * u;
  const sx = linearScale(o.xDomain, [x0, x1]);
  const sy = linearScale(o.yDomain, [yBot, yTop]);
  const n = o.x.length;
  const split = o.fitSplit ?? o.trueSplit;
  const all = fitLine(o.x, o.y);
  const lb = fitLine(o.x, o.y, 0, split);
  const la = fitLine(o.x, o.y, split, n);
  const dot = (o.dot ?? 9) * u;

  const items: BlockItem[] = [];
  const resid: LineSeries[] = [];
  for (let i = 0; i < n; i++) {
    const before = i < o.trueSplit;
    items.push({ key: `s${i}`, pos: [sx(o.x[i]), sy(o.y[i]), 0], size: dot, color: before ? 'blue' : 'orange', tags: [before ? 'przed' : 'po'], info: `sesja ${i + 1}: ${fmtInt(o.x[i])} graczy, ${fmtFixed(o.y[i], 1)} ms` });
    const fitted = o.resid === 'two' ? valueAt(i < split ? lb : la, o.x[i]) : valueAt(all, o.x[i]);
    const color = o.resid === 'two' ? (i < split ? 'blueSoft' : 'orangeSoft') : 'muted';
    resid.push({ key: `r${i}`, points: [[sx(o.x[i]), sy(o.y[i]), 0.01], [sx(o.x[i]), sy(fitted), 0.01]], color, width: 2, opacity: o.resid === 'none' ? 0 : 1, tags: ['reszta'] });
  }

  const line = (key: string, l: ReturnType<typeof fitLine>, from: number, to: number, color: 'ink' | 'blue' | 'orange', opacity: number, width: number, tag: string): LineSeries => {
    const [lo, hi] = bounds(o.x, from, to);
    return { key, points: [[sx(lo), sy(valueAt(l, lo)), 0.02], [sx(hi), sy(valueAt(l, hi)), 0.02]], color, width, opacity, tags: [tag] };
  };
  const eff = o.effect ?? null;
  const ex = eff ? sx(eff.at) : x1;
  const ey0 = eff ? sy(valueAt(lb, eff.at)) : yBot;
  const ey1 = eff ? sy(valueAt(la, eff.at)) : yBot;
  const lines: LineSeries[] = [
    line('jedna', all, 0, n, 'ink', o.pooled, 3, 'jedna'),
    line('przed', lb, 0, split, 'blue', o.two, 4, 'przed'),
    line('po', la, split, n, 'orange', o.two, 4, 'po'),
    { key: 'roznica', points: [[ex, ey0, 0.03], [ex, ey1, 0.03]], color: 'accent', width: 5, opacity: eff ? 1 : 0, tags: ['roznica'] },
  ];

  const labels: LabelItem[] = [
    { key: 'y', pos: [band.x0, band.y1 - 11 * u, 0], text: o.titles.y, style: 'title', anchor: 'left', keepLit: true },
    { key: 'x', pos: [(x0 + x1) / 2, yBot - 41 * u, 0], text: o.titles.x, style: 'normal', anchor: 'center', keepLit: true },
    { key: 'leg-przed', pos: [x0 + 8 * u, yTop - 12 * u, 0], text: `przed (build ${BUILDS[0]})`, style: 'normal', color: 'blue', anchor: 'left', opacity: o.legend ? 1 : 0, keepLit: true },
    { key: 'leg-po', pos: [x0 + 150 * u, yTop - 12 * u, 0], text: `po (build ${BUILDS[1]})`, style: 'normal', color: 'orange', anchor: 'left', opacity: o.legend ? 1 : 0, keepLit: true },
    { key: 'roznica', pos: [x0 + 8 * u, yTop - 32 * u, 0], text: eff?.text ?? 'różnica', style: 'value', color: 'accent', anchor: 'left', opacity: eff ? 1 : 0, tags: ['roznica'] },
  ];
  return [
    { kind: 'axis', id: `${id}-os-x`, from: [x0, yBot, 0], to: [x1, yBot, 0], ticks: axisTicks(o.xDomain, 4, fmtInt) },
    { kind: 'axis', id: `${id}-os-y`, from: [x0, yBot, 0], to: [x0, yTop, 0], ticks: axisTicks(o.yDomain, 5, fmtInt), tickDir: [-1, 0, 0] },
    { kind: 'lines', id: `${id}-reszty`, series: resid },
    { kind: 'lines', id: `${id}-proste`, series: lines },
    { kind: 'blocks', id: `${id}-kropki`, shape: 'sphere', items },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

// ───────────────────────────── słupki sum kwadratów reszt ─────────────────────────────

export interface BarsOptions {
  id?: string;
  cam: CameraSpec;
  area: PixelArea;
  frame: PxFrame;
  rss: { pooled: number; before: number; after: number };
  /** Krycie słupka jednej prostej i słupka dwóch prostych (0…1). */
  pooled: number;
  two: number;
  /** Postęp pojawiania się zysku (0…1). */
  gap: number;
  /** Liczby w słupkach i podpis klamry. */
  numbers: boolean;
  digits?: number;
  /** Krycie całości (przełączanie z wykresem średnich). */
  vis?: number;
}

export function barsActors(o: BarsOptions): ActorSpec[] {
  const id = o.id ?? 'rss';
  const vis = o.vis ?? 1;
  const dg = o.digits ?? 3;
  const u = unitsPerPixel(o.cam, o.area);
  const band = bandFromPx(o.frame.left, o.frame.right, o.frame.top, o.frame.bottom, o.cam, o.area);
  const X0 = band.x0 + 112 * u;
  const total = band.x1 - 6 * u - X0;
  const { pooled, before, after } = o.rss;
  const gain = Math.max(0, pooled - before - after);
  const maxV = Math.max(pooled, before + after, 1e-9);
  const L = (v: number): number => (v / maxV) * total;
  const H = 18 * u;
  const row1 = band.y1 - 32 * u;
  const row2 = band.y1 - 58 * u;
  const by = band.y1 - 74 * u;
  const g = clamp01(o.gap);
  const gx0 = X0 + L(before + after);
  const gx1 = gx0 + L(gain);
  const seg = (key: string, from: number, len: number, y: number, color: BlockItem['color'], opacity: number, tag: string): BlockItem => ({
    key, pos: [X0 + from + len / 2, y, 0], size: [Math.max(len, 0.001), H, 0.1], color, opacity: opacity * vis, tags: [tag],
  });
  const gapLen = L(gain) * g;
  const items: BlockItem[] = [
    seg('jedna', 0, L(pooled), row1, 'neutral', o.pooled * 0.6, 'jedna'),
    seg('przed', 0, L(before), row2, 'blueSoft', o.two, 'przed'),
    seg('po', L(before), L(after), row2, 'orangeSoft', o.two, 'po'),
    { key: 'zysk', pos: [gx0 + gapLen / 2, row2, 0], size: [Math.max(gapLen, 0.001), H, 0.1], color: 'accent', opacity: 0.55 * vis * (g > 0 ? 1 : 0), tags: ['zysk'] },
  ];
  const numberOpacity = (v: number): number => (o.numbers ? v * vis : 0);
  const textPx = (v: number): number => fmtFixed(v, dg).length * 8.8 + 6;
  const fits = L(before) / u >= textPx(before) && L(after) / u >= textPx(after);
  const seg2 = (v: number): number => (fits ? v : 0);
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [band.x0, band.y1 - 11 * u, 0], text: 'suma kwadratów reszt', style: 'muted', anchor: 'left', opacity: vis, keepLit: true },
    { key: 'n-jedna', pos: [band.x0, row1, 0], text: 'jedna prosta', style: 'normal', anchor: 'left', opacity: o.pooled * vis, keepLit: true },
    { key: 'n-dwie', pos: [band.x0, row2, 0], text: 'dwie proste', style: 'normal', anchor: 'left', opacity: o.two * vis, keepLit: true },
    { key: 'v-jedna', pos: [X0 + L(pooled) / 2, row1, 0], text: fmtFixed(pooled, dg), style: 'value', anchor: 'center', opacity: numberOpacity(o.pooled), tags: ['jedna'] },
    { key: 'v-przed', pos: [X0 + L(before) / 2, row2, 0], text: fmtFixed(before, dg), style: 'value', anchor: 'center', opacity: numberOpacity(seg2(o.two)), tags: ['przed'] },
    { key: 'v-po', pos: [X0 + L(before) + L(after) / 2, row2, 0], text: fmtFixed(after, dg), style: 'value', anchor: 'center', opacity: numberOpacity(seg2(o.two)), tags: ['po'] },
    { key: 'v-dwie', pos: [X0, band.y1 - 86 * u, 0], text: `przed ${fmtFixed(before, dg)} + po ${fmtFixed(after, dg)} = ${fmtFixed(Number(before.toFixed(dg)) + Number(after.toFixed(dg)), dg)}`, style: 'normal', anchor: 'left', opacity: numberOpacity(fits ? 0 : o.two), tags: ['przed', 'po'] },
    { key: 'nota', pos: [gx1, band.y1 - 86 * u, 0], text: `zysk dwóch prostych: ${fmtFixed(gain, dg)}`, style: 'normal', color: 'accent', anchor: 'right', opacity: numberOpacity(clamp01((g - 0.7) / 0.3)), tags: ['zysk'] },
  ];
  const bracket: LineSeries = {
    key: 'klamra', points: [[gx0, by + 4 * u, 0.05], [gx0, by, 0.05], [gx1, by, 0.05], [gx1, by + 4 * u, 0.05]], color: 'accent', width: 3, opacity: (g > 0 ? 1 : 0) * vis, tags: ['zysk'],
  };
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-klamra`, series: [bracket] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

// ───────────────────────────── średnie przed/po z przedziałami (szary odczyt testu t) ─────────────────────────────

export interface MeansOptions {
  cam: CameraSpec;
  area: PixelArea;
  frame: PxFrame;
  before: ArrayLike<number>;
  after: ArrayLike<number>;
  vis: number;
}

export function meansActors(o: MeansOptions): ActorSpec[] {
  const u = unitsPerPixel(o.cam, o.area);
  const band = bandFromPx(o.frame.left, o.frame.right, o.frame.top, o.frame.bottom, o.cam, o.area);
  const stats = [o.before, o.after].map((xs) => {
    const m = Array.from(xs).reduce((a, b) => a + b, 0) / xs.length;
    const s = Math.sqrt(Array.from(xs).reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
    const h = (tQuantile(0.975, xs.length - 1) * s) / Math.sqrt(xs.length);
    return { m, lo: m - h, hi: m + h };
  });
  const domain: [number, number] = [Math.floor(Math.min(...stats.map((s) => s.lo))), Math.ceil(Math.max(...stats.map((s) => s.hi)))];
  const x0 = band.x0 + 90 * u;
  const x1 = band.x1 - 14 * u;
  const sx = linearScale(domain, [x0, x1]);
  const axisY = band.y0 + 32 * u;
  const rows = [axisY + 30 * u, axisY + 12 * u];
  const colors = ['blue', 'orange'] as const;
  const names = ['przed', 'po'];
  const t = welchTTest(o.before as number[], o.after as number[]);
  const items: BlockItem[] = stats.map((s, i) => ({ key: `m${i}`, pos: [sx(s.m), rows[i], 0.05], size: 10 * u, color: colors[i], opacity: o.vis, tags: [`srednia${i}`] }));
  const series: LineSeries[] = stats.map((s, i) => ({ key: `ci${i}`, points: [[sx(s.lo), rows[i], 0.04], [sx(s.hi), rows[i], 0.04]], color: colors[i], width: 4, opacity: o.vis, tags: [`srednia${i}`] }));
  const labels: LabelItem[] = [
    { key: 'odczyt', pos: [band.x0, band.y1 - 11 * u, 0], text: `test t: średnie ${fmtFixed(stats[0].m, 2)} i ${fmtFixed(stats[1].m, 2)} ms, p = ${fmtFixed(t.pValue, 2)}`, style: 'muted', color: 'muted', anchor: 'left', opacity: o.vis, keepLit: true },
    ...names.map((nm, i): LabelItem => ({ key: `n${i}`, pos: [band.x0, rows[i], 0], text: nm, style: 'normal', color: colors[i], anchor: 'left', opacity: o.vis, keepLit: true })),
  ];
  return [
    { kind: 'axis', id: 'srednie-os', from: [x0, axisY, 0], to: [x1, axisY, 0], ticks: axisTicks(domain, 5, (v) => fmtNum(v, 1)), opacity: o.vis },
    { kind: 'lines', id: 'srednie-przedzialy', series },
    { kind: 'blocks', id: 'srednie-punkty', shape: 'sphere', items },
    { kind: 'labels', id: 'srednie-podpisy', items: labels },
  ];
}

// ───────────────────────────── kluczowy obraz karty ─────────────────────────────

const RIGHT_PX = cardRectPx().x0 - 16;
export const FRAME_PLOT: PxFrame = { left: 14, right: RIGHT_PX, top: 34, bottom: 236 };
export const FRAME_LOWER: PxFrame = { left: 14, right: RIGHT_PX, top: 244, bottom: 338 };
export const EFFECT_AT = 40;
export const TITLES = { x: 'gracze w Arenie', y: 'czas klatki (ms)' };

/** Odczyt testu t na tych sesjach (do tekstów): średnie i p. */
export function tReadout(d: Data): { meanBefore: number; meanAfter: number; p: number } {
  const t = welchTTest(d.y.slice(0, BREAK), d.y.slice(BREAK));
  return { meanBefore: t.steps.find((s) => s.key === 'meanA')?.value as number, meanAfter: t.steps.find((s) => s.key === 'meanB')?.value as number, p: t.pValue };
}

/** Obrazy policzone raz na dane i etap (klatki animacji nie liczą ich od nowa). */
const imageMemo = new WeakMap<Data, Map<string, ActorSpec[]>>();

/** Obraz kroku `c.index`; `over.gap` nadpisuje postęp pojawiania się zysku (animacja kroku F). */
export function keyImage(c: CardCtx<Data>, over: { gap?: number } = {}): ActorSpec[] {
  const d = c.data;
  const memoKey = ['dane', 'jedna-prosta', 'dwie-proste', 'statystyka-f', 'efekt'].map((id) => (c.reached(id) ? 1 : 0)).join('') + String(over.gap ?? '-');
  let memo = imageMemo.get(d);
  if (!memo) imageMemo.set(d, (memo = new Map()));
  const hit = memo.get(memoKey);
  if (hit) return hit;
  const one = c.reached('jedna-prosta');
  const two = c.reached('dwie-proste');
  const f = c.reached('statystyka-f');
  const eff = c.reached('efekt');
  const lb = fitLine(d.x, d.y, 0, BREAK);
  const la = fitLine(d.x, d.y, BREAK, d.x.length);
  const all = fitLine(d.x, d.y);
  const plot = plotActors({
    cam: CARD_CAMERA, area: CARD_AREA, frame: FRAME_PLOT, x: d.x, y: d.y, trueSplit: BREAK, xDomain: X_DOMAIN, yDomain: Y_DOMAIN,
    resid: two ? 'two' : one ? 'pooled' : 'none', pooled: two ? 0.35 : one ? 1 : 0, two: two ? 1 : 0, legend: true, titles: TITLES,
    effect: eff ? { at: EFFECT_AT, text: `przy ${fmtInt(EFFECT_AT)} graczach: ${fmtNum(valueAt(la, EFFECT_AT) - valueAt(lb, EFFECT_AT), 2)} ms` } : null,
  });
  const showMeans = c.reached('dane') && !one;
  const means = meansActors({ cam: CARD_CAMERA, area: CARD_AREA, frame: FRAME_LOWER, before: d.y.slice(0, BREAK), after: d.y.slice(BREAK), vis: showMeans ? 1 : 0 });
  const bars = barsActors({
    cam: CARD_CAMERA, area: CARD_AREA, frame: FRAME_LOWER, rss: { pooled: all.rss, before: lb.rss, after: la.rss },
    pooled: one ? 1 : 0, two: two ? 1 : 0, gap: over.gap ?? (f ? 1 : 0), numbers: true, vis: one ? 1 : 0,
  });
  const out = [...plot, ...means, ...bars];
  memo.set(memoKey, out);
  return out;
}

/** Klatka animacji kroku F: zysk dwóch prostych wypełnia lukę między słupkami. */
export function gainFrame(c: CardCtx<Data>, t: number): ActorSpec[] {
  return keyImage(c, { gap: phase(t, 0.1, 0.85) });
}
