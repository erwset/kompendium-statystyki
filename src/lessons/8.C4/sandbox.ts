/**
 * Lekcja 8.C4 — piaskownica: odwracanie znaków na wylosowanych parach.
 * Do 16 par wszystkie układy (dokładnie), powyżej — losowe odwrócenia i p = (skrajne + 1) / (odwrócenia + 1).
 * Akcja: 1 000 światów bez efektu buildu (te same ustawienia, prawdziwa zmiana 0) — odsetek alarmów wybranej miary.
 */
import { niceTicks } from '../../engine/scales';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { flatCamera, valueAxis } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, Env } from '../../engine/types';
import { oneSampleTTest, wilcoxonSignedRank } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, DIFF_SD, countExtreme, flipValues, medianS, meanS, tieEps, trimS, type SortedFn } from './model';
import { histActors } from './scene';

export const EXACT_MAX = 16;
export const ACTION_WORLDS = 1000;
export const ACTION_FLIPS = 199;
const STREAM_DATA = 61;
const STREAM_FLIPS = 62;
const STREAM_WORLDS = 63;
const BINS = 48;

/**
 * Bez „p90 różnic” ze specyfikacji (odstępstwo): po odwróceniu wszystkich znaków p90 przechodzi w −p10, nie w −p90,
 * więc rozkład p90 w świecie bez efektu nie jest symetryczny wokół zera (przy rozrzucie różnic leży prawie cały po stronie
 * dodatniej), a reguła „co najmniej tak daleko od zera” daje bezsensowne p. Miary zostają symetryczne: średnia, mediana, ucinane.
 */
export const SB_MEASURES: Record<string, { label: string; fn: SortedFn }> = {
  srednia: { label: 'średnia', fn: meanS },
  mediana: { label: 'mediana', fn: medianS },
  ...Object.fromEntries([0.1, 0.2, 0.3, 0.4].map((q) => [`u${Math.round(q * 100)}`, { label: `średnia ucinana ${fmtPct(q)}`, fn: trimS(q) }])),
};
const measureKey = (v: unknown): string => (typeof v === 'string' && v in SB_MEASURES ? v : 'u20');

interface Settings {
  n: number;
  flips: number;
  change: number;
  outlier: number;
  learning: number;
  measure: string;
}
export interface SandboxState {
  s: Settings;
  diffs: number[];
  obs: number;
  values: Float64Array;
  exact: boolean;
  extreme: number;
  p: number;
  tP: number;
  wP: number;
  done: number;
  alarms: number;
}

const settingsOf = (env: Env): Settings => ({
  n: Math.round(Number(env.params.n)),
  flips: Math.round(Number(env.params.flips)),
  change: Number(env.params.change),
  outlier: Number(env.params.outlier),
  learning: Number(env.params.learning),
  measure: measureKey(env.params.measure),
});

/** Różnice jednej próby: prawdziwa zmiana − uczenie + szum; pierwsza para dostaje odstającą wartość. */
export function drawDiffs(s: Settings, change: number, rng: Rng): number[] {
  return Array.from({ length: s.n }, (_, i) => change - s.learning + rng.normal(0, DIFF_SD) + (i === 0 ? s.outlier : 0));
}

function test(s: Settings, diffs: number[], rng: Rng): Pick<SandboxState, 'obs' | 'values' | 'exact' | 'extreme' | 'p'> {
  const exact = s.n <= EXACT_MAX;
  const fn = SB_MEASURES[s.measure].fn;
  const { obs, values } = exact ? flipValues(diffs, [fn], { exact: true }) : flipValues(diffs, [fn], { B: s.flips, rng });
  const extreme = countExtreme(values[0], obs[0], tieEps(diffs));
  return { obs: obs[0], values: values[0], exact, extreme, p: exact ? extreme / values[0].length : (extreme + 1) / (values[0].length + 1) };
}

const CAM = flatCamera(22, 14, [0, 0, 0]);
const ROW = { x0: -6.8, x1: 6.8, y0: 2.6, y1: 6.4 };
const HIST = { x0: -6.8, x1: 6.8, y0: -8.8, y1: 0.6 };

function niceDomain(lo: number, hi: number): [number, number] {
  const t = niceTicks(lo, hi, 5);
  return [Math.min(lo, t[0]), Math.max(hi, t[t.length - 1])];
}

function rowActors(diffs: readonly number[]): ActorSpec[] {
  const domain = niceDomain(Math.min(0, ...diffs), Math.max(0, ...diffs));
  const x = (v: number): number => ROW.x0 + ((v - domain[0]) / (domain[1] - domain[0])) * (ROW.x1 - ROW.x0);
  const axisY = ROW.y0 + 0.9;
  const pitch = 0.2;
  const cols = diffs.map((d) => Math.round((x(d) - ROW.x0) / pitch));
  const counts = new Map<number, number>();
  for (const c of cols) counts.set(c, (counts.get(c) ?? 0) + 1);
  const rise = Math.min(0.22, (ROW.y1 - 0.6 - axisY) / Math.max(1, ...counts.values()));
  const level = new Map<number, number>();
  const items: BlockItem[] = diffs.map((d, i) => {
    const l = level.get(cols[i]) ?? 0;
    level.set(cols[i], l + 1);
    return { key: `d${i}`, pos: [x(d), axisY + 0.03 + rise / 2 + l * rise, 0], size: [0.19, rise * 0.92, 0.05], color: 'neutral', info: `para ${fmtInt(i + 1)}: ${fmtFixed(d, 2)} ms` };
  });
  return [
    { kind: 'blocks', id: 'sb-roznice', shape: 'box', items },
    valueAxis('sb-axis', domain, ROW.x0, ROW.x1, axisY, 'różnica po − przed (ms)', (v) => fmtNum(v, 1)),
    { kind: 'lines', id: 'sb-zero', series: [{ key: 'zero', points: [[x(0), axisY, 0.04], [x(0), axisY + 1.2, 0.04]], color: 'ink', width: 2, dashed: true }] },
    { kind: 'labels', id: 'sb-tytul', items: [{ key: 't', pos: [ROW.x0, ROW.y1, 0], text: `${fmtCount(diffs.length, 'para', 'pary', 'par')}: różnice`, style: 'title', anchor: 'left', keepLit: true }] },
  ];
}

function histDomain(st: SandboxState): [number, number] {
  let m = Math.abs(st.obs);
  for (const v of st.values) m = Math.max(m, Math.abs(v));
  const top = Math.max(0.5, Math.ceil((m * 1.05) / 0.5) * 0.5);
  return [-top, top];
}

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe pary z ustawień suwaków (to nie są gracze z kroków), więc liczby różnią się od kroków nawet przy ustawieniach domyślnych. Ustaw liczbę par, prawdziwą zmianę, odstającą parę i efekt uczenia, wybierz miarę. Do ${fmtInt(EXACT_MAX)} par karta przechodzi wszystkie układy znaków, powyżej losuje odwrócenia. Akcja liczy ${fmtInt(ACTION_WORLDS)} światów bez efektu buildu (prawdziwa zmiana 0, reszta ustawień bez zmian; w każdym świecie ${fmtInt(ACTION_FLIPS)} losowych odwróceń) i podaje odsetek alarmów (p ≤ ${fmtPct(ALPHA)}). Porównaj go bez efektu uczenia i z nim.`,
  params: [
    { id: 'n', label: 'liczba par', kind: 'slider', default: 12, min: 4, max: 200, step: 1, format: (v) => fmtInt(v) },
    { id: 'flips', label: `liczba odwróceń (powyżej ${fmtInt(EXACT_MAX)} par)`, kind: 'slider', default: 4999, values: [999, 1999, 4999], format: (v) => fmtInt(v) },
    { id: 'change', label: 'prawdziwa zmiana', kind: 'slider', default: -0.8, min: -2, max: 1, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
    { id: 'outlier', label: 'odstająca para', kind: 'slider', default: 0, min: 0, max: 20, step: 0.5, format: (v) => `${fmtSigned(v, 1)} ms` },
    { id: 'learning', label: 'efekt uczenia', kind: 'slider', default: 0, min: 0, max: 1, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'measure', label: 'miara', kind: 'choice', default: 'u20', options: Object.entries(SB_MEASURES).map(([value, m]) => ({ value, label: m.label })) },
  ],
  init: (env) => {
    const s = settingsOf(env);
    const diffs = drawDiffs(s, s.change, env.rng(STREAM_DATA));
    const t = oneSampleTTest(diffs);
    const w = wilcoxonSignedRank(diffs);
    return { s, diffs, ...test(s, diffs, env.rng(STREAM_FLIPS)), tP: t.pValue, wP: w.pValue, done: 0, alarms: 0 };
  },
  view: (st) => {
    const total = st.values.length;
    const actors: ActorSpec[] = [
      ...rowActors(st.diffs),
      ...histActors(st.values, {
        band: HIST,
        domain: histDomain(st),
        binWidth: (2 * histDomain(st)[1]) / BINS,
        count: total,
        obs: st.obs,
        eps: tieEps(st.diffs),
        title: st.exact ? `${fmtInt(total)} układów znaków` : `${fmtInt(total)} losowych odwróceń`,
        axisTitle: `${SB_MEASURES[st.s.measure].label} w świecie bez efektu (ms)`,
        note: `p = ${fmtP(st.p)}`,
      }),
    ];
    return { camera: CAM, actors, caption: 'U góry różnice w parach, na dole miara we wszystkich (albo losowych) układach znaków; pomarańczowe — co najmniej tak skrajne.' };
  },
  readouts: (st) => {
    const out = [
      { label: SB_MEASURES[st.s.measure].label, text: `${fmtFixed(st.obs, 2)} ms`, value: st.obs, tag: 'wynik' },
      { label: 'co najmniej tak skrajne', text: `${fmtInt(st.extreme)} z ${fmtInt(st.values.length)}` },
      {
        label: st.exact ? 'p dokładne' : 'p z losowania',
        text: st.exact ? `${fmtInt(st.extreme)} / ${fmtInt(st.values.length)} = ${fmtFixed(st.p, 4)}` : `(${fmtInt(st.extreme)} + 1) / (${fmtInt(st.values.length)} + 1) = ${fmtFixed(st.p, 4)}`,
        value: st.p,
        strong: true,
      },
      { label: 'p testu t dla par', text: fmtP(st.tP) },
      { label: 'p testu Wilcoxona dla par', text: fmtP(st.wP) },
    ];
    if (st.done > 0) out.push({ label: `alarmy w światach bez efektu (${fmtInt(st.done)})`, text: fmtPct(st.alarms / st.done, 1), value: st.alarms / st.done, strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(ACTION_WORLDS)} światów bez efektu`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        const fn = SB_MEASURES[st.s.measure].fn;
        let alarms = 0;
        for (let w = 1; w <= ACTION_WORLDS; w++) {
          const d = drawDiffs(st.s, 0, rng);
          const { obs, values } = flipValues(d, [fn], { B: ACTION_FLIPS, rng });
          if ((countExtreme(values[0], obs[0], tieEps(d)) + 1) / (ACTION_FLIPS + 1) <= ALPHA + 1e-12) alarms++;
          if (w % 50 === 0 && w < ACTION_WORLDS) yield { ...st, done: w, alarms };
        }
        return { ...st, done: ACTION_WORLDS, alarms };
      },
    },
  ],
};
