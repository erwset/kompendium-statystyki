/**
 * Lekcja 8.G6 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — szereg 40 dni (kropki niebieskie z linią), przerywana średnia całego okresu; w kroku 1 szara kreska połowy,
 *            od kroku „wierzchołek” pionowa kreska punktu zmiany (accent), od założeń średnie przed (niebieska) i po (pomarańczowa),
 *   MIDDLE — jeden panel na tej samej osi dni: suma skumulowana ze słupkami odchyleń (od kroku 2; w kroku tasowania wiązka
 *            ścieżek z tasowań), w kroku Pettitta — U dla każdego podziału, w kroku daty — słupki wskazanego dnia w światach.
 * Pas BOTTOM (rozkład Kołmogorowa i histogram tasowań) rysuje szablon. Pomocniki wykresów służą też piaskownicy i pułapkom.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import type { PixelArea } from '../../engine/pixels';
import { bandFromPx, flatCamera, type Band, type CardCtx } from '../../engine/testCard';
import type { ActorSpec, AxisSpec, BlockItem, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { cusumPath } from '../../stats/timeseries';
import { BUNDLE, DATE_LEVEL, DIGITS_GROUP, DIGITS_MS, DIGITS_SUM, HALF, dateRange, numbersOf, type Data, type WorldsSummary } from './model';

// ───────────────────────────── pomocniki wykresów ─────────────────────────────

export const dayX = (band: Band, n: number): ((i: number) => number) => linearScale([-0.5, n - 0.5], [band.x0, band.x1]);

/** Pozioma oś dni (numery od 1) na dole pasa. */
export function dayAxis(id: string, band: Band, n: number, title: string | null, labels = true): AxisSpec {
  const ticks = niceTicks(1, n, 5).filter((d) => d >= 1 && d <= n && Number.isInteger(d));
  if (!ticks.includes(1)) ticks.unshift(1);
  const ax: AxisSpec = { kind: 'axis', id, from: [band.x0, band.y0, 0], to: [band.x1, band.y0, 0], ticks: ticks.map((d) => ({ t: (d - 0.5) / n, ...(labels ? { label: fmtInt(d) } : {}) })) };
  if (title) ax.title = title;
  return ax;
}

/** Pionowa oś wartości po lewej stronie pasa. */
export function valueAxisY(id: string, band: Band, domain: [number, number], title: string, digits: number, opacity = 1, ticks = 4): AxisSpec {
  return { kind: 'axis', id, from: [band.x0 - 0.15, band.y0, 0], to: [band.x0 - 0.15, band.y1, 0], ticks: axisTicks(domain, ticks, (v) => fmtFixed(v, digits)), tickDir: [-1, 0, 0], title, opacity };
}

/** Linia o stałej liczbie punktów; punkty za `upTo` (indeks) stoją w punkcie `upTo` — do animacji narastania. */
export function pathSeries(key: string, values: readonly number[], x: (i: number) => number, y: (v: number) => number, color: Color, o: { width?: number; opacity?: number; upTo?: number; z?: number; tags?: string[]; dashed?: boolean } = {}): LineSeries {
  const upTo = Math.max(0, Math.min(values.length - 1, o.upTo ?? values.length - 1));
  const z = o.z ?? 0;
  const points: Vec3[] = values.map((_, i) => {
    const k = Math.min(i, upTo);
    return [x(k), y(values[k]), z];
  });
  const s: LineSeries = { key, points, color, width: o.width ?? 2, opacity: o.opacity ?? 1 };
  if (o.tags) s.tags = o.tags;
  if (o.dashed) s.dashed = true;
  return s;
}

const clampTo = (d: [number, number]) => (v: number): number => Math.max(d[0], Math.min(d[1], v));

export interface SeriesPanel {
  id: string;
  values: readonly number[];
  band: Band;
  domain: [number, number];
  yTitle: string;
  xTitle: string | null;
  dot?: number;
}

/** Szereg dni: osie, linia i kropki (wartości poza dziedziną dosunięte do brzegu). */
export function seriesActors(p: SeriesPanel): { actors: ActorSpec[]; x: (i: number) => number; y: (v: number) => number } {
  const n = p.values.length;
  const x = dayX(p.band, n);
  const yRaw = linearScale(p.domain, [p.band.y0, p.band.y1]);
  const y = (v: number): number => yRaw(clampTo(p.domain)(v));
  const dot = p.dot ?? 0.17;
  const items: BlockItem[] = p.values.map((v, i) => ({ key: `${p.id}-d${i}`, pos: [x(i), y(v), 0.03], size: dot, color: 'blue', tags: ['dzien'], info: `dzień ${fmtInt(i + 1)}: ${fmtFixed(v, DIGITS_MS)} ms` }));
  return {
    x,
    y,
    actors: [
      dayAxis(`${p.id}-x`, p.band, n, p.xTitle),
      valueAxisY(`${p.id}-y`, p.band, p.domain, p.yTitle, 0),
      { kind: 'lines', id: `${p.id}-linia`, series: [pathSeries('szereg', p.values, x, y, 'blue', { width: 1, opacity: 0.6, tags: ['dzien'] })] },
      { kind: 'blocks', id: `${p.id}-kropki`, shape: 'box', items },
    ],
  };
}

/** Dziedzina osi sumy skumulowanej: od −2 do 10 albo szerzej, gdy ścieżka wychodzi poza. */
export function sumDomain(paths: ReadonlyArray<readonly number[]>): [number, number] {
  let lo = -2;
  let hi = 10;
  for (const p of paths) for (const v of p) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const step = hi - lo > 30 ? 10 : 2;
  return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
}

/** Wartość p po polsku: małe p z pięcioma miejscami (0,00066), resztę z trzema. */
export function fmtPv(p: number): string {
  if (!Number.isFinite(p)) return '—';
  if (p < 0.00001) return '< 0,00001';
  return p < 0.001 ? fmtFixed(p, 5) : fmtFixed(p, 3);
}

// ───────────────────────────── scena pokazów (piaskownica, pułapki, zadania) ─────────────────────────────

export const DEMO_CAM = flatCamera(22, 15);

export interface DemoSceneOptions {
  /** Obszar w pikselach (piaskownica / pułapki / zadania). */
  area: PixelArea;
  /** Mapa wskazanego dnia w wielu szeregach (dolny panel) albo null. */
  counts?: readonly number[] | null;
  /** Prawdziwy ostatni dzień „przed” (słupek accent) albo null. */
  truth?: number | null;
  caption: string;
}

/** Trzy panele na wspólnej osi dni: szereg, suma skumulowana z wierzchołkiem, wskazania dnia w wielu szeregach. */
export function demoScene(xs: readonly number[], o: DemoSceneOptions): SceneSpec {
  const H = o.area.H;
  const W = o.area.W;
  const n = xs.length;
  const top = bandFromPx(100, W - 30, 40, Math.round(0.28 * H), DEMO_CAM, o.area);
  const mid = bandFromPx(100, W - 30, Math.round(0.28 * H) + 70, Math.round(0.58 * H), DEMO_CAM, o.area);
  const bot = bandFromPx(100, W - 30, Math.round(0.58 * H) + 40, H - 62, DEMO_CAM, o.area);
  const lo = Math.floor(Math.min(...xs));
  const hi = Math.ceil(Math.max(...xs));
  const sr = seriesActors({ id: 'p-gora', values: xs, band: top, domain: [lo, hi === lo ? lo + 1 : hi], yTitle: 'czas klatki (ms)', xTitle: null, dot: n > 80 ? 0.08 : 0.14 });
  const { path, changeIndex } = cusumPath(xs);
  const sum = Array.from(path);
  const dom = sumDomain([sum]);
  const sy = linearScale(dom, [mid.y0, mid.y1]);
  const x = sr.x;
  const counts = o.counts ?? null;
  const maxC = counts ? Math.max(1, ...counts) : 1;
  const cy = linearScale([0, maxC], [bot.y0, bot.y1]);
  const bars: BlockItem[] = Array.from({ length: n - 1 }, (_, i) => {
    const h = counts ? Math.max(cy(counts[i]) - bot.y0, 0.001) : 0.001;
    return { key: `b${i}`, pos: [x(i), bot.y0 + h / 2, 0], size: [Math.max(0.04, (0.7 * (top.x1 - top.x0)) / n), h, 0.05], color: o.truth === i + 1 ? 'accent' : 'blueSoft', opacity: counts && counts[i] > 0 ? 1 : 0, tags: ['daty'] };
  });
  const cut = x(changeIndex - 0.5); // changeIndex = liczba dni „przed” = numer ostatniego dnia „przed”
  const actors: ActorSpec[] = [
    ...sr.actors,
    dayAxis('p-srodek-x', mid, n, null, false),
    valueAxisY('p-suma-y', mid, dom, 'suma skumulowana (ms)', 0, 1, 2),
    { kind: 'lines', id: 'p-linie', series: [
      { key: 'zero', points: [[mid.x0, sy(0), -0.01], [mid.x1, sy(0), -0.01]], color: 'grid', width: 1 },
      pathSeries('suma', sum, x, sy, 'ink', { width: 2 }),
      { key: 'zmiana', points: [[cut, mid.y0, 0.02], [cut, top.y1, 0.02]], color: 'accent', width: 2, opacity: 0.9, tags: ['zmiana'] },
    ] },
    { kind: 'labels', id: 'p-podpisy', items: [{ key: 'dzien', pos: [cut + 0.15, mid.y1 + 0.05, 0.05], text: `wierzchołek po dniu ${fmtInt(changeIndex)}`, style: 'value', color: 'accent', anchor: cut > (mid.x0 + mid.x1) / 2 ? 'right' : 'left', tags: ['zmiana'] }] },
    dayAxis('p-dol-x', bot, n, 'dzień'),
    valueAxisY('p-daty-y', bot, [0, maxC], 'wskazania dnia', 0, counts ? 1 : 0, 2),
    { kind: 'blocks', id: 'p-daty', shape: 'box', items: bars },
  ];
  return { camera: DEMO_CAM, actors, caption: o.caption };
}

// ───────────────────────────── scena kroków ─────────────────────────────

/** Górny wykres: oś wartości 100 px od lewej, oś dni na 150 px (tytuł osi dni ok. 45 px niżej). */
export const TOP: Band = bandFromPx(100, 366, 62, 150);
/** Środkowy panel: tytuł osi nad 252 px, oś dni (bez podpisów) na 322 px. */
export const MID: Band = bandFromPx(100, 366, 252, 322);
export const Y_DOMAIN: [number, number] = [17.5, 21.5];
export const SUM_DOMAIN: [number, number] = [-2, 10];
const U_DOMAIN: [number, number] = [-50, 350];

export type Panel = 'suma' | 'u' | 'daty' | null;

export function panelOf(c: CardCtx<Data, Extra>): Panel {
  if (c.stepId === 'pettitt') return 'u';
  if (c.stepId === 'data') return 'daty';
  return c.reached('suma') ? 'suma' : null;
}

/** Własny stan autora: wiązka ścieżek z tasowań (krok 4) i mapa wskazań daty (krok 6). */
export interface Extra {
  paths: number[][] | null;
  dates: WorldsSummary | null;
}

export interface KeyOptions {
  /** Do którego dnia (indeks) narysować sumę skumulowaną — animacja kroku 2. */
  upTo?: number;
}

export function keyImage(c: CardCtx<Data, Extra>, o: KeyOptions = {}): ActorSpec[] {
  const xs = c.data.x;
  const nb = numbersOf(xs);
  const n = xs.length;
  const panel = panelOf(c);
  const top = seriesActors({ id: 'gora', values: xs, band: TOP, domain: Y_DOMAIN, yTitle: 'czas klatki (ms)', xTitle: 'dzień' });
  const { x, y } = top;
  const peakShown = c.reached('wierzcholek');
  const late = c.reached('zalozenia');
  const yTop = TOP.y1;
  const yMid0 = MID.y0;
  const cut = nb.peakDay - 0.5; // między ostatnim dniem „przed” a pierwszym „po”
  const marks: LineSeries[] = [
    { key: 'srednia', points: [[x(0), y(nb.mean), 0.01], [x(n - 1), y(nb.mean), 0.01]], color: 'ink', width: 2, dashed: true, opacity: 0.7, tags: ['srednia'] },
    { key: 'polowa', points: [[x(HALF - 0.5), TOP.y0, 0.01], [x(HALF - 0.5), yTop, 0.01]], color: 'neutral', width: 2, dashed: true, opacity: c.index === 1 ? 1 : 0, tags: ['polowa'] },
    { key: 'zmiana', points: [[x(cut), yMid0, 0.02], [x(cut), yTop, 0.02]], color: 'accent', width: 3, opacity: peakShown ? 0.9 : 0, tags: ['zmiana'] },
    { key: 'przed', points: [[x(0), y(nb.split.before), 0.02], [x(nb.peakDay - 1), y(nb.split.before), 0.02]], color: 'blue', width: 4, opacity: late ? 1 : 0, tags: ['przed'] },
    { key: 'po', points: [[x(nb.peakDay), y(nb.split.after), 0.02], [x(n - 1), y(nb.split.after), 0.02]], color: 'orange', width: 4, opacity: late ? 1 : 0, tags: ['po'] },
  ];
  const topLabels: LabelItem[] = [
    { key: 'przed', pos: [x(5), y(nb.split.before) + 0.15, 0.05], text: `przed ${fmtFixed(nb.split.before, DIGITS_GROUP)}`, style: 'value', color: 'blue', anchor: 'bottom', opacity: late ? 1 : 0, tags: ['przed'] },
    { key: 'po', pos: [x(n - 6), y(nb.split.after) - 0.15, 0.05], text: `po ${fmtFixed(nb.split.after, DIGITS_GROUP)}`, style: 'value', color: 'orange', anchor: 'top', opacity: late ? 1 : 0, tags: ['po'] },
  ];

  // ── środkowy panel ──
  const sumY = linearScale(SUM_DOMAIN, [MID.y0, MID.y1]);
  const uY = linearScale(U_DOMAIN, [MID.y0, MID.y1]);
  const dates = c.extra?.dates ?? null;
  const maxCount = dates ? Math.max(...dates.counts) : 1;
  const dY = linearScale([0, maxCount], [MID.y0, MID.y1]);
  const upTo = o.upTo ?? (panel === 'suma' ? n - 1 : -1);
  const isSum = panel === 'suma';
  const devH = (i: number): number => sumY(xs[i] - nb.mean) - sumY(0);
  const devs: BlockItem[] = xs.map((v, i) => {
    const h = devH(i);
    const on = isSum && i <= upTo;
    return { key: `o${i}`, pos: [x(i), sumY(0) + h / 2, -0.01], size: [0.22, Math.max(Math.abs(h), 0.001), 0.05], color: v > nb.mean ? 'blue' : 'orange', opacity: on ? 0.8 : 0, tags: ['odchylenie'] };
  });
  const bundleOn = isSum && c.stepId === 'tasowanie';
  const paths = c.extra?.paths ?? [];
  const flat = xs.map(() => 0);
  const bundle: LineSeries[] = Array.from({ length: BUNDLE }, (_, k) =>
    pathSeries(`t${k}`, paths[k] ?? flat, x, (v) => sumY(clampTo(SUM_DOMAIN)(v)), 'blueSoft', { width: 1, opacity: bundleOn && paths[k] ? 0.55 : 0, z: -0.02, tags: ['tasowania'] }),
  );
  const range = dates ? dateRange(dates.counts) : null;
  const dateBars: BlockItem[] = Array.from({ length: n - 1 }, (_, i) => {
    const cnt = dates ? dates.counts[i] : 0;
    const h = dY(cnt) - MID.y0;
    return { key: `w${i}`, pos: [x(i), MID.y0 + Math.max(h, 0.001) / 2, 0], size: [0.2, Math.max(h, 0.001), 0.05], color: i + 1 === nb.peakDay ? 'accent' : 'blueSoft', opacity: panel === 'daty' && cnt > 0 ? 1 : 0, tags: ['daty'], info: `dzień ${fmtInt(i + 1)}: ${fmtInt(cnt)} światów` };
  });
  const midLabels: LabelItem[] = [
    { key: 'szczyt', pos: [x(nb.peakDay - 1), sumY(nb.peak) + 0.12, 0.05], text: `wierzchołek ${fmtFixed(nb.peak, DIGITS_SUM)}`, style: 'value', color: 'accent', anchor: 'bottom', opacity: isSum && peakShown ? 1 : 0, tags: ['zmiana'] },
    { key: 'K', pos: [x(nb.pettDay - 1), uY(nb.K) + 0.12, 0.05], text: `K = ${fmtInt(nb.K)}`, style: 'value', color: 'accent', anchor: 'bottom', opacity: panel === 'u' ? 1 : 0, tags: ['zmiana'] },
    { key: 'zakres', pos: [MID.x0 + 0.2, MID.y1 - 0.1, 0.05], text: range ? `${fmtPct(DATE_LEVEL)} wskazań: dni ${fmtInt(range.lo)}–${fmtInt(range.hi)}` : `${fmtPct(DATE_LEVEL)} wskazań`, style: 'muted', anchor: 'left', opacity: panel === 'daty' && range ? 1 : 0, tags: ['daty'] },
  ];
  return [
    ...top.actors,
    { kind: 'lines', id: 'znaczniki', series: marks },
    { kind: 'labels', id: 'podpisy-gora', items: topLabels },
    dayAxis('srodek-x', MID, n, null, false),
    valueAxisY('suma-y', MID, SUM_DOMAIN, 'suma skumulowana (ms)', 0, isSum ? 1 : 0, 2),
    valueAxisY('u-y', MID, U_DOMAIN, 'U Pettitta (pary)', 0, panel === 'u' ? 1 : 0, 2),
    valueAxisY('daty-y', MID, [0, maxCount], 'wskazania dnia', 0, panel === 'daty' ? 1 : 0, 2),
    { kind: 'blocks', id: 'odchylenia', shape: 'box', items: devs },
    { kind: 'blocks', id: 'daty', shape: 'box', items: dateBars },
    {
      kind: 'lines',
      id: 'panel-linie',
      series: [
        ...bundle,
        pathSeries('suma', nb.path, x, sumY, 'ink', { width: 3, opacity: isSum && upTo >= 0 ? 1 : 0, upTo: Math.max(0, upTo), z: 0.01, tags: ['suma'] }),
        pathSeries('u', nb.U, x, uY, 'ink', { width: 3, opacity: panel === 'u' ? 1 : 0, z: 0.01, tags: ['u'] }),
      ],
    },
    { kind: 'labels', id: 'podpisy-srodek', items: midLabels },
  ];
}
