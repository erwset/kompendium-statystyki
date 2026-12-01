import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  CACHE_FX, DEFAULT_WORLD, LEVEL, RESTART_FX, RHYTHM_AMP, SIM_RUNS, STREAM_SANDBOX, STREAM_SIM, T0, W_DEFAULT, W_MAX, W_MIN, W_SIM,
  drawWorld, meanFit, panelData, rdFit, simChunk, simStats, tempoOf, type MeanFit, type PanelData, type RdFit, type SimRow, type WorldCfg,
} from './model';
import { F_STEP, LOOK0, chartScene, domainOf, type ChartData } from './scene';

export type Method = 'srednie' | 'proste';
export interface SandboxState { cfg: WorldCfg; method: Method; w: number; y: number[]; panel: PanelData; mf: MeanFit; rf: RdFit; sim: SimRow[] | null; runs: number }
export const SIM_CHUNK = 25;
const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);
const METHOD_NAME: Record<Method, string> = { srednie: 'różnica średnich', proste: 'skok z prostych' };

export function cfgOf(env: Env): WorldCfg {
  const p = env.params, d = DEFAULT_WORLD;
  const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  return {
    effect: num(p.efekt, d.effect), trend: num(p.trend, d.trend), curv: num(p.krzywizna, d.curv), sd: num(p.rozrzut, d.sd), phi: num(p.pamiec, d.phi),
    rhythm: p.rytm === true, cache: p.cache === true, restart: p.restart === true,
  };
}
export function initSandbox(env: Env): SandboxState {
  const cfg = cfgOf(env), y = drawWorld(cfg, env.rng(STREAM_SANDBOX));
  const w = Math.max(W_MIN, Math.min(W_MAX, Math.round(Number(env.params.okno ?? W_DEFAULT))));
  return { cfg, method: env.params.metoda === 'srednie' ? 'srednie' : 'proste', w, y, panel: panelData(y, cfg.effect), mf: meanFit(y, w), rf: rdFit(y, w), sim: null, runs: 0 };
}
const interval = (est: number, lo: number, hi: number): string => `${fmtSigned(est, 2)} (${fmtPct(LEVEL)}: ${f2(lo)} … ${f2(hi)}) s`;
const simPoints = (s: SandboxState): SimRow[] => s.sim ?? [];
export function chartOf(s: SandboxState): ChartData {
  const sim = simPoints(s).map((r) => ({ w: r.w, ...simStats(s.method === 'srednie' ? r.diff : r.line) }));
  return { y: s.y, t0: T0, domain: domainOf(s.y), axis: 'czas ładowania [s]', unit: 's', digits: 2, threshold: 'nowa kompresja', panel: s.panel, sim: sim.length ? sim : null, weekends: s.cfg.rhythm };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'okno', label: 'szerokość okna', kind: 'slider', default: W_DEFAULT, min: W_MIN, max: W_MAX, step: 1, format: (v) => `${fmtInt(v)} dni` },
    { id: 'efekt', label: 'prawdziwy efekt [s]', kind: 'slider', default: DEFAULT_WORLD.effect, min: -1.5, max: 0.5, step: 0.1, format: (v) => fmtSigned(v, 1) },
    { id: 'trend', label: 'trend [s/dzień]', kind: 'slider', default: DEFAULT_WORLD.trend, min: -0.06, max: 0.06, step: 0.01, format: (v) => fmtSigned(v, 2) },
    { id: 'krzywizna', label: 'zakrzywienie trendu [s/dzień²]', kind: 'slider', default: DEFAULT_WORLD.curv, min: 0, max: 0.002, step: 0.0005, format: (v) => fmtFixed(v, 4) },
    { id: 'rozrzut', label: 'rozrzut szumu [s]', kind: 'slider', default: DEFAULT_WORLD.sd, min: 0.05, max: 0.4, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'pamiec', label: 'pamięć szumu', kind: 'slider', default: DEFAULT_WORLD.phi, min: 0, max: 0.8, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'cache', label: 'przebudowa pamięci podręcznej', kind: 'toggle', default: false },
    { id: 'restart', label: 'restart serwera w dniu progu', kind: 'toggle', default: false },
    { id: 'rytm', label: 'rytm tygodnia', kind: 'toggle', default: false, help: `Weekend +${fmtNum(RHYTHM_AMP * 0.8, 1)} s, dni robocze −${fmtNum(RHYTHM_AMP * 0.4, 1)} s.` },
    { id: 'metoda', label: 'metoda', kind: 'choice', default: 'proste', options: [{ value: 'srednie', label: 'różnica średnich' }, { value: 'proste', label: 'proste po obu stronach' }] },
  ],
  init: initSandbox,
  view: (s) => chartScene(F_STEP, chartOf(s), {
    ...LOOK0, w: s.w, win: 1, means: s.method === 'srednie' ? 1 : 0, lines: s.method === 'proste' ? 1 : 0, jump: s.method === 'proste' ? 1 : 0, dim: 1, panel: 1, sim: s.sim ? 1 : 0,
  }, { caption: `Pasy: okno po obu stronach progu. Panel: wynik obu metod dla okien od ${W_MIN} do ${W_MAX} dni, kreski to przedziały ${fmtPct(LEVEL)}, przerywana linia to prawda (tylko w symulacji).` }),
  readouts: (s) => {
    const { mf, rf, cfg, w, method } = s, tempo = tempoOf(cfg), shift = tempo * w;
    const out: Readout[] = [
      { label: 'różnica średnich', text: interval(mf.diff, mf.lo, mf.hi), value: mf.diff, strong: method === 'srednie' },
      { label: `skok z prostych${rf.corrected ? ' (przedział z poprawką na autokorelację)' : ' (przedział zwykły)'}`, text: interval(rf.jump, rf.lo, rf.hi), value: rf.jump, strong: method === 'proste' },
      { label: 'przesunięcie od trendu w różnicy średnich', text: `${f2(shift)} s (tempo ${f3(tempo)} s na dzień × ${fmtInt(w)} dni)`, value: shift },
      { label: 'prawda: efekt kompresji', text: `${fmtSigned(cfg.effect, 2)} s` },
    ];
    const extra = [cfg.restart ? `restart serwera ${fmtSigned(RESTART_FX, 2)} s od dnia ${T0}` : '', cfg.cache ? `przebudowa pamięci ${fmtSigned(CACHE_FX[0], 2)} s w dniu ${T0} i ${fmtSigned(CACHE_FX[1], 2)} s w dniu ${T0 + 1}` : ''].filter(Boolean);
    if (extra.length) out.push({ label: 'w progu wchodzi też', text: extra.join('; ') });
    if (s.sim) for (const r of s.sim) { const st = simStats(method === 'srednie' ? r.diff : r.line); out.push({ label: `${fmtInt(r.diff.length)} szeregów, okno ${fmtInt(r.w)} dni, ${METHOD_NAME[method]}`, text: `średnia ${fmtSigned(st.mean, 2)} s, typowy rozrzut ${f2(st.sd)} s`, strong: r.w === w }); }
    return out;
  },
  actions: [{
    id: 'sym', label: `${fmtInt(SIM_RUNS)} szeregów`,
    run: function* (s, env) {
      const rng = env.rng(STREAM_SIM);
      let acc: SimRow[] | undefined;
      for (let done = SIM_CHUNK; done <= SIM_RUNS; done += SIM_CHUNK) {
        acc = simChunk(s.cfg, rng, SIM_CHUNK, acc);
        if (done < SIM_RUNS) yield { ...s, sim: acc, runs: done };
      }
      return { ...s, sim: acc ?? null, runs: SIM_RUNS };
    },
    progress: (s) => s.runs / SIM_RUNS,
  }],
  intro: `Suwaki ustawiają prawdziwy świat (efekt, trend, zakrzywienie, szum), przełączniki dokładają zdarzenia, a „metoda” wybiera sposób porównania. Szereg jest losowany od nowa dla każdego ziarna: to nie ten sam szereg co w krokach. Patrz, jak daleko od prawdy (przerywana linia w panelu) leży każda metoda i jak szeroki jest przedział przy wąskim oknie. Akcja „${fmtInt(SIM_RUNS)} szeregów” powtarza losowanie przy bieżących ustawieniach i pokazuje w panelu średni wynik i typowy rozrzut dla okien ${W_SIM.join(', ')} dni.`,
};
