/**
 * Lekcja 8.E3 — piaskownica: ładowania losowane ze specyfikacji (z „doczytem” i przesunięciem mediany), odczyty KS i AD,
 * rozbicie A² na dolne 10% / środek / górne 10% oraz akcja „1 000 prób” (odsetek alarmów KS i AD: moc albo fałszywe alarmy).
 * Fabryka `makeDemo` służy też pokazowi pułapki 1 (traps.ts).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Band } from '../../engine/testCard';
import type { Demo, Env, ParamDef, Readout, SceneSpec } from '../../engine/types';
import {
  AD_LIMIT, ALPHA, DOCZYT_MULT, DOCZYT_SHARE, FIT_LABELS, FIT_MODES, MEDIAN_SPEC, N, SIGMA, STREAM_SANDBOX, STREAM_TRIALS, a2OfLevels, adPieces, adSf, dOfLevels,
  drawLogs, fitCurve, ksCritical, ksP, levelsOfLogs, trialAlarms, type Curve, type FitMode, type World,
} from './model';
import { ZONE_HIGH, ZONE_LOW, camFor, stairsActors, weightActors } from './scene';

export const TRIALS = 1000;
const CHUNK = 50;
const N_VALUES = [10, 20, 40, 80, 200, 500, 1000, 2000];

export interface DemoState {
  w: World;
  mode: FitMode;
  xs: number[];
  curve: Curve;
  a2: number;
  d: number;
  pAd: number;
  pKs: number;
  pieces: number[];
  trials: { done: number; ks: number; ad: number } | null;
}

export const shiftText = (v: number): string => (v > 0 ? `+${fmtPct(v)}` : fmtPct(v));
const worldOf = (env: Env, fixed: boolean): World => {
  const p = env.params;
  return fixed
    ? { n: N, share: Number(p.share), mult: DOCZYT_MULT, shift: Number(p.shift) }
    : { n: Number(p.n), share: Number(p.share), mult: Number(p.mult), shift: Number(p.shift) };
};
const modeOf = (env: Env, fixed: boolean): FitMode => (fixed ? 'none' : (FIT_MODES.find((m) => m === env.params.fit) ?? 'none'));

export const SHARE_PARAM: ParamDef = { id: 'share', label: 'odsetek „doczytów”', kind: 'slider', default: DOCZYT_SHARE, min: 0, max: 0.3, step: 0.01, format: (v) => fmtPct(v) };
export const SHIFT_PARAM: ParamDef = { id: 'shift', label: 'przesunięcie mediany', kind: 'slider', default: 0, min: -0.3, max: 0.3, step: 0.05, format: shiftText };

export interface DemoConfig {
  fixed: boolean;
  params: ParamDef[];
  intro: string;
  area: { W: number; H: number };
  viewWidth: number;
  stairs: Band;
  weights: Band;
  caption: string;
  stream: number;
  trialStream: number;
}

/** Piaskownica albo pokaz pułapki: te same odczyty i ta sama akcja prób, inna liczba suwaków. */
export function makeDemo(cfg: DemoConfig): Demo<DemoState> {
  const cam = camFor(cfg.area.W, cfg.area.H, cfg.viewWidth);
  return {
    intro: cfg.intro,
    params: cfg.params,
    init: (env) => {
      const w = worldOf(env, cfg.fixed);
      const mode = modeOf(env, cfg.fixed);
      const logs = drawLogs(w, env.rng(cfg.stream));
      const curve = fitCurve(logs, mode);
      const u = levelsOfLogs(logs, curve);
      const a2 = a2OfLevels(u);
      const d = dOfLevels(u);
      return { w, mode, xs: Array.from(logs, Math.exp), curve, a2, d, pAd: adSf(a2), pKs: ksP(w.n, d), pieces: adPieces(u), trials: null };
    },
    view: (s): SceneSpec => ({
      camera: cam,
      actors: [
        ...stairsActors({ xs: s.xs, curve: s.curve }, { band: cfg.stairs, ks: true, tail: true }),
        ...weightActors({ xs: s.xs, curve: s.curve }, { band: cfg.weights, weight: 0, area: 1, zones: true, hot: true, stagger: true }),
      ],
      caption: cfg.caption,
    }),
    readouts: (s) => {
      const crit = ksCritical(s.w.n);
      const out: Readout[] = [
        { label: 'D (KS)', text: fmtFixed(s.d, 3), value: s.d },
        { label: 'wartość p (KS)', text: fmtP(s.pKs), value: s.pKs, strong: true },
        { label: 'A² (AD)', text: fmtFixed(s.a2, 2), value: s.a2 },
        { label: 'wartość p (AD)', text: fmtP(s.pAd), value: s.pAd, strong: true },
        { label: `A²: ${ZONE_LOW} osi dystrybuanty`, text: fmtFixed(s.pieces[0], 2), value: s.pieces[0] },
        { label: 'A²: środek', text: fmtFixed(s.pieces[1], 2), value: s.pieces[1] },
        { label: `A²: ${ZONE_HIGH}`, text: fmtFixed(s.pieces[2], 2), value: s.pieces[2] },
        { label: `granice ${fmtPct(ALPHA)}`, text: `D = ${fmtFixed(crit, 3)}, A² = ${fmtFixed(AD_LIMIT, 2)}` },
      ];
      if (s.mode !== 'none') out.push({ label: 'uwaga', text: `krzywa dopasowana (${FIT_LABELS[s.mode]}); p liczone jak dla rozkładu ustalonego z góry, więc za łagodne` });
      if (s.trials) {
        const t = Math.max(1, s.trials.done);
        out.push({ label: `alarmy KS w ${fmtInt(s.trials.done)} próbach`, text: fmtPct(s.trials.ks / t, 1), value: s.trials.ks / t, strong: true });
        out.push({ label: `alarmy AD w ${fmtInt(s.trials.done)} próbach`, text: fmtPct(s.trials.ad / t, 1), value: s.trials.ad / t, strong: true });
      }
      return out;
    },
    actions: [
      {
        id: 'proby',
        label: `${fmtInt(TRIALS)} prób`,
        run: function* (s, env) {
          const rng = env.rng(cfg.trialStream);
          let t = { done: 0, ks: 0, ad: 0 };
          for (let i = 0; i < TRIALS; i++) {
            const a = trialAlarms(s.w, s.mode, rng);
            t = { done: t.done + 1, ks: t.ks + (a.ks ? 1 : 0), ad: t.ad + (a.ad ? 1 : 0) };
            if ((i + 1) % CHUNK === 0 && i + 1 < TRIALS) yield { ...s, trials: t };
          }
          return { ...s, trials: t };
        },
        progress: (s) => (s.trials ? s.trials.done / TRIALS : 0),
      },
    ],
  };
}

export const sandbox: Demo<DemoState> = makeDemo({
  fixed: false,
  params: [
    { id: 'n', label: 'liczba ładowań', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
    SHARE_PARAM,
    { id: 'mult', label: 'mnożnik doczytu', kind: 'slider', default: DOCZYT_MULT, min: 1, max: 5, step: 0.5, format: (v) => fmtFixed(v, 1) },
    SHIFT_PARAM,
    { id: 'fit', label: 'co liczymy z danych', kind: 'choice', default: 'none', options: FIT_MODES.map((m) => ({ value: m, label: FIT_LABELS[m] })) },
  ],
  intro: `Piaskownica losuje nowe ładowania ze specyfikacji (mediana ${fmtFixed(MEDIAN_SPEC, 1)} s, rozrzut logarytmów ${fmtFixed(SIGMA, 1)}), więc liczby różnią się od kroków. Nowe losowanie: pole „Ziarno” pod sceną. „Doczyt” wydłuża wybrany odsetek ładowań o mnożnik. Przy ustawieniach domyślnych (${fmtInt(N)} ładowań, ${fmtPct(DOCZYT_SHARE)} doczytu) przycisk „${fmtInt(TRIALS)} prób” pokaże, jak często alarmuje KS, a jak AD. Ustaw odsetek doczytów na 0 i przesunięcie na 0: dostaniesz fałszywe alarmy, w około ${fmtPct(ALPHA)} prób. Przełącznik „co liczymy z danych” dopasowuje krzywą do próby, a granice zostają te dla krzywej ustalonej z góry.`,
  area: SCENE_AREA.piaskownica,
  viewWidth: 23.4,
  stairs: { x0: -11, x1: 11, y0: 2.2, y1: 9.6 },
  weights: { x0: -11, x1: 11, y0: -6, y1: -0.4 },
  caption: `Schodki i krzywa; niżej pole ważonych kwadratów odstępu z podziałem A² na ${ZONE_LOW}, środek i ${ZONE_HIGH} osi dystrybuanty.`,
  stream: STREAM_SANDBOX,
  trialStream: STREAM_TRIALS,
});
