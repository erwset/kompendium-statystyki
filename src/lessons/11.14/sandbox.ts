import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, plural } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  CHECK_IDS, DEPLOY, DRIVERS, INDEPENDENT_FAIL, P_LIMIT, K_DEFAULT, MEASURE, CAMPAIGN, NAIVE, NO_CHANGE, STREAM_WORLDS, TALLY0, TRUE_EFFECT, WORLDS, WORLDS_CHUNK,
  baseOf, biasOf, gridRange, rnd, runChecks, tallyChunk, worldOf, type CheckId, type Checks, type Tally, type World, type WorldCfg,
} from './model';
import { F_STEP, cardsFor, teczkaScene, type Panel, type SeriesRow } from './scene';

export interface SandboxState { cfg: WorldCfg; k: number; world: World; ch: Checks; tally: Tally }
export const CHECK_NAMES: Record<CheckId, string> = { data: 'fałszywa data', ladowanie: 'metryka placebo: ładowanie', sesje: 'metryka placebo: sesje', hol: 'grupa placebo: Hol', okno: 'długość okna' };
const CARD_INDEX: Record<CheckId, number> = { data: 0, ladowanie: 1, sesje: 1, hol: 2, okno: 3 };
const f2 = (x: number): string => fmtFixed(x, 2);

export const cfgOf = (env: Env): WorldCfg => ({
  effect: Number(env.params.efekt ?? TRUE_EFFECT), drivers: env.params.sterowniki === true, measure: env.params.pomiar === true, campaign: env.params.kampania === true,
  strength: Number(env.params.sila ?? 0), imbalance: Number(env.params.nierownowaga ?? 0),
});
export function rowsOf(s: SandboxState, which: Array<'arena' | 'load' | 'sess' | 'hol'>, hide = false): SeriesRow[] {
  return which.map((w) => (w === 'arena' ? { y: s.world.arena, f: s.ch.main, title: 'Arena [ms]', digits: 2, unit: 'ms', hide }
    : w === 'hol' ? { y: s.world.hol, f: s.ch.hol, title: 'Hol [ms]', digits: 2, unit: 'ms', hide }
      : w === 'load' ? { y: s.world.load, f: s.ch.load, title: 'ładowanie [s]', digits: 2, unit: 's', hide }
        : { y: s.world.sess, f: s.ch.sess, title: 'sesje dziennie', digits: 1, unit: '', hide }));
}
export function stateOf(env: Env, cfg: WorldCfg, k: number): SandboxState {
  const world = worldOf(baseOf(env.seed), NO_CHANGE, cfg);
  return { cfg, k, world, ch: runChecks(world, k, true), tally: TALLY0 };
}
function resultText(s: SandboxState, id: CheckId): string {
  const c = s.ch;
  if (id === 'data') return `p = ${fmtFixed(c.fake.p, 3)} (fałszywe daty ze skokiem ≥ |${f2(c.main.level)}|: ${fmtInt(c.fake.count)})`;
  if (id === 'okno') { const [hi, lo] = gridRange(c.grid); return `skoki od ${f2(hi)} do ${f2(lo)} ms; przedział główny ${f2(c.main.lo)} … ${f2(c.main.hi)}`; }
  const f = id === 'ladowanie' ? c.load : id === 'sesje' ? c.sess : c.hol, d = id === 'sesje' ? 1 : 2, unit = id === 'ladowanie' ? ' s' : id === 'hol' ? ' ms' : '';
  const se = rnd(f.seAdj, d + 1);
  return `skok ${fmtSigned(f.level, d)}${unit}, granica ${fmtNum(s.k, 1)} × ${fmtFixed(se, d + 1)} = ${fmtFixed(rnd(s.k * se, d + 1), d + 1)}${unit}`;
}
const INDEP_LABEL = `rachunek dla ${CHECK_IDS.length} niezależnych przy ${fmtPct(P_LIMIT)}`;
export function tallyReadouts(t: Tally): Readout[] {
  if (t.done === 0) return [{ label: INDEP_LABEL, text: fmtPct(INDEPENDENT_FAIL), value: INDEPENDENT_FAIL }];
  return [
    { label: INDEP_LABEL, text: fmtPct(INDEPENDENT_FAIL), value: INDEPENDENT_FAIL },
    { label: 'z akcji: co najmniej jedna karta zawiodła', text: `${fmtInt(t.any)} z ${fmtInt(t.done)} światów`, value: t.any / t.done, strong: true },
    { label: 'zawiodło (data, ładowanie, sesje, Hol, okno)', text: t.fails.map((v) => fmtInt(v)).join(' / ') },
  ];
}
export function* worldsAction(s: SandboxState, env: Env): Generator<SandboxState, SandboxState> {
  const r = env.rng(STREAM_WORLDS);
  let t = TALLY0, cur = s;
  while (t.done < WORLDS) {
    t = tallyChunk(s.cfg, s.k, r, t, Math.min(WORLDS_CHUNK, WORLDS - t.done));
    cur = { ...s, tally: t };
    if (t.done < WORLDS) yield cur;
  }
  return cur;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'karta', label: 'Sprawdzian na wykresie', kind: 'choice', default: 'hol', options: CHECK_IDS.map((id) => ({ value: id, label: CHECK_NAMES[id] })) },
    { id: 'efekt', label: 'Prawdziwy efekt buildu [ms]', kind: 'slider', default: TRUE_EFFECT, min: -2, max: 0, step: 0.1, format: (v) => fmtSigned(v, 1) },
    { id: 'sterowniki', label: `Sterowniki w dniu ${DEPLOY} (${fmtSigned(DRIVERS, 1)} ms wszędzie)`, kind: 'toggle', default: false },
    { id: 'pomiar', label: `Zmiana pomiaru czasu ładowania (${fmtSigned(MEASURE, 1)} s)`, kind: 'toggle', default: false },
    { id: 'kampania', label: `Kampania (${fmtSigned(CAMPAIGN, 0)} sesji dziennie)`, kind: 'toggle', default: false },
    { id: 'sila', label: 'Ukryta cecha: siła [ms]', kind: 'slider', default: 0, min: 0, max: 5, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'nierownowaga', label: 'Ukryta cecha: nierównowaga [punkty]', kind: 'slider', default: 0, min: 0, max: 40, step: 1, format: (v) => fmtInt(v) },
    { id: 'prog', label: 'Próg zawodu zapisany z góry [błędy]', kind: 'slider', default: K_DEFAULT, min: 1.5, max: 3, step: 0.5, format: (v) => fmtNum(v, 1) },
  ],
  init: (env) => stateOf(env, cfgOf(env), Number(env.params.prog ?? K_DEFAULT)),
  view: (s, env) => {
    const id = String(env.params.karta ?? 'hol') as CheckId;
    const panel: Panel = id === 'data' ? { kind: 'fake', jumps: s.ch.fake.jumps, actual: s.ch.main.level }
      : id === 'okno' ? { kind: 'grid', cells: s.ch.grid, naive: NAIVE }
        : { kind: 'series', rows: rowsOf(s, id === 'hol' ? ['arena', 'hol'] : id === 'ladowanie' ? ['load'] : ['sess']) };
    return teczkaScene(F_STEP, panel, cardsFor(s.ch, 6), CARD_INDEX[id] ?? 2, `Karty: wyniki pięciu sprawdzianów przy bieżących przełącznikach (próg ${fmtNum(s.k, 1)} ${plural(s.k, 'błąd', 'błędy', 'błędów', 'błędu')}).`);
  },
  readouts: (s, env) => {
    const id = String(env.params.karta ?? 'hol') as CheckId, ok = s.ch.pass[id];
    return [
      { label: CHECK_NAMES[id], text: resultText(s, id) },
      { label: 'wynik sprawdzianu', text: ok ? 'przeszedł' : 'zawiódł', strong: true },
      { label: 'skok Areny', text: `${f2(s.ch.main.level)} ms`, value: s.ch.main.level },
      { label: 'obciążenie od ukrytej cechy (tylko w symulacji)', text: `${f2(biasOf(s.cfg))} ms`, value: biasOf(s.cfg) },
      ...tallyReadouts(s.tally),
    ];
  },
  actions: [{ id: 'swiaty', label: `${WORLDS} światów`, run: worldsAction, progress: (s) => s.tally.done / WORLDS }],
  intro: `Włączaj zakłócenia i patrz, które karty je łapią. Ziarno (pole pod sceną) losuje szeregi placebo; Arena to dane z lekcji 11.7 plus przełączniki. Akcja „${WORLDS} światów” losuje nowe szumy wszystkich szeregów i liczy, ile razy któraś karta zawodzi. Bez zakłóceń zawodzi tylko przez szum.`,
};
