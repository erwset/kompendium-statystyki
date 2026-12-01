/**
 * Lekcja 5.10 — piaskownica: szansa zdarzenia, liczba sesji, poziom reguły trzech; nadpróbkowanie z wagami i bez.
 * Domyślnie: szansa 0,3%, 400 sesji, poziom 5% (jak w krokach 4–5).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, OverlaySpec, Readout } from '../../engine/types';
import { LEVEL, N, N_BETA, NUMERATOR, P_HANG, RATE, exactBound, expectedOversample, ruleBound, zeroChance } from './model';
import { XR, chance, chartScene, niceMax, pct, type Mark } from './scene';

/** Granice zawsze z trzema miejscami po przecinku, przy każdym położeniu suwaków. */
const chance3 = (x: number): string => `${fmtFixed(100 * x, 3)}%`;

interface Params { p: number; n: number; level: number; key: string; r: number; weighted: boolean }
const params = (env: Env): Params => {
  const key = String(env.params.level ?? Math.round(100 * LEVEL)), level = Number(key) / 100;
  return {
    p: Number(env.params.p ?? P_DEFAULT) / 100, n: Math.max(1, Math.round(Number(env.params.n ?? N_BETA))), level, key,
    r: Number(env.params.r ?? 100 * RATE) / 100, weighted: env.params.wagi !== false,
  };
};
/** Wartości suwaków (procenty i liczby sesji). */
const P_DEFAULT = Math.round(100 * P_HANG * 1000) / 1000;
const P_VALUES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 2, 3, 5];
const N_VALUES = [10, 20, 30, 50, 100, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000, 10_000];
const numeratorOf = (key: string): number => NUMERATOR[key] ?? NUMERATOR['5'];

function figures(env: Env) {
  const q = params(env), numerator = numeratorOf(q.key);
  const rule = ruleBound(q.n, numerator), exact = exactBound(q.n, q.level), over = expectedOversample(q.p, q.r);
  return { q, numerator, rule, exact, over, zero: zeroChance(q.p, q.n) };
}

export const sandbox: Demo<Record<string, never>> = {
  params: [
    { id: 'p', label: 'Szansa zdarzenia w jednej sesji', kind: 'slider', default: P_DEFAULT, min: 0.01, max: 5, values: P_VALUES, scale: 'log', format: (v) => `${fmtNum(v, 3)}%` },
    { id: 'n', label: 'Liczba sesji w teście', kind: 'slider', default: N_BETA, min: 10, max: 10_000, values: N_VALUES, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'level', label: 'Zero wypada jeszcze w co najmniej tylu testach', kind: 'choice', default: String(Math.round(100 * LEVEL)), options: [{ value: '1', label: '1%' }, { value: '5', label: '5%' }, { value: '10', label: '10%' }] },
    { id: 'r', label: 'Szansa zwykłej sesji w nadpróbkowaniu', kind: 'slider', default: 100 * RATE, min: 0.5, max: 20, step: 0.5, format: (v) => `${fmtNum(v, 1)}%` },
    { id: 'wagi', label: 'Z wagami', kind: 'toggle', default: true },
  ],
  init: () => ({}),
  view: (_d, env) => {
    const { q, numerator, rule, exact, over } = figures(env);
    const marks: Mark[] = [
      { key: 'szansa', p: q.p, color: 'ink' },
      { key: 'regula', p: rule, color: 'accent' },
      { key: 'dokladna', p: exact, color: 'accent', shape: 'box', size: 0.26 },
    ];
    const xMax = niceMax(Math.max(q.p * 1.3, exact * 1.5, rule * 1.2));
    const table: OverlaySpec = {
      kind: 'table', id: 'nadprobkowanie', title: `Nadpróbkowanie ${fmtInt(N)} sesji (wszystkie zdarzenia i ${fmtNum(100 * q.r, 1)}% reszty)`,
      columns: ['średnio'],
      rows: [
        { header: 'zdarzeń w całości', cells: [{ text: fmtFixed(over.hang, 1) }] },
        { header: 'sesji w próbie', cells: [{ text: fmtFixed(over.rows, 1) }] },
        { header: q.weighted ? 'odsetek z wagami' : 'odsetek bez wag', cells: [{ text: pct(q.weighted ? over.weighted : over.naive), strong: true }] },
      ],
    };
    return chartScene({
      n: q.n, xMax, level: q.level, marks, overlays: [table],
      labels: [
        { key: 'l-szansa', pos: [XR, 3.9, 0.2], text: `● szansa zdarzenia ${chance(q.p)}`, style: 'normal', color: 'ink', anchor: 'right' },
        { key: 'l-regula', pos: [XR, 3.2, 0.2], text: `● granica z reguły ${chance3(rule)}`, style: 'normal', color: 'accent', anchor: 'right' },
        { key: 'l-dokladna', pos: [XR, 2.5, 0.2], text: `■ granica dokładna ${chance3(exact)}`, style: 'normal', color: 'accent', anchor: 'right' },
      ],
      levelLabel: `poziom ${fmtNum(100 * q.level, 0)}% (${fmtNum(numerator, 1)} / n)`,
      caption: 'Krzywa: szansa zera zdarzeń w teście. Granice leżą tam, gdzie krzywa przecina kreskę poziomu.',
    });
  },
  readouts: (_d, env): Readout[] => {
    const { q, numerator, rule, exact, over, zero } = figures(env);
    return [
      { label: `szansa zera w ${fmtInt(q.n)} sesjach`, text: pct(zero), value: zero, strong: true, tag: 'krzywa' },
      { label: `granica z reguły (${fmtNum(numerator, 1)} / liczba sesji)`, text: chance3(rule), value: rule, tag: 'granica' },
      { label: 'granica dokładna', text: chance3(exact), value: exact, tag: 'granica' },
      { label: 'oczekiwana liczba zdarzeń w teście', text: fmtFixed(q.n * q.p, 2), value: q.n * q.p },
      { label: 'odsetek w nadpróbkowaniu bez wag', text: pct(over.naive), value: over.naive, strong: !q.weighted },
      { label: 'odsetek w nadpróbkowaniu z wagami', text: pct(over.weighted), value: over.weighted, strong: q.weighted },
    ];
  },
  intro: `Ustaw w suwaku „Liczba sesji w teście” wartość ${fmtInt(20)} i porównaj granicę z reguły z dokładną: reguła zawyża przy małej liczbie sesji. Poziom 1% i 10% zmienia licznik reguły. Przełącznik „Z wagami” pokazuje, że nadpróbkowanie bez wag zawyża odsetek, a z wagami wraca do szansy zdarzenia.`,
};
