/**
 * Lekcja 8.B13 — kluczowy obraz karty testu ilorazu temp Poissona (scena autora na szablonie karty testu):
 *   TOP    — dwie taśmy czasu w tej samej skali (niebieska „przed”, pomarańczowa „po”), kreski oddzielają graczy,
 *            ciemne kropki to błędy w chwili wystąpienia; nad taśmami tempa,
 *   MIDDLE — w kroku 2 podpis rozsypań, w kroku „Wielkość efektu” oś logarytmiczna ilorazu temp z przedziałem i kreską 1,
 *   BOTTOM — świat bez efektu (słupki dwumianowe 0–25): do kroku „Wartość p” rysowany tutaj (podgląd), potem przez szablon;
 *            tu dochodzą kreska oczekiwanych, szanse nad słupkami i histogram rozsypań z animacji kroku 2.
 * `tapesActors` i `splitBars` obsługują też piaskownicę, pułapki i zadania (dowolne godziny, gracze i liczba błędów).
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { BANDS, nullActors, nullFrame, type Band, type CardCtx, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { makeResult, type TestResult } from '../../stats/htest';
import {
  BAR_MAX, BUILD_AFTER, BUILD_BEFORE, EXPECTED_AFTER, HOURS_AFTER, HOURS_BEFORE, K_AFTER, SHARE, TOTAL,
  mirrorCenter, mirrorEdge, notHigher, pValueSplit, pmfAt, type Data,
} from './model';

export interface Extra {
  /** Rozsypania z animacji kroku 2 (strumień STREAM_SPRINKLE): chwile błędów w całym czasie gry, 0…HOURS_ALL. */
  rounds: number[][];
}
type C = CardCtx<Data, Extra>;

export const P4 = (x: number): string => fmtFixed(x, 4);
export const P3 = (x: number): string => fmtFixed(x, 3);
export const errs = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');

// ───────────────────────────── taśmy czasu ─────────────────────────────

export interface TapeSet {
  before: readonly (readonly number[])[];
  after: readonly (readonly number[])[];
  hoursBefore: number;
  hoursAfter: number;
}
export const tapeSetOf = (d: Data): TapeSet => ({ before: d.before, after: d.after, hoursBefore: HOURS_BEFORE, hoursAfter: HOURS_AFTER });

export interface TapeLayout {
  maxH: number;
  axisY: number;
  yBefore: number;
  yAfter: number;
  /** Położenie w poziomie godziny od początku taśmy (obie taśmy w tej samej skali). */
  xOf: (h: number) => number;
}

export function tapeLayout(set: TapeSet, band: Band): TapeLayout {
  const maxH = Math.max(set.hoursBefore, set.hoursAfter);
  const w = band.x1 - band.x0 - 0.6;
  const axisY = band.y0 + 0.9;
  return { maxH, axisY, yBefore: axisY + 2.5, yAfter: axisY + 0.9, xOf: (h) => band.x0 + 0.3 + (h * w) / maxH };
}

export interface Dot {
  tape: 0 | 1;
  /** Godzina od początku taśmy. */
  h: number;
}

/** Wszystkie błędy po kolei: najpierw okres „przed”, potem „po”; godzina liczona od początku taśmy (gracz po graczu). */
export function flatDots(set: TapeSet): Dot[] {
  const out: Dot[] = [];
  const each = (rows: readonly (readonly number[])[], hours: number, tape: 0 | 1): void =>
    rows.forEach((ts, i) => ts.forEach((t) => out.push({ tape, h: i * (hours / rows.length) + t })));
  each(set.before, set.hoursBefore, 0);
  each(set.after, set.hoursAfter, 1);
  return out;
}

const dotPos = (lay: TapeLayout, tape: 0 | 1, h: number): [number, number] => [lay.xOf(h), tape === 0 ? lay.yBefore : lay.yAfter];

export interface TapeLook {
  /** Jak daleko rozwinięte są taśmy (0…1). */
  grow: number;
  /** Ile kropek-błędów już widać (0…1). */
  dots: number;
  /** Krycie podpisów z tempami. */
  labels: number;
  /** Własne położenia kropek (np. w trakcie rozsypywania), w kolejności `flatDots`. */
  pos?: ReadonlyArray<readonly [number, number]>;
  /** Bez kropek (za dużo błędów, żeby je rysować). */
  hideDots?: boolean;
}

/** Aktorzy pasa z dwiema taśmami: paski, kreski graczy, oś godzin, kropki-błędy i podpisy z tempami. */
export function tapesActors(set: TapeSet, look: TapeLook, band: Band = BANDS.top, names: [string, string] = [`build ${BUILD_BEFORE}`, `build ${BUILD_AFTER}`]): ActorSpec[] {
  const lay = tapeLayout(set, band);
  const g = look.grow;
  const scale = lay.xOf(1) - lay.xOf(0);
  const len = (h: number): number => Math.max(h * scale * g, 0.001);
  const x0 = lay.xOf(0);
  const kB = set.before.reduce((s, r) => s + r.length, 0);
  const kA = set.after.reduce((s, r) => s + r.length, 0);
  const strip = (key: string, hours: number, y: number, color: 'blue' | 'orange', info: string): BlockItem => ({
    key, pos: [x0 + len(hours) / 2, y, 0], size: [len(hours), 0.5, 0.05], color, opacity: g > 0 ? 0.55 : 0, tags: [key], info,
  });
  const strips: BlockItem[] = [
    strip('przed', set.hoursBefore, lay.yBefore, 'blue', `${names[0]}: ${fmtNum(set.hoursBefore)} h gry, ${set.before.length} graczy`),
    strip('po', set.hoursAfter, lay.yAfter, 'orange', `${names[1]}: ${fmtNum(set.hoursAfter)} h gry, ${set.after.length} graczy`),
  ];
  const dividers: LineSeries[] = [];
  const divide = (key: string, players: number, hours: number, y: number): void => {
    for (let i = 1; i < players; i++) {
      const x = x0 + ((i * hours) / players) * scale * g;
      dividers.push({ key: `${key}${i}`, points: [[x, y - 0.25, 0.03], [x, y + 0.25, 0.03]], color: 'ink', width: 1, opacity: 0.3 * g });
    }
  };
  divide('gb', set.before.length, set.hoursBefore, lay.yBefore);
  divide('ga', set.after.length, set.hoursAfter, lay.yAfter);
  const dots = look.hideDots ? [] : flatDots(set);
  const items: BlockItem[] = dots.map((d, i) => {
    const p = look.pos?.[i] ?? dotPos(lay, d.tape, d.h);
    return { key: `b${i}`, pos: [p[0], p[1], 0.05], size: 0.26, color: 'ink', opacity: Math.min(1, Math.max(0, look.dots * dots.length - i)), tags: ['blad'], info: `błąd, ${fmtFixed(d.h, 1)} h od początku taśmy` };
  });
  const rate = (k: number, h: number): string => fmtFixed(k / h, 2);
  const labels: LabelItem[] = [
    { key: 'przed', pos: [band.x0 + 0.3, lay.yBefore + 0.65, 0], text: `${names[0]}: ${errs(kB)} / ${fmtNum(set.hoursBefore)} h = ${rate(kB, set.hoursBefore)} na h`, style: 'normal', color: 'blue', anchor: 'left', opacity: look.labels, tags: ['przed'] },
    { key: 'po', pos: [band.x0 + 0.3, lay.yAfter + 0.65, 0], text: `${names[1]}: ${errs(kA)} / ${fmtNum(set.hoursAfter)} h = ${rate(kA, set.hoursAfter)} na h`, style: 'normal', color: 'orange', anchor: 'left', opacity: look.labels, tags: ['po'] },
  ];
  return [
    { kind: 'blocks', id: 'tasmy', shape: 'box', items: strips },
    { kind: 'lines', id: 'tasmy-podzialy', series: dividers },
    { kind: 'axis', id: 'tasmy-os', from: [x0, lay.axisY, 0], to: [lay.xOf(lay.maxH), lay.axisY, 0], ticks: axisTicks([0, lay.maxH], 4, (v) => fmtNum(v)), title: 'godziny gry (kreska oddziela graczy)', opacity: g },
    { kind: 'blocks', id: 'bledy', shape: 'sphere', items },
    { kind: 'labels', id: 'tasmy-podpisy', items: labels },
  ];
}

// ───────────────────────────── świat bez efektu (dwumianowy) ─────────────────────────────

const pmfList = (n: number, p0: number, lo: number, hi: number): Array<{ x: number; p: number }> =>
  Array.from({ length: hi - lo + 1 }, (_, i) => ({ x: lo + i, p: pmfAt(lo + i, n, p0) }));

export const NULL_DIST: DiscreteNull = {
  kind: 'discrete',
  name: () => `rozkład dwumianowy (${fmtInt(TOTAL)}; ${fmtNum(SHARE, 1)})`,
  short: () => `dwumianowy (${fmtInt(TOTAL)}; ${fmtNum(SHARE, 1)})`,
  axisTitle: 'błędy w okresie po',
  statLabel: 'błędy po',
  digits: 0,
  center: mirrorCenter(K_AFTER, TOTAL, SHARE),
  showFrom: 'p',
  pmf: () => pmfList(TOTAL, SHARE, 0, BAR_MAX),
  extreme: (x, r) => notHigher(x, r.statistic, TOTAL, SHARE),
};

/** Podglądy przed krokiem „Wartość p”: same słupki albo słupek wyniku. */
const PLAIN: DiscreteNull = { ...NULL_DIST, tails: 'greater', extreme: () => false };
const OBS_ONLY: DiscreteNull = { ...NULL_DIST, tails: 'greater', extreme: (x, r) => x === r.statistic };

/** Kreska oczekiwanych błędów „po” nad słupkami świata bez efektu. */
export function expectedMark(r: TestResult, opacity: number): ActorSpec[] {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const x = f.x(EXPECTED_AFTER);
  return [
    { kind: 'lines', id: 'oczekiwane', series: [{ key: 'oczekiwane', points: [[x, f.axisY, 0.06], [x, f.top + 0.15, 0.06]], color: 'ink', width: 2, dashed: true, opacity, tags: ['oczekiwane'] }] },
    { kind: 'labels', id: 'oczekiwane-podpis', items: [{ key: 'oczekiwane', pos: [x, f.top + 0.45, 0], text: `oczekiwane ${fmtNum(EXPECTED_AFTER, 1)}`, style: 'normal', color: 'ink', anchor: 'center', opacity, tags: ['oczekiwane'] }] },
  ];
}

/** Szanse nad słupkiem wyniku i słupkiem lustrzanym (ostatnim niewyższym po drugiej stronie środka). */
export function chanceLabels(r: TestResult, opacity: number): ActorSpec {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const k = r.statistic;
  const m = mirrorEdge(k, TOTAL, SHARE);
  const items: LabelItem[] = [
    { key: 'sz-obs', pos: [f.x(k) - 0.15, f.axisY + 1.7, 0], text: P4(pmfAt(k, TOTAL, SHARE)), style: 'normal', color: 'accent', anchor: 'right', opacity, tags: ['wynik'] },
    { key: 'sz-lustro', pos: [f.x(Math.max(m, 0)) + 0.15, f.axisY + 1.1, 0], text: P4(pmfAt(Math.max(m, 0), TOTAL, SHARE)), style: 'normal', color: 'accent', anchor: 'left', opacity: m >= 0 ? opacity : 0, tags: ['ogon'] },
  ];
  return { kind: 'labels', id: 'szanse', items };
}

/** Histogram liczb błędów „po” z pierwszych `count` rozsypań (udział rozsypań w skali słupków). */
export function roundsHistogram(r: TestResult, rounds: readonly (readonly number[])[], count: number, opacity: number): ActorSpec {
  const f = nullFrame(NULL_DIST, r, BANDS.bottom);
  const counts = new Array<number>(BAR_MAX + 1).fill(0);
  for (let i = 0; i < Math.min(count, rounds.length); i++) {
    const after = afterCount(rounds[i]);
    if (after <= BAR_MAX) counts[after]++;
  }
  const k = Math.max(1, count);
  const items: BlockItem[] = counts.map((c, x) => {
    const hh = Math.max(f.h(c / k), 0.001);
    return { key: `ro${x}`, pos: [f.x(x), f.axisY + hh / 2, 0.03], size: [0.42, hh, 0.04], color: 'neutral', opacity: c > 0 ? opacity : 0, tags: ['rozsypania'] };
  });
  return { kind: 'blocks', id: 'rozsypania', shape: 'box', items };
}

/** Ile błędów rozsypania pada na krótszą taśmę (czas od `HOURS_BEFORE` w górę). */
export const afterCount = (u: readonly number[]): number => u.filter((x) => x >= HOURS_BEFORE).length;

// ───────────────────────────── pas MIDDLE: iloraz temp na osi logarytmicznej ─────────────────────────────

const RATIO_DOMAIN: [number, number] = [0.5, 8];
const RATIO_TICKS = [0.5, 1, 2, 4, 8];

export function ratioActors(r: TestResult, show: number, band: Band = BANDS.middle): ActorSpec[] {
  const w = band.x1 - band.x0 - 0.6;
  const axisY = band.y0 + 0.9;
  const t = (v: number): number => Math.log(Math.min(RATIO_DOMAIN[1], Math.max(RATIO_DOMAIN[0], v)) / RATIO_DOMAIN[0]) / Math.log(RATIO_DOMAIN[1] / RATIO_DOMAIN[0]);
  const x = (v: number): number => band.x0 + 0.3 + t(v) * w;
  const ratio = r.estimate ?? 1;
  const lo = r.ci?.lower ?? ratio;
  const hi = r.ci?.upper ?? ratio;
  const y = axisY + 0.55;
  const lines: LineSeries[] = [
    { key: 'przedzial', points: [[x(lo), y, 0.05], [x(hi), y, 0.05]], color: 'accent', width: 6, opacity: show, tags: ['przedzial'] },
    { key: 'przedzialL', points: [[x(lo), y - 0.25, 0.05], [x(lo), y + 0.25, 0.05]], color: 'accent', width: 3, opacity: show, tags: ['przedzial'] },
    { key: 'przedzialP', points: [[x(hi), y - 0.25, 0.05], [x(hi), y + 0.25, 0.05]], color: 'accent', width: 3, opacity: show, tags: ['przedzial'] },
    { key: 'jeden', points: [[x(1), axisY, 0.05], [x(1), axisY + 1.0, 0.05]], color: 'ink', width: 2, dashed: true, opacity: show, tags: ['jeden'] },
  ];
  const point: BlockItem = { key: 'iloraz', pos: [x(ratio), y, 0.08], size: 0.34, color: 'accent', opacity: show, tags: ['wynik'], info: `iloraz temp ${fmtFixed(ratio, 2)}` };
  const labels: LabelItem[] = [
    { key: 'iloraz', pos: [band.x0 + 0.3, axisY + 2.1, 0], text: `iloraz temp ${fmtFixed(ratio, 2)}, przedział ${fmtNum(r.ci ? r.ci.level * 100 : 95, 0)}%: ${fmtFixed(lo, 2)} … ${fmtFixed(hi, 2)}`, style: 'normal', color: 'accent', anchor: 'left', opacity: show, tags: ['przedzial'] },
    { key: 'jeden', pos: [x(1), axisY + 1.3, 0], text: 'bez zmiany', style: 'normal', color: 'ink', anchor: 'center', opacity: show, tags: ['jeden'] },
  ];
  return [
    { kind: 'axis', id: 'iloraz-os', from: [x(RATIO_DOMAIN[0]), axisY, 0], to: [x(RATIO_DOMAIN[1]), axisY, 0], ticks: RATIO_TICKS.map((v) => ({ t: t(v), label: fmtNum(v, 1) })), title: 'iloraz temp (skala logarytmiczna)', opacity: show },
    { kind: 'lines', id: 'iloraz-linie', series: lines },
    { kind: 'blocks', id: 'iloraz-punkt', shape: 'sphere', items: [point] },
    { kind: 'labels', id: 'iloraz-podpisy', items: labels },
  ];
}

// ───────────────────────────── kluczowy obraz kroków ─────────────────────────────

export type NullMode = 'none' | 'plain' | 'obs';

export interface Look {
  grow: number;
  dots: number;
  labels: number;
  pos?: ReadonlyArray<readonly [number, number]>;
  ratio: number;
  nullMode: NullMode;
  nullOpacity: number;
  expected: number;
  chances: number;
  /** Ile rozsypań ma histogram i jak mocno jest widoczny. */
  hist: number;
  histOpacity: number;
  countText: string;
  countShow: number;
}

const roundsSummary = (rounds: readonly (readonly number[])[]): string => {
  if (rounds.length === 0) return '';
  const counts = rounds.map(afterCount);
  const lo = Math.min(...counts);
  const hi = Math.max(...counts);
  return `${fmtCount(rounds.length, 'rozsypanie', 'rozsypania', 'rozsypań')}: na taśmie po ${lo === hi ? fmtInt(lo) : `od ${fmtInt(lo)} do ${fmtInt(hi)}`} z ${fmtInt(TOTAL)} błędów`;
};

export function lookOf(c: C): Look {
  const rounds = c.extra?.rounds ?? [];
  const sprinkled = c.reached('swiat') && !c.reached('p');
  return {
    grow: c.reached('dane') ? 1 : 0,
    dots: c.reached('dane') ? 1 : 0,
    labels: c.reached('dane') ? 1 : 0,
    ratio: c.reached('efekt') ? 1 : 0,
    nullMode: c.reached('p') ? 'none' : c.reached('miara') ? 'obs' : c.reached('swiat') ? 'plain' : 'none',
    nullOpacity: 1,
    expected: c.reached('swiat') && !c.reached('symulacja') ? 1 : 0,
    chances: c.reached('p') && !c.reached('symulacja') ? 1 : 0,
    hist: rounds.length,
    histOpacity: sprinkled ? 0.6 : 0,
    countText: roundsSummary(rounds),
    countShow: sprinkled ? 1 : 0,
  };
}

/** Aktorzy sceny autora. Do kroku „Wartość p” świat bez efektu rysujemy sami (podglądy), potem szablon. */
export function keyImage(c: C, look: Look = lookOf(c), rounds: readonly (readonly number[])[] = c.extra?.rounds ?? []): ActorSpec[] {
  const r = c.result;
  const actors: ActorSpec[] = [
    ...tapesActors(tapeSetOf(c.data), { grow: look.grow, dots: look.dots, labels: look.labels, ...(look.pos ? { pos: look.pos } : {}) }),
    ...ratioActors(r, look.ratio),
    { kind: 'labels', id: 'rozsypania-podpis', items: [{ key: 'rozsyp', pos: [BANDS.middle.x0 + 0.3, BANDS.middle.y0 + 2.0, 0], text: look.countText || `rozsypujemy ${fmtInt(TOTAL)} błędów po obu taśmach`, style: 'normal', color: 'ink', anchor: 'left', opacity: look.countShow, tags: ['blad'] }] },
  ];
  const spec = look.nullMode === 'plain' ? PLAIN : look.nullMode === 'obs' ? OBS_ONLY : null;
  if (spec) actors.push(...nullActors(spec, r, BANDS.bottom, { showP: false, opacity: Math.max(0.001, look.nullOpacity) }));
  actors.push(...expectedMark(r, look.expected), chanceLabels(r, look.chances), roundsHistogram(r, rounds, look.hist, look.histOpacity));
  return actors;
}

/** Klatka animacji kroku „Dane”: taśmy się rozwijają, potem pojawiają się kropki-błędy i podpisy z tempami. */
export function dataFrame(prev: C, t: number): ActorSpec[] {
  return keyImage(prev, { ...lookOf(prev), grow: ease(phase(t, 0, 0.4)), dots: phase(t, 0.4, 0.85), labels: phase(t, 0.8, 1) });
}

/** Położenie kropki z rozsypania: chwila `u` w całym czasie gry, pierwsze HOURS_BEFORE godzin to taśma „przed”. */
const placeU = (lay: TapeLayout, u: number): [number, number] => (u < HOURS_BEFORE ? dotPos(lay, 0, u) : dotPos(lay, 1, u - HOURS_BEFORE));

/** Ułamek animacji, w którym trwa rozsypywanie; reszta to powrót kropek na swoje miejsca. */
const SPRINKLE_PART = 0.9;
const MOVE_PART = 0.65;

/** Klatka animacji kroku „Świat bez efektu”: kropki-błędy rozsypują się kilka razy po obu taśmach, potem wracają na swoje miejsca. */
export function sprinkleFrame(prev: C, next: C, t: number): ActorSpec[] {
  const rounds = next.extra?.rounds ?? [];
  const set = tapeSetOf(prev.data);
  const lay = tapeLayout(set, BANDS.top);
  const real = flatDots(set).map((d) => dotPos(lay, d.tape, d.h));
  const spots = (u: readonly number[]): Array<[number, number]> => u.map((x) => placeU(lay, x));
  const mix = (a: ReadonlyArray<readonly [number, number]>, b: ReadonlyArray<readonly [number, number]>, p: number): Array<[number, number]> => a.map((q, i) => [lerp(q[0], b[i][0], p), lerp(q[1], b[i][1], p)]);
  const R = rounds.length;
  let pos: Array<[number, number]> = real.map((q) => [q[0], q[1]]);
  let finished = 0;
  if (R > 0) {
    if (t < SPRINKLE_PART) {
      const tr = (t / SPRINKLE_PART) * R;
      const r = Math.min(R - 1, Math.floor(tr));
      const f = tr - r;
      pos = mix(r === 0 ? real : spots(rounds[r - 1]), spots(rounds[r]), ease(phase(f, 0, MOVE_PART)));
      finished = r + (f >= MOVE_PART ? 1 : 0);
    } else {
      pos = mix(spots(rounds[R - 1]), real, ease(phase(t, SPRINKLE_PART, 1)));
      finished = R;
    }
  }
  const back = phase(t, SPRINKLE_PART, 1);
  const text = finished === 0 ? `rozsypujemy ${fmtInt(TOTAL)} błędów po obu taśmach` : `rozsypanie ${fmtInt(finished)} z ${fmtInt(R)}: ${fmtInt(afterCount(rounds[finished - 1]))} błędów na taśmie po`;
  const look: Look = {
    ...lookOf(prev),
    pos,
    nullMode: 'plain',
    nullOpacity: phase(t, 0, 0.1),
    expected: phase(t, 0, 0.1),
    hist: finished,
    histOpacity: 1 - 0.4 * back,
    countText: text,
    countShow: 1,
  };
  return keyImage(prev, look, rounds);
}

// ───────────────────────────── słupki dla piaskownicy, pułapek i zadań ─────────────────────────────

export interface SplitOptions {
  /** Suma błędów w obu okresach. */
  n: number;
  /** Udział czasu „po” w całym czasie gry. */
  p0: number;
  /** Błędy w okresie „po”. */
  k: number;
  band: Band;
  showP?: boolean;
  axisTitle?: string;
}

/** Zakres słupków do narysowania: bez słupków niewidocznych (poniżej milionowej części najwyższego), z wynikiem k. */
export function barWindow(n: number, p0: number, k: number): [number, number] {
  const mode = Math.min(n, Math.floor((n + 1) * p0));
  const peak = pmfAt(mode, n, p0);
  let lo = mode;
  let hi = mode;
  while (lo > 0 && pmfAt(lo - 1, n, p0) >= peak * 1e-6) lo--;
  while (hi < n && pmfAt(hi + 1, n, p0) >= peak * 1e-6) hi++;
  const wide: [number, number] = [Math.min(lo, k), Math.max(hi, k)];
  return wide[1] - wide[0] <= 400 ? wide : [lo, hi];
}

function splitSpec(o: SplitOptions): { spec: DiscreteNull; r: TestResult } {
  const { n, p0, k } = o;
  const [lo, hi] = barWindow(n, p0, k);
  const spec: DiscreteNull = {
    kind: 'discrete',
    name: () => `rozkład dwumianowy (${fmtInt(n)}; ${fmtNum(p0, 2)})`,
    axisTitle: o.axisTitle ?? 'błędy w okresie po',
    statLabel: 'błędy po',
    digits: 0,
    tails: 'two-sided',
    center: mirrorCenter(k, n, p0),
    pmf: () => pmfList(n, p0, lo, hi),
    extreme: (x) => notHigher(x, k, n, p0),
  };
  const r = makeResult({ test: 'split', name: 'podział błędów', statistic: k, statisticName: 'błędy po', pValue: pValueSplit(k, n, p0) });
  return { spec, r };
}

/** Słupki rozkładu dwumianowego (suma `n`, udział `p0`) z zapalonymi słupkami „nie wyższymi niż wynik” i kreską wyniku k. */
export function splitBars(o: SplitOptions): ActorSpec[] {
  const { spec, r } = splitSpec(o);
  return nullActors(spec, r, o.band, { showP: o.showP ?? true });
}

/** Geometria tych samych słupków (oś, wysokość szansy). */
export function splitFrame(o: SplitOptions) {
  const { spec, r } = splitSpec(o);
  return nullFrame(spec, r, o.band);
}
