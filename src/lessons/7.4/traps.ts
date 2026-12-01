/**
 * Lekcja 7.4 — pułapki. Pokazy: 1 000 eksperymentów (test z dzwonu), przełącznik reguły alarmu.
 * Liczby w treści to kotwice z dzwonu dla wyniku z pytania planu (−1,5 ms przy 40 + 40 sesjach).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { normalCdf } from '../../stats/prob';
import {
  ALPHA,
  EXPERIMENTS,
  PER_GROUP,
  PLAN_DIFF,
  STREAM_SIM,
  TRAP_EFFECT,
  type Rule,
  type Sim,
  alarms,
  boundary,
  isAlarm,
  power,
  seTruth,
  simulate,
} from './model';
import { L_TRAP, sceneOf } from './scene';

const SE = seTruth(PER_GROUP);
const P_TWO = 2 * normalCdf(-Math.abs(PLAN_DIFF) / SE);
const P_FLIP = normalCdf(Math.abs(PLAN_DIFF) / SE);
const B1 = boundary(ALPHA, false);
const B2 = boundary(ALPHA, true);

function simDemo(effect: number, toggle: { id: string; label: string; off: Rule; on: Rule }, describe: (rule: Rule) => string): Demo<{ sim: Sim }> {
  const ruleOf = (on: unknown): Rule => (on === true ? toggle.on : toggle.off);
  const bandsOf = (rule: Rule) => (rule === 'less' ? { left: -B1, right: null } : rule === 'two' ? { left: -B2, right: B2 } : { left: -B1, right: B1 });
  return {
    params: [{ id: toggle.id, label: toggle.label, kind: 'toggle', default: false }],
    init: (env) => ({ sim: simulate(env.rng(STREAM_SIM), PER_GROUP, effect) }),
    view: (s, env) => {
      const rule = ruleOf(env.params[toggle.id]);
      return sceneOf(L_TRAP, {
        hist: { values: s.sim.diff, hit: (i) => isAlarm(s.sim.z[i], rule), scaleN: EXPERIMENTS, sd: SE, bell: true, what: 'eksperymenty' },
        bands: bandsOf(rule),
        caption: `${fmtInt(EXPERIMENTS)} eksperymentów, prawdziwy efekt ${fmtSigned(effect, 1)} ms. ${describe(rule)} Świecą alarmy.`,
      });
    },
    readouts: (s, env) => {
      const a = alarms(s.sim, ruleOf(env.params[toggle.id]));
      return [{ label: `alarmy w ${fmtInt(EXPERIMENTS)} eksperymentach`, text: `${fmtInt(a.total)} = ${fmtPct(a.total / EXPERIMENTS, 1)}`, value: a.total, tag: 'skrajne', strong: true }];
    },
  };
}

export const traps: Trap[] = [
  {
    id: 'przeliczenie',
    title: 'Przeliczę jednostronnie',
    claim: `„Wyszło p = ${fmtFixed(P_TWO, 3)}, przeliczę jednostronnie i będzie ${fmtFixed(P_TWO / 2, 3)}.”`,
    body: `Kusi, bo „i tak chodziło o poprawę”. Ale decyzja zapadła po zobaczeniu danych. Procedura „test jednostronny w stronę, w którą wyszło” alarmuje w obu ogonach, więc w świecie bez efektu daje ok. ${fmtPct(2 * ALPHA)} fałszywych alarmów zamiast ${fmtPct(ALPHA)}.`,
    watch: `Przełączaj „Strona wybrana po danych”. Z góry ustalona strona („czy szybciej”) daje ok. ${fmtInt(ALPHA * EXPERIMENTS)} alarmów na ${fmtInt(EXPERIMENTS)}, strona po danych — ok. ${fmtInt(2 * ALPHA * EXPERIMENTS)}. Każdy alarm jest fałszywy: efektu nie ma.`,
    demo: simDemo(0, { id: 'po-danych', label: 'Strona wybrana po danych', off: 'less', on: 'chosen' }, (r) =>
      r === 'chosen' ? 'Strona wybrana po danych: pasy po obu stronach.' : 'Strona ustalona z góry: „czy szybciej”, jeden pas.',
    ),
    fix: { lessonId: '7.9', text: 'ogród rozwidlających się ścieżek' },
  },
  {
    id: 'regresja',
    title: 'Jednostronnie przegapiam regresję',
    claim: '„Testuję jednostronnie poprawę — przecież nie mogło się pogorszyć.”',
    body: `Kusi przy optymalizacjach. Ale mogło się pogorszyć, a test „czy szybciej” nie ma jak tego ogłosić: dla wyniku ${fmtSigned(Math.abs(PLAN_DIFF), 1)} ms daje p = ${fmtFixed(P_FLIP, 3)} (z dzwonu). Przy prawdziwym pogorszeniu o ${fmtNum(TRAP_EFFECT)} ms jego moc to ${fmtPct(power(TRAP_EFFECT, SE, ALPHA, 'less'))}, a test dwustronny alarmuje z mocą ${fmtPct(power(TRAP_EFFECT, SE, ALPHA, 'two'))}.`,
    watch: `Efekt ${fmtSigned(TRAP_EFFECT, 1)} ms (pogorszenie). Bez przełącznika test „czy szybciej” mówi „brak efektu” prawie zawsze; włącz „Wariant dwustronny” i policz alarmy.`,
    demo: simDemo(TRAP_EFFECT, { id: 'dwustronny', label: 'Wariant dwustronny', off: 'less', on: 'two' }, (r) =>
      r === 'two' ? 'Test dwustronny: pasy po obu stronach.' : 'Test „czy szybciej”: jeden pas po lewej.',
    ),
    fix: { lessonId: '7.12', text: 'jak poprawnie pytać „czy nie gorzej”' },
  },
];
