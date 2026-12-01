/** Lekcja 12.10 — piaskownica: dwie kohorty, cztery metody liczenia retencji N-dniowej, akcja „100 eksportów”. */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import {
  C15, C16, DRAWN_PER_COHORT, EXPORT_DAY, HORIZON, MAX_DAY, MEAN_RETURN, N_PLAYERS, STREAM_COHORTS, STREAM_SIMS,
  analyze, drawCohort, trueRetention, type Analysis, type Player,
} from './model';
import { cohortScene } from './scene';

export type Method = 'today' | 'within' | 'mature' | 'km';
const METHODS: Array<{ value: Method; label: string }> = [
  { value: 'today', label: 'do dziś' },
  { value: 'within', label: 'w ciągu N dni, urwani jako niepowracający' },
  { value: 'mature', label: 'tylko dojrzali' },
  { value: 'km', label: 'Kaplan–Meier' },
];
const SIMS = 100, MIN_EXPORT = 30, MAX_EXPORT = 60;

interface Sims { done: number; diffs: Record<Method, number[]> }
interface SandboxState { p15: Player[]; p16: Player[]; exportDay: number; horizon: number; method: Method; sims: Sims | null }

interface Cfg { share15: number; share16: number; meanRet: number; exportDay: number; join: number; n: number; horizon: number }
const cfgOf = (env: Env): Cfg => ({
  share15: Number(env.params.share15 ?? C15.share), share16: Number(env.params.share16 ?? C16.share), meanRet: Number(env.params.mean ?? MEAN_RETURN),
  exportDay: Number(env.params.eksport ?? EXPORT_DAY), join: Number(env.params.dolaczenia ?? C16.lastDay - C16.firstDay + 1),
  n: Math.round(Number(env.params.n ?? N_PLAYERS)), horizon: Number(env.params.horyzont ?? HORIZON),
});
/** Ostatni dzień dołączeń 1.6: koniec okna dołączeń, ale najpóźniej dzień przed eksportem. */
export const lastJoin16 = (c: Cfg): number => Math.min(C16.firstDay + c.join - 1, c.exportDay - 1);

function drawPair(rng: ReturnType<Env['rng']>, c: Cfg): { p15: Player[]; p16: Player[] } {
  const a = rng.fork(), b = rng.fork();
  return {
    p15: drawCohort(a, c.n, c.share15, C15.firstDay, C15.lastDay, c.meanRet),
    p16: drawCohort(b, c.n, c.share16, C16.firstDay, lastJoin16(c), c.meanRet),
  };
}

/** Retencja N-dniowa wybraną metodą (NaN, gdy metoda nie ma danych: brak dojrzałych albo krzywa nie sięga dnia N). */
export function methodValue(a: Analysis, which: '15' | '16', m: Method, horizon: number): number {
  const curve = which === '15' ? a.curve15 : a.curve16, last = which === '15' ? a.last15 : a.last16;
  if (m === 'today') return which === '15' ? a.today15 : a.today16;
  if (m === 'within') return which === '15' ? a.within15 : a.within16;
  if (m === 'mature') return (which === '15' ? a.mature15 : a.mature16).value;
  return horizon <= last && horizon <= MAX_DAY ? curve[horizon].retention : NaN;
}

const p1 = (x: number): string => (Number.isFinite(x) ? fmtPct(x, 1) : 'brak danych');
const analysisOf = (s: SandboxState): Analysis => analyze(s.p15, s.p16, s.exportDay, s.horizon);

function bandText(a: Analysis, which: '15' | '16', s: SandboxState): string {
  const v = methodValue(a, which, s.method, s.horizon), N = s.horizon;
  const est = which === '15' ? a.mature15 : a.mature16;
  const what = s.method === 'today' ? 'wróciło do dziś' : s.method === 'within' ? `w ciągu ${N} dni, wszyscy` : s.method === 'mature' ? `dojrzali (${fmtInt(est.count)}), w ciągu ${N} dni` : `Kaplan–Meier, dzień ${N}`;
  return `${fmtInt(s.p15.length)} graczy · ${what}: ${p1(v)}`;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'share15', label: 'Udział wracających buildu 1.5', kind: 'slider', default: C15.share, min: 0.2, max: 0.8, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'share16', label: 'Udział wracających buildu 1.6', kind: 'slider', default: C16.share, min: 0.2, max: 0.8, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'mean', label: 'Średni czas do powrotu', kind: 'slider', default: MEAN_RETURN, min: 1, max: 10, step: 0.5, format: (v) => `${fmtNum(v, 1)} ${plural(v, "dzień", "dni", "dni", "dnia")}` },
    { id: 'eksport', label: 'Dzień eksportu', kind: 'slider', default: EXPORT_DAY, min: MIN_EXPORT, max: MAX_EXPORT, step: 1, format: (v) => `dzień ${fmtInt(v)}` },
    { id: 'dolaczenia', label: 'Okno dołączeń buildu 1.6', help: `Gracze buildu 1.6 zaczynają w dniach od ${C16.firstDay} przez tyle dni (najpóźniej dzień przed eksportem).`, kind: 'slider', default: C16.lastDay - C16.firstDay + 1, min: 3, max: 20, step: 1, format: (v) => fmtCount(v, "dzień", "dni", "dni") },
    { id: 'n', label: 'Graczy w kohorcie', kind: 'slider', default: N_PLAYERS, min: 100, max: 5000, step: 100, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'horyzont', label: 'Horyzont retencji N', kind: 'slider', default: HORIZON, min: 1, max: 14, step: 1, format: (v) => fmtCount(v, "dzień", "dni", "dni") },
    { id: 'metoda', label: 'Metoda na pasach kohort', kind: 'choice', default: 'km', options: METHODS },
  ],
  init: (env) => {
    const c = cfgOf(env);
    return { ...drawPair(env.rng(STREAM_COHORTS), c), exportDay: c.exportDay, horizon: c.horizon, method: (env.params.metoda ?? 'km') as Method, sims: null };
  },
  view: (s) => {
    const a = analysisOf(s);
    let top = 0;
    for (const c of [a.curve15, a.curve16]) for (const d of c) top = Math.max(top, d.upper);
    return cohortScene({
      a, p15: s.p15, p16: s.p16, days: [10, 62], band15: bandText(a, '15', s), band16: bandText(a, '16', s),
      muteBelow: s.method === 'mature' ? s.horizon : null, curves: 1, day: s.horizon, yMax: top > 0.7 ? 1 : 0.7,
      caption: `Linie: ${fmtInt(Math.min(DRAWN_PER_COHORT, s.p15.length))} z ${fmtInt(s.p15.length)} graczy, wybranych równomiernie. Panel dolny zawsze pokazuje krzywe powrotów (Kaplan–Meier); przełącznik metody zmienia liczby na pasach kohort.`,
    });
  },
  readouts: (s, env) => {
    const a = analysisOf(s), c = cfgOf(env), N = s.horizon;
    const out: Readout[] = [];
    for (const which of ['15', '16'] as const) {
      const build = which === '15' ? 'build 1.5' : 'build 1.6', share = which === '15' ? c.share15 : c.share16;
      const truth = trueRetention(share, N, c.meanRet);
      out.push({ label: `${build}: prawda modelu (${fmtCount(N, 'dzień', 'dni', 'dni')})`, text: fmtPct(truth, 1), value: truth, strong: true, tag: `b${which}` });
      for (const m of METHODS) {
        const v = methodValue(a, which, m.value, N);
        out.push(Number.isFinite(v) ? { label: `${build}: ${m.label}`, text: fmtPct(v, 1), value: v, tag: `b${which}` } : { label: `${build}: ${m.label}`, text: 'brak danych', tag: `b${which}` });
      }
      const est = which === '15' ? a.mature15 : a.mature16;
      out.push({ label: `${build}: przedział (dojrzali)`, text: Number.isFinite(est.value) ? `od ${fmtPct(est.lower, 1)} do ${fmtPct(est.upper, 1)}` : 'brak danych' });
      const curve = which === '15' ? a.curve15 : a.curve16, last = which === '15' ? a.last15 : a.last16;
      out.push({ label: `${build}: przedział (Kaplan–Meier)`, text: N <= last ? `od ${fmtPct(curve[N].lower, 1)} do ${fmtPct(curve[N].upper, 1)}` : 'brak danych' });
      out.push({ label: `${build}: dojrzali (≥ ${fmtCount(N, 'dzień', 'dni', 'dni')})`, text: fmtInt(est.count), value: est.count });
      out.push({ label: `${build}: narażeni w dniu ${N}`, text: fmtInt(curve[N].atRisk), value: curve[N].atRisk });
    }
    out.push({ label: 'build 1.6: dołączenia', text: `dni ${C16.firstDay}–${lastJoin16(c)}` });
    if (s.sims) {
      const truthDiff = 100 * (trueRetention(c.share16, N, c.meanRet) - trueRetention(c.share15, N, c.meanRet));
      out.push({ label: `${fmtInt(s.sims.done)} eksportów: prawdziwa różnica build 1.6 − build 1.5`, text: `${fmtFixed(truthDiff, 1)} punktu procentowego`, strong: true });
      for (const m of METHODS) {
        const xs = s.sims.diffs[m.value].filter(Number.isFinite);
        out.push({ label: `różnica, ${m.label}: średnio ± typowy rozrzut`, text: xs.length > 1 ? `${fmtFixed(mean(xs), 1)} ± ${fmtFixed(sd(xs, 1), 1)} punktu procentowego` : 'brak danych' });
      }
    }
    return out;
  },
  actions: [{
    id: 'eksporty', label: `${SIMS} eksportów`,
    run: function* (s, env) {
      const c = cfgOf(env), root = env.rng(STREAM_SIMS);
      const diffs: Record<Method, number[]> = { today: [], within: [], mature: [], km: [] };
      for (let k = 0; k < SIMS; k++) {
        const pair = drawPair(root.fork(), c), a = analyze(pair.p15, pair.p16, c.exportDay, c.horizon);
        for (const m of METHODS) diffs[m.value].push(100 * (methodValue(a, '16', m.value, c.horizon) - methodValue(a, '15', m.value, c.horizon)));
        if ((k + 1) % 10 === 0 && k + 1 < SIMS) yield { ...s, sims: { done: k + 1, diffs: { today: [...diffs.today], within: [...diffs.within], mature: [...diffs.mature], km: [...diffs.km] } } };
      }
      return { ...s, sims: { done: SIMS, diffs } };
    },
    progress: (s) => (s.sims ? s.sims.done / SIMS : 0),
  }],
  intro: `Ustawienia domyślne to dane z kroków. Przesuń „Dzień eksportu” na ${MAX_EXPORT}: metody „w ciągu N dni”, „tylko dojrzali” i Kaplan–Meier dają wtedy tę samą liczbę, bliską prawdy modelu, a „do dziś” zbliża się do całego udziału wracających, czyli odpowiada na inne pytanie. Przy dniu ${MIN_EXPORT} gracze buildu 1.6 mają najwyżej ${MIN_EXPORT - C16.firstDay} dni obserwacji: Kaplan–Meier i „tylko dojrzali” uczciwie mówią „brak danych”, a „do dziś” i „w ciągu N dni” podają liczbę, która tylko udaje odpowiedź. Gracze buildu 1.5 mają wtedy od ${MIN_EXPORT - C15.lastDay} do ${MIN_EXPORT - C15.firstDay} dni i dla nich Kaplan–Meier wciąż trzyma się prawdy. Akcja „${SIMS} eksportów” pokazuje, jak bardzo każda metoda myli się co do różnicy między buildami.`,
};
