import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { logNormalDist } from '../../stats/dist';
import {
  ARENA_SD, CRASH, DIFF, HANG, LOAD_E, LOAD_MEDIAN, LOAD_SIGMA, METRICS, QUANTILE_OF, RATE_NOW, SIM_MAX, STREAM_SIM, TRIALS, WEEK_N, Z,
  n0Prop, neededN, roundN, coreN, simulateChunk, spread, type Metric, type SandboxCfg, type SimResult,
} from './model';
import { barsScene, pct1 } from './scene';

export interface SandboxState { cfg: SandboxCfg; sim: SimResult | null }

const NAMES: Record<Metric, string> = { odsetek: 'odsetek', srednia: 'średnia', mediana: 'mediana', p95: 'p95', p99: 'p99', rzadkie: 'rzadkie zdarzenie', roznica: 'różnica dwóch grup' };
const POP_VALUES = [1000, 2000, 5000, 10_000, 20_000, 50_000, WEEK_N, 100_000, 200_000, 500_000, 1_000_000];

function cfgOf(env: Env): SandboxCfg {
  const p = env.params;
  return {
    metric: String(p.metryka ?? 'odsetek') as Metric, p: Number(p.p ?? CRASH * 100) / 100, Ep: Number(p.Ep ?? 0.5) / 100,
    sigma: Number(p.sigma ?? LOAD_SIGMA), Es: Number(p.Es ?? LOAD_E), rare: Number(p.rare ?? HANG * 100) / 100,
    sdDiff: Number(p.sdDiff ?? ARENA_SD), diff: Number(p.diff ?? DIFF), N: Number(p.N ?? WEEK_N), fpc: Boolean(p.fpc ?? true), deff: Number(p.deff ?? 1),
  };
}

/** Wariancja jednej jednostki dla metryk „z dokładnością” (odsetek, średnia, percentyle) — do dokładności obecnej próby. */
function unitVar(c: SandboxCfg): number {
  const dist = logNormalDist(Math.log(LOAD_MEDIAN), c.sigma), q = QUANTILE_OF[c.metric];
  if (c.metric === 'odsetek') return c.p * (1 - c.p);
  if (c.metric === 'srednia') return dist.variance;
  return (q! * (1 - q!)) / dist.density(dist.quantile(q!)) ** 2;
}

/** Dokładność / ustawienie w jednostkach metryki. */
const accText = (c: SandboxCfg, x: number): string => (c.metric === 'odsetek' ? `±${fmtFixed(x * 100, 2)} punktu procentowego` : `±${fmtFixed(x, 2)} s`);

function readouts(s: SandboxState): Readout[] {
  const c = s.cfg, n = neededN(c), nr = roundN(n), nNow = Math.max(1, Math.round(RATE_NOW * c.N)), eff = nNow / c.deff;
  const fpcNow = c.fpc ? Math.sqrt(Math.max(0, 1 - nNow / c.N)) : 1;
  const out: Readout[] = [
    { label: `potrzebna liczebność: ${NAMES[c.metric]}`, text: fmtInt(nr), value: nr, strong: true, tag: 'wybrana' },
    n > c.N ? { label: 'frakcja próbkowania', text: 'ponad 100% — nie starczy nawet spis pełny' } : { label: 'frakcja próbkowania', text: pct1(nr / c.N), value: nr / c.N },
  ];
  if (c.metric === 'rzadkie') {
    const pr = 1 - (1 - c.rare) ** eff;
    out.push({ label: `obecna próba (${fmtInt(nNow)}): szansa zobaczenia choć jednego`, text: pr >= 0.9995 ? 'ponad 99,9%' : pct1(pr), value: pr });
  } else if (c.metric === 'roznica') {
    const d = Math.sqrt((16 * c.sdDiff ** 2) / eff) * fpcNow;   // poprawka na populację jak w pozostałych odczytach
    out.push({ label: `obecna próba (${fmtInt(nNow)} w każdej grupie): najmniejsza wykrywalna różnica`, text: `${fmtFixed(d, 2)} ms`, value: d });
  } else {
    const e = Z * Math.sqrt(unitVar(c) / eff) * fpcNow;
    out.push({ label: `obecna próba (${fmtInt(nNow)}): dokładność`, text: accText(c, e), value: c.metric === 'odsetek' ? e * 100 : e });
  }
  const sim = s.sim;
  if (sim && sim.n > SIM_MAX) out.push({ label: 'symulacja', text: `liczebność ${fmtInt(sim.n)} za duża do symulacji (limit ${fmtInt(SIM_MAX)})` });
  else if (sim && sim.done > 0) {
    if (c.metric === 'rzadkie' || c.metric === 'roznica') {
      const share = sim.hits / sim.done;
      out.push({ label: `symulacja ${fmtInt(sim.done)} prób po ${fmtInt(sim.n)}: ${c.metric === 'rzadkie' ? 'z co najmniej jednym zdarzeniem' : 'z różnicą ponad 2 błędy standardowe'}`, text: pct1(share), value: share });
    } else {
      const e = Z * spread(sim.values);
      out.push({ label: `symulacja ${fmtInt(sim.done)} prób po ${fmtInt(sim.n)}: 2 × rozrzut oszacowań`, text: accText(c, e), value: c.metric === 'odsetek' ? e * 100 : e });
    }
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'metryka', label: 'Metryka', kind: 'choice', default: 'odsetek', options: METRICS.map((m) => ({ value: m, label: NAMES[m] })) },
    { id: 'p', label: 'Odsetek (metryka „odsetek”)', kind: 'slider', default: CRASH * 100, min: 1, max: 50, step: 0.05, format: (v) => `${fmtFixed(v, 2)}%` },
    { id: 'Ep', label: 'Dokładność odsetka [punkty procentowe]', kind: 'slider', default: 0.5, min: 0.1, max: 5, step: 0.05, format: (v) => `±${fmtFixed(v, 2)} punktu procentowego` },
    { id: 'sigma', label: 'Rozrzut logarytmu czasu ładowania (σ)', help: 'czas ładowania: logarytmiczno-normalny, mediana 3 s', kind: 'slider', default: LOAD_SIGMA, min: 0.2, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'Es', label: 'Dokładność czasu ładowania [s]', kind: 'slider', default: LOAD_E, min: 0.02, max: 1, step: 0.01, format: (v) => `±${fmtFixed(v, 2)} s` },
    { id: 'rare', label: 'Szansa rzadkiego zdarzenia [%]', kind: 'slider', default: HANG * 100, min: 0.05, max: 5, step: 0.05, format: (v) => `${fmtFixed(v, 2)}%` },
    { id: 'sdDiff', label: 'Odchylenie czasu klatki [ms] (różnica)', kind: 'slider', default: ARENA_SD, min: 1, max: 15, step: 0.01, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'diff', label: 'Różnica do wykrycia [ms]', kind: 'slider', default: DIFF, min: 0.1, max: 5, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'N', label: 'Sesji w populacji', kind: 'slider', scale: 'log', default: WEEK_N, values: POP_VALUES, format: (v) => fmtInt(v) },
    { id: 'fpc', label: 'Poprawka na skończoną populację', kind: 'toggle', default: true },
    { id: 'deff', label: 'Efekt schematu', kind: 'slider', default: 1, min: 1, max: 10, step: 0.01, format: (v) => fmtFixed(v, 2) },
  ],
  init: (env) => ({ cfg: cfgOf(env), sim: null }),
  view: (s) => {
    const c = s.cfg, nNow = Math.max(1, Math.round(RATE_NOW * c.N));
    return barsScene({
      rows: METRICS.map((m) => ({ key: m, label: NAMES[m], n: roundN(neededN({ ...c, metric: m })), color: m === c.metric ? 'accent' : 'orange' })),
      domain: [10, 10_000_000],
      lines: [{ key: 'obecnie', n: nNow, text: `${fmtNum(RATE_NOW * 100)}% populacji: ${fmtInt(nNow)}`, color: 'muted' }, { key: 'populacja', n: c.N, text: `populacja ${fmtInt(c.N)}`, color: 'blue' }],
      title: 'Słupki: potrzebna liczebność (skala logarytmiczna)',
      caption: 'Wyróżniony: wybrana metryka. Każdy słupek liczony z suwaków swojej metryki, z efektem schematu i poprawką.',
    });
  },
  readouts: (s) => readouts(s),
  actions: [{
    id: 'symulacja', label: `Sprawdź symulacją (${fmtInt(TRIALS)} prób)`,
    *run(s, env) {
      const n = roundN(coreN(s.cfg));
      if (n > SIM_MAX) return { ...s, sim: { done: 0, values: [], hits: 0, n } };
      const rng = env.rng(STREAM_SIM), chunk = 25;
      let sim: SimResult = { done: 0, values: [], hits: 0, n };
      while (sim.done < TRIALS) {
        const part = simulateChunk(s.cfg, n, rng, chunk);
        sim = { done: sim.done + chunk, values: [...sim.values, ...part.values], hits: sim.hits + part.hits, n };
        if (sim.done < TRIALS) yield { ...s, sim };
      }
      return { ...s, sim };
    },
    progress: (s) => (s.sim ? s.sim.done / TRIALS : 0),
  }],
  intro: `Wybierz metrykę i ustaw jej suwaki. Odczyt podaje potrzebną liczebność, frakcję próbkowania i dokładność obecnej próby (${fmtNum(RATE_NOW * 100)}% populacji). Sprawdź: odsetek 50% wymaga najwięcej sesji, bo 0,5 × 0,5 = 0,25 to największy iloczyn odsetek × (1 − odsetek). Dla odsetka 1% iloczyn to 0,01 × 0,99 = 0,0099, więc bez poprawki na skończoną populację sesji trzeba ${fmtNum(0.25 / 0.0099, 0)} razy mniej niż dla 50% przy tej samej dokładności w punktach procentowych (wyłącz „Poprawka na skończoną populację”, żeby zobaczyć ${fmtInt(roundN(n0Prop(0.01, 0.005)))} wobec ${fmtInt(roundN(n0Prop(0.5, 0.005)))} przy ±0,5 punktu procentowego). Z poprawką różnica jest mniejsza, bo 50% wyczerpuje spory kawałek tygodnia. Przy odsetku 1% dokładność ±0,5 punktu procentowego to zresztą połowa wartości. Przycisk symulacji losuje ${fmtInt(TRIALS)} prób o liczebności z samego wzoru (bez poprawki i efektu schematu, z nieskończonej populacji) i mierzy rozrzut oszacowań.`,
};
