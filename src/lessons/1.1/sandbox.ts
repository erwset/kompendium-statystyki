/**
 * Lekcja 1.1 — piaskownica: sesje z generatora Stacji (długości logarytmiczno-normalne, mediana 12 min) na belce,
 * sesja dodatkowa i przesunięcie najdłuższej sesji. Odczyty i wzory liczone z bieżących wartości.
 * Pierwsze sesje nie zależą od suwaka liczby sesji (bierzemy początek jednej listy 50 długości).
 */
import { fmtFixed, fmtInt, fmtNum, fmtSigned, NO_VALUE } from '../../engine/format';
import { DEFAULT_BEFORE_AFTER } from '../../world';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { AXIS_SANDBOX, AXIS_SMALL, SANDBOX, STREAM_SANDBOX, axisFor, countBelow, drawDurations, meanOf, round2, runningMeans, total } from './model';
import { BLOCK, CAM_FRONT, beamScene, minTxt, sesjachMsc, sesji, valTxt } from './scene';

export interface SandboxState {
  n: number;
  extra: number;
  add: boolean;
  shift: number;
  /** Wszystkie 50 długości z generatora (min); na belce stoi pierwszych n. */
  pool: number[];
}

/** Najkrótsza możliwa sesja (min). */
export const SESSION_MIN = 0.1;

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Indeks najdłuższej z pierwszych n sesji (przy remisie — pierwsza z nich). */
export function longestIndex(xs: readonly number[]): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] > xs[best]) best = i;
  return best;
}

/** Sesje na belce bez dodatkowej: pierwsze n z listy, najdłuższa przesunięta (nie krócej niż 0,1 min). */
export function baseValues(s: SandboxState): number[] {
  const xs = s.pool.slice(0, s.n);
  const k = longestIndex(xs);
  return xs.map((v, i) => (i === k ? Math.max(SESSION_MIN, Math.round((v + s.shift) * 10) / 10) : v));
}

/** Rzeczywiste przesunięcie najdłuższej sesji (mniejsze od suwaka, gdy sesja doszła do 0,1 min). */
export function actualShift(s: SandboxState): number {
  const xs = s.pool.slice(0, s.n);
  const k = longestIndex(xs);
  return Math.round((baseValues(s)[k] - xs[k]) * 10) / 10;
}

export const shownValues = (s: SandboxState): number[] => (s.add ? [...baseValues(s), s.extra] : baseValues(s));

/** Zmiana średniej po dołożeniu sesji dodatkowej, liczona z pokazanej (zaokrąglonej) starej średniej. */
export function addChange(base: readonly number[], extra: number): { old: number; change: number } {
  const old = round2(meanOf(base));
  return { old, change: (extra - old) / (base.length + 1) };
}

function view(s: SandboxState): SceneSpec {
  const base = baseValues(s);
  const values = shownValues(s);
  const k = longestIndex(base);
  const m = meanOf(values);
  const D = axisFor(Math.max(...values), AXIS_SANDBOX);
  const size = s.n > 20 ? 0.5 : BLOCK;
  return beamScene({
    values,
    D,
    fulcrum: m,
    fulcrumOpacity: 1,
    tilt: 0,
    posts: 0,
    orange: (i) => (i === k && s.shift !== 0) || (s.add && i === s.n),
    showValues: D === AXIS_SMALL && values.length <= 12,
    size,
    footer: s.add ? `${sesji(s.n)} z generatora i sesja dodatkowa` : `${sesji(s.n)} z generatora`,
    fulcrumText: `średnia: ${minTxt(m)}`,
    trail: { means: runningMeans(values), count: values.length, cap: values.length, labels: 'none' },
    camera: CAM_FRONT,
    caption: 'Niebieskie klocki: sesje z generatora. Pomarańczowe: sesja dodatkowa i przesunięta najdłuższa sesja. W głębi ślad średniej po kolejnych sesjach.',
  });
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: SANDBOX.nDefault, min: SANDBOX.nMin, max: SANDBOX.nMax, step: 1, format: (v) => fmtInt(v) },
    { id: 'extra', label: 'Długość sesji dodatkowej', kind: 'slider', default: SANDBOX.extraDefault, min: 0, max: SANDBOX.extraMax, step: SANDBOX.extraStep, format: (v) => `${fmtInt(v)} min` },
    { id: 'add', label: 'Dołóż sesję dodatkową', kind: 'toggle', default: false },
    { id: 'shift', label: 'Przesunięcie najdłuższej sesji', kind: 'slider', default: 0, min: SANDBOX.shiftMin, max: SANDBOX.shiftMax, step: 1, format: (v) => `${fmtSigned(v, 0)} min` },
  ],
  intro: `Sesje z generatora Stacji: długości z długim ogonem, połowa krótsza niż ${fmtInt(DEFAULT_BEFORE_AFTER.durationMedianMin)} min. Sprawdź: o ile przesuwa średnią sesja ${fmtInt(SANDBOX.extraDefault)} min przy ${sesjachMsc(SANDBOX.nDefault)}, a o ile przy ${sesjachMsc(SANDBOX.nMax)}; ile sesji zostaje krótszych od średniej po dołożeniu bardzo długiej; co robi z podparciem przesunięcie najdłuższej sesji.`,
  init(env) {
    const n = Math.round(Math.min(SANDBOX.nMax, Math.max(SANDBOX.nMin, num(env.params.n, SANDBOX.nDefault))));
    return {
      n,
      extra: num(env.params.extra, SANDBOX.extraDefault),
      add: env.params.add === true,
      shift: Math.round(num(env.params.shift, 0)),
      pool: drawDurations(SANDBOX.nMax, env.rng(STREAM_SANDBOX)),
    };
  },
  view: (s) => view(s),
  readouts(s): Readout[] {
    const values = shownValues(s);
    const T = total(values);
    const m = meanOf(values);
    const below = countBelow(values, m);
    const base = baseValues(s);
    const { change } = addChange(base, s.extra);
    const real = actualShift(s);
    const clipped: Readout[] =
      Math.abs(real - s.shift) > 1e-9
        ? [{ label: 'rzeczywiste przesunięcie najdłuższej sesji', text: `${fmtSigned(real, 1)} min (sesja nie może trwać krócej niż ${fmtNum(SESSION_MIN, 1)} min)`, value: real }]
        : [];
    return [
      { label: 'suma długości (min)', text: valTxt(T), value: T, tag: 'sesje' },
      { label: 'liczba sesji', text: fmtInt(values.length), value: values.length, tag: 'sesje' },
      { label: 'średnia (min)', text: fmtNum(m, 2), value: m, tag: 'srednia', strong: true },
      { label: 'sesje krótsze od średniej', text: `${fmtInt(below)} z ${fmtInt(values.length)}` },
      s.add
        ? { label: 'przesunięcie średniej po dołożeniu (min)', text: fmtSigned(change, 2), value: change }
        : { label: 'przesunięcie średniej po dołożeniu', text: `${NO_VALUE} (włącz „Dołóż sesję dodatkową”)` },
      ...clipped,
    ];
  },
  formulas(s): LiveFormula[] {
    const values = shownValues(s);
    const T = total(values);
    const base = baseValues(s);
    const { old, change } = addChange(base, s.extra);
    const full = addChange(s.pool, s.extra);
    const out: LiveFormula[] = [
      {
        result: { label: 'średnia', value: T / values.length, text: fmtNum(T / values.length, 2), tag: 'srednia' },
        expr: [{ label: 'suma długości', value: T, text: valTxt(T), tag: 'sesje' }, '/', { label: 'liczba sesji', value: values.length, text: fmtInt(values.length), tag: 'sesje' }],
      },
      {
        result: { label: 'zmiana średniej po dołożeniu', value: change, text: fmtNum(change, 2) },
        expr: [
          '(',
          { label: 'wartość dodatkowa', value: s.extra, text: fmtInt(s.extra), tag: s.add ? `s${s.n + 1}` : undefined },
          '−',
          { label: 'stara średnia', value: old, text: fmtNum(old, 2) },
          ')',
          '/',
          { label: 'nowa liczba', value: base.length + 1, text: fmtInt(base.length + 1) },
        ],
        note: `Przy ${sesjachMsc(SANDBOX.nMax)} z tego samego generatora ta sama sesja przesunęłaby średnią o ${fmtFixed(full.change, 2)} min: jej odległość od średniej dzielimy przez ${fmtInt(SANDBOX.nMax + 1)}.${s.add ? '' : ' Włącz „Dołóż sesję dodatkową”, żeby zobaczyć ją na belce.'}`,
      },
    ];
    return out;
  },
};
