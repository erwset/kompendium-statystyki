import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, OverlaySpec, ParamDef, Readout } from '../../engine/types';
import { ZONES } from '../../world';
import {
  ALPHA, DEFAULT_SIM, METHODS, SIMS, STREAM_SIM, addWorld, copySums, adjust, fastTruth, fastWorld, newSums, tally,
  type Method, type SimConfig, type SimSums,
} from './model';
import { boardScene, cells, fmtPv } from './scene';

export const METHOD_LABEL: Record<Method, string> = { none: 'bez poprawki', bonferroni: 'Bonferroni', holm: 'Holm', bh: 'Benjamini–Hochberg' };

export interface SimState { cfg: SimConfig; method: Method; ps: number[]; sums: Record<Method, SimSums> | null; done: number }

/** Sektory z efektem trafiają najpierw do Tunelu, potem do kolejnych stref. */
function cellOrder(perZone: number): number[] {
  const cs = cells(perZone);
  const idx = cs.map((_, i) => i);
  return [...idx.filter((i) => cs[i].zone === 'tunel'), ...idx.filter((i) => cs[i].zone !== 'tunel')];
}
const toCells = <T>(xs: readonly T[], perZone: number, fill: T): T[] => {
  const out = new Array<T>(perZone * ZONES.length).fill(fill);
  cellOrder(perZone).forEach((c, i) => (out[c] = xs[i]));
  return out;
};

export function simView(d: SimState, caption: string) {
  const perZone = d.cfg.m / ZONES.length, rej = adjust(d.ps, d.method, d.cfg.alpha).rejected;
  const plane = d.method === 'bonferroni' || d.method === 'holm' ? d.cfg.alpha / d.cfg.m : null;
  const overlays: OverlaySpec[] | undefined = d.sums && d.done > 0 ? [sumsTable(d.sums)] : undefined;
  return boardScene({
    ps: toCells(d.ps, perZone, 1), perZone, truth: toCells(fastTruth(d.cfg), perZone, false), glow: toCells(rej, perZone, false),
    rawPlane: d.cfg.alpha, bonfPlane: plane, bonfLabel: plane === null ? undefined : `p = ${fmtPv(plane)}`,
    overlays, caption,
  });
}

export function sumsTable(sums: Record<Method, SimSums>): OverlaySpec {
  return {
    kind: 'table', id: 'tabela-swiaty', placement: 'corner-left', title: `Średnio na świat (${fmtInt(sums.none.worlds)} światów)`,
    columns: ['poprawka', 'prawdziwe odkrycia', 'fałszywe', 'choć jeden fałszywy', 'odsetek fałszywych odkryć'],
    rows: METHODS.map((m) => {
      const s = sums[m], w = Math.max(1, s.worlds);
      return { header: METHOD_LABEL[m], cells: [{ text: fmtFixed(s.trueD / w, 1), tag: 'efekt' }, { text: fmtFixed(s.falseD / w, 2) }, { text: fmtPct(s.anyFalse / w, 1) }, { text: fmtPct(s.fdp / w, 1) }] };
    }),
  };
}

export function simReadouts(d: SimState): Readout[] {
  const t = tally(adjust(d.ps, d.method, d.cfg.alpha).rejected, fastTruth(d.cfg));
  const out: Readout[] = [
    { label: 'ten świat: prawdziwe odkrycia', text: `${fmtInt(t.trueD)} z ${fmtInt(d.cfg.effects)}`, value: t.trueD, tag: 'efekt', strong: true },
    { label: 'ten świat: fałszywe alarmy', text: fmtInt(t.falseD), value: t.falseD },
  ];
  if (d.sums && d.done > 0) {
    const s = d.sums[d.method], w = s.worlds;
    out.push(
      { label: `${fmtInt(w)} światów: prawdziwe odkrycia średnio`, text: fmtFixed(s.trueD / w, 1), value: s.trueD / w, tag: 'efekt' },
      { label: 'fałszywe alarmy średnio', text: fmtFixed(s.falseD / w, 2), value: s.falseD / w },
      { label: 'rodzinny odsetek błędów', text: fmtPct(s.anyFalse / w, 1), value: s.anyFalse / w },
      { label: 'odsetek fałszywych odkryć', text: fmtPct(s.fdp / w, 1), value: s.fdp / w },
    );
  }
  return out;
}

export const methodParam = (def: Method = 'holm'): ParamDef => ({
  id: 'poprawka', label: 'Poprawka', kind: 'choice', default: def, options: METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] })),
});

export function initSim(env: Env, cfg: SimConfig, method: Method): SimState {
  return { cfg, method, ps: fastWorld(env.rng(STREAM_SIM), cfg), sums: null, done: 0 };
}

/** Akcja „1 000 światów”: sumy dla wszystkich czterech poprawek. */
export function* runSims(d: SimState, env: Env): Generator<SimState, SimState, void> {
  const r = env.rng(STREAM_SIM + 1), sums = newSums();
  for (let w = 1; w <= SIMS; w++) {
    addWorld(sums, fastWorld(r, d.cfg), d.cfg);
    if (w % 100 === 0 && w < SIMS) yield { ...d, sums: copySums(sums), done: w };
  }
  return { ...d, sums: copySums(sums), done: SIMS };
}

function cfgOf(env: Env): SimConfig {
  const m = Number(env.params.sektory), perGroup = Number(env.params.sesje);
  return { m, perGroup, effects: Math.min(m, Number(env.params.efekty)), effectMs: Number(env.params.efekt), alpha: Number(env.params.alfa) };
}

export const sandbox: Demo<SimState> = {
  params: [
    { id: 'sektory', label: 'Liczba sektorów', kind: 'slider', default: DEFAULT_SIM.m, min: 6, max: 120, step: 6, format: (v) => fmtInt(v) },
    { id: 'sesje', label: 'Sesji na sektor (w grupie)', kind: 'slider', default: DEFAULT_SIM.perGroup, min: 10, max: 200, step: 10, format: (v) => fmtInt(v) },
    { id: 'efekty', label: 'Sektory z efektem', kind: 'slider', default: DEFAULT_SIM.effects, min: 0, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'efekt', label: 'Wielkość efektu', kind: 'slider', default: DEFAULT_SIM.effectMs, min: 0, max: 5, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'alfa', label: 'Poziom istotności', kind: 'slider', default: ALPHA, min: 0.01, max: 0.1, step: 0.01, format: (v) => fmtFixed(v, 2) },
    methodParam(),
  ],
  init: (env) => initSim(env, cfgOf(env), env.params.poprawka as Method),
  view: (d) => simView(d, `Pomarańczowe: sektory z prawdziwym efektem. Świecą odkrycia: ${METHOD_LABEL[d.method]}.${d.method === 'bonferroni' ? ' Fioletowa płaszczyzna: próg Bonferroniego.' : d.method === 'holm' ? ' Fioletowa płaszczyzna: pierwszy próg Holma.' : ''}`),
  readouts: (d, env) => {
    const out = simReadouts(d);
    if (Number(env.params.efekty) > d.cfg.effects) out.push({ label: 'sektory z efektem', text: `${fmtInt(d.cfg.effects)} — więcej sektorów nie ma` });
    return out;
  },
  actions: [{ id: 'swiaty', label: `${fmtInt(SIMS)} światów`, run: runSims, progress: (d) => d.done / SIMS }],
  intro: `Piaskownica losuje od razu wartości p: w sektorze bez efektu p jest równie prawdopodobne w całym zakresie od 0 do 1, w sektorze z efektem bierze się z miary testowej (różnica / błąd standardowy) i rozkładu t — bez tasowania, żeby ${fmtInt(SIMS)} światów liczyło się w mgnieniu oka. Zmień poprawkę i kliknij „${fmtInt(SIMS)} światów”: tabela zestawi wszystkie cztery. Gdy sektorów z efektem jest więcej niż sektorów Tunelu, reszta trafia do kolejnych stref.`,
};
