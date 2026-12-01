/**
 * Lekcja 7.5 — piaskownica: wszystkie miary wielkości efektu naraz, z dzwonu; szansa przewagi także z par (n ≤ 200).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { pairsWonByB } from '../../stats/htest';
import { CRASH_BEFORE, DIFF_A, MEAN_BEFORE, N_A, RR_FIXED, SD, STREAM_SANDBOX, THRESH_MS, THRESH_PP, Z95, ciOf, pOfZ, rateMeasures, seDiff, seRates, supBell, verdictOf } from './model';
import { CAM, barActors, ciText, diffScene, pText, rateTable } from './scene';

export const PAIRS_MAX_N = 200;
export const VERDICT_LABEL = { warte: 'warte uwagi', 'za-male': 'pewne, ale za małe', niepewna: 'wielkość niepewna' } as const;

interface Box { supPairs: number | null }
const num = (env: Env, id: string, def: number): number => (Number.isFinite(Number(env.params[id])) ? Number(env.params[id]) : def);
function read(env: Env) {
  const effect = num(env, 'efekt', Math.abs(DIFF_A)), sd = num(env, 'sd', SD), n = Math.max(2, Math.round(num(env, 'n', N_A)));
  const p0 = num(env, 'p0', CRASH_BEFORE), rr = num(env, 'rr', RR_FIXED), thr = num(env, 'prog', THRESH_MS);
  const diff = -effect, se = seDiff(sd, n), z = Math.abs(diff) / se, [lo, hi] = ciOf(diff, se);
  const m = rateMeasures(p0, Math.min(0.999, rr * p0)), seR = seRates(m.p0, m.p1, n);
  return { effect, sd, n, p0, rr, thr, diff, se, z, p: pOfZ(z), lo, hi, d: effect / sd, m, rLo: m.rd - Z95 * seR, rHi: m.rd + Z95 * seR };
}

export const sandbox: Demo<Box> = {
  params: [
    { id: 'efekt', label: 'Spadek czasu klatki (ms)', kind: 'slider', default: Math.abs(DIFF_A), min: 0, max: 4, step: 0.05, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'sd', label: 'Odchylenie sesji (ms)', kind: 'slider', default: SD, min: 2, max: 8, step: 0.01, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: N_A, min: 10, max: 200_000, step: 1, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'p0', label: 'Odsetek awarii przed', kind: 'slider', default: CRASH_BEFORE, min: 0.005, max: 0.6, step: 0.005, format: (v) => fmtPct(v, 1) },
    { id: 'rr', label: 'Ryzyko względne', kind: 'slider', default: RR_FIXED, min: 0.5, max: 1.5, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'prog', label: 'Próg ważności (ms)', kind: 'slider', default: THRESH_MS, min: 0.1, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
  ],
  init: (env) => {
    const v = read(env);
    if (v.n > PAIRS_MAX_N) return { supPairs: null };
    const r = env.rng(STREAM_SANDBOX);
    const before = Array.from({ length: v.n }, () => r.normal(MEAN_BEFORE, v.sd));
    const after = Array.from({ length: v.n }, () => r.normal(MEAN_BEFORE - v.effect, v.sd));
    return { supPairs: pairsWonByB(after, before) / (v.n * v.n) };
  },
  view: (_b, env) => {
    const v = read(env);
    const span = Math.max(Math.abs(v.lo), Math.abs(v.hi), v.thr) * 1.1;
    const domain: [number, number] = [Math.min(v.lo, -v.thr) - 0.1 * span, Math.max(v.hi, v.thr) + 0.1 * span];
    const dv = diffScene({
      camera: CAM, domain, x0: -8, x1: 8, axisY: -8, bandTop: -1.6, thr: v.thr, ticks: 5,
      rows: [{ key: 'w', title: `różnica ${fmtFixed(v.diff, 2)} ms, przedział ${ciText(v.lo, v.hi)}`, diff: v.diff, lo: v.lo, hi: v.hi, y: -4.2, note: VERDICT_LABEL[verdictOf(v.lo, v.hi, v.thr)], noteColor: 'orange' }],
      caption: 'Góra: awarie przed i po. Dół: różnica czasu klatki z przedziałem 95% na tle pasa „za mało, żeby się liczyło”.',
      bandText: 'za mało, żeby się liczyło',
    });
    return { ...dv, actors: [...barActors(v.m.p0, v.m.p1, -8.5, 1.4, 6.5), ...dv.actors], overlays: [rateTable(v.m)] };
  },
  readouts: (b, env): Readout[] => {
    const v = read(env);
    return [
      { label: 'różnica (po − przed)', text: `${fmtFixed(v.diff, 2)} ms`, value: v.diff, strong: true },
      { label: 'zmiana względna', text: fmtPct(v.diff / MEAN_BEFORE, 1), value: v.diff / MEAN_BEFORE },
      { label: 'd Cohena', text: fmtFixed(v.d, 3), value: v.d, tag: 'd', strong: true },
      { label: 'szansa przewagi z dzwonu', text: fmtPct(supBell(v.d), 1), value: supBell(v.d) },
      b.supPairs === null
        ? { label: 'szansa przewagi z par', text: `tylko przy liczbie sesji do ${fmtInt(PAIRS_MAX_N)}` }
        : { label: 'szansa przewagi z par (nowe losowanie)', text: fmtPct(b.supPairs, 1), value: b.supPairs },
      { label: 'wartość p (z dzwonu)', text: pText(v.p) },
      { label: 'przedział 95% (ms)', text: ciText(v.lo, v.hi) },
      { label: `werdykt: czas klatki (próg ${fmtFixed(v.thr, 1)} ms)`, text: VERDICT_LABEL[verdictOf(v.lo, v.hi, v.thr)] },
      { label: 'przedział różnicy ryzyk (punkty procentowe)', text: ciText(v.rLo * 100, v.rHi * 100, 1) },
      { label: `werdykt: awarie (próg ${fmtNum(THRESH_PP * 100)} punkt procentowy)`, text: VERDICT_LABEL[verdictOf(v.rLo, v.rHi, THRESH_PP)] },
    ];
  },
  intro: 'Ustawienia domyślne to raport A i awarie z kroku 4. Przesuń „Sesji na grupę” do końca: p spada, przedział się kurczy, a d i szansa przewagi stoją. Potem zmieniaj próg i patrz, jak zmienia się werdykt.',
};
