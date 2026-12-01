/**
 * Lekcja 5.8 — piaskownica: liczba sesji, próbek na sesję i korelacja wewnątrzgrupowa; akcja „1 000 powtórzeń”.
 * Przy ustawieniach domyślnych (20 × 500, korelacja 0,2) dane i powtórzenia są te same co w krokach.
 */
import { NO_VALUE, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula } from '../../engine/types';
import { ICC, PER_SESSION, P_ARENA, REPS, SESSIONS, SHOWN_PER_SESSION, SHOWN_SESSIONS, STREAM_SIM, correctedSe, deffOf, drawStudy, effOf, iccFromCounts, naiveSePts, oneStudyPct, sdSample, type Study } from './model';
import { fmtPts, sessionsTable, stationScene } from './scene';

export interface SandboxState {
  study: Study;
  sims: number[];
}

const S_VALUES = [5, 10, 20, 50, 100, 200, 500, 1000, 2000];
const M_VALUES = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const ICC_MAX = 0.9;
const num = (env: Env, id: string): number => Number(env.params[id]);
const pHat = (st: Study): number => st.counts.reduce((a, b) => a + b, 0) / (st.counts.length * st.m);

function derived(d: SandboxState) {
  const S = d.study.counts.length;
  const m = d.study.m;
  const n = S * m;
  const deff = deffOf(m, d.study.icc);
  const naive = naiveSePts(pHat(d.study), n);
  return { S, m, n, deff, eff: effOf(n, m, d.study.icc), naive, corrected: correctedSe(naive, deff), measured: iccFromCounts(d.study.counts, m) };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: SESSIONS, values: S_VALUES, min: S_VALUES[0], max: S_VALUES[S_VALUES.length - 1], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'probki', label: 'Próbek na sesję', kind: 'slider', default: PER_SESSION, values: M_VALUES, min: M_VALUES[0], max: M_VALUES[M_VALUES.length - 1], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'korelacja', label: 'Korelacja wewnątrzgrupowa', help: `Zmienia rozrzut udziałów sesji (rozkład beta) przy średniej ${fmtPct(P_ARENA)}.`, kind: 'slider', default: ICC, min: 0, max: ICC_MAX, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'splaszcz', label: 'Spłaszcz piętra', kind: 'toggle', default: false },
  ],
  init: (env) => ({ study: drawStudy(env, num(env, 'sesje'), num(env, 'probki'), num(env, 'korelacja')), sims: [] }),
  view: (d, env) => {
    const sd = d.sims.length >= 2 ? sdSample(d.sims) : null;
    return stationScene({
      study: d.study,
      flat: env.params.splaszcz === true,
      hist: d.sims.length > 0 ? { results: d.sims, label: sd === null ? 'powtórzenia badania' : `typowy rozrzut: ${fmtPts(sd, 2)}` } : undefined,
      table: sessionsTable(d.study, fmtPct(pHat(d.study), 1)),
      caption: d.sims.length > 0 ? `Powtórzenia: ${fmtInt(d.sims.length)} z ${fmtInt(REPS)}. Pomarańczowa kulka — próbka w Arenie.` : `Na scenie najwyżej ${fmtInt(SHOWN_SESSIONS)} sesji i ${fmtInt(SHOWN_PER_SESSION)} próbek z każdej; obliczenia na wszystkich.`,
    });
  },
  formulas: (d): LiveFormula[] => {
    const x = derived(d);
    return [
      { result: { label: 'efekt schematu', value: x.deff, text: fmtFixed(x.deff, 1), tag: 'efekt' },
        expr: ['1 + (', { label: 'próbek w sesji', value: x.m, text: fmtInt(x.m) }, '− 1) ×', { label: 'korelacja wewnątrzgrupowa', value: d.study.icc, text: fmtFixed(d.study.icc, 2) }] },
      { result: { label: 'efektywna liczebność', value: x.eff, text: fmtFixed(x.eff, 1), tag: 'efektywna' },
        expr: [{ label: 'liczba próbek', value: x.n, text: fmtInt(x.n) }, '/', { label: 'efekt schematu', value: x.deff, text: fmtFixed(x.deff, 1), tag: 'efekt' }] },
    ];
  },
  readouts: (d) => {
    const x = derived(d);
    const sd = d.sims.length >= 2 ? sdSample(d.sims) : null;
    return [
      { label: 'efekt schematu', text: fmtFixed(x.deff, 1), value: x.deff, tag: 'efekt' },
      { label: 'efektywna liczebność', text: fmtFixed(x.eff, 1), value: x.eff, tag: 'efektywna', strong: true },
      { label: 'wynik tej próby (udział w Arenie)', text: fmtPct(pHat(d.study), 1), value: pHat(d.study) },
      { label: 'błąd naiwny [punkty procentowe]', text: fmtFixed(x.naive, 3), value: x.naive, tag: 'naiwny' },
      { label: 'błąd ze wzoru: naiwny × pierwiastek z efektu', text: fmtFixed(x.corrected, 2), value: x.corrected, tag: 'prawdziwy' },
      sd === null ? { label: 'rozrzut z symulacji', text: `${NO_VALUE} (uruchom powtórzenia)` } : { label: `rozrzut z symulacji (${fmtInt(d.sims.length)} powtórzeń)`, text: fmtFixed(sd, 2), value: sd, strong: true },
      x.measured === null
        ? { label: 'korelacja zmierzona z bieżącej próby', text: `${NO_VALUE} (potrzeba co najmniej 2 sesji i 2 próbek w sesji)` }
        : { label: 'korelacja zmierzona z bieżącej próby', text: fmtFixed(x.measured, 2), value: x.measured },
    ];
  },
  actions: [{
    id: 'powtorzenia', label: `${fmtInt(REPS)} powtórzeń`,
    run: function* (d, env) {
      const rng = env.rng(STREAM_SIM);
      const S = d.study.counts.length;
      const chunk = Math.max(1, Math.min(100, Math.floor(40000 / S)));
      const sims: number[] = [];
      while (sims.length < REPS) {
        const stop = Math.min(REPS, sims.length + chunk);
        while (sims.length < stop) sims.push(oneStudyPct(rng, S, d.study.m, d.study.icc));
        if (sims.length < REPS) yield { ...d, sims: [...sims] };
      }
      return { ...d, sims };
    },
  }],
  intro: `Zmieniaj liczbę sesji, próbek na sesję i korelację, potem uruchom „${fmtInt(REPS)} powtórzeń”. Do sprawdzenia: korelacja ${fmtNum(0)} → efekt schematu ${fmtNum(1)} przy każdym podziale; korelacja ${fmtNum(ICC_MAX, 1)} → efektywna liczebność ledwie powyżej liczby sesji.`,
};
