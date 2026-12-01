/**
 * Lekcja 7.4 — piaskownica: prawdziwy efekt, liczba sesji, wariant, poziom istotności.
 * Ustawienia domyślne = dane z kroków (ten sam strumień i liczba tasowań).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  ALPHA,
  ALPHAS,
  EXPERIMENTS,
  PER_GROUP,
  RESAMPLES,
  STREAM_SIM,
  WORLD_EFFECT,
  type Data,
  type Shuffles,
  type Sim,
  type Variant,
  alarms,
  bands,
  counts,
  drawData,
  isVariant,
  pFor,
  power,
  seTruth,
  shownMeans,
  shuffle,
  simulateChunks,
  spreadOf,
} from './model';
import { L_SANDBOX, sceneOf } from './scene';

export interface SandboxState {
  data: Data;
  t: Shuffles;
  sim: Sim | null;
}

const N_MIN = 10;
const N_MAX = 200;
const EFFECT_MAX = 3;
const variantOf = (env: Env): Variant => (isVariant(env.params.wariant) ? env.params.wariant : 'two');
const alphaOf = (env: Env): number => Number(env.params.alfa ?? ALPHA);
const nOf = (env: Env): number => Number(env.params.n ?? PER_GROUP);
const ms = (x: number): string => `${fmtSigned(x, 2)} ms`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'efekt', label: 'Prawdziwy efekt buildu', kind: 'slider', default: WORLD_EFFECT, min: -EFFECT_MAX, max: EFFECT_MAX, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
    { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: PER_GROUP, min: N_MIN, max: N_MAX, step: 10, format: (v) => fmtInt(v) },
    {
      id: 'wariant',
      label: 'Wariant testu',
      kind: 'choice',
      default: 'two',
      options: [
        { value: 'two', label: 'inaczej (dwustronny)' },
        { value: 'less', label: 'szybciej (jednostronny, lewy ogon)' },
        { value: 'greater', label: 'wolniej (jednostronny, prawy ogon)' },
      ],
    },
    { id: 'alfa', label: 'Poziom istotności', kind: 'slider', default: ALPHA, min: ALPHAS[0], max: ALPHAS[ALPHAS.length - 1], values: [...ALPHAS], format: (v) => fmtFixed(v, 2) },
  ],
  init: (env) => {
    const data = drawData(env, nOf(env), Number(env.params.efekt ?? WORLD_EFFECT));
    return { data, t: shuffle(data, env), sim: null };
  },
  view: (s, env) => {
    const v = variantOf(env);
    const d = shownMeans(s.data).diff;
    const { diffs, tolerance, observed } = s.t;
    return sceneOf(L_SANDBOX, {
      rows: s.data,
      hist: { values: diffs, hit: (i) => counts(diffs[i], v, observed, tolerance), scaleN: RESAMPLES, sd: spreadOf(diffs), bell: true, what: 'tasowania' },
      bands: bands(v, alphaOf(env), nOf(env)),
      marker: { at: d, text: `wynik: ${ms(d)}` },
      caption: `Świecą tasowania, które liczą się do p wariantu „${v === 'two' ? 'inaczej' : v === 'less' ? 'szybciej' : 'wolniej'}”. Skrajne słupki zbierają też różnice spoza osi.`,
    });
  },
  readouts: (s, env) => {
    const n = nOf(env);
    const a = alphaOf(env);
    const e = Number(env.params.efekt ?? WORLD_EFFECT);
    const se = seTruth(n);
    const b2 = bands('two', a, n).right!;
    const b1 = bands('less', a, n).left!;
    const out: Readout[] = [
      { label: 'różnica w tym losowaniu', text: ms(shownMeans(s.data).diff), tag: 'wynik', strong: true },
      { label: 'p dwustronne („inaczej”)', text: fmtP(pFor(s.t, 'two')), value: pFor(s.t, 'two'), tag: 'skrajne' },
      { label: 'p jednostronne „szybciej”', text: fmtP(pFor(s.t, 'less')), value: pFor(s.t, 'less'), tag: 'skrajne' },
      { label: 'p jednostronne „wolniej”', text: fmtP(pFor(s.t, 'greater')), value: pFor(s.t, 'greater'), tag: 'skrajne' },
      { label: 'granice dwustronne', text: `${ms(-b2)} i ${ms(b2)}`, tag: 'granica' },
      { label: 'granica jednostronna', text: `${ms(b1)} („szybciej”) albo ${ms(-b1)} („wolniej”)`, tag: 'granica' },
      { label: `moc dwustronna przy efekcie ${fmtSigned(e, 1)} ms`, text: fmtPct(power(e, se, a, 'two')), value: power(e, se, a, 'two'), tag: 'moc' },
      { label: 'moc „szybciej”', text: fmtPct(power(e, se, a, 'less')), value: power(e, se, a, 'less'), tag: 'moc' },
      { label: 'moc „wolniej”', text: fmtPct(power(e, se, a, 'greater')), value: power(e, se, a, 'greater'), tag: 'moc' },
    ];
    if (s.sim) {
      const k = s.sim.z.length;
      const al = alarms(s.sim, 'chosen', a);
      out.push({ label: `fałszywe alarmy, strona po danych (${fmtInt(k)} z ${fmtInt(EXPERIMENTS)} eksperymentów)`, text: `${fmtInt(al.total)} = ${fmtPct(al.total / Math.max(1, k), 1)}`, value: al.total, tag: 'skrajne', strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'po-danych',
      label: `${fmtInt(EXPERIMENTS)} eksperymentów bez efektu: strona wybrana po danych`,
      *run(s, env) {
        const g = simulateChunks(env.rng(STREAM_SIM), nOf(env), 0);
        let step = g.next();
        while (!step.done) {
          yield { ...s, sim: step.value };
          step = g.next();
        }
        return { ...s, sim: step.value };
      },
      progress: (s) => (s.sim ? s.sim.z.length / EXPERIMENTS : 0),
    },
  ],
  intro: `Ustaw efekt, liczbę sesji, wariant i poziom istotności (${fmtFixed(ALPHAS[0], 2)}, ${fmtFixed(ALPHAS[1], 2)} albo ${fmtFixed(ALPHAS[2], 2)}). Odczyty podają p we wszystkich trzech wariantach naraz i moc z dzwonu. Akcja puszcza ${fmtInt(EXPERIMENTS)} eksperymentów bez efektu (przy bieżącej liczbie sesji), w których analityk wybiera stronę po danych.`,
};
