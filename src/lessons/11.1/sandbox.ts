import { fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  A_DROP_PTS, B_MAP_STUCK, C_NEW_SHARE, DAYS, D_KEEP, OBSERVED, N_DAY, STREAM_SANDBOX, WORLDS, WORLD_NAME, chanceAtLeast, countAtLeast, diffPts, drawDays,
  drawWorld, exactWorld, fisherP, mapRate, noRate, total, type World, type WorldData, type WorldParams,
} from './model';
import { pWords, sceneOf } from './scene';

export interface SandboxState { data: WorldData; n: number; days: number[] | null }

const pct = (x: number): string => fmtPct(x, 1);

export function worldParams(env: Env): WorldParams {
  const p = env.params;
  return {
    n: Number(p.n ?? N_DAY), dropPts: Number(p.sA ?? A_DROP_PTS), mapStuck: Number(p.sB ?? B_MAP_STUCK * 100) / 100,
    newShare: Number(p.sC ?? C_NEW_SHARE * 100) / 100, keep: Number(p.sD ?? D_KEEP * 100) / 100,
  };
}
export const worldOf = (env: Env): World => (String(env.params.swiat ?? 'A') as World);

export function sandboxData(env: Env): WorldData {
  const w = worldOf(env), p = worldParams(env);
  return env.params.losowy === true ? drawWorld(w, p, env.rng(STREAM_SANDBOX)) : exactWorld(w, p);
}

/** Próg histogramu: w świecie E zawsze różnica naszego dnia (pytanie „jak często los daje tak dużą różnicę”), w innych — różnica z tabeli. */
export const histThreshold = (d: WorldData): number => (d.world === 'E' ? diffPts(OBSERVED) : diffPts(d.tab));

export function tableReadouts(d: WorldData): Readout[] {
  const t = d.tab, diff = diffPts(t);
  const out: Readout[] = [
    { label: 'z mapą', text: pct(mapRate(t)), value: mapRate(t), tag: 'odsetek' },
    { label: 'bez mapy', text: pct(noRate(t)), value: noRate(t), tag: 'odsetek' },
    { label: 'różnica [punkty]', text: fmtSigned(diff, 1), value: diff, strong: true },
  ];
  if (d.world === 'C') d.strata.forEach((s, i) => out.push({ label: i === 0 ? 'nowi: z mapą i bez' : 'weterani: z mapą i bez', text: `${pct(mapRate(s))} i ${pct(noRate(s))}` }));
  if (d.world === 'D' && d.station) out.push({ label: 'cała Stacja: z mapą i bez', text: `${pct(mapRate(d.station))} i ${pct(noRate(d.station))}` });
  out.push({ label: 'wartość p (test Fishera)', text: pWords(fisherP(t)) });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'swiat', label: 'Świat', kind: 'choice', default: 'A', options: WORLDS.map((w) => ({ value: w, label: `${w}: ${WORLD_NAME[w]}` })) },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N_DAY, values: [N_DAY, 2 * N_DAY, 5 * N_DAY, 10 * N_DAY], format: (v) => fmtInt(v) },
    { id: 'sA', label: 'A: o ile mapa obniża szansę [punkty]', kind: 'slider', default: Math.round(A_DROP_PTS * 10) / 10, min: 0, max: 30, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sB', label: 'B: szansa mapy u utkniętych', kind: 'slider', default: B_MAP_STUCK * 100, min: 25, max: 70, step: 1, format: (v) => `${fmtNum(v, 0)}%` },
    { id: 'sC', label: 'C: udział nowych graczy', kind: 'slider', default: C_NEW_SHARE * 100, values: [10, 20, C_NEW_SHARE * 100, 40, 50, 60], format: (v) => `${fmtNum(v, 1)}%` },
    { id: 'sD', label: 'D: odsetek zapisywanych zwykłych sesji', kind: 'slider', default: D_KEEP * 100, min: 10, max: 100, step: 1, format: (v) => `${fmtNum(v, 0)}%` },
    { id: 'losowy', label: 'tryb losowy', help: 'Wyłączony: oczekiwane liczebności zaokrąglone do całych sesji; przy małej liczbie sesji samo zaokrąglenie może dać różnicę kilku punktów tam, gdzie mechanizm jej nie tworzy.', kind: 'toggle', default: false },
  ],
  init: (env) => ({ data: sandboxData(env), n: worldParams(env).n, days: null }),
  view: (s, env) => sceneOf({
    data: s.data, seed: env.seed, nRef: s.n, colored: true, diagram: s.data.world, split: s.data.world === 'C' ? 1 : 0,
    gray: s.data.world === 'D' ? 'poza' : 'brak',
    hist: s.days ? { days: s.days, shown: s.days.length, threshold: histThreshold(s.data), title: `${fmtInt(s.days.length)} dni po ${fmtInt(total(s.data.tab))} sesji` } : undefined,
    caption: `Świat ${s.data.world}: ${WORLD_NAME[s.data.world]}. ${s.days ? s.data.world === 'E' ? `Kolorowe słupki: dni z różnicą co najmniej ${fmtNum(Math.abs(diffPts(OBSERVED)), 1)} punktu, jak w naszym dniu.` : 'Kolorowe słupki: dni z różnicą co najmniej taką jak w tabeli.' : 'Przycisk pod sceną losuje wiele dni tego świata.'}`,
  }),
  readouts: (s) => {
    const out = tableReadouts(s.data);
    if (s.days) {
      const c = countAtLeast(s.days, histThreshold(s.data));
      out.push({ label: s.data.world === 'E' ? `dni z różnicą co najmniej ${fmtNum(Math.abs(diffPts(OBSERVED)), 1)} punktu` : 'dni z różnicą co najmniej taką', text: `${fmtInt(c)} z ${fmtInt(s.days.length)}` });
    }
    return out;
  },
  actions: [{
    id: 'dni', label: `${fmtInt(DAYS)} dni`,
    *run(s, env) {
      const rng = env.rng(STREAM_SANDBOX + 1), w = worldOf(env), p = worldParams(env);
      let days: number[] = [];
      while (days.length < DAYS) {
        days = [...days, ...drawDays(w, p, rng, 100)];
        if (days.length < DAYS) yield { ...s, days };
      }
      return { ...s, days };
    },
    progress: (s) => (s.days ? s.days.length / DAYS : 0),
  }],
  intro: `Wybierz świat i patrz na tabelę: w trybie dokładnym przy ustawieniach domyślnych każdy świat daje te same ${fmtInt(OBSERVED.mapDone)} / ${fmtInt(OBSERVED.mapN)} i ${fmtInt(OBSERVED.noDone)} / ${fmtInt(OBSERVED.noN)}. Zwiększ liczbę sesji: w światach A–D tabela rośnie razem z danymi i wartość p maleje, choć mechanizm się nie zmienia. W świecie E tak duża różnica jest tym rzadsza, im więcej sesji: bez losowania zdarza się w ${fmtPct(chanceAtLeast(N_DAY), 1)} dni po ${fmtInt(N_DAY)} sesji, w ${fmtPct(chanceAtLeast(2 * N_DAY), 1)} dni po ${fmtInt(2 * N_DAY)}, a przy ${fmtInt(10 * N_DAY)} praktycznie nigdy. Tryb dokładny pokazuje wtedy tabelę oczekiwaną (różnica bliska zera), a przycisk „${fmtInt(DAYS)} dni” policzy, ile losowych dni ma różnicę co najmniej ${fmtNum(Math.abs(diffPts(OBSERVED)), 1)} punktu. Włącz też tryb losowy, żeby zobaczyć pojedyncze losowe dni.`,
};
