/**
 * Scena 14.7: tabela kohort jako siatka płaskich kwadratów (wiersz = dzień startu, kolumna = dzień od startu),
 * ramka wybranego odczytu (`accent`), pomarańczowe komórki-doły i — w krokach i piaskownicy — wykres linii pod tabelą.
 * Układ w pikselach: 50 px na jednostkę w krokach (684 × 631), ok. 50 px w scenach pułapek i zadań (bez wykresu).
 */
import { fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { BASE_CURVE, type Grid, MAX_AGE, cellIndex } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12.62, viewWidth: 13.68 };
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [-0.45, 3.15, 20], target: [-0.45, 3.15, 0], viewHeight: 7, viewWidth: 12.7 };

const CW = 1.3, RH = 0.5, X0 = -4.2, Y0 = 4.9, ROW_X = -5.6, HEAD_Y = 5.45, TITLE_Y = 5.95;
const CX0 = -4.6, CX1 = 5.4, CY0 = -4.9, CY1 = -1.2, LEGEND_Y = -0.5;
const LEGEND_X = [-3.4, 0.4, 3.2];

export const cellX = (age: number): number => X0 + age * CW;
export const cellY = (cohort: number): number => Y0 - (cohort - 1) * RH;
export const cellKey = (cohort: number, age: number): string => `${cohort}-${age}`;

/** Prostokąt wokół komórek: kohorty c0…c1, dni od startu d0…d1. */
export interface Frame { c0: number; c1: number; d0: number; d1: number }

export interface ChartSeries { key: string; pts: Array<[number, number]>; color: Color; dashed?: boolean }
export interface Chart {
  xTitle: string;
  xDomain: [number, number];
  yTitle: string;
  yMax: number;
  yFormat: (v: number) => string;
  series: ChartSeries[];
  legend: Array<{ text: string; color: Color }>;
}

export interface TableView {
  grid: Grid;
  mode: 'empty' | 'retention' | 'index';
  /** Klucze komórek z pomarańczowym wypełnieniem. */
  orange?: ReadonlySet<string>;
  frame?: Frame | null;
  frameOpacity?: number;
  /** Podpis „?” w komórkach jeszcze niewidocznych. */
  showFuture?: boolean;
  retText: (r: number) => string;
  idxText: (v: number) => string;
  chart?: Chart | null;
  small?: boolean;
  caption: string;
  emphasize?: string[];
}

/** Natężenie niebieskiego ∝ retencji (dzień 0 = pełne 100%). */
const shade = (r: number, age: number): number => (age === 0 ? 0.62 : 0.12 + 0.5 * Math.min(1, r / BASE_CURVE[1]));

function framePoints(f: Frame): Vec3[] {
  const l = cellX(f.d0) - CW / 2 - 0.04, r = cellX(f.d1) + CW / 2 + 0.04;
  const t = cellY(f.c0) + RH / 2 + 0.04, b = cellY(f.c1) - RH / 2 - 0.04;
  return [[l, t, 0.1], [r, t, 0.1], [r, b, 0.1], [l, b, 0.1], [l, t, 0.1]];
}

function chartActors(ch: Chart): ActorSpec[] {
  const [lo, hi] = ch.xDomain;
  const xOf = (x: number): number => CX0 + ((x - lo) / (hi - lo)) * (CX1 - CX0);
  const yOf = (y: number): number => CY0 + (y / ch.yMax) * (CY1 - CY0);
  const ticks = [];
  for (let x = lo; x <= hi; x++) ticks.push({ t: (x - lo) / (hi - lo), label: fmtNum(x, 0) });
  return [
    { kind: 'axis', id: 'os-x', from: [CX0, CY0, 0], to: [CX1, CY0, 0], ticks, tickDir: [0, -1, 0], title: ch.xTitle },
    { kind: 'axis', id: 'os-y', from: [CX0, CY0, 0], to: [CX0, CY1, 0], ticks: axisTicks([0, ch.yMax], 4, ch.yFormat), tickDir: [-1, 0, 0], title: ch.yTitle },
    { kind: 'lines', id: 'wykres', series: ch.series.filter((s) => s.pts.length >= 2).map((s) => ({
      key: s.key, points: s.pts.map(([x, y]) => [xOf(x), yOf(Math.min(y, ch.yMax)), 0.05] as Vec3), color: s.color, width: 2.5, dashed: s.dashed, tags: [s.key],
    })) },
    { kind: 'labels', id: 'legenda', items: ch.legend.map((l, i) => ({ key: `l${i}`, pos: [LEGEND_X[i], LEGEND_Y, 0] as Vec3, text: l.text, color: l.color, anchor: 'left' as const })) },
  ];
}

export function tableScene(v: TableView): SceneSpec {
  const g = v.grid, w = g.world;
  const blocks: BlockItem[] = [], labels: LabelItem[] = [];
  for (let c = 1; c <= w.cohorts; c++) {
    for (let d = 0; d <= MAX_AGE; d++) {
      const r = g.retention[c - 1][d], seen = Number.isFinite(r), key = cellKey(c, d);
      const pos: Vec3 = [cellX(d), cellY(c), 0];
      const size: Vec3 = [CW * 0.94, RH * 0.86, 0.05];
      if (!seen || v.mode === 'empty') {
        blocks.push({ key, pos, size, color: 'muted', opacity: 0.16, info: seen ? `kohorta ${c}, d${d}` : `kohorta ${c}, d${d}: dzień ${c + d}, jeszcze nie widać` });
        if (!seen && v.showFuture) labels.push({ key, pos: [pos[0], pos[1], 0.1], text: '?', style: 'muted' });
        continue;
      }
      const orange = v.orange?.has(key) ?? false;
      blocks.push({ key, pos, size, color: orange ? 'orange' : 'blue', opacity: shade(r, d), tags: [orange ? 'dol' : 'retencja'],
        info: `kohorta ${c}, d${d} (dzień ${c + d}): ${fmtNum(g.active[c - 1][d], 0)} z ${fmtNum(w.sizes[c - 1], 0)} graczy` });
      if (v.mode === 'retention') labels.push({ key, pos: [pos[0], pos[1], 0.1], text: v.retText(r) });
      else if (d >= 1) labels.push({ key, pos: [pos[0], pos[1], 0.1], text: v.idxText(cellIndex(g, c, d)) });
    }
  }
  const heads: LabelItem[] = [
    { key: 'tytul-kol', pos: [cellX(MAX_AGE / 2), TITLE_Y, 0], text: 'dzień od startu', style: 'muted' },
    { key: 'tytul-wier', pos: [ROW_X, TITLE_Y, 0], text: 'dzień startu', style: 'muted' },
  ];
  for (let d = 0; d <= MAX_AGE; d++) heads.push({ key: `d${d}`, pos: [cellX(d), HEAD_Y, 0], text: `d${d}`, style: 'muted' });
  for (let c = 1; c <= w.cohorts; c++) heads.push({ key: `c${c}`, pos: [ROW_X, cellY(c), 0], text: fmtNum(c, 0), style: 'muted' });
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'komorki', shape: 'box', items: blocks },
    { kind: 'labels', id: 'liczby', items: labels },
    { kind: 'labels', id: 'naglowki', items: heads },
  ];
  if (v.frame) actors.push({ kind: 'lines', id: 'ramka', series: [{ key: 'r', points: framePoints(v.frame), color: 'accent', width: 3, opacity: v.frameOpacity ?? 1, tags: ['ramka'] }] });
  if (v.chart && !v.small) actors.push(...chartActors(v.chart));
  return { camera: v.small ? CAM_SMALL : CAM, actors, caption: v.caption, ...(v.emphasize ? { emphasize: v.emphasize } : {}) };
}

/** Wykres retencji w funkcji dnia od startu (dni 1–7; dzień 0 to zawsze 100%). */
export function retentionChart(series: ChartSeries[], legend: Chart['legend'], xTitle = 'dzień od startu', xDomain: [number, number] = [1, MAX_AGE]): Chart {
  return { xTitle, xDomain, yTitle: 'retencja', yMax: 0.5, yFormat: (v) => fmtPct(v), series, legend };
}

/** Wykres wskaźników: typowy wskaźnik wiersza (po dniu startu) i dnia kalendarza (po dniu kalendarza). */
export function indexChart(rows: Array<[number, number]>, days: Array<[number, number]>, xMax: number, yMax: number): Chart {
  return {
    xTitle: 'dzień (startu albo kalendarza)', xDomain: [1, xMax], yTitle: 'wskaźnik', yMax, yFormat: (v) => fmtNum(v, 2),
    series: [
      { key: 'jeden', pts: [[1, 1], [xMax, 1]], color: 'neutral', dashed: true },
      { key: 'wiersze', pts: rows, color: 'blue' },
      { key: 'dni', pts: days, color: 'orange' },
    ],
    legend: [{ text: 'wskaźnik wiersza', color: 'blue' }, { text: 'wskaźnik dnia', color: 'orange' }, { text: '1 = zwykle', color: 'neutral' }],
  };
}
