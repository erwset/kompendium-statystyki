/**
 * Piaskownica 14.18: plan testu z suwaków (kalkulator liczebności + kalendarz), a po akcji „Przeprowadź test" —
 * test na świecie graczy (drawPlayerPopulation, przydział przez skrót z solą 1418) i raport: proporcje, przedziały, decyzja.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ActorSpec, Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { DECISION_PL, MATURE_DAYS, STATUS_PL, planOf, runWorld, type Plan, type PlanInput, type WorldOptions, type WorldRun } from './model';
import { CAM, barsActors, calendarActors, chartActors, pText, intervalActors, ppCrash, ppMain, ppN, type Box, type IntervalRow } from './scene';

export const STREAM_WORLD = 7;
const TOP: Box = { x0: -6.4, x1: 6.5, y0: 0.3, y1: 6.0 }, BOTTOM: Box = { x0: -6.4, x1: 6.5, y0: -6.0, y1: -0.3 };

export function optionsOf(env: Env): WorldOptions {
  const p = env.params;
  return {
    base: Number(p.base) / 100, mde: Number(p.mde) / 100, power: Number(p.power) / 100, alpha: Number(p.alpha) / 100, daily: Number(p.daily), shareB: Number(p.shareB) / 100,
    srmBug: Boolean(p.srm), crash: Boolean(p.crash),
  };
}
export const runOf = (env: Env): WorldRun => runWorld(optionsOf(env), env.rng(STREAM_WORLD));

export const primaryRowOf = (r: WorldRun): IntervalRow => ({
  key: 'glowna', label: 'powrót w 7 dni', diff: r.diff * 100, lower: r.lower * 100, upper: r.upper * 100,
  text: `${ppMain(r.diff * 100)} (${fmtFixed(r.lower * 100, 1)} do ${fmtFixed(r.upper * 100, 1)})`, status: `${pText(r.p)}`,
});
export const crashRowOf = (r: WorldRun): IntervalRow => {
  const g = r.guards[0];
  return { key: 'awarie', label: 'dni z awarią', diff: g.diff, lower: g.lower, upper: g.upper, tol: g.tol, text: `${ppCrash(g.diff)} (${fmtSigned(g.lower, 2)} do ${fmtSigned(g.upper, 2)})`, status: STATUS_PL[g.status] };
};
export const srmLines = (r: WorldRun) => [
  { text: `chi² = ${fmtFixed(r.srmChi2, 2)}`, style: 'value' as const },
  { text: `${pText(r.srmP)}`, style: 'value' as const },
  { text: r.srmMismatch ? 'ALARM: STOP' : 'proporcje w porządku', style: 'title' as const },
];

const daysText = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'dzień' : 'dni'}`;
function planChart(b: Box, plan: Plan): ActorSpec[] {
  const inp: PlanInput = plan.input;
  return chartActors(b, {
    xDomain: [0.5, 10], yDomain: [100, 1000000], yTitle: 'liczba graczy w obu grupach', marker: inp.mde * 100,
    f: (pp) => planOf({ ...inp, mde: pp / 100 }).total,
    info: [`A: ${fmtInt(plan.nA)}, B: ${fmtInt(plan.nB)}`, `zapisy: ${daysText(plan.signupDays)}${plan.capped ? ' (limit)' : ''}`, `analiza w dniu ${fmtInt(plan.analysisDay)}`],
  });
}

interface SandboxState { plan: Plan; run: WorldRun | null }
export function resultScene(r: WorldRun, top: Box, bottom: Box, extra: Array<{ text: string; style?: 'value' | 'title' | 'muted' }> = []): ActorSpec[] {
  return [
    ...intervalActors(top, [primaryRowOf(r), crashRowOf(r)], `decyzja: ${DECISION_PL[r.decision]}`),
    ...barsActors(bottom, r.counts, [1 - r.plan.input.shareB, r.plan.input.shareB], [...srmLines(r), ...extra]).map((a) => ({ ...a, id: `${a.id}-dol` })),
  ];
}
const peekText = (r: WorldRun): string => (r.peekDay === null ? 'zaglądanie: ani razu p < poziom' : `zaglądanie: stop w dniu ${fmtInt(r.peekDay)}`);

function view(s: SandboxState, env: Env): SceneSpec {
  if (!s.run) {
    return { camera: CAM, actors: [...planChart(TOP, s.plan), ...calendarActors(BOTTOM, s.plan.signupDays, s.plan.signupDays + MATURE_DAYS, false)],
      caption: 'Plan z suwaków. Uruchom „Przeprowadź test”.' };
  }
  const extra = [...(s.run.lost > 0 ? [{ text: `zgubione logi B: ${fmtInt(s.run.lost)}`, style: 'muted' as const }] : []), ...(env.params.peek ? [{ text: peekText(s.run), style: 'muted' as const }] : [])];
  return { camera: CAM, actors: resultScene(s.run, TOP, BOTTOM, extra), caption: 'Góra: przedziały i decyzja. Dół: liczebności wariantów.' };
}

function readouts(s: SandboxState, env: Env): Readout[] {
  const p = s.plan;
  const out: Readout[] = [
    { label: 'liczebność z planu', text: `A ${fmtInt(p.nA)} · B ${fmtInt(p.nB)}` },
    { label: 'dni testu', text: `${daysText(p.signupDays)} zapisów + ${daysText(MATURE_DAYS)}${p.capped ? ' (zapisy przycięte do limitu)' : ''}` },
  ];
  const r = s.run;
  if (!r) return out;
  out.push(
    { label: 'gracze w teście', text: `${fmtInt(r.counts[0])} : ${fmtInt(r.counts[1])}${r.limited ? ` (limit symulacji ${fmtInt(r.players)} graczy)` : ''}` },
    { label: 'różnica w powrotach', text: `${ppMain(r.diff * 100)}, przedział od ${fmtFixed(r.lower * 100, 1)} do ${fmtFixed(r.upper * 100, 1)}`, tag: 'glowna' },
    { label: 'prawdziwy efekt w świecie', text: ppMain(r.truthDiff * 100) },
    ...r.guards.map((g) => ({ label: `zabezpieczenie: ${g.name}`, text: `${g.unit === 'pp' ? ppCrash(g.diff) : `${fmtSigned(g.diff, 2)} min`} → ${STATUS_PL[g.status]}` })),
    { label: 'decyzja', text: DECISION_PL[r.decision], strong: true },
  );
  if (env.params.peek) out.push({ label: 'zaglądanie codziennie', text: r.peekDay === null ? 'ani razu p poniżej poziomu' : `pierwsze p < ${fmtNum(r.plan.input.alpha * 100)}% w dniu ${fmtInt(r.peekDay)} (plan: dzień ${fmtInt(r.plan.analysisDay)})` });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'base', label: 'Odsetek bazowy', help: 'Ile procent nowych graczy wraca w 7 dni ze starym samouczkiem.', kind: 'slider', default: 30, min: 5, max: 60, step: 1, format: (v) => fmtPct(v / 100) },
    { id: 'mde', label: 'Efekt minimalny', help: 'W tym świecie prawdziwy efekt jest równy efektowi minimalnemu.', kind: 'slider', default: 2, min: 0.5, max: 10, step: 0.5, format: (v) => `${ppN(v, 1)}` },
    { id: 'power', label: 'Moc', kind: 'slider', default: 80, min: 50, max: 95, step: 5, format: (v) => fmtPct(v / 100) },
    { id: 'alpha', label: 'Poziom', kind: 'slider', default: 5, min: 1, max: 10, step: 1, format: (v) => fmtPct(v / 100) },
    { id: 'daily', label: 'Napływ graczy dziennie', kind: 'slider', default: 1200, min: 100, max: 10000, step: 100, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'shareB', label: 'Udział B', kind: 'slider', default: 50, min: 10, max: 90, step: 5, format: (v) => fmtPct(v / 100) },
    { id: 'srm', label: 'Błąd w zbieraniu', help: 'Wersja B gubi część logów graczy, którzy nie wrócili.', kind: 'toggle', default: false },
    { id: 'peek', label: 'Podglądanie codzienne', help: 'Pokaż, w którym dniu skończyłby zespół, który zagląda codziennie.', kind: 'toggle', default: false },
    { id: 'crash', label: 'Zmiana psuje stabilność', help: 'Szansa awarii w wersji B × 1,3.', kind: 'toggle', default: false },
  ],
  init: (env) => ({ plan: planOf(optionsOf(env)), run: null }),
  view, readouts,
  actions: [{ id: 'test', label: 'Przeprowadź test', *run(s, env) { return { ...s, run: runOf(env) }; } }],
  intro: 'Ustaw plan suwakami: kalkulator i kalendarz pokazują liczebność i datę analizy. „Przeprowadź test” losuje graczy w świecie, w którym prawdziwy efekt równa się efektowi minimalnemu, i liczy raport: proporcje, przedziały, zabezpieczenia i decyzję. Przy różnych ziarnach (pole „Ziarno” pod sceną) test wykrywa zysk zwykle co najmniej tak często, jak mówi moc: zapisy w pełnych tygodniach dokładają graczy, chyba że zadziała limit symulacji. Przełączniki psują test na trzy sposoby z pułapek.',
};
