/**
 * Piaskownica 14.23: ocena kroczącym oknem na świecie z ziarna, z suwakami ruchu, liczby dób, horyzontu,
 * mnożnika pasa C i parametrów B. Odczyty: miary trzech prognoz, pokrycie, test porównania z naiwną.
 */
import { NO_VALUE, fmtCount, fmtFixed, fmtInt, fmtP } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  C_BAND, C_MULT_MAX, EVAL_DAYS, HOURS, METHODS, METHOD_NAME, NIGHT_END, SESSIONS_PER_DAY, compareWithNaive, isNight, measuresOn,
  pairDays, pairHours, worldEval, type Evaluation, type MethodId, type WorldOptions,
} from './model';
import { barsScene, fmtMae, fmtPctPts } from './scene';

export type Measure = 'mae' | 'rmse' | 'mape' | 'smape' | 'rel';
export const MEASURE_LABEL: Record<Measure, string> = { mae: 'MAE (sesje)', rmse: 'RMSE (sesje)', mape: 'MAPE (%)', smape: 'sMAPE (%)', rel: 'względem naiwnej' };

export interface SandboxState { shown: number }

export function optionsOf(env: Env): WorldOptions {
  const p = env.params;
  return {
    spd: Number(p.spd ?? SESSIONS_PER_DAY), evalDays: Number(p.dni ?? EVAL_DAYS), horizon: Number(p.horyzont ?? HOURS), cMult: Number(p.cMult ?? C_BAND),
    hw: p.auto === false ? { alpha: Number(p.alpha), beta: Number(p.beta), gamma: Number(p.gamma) } : null,
  };
}

export interface Summary {
  n: number;
  values: Record<Measure, Record<MethodId, number>>;
  cover: Record<MethodId, { inside: number; below: number; above: number; n: number }>;
  nearZero: number;
  zeros: number;
  dm: Record<'B' | 'C', { z: number; p: number } | null>;
}

/** Miary na odsłoniętych dobach (pierwsze `shown`), z nocą albo bez. */
export const summarize = (e: Evaluation, shown: number, withNight: boolean, horizon: number): Summary => summarizeWindow(e, 0, shown, withNight, horizon);

/** Miary na dobach oceny od `from` (włącznie) do `to` (bez). */
export function summarizeWindow(e: Evaluation, from: number, to: number, withNight: boolean, horizon: number): Summary {
  const days = pairDays(e), hours = pairHours(e);
  const keep = (i: number): boolean => days[i] >= from && days[i] < to && (withNight || !isNight(hours[i]));
  const ms = { A: measuresOn(e, 'A', keep), B: measuresOn(e, 'B', keep), C: measuresOn(e, 'C', keep) };
  const rec = (f: (m: MethodId) => number): Record<MethodId, number> => ({ A: f('A'), B: f('B'), C: f('C') });
  const dmOf = (m: 'B' | 'C') => {
    const c = compareWithNaive(e, m, keep, horizon);
    return c && Number.isFinite(c.statistic) ? { z: c.statistic, p: c.pValue } : null;
  };
  return {
    n: ms.A.n,
    values: {
      mae: rec((m) => ms[m].acc.mae), rmse: rec((m) => ms[m].acc.rmse), mape: rec((m) => ms[m].acc.mape), smape: rec((m) => ms[m].acc.smape),
      rel: rec((m) => ms[m].acc.mae / ms.A.acc.mae),
    },
    cover: { A: { ...ms.A.cov }, B: { ...ms.B.cov }, C: { ...ms.C.cov } },
    nearZero: ms.A.n ? ms.A.acc.nearZeroCount : 0,
    zeros: (() => { const r = e.ev.methods[0]; let z = 0; for (let i = 0; i < r.actual.length; i++) if (keep(i) && r.actual[i] === 0) z++; return z; })(),
    dm: { B: dmOf('B'), C: dmOf('C') },
  };
}

export const fmtMeasure = (k: Measure, v: number): string => (!Number.isFinite(v) ? NO_VALUE : k === 'mape' || k === 'smape' ? fmtPctPts(v) : k === 'rel' ? fmtFixed(v, 2) : fmtMae(v));
const finite = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0);

function sandboxSummary(d: SandboxState, env: Env): { s: Summary; o: WorldOptions } {
  const o = optionsOf(env);
  return { s: summarize(worldEval(env, o), Math.min(d.shown, o.evalDays), env.params.noc !== false, o.horizon), o };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'spd', label: 'sesje na dobę', kind: 'slider', default: SESSIONS_PER_DAY, min: 100, max: 5000, step: 100, scale: 'log', format: (v) => fmtInt(v), help: 'Mniej sesji = więcej godzin z bardzo małymi wartościami.' },
    { id: 'dni', label: 'liczba dób oceny', kind: 'slider', default: EVAL_DAYS, min: 3, max: EVAL_DAYS, step: 1, format: (v) => fmtInt(v) },
    { id: 'horyzont', label: 'horyzont (godziny)', kind: 'slider', default: HOURS, min: 1, max: 2 * HOURS, step: 1, format: (v) => fmtInt(v) },
    { id: 'cMult', label: 'mnożnik pasa C', kind: 'slider', default: C_BAND, min: 0.3, max: C_MULT_MAX, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'auto', label: 'B: parametry dobrane na pierwszym oknie', kind: 'toggle', default: true },
    { id: 'alpha', label: 'B: α (poziom)', kind: 'slider', default: 0.1, min: 0.05, max: 0.9, step: 0.05, format: (v) => fmtFixed(v, 2), help: 'Działa po wyłączeniu doboru parametrów.' },
    { id: 'beta', label: 'B: β (trend)', kind: 'slider', default: 0.05, min: 0.05, max: 0.9, step: 0.05, format: (v) => fmtFixed(v, 2), help: 'Działa po wyłączeniu doboru parametrów.' },
    { id: 'gamma', label: 'B: γ (rytm)', kind: 'slider', default: 0.4, min: 0.05, max: 0.9, step: 0.05, format: (v) => fmtFixed(v, 2), help: 'Działa po wyłączeniu doboru parametrów.' },
    { id: 'miara', label: 'miara', kind: 'choice', default: 'mae', options: (Object.keys(MEASURE_LABEL) as Measure[]).map((k) => ({ value: k, label: MEASURE_LABEL[k] })) },
    { id: 'noc', label: `z nocą (godziny 0–${NIGHT_END})`, kind: 'toggle', default: true },
    { id: 'sel', label: 'Pomarańczowa prognoza', kind: 'choice', default: 'B', options: METHODS.map((m) => ({ value: m, label: `${m} — ${METHOD_NAME[m]}` })) },
  ],
  init: (env) => ({ shown: optionsOf(env).evalDays }),
  view: (d, env) => {
    const { s, o } = sandboxSummary(d, env);
    const k = (env.params.miara as Measure) ?? 'mae', sel = (env.params.sel as MethodId) ?? 'B';
    const raw = s.values[k], vals = { A: finite(raw.A), B: finite(raw.B), C: finite(raw.C) };
    const covVals = { A: s.cover.A.n ? (100 * s.cover.A.inside) / s.cover.A.n : 0, B: s.cover.B.n ? (100 * s.cover.B.inside) / s.cover.B.n : 0, C: s.cover.C.n ? (100 * s.cover.C.inside) / s.cover.C.n : 0 };
    const top = Math.max(...METHODS.map((m) => vals[m]));
    const caption = `Odsłonięte ${fmtInt(Math.min(d.shown, o.evalDays))} z ${fmtCount(o.evalDays, 'doby', 'dób', 'dób')} oceny, ${fmtCount(s.n, 'godzina', 'godziny', 'godzin')}${env.params.noc === false ? ' bez nocy' : ''}.${s.nearZero > 0 ? ` MAPE niewiarygodny: ${fmtCount(s.nearZero, 'godzina', 'godziny', 'godzin')} z prawdą bliską zera.` : ''}`;
    return barsScene([
      { title: MEASURE_LABEL[k], values: vals, text: (v) => (s.n === 0 || !Number.isFinite(raw.A) ? NO_VALUE : fmtMeasure(k, v)), max: top > 0 ? top * 1.15 : 1 },
      { title: 'pokrycie pasa 95% (%)', values: covVals, text: (v) => (s.n === 0 ? NO_VALUE : fmtPctPts(v)), max: 100 },
    ], sel, caption);
  },
  readouts: (d, env) => {
    const { s } = sandboxSummary(d, env);
    const out: Readout[] = METHODS.map((m) => ({
      label: `${m} — ${METHOD_NAME[m]}`, tag: `m-${m}`,
      text: `MAE ${fmtMeasure('mae', s.values.mae[m])} · RMSE ${fmtMeasure('rmse', s.values.rmse[m])} · MAPE ${fmtMeasure('mape', s.values.mape[m])} · sMAPE ${fmtMeasure('smape', s.values.smape[m])} · względem naiwnej ${fmtMeasure('rel', s.values.rel[m])}`,
    }));
    for (const m of METHODS) {
      const c = s.cover[m];
      out.push({ label: `pokrycie ${m}`, tag: `m-${m}`, text: c.n ? `w pasie ${fmtPctPts((100 * c.inside) / c.n)} · poniżej ${fmtInt(c.below)} · powyżej ${fmtInt(c.above)}` : NO_VALUE });
    }
    out.push({ label: 'ostrzeżenie MAPE', text: s.nearZero > 0 ? `${fmtCount(s.nearZero, 'godzina', 'godziny', 'godzin')} z prawdą bliską zera${s.zeros > 0 ? `, w tym ${fmtInt(s.zeros)} z zerem (MAPE je pomija)` : ''}` : 'brak godzin z prawdą bliską zera' });
    for (const m of ['B', 'C'] as const) {
      const t = s.dm[m];
      out.push({ label: `porównanie A − ${m} (test Diebolda–Mariano)`, text: t ? `z = ${fmtFixed(t.z, 2)}, p ${t.p < 0.001 ? '' : '= '}${fmtP(t.p)}: ${t.p < 0.05 ? 'mało prawdopodobne, że to przypadek' : 'nie do odróżnienia'}` : 'za mało godzin' });
    }
    return out;
  },
  actions: [
    {
      id: 'krok', label: 'Przesuń okno o dobę',
      // eslint-disable-next-line require-yield
      run: function* (d, env) {
        const n = optionsOf(env).evalDays;
        return { shown: d.shown >= n ? 1 : d.shown + 1 };
      },
    },
    {
      id: 'wszystkie', label: 'Oceń wszystkie doby',
      run: function* (d, env) {
        const n = optionsOf(env).evalDays;
        let k = d.shown >= n ? 0 : d.shown;
        while (k < n - 1) { k++; yield { shown: k }; }
        return { shown: n };
      },
    },
  ],
  intro: 'Przesuwaj okno o dobę i patrz, jak zmieniają się miary. Zmniejsz „sesje na dobę”, żeby zobaczyć, jak MAPE przestaje działać, a „mnożnik pasa C”, żeby sprawdzić pokrycie. Ziarno zmienisz polem „Ziarno” pod sceną.',
};

