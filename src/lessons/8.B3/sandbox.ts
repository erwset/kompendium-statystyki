/**
 * Lekcja 8.B3 — piaskownica: liczebności, efekt, rozrzuty, kształt i „po klatkach”; odczyty Welcha na żywo,
 * trójkąt szumów, akcja „1 000 światów” (odsetek alarmów Welcha i — szary — Studenta).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera, normalTwoSidedP } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { studentTTest, welchTTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, LEVEL, MEAN_AFTER, MEAN_BEFORE, SD_AFTER, SD_BEFORE, shapedNoise } from './model';
import { dataBand, noiseOf, triangle } from './scene';

const N_VALUES = [5, 8, 10, 15, 20, 40, 80, 150, 300, 500];
const FRAMES_PER_SESSION = 20;
const FRAME_SD = 4;
const WORLDS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;

interface Settings {
  nBefore: number;
  nAfter: number;
  effect: number;
  sdBefore: number;
  sdAfter: number;
  sigma: number;
  frames: boolean;
}

interface SandboxState {
  s: Settings;
  before: number[];
  after: number[];
  welch: TestResult;
  worlds: { done: number; welch: number; student: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { nBefore: Number(p.nBefore), nAfter: Number(p.nAfter), effect: Number(p.effect), sdBefore: Number(p.sdBefore), sdAfter: Number(p.sdAfter), sigma: Number(p.sigma), frames: p.frames === true };
}

function draw(s: Settings, rng: Rng): { before: number[]; after: number[]; testA: number[]; testB: number[] } {
  const group = (n: number, mean: number, sdv: number): number[] => Array.from({ length: n }, () => mean + sdv * shapedNoise(rng.normal(), s.sigma));
  const before = group(s.nBefore, MEAN_BEFORE, s.sdBefore);
  const after = group(s.nAfter, MEAN_BEFORE + s.effect, s.sdAfter);
  if (!s.frames) return { before, after, testA: before, testB: after };
  const frames = (xs: number[]): number[] => xs.flatMap((x) => Array.from({ length: FRAMES_PER_SESSION }, () => x + FRAME_SD * rng.normal()));
  return { before, after, testA: frames(before), testB: frames(after) };
}

const fmtN = (n: number): string => fmtInt(n);

export const sandbox: Demo<SandboxState> = {
  intro: 'Piaskownica losuje nowe sesje z prawdziwym efektem i odchyleniami z suwaków, bez przeskalowania do dokładnych liczb jak w krokach. Dlatego nawet przy ustawieniach domyślnych liczby różnią się od kroków. Inne losowanie: pole „Ziarno” pod sceną. Zmieniaj liczebności, efekt, rozrzuty i kształt. Zobacz, jak zmienia się szum różnicy (trójkąt), t i p. „Licz po klatkach” udaje, że każda klatka to osobna sesja.',
  params: [
    { id: 'nBefore', label: 'sesji przed', kind: 'slider', default: 40, values: N_VALUES, format: fmtN },
    { id: 'nAfter', label: 'sesji po', kind: 'slider', default: 40, values: N_VALUES, format: fmtN },
    { id: 'effect', label: 'prawdziwy efekt (ms)', kind: 'slider', default: Math.round((MEAN_AFTER - MEAN_BEFORE) * 10) / 10, min: -4, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sdBefore', label: 'odchylenie przed (ms)', kind: 'slider', default: SD_BEFORE, min: 1, max: 8, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sdAfter', label: 'odchylenie po (ms)', kind: 'slider', default: SD_AFTER, min: 1, max: 8, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sigma', label: 'długi ogon (0 = dzwon)', kind: 'slider', default: 0, min: 0, max: 1.2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'frames', label: 'licz po klatkach', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    const d = draw(s, env.rng(STREAM_SANDBOX));
    return { s, before: d.before, after: d.after, welch: welchTTest(d.testA, d.testB, 'two-sided', LEVEL), worlds: null };
  },
  view: (st) => {
    const n = noiseOf(st.before, st.after);
    const labels: LabelItem[] = [];
    if (st.worlds) {
      labels.push({ key: 'worlds', pos: [-10.6, -4.7, 0], text: `${fmtInt(st.worlds.done)} światów: Welch alarmuje w ${fmtPct(st.worlds.welch / Math.max(1, st.worlds.done), 1)}`, style: 'value', anchor: 'left' });
      labels.push({ key: 'student', pos: [-10.6, -5.4, 0], text: `Student (8.B4): ${fmtPct(st.worlds.student / Math.max(1, st.worlds.done), 1)}`, style: 'muted', color: 'neutral', anchor: 'left' });
    }
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [
        ...dataBand(st.before, st.after, { marks: true, whiskers: true, band: { x0: -10.6, x1: 10.6, y0: 1.2, y1: 9.6 }, id: 'pias' }),
        ...triangle(n, { fold: 1, hyp: 1, signal: 1, count: 1, band: { x0: -10.6, x1: 10.6, y0: -4.0, y1: 0.0 }, scale: Math.min(2, 1.6 / Math.max(n.se1, n.se2, 0.01), 6 / Math.max(Math.abs(n.signal), 0.01)) }),
        { kind: 'labels', id: 'pias-worlds', items: labels },
      ],
      caption: st.s.frames ? 'Test liczony po klatkach: szum wychodzi fałszywie mały.' : 'Sesje obu grup, trójkąt szumów i sygnał.',
    };
  },
  readouts: (st) => {
    const r = st.welch;
    const se = r.steps.find((x) => x.key === 'standardError')?.value as number;
    const n = noiseOf(st.before, st.after);
    const out: Readout[] = [
      { label: 'błąd standardowy średniej przed', text: `${fmtFixed(n.se1, 2)} ms`, value: n.se1 },
      { label: 'błąd standardowy średniej po', text: `${fmtFixed(n.se2, 2)} ms`, value: n.se2 },
      { label: 'błąd standardowy różnicy (w teście)', text: `${fmtFixed(se, 3)} ms`, value: se },
      { label: 't Welcha', text: fmtFixed(r.statistic, 2), value: r.statistic, strong: true },
      { label: 'stopnie swobody Welcha', text: fmtNum(r.df ?? NaN, 1), value: r.df },
      { label: 'wartość p (rozkład t)', text: fmtP(r.pValue), strong: true },
      { label: 'wartość p (dzwon)', text: fmtP(normalTwoSidedP(r.statistic)) },
      { label: `przedział ${fmtInt(LEVEL * 100)}% różnicy`, text: r.ci ? `${fmtFixed(r.ci.lower, 2)} … ${fmtFixed(r.ci.upper, 2)} ms` : '—' },
      { label: 'd Cohena', text: fmtFixed(r.effects[0]?.value ?? NaN, 2), value: r.effects[0]?.value },
    ];
    if (st.worlds) out.push({ label: 'alarmy Welcha w światach', text: fmtPct(st.worlds.welch / Math.max(1, st.worlds.done), 1), value: st.worlds.welch / Math.max(1, st.worlds.done) });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, welch: 0, student: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = draw(st.s, rng);
          if (welchTTest(d.testA, d.testB).pValue < ALPHA) w = { ...w, welch: w.welch + 1 };
          if (studentTTest(d.testA, d.testB).pValue < ALPHA) w = { ...w, student: w.student + 1 };
          w = { ...w, done: w.done + 1 };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};

