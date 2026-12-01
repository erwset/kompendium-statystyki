/**
 * Lekcja 8.A3 — kluczowy obraz karty testu znaków (scena autora na szablonie karty testu):
 *   TOP    — sesje jako klocki na osi logarytmicznej; przerywana linia = wartość odniesienia; powyżej linii pomarańczowe,
 *            poniżej niebieskie; w kroku 1 klocki zjeżdżają do dwóch grup znaków „+” i „−” (wielkość odchylenia znika),
 *   MIDDLE — przedział z pozycji dla mediany (3. i 10. sesja w szeregu) na tej samej osi,
 *   BOTTOM — świat bez efektu rysuje szablon; tu dochodzą tylko liczby układów nad słupkami i podgląd jednego ogona.
 * Te same pomocniki (strip, legendOf, domainFor) obsługują piaskownicę i pokazy pułapek.
 */
import { ease, lerp3, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { BANDS, nullActors, nullFrame, stepOf, type Band, type CardCtx } from '../../engine/testCard';
import type { DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, AxisSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import type { TestResult } from '../../stats/htest';
import { LEVEL, REFERENCE_S, TIMES, arrangements, countSigns, medianCI, type Data, type Signs } from './model';

type C = CardCtx<Data>;

export const MINUS = '−';
/** Szansa plusa przy braku zmiany: mediana dzieli sesje na pół. */
export const HALF = 0.5;
export const sessionsOf = (r: TestResult): number => Math.round(stepOf(r, 'n'));

// ───────────────────────────── świat bez efektu (dla szablonu) ─────────────────────────────

export const NULL_DIST: DiscreteNull = {
  kind: 'discrete',
  name: (r) => `rozkład dwumianowy (${fmtInt(sessionsOf(r))}; ${fmtNum(HALF, 1)})`,
  short: (r) => `dwumianowy (${fmtInt(sessionsOf(r))}; ${fmtNum(HALF, 1)})`,
  axisTitle: 'liczba sesji powyżej normy (plusy)',
  statLabel: 'plusy',
  digits: 0,
  center: TIMES.length / 2,
  showFrom: 'p-wartosc',
  pmf: (r) => Array.from({ length: sessionsOf(r) + 1 }, (_, k) => ({ x: k, p: binomialPmf(k, sessionsOf(r), HALF) })),
};

/** Podgląd w kroku „Świat bez efektu”: tylko prawy ogon (lustrzany dołoży krok z wartością p). */
const ONE_SIDED: DiscreteNull = { ...NULL_DIST, tails: 'greater' };

// ───────────────────────────── oś logarytmiczna i pas sesji ─────────────────────────────

const DOMAINS: Array<[number, number]> = [[2, 12], [1, 30], [0.5, 60]];
const TICK_VALUES = [0.5, 1, 2, 3, 5, 10, 20, 50];

/** Najmniejsza z trzech dziedzin osi, która mieści dane i wartość odniesienia (ostatnia — reszta ucięta na brzegu). */
export function domainFor(values: ArrayLike<number>, ref: number): [number, number] {
  let lo = ref;
  let hi = ref;
  for (let i = 0; i < values.length; i++) {
    lo = Math.min(lo, values[i]);
    hi = Math.max(hi, values[i]);
  }
  return DOMAINS.find(([a, b]) => lo >= a && hi <= b) ?? DOMAINS[DOMAINS.length - 1];
}

/** Ile wartości leży poza dziedziną (rysowane na brzegu). */
export const offScale = (values: ArrayLike<number>, domain: [number, number]): number => Array.from(values).filter((v) => v < domain[0] || v > domain[1]).length;

const logX = (domain: [number, number], x0: number, x1: number) => (v: number): number => {
  const t = (Math.log(Math.min(domain[1], Math.max(domain[0], v))) - Math.log(domain[0])) / (Math.log(domain[1]) - Math.log(domain[0]));
  return x0 + t * (x1 - x0);
};

function logAxis(id: string, domain: [number, number], band: Band, y: number, title?: string, opacity?: number): AxisSpec {
  const span = Math.log(domain[1]) - Math.log(domain[0]);
  const ticks = TICK_VALUES.filter((v) => v >= domain[0] && v <= domain[1]).map((v) => ({ t: (Math.log(v) - Math.log(domain[0])) / span, label: fmtNum(v, v < 1 ? 1 : 0) }));
  return { kind: 'axis', id, from: [band.x0, y, 0], to: [band.x1, y, 0], ticks, ...(title ? { title } : {}), ...(opacity === undefined ? {} : { opacity }) };
}

const sideColor = (v: number, ref: number): Color => (v > ref ? 'orange' : v < ref ? 'blue' : 'neutral');
const sideTag = (v: number, ref: number): string => (v > ref ? 'plus' : v < ref ? 'minus' : 'remis');

/** Legenda pasa: ile sesji powyżej, poniżej i (jeśli są) równych normie. */
export function legendOf(c: Signs): Array<{ text: string; color: Color }> {
  const rows: Array<{ text: string; color: Color }> = [
    { text: `powyżej normy (pomarańczowe): ${fmtInt(c.plus)}`, color: 'orange' },
    { text: `poniżej normy (niebieskie): ${fmtInt(c.minus)}`, color: 'blue' },
  ];
  if (c.ties > 0) rows.push({ text: `równe normie (szare): ${fmtInt(c.ties)}`, color: 'neutral' });
  return rows;
}

export interface StripOptions {
  id: string;
  values: readonly number[];
  ref: number;
  refLabel: string;
  band: Band;
  domain: [number, number];
  axisTitle?: string;
  legend: Array<{ text: string; color: Color }>;
  /** Dodatkowe pionowe linie (szare, przerywane), np. średnia świata. */
  marks?: Array<{ key: string; value: number; color: Color }>;
  size?: number;
  /** Tylko lekcja: postęp zjazdu klocków z osi do grup znaków (0…1) i krycie znaków „+” / „−”. */
  collapse?: number;
  signs?: number;
}

const rowY = (band: Band, k: number): number => band.y1 - 0.5 - 0.75 * k;

/** Sesje jako klocki na osi logarytmicznej, linia wartości odniesienia, legenda; opcjonalnie zjazd do znaków. */
export function strip(o: StripOptions): ActorSpec[] {
  const { band } = o;
  const size = o.size ?? 0.5;
  const pitch = size * 1.1;
  const axisY = band.y0 + 0.9;
  const x = logX(o.domain, band.x0, band.x1);
  const cols = o.values.map((v) => Math.round((x(v) - band.x0) / pitch));
  const counts = new Map<number, number>();
  const rank = cols.map((c) => {
    const r = counts.get(c) ?? 0;
    counts.set(c, r + 1);
    return r;
  });
  const tallest = Math.max(1, ...counts.values());
  const rows = 1 + o.legend.length;
  const room = Math.max(0.5, band.y1 - axisY - 0.35 - 0.75 * rows - 0.2);
  const rise = Math.min(pitch, room / tallest);
  const bs = Math.min(size, rise / 1.04);
  const baseY = axisY + 0.35 + bs / 2;
  const e = ease(o.collapse ?? 0);
  const xr = x(o.ref);
  const seen = new Map<number, number>();
  const items: BlockItem[] = [];
  const signLabels: LabelItem[] = [];
  o.values.forEach((v, i) => {
    const s = Math.sign(v - o.ref);
    const j = seen.get(s) ?? 0;
    seen.set(s, j + 1);
    const onAxis: [number, number, number] = [x(v), baseY + rank[i] * rise, 0];
    const gridX = s === 0 ? xr + 0.7 * (j % 5) : xr + s * (0.5 + 0.7 * (j % 5));
    const inGrid: [number, number, number] = [gridX, baseY + 0.74 * Math.floor(j / 5), 0];
    const pos = lerp3(onAxis, inGrid, e);
    items.push({ key: `${o.id}${i}`, pos, size: bs, color: sideColor(v, o.ref), tags: [sideTag(v, o.ref), 'sesja'], info: `sesja ${i + 1}: ${fmtFixed(v, 1)} s` });
    if (o.signs !== undefined) {
      signLabels.push({ key: `sg${i}`, pos: [pos[0], pos[1], 0.1], text: s > 0 ? '+' : s < 0 ? MINUS : '=', style: 'value', anchor: 'center', opacity: o.signs, tags: [sideTag(v, o.ref)] });
    }
  });
  const lineTop = band.y1 - 0.95;
  const series: LineSeries[] = [{ key: 'ref', points: [[xr, axisY, 0.05], [xr, lineTop, 0.05]], color: 'ink', width: 2, dashed: true, tags: ['norma'] }];
  for (const m of o.marks ?? []) series.push({ key: m.key, points: [[x(m.value), axisY, 0.04], [x(m.value), lineTop, 0.04]], color: m.color, width: 2, dashed: true });
  const right = xr > (band.x0 + band.x1) / 2;
  const labels: LabelItem[] = [
    { key: 'ref', pos: [right ? xr - 0.15 : xr + 0.15, rowY(band, 0), 0], text: o.refLabel, style: 'value', anchor: right ? 'right' : 'left', keepLit: true, tags: ['norma'] },
    ...o.legend.map((l, k): LabelItem => ({ key: `leg${k}`, pos: [band.x1, rowY(band, 1 + k), 0], text: l.text, style: 'normal', color: l.color, anchor: 'right', keepLit: true })),
    ...signLabels,
  ];
  return [
    { kind: 'blocks', id: `${o.id}-blocks`, shape: 'box', items },
    logAxis(`${o.id}-axis`, o.domain, band, axisY, o.axisTitle, o.collapse === undefined ? undefined : 1 - e),
    { kind: 'lines', id: `${o.id}-lines`, series },
    { kind: 'labels', id: `${o.id}-labels`, items: labels },
  ];
}

// ───────────────────────────── kluczowy obraz kroków ─────────────────────────────

export const refLabel = (ref: number): string => `wartość odniesienia ${fmtFixed(ref, 1)} s`;

/** Pas TOP: sesje lekcji z legendą; `collapse` i `signs` — postęp zjazdu do znaków i krycie znaków. */
export function topBand(data: Data, collapse: number, signs: number): ActorSpec[] {
  return strip({
    id: 'dane',
    values: data.times,
    ref: REFERENCE_S,
    refLabel: refLabel(REFERENCE_S),
    band: BANDS.top,
    domain: domainFor(data.times, REFERENCE_S),
    axisTitle: 'czas ładowania (s)',
    legend: legendOf(countSigns(data.times, REFERENCE_S)),
    collapse,
    signs,
  });
}

/** Pas MIDDLE: dane na osi i przedział z pozycji dla mediany (3. i 10. sesja w szeregu). */
export function intervalBand(data: Data, show: number): ActorSpec[] {
  const band = BANDS.middle;
  const domain = domainFor(data.times, REFERENCE_S);
  const x = logX(domain, band.x0, band.x1);
  const axisY = band.y0 + 0.9;
  const dotY = axisY + 0.3;
  const barY = axisY + 1.0;
  const ci = medianCI(data.times, LEVEL);
  const sorted = [...data.times].sort((a, b) => a - b);
  const ends = new Set([ci.lowerRank - 1, ci.upperRank - 1]);
  const dots: BlockItem[] = sorted.map((v, i) => ({ key: `iv${i}`, pos: [x(v), dotY, 0], size: 0.2, color: ends.has(i) ? 'accent' : 'neutral', opacity: show, tags: ['przedzial'] }));
  const xr = x(REFERENCE_S);
  const series: LineSeries[] = [
    { key: 'ref', points: [[xr, axisY, 0.05], [xr, barY + 0.45, 0.05]], color: 'ink', width: 2, dashed: true, opacity: show },
    { key: 'bar', points: [[x(ci.lower), barY, 0.05], [x(ci.upper), barY, 0.05]], color: 'accent', width: 6, opacity: show, tags: ['przedzial'] },
    { key: 'capL', points: [[x(ci.lower), barY - 0.2, 0.05], [x(ci.lower), barY + 0.2, 0.05]], color: 'accent', width: 3, opacity: show, tags: ['przedzial'] },
    { key: 'capR', points: [[x(ci.upper), barY - 0.2, 0.05], [x(ci.upper), barY + 0.2, 0.05]], color: 'accent', width: 3, opacity: show, tags: ['przedzial'] },
    { key: 'med', points: [[x(ci.estimate), barY - 0.3, 0.06], [x(ci.estimate), barY + 0.3, 0.06]], color: 'ink', width: 3, opacity: show, tags: ['mediana'] },
  ];
  const labels: LabelItem[] = [
    { key: 'main', pos: [band.x1, axisY + 1.95, 0], text: `mediana ${fmtFixed(ci.estimate, 1)} s, przedział ${fmtFixed(ci.lower, 1)} … ${fmtFixed(ci.upper, 1)} s`, style: 'normal', anchor: 'right', opacity: show, tags: ['przedzial', 'mediana'] },
    { key: 'norma', pos: [xr - 0.1, barY, 0], text: 'norma', style: 'muted', anchor: 'right', opacity: show },
  ];
  return [
    { kind: 'blocks', id: 'przedzial-blocks', shape: 'box', items: dots },
    logAxis('przedzial-axis', domain, band, axisY, undefined, show),
    { kind: 'lines', id: 'przedzial-lines', series },
    { kind: 'labels', id: 'przedzial-labels', items: labels },
  ];
}

/** Liczby układów („na 4 096”) nad słupkami świata bez efektu; małe słupki dostają podpis na stałej wysokości. */
export function countLabels(r: TestResult, opacity: number): ActorSpec {
  const n = sessionsOf(r);
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const items: LabelItem[] = Array.from({ length: n + 1 }, (_, k) => ({
    key: `cnt${k}`,
    pos: [f.x(k), f.axisY + Math.max(f.h(binomialPmf(k, n, HALF)) + 0.45, 1.75), 0],
    text: fmtInt(arrangements(k, n)),
    style: 'normal',
    anchor: 'center',
    opacity,
    tags: ['ogon'],
  }));
  items.push({ key: 'cap', pos: [BANDS.bottom.x1, BANDS.bottom.y1, 0], text: `układów na ${fmtInt(2 ** n)}`, style: 'muted', anchor: 'right', opacity });
  return { kind: 'labels', id: 'uklady', items };
}

export type NullMode = 'none' | 'one' | 'two';

export interface Look {
  collapse: number;
  signs: number;
  interval: number;
  nullMode: NullMode;
  showP: boolean;
  counts: number;
}

/** Wygląd obrazu dla danego miejsca w karcie. Od kroku „wartość p” świat bez efektu rysuje szablon. */
export function lookOf(c: C): Look {
  const signed = c.reached('dane') ? 1 : 0;
  return {
    collapse: signed,
    signs: signed,
    interval: c.reached('efekt') ? 1 : 0,
    nullMode: !c.reached('p-wartosc') && c.reached('swiat') ? 'one' : 'none',
    showP: true,
    counts: c.reached('swiat') && !c.reached('symulacja') ? 1 : 0,
  };
}

/** Aktorzy sceny autora: pasy TOP i MIDDLE, liczby układów i (w kroku „Świat bez efektu” i animacji p) podgląd ogonów. */
export function keyImage(c: C, look: Look = lookOf(c)): ActorSpec[] {
  const actors = [...topBand(c.data, look.collapse, look.signs), ...intervalBand(c.data, look.interval)];
  if (look.nullMode !== 'none') actors.push(...nullActors(look.nullMode === 'one' ? ONE_SIDED : NULL_DIST, c.result, BANDS.bottom, { showP: look.showP && look.nullMode === 'two' }));
  if (c.reached('swiat') || look.counts > 0) actors.push(countLabels(c.result, look.counts));
  return actors;
}

/** Postęp animacji kroku 1: zjazd klocków (pierwsze 70% czasu), potem pojawiają się znaki. */
export const collapseAt = (t: number): number => phase(t, 0, 0.7);
export const signsAt = (t: number): number => phase(t, 0.6, 1);
