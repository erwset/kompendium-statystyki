import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { EPSILON, HORIZON, RATES, RATE_B, REPS, type RepStats, repRecords, summarizeReps } from './model';
import { HIST, binOf, histScene } from './scene';

export interface TrapState {
  equalRates: boolean;
  rates: [number, number];
  stats: { equal: RepStats; bandit: RepStats } | null;
  /** Ile powtórzeń wpada do każdego pasa histogramu naiwnej różnicy. */
  hist: { equal: number[]; bandit: number[] } | null;
  done: number;
  total: number;
}
const ratesOf = (equalRates: boolean): [number, number] => (equalRates ? [RATE_B, RATE_B] : [RATES[0], RATES[1]]);
const pp = (x: number): string => fmtFixed(x * 100, 1);

function histOf(recs: ReadonlyArray<{ diff: number }>): number[] {
  const out = Array.from({ length: HIST.bins }, () => 0);
  for (const r of recs) if (Number.isFinite(r.diff)) out[binOf(r.diff * 100)] += 1;
  return out;
}

const STEP = 3, SUMMARY_EVERY = 24;
const demo: Demo<TrapState> = {
  params: [{ id: 'rowne', label: `Odsetki równe (${fmtPct(RATE_B)} i ${fmtPct(RATE_B)})`, help: 'Włączone: oba warianty są tak samo dobre i nic nie ma być wykryte.', kind: 'toggle', default: false }],
  init: (env) => ({ equalRates: Boolean(env.params.rowne), rates: ratesOf(Boolean(env.params.rowne)), stats: null, hist: null, done: 0, total: 0 }),
  view: (d) => histScene({ equal: d.hist?.equal ?? null, bandit: d.hist?.bandit ?? null, truthPp: (d.rates[1] - d.rates[0]) * 100, reps: d.stats?.equal.reps ?? 0 }),
  readouts: (d): Readout[] => {
    const eqPart = d.stats?.equal, b = d.stats?.bandit, truth = d.rates[1] - d.rates[0];
    const out: Readout[] = [{ label: 'prawdziwe odsetki A i B', text: `${fmtPct(d.rates[0])} i ${fmtPct(d.rates[1])} (różnica ${pp(truth)} punktu procentowego)` }];
    if (!eqPart || !b) return out;
    out.push({ label: 'powtórzenia', text: fmtCount(eqPart.reps, 'powtórzenie', 'powtórzenia', 'powtórzeń') });
    out.push({ label: 'strata, średnio: równy podział i bandyta', text: `${fmtNum(eqPart.meanRegret, 1)} i ${fmtNum(b.meanRegret, 1)}`, tag: 'bandyta' });
    out.push({ label: 'wynik „istotny” (p < 0,05): równy podział i bandyta', text: `${fmtPct(eqPart.shareSignificant, 1)} i ${fmtPct(b.shareSignificant, 1)}`, strong: true, tag: 'bandyta' });
    out.push({ label: 'graczy w wariancie z większą liczbą graczy, średnio', text: `${fmtPct(eqPart.meanTopShare)} (równy podział) i ${fmtPct(b.meanTopShare)} (bandyta)`, tag: 'bandyta' });
    out.push({ label: 'szerokość przedziału 95%, średnio', text: `${pp(eqPart.meanWidth)} i ${pp(b.meanWidth)} punktu procentowego` });
    out.push({ label: 'naiwna różnica B − A, średnio', text: `${pp(eqPart.meanDiff)} i ${pp(b.meanDiff)} punktu procentowego (prawda ${pp(truth)})` });
    return out;
  },
  actions: [{
    id: 'powtorz', label: `Powtórz ${fmtInt(REPS)} razy`,
    progress: (d) => (d.total > 0 ? d.done / d.total : 0),
    *run(d, env) {
      let shown: Pick<TrapState, 'stats' | 'hist'> = { stats: null, hist: null };
      const state = (k: number): TrapState => {
        const rb = repRecords(env, 'thompson', d.rates, HORIZON, EPSILON, k), re = repRecords(env, 'equal', d.rates, HORIZON, EPSILON, k);
        if (k >= REPS || k % SUMMARY_EVERY === 0 || !shown.stats) shown = { stats: { equal: summarizeReps('equal', re, HORIZON), bandit: summarizeReps('thompson', rb, HORIZON) }, hist: { equal: histOf(re), bandit: histOf(rb) } };
        return { ...d, ...shown, done: 2 * k, total: 2 * REPS };
      };
      for (let k = STEP; k < REPS; k += STEP) yield state(k);
      return state(REPS);
    },
  }],
  intro: 'Naciśnij „Powtórz” przy odsetkach 10% i 12%, a potem włącz „odsetki równe” i powtórz jeszcze raz. Słupki pokazują, jaką różnicę B − A dostaje analityk w kolejnych powtórzeniach testu: dla równego podziału (jedna strona) i dla bandyty (druga).',
};

export const traps: Trap[] = [
  { id: '14.21-t1', title: 'Bandyta jest zawsze lepszy',
    claim: '„Bandyta jest zawsze lepszy: traci mniej kliknięć, a wynik i tak dostaniemy.”',
    body: `Kusi, bo strata jest kilka razy mniejsza niż przy równym podziale. Ale wynik bandyty jest mniej dokładny i przesunięty. Mało graczy w gorszym wariancie daje szeroki przedział ufności, a pechowy start zostaje utrwalony: wariant, który miał pecha, przestaje dostawać graczy i nie odrabia zaniżonego wyniku, więc naiwna różnica odsetków wychodzi za duża ([[obciążenie]]). Gdy oba warianty są tak samo dobre, bandyta i tak przerzuca większość graczy do jednego z nich, a naiwny test różnicy częściej ogłasza „istotną” różnicę niż obiecane 5%. Bandyta nie pilnuje też [[metryka zabezpieczająca|metryk zabezpieczających]] ani [[efekt nowości|efektu nowości]]: przesuwa graczy według dzisiejszej metryki, nie według tego, co zostanie po miesiącu.`,
    watch: 'Przy odsetkach 10% i 12% naciśnij „Powtórz” i porównaj szerokość przedziału oraz naiwną różnicę z prawdą. Potem włącz „odsetki równe”, powtórz jeszcze raz i porównaj odsetek wyników „istotnych” w obu metodach.',
    demo,
    fix: { lessonId: '14.18', text: 'Eksperyment A/B: metryki zabezpieczające i kontrola przydziału' } },
];
