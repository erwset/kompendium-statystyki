/**
 * Lekcja 8.D9 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — cztery słupki odsetka awarii z przedziałem Wilsona, przerywana linia wspólnego odsetka, strzałki nadwyżek, prosta trendu,
 *   MIDDLE — „T jako suma”: wkład każdego poziomu (punktacja × nadwyżka) jako słupek od zera, potem rozkład chi-kwadrat na trend i resztę.
 * Pas BOTTOM (świat bez trendu i histogram tasowań) rysuje szablon. Ten sam wykres służy piaskownicy i pułapkom (inna kamera i pas).
 */
import { fmtFixed, fmtNum, fmtP, fmtPct, fmtSigned, fmtCount } from '../../engine/format';
import { frameBounds, unitsPerPixel } from '../../engine/pixels';
import { CARD_AREA, CARD_CAMERA, type Band } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { proportionCI } from '../../stats/estimate';
import { LEVELS, POWER_CHI, POWER_RATES, POWER_TREND, type Trend } from './model';

const LEFT = 1.5;
const RIGHT = 0.5;
const BAR_W = 0.8;
const CAP = 0.18;
const ARROW_DX = 0.6;
const RATE_DY = 1.6;

export const pct1 = (x: number): string => fmtPct(x, 1);
/** Odsetek w procentach bez zbędnych zer: 10 → „10%”, 9,87 → „9,9%”. */
export const pctNum = (x: number): string => `${fmtNum(x * 100, 1)}%`;
export const levelName = (i: number): string => LEVELS[i] ?? `poziom ${i + 1}`;

export interface Chart {
  ax: number;
  xr: number;
  axisY: number;
  /** jednostek sceny na jeden punkt procentowy */
  unit: number;
  domainMax: number;
  cx(i: number): number;
  yOf(pct: number): number;
}

/** Dziedzina osi pionowej (%) wystarczająca na górne końce przedziałów Wilsona. */
export function domainFor(events: readonly number[], totals: readonly number[]): number {
  let hi = 0;
  events.forEach((x, i) => (hi = Math.max(hi, proportionCI(x, totals[i], 0.95, 'wilson').upper * 100)));
  return [24, 36, 60, 100].find((d) => hi <= d) ?? 100;
}

export function chartGeom(band: Band, k: number, domainMax: number): Chart {
  const ax = band.x0 + LEFT;
  const xr = band.x1 - RIGHT;
  const axisY = band.y0 + 0.9;
  const unit = (band.y1 - 0.95 - axisY) / domainMax;
  const slot = (xr - ax) / k;
  return { ax, xr, axisY, unit, domainMax, cx: (i) => ax + (i + 0.5) * slot, yOf: (pct) => axisY + pct * unit };
}

export interface ChartOptions {
  band: Band;
  events: readonly number[];
  totals: readonly number[];
  scores: readonly number[];
  /** Strzałki nadwyżek (zdarzenia − sesje poziomu × wspólny odsetek) i liczba miejsc w ich podpisach. */
  arrows?: { digits: number };
  /** Prosta trendu: nachylenie na jednostkę punktacji i środek (średnia punktacja); tylko przy równych odstępach punktacji. */
  trend?: { slope: number; meanScore: number };
  /** Wiersze tekstu: nad pasem (podsumowanie), prawy górny róg (szary odczyt), lewy górny róg (nachylenie). */
  texts?: { summary?: string; chi?: string; slope?: string };
  /** Przesunięcie rzędu odsetków pod osią (jednostki sceny). */
  rateDy?: number;
}

const isArithmetic = (xs: readonly number[]): boolean => xs.length > 1 && xs.every((v, i) => i === 0 || Math.abs(v - xs[i - 1] - (xs[1] - xs[0])) < 1e-9) && xs[1] !== xs[0];

/** Wykres odsetków: osie, słupki, przedziały Wilsona, linia wspólnego odsetka, strzałki, prosta trendu i podpisy. */
export function chartActors(o: ChartOptions): ActorSpec[] {
  const k = o.events.length;
  const total = o.totals.reduce((a, b) => a + b, 0);
  const pooled = o.events.reduce((a, b) => a + b, 0) / total;
  const rates = o.events.map((x, i) => x / o.totals[i]);
  const g = chartGeom(o.band, k, domainFor(o.events, o.totals));
  const step = g.domainMax <= 36 ? 10 : g.domainMax <= 60 ? 20 : 25;
  const yTicks: AxisTick[] = [];
  for (let v = 0; v <= g.domainMax; v += step) yTicks.push({ t: v / g.domainMax, label: fmtPct(v / 100, 0) });
  const xTicks: AxisTick[] = o.scores.map((s, i) => ({ t: (i + 0.5) / k, label: `${levelName(i)} ${fmtNum(s)}` }));
  const yPool = g.yOf(pooled * 100);

  const bars: BlockItem[] = rates.map((r, i) => {
    const h = Math.max(0.001, r * 100 * g.unit);
    return { key: `s${i}`, pos: [g.cx(i), g.axisY + h / 2, 0], size: [BAR_W, h, 0.2], color: 'orange', tags: ['slupki'], info: `${levelName(i)}: ${o.events[i]} z ${o.totals[i]} sesji z awarią = ${pct1(r)}` };
  });
  const whiskers: LineSeries[] = rates.map((_, i) => {
    const ci = proportionCI(o.events[i], o.totals[i], 0.95, 'wilson');
    const lo = g.yOf(ci.lower * 100);
    const hi = g.yOf(ci.upper * 100);
    const x = g.cx(i);
    return { key: `w${i}`, points: [[x - CAP, lo, 0.2], [x + CAP, lo, 0.2], [x, lo, 0.2], [x, hi, 0.2], [x - CAP, hi, 0.2], [x + CAP, hi, 0.2]] as Vec3[], color: 'ink', width: 2, tags: ['wilson'] };
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [g.ax, g.axisY, 0], to: [g.xr, g.axisY, 0], ticks: xTicks },
    { kind: 'axis', id: 'os-y', from: [g.ax, g.axisY, 0], to: [g.ax, g.yOf(g.domainMax), 0], ticks: yTicks, tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'wilson', series: whiskers },
    { kind: 'lines', id: 'wspolny', series: [{ key: 'p', points: [[g.ax, yPool, 0.15], [g.xr, yPool, 0.15]], color: 'ink', width: 2, dashed: true, tags: ['wspolny'] }] },
  ];
  const labels: LabelItem[] = rates.map((r, i) => ({ key: `r${i}`, pos: [g.cx(i), g.axisY - (o.rateDy ?? RATE_DY), 0], text: pct1(r), style: 'value', color: 'orange', anchor: 'center', tags: ['slupki'] }));

  if (o.arrows) {
    const series: LineSeries[] = [];
    rates.forEach((r, i) => {
      const x = g.cx(i) + ARROW_DX;
      const to = g.yOf(r * 100);
      const up = to >= yPool;
      const s = up ? 1 : -1;
      series.push({ key: `a${i}`, points: [[x, yPool, 0.25], [x, to, 0.25], [x - 0.1, to - s * 0.14, 0.25], [x, to, 0.25], [x + 0.1, to - s * 0.14, 0.25]] as Vec3[], color: up ? 'orange' : 'blue', width: 3, tags: ['nadwyzka'] });
      const ex = o.events[i] - o.totals[i] * pooled;
      labels.push({ key: `e${i}`, pos: [g.cx(i) + ARROW_DX + 0.15, Math.max(to + s * 0.3, g.axisY + 0.4), 0], text: fmtSigned(ex, o.arrows!.digits), style: 'value', color: up ? 'orange' : 'blue', anchor: 'left', tags: ['nadwyzka'] });
    });
    actors.push({ kind: 'lines', id: 'strzalki', series });
  }
  if (o.trend && isArithmetic(o.scores)) {
    const d = o.scores[1] - o.scores[0];
    const sx = (s: number): number => g.cx(0) + ((s - o.scores[0]) / d) * (g.cx(1) - g.cx(0));
    const s0 = o.scores[0] - 0.4 * d;
    const s1 = o.scores[k - 1] + 0.4 * d;
    const yAt = (s: number): number => g.yOf(Math.min(g.domainMax, Math.max(0, (pooled + o.trend!.slope * (s - o.trend!.meanScore)) * 100)));
    actors.push({ kind: 'lines', id: 'trend', series: [{ key: 'trend', points: [[sx(s0), yAt(s0), 0.3], [sx(s1), yAt(s1), 0.3]] as Vec3[], color: 'accent', width: 4, tags: ['trend'] }] });
  }
  const t = o.texts;
  if (t?.summary) labels.push({ key: 'summary', pos: [o.band.x0, o.band.y1 + 0.35, 0], text: t.summary, style: 'normal', anchor: 'left', tags: ['wspolny'] });
  if (t?.chi) labels.push({ key: 'chi', pos: [o.band.x1, o.band.y1 - 0.5, 0], text: t.chi, style: 'muted', color: 'neutral', anchor: 'right', tags: ['chi'] });
  if (t?.slope) labels.push({ key: 'slope', pos: [g.ax + 0.2, o.band.y1 - 1.2, 0], text: t.slope, style: 'normal', color: 'accent', anchor: 'left', tags: ['trend'] });
  actors.push({ kind: 'labels', id: 'wykres-podpisy', items: labels });
  return actors;
}

// ───────────────────────────── pas środkowy: T jako suma, rozkład chi-kwadrat ─────────────────────────────

const FB = frameBounds(CARD_CAMERA, CARD_AREA);
const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
const xPx = (px: number): number => FB.left + px * U;
const yPx = (py: number): number => FB.top - py * U;
const ROW0 = 251;
const PITCH = 19;
const rowY = (i: number): number => ROW0 + i * PITCH;
const BAR_H = 9;

function hbar(key: string, zeroPx: number, valuePx: number, py: number, color: BlockItem['color'], tag: string): BlockItem {
  const w = Math.max(Math.abs(valuePx), 0.2);
  return { key, pos: [xPx(zeroPx + valuePx / 2), yPx(py), 0], size: [w * U, BAR_H * U, 0.1], color, tags: [tag] };
}

export interface ContribOptions {
  /** Pokaż linię „T w szumach”: kreski co jeden szum na słupku T. */
  noise: boolean;
}

/** Wkłady poziomów do T (punktacja × nadwyżka) jako słupki od zera i słupek T (suma). */
export function contribActors(tr: Trend, scores: readonly number[], o: ContribOptions): ActorSpec[] {
  const zero = 110;
  const peak = Math.max(1, ...tr.contrib.map(Math.abs), Math.abs(tr.T));
  const sc = 126 / peak;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  tr.contrib.forEach((c, i) => {
    items.push(hbar(`c${i}`, zero, c * sc, rowY(i), c >= 0 ? 'orange' : 'blue', 'wklad'));
    labels.push({ key: `n${i}`, pos: [xPx(14), yPx(rowY(i)), 0], text: levelName(i), style: 'normal', anchor: 'left', tags: ['wklad'] });
    labels.push({ key: `v${i}`, pos: [xPx(zero + Math.max(c, 0) * sc + 6), yPx(rowY(i)), 0], text: `${fmtNum(scores[i])} × ${fmtNum(tr.excess[i])} = ${fmtNum(c)}`, style: 'normal', anchor: 'left', tags: ['wklad'] });
  });
  const yT = rowY(tr.contrib.length);
  items.push(hbar('cT', zero, tr.T * sc, yT, 'accent', 'T'));
  labels.push({ key: 'nT', pos: [xPx(14), yPx(yT), 0], text: 'razem', style: 'normal', anchor: 'left', tags: ['T'] });
  labels.push({ key: 'vT', pos: [xPx(zero + Math.max(tr.T, 0) * sc + 6), yPx(yT), 0], text: o.noise ? `T = ${fmtNum(tr.T)}, to ${fmtFixed(tr.z, 2)} szumu` : `T = ${fmtNum(tr.T)}`, style: 'normal', anchor: 'left', tags: ['T'] });
  const series: LineSeries[] = [{ key: 'zero', points: [[xPx(zero), yPx(243), 0.1], [xPx(zero), yPx(336), 0.1]] as Vec3[], color: 'ink', width: 2 }];
  for (let m = 1; m <= 4; m++) {
    const x = zero + m * tr.noise * sc;
    series.push({ key: `tk${m}`, points: [[xPx(x), yPx(yT - 7), 0.2], [xPx(x), yPx(yT + 7), 0.2]] as Vec3[], color: 'ink', width: 2, opacity: o.noise && Number.isFinite(x) && m * tr.noise <= Math.abs(tr.T) ? 1 : 0, tags: ['szum'] });
  }
  return [{ kind: 'blocks', id: 'wklady', shape: 'box', items }, { kind: 'lines', id: 'wklady-linie', series }, { kind: 'labels', id: 'wklady-podpisy', items: labels }];
}

/** Chi-kwadrat tabeli = trend + reszta (słupki od zera) i moc obu testów ze światów offline. */
export function decompActors(tr: Trend): ActorSpec[] {
  const zero = 160;
  const sc = 118 / tr.chi;
  const parts: Array<{ key: string; name: string; value: number; df: number; color: BlockItem['color'] }> = [
    { key: 'd0', name: `chi-kwadrat ${fmtFixed(tr.chi, 3)}`, value: tr.chi, df: tr.chiDf, color: 'neutral' },
    { key: 'd1', name: `trend ${fmtFixed(tr.trendChi, 3)}`, value: tr.trendChi, df: 1, color: 'accent' },
    { key: 'd2', name: `reszta ${fmtFixed(tr.rest, 3)}`, value: tr.rest, df: tr.restDf, color: 'blue' },
  ];
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  parts.forEach((p, i) => {
    items.push(hbar(p.key, zero, p.value * sc, rowY(i), p.color, 'rozklad'));
    labels.push({ key: `${p.key}n`, pos: [xPx(14), yPx(rowY(i)), 0], text: p.name, style: 'normal', anchor: 'left', tags: ['rozklad'] });
    labels.push({ key: `${p.key}v`, pos: [xPx(zero + p.value * sc + 6), yPx(rowY(i)), 0], text: fmtCount(p.df, 'stopień', 'stopnie', 'stopni'), style: 'muted', anchor: 'left', tags: ['rozklad'] });
  });
  const rates = POWER_RATES.map((r) => fmtNum(r * 100)).join(' / ');
  labels.push({ key: 'moc1', pos: [xPx(14), yPx(rowY(3)), 0], text: `moc przy trendzie ${rates}%:`, style: 'normal', anchor: 'left', tags: ['moc'] });
  labels.push({ key: 'moc2', pos: [xPx(14), yPx(rowY(4)), 0], text: `trend ${fmtPct(POWER_TREND)}, chi-kwadrat ${fmtPct(POWER_CHI)}`, style: 'value', anchor: 'left', tags: ['moc'] });
  return [{ kind: 'blocks', id: 'rozklad', shape: 'box', items }, { kind: 'labels', id: 'rozklad-podpisy', items: labels }];
}

/** Teksty wierszy nad wykresem w krokach: wspólny odsetek, szary odczyt chi-kwadrat, nachylenie. */
export const summaryText = (tr: Trend): string => `przerywana: wspólny odsetek ${pctNum(tr.pooled)}`;
export const chiText = (tr: Trend): string => `chi-kwadrat ${tr.k} × 2: p = ${fmtP(tr.chiP)}`;
export const slopeText = (tr: Trend): string => `trend: ${fmtSigned(tr.slope * 100, 1)} punktu procentowego na poziom` // jedno miejsce po przecinku → zawsze „punktu”;
