/**
 * Lekcja 8.A7 — kluczowy obraz karty testu tempa Poissona (scena autora na szablonie karty testu):
 *   TOP    — 10 pasków-graczy po 4 godziny, pomarańczowe kropki to błędy w chwili wystąpienia; odczyt „20 błędów / 40 h”,
 *   MIDDLE — kolejno: rząd 20 zliczonych błędów z przerywaną linią normy (12), taśma 40 godzin z błędami z animacji kroku 2,
 *            od kroku „Wielkość efektu” przedział dokładny tempa na osi z linią normy,
 *   BOTTOM — świat bez efektu (słupki Poissona 0–30); do kroku „Wartość p” rysowany tutaj (podgląd: same słupki, jeden słupek),
 *            potem przez szablon; tu dochodzą szanse nad wybranymi słupkami i pozioma linia na wysokości słupka wyniku.
 * `poissonBars` obsługuje piaskownicę, pułapki i zadania (dowolna liczba oczekiwana, strona testu).
 */
import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { BANDS, nullActors, nullFrame, type Band, type CardCtx, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { poissonPmf } from '../../stats/dist';
import { poissonRateTest, type TestResult } from '../../stats/htest';
import {
  BAR_MAX, ERRORS, EXPECTED, HOURS, HOURS_EACH, NORM, errorsOf, hoursOf, mirrorCenter, mirrorEdge, notHigher, pmfAt, pValueOf,
  rateInterval, type Data, type Side,
} from './model';

export interface Extra {
  /** Chwile błędów na kolejnych taśmach animacji kroku 2 (strumień STREAM_TAPES). */
  tapes: number[][];
}
type C = CardCtx<Data, Extra>;

export const P4 = (x: number): string => fmtFixed(x, 4);
export const P3 = (x: number): string => fmtFixed(x, 3);
/** Najwięcej kropek na taśmie (przy 12 oczekiwanych szansa większej liczby jest rzędu 1e-12). */
const TAPE_DOTS = 45;
const RATE_DOMAIN: [number, number] = [0, 1];

// ───────────────────────────── świat bez efektu (dla szablonu) ─────────────────────────────

const pmfList = (mu: number, lo: number, hi: number): Array<{ x: number; p: number }> =>
  Array.from({ length: hi - lo + 1 }, (_, i) => ({ x: lo + i, p: poissonPmf(lo + i, mu) }));

export const NULL_DIST: DiscreteNull = {
  kind: 'discrete',
  name: () => `rozkład Poissona (średnia ${fmtNum(EXPECTED, 1)})`,
  short: () => `Poisson (${fmtNum(EXPECTED, 1)})`,
  axisTitle: `liczba błędów w ${fmtInt(HOURS)} h`,
  statLabel: 'błędy',
  digits: 0,
  center: mirrorCenter(ERRORS, EXPECTED),
  showFrom: 'p',
  pmf: () => pmfList(EXPECTED, 0, BAR_MAX),
  extreme: (x, r) => notHigher(x, r.statistic, EXPECTED),
};

/** Podglądy przed krokiem „Wartość p”: tylko słupki, sam słupek wyniku, jeden ogon. Strona 'greater' chowa lustrzaną kreskę. */
const PLAIN: DiscreteNull = { ...NULL_DIST, tails: 'greater', extreme: () => false };
const OBS_ONLY: DiscreteNull = { ...NULL_DIST, tails: 'greater', extreme: (x, r) => x === r.statistic };
const ONE_SIDED: DiscreteNull = { ...NULL_DIST, tails: 'greater', extreme: (x, r) => x >= r.statistic };
const TWO_SIDED_SOON: DiscreteNull = { ...NULL_DIST };

/** Wynik z wartością p jednostronną (do podpisu „p = …” w podglądzie jednego ogona). */
export const oneSidedResult = (r: TestResult): TestResult => ({ ...r, pValue: pValueOf(r.statistic, EXPECTED, 'greater') });

// ───────────────────────────── pas TOP: gracze i błędy ─────────────────────────────

/** Jeden poziomy pasek na gracza, kropki w chwilach błędów; `dots` 0…1 — ile kropek już widać, `show` — krycie odczytu. */
export function playersBand(data: Data, dots: number, show: number, band: Band = BANDS.top, readout?: string): ActorSpec[] {
  const w = band.x1 - band.x0;
  const xOf = (h: number): number => band.x0 + 0.3 + (h * (w - 0.6)) / HOURS_EACH;
  const axisY = band.y0 + 0.9;
  const rowY = (i: number): number => axisY + 0.5 + (data.times.length - 1 - i) * 0.26;
  const strips: BlockItem[] = data.times.map((_, i) => ({
    key: `p${i}`,
    pos: [(xOf(0) + xOf(HOURS_EACH)) / 2, rowY(i), 0],
    size: [xOf(HOURS_EACH) - xOf(0), 0.07, 0.04],
    color: 'blue',
    opacity: 0.45,
    tags: ['gracz'],
    info: `gracz ${i + 1}: ${fmtInt(HOURS_EACH)} h gry`,
  }));
  const total = errorsOf(data);
  const items: BlockItem[] = [];
  let n = 0;
  data.times.forEach((times, i) =>
    times.forEach((t, j) => {
      items.push({
        key: `b${i}-${j}`,
        pos: [xOf(t), rowY(i), 0.05],
        size: 0.2,
        color: 'orange',
        opacity: Math.min(1, Math.max(0, dots * total - n)),
        tags: ['blad'],
        info: `gracz ${i + 1}, ${fmtFixed(t, 2)} h: błąd`,
      });
      n++;
    }),
  );
  const rate = errorsOf(data) / hoursOf(data);
  return [
    { kind: 'blocks', id: 'gracze', shape: 'box', items: strips },
    { kind: 'blocks', id: 'bledy', shape: 'sphere', items },
    { kind: 'axis', id: 'gracze-os', from: [xOf(0), axisY, 0], to: [xOf(HOURS_EACH), axisY, 0], ticks: axisTicks([0, HOURS_EACH], HOURS_EACH, (v) => fmtInt(v)), title: 'godzina gry; pasek = gracz, kropka = błąd' },
    {
      kind: 'labels',
      id: 'gracze-podpisy',
      items: [{ key: 'odczyt', pos: [band.x0, band.y0 + 4.4, 0], text: readout ?? `${fmtInt(errorsOf(data))} błędów / ${fmtInt(hoursOf(data))} h = ${fmtNum(rate, 3)} na godzinę`, style: 'value', color: 'orange', anchor: 'left', opacity: show, tags: ['blad'] }],
    },
  ];
}

// ───────────────────────────── pas MIDDLE: zliczenie, taśma, przedział ─────────────────────────────

export interface Middle {
  /** Krycie rzędu zliczonych błędów, taśmy i przedziału (0/1 albo płynnie). */
  tally: number;
  tape: number;
  interval: number;
  /** Która taśma jest pokazana (indeks w extra.tapes). */
  tapeIdx: number;
}

export function middleBand(c: { data: Data }, tapes: readonly (readonly number[])[], m: Middle, band: Band = BANDS.middle): ActorSpec[] {
  const k = errorsOf(c.data);
  const hours = hoursOf(c.data);
  const w = band.x1 - band.x0;
  const axisY = band.y0 + 0.9;
  const rowY = band.y0 + 1.2;
  const x0 = band.x0 + 0.3;
  const hx = (h: number): number => x0 + (h / hours) * (w - 0.6);
  const rx = (v: number): number => x0 + ((v - RATE_DOMAIN[0]) / (RATE_DOMAIN[1] - RATE_DOMAIN[0])) * (w - 0.6);
  // rząd zliczonych błędów: k komórek, linia przerywana po ostatniej oczekiwanej
  const pitch = Math.min(0.5, (w - 0.6) / Math.max(k, EXPECTED + 1));
  const cells: BlockItem[] = Array.from({ length: Math.max(k, 1) }, (_, j) => ({
    key: `z${j}`,
    pos: [x0 + pitch * (j + 0.5), rowY, 0],
    size: [pitch * 0.8, 0.34, 0.05],
    color: 'orange',
    opacity: Math.min(1, Math.max(0, m.tally * k - j)),
    tags: ['blad'],
    info: `błąd ${j + 1}`,
  }));
  const normX = x0 + pitch * EXPECTED;
  // taśma: kropki z wybranej taśmy; nieużywane kropki mają krycie 0
  const tape = tapes[m.tapeIdx] ?? [];
  const dots: BlockItem[] = Array.from({ length: TAPE_DOTS }, (_, j) => ({
    key: `t${j}`,
    pos: [j < tape.length ? hx(tape[j]) : x0, band.y0 + 1.45, 0.05],
    size: 0.2,
    color: 'orange',
    opacity: j < tape.length ? m.tape : 0,
    tags: ['blad'],
  }));
  const ci = rateInterval(k, hours);
  const rate = k / hours;
  const lines: LineSeries[] = [
    { key: 'norma-rzad', points: [[normX, band.y0 + 0.8, 0.05], [normX, band.y0 + 1.7, 0.05]], color: 'ink', width: 2, dashed: true, opacity: m.tally, tags: ['norma'] },
    { key: 'tasma', points: [[hx(0), band.y0 + 1.45, 0.02], [hx(hours), band.y0 + 1.45, 0.02]], color: 'muted', width: 2, opacity: m.tape },
    { key: 'przedzial', points: [[rx(ci.lower), band.y0 + 1.5, 0.05], [rx(ci.upper), band.y0 + 1.5, 0.05]], color: 'accent', width: 6, opacity: m.interval, tags: ['przedzial'] },
    { key: 'przedzialL', points: [[rx(ci.lower), band.y0 + 1.32, 0.05], [rx(ci.lower), band.y0 + 1.68, 0.05]], color: 'accent', width: 3, opacity: m.interval, tags: ['przedzial'] },
    { key: 'przedzialP', points: [[rx(ci.upper), band.y0 + 1.32, 0.05], [rx(ci.upper), band.y0 + 1.68, 0.05]], color: 'accent', width: 3, opacity: m.interval, tags: ['przedzial'] },
    { key: 'norma-tempo', points: [[rx(NORM), axisY, 0.05], [rx(NORM), band.y0 + 2.1, 0.05]], color: 'ink', width: 2, dashed: true, opacity: m.interval, tags: ['norma'] },
  ];
  const estimate: BlockItem = { key: 'tempo', pos: [rx(rate), band.y0 + 1.5, 0.08], size: 0.24, color: 'orange', opacity: m.interval, tags: ['blad'], info: `tempo ${fmtNum(rate, 3)} na godzinę` };
  const labels: LabelItem[] = [
    { key: 'norma', pos: [band.x0, band.y0 + 2.7, 0], text: `norma: ${fmtNum(NORM, 1)} × ${fmtInt(hours)} h = ${fmtNum(NORM * hours, 1)} błędów`, style: 'value', color: 'ink', anchor: 'left', opacity: Math.max(m.tally, m.tape), tags: ['norma'] },
    { key: 'zliczone', pos: [band.x0, band.y0 + 0.45, 0], text: `w danych: ${fmtInt(k)} błędów`, style: 'value', color: 'orange', anchor: 'left', opacity: m.tally, tags: ['blad'] },
    { key: 'tasma', pos: [band.x0, band.y0 + 1.95, 0], text: `taśma nr ${fmtInt(m.tapeIdx + 1)}: ${fmtInt(tape.length)} błędów`, style: 'value', color: 'blue', anchor: 'left', opacity: m.tape },
    { key: 'przedzial', pos: [band.x0, band.y0 + 2.85, 0], text: `przedział dokładny ${P3(ci.lower)} … ${P3(ci.upper)} na godzinę`, style: 'normal', color: 'accent', anchor: 'left', opacity: m.interval, tags: ['przedzial'] },
    { key: 'norma-tempo', pos: [rx(NORM), band.y0 + 2.2, 0], text: `norma ${fmtNum(NORM, 1)}`, style: 'normal', color: 'ink', anchor: 'center', opacity: m.interval, tags: ['norma'] },
  ];
  return [
    { kind: 'blocks', id: 'zliczenie', shape: 'box', items: cells },
    { kind: 'blocks', id: 'tasma-kropki', shape: 'sphere', items: dots },
    { kind: 'blocks', id: 'tempo-punkt', shape: 'sphere', items: [estimate] },
    { kind: 'lines', id: 'srodek-linie', series: lines },
    { kind: 'axis', id: 'tasma-os', from: [hx(0), axisY, 0], to: [hx(hours), axisY, 0], ticks: axisTicks([0, hours], 4, (v) => `${fmtInt(v)} h`), opacity: m.tape },
    { kind: 'axis', id: 'tempo-os', from: [rx(0), axisY, 0], to: [rx(1), axisY, 0], ticks: axisTicks(RATE_DOMAIN, 4, (v) => fmtNum(v, 2)), opacity: m.interval },
    { kind: 'labels', id: 'srodek-podpisy', items: labels },
  ];
}

// ───────────────────────────── pas BOTTOM: dodatki autora ─────────────────────────────

/** Szanse nad słupkiem wyniku (20), jego wyższym sąsiadem (19), słupkiem lustrzanym (4) i jego wyższym sąsiadem (5). */
export function chanceLabels(r: TestResult, showObs: number, showMirror: number): ActorSpec {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const k = r.statistic;
  const m = mirrorEdge(k, EXPECTED);
  const at = (x: number): number => pmfAt(x, EXPECTED);
  const items: LabelItem[] = [
    { key: 'sz-obs', pos: [f.x(k), f.axisY + 2.35, 0], text: P4(at(k)), style: 'normal', color: 'accent', anchor: 'center', opacity: showObs, tags: ['wynik'] },
    { key: 'sz-wyzszy', pos: [f.x(k - 1), f.axisY + 1.6, 0], text: P4(at(k - 1)), style: 'normal', anchor: 'center', opacity: showMirror, tags: ['wyzszy'] },
    { key: 'sz-lustro', pos: [f.x(m), f.axisY + 1.95, 0], text: P4(at(m)), style: 'normal', color: 'accent', anchor: 'center', opacity: showMirror, tags: ['ogon'] },
    { key: 'sz-lustro-wyzszy', pos: [f.x(m + 1), f.axisY + 1.15, 0], text: P4(at(m + 1)), style: 'normal', anchor: 'center', opacity: showMirror, tags: ['wyzszy'] },
  ];
  return { kind: 'labels', id: 'szanse', items };
}

/** Pozioma przerywana linia na wysokości słupka wyniku. */
export function probeLine(r: TestResult, opacity: number): ActorSpec {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const y = f.axisY + f.h(pmfAt(r.statistic, EXPECTED));
  return { kind: 'lines', id: 'prog', series: [{ key: 'prog', points: [[f.band.x0, y, 0.08], [f.band.x1, y, 0.08]], color: 'accent', width: 2, dashed: true, opacity, tags: ['ogon'] }] };
}

/** Histogram liczb błędów na pierwszych `count` taśmach animacji kroku 2 (udział taśm w skali słupków). */
export function tapesHistogram(r: TestResult, tapes: readonly (readonly number[])[], count: number, opacity: number): ActorSpec {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const counts = new Array<number>(BAR_MAX + 1).fill(0);
  for (let i = 0; i < Math.min(count, tapes.length); i++) if (tapes[i].length <= BAR_MAX) counts[tapes[i].length]++;
  const k = Math.max(1, count);
  const items: BlockItem[] = counts.map((c, x) => {
    const hh = Math.max(f.h(c / k), 0.001);
    return { key: `ta${x}`, pos: [f.x(x), f.axisY + hh / 2, 0.03], size: [0.42, hh, 0.04], color: 'neutral', opacity: c > 0 ? opacity : 0, tags: ['tasmy'] };
  });
  return { kind: 'blocks', id: 'tasmy', shape: 'box', items };
}

// ───────────────────────────── kluczowy obraz kroków ─────────────────────────────

export type NullMode = 'none' | 'plain' | 'obs' | 'one';

export interface Look extends Middle {
  dots: number;
  show: number;
  nullMode: NullMode;
  obsLabel: number;
  mirrorLabels: number;
  probe: number;
}

export function lookOf(c: C): Look {
  const sim = c.reached('symulacja');
  const two = c.reached('p');
  const tapeOn = c.reached('swiat') && !c.reached('efekt');
  return {
    dots: c.reached('dane') ? 1 : 0,
    show: c.reached('dane') ? 1 : 0,
    tally: c.reached('dane') && !c.reached('swiat') ? 1 : 0,
    tape: tapeOn ? 1 : 0,
    tapeIdx: c.extra ? c.extra.tapes.length - 1 : 0,
    interval: c.reached('efekt') ? 1 : 0,
    nullMode: two ? 'none' : c.reached('miara') ? 'obs' : c.reached('swiat') ? 'plain' : 'none',
    obsLabel: c.reached('miara') && !sim ? 1 : 0,
    mirrorLabels: two && !sim ? 1 : 0,
    probe: two && !sim ? 1 : 0,
  };
}

/** Aktorzy sceny autora. Do kroku „Wartość p” świat bez efektu rysujemy sami (podglądy), potem szablon. */
export function keyImage(c: C, look: Look = lookOf(c), nullSpec?: DiscreteNull): ActorSpec[] {
  const actors = [...playersBand(c.data, look.dots, look.show), ...middleBand(c, c.extra?.tapes ?? [], look)];
  const r = c.result;
  const spec = nullSpec ?? (look.nullMode === 'plain' ? PLAIN : look.nullMode === 'obs' ? OBS_ONLY : null);
  if (spec) actors.push(...nullActors(spec, spec === ONE_SIDED ? oneSidedResult(r) : r, BANDS.bottom, { showP: spec === ONE_SIDED || spec === TWO_SIDED_SOON }));
  if (c.reached('swiat')) actors.push(chanceLabels(r, look.obsLabel, look.mirrorLabels), probeLine(r, look.probe));
  return actors;
}

/** Klatka animacji kroku „Dane”: kropki padają po kolei, potem rząd zliczonych błędów z linią normy. */
export function dataFrame(prev: C, t: number): ActorSpec[] {
  const look: Look = { ...lookOf(prev), dots: ease(phase(t, 0, 0.6)), show: phase(t, 0.5, 0.7), tally: phase(t, 0.55, 1) };
  return keyImage(prev, look);
}

/** Klatka animacji kroku „Wartość p”: najpierw ogon jednostronny, potem linia na wysokości wyniku i lewy ogon. */
export function pFrame(prev: C, t: number): ActorSpec[] {
  const lineOn = phase(t, 0.3, 0.55);
  const left = t >= 0.7;
  const look: Look = { ...lookOf(prev), nullMode: 'none', probe: lineOn, mirrorLabels: phase(t, 0.7, 0.95) };
  return keyImage(prev, look, left ? TWO_SIDED_SOON : ONE_SIDED);
}

/** Klatka animacji kroku „Świat bez efektu”: taśmy po kolei, ich liczby spadają w słupki, na końcu wchodzą słupki ze wzoru. */
export function tapesFrame(prev: C, next: C, t: number): ActorSpec[] {
  const tapes = next.extra?.tapes ?? [];
  const grow = phase(t, 0, 0.75);
  const count = Math.round(tapes.length * Math.pow(grow, 2));
  const bars = phase(t, 0.75, 1);
  const look: Look = { ...lookOf(prev), tally: 1 - phase(t, 0, 0.08), tape: phase(t, 0, 0.08), tapeIdx: Math.max(0, count - 1), nullMode: 'none', obsLabel: 0, mirrorLabels: 0, probe: 0 };
  const actors = [...playersBand(prev.data, 1, 1), ...middleBand(prev, tapes, look)];
  actors.push(...nullActors(PLAIN, prev.result, BANDS.bottom, { showP: false, opacity: Math.max(0.001, bars) }));
  actors.push(tapesHistogram(prev.result, tapes, count, 1 - 0.6 * bars), chanceLabels(prev.result, 0, 0), probeLine(prev.result, 0));
  return actors;
}

// ───────────────────────────── słupki dla piaskownicy, pułapek i zadań ─────────────────────────────

export interface BarsOptions {
  /** Oczekiwana liczba zdarzeń przy normie. */
  mu: number;
  k: number;
  side: Side;
  band: Band;
  /** Zakres słupków (domyślnie dobrany do rozkładu i wyniku). */
  window?: [number, number];
  /** Słupki do zapalenia (domyślnie: ogon wyniku k dla strony). */
  lit?: (x: number) => boolean;
  showP?: boolean;
  axisTitle?: string;
}

/** Zakres słupków do narysowania: bez słupków niewidocznych (szansa poniżej milionowej części najwyższego), z wynikiem k, o ile nie rozciąga to osi ponad 400 słupków. */
export function barWindow(mu: number, k: number): [number, number] {
  const mode = Math.floor(mu);
  const peak = poissonPmf(mode, mu);
  let lo = mode;
  let hi = mode;
  while (lo > 0 && poissonPmf(lo - 1, mu) >= peak * 1e-6) lo--;
  while (poissonPmf(hi + 1, mu) >= peak * 1e-6) hi++;
  const wide: [number, number] = [Math.min(lo, k), Math.max(hi, k)];
  return wide[1] - wide[0] <= 400 ? wide : [lo, hi];
}

function barsSpec(o: BarsOptions): { spec: DiscreteNull; r: TestResult } {
  const [lo, hi] = o.window ?? barWindow(o.mu, o.k);
  const lit = o.lit ?? ((x: number) => (o.side === 'two' ? notHigher(x, o.k, o.mu) : x >= o.k));
  const spec: DiscreteNull = {
    kind: 'discrete',
    name: () => `rozkład Poissona (średnia ${fmtNum(o.mu, 2)})`,
    axisTitle: o.axisTitle ?? 'liczba błędów w czasie obserwacji',
    statLabel: 'błędy',
    digits: 0,
    tails: o.side === 'two' ? 'two-sided' : 'greater',
    center: o.side === 'two' ? mirrorCenter(o.k, o.mu) : 0,
    pmf: () => pmfList(o.mu, lo, hi),
    extreme: (x) => lit(x),
  };
  const r: TestResult = { ...poissonRateTest(o.k, 1, o.mu, 'two-sided'), pValue: pValueOf(o.k, o.mu, o.side) };
  return { spec, r };
}

/** Słupki rozkładu Poissona (średnia `mu`) z zapalonym ogonem i kreską wyniku k. */
export function poissonBars(o: BarsOptions): ActorSpec[] {
  const { spec, r } = barsSpec(o);
  return nullActors(spec, r, o.band, { showP: o.showP ?? true });
}

/** Geometria tych samych słupków (oś, wysokość szansy) — do dorysowania histogramu losowań. */
export function barsFrame(o: BarsOptions) {
  const { spec, r } = barsSpec(o);
  return nullFrame(spec, r, o.band);
}
