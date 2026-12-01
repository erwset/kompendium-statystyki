/**
 * Lekcja 8.A5 — kluczowy obraz karty testu dwumianowego (scena autora na szablonie karty testu):
 *   TOP    — 25 kulek-wejść (pomarańczowe = przycięcie, niebieskie = gładko); w kroku 1 przycięcia przesuwają się na początek
 *            rzędu, a przerywana linia pokazuje, gdzie kończyłyby się przy dawnej szansie (30% = 7,5 wejścia),
 *   MIDDLE — od kroku „Wielkość efektu”: przedział dokładny i Wilsona na osi odsetka, linia 30%,
 *   BOTTOM — świat bez efektu; do kroku „Dwustronnie” rysowany tutaj (podgląd: same słupki, jeden słupek, jeden ogon),
 *            potem przez szablon; tu dochodzą szanse nad wybranymi słupkami i pozioma linia na wysokości słupka wyniku.
 * `binomialBars` obsługuje piaskownicę, pułapki i zadania (dowolne n, wartość odniesienia, strona testu).
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { BANDS, nullActors, nullFrame, type Band, type CardCtx, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import { binomialTest, type TestResult } from '../../stats/htest';
import { CENTER, ENTRIES, REFERENCE, cropsOf, exactCI, firstMirrorTail, inTail, notHigher, pValueOf, wilsonCI, type Data, type Side } from './model';

export interface Extra {
  /** Liczba przycięć w kolejnych seriach animacji kroku 2 (strumień STREAM_SERIES). */
  series: number[];
}
type C = CardCtx<Data, Extra>;

export const P5 = (x: number): string => fmtFixed(x, 5);
export const pct1 = (x: number): string => fmtFixed(100 * x, 1);
const nameOf = (n: number, p0: number): string => `rozkład dwumianowy (${fmtInt(n)}; ${fmtNum(p0, 2)})`;

// ───────────────────────────── świat bez efektu (dla szablonu) ─────────────────────────────

const pmfList = (n: number, p0: number, lo = 0, hi = n): Array<{ x: number; p: number }> =>
  Array.from({ length: hi - lo + 1 }, (_, i) => ({ x: lo + i, p: binomialPmf(lo + i, n, p0) }));

export const NULL_DIST: DiscreteNull = {
  kind: 'discrete',
  name: () => nameOf(ENTRIES, REFERENCE),
  short: () => `dwumianowy (${fmtInt(ENTRIES)}; ${fmtNum(REFERENCE, 1)})`,
  axisTitle: `liczba przycięć na ${fmtInt(ENTRIES)} wejść`,
  statLabel: 'przycięcia',
  digits: 0,
  center: CENTER,
  showFrom: 'dwustronnie',
  pmf: () => pmfList(ENTRIES, REFERENCE),
  extreme: (x, r) => notHigher(x, r.statistic, ENTRIES, REFERENCE),
};

/** Podglądy przed krokiem „Dwustronnie”: tylko słupki, sam słupek wyniku, jeden ogon. Strona 'less' chowa lustrzaną kreskę. */
const PLAIN: DiscreteNull = { ...NULL_DIST, tails: 'less', extreme: () => false };
const OBS_ONLY: DiscreteNull = { ...NULL_DIST, tails: 'less', extreme: (x, r) => x === r.statistic };
const ONE_SIDED: DiscreteNull = { ...NULL_DIST, tails: 'less', extreme: (x, r) => x <= r.statistic };
const TWO_SIDED_SOON: DiscreteNull = { ...NULL_DIST };

/** Wynik z wartością p jednostronną (do podpisu „p = …” w podglądzie jednego ogona). */
export const oneSidedResult = (r: TestResult): TestResult => ({ ...r, pValue: pValueOf(r.statistic, ENTRIES, REFERENCE, 'less') });

// ───────────────────────────── pas TOP: wejścia ─────────────────────────────

/** Miejsce w rzędzie po uporządkowaniu: przycięcia na początek, potem gładkie (w kolejności wejść). */
function sortedSlot(entries: readonly number[]): number[] {
  const crops = entries.map((e, i) => (e === 1 ? i : -1)).filter((i) => i >= 0);
  const smooth = entries.map((e, i) => (e === 0 ? i : -1)).filter((i) => i >= 0);
  const slot = new Array<number>(entries.length);
  [...crops, ...smooth].forEach((i, j) => (slot[i] = j));
  return slot;
}

/** Rząd wejść; `sort` 0…1 — postęp porządkowania, `show` — krycie linii odniesienia i odczytu odsetka. */
export function entriesBand(data: Data, sort: number, show: number, band: Band = BANDS.top): ActorSpec[] {
  const n = data.entries.length;
  const k = cropsOf(data);
  const pitch = (band.x1 - band.x0) / n;
  const slot = sortedSlot(data.entries);
  const e = ease(sort);
  const ballY = band.y0 + 1.9;
  const items: BlockItem[] = data.entries.map((v, i) => ({
    key: `w${i}`,
    pos: [band.x0 + pitch * (lerp(i, slot[i], e) + 0.5), ballY, 0],
    size: pitch * 0.75,
    color: v === 1 ? 'orange' : 'blue',
    tags: [v === 1 ? 'przyciecie' : 'gladko'],
    info: `wejście ${i + 1}: ${v === 1 ? 'przycięcie' : 'gładko'}`,
  }));
  const xRef = band.x0 + pitch * n * REFERENCE;
  const series: LineSeries[] = [{ key: 'ref', points: [[xRef, band.y0 + 1.55, 0.05], [xRef, band.y0 + 2.9, 0.05]], color: 'ink', width: 2, dashed: true, opacity: show, tags: ['norma'] }];
  const labels: LabelItem[] = [
    { key: 'leg1', pos: [band.x0, band.y0 + 0.3, 0], text: `niebieskie: gładko (${fmtInt(n - k)})`, style: 'normal', color: 'blue', anchor: 'left', keepLit: true },
    { key: 'leg0', pos: [band.x0, band.y0 + 1.0, 0], text: `pomarańczowe: przycięcie (${fmtInt(k)})`, style: 'normal', color: 'orange', anchor: 'left', keepLit: true },
    { key: 'ref', pos: [band.x0, band.y0 + 3.3, 0], text: `wartość odniesienia ${fmtPct(REFERENCE)} = ${fmtNum(n * REFERENCE, 1)} wejścia`, style: 'normal', color: 'ink', anchor: 'left', opacity: show, tags: ['norma'] },
    { key: 'odsetek', pos: [band.x0, band.y0 + 4.3, 0], text: `przycięcia: ${fmtInt(k)} / ${fmtInt(n)} = ${fmtPct(k / n)}`, style: 'value', color: 'orange', anchor: 'left', opacity: show, tags: ['przyciecie'] },
  ];
  return [
    { kind: 'blocks', id: 'wejscia', shape: 'sphere', items },
    { kind: 'lines', id: 'wejscia-linie', series },
    { kind: 'labels', id: 'wejscia-podpisy', items: labels },
  ];
}

// ───────────────────────────── pas MIDDLE: przedziały ─────────────────────────────

const IV_DOMAIN: [number, number] = [0, 0.4];

export function intervalBand(data: Data, show: number, band: Band = BANDS.middle): ActorSpec[] {
  const n = data.entries.length;
  const k = cropsOf(data);
  const ex = exactCI(k, n);
  const wi = wilsonCI(k, n);
  const x = (v: number): number => band.x0 + ((v - IV_DOMAIN[0]) / (IV_DOMAIN[1] - IV_DOMAIN[0])) * (band.x1 - band.x0);
  const axisY = band.y0 + 0.9;
  const yEx = axisY + 0.55;
  const yWi = axisY + 1.0;
  const series: LineSeries[] = [
    { key: 'ex', points: [[x(ex.lower), yEx, 0.05], [x(ex.upper), yEx, 0.05]], color: 'accent', width: 6, opacity: show, tags: ['przedzial'] },
    { key: 'exL', points: [[x(ex.lower), yEx - 0.18, 0.05], [x(ex.lower), yEx + 0.18, 0.05]], color: 'accent', width: 3, opacity: show, tags: ['przedzial'] },
    { key: 'exR', points: [[x(ex.upper), yEx - 0.18, 0.05], [x(ex.upper), yEx + 0.18, 0.05]], color: 'accent', width: 3, opacity: show, tags: ['przedzial'] },
    { key: 'wi', points: [[x(wi.lower), yWi, 0.05], [x(wi.upper), yWi, 0.05]], color: 'neutral', width: 3, opacity: show, tags: ['wilson'] },
    { key: 'ref', points: [[x(REFERENCE), axisY, 0.05], [x(REFERENCE), axisY + 1.35, 0.05]], color: 'ink', width: 2, dashed: true, opacity: show, tags: ['norma'] },
  ];
  const dot: BlockItem = { key: 'est', pos: [x(k / n), yEx, 0.08], size: 0.24, color: 'orange', opacity: show, tags: ['przyciecie'], info: `odsetek ${fmtPct(k / n)}` };
  return [
    { kind: 'axis', id: 'odsetek-os', from: [band.x0, axisY, 0], to: [band.x1, axisY, 0], ticks: axisTicks([IV_DOMAIN[0] * 100, IV_DOMAIN[1] * 100], 4, (v) => `${fmtInt(v)}%`), opacity: show },
    { kind: 'lines', id: 'odsetek-linie', series },
    { kind: 'blocks', id: 'odsetek-punkt', shape: 'sphere', items: [dot] },
    {
      kind: 'labels',
      id: 'odsetek-podpisy',
      items: [{ key: 'iv', pos: [band.x0, axisY + 1.75, 0], text: `dokładny ${pct1(ex.lower)} … ${pct1(ex.upper)}% · Wilson ${pct1(wi.lower)} … ${pct1(wi.upper)}%`, style: 'normal', anchor: 'left', opacity: show, tags: ['przedzial'] }],
    },
  ];
}

// ───────────────────────────── pas BOTTOM: dodatki autora ─────────────────────────────

/** Szanse nad słupkiem wyniku i słupkami 13 i 14 (pierwszym z prawej, który jeszcze jest wyższy, i pierwszym niewyższym). */
export function chanceLabels(r: TestResult, showObs: number, showMirror: number): ActorSpec {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const k = r.statistic;
  const m = firstMirrorTail(k, ENTRIES, REFERENCE);
  const at = (x: number): number => binomialPmf(x, ENTRIES, REFERENCE);
  const items: LabelItem[] = [
    { key: 'sz-obs', pos: [f.x(k), f.axisY + 1.6, 0], text: P5(at(k)), style: 'normal', color: 'accent', anchor: 'center', opacity: showObs, tags: ['wynik'] },
    { key: 'sz-wyzszy', pos: [f.x(m - 1), f.axisY + 0.7, 0], text: P5(at(m - 1)), style: 'normal', anchor: 'center', opacity: showMirror, tags: ['wyzszy'] },
    { key: 'sz-lustro', pos: [f.x(m), f.axisY + 1.45, 0], text: P5(at(m)), style: 'normal', color: 'accent', anchor: 'center', opacity: showMirror, tags: ['ogon'] },
  ];
  return { kind: 'labels', id: 'szanse', items };
}

/** Pozioma przerywana linia na wysokości słupka wyniku. */
export function probeLine(r: TestResult, opacity: number): ActorSpec {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const y = f.axisY + f.h(binomialPmf(r.statistic, ENTRIES, REFERENCE));
  return { kind: 'lines', id: 'prog', series: [{ key: 'prog', points: [[f.band.x0, y, 0.08], [f.band.x1, y, 0.08]], color: 'accent', width: 2, dashed: true, opacity, tags: ['ogon'] }] };
}

/** Histogram pierwszych `count` serii animacji kroku 2 (udział serii w skali słupków). */
export function seriesHistogram(r: TestResult, series: readonly number[], count: number, opacity: number): ActorSpec {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const counts = new Array<number>(ENTRIES + 1).fill(0);
  for (let i = 0; i < Math.min(count, series.length); i++) counts[series[i]]++;
  const k = Math.max(1, count);
  const items: BlockItem[] = counts.map((c, x) => {
    const hh = Math.max(f.h(c / k), 0.001);
    return { key: `sr${x}`, pos: [f.x(x), f.axisY + hh / 2, 0.03], size: [0.42, hh, 0.04], color: 'neutral', opacity: c > 0 ? opacity : 0, tags: ['serie'] };
  });
  return { kind: 'blocks', id: 'serie', shape: 'box', items };
}

// ───────────────────────────── kluczowy obraz kroków ─────────────────────────────

export type NullMode = 'none' | 'plain' | 'obs' | 'one';

export interface Look {
  sort: number;
  show: number;
  interval: number;
  nullMode: NullMode;
  obsLabel: number;
  mirrorLabels: number;
  probe: number;
}

export function lookOf(c: C): Look {
  const sim = c.reached('symulacja');
  const two = c.reached('dwustronnie');
  return {
    sort: c.reached('dane') ? 1 : 0,
    show: c.reached('dane') ? 1 : 0,
    interval: c.reached('efekt') ? 1 : 0,
    nullMode: two ? 'none' : c.reached('jednostronnie') ? 'one' : c.reached('miara') ? 'obs' : c.reached('swiat') ? 'plain' : 'none',
    obsLabel: c.reached('miara') && !sim ? 1 : 0,
    mirrorLabels: two && !sim ? 1 : 0,
    probe: two && !sim ? 1 : 0,
  };
}

/** Aktorzy sceny autora. Do kroku „Dwustronnie” świat bez efektu rysujemy sami (podglądy), potem szablon. */
export function keyImage(c: C, look: Look = lookOf(c), nullSpec?: DiscreteNull): ActorSpec[] {
  const actors = [...entriesBand(c.data, look.sort, look.show), ...intervalBand(c.data, look.interval)];
  const r = c.result;
  const spec = nullSpec ?? (look.nullMode === 'plain' ? PLAIN : look.nullMode === 'obs' ? OBS_ONLY : look.nullMode === 'one' ? ONE_SIDED : null);
  if (spec) actors.push(...nullActors(spec, spec === ONE_SIDED ? oneSidedResult(r) : r, BANDS.bottom, { showP: spec === ONE_SIDED || spec === TWO_SIDED_SOON }));
  if (c.reached('swiat')) actors.push(chanceLabels(r, look.obsLabel, look.mirrorLabels), probeLine(r, look.probe));
  return actors;
}

/** Klatka animacji kroku „Dwustronnie”: linia na wysokości wyniku, potem zapala się prawy ogon. */
export function twoSidedFrame(prev: C, t: number): ActorSpec[] {
  const lineOn = phase(t, 0, 0.35);
  const right = t >= 0.65;
  const look: Look = { ...lookOf(prev), nullMode: 'none', probe: lineOn, mirrorLabels: phase(t, 0.65, 0.9) };
  return keyImage(prev, look, right ? TWO_SIDED_SOON : ONE_SIDED);
}

/** Klatka animacji kroku „Świat bez efektu”: serie spadają w słupki, na końcu wchodzą słupki ze wzoru. */
export function seriesFrame(prev: C, next: C, t: number): ActorSpec[] {
  const series = next.extra?.series ?? [];
  const grow = phase(t, 0, 0.75);
  const count = Math.round(series.length * Math.pow(grow, 2));
  const bars = phase(t, 0.75, 1);
  const actors = [...entriesBand(prev.data, 1, 1), ...intervalBand(prev.data, 0)];
  actors.push(...nullActors(PLAIN, prev.result, BANDS.bottom, { showP: false, opacity: Math.max(0.001, bars) }));
  actors.push(seriesHistogram(prev.result, series, count, 1 - 0.6 * bars), chanceLabels(prev.result, 0, 0), probeLine(prev.result, 0));
  return actors;
}

// ───────────────────────────── słupki dla piaskownicy, pułapek i zadań ─────────────────────────────

export interface BarsOptions {
  n: number;
  p0: number;
  k: number;
  side: Side;
  band: Band;
  /** Słupki do zapalenia (domyślnie: ogon wyniku k dla strony). */
  lit?: (x: number) => boolean;
  showP?: boolean;
  /** Wszystkie słupki 0…n (bez przycinania niewidocznych). */
  full?: boolean;
}

/** Zakres słupków do narysowania: bez słupków niewidocznych (szansa poniżej milionowej części najwyższego), zawsze z wynikiem k. */
export function barWindow(n: number, p0: number, k: number): [number, number] {
  const mode = Math.min(n, Math.floor((n + 1) * p0));
  const peak = binomialPmf(mode, n, p0);
  let lo = mode;
  let hi = mode;
  while (lo > 0 && binomialPmf(lo - 1, n, p0) >= peak * 1e-6) lo--;
  while (hi < n && binomialPmf(hi + 1, n, p0) >= peak * 1e-6) hi++;
  return [Math.max(0, Math.min(lo, k)), Math.min(n, Math.max(hi, k))];
}

function barsSpec(o: BarsOptions): { spec: DiscreteNull; r: TestResult } {
  const [lo, hi] = o.full ? [0, o.n] : barWindow(o.n, o.p0, o.k);
  const lit = o.lit ?? ((x: number) => inTail(x, o.k, o.n, o.p0, o.side));
  const m = firstMirrorTail(o.k, o.n, o.p0);
  const spec: DiscreteNull = {
    kind: 'discrete',
    name: () => nameOf(o.n, o.p0),
    axisTitle: `liczba przycięć na ${fmtInt(o.n)} wejść`,
    statLabel: 'przycięcia',
    digits: 0,
    tails: o.side === 'minlike' ? 'two-sided' : 'less',
    center: o.side === 'minlike' ? (o.k + m) / 2 : 0,
    pmf: () => pmfList(o.n, o.p0, lo, hi),
    extreme: (x) => lit(x),
  };
  const r: TestResult = { ...binomialTest(o.k, o.n, o.p0, 'two-sided'), pValue: pValueOf(o.k, o.n, o.p0, o.side) };
  return { spec, r };
}

/** Słupki rozkładu dwumianowego (n; p0) z zapalonym ogonem i kreską wyniku k. */
export function binomialBars(o: BarsOptions): ActorSpec[] {
  const { spec, r } = barsSpec(o);
  return nullActors(spec, r, o.band, { showP: o.showP ?? true });
}

/** Geometria tych samych słupków (oś, wysokość szansy) — do dorysowania histogramu losowań. */
export function barsFrame(o: BarsOptions) {
  const { spec, r } = barsSpec(o);
  return nullFrame(spec, r, o.band);
}

/** Suma zapalonych słupków (do odczytów). */
export const litSum = (n: number, p0: number, lit: (x: number) => boolean): number => {
  let s = 0;
  for (let x = 0; x <= n; x++) if (lit(x)) s += binomialPmf(x, n, p0);
  return s;
};
