/**
 * Lekcja 6.11 — piaskownica: trzy rodziny rozkładów, dane losowane z prawdziwego rozkładu (żywe, bez przeskalowania),
 * dopasowanie metodą momentów i największą wiarygodnością obok prawdy, szansa przekroczenia progu z obu dopasowań.
 * Log-normalny dotyczy czasu ładowania (s), żeby wartość odstająca i próg miały te same jednostki co przy doczytach.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import type { ContinuousDistribution } from '../../stats/dist';
import { LOAD_MEAN, LOAD_SD, STREAM_SANDBOX, distOf, fitMle, fitMoments, roundTo, withValue, type Family, type Fit } from './model';
import { L_STEPS, histPeak, niceMax, pct1, scene, table, term } from './scene';

export const SANDBOX_N: readonly number[] = [10, 20, 50, 100, 200, 500, 1000];
/** Próg „długiego” wyniku: 5 s dla czasów, 0,9 dla udziałów. */
export const SANDBOX_THRESHOLD: Record<Family, number> = { gamma: 5, lognormal: 5, beta: 0.9 };

const NAMES: Record<Family, { p1: string; p2: string; unit2: string; title: string }> = {
  gamma: { p1: 'kształt', p2: 'skala', unit2: ' s', title: 'czas doczytu (s)' },
  beta: { p1: 'a', p2: 'b', unit2: '', title: 'udział ukończonych zadań' },
  lognormal: { p1: 'rozrzut log.', p2: 'mediana', unit2: ' s', title: 'czas ładowania (s)' },
};

export interface SandboxState {
  family: Family;
  n: number;
  truth: Fit;
  data: Float64Array;
  outlier: number | null;
  mom: Fit;
  mle: Fit;
}

const familyOf = (v: unknown): Family => (v === 'beta' || v === 'lognormal' ? v : 'gamma');
const num = (v: unknown, d: number): number => (Number.isFinite(Number(v)) ? Number(v) : d);

function init(env: Env): SandboxState {
  const p = env.params;
  const family = familyOf(p.rozklad);
  const n = SANDBOX_N.includes(Number(p.n)) ? Number(p.n) : 50;
  const truth: Fit =
    family === 'gamma'
      ? { family, p1: num(p.ksztalt, 3), p2: num(p.skala, 0.8), ok: true }
      : family === 'beta'
        ? { family, p1: num(p.a, 3), p2: num(p.b, 2), ok: true }
        : { family, p1: num(p.sigma, 0.4), p2: num(p.mediana, 3), ok: true };
  let data = (distOf(truth) as ContinuousDistribution).sampleMany(env.rng(STREAM_SANDBOX).fork(), n);
  if (family === 'beta') data = data.map((x) => Math.min(1 - 1e-9, Math.max(1e-9, x)));
  const outlier = family !== 'beta' && p.odstajacy === true ? num(p.wielkosc, 25) : null;
  const all = outlier === null ? data : withValue(data, outlier);
  return { family, n, truth, data, outlier, mom: fitMoments(family, all), mle: fitMle(family, all) };
}

function axisOf(s: SandboxState): [number, number] {
  if (s.family === 'beta') return [0, 1];
  const top = Math.max(2, Math.ceil((distOf(s.truth) as ContinuousDistribution).quantile(0.995)));
  return [0, top];
}

const paramText = (f: Fit): string => (f.ok ? `${NAMES[f.family].p1} ${fmtFixed(f.p1, 2)}, ${NAMES[f.family].p2} ${fmtFixed(f.p2, 2)}${NAMES[f.family].unit2}` : 'parametry niemożliwe');
const over = (f: Fit, t: number): number => {
  const d = distOf(f);
  return d ? d.sf(t) : NaN;
};

function view(s: SandboxState): SceneSpec {
  const axis = axisOf(s);
  const bin = s.family === 'beta' ? 0.05 : axis[1] / 40;
  const inAxis = s.outlier !== null && s.outlier <= axis[1];
  const data = inAxis ? withValue(s.data, s.outlier as number) : s.data;
  const outlier = s.outlier !== null && !inAxis ? s.outlier : null;
  const truth = distOf(s.truth) as ContinuousDistribution;
  const peak = histPeak(data, axis, bin, data.length + (outlier === null ? 0 : 1));
  let tp = 0;
  for (let i = 1; i < 200; i++) tp = Math.max(tp, truth.pdf(axis[0] + ((axis[1] - axis[0]) * i) / 200));
  const yMax = niceMax(Math.max(peak, Math.min(tp, 2.5 * peak)));
  const all = s.outlier === null ? s.data : withValue(s.data, s.outlier);
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  const v = all.reduce((a, b) => a + (b - mean) ** 2, 0) / all.length;
  const dd = s.family === 'beta' ? 3 : 2;
  const md = distOf(s.mom);
  const ld = distOf(s.mle);
  const cell = (x: number | undefined, strong = false): { text: string; strong?: boolean } => ({ text: x === undefined || !Number.isFinite(x) ? '—' : fmtFixed(x, dd), strong });
  const same = (x: number | undefined, y: number): boolean => x !== undefined && fmtFixed(x, dd) === fmtFixed(y, dd);
  return scene(L_STEPS, {
    kind: s.family === 'beta' ? 'udzial' : 'czas',
    data,
    axis,
    bin,
    axisTitle: NAMES[s.family].title,
    outlier,
    curves: { prawda: truth, mle: ld, fit: md },
    yMax,
    table: table('Dane i dopasowania', ['dane', 'momenty', 'wiarygodność'], [
      { header: 'średnia', cells: [cell(mean), cell(md?.mean, same(md?.mean, mean)), cell(ld?.mean, same(ld?.mean, mean))] },
      { header: 'wariancja', cells: [cell(v), cell(md?.variance, same(md?.variance, v)), cell(ld?.variance, same(ld?.variance, v))] },
    ]),
    caption: `${fmtInt(s.n)} wartości z prawdziwego rozkładu${s.outlier === null ? '' : ` i jedna odstająca (${fmtFixed(s.outlier, 0)} s)`}. Pomarańczowa: momenty, szara przerywana: wiarygodność, cienka przerywana: prawda.`,
  });
}

function readouts(s: SandboxState): Readout[] {
  const t = SANDBOX_THRESHOLD[s.family];
  const tt = s.family === 'beta' ? fmtFixed(t, 1) : `${fmtInt(t)} s`;
  const r = (label: string, x: number, tag?: string): Readout =>
    Number.isFinite(x) ? { label, text: pct1(x), value: roundTo(100 * x, 1) / 100, ...(tag ? { tag } : {}) } : { label, text: '—' };
  return [
    { label: 'prawda', text: paramText(s.truth), tag: 'prawda' },
    { label: 'metoda momentów', text: paramText(s.mom), tag: 'krzywa', strong: !s.mom.ok },
    { label: 'największa wiarygodność', text: paramText(s.mle), tag: 'mle' },
    r(`szansa > ${tt}: prawda`, over(s.truth, t), 'prawda'),
    r(`szansa > ${tt}: momenty`, over(s.mom, t), 'krzywa'),
    r(`szansa > ${tt}: wiarygodność`, over(s.mle, t), 'mle'),
  ];
}

function formulas(s: SandboxState): LiveFormula[] {
  const all = s.outlier === null ? s.data : withValue(s.data, s.outlier);
  const m = roundTo(all.reduce((a, b) => a + b, 0) / all.length, 3);
  const mt = all.reduce((a, b) => a + b, 0) / all.length;
  const v = roundTo(all.reduce((a, b) => a + (b - mt) ** 2, 0) / all.length, 3);
  const M = term('średnia', m, fmtFixed(m, 3), 'dane');
  const V = term('wariancja', v, fmtFixed(v, 3), 'dane');
  const one = term('1', 1, '1');
  if (!(v > 0)) return [];
  if (s.family === 'gamma') {
    return [
      { result: term('skala (s)', v / m, fmtFixed(v / m, 2), 'krzywa'), expr: [V, '/', M] },
      { result: term('kształt', (m * m) / v, fmtFixed((m * m) / v, 2), 'krzywa'), expr: [M, '×', M, '/', V] },
    ];
  }
  if (s.family === 'beta') {
    const c = (m * (1 - m)) / v - 1;
    const C = term('(a + b)', roundTo(c, 2), fmtFixed(c, 2), 'krzywa');
    const Q1 = term('(1 − średnia)', roundTo(1 - m, 3), fmtFixed(1 - m, 3), 'dane');
    return [
      { result: term('wspólny czynnik a + b', c, fmtFixed(c, 2), 'krzywa'), expr: [M, '×', Q1, '/', V, '−', one], note: c > 0 ? undefined : 'Wspólny czynnik nie jest dodatni — beta o takiej średniej i wariancji nie istnieje.' },
      ...(c > 0
        ? [
            { result: term('a', m * roundTo(c, 2), fmtFixed(m * roundTo(c, 2), 2), 'krzywa'), expr: [M, '×', C] },
            { result: term('b', (1 - m) * roundTo(c, 2), fmtFixed((1 - m) * roundTo(c, 2), 2), 'krzywa'), expr: [Q1, '×', C] },
          ]
        : []),
    ];
  }
  const q = v / (m * m);
  const Q = term('wariancja / średnia²', roundTo(q, 3), fmtFixed(q, 3));
  return [
    { result: term('wariancja / średnia²', q, fmtFixed(q, 3)), expr: [V, '/', '(', M, '×', M, ')'] },
    { result: term('mediana (s)', m / Math.sqrt(1 + roundTo(q, 3)), fmtFixed(m / Math.sqrt(1 + roundTo(q, 3)), 2), 'krzywa'), expr: [M, '/', 'pierwiastek z (', one, '+', Q, ')'] },
  ];
}

export const sandbox: Demo<SandboxState> = {
  intro:
    `Piaskownica losuje nowe dane, więc liczby różnią się od kroków, w których średnia i odchylenie były ustawione na ${fmtFixed(LOAD_MEAN, 2)} s i ${fmtFixed(LOAD_SD, 2)} s. ` +
    'Wybierz rodzinę rozkładów i prawdziwe parametry, potem porównaj trzy krzywe. Przy małej liczbie pomiarów oba przepisy błądzą; dołóż wartość odstającą i zobacz, który przepis rozjeżdża się bardziej. Przy udziałach wartość odstająca nie ma sensu — przełącznik działa tylko dla czasów.',
  params: [
    {
      id: 'rozklad',
      label: 'Rozkład',
      kind: 'choice',
      default: 'gamma',
      options: [
        { value: 'gamma', label: 'gamma — doczyty (s)' },
        { value: 'beta', label: 'beta — udziały ukończonych zadań' },
        { value: 'lognormal', label: 'logarytmiczno-normalny — czas ładowania (s)' },
      ],
    },
    { id: 'n', label: 'Liczba pomiarów', kind: 'slider', default: 50, values: [...SANDBOX_N], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'ksztalt', label: 'Gamma: prawdziwy kształt', kind: 'slider', default: 3, min: 0.5, max: 8, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'skala', label: 'Gamma: prawdziwa skala', kind: 'slider', default: 0.8, min: 0.2, max: 2, step: 0.05, format: (v) => `${fmtFixed(v, 2)} s` },
    { id: 'a', label: 'Beta: prawdziwe a', kind: 'slider', default: 3, min: 0.5, max: 10, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'b', label: 'Beta: prawdziwe b', kind: 'slider', default: 2, min: 0.5, max: 10, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'mediana', label: 'Log-normalny: prawdziwa mediana', kind: 'slider', default: 3, min: 1, max: 10, step: 0.5, format: (v) => `${fmtFixed(v, 1)} s` },
    { id: 'sigma', label: 'Log-normalny: prawdziwy rozrzut w skali logarytmu', kind: 'slider', default: 0.4, min: 0.1, max: 1.2, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'odstajacy', label: 'Dodaj wartość odstającą', kind: 'toggle', default: false },
    { id: 'wielkosc', label: 'Wartość odstająca', kind: 'slider', default: 25, min: 5, max: 50, step: 1, format: (v) => `${fmtInt(v)} s` },
  ],
  init,
  view,
  readouts,
  formulas,
};
