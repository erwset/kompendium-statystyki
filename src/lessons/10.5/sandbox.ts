import { fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, OverlaySpec, Readout, SceneSpec } from '../../engine/types';
import { generateSeries } from '../../world';
import {
  ALPHA, DEPLOY_DAY, GAMMA, GEN, HORIZON, LEVEL, STREAM_ACTION, STREAM_SANDBOX, WORLDS, addWorlds, emptyWorlds, forecastBy, shareAtLeast, summarize,
  type BandSummary, type MethodId, type WorldConfig, type WorldsResult,
} from './model';
import { CAM, REGION_FULL, chartActors, fmt2, fmt3, fmtDiff } from './scene';

interface SandboxState {
  cfg: WorldConfig;
  noChange: boolean;
  hist: number[];
  post: number[];
  f: { mean: Float64Array; lower: Float64Array; upper: Float64Array; residualSd: number };
  s: BandSummary;
  worlds: WorldsResult | null;
}

const METHODS: Array<{ value: MethodId; label: string }> = [
  { value: 'mean', label: 'średnia' },
  { value: 'naive', label: 'naiwna (jutro = dziś)' },
  { value: 'snaive', label: 'naiwna sezonowa' },
  { value: 'ets', label: 'wygładzanie z rytmem' },
  { value: 'ar', label: 'autoregresyjny (szereg bez rytmu)' },
];
const LEGEND: Record<MethodId, string> = { mean: 'prognoza średnią', naive: 'prognoza naiwna', snaive: 'prognoza naiwna sezonowa', ets: 'wygładzanie z rytmem', ar: 'model autoregresyjny + rytm' };

function configOf(env: Env): WorldConfig {
  const p = env.params;
  return {
    history: Number(p.historia), horizon: Number(p.horyzont), noiseSd: Number(p.szum), phi: Number(p.pamiec),
    level: Number(p.poziom), alpha: Number(p.alfa), gamma: Number(p.gamma), method: String(p.metoda) as MethodId,
  };
}

function init(env: Env): SandboxState {
  const cfg = configOf(env), noChange = env.params.bezZmiany === true;
  const series = generateSeries({
    points: cfg.history + cfg.horizon, level: GEN.level, weeklyAmplitude: GEN.weekly, noiseSd: cfg.noiseSd, noiseAutocorrelation: cfg.phi,
    stepAt: noChange ? null : cfg.history, stepSize: Number(env.params.efekt),
  }, env.rng(STREAM_SANDBOX));
  const xs = Array.from(series.value);
  const hist = xs.slice(0, cfg.history), post = xs.slice(cfg.history);
  const fc = forecastBy(cfg.method, hist, cfg.horizon, cfg.level, cfg.alpha, cfg.gamma);
  const f = { mean: fc.mean, lower: fc.lower, upper: fc.upper, residualSd: fc.residualSd };
  return { cfg, noChange, hist, post, f, s: summarize(fc, post), worlds: null };
}

function worldsTable(w: WorldsResult): OverlaySpec {
  const share = (k: number): string => fmtPct(w.counts[k] / w.worlds);
  return {
    kind: 'table', id: 'swiaty', placement: 'corner', title: `${fmtInt(w.worlds)} światów bez wdrożenia`,
    columns: ['0', '1', '2', '3', '4 i więcej'],
    rows: [{ header: 'dni poza pasem', cells: [{ text: share(0) }, { text: share(1) }, { text: share(2) }, { text: share(3) }, { text: fmtPct(shareAtLeast(w, 4)) }] }],
  };
}

function view(d: SandboxState): SceneSpec {
  const all = [...d.hist, ...d.post, ...d.f.lower, ...d.f.upper];
  const lo = Math.min(...all) - 0.3, hi = Math.max(...all) + 0.3;
  const h = REGION_FULL[1] - REGION_FULL[0], reserve = 1.4;
  const top = hi + ((hi - lo) * reserve) / (h - reserve); // miejsce na legendę nad danymi
  const actors = chartActors({
    history: d.hist, horizon: d.cfg.horizon, forecast: d.f, post: d.post, outside: d.s.outside,
    yRange: [lo, top], region: REGION_FULL, legend: { forecast: LEGEND[d.cfg.method], band: `pas ${fmtPct(d.cfg.level)}` }, deployLabel: d.noChange ? 'bez wdrożenia' : 'wdrożenie',
  });
  return {
    camera: CAM, actors, overlays: d.worlds ? [worldsTable(d.worlds)] : undefined,
    caption: d.noChange ? 'Świat bez wdrożenia: ten sam szum, bez efektu.' : 'Pomarańczowe kropki: dni po wdrożeniu; z obwódką: poza pasem.',
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'metoda', label: 'Metoda prognozy', kind: 'choice', default: 'snaive', options: METHODS },
    { id: 'alfa', label: 'α (poziom, wygładzanie)', kind: 'slider', default: ALPHA, min: 0.05, max: 0.9, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'gamma', label: 'γ (rytm, wygładzanie)', kind: 'slider', default: GAMMA, min: 0, max: 0.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'historia', label: 'Długość historii', kind: 'slider', default: DEPLOY_DAY, min: 14, max: 84, step: 7, format: (v) => `${fmtInt(v)} dni` },
    { id: 'horyzont', label: 'Horyzont', kind: 'slider', default: HORIZON, min: 7, max: 28, step: 7, format: (v) => `${fmtInt(v)} dni` },
    { id: 'efekt', label: 'Efekt wdrożenia', kind: 'slider', default: GEN.effect, min: -3, max: 1, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
    { id: 'szum', label: 'Rozrzut szumu', kind: 'slider', default: GEN.noiseSd, min: 0.2, max: 1.5, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'pamiec', label: 'Pamięć szumu', kind: 'slider', default: GEN.phi, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'poziom', label: 'Poziom pasa', kind: 'choice', default: String(LEVEL), options: [0.8, 0.9, 0.95, 0.99].map((v) => ({ value: String(v), label: fmtPct(v) })) },
    { id: 'bezZmiany', label: 'Świat bez wdrożenia', kind: 'toggle', default: false },
  ],
  init,
  view,
  readouts: (d) => {
    const out: Readout[] = [
      { label: 'σ', text: `${fmt3(d.f.residualSd)} ms`, value: d.f.residualSd },
      { label: 'pas 1. dnia', text: `±${fmt2(d.f.upper[0] - d.f.mean[0])} ms`, value: d.f.upper[0] - d.f.mean[0], tag: 'pas' },
      { label: `pas ${fmtInt(d.cfg.horizon)}. dnia`, text: `±${fmt2(d.f.upper[d.cfg.horizon - 1] - d.f.mean[d.cfg.horizon - 1])} ms`, value: d.f.upper[d.cfg.horizon - 1] - d.f.mean[d.cfg.horizon - 1], tag: 'pas' },
      { label: 'dni poza pasem', text: `${fmtInt(d.s.above + d.s.below)} z ${fmtInt(d.cfg.horizon)} (powyżej ${fmtInt(d.s.above)}, poniżej ${fmtInt(d.s.below)})`, value: d.s.above + d.s.below, tag: 'poza', strong: true },
      { label: 'średnia różnica obserwacja − prognoza', text: `${fmtDiff(d.s.meanDiff)} ms`, value: d.s.meanDiff, tag: 'po', strong: true },
    ];
    if (d.worlds) out.push({ label: 'światy bez wdrożenia: średnio poza pasem', text: `${fmtFixed(d.worlds.meanOutside, 2)} dnia (2 dni i więcej: ${fmtPct(shareAtLeast(d.worlds, 2))})`, value: d.worlds.meanOutside, tag: 'poza' });
    return out;
  },
  actions: [{
    id: 'swiaty', label: `${fmtInt(WORLDS)} światów bez wdrożenia`,
    *run(d, env) {
      const rng = env.rng(STREAM_ACTION);
      let w = emptyWorlds(d.cfg.horizon);
      while (w.worlds < WORLDS) {
        w = addWorlds(w, rng, d.cfg, 100);
        if (w.worlds < WORLDS) yield { ...d, worlds: w };
      }
      return { ...d, worlds: w };
    },
    progress: (d) => (d.worlds ? d.worlds.worlds / WORLDS : 0),
  }],
  intro: 'Dane z generatora — nowe losowanie, nie te same co w krokach. Zmieniaj metodę, horyzont i pamięć szumu i patrz na kształt pasa. Przełącznik „świat bez wdrożenia” zostawia ten sam szum bez efektu. Akcja liczy, ile dni wypada poza pas w tysiącu światów bez zmiany. Inne losowanie: pole „Ziarno” pod sceną.',
};
