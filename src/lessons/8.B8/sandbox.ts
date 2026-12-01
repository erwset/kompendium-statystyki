/**
 * Lekcja 8.B8 — piaskownica: liczebności, kształt 1.4, przesunięcie 1.5, stosunek rozrzutów, zaokrąglenie zapisu,
 * klatki na sesję. Odczyty KS na żywo (D z miejscem, granica 5%, p) i — dla porównania — p Welcha i Manna–Whitneya;
 * akcja „1 000 światów”: odsetek alarmów trzech testów.
 * Ustawienia domyślne = świat „tydzień danych” z kroku 8 (ten sam generator i strumień → te same liczby).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { mannWhitneyU, welchTTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, BUILDS, FRAME_SD, MEAN_MS, SD15, SPREAD_RATIO, STREAM_WEEK, WEEK_N, critical, drawGroup, hasTies, ksScan, pValueOf, tieChecks, type Shape } from './model';
import { ecdfChart } from './scene';

const N_VALUES = [10, 20, 50, 100, 200, 500];
const FRAME_OPTIONS = [1, 2, 5, 10, 50];
const WORLDS = 1000;
const CHUNK = 10;
const STREAM_WORLDS = 6;
const CAM = flatCamera(22, 20, [0, 0, 0]);
const CHART = { x0: -10.4, x1: 10.4, y0: -1.2, y1: 9.2 };
const DIFF = { x0: -10.4, x1: 10.4, y0: -8.8, y1: -3.0 };

interface Settings {
  n14: number;
  n15: number;
  shape: Shape;
  shift: number;
  ratio: number;
  round: boolean;
  frames: number;
}

interface Worlds {
  done: number;
  ks: number;
  welch: number;
  mw: number;
}

interface SandboxState {
  s: Settings;
  a: number[];
  b: number[];
  worlds: Worlds | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { n14: Number(p.n14), n15: Number(p.n15), shape: p.ksztalt === 'dzwon' ? 'dzwon' : 'ogon', shift: Number(p.przesuniecie), ratio: Number(p.rozrzut), round: p.zaokraglenie === true, frames: Number(p.klatki) };
}

/** Jeden świat: sesje obu buildów (jak tydzień danych), potem zaokrąglenie zapisu i — przy kilku klatkach na sesję — klatki wokół sesji. */
function draw(s: Settings, rng: Rng): { a: number[]; b: number[] } {
  const a0 = drawGroup(s.n14, MEAN_MS, s.ratio * SD15, s.shape, rng);
  const b0 = drawGroup(s.n15, MEAN_MS + s.shift, SD15, 'dzwon', rng);
  const frames = (xs: number[]): number[] => (s.frames <= 1 ? xs : xs.flatMap((x) => Array.from({ length: s.frames }, () => x + rng.normal(0, FRAME_SD))));
  const fin = (xs: number[]): number[] => (s.round ? xs.map((x) => Math.round(x)) : xs);
  return { a: fin(frames(a0)), b: fin(frames(b0)) };
}

function ksOf(a: number[], b: number[]): { d: number; loc: number; crit: number; p: number; how: string } {
  const sc = ksScan(a, b);
  const checks = tieChecks(a, b);
  const ties = hasTies(checks);
  const pv = pValueOf(sc.m, sc.n, sc.gap, ties ? checks : undefined);
  const how = !pv.exact ? 'przybliżenie Kołmogorowa' : ties ? 'wszystkie podziały, z remisami' : 'dokładnie, bez remisów';
  return { d: sc.d, loc: sc.locations[0] ?? NaN, crit: critical(sc.m, sc.n).d, p: pv.p, how };
}

const share = (k: number, w: Worlds): number => k / Math.max(1, w.done);

export const sandbox: Demo<SandboxState> = {
  intro: `Ustawienia domyślne to „tydzień danych” z kroku „Więcej danych” — przy tym samym ziarnie te same liczby. Zmieniaj liczebności, kształt buildu ${BUILDS[0]}, przesunięcie i rozrzut. „Klatek na sesję” udaje, że każda klatka to osobna sesja. Akcja liczy odsetek alarmów KS (granica dla danych ciągłych, jak scipy), Welcha i Manna–Whitneya. Akcja „${fmtInt(WORLDS)} światów” losuje nowe światy, więc jej odsetek może różnić się o punkt procentowy czy dwa od liczby z kroku „Więcej danych”.`,
  params: [
    { id: 'n14', label: `sesji w buildzie ${BUILDS[0]}`, kind: 'slider', default: WEEK_N, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'n15', label: `sesji w buildzie ${BUILDS[1]}`, kind: 'slider', default: WEEK_N, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'ksztalt', label: `kształt buildu ${BUILDS[0]}`, kind: 'choice', default: 'ogon', options: [{ value: 'ogon', label: 'długi ogon' }, { value: 'dzwon', label: 'dzwon' }] },
    { id: 'przesuniecie', label: `przesunięcie średniej buildu ${BUILDS[1]} (ms)`, kind: 'slider', default: 0, min: -3, max: 3, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'rozrzut', label: `odchylenie buildu ${BUILDS[0]} / odchylenie buildu ${BUILDS[1]}`, kind: 'slider', default: SPREAD_RATIO, min: 0.5, max: 3, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'zaokraglenie', label: 'zapis w całych ms', kind: 'toggle', default: false },
    { id: 'klatki', label: 'klatek na sesję', kind: 'slider', default: 1, values: FRAME_OPTIONS, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, ...draw(s, env.rng(STREAM_WEEK)), worlds: null };
  },
  view: (st) => ({
    camera: CAM,
    actors: ecdfChart(st.a, st.b, { band: CHART, diffBand: DIFF, id: 'pias', axisTitle: st.s.frames > 1 ? 'czas klatki (ms)' : 'czas klatki sesji (ms)', yTitle: st.s.frames > 1 ? 'odsetek klatek ≤ x' : 'odsetek sesji ≤ x' }),
    caption: st.s.frames > 1 ? 'Test liczony po klatkach: schodki mają wiele kroków, ale klatki jednej sesji nie są niezależne.' : 'Schodki obu buildów i odstęp w każdym miejscu.',
  }),
  readouts: (st) => {
    const k = ksOf(st.a, st.b);
    const out: Readout[] = [
      { label: 'D i jego miejsce', text: `${fmtFixed(k.d, 2)} przy ${fmtNum(k.loc, 1)} ms`, value: k.d, tag: 'wynik', strong: true },
      { label: `granica ${fmtPct(ALPHA)} dla ${fmtInt(st.a.length)} + ${fmtInt(st.b.length)}`, text: fmtFixed(k.crit, 2), value: k.crit },
      { label: `wartość p KS (${k.how})`, text: fmtP(k.p), strong: true },
      { label: 'dla porównania: p Welcha', text: fmtP(welchTTest(st.a, st.b).pValue) },
      { label: 'dla porównania: p Manna–Whitneya', text: fmtP(mannWhitneyU(st.a, st.b).pValue) },
    ];
    if (st.worlds) {
      const w = st.worlds;
      out.push(
        { label: `alarmy KS (${fmtInt(w.done)} światów)`, text: fmtPct(share(w.ks, w), 1), value: share(w.ks, w), strong: true },
        { label: 'alarmy Welcha', text: fmtPct(share(w.welch, w), 1), value: share(w.welch, w) },
        { label: 'alarmy Manna–Whitneya', text: fmtPct(share(w.mw, w), 1), value: share(w.mw, w) },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w: Worlds = { done: 0, ks: 0, welch: 0, mw: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = draw(st.s, rng);
          const sc = ksScan(d.a, d.b);
          w = {
            done: w.done + 1,
            ks: w.ks + (sc.d >= critical(sc.m, sc.n).d - 1e-12 ? 1 : 0),
            welch: w.welch + (welchTTest(d.a, d.b).pValue < ALPHA ? 1 : 0),
            mw: w.mw + (mannWhitneyU(d.a, d.b).pValue < ALPHA ? 1 : 0),
          };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
