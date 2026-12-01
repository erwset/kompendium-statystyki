/**
 * Lekcja 7.2 — piaskownica: efekt buildu, liczba sesji, część działających zmian, poziom istotności.
 * Przy ustawieniach domyślnych akcja „1 000 eksperymentów” daje te same eksperymenty co krok 6.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  ALPHA, ALPHAS, DANCE_N, DANCE_RESAMPLES, EFFECT, EXPERIMENTS, PER_GROUP, RESAMPLES, SHARE_DEFAULT, STREAM_DANCE, STREAM_EFFECT,
  STREAM_NULL, bellPower, stepNo, countBelow, experiment, medianOf, mixCounts, ppv, seriesGen, type Experiment,
} from './model';
import { fmtPv, sceneOf, type Layer } from './scene';

export interface SandboxState {
  first: Experiment;
  eff: Float64Array;
  nul: Float64Array;
  dance: Float64Array | null;
}

const effectOf = (env: Env): number => Math.round(Number(env.params.efekt ?? EFFECT) * 10) / 10;
const nOf = (env: Env): number => Number(env.params.n ?? PER_GROUP);
const shareOf = (env: Env): number => Number(env.params.czesc ?? SHARE_DEFAULT) / 100;
const alphaOf = (env: Env): number => Number(env.params.alfa ?? ALPHA);

const pct = (a: number, b: number): string => (b > 0 ? fmtPct(a / b, 1) : 'brak');

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'efekt', label: 'Efekt buildu', kind: 'slider', default: EFFECT, min: -3, max: 0, step: 0.2, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: PER_GROUP, min: 10, max: 200, step: 10, format: (v) => fmtInt(v) },
    { id: 'czesc', label: 'Jaka część zmian działa', kind: 'slider', default: SHARE_DEFAULT, min: 0, max: 100, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'alfa', label: 'Poziom istotności', kind: 'choice', default: String(ALPHA), options: ALPHAS.map((a) => ({ value: String(a), label: fmtFixed(a, 2) })) },
  ],
  init: (env) => ({
    first: experiment(env.rng(STREAM_EFFECT).fork(), effectOf(env), nOf(env), RESAMPLES),
    eff: new Float64Array(0), nul: new Float64Array(0), dance: null,
  }),
  view: (s, env) => {
    const a = alphaOf(env);
    const layers: Layer[] = [
      { key: 'bez', ps: s.nul, count: s.nul.length, color: 'blue' },
      { key: 'z', ps: s.eff, count: s.eff.length, color: 'orange' },
    ];
    const shown = s.eff.length + s.nul.length;
    return sceneOf({
      left: s.dance ? { kind: 'taniec', ps: s.dance, shown: s.dance.length } : { kind: 'tasowania', exp: s.first, title: 'jeden eksperyment z efektem' },
      right: { layers, alpha: a, alarmText: shown > 0 ? `p < ${fmtFixed(a, 2)}: ${fmtInt(countBelow(s.eff, a) + countBelow(s.nul, a))}` : null },
      caption: shown > 0
        ? 'Pomarańczowe: zmiany, które działają. Niebieskie: zmiany bez efektu. Przerywana ramka: p poniżej poziomu istotności.'
        : `Kliknij „${fmtInt(EXPERIMENTS)} eksperymentów”, żeby zbudować histogram wartości p.`,
    });
  },
  readouts: (s, env): Readout[] => {
    const a = alphaOf(env);
    const f = shareOf(env);
    const power = bellPower(effectOf(env), nOf(env), a);
    const tp = countBelow(s.eff, a);
    const fp = countBelow(s.nul, a);
    const out: Readout[] = [
      { label: `działające: p < ${fmtFixed(a, 2)}`, text: `${pct(tp, s.eff.length)} (z dzwonu ${fmtPct(power, 1)})`, tag: 'z' },
      { label: `niedziałające: p < ${fmtFixed(a, 2)}`, text: `${pct(fp, s.nul.length)} (oczekiwane ${fmtPct(a, 0)})`, tag: 'bez' },
      { label: 'mediana p (działające)', text: s.eff.length > 0 ? fmtPv(medianOf(s.eff)) : 'brak' },
      { label: 'wśród istotnych prawdziwe', text: `${pct(tp, tp + fp)} (rachunek ${fmtPct(ppv(f, power, a), 1)})`, tag: 'istotne', strong: true },
    ];
    if (s.dance) out.push({ label: `taniec: p < ${fmtFixed(a, 2)}`, text: `${fmtInt(countBelow(s.dance, a))} z ${fmtInt(s.dance.length)}`, tag: 'istotne' });
    return out;
  },
  actions: [
    {
      id: 'tysiac', label: `${fmtInt(EXPERIMENTS)} eksperymentów`,
      *run(s, env) {
        const { works, idle } = mixCounts(shareOf(env));
        const effect = effectOf(env);
        const n = nOf(env);
        let cur: SandboxState = { ...s, eff: new Float64Array(0), nul: new Float64Array(0), dance: null };
        const ge = seriesGen(env.rng(STREAM_EFFECT), effect, n, works, RESAMPLES);
        let se = ge.next();
        while (!se.done) { yield { ...cur, eff: se.value.pValues }; se = ge.next(); }
        cur = { ...cur, eff: se.value };
        yield cur;
        const gn = seriesGen(env.rng(STREAM_NULL), 0, n, idle, RESAMPLES);
        let sn = gn.next();
        while (!sn.done) { yield { ...cur, nul: sn.value.pValues }; sn = gn.next(); }
        return { ...cur, nul: sn.value };
      },
      progress: (s) => (s.eff.length + s.nul.length) / EXPERIMENTS,
    },
    {
      id: 'taniec', label: `${fmtInt(DANCE_N)} powtórzeń (taniec)`,
      *run(s, env) {
        const gen = seriesGen(env.rng(STREAM_DANCE), effectOf(env), nOf(env), DANCE_N, DANCE_RESAMPLES, 1);
        let step = gen.next();
        while (!step.done) { yield { ...s, dance: step.value.pValues }; step = gen.next(); }
        return { ...s, dance: step.value };
      },
      progress: (s) => (s.dance ? s.dance.length / DANCE_N : 0),
    },
  ],
  intro: `Ustaw efekt buildu, liczbę sesji i część działających zmian, potem kliknij „${fmtInt(EXPERIMENTS)} eksperymentów”. Przy ustawieniach domyślnych zobaczysz mieszankę z kroku ${stepNo('mieszanka')}. „${fmtInt(DANCE_N)} powtórzeń (taniec)” pokazuje, jak skaczą wartości p w jednym świecie z efektem.`,
};
