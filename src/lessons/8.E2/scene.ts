/**
 * Lekcja 8.E2 — kluczowy obraz: schodki danych (pomarańczowe) obok krzywej specyfikacji (`ink`),
 * w każdym punkcie dwa pionowe odstępy (szare), największy (`accent`) z podpisem D.
 * W krokach karty wykres zajmuje lewą kolumnę (pasy TOP i MIDDLE razem); kreska granicy 5% — na osi rozkładu D w pasie dolnym.
 * Ta sama funkcja rysuje piaskownicę i pokazy pułapek (inny pas i kamera).
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import { BANDS, bandFromPx, cardRectPx, valueAxis, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { ALPHA, NULL_DOMAIN, scan } from './model';

/** Lewa kolumna kadru kroków: od góry pasa TOP do 300 px (tytuł osi mieści się nad pasem dolnym). */
export const CHART_BAND: Band = bandFromPx(14, cardRectPx().x0 - 16, 40, 300);

export interface ChartOptions {
  band: Band;
  id?: string;
  /** Średnia w krzywej (s). */
  specMean: number;
  /** 0 — klocki na osi, 1 — klocki na stopniach schodków; tablica — osobno dla każdego klocka. */
  climb?: number | number[];
  /** Krycie linii schodków. */
  stairs?: number;
  /** Krycie szarych odstępów i znacznika D. */
  gaps?: number;
  dMark?: number;
  /** Podpis D przy znaczniku z kreską prowadzącą (kroki) albo w rogu wykresu (piaskownica, pułapki). */
  dLabel?: 'leader' | 'corner';
  /** Dziedzina osi poziomej (domyślnie 0–100 s, rozszerzana co 50 s). */
  domain?: [number, number];
  axisTitle?: string;
  curveName?: string;
}

const DIGITS = 3;
const CURVE_POINTS = 101;
const MAX_BLOCKS = 100;
const MAX_GAPS = 60;

export function domainOf(xs: ArrayLike<number>): [number, number] {
  let hi = 100;
  for (let i = 0; i < xs.length; i++) hi = Math.max(hi, Math.ceil(xs[i] / 50) * 50);
  return [0, hi];
}

/** Schodki kontra krzywa. Stałe id aktorów i klucze (liczba serii zależy tylko od liczby danych). */
export function ksChart(values: ArrayLike<number>, o: ChartOptions): ActorSpec[] {
  const id = o.id ?? 'ks';
  const band = o.band;
  const sc = scan(values, o.specMean);
  const n = sc.xs.length;
  const domain = o.domain ?? domainOf(sc.xs);
  const px0 = band.x0 + 0.95;
  const x = linearScale(domain, [px0, band.x1]);
  const axisY = band.y0 + 0.9;
  const yTop = band.y1 - 0.75;
  const y = (p: number): number => axisY + p * (yTop - axisY);
  const stairsOp = o.stairs ?? 1;
  const gapsOp = o.gaps ?? 0;
  const dOp = o.dMark ?? 0;
  const cdf = (v: number): number => (v <= 0 ? 0 : 1 - Math.exp(-v / o.specMean));

  const curve: Vec3[] = Array.from({ length: CURVE_POINTS }, (_, k) => {
    const v = domain[0] + ((domain[1] - domain[0]) * k) / (CURVE_POINTS - 1);
    return [x(v), y(cdf(v)), 0.01];
  });
  const stairPts: Vec3[] = [[x(domain[0]), y(0), 0.02]];
  sc.xs.forEach((v, i) => stairPts.push([x(v), y(i / n), 0.02], [x(v), y((i + 1) / n), 0.02]));
  stairPts.push([x(domain[1]), y(1), 0.02]);

  const series: LineSeries[] = [
    { key: 'g05', points: [[px0, y(0.5), 0], [band.x1, y(0.5), 0]], color: 'grid', width: 1 },
    { key: 'g1', points: [[px0, y(1), 0], [band.x1, y(1), 0]], color: 'grid', width: 1 },
    { key: 'yaxis', points: [[px0, axisY, 0], [px0, y(1.05), 0]], color: 'muted', width: 1 },
    { key: 'curve', points: curve, color: 'ink', width: 2, tags: ['krzywa'] },
    { key: 'stairs', points: stairPts, color: 'orange', width: 3, opacity: stairsOp, tags: ['schodki'] },
  ];

  // odstępy: tuż przed skokiem (lewa kreska) i tuż po skoku (prawa kreska)
  const dx = Math.min(0.035, (x(domain[0] + 1) - x(domain[0])) * 0.3);
  if (n <= MAX_GAPS) {
    sc.xs.forEach((v, i) => {
      const f = sc.F[i];
      series.push(
        { key: `pod${i}`, points: [[x(v) - dx, y(i / n), 0.03], [x(v) - dx, y(f), 0.03]], color: 'neutral', width: 2, opacity: gapsOp, tags: ['odstepy'] },
        { key: `nad${i}`, points: [[x(v) + dx, y(f), 0.03], [x(v) + dx, y((i + 1) / n), 0.03]], color: 'neutral', width: 2, opacity: gapsOp, tags: ['odstepy'] },
      );
    });
  }
  const at = sc.at;
  const xd = x(sc.xs[at]) + (sc.side === 'pod' ? -dx : dx);
  const lo = sc.side === 'pod' ? at / n : sc.F[at];
  const hi = sc.side === 'pod' ? sc.F[at] : (at + 1) / n;
  series.push({ key: 'd', points: [[xd, y(Math.min(lo, hi)), 0.05], [xd, y(Math.max(lo, hi)), 0.05]], color: 'accent', width: 5, opacity: dOp, tags: ['wynik'] });

  const labels: LabelItem[] = [
    { key: 'ytitle', pos: [band.x0, band.y1 - 0.05, 0], text: 'odsetek odstępów ≤ x', style: 'title', anchor: 'left', keepLit: true },
    { key: 't05', pos: [px0 - 0.08, y(0.5), 0], text: fmtNum(0.5), style: 'muted', anchor: 'right' },
    { key: 't1', pos: [px0 - 0.08, y(1), 0], text: fmtNum(1), style: 'muted', anchor: 'right' },
    { key: 'spec', pos: [x(domain[0] + (domain[1] - domain[0]) * 0.97), y(cdf(domain[0] + (domain[1] - domain[0]) * 0.75)) - 0.35, 0], text: o.curveName ?? 'specyfikacja', style: 'normal', anchor: 'right', tags: ['krzywa'] },
    { key: 'dane', pos: [band.x1, y(1) + 0.28, 0], text: 'schodki danych', style: 'normal', color: 'orange', anchor: 'right', opacity: stairsOp, tags: ['schodki'] },
  ];
  const dText = `D = ${fmtFixed(sc.d, DIGITS)}`;
  if ((o.dLabel ?? 'leader') === 'leader') {
    const labelY = y(0.82);
    series.push({ key: 'leader', points: [[xd, y(Math.max(lo, hi)), 0.05], [xd, labelY - 0.2, 0.05]], color: 'accent', width: 1, dashed: true, opacity: dOp, tags: ['wynik'] });
    labels.push({ key: 'd', pos: [xd + 0.08, labelY, 0], text: dText, style: 'value', color: 'accent', anchor: 'left', opacity: dOp, tags: ['wynik'] });
  } else {
    labels.push({ key: 'd', pos: [px0 + 0.15, y(0.88), 0], text: `${dText} przy ${fmtNum(sc.xs[at], 1)} s`, style: 'value', color: 'accent', anchor: 'left', opacity: dOp, tags: ['wynik'] });
  }

  const actors: ActorSpec[] = [
    { kind: 'lines', id: `${id}-lines`, series },
    valueAxis(`${id}-axis`, domain, px0, band.x1, axisY, o.axisTitle ?? 'odstęp między zrzutami (s)'),
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];

  if (n <= MAX_BLOCKS) {
    const riser = (yTop - axisY) / n;
    const h = Math.min(0.22, riser * 0.9);
    const w = Math.max(0.04, Math.min(0.09, (x(domain[0] + 1) - x(domain[0])) * 0.8));
    const climbOf = (i: number): number => (Array.isArray(o.climb) ? o.climb[i] : (o.climb ?? 1));
    const items: BlockItem[] = sc.xs.map((v, i) => ({
      key: `k${i}`,
      pos: [x(v), lerp(axisY + h / 2, y((i + 0.5) / n), climbOf(i)), 0.06],
      size: [w, h, 0.05],
      color: 'orange',
      tags: ['klocki'],
      info: `odstęp ${i + 1}: ${fmtNum(v, 1)} s`,
    }));
    actors.push({ kind: 'blocks', id: `${id}-blocks`, shape: 'box', items });
  }
  return actors;
}

/** Kreska granicy 5% na osi rozkładu D (pas dolny szablonu, ta sama skala co krzywa szablonu). */
export function criticalMark(d: number, opacity: number, band: Band = BANDS.bottom): ActorSpec[] {
  const x = linearScale(NULL_DOMAIN, [band.x0, band.x1]);
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 1.6;
  return [
    { kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[x(d), axisY, 0.03], [x(d), top + 0.3, 0.03]], color: 'ink', width: 2, dashed: true, opacity, tags: ['granica'] }] },
    { kind: 'labels', id: 'granica-labels', items: [{ key: 'g', pos: [x(d) + 0.12, axisY + 0.7 * (top - axisY), 0], text: `granica ${fmtPct(ALPHA)}: ${fmtFixed(d, DIGITS)}`, style: 'value', anchor: 'left', opacity, tags: ['granica'] }] },
  ];
}
