/** Lekcja 12.1 — piaskownica: wszystkie piętra modelu na suwakach, wzór i symulacja 1 000 światów. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, DemoAction, Env, Readout } from '../../engine/types';
import {
  ALPHA, BASE, STREAM_SIM, WORLDS, alarmCount, alarmRate, deffOf, effectiveOf, emptyWorlds, extendWorlds, seNaive, seTrue, type Design, type Level, type Worlds,
} from './model';
import { LEVEL_NAMES, flatHistScene } from './scene';

export interface SimState { worlds: Worlds; level: Level }
const CHUNK = 50;

export function designFrom(env: Env): Design {
  const p = env.params;
  return {
    group: Math.round(Number(p.graczy)), sessions: Math.round(Number(p.sesji)), samples: Math.round(Number(p.probek)),
    iccUser: Number(p.kGracz), iccExtra: Number(p.kSesja), diff: Number(p.roznica) / 100,
  };
}
export const levelOf = (v: unknown): Level => (v === 'sesje' ? 1 : v === 'gracze' ? 2 : 0);

/** Akcja „1 000 światów” liczona porcjami; ten sam strumień co krok 5 (przy ustawieniach domyślnych te same liczby). */
export function worldsAction<T extends SimState>(): DemoAction<T> {
  return {
    id: 'swiaty', label: `${fmtInt(WORLDS)} światów`,
    *run(s: T, env: Env): Generator<T, T, void> {
      const rng = env.rng(STREAM_SIM);
      let w = emptyWorlds(s.worlds.design);
      while (w.done < WORLDS) {
        w = extendWorlds(w, Math.min(WORLDS, w.done + CHUNK), rng);
        if (w.done < WORLDS) yield { ...s, worlds: w };
      }
      return { ...s, worlds: w };
    },
    progress: (s: T): number => s.worlds.done / WORLDS,
  };
}

export function simReadouts(s: SimState): Readout[] {
  const d = s.worlds.design, w = s.worlds;
  const label = d.diff > 0 ? 'alarmy (moc testu)' : 'fałszywe alarmy';
  return [
    { label: `${label} ze wzoru, ${LEVEL_NAMES[s.level]}`, text: fmtPct(alarmRate(d, s.level), 1), value: alarmRate(d, s.level), tag: 'alarm', strong: true },
    { label: `${label} w symulacji`, text: w.done > 0 ? `${fmtInt(alarmCount(w, s.level))} z ${fmtInt(w.done)}` : 'jeszcze nie liczono', value: w.done > 0 ? alarmCount(w, s.level) : undefined, tag: 'alarm' },
  ];
}

export const sandbox: Demo<SimState> = {
  params: [
    { id: 'graczy', label: 'Graczy na grupę', kind: 'slider', default: BASE.group, min: 10, max: 500, step: 1, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'sesji', label: 'Sesji na gracza', kind: 'slider', default: BASE.sessions, min: 1, max: 10, step: 1, format: (v) => fmtInt(v) },
    { id: 'probek', label: 'Próbek na sesję', kind: 'slider', default: BASE.samples, min: 10, max: 10000, step: 1, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'kGracz', label: 'Korelacja w graczu', kind: 'slider', default: BASE.iccUser, min: 0, max: 0.5, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'kSesja', label: 'Dodatkowa korelacja w sesji', kind: 'slider', default: BASE.iccExtra, min: 0, max: 0.6, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'roznica', label: 'Prawdziwa różnica (punkty procentowe)', kind: 'slider', default: 0, min: 0, max: 10, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'poziom', label: 'Test liczony', kind: 'choice', default: 'probki', options: [{ value: 'probki', label: 'po próbkach' }, { value: 'sesje', label: 'po sesjach' }, { value: 'gracze', label: 'po graczach' }] },
  ],
  init: (env) => ({ worlds: emptyWorlds(designFrom(env)), level: levelOf(env.params.poziom) }),
  view: (s) => {
    const d = s.worlds.design;
    return flatHistScene(s.worlds, s.level, 4 * seTrue(d) * 100 + d.diff * 100, `różnica mocny − słaby, test ${LEVEL_NAMES[s.level]}`,
      s.worlds.done > 0 ? 'Pomarańczowe — alarm testu, niebieskie — test uznał różnicę za przypadek. Niebieski pas — granica testu. Przerywana linia — prawdziwa różnica.' : `Naciśnij „${fmtInt(WORLDS)} światów”: to samo badanie powtórzone ${fmtInt(WORLDS)} razy. Niebieski pas — tu test uznaje różnicę za przypadek.`);
  },
  readouts: (s) => {
    const d = s.worlds.design;
    return [
      { label: 'efekt schematu', text: fmtFixed(deffOf(d), 1), value: deffOf(d) },
      { label: 'efektywna liczebność na grupę', text: fmtFixed(effectiveOf(d), 1), value: effectiveOf(d) },
      { label: 'błąd naiwny (punkty procentowe)', text: fmtFixed(seNaive(d) * 100, 3), value: seNaive(d) * 100 },
      { label: 'prawdziwy błąd (punkty procentowe)', text: fmtFixed(seTrue(d) * 100, 2), value: seTrue(d) * 100 },
      ...simReadouts(s),
    ];
  },
  actions: [worldsAction<SimState>()],
  intro: `Ustaw liczbę graczy, sesji i próbek, korelacje i prawdziwą różnicę; wybierz poziom testu i naciśnij „${fmtInt(WORLDS)} światów”. Sprawdź: korelacja w graczu 0 albo 1 sesja na gracza — test po sesjach znów trzyma ${fmtPct(ALPHA, 0)}. Zwiększaj próbki na sesję i patrz na efektywną liczebność. Symulacja losuje udziały graczy i sesji z dzwonu o tych samych rozrzutach co model.`,
};
