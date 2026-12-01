// 13.1 — piaskownica: sześć metryk z tych samych danych przy różnych ustawieniach buildu 1.6.
import { fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { DEFAULT_CONFIG, METRIC_IDS, THRESHOLD, STREAM_DATA, type Config, type Metrics, type Pair, drawPair, metricsOf, truthPair, verdictCounts, type MetricId } from './model';
import { FULL_LAYOUT, METRIC_TITLE, fmtMetric, sceneOf } from './scene';

export interface SandboxState { cfg: Config; pair: Pair; data: { before: Metrics; after: Metrics }; truth: { przed: Metrics; po: Metrics } }

export const configOf = (env: Env): Config => ({
  rateWeakAfter: Number(env.params.tempo), durWeakAfter: Number(env.params.dlugosc), improveOther: Number(env.params.popr),
  improveWeak: Number(env.params.poprSlaby), weakShare: Number(env.params.udzial) / 100, randomDur: Boolean(env.params.losowe),
});
const shares = (x: Pair['przed']): number[] => x.classMinutes.map((m) => m / x.minutes);
const names = (ids: MetricId[]): string => (ids.length ? fmtList(ids.map((id) => id.toUpperCase())) : 'żadna');

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'tempo', label: 'Tempo przycięć słabego sprzętu po buildzie 1.6 [na godzinę]', kind: 'slider', default: DEFAULT_CONFIG.rateWeakAfter, min: 1, max: 10, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'dlugosc', label: 'Długość sesji słabego sprzętu po buildzie 1.6 [min]', help: 'Przy losowych długościach: mediana.', kind: 'slider', default: DEFAULT_CONFIG.durWeakAfter, min: 6, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'popr', label: 'Poprawa czasu klatki: średni i mocny sprzęt [ms]', kind: 'slider', default: DEFAULT_CONFIG.improveOther, min: 0, max: 3, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'poprSlaby', label: 'Poprawa czasu klatki: słaby sprzęt [ms]', kind: 'slider', default: DEFAULT_CONFIG.improveWeak, min: 0, max: 3, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'udzial', label: 'Udział słabego sprzętu w sesjach [%]', kind: 'slider', default: DEFAULT_CONFIG.weakShare * 100, min: 10, max: 50, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'losowe', label: 'losowe długości sesji', help: 'Długi ogon: mediana jak suwak, średnia wyższa.', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const cfg = configOf(env), pair = drawPair(cfg, env.rng(STREAM_DATA));
    return { cfg, pair, data: { before: metricsOf(pair.przed), after: metricsOf(pair.po) }, truth: truthPair(cfg) };
  },
  view: (s) => sceneOf({
    layout: FULL_LAYOUT, board: s.data,
    bottom: [{ kind: 'udzialy', before: shares(s.pair.przed), after: shares(s.pair.po) }],
    caption: 'Wartości z tego losowania; słupek = ile razy wartość po jest większa od wartości przed.',
  }),
  readouts: (s) => {
    const out: Readout[] = METRIC_IDS.map((id) => ({
      label: METRIC_TITLE[id], tag: id,
      text: `${fmtMetric(id, s.data.before[id])} → ${fmtMetric(id, s.data.after[id])} (bez losowania ${fmtMetric(id, s.truth.przed[id])} → ${fmtMetric(id, s.truth.po[id])})`,
    }));
    const v = verdictCounts(s.data.before, s.data.after);
    out.push(
      { label: 'udział słabego sprzętu w czasie gry', text: `${fmtPct(s.data.before.weakTime, 1)} → ${fmtPct(s.data.after.weakTime, 1)}`, tag: 'udzial' },
      { label: `mówią „lepiej” (spadek o ponad ${fmtPct(THRESHOLD)})`, text: `${fmtInt(v.better.length)}: ${names(v.better)}`, strong: true },
      { label: `mówią „gorzej” (wzrost o ponad ${fmtPct(THRESHOLD)})`, text: `${fmtInt(v.worse.length)}: ${names(v.worse)}`, strong: true },
    );
    return out;
  },
  intro: 'Te same sesje, sześć metryk. Zmieniaj ustawienia buildu 1.6 i patrz, ile metryk mówi „lepiej”, a ile „gorzej”. Ziarno zmienisz w polu „Ziarno” pod sceną.',
};
