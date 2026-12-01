import { fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { BASE, OFFLINE, PER_DAY, PER_DAY_FEW, PER_DAY_MANY, STREAM_SIM, type Sim, TREND, WORLDS, rateOf, simulate } from './model';
import { CAM_HIST, histActors, histMax, pctOf, scene } from './scene';

interface TrapState { sim: Sim; label: string }

const manySessions: Demo<TrapState> = {
  params: [{ id: 'perDay', label: 'Sesje na dzień', kind: 'slider', default: PER_DAY, min: PER_DAY_FEW, max: PER_DAY_MANY, step: 10, values: [PER_DAY_FEW, PER_DAY, 100, PER_DAY_MANY], format: (v) => fmtInt(v) }],
  init: (env) => {
    const m = Number(env.params.perDay ?? PER_DAY);
    return { sim: simulate({ ...BASE, perDay: m }, env.rng(STREAM_SIM)), label: `${fmtInt(m)} sesji na dzień` };
  },
  view: (s) => scene(histActors({ ps: s.sim.sesje, unit: 'sesje', yMax: histMax(s.sim.sesje), note: `test na sesjach, ${s.label}, ${fmtInt(WORLDS)} światów` }), 'Wartości p z fałszywych dat; pierwszy koszyk to fałszywe alarmy.', undefined, CAM_HIST),
  readouts: (s) => [{ label: `fałszywe alarmy (${s.label})`, text: pctOf(rateOf(s.sim.sesje)), value: rateOf(s.sim.sesje), tag: 'alarmy', strong: true }],
};

const withTrend: Demo<TrapState> = {
  params: [{ id: 'trend', label: `Trend ${fmtSigned(TREND, 2)} ms dziennie`, kind: 'toggle', default: false }],
  init: (env) => {
    const on = env.params.trend === true;
    return { sim: simulate({ ...BASE, trend: on ? TREND : 0 }, env.rng(STREAM_SIM)), label: on ? 'z trendem' : 'bez trendu' };
  },
  view: (s) => scene(histActors({ ps: s.sim.dni, unit: 'dni', yMax: histMax(s.sim.dni), note: `test na dniach, ${s.label}, ${fmtInt(WORLDS)} światów` }), 'Wartości p z fałszywych dat; pierwszy koszyk to fałszywe alarmy.', undefined, CAM_HIST),
  readouts: (s) => [{ label: `fałszywe alarmy na dniach (${s.label})`, text: pctOf(rateOf(s.sim.dni)), value: rateOf(s.sim.dni), tag: 'alarmy', strong: true }],
};

export const traps: Trap[] = [
  {
    id: 'wiecej-sesji', title: 'Więcej sesji, więcej pewności?',
    claim: '„Więcej sesji dziennie da wiarygodniejszy wynik.”',
    body: `Kusi, bo zwykle liczebność pomaga. Ale przy wspólnym szumie dnia więcej sesji zmniejsza tylko błąd liczony przez test. Prawdziwa niepewność pochodzi od dni i zostaje taka sama. Test robi się coraz pewniejszy siebie, a fałszywych alarmów przybywa. Offline (pamięć ${fmtNum(BASE.phi)}, z rytmem): ${fmtInt(PER_DAY_FEW)} sesji na dzień — ok. ${pctOf(OFFLINE.few)}, ${fmtInt(PER_DAY)} — ok. ${pctOf(OFFLINE.sessions)}, ${fmtInt(PER_DAY_MANY)} — ok. ${pctOf(OFFLINE.many)}.`,
    watch: `Przesuń suwak „Sesje na dzień” z ${fmtInt(PER_DAY_FEW)} na ${fmtInt(PER_DAY_MANY)} i patrz na pierwszy koszyk.`,
    demo: manySessions,
    fix: { lessonId: '6.9', text: 'bootstrap grupowy: losujemy całe dni, nie sesje' },
  },
  {
    id: 'dziesiec-procent', title: 'Na dniach to prawie 5%?',
    claim: `„Na dniach jest tylko ok. ${pctOf(OFFLINE.days)} — to prawie 5%, mogę spokojnie testować.”`,
    body: `Kusi, bo ${pctOf(OFFLINE.days)} brzmi niewinnie. Ale to wynik dla jednej konfiguracji świata. Trend albo silniejsza pamięć dni podnoszą go offline do ok. ${pctOf(OFFLINE.phiStrongDays)}–${pctOf(OFFLINE.trendDays)}, a w konkretnej historii może być dużo gorzej. Odsetek fałszywych alarmów trzeba sprawdzić na własnej historii, a model musi uwzględniać trend i podobieństwo sąsiednich dni.`,
    watch: `Włącz trend ${fmtSigned(TREND, 2)} ms dziennie przy teście na dniach.`,
    demo: withTrend,
    fix: { lessonId: '11.7', text: 'model z trendem i poprawką na autokorelację' },
  },
];
