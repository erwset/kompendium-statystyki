/** Lekcja 13.2 — piaskownica: plan z suwakami, „100 powtórzeń planu” i „podglądanie”. */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout } from '../../engine/types';
import {
  DECISIONS, MDE_MULT, PEEK_DAYS, SANDBOX_TRUTH, SD_PLAYERS, SIM_REPS, STREAM_PEEK, STREAM_SIM, THRESHOLD, TRAP_SIMS, WEEKS_MAX, WEEKS_PLAN, Z_CI,
  type PeekTest, type PlanNumbers, type Probs, type SimTest, countDecisions, decisionProbs, freqSpread, planNumbers, probsWithExtension, simulateOnePlan, simulatePeekingPlan,
} from './model';
import { DECISION_COLOR, DECISION_NAME, type Interval, anyClipped, barsActors, fmtPP, barsTitle, cardActors, cardValues, fmtEffect, fmtMde, fmtProb, fmtSe, fmtThr, fmtWeeks, fmtWidth, scene, topActors } from './scene';

export interface SandboxState {
  truth: number; weeks: number; sd: number; thr: number; extend: boolean;
  plan: PlanNumbers; probs: Probs;
  sims: SimTest[]; peek: PeekTest[];
}
const SHOWN_INTERVALS = 20;

const num = (env: Env, id: string, def: number): number => {
  const v = Number(env.params[id]);
  return Number.isFinite(v) ? v : def;
};

export function sandboxInit(env: Env): SandboxState {
  const truth = num(env, 'truth', SANDBOX_TRUTH), weeks = num(env, 'weeks', WEEKS_PLAN), sd = num(env, 'sd', SD_PLAYERS), thr = num(env, 'thr', THRESHOLD);
  const extend = env.params.extend === undefined ? true : Boolean(env.params.extend);
  const plan = planNumbers(sd, weeks, thr);
  const probs = extend ? probsWithExtension(truth, sd, weeks, thr) : decisionProbs(truth, plan.se, thr);
  return { truth, weeks, sd, thr, extend, plan, probs, sims: [], peek: [] };
}

const seF = (p: PlanNumbers): LiveFormula => ({
  result: { label: 'błąd różnicy', value: p.se, text: fmtSe(p.seShown) },
  expr: [{ label: 'rozrzut między graczami', value: p.sd, text: fmtFixed(p.sd, 1) }, '× √(2 /', { label: 'gracze w grupie', value: p.n, text: fmtInt(p.n) }, ')'],
});

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'truth', label: 'prawdziwy efekt', kind: 'slider', default: SANDBOX_TRUTH, min: -2, max: 0.5, step: 0.1, format: fmtEffect },
    { id: 'weeks', label: 'liczba tygodni', kind: 'slider', default: WEEKS_PLAN, min: 1, max: WEEKS_MAX, step: 1, format: (v) => fmtWeeks(v) },
    { id: 'sd', label: 'rozrzut między graczami', kind: 'slider', default: SD_PLAYERS, min: 2, max: 8, step: 0.5, format: (v) => `${fmtFixed(v, 1)}/h` },
    { id: 'thr', label: 'próg ważności', kind: 'slider', default: THRESHOLD, min: 0.3, max: 2, step: 0.1, format: (v) => `${fmtThr(v)}/h` },
    { id: 'extend', label: 'przedłużenie przy nierozstrzygniętym', kind: 'toggle', default: true },
  ],
  init: sandboxInit,
  view: (s) => {
    const iv: Interval[] = s.sims.slice(0, SHOWN_INTERVALS).map((t, i) => ({ key: `t${i}`, lo: t.lo, hi: t.hi, est: t.est, color: DECISION_COLOR[t.decision] }));
    const sim = s.sims.length ? countDecisions(s.sims) : undefined;
    const caption = s.sims.length
      ? `Odcinki: pierwsze ${fmtInt(Math.min(SHOWN_INTERVALS, s.sims.length))} z ${fmtInt(s.sims.length)} symulowanych testów, kolor = decyzja${anyClipped(iv) ? ' (odcinki wychodzące poza oś są ucięte)' : ''}. Wąskie słupki: symulacja.`
      : 'Pasy: gdzie musi wypaść oszacowanie dla każdej decyzji. Słupki: szanse decyzji ze wzoru.';
    return scene([
      ...topActors({ plan: s.plan, bands: 1, threshold: true, intervals: iv }),
      ...cardActors(cardValues({ weeks: s.weeks, n: s.plan.n, threshold: s.thr, rule: true, extend: s.extend }), []),
      ...barsActors(s.probs, barsTitle(s.truth, s.weeks), sim, s.sims.length || undefined),
    ], caption);
  },
  formulas: (s) => [
    seF(s.plan),
    { result: { label: 'najmniejszy wykrywalny efekt', value: MDE_MULT * s.plan.se, text: fmtMde(s.plan.mdeShown) },
      expr: [{ label: 'mnożnik', value: MDE_MULT, text: fmtFixed(MDE_MULT, 2) }, '×', { label: 'błąd różnicy', value: s.plan.se, text: fmtSe(s.plan.seShown) }] },
    { result: { label: 'pełna szerokość przedziału', value: 2 * Z_CI * s.plan.seShown, text: fmtWidth(s.plan.widthShown) },
      expr: ['2', '×', { label: 'mnożnik 95%', value: Z_CI, text: fmtFixed(Z_CI, 2) }, '×', { label: 'błąd różnicy', value: s.plan.se, text: fmtSe(s.plan.seShown) }] },
  ],
  readouts: (s) => {
    const p = s.plan;
    const cmp = (shown: number): string => (shown < s.thr ? 'mniej niż próg' : shown > s.thr ? 'więcej niż próg' : 'tyle co próg');
    const out: Readout[] = [
      { label: 'szerokość a próg', text: `${fmtWidth(p.widthShown)} — ${cmp(p.widthShown)}: ${p.middle ? `możliwy „${DECISION_NAME[p.middle]}”` : 'pas środkowy znika'}` },
      { label: 'MDE a próg', text: `${fmtMde(p.mdeShown)} — ${cmp(p.mdeShown)}` },
    ];
    const nameOf = (d: (typeof DECISIONS)[number]): string => (d === 'nierozstrz' && s.extend && p.middle === 'nierozstrz' ? 'nierozstrzygnięty po przedłużeniu → nie wydajemy' : DECISION_NAME[d]);
    for (const d of DECISIONS) out.push({ label: `${nameOf(d)} (wzór)`, text: fmtProb(s.probs[d]), value: s.probs[d], tag: d, strong: d === 'wydajemy' });
    if (s.sims.length) {
      const c = countDecisions(s.sims), n = s.sims.length, ext = s.sims.filter((t) => t.extended).length;
      out.push({ label: 'symulacja', text: DECISIONS.map((d) => `${nameOf(d)} ${fmtInt(c[d])}`).join(', ') + ` (z ${fmtInt(n)} testów; przedłużonych ${fmtInt(ext)}; typowy rozrzut najwyżej ±${fmtPP(100 * freqSpread(0.5, n))})` });
    }
    if (s.peek.length) {
      const n = s.peek.length, pk = s.peek.filter((t) => t.peek === 'wydajemy').length / n, pl = s.peek.filter((t) => t.plan === 'wydajemy').length / n;
      out.push(
        { label: `podglądanie (codziennie przez ${fmtInt(PEEK_DAYS)} dni)`, text: `wydajemy ${fmtPct(pk, 1)} z ${fmtInt(n)} testów (typowy rozrzut ±${fmtPP(100 * freqSpread(pk, n))})`, value: pk },
        { label: 'plan: tydzień + jedno przedłużenie', text: `wydajemy ${fmtPct(pl, 1)} z ${fmtInt(n)} testów`, value: pl },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'powtorzenia', label: `${fmtInt(SIM_REPS)} powtórzeń planu`,
      *run(s, env) {
        const rng = env.rng(STREAM_SIM), sims: SimTest[] = [];
        const o = { truth: s.truth, sd: s.sd, weeks: s.weeks, threshold: s.thr, extend: s.extend };
        let cur: SandboxState = { ...s, sims: [] };
        for (let i = 0; i < SIM_REPS; i++) {
          sims.push(simulateOnePlan(rng, o));
          if ((i + 1) % 10 === 0) { cur = { ...cur, sims: sims.slice() }; if (i + 1 < SIM_REPS) yield cur; }
        }
        return { ...cur, sims: sims.slice() };
      },
      progress: (s) => s.sims.length / SIM_REPS,
    },
    {
      id: 'podgladanie', label: 'podglądanie',
      *run(s, env) {
        return { ...s, peek: simulatePeekingPlan(env.rng(STREAM_PEEK), s.truth, s.sd, s.thr, TRAP_SIMS) };
      },
    },
  ],
  intro: `Ustaw prawdziwy efekt, liczbę tygodni, rozrzut i próg. Pasy na osi i słupki liczą się ze wzoru. „${fmtInt(SIM_REPS)} powtórzeń planu” losuje testy z graczami z rozkładu gamma i liczy dla każdego przedział Welcha; „podglądanie” sprawdza ten sam test codziennie przez ${fmtInt(PEEK_DAYS)} dni i zatrzymuje go przy pierwszym „wydajemy” (zacznij od prawdy 0). Pole „Ziarno” pod sceną zmienia losowanie.`,
};
