/**
 * Lekcja 8.A2 — piaskownica: liczba sesji, prawdziwy efekt, rozrzut sesji, udział sesji z przycięciami (addStutterSessions),
 * próbek na sesję z przełącznikiem „licz po klatkach”, wartość odniesienia. Odczyty testu t na żywo (p z rozkładu t i z dzwonu
 * obok siebie), akcja „1 000 światów” — odsetek alarmów (przy efekcie 0: rzeczywisty odsetek fałszywych alarmów).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera, normalTwoSidedP, tCritical } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { pValueT } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { addStutterSessions } from '../../world';
import { ALPHA, FRAME_SD, FRAME_VALUES, LEVEL, REFERENCE, SIGMA_KNOWN, meanOf } from './model';
import { dataBand } from './scene';

const WORLDS = 1000;
const CHUNK = 20;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;
const BAND = { x0: -10.8, x1: 10.8, y0: -4.6, y1: 4.4 };

interface Settings {
  n: number;
  effect: number;
  sd: number;
  share: number;
  frames: number;
  byFrames: boolean;
  ref: number;
}

interface Test {
  t: number;
  df: number;
  p: number;
  pBell: number;
  lower: number;
  upper: number;
  count: number;
}

interface SandboxState {
  s: Settings;
  sessions: number[];
  stutter: number;
  test: Test;
  worlds: { done: number; alarms: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { n: Number(p.n), effect: Number(p.effect), sd: Number(p.sd), share: Number(p.share), frames: Number(p.frames), byFrames: p.byFrames === true, ref: Number(p.ref) };
}

/** Jeden zbiór: poziomy sesji z dzwonu, część sesji z przycięciami, klatki = poziom + szum klatki. */
function draw(s: Settings, rng: Rng): { sessions: Float64Array; frames: Float64Array; stutter: number } {
  const levels = Float64Array.from({ length: s.n }, () => REFERENCE + s.effect + s.sd * rng.normal());
  const st = addStutterSessions(levels, rng, { share: s.share });
  const sessions = new Float64Array(s.n);
  const frames = new Float64Array(s.n * s.frames);
  for (let i = 0; i < s.n; i++) {
    let sum = 0;
    for (let j = 0; j < s.frames; j++) {
      const v = st.values[i] + FRAME_SD * rng.normal();
      frames[i * s.frames + j] = v;
      sum += v;
    }
    sessions[i] = sum / s.frames;
  }
  let stutter = 0;
  for (let i = 0; i < s.n; i++) stutter += st.stutter[i];
  return { sessions, frames, stutter };
}

function testOf(xs: Float64Array, ref: number): Test {
  const n = xs.length;
  const m = meanOf(xs);
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  const se = Math.sqrt(ss / (n - 1) / n);
  const t = (m - ref) / se;
  const df = n - 1;
  const margin = tCritical(df, LEVEL) * se;
  return { t, df, p: pValueT(t, df, 'two-sided'), pBell: normalTwoSidedP(t), lower: m - margin, upper: m + margin, count: n };
}

const unitOf = (s: Settings, d: { sessions: Float64Array; frames: Float64Array }): Float64Array => (s.byFrames ? d.frames : d.sessions);

export const sandbox: Demo<SandboxState> = {
  intro: `Każda sesja to średnia z jej klatek (szum klatki ${fmtNum(FRAME_SD, 1)} ms). Zmieniaj liczbę sesji, efekt, rozrzut i przycięcia; porównaj p z rozkładu t i z dzwonu. Przy efekcie 0 akcja „${fmtInt(WORLDS)} światów” pokazuje rzeczywisty odsetek fałszywych alarmów — sprawdź go z włączonym „licz po klatkach”.`,
  params: [
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: 9, min: 3, max: 200, step: 1, format: (v) => fmtInt(v) },
    { id: 'effect', label: 'prawdziwy efekt (ms)', kind: 'slider', default: 1, min: -2, max: 3, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sd', label: 'prawdziwe odchylenie sesji (ms)', kind: 'slider', default: SIGMA_KNOWN, min: 0.5, max: 4, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'share', label: 'udział sesji z przycięciami', kind: 'slider', default: 0, min: 0, max: 0.2, step: 0.01, format: (v) => fmtPct(v) },
    { id: 'frames', label: 'próbek na sesję', kind: 'slider', default: 20, values: FRAME_VALUES, format: (v) => fmtInt(v) },
    { id: 'byFrames', label: 'licz po klatkach', kind: 'toggle', default: false },
    { id: 'ref', label: 'wartość odniesienia (ms)', kind: 'slider', default: REFERENCE, min: 10, max: 15, step: 0.1, format: (v) => fmtNum(v, 1) },
  ],
  init: (env) => {
    const s = settings(env);
    const d = draw(s, env.rng(STREAM_SANDBOX));
    return { s, sessions: Array.from(d.sessions), stutter: d.stutter, test: testOf(unitOf(s, d), s.ref), worlds: null };
  },
  view: (st) => {
    const labels: LabelItem[] = [];
    if (st.worlds) {
      labels.push({ key: 'worlds', pos: [BAND.x0, BAND.y1 + 0.75, 0], text: `${fmtInt(st.worlds.done)} światów: test alarmuje w ${fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1)}`, style: 'value', anchor: 'left' });
    }
    return {
      camera: flatCamera(23.4, 13, [0, -0.6, 0]),
      actors: [
        ...dataBand(st.sessions, { reference: st.s.ref, devs: 0, ci: { lower: st.test.lower, upper: st.test.upper }, band: BAND, id: 'pias', name: 'sesje', domain: [Math.floor(Math.min(st.s.ref, ...st.sessions)) - 2, Math.max(17, Math.ceil(Math.max(...st.sessions)) + 1)] }),
        { kind: 'labels', id: 'pias-worlds', items: labels },
      ],
      caption: st.s.byFrames ? 'Test liczony po klatkach: przedział wychodzi fałszywie wąski.' : 'Sesje, wartość odniesienia, średnia i przedział z rozkładu t.',
    };
  },
  readouts: (st) => {
    const r = st.test;
    const m = meanOf(st.sessions);
    const sdS = Math.sqrt(st.sessions.reduce((a, v) => a + (v - m) ** 2, 0) / (st.sessions.length - 1));
    const out: Readout[] = [
      { label: 'średnia sesji', text: `${fmtFixed(m, 2)} ms`, value: m },
      { label: 'odchylenie z próby (sesje)', text: `${fmtFixed(sdS, 2)} ms`, value: sdS },
      { label: 'sesje z przycięciami', text: fmtInt(st.stutter), value: st.stutter },
      { label: 'obserwacji w teście', text: fmtInt(r.count), value: r.count },
      { label: 't', text: fmtFixed(r.t, 2), value: r.t, strong: true },
      { label: 'stopnie swobody', text: fmtInt(r.df), value: r.df },
      { label: 'wartość p (rozkład t)', text: fmtP(r.p), strong: true },
      { label: 'wartość p (dzwon)', text: fmtP(r.pBell) },
      { label: `przedział ${fmtInt(LEVEL * 100)}%`, text: `${fmtFixed(r.lower, 2)} … ${fmtFixed(r.upper, 2)} ms` },
    ];
    if (st.worlds) out.push({ label: 'odsetek alarmów w światach', text: fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1), value: st.worlds.alarms / Math.max(1, st.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = draw(st.s, rng);
          const r = testOf(unitOf(st.s, d), st.s.ref);
          w = { done: w.done + 1, alarms: w.alarms + (r.p < ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
