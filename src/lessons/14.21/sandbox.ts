/**
 * Piaskownica 14.21: dwa warianty z własnymi prawdziwymi odsetkami, trzy strategie przydziału. Stan startowy to „zero graczy”;
 * całą pracę robią akcje: „następny gracz” (losowanie Thompsona z kropkami), „puść wszystkich” i „powtórz N razy”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, DemoAction, Env, ParamDef, Readout, SceneSpec } from '../../engine/types';
import {
  EPSILON, HORIZON, RATES, RATE_A, RATE_B, REPS, STREAM_NEXT, STREAM_RUN, STRATEGIES,
  type Live, type RepStats, type RunSummary, type Strategy, effectiveReps, emptyLive, equalSplitLoss, inference, liveBeliefs, lossOf, nextPlayer,
  probBBest, repRecords, runStrategy, summarizeReps,
} from './model';
import { type LossCurve, TY_FREE, sceneOf } from './scene';

export type Choice = Strategy | 'all';
export interface Settings { rates: [number, number]; horizon: number; epsilon: number; reps: number; strategy: Choice; truth: boolean }
export interface SState {
  s: Settings;
  /** Stan „gracz po graczu” albo końcowy stan pokazanego przebiegu (zasila lewy panel). */
  live: Live;
  /** Pojedyncze przebiegi z akcji „puść wszystkich”. */
  runs: Partial<Record<Strategy, RunSummary>> | null;
  /** Statystyki z powtórzeń. */
  batch: Partial<Record<Strategy, RepStats>> | null;
  /** Przebieg zasilający lewy panel i taśmę: z „puść wszystkich” albo ostatnie powtórzenie. */
  shown: RunSummary | null;
  /** Ile powtórzeń policzono (pasek postępu) i ile ich będzie. */
  done: number;
  total: number;
}

export const NAMES: Record<Strategy, string> = { equal: 'równy podział', thompson: 'Thompson', epsilon: 'epsilon-zachłanny' };
export const chosen = (s: Settings): Strategy[] => (s.strategy === 'all' ? [...STRATEGIES] : [s.strategy]);
/** Strategia pokazywana na lewym panelu i taśmie: Thompson, potem epsilon-zachłanny, potem równy podział. */
const shownOf = (list: readonly Strategy[]): Strategy => (['thompson', 'epsilon', 'equal'] as const).find((x) => list.includes(x))!;
const liveOf = (r: RunSummary): Live => ({ t: r.horizon, pulls: r.pulls, clicks: r.clicks, draws: null, arm: null });
export const settingsOf = (env: Env): Settings => ({
  rates: [Number(env.params.ra) / 100, Number(env.params.rb) / 100], horizon: Number(env.params.horizon), epsilon: Number(env.params.eps),
  reps: Number(env.params.reps), strategy: String(env.params.strategy) as Choice, truth: Boolean(env.params.truth),
});
export const fresh = (s: Settings): SState => ({ s, live: emptyLive(), runs: null, batch: null, shown: null, done: 0, total: 0 });

// ───────────── obraz ─────────────
const TAG: Record<Strategy, string> = { equal: 'rowny', thompson: 'bandyta', epsilon: 'epsilon' };
export function viewOf(d: SState): SceneSpec {
  const { s } = d, curves: LossCurve[] = [];
  for (const st of chosen(s)) {
    if (st === 'equal') continue;
    const color = st === 'thompson' ? 'orange' : 'ink', b = d.batch?.[st], r = d.runs?.[st];
    if (b) curves.push({ id: st, points: b.mean, color, label: `${NAMES[st]}: ${fmtNum(b.meanRegret, 1)}`, ...(st === 'thompson' ? { band: { lo: b.lo, hi: b.hi } } : {}) });
    else if (r) curves.push({ id: st, points: r.curve, color, label: `${NAMES[st]}: ${fmtNum(r.regret, 1)}` });
  }
  const single = !d.runs && !d.batch && d.live.t > 0, dr = d.live.draws;
  return sceneOf({
    rates: s.rates, horizon: s.horizon, beliefs: liveBeliefs(d.live), truth: s.truth, equalLoss: equalSplitLoss(s.horizon, s.rates), curves,
    windows: d.shown?.windows ?? null, marker: single ? { t: d.live.t, loss: lossOf(d.live.pulls, s.rates) } : null,
    draws: single && dr && d.live.arm !== null ? { values: dr, arm: d.live.arm, text: `wylosowane: A ${fmtPct(dr[0], 1)} · B ${fmtPct(dr[1], 1)} → ${d.live.arm === 1 ? 'B' : 'A'}` } : null,
    ty: TY_FREE, caption: d.live.t === 0 && !d.runs && !d.batch ? 'Na starcie nic nie wiemy: obie krzywe są płaskie. Puść pierwszego gracza.' : undefined,
  });
}

// ───────────── odczyty ─────────────
const pp1 = (x: number): string => fmtFixed(x * 100, 1);
export function readoutsOf(d: SState): Readout[] {
  const { s } = d, list = chosen(s), out: Readout[] = [];
  const truthDiff = s.rates[1] - s.rates[0], eq = equalSplitLoss(s.horizon, s.rates);
  for (const st of list) {
    const b = d.batch?.[st], r = d.runs?.[st];
    if (b) out.push({ label: `strata: ${NAMES[st]}`, text: `średnio ${fmtNum(b.meanRegret, 1)} (10–90%: ${fmtNum(b.p10, 1)}–${fmtNum(b.p90, 1)})`, value: b.meanRegret, strong: st === 'thompson', tag: TAG[st] });
    else if (r) out.push({ label: `strata: ${NAMES[st]}`, text: fmtNum(r.regret, 1), value: r.regret, strong: st === 'thompson', tag: TAG[st] });
  }
  const l = d.live;
  if (!d.batch && !d.runs && l.t > 0) out.push({ label: 'strata dotąd (Thompson)', text: fmtNum(lossOf(l.pulls, s.rates), 1), value: lossOf(l.pulls, s.rates), strong: true, tag: 'bandyta' });
  out.push({ label: 'strata równego podziału (ze wzoru)', text: fmtNum(eq, 1), value: eq, tag: 'rowny' });
  if (l.t > 0) {
    const [pa, pb] = liveBeliefs(l), pBest = probBBest(pa, pb), inf = inference(l.clicks, l.pulls);
    out.push({ label: 'gracze w A i w B', text: `${fmtInt(l.pulls[0])} i ${fmtInt(l.pulls[1])}`, tag: 'tasma' });
    out.push({ label: 'kliknięcia w A i w B', text: `${fmtInt(l.clicks[0])} i ${fmtInt(l.clicks[1])}` });
    out.push({ label: 'szansa, że B jest najlepszy', text: fmtFixed(pBest, 2), value: pBest, tag: 'beta-b' });
    out.push({ label: 'przedział 95% różnicy B − A', text: inf ? `od ${pp1(inf.lower)} do ${pp1(inf.upper)} punktu procentowego (szerokość ${pp1(inf.width)} punktu procentowego)` : 'brak: jeden wariant nie dostał graczy' });
    if (inf) out.push({ label: 'naiwna różnica B − A (prawda)', text: `${pp1(inf.diff)} punktu procentowego (${pp1(truthDiff)} punktu procentowego)` });
  }
  const first = d.batch?.[shownOf(list)];
  if (first) {
    out.push({ label: 'powtórzenia', text: `${fmtCount(first.reps, 'powtórzenie', 'powtórzenia', 'powtórzeń')}${first.reps < s.reps ? ' (przy tylu graczach liczymy ich mniej, żeby nie czekać za długo)' : ''}` });
    for (const st of list) {
      const b = d.batch![st];
      if (!b) continue;
      out.push({ label: `gracze w A, średnio: ${NAMES[st]}`, text: `${fmtInt(Math.round(b.meanPullsA))} (10–90%: ${fmtInt(Math.round(b.p10PullsA))}–${fmtInt(Math.round(b.p90PullsA))})` });
      out.push({ label: `przedział 95% i różnica: ${NAMES[st]}`, text: `szerokość średnio ${pp1(b.meanWidth)} punktu procentowego, naiwna różnica średnio ${pp1(b.meanDiff)} punktu procentowego (prawda ${pp1(truthDiff)})` });
    }
    const t = d.batch!.thompson;
    if (t && t.meanRegret > 0) out.push({ label: 'ile razy mniej traci bandyta niż test A/B', text: krotnie(eq / t.meanRegret) });
  }
  return out;
}

// ───────────── akcje ─────────────
const STREAM_OF: Record<Strategy, number> = { thompson: STREAM_RUN, equal: STREAM_RUN + 10, epsilon: STREAM_RUN + 20 };
const nextAction: DemoAction<SState> = {
  id: 'nastepny', label: 'Następny gracz',
  *run(d, env) {
    if (d.live.t >= d.s.horizon) return d;
    return { ...d, runs: null, batch: null, shown: null, live: nextPlayer(d.live, d.s.rates, env.rng(STREAM_NEXT + d.live.t)) };
  },
};
const allAction: DemoAction<SState> = {
  id: 'wszyscy', label: 'Puść wszystkich graczy',
  *run(d, env) {
    const runs: Partial<Record<Strategy, RunSummary>> = {};
    for (const st of chosen(d.s)) {
      runs[st] = runStrategy(st, d.s.rates, d.s.horizon, d.s.epsilon, env.rng(STREAM_OF[st]));
      const shown = runs[shownOf(Object.keys(runs) as Strategy[])]!;
      yield { ...d, runs: { ...runs }, batch: null, shown, live: liveOf(shown) };
    }
    const shown = runs[shownOf(chosen(d.s))]!;
    return { ...d, runs, batch: null, shown, live: liveOf(shown) };
  },
};
const STEP = 3, SUMMARY_EVERY = 24;
export const repsAction = (label: string): DemoAction<SState> => ({
  id: 'powtorz', label,
  progress: (d) => (d.total > 0 ? d.done / d.total : 0),
  *run(d, env) {
    const list = chosen(d.s), reps = effectiveReps(d.s.reps, d.s.horizon), total = reps * list.length;
    const batch: Partial<Record<Strategy, RepStats>> = {}, last: Partial<Record<Strategy, RunSummary>> = {};
    const mk = (done: number): SState => {
      const shown = last[shownOf(Object.keys(last) as Strategy[])]!;
      return { ...d, runs: null, batch: { ...batch }, shown, live: liveOf(shown), done, total };
    };
    for (const [i, st] of list.entries()) {
      for (let k = Math.min(STEP, reps); ; k = Math.min(k + STEP, reps)) {
        const recs = repRecords(env, st, d.s.rates, d.s.horizon, d.s.epsilon, k);
        if (k >= reps || k % SUMMARY_EVERY === 0 || !batch[st]) { batch[st] = summarizeReps(st, recs, d.s.horizon); last[st] = recs[recs.length - 1].run; }
        if (k >= reps) break;
        yield mk(reps * i + k);
      }
    }
    return mk(total);
  },
});

// ───────────── parametry i demo ─────────────
const PARAMS: ParamDef[] = [
  { id: 'ra', label: 'Odsetek A (prawda)', help: 'Prawdziwy odsetek kliknięć wariantu A. Gracz go nie zna.', kind: 'slider', default: Math.round(RATE_A * 100), min: 1, max: 50, step: 1, format: (v) => fmtPct(v / 100) },
  { id: 'rb', label: 'Odsetek B (prawda)', help: 'Prawdziwy odsetek kliknięć wariantu B.', kind: 'slider', default: Math.round(RATE_B * 100), min: 1, max: 50, step: 1, format: (v) => fmtPct(v / 100) },
  { id: 'horizon', label: 'Liczba graczy', help: 'Ilu graczy obejmuje test.', kind: 'slider', default: HORIZON, values: [1000, 2000, 5000, 10000, 20000, 50000], format: (v) => fmtInt(v) },
  { id: 'strategy', label: 'Strategia', help: 'Którą strategię liczą akcje „puść wszystkich” i „powtórz”. „Następny gracz” zawsze działa po Thompsonie.', kind: 'choice', default: 'all',
    options: [{ value: 'equal', label: 'równy podział' }, { value: 'thompson', label: 'Thompson' }, { value: 'epsilon', label: 'epsilon-zachłanny' }, { value: 'all', label: 'wszystkie trzy' }] },
  { id: 'eps', label: 'ε (epsilon-zachłanny)', help: 'Z jaką szansą epsilon-zachłanny pokazuje losowy wariant zamiast najlepszego dotąd.', kind: 'slider', default: EPSILON, min: 0, max: 0.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
  { id: 'reps', label: 'Powtórzenia', help: 'Ile razy akcja „powtórz” puszcza cały test. Przy bardzo wielu graczach liczymy ich mniej.', kind: 'slider', default: REPS, min: 50, max: 1000, step: 50, format: (v) => fmtInt(v) },
  { id: 'truth', label: 'Pokaż prawdę', help: 'Pionowe kreski na lewym panelu: prawdziwe odsetki.', kind: 'toggle', default: true },
];

export const sandbox: Demo<SState> = {
  params: PARAMS,
  init: (env) => fresh(settingsOf(env)),
  view: (d) => viewOf(d),
  readouts: (d) => readoutsOf(d),
  actions: [nextAction, allAction, repsAction(`Powtórz ${fmtInt(REPS)} razy`)],
  intro: 'Zacznij od „Następny gracz”: z każdej krzywej wypada kropka, a wyższa wygrywa. „Puść wszystkich graczy” liczy cały test wybraną strategią: równym podziałem, [[losowanie Thompsona|losowaniem Thompsona]] albo strategią [[epsilon-zachłanny|epsilon-zachłanną]] (epsilon-greedy; z szansą ε pokazuje losowy wariant, inaczej ten, który dotąd ma najlepszy odsetek). „Powtórz” robi to wiele razy i rysuje pas 10–90% straty. Zmień ziarno, żeby zobaczyć inny przebieg, albo odsetki, żeby A i B były równe.',
};

/** Scena zadania: odsetki z lekcji, tylko Thompson i jedna akcja „powtórz”; suwaków brak, więc wynik nie zależy od ustawień. */
export const repsDemo: Demo<SState> = {
  params: [],
  init: () => fresh({ rates: [RATES[0], RATES[1]], horizon: HORIZON, epsilon: EPSILON, reps: REPS, strategy: 'thompson', truth: false }),
  view: (d) => viewOf(d),
  readouts: (d) => readoutsOf(d),
  actions: [repsAction(`Powtórz ${fmtInt(REPS)} razy`)],
  intro: 'Naciśnij „Powtórz”: test z bandytą zostanie puszczony wiele razy od nowa, a pas pokaże zwykły zakres straty.',
};
