/** Lekcja 5.14 — piaskownica: odstęp zapisu, interpolacja, prędkość chodu, postoje; akcja „100 sesji". */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { mean } from '../../stats/describe';
import { ZONE_IDS } from '../../world';
import { DIGITS_M, DIGITS_RATIO, DURATION, MANY, PAUSE, WALK, reconstruct, sessionStats, trajectoryFor, trueLength, truthDrawn, type WalkCfg } from './model';
import { CAMS, histScene, stationScene, type View } from './scene';

export interface SandboxState { ratios: readonly number[] | null }

const cfgOf = (env: Env): WalkCfg => ({ walk: Number(env.params.chod ?? WALK), pause: Number(env.params.postoj ?? PAUSE) });
const intervalOf = (env: Env): number => Number(env.params.odstep ?? 4);
const smoothOf = (env: Env): boolean => env.params.gladka === true;
const sessionOf = (env: Env) => {
  const traj = trajectoryFor(env.seed, cfgOf(env));
  return { traj, r: reconstruct(traj, intervalOf(env), smoothOf(env)) };
};
const every = (h: number): string => `co ${fmtNum(h, 2)} s`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'odstep', label: 'Odstęp zapisu', kind: 'slider', default: 4, min: 0.05, max: 10, step: 0.05, scale: 'log', format: (v) => `${fmtNum(v, 2)} s` },
    { id: 'gladka', label: 'Gładka krzywa przez próbki', kind: 'toggle', default: false },
    { id: 'chod', label: 'Prędkość chodu', kind: 'slider', default: WALK, min: 0.8, max: 3, step: 0.1, format: (v) => `${fmtNum(v, 1)} m/s` },
    { id: 'postoj', label: 'Szansa postoju', kind: 'slider', default: PAUSE, min: 0, max: 0.6, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'widok', label: 'Widok', kind: 'choice', default: 'skos', options: [{ value: 'skos', label: 'z ukosa' }, { value: 'gora', label: 'z góry (mapa)' }, { value: 'tunel', label: 'najazd na Tunel' }] },
  ],
  init: () => ({ ratios: null }),
  view: (st, env) => {
    const h = intervalOf(env);
    if (st.ratios) {
      const m = mean(st.ratios);
      return histScene(st.ratios, `${fmtInt(st.ratios.length)} sesji, zapis ${every(h)}`,
        [{ key: 'srednia', value: m, text: `średnia ${fmtFixed(m, DIGITS_RATIO)}`, color: 'ink' }],
        'Każdy słupek: ile sesji straciło taki ułamek drogi. Zmień dowolny suwak, żeby wrócić do Stacji.');
    }
    const { traj, r } = sessionOf(env);
    const v = String(env.params.widok ?? 'skos') as View, tunnel = v === 'tunel';
    const sc = stationScene({ truth: truthDrawn(traj), samples: r.samples.positions, sampleTimes: r.samples.times, line: r.line.positions, crossings: r.crossings,
      visits: tunnel ? undefined : { truth: traj.truth.visits, seen: r.seenVisits, label: every(h) } }, `Zapis ${every(h)}${smoothOf(env) ? ', gładka krzywa przez próbki' : ''}.`, CAMS[v] ?? CAMS.skos);
    // w najeździe na Tunel podpisy dalekich stref i pasek wizyt wypadają z kadru — zostaje podpis Tunelu
    return tunnel ? { ...sc, actors: sc.actors.map((a) => (a.kind === 'labels' && a.id === 'strefy' ? { ...a, items: a.items.filter((x) => x.key === 'tunel') } : a)) } : sc;
  },
  readouts: (st, env) => {
    const { traj, r } = sessionOf(env), L = trueLength(traj), ratio = r.length / L;
    let tv = 0, sv = 0;
    for (const z of ZONE_IDS) { tv += traj.truth.visitCount[z]; sv += r.visits[z]; }
    const out: Readout[] = [
      { label: 'prawdziwa droga', text: `${fmtFixed(L, DIGITS_M)} m`, value: L, tag: 'prawda' },
      { label: 'zmierzona droga', text: `${fmtFixed(r.length, DIGITS_M)} m`, value: r.length, tag: 'zapis' },
      { label: 'zmierzona / prawdziwa', text: fmtFixed(ratio, DIGITS_RATIO), value: ratio, strong: true },
      { label: 'przejścia przez ścianę', text: fmtInt(r.crossings.length), value: r.crossings.length, tag: 'sciana' },
      { label: 'wizyty w strefach (prawda / widoczne)', text: `${fmtInt(tv)} / ${fmtInt(sv)}` },
      { label: 'wizyty w Tunelu (prawda / widoczne)', text: `${fmtInt(traj.truth.visitCount.tunel)} / ${fmtInt(r.visits.tunel)}`, tag: 'tunel' },
      { label: 'średnia prędkość (prawda / z zapisu)', text: `${fmtFixed(trueLength(traj) / DURATION, 2)} /${fmtFixed(r.speed, 2)} m/s` },
    ];
    if (st.ratios) out.push({ label: `średni iloraz w ${fmtInt(st.ratios.length)} sesjach`, text: fmtFixed(mean(st.ratios), DIGITS_RATIO), value: mean(st.ratios), strong: true });
    return out;
  },
  actions: [{
    id: 'sto', label: `${fmtInt(MANY)} sesji`,
    run: function* (st, env) {
      const ratios: number[] = [];
      for (let k = 1; k <= MANY; k++) {
        ratios.push(sessionStats(env.seed * MANY + k, intervalOf(env), cfgOf(env), smoothOf(env), 7).ratio);
        if (k % 10 === 0 && k < MANY) yield { ...st, ratios: [...ratios] };
      }
      return { ...st, ratios };
    },
    progress: (st) => (st.ratios ? st.ratios.length / MANY : 0),
  }],
  intro: `Zmieniaj odstęp zapisu i patrz na lampki, pasek wizyt i odczyty. Przycisk „${fmtInt(MANY)} sesji” rysuje histogram ilorazu „zmierzona / prawdziwa droga” dla bieżących ustawień. Sprawdź: przy chodzie ${fmtNum(2.8, 1)} m/s ten sam odstęp traci więcej, bo liczy się droga między próbkami, nie sam czas.`,
};
