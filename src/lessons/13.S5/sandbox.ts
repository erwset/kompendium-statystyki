/** Lekcja 13.S5 — piaskownica: kroki zapisu przed/po, zachowanie po, próg postoju, karuzela; sesje liczone porcjami. */
import { NO_VALUE, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, OverlaySpec, ParamDef } from '../../engine/types';
import { mean, percentile } from '../../stats/describe';
import {
  CAROUSEL, DIGITS, DURATION, N_SESS, PAUSE_A, PAUSE_B, PORTION, SANDBOX_STEPS, STEP_A, STEP_B, STOP_THR, apparent, fragmentOf, maxFaithfulStep, rd, rel, seedB, sessionAt,
  type SessionM,
} from './model';
import { BOX_MAIN, carouselActors, carouselTable, change, fragTitle, mTxt, pctTxt, rTxt, sTxt, sceneOf, sec, speedOf, trackActors, vTxt, visTxt } from './scene';

const ACTION_PORTION = 10; // sesji na build w jednej porcji akcji (krótka klatka)
const stepParam = (id: string, label: string, def: number): ParamDef => ({ id, label, kind: 'slider', default: def, values: [...SANDBOX_STEPS], format: (v) => sec(v) });
export const SANDBOX_PARAMS: ParamDef[] = [
  stepParam('przed', 'Krok zapisu przed (build 1.7)', STEP_B),
  stepParam('po', 'Krok zapisu po (build 1.8)', STEP_A),
  { id: 'pauza', label: 'Szansa postoju po (build 1.8)', kind: 'slider', default: PAUSE_A, min: 0.15, max: 0.45, step: 0.05, format: (v) => fmtFixed(v, 2), help: `Zmiana zachowania; w buildzie 1.7 szansa wynosi ${fmtFixed(PAUSE_B, 2)}.` },
  { id: 'prog', label: 'Próg postoju', kind: 'slider', default: STOP_THR, min: 0.1, max: 0.5, step: 0.05, format: (v) => `${fmtFixed(v, 2)} m/s` },
  { id: 'karuzela', label: 'Prędkość karuzeli', kind: 'slider', default: CAROUSEL, min: 0.2, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} obr/s` },
  { id: 'sesje', label: 'Liczba sesji na build', kind: 'slider', default: 100, min: 50, max: N_SESS, step: 50, format: (v) => fmtInt(v) },
  { id: 'porownanie', label: 'Porównanie', kind: 'choice', default: 'panel', options: [{ value: 'panel', label: 'panel' }, { value: 'wspolny', label: 'wspólny krok' }, { value: 'prawda', label: 'prawda (symulacja)' }] },
  { id: 'widok', label: 'Widok', kind: 'choice', default: 'trasa', options: [{ value: 'trasa', label: 'trasa' }, { value: 'karuzela', label: 'karuzela' }] },
];

export interface Cfg { przed: number; po: number; pause: number; thr: number; freq: number; n: number; mode: string; view: string; steps: number[] }
export interface SandboxState { cfg: Cfg; rowsB: SessionM[]; rowsA: SessionM[] }
const pick = (v: unknown, list: readonly number[], def: number): number => (list.includes(Number(v)) ? Number(v) : def);
export function cfgOf(env: Env): Cfg {
  const p = env.params, num = (id: string, def: number): number => (Number.isFinite(Number(p[id])) ? Number(p[id]) : def);
  const przed = pick(p.przed, SANDBOX_STEPS, STEP_B), po = pick(p.po, SANDBOX_STEPS, STEP_A);
  return {
    przed, po, pause: rd(num('pauza', PAUSE_A), 2), thr: rd(num('prog', STOP_THR), 2), freq: rd(num('karuzela', CAROUSEL), 1),
    n: Math.round(num('sesje', 100)), mode: String(p.porownanie ?? 'panel'), view: String(p.widok ?? 'trasa'), steps: [...new Set([przed, po])].sort((a, b) => a - b),
  };
}
function extend(st: SandboxState, env: Env, upto: number): SandboxState {
  const c = st.cfg, rowsB = [...st.rowsB], rowsA = [...st.rowsA];
  for (let s = rowsB.length + 1; s <= upto; s++) {
    rowsB.push(sessionAt(env.seed, false, s, PAUSE_B, c.steps, c.thr));
    rowsA.push(sessionAt(env.seed, true, s, c.pause, c.steps, c.thr));
  }
  return { cfg: c, rowsB, rowsA };
}
export const initSandbox = (env: Env): SandboxState => { const cfg = cfgOf(env); return extend({ cfg, rowsB: [], rowsA: [] }, env, Math.min(cfg.n, PORTION)); };

/** Średnie miary z policzonych sesji przy kroku st (albo prawda). */
function measures(rows: readonly SessionM[], c: Cfg, st: number | 'prawda'): { L: number; S: number; V: number } {
  if (st === 'prawda') return { L: mean(rows.map((r) => r.trueL)), S: mean(rows.map((r) => r.trueS)), V: mean(rows.map((r) => r.trueV)) };
  const j = c.steps.indexOf(st);
  return { L: mean(rows.map((r) => r.L[j])), S: mean(rows.map((r) => r.S[j])), V: mean(rows.map((r) => r.V[j])) };
}
export function comparison(st: SandboxState): { from: number | 'prawda'; to: number | 'prawda'; b: ReturnType<typeof measures>; a: ReturnType<typeof measures> } {
  const c = st.cfg, common = Math.max(c.przed, c.po);
  const [from, to]: Array<number | 'prawda'> = c.mode === 'prawda' ? ['prawda', 'prawda'] : c.mode === 'wspolny' ? [common, common] : [c.przed, c.po];
  return { from, to, b: measures(st.rowsB, c, from), a: measures(st.rowsA, c, to) };
}
/** Iloraz drogi 1.7: zapis „po” / zapis „przed”, sesja po sesji. */
export function ratios(st: SandboxState): number[] {
  const c = st.cfg, i = c.steps.indexOf(c.przed), j = c.steps.indexOf(c.po);
  return st.rowsB.map((r) => r.L[j] / r.L[i]);
}
function table(st: SandboxState): OverlaySpec {
  const { from, to, b, a } = comparison(st);
  const head = (build: string, x: number | 'prawda'): string => (x === 'prawda' ? `build ${build}: prawda` : `build ${build} co ${sec(x)}`);
  const row = (header: string, vb: number, va: number, txt: (x: number) => string, ch: number) => ({ header, cells: [{ text: txt(vb), tag: 'gesty' }, { text: txt(va), tag: 'rzadki' }, { text: pctTxt(ch), tag: 'zmiana', strong: true }] });
  const vb = speedOf(b.L), va = speedOf(a.L);
  return {
    kind: 'table', id: 'miary', title: `Średnio na sesję (${fmtInt(st.rowsB.length)} z ${fmtInt(st.cfg.n)} sesji na build)`, columns: [head('1.7', from), head('1.8', to), 'zmiana'], placement: 'bottom',
    rows: [
      row('droga [m]', b.L, a.L, mTxt, change(b.L, a.L, DIGITS.L)), row('prędkość [m/s]', vb, va, vTxt, rel(va, vb)),
      row(from === 'prawda' ? 'postój prawdziwy [s]' : 'postój [s]', b.S, a.S, sTxt, change(b.S, a.S, DIGITS.S)), row('wizyty w strefach', b.V, a.V, visTxt, change(b.V, a.V, DIGITS.Vis)),
    ],
  };
}

export const sandbox: Demo<SandboxState> = {
  params: SANDBOX_PARAMS,
  init: initSandbox,
  view: (st, env) => {
    const c = st.cfg;
    if (c.view === 'karuzela') return sceneOf(carouselActors(c.freq, [{ step: c.przed, color: 'blue' }, { step: c.po, color: 'orange' }], -0.3, 7.2, 9.4), carouselTable(c.freq, c.steps), 'Kąt karuzeli w czasie przy obu krokach zapisu.');
    const frag = fragmentOf(seedB(env.seed, 1), PAUSE_B);
    return sceneOf(trackActors({ frag, blue: c.przed, orange: c.po, thr: c.thr, showLen: true, title: fragTitle('1.7', frag) }, BOX_MAIN), table(st), 'Niebieski: krok „przed”, pomarańczowy: krok „po”. Tablica u dołu: wybrane porównanie.');
  },
  readouts: (st) => {
    const c = st.cfg, r = ratios(st), cmp = comparison(st), fa = apparent(c.freq, c.po);
    return [
      { label: 'zmiana drogi (wybrane porównanie)', text: pctTxt(change(cmp.b.L, cmp.a.L, DIGITS.L)), tag: 'zmiana', strong: true },
      { label: `iloraz drogi buildu 1.7: co ${sec(c.po)} / co ${sec(c.przed)}`, text: rTxt(mean(r)), value: mean(r) },
      { label: 'iloraz w 10% i 90% sesji', text: r.length > 1 ? `${rTxt(percentile(r, 10))} i ${rTxt(percentile(r, 90))}` : NO_VALUE },
      { label: `pozorna prędkość karuzeli (zapis co ${sec(c.po)})`, text: `${fmtFixed(fa, 2)} obr/s`, value: fa },
      { label: 'najrzadszy wierny krok', text: `krótszy niż ${fmtFixed(maxFaithfulStep(c.freq), 2)} s` },
      { label: 'policzone sesje', text: `${fmtInt(st.rowsB.length)} z ${fmtInt(c.n)} na build` },
    ];
  },
  actions: [{
    id: 'wszystkie', label: 'Przelicz wszystkie sesje',
    *run(st, env) {
      let cur = st;
      while (cur.rowsB.length < cur.cfg.n) {
        cur = extend(cur, env, Math.min(cur.cfg.n, cur.rowsB.length + ACTION_PORTION));
        if (cur.rowsB.length < cur.cfg.n) yield cur;
      }
      return cur;
    },
    progress: (st) => st.rowsB.length / st.cfg.n,
  }],
  intro: `Od razu liczy się ${fmtInt(PORTION)} pierwszych sesji na build; przycisk „Przelicz wszystkie sesje” dolicza resztę porcjami (każda sesja trwa ${fmtInt(DURATION)} s). Ustaw oba kroki na ${sec(STEP_A)} albo wybierz „wspólny krok” — znak zmiany drogi się odwraca. Szansa postoju po zmienia zachowanie graczy buildu 1.8, a ${fmtNum(CAROUSEL)} obr/s to karuzela z lekcji (widok „karuzela”).`,
};
