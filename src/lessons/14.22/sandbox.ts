import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { seasonalNaiveForecaster } from '../../stats/forecast';
import { DEFAULT_SERVER_LOAD } from '../../world/players';
import { HIST_DAYS, HIST_WEEKS, HORIZON, LEVEL, MAX_HORIZON, WEEK, analyze, dailyBand, dailyForecast, hwDaily, serverPart, weeklySums, worldOf, type Analysis, type ServerPart } from './model';
import { CAM, dailyActors, fmtHalf, fmtSessions, weeklyActors, weeklyFit } from './scene';

export interface SandboxState {
  a: Analysis;
  hist: number[];
  futureDays: number[];
  futureWeeks: number[];
  fc: { mean: number[]; lower: number[]; upper: number[] };
  srv: ServerPart | null;
  revealed: boolean;
}

const levelOf = (env: Env): number => Number(env.params.poziom ?? '95') / 100;

export function sandboxInit(env: Env): SandboxState {
  const nW = Number(env.params.tygodnie ?? HIST_WEEKS), h = Number(env.params.horyzont ?? HORIZON), level = levelOf(env);
  const w = worldOf(env, { trendPerDay: Number(env.params.trend ?? DEFAULT_SERVER_LOAD.trendPerDay), baseSessions: Number(env.params.poziomStart ?? DEFAULT_SERVER_LOAD.baseSessions), serverSpread: Number(env.params.rozrzut ?? DEFAULT_SERVER_LOAD.serverSpread) });
  const one = env.params.zakres === 'serwer';
  const series = one ? w.servers[0] : w.total, start = HIST_DAYS - nW * WEEK, end = HIST_DAYS + h * WEEK;
  const hist = series.slice(start, HIST_DAYS), futureDays = series.slice(HIST_DAYS, end);
  const a = analyze(hist, HIST_WEEKS - nW, h, level);
  const model = String(env.params.model ?? 'trend');
  let fc: SandboxState['fc'];
  if (model === 'naiwna') {
    const f = seasonalNaiveForecaster(WEEK)(hist, h * WEEK, level);
    fc = { mean: Array.from(f.mean), lower: Array.from(f.lower), upper: Array.from(f.upper) };
  } else if (model === 'hw') fc = hwDaily(hist, h, level);
  else fc = { mean: dailyForecast(a), ...dailyBand(hist, a) };
  return { a, hist, futureDays, futureWeeks: weeklySums(futureDays), fc, srv: one ? null : serverPart(w.servers.map((s) => s.slice(start, HIST_DAYS)), a), revealed: false };
}

export function sandboxView(s: SandboxState, env: Env): SceneSpec {
  const a = s.a, first = a.first * WEEK, days = s.hist.length + s.fc.mean.length;
  const one = env.params.zakres === 'serwer';
  const fitD = [...s.hist, ...s.fc.lower, ...s.fc.upper, ...s.futureDays];
  return {
    camera: CAM,
    actors: [
      ...dailyActors({ history: s.hist, forecast: s.fc, future: s.revealed ? s.futureDays : null, fit: fitD, firstDay: first, days, level: a.level, title: one ? 'sesje dziennie (serwer 1)' : undefined }),
      ...weeklyActors({ a, trend: true, whiskers: 1, naive: true, future: s.revealed ? s.futureWeeks : null, fit: [...weeklyFit(a), ...s.futureWeeks], firstWeek: a.first, weeks: a.n + a.fc.length }),
    ],
    caption: s.revealed ? 'Niebieskie kropki za przerywaną kreską to prawdziwa przyszłość z tego samego świata.' : 'Góra: wybrany model dzienny. Dół: prosta trendu przez sumy tygodniowe i prognoza naiwna.',
  };
}

const inside = (xs: readonly number[], lo: readonly number[], up: readonly number[]): number => xs.filter((v, i) => v >= lo[i] && v <= up[i]).length;

export function sandboxReadouts(s: SandboxState): Readout[] {
  const a = s.a, out: Readout[] = [
    { label: 'równanie trendu', text: `suma tygodnia = ${fmtSessions(a.levelR)} ${a.slopeR < 0 ? '−' : '+'} ${fmtFixed(Math.abs(a.slopeR), 1)} × tydzień`, tag: 'trend' },
    { label: 'odchylenie reszt', text: `${fmtSessions(a.sdR)} sesji`, value: a.sdR },
    ...a.fWeeks.map((w, i): Readout => ({ label: `tydzień ${w}`, text: `${fmtSessions(a.fc[i])} ${fmtHalf(a.half[i])}`, value: a.fc[i], tag: 'prognoza' })),
    { label: `sobota tygodnia ${a.fWeeks[0]} (z tygodni)`, text: `${fmtSessions(a.sat)} sesji`, value: a.sat },
  ];
  if (s.srv) out.push({ label: `pas sumy serwerów, tydzień ${a.fWeeks[0]}`, text: `${fmtHalf(s.srv.halfOfSum)} wobec sumy pasów ${fmtHalf(s.srv.sumOfHalves)}`, value: s.srv.halfOfSum, tag: 'pas-sumy', strong: true });
  if (s.revealed) {
    const lo = a.fc.map((f, i) => f - a.half[i]), up = a.fc.map((f, i) => f + a.half[i]);
    out.push({ label: 'tygodnie w pasie', text: `${fmtInt(inside(s.futureWeeks, lo, up))} z ${fmtInt(s.futureWeeks.length)}`, strong: true },
      { label: 'dni w pasie modelu', text: `${fmtInt(inside(s.futureDays, s.fc.lower, s.fc.upper))} z ${fmtInt(s.futureDays.length)}` });
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'trend', label: 'Trend (sesji na dzień na serwer)', kind: 'slider', default: DEFAULT_SERVER_LOAD.trendPerDay, min: 0, max: 3, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'poziomStart', label: 'Poziom startowy (sesji dziennie na serwer)', kind: 'slider', default: DEFAULT_SERVER_LOAD.baseSessions, min: 100, max: 1000, step: 50, format: (v) => fmtInt(v) },
    { id: 'rozrzut', label: 'Rozrzut serwerów', kind: 'slider', default: DEFAULT_SERVER_LOAD.serverSpread, min: 0, max: 0.6, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'tygodnie', label: 'Tygodnie historii', kind: 'slider', default: HIST_WEEKS, min: 4, max: HIST_WEEKS, step: 1, format: (v) => fmtInt(v), help: `Zawsze ostatnie tygodnie przed tygodniem ${HIST_WEEKS}.` },
    { id: 'horyzont', label: 'Horyzont (tygodnie)', kind: 'slider', default: HORIZON, min: 1, max: MAX_HORIZON, step: 1, format: (v) => fmtInt(v) },
    { id: 'poziom', label: 'Poziom pasu', kind: 'choice', default: String(LEVEL * 100), options: ['80', '90', '95', '99'].map((v) => ({ value: v, label: `${v}%` })) },
    { id: 'model', label: 'Model dzienny (góra)', kind: 'choice', default: 'trend', options: [{ value: 'naiwna', label: 'naiwna sezonowa' }, { value: 'trend', label: 'trend × rytm' }, { value: 'hw', label: 'Holt–Winters' }] },
    { id: 'zakres', label: 'Co prognozujemy', kind: 'choice', default: 'suma', options: [{ value: 'suma', label: 'suma serwerów' }, { value: 'serwer', label: 'serwer 1' }] },
  ],
  init: sandboxInit,
  view: sandboxView,
  readouts: sandboxReadouts,
  actions: [{ id: 'odslon', label: 'Odsłoń przyszłość', *run(s) { return { ...s, revealed: true }; } }],
  intro: 'Ustawienia domyślne to świat z kroków. Skróć historię albo wydłuż horyzont i patrz, jak rosną pasy. „Odsłoń przyszłość” pokazuje prawdziwe tygodnie z tego samego świata (pole „Ziarno” pod sceną zmienia świat).',
};
