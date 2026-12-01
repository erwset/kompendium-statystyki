/**
 * Lekcja 3.11 — piaskownica: tempo (0,2…10 / min) i liczba interakcji k (1…20) albo — po przełączniku „gamma” —
 * kształt (0,5…20) i skala (0,05…5 min); próg czasu (0…15 min); liczba graczy (100…5 000, skala logarytmiczna);
 * przełączniki „pokaż wykładniczy o tej samej średniej” i „tempo różne u graczy” (pułapka 2); ziarno.
 * Dane: jedna pula liczb (strumień STREAM_MAIN, gracz po graczu) — domyślne ustawienia dają te same czasy co kroki.
 * Tryb Erlanga: osie czasu 10 graczy u góry + histogram. Tryb gamma: histogram na całą wysokość, dane z odwrócenia
 * dystrybuanty gamma (jedna liczba z puli na gracza).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { poissonCdf, exponentialDist } from '../../stats/dist';
import {
  K0,
  K_SLIDER,
  N,
  N_MAX,
  NB,
  POOL,
  RATE0,
  ROWS,
  SB,
  SHAPE_SLIDER,
  STREAM_MAIN,
  WINDOW,
  binCounts,
  completion,
  countAbove,
  drawUniforms,
  erlangOf,
  eventTimes,
  fitFromMoments,
  gammaFrom,
  gammaOf,
  mixStats,
  niceSpan,
  round,
  spanErlang,
  spanGamma,
  summary,
} from './model';
import { BIG_LAYOUT, STEP_LAYOUT, graczy, histTop, minText, p4, rateText, sceneOf, term, type Curve, type HistLook, type Look } from './scene';

export interface SandboxState {
  gamma: boolean;
  rate: number;
  k: number;
  shape: number;
  scale: number;
  thr: number;
  n: number;
  showExp: boolean;
  mix: boolean;
  u: Float64Array;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Czasy graczy tego stanu (min). */
export function sbTimes(s: SandboxState): Float64Array {
  return s.gamma ? gammaFrom(s.u, s.shape, s.scale, POOL).subarray(0, s.n) : completion(s.u, s.n, s.k, s.rate, s.mix);
}
const modelOf = (s: SandboxState) => (s.gamma ? gammaOf(s.shape, s.scale) : erlangOf(s.k, s.rate));
const meanOfModel = (s: SandboxState): number => (s.gamma ? s.shape * s.scale : s.k / s.rate);

export function sbSpan(s: SandboxState): number {
  if (s.gamma) return spanGamma(s.shape, s.scale);
  if (!s.mix) return spanErlang(s.k, s.rate);
  const m = mixStats(s.k, s.rate);
  return niceSpan(m.mean + 4 * m.sd);
}

function view(s: SandboxState): SceneSpec {
  const span = sbSpan(s);
  const bw = span / NB;
  const xs = sbTimes(s);
  const counts = binCounts(xs, bw, NB);
  const dist = modelOf(s);
  const mean = meanOfModel(s);
  const curves: Curve[] = [{ key: 'model', n: s.n, pdf: (x) => dist.pdf(x), color: 'ink' }];
  if (s.showExp) {
    const e = exponentialDist(1 / mean);
    curves.push({ key: 'wykladniczy', n: s.n, pdf: (x) => e.pdf(x), color: 'muted', dashed: true });
  }
  const beyond = countAbove(xs, span);
  const hist: HistLook = {
    span,
    counts,
    curves,
    orangeFrom: s.thr > 0 && s.thr < span ? Math.ceil(s.thr / bw - 1e-9) : null,
    vline: s.thr > 0 && s.thr < span ? { x: s.thr, text: `${fmtNum(s.thr, 2)} min` } : null,
    markers: [{ key: 'srednia', value: mean, text: `średnia ${minText(mean)}`, row: 0 }],
    top: histTop(counts, span, curves),
    xTitle: 'czas ukończenia (min)',
    yTitle: 'liczba graczy',
  };
  const name = s.gamma ? `gamma: kształt ${fmtFixed(s.shape, 1)}, skala ${fmtFixed(s.scale, 2)} min` : `Erlang: k = ${fmtInt(s.k)}, tempo ${rateText(s.rate)} / min${s.mix ? ', tempo różne' : ''}`;
  const o: Look = {
    title: `${graczy(s.n)}: ${s.gamma ? 'rozkład gamma' : 'czas zadania'}`,
    legend: `${name} · linia: model${s.showExp ? ' · przerywana: wykładniczy' : ''}`,
    counter: beyond > 0 ? `dłuższych niż oś: ${fmtInt(beyond)}` : undefined,
    caption: s.thr > 0 && s.thr >= span ? `Próg ${fmtNum(s.thr, 2)} min leży poza wykresem (oś do ${fmtNum(span, 1)} min).` : 'Słupki: dane. Linia: rozkład ze wzoru. Pomarańczowe słupki i kreska: powyżej progu.',
    timeline: s.gamma
      ? null
      : { rows: Array.from({ length: ROWS }, (_, i) => eventTimes(s.u, i, s.rate, span, s.mix)), k: s.k, span, until: span, win: s.thr > 0 ? s.thr : null, winOn: 1 },
    hist,
  };
  return sceneOf(o, s.gamma ? BIG_LAYOUT : STEP_LAYOUT);
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'gamma', label: 'Rozkład gamma (kształt i skala zamiast k i tempa)', kind: 'toggle', default: false },
    { id: 'tempo', label: 'Tempo (interakcji na minutę)', kind: 'slider', default: RATE0, min: SB.rate.min, max: SB.rate.max, step: SB.rate.step, format: (v) => rateText(v) },
    { id: 'k', label: 'Liczba interakcji do celu (k)', kind: 'slider', default: K0, min: K_SLIDER.min, max: K_SLIDER.max, step: K_SLIDER.step, format: (v) => fmtInt(v) },
    { id: 'ksztalt', label: 'Kształt (tryb gamma)', kind: 'slider', default: K0, min: SHAPE_SLIDER.min, max: SHAPE_SLIDER.max, step: SHAPE_SLIDER.step, format: (v) => fmtFixed(v, 1) },
    { id: 'skala', label: 'Skala (tryb gamma, min)', kind: 'slider', default: 1 / RATE0, min: SB.scale.min, max: SB.scale.max, step: SB.scale.step, format: (v) => fmtFixed(v, 2) },
    { id: 'prog', label: 'Próg czasu (min)', kind: 'slider', default: WINDOW, min: SB.thr.min, max: SB.thr.max, step: SB.thr.step, format: (v) => fmtFixed(v, 2) },
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: N, min: SB.n.min, max: SB.n.max, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'wykladniczy', label: 'Pokaż wykładniczy o tej samej średniej', kind: 'toggle', default: false },
    { id: 'mieszane', label: 'Tempo różne u graczy (tylko Erlang)', kind: 'toggle', default: false },
  ],
  intro: `Zmieniaj tempo i k, próg czasu i liczbę graczy. Przy domyślnych ustawieniach szansa przekroczenia ${fmtInt(WINDOW)} min ze wzoru Erlanga i z lustra Poissona to ta sama liczba, a dane leżą blisko. Włącz „Tempo różne u graczy”: średnia z danych odejdzie od wzoru, a kształt odczytany z danych spadnie do ok. 2. Przełącznik „gamma” daje niecałkowity kształt (bez osi czasu graczy).`,
  init(env) {
    return {
      gamma: env.params.gamma === true,
      rate: round(clamp(num(env.params.tempo, RATE0), SB.rate.min, SB.rate.max), 1),
      k: Math.round(clamp(num(env.params.k, K0), K_SLIDER.min, K_SLIDER.max)),
      shape: round(clamp(num(env.params.ksztalt, K0), SHAPE_SLIDER.min, SHAPE_SLIDER.max), 1),
      scale: round(clamp(num(env.params.skala, 1 / RATE0), SB.scale.min, SB.scale.max), 2),
      thr: round(clamp(num(env.params.prog, WINDOW), SB.thr.min, SB.thr.max), 2),
      n: Math.round(clamp(num(env.params.n, N), SB.n.min, SB.n.max)),
      showExp: env.params.wykladniczy === true,
      mix: env.params.mieszane === true,
      u: drawUniforms(env, N_MAX * POOL, STREAM_MAIN),
    };
  },
  view,
  readouts(s): Readout[] {
    const xs = sbTimes(s);
    const d = summary(xs);
    const dist = modelOf(s);
    const fit = fitFromMoments(d.mean, d.sd);
    const integerShape = s.gamma ? Number.isInteger(s.shape) : true;
    const kk = s.gamma ? s.shape : s.k;
    const lam = s.gamma ? s.thr / s.scale : s.rate * s.thr;
    const mirror = integerShape ? p4(poissonCdf(kk - 1, lam)) : 'tylko dla całkowitego kształtu';
    const sf = dist.sf(s.thr);
    const over = countAbove(xs, s.thr);
    const name = s.gamma ? 'gamma' : 'Erlanga';
    const min = (x: number): string => minText(x);
    return [
      { label: 'średnia — wzór', text: min(dist.mean), value: round(dist.mean, 2), tag: 'srednia' },
      { label: 'średnia — dane', text: min(d.mean), value: round(d.mean, 2), tag: 'dane' },
      { label: 'mediana — wzór', text: min(dist.quantile(0.5)), value: round(dist.quantile(0.5), 2) },
      { label: 'mediana — dane', text: min(d.median), value: round(d.median, 2) },
      { label: 'odchylenie — wzór', text: min(dist.sd), value: round(dist.sd, 2) },
      { label: 'odchylenie — dane', text: min(d.sd), value: round(d.sd, 2) },
      { label: `szansa dłużej niż ${fmtFixed(s.thr, 2)} min — wzór ${name}`, text: p4(sf), value: round(sf, 4), tag: 'ogon', strong: true },
      { label: `szansa dłużej niż ${fmtFixed(s.thr, 2)} min — lustro Poissona`, text: mirror, tag: 'ogon', strong: true },
      { label: `szansa dłużej niż ${fmtFixed(s.thr, 2)} min — dane (${fmtInt(over)} z ${fmtInt(xs.length)})`, text: p4(over / xs.length), value: round(over / xs.length, 4), tag: 'dane', strong: true },
      { label: 'kształt odczytany z danych = (średnia / odchylenie)²', text: Number.isFinite(fit.shape) ? fmtFixed(fit.shape, 2) : '—', value: Number.isFinite(fit.shape) ? round(fit.shape, 2) : undefined, strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    if (s.gamma) {
      const root = round(Math.sqrt(s.shape), 3);
      const mean = round(s.shape * s.scale, 2);
      return [
        { result: term('średnia (min)', mean, fmtFixed(mean, 2), 'srednia'), expr: [term('kształt', s.shape, fmtFixed(s.shape, 1)), '×', term('skala (min)', s.scale, fmtFixed(s.scale, 2))] },
        { result: term('odchylenie (min)', round(root * s.scale, 2), fmtFixed(root * s.scale, 2)), expr: [term('pierwiastek z kształtu', root, fmtFixed(root, 3)), '×', term('skala (min)', s.scale, fmtFixed(s.scale, 2))] },
      ];
    }
    const root = round(Math.sqrt(s.k), 3);
    const mean = round(s.k / s.rate, 2);
    const lam = round(s.rate * s.thr, 2);
    return [
      { result: term('średni czas zadania (min)', mean, fmtFixed(mean, 2), 'srednia'), expr: [term('liczba interakcji do celu (k)', s.k, fmtInt(s.k)), '/', term('tempo (interakcji na minutę)', s.rate, rateText(s.rate))] },
      { result: term('odchylenie (min)', round(root / s.rate, 2), fmtFixed(root / s.rate, 2)), expr: [term('pierwiastek z k', root, fmtFixed(root, 3)), '/', term('tempo (interakcji na minutę)', s.rate, rateText(s.rate))] },
      { result: term('średnia liczba interakcji w oknie', lam, fmtFixed(lam, 2), 'ogon'), expr: [term('tempo (interakcji na minutę)', s.rate, rateText(s.rate)), '×', term('próg (min)', s.thr, fmtFixed(s.thr, 2))], note: `Okno = próg. Lustro: szansa, że ${fmtInt(s.k)}. interakcja przyjdzie po progu, to szansa Poissona ze średnią z tego wzoru dla ${s.k > 1 ? `0 do ${fmtInt(s.k - 1)}` : '0'} interakcji.` },
    ];
  },
};
