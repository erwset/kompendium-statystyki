/**
 * Lekcja 7.12 — piaskownica i wspólna symulacja badań (także dla pokazów pułapek).
 * Jedno badanie = dwie średnie grup losowane wprost z dzwonu o odchyleniu (odchylenie / √liczba sesji).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  MARGIN, SD, STREAM_SIM, analyze, drawDiff, powerEquiv, powerNonInf, r2, seExact, verdictOf, type Analysis,
} from './model';
import { L_STEPS, VERDICT_TEXT, range2, sceneOf, type Layout } from './scene';

export type Mode = 'nie' | 'rown';
export interface SimState {
  truth: number; n: number; sd: number; margin: number; mode: Mode;
  /** Margines dopasowany do danych: górny koniec 90% przedziału + FIT_EXTRA (pułapka 2). */
  fit: boolean;
  diff: number;
  batch: readonly number[] | null;
}
export const BATCH = 100;
export const FIT_EXTRA = 0.05;
const NICE = [0.3, 0.6, 1, 1.5, 2.5, 4, 6, 8];

export function simInit(env: Env, o: Omit<SimState, 'diff' | 'batch'>): SimState {
  return { ...o, diff: drawDiff(env.rng(STREAM_SIM), o.truth, o.n, o.sd), batch: null };
}
const seOfState = (s: SimState): number => seExact(s.n, s.sd);
/** Margines użyty w danym badaniu (stały albo dopasowany do jego przedziału). */
export const marginFor = (s: SimState, diff: number): number => (s.fit ? r2(analyze(diff, seOfState(s), 0).hi90 + FIT_EXTRA) : s.margin);
export function judge(s: SimState, diff: number): { a: Analysis; ok: boolean } {
  const a = analyze(diff, seOfState(s), marginFor(s, diff));
  return { a, ok: s.mode === 'nie' ? a.nonInferior : a.equivalent };
}
export function verdictText(s: SimState, a: Analysis): string {
  if (s.mode === 'rown') return VERDICT_TEXT[verdictOf(a)];
  if (a.nonInferior) return '„nie gorzej niż” wykazane';
  return a.lo95 > 0 ? 'istotnie gorzej' : '„nie gorzej” nie wykazane';
}
export function* runBatch(s: SimState, env: Env): Generator<SimState, SimState> {
  const rng = env.rng(STREAM_SIM + 1);
  const out: number[] = [];
  for (let i = 0; i < BATCH; i++) {
    out.push(drawDiff(rng, s.truth, s.n, s.sd));
    if ((i + 1) % 20 === 0 && i + 1 < BATCH) yield { ...s, batch: [...out] };
  }
  return { ...s, batch: out };
}
export const batchCount = (s: SimState, pick: (x: { a: Analysis; ok: boolean }) => boolean): number =>
  (s.batch ?? []).reduce((k, d) => k + (pick(judge(s, d)) ? 1 : 0), 0);

export function simScene(s: SimState, layout: Layout, caption: string): SceneSpec {
  const se = seOfState(s), cur = judge(s, s.diff), m = marginFor(s, s.diff);
  const need = Math.max(1.5 * m, Math.abs(s.truth) + 4.5 * se);
  const R = NICE.find((v) => v >= need) ?? NICE[NICE.length - 1];
  return sceneOf({
    layout, domain: [-R, R], margin: m, worse: true, better: s.mode === 'rown',
    rows: [{ key: 'biezace', y: layout.yTop - 1.2, lo90: cur.a.lo90, hi90: cur.a.hi90, lo95: cur.a.lo95, hi95: cur.a.hi95, color: 'accent',
      text: `to badanie: 90% ${range2(cur.a.lo90, cur.a.hi90)} ms → ${verdictText(s, cur.a)}` }],
    many: s.batch?.map((d) => { const j = judge(s, d); return { lo: j.a.lo90, hi: j.a.hi90, ok: j.ok }; }),
    caption,
  });
}

export function simReadouts(s: SimState): Readout[] {
  const se = seOfState(s), { a } = judge(s, s.diff), m = marginFor(s, s.diff);
  const power = s.mode === 'nie' ? powerNonInf(s.truth, se, m) : powerEquiv(s.truth, se, m);
  const out: Readout[] = [
    { label: 'przedział 90%', text: `${range2(a.lo90, a.hi90)} ms`, tag: 'wynik' },
    { label: 'przedział 95%', text: `${range2(a.lo95, a.hi95)} ms` },
    { label: 'p „pogorszenie ≥ margines”', text: fmtP(a.pWorse), value: a.pWorse },
    { label: 'p „poprawa ≥ margines”', text: fmtP(a.pBetter), value: a.pBetter },
    { label: 'p zwykłego testu', text: fmtP(a.pTwo), value: a.pTwo },
    { label: 'werdykt', text: verdictText(s, a), strong: true },
    { label: `moc (rachunek, ${s.mode === 'nie' ? '„nie gorzej”' : 'równoważność'})`, text: fmtPct(power), value: power },
  ];
  if (s.batch) out.push({ label: `wykazane w ${fmtInt(s.batch.length)} badaniach`, text: fmtInt(batchCount(s, (j) => j.ok)), value: batchCount(s, (j) => j.ok), tag: 'wykazane', strong: true });
  return out;
}

export const sandbox: Demo<SimState> = {
  params: [
    { id: 'prawda', label: 'Prawdziwa różnica', kind: 'slider', default: 0, min: -0.5, max: 0.5, step: 0.01, format: (v) => `${fmtSigned(v, 2)} ms` },
    { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: 40, min: 40, max: 50000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'sd', label: 'Odchylenie sesji', kind: 'slider', default: SD, min: 2, max: 6, step: 0.02, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'margines', label: 'Margines', kind: 'slider', default: MARGIN, min: 0.05, max: 1, step: 0.01, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'tryb', label: 'Tryb', kind: 'choice', default: 'nie', options: [{ value: 'nie', label: '„nie gorzej niż”' }, { value: 'rown', label: 'równoważność' }] },
  ],
  init: (env) => simInit(env, {
    truth: Number(env.params.prawda), n: Math.round(Number(env.params.n)), sd: Number(env.params.sd), margin: Number(env.params.margines),
    mode: env.params.tryb === 'rown' ? 'rown' : 'nie', fit: false,
  }),
  view: (s) => simScene(s, L_STEPS, 'Fioletowy: jedno badanie (gruby 90%, cienki 95%). Po „100 badań”: pomarańczowe wykazały, szare nie.'),
  readouts: simReadouts,
  actions: [{ id: 'sto', label: '100 badań', run: runBatch, progress: (s) => (s.batch?.length ?? 0) / BATCH }],
  intro: 'Ustaw prawdziwą różnicę, liczbę sesji, odchylenie i margines. Odczyt „moc” to rachunek; przycisk „100 badań” sprawdza go symulacją. Zacznij od 40 sesji, potem przesuń suwak „Sesji na grupę” na ok. 5 000.',
};
