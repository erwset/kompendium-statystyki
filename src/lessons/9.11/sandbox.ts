/**
 * Piaskownica 9.11: liczba graczy, sesji na gracza, rozrzut poziomów graczy, szum sesji, prawdziwa średnia, nierówne liczby sesji,
 * widok sesje / gracze i akcja „4 000 powtórzeń”. Domyślne ustawienia dają te same dane co kroki 1–4 (równe grupy z kwantyli).
 */
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Readout, SceneSpec } from '../../engine/types';
import {
  G0, M0, MAX_PER_PLAYER_UNEQUAL, MU0, SIGMA0, SIM_CHUNK, SIM_REPS, SIM_SHOW, TAU0,
  buildEqual, buildUnequal, fitOf, simulateReps, type Dataset, type Fit, type Rep, type Sim,
} from './model';
import { rangeText, sessionsScene, simScene } from './scene';

interface Sand { data: Dataset; fit: Fit; sim: Sim | null; unequal: boolean; mu: number; tau: number; sigma: number }

const num = (v: unknown): number => Number(v);
const ms = (v: number): string => `${fmtFixed(v, 1)} ms`;
const M_VALUES = [2, 5, 10, 30, 100, 300, 500];
const CAP_SESJE = 'Każda kulka to jedna sesja. Klamry: cienka to przedział naiwny, gruba pomarańczowa to przedział grupowy. Przerywana linia to budżet.';

function view(d: Sand, env: { params: Record<string, unknown> }): SceneSpec {
  if (d.sim) return simScene(d.sim, d.mu, `Pierwsze ${fmtInt(SIM_SHOW)} z ${fmtInt(d.sim.done)} powtórzeń, jedno pod drugim. Przyciemnione przedziały chybiły prawdziwą średnią.`);
  const f = d.fit, players = env.params.widok === 'gracze';
  const brackets = [
    { lo: f.naiveLo, hi: f.naiveHi, color: 'muted' as const, x: 3.4, tag: 'naiwny', name: 'naiwny' },
    { lo: f.groupedLo, hi: f.groupedHi, color: 'orange' as const, x: 5.8, tag: 'grupowy', name: 'grupowy' },
  ];
  const caption = players
    ? `Kolumny to gracze, od najniższej średniej do najwyższej. Krótka kreska to średnia gracza${d.unequal ? ', pomarańczowa kreska to poziom gracza z modelu' : ''}.`
    : CAP_SESJE;
  return sessionsScene(d.data, f, { blend: players ? 1 : 0, grow: 1, over: 1, dash: players ? 1 : 0, labels: false, brackets, caption, levels: d.unequal });
}

function readouts(d: Sand): Readout[] {
  const f = d.fit;
  if (d.sim) {
    const s = d.sim;
    return [
      { label: 'przedział naiwny obejmuje prawdziwą średnią', text: `${fmtPct(s.naive / s.done, 1)} powtórzeń`, tag: 'naiwny', strong: true },
      { label: 'przedział grupowy obejmuje prawdziwą średnią', text: `${fmtPct(s.grouped / s.done, 1)} powtórzeń`, tag: 'grupowy', strong: true },
      { label: 'powtórzenia policzone', text: fmtInt(s.done), value: s.done },
      { label: 'prawdziwa średnia (tylko w symulacji)', text: ms(d.mu), value: d.mu },
    ];
  }
  const out: Readout[] = [
    { label: 'rozrzut między graczami', text: fmtFixed(f.between, 2), value: f.between, tag: 'miedzy' },
    { label: 'rozrzut wewnątrz gracza', text: fmtFixed(f.within, 2), value: f.within, tag: 'wewnatrz' },
    { label: 'korelacja wewnątrzgrupowa', text: fmtFixed(f.icc, 2), value: f.icc },
    { label: 'efekt schematu', text: fmtFixed(f.deff, 1), value: f.deff },
    { label: 'efektywna liczebność (niezależne sesje)', text: fmtInt(Math.round(f.effN)), value: f.effN },
    { label: 'przedział naiwny', text: `${rangeText(f.naiveLo, f.naiveHi)} ms`, tag: 'naiwny' },
    { label: 'przedział grupowy', text: `${rangeText(f.groupedLo, f.groupedHi)} ms`, tag: 'grupowy', strong: true },
    { label: 'ile razy przedział grupowy jest szerszy od naiwnego', text: krotnie(f.widthRatio, 1) },
  ];
  if (d.unequal) {
    const order = f.sizes.map((m, j) => ({ m, c: f.shrinkage[j] })).sort((a, b) => a.m - b.m || a.c - b.c);
    out.push(
      { label: 'sesji na gracza: najmniej i najwięcej', text: `${fmtInt(order[0].m)} i ${fmtInt(order[order.length - 1].m)}` },
      { label: 'ufność w średnią gracza: najmniej i najwięcej sesji', text: `${fmtFixed(order[0].c, 2)} i ${fmtFixed(order[order.length - 1].c, 2)}`, tag: 'poziom' },
    );
  }
  return out;
}

export const sandbox: Demo<Sand> = {
  params: [
    { id: 'g', label: 'liczba graczy', kind: 'slider', default: G0, values: [5, 10, 20, 40, 80, 200], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'm', label: 'sesji na gracza', kind: 'slider', default: M0, values: M_VALUES, scale: 'log', format: (v) => fmtInt(v), help: `Przy nierównych liczbach sesji to środkowa liczba; gracze mają od 1 do ${fmtInt(MAX_PER_PLAYER_UNEQUAL)} sesji.` },
    { id: 'tau', label: 'odchylenie poziomów graczy', kind: 'slider', default: TAU0, min: 0, max: 3, step: 0.1, format: (v) => ms(v), help: 'Odchylenie poziomów graczy, czyli to, jak bardzo różnią się ich komputery i ustawienia.' },
    { id: 'sigma', label: 'odchylenie szumu sesji', kind: 'slider', default: SIGMA0, min: 0.5, max: 4, step: 0.1, format: (v) => ms(v), help: 'Odchylenie wahań od sesji do sesji u jednego gracza.' },
    { id: 'mu', label: 'prawdziwa średnia', kind: 'slider', default: MU0, min: 16, max: 20, step: 0.1, format: (v) => ms(v) },
    { id: 'nierowne', label: 'nierówne liczby sesji', kind: 'toggle', default: false, help: `Gracze mają od 1 do ${fmtInt(MAX_PER_PLAYER_UNEQUAL)} sesji, z długim ogonem: większość mało, kilku bardzo dużo.` },
    { id: 'widok', label: 'widok', kind: 'choice', default: 'sesje', options: [{ value: 'sesje', label: 'sesje' }, { value: 'gracze', label: 'gracze' }] },
  ],
  init: (env) => {
    const g = num(env.params.g), m = num(env.params.m), tau = num(env.params.tau), sigma = num(env.params.sigma), mu = num(env.params.mu);
    const unequal = env.params.nierowne === true;
    const data = unequal ? buildUnequal(env, g, m, mu, tau, sigma) : buildEqual(env, g, m, mu, tau, sigma);
    return { data, fit: fitOf(data), sim: null, unequal, mu, tau, sigma };
  },
  view,
  readouts,
  actions: [{
    id: 'powtorzenia', label: `${fmtInt(SIM_REPS)} powtórzeń`,
    *run(d, env) {
      let acc = { naive: 0, grouped: 0, belowNaive: 0, belowGrouped: 0, shown: [] as Rep[] };
      for (let from = 0; from < SIM_REPS; from += SIM_CHUNK) {
        const to = Math.min(SIM_REPS, from + SIM_CHUNK), r = simulateReps(env.seed, d.fit.sizes, d.mu, d.tau, d.sigma, from, to);
        acc = { naive: acc.naive + r.naive, grouped: acc.grouped + r.grouped, belowNaive: acc.belowNaive + r.belowNaive, belowGrouped: acc.belowGrouped + r.belowGrouped, shown: [...acc.shown, ...r.shown] };
        if (to < SIM_REPS) yield { ...d, sim: { done: to, ...acc } };
      }
      return { ...d, sim: { done: SIM_REPS, ...acc } };
    },
    progress: (d) => (d.sim ? d.sim.done / SIM_REPS : 0),
  }],
  intro: `Przy ustawieniach domyślnych (${fmtInt(G0)} graczy po ${fmtInt(M0)} sesji, odchylenie poziomów graczy ${ms(TAU0)}, odchylenie szumu sesji ${ms(SIGMA0)}) dane są te same co w krokach. Ustaw „sesji na gracza” na ${fmtInt(Math.max(...M_VALUES))}: przedział naiwny kurczy się, a grupowy prawie stoi. Ustaw „odchylenie poziomów graczy” na 0: oba przedziały się zbliżają, bo sesje są wtedy niezależne. Włącz „nierówne liczby sesji” i przełącz „widok” na „gracze”: kreski poziomów z modelu graczy z kilkoma sesjami przesuwają się w stronę średniej ogólnej. Akcja „${fmtInt(SIM_REPS)} powtórzeń” liczy, jak często oba przedziały obejmują prawdziwą średnią. „Ziarno” pod sceną zmienia dane.`,
};
