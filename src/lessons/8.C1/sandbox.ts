/**
 * Lekcja 8.C1 — piaskownica: liczba par, prawdziwa zmiana, rozrzut zmian i ich kształt; odczyty testu t dla par na żywo,
 * p z odwracania znaków obok, akcja „1 000 światów” (odsetek alarmów przy zmianie 0 i przy wybranej — moc).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { pairedTTest, signFlipTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { DIFFS, LEVEL, REG_BASE_MS, alarm, meanOf, sdOf } from './model';
import { diffStrip, topBand } from './scene';

const N_VALUES = [3, 5, 8, 12, 20, 30, 50, 100];
const PLAYER_SD = 3.05;
const OUTLIER_MS = 5;
const TAIL_SIGMA = 0.9;
const WORLDS = 1000;
const CHUNK = 50;
const FLIPS = 2000;
const STREAM_DATA = 3;
const STREAM_FLIP = 5;
const STREAM_WORLDS = 4;

type Shape = 'dzwon' | 'ogon' | 'odstajacy';

interface Settings {
  n: number;
  change: number;
  sd: number;
  shape: Shape;
}

interface SandboxState {
  s: Settings;
  before: number[];
  after: number[];
  diffs: number[];
  test: TestResult;
  flipP: number;
  worlds: { done: number; null: number; effect: number } | null;
}

const settings = (env: Env): Settings => ({ n: Number(env.params.n), change: Number(env.params.change), sd: Number(env.params.sd), shape: String(env.params.shape) as Shape });

/** Szum zmiany o średniej 0 i odchyleniu 1: dzwon albo przesunięty log-normalny (długi prawy ogon). */
function noise(z: number, shape: Shape): number {
  if (shape !== 'ogon') return z;
  const mu = Math.exp((TAIL_SIGMA * TAIL_SIGMA) / 2);
  const s = Math.sqrt((Math.exp(TAIL_SIGMA * TAIL_SIGMA) - 1) * Math.exp(TAIL_SIGMA * TAIL_SIGMA));
  return (Math.exp(TAIL_SIGMA * z) - mu) / s;
}

/** Zmiany graczy wokół 0 (bez prawdziwej zmiany); odstający gracz dostaje dodatkowe OUTLIER_MS. */
function changeNoise(s: Settings, rng: Rng): number[] {
  return Array.from({ length: s.n }, (_, i) => s.sd * noise(rng.normal(), s.shape) + (s.shape === 'odstajacy' && i === 0 ? OUTLIER_MS : 0));
}

const roundSd = Math.round(sdOf(DIFFS, 1) * 10) / 10;

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowych graczy (odchylenie graczy ok. ${fmtNum(PLAYER_SD, 0)} ms) i ich zmiany z suwaków, więc liczby różnią się od kroków. Inne losowanie: pole „Ziarno” pod sceną. Zmieniaj liczbę par, zmianę, jej rozrzut i kształt. Patrz, jak zmieniają się t, p i oba d. „${fmtInt(WORLDS)} światów” liczy odsetek alarmów, gdy zmiany nie ma, i przy wybranej zmianie (moc).`,
  params: [
    { id: 'n', label: 'liczba par', kind: 'slider', default: 12, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'change', label: 'prawdziwa zmiana (ms)', kind: 'slider', default: -0.8, min: -2, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sd', label: 'odchylenie zmian między graczami (ms)', kind: 'slider', default: roundSd, min: 0.1, max: 3, step: 0.1, format: (v) => fmtNum(v, 1) },
    {
      id: 'shape',
      label: 'kształt zmian',
      kind: 'choice',
      default: 'dzwon',
      options: [
        { value: 'dzwon', label: 'dzwon' },
        { value: 'ogon', label: 'długi ogon' },
        { value: 'odstajacy', label: 'jeden gracz odstający' },
      ],
    },
  ],
  init: (env) => {
    const s = settings(env);
    const rng = env.rng(STREAM_DATA);
    const before = Array.from({ length: s.n }, () => REG_BASE_MS + PLAYER_SD * rng.normal());
    const diffs = changeNoise(s, rng).map((x) => s.change + x);
    const after = before.map((b, i) => b + diffs[i]);
    const flip = s.n <= 12 ? signFlipTest(diffs, { exact: true }) : signFlipTest(diffs, { rng: env.rng(STREAM_FLIP), resamples: FLIPS });
    return { s, before, after, diffs, test: pairedTTest(before, after, 'two-sided', LEVEL), flipP: flip.pValue, worlds: null };
  },
  view: (st) => {
    const all = [...st.before, ...st.after];
    const domain: [number, number] = [Math.min(14, Math.floor(Math.min(...all))), Math.max(27, Math.ceil(Math.max(...all)))];
    const dDomain: [number, number] = [Math.min(-2.5, Math.floor(Math.min(...st.diffs))), Math.max(1, Math.ceil(Math.max(...st.diffs)))];
    const r = st.test;
    const labels: LabelItem[] = [];
    if (st.worlds) {
      const k = Math.max(1, st.worlds.done);
      labels.push({ key: 'w0', pos: [-10.6, -7.3, 0], text: `${fmtInt(st.worlds.done)} światów — alarmy przy zmianie 0: ${fmtPct(st.worlds.null / k, 1)}`, style: 'value', anchor: 'left' });
      labels.push({ key: 'w1', pos: [-10.6, -8.2, 0], text: `przy zmianie ${fmtNum(st.s.change, 1)} ms (moc): ${fmtPct(st.worlds.effect / k, 1)}`, style: 'value', color: 'accent', anchor: 'left' });
    }
    return {
      camera: flatCamera(23.4, 21.6, [0, 0, 0]),
      actors: [
        ...topBand(st.before, st.after, { band: { x0: -10.6, x1: 10.6, y0: 1.8, y1: 9.4 }, domain, id: 'pias' }).actors,
        ...diffStrip(st.diffs, {
          band: { x0: -10.6, x1: 10.6, y0: -5.6, y1: -0.6 },
          domain: dDomain,
          id: 'pias-roz',
          show: 1,
          mean: 1,
          se: 1,
          ci: 1,
          interval: r.ci ? [r.ci.lower, r.ci.upper] : undefined,
          summary: r.ci ? `średnia ${fmtFixed(meanOf(st.diffs), 2)}, przedział ${fmtFixed(r.ci.lower, 2)} … ${fmtFixed(r.ci.upper, 2)} ms` : '',
        }),
        { kind: 'labels', id: 'pias-worlds', items: labels },
      ],
      caption: 'Gracze z nitkami (u góry) i ich różnice po − przed (niżej): wąs — błąd standardowy, pasek — przedział.',
    };
  },
  readouts: (st) => {
    const r = st.test;
    const m = meanOf(st.diffs);
    const sd = sdOf(st.diffs, 1);
    const sdPlayers = (sdOf(st.before, 1) + sdOf(st.after, 1)) / 2;
    const out: Readout[] = [
      { label: 'średnia różnic', text: `${fmtFixed(m, 2)} ms`, value: m },
      { label: 'odchylenie różnic', text: `${fmtFixed(sd, 3)} ms`, value: sd },
      { label: 'błąd standardowy', text: `${fmtFixed(sd / Math.sqrt(st.s.n), 3)} ms`, value: sd / Math.sqrt(st.s.n) },
      { label: 't dla par', text: fmtFixed(r.statistic, 2), value: r.statistic, strong: true },
      { label: 'stopnie swobody', text: fmtInt(st.s.n - 1), value: st.s.n - 1 },
      { label: 'wartość p (rozkład t)', text: fmtP(r.pValue), strong: true },
      { label: `wartość p (odwracanie znaków${st.s.n <= 12 ? ', wszystkie układy' : `, ${fmtInt(FLIPS)} losowań`})`, text: fmtP(st.flipP) },
      { label: `przedział ${fmtInt(LEVEL * 100)}%`, text: r.ci ? `${fmtFixed(r.ci.lower, 2)} … ${fmtFixed(r.ci.upper, 2)} ms` : '—' },
      { label: 'd dla różnic', text: fmtFixed(m / sd, 2), value: m / sd },
      { label: 'd Cohena w skali graczy', text: fmtFixed(m / sdPlayers, 2), value: m / sdPlayers },
    ];
    if (st.worlds) out.push({ label: 'alarmy przy zmianie 0', text: fmtPct(st.worlds.null / Math.max(1, st.worlds.done), 1), value: st.worlds.null / Math.max(1, st.worlds.done) });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, null: 0, effect: 0 };
        const shifted = new Float64Array(st.s.n);
        for (let i = 0; i < WORLDS; i++) {
          const x = changeNoise(st.s, rng);
          for (let j = 0; j < x.length; j++) shifted[j] = x[j] + st.s.change;
          w = { done: w.done + 1, null: w.null + (alarm(x) ? 1 : 0), effect: w.effect + (alarm(shifted) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
