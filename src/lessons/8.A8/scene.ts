/**
 * Lekcja 8.A8 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — drabinka sesji: każda sesja w osobnym rzędzie, pionowa kreska średniej, odcinek od sesji do średniej (odchylenie),
 *   MIDDLE — kwadraty odchyleń (pole = odchylenie × odchylenie), potem rozciągnięte w paski o wysokości wzorcowego kwadratu
 *            (pole 2,25 = wariancja normy): ile wzorcowych kwadratów mieści się w sumie to miara testu;
 *            w kroku „Założenia” ten pas pokazuje zamiast tego odsetek fałszywych alarmów (słupek na tle progu 5%).
 * Pas BOTTOM (świat bez efektu i histogram symulacji) rysuje szablon.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import { lerp } from '../../engine/anim';
import { linearScale } from '../../engine/scales';
import { BANDS, dotRows, valueAxis, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { ALPHA, AXIS_MS, SD_NORM, TOGGLE_N, TOGGLE_WORLDS, meanOf, sumSquares } from './model';

/** Jednostek sceny na 1 ms w pasie kwadratów (bok kwadratu = |odchylenie| × K). */
const K = 0.33;
const TICKS_MAX = 30;
const GAP = 0.12;

export const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;

export interface RateBar {
  /** Odsetek alarmów (0…1) do narysowania. */
  value: number;
  /** Czy ustawione są sesje z przycięciami (kolor słupka). */
  stutter: boolean;
}

export interface Frame {
  sessions: readonly number[];
  /** Krycie średniej (0/1), wzrost odcinków odchyleń, kwadratów, przejście kwadrat → pasek, krycie kresek i sum (0…1). */
  mean: number;
  seg: number;
  sq: number;
  morph: number;
  ticks: number;
  /** Słupek fałszywych alarmów zamiast kwadratów (krok „Założenia”). */
  rate: RateBar | null;
}

function ladder(f: Frame, band: Band): ActorSpec[] {
  const xs = [...f.sessions].sort((a, b) => a - b);
  const n = xs.length;
  const m = meanOf(xs);
  const x = linearScale(AXIS_MS, [band.x0, band.x1]);
  const axisY = band.y0 + 0.9;
  const pitch = Math.min(0.36, (band.y1 - axisY - 1.0) / n);
  const size = Math.min(0.26, pitch * 0.8);
  const yOf = (i: number): number => axisY + 0.45 + i * pitch;
  const items: BlockItem[] = xs.map((v, i) => ({ key: `s${i}`, pos: [x(v), yOf(i), 0], size, color: 'blue', tags: ['sesje'], info: `sesja ${i + 1}: ${fmtFixed(v, 1)} ms` }));
  const segs: LineSeries[] = xs.map((v, i) => ({
    key: `d${i}`,
    points: [[x(v), yOf(i), 0.02], [lerp(x(v), x(m), f.seg), yOf(i), 0.02]],
    color: 'muted',
    width: 2,
    opacity: f.seg > 0 ? 1 : 0,
    tags: ['odch'],
  }));
  const top = yOf(n - 1) + 0.3;
  const mean: LineSeries = { key: 'mean', points: [[x(m), axisY, 0.03], [x(m), top, 0.03]], color: 'accent', width: 3, opacity: f.mean, tags: ['srednia'] };
  const labels: LabelItem[] = [
    { key: 'title', pos: [band.x0, band.y1 - 0.15, 0], text: `${fmtCount(n, 'sesja', 'sesje', 'sesji')} Holu`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'mean', pos: [x(m) + 0.2, top - 0.1, 0], text: `średnia ${fmtNum(m, 1)} ms`, style: 'value', color: 'accent', anchor: 'left', opacity: f.mean, tags: ['srednia'] },
  ];
  return [
    { kind: 'blocks', id: 'sesje', shape: 'box', items },
    valueAxis('os-ms', AXIS_MS, band.x0, band.x1, axisY, 'średni czas klatki sesji (ms)', (v) => fmtNum(v)),
    { kind: 'lines', id: 'odchylenia', series: [...segs, mean] },
    { kind: 'labels', id: 'sesje-podpisy', items: labels },
  ];
}

/** Pas kwadratów: kwadraty odchyleń → paski → ile wzorcowych kwadratów mieści się w sumie. */
function squares(f: Frame, band: Band): ActorSpec[] {
  const xs = [...f.sessions].sort((a, b) => a - b);
  const m = meanOf(xs);
  const ss = sumSquares(xs);
  const ref = SD_NORM * SD_NORM;
  const vis = f.rate ? 0 : 1;
  const yb = band.y0 + 0.55;
  const h = SD_NORM * K;
  const x0 = band.x0 + 0.1;
  const devs = xs.map((v) => Math.abs(v - m));
  const items: BlockItem[] = [];
  let sqCursor = x0;
  let stripCursor = x0;
  devs.forEach((d, i) => {
    const full = d * K;
    const grown = full * f.sq;
    const sqCx = sqCursor + full / 2;
    sqCursor += full + GAP;
    const w = ((d * d) / SD_NORM) * K;
    const stripCx = stripCursor + w / 2;
    stripCursor += w;
    const p = f.morph;
    const sizeX = lerp(grown, w, p);
    const sizeY = lerp(grown, h, p);
    const cx = lerp(sqCx, stripCx, p);
    items.push({
      key: `k${i}`,
      pos: [cx, yb + sizeY / 2, 0],
      size: [Math.max(sizeX, 0.001), Math.max(sizeY, 0.001), 0.05],
      color: i % 2 === 0 ? 'blue' : 'blueSoft',
      opacity: f.sq > 0 ? vis : 0,
      tags: ['kw'],
    });
  });
  const refSide = SD_NORM * K;
  const rx1 = band.x1 - 0.1;
  const rx0 = rx1 - refSide;
  const series: LineSeries[] = [
    { key: 'ref', points: [[rx0, yb, 0.02], [rx1, yb, 0.02], [rx1, yb + refSide, 0.02], [rx0, yb + refSide, 0.02], [rx0, yb, 0.02]], color: 'ink', width: 2, dashed: true, opacity: vis, tags: ['norma'] },
  ];
  const stat = ss / ref;
  for (let j = 1; j <= TICKS_MAX; j++) {
    const tx = x0 + j * refSide;
    series.push({ key: `t${j}`, points: [[tx, yb - 0.08, 0.04], [tx, yb + h + 0.08, 0.04]], color: 'ink', width: 2, opacity: j <= Math.floor(stat) ? f.ticks * vis : 0, tags: ['miara'] });
  }
  const sumLabel = `suma kwadratów = ${fmtFixed(ss, 2)} ms²`;
  const labels: LabelItem[] = [
    { key: 'kwtitle', pos: [band.x0, band.y1 - 0.6, 0], text: 'kwadraty odchyleń: pole = odchylenie × odchylenie', style: 'muted', anchor: 'left', opacity: vis * (f.sq > 0 && f.morph < 0.5 ? 1 : 0), tags: ['kw'] },
    { key: 'sum', pos: [x0, yb + 1.6, 0], text: sumLabel, style: 'value', anchor: 'left', opacity: vis * f.ticks, tags: ['suma'] },
    { key: 'ref', pos: [rx1, yb + refSide + 0.4, 0], text: `norma ${fmtFixed(ref, 2)} ms²`, style: 'value', anchor: 'right', opacity: vis * (f.sq > 0 ? 1 : 0), tags: ['norma'] },
    { key: 'cnt', pos: [x0, yb - 0.3, 0], text: `${fmtFixed(stat, 2)} wzorcowych kwadratów`, style: 'value', color: 'accent', anchor: 'left', opacity: vis * f.ticks, tags: ['miara'] },
  ];
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'kwadraty', shape: 'box', items },
    { kind: 'lines', id: 'kwadraty-linie', series },
    { kind: 'labels', id: 'kwadraty-podpisy', items: labels },
  ];
  actors.push(...rateBar(f, band));
  return actors;
}

/** Słupek odsetka fałszywych alarmów (0…30%) i kreska poziomu 5%. */
function rateBar(f: Frame, band: Band): ActorSpec[] {
  const show = f.rate ? 1 : 0;
  const value = f.rate?.value ?? 0;
  const x0 = band.x0 + 0.1;
  const full = band.x1 - band.x0 - 2.4;
  const max = 0.3;
  const len = (v: number): number => (Math.min(v, max) / max) * full;
  const yb = band.y0 + 0.55;
  const hh = 0.7;
  const bar: BlockItem = { key: 'rate', pos: [x0 + Math.max(len(value), 0.001) / 2, yb + hh / 2, 0], size: [Math.max(len(value), 0.001), hh, 0.05], color: f.rate?.stutter ? 'orange' : 'blue', opacity: show, tags: ['alarmy'] };
  const lim: LineSeries = { key: 'lim', points: [[x0 + len(ALPHA), yb - 0.15, 0.04], [x0 + len(ALPHA), yb + hh + 0.15, 0.04]], color: 'ink', width: 2, dashed: true, opacity: show, tags: ['alarmy'] };
  const labels: LabelItem[] = [
    { key: 'rtitle', pos: [band.x0, band.y1 - 0.6, 0], text: `alarmy w ${fmtCountCase(TOGGLE_WORLDS, 'świecie', 'światach')} po ${fmtCount(TOGGLE_N, 'sesja', 'sesje', 'sesji')}, rozrzut bez zmian`, style: 'muted', anchor: 'left', opacity: show, tags: ['alarmy'] },
    { key: 'rval', pos: [x0 + len(value) + 0.2, yb + hh / 2, 0], text: fmtPct(value, 1), style: 'value', anchor: 'left', opacity: show, tags: ['alarmy'] },
    { key: 'rlim', pos: [x0 + len(ALPHA), yb + hh + 0.5, 0], text: `obiecane ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'center', opacity: show, tags: ['alarmy'] },
  ];
  return [
    { kind: 'blocks', id: 'alarmy', shape: 'box', items: [bar] },
    { kind: 'lines', id: 'alarmy-linie', series: [lim] },
    { kind: 'labels', id: 'alarmy-podpisy', items: labels },
  ];
}

/** Aktorzy autora (pasy TOP i MIDDLE) dla zadanej klatki. */
export function sceneActors(f: Frame): ActorSpec[] {
  return [...ladder(f, BANDS.top), ...squares(f, BANDS.middle)];
}

// ───────────────────────────── elementy wspólne piaskownicy i pułapek ─────────────────────────────

/** Oś czasu klatki w piaskownicy i pułapkach (wartości poza osią są przycięte do brzegu). */
export const SAMPLE_DOMAIN: [number, number] = [0, 25];

/** Rząd klocków-sesji jednej próby (wykres kropkowy) nad osią czasu klatki. */
export function sampleDots(id: string, xs: readonly number[], band: Band, name: string): ActorSpec[] {
  const shown = xs.map((v) => Math.min(SAMPLE_DOMAIN[1], Math.max(SAMPLE_DOMAIN[0], v)));
  return dotRows({ id, groups: [{ values: shown, color: 'blue', name }], domain: SAMPLE_DOMAIN, band, axisTitle: 'średni czas klatki sesji (ms)' }).actors;
}

export interface StripOptions {
  id: string;
  band: Band;
  /** Odsetek alarmów (0…1) albo null, dopóki światy nie są policzone. */
  rate: number | null;
  /** Napis przy słupku (np. „1 000 światów: alarmy 12,1%”). */
  text: string;
  color?: 'blue' | 'orange';
  /** Kreska i podpis „obiecane 5%” (domyślnie tak; wyłącz, gdy alarmy to trafne wykrycia, a nie fałszywe). */
  showLimit?: boolean;
}

/** Słupek odsetka alarmów (skala 0…40%) z kreską obiecanych 5%. */
export function alarmStrip(o: StripOptions): ActorSpec[] {
  const show = o.rate === null ? 0 : 1;
  const showLim = o.showLimit === false ? 0 : show;
  const max = 0.4;
  const full = o.band.x1 - o.band.x0 - 0.4;
  const len = (v: number): number => (Math.min(v, max) / max) * full;
  const x0 = o.band.x0 + 0.2;
  const hh = 0.6;
  const y = o.band.y0 + 0.3;
  const v = o.rate ?? 0;
  const bar: BlockItem = { key: 'bar', pos: [x0 + Math.max(len(v), 0.001) / 2, y + hh / 2, 0], size: [Math.max(len(v), 0.001), hh, 0.05], color: o.color ?? 'blue', opacity: show, tags: ['alarmy'] };
  const lim: LineSeries = { key: 'lim', points: [[x0 + len(ALPHA), y - 0.15, 0.04], [x0 + len(ALPHA), y + hh + 0.15, 0.04]], color: 'ink', width: 2, dashed: true, opacity: showLim, tags: ['alarmy'] };
  const labels: LabelItem[] = [
    { key: 'txt', pos: [o.band.x0 + 0.2, y + hh + 0.65, 0], text: o.text || '…', style: 'value', anchor: 'left', opacity: show, tags: ['alarmy'] },
    { key: 'lim', pos: [x0 + len(ALPHA) + 0.15, y - 0.2, 0], text: `obiecane ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'left', opacity: showLim, tags: ['alarmy'] },
  ];
  return [
    { kind: 'blocks', id: `${o.id}-bar`, shape: 'box', items: [bar] },
    { kind: 'lines', id: `${o.id}-lim`, series: [lim] },
    { kind: 'labels', id: `${o.id}-txt`, items: labels },
  ];
}
