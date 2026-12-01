/**
 * Piaskownica 9.9: generator sesji i modele. Domyślne ustawienia dają te same sesje co kroki (ziarno lekcji);
 * składnik czasu obserwacji = model Poissona z czasem gry, bez niego = liczba przycięć na sesję.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, ParamDef, Readout, SceneSpec } from '../../engine/types';
import {
  BASE_OPTS, BUILD_A_NAME as A, BUILD_B_NAME as B, D_RATIO, D_RATE_SIM, MEDIAN_B, RATE_RATIO, SIM_CHUNK, SIM_N, SIM_TOTAL, Z95,
  drawSessions, envRng, olsLines, poissonFit, rd, simulateFalseAlarms, twoGroup, type Sim, type SessionOpts, type Sessions,
} from './model';
import { FULL, CI_NARROW, LEVEL_PCT, ciPanel, mainScene, type Curve } from './scene';

export interface SandboxState { data: Sessions; o: SessionOpts; sim: Sim | null }
const N_VALUES = [20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000, 1500, 2000];
/** Siatka 0,50…1,50 co 0,01; domyślny punkt to dokładny iloraz z tablicy (pokazywany jako 0,83). */
const RATIO_VALUES = Array.from({ length: 101 }, (_, i) => rd(0.5 + i * 0.01, 2)).map((v) => (v === 0.83 ? RATE_RATIO : v));
const ciText = (r: number, lo: number, hi: number): string => `${fmtFixed(r, D_RATIO)} (${fmtFixed(lo, D_RATIO)}–${fmtFixed(hi, D_RATIO)})`;

export const sandboxParams: ParamDef[] = [
  { id: 'n', label: 'sesji na build', kind: 'slider', default: BASE_OPTS.n, min: 20, max: 2000, scale: 'log', values: N_VALUES, format: (v) => fmtInt(v) },
  { id: 'mediana', label: `mediana długości sesji buildu ${B}`, kind: 'slider', default: MEDIAN_B, min: 5, max: 30, step: 1, format: (v) => `${fmtInt(v)} min` },
  { id: 'iloraz', label: 'prawdziwy iloraz temp', kind: 'slider', default: RATE_RATIO, min: 0.5, max: 1.5, values: RATIO_VALUES, format: (v) => fmtFixed(v, 2) },
  { id: 'rozrzut', label: 'rozrzut mnożnika sesji', help: '0 = czysty Poisson; więcej = gracze i miejsca różnią się płynnością', kind: 'slider', default: 0, min: 0, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
  { id: 'skladnik', label: 'składnik czasu obserwacji', kind: 'toggle', default: true },
  { id: 'prosta', label: 'prosta z lekcji 9.1', kind: 'toggle', default: false },
  { id: 'sprzet', label: 'dodaj sprzęt', help: 'sprzęt zmienia tempo w świecie i wchodzi do modelu jako kolumny', kind: 'toggle', default: false },
  { id: 'poprawka', label: 'poprawka na rozproszenie', kind: 'toggle', default: false },
];

/** Wspólne opcje generatora z ustawień (piaskownica i pokazy korzystają z tego samego). */
export const optsOf = (p: Record<string, unknown>): SessionOpts => ({ n: Math.round(Number(p.n)), medianB: Number(p.mediana), ratio: Number(p.iloraz), spread: Number(p.rozrzut), hardware: Boolean(p.sprzet) });

/** Model wybrany ustawieniami: dopasowanie, przedział (z poprawką albo bez) i odczyt zwykłego ilorazu. */
function modelOf(s: SandboxState, p: Record<string, unknown>) {
  const offset = Boolean(p.skladnik), hw = Boolean(p.sprzet), fix = Boolean(p.poprawka);
  const fit = poissonFit(s.data, offset, hw), row = fit.table[1];
  const se = row.standardError * (fix ? Math.sqrt(Math.max(1, fit.dispersion)) : 1);
  return { offset, hw, fix, fit, ratio: Math.exp(row.estimate), lower: Math.exp(row.estimate - Z95 * se), upper: Math.exp(row.estimate + Z95 * se) };
}

function view(s: SandboxState, env: { params: Record<string, unknown> }): SceneSpec {
  const m = modelOf(s, env.params), b0 = m.fit.coefficients[0], b1 = m.fit.coefficients[1];
  const curve = (key: 'a' | 'b'): Curve => {
    const k = Math.exp(b0 + (key === 'a' ? 0 : b1));
    return { key, f: (x) => (m.offset ? k * x : k), label: m.offset ? `tempo ${fmtFixed(k, D_RATE_SIM)}` : `${fmtFixed(k, 2)} na sesję` };
  };
  const o = olsLines(s.data), on = Boolean(env.params.prosta);
  const rows = [{ key: 'model', label: m.fix ? `z poprawką (${LEVEL_PCT})` : `przedział ${LEVEL_PCT}`, est: m.ratio, lo: m.lower, hi: m.upper, color: 'orange' as const, text: ciText(m.ratio, m.lower, m.upper) }];
  return mainScene({
    lay: FULL, data: s.data, rays: { curves: [curve('a'), curve('b')], p: 1 },
    lines: on ? [{ key: 'pa', f: (x) => o.at(0, x), label: '' }, { key: 'pb', f: (x) => o.at(1, x), label: '' }] : [], negBand: on,
    panel: ciPanel(rows, { ...CI_NARROW, title: m.offset ? 'iloraz temp' : 'iloraz na sesję' }),
    caption: m.offset ? 'Przerywane promienie: model Poissona z czasem obserwacji.' : 'Przerywane poziome linie: model Poissona bez czasu obserwacji.',
  });
}

function readouts(s: SandboxState, env: { params: Record<string, unknown> }): Readout[] {
  const g = twoGroup(s.data), m = modelOf(s, env.params), o = olsLines(s.data);
  const out: Readout[] = [
    { label: `tempo, build ${A} (przycięcia na minutę)`, text: fmtFixed(g.rate[0], D_RATE_SIM), value: g.rate[0] },
    { label: `tempo, build ${B} (przycięcia na minutę)`, text: fmtFixed(g.rate[1], D_RATE_SIM), value: g.rate[1] },
    { label: 'iloraz przycięć na sesję', text: fmtFixed(g.sessionRatio, D_RATIO), value: g.sessionRatio },
    { label: `${m.offset ? 'iloraz temp' : 'iloraz na sesję'} z modelu${m.fix ? ' (z poprawką)' : ''}, przedział ${LEVEL_PCT}`, text: ciText(m.ratio, m.lower, m.upper), value: m.ratio, strong: true },
    { label: 'wskaźnik rozproszenia wokół przewidywań modelu', text: fmtFixed(m.fit.dispersion, 2), value: m.fit.dispersion },
    { label: 'sesje bez przycięcia', text: fmtPct(g.zeroShare, 0), value: g.zeroShare },
  ];
  if (env.params.prosta) out.push({ label: `prosta: przewidywanie przy 0 min, build ${A}`, text: fmtFixed(o.at(0, 0), 2), value: o.at(0, 0) });
  if (s.sim) out.push(
    { label: `fałszywe alarmy bez poprawki (${fmtInt(s.sim.done)} z ${fmtInt(SIM_TOTAL)} symulacji, po ${fmtInt(SIM_N)} sesji na build)`, text: fmtPct(s.sim.raw / s.sim.done, 1), value: s.sim.raw / s.sim.done, strong: true },
    { label: 'fałszywe alarmy z poprawką na rozproszenie', text: fmtPct(s.sim.corr / s.sim.done, 1), value: s.sim.corr / s.sim.done, strong: true },
  );
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: sandboxParams,
  init: (env) => { const o = optsOf(env.params); return { data: drawSessions(envRng(env), o), o, sim: null }; },
  view,
  readouts,
  actions: [{
    id: 'symulacje', label: `${fmtInt(SIM_TOTAL)} symulacji przy ilorazie 1`,
    *run(s, env) {
      let sim: Sim = { done: 0, raw: 0, corr: 0 };
      for (let k = 0; k < SIM_TOTAL; k += SIM_CHUNK) {
        const r = simulateFalseAlarms(env.seed, k, k + SIM_CHUNK, s.o);
        sim = { done: k + SIM_CHUNK, raw: sim.raw + r.raw, corr: sim.corr + r.corr };
        yield { ...s, sim };
      }
      return { ...s, sim };
    },
    progress: (s) => (s.sim ? s.sim.done / SIM_TOTAL : 0),
  }],
  intro: `Zacznij od ustawień domyślnych: to te same sesje co w krokach. Wyłącz „składnik czasu obserwacji”, żeby zobaczyć iloraz „na sesję” zamiast ilorazu temp. Ustaw „rozrzut mnożnika sesji” na ${fmtFixed(1, 1)} i naciśnij „${fmtInt(SIM_TOTAL)} symulacji przy ilorazie 1”: odsetek fałszywych alarmów bez poprawki będzie dużo wyższy niż z nią.`,
};
