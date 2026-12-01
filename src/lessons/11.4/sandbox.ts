import { fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout } from '../../engine/types';
import {
  ADOPTION, CRASH, FAMILIES, QUESTION_ON, SECTOR_SHIFT, STREAM_WORLDS, STRONG_AFTER, SWITCH_NAME, TREND_RATE, WINDOW, WINDOWS, cfgWith, dailyOf, r2,
  rowsOf, shownSum, truthOf, windowMeans, worldAlarm, type Config, type Metric, type SwitchId,
} from './model';
import { diffFormula, inputFor, sceneOf, sumFormula } from './scene';

export const WORLDS = 100;
interface SandboxState { cfg: Config; worlds: { done: number; hits: number } | null }

const toggles: ParamDef[] = FAMILIES.flatMap((f) => f.members.map((id): ParamDef => ({
  id, label: `${f.name}: ${SWITCH_NAME[id]}`, kind: 'toggle', default: QUESTION_ON.includes(id),
})));

export const sandboxParams: ParamDef[] = [
  ...toggles,
  { id: 'metryka', label: 'Metryka', kind: 'choice', default: 'klatka', options: [{ value: 'klatka', label: 'czas klatki' }, { value: 'minuty', label: 'czas w Arenie' }] },
  { id: 'okno', label: 'Długość okien (dni)', kind: 'choice', default: String(WINDOW), options: WINDOWS.map((w) => ({ value: String(w), label: `${fmtInt(w)} + ${fmtInt(w)}` })) },
  { id: 'tempo', label: 'Siła trendu (ms na dzień)', kind: 'slider', default: TREND_RATE, min: -0.06, max: 0.06, step: 0.01, format: (v) => `${fmtSigned(v, 2)} ms/dzień` },
  { id: 'mocny', label: 'Udział mocnego sprzętu po', kind: 'slider', default: STRONG_AFTER, min: 0.3, max: 0.7, step: 0.05, format: (v) => fmtPct(v), help: 'Słaby i średni tracą w proporcji 3 : 2.' },
  { id: 'odsetek', label: 'Odsetek przyjęcia buildu', kind: 'slider', default: ADOPTION, min: 0.2, max: 1, step: 0.1, format: (v) => fmtPct(v) },
  { id: 'awaria', label: 'Szansa awarii słabego na starcie', kind: 'slider', default: CRASH, min: 0, max: 0.8, step: 0.1, format: (v) => fmtPct(v) },
  { id: 'efekt', label: 'Prawdziwy efekt buildu', kind: 'slider', default: 0, min: -2, max: 1, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
];

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** Ustawienia świata z suwaków (piaskownica; pokazy pułapek i zadań nadpisują część). */
export function cfgFromParams(env: Env, base: Partial<Config> = {}): Config {
  const p = env.params, on = FAMILIES.flatMap((f) => f.members).filter((id) => p[id] === true) as SwitchId[];
  const window = Number(p.okno);
  return cfgWith(on, {
    metric: (p.metryka === 'minuty' ? 'minuty' : 'klatka') as Metric, window: WINDOWS.includes(window as 7) ? window : WINDOW,
    trendRate: num(p.tempo, TREND_RATE), strong: num(p.mocny, STRONG_AFTER), adoption: num(p.odsetek, ADOPTION), crash: num(p.awaria, CRASH), tau: num(p.efekt, 0), ...base,
  });
}

export const sandbox: Demo<SandboxState> = {
  params: sandboxParams,
  init: (env) => ({ cfg: cfgFromParams(env), worlds: null }),
  view: (s, env) => sceneOf(inputFor(s.cfg, env)),
  formulas: (s, env) => {
    const sum = sumFormula(s.cfg);
    return [...(sum ? [sum] : []), diffFormula(s.cfg, windowMeans(s.cfg, dailyOf(s.cfg, env)))];
  },
  readouts: (s, env) => {
    const c = s.cfg, u = c.metric === 'minuty' ? 'min' : 'ms', diff = windowMeans(c, dailyOf(c, env)).diff, tau = r2(truthOf(c)), total = shownSum(c);
    const out: Readout[] = [
      { label: 'różnica okien (z danych)', text: `${fmtSigned(diff, 2)} ${u}`, value: diff, tag: 'srednie', strong: true },
      { label: 'prawdziwy efekt', text: `${fmtSigned(tau, 2)} ${u}`, value: tau, tag: 'prawda' },
      { label: 'suma pozornych przesunięć', text: `${fmtSigned(r2(total - tau), 2)} ${u}`, value: r2(total - tau), tag: 'razem' },
      { label: 'co zostaje po odjęciu prawdy i przesunięć (szum)', text: `${fmtSigned(r2(diff - total), 2)} ${u}`, value: r2(diff - total) },
    ];
    if (rowsOf(c).sectors) out.push({ label: 'sektory (osobna analiza, oczekiwanie)', text: `${fmtSigned(SECTOR_SHIFT, 2)} ms`, value: SECTOR_SHIFT, tag: 'sektory' });
    if (s.worlds) out.push({ label: 'test Welcha dni po kontra dni przed: p < 0,05', text: `w ${fmtInt(s.worlds.hits)} z ${fmtInt(s.worlds.done)} światów`, tag: 'srednie' });
    return out;
  },
  actions: [{
    id: 'swiaty', label: `${fmtInt(WORLDS)} światów`,
    *run(s, env) {
      const parent = env.rng(STREAM_WORLDS);
      let hits = 0;
      for (let k = 0; k < WORLDS; k++) {
        if (worldAlarm(s.cfg, parent.fork())) hits += 1;
        if ((k + 1) % 10 === 0 && k + 1 < WORLDS) yield { ...s, worlds: { done: k + 1, hits } };
      }
      return { ...s, worlds: { done: WORLDS, hits } };
    },
    progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
  }],
  intro: `Włączaj przełączniki (pogrupowane w rodziny) i zmieniaj ich siłę. Wodospad po prawej pokazuje dokładne przesunięcia, a różnica okien to liczba z danych, z szumem. Ustaw prawdziwy efekt i sprawdź, które zagrożenia go chowają, a które dokładają. Akcja „${fmtInt(WORLDS)} światów” losuje nowe dni przy tych samych przełącznikach i liczy, jak często test Welcha (dni po kontra dni przed) daje p < 0,05. Porównaj wynik przy wyłączonych i włączonych przełącznikach. Domyślnie włączony jest świat z pytania lekcji.`,
};

