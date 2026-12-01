/**
 * Lekcja 8.B2 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — dwa rzędy klocków-sesji (niebieski przed, pomarańczowy po) ze znacznikami median (ink),
 *   MIDDLE — „dwie maszyny losujące”: z każdego rzędu osobno wylatuje 40 kopii (ze zwracaniem — kopie tej samej sesji
 *            stają jedna na drugiej), powstają dwie próby bootstrapowe i ich mediany,
 *   BOTTOM — histogram różnic median z losowań (pomarańczowy), zero przerywane (ink), przedział percentylowy (pomarańczowy
 *            odcinek), wynik z danych (accent), od kroku 6 ogony za |wynikiem| (accent) nad histogramem bootstrapu
 *            z przesunięciem, który rysuje szablon (blueSoft, ta sama skala gęstości).
 * Zawsze ten sam zestaw aktorów (niewidoczne mają krycie 0) — animacje i powroty nie migają.
 */
import { ease, lerp3 } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtNum } from '../../engine/format';
import { BANDS, dotRows, normalPdf, stepOf, valueAxis, type Band, type ContinuousNull, type NullFrame } from '../../engine/testCard';
import { binCounts, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { BUILDS, DIFF_DOMAIN, measureOf, r2, type Data } from './model';

export const HIST_BINS = 48;
export const AXIS_MEDIAN = 'różnica median po − przed (ms)';
export const AXIS_MEAN = 'różnica średnich po − przed (ms)';
export const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;

/**
 * „Świat bez efektu” karty — tylko skala dla histogramu bootstrapu z przesunięciem (szablon rysuje go w pasie BOTTOM).
 * Sam rozkład nie jest rysowany (showFrom wskazuje krok, którego nie ma): obraz pasa rysuje scena autora.
 */
export const NULL_SPEC: ContinuousNull = {
  kind: 'continuous',
  name: () => 'różnice median z bootstrapu z przesunięciem',
  short: () => 'różnica median = 0',
  axisTitle: AXIS_MEDIAN,
  statLabel: 'różnica median',
  showFrom: 'nigdy',
  domain: () => DIFF_DOMAIN,
  pdf: (x, r) => {
    const se = stepOf(r, 'standardError');
    return normalPdf(x / se) / se;
  },
};

/** Ta sama geometria co w szablonie (nullFrame), ale bez zależności od rysowania rozkładu. */
export function frameOf(band: Band, domain: [number, number], peak: number): NullFrame {
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 1.6;
  return { band, domain, axisY, top, x: linearScale(domain, [band.x0, band.x1]), h: (d) => (Math.min(d, peak * 1.15) / peak) * (top - axisY) };
}

export function cardFrame(r: TestResult): NullFrame {
  // szczyt krzywej jak w nullFrame szablonu: maksimum na 161 punktach dziedziny
  let peak = 0;
  for (let i = 0; i < 161; i++) peak = Math.max(peak, NULL_SPEC.pdf(DIFF_DOMAIN[0] + ((DIFF_DOMAIN[1] - DIFF_DOMAIN[0]) * i) / 160, r));
  return frameOf(BANDS.bottom, DIFF_DOMAIN, peak || 1);
}

// ───────────────────────────── pas BOTTOM: histogram różnic ─────────────────────────────

export interface DiffOpts {
  dist: ArrayLike<number>;
  /** Ile pierwszych losowań pokazać (0 = histogram ukryty). */
  count: number;
  observed: number;
  obsText: string;
  lower: number;
  upper: number;
  showObs: number;
  showIv: number;
  tails: number;
  axisTitle: string;
  title: string;
  histOpacity?: number;
  /** Prawdziwa różnica (pokazy w pułapkach i piaskownicy); null = nie rysować. */
  truth?: number | null;
}

export function diffActors(f: NullFrame, o: DiffOpts): ActorSpec[] {
  const [d0, d1] = f.domain;
  const binW = (d1 - d0) / HIST_BINS;
  const counts = binCounts(o.dist, { min: d0, max: d1, bins: HIST_BINS, count: o.count });
  const k = Math.max(1, o.count);
  const w = (f.band.x1 - f.band.x0) / HIST_BINS;
  const items: BlockItem[] = counts.map((c, i) => {
    const hh = Math.max(f.h(c / (k * binW)), 0.001);
    return { key: `h${i}`, pos: [f.x(d0 + (i + 0.5) * binW), f.axisY + hh / 2, 0], size: [w * 0.92, hh, 0.02], color: 'orange', opacity: c > 0 && o.count > 0 ? (o.histOpacity ?? 0.85) : 0, tags: ['roznice'] };
  });
  const cx = (v: number): number => Math.min(f.band.x1, Math.max(f.band.x0, f.x(v)));
  const markTop = f.top + 0.35;
  const ivY = f.top + 0.75;
  const a = Math.abs(o.observed);
  const series: LineSeries[] = [
    { key: 'zero', points: [[cx(0), f.axisY, 0.03], [cx(0), markTop, 0.03]], color: 'ink', width: 2, dashed: true, tags: ['zero'] },
    { key: 'obs', points: [[cx(o.observed), f.axisY, 0.04], [cx(o.observed), markTop, 0.04]], color: 'accent', width: 3, opacity: o.showObs, tags: ['wynik'] },
    { key: 'mirror', points: [[cx(-o.observed), f.axisY, 0.04], [cx(-o.observed), markTop, 0.04]], color: 'accent', width: 2, dashed: true, opacity: o.tails * 0.8, tags: ['ogon'] },
    { key: 'tailL', points: [[cx(d0), f.axisY + 0.06, 0.05], [cx(-a), f.axisY + 0.06, 0.05]], color: 'accent', width: 6, opacity: o.tails, tags: ['ogon'] },
    { key: 'tailR', points: [[cx(a), f.axisY + 0.06, 0.05], [cx(d1), f.axisY + 0.06, 0.05]], color: 'accent', width: 6, opacity: o.tails, tags: ['ogon'] },
    { key: 'iv', points: [[cx(o.lower), ivY, 0.05], [cx(o.upper), ivY, 0.05]], color: 'orange', width: 5, opacity: o.showIv, tags: ['przedzial'] },
    { key: 'ivL', points: [[cx(o.lower), ivY - 0.2, 0.05], [cx(o.lower), ivY + 0.2, 0.05]], color: 'orange', width: 3, opacity: o.showIv, tags: ['przedzial'] },
    { key: 'ivH', points: [[cx(o.upper), ivY - 0.2, 0.05], [cx(o.upper), ivY + 0.2, 0.05]], color: 'orange', width: 3, opacity: o.showIv, tags: ['przedzial'] },
    { key: 'truth', points: [[cx(o.truth ?? 0), f.axisY, 0.035], [cx(o.truth ?? 0), ivY, 0.035]], color: 'blue', width: 3, opacity: o.truth === null || o.truth === undefined ? 0 : 1, tags: ['prawda'] },
  ];
  const labels: LabelItem[] = [
    { key: 'title', pos: [f.band.x0, f.band.y1, 0], text: o.title, style: 'title', anchor: 'left', keepLit: true },
    { key: 'obs', pos: [f.band.x1, f.band.y1, 0], text: o.obsText, style: 'value', color: 'accent', anchor: 'right', opacity: o.showObs, tags: ['wynik'] },
    { key: 'ivL', pos: [cx(o.lower) - 0.1, ivY, 0], text: fmtFixed(o.lower, 2), style: 'value', color: 'orange', anchor: 'right', opacity: o.showIv, tags: ['przedzial'] },
    { key: 'ivH', pos: [cx(o.upper) + 0.1, ivY, 0], text: fmtFixed(o.upper, 2), style: 'value', color: 'orange', anchor: 'left', opacity: o.showIv, tags: ['przedzial'] },
  ];
  return [
    { kind: 'blocks', id: 'roznice-hist', shape: 'box', items },
    valueAxis('roznice-os', f.domain, f.band.x0, f.band.x1, f.axisY, o.axisTitle, (v) => fmtNum(v)),
    { kind: 'lines', id: 'roznice-kreski', series },
    { kind: 'labels', id: 'roznice-podpisy', items: labels },
  ];
}

// ───────────────────────────── pasy TOP i MIDDLE: dane i dwie próby bootstrapowe ─────────────────────────────

export function domainOf(...groups: Array<ArrayLike<number>>): [number, number] {
  let lo = 12;
  let hi = 32;
  for (const g of groups) for (let i = 0; i < g.length; i++) {
    lo = Math.min(lo, Math.floor(g[i] / 2) * 2);
    hi = Math.max(hi, Math.ceil(g[i] / 2) * 2);
  }
  return [lo, hi];
}

export interface CardSceneOpts {
  /** Krycie znaczników median w danych. */
  marks: number;
  /** Postęp „wylatywania” kopii 0…1 (0 = ukryte w rzędach danych). */
  fly: number;
  /** Krycie median prób bootstrapowych. */
  boot: number;
  /** Ile losowań na histogramie (0 = ukryty). */
  count: number;
  measure: 'median' | 'mean';
  showObs: number;
  showIv: number;
  tails: number;
  /** Wartość p z bootstrapu z przesunięciem (do podpisu wyniku), gdy już policzona. */
  p: string | null;
  histOpacity: number;
}

const MID_GAP = 0.06;

export function cardScene(d: Data, r: TestResult, o: CardSceneOpts): ActorSpec[] {
  const band = BANDS.top;
  const rows = dotRows({
    id: 'dane',
    groups: [
      { values: d.before, color: 'blue', name: `przed (build ${BUILDS[0]})` },
      { values: d.after, color: 'orange', name: `po (build ${BUILDS[1]})` },
    ],
    domain: domainOf(d.before, d.after),
    band,
    axisTitle: 'czas klatki sesji (ms)',
  });
  const blocks = rows.actors[0] as Extract<ActorSpec, { kind: 'blocks' }>;
  const posOf = new Map(blocks.items.map((it) => [it.key, it.pos]));
  const med = [r2(stepOf(r, 'medianBefore')), r2(stepOf(r, 'medianAfter'))];
  const markSeries: LineSeries[] = med.map((m, g) => ({
    key: `med${g}`,
    points: [[rows.x(m), rows.rowBase[g] - 0.1, 0.05], [rows.x(m), rows.rowTop[g] + 0.25, 0.05]],
    color: 'ink',
    width: 3,
    opacity: o.marks,
    tags: [`mediana${g}`],
  }));
  const topLabel: LabelItem = { key: 'med', pos: [band.x1, band.y1 + 0.2, 0], text: `mediany ${fmtFixed(med[0], 2)} → ${fmtFixed(med[1], 2)} ms`, style: 'value', anchor: 'right', opacity: o.marks, tags: ['mediana0', 'mediana1'] };

  // MIDDLE: dwie próby bootstrapowe (pierwsze losowanie), kopie ułożone w kolumny jak w rzędach danych
  const mid = BANDS.middle;
  const bases = [mid.y0 + 1.45, mid.y0 - 0.1];
  const avail = 0.95;
  const size = 0.17;
  const pitch = size * 1.06;
  const copies: BlockItem[] = [];
  const midMarks: LineSeries[] = [];
  const bootMed: number[] = [];
  [d.firstBefore, d.firstAfter].forEach((idx, g) => {
    const src = g === 0 ? d.before : d.after;
    const cols = idx.map((k) => Math.round((rows.x(src[k]) - band.x0) / pitch));
    const tall = Math.max(1, ...Array.from(new Set(cols), (c) => cols.filter((x) => x === c).length));
    const rise = Math.min(pitch, avail / tall);
    const rank = new Map<number, number>();
    idx.forEach((k, i) => {
      const rr = rank.get(cols[i]) ?? 0;
      rank.set(cols[i], rr + 1);
      const target: Vec3 = [rows.x(src[k]), bases[g] + size / 2 + rr * rise, 0];
      const from = posOf.get(`dane${g}-${k}`) ?? target;
      const local = Math.min(1, Math.max(0, (o.fly - (i / idx.length) * 0.5) / 0.5));
      copies.push({ key: `kopia${g}-${i}`, pos: lerp3(from, target, ease(local)), size: size, color: g === 0 ? 'blue' : 'orange', opacity: local > 0 ? 1 : 0, tags: [`proba${g}`] });
    });
    const m = r2(measureOf('median', idx.map((k) => src[k])));
    bootMed.push(m);
    midMarks.push({ key: `bm${g}`, points: [[rows.x(m), bases[g] - MID_GAP, 0.05], [rows.x(m), bases[g] + avail + 0.05, 0.05]], color: 'ink', width: 3, opacity: o.boot, tags: [`proba${g}`] });
  });
  const midLabel: LabelItem = { key: 'boot', pos: [mid.x1, mid.y1 - 0.3, 0], text: `mediany prób: ${fmtFixed(bootMed[0], 2)} → ${fmtFixed(bootMed[1], 2)} ms`, style: 'value', anchor: 'right', opacity: o.boot, tags: ['proba0', 'proba1'] };

  // BOTTOM: histogram różnic
  const mean = o.measure === 'mean';
  const dist = mean ? d.bootMean : d.bootMedian;
  const observed = mean ? r2(stepOf(r, 'meanAfter')) - r2(stepOf(r, 'meanBefore')) : med[1] - med[0];
  const lower = stepOf(r, mean ? 'meanLower' : 'lower');
  const upper = stepOf(r, mean ? 'meanUpper' : 'upper');
  const bottom = diffActors(cardFrame(r), {
    dist,
    count: o.count,
    observed,
    obsText: `z danych ${ms2(observed)}${o.p ? ` · p ≈ ${o.p}` : ''}`,
    lower,
    upper,
    showObs: o.showObs,
    showIv: o.showIv,
    tails: o.tails,
    axisTitle: mean ? AXIS_MEAN : AXIS_MEDIAN,
    title: o.count > 0 ? `rozkład bootstrapowy: ${fmtCount(o.count, 'losowanie', 'losowania', 'losowań')}` : 'rozkład bootstrapowy',
    histOpacity: o.histOpacity,
  });

  return [
    ...rows.actors,
    { kind: 'lines', id: 'dane-mediany', series: [...markSeries, ...midMarks] },
    { kind: 'labels', id: 'dane-podpisy', items: [topLabel, midLabel] },
    { kind: 'blocks', id: 'kopie', shape: 'box', items: copies },
    ...bottom,
  ];
}

// ───────────────────────────── sceny pokazów (pułapki, piaskownica) ─────────────────────────────

export interface DemoSceneOpts extends Omit<DiffOpts, 'count'> {
  camera: CameraSpec;
  band: Band;
  caption: string;
}

/** Dziedzina osi różnic dla pokazu: obejmuje środek losowań, zero, wynik i prawdę; okrągłe końce. */
export function demoDomain(dist: ArrayLike<number>, ...must: number[]): [number, number] {
  const s = Float64Array.from(dist).sort();
  const q = (p: number): number => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
  let lo = Math.min(q(0.002), ...must);
  let hi = Math.max(q(0.998), ...must);
  const pad = Math.max(0.5, (hi - lo) * 0.12);
  lo = Math.floor(lo - pad);
  hi = Math.ceil(hi + pad);
  if (hi - lo < 4) hi = lo + 4;
  return [lo, hi];
}

export function demoScene(o: DemoSceneOpts) {
  const domain = demoDomain(o.dist, 0, o.observed, ...(o.truth === null || o.truth === undefined ? [] : [o.truth]));
  const binW = (domain[1] - domain[0]) / HIST_BINS;
  const counts = binCounts(o.dist, { min: domain[0], max: domain[1], bins: HIST_BINS });
  const peak = Math.max(1, ...counts) / (o.dist.length * binW) / 1.1;
  const f = frameOf(o.band, domain, peak);
  return { camera: o.camera, actors: diffActors(f, { ...o, count: o.dist.length }), caption: o.caption };
}
