/**
 * Lekcja 8.F1 — kluczowy obraz karty (pasy autora na szablonie karty testu):
 *   TOP    — wykres punktowy 12 sesji (obiekty × czas klatki), przerywane średnie, odczyt korelacji;
 *            w kroku 2 kulki po tasowaniu (blueSoft) i blade ślady prawdziwych par,
 *   MIDDLE — kroki 1–4: histogramy obu kolumn (tasowanie ich nie zmienia); od kroku 5: linijka korelacji −1…1
 *            (granica 5% przy wybranej liczbie sesji, potem przedział Fishera).
 * Pas BOTTOM (świat bez związku, histogram tasowań) rysuje szablon; w kroku 3 dokładamy tylko znacznik wyniku.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { BANDS, nullFrame, valueAxis, type Band, type ContinuousNull } from '../../engine/testCard';
import type { TestResult } from '../../stats/htest';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { rNullPdf } from './model';

const FMT_DEG = (n: number): string => fmtCount(n, 'stopień', 'stopnie', 'stopni');

/** Świat bez związku dla r: rozkład korelacji przy losowych parach, z rozkładu t o n − 2 stopniach. */
export const rNull: ContinuousNull = {
  kind: 'continuous',
  name: (r) => `r przy losowych parach — z rozkładu t, ${FMT_DEG(r.df ?? 0)}`,
  short: (r) => `r z t (${FMT_DEG(r.df ?? 0)})`,
  axisTitle: 'korelacja r',
  statLabel: 'r',
  digits: 3,
  showFrom: 'miara-t',
  domain: () => [-1, 1],
  pdf: (x, r) => rNullPdf(x, (r.df ?? 1) + 2),
};

// ───────────────────────────── wykres punktowy (TOP) ─────────────────────────────

export const X_DOMAIN: [number, number] = [0, 12];
export const Y_DOMAIN: [number, number] = [14, 24];

export interface ScatterOptions {
  x: readonly number[];
  /** Wysokości kulek (po tasowaniu — przetasowane). */
  y: readonly number[];
  color: Color;
  /** Kolor każdej kulki osobno (np. klasa sprzętu); domyślnie `color`. */
  colors?: readonly Color[];
  /** Blade ślady prawdziwych par (krok 2); bez nich — brak aktora śladów. */
  ghostY?: readonly number[];
  ghost?: number;
  label: { text: string; color: Color; style: 'value' | 'muted' };
  band?: Band;
  id?: string;
  xDomain?: [number, number];
  yDomain?: [number, number];
  xTitle?: string;
  size?: number;
  /** Przerywane średnie (domyślnie tak). */
  means?: boolean;
  /** Prosta najmniejszych kwadratów (to, o co pyta test Pearsona). */
  fit?: boolean;
}

/** Okrągła dziedzina osi z danych (co `step`), nie węższa niż `minSpan`. */
export function niceDomain(xs: readonly number[], step: number, minSpan: number, floor0 = false): [number, number] {
  let lo = Math.floor(Math.min(...xs) / step) * step;
  if (floor0) lo = Math.min(0, lo);
  return [lo, Math.max(Math.ceil(Math.max(...xs) / step) * step, lo + minSpan)];
}

export function scatter(o: ScatterOptions): ActorSpec[] {
  const id = o.id ?? 'rozrzut';
  const band = o.band ?? BANDS.top;
  const xd = o.xDomain ?? X_DOMAIN;
  const yd = o.yDomain ?? Y_DOMAIN;
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 0.45;
  const left = band.x0 + 2;
  const right = band.x1 - 0.2;
  const sx = linearScale(xd, [left, right]);
  const sy = linearScale(yd, [axisY, top]);
  const size = o.size ?? 0.3;
  const dot = (key: string, i: number, yv: number, color: Color, opacity: number): BlockItem => ({
    key, pos: [sx(o.x[i]), sy(yv), 0.05], size, color, opacity, tags: ['sesja'], info: `${fmtNum(o.x[i], 1)} × ${fmtNum(yv, 1)} ms`,
  });
  const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const mx = mean(o.x);
  const my = mean(o.y);
  const series: LineSeries[] = [];
  if (o.means !== false) series.push(
    { key: 'mx', points: [[sx(mx), axisY, 0.01], [sx(mx), top, 0.01]], color: 'ink', width: 1.5, dashed: true, opacity: 0.7, tags: ['srednie'] },
    { key: 'my', points: [[left, sy(my), 0.01], [right, sy(my), 0.01]], color: 'ink', width: 1.5, dashed: true, opacity: 0.7, tags: ['srednie'] },
  );
  if (o.fit) {
    let sxy = 0;
    let sxx = 0;
    o.x.forEach((v, i) => {
      sxy += (v - mx) * (o.y[i] - my);
      sxx += (v - mx) ** 2;
    });
    const b = sxy / sxx;
    const clampY = (v: number): number => Math.min(yd[1], Math.max(yd[0], v));
    series.push({ key: 'fit', points: [[left, sy(clampY(my + b * (xd[0] - mx))), 0.02], [right, sy(clampY(my + b * (xd[1] - mx))), 0.02]], color: 'accent', width: 3, tags: ['prosta'] });
  }
  const labels: LabelItem[] = [{ key: 'r', pos: [band.x1, band.y1 + 0.25, 0], text: o.label.text, style: o.label.style, color: o.label.color, anchor: 'right', tags: ['korelacja'] }];
  const step = (d: [number, number]): number => (d[1] - d[0] > 40 ? 20 : d[1] - d[0] > 16 ? 4 : 2);
  const actors: ActorSpec[] = [
    valueAxis(`${id}-os-x`, xd, left, right, axisY, o.xTitle ?? 'obiekty w kadrze (setki)', (v) => fmtInt(v)),
    { kind: 'axis', id: `${id}-os-y`, from: [left, axisY, 0], to: [left, top, 0], ticks: axisTicks(yd, Math.round((yd[1] - yd[0]) / step(yd)), (v) => fmtInt(v)), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
  ];
  if (series.length > 0) actors.push({ kind: 'lines', id: `${id}-srednie`, series });
  if (o.ghostY) actors.push({ kind: 'blocks', id: `${id}-cien`, shape: 'sphere', items: o.x.map((_, i) => dot(`g${i}`, i, o.ghostY![i], 'blue', o.ghost ?? 0)) });
  actors.push(
    { kind: 'blocks', id: `${id}-kulki`, shape: 'sphere', items: o.x.map((_, i) => dot(`p${i}`, i, o.y[i], o.colors?.[i] ?? o.color, 1)) },
    { kind: 'labels', id: `${id}-podpis`, items: labels },
  );
  return actors;
}

// ───────────────────────────── histogramy kolumn (MIDDLE, kroki 1–4) ─────────────────────────────

function miniHist(id: string, values: readonly number[], domain: [number, number], width: number, x0: number, x1: number, title: string, band: Band): { blocks: BlockItem[]; label: LabelItem } {
  const bins = Math.round((domain[1] - domain[0]) / width);
  const counts = Array.from({ length: bins }, () => 0);
  for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor((v - domain[0]) / width)))]++;
  const base = band.y0 + 0.35;
  const unit = 0.36;
  const w = (x1 - x0) / bins;
  const blocks = counts.map((c, i) => {
    const h = Math.max(c * unit, 0.001);
    return { key: `${id}${i}`, pos: [x0 + (i + 0.5) * w, base + h / 2, 0], size: [w * 0.9, h, 0.05], color: 'neutral', opacity: c > 0 ? 0.9 : 0, tags: ['kolumny'], info: `${fmtInt(c)} z ${fmtInt(values.length)}` } as BlockItem;
  });
  return { blocks, label: { key: id, pos: [x0, band.y1 - 0.15, 0], text: title, style: 'muted', anchor: 'left', tags: ['kolumny'] } };
}

export function columnHistograms(x: readonly number[], y: readonly number[], band: Band = BANDS.middle): ActorSpec[] {
  const mid = (band.x0 + band.x1) / 2;
  const a = miniHist('hx', x, X_DOMAIN, 2, band.x0 + 0.3, mid - 0.4, 'kolumna obiektów', band);
  const b = miniHist('hy', y, Y_DOMAIN, 2, mid + 0.4, band.x1 - 0.2, 'kolumna czasów klatki', band);
  return [
    { kind: 'blocks', id: 'kolumny', shape: 'box', items: [...a.blocks, ...b.blocks] },
    { kind: 'labels', id: 'kolumny-podpisy', items: [a.label, b.label] },
  ];
}

// ───────────────────────────── linijka korelacji (MIDDLE, od kroku 5) ─────────────────────────────

export interface RulerOptions {
  r: number;
  /** Granica 5% (pas ±granica) albo null. */
  crit: { value: number; text: string } | null;
  /** Przedział (od, do) albo null. */
  interval: { lo: number; hi: number; text: string } | null;
  band?: Band;
}

export function ruler(o: RulerOptions): ActorSpec[] {
  const band = o.band ?? BANDS.middle;
  const axisY = band.y0 + 1.1;
  const x0 = band.x0 + 0.3;
  const x1 = band.x1 - 0.3;
  const sx = linearScale([-1, 1], [x0, x1]);
  const actors: ActorSpec[] = [valueAxis('linijka-os', [-1, 1], x0, x1, axisY, '', (v) => fmtNum(v, 1), 5)];
  const series: LineSeries[] = [{ key: 'r', points: [[sx(o.r), axisY, 0.03], [sx(o.r), axisY + 0.95, 0.03]], color: 'accent', width: 3, tags: ['wynik'] }];
  const labels: LabelItem[] = [{ key: 'r', pos: [sx(o.r) + 0.15, axisY + 0.75, 0], text: `r = ${fmtFixed(o.r, 2)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['wynik'] }];
  if (o.crit) {
    const g = o.crit.value;
    actors.push({ kind: 'plane', id: 'linijka-pas', center: [sx(0), axisY + 0.35, -0.01], size: [sx(g) - sx(-g), 0.7], normal: 'z', color: 'blueSoft', opacity: 0.6, tags: ['granica'] });
    labels.push({ key: 'crit', pos: [x0, band.y1 - 0.55, 0], text: o.crit.text, style: 'value', color: 'blue', anchor: 'left', tags: ['granica'] });
  }
  if (o.interval) {
    const y = axisY + 0.45;
    series.push(
      { key: 'iv', points: [[sx(o.interval.lo), y, 0.02], [sx(o.interval.hi), y, 0.02]], color: 'blue', width: 5, tags: ['przedzial'] },
      { key: 'ivlo', points: [[sx(o.interval.lo), y - 0.2, 0.02], [sx(o.interval.lo), y + 0.2, 0.02]], color: 'blue', width: 3, tags: ['przedzial'] },
      { key: 'ivhi', points: [[sx(o.interval.hi), y - 0.2, 0.02], [sx(o.interval.hi), y + 0.2, 0.02]], color: 'blue', width: 3, tags: ['przedzial'] },
    );
    labels.push({ key: 'iv', pos: [x0, band.y1 - 0.55, 0], text: o.interval.text, style: 'value', color: 'blue', anchor: 'left', tags: ['przedzial'] });
  }
  actors.push({ kind: 'lines', id: 'linijka-linie', series }, { kind: 'labels', id: 'linijka-podpisy', items: labels });
  return actors;
}

// ───────────────────────────── znacznik wyniku na histogramie tasowań (krok 3) ─────────────────────────────

export function simMarker(r: TestResult): ActorSpec[] {
  const f = nullFrame(rNull, r, BANDS.bottom);
  const obs = r.statistic;
  const top = f.top + 0.35;
  return [
    {
      kind: 'lines',
      id: 'wynik-tasowan',
      series: [
        { key: 'obs', points: [[f.x(obs), f.axisY, 0.03], [f.x(obs), top, 0.03]], color: 'accent', width: 3, tags: ['wynik'] },
        { key: 'mirror', points: [[f.x(-obs), f.axisY, 0.03], [f.x(-obs), top, 0.03]], color: 'accent', width: 2, dashed: true, opacity: 0.8, tags: ['wynik'] },
      ],
    },
    { kind: 'labels', id: 'wynik-tasowan-podpis', items: [{ key: 'obs', pos: [f.x(obs), top + 0.35, 0], text: `r = ${fmtFixed(obs, 3)}`, style: 'value', color: 'accent', anchor: 'center', tags: ['wynik'] }] },
  ];
}
