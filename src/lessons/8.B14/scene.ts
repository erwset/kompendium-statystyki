/**
 * Lekcja 8.B14 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — dwa rzędy klocków-sesji (niebieski przed, pomarańczowy po), kreski środków grup, klamry „± odchylenie”,
 *            a od kroku Levene’a odcinki od środka grupy do każdej sesji (odległość),
 *   MIDDLE — odległości od środka grupy: każda sesja jako patyczek na osi „odległość od środka grupy (ms)”,
 *            średnie odległości zaznaczone kolorem accent.
 * Pas BOTTOM (rozkład F, histogram tasowań) rysuje szablon. Słupki odsetków alarmów (piaskownica, pułapki) — rateBars.
 */
import { lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { BANDS, dotRows, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { groupStats, meanOf, type Rates } from './model';

export const DOMAIN: [number, number] = [9, 16];
export const DIST_DOMAIN: [number, number] = [0, 3.5];
const LABELS_H = 1.1;

/** Dziedzina osi czasów: okrągłe granice co 2 ms, co najmniej 9–16 ms. */
export function domainOf(...groups: Array<ArrayLike<number>>): [number, number] {
  let lo = DOMAIN[0];
  let hi = DOMAIN[1];
  for (const g of groups) for (let i = 0; i < g.length; i++) {
    lo = Math.min(lo, Math.floor(g[i] / 2) * 2);
    hi = Math.max(hi, Math.ceil(g[i] / 2) * 2);
  }
  return [lo, hi];
}

export interface DataBandOptions {
  before: ArrayLike<number>;
  after: ArrayLike<number>;
  /** Kreski środków grup i podpis średnich. */
  marks: boolean;
  /** Klamry „± odchylenie” i podpis odchyleń. */
  spread: boolean;
  /** Postęp rysowania odcinków środek → sesja (0 = brak). */
  segments: number;
  /** Środki grup (domyślnie średnie) i ich nazwa w podpisie, gdy odcinki są widoczne. */
  centers?: [number, number];
  centerName?: string;
  domain?: [number, number];
  band?: Band;
  id?: string;
}

/** Rzędy sesji, kreski środków, klamry odchyleń i odcinki odległości (górny pas albo piaskownica). */
export function dataBand(o: DataBandOptions): ActorSpec[] {
  const id = o.id ?? 'dane';
  const full = o.band ?? BANDS.top;
  /** Dwa podpisy (średnie, odchylenia) zajmują górę pasa, więc rzędy sesji kończą się niżej. */
  const band: Band = { ...full, y1: full.y1 - LABELS_H };
  const domain = o.domain ?? DOMAIN;
  const rows = dotRows({
    id,
    groups: [
      { values: o.before, color: 'blue', name: 'przed' },
      { values: o.after, color: 'orange', name: 'po' },
    ],
    domain,
    band,
    axisTitle: 'czas klatki sesji (ms)',
  });
  const groups = [o.before, o.after];
  const colors = ['blue', 'orange'] as const;
  const st = groups.map(groupStats);
  const centers = o.centers ?? [st[0].mean, st[1].mean];
  const series: LineSeries[] = [];
  const blockAt = new Map((rows.actors[0] as { items: BlockItem[] }).items.map((b) => [b.key, b.pos[1]]));
  groups.forEach((g, gi) => {
    const x = rows.x(centers[gi]);
    series.push({ key: `srodek${gi}`, points: [[x, rows.rowBase[gi] - 0.1, 0.05], [x, rows.rowTop[gi] + 0.25, 0.05]], color: 'ink', width: 3, opacity: o.marks ? 1 : 0, tags: ['srodek'] });
    const y = rows.rowTop[gi] + 0.45;
    const lo = rows.x(st[gi].mean - st[gi].sd);
    const hi = rows.x(st[gi].mean + st[gi].sd);
    const op = o.spread ? 1 : 0;
    series.push({ key: `klamra${gi}`, points: [[lo, y, 0.06], [hi, y, 0.06]], color: colors[gi], width: 4, opacity: op, tags: [`rozrzut${gi}`] });
    series.push({ key: `klamraL${gi}`, points: [[lo, y - 0.13, 0.06], [lo, y + 0.13, 0.06]], color: colors[gi], width: 3, opacity: op, tags: [`rozrzut${gi}`] });
    series.push({ key: `klamraP${gi}`, points: [[hi, y - 0.13, 0.06], [hi, y + 0.13, 0.06]], color: colors[gi], width: 3, opacity: op, tags: [`rozrzut${gi}`] });
    for (let i = 0; i < g.length; i++) {
      const by = blockAt.get(`${id}${gi}-${i}`)!;
      const xv = rows.x(g[i]);
      series.push({ key: `odc${gi}-${i}`, points: [[x, by, 0.04], [lerp(x, xv, o.segments), by, 0.04]], color: colors[gi], width: 2, opacity: o.segments > 0 ? 0.6 : 0, tags: [`odl${gi}`] });
    }
  });
  const meansText = o.centerName && o.segments > 0
    ? `środek grupy: ${o.centerName} ${fmtNum(centers[0], 1)} → ${fmtNum(centers[1], 1)} ms`
    : `średnie ${fmtNum(st[0].mean, 1)} → ${fmtNum(st[1].mean, 1)} ms`;
  const labels: LabelItem[] = [
    { key: 'srednie', pos: [full.x1, full.y1 + 0.2, 0], text: meansText, style: 'value', anchor: 'right', opacity: o.marks ? 1 : 0, tags: ['srodek'] },
    { key: 'odchylenia', pos: [full.x1, full.y1 - 0.65, 0], text: `odchylenia ${fmtFixed(st[0].sd, 2)} → ${fmtFixed(st[1].sd, 2)} ms`, style: 'value', anchor: 'right', opacity: o.spread ? 1 : 0, tags: ['rozrzut0', 'rozrzut1'] },
  ];
  return [...rows.actors, { kind: 'lines', id: `${id}-marks`, series }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

export interface DistanceBandOptions {
  before: ArrayLike<number>;
  after: ArrayLike<number>;
  /** Odległości (przed, po) i ich średnie. */
  devs: [number[], number[]];
  /** Postęp opadania patyczków z górnego pasa (0 = klocki w górnym pasie, 1 = na osi odległości). */
  drop: number;
  /** Krycie całego pasa (osie, podpisy, kreski średnich). */
  opacity: number;
  domain?: [number, number];
}

const STICK = { w: 0.11, h: 0.5 };
/** Oś odległości zaczyna się nieco od lewej krawędzi pasa, żeby podpis „0,0” mieścił się w kadrze. */
const AXIS_PAD = 0.6;

const topCache = new WeakMap<object, Map<string, BlockItem[]>>();
/** Klocki górnego pasa (położenia startowe patyczków) — liczone raz na parę grup i dziedzinę (klatka animacji < 8 ms). */
function topBlocksOf(before: ArrayLike<number>, after: ArrayLike<number>, domain: [number, number]): BlockItem[] {
  let byKey = topCache.get(before);
  if (!byKey) topCache.set(before, (byKey = new Map()));
  const key = `${domain[0]}/${domain[1]}/${after.length}/${after[0]}`;
  let blocks = byKey.get(key);
  if (!blocks) {
    const rows = dotRows({ id: 'dane', groups: [{ values: before, color: 'blue', name: '' }, { values: after, color: 'orange', name: '' }], domain, band: { ...BANDS.top, y1: BANDS.top.y1 - LABELS_H }, axisTitle: '' });
    byKey.set(key, (blocks = (rows.actors[0] as { items: BlockItem[] }).items));
  }
  return blocks;
}

/** Środkowy pas: patyczki-odległości na osi 0–3,5 ms; opadają z pozycji klocków górnego pasa. */
export function distanceBand(o: DistanceBandOptions): ActorSpec[] {
  const band = BANDS.middle;
  const topBlocks = topBlocksOf(o.before, o.after, o.domain ?? DOMAIN);
  const axisY = band.y0 + 0.9;
  const x = linearScale(DIST_DOMAIN, [band.x0 + AXIS_PAD, band.x1]);
  const bases = [axisY + 0.95, axisY + 0.15];
  const colors: Color[] = ['blue', 'orange'];
  const items: BlockItem[] = [];
  const marks: LineSeries[] = [];
  o.devs.forEach((dev, gi) => {
    const seen = new Map<number, number>();
    dev.forEach((d, i) => {
      const col = Math.round(d * 20);
      const rank = seen.get(col) ?? 0;
      seen.set(col, rank + 1);
      const fx = x(d) + (rank - 0.5 * (dev.filter((v) => Math.round(v * 20) === col).length - 1)) * 0.15;
      const fy = bases[gi] + STICK.h / 2;
      const from = topBlocks.find((b) => b.key === `dane${gi}-${i}`)!;
      const e = o.drop;
      const size = (from.size as number) ?? 0.26;
      items.push({
        key: `odl${gi}-${i}`,
        pos: [lerp(from.pos[0], fx, e), lerp(from.pos[1], fy, e), 0],
        size: [lerp(size, STICK.w, e), lerp(size, STICK.h, e), 0.1],
        color: colors[gi],
        opacity: o.drop > 0 ? 1 : 0,
        tags: [`odl${gi}`],
      });
    });
    const mx = x(meanOf(dev));
    marks.push({ key: `sred${gi}`, points: [[mx, bases[gi] - 0.08, 0.05], [mx, bases[gi] + STICK.h + 0.12, 0.05]], color: 'accent', width: 4, opacity: o.opacity, tags: ['odlsrednia'] });
  });
  const axis = { kind: 'axis' as const, id: 'odl-axis', from: [band.x0 + AXIS_PAD, axisY, 0] as [number, number, number], to: [band.x1, axisY, 0] as [number, number, number], ticks: axisTicks(DIST_DOMAIN, 7, (v) => fmtFixed(v, 1)), opacity: o.opacity };
  const title: LabelItem = { key: 'tytul', pos: [band.x0, band.y1 - 0.3, 0], text: 'odległość od środka grupy (ms)', style: 'title', anchor: 'left', opacity: o.opacity, tags: ['odlsrednia'] };
  return [
    { kind: 'blocks', id: 'odl-blocks', shape: 'box', items },
    axis,
    { kind: 'lines', id: 'odl-marks', series: marks },
    { kind: 'labels', id: 'odl-labels', items: [title] },
  ];
}

/** Klatka animacji kroku Levene’a: najpierw rosną odcinki środek → sesja, potem klocki opadają na oś odległości. */
export function distanceFrame(o: Omit<DataBandOptions, 'segments' | 'marks' | 'spread'> & { devs: [number[], number[]] }, t: number): ActorSpec[] {
  const grow = phase(t, 0.02, 0.4);
  const drop = phase(t, 0.45, 0.95);
  return [
    ...dataBand({ ...o, marks: true, spread: true, segments: Math.max(grow, 0.0001) }),
    ...distanceBand({ before: o.before, after: o.after, devs: o.devs, drop, opacity: phase(t, 0.85, 1) }),
  ];
}

export interface RateBar {
  key: string;
  label: string;
  rate: number;
  color: Color;
}

/** Słupki odsetków alarmów z linią progu (domyślnie 5%) w pasie `band`; skala 0–`scaleMax`. */
export function rateBars(id: string, bars: RateBar[], band: Band, scaleMax: number, shown = true, threshold = 0.05): ActorSpec[] {
  const base = band.y0 + 1.1;
  const hMax = band.y1 - base - 1.0;
  const h = (v: number): number => Math.max(0.001, (Math.min(v, scaleMax) / scaleMax) * hMax);
  const xs = bars.map((_, i) => band.x0 + ((i + 0.5) / bars.length) * (band.x1 - band.x0));
  const items: BlockItem[] = bars.map((b, i) => ({ key: b.key, pos: [xs[i], base + h(shown ? b.rate : 0) / 2, 0], size: [2.2, h(shown ? b.rate : 0), 0.1], color: b.color, opacity: shown ? 1 : 0 }));
  const labels: LabelItem[] = [];
  bars.forEach((b, i) => {
    labels.push({ key: `n-${b.key}`, pos: [xs[i], base - 0.55, 0], text: b.label, style: 'title', anchor: 'center', keepLit: true });
    labels.push({ key: `v-${b.key}`, pos: [xs[i], base + h(shown ? b.rate : 0) + 0.45, 0], text: fmtPct(b.rate, 1), style: 'value', anchor: 'center', opacity: shown ? 1 : 0 });
  });
  labels.push({ key: 'prog', pos: [band.x1, base + h(threshold) + 0.4, 0], text: `próg ${fmtPct(threshold)}`, style: 'muted', anchor: 'right' });
  labels.push({ key: 'skala', pos: [band.x0, band.y1, 0], text: `skala 0–${fmtPct(scaleMax)}`, style: 'muted', anchor: 'left' });
  return [
    { kind: 'blocks', id: `${id}-bars`, shape: 'box', items },
    { kind: 'lines', id: `${id}-thr`, series: [{ key: 'thr', points: [[band.x0, base + h(threshold), 0.1], [band.x1, base + h(threshold), 0.1]], color: 'ink', dashed: true, width: 2 }] },
    { kind: 'labels', id: `${id}-labels`, items: labels },
  ];
}

/** Trzy słupki alarmów (F szary — metoda odradzana przy ogonach, Levene jasny, Brown–Forsythe mocny) albo podpowiedź przed puszczeniem światów. */
export function alarmBars(id: string, rates: Rates | null, done: number, band: Band, hint: string): ActorSpec[] {
  if (!rates) return [{ kind: 'labels', id: `${id}-worlds`, items: [{ key: 'hint', pos: [0, (band.y0 + band.y1) / 2, 0], text: hint, style: 'muted', anchor: 'center' }] }];
  const scale = Math.max(0.1, Math.ceil(Math.max(rates.f, rates.lev, rates.bf) * 11) / 10);
  const bars: RateBar[] = [
    { key: 'f', label: 'test F', rate: rates.f, color: 'neutral' },
    { key: 'lev', label: 'Levene', rate: rates.lev, color: 'blueSoft' },
    { key: 'bf', label: 'Brown–Forsythe', rate: rates.bf, color: 'blue' },
  ];
  return [
    ...rateBars(`${id}-al`, bars, band, scale),
    { kind: 'labels', id: `${id}-worlds`, items: [{ key: 'w', pos: [band.x1, band.y1, 0], text: `${fmtInt(done)} światów`, style: 'muted', anchor: 'right' }] },
  ];
}
