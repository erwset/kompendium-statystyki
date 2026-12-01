/**
 * Lekcja 1.4 — piaskownica: zestaw z lekcji (Hol, z ruchomym ostatnim klockiem) albo generator świata
 * (czas klatki z długim ogonem lub czas ładowania), liczba sesji 5–1000, dzielnik „liczba” albo „liczba − 1”.
 * Do 10 sesji widać kwadraty na osi, powyżej — histogram z przedziałami średnia ± odchylenie i p25–p75.
 * Odczyty i wzory liczone z tych samych liczb, które są pokazane (pola i sumy do dwóch miejsc).
 */
import { fmtInt } from '../../engine/format';
import type { Demo, FormulaTerm, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { ERR_INDEX, HOL, STREAM_SB, drawFrameTimes, drawLoadTimes, spreadOf, type Spread } from './model';
import { STEPS_VIEW, baseLane, fx, histogramScene, lanesScene, sesji, withUnit, type Track } from './scene';

export const N_VALUES = [5, 10, 20, 50, 100, 200, 500, 1000];
/** Do tylu sesji scena pokazuje kwadraty. */
export const SQUARES_MAX = 10;

export type Source = 'lekcja' | 'generator';
export type Metric = 'klatka' | 'ladowanie';

export interface SandboxState {
  source: Source;
  metric: Metric;
  ddof: 0 | 1;
  values: number[];
  unit: string;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const round2 = (x: number): number => Math.round(x * 100) / 100;
const V = STEPS_VIEW;

/** Liczby pokazane w odczytach i wzorach: każda kolejna liczona z poprzedniej, już zaokrąglonej. */
export interface Shown {
  s: Spread;
  divisor: number;
  sumSq: number;
  variance: number;
  sd: number;
}
export function shownOf(st: SandboxState): Shown {
  const s = spreadOf(st.values, st.ddof);
  const divisor = s.n - st.ddof;
  const sumSq = round2(s.sumSq);
  const variance = round2(sumSq / divisor);
  return { s, divisor, sumSq, variance, sd: round2(Math.sqrt(variance)) };
}

const term = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: fx(value), ...(tag ? { tag } : {}) });

function squaresTrack(s: Spread, unit: string): Track {
  const d0 = Math.max(0, 5 * Math.floor((s.min - 1) / 5));
  const d1 = Math.max(d0 + 20, 5 * Math.ceil((s.max + 1) / 5));
  return { d0, d1, x0: -7, x1: 9.6, unit };
}

function view(st: SandboxState): SceneSpec {
  const sh = shownOf(st);
  const s = sh.s;
  const u = st.unit;
  if (s.n <= SQUARES_MAX) {
    const tr = squaresTrack(s, u);
    const name = st.source === 'lekcja' ? 'Hol' : sesji(s.n);
    const lane = { ...baseLane('sb', name, st.values, -7.5), meanVis: 1, grow: 1, areaLabels: 1, sdSeg: 1, ddof: st.ddof, orange: st.values.map((_, i) => st.source === 'lekcja' && i === ERR_INDEX) };
    return lanesScene([lane], {
      track: tr,
      view: V,
      stackAt: tr.d1,
      caption: `Kwadraty na odcinkach od klocka do średniej, pola w ${u}². Gruby niebieski odcinek: średnia ± odchylenie (dzielone przez ${st.ddof === 0 ? 'liczbę sesji' : 'liczbę sesji − 1'}).${st.source === 'lekcja' ? ' Pomarańczowy klocek przesuwa suwak.' : ''}`,
    });
  }
  const tr: Track = st.metric === 'klatka' ? { d0: 10, d1: 40, x0: -7, x1: 9.6, unit: u } : { d0: 0, d1: 20, x0: -7, x1: 9.6, unit: u };
  const above = s.values.filter((v) => v > tr.d1).length;
  return histogramScene(
    s.values,
    {
      view: V,
      track: tr,
      y0: -6.5,
      y1: 8.6,
      bins: 30,
      title: `${sesji(s.n)} z generatora: ${st.metric === 'klatka' ? 'czas klatki' : 'czas ładowania'}`,
      intervals: [
        { key: 'odchylenie', lo: s.mean - sh.sd, hi: s.mean + sh.sd, label: `średnia ± odchylenie: od ${fx(s.mean - sh.sd)} do ${withUnit(s.mean + sh.sd, u)}`, color: 'blue' },
        { key: 'iqr', lo: s.q1, hi: s.q3, label: `od p25 do p75: od ${fx(s.q1)} do ${withUnit(s.q3, u)}`, color: 'ink', dashed: true },
      ],
      mean: s.mean,
      meanLabel: `średnia ${withUnit(s.mean, u)}`,
      axisTitle: st.metric === 'klatka' ? 'czas klatki (ms)' : 'czas ładowania (s)',
    },
    `Słupki: liczba sesji w koszykach.${above > 0 ? ` Ostatni słupek zbiera też ${sesji(above)} powyżej ${withUnit(tr.d1, u)}.` : ''} Niebieska klamra: średnia ± odchylenie, przerywana: od p25 do p75.`,
  );
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba sesji (generator)', kind: 'slider', default: N_VALUES[0], values: N_VALUES, scale: 'log', format: (v) => fmtInt(v), help: 'Działa przy źródle „generator”. Zestaw z lekcji ma zawsze tyle sesji co Hol.' },
    { id: 'blok', label: 'Położenie wybranego klocka (ms)', kind: 'slider', default: HOL[ERR_INDEX], min: 5, max: 60, step: 1, format: (v) => `${fmtInt(v)} ms`, help: 'Działa przy zestawie z lekcji: przesuwa ostatnią sesję Holu (pomarańczowy klocek).' },
    {
      id: 'zrodlo',
      label: 'Skąd sesje',
      kind: 'choice',
      default: 'lekcja',
      options: [
        { value: 'lekcja', label: `zestaw z lekcji (Hol, ${sesji(HOL.length)})` },
        { value: 'generator', label: 'generator świata' },
      ],
    },
    {
      id: 'metryka',
      label: 'Co mierzymy (generator)',
      kind: 'choice',
      default: 'klatka',
      options: [
        { value: 'klatka', label: 'czas klatki (ms)' },
        { value: 'ladowanie', label: 'czas ładowania (s)' },
      ],
    },
    {
      id: 'dzielnik',
      label: 'Wariancję dzielimy przez',
      kind: 'choice',
      default: 'n',
      options: [
        { value: 'n', label: 'liczbę sesji (jak w lekcji)' },
        { value: 'n1', label: 'liczbę sesji − 1 (lekcja 1.5)' },
      ],
    },
  ],
  intro: `Przesuń pomarańczowy klocek daleko w prawo i patrz, które odczyty rosną, a które stoją. Potem przełącz na generator i czasy ładowania: przy ${sesjachText(N_VALUES.at(-1)!)} przedział średnia ± odchylenie i przedział od p25 do p75 wyraźnie się rozjeżdżają, bo długi ogon ciągnie średnią i odchylenie. Przełącznik dzielnika zmienia wyraźnie wynik tylko przy kilku sesjach.`,
  init(env) {
    const source: Source = env.params.zrodlo === 'generator' ? 'generator' : 'lekcja';
    const metric: Metric = source === 'generator' && env.params.metryka === 'ladowanie' ? 'ladowanie' : 'klatka';
    const ddof: 0 | 1 = env.params.dzielnik === 'n1' ? 1 : 0;
    const n = num(env.params.n, N_VALUES[0]);
    const blok = num(env.params.blok, HOL[ERR_INDEX]);
    const values = source === 'lekcja' ? HOL.map((v, i) => (i === ERR_INDEX ? blok : v)) : metric === 'klatka' ? drawFrameTimes(env.rng(STREAM_SB), n) : drawLoadTimes(env.rng(STREAM_SB), n);
    return { source, metric, ddof, values, unit: metric === 'klatka' ? 'ms' : 's' };
  },
  view,
  readouts(st): Readout[] {
    const sh = shownOf(st);
    const s = sh.s;
    const u = st.unit;
    return [
      { label: 'liczba sesji', text: fmtInt(s.n), value: s.n },
      { label: `średnia (${u})`, text: fx(s.mean), value: s.mean, tag: 'srednia' },
      { label: `rozstęp (${u})`, text: fx(s.range), value: s.range, tag: 'rozstep' },
      { label: `wariancja (${u}²)`, text: fx(sh.variance), value: sh.variance, tag: 'kwadraty' },
      { label: `odchylenie standardowe (${u})`, text: fx(sh.sd), value: sh.sd, tag: 'odchylenie', strong: true },
      { label: `IQR (${u})`, text: fx(s.iqr), value: s.iqr, tag: 'iqr', strong: true },
      { label: `MAD (${u})`, text: fx(s.mad), value: s.mad, tag: 'mad' },
    ];
  },
  formulas(st): LiveFormula[] {
    const sh = shownOf(st);
    const s = sh.s;
    const div: FormulaTerm = { label: st.ddof === 0 ? 'liczba sesji' : 'liczba sesji − 1', value: sh.divisor, text: fmtInt(sh.divisor), tag: 'sesje' };
    return [
      { result: term('rozstęp', s.range, 'rozstep'), expr: [term('największa wartość', s.max), '−', term('najmniejsza wartość', s.min)] },
      { result: term('wariancja', sh.variance, 'kwadraty'), expr: [term('suma kwadratów odchyleń', sh.sumSq, 'kwadraty'), '/', div] },
      { result: term('odchylenie standardowe', sh.sd, 'odchylenie'), expr: ['pierwiastek z (', term('wariancja', sh.variance, 'kwadraty'), ')'] },
      { result: term('IQR', round2(round2(s.q3) - round2(s.q1)), 'iqr'), expr: [term('p75', round2(s.q3), 'iqr'), '−', term('p25', round2(s.q1), 'iqr')] },
    ];
  },
};

function sesjachText(n: number): string {
  return `${fmtInt(n)} sesjach`;
}
