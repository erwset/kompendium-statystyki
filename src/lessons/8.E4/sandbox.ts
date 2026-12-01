/**
 * Lekcja 8.E4 — piaskownica: sesje z mieszanki sprzętu (przesunięcie słabego sprzętu) z mnożnikiem log-normalnym;
 * wykres kwantyl–kwantyl, W i p Shapiro–Wilka, D i p Lillieforsa (wzór przybliżony), szary „zwykły KS z dopasowaniem”, skośność;
 * akcja „1 000 prób”: odsetek odrzuceń trzech testów normalności i fałszywych alarmów testu t dla średniej.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, ParamDef, Readout, SceneSpec } from '../../engine/types';
import { ksOneSample, lillieforsTest } from '../../stats/htest';
import {
  BASE_MS, STREAM_SANDBOX, STREAM_TRIALS, drawMix, mixMean, normalCurve, setStats, sortedOf, trialOf, type MixSettings, type SetStats,
} from './model';
import { fmtPSci, qqActors } from './scene';

export const TRIALS = 1000;
const CHUNK = 50;
export const N_CHOICES = [10, 25, 50, 100, 200, 500, 1000, 2000, 5000];
export const DEFAULTS = { n: 25, logSd: 0.1, weak: 0.2, shift: 4 };

export interface Counts {
  done: number;
  sw: number;
  lill: number;
  ksFit: number;
  t: number;
}

export interface DemoState {
  s: MixSettings;
  xs: number[];
  stats: SetStats;
  lillD: number;
  lillP: number;
  ksP: number;
  trials: Counts | null;
}

export const PARAMS: ParamDef[] = [
  { id: 'n', label: 'liczba sesji', kind: 'slider', default: DEFAULTS.n, values: N_CHOICES, format: (v) => fmtInt(v) },
  {
    id: 'logSd', label: 'skośność: odchylenie logarytmów', kind: 'slider', default: DEFAULTS.logSd, min: 0, max: 0.5, step: 0.05, format: (v) => fmtFixed(v, 2),
    help: 'Odchylenie logarytmów czasów: 0 to brak mnożnikowego szumu, 0,1 jak zestaw B, większe wartości dają coraz dłuższy prawy ogon.',
  },
  { id: 'weak', label: 'odsetek sesji słabego sprzętu', kind: 'slider', default: DEFAULTS.weak, min: 0, max: 0.4, step: 0.05, format: (v) => fmtPct(v) },
  { id: 'shift', label: 'przesunięcie słabego sprzętu', kind: 'slider', default: DEFAULTS.shift, min: 0, max: 6, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms` },
];

export const settingsOf = (env: Env): MixSettings => ({ n: Number(env.params.n), logSd: Number(env.params.logSd), weakShare: Number(env.params.weak), shift: Number(env.params.shift) });

/** Odczyty zestawu do tabeli odczytów (wspólne dla piaskownicy). */
export function makeState(xs: number[], s: MixSettings): DemoState {
  const stats = setStats(xs);
  const sorted = sortedOf(xs);
  const lil = lillieforsTest(sorted);
  const m = stats.mean;
  const sdv = stats.sd;
  const ksP = sdv > 0 ? ksOneSample(sorted, (x) => normalCurve(x, m, sdv)).pValue : NaN;
  return { s, xs, stats, lillD: lil.statistic, lillP: lil.pValue, ksP, trials: null };
}

const FRAME = SCENE_AREA.piaskownica;
const VIEW_W = 22;
const CAM = flatCamera(VIEW_W, (VIEW_W * FRAME.H) / FRAME.W);
const RECT = { x0: -7.7, x1: 9.8, y0: -7.8, y1: 8.4 };

export function qqView(xs: readonly number[]): SceneSpec {
  const sorted = sortedOf(xs);
  const lo = Math.floor(sorted[0]) - 1;
  const hi = Math.ceil(sorted[sorted.length - 1]) + 1;
  return {
    camera: CAM,
    actors: qqActors({ id: 'qq', sorted, rect: RECT, zDom: sorted.length >= 1000 ? [-4, 4] : [-3, 3], yDom: [lo, hi], titleX: 'miejsce w idealnym dzwonie', titleY: 'czas klatki (ms)' }),
    caption: 'Wykres kwantyl–kwantyl: punkty na prostej to dane jak z dzwonu; wygięcie w górę z prawej to prawy ogon.',
  };
}

const num = (v: number, digits: number): string => (Number.isFinite(v) ? fmtFixed(v, digits) : '—');
const pText = (p: number): string => (Number.isFinite(p) ? fmtPSci(p) : '—');

export function readoutsOf(s: DemoState): Readout[] {
  const { stats } = s;
  const out: Readout[] = [
    { label: 'W (Shapiro–Wilk)', text: num(stats.W, 3), value: stats.W },
    { label: 'kwadrat korelacji wykresu', text: num(stats.r2, 3), value: stats.r2 },
    { label: 'wartość p (Shapiro–Wilk)', text: pText(stats.p), value: stats.p, strong: true },
    { label: 'D (Lilliefors)', text: num(s.lillD, 3), value: s.lillD },
    { label: 'wartość p (Lilliefors, wzór przybliżony)', text: pText(s.lillP), value: s.lillP, strong: true },
    { label: 'zwykły KS z dopasowaniem: p (za łagodne)', text: pText(s.ksP), value: s.ksP },
    { label: 'skośność', text: num(stats.skew, 2), value: stats.skew },
  ];
  if (s.trials) {
    const t = Math.max(1, s.trials.done);
    const rate = (k: number): string => fmtPct(k / t, 1);
    out.push(
      { label: `odrzucenia Shapiro–Wilka w ${fmtInt(s.trials.done)} próbach`, text: rate(s.trials.sw), value: s.trials.sw / t, strong: true },
      { label: 'odrzucenia Lillieforsa', text: rate(s.trials.lill), value: s.trials.lill / t, strong: true },
      { label: 'odrzucenia zwykłego KS z dopasowaniem', text: rate(s.trials.ksFit), value: s.trials.ksFit / t },
      { label: 'fałszywe alarmy testu t dla średniej', text: rate(s.trials.t), value: s.trials.t / t, strong: true },
    );
  }
  return out;
}

export const sandbox: Demo<DemoState> = {
  intro: `Piaskownica losuje sesje: czas klatki to ${fmtFixed(BASE_MS, 1)} ms (słaby sprzęt: o przesunięcie więcej) razy losowy mnożnik, więc liczby różnią się od kroków. Ustawienia startowe (${fmtInt(DEFAULTS.n)} sesji, ${fmtPct(DEFAULTS.weak)} słabego sprzętu, przesunięcie ${fmtFixed(DEFAULTS.shift, 1)} ms) przypominają zestaw A. Nowe losowanie: pole „Ziarno” pod sceną. Przycisk „${fmtInt(TRIALS)} prób” liczy, jak często odrzucają Shapiro–Wilk, Lilliefors i zwykły KS z dopasowaną krzywą oraz jak często test t dla średniej daje fałszywy alarm (prawdziwą średnią zna piaskownica). Odsetek słabego sprzętu 0 i skośność ${fmtFixed(DEFAULTS.logSd, 2)} dają zestaw B; potem podnoś liczbę sesji.`,
  params: PARAMS,
  init: (env) => {
    const s = settingsOf(env);
    return makeState(drawMix(env.rng(STREAM_SANDBOX), s), s);
  },
  view: (s) => qqView(s.xs),
  readouts: readoutsOf,
  actions: [
    {
      id: 'proby',
      label: `${fmtInt(TRIALS)} prób`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_TRIALS);
        const mu = mixMean(st.s);
        let c: Counts = { done: 0, sw: 0, lill: 0, ksFit: 0, t: 0 };
        for (let i = 0; i < TRIALS; i++) {
          const r = trialOf(drawMix(rng, st.s), mu);
          c = { done: c.done + 1, sw: c.sw + (r.sw ? 1 : 0), lill: c.lill + (r.lill ? 1 : 0), ksFit: c.ksFit + (r.ksFit ? 1 : 0), t: c.t + (r.t ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < TRIALS) yield { ...st, trials: c };
        }
        return { ...st, trials: c };
      },
      progress: (st) => (st.trials ? st.trials.done / TRIALS : 0),
    },
  ],
};
