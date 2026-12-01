/**
 * Lekcja 3.5 — piaskownica: tempo (0,1…30 / min), okno (1…60 min), liczba okien (100…10 000), próg alarmu k,
 * przełączniki „błędy w paczkach” (rozmiar 1…10) i „rytm dobowy”, ziarno.
 * Te same liczby z generatora przy każdym ustawieniu (strumień STREAM_SB), więc suwaki zmieniają wynik płynnie.
 * Obrys to zawsze Poisson ze średnią tempo × okno — przy paczkach albo rytmie widać, jak dane od niego odjeżdżają.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { DAY, K_ALARM, RATE0, RATE_SLIDER, SB_BATCH, SB_K, SB_WINDOWS, STREAM_SB, WINDOW_SLIDER, atLeast, binsFor, countAtLeast, dataStats, drawUniforms, round, windowCounts } from './model';
import { type Box, STEP_LAYOUT, histActors, histTop, okien, p4, rateText, term, winText } from './scene';

export interface SandboxState {
  rate: number;
  w: number;
  n: number;
  k: number;
  batch: number;
  rhythm: boolean;
  u: Float64Array;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const BOX: Box = { x0: -8.6, x1: 10.4, y0: -7.9, h: 14.3 };
const MAX_N = SB_WINDOWS[SB_WINDOWS.length - 1];

export const sbValues = (s: SandboxState): Int32Array => windowCounts(s.u, s.n, s.rate, s.w, { batch: s.batch, rhythm: s.rhythm });
const perDay = (s: SandboxState): number => DAY / s.w;

function view(s: SandboxState): SceneSpec {
  const v = sbValues(s);
  const m = s.rate * s.w;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < v.length; i++) {
    lo = Math.min(lo, v[i]);
    hi = Math.max(hi, v[i]);
  }
  const bins = binsFor(m, lo, Math.max(hi, s.k));
  const poisson = { n: s.n, mean: m };
  const h = histActors(BOX, {
    bins,
    values: v,
    shown: s.n,
    top: histTop(v, bins, s.n, [poisson]),
    poisson,
    orangeFrom: s.k,
    markers: [{ key: 'srednia', value: m, text: `średnia ${fmtNum(m, 2)}`, row: 0 }],
    bars: true,
    xTitle: `liczba błędów w oknie ${winText(s.w)}`,
    yTitle: 'liczba okien',
  });
  const extra = [s.batch > 1 ? `paczki po ${fmtInt(s.batch)}` : '', s.rhythm ? 'rytm dobowy' : ''].filter(Boolean).join(', ');
  const L = STEP_LAYOUT;
  const labels: LabelItem[] = [
    ...h.labels,
    { key: 'tytul', pos: [L.left, L.titleY, 0], text: `${okien(s.n)} po ${winText(s.w)}, tempo ${rateText(s.rate)} / min${extra ? ` (${extra})` : ''}`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'legenda', pos: [L.left, L.legendY, 0], text: `słupki: dane; obrys: Poisson ze średnią tempo × okno; pomarańczowe: co najmniej ${fmtInt(s.k)}`, style: 'muted', anchor: 'left' },
  ];
  return { camera: L.cam, actors: [...h.actors, { kind: 'labels', id: 'podpisy', items: labels }], caption: 'Słupki: okna z tej symulacji. Obrys: Poisson. Pomarańczowe: okna, w których zadzwoniłby alarm.' };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'tempo', label: 'Tempo (błędów na minutę)', kind: 'slider', default: RATE0, min: RATE_SLIDER.min, max: RATE_SLIDER.max, step: RATE_SLIDER.step, format: (v) => rateText(v) },
    { id: 'okno', label: 'Długość okna (minuty)', kind: 'slider', default: 1, min: WINDOW_SLIDER.min, max: WINDOW_SLIDER.max, step: 1, format: (v) => winText(v) },
    { id: 'okna', label: 'Liczba okien', kind: 'slider', default: 2000, values: SB_WINDOWS, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'prog', label: 'Próg alarmu k (co najmniej)', kind: 'slider', default: K_ALARM, min: SB_K.min, max: SB_K.max, step: 1, format: (v) => fmtInt(v) },
    { id: 'paczki', label: 'Błędy w paczkach', kind: 'toggle', default: false },
    { id: 'rozmiar', label: 'Rozmiar paczki', kind: 'slider', default: 5, min: SB_BATCH.min, max: SB_BATCH.max, step: 1, format: (v) => fmtInt(v) },
    { id: 'rytm', label: 'Rytm dobowy', kind: 'toggle', default: false },
  ],
  intro: `Maszyna z kroków: błędy padają na oś czasu, liczymy je w oknach. Sprawdź trzy rzeczy: jak przy tempie ${rateText(RATE0)} zmienia się liczba alarmów na dobę, gdy przesuwasz próg; co dzieje się ze wskaźnikiem rozproszenia, gdy włączysz paczki albo rytm dobowy; przy jakiej średniej kształt staje się prawie symetryczny.`,
  init(env) {
    const rate = round(Math.min(RATE_SLIDER.max, Math.max(RATE_SLIDER.min, num(env.params.tempo, RATE0))), 1);
    const w = Math.round(Math.min(WINDOW_SLIDER.max, Math.max(WINDOW_SLIDER.min, num(env.params.okno, 1))));
    const nRaw = Math.round(num(env.params.okna, 2000));
    const n = Math.min(MAX_N, Math.max(SB_WINDOWS[0], nRaw));
    const k = Math.round(Math.min(SB_K.max, Math.max(SB_K.min, num(env.params.prog, K_ALARM))));
    const batch = env.params.paczki === true ? Math.round(Math.min(SB_BATCH.max, Math.max(SB_BATCH.min, num(env.params.rozmiar, 5)))) : 1;
    return { rate, w, n, k, batch, rhythm: env.params.rytm === true, u: drawUniforms(env, MAX_N, STREAM_SB) };
  },
  view,
  readouts(s): Readout[] {
    const v = sbValues(s);
    const st = dataStats(v);
    const c = countAtLeast(v, s.k);
    const pf = atLeast(s.k, s.rate * s.w);
    return [
      { label: 'średnia z danych', text: fmtFixed(st.mean, 2), value: round(st.mean, 2), tag: 'srednia' },
      { label: 'wariancja z danych', text: fmtFixed(st.variance, 2), value: round(st.variance, 2) },
      { label: 'wskaźnik rozproszenia (wariancja / średnia)', text: fmtFixed(st.index, 2), value: round(st.index, 2), strong: true },
      { label: `szansa co najmniej ${fmtInt(s.k)} — ze wzoru Poissona`, text: p4(pf), value: round(pf, 4), tag: 'wzor' },
      { label: `szansa co najmniej ${fmtInt(s.k)} — z danych`, text: p4(c / s.n), value: round(c / s.n, 4), tag: 'ogon' },
      { label: 'alarmów na dobę — ze wzoru Poissona', text: fmtFixed(pf * perDay(s), 1), value: round(pf * perDay(s), 1), tag: 'wzor', strong: true },
      { label: 'alarmów na dobę — z danych', text: fmtFixed((c / s.n) * perDay(s), 1), value: round((c / s.n) * perDay(s), 1), tag: 'ogon', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const m = s.rate * s.w;
    const pf = round(atLeast(s.k, m), 4);
    const wins = round(perDay(s), 2);
    const out: LiveFormula[] = [
      { result: term('średnia liczba błędów w oknie', m, fmtNum(m, 2), 'srednia'), expr: [term('tempo', s.rate, rateText(s.rate)), '×', term('okno (minuty)', s.w, fmtInt(s.w))] },
      {
        result: term('alarmów na dobę ze wzoru Poissona', wins * pf, fmtFixed(wins * pf, 1), 'wzor'),
        expr: [term('okien na dobę', wins, fmtNum(wins, 2)), '×', term(`szansa co najmniej ${fmtInt(s.k)}`, pf, p4(pf), 'wzor')],
        note: 'Wzór zakłada błędy pojedyncze i stałe tempo. Porównaj z odczytem z danych.',
      },
    ];
    const st = dataStats(sbValues(s));
    const mean = round(st.mean, 3);
    const variance = round(st.variance, 3);
    if (mean > 0) out.push({ result: term('wskaźnik rozproszenia', variance / mean, fmtFixed(variance / mean, 2)), expr: [term('wariancja z danych', variance, fmtFixed(variance, 3)), '/', term('średnia z danych', mean, fmtFixed(mean, 3), 'srednia')] });
    return out;
  },
};
