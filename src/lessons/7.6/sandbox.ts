/**
 * Piaskownica 7.6: różnica, błąd standardowy różnicy, poziom ufności i sprawdzana wartość h — przedział,
 * krzywa wartości p i werdykty testu oraz przedziału, zawsze zgodne. Akcja: seria porównań
 * „bootstrap kontra tasowanie” (ta sama co w pułapce 2).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { Demo, DemoAction, Env, Readout } from '../../engine/types';
import { DIFF, H_MAX, H_MIN, H_STEP, SE, SIM_TOTAL, SIM_WINDOW, STREAM_SIM, type SimState, pOf, simulate, zExact } from './model';
import { CAM_STEPS, mainScene, range2 } from './scene';

const LEVEL_VALUES = [80, 85, 90, 95, 98, 99, 99.5, 99.9];

export interface SandboxState {
  d: number;
  se: number;
  /** Poziom ufności w procentach. */
  level: number;
  h: number;
  sim: SimState | null;
}

/** Zgodność „test odrzuca” ⇔ „zero poza przedziałem” na siatce wszystkich ustawień suwaków (liczona raz). */
let gridCache: { agree: number; total: number } | null = null;
export function gridAgreement(): { agree: number; total: number } {
  if (gridCache) return gridCache;
  let agree = 0;
  let total = 0;
  for (let i = 0; i <= 50; i++) {
    const d = -4 + i / 10;
    for (let j = 0; j <= 180; j++) {
      const se = 0.2 + j / 100;
      for (const lv of LEVEL_VALUES) {
        const alpha = 1 - lv / 100;
        const half = zExact(lv / 100) * se;
        const rejects = pOf(0, d, se) < alpha;
        const outside = d - half > 0 || d + half < 0;
        total++;
        if (rejects === outside) agree++;
      }
    }
  }
  gridCache = { agree, total };
  return gridCache;
}

const num = (env: Env, id: string, fallback: number): number => {
  const v = Number(env.params[id]);
  return Number.isFinite(v) ? v : fallback;
};
export const ciOf = (s: Pick<SandboxState, 'd' | 'se' | 'level'>): { lo: number; hi: number } => {
  const half = zExact(s.level / 100) * s.se;
  return { lo: s.d - half, hi: s.d + half };
};
const alphaOf = (s: SandboxState): number => Math.round((1 - s.level / 100) * 1000) / 1000;
const pReadout = (label: string, p: number, tag?: string): Readout => (p < 0.001 ? { label, text: fmtP(p), tag } : { label, text: fmtP(p), value: p, tag });

export function simReadouts(sim: SimState | null): Readout[] {
  if (!sim) return [];
  const out: Readout[] = [
    { label: 'porównania', text: `${fmtInt(sim.done)} z ${fmtInt(SIM_TOTAL)}` },
    { label: `sprzeczne przy p od ${fmtFixed(SIM_WINDOW[0], 2)} do ${fmtFixed(SIM_WINDOW[1], 2)}`, text: `${fmtInt(sim.conflictsIn)} z ${fmtInt(sim.inWindow)}`, strong: true },
    { label: 'sprzeczne przy innych p', text: `${fmtInt(sim.conflictsOut)} z ${fmtInt(sim.outside)}` },
  ];
  sim.examples.forEach((q, i) => out.push({
    label: `sprzeczna para ${i + 1}`,
    text: `różnica ${fmtFixed(q.diff, 2)} ms, p = ${fmtFixed(q.p, 3)}, przedział ${range2(q.lo, q.hi)}`,
  }));
  return out;
}

export function simAction<D extends { sim: SimState | null }>(): DemoAction<D> {
  return {
    id: 'porownania',
    label: `${fmtInt(SIM_TOTAL)} porównań: bootstrap kontra tasowanie`,
    *run(state, env) {
      const series = simulate(env.rng(STREAM_SIM));
      let step = series.next();
      while (!step.done) {
        yield { ...state, sim: step.value };
        step = series.next();
      }
      return { ...state, sim: step.value };
    },
    progress: (state) => (state.sim ? state.sim.done / SIM_TOTAL : 0),
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'roznica', label: 'Różnica (ms)', kind: 'slider', default: DIFF, min: -4, max: 1, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'se', label: 'Błąd standardowy różnicy (ms)', kind: 'slider', default: SE, min: 0.2, max: 2, step: 0.001, format: (v) => `${fmtFixed(v, 3)} ms` },
    { id: 'poziom', label: 'Poziom ufności', kind: 'slider', default: 95, values: LEVEL_VALUES, format: (v) => `${fmtNum(v, 1)}%` },
    { id: 'h', label: 'Sprawdzana wartość h', kind: 'slider', default: 0, min: H_MIN, max: H_MAX, step: H_STEP, format: (v) => `${fmtFixed(v, 1)} ms` },
  ],
  init: (env) => ({
    d: num(env, 'roznica', DIFF),
    se: Math.max(0.2, num(env, 'se', SE)),
    level: LEVEL_VALUES.includes(num(env, 'poziom', 95)) ? num(env, 'poziom', 95) : 95,
    h: num(env, 'h', 0),
    sim: null,
  }),
  view: (s) => {
    const ci = ciOf(s);
    const alpha = alphaOf(s);
    return mainScene({
      cam: CAM_STEPS, upper: true, d: s.d, se: s.se, ci, ciLabel: `przedział ${fmtNum(s.level, 1)}%: ${range2(ci.lo, ci.hi)} ms`, dotLabel: `wynik ${fmtFixed(s.d, 1)}`,
      bell: s.h, lower: true, curve: 'split', marker: s.h, alpha, band: false,
      caption: 'Pomarańczowy kawałek krzywej (nad progiem) ma zawsze te same końce co przedział.',
    });
  },
  readouts: (s) => {
    const ci = ciOf(s);
    const alpha = alphaOf(s);
    const p0 = pOf(0, s.d, s.se);
    const rejects = p0 < alpha;
    const zeroIn = ci.lo <= 0 && ci.hi >= 0;
    const g = gridAgreement();
    return [
      { label: `przedział ${fmtNum(s.level, 1)}%`, text: `${range2(ci.lo, ci.hi)} ms`, tag: 'przedzial', strong: true },
      pReadout('p dla zera', p0),
      pReadout(`p(h) dla h = ${fmtFixed(s.h, 1)}`, pOf(s.h, s.d, s.se), 'h'),
      { label: `werdykt testu (próg ${fmtNum(alpha, 3)})`, text: rejects ? 'odrzuca brak zmiany' : 'nie odrzuca braku zmiany' },
      { label: 'zero w przedziale?', text: zeroIn ? 'tak — brak zmiany zgodny z danymi' : 'nie — brak zmiany odrzucony' },
      { label: 'zgodność werdyktów na siatce suwaków', text: `${fmtPct(g.agree / g.total)} z ${fmtInt(g.total)} ustawień` },
      ...simReadouts(s.sim),
    ];
  },
  actions: [simAction<SandboxState>()],
  intro: 'Zmieniaj różnicę, błąd standardowy i poziom ufności: werdykt testu i odpowiedź „zero w przedziale?” zawsze idą w parze. Przesuwaj h i patrz, gdzie znacznik wychodzi spod progu. Akcja porównuje dwie inne metody: tasowanie i bootstrap.',
};
