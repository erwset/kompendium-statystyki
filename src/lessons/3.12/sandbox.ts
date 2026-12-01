/**
 * Lekcja 3.12 — piaskownica: mediana (1–60 min), σ (0,1–1,5), liczba mnożników w maszynie (1–12), próg (min),
 * przełączniki „skala logarytmiczna” i „dzwon o tej samej średniej i odchyleniu”; ziarno. Sesje: ta sama maszyna
 * co w krokach (strumień STREAM_MACHINE), przeliczona na wybraną medianę i σ — przy ustawieniach domyślnych dane
 * są identyczne jak w krokach. Krzywa: rozkład logarytmiczno-normalny z suwaków.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import { logNormalDist, normalDist } from '../../stats/dist';
import { K_MAX, K_SLIDER, MED, MED_SLIDER, SIGMA, SIG_SLIDER, STREAM_MACHINE, THRESH, THR_SLIDER, countAbove, dataStats, drawLogMult, eShown, onGrid, sessions } from './model';
import { BOX_SB, STEP_CAM, Z_AXIS_Y, chartActors, frame, onAxis, pct1, sessionChart } from './scene';

export interface SandboxState {
  med: number;
  sig: number;
  k: number;
  thr: number;
  log: boolean;
  bell: boolean;
  w: Float64Array;
}

const wCache = new Map<number, Float64Array>();
export const sbValues = (s: SandboxState): Float64Array => sessions(s.w, s.med, s.sig, s.k);
const pair = (a: number, b: number, d: number, unit = ''): string => `wzór ${fmtFixed(a, d)}${unit} · dane ${fmtFixed(b, d)}${unit}`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'mediana', label: 'Mediana (min)', kind: 'slider', default: MED, min: MED_SLIDER.min, max: MED_SLIDER.max, step: MED_SLIDER.step, format: (v) => `${fmtNum(v, 1)} min` },
    { id: 'sigma', label: 'σ (odchylenie w skali logarytmicznej)', kind: 'slider', default: SIGMA, min: SIG_SLIDER.min, max: SIG_SLIDER.max, step: SIG_SLIDER.step, format: (v) => fmtNum(v, 2) },
    { id: 'mnozniki', label: 'Liczba mnożników w maszynie', kind: 'slider', default: K_MAX, min: K_SLIDER.min, max: K_SLIDER.max, step: 1, format: (v) => fmtInt(v) },
    { id: 'prog', label: 'Próg (min)', kind: 'slider', default: THRESH, min: THR_SLIDER.min, max: THR_SLIDER.max, step: THR_SLIDER.step, format: (v) => `${fmtInt(v)} min` },
    { id: 'log', label: 'Oś pozioma: skala logarytmiczna', kind: 'toggle', default: false },
    { id: 'dzwon', label: 'Nałóż dzwon o tej samej średniej i odchyleniu', kind: 'toggle', default: false },
  ],
  intro: 'Mediana przesuwa garb, σ wydłuża ogon. Przełącz oś na skalę logarytmiczną: tam histogram to dzwon. Zmniejsz liczbę mnożników do 1 albo 2: na skali logarytmicznej kształt przestaje być dzwonem i wzór rozjeżdża się z danymi w ogonie. Nałóż dzwon o tej samej średniej i odchyleniu: kładzie część sesji poniżej zera, a ogon ponad progiem zaniża.',
  init(env) {
    let w = wCache.get(env.seed);
    if (!w) wCache.set(env.seed, (w = drawLogMult(env, STREAM_MACHINE)));
    if (wCache.size > 8) wCache.clear();
    const p = env.params;
    return {
      med: onGrid(p.mediana, MED_SLIDER, MED),
      sig: onGrid(p.sigma, SIG_SLIDER, SIGMA),
      k: Math.round(onGrid(p.mnozniki, K_SLIDER, K_MAX)),
      thr: onGrid(p.prog, THR_SLIDER, THRESH),
      log: p.log === true,
      bell: p.dzwon === true,
      w,
    };
  },
  view(s) {
    const d = logNormalDist(Math.log(s.med), s.sig);
    const ch = sessionChart({
      id: 'sb-',
      box: BOX_SB,
      v: sbValues(s),
      med: s.med,
      sig: s.sig,
      log: s.log,
      bell: s.bell ? { mean: d.mean, sd: d.sd } : null,
      tail: s.thr,
      markers: onAxis(s.log, [
        { key: 'mediana', value: s.med, text: 'mediana', row: 0, tag: 'mediana' },
        { key: 'srednia', value: d.mean, text: 'średnia', row: 1, tag: 'srednia' },
        { key: 'prog', value: s.thr, text: `próg ${fmtInt(s.thr)} min`, row: 2, tag: 'ogon' },
      ]),
      zY: Z_AXIS_Y,
    });
    const c = chartActors(ch);
    const legend = `krzywa: logarytmiczno-normalny z suwaków${s.bell ? ' · przerywana: dzwon' : ''} · pomarańczowe: ponad progiem`;
    return frame(STEP_CAM, c.actors, c.labels, `${fmtInt(s.k)} ${s.k === 1 ? 'mnożnik' : s.k < 5 ? 'mnożniki' : 'mnożników'}: mediana ${fmtNum(s.med, 1)} min, σ = ${fmtNum(s.sig, 2)}`, legend, s.log ? 'Skala logarytmiczna: koszyki równej szerokości w krotnościach; pod osią wynik z.' : 'Histogram w minutach; słupek „> 90” zbiera dłuższe sesje.');
  },
  readouts(s): Readout[] {
    const d = logNormalDist(Math.log(s.med), s.sig);
    const v = sbValues(s);
    const st = dataStats(v);
    const over = countAbove(v, s.thr) / v.length;
    const bellOver = normalDist(d.mean, d.sd).sf(s.thr);
    const ratio = Math.round((100 * st.mean) / st.median) / 100;
    return [
      { label: 'mediana (min)', text: pair(s.med, st.median, 1), tag: 'mediana' },
      { label: 'średnia (min)', text: pair(d.mean, st.mean, 1), tag: 'srednia', strong: true },
      { label: 'odchylenie (min)', text: pair(d.sd, st.sd, 1) },
      { label: 'p95 (min)', text: pair(d.quantile(0.95), st.p95, 1) },
      { label: 'p99 (min)', text: pair(d.quantile(0.99), st.p99, 1) },
      { label: `ponad ${fmtInt(s.thr)} min`, text: `wzór ${pct1(d.sf(s.thr))} · dzwon ${pct1(bellOver)} · dane ${pct1(over)}`, tag: 'ogon', strong: true },
      { label: 'średnia / mediana', text: `dane ${fmtFixed(ratio, 2)} · e^(σ² / 2) = ${fmtFixed(eShown((s.sig * s.sig) / 2), 3)}`, value: ratio },
      { label: 'średnia geometryczna z danych (min)', text: fmtFixed(st.geo, 1), value: Math.round(10 * st.geo) / 10 },
    ];
  },
};
