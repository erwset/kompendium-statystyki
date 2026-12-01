/**
 * Lekcja 8.A2 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — 9 klocków-sesji Holu na osi czasu klatki, przerywana linia wartości odniesienia (ink), średnia (accent);
 *            w kroku 1 odcinki od sesji do średniej, w kroku „efekt” przedział z t, w kroku „bootstrap” przedział z bootstrapu;
 *   MIDDLE — do kroku „p”: kwadraty odchyleń (ich pola sumują się do sumy kwadratów);
 *            od kroku „p”: prawy ogon rozkładu t (ink) i dzwonu (przerywany, muted) z granicami 1,96 / granica t i wynikiem t.
 * Pas BOTTOM (świat bez efektu, histogram światów) rysuje szablon.
 */
import { axisTicks, linearScale } from '../../engine/scales';
import { fmtCount, fmtFixed, fmtNum } from '../../engine/format';
import { BANDS, dotRows, normalPdf, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { tPdf } from '../../stats/dist';
import { T_HELD, Z_CRIT, critAt, meanOf } from './model';

export interface Interval {
  lower: number;
  upper: number;
}

export interface DataBandOptions {
  reference: number;
  /** Krycie odcinków „sesja → średnia” (krok 1). */
  devs: number;
  ci?: Interval | null;
  boot?: Interval | null;
  band?: Band;
  id?: string;
  domain?: [number, number];
  name?: string;
}

/** Dziedzina osi: co najmniej 10–17 ms, rozszerzana o pełne ms, gdy dane wychodzą poza. */
export function domainOf(xs: ArrayLike<number>, reference: number): [number, number] {
  let lo = Math.min(10, Math.floor(reference));
  let hi = Math.max(17, Math.ceil(reference));
  for (let i = 0; i < xs.length; i++) {
    lo = Math.min(lo, Math.floor(xs[i]));
    hi = Math.max(hi, Math.ceil(xs[i]));
  }
  return [lo, hi];
}

/** Rząd sesji z wartością odniesienia, średnią, odcinkami odchyleń i przedziałami. */
export function dataBand(xs: readonly number[], o: DataBandOptions): ActorSpec[] {
  const id = o.id ?? 'dane';
  const band = o.band ?? BANDS.top;
  const rows = dotRows({
    id,
    groups: [{ values: xs, color: 'blue', name: o.name ?? fmtCount(xs.length, 'sesja Holu', 'sesje Holu', 'sesji Holu') }],
    domain: o.domain ?? domainOf(xs, o.reference),
    band,
    axisTitle: 'czas klatki sesji (ms)',
  });
  const m = meanOf(xs);
  const base = rows.rowBase[0];
  const x = rows.x;
  const series: LineSeries[] = [
    { key: 'ref', points: [[x(o.reference), rows.axisY, 0.04], [x(o.reference), band.y1 - 0.45, 0.04]], color: 'ink', width: 2, dashed: true, tags: ['odniesienie'] },
    { key: 'mean', points: [[x(m), rows.axisY, 0.05], [x(m), band.y1 - 1.15, 0.05]], color: 'accent', width: 3, tags: ['srednia'] },
  ];
  xs.forEach((v, i) => {
    const y = base + 0.55 + i * 0.25;
    series.push({ key: `dev${i}`, points: [[x(v), y, 0.06], [x(m), y, 0.06]], color: 'blue', width: 3, opacity: o.devs, tags: ['odchylenia'] });
  });
  // podpis na prawo od linii, a gdy linia stoi w prawej części pasa — na lewo
  const side = (v: number): { dx: number; anchor: 'left' | 'right' } => (x(v) < band.x0 + 0.6 * (band.x1 - band.x0) ? { dx: 0.1, anchor: 'left' } : { dx: -0.1, anchor: 'right' });
  const sr = side(o.reference);
  const sm = side(m);
  const labels: LabelItem[] = [
    { key: 'ref', pos: [x(o.reference) + sr.dx, band.y1 - 0.25, 0], text: `wartość odniesienia ${fmtNum(o.reference, 1)}`, style: 'value', anchor: sr.anchor, tags: ['odniesienie'] },
    { key: 'mean', pos: [x(m) + sm.dx, band.y1 - 0.95, 0], text: `średnia ${fmtFixed(m, 1)}`, style: 'value', color: 'accent', anchor: sm.anchor, tags: ['srednia'] },
  ];
  const bar = (key: string, iv: Interval, y: number, color: 'accent' | 'orange', text: string, tag: string): void => {
    series.push({ key, points: [[x(iv.lower), y, 0.07], [x(iv.upper), y, 0.07]], color, width: 5, tags: [tag] });
    labels.push({ key, pos: [x((iv.lower + iv.upper) / 2), y + 0.38, 0], text, style: 'value', color, anchor: 'center', tags: [tag] });
  };
  if (o.ci) bar('ci', o.ci, base + 0.9, 'accent', `z t: ${fmtFixed(o.ci.lower, 2)} … ${fmtFixed(o.ci.upper, 2)}`, 'przedzial');
  if (o.boot) bar('boot', o.boot, base + 1.8, 'orange', `bootstrap: ${fmtFixed(o.boot.lower, 2)} … ${fmtFixed(o.boot.upper, 2)}`, 'bootstrap');
  return [...rows.actors, { kind: 'lines', id: `${id}-marks`, series }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

/** Kwadraty odchyleń w pasie MIDDLE: bok = |odchylenie| (w skali), `grow` 0…1 — wzrost w animacji kroku 1. */
export function squaresBand(xs: readonly number[], grow: number, band: Band = BANDS.middle): ActorSpec[] {
  const m = meanOf(xs);
  const devs = xs.map((v) => Math.abs(v - m));
  const total = devs.reduce((a, b) => a + b, 0);
  const gap = 0.12;
  const k = Math.min(0.9, (band.x1 - band.x0 - 0.6 - gap * (xs.length - 1)) / Math.max(total, 1e-9), (band.y1 - band.y0 - 1.1) / Math.max(...devs, 1e-9));
  const y0 = band.y0 + 0.25;
  let cx = band.x0 + 0.3;
  const items: BlockItem[] = devs.map((d, i) => {
    const side = Math.max(d * k * grow, 0.001);
    const item: BlockItem = { key: `sq${i}`, pos: [cx + (d * k) / 2, y0 + side / 2, 0], size: [side, side, 0.02], color: 'blue', opacity: 0.55, tags: ['kwadraty'], info: `sesja ${fmtNum(xs[i], 1)} ms: odchylenie ${fmtNum(xs[i] - m, 1)}, kwadrat ${fmtFixed((xs[i] - m) ** 2, 2)}` };
    cx += d * k + gap;
    return item;
  });
  const ss = xs.reduce((a, v) => a + (v - m) ** 2, 0);
  const labels: LabelItem[] = [{ key: 'sum', pos: [band.x1, band.y1 - 0.3, 0], text: `suma pól ${fmtFixed(ss, 2)}`, style: 'value', anchor: 'right', opacity: grow, tags: ['kwadraty'] }];
  return [
    { kind: 'blocks', id: 'kwadraty', shape: 'box', items },
    { kind: 'labels', id: 'kwadraty-labels', items: labels },
  ];
}

const TAIL_DOMAIN: [number, number] = [1.5, 4.5];
const CURVE_POINTS = 61;
const SLIVERS = 60;

/**
 * Prawy ogon w pasie MIDDLE: krzywa rozkładu t o (n − 1) stopniach (ink), przerywany dzwon (muted),
 * pole ogona za wynikiem t (accent), granice: dzwonu 1,96 (muted) i rozkładu t (ink), wynik t (accent).
 */
export function tailBand(n: number, band: Band = BANDS.middle): ActorSpec[] {
  const df = n - 1;
  const axisY = band.y0 + 1.0;
  const x = linearScale(TAIL_DOMAIN, [band.x0 + 0.2, band.x1 - 0.2]);
  const peak = Math.max(tPdf(TAIL_DOMAIN[0], 2), normalPdf(TAIL_DOMAIN[0]));
  const h = (d: number): number => (d / peak) * 1.5;
  const curve = (pdf: (v: number) => number): Vec3[] =>
    Array.from({ length: CURVE_POINTS }, (_, i) => {
      const v = TAIL_DOMAIN[0] + ((TAIL_DOMAIN[1] - TAIL_DOMAIN[0]) * i) / (CURVE_POINTS - 1);
      return [x(v), axisY + h(pdf(v)), 0.01];
    });
  const w = (x(TAIL_DOMAIN[1]) - x(TAIL_DOMAIN[0])) / SLIVERS;
  const items: BlockItem[] = Array.from({ length: SLIVERS }, (_, i) => {
    const v = TAIL_DOMAIN[0] + ((TAIL_DOMAIN[1] - TAIL_DOMAIN[0]) * (i + 0.5)) / SLIVERS;
    const hh = Math.max(h(tPdf(v, df)), 0.001);
    return { key: `ogon${i}`, pos: [x(v), axisY + hh / 2, 0], size: [w * 1.02, hh, 0.01], color: 'accent', opacity: v >= T_HELD ? 0.4 : 0, tags: ['ogon'] };
  });
  const crit = critAt(n);
  const cx = x(Math.min(crit, TAIL_DOMAIN[1]));
  const rightSide = crit > (TAIL_DOMAIN[0] + TAIL_DOMAIN[1]) / 2;
  const series: LineSeries[] = [
    { key: 't', points: curve((v) => tPdf(v, df)), color: 'ink', width: 2 },
    { key: 'bell', points: curve(normalPdf), color: 'muted', width: 2, dashed: true },
    { key: 'zcrit', points: [[x(Z_CRIT), axisY, 0.02], [x(Z_CRIT), axisY + 1.1, 0.02]], color: 'muted', width: 2, tags: ['granice'] },
    { key: 'tcrit', points: [[cx, axisY, 0.02], [cx, axisY + 1.1, 0.02]], color: 'ink', width: 3, tags: ['granice'] },
    { key: 'obs', points: [[x(T_HELD), axisY, 0.03], [x(T_HELD), axisY + 1.65, 0.03]], color: 'accent', width: 3, tags: ['wynik'] },
  ];
  const labels: LabelItem[] = [
    { key: 'obs', pos: [x(T_HELD) + 0.1, axisY + 1.88, 0], text: `t = ${fmtFixed(T_HELD, 2)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['wynik'] },
    { key: 'zcrit', pos: [x(Z_CRIT) + 0.1, axisY + 1.25, 0], text: `granica dzwonu ${fmtFixed(Z_CRIT, 2)}`, style: 'muted', anchor: 'left', tags: ['granice'] },
    { key: 'tcrit', pos: [cx + (rightSide ? -0.1 : 0.1), axisY + 0.62, 0], text: `granica t, ${fmtCount(df, 'stopień', 'stopnie', 'stopni')}: ${fmtFixed(crit, 3)}${crit > TAIL_DOMAIN[1] ? ' (poza osią)' : ''}`, style: 'value', anchor: rightSide ? 'right' : 'left', tags: ['granice'] },
  ];
  return [
    { kind: 'blocks', id: 'ogon-pole', shape: 'box', items },
    { kind: 'lines', id: 'ogon-linie', series },
    { kind: 'axis', id: 'ogon-os', from: [x(TAIL_DOMAIN[0]), axisY, 0], to: [x(TAIL_DOMAIN[1]), axisY, 0], ticks: axisTicks(TAIL_DOMAIN, 6, (v) => fmtNum(v, 1)) },
    { kind: 'labels', id: 'ogon-labels', items: labels },
  ];
}
