import { fmtFixed, fmtInt, fmtNum, fmtPct, NO_VALUE } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { ALPHA, DAYS, N_BEFORE, PER_DAY, STREAM_WORLDS, WORLDS, type World, type WorldCfg, drawWorld, drawWorlds, firstAlarm, lookDays } from './model';
import { pathsScene } from './scene';

export const SB_WORLDS = 1000;
const CHUNK = 100;

interface Run { done: number; alarms: number; stopDaySum: number }
export interface SandboxState { cfg: WorldCfg; thr: number; end: boolean; shown: World[]; run: Run | null }

const cfgOf = (env: Env): WorldCfg => ({
  nBefore: Number(env.params.przed ?? N_BEFORE), perDay: Number(env.params.dziennie ?? PER_DAY),
  days: Number(env.params.spojrzenia ?? DAYS), effect: Number(env.params.efekt ?? 0),
});
/** Dzień decyzji o alarmie (0 = brak alarmu): przy pierwszym alarmie albo tylko na końcu. */
export function decisionDay(w: World, days: number, thr: number, end: boolean): number {
  if (end) return w.p[days - 1] < thr ? days : 0;
  return firstAlarm(w, lookDays(days, days), thr);
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'spojrzenia', label: 'Liczba spojrzeń (dni)', kind: 'slider', default: DAYS, min: 1, max: 50, step: 1, format: (v) => fmtInt(v), help: 'Jedno spojrzenie na koniec każdego dnia zbierania.' },
    { id: 'dziennie', label: 'Sesji „po” dziennie', kind: 'slider', default: PER_DAY, min: 10, max: 200, step: 10, format: (v) => fmtInt(v) },
    { id: 'przed', label: 'Sesji „przed”', kind: 'slider', default: N_BEFORE, min: 100, max: 5000, step: 100, format: (v) => fmtInt(v) },
    { id: 'efekt', label: 'Prawdziwy efekt buildu [ms]', kind: 'slider', default: 0, min: 0, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms`, help: 'O ile build naprawdę skraca klatkę; 0 = build nic nie zmienia.' },
    { id: 'prog', label: 'Próg przy spojrzeniu', kind: 'slider', default: ALPHA, min: 0.001, max: 0.05, step: 0.0001, scale: 'log', format: (v) => fmtNum(v, 4) },
    { id: 'koniec', label: 'Patrz do końca i zdecyduj na końcu', kind: 'toggle', default: false, help: 'Wyłączone: zatrzymaj przy pierwszym alarmie.' },
  ],
  init: (env) => {
    const cfg = cfgOf(env);
    return { cfg, thr: Number(env.params.prog ?? ALPHA), end: env.params.koniec === true, shown: drawWorlds(env.rng(STREAM_WORLDS), cfg, WORLDS), run: null };
  },
  view: (s) => {
    const d = s.cfg.days, shownAlarms = s.shown.filter((w) => decisionDay(w, d, s.thr, s.end) > 0).length;
    return pathsScene({
      worlds: s.shown, days: d, looks: s.end ? [d] : lookDays(d, d), rules: [{ value: s.thr, label: `próg ${fmtNum(s.thr, 4)}`, decides: true }],
      counters: [`alarmy: ${fmtInt(shownAlarms)} z ${fmtInt(WORLDS)}`],
      caption: `Pierwsze ${fmtInt(WORLDS)} światów. Pomarańczowe: alarm według wybranej reguły${s.end ? ' (decyzja tylko w ostatnim dniu)' : ' (stop przy pierwszym p pod progiem)'}.`,
    });
  },
  readouts: (s) => {
    const out: Readout[] = [];
    const r = s.run;
    if (!r || r.done === 0) {
      out.push({ label: 'odsetek alarmów', text: `${NO_VALUE} (uruchom „${fmtInt(SB_WORLDS)} światów”)` });
      return out;
    }
    const share = r.alarms / r.done;
    out.push(
      { label: s.cfg.effect === 0 ? 'odsetek fałszywych alarmów' : 'odsetek wykryć (moc)', text: fmtPct(share, 1), value: share, tag: 'alarm', strong: true },
      { label: 'średni dzień alarmu (wśród światów z alarmem)', text: r.alarms > 0 ? fmtFixed(r.stopDaySum / r.alarms, 1) : NO_VALUE, value: r.alarms > 0 ? r.stopDaySum / r.alarms : undefined },
      { label: 'odsetek bez alarmu', text: fmtPct(1 - share, 1), value: 1 - share },
      { label: 'policzone światy', text: `${fmtInt(r.done)} z ${fmtInt(SB_WORLDS)}` },
    );
    return out;
  },
  actions: [{
    id: 'swiaty', label: `${fmtInt(SB_WORLDS)} światów`,
    *run(start, env) {
      const rng = env.rng(STREAM_WORLDS);
      let run: Run = { done: 0, alarms: 0, stopDaySum: 0 };
      for (let i = 0; i < SB_WORLDS; i++) {
        const day = decisionDay(drawWorld(rng.fork(), start.cfg), start.cfg.days, start.thr, start.end);
        run = { done: run.done + 1, alarms: run.alarms + (day > 0 ? 1 : 0), stopDaySum: run.stopDaySum + day };
        if ((i + 1) % CHUNK === 0 && i + 1 < SB_WORLDS) yield { ...start, run };
      }
      return { ...start, run };
    },
    progress: (s) => (s.run ? s.run.done / SB_WORLDS : 0),
  }],
  intro: `Przy ustawieniach domyślnych to układ z kroków: pierwsze ${fmtInt(WORLDS)} światów jest to samo. Uruchom „${fmtInt(SB_WORLDS)} światów” i porównaj odsetek alarmów z obietnicą ${fmtPct(ALPHA)}. Potem przełącz „Patrz do końca”, zmniejsz próg albo dodaj prawdziwy efekt (wtedy odsetek alarmów to moc).`,
};
