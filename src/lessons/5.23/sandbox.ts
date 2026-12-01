import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  BAND_K, CHI_LIMIT, type Pop, type SampleStats, type SamplerCfg, type SamplerKind, SHARES, STREAM_SANDBOX, chiOf, countSd, drawDays, drawSample, expectedCount, ksChance, ksGap, ksLimit, popOf, survivalShare, twoSided,
} from './model';
import { controlScene, countScene, ecdfScene, fmtChi, fmtCrash, skladScene } from './scene';

export interface SandboxState { pop: Pop; cfg: SamplerCfg; sample: SampleStats; sorted: Float64Array; gap: { d: number; at: number }; days: number[]; forceChart: boolean; runs: number }

const cfgOf = (env: Env): SamplerCfg => ({
  kind: String(env.params.sampler ?? 'A') as SamplerKind, rate: Number(env.params.szansa ?? 0.05),
  lossA: Number(env.params.strataA ?? 0.4), maxB: Number(env.params.progB ?? 60), lossC: Number(env.params.strataC ?? 0.5),
});
function daysOf(env: Env, d: Pick<SandboxState, 'pop' | 'cfg'>, count: number, stream: number): number[] {
  const brokenRate = d.cfg.rate * survivalShare(d.pop, d.cfg);
  return drawDays(env.rng(stream), count, Number(env.params.dzien ?? 15), d.pop.n, d.cfg.rate, brokenRate);
}
function init(env: Env): SandboxState {
  const pop = popOf(Number(env.params.sesje ?? 10_000)), cfg = cfgOf(env);
  const sample = drawSample(pop, cfg, env.rng(STREAM_SANDBOX)), sorted = Float64Array.from(sample.dur).sort();
  return { pop, cfg, sample, sorted, gap: ksGap(sorted, pop), days: daysOf(env, { pop, cfg }, 30, STREAM_SANDBOX + 1), forceChart: false, runs: 0 };
}
const chiState = (d: SandboxState) => (d.sample.n > 0 ? chiOf(d.sample.counts) : null);
const NAMES: Record<SamplerKind, string> = { zdrowy: 'zdrowego samplera', A: 'samplera A', B: 'samplera B', C: 'samplera C' };

function view(d: SandboxState, env: Env): SceneSpec {
  const mode = d.forceChart ? 'kontrola' : String(env.params.widok ?? 'sklad'), n = d.pop.n, r = d.cfg.rate;
  if (mode === 'liczebnosc') return countScene(n, r, d.sample.n, `ta próba: ${fmtInt(d.sample.n)}`, `Słupki: jak często zdrowy sampler daje daną liczbę sesji; pas: 95% dni. Pomarańczowa kreska: próba ${NAMES[d.cfg.kind]}.`);
  if (mode === 'rozklad') return ecdfScene(d.pop, d.sorted, d.gap, `Niebieskie schodki: długość sesji w całości. Pomarańczowe: w próbie ${NAMES[d.cfg.kind]}. Oś kończy się na 120 min.`);
  if (mode === 'kontrola') return controlScene({ days: d.days, expected: expectedCount(n, r), varDay: countSd(n, r) ** 2, showSum: true },
    `Kropki: sesje w próbie dzień po dniu (${fmtInt(d.days.length)} dni), pas ± ${fmtInt(BAND_K)} rozrzuty. Na dole: suma odchyleń od oczekiwanej i jej granice.`);
  const c = chiState(d);
  return skladScene({ shares: SHARES, obs: d.sample.counts, chi: c ? { parts: c.parts, stat: c.stat } : null, crash: { pop: d.pop.crashes / n, sample: d.sample.n > 0 ? d.sample.crashes / d.sample.n : NaN } },
    'Niebieskie słupki: skład całego dnia. Pomarańczowe: skład próby. Liczby nad parami to wkłady do chi-kwadrat; po prawej odsetek awarii.');
}

function readouts(d: SandboxState): Readout[] {
  const n = d.pop.n, r = d.cfg.rate, e = expectedCount(n, r), sd = countSd(n, r), z = (d.sample.n - e) / sd, c = chiState(d), lim = ksLimit(Math.max(1, d.sample.n));
  const D = d.days.length, total = d.days.reduce((a, b) => a + b, 0), zSum = (total - D * e) / Math.sqrt(D * sd * sd);
  return [
    { label: 'sesji w próbie', text: `${fmtInt(d.sample.n)} (oczekiwane ${fmtNum(e, 1)})`, value: d.sample.n, tag: 'proba' },
    { label: 'odległość w rozrzutach', text: `${fmtSigned(z, 2)} (szansa przy zdrowym ${fmtPct(twoSided(z), 1)})`, value: z, strong: true },
    { label: 'chi-kwadrat składu', text: c ? `${fmtChi(c.stat)} (szansa przy zdrowym ${fmtPct(c.p, 1)}; granica ${fmtChi(CHI_LIMIT)})` : '— (pusta próba)', value: c?.stat, tag: 'chi', strong: true },
    { label: 'odstęp schodków', text: Number.isFinite(d.gap.d) ? `${fmtFixed(d.gap.d, 3)} (granica 5%: ${fmtFixed(lim, 3)}; szansa przy zdrowym ${fmtPct(ksChance(d.gap.d, d.sample.n), 1)})` : '— (pusta próba)', value: d.gap.d, tag: 'odstep' },
    { label: 'awarie: próba / całość', text: `${d.sample.n > 0 ? fmtCrash(d.sample.crashes / d.sample.n) : '—'} / ${fmtCrash(d.pop.crashes / n)}`, tag: 'awarie' },
    { label: `z sumy ${fmtInt(D)} dni`, text: fmtSigned(zSum, 1), value: zSum, tag: 'suma' },
  ];
}

function month(count: number) {
  return function* (d: SandboxState, env: Env): Generator<SandboxState, SandboxState> {
    const runs = d.runs + 1;
    return { ...d, days: daysOf(env, d, count, STREAM_SANDBOX + 10 + runs), forceChart: true, runs };
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'sampler', label: 'Sampler', kind: 'choice', default: 'A', options: [
      { value: 'zdrowy', label: 'zdrowy' }, { value: 'A', label: 'A: gubi słaby sprzęt' }, { value: 'B', label: 'B: gubi długie sesje' }, { value: 'C', label: 'C: gubi sesje z awarią' }] },
    { id: 'strataA', label: 'A: utrata na słabym sprzęcie', kind: 'slider', default: 0.4, min: 0, max: 1, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'progB', label: 'B: gubi sesje dłuższe niż', kind: 'slider', default: 60, min: 10, max: 240, step: 10, format: (v) => `${fmtInt(v)} min` },
    { id: 'strataC', label: 'C: utrata sesji z awarią', kind: 'slider', default: 0.5, min: 0, max: 1, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'szansa', label: 'Szansa wylosowania', kind: 'slider', default: 0.05, min: 0.01, max: 0.2, step: 0.01, format: (v) => fmtPct(v) },
    { id: 'sesje', label: 'Sesji dnia', kind: 'slider', default: 10_000, values: [1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000], format: (v) => fmtInt(v) },
    { id: 'widok', label: 'Widok', kind: 'choice', default: 'sklad', options: [
      { value: 'liczebnosc', label: 'liczebność' }, { value: 'sklad', label: 'skład' }, { value: 'rozklad', label: 'schodki długości' }, { value: 'kontrola', label: 'wykres kontrolny' }] },
    { id: 'dzien', label: 'Dzień zepsucia (wykres kontrolny)', kind: 'slider', default: 15, min: 1, max: 90, step: 1, format: (v) => fmtInt(v) },
  ],
  init, view, readouts,
  actions: [{ id: 'm30', label: '30 dni', run: month(30) }, { id: 'm90', label: '90 dni', run: month(90) }],
  intro: 'Wybierz sampler i siłę jego usterki; odczyty pokazują wszystkie cztery kontrole naraz (to nowe losowanie, nie liczby z kroków). Przyciski „30 dni” i „90 dni” losują nowy okres na wykresie kontrolnym, a sampler psuje się w dniu z suwaka „Dzień zepsucia”. Sprawdź sampler A przy utracie 10% i dniu zepsucia 1: pojedynczy dzień ledwie odstaje od środka, a po „90 dni” linia sumy wyraźnie wychodzi za swoje granice (odczyt „z sumy”). Potem sampler B przy 60 min: porównaj odstęp schodków przy 10 000 i przy 100 000 sesjach dnia.',
};
