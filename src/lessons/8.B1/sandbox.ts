/**
 * Lekcja 8.B1 — piaskownica: własny świat dwóch grup, dowolna miara, test dokładny albo losowe tasowania,
 * akcja „1 000 światów” (odsetek alarmów; przy przesunięciu 0 — rzeczywisty odsetek fałszywych alarmów).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { choose } from '../../stats/prob';
import {
  ALPHA,
  EXACT_MAX,
  MEASURES,
  SANDBOX_WORLDS,
  WORLD_EXACT_MAX,
  WORLD_SHUFFLES,
  minExactP,
  sandboxData,
  sandboxTest,
  type MeasureId,
  type SandboxSettings,
  type SandboxTest,
} from './model';
import { dataBand, histActors } from './scene';

export const DEMO_CAM = flatCamera(22, 12, [0, 0.5, 0]);
export const DATA_BAND = { x0: -10, x1: 10, y0: 1.2, y1: 5.9 };
export const HIST_BAND = { x0: -10, x1: 10, y0: -6.6, y1: -0.6 };

interface State {
  settings: SandboxSettings;
  measure: MeasureId;
  wantExact: boolean;
  shuffles: number;
  before: number[];
  after: number[];
  test: SandboxTest;
  worlds: { done: number; alarms: number } | null;
}

const measureOf = (v: unknown): MeasureId => (v === 'srednia' || v === 'ucinana' || v === 'p90' ? v : 'mediana');

function settingsOf(env: Env): SandboxSettings {
  return { n: Number(env.params.n), ratioN: Number(env.params.ratioN), shift: Number(env.params.shift), stutter: Number(env.params.stutter), spread: Number(env.params.spread) };
}

export const sandbox: Demo<State> = {
  intro: `Piaskownica losuje nowe sesje z ustawionego świata; to nie są sesje z kroków. Ustaw świat dwóch grup i miarę. Do ${fmtInt(EXACT_MAX)} podziałów test wylicza wszystkie; powyżej sam przechodzi na losowe tasowania. Przy przesunięciu 0 akcja „${fmtInt(SANDBOX_WORLDS)} światów” mierzy rzeczywisty odsetek fałszywych alarmów. Średnia ucinana 10% przy mniej niż 10 sesjach w grupie niczego nie odcina.`,
  params: [
    { id: 'n', label: 'sesji „po”', kind: 'slider', default: 8, min: 3, max: 12, step: 1, format: (v) => fmtInt(v) },
    { id: 'ratioN', label: 'sesji „przed” (razy więcej niż „po”)', kind: 'slider', default: 1, min: 1, max: 3, step: 1, format: (v) => `× ${fmtInt(v)}` },
    { id: 'shift', label: 'prawdziwe przesunięcie „po” (ms)', kind: 'slider', default: -2, min: -4, max: 2, step: 0.5, format: (v) => fmtSigned(v, 1) },
    { id: 'stutter', label: 'udział sesji z przycięciami', kind: 'slider', default: 0.1, min: 0, max: 0.2, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'spread', label: 'rozrzut „po” / rozrzut „przed”', kind: 'slider', default: 1, min: 1, max: 3, step: 0.5, format: (v) => fmtNum(v, 1) },
    {
      id: 'miara',
      label: 'miara',
      kind: 'choice',
      default: 'mediana',
      options: [
        { value: 'mediana', label: 'mediana' },
        { value: 'srednia', label: 'średnia' },
        { value: 'ucinana', label: 'średnia ucinana 10%' },
        { value: 'p90', label: '90. percentyl' },
      ],
    },
    { id: 'tryb', label: 'tryb', kind: 'choice', default: 'wszystkie', options: [{ value: 'wszystkie', label: 'wszystkie podziały' }, { value: 'losowe', label: 'losowe tasowania' }] },
    { id: 'tasowania', label: 'tasowań (tryb losowy)', kind: 'slider', default: 5000, min: 1000, max: 10000, step: 1000, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const settings = settingsOf(env);
    const measure = measureOf(env.params.miara);
    const wantExact = env.params.tryb !== 'losowe';
    const shuffles = Number(env.params.tasowania);
    const { before, after } = sandboxData(env.rng(31), settings);
    return { settings, measure, wantExact, shuffles, before, after, test: sandboxTest(before, after, measure, wantExact, shuffles, env.rng(32)), worlds: null };
  },
  view: (s) => ({
    camera: DEMO_CAM,
    actors: [...dataBand(s.before, s.after, s.measure, { marks: 1, brace: 1, band: DATA_BAND, id: 'pd' }), ...histActors(s.test.diffs, s.test.observed, HIST_BAND, 'ph')],
    caption: s.test.exact ? 'Na dole: rozkład permutacyjny ze wszystkich podziałów.' : 'Na dole: rozkład z losowych tasowań.',
  }),
  readouts: (s) => {
    const t = s.test;
    const nB = s.before.length;
    const nA = s.after.length;
    const minP = t.exact ? minExactP(nB, nA) : 1 / (t.diffs.length + 1);
    const out: Readout[] = [
      { label: `różnica: ${MEASURES[s.measure].name}`, text: `${fmtFixed(t.observed, 2)} ms`, value: t.observed },
      { label: 'liczba podziałów', text: fmtInt(choose(nB + nA, nA)) },
      { label: 'tryb', text: t.exact ? 'wszystkie podziały' : s.wantExact ? `losowy: ${fmtInt(t.diffs.length)} tasowań (podziałów za dużo)` : `losowy: ${fmtInt(t.diffs.length)} tasowań` },
      { label: 'wartość p', text: fmtP(t.pValue), value: t.pValue, strong: true },
      { label: t.exact ? 'najmniejsze możliwe p' : 'najmniejsze możliwe p (tasowania)', text: fmtP(minP), value: minP },
    ];
    if (s.worlds) {
      const rate = s.worlds.alarms / Math.max(1, s.worlds.done);
      out.push({ label: s.settings.shift === 0 ? `fałszywe alarmy (${fmtInt(s.worlds.done)} światów)` : `alarmy (${fmtInt(s.worlds.done)} światów)`, text: fmtPct(rate, 1), value: rate, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SANDBOX_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(33);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < SANDBOX_WORLDS; i++) {
          const d = sandboxData(rng, s.settings);
          const t = sandboxTest(d.before, d.after, s.measure, s.wantExact, WORLD_SHUFFLES, rng, WORLD_EXACT_MAX);
          w = { done: w.done + 1, alarms: w.alarms + (t.pValue < ALPHA ? 1 : 0) };
          if ((i + 1) % 25 === 0 && i + 1 < SANDBOX_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / SANDBOX_WORLDS : 0),
    },
  ],
};
