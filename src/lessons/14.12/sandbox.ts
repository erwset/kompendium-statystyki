/**
 * 14.12 — piaskownica: AUC modelu, odsetek odchodzących, próg; dane: 20 graczy / dwa dzwony / 2 000 graczy ze świata.
 * Precyzja zawsze dla odsetka z suwaka: precyzja = częstość × czułość / (częstość × czułość + (1 − częstość) × odsetek fałszywych alarmów).
 */
import { NO_VALUE, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { rocAuc, rocCurve } from '../../stats/predict';
import {
  AUC_POP, CHURNED, PREV_LOW, SCORES, WORLD_N, bellsAveragePrecision, bellsCurve, callsAt, countsAt, dataAveragePrecision, drawWorld, fprAt, precisionAt, round, shiftOf, tprAt,
  type Bells, type Curve,
} from './model';
import { ROC_SMALL, bellsLeft, callsTable, fr, ft, plotScene, prCurve, type Left } from './scene';

export const SANDBOX_PREV = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];
const fmtPrev = (v: number): string => fmtPct(v, v < 0.01 ? 1 : 0);
const BINS = 20;

export interface SandboxState {
  mode: string; prev: number; threshold: number; left: Left; roc: Curve; auc: number; ap: number; tpr: number; fpr: number; dataPrev: number;
}

function histOf(scores: readonly number[], y: readonly number[], cls: number): number[] {
  const h = new Array<number>(BINS).fill(0);
  scores.forEach((s, i) => { if (y[i] === cls) h[Math.min(BINS - 1, Math.floor(s * BINS))]++; });
  return h;
}

function fromData(mode: string, scores: readonly number[], y: readonly number[], prev: number, t: number, left: Left): SandboxState {
  const r = rocCurve(y, scores), roc = { fpr: Array.from(r.fpr), tpr: Array.from(r.tpr) };
  const c = countsAt(t, scores, y), n1 = c.tp + c.fn, n0 = c.fp + c.tn;
  return { mode, prev, threshold: t, left, roc, auc: rocAuc(y, scores), ap: dataAveragePrecision(roc, prev), tpr: c.tp / n1, fpr: c.fp / n0, dataPrev: n1 / (n1 + n0) };
}

export function sandboxState(env: Env): SandboxState {
  const mode = String(env.params.dane), prev = Number(env.params.odsetek), t = Number(env.params.prog);
  if (mode === '20') return fromData(mode, SCORES, CHURNED, prev, t, { kind: 'blocks' });
  if (mode === 'swiat') {
    const w = drawWorld(env);
    return fromData(mode, w.scores, w.y, prev, t, { kind: 'hist', leave: histOf(w.scores, w.y, 1), stay: histOf(w.scores, w.y, 0) });
  }
  const bells: Bells = { mu: shiftOf(Number(env.params.auc)), sd: 1 };
  const left = bellsLeft(bells), z = left.kind === 'bells' ? left.zLo + t * (left.zHi - left.zLo) : 0;
  return { mode, prev, threshold: t, left, roc: bellsCurve(bells), auc: Number(env.params.auc), ap: bellsAveragePrecision(bells, prev), tpr: tprAt(bells, z), fpr: fprAt(z), dataPrev: NaN };
}

/** Telefony na 100 000 graczy przy odsetku z suwaka (czułość i odsetek fałszywych alarmów pokazane z 3 miejscami). */
const callsOf = (s: SandboxState) => callsAt(s.prev, round(s.tpr, 3), round(s.fpr, 3));

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'dane', label: 'Dane', kind: 'choice', default: 'pop', options: [{ value: '20', label: `${fmtInt(SCORES.length)} graczy` }, { value: 'pop', label: 'populacja z dwóch dzwonów' }, { value: 'swiat', label: `${fmtInt(WORLD_N)} graczy ze świata` }] },
    { id: 'auc', label: 'AUC modelu (tylko populacja)', help: 'Przesuwa dzwon odchodzących: przesunięcie = pierwiastek z 2 × kwantyl normalny z AUC.', kind: 'slider', default: AUC_POP, min: 0.5, max: 0.99, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'odsetek', label: 'Odsetek odchodzących', help: 'Precyzja i średnia precyzja liczone tak, jakby odchodziła taka część graczy.', kind: 'slider', default: PREV_LOW, min: SANDBOX_PREV[0], max: SANDBOX_PREV[SANDBOX_PREV.length - 1], values: SANDBOX_PREV, scale: 'log', format: fmtPrev },
    { id: 'prog', label: 'Próg (położenie na osi wyniku)', kind: 'slider', default: 0.5, min: 0, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  ],
  init: sandboxState,
  view: (s) => {
    const pr = prCurve(s.roc, (t, f) => precisionAt(s.prev, t, f)), calls = callsOf(s);
    return plotScene({
      left: s.left, threshold: { u: s.threshold, label: `próg ${ft(s.threshold)}` },
      roc: { box: ROC_SMALL, curve: s.roc, dot: [s.fpr, s.tpr] },
      pr: { curve: pr, dot: calls.tp + calls.fp > 0 ? [s.tpr, calls.precision] : undefined, base: s.prev },
      table: callsTable(calls, fmtPrev(s.prev), s.auc, s.ap),
      caption: s.mode === 'swiat' ? 'Zarysy histogramów wyniku (prawdziwa szansa odejścia), każdy w swojej skali.' : s.mode === '20' ? `${fmtInt(SCORES.length)} graczy z lekcji 14.11: klocki po lewej.` : 'Dwa dzwony wyniku, każdy w swojej skali.',
    });
  },
  readouts: (s) => {
    const c = callsOf(s), out: Readout[] = [
      { label: 'AUC', text: fr(s.auc), value: s.auc, tag: 'roc', strong: true },
      { label: 'średnia precyzja', text: fr(s.ap), value: s.ap, tag: 'pr', strong: true },
      { label: 'czułość', text: fr(s.tpr), value: s.tpr, tag: 'odeszli' },
      { label: 'odsetek fałszywych alarmów', text: fr(s.fpr), value: s.fpr, tag: 'zostali' },
      c.tp + c.fp > 0 ? { label: 'precyzja', text: fr(c.precision), value: c.precision, tag: 'prog' } : { label: 'precyzja', text: NO_VALUE },
      c.tp > 0 ? { label: 'telefony zbędne na 1 potrzebny', text: fmtFixed(c.fp / c.tp, 1), value: c.fp / c.tp } : { label: 'telefony zbędne na 1 potrzebny', text: NO_VALUE },
    ];
    if (Number.isFinite(s.dataPrev)) out.push({ label: 'odchodzi w danych', text: fmtPct(s.dataPrev, 1), value: s.dataPrev });
    return out;
  },
  intro: `Ustaw AUC i odsetek odchodzących, potem przesuwaj próg. Krzywa ROC zależy tylko od AUC, a krzywa precyzja–czułość także od odsetka. Precyzja w tabeli jest liczona na ${fmtInt(100_000)} graczy, tak jakby odchodziła część z suwaka, także dla ${fmtInt(SCORES.length)} graczy z lekcji i dla graczy ze świata.`,
};
