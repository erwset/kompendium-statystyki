// Lekcja 10.6 — piaskownica: wszystkie pokrętła karty progowej i karty CUSUM; wspólne kawałki dla pokazów pułapek.
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, DemoAction, Env, OverlaySpec, Readout, SceneSpec } from '../../engine/types';
import { thresholdForFalseAlarms } from '../../stats/timeseries';
import {
  BASE_WEEKS, BUDGET, CUSUM_H, CUSUM_K, DAYS_WEEK, H_WEEK, K_BUDGET, SIM_RUNS, STEP_HOUR, STEP_SIZE, STREAM_DATA, STREAM_SIM,
  drawBase, expectedShown, hourName, hoursToAlarm, incidentHours, isReal, runOf, simulate,
  type Events, type Mode, type Run, type SimAcc, type SimCfg, type Spread,
} from './model';
import { chartScene } from './scene';

export interface Board { baseWeeks: number; memory: number; mode: Mode; spread: Spread; k: number; ck: number; ch: number; ev: Events }
export interface BoardState { raw: number[]; sim0: SimAcc | null; sim1: SimAcc | null }

const num = (env: Env, id: string, def: number): number => { const v = Number(env.params[id] ?? def); return Number.isFinite(v) ? v : def; };
const pick = <T extends string>(env: Env, id: string, allowed: readonly T[], def: T): T => (allowed.includes(env.params[id] as T) ? (env.params[id] as T) : def);

/** Ustawienia z parametrów; brakujące parametry biorą wartości jak w kroku 7 lekcji. */
export function boardOf(env: Env, fixed: Partial<Board> = {}): Board {
  const b: Board = {
    baseWeeks: Math.round(num(env, 'tygodnie', BASE_WEEKS)),
    memory: Math.min(0.9, Math.max(0, num(env, 'pamiec', 0))),
    mode: pick(env, 'progi', ['stale', 'sezonowe', 'osobno'] as const, 'sezonowe'),
    spread: pick(env, 'rozrzut', ['sd', 'mad'] as const, 'mad'),
    k: num(env, 'k', K_BUDGET), ck: num(env, 'luz', CUSUM_K), ch: num(env, 'h', CUSUM_H),
    ev: { incident: env.params.incydent !== false, step: Math.max(0, num(env, 'pogorszenie', STEP_SIZE)), spike: env.params.wyskok === true },
  };
  return { ...b, ...fixed, ev: { ...b.ev, ...(fixed.ev ?? {}) } };
}
export const initBoard = (env: Env, b: Board): BoardState => ({ raw: drawBase(env.rng(STREAM_DATA), b.baseWeeks, b.memory), sim0: null, sim1: null });
export const runBoard = (s: BoardState, b: Board): Run => runOf(s.raw, { baseWeeks: b.baseWeeks, ev: b.ev, mode: b.mode, spread: b.spread, k: b.k, ck: b.ck, ch: b.ch });

export function boardScene(s: BoardState, b: Board, caption: string, opts: { flat?: boolean; cusum?: boolean; mini?: boolean; stepLine?: boolean; table?: OverlaySpec } = {}): SceneSpec {
  const run = runBoard(s, b), { a } = run, baseLen = b.baseWeeks * H_WEEK;
  return chartScene({
    obs: a.obs, band: { lim: a.lim, k: b.k }, alarms: a.alarms, flat: opts.flat,
    stepLine: b.ev.step > 0 && opts.stepLine !== false ? `pogorszenie ${fmtSigned(b.ev.step, 1)} ms` : null,
    mini: opts.mini === false ? null : { values: run.xs.slice(0, baseLen), marks: b.ev.incident ? incidentHours(b.baseWeeks) : [], text: `okres bazowy: ${fmtCount(b.baseWeeks * DAYS_WEEK, 'dzień', 'dni', 'dni')}` },
    cusum: opts.cusum === false ? null : { upper: a.cusum.upper, lower: a.cusum.lower, alarms: a.cusum.alarms, h: b.ch },
    table: opts.table ?? null,
    caption,
  });
}

const simCfg = (b: Board, shift: number): SimCfg => ({ baseWeeks: b.baseWeeks, memory: b.memory, mode: b.mode, spread: b.spread, k: b.k, ck: b.ck, ch: b.ch, shift });
/** Akcja „1 000 tygodni bez zmian” (który = 'sim0') albo „z pogorszeniem” ('sim1'). */
export function simAction(id: string, label: string, which: 'sim0' | 'sim1', fixed: Partial<Board> | ((env: Env) => Partial<Board>) = {}): DemoAction<BoardState> {
  return {
    id, label,
    *run(state, env) {
      const b = boardOf(env, typeof fixed === 'function' ? fixed(env) : fixed), shift = which === 'sim1' ? b.ev.step : 0;
      if (which === 'sim1' && shift <= 0) return { ...state, sim1: { runs: 0, thr: 0, thrSq: 0, cus: 0, detThr: 0, nThr: 0, detCus: 0, nCus: 0 } };
      const g = simulate(simCfg(b, shift), env.rng(STREAM_SIM));
      let step = g.next();
      while (!step.done) { yield { ...state, [which]: step.value }; step = g.next(); }
      return { ...state, [which]: step.value };
    },
    progress: (state) => (state[which]?.runs ?? 0) / SIM_RUNS,
  };
}
const per = (x: number, n: number, d = 2): string => (n > 0 ? fmtFixed(x / n, d) : '—');
export function simReadouts(s: BoardState): Readout[] {
  const out: Readout[] = [];
  if (s.sim0) {
    const r = s.sim0, m = r.thr / r.runs;
    out.push({ label: `bez zmian, ${fmtCount(r.runs, 'tydzień', 'tygodnie', 'tygodni')}: fałszywe alarmy na tydzień`, text: `progowa ${per(r.thr, r.runs)}, CUSUM ${per(r.cus, r.runs)}`, strong: true },
      { label: 'karta progowa: wariancja liczby alarmów w tygodniu', text: fmtFixed(r.thrSq / r.runs - m * m, 2), value: r.thrSq / r.runs - m * m });
  }
  if (s.sim1) out.push(s.sim1.runs === 0
    ? { label: 'z pogorszeniem', text: 'ustaw pogorszenie większe od 0' }
    : { label: `z pogorszeniem od poniedziałku 0:00, ${fmtCount(s.sim1.runs, 'tydzień', 'tygodnie', 'tygodni')}: średnio godzin do alarmu`, text: `progowa ${per(s.sim1.detThr, s.sim1.nThr, 1)}, CUSUM ${per(s.sim1.detCus, s.sim1.nCus, 1)}`, strong: true });
  return out;
}

const hrs = (h: number | null): string => (h === null ? 'brak' : `po ${fmtInt(h)} h`);
export const sandbox: Demo<BoardState> = {
  params: [
    { id: 'k', label: 'próg k', kind: 'slider', default: K_BUDGET, min: 1.5, max: 5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'budzet', label: 'budżet fałszywych alarmów na tydzień', kind: 'slider', default: BUDGET, min: 0.1, max: 10, step: 0.1, scale: 'log', format: (v) => fmtNum(v, 1) },
    { id: 'tygodnie', label: 'okres bazowy (tygodnie)', kind: 'slider', default: BASE_WEEKS, min: 1, max: 8, step: 1, format: (v) => fmtInt(v) },
    { id: 'rozrzut', label: 'rozrzut liczony z', kind: 'choice', default: 'mad', options: [{ value: 'sd', label: 'odchylenia' }, { value: 'mad', label: 'MAD (odporny)' }] },
    { id: 'progi', label: 'progi', kind: 'choice', default: 'sezonowe', options: [{ value: 'stale', label: 'stałe' }, { value: 'sezonowe', label: 'sezonowe (rozrzut wspólny)' }, { value: 'osobno', label: 'osobno dla każdej godziny' }] },
    { id: 'pogorszenie', label: `pogorszenie od ${hourName(STEP_HOUR)} (ms)`, kind: 'slider', default: STEP_SIZE, min: 0, max: 1.5, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'wyskok', label: 'pojedynczy wyskok', kind: 'toggle', default: false },
    { id: 'incydent', label: 'incydent w okresie bazowym', kind: 'toggle', default: true },
    { id: 'pamiec', label: 'pamięć szumu (korelacja sąsiednich godzin)', kind: 'slider', default: 0, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'luz', label: 'CUSUM: luz', kind: 'slider', default: CUSUM_K, min: 0.25, max: 1.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'h', label: 'CUSUM: próg', kind: 'slider', default: CUSUM_H, min: 2, max: 10, step: 0.5, format: (v) => fmtFixed(v, 1) },
  ],
  init: (env) => initBoard(env, boardOf(env)),
  view: (s, env) => boardScene(s, boardOf(env), 'Pas: granice karty progowej. Na dole: sumy CUSUM. Pomarańczowe kropki: alarmy.'),
  readouts: (s, env) => {
    const b = boardOf(env), { a } = runBoard(s, b), budget = Math.min(10, Math.max(0.1, num(env, 'budzet', BUDGET)));
    const real = (ts: readonly number[]): number => ts.filter((t) => isReal(t, b.ev)).length;
    const lo = Math.min(...a.lim.spread), hi = Math.max(...a.lim.spread);
    const out: Readout[] = [
      { label: 'oczekiwane fałszywe alarmy na tydzień (wzór, niezależny szum)', text: fmtFixed(expectedShown(b.k), 3), value: expectedShown(b.k), strong: true },
      { label: `próg na budżet ${fmtNum(budget, 1)} na tydzień`, text: fmtFixed(thresholdForFalseAlarms(budget, H_WEEK), 2), value: thresholdForFalseAlarms(budget, H_WEEK) },
      { label: 'rozrzut z okresu bazowego (ms)', text: hi - lo < 1e-9 ? fmtFixed(lo, 2) : `od ${fmtFixed(lo, 2)} do ${fmtFixed(hi, 2)}`, ...(hi - lo < 1e-9 ? { value: lo } : {}) },
      { label: 'karta progowa: alarmy w tym tygodniu', text: `${fmtInt(a.alarms.length)} (prawdziwe ${fmtInt(real(a.alarms))})` },
      { label: 'karta CUSUM: alarmy w tym tygodniu', text: `${fmtInt(a.cusum.alarms.length)} (prawdziwe ${fmtInt(real(a.cusum.alarms))})` },
    ];
    if (b.ev.step > 0) out.push({ label: 'pierwszy alarm po pogorszeniu', text: `progowa ${hrs(hoursToAlarm(a.alarms))}, CUSUM ${hrs(hoursToAlarm(a.cusum.alarms))}` });
    return [...out, ...simReadouts(s)];
  },
  actions: [simAction('bez-zmian', `${fmtInt(SIM_RUNS)} tygodni bez zmian`, 'sim0'), simAction('z-pogorszeniem', `${fmtInt(SIM_RUNS)} tygodni z pogorszeniem`, 'sim1')],
  intro: 'Ustaw próg, sposób liczenia rozrzutu i długość okresu bazowego, potem sprawdź budżet akcją „tygodnie bez zmian” i szybkość wykrycia akcją „z pogorszeniem”. Pole „Ziarno” pod sceną losuje nowy szum.',
};
