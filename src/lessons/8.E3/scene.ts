/**
 * Lekcja 8.E3 — kluczowy obraz karty (płaska scena, kolory jak w tabeli E: dane pomarańczowe, krzywa `ink`,
 * odstęp D `accent`, krzywa wagi `neutral`):
 *   TOP    — schodki 40 ładowań i krzywa specyfikacji na osi czasu; odczyt KS (odcinek D) i ogon powyżej 9 s,
 *   MIDDLE — od kroku „waga”: krzywa wagi 1 / (F × (1 − F)); od kroku „miara”: pole „ważony kwadrat odstępu”
 *            z liczbami dla dolnych 10% / środka / górnych 10% osi dystrybuanty; od świata bez efektu: rozkład D (KS).
 * Pas BOTTOM (świat bez efektu dla A² i histogram symulacji) rysuje szablon.
 * Te same funkcje rysują piaskownicę i pułapki (inne pasy, ta sama oś czasu).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import { BANDS, flatCamera, valueAxis, type Band, type CardCtx } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import {
  ALPHA, CUTS, D_BINS, D_DOMAIN, MEDIAN_SPEC, N, P99, SPEC_CURVE, adPieces, adTest, cdfOf, dBinProbs, ksCritical, ksTest, ksWhere,
  levels, pdfOf, quantileOf, tailCount, weightAt, type Curve, type Data,
} from './model';

export const sec = (x: number, d = 1): string => `${fmtFixed(x, d)} s`;
export const T_DOMAIN: [number, number] = [0, 15];
const WEIGHT_CAP = 24;
/** Nazwy części osi dystrybuanty (do podpisów, odczytów i tekstów). */
export const ZONE_LOW = `dolne ${fmtPct(CUTS[0])}`;
export const ZONE_HIGH = `górne ${fmtPct(1 - CUTS[1])}`;
const COLUMNS = 150;

export interface Sample {
  /** Czasy ładowania rosnąco. */
  xs: readonly number[];
  curve: Curve;
}

/** Oś czasu: co najmniej 0–15 s, szersza, gdy dane (po wydłużeniu) wychodzą dalej. */
export function domainFor(xs: readonly number[]): [number, number] {
  const hi = xs.length > 0 ? xs[xs.length - 1] : 0;
  return [0, Math.min(40, Math.max(T_DOMAIN[1], Math.ceil(hi / 5) * 5))];
}

/** Kamera piaskownicy / pułapek / zadań: bez nakładki, cały kadr do dyspozycji. */
export const camFor = (W: number, H: number, viewWidth: number): CameraSpec => flatCamera(viewWidth, Math.max(10, (viewWidth * H) / W), [0, 0, 0]);

interface Frame {
  band: Band;
  domain: [number, number];
  x: (v: number) => number;
  axisY: number;
}
const frameOf = (band: Band, domain: [number, number]): Frame => ({ band, domain, x: linearScale(domain, [band.x0, band.x1]), axisY: band.y0 + 0.9 });
const tick = (v: number): string => fmtNum(v, 1);

// ───────────────────────────── TOP: schodki i krzywa ─────────────────────────────

export interface StairsOptions {
  band: Band;
  domain?: [number, number];
  id?: string;
  /** Odcinek największego odstępu KS i jego podpis. */
  ks?: boolean;
  /** Pionowa kreska p99 specyfikacji i liczba ładowań ponad p99. */
  tail?: boolean;
  /** Pionowe kreski median: specyfikacji i danych (pułapka 2). */
  medians?: boolean;
  /** Podpis „KS: …” w prawym górnym rogu pasa (tylko gdy `ks`). */
  readout?: string;
}

/** Największy odstęp schodków od krzywej: gdzie, ile i od którego do którego poziomu. */
export function ksSegment(xs: readonly number[], cdf: (x: number) => number): { x: number; from: number; to: number; d: number } {
  const n = xs.length;
  let best = { x: xs[0] ?? 0, from: 0, to: 0, d: -1 };
  for (let i = 0; i < n; i++) {
    const F = cdf(xs[i]);
    if ((i + 1) / n - F > best.d + 1e-12) best = { x: xs[i], from: F, to: (i + 1) / n, d: (i + 1) / n - F };
    if (F - i / n > best.d + 1e-12) best = { x: xs[i], from: F, to: i / n, d: F - i / n };
  }
  return best;
}

export function stairsActors(s: Sample, o: StairsOptions): ActorSpec[] {
  const id = o.id ?? 'st';
  const domain = o.domain ?? domainFor(s.xs);
  const f = frameOf(o.band, domain);
  const top = o.band.y1 - 1.0;
  const y = (F: number): number => f.axisY + F * (top - f.axisY);
  const n = s.xs.length;
  const cdf = cdfOf(s.curve);
  const clipX = (v: number): number => f.x(Math.min(v, domain[1]));
  const curve: Vec3[] = Array.from({ length: 121 }, (_, i) => {
    const t = domain[0] + ((domain[1] - domain[0]) * i) / 120;
    return [f.x(t), y(cdf(t)), 0.02];
  });
  const stairs: Vec3[] = [[f.x(domain[0]), y(0), 0.04]];
  s.xs.forEach((v, i) => {
    stairs.push([clipX(v), y(i / n), 0.04], [clipX(v), y((i + 1) / n), 0.04]);
  });
  stairs.push([f.x(domain[1]), y(1), 0.04]);
  const series: LineSeries[] = [
    { key: 'curve', points: curve, color: 'ink', width: 3 },
    { key: 'stairs', points: stairs, color: 'orange', width: 3 },
  ];
  const labels: LabelItem[] = [
    { key: 'p100', pos: [o.band.x0 + 0.1, y(1) + 0.28, 0], text: '100%', style: 'muted', anchor: 'left' },
    { key: 'p0', pos: [o.band.x0 + 0.1, y(0) + 0.28, 0], text: '0%', style: 'muted', anchor: 'left' },
  ];
  const ksOn = o.ks === true && n > 0;
  const seg = n > 0 ? ksSegment(s.xs, cdf) : { x: 0, from: 0, to: 0, d: 0 };
  series.push({ key: 'ks', points: [[clipX(seg.x), y(seg.from), 0.08], [clipX(seg.x), y(seg.to), 0.08]], color: 'accent', width: 6, opacity: ksOn ? 1 : 0, tags: ['ks'] });
  labels.push({ key: 'ks', pos: [clipX(seg.x) + 0.2, y((seg.from + seg.to) / 2), 0], text: `D = ${fmtFixed(seg.d, 3)}`, style: 'value', color: 'accent', anchor: 'left', opacity: ksOn ? 1 : 0, tags: ['ks'] });
  if (o.readout !== undefined) labels.push({ key: 'readout', pos: [o.band.x1, o.band.y1 - 0.3, 0], text: o.readout, style: 'value', color: 'neutral', anchor: 'right', opacity: ksOn ? 1 : 0, tags: ['ks'], keepLit: true });
  const tailOn = o.tail === true;
  series.push({ key: 'p99', points: [[f.x(P99), f.axisY, 0.01], [f.x(P99), top, 0.01]], color: 'muted', width: 2, dashed: true, opacity: tailOn ? 1 : 0, tags: ['ogon'] });
  labels.push(
    { key: 'p99', pos: [f.x(P99) + 0.15, f.axisY + 0.35, 0], text: `p99 = ${fmtFixed(P99, 2)} s`, style: 'normal', color: 'muted', anchor: 'left', opacity: tailOn ? 1 : 0, tags: ['ogon'] },
    { key: 'tail', pos: [f.x(P99) + 0.15, f.axisY + 0.95, 0], text: `ponad p99: ${fmtInt(tailCount(s.xs, P99))} z ${fmtInt(n)}`, style: 'normal', color: 'orange', anchor: 'left', opacity: tailOn ? 1 : 0, tags: ['ogon'] },
  );
  const medOn = o.medians === true && n > 0;
  const med = n > 0 ? (s.xs[Math.floor((n - 1) / 2)] + s.xs[Math.floor(n / 2)]) / 2 : 0;
  series.push(
    { key: 'med-spec', points: [[f.x(MEDIAN_SPEC), f.axisY, 0.01], [f.x(MEDIAN_SPEC), top, 0.01]], color: 'muted', width: 2, dashed: true, opacity: medOn ? 1 : 0, tags: ['mediana'] },
    { key: 'med-data', points: [[f.x(med), f.axisY, 0.01], [f.x(med), top, 0.01]], color: 'orange', width: 2, dashed: true, opacity: medOn ? 1 : 0, tags: ['mediana'] },
  );
  labels.push(
    { key: 'med-spec', pos: [f.x(MEDIAN_SPEC) - 0.15, f.axisY + 1.55, 0], text: `mediana spec. ${fmtFixed(MEDIAN_SPEC, 1)} s`, style: 'normal', color: 'muted', anchor: 'right', opacity: medOn ? 1 : 0, tags: ['mediana'] },
    { key: 'med-data', pos: [f.x(med) + 0.15, f.axisY + 2.15, 0], text: `mediana danych ${fmtFixed(med, 2)} s`, style: 'normal', color: 'orange', anchor: 'left', opacity: medOn ? 1 : 0, tags: ['mediana'] },
  );
  return [
    valueAxis(`${id}-axis`, domain, o.band.x0, o.band.x1, f.axisY, 'czas ładowania [s]', tick, 6),
    { kind: 'lines', id: `${id}-lines`, series },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}

// ───────────────────────────── MIDDLE: waga i ważony kwadrat odstępu ─────────────────────────────

export interface WeightOptions {
  band: Band;
  domain?: [number, number];
  id?: string;
  /** Krycie krzywej wagi (0 = ukryta) i jej odsłonięcie od lewej (0…1). */
  weight: number;
  reveal?: number;
  /** Wzrost pola ważonych kwadratów (0 = brak, 1 = pełne). */
  area: number;
  /** Pionowe kreski 10% / 90% i liczby części A² (od kroku „miara”). */
  zones: boolean;
  /** Mocniejsze podświetlenie górnych 10%. */
  hot: boolean;
  /** Ukryj całość (np. po przejściu do rozkładu D). */
  hidden?: boolean;
  /** Podnieś liczbę dolnych 10%, gdy ta część osi jest wąska (szeroka oś czasu w piaskownicy i pułapkach). */
  stagger?: boolean;
}

/** Wkład kolejnych miejsc osi czasu do A² (wysokość = n × kwadrat odstępu × waga × gęstość krzywej; pole = A²). */
export function contributions(s: Sample, domain: [number, number], columns = COLUMNS): number[] {
  const n = s.xs.length;
  const cdf = cdfOf(s.curve);
  const pdf = pdfOf(s.curve);
  const out: number[] = [];
  let k = 0;
  for (let c = 0; c < columns; c++) {
    const t = domain[0] + ((domain[1] - domain[0]) * (c + 0.5)) / columns;
    while (k < n && s.xs[k] <= t) k++;
    const F = cdf(t);
    out.push(F < 1e-9 || F > 1 - 1e-12 || n === 0 ? 0 : n * (k / n - F) ** 2 * weightAt(F) * pdf(t));
  }
  return out;
}

export function weightActors(s: Sample, o: WeightOptions): ActorSpec[] {
  const id = o.id ?? 'wg';
  const domain = o.domain ?? domainFor(s.xs);
  const f = frameOf(o.band, domain);
  const hiddenMul = o.hidden ? 0 : 1;
  const H = o.band.y1 - 0.9 - f.axisY;
  const cdf = cdfOf(s.curve);
  const cut = CUTS.map((p) => quantileOf(s.curve, p));
  const reveal = o.reveal ?? 1;
  const xCut = f.x(domain[0]) + reveal * (o.band.x1 - o.band.x0);
  const wOp = o.weight * hiddenMul;
  const yw = (t: number): number => f.axisY + (Math.min(weightAt(cdf(t)), WEIGHT_CAP) / WEIGHT_CAP) * H;
  const wCurve: Vec3[] = Array.from({ length: 121 }, (_, i) => {
    const t = domain[0] + ((domain[1] - domain[0]) * i) / 120;
    return [Math.min(f.x(t), xCut), yw(Math.max(t, 1e-6)), 0.02];
  });
  const series: LineSeries[] = [{ key: 'w', points: wCurve, color: 'neutral', width: 4, opacity: wOp, tags: ['waga'] }];
  const labels: LabelItem[] = [];
  const marks: Array<[string, number]> = [['w50', 0.5], ['w90', 0.9], ['w99', 0.99]];
  for (const [key, p] of marks) {
    const t = quantileOf(s.curve, p);
    const shown = wOp * (f.x(t) <= xCut ? 1 : 0);
    series.push({ key, points: [[f.x(t), f.axisY, 0.03], [f.x(t), yw(t), 0.03]], color: 'ink', width: 2, opacity: shown, tags: ['waga'] });
    labels.push({ key, pos: [f.x(t) + 0.12, Math.min(yw(t), o.band.y1 - 1.25) + 0.12, 0], text: fmtNum(weightAt(p), 1), style: 'value', anchor: 'left', opacity: shown, tags: ['waga'] });
  }
  labels.push({ key: 'wnote', pos: [o.band.x1, o.band.y1 - 0.15, 0], text: `waga przy ${marks.map(([, p]) => fmtPct(p)).join(', ')} (skala do ${fmtInt(WEIGHT_CAP)})`, style: 'muted', anchor: 'right', opacity: wOp, tags: ['waga'] });
  // pole ważonych kwadratów
  const heights = contributions(s, domain);
  const peak = Math.max(...heights, 1e-9) * 1.05;
  const w = (o.band.x1 - o.band.x0) / COLUMNS;
  const u = levels(s.xs, cdf);
  const pieces = s.xs.length > 0 ? adPieces(u) : [0, 0, 0];
  const items: BlockItem[] = heights.map((h, c) => {
    const t = domain[0] + ((domain[1] - domain[0]) * (c + 0.5)) / COLUMNS;
    const hh = Math.max(0.001, (h / peak) * H * o.area);
    const top = o.hot && t > cut[1];
    return { key: `a${c}`, pos: [f.x(t), f.axisY + hh / 2, 0], size: [w * 1.02, hh, 0.02], color: 'orange', opacity: (o.area > 0 ? (top ? 0.85 : o.zones && o.hot ? 0.4 : 0.55) : 0) * hiddenMul, tags: ['pole'] };
  });
  const lineOp = (o.zones ? 1 : 0) * hiddenMul * (o.area > 0 ? 1 : 0);
  cut.forEach((t, k) => series.push({ key: `cut${k}`, points: [[f.x(t), f.axisY, 0.03], [f.x(t), o.band.y1 - 0.9, 0.03]], color: 'muted', width: 2, dashed: true, opacity: lineOp, tags: ['pole'] }));
  const edges = [domain[0], ...cut, domain[1]];
  const narrow = ((edges[1] - edges[0]) / (domain[1] - domain[0])) * (o.band.x1 - o.band.x0) < 2.4;
  pieces.forEach((v, k) => labels.push({ key: `part${k}`, pos: [f.x((edges[k] + edges[k + 1]) / 2), o.band.y1 - 0.45 + (o.stagger && narrow && k === 0 ? 0.7 : 0), 0], text: fmtFixed(v, 2), style: 'value', color: k === 2 && o.hot ? 'accent' : 'orange', anchor: 'center', opacity: lineOp, tags: ['pole'] }));
  return [
    { ...valueAxis(`${id}-axis`, domain, o.band.x0, o.band.x1, f.axisY, '', tick, 6), opacity: (o.weight > 0 || o.area > 0 ? 1 : 0) * hiddenMul },
    { kind: 'blocks', id: `${id}-area`, shape: 'box', items },
    { kind: 'lines', id: `${id}-lines`, series },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}

// ───────────────────────────── MIDDLE: rozkład D w świecie zgodnym ze specyfikacją ─────────────────────────────

export function ksNullActors(n: number, d: number, p: number, band: Band, id = 'kn'): ActorSpec[] {
  const x = linearScale(D_DOMAIN, [band.x0, band.x1]);
  const axisY = band.y0 + 0.9;
  const H = band.y1 - 0.9 - axisY;
  const probs = dBinProbs(n);
  const peak = Math.max(...probs, 1e-9);
  const bw = (D_DOMAIN[1] - D_DOMAIN[0]) / D_BINS;
  const bars: BlockItem[] = probs.map((q, i) => {
    const mid = D_DOMAIN[0] + (i + 0.5) * bw;
    const hh = Math.max(0.001, (q / peak) * H);
    return { key: `d${i}`, pos: [x(mid), axisY + hh / 2, 0], size: [(band.x1 - band.x0) / D_BINS * 0.92, hh, 0.02], color: mid >= d ? 'accent' : 'blueSoft', opacity: mid >= d ? 0.55 : 1, tags: ['ks'] };
  });
  const crit = ksCritical(n);
  const dx = Math.min(x(d), band.x1);
  const series: LineSeries[] = [
    { key: 'obs', points: [[dx, axisY, 0.05], [dx, band.y1 - 0.9, 0.05]], color: 'accent', width: 3, tags: ['ks'] },
    { key: 'crit', points: [[x(crit), axisY, 0.04], [x(crit), band.y1 - 0.9, 0.04]], color: 'ink', width: 2, dashed: true },
  ];
  const labels: LabelItem[] = [
    { key: 'title', pos: [band.x0, band.y1 - 0.2, 0], text: 'rozkład D z testu KS', style: 'title', anchor: 'left', keepLit: true },
    { key: 'obs', pos: [band.x1, band.y1 - 1.05, 0], text: `D = ${fmtFixed(d, 3)}, p = ${fmtFixed(p, 2)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['ks'] },
    { key: 'crit', pos: [band.x1, band.y1 - 1.9, 0], text: `granica ${fmtPct(ALPHA)}: D = ${fmtFixed(crit, 2)}`, style: 'normal', anchor: 'right' },
  ];
  return [
    valueAxis(`${id}-axis`, D_DOMAIN, band.x0, band.x1, axisY, '', (v) => fmtNum(v, 2), 4),
    { kind: 'blocks', id: `${id}-bars`, shape: 'box', items: bars },
    { kind: 'lines', id: `${id}-lines`, series },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}

// ───────────────────────────── scena kroków karty ─────────────────────────────

/** Liczby do tekstów kroków: wynik AD, KS i części A² (liczone raz na zestaw danych). */
export interface Numbers {
  a2: number;
  p: number;
  pieces: number[];
  d: number;
  pKs: number;
  where: number;
  tail: number;
  n: number;
}
const numbersMemo = new WeakMap<Data, Numbers>();
export function numbers(d: Data): Numbers {
  let m = numbersMemo.get(d);
  if (!m) {
    const r = adTest(d);
    const ks = ksTest(d);
    m = { a2: r.statistic, p: r.pValue, pieces: (r.details as { pieces: number[] }).pieces, d: ks.statistic, pKs: ks.pValue, where: ksWhere(ks), tail: tailCount(d.loads, P99), n: d.loads.length };
    numbersMemo.set(d, m);
  }
  return m;
}

export interface KeyImageOptions {
  /** Odsłonięcie krzywej wagi od lewej (0…1). */
  reveal?: number;
  /** Krycie krzywej wagi (domyślnie: widoczna w kroku „waga”). */
  weight?: number;
  /** Wzrost pola ważonych kwadratów (0…1). */
  grow?: number;
  /** Pionowe kreski i liczby części A² (0 albo 1). */
  zones?: number;
}

/** Kluczowy obraz karty dla stanu kroku; opcje sterują animacjami kroków „waga” i „miara”. */
export function keyImage(c: CardCtx<Data>, o: KeyImageOptions = {}): ActorSpec[] {
  const s: Sample = { xs: c.data.loads, curve: SPEC_CURVE };
  const m = numbers(c.data);
  const vsKs = c.reached('dane');
  const inArea = c.reached('miara');
  const zones = inArea && (o.zones ?? 1) >= 1;
  return [
    ...stairsActors(s, { band: BANDS.top, domain: T_DOMAIN, ks: vsKs, tail: vsKs, readout: vsKs ? `KS: D = ${fmtFixed(m.d, 3)}, p = ${fmtFixed(m.pKs, 2)}` : undefined }),
    ...weightActors(s, { band: BANDS.middle, domain: T_DOMAIN, weight: o.weight ?? (c.reached('waga') && !inArea ? 1 : 0), reveal: o.reveal ?? 1, area: inArea ? o.grow ?? 1 : 0, zones, hot: zones, hidden: c.reached('swiat') }),
    ...(c.reached('swiat') ? ksNullActors(N, m.d, m.pKs, BANDS.middle) : []),
  ];
}
