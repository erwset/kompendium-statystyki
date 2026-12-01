/**
 * Lekcja 5.22 — piaskownica: szansa wylosowania, prawdziwa liczba, schemat (zdarzenia / sesje), skupienie w sesjach.
 * Ustawienia domyślne = kroki (te same strumienie): ta sama liczba w próbie i te same podpróbki zdarzeń.
 */
import { binCounts } from '../../engine/scales';
import { NO_VALUE, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout } from '../../engine/types';
import { sd } from '../../stats/describe';
import {
  CLUSTER_M, P, SIMS, STREAM_SAMPLE, STREAM_SIM, STREAM_SIM_S, TRUE_ERRORS, accuracy, clusters, drawCount, drawGroups, estimate,
  ruleOfThreeBound, seEvents, seEventsTrue, seGroups, seGroupsTrue,
} from './model';
import { BINS, sceneOf } from './scene';

export interface SandboxState {
  p: number; total: number; sess: boolean; m: number;
  k: number; sumSq: number;
  sims: number[] | null;
  /** Ile podpróbek z symulacji objęło prawdę swoim zakresem (wzór pasujący do schematu). */
  covered: number;
}

export const CHANCES = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
const pctText = (p: number): string => fmtPct(p, p < 0.01 ? 1 : 0);
const se = (d: SandboxState): number => (d.sess ? seGroups(d.sumSq, d.p) : seEvents(d.k, d.p));
const est = (d: SandboxState): number => estimate(d.k, d.p);

function domainOf(d: SandboxState): [number, number] {
  const trueSe = d.sess ? seGroupsTrue(clusters(d.total, d.m), d.p) : seEventsTrue(d.total, d.p);
  const w = Math.max(4.5 * trueSe, 0.15 * d.total, 20);
  return [Math.max(0, d.total - w), d.total + w];
}

function init(env: Env): SandboxState {
  const p = Number(env.params.p), total = Number(env.params.total), sess = env.params.schemat === 'sesje', m = Number(env.params.m);
  if (sess) {
    const g = drawGroups(env.rng(STREAM_SAMPLE), clusters(total, m), p);
    return { p, total, sess, m, k: g.k, sumSq: g.sumSq, sims: null, covered: 0 };
  }
  const k = drawCount(env.rng(STREAM_SAMPLE), total, p);
  return { p, total, sess, m, k, sumSq: k, sims: null, covered: 0 };
}

function* runSims(d: SandboxState, env: Env): Generator<SandboxState, SandboxState, void> {
  const rng = env.rng(d.sess ? STREAM_SIM_S : STREAM_SIM), c = clusters(d.total, d.m), sims: number[] = [];
  let covered = 0;
  for (let i = 0; i < SIMS; i++) {
    const g = d.sess ? drawGroups(rng, c, d.p) : (() => { const k = drawCount(rng, d.total, d.p); return { k, sumSq: k }; })();
    const e = estimate(g.k, d.p), s = d.sess ? seGroups(g.sumSq, d.p) : seEvents(g.k, d.p);
    if (Math.abs(e - d.total) <= accuracy(s)) covered++;
    sims.push(e);
    if ((i + 1) % 100 === 0 && i + 1 < SIMS) yield { ...d, sims: sims.slice(), covered };
  }
  return { ...d, sims, covered };
}

function view(d: SandboxState): ReturnType<typeof sceneOf> {
  const dom = domainOf(d), acc = accuracy(se(d));
  const max = d.sims ? Math.max(1, ...binCounts(d.sims, { min: dom[0], max: dom[1], bins: BINS })) * 1.1 : 1;
  return sceneOf({
    k: null, stretch: 0, strips: false, domain: dom, truth: d.total,
    hist: d.sims ? { sims: d.sims, n: d.sims.length, max, note: `oszacowania z ${fmtInt(d.sims.length)} podpróbek ${pctText(d.p)} ${d.sess ? 'sesji' : 'zdarzeń'}` } : null,
    marker: null, whiskers: [{ key: 'w1', est: est(d), se: se(d), y: 1.6, label: `oszacowanie ${fmtInt(est(d))} ± ${fmtInt(acc)}` }], cards: false,
    caption: d.sims ? 'Słupki: oszacowania z kolejnych podpróbek. Wąsy: zakres z jednej próby.' : 'Wąsy: oszacowanie ± dokładność z jednej próby. Przycisk „1 000 podpróbek” dorysuje histogram.',
  });
}

function formulas(d: SandboxState): LiveFormula[] {
  const pTerm = { label: 'szansa wylosowania', value: d.p, text: fmtNum(d.p, 3) };
  const scale: LiveFormula = { result: { label: 'oszacowanie liczby', value: est(d), text: fmtInt(est(d)), tag: 'oszacowanie' },
    expr: [{ label: 'liczba w próbie', value: d.k, text: fmtInt(d.k), tag: 'proba' }, '/', pTerm] };
  const s = se(d);
  const err: LiveFormula = d.sess
    ? { result: { label: 'błąd standardowy (próba sesji)', value: s, text: fmtFixed(s, 1) },
      expr: ['√((1 −', pTerm, ') /', pTerm, '² ×', { label: 'suma kwadratów błędów w sesjach', value: d.sumSq, text: fmtInt(d.sumSq), tag: 'proba' }, ')'] }
    : { result: { label: 'błąd standardowy (próba zdarzeń)', value: s, text: fmtFixed(s, 1) },
      expr: ['√(', { label: 'liczba w próbie', value: d.k, text: fmtInt(d.k), tag: 'proba' }, '× (1 −', pTerm, ')) /', pTerm] };
  return [scale, err];
}

function readouts(d: SandboxState): Readout[] {
  const s = se(d), acc = accuracy(s), lo = est(d) - acc, hi = est(d) + acc;
  const out: Readout[] = [
    { label: 'liczba w próbie', text: fmtInt(d.k), value: d.k, tag: 'proba' },
    { label: 'oszacowanie', text: fmtInt(est(d)), value: est(d), tag: 'oszacowanie', strong: true },
    { label: 'błąd standardowy ze wzoru', text: fmtFixed(s, 1), value: s },
    { label: 'rozrzut z symulacji', text: d.sims ? fmtFixed(sd(d.sims, 0), 1) : `${NO_VALUE} (uruchom „${fmtInt(SIMS)} podpróbek”)`, ...(d.sims ? { value: sd(d.sims, 0) } : {}) },
    { label: 'dokładność', text: `± ${fmtInt(acc)}`, value: acc },
    { label: 'zakres', text: lo < 0 ? `od 0 (ujemną liczbę obcinamy) do ${fmtInt(hi)}` : `od ${fmtInt(lo)} do ${fmtInt(hi)}`, tag: 'zakres' },
    { label: 'prawda w zakresie', text: d.sims ? `${fmtInt(d.covered)} z ${fmtInt(d.sims.length)} podpróbek (${fmtPct(d.covered / d.sims.length, 1)})` : NO_VALUE },
  ];
  if (d.k === 0) out.push({ label: 'zero w próbie', text: `w całości najpewniej mniej niż ${fmtInt(ruleOfThreeBound(d.p))} (reguła trzech)` });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'p', label: 'Szansa wylosowania', kind: 'slider', default: P, values: CHANCES, format: pctText },
    { id: 'total', label: 'Prawdziwa liczba zdarzeń', kind: 'slider', default: TRUE_ERRORS, min: 0, max: 100_000, step: 500, format: (v) => fmtInt(v) },
    { id: 'schemat', label: 'Co losujemy', kind: 'choice', default: 'zdarzenia', options: [{ value: 'zdarzenia', label: 'zdarzenia' }, { value: 'sesje', label: 'sesje' }] },
    { id: 'm', label: 'Skupienie: średnio błędów na sesję z błędem', help: 'Działa tylko przy losowaniu sesji.', kind: 'slider', default: CLUSTER_M, min: 1, max: 10, step: 0.1, format: (v) => fmtFixed(v, 1) },
  ],
  init, view, formulas, readouts,
  actions: [{ id: 'sym', label: `${fmtInt(SIMS)} podpróbek`, run: runSims, progress: (d) => (d.sims ? d.sims.length / SIMS : 0) }],
  intro: `Zmieniaj szansę, prawdziwą liczbę, schemat i skupienie. Przycisk „${fmtInt(SIMS)} podpróbek” sprawdza wzór symulacją: rozrzut z symulacji powinien być bliski błędowi ze wzoru, a prawda w zakresie w ok. 95% podpróbek. Sprawdź dwa brzegi: szansa 100% daje błąd 0 (to spis całości), a przy losowaniu sesji ze skupieniem 1,0 błąd jest taki sam jak przy losowaniu zdarzeń.`,
};
