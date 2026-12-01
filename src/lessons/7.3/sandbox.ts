/**
 * Piaskownica 7.3: dwa dzwony z czterema polami przy dowolnym efekcie, liczebności, rozrzucie i progu,
 * plus akcja „100 eksperymentów w każdym świecie” (test permutacyjny, 500 tasowań).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { ALPHA, EXPERIMENTS, EXP_RESAMPLES, N, RESULT_7_1, SD, STEP_ALPHAS, STREAM_SANDBOX, X_MAX, X_MIN, bellHeights, experimentSeries, fieldsOf, shown } from './model';
import { bellScene, msText, pctText } from './scene';
import { alphaText, missFormula, powerFormula, seFormula, thrFormula } from './formulas';

interface Run { done: number; significant: number }
export interface SandboxState { none: Run | null; effect: Run | null }

const get = (env: Env): { e: number; n: number; sd: number; alpha: number } => ({
  e: Number(env.params.efekt), n: Number(env.params.n), sd: Number(env.params.sd), alpha: Number(env.params.alfa),
});
const runText = (r: Run | null, expectedPct: number): string =>
  r === null ? 'uruchom akcję' : `${fmtInt(r.significant)} z ${fmtInt(r.done)} (rachunek: ${pctText(expectedPct)})`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'efekt', label: 'Efekt buildu: po − przed', kind: 'slider', default: RESULT_7_1, min: -4, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: N, min: 10, max: 400, step: 10, format: (v) => fmtInt(v) },
    { id: 'sd', label: 'Odchylenie sesji', kind: 'slider', default: SD, min: 2, max: 8, step: 0.02, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'alfa', label: 'Poziom istotności', kind: 'choice', default: String(ALPHA), options: STEP_ALPHAS.map((a) => ({ value: String(a), label: alphaText(a) })) },
  ],
  init: () => ({ none: null, effect: null }),
  view: (_s, env) => {
    const p = get(env), f = fieldsOf(p.e, p.n, p.sd, p.alpha), sh = shown(p.n, p.sd, p.alpha);
    const hidden = f.thr > -X_MIN ? ' Obie granice leżą poza osią.' : f.thr > X_MAX ? ' Prawa granica leży poza osią.' : '';
    return bellScene({
      se: f.se, thr: f.thr, thrText: msText(sh.thr), blue: bellHeights(0, f.se), blueSplit: true,
      orange: { center: p.e, opacity: 1, split: true }, bounds: true, fields: { f, blue: true, orange: true }, table: true, guess: null,
      caption: `Niebieski: świat bez efektu. Pomarańczowy: świat z efektem ${fmtFixed(p.e, 1)} ms. Pełne słupki: alarm.${hidden}`,
    });
  },
  formulas: (_s, env) => {
    const p = get(env), f = fieldsOf(p.e, p.n, p.sd, p.alpha);
    return [seFormula(p.n, p.sd), thrFormula(p.n, p.alpha, p.sd), powerFormula(f), missFormula(f)];
  },
  readouts: (s, env) => {
    const p = get(env), f = fieldsOf(p.e, p.n, p.sd, p.alpha);
    const out: Readout[] = [
      { label: 'moc', text: pctText(f.power), value: f.power / 100, tag: 'moc', strong: true },
      { label: 'w tym z prawej strony', text: pctText(f.powerRight), value: f.powerRight / 100, tag: 'moc' },
      { label: 'fałszywe alarmy', text: pctText(f.fa), value: f.fa / 100, tag: 'fa' },
      { label: 'alarmy w świecie bez efektu (w tym losowaniu)', text: runText(s.none, f.fa), tag: 'fa' },
      { label: 'alarmy w świecie z efektem (w tym losowaniu)', text: runText(s.effect, f.power), tag: 'moc' },
    ];
    return out;
  },
  actions: [{
    id: 'eksperymenty', label: `${fmtInt(EXPERIMENTS)} eksperymentów w każdym świecie`,
    *run(_state, env) {
      const p = get(env), rng = env.rng(STREAM_SANDBOX), r0 = rng.fork(), r1 = rng.fork();
      let s: SandboxState = { none: { done: 0, significant: 0 }, effect: null };
      for (const [key, effect, r] of [['none', 0, r0], ['effect', p.e, r1]] as const) {
        const it = experimentSeries(r, effect, p.n, p.sd, p.alpha);
        let step = it.next();
        while (!step.done) {
          s = { ...s, [key]: { done: step.value.done, significant: step.value.significant } };
          yield s;
          step = it.next();
        }
        s = { ...s, [key]: { done: step.value.done, significant: step.value.significant } };
      }
      return s;
    },
    progress: (s) => ((s.none?.done ?? 0) + (s.effect?.done ?? 0)) / (2 * EXPERIMENTS),
  }],
  intro: `Zmieniaj efekt, liczbę sesji, rozrzut i próg. Przy efekcie bliskim zera zobacz, że pomarańczowe pole po prawej też liczy się do mocy. Akcja robi ${fmtInt(EXPERIMENTS)} eksperymentów w każdym świecie (test permutacyjny, ${fmtInt(EXP_RESAMPLES)} tasowań) i stawia odsetki alarmów obok rachunku; inne ziarno (pole „Ziarno” pod sceną) to inne eksperymenty.`,
};
