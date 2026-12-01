import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env } from '../../engine/types';
import {
  DAY_SD, DESIGNS5, EFFECT, HOLD, NOVELTY, NOVELTY_DAYS, PERIODS, SESSIONS_DAY, SIGMA, STREAM_RUNS, SWITCH_DAYS, TEST_DAYS, THREATS, THREAT_TABLE,
  covers, stepNo, daysNeeded, detects, runDesign, runWith, type Design, type Plan, type Result, type World,
} from './model';
import { DESIGN_NAME, THREAT_NAME, sceneOf } from './scene';

export const RUNS = 100;
interface Runs { done: number; cover: number; detect: number }
export interface SandboxState { design: Design; w: World; plan: Plan; res: Result; runs: Runs | null }

export const worldOf = (env: Env): World => ({
  n: Number(env.params.n), sigma: Number(env.params.sigma), daySd: Number(env.params.daySd), p: Number(env.params.p) / 100,
  days: Number(env.params.days), effect: Number(env.params.effect), carry: Number(env.params.carry) / 100,
  novelty: Boolean(env.params.novelty), drivers: Boolean(env.params.drivers), trend: Boolean(env.params.trend),
});
const f2 = (x: number): string => fmtFixed(x, 2);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'design', label: 'Projekt', kind: 'choice', default: 'wstrzymana', options: DESIGNS5.map((d) => ({ value: d, label: DESIGN_NAME[d] })) },
    { id: 'n', label: 'sesje na dzień', kind: 'slider', default: SESSIONS_DAY, min: 100, max: 3000, step: 100, format: (v) => fmtInt(v) },
    { id: 'sigma', label: 'rozrzut sesji [ms]', kind: 'slider', default: SIGMA, min: 1, max: 8, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'daySd', label: 'szum dnia [ms]', kind: 'slider', default: DAY_SD, min: 0, max: 1, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'p', label: 'odsetek wstrzymanych', kind: 'slider', default: HOLD * 100, min: 1, max: 50, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'days', label: 'liczba dni', kind: 'slider', default: TEST_DAYS, min: 7, max: 56, step: 7, format: (v) => fmtInt(v) },
    { id: 'effect', label: 'efekt [ms]', kind: 'slider', default: EFFECT, min: -1, max: 0, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'carry', label: 'przeniesienie', kind: 'slider', default: 0, min: 0, max: 100, step: 10, format: (v) => `${fmtInt(v)}%` },
    { id: 'novelty', label: `efekt nowości (${fmtSigned(NOVELTY, 1)} ms, gaśnie przez ${NOVELTY_DAYS} dni)`, kind: 'toggle', default: false },
    { id: 'drivers', label: 'sterowniki w dniu startu', kind: 'toggle', default: true },
    { id: 'trend', label: 'trend', kind: 'toggle', default: true },
  ],
  init: (env) => {
    const design = String(env.params.design) as Design, w = worldOf(env), out = runDesign(design, w, env);
    return { design, w, plan: out.plan, res: out.res, runs: null };
  },
  view: (s) => sceneOf({ plans: [s.plan], threats: [s.design], rows: [{ key: 'wynik', name: DESIGN_NAME[s.design], res: s.res }], truth: s.w.effect,
    caption: 'Pomarańczowe komórki: nowe oświetlenie, niebieskie: stare. Przedział z danych tego losowania; przerywana kreska to prawda z suwaka „efekt”.' }),
  readouts: (s) => {
    const need = daysNeeded(s.design, s.w), out = [
      { label: 'z danych', text: `${fmtSigned(s.res.est, 2)} ms, od ${fmtSigned(s.res.lo, 2)} do ${fmtSigned(s.res.hi, 2)}`, value: s.res.est, tag: 'przedzial', strong: true },
      { label: 'ze wzoru', text: `± ${f2(s.res.hwFormula)} ms`, value: s.res.hwFormula },
      { label: 'dni do wykrycia efektu (moc 80%)', text: need ? `${fmtFixed(need.days, 1)} → ${fmtCount(need.weeks, 'pełny tydzień', 'pełne tygodnie', 'pełnych tygodni')}` : s.design === 'naraz' ? 'czekanie nie usunie obciążenia' : 'efekt 0: nie ma czego wykrywać', value: need?.days },
      { label: 'usuwa z góry', text: THREATS.filter((t) => THREAT_TABLE[s.design][t] === 'usuwa').map((t) => THREAT_NAME[t]).join(', ') || 'nic' },
    ];
    if (s.runs) out.push(
      { label: 'przedziały obejmujące prawdę', text: `${fmtInt(s.runs.cover)} z ${fmtInt(s.runs.done)}`, value: s.runs.cover, tag: 'prawda', strong: false },
      { label: 'wykrycia efektu (moc)', text: `${fmtInt(s.runs.detect)} z ${fmtInt(s.runs.done)}`, value: s.runs.detect, tag: 'przedzial', strong: false });
    return out;
  },
  actions: [{
    id: 'sto', label: `${fmtInt(RUNS)} wdrożeń`,
    *run(start, env) {
      const rng = env.rng(STREAM_RUNS), runs: Runs = { done: 0, cover: 0, detect: 0 };
      for (let i = 0; i < RUNS; i++) {
        const r = runWith(start.design, start.w, rng.fork()).res;
        runs.done++; if (covers(r, start.w.effect)) runs.cover++; if (detects(r)) runs.detect++;
        if ((i + 1) % 20 === 0 && i + 1 < RUNS) yield { ...start, runs: { ...runs } };
      }
      return { ...start, runs: { ...runs } };
    },
    progress: (s) => (s.runs ? s.runs.done / RUNS : 0),
  }],
  intro: `Wybierz projekt i ustaw świat. Domyślne ustawienia to krok ${stepNo('wstrzymana')}: grupa wstrzymana ${fmtPct(HOLD)} przez ${TEST_DAYS} dni, sterowniki w dniu startu. Przełączanie z kroku ${stepNo('serwery')} zobaczysz przy ${SWITCH_DAYS} dniach; schodkowe dzieli liczbę dni na ${PERIODS} okresów, więc ${PERIODS * 7} dni daje okresy tygodniowe z kroku ${stepNo('serwery')}. Akcja „${fmtInt(RUNS)} wdrożeń” powtarza ten sam projekt na nowych światach i liczy, jak często przedział obejmuje prawdę i jak często wykrywa efekt.`,
};
