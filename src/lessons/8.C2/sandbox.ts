/**
 * Lekcja 8.C2 — piaskownica: liczba par, typowa zmiana, rozrzut, odstające pary, skośność i zaokrąglenie.
 * Odczyty trzech testów na żywo; akcja „1 000 światów” liczy odsetek alarmów każdego z nich przy tych ustawieniach.
 */
import { NO_VALUE, fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { median } from '../../stats/describe';
import { signTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, EXACT_MAX, OUTLIER, meanOf, pseudomedian, round1, signedRankP, skewed, tP } from './model';
import { middleBand } from './scene';

const N_VALUES = [5, 8, 12, 20, 30, 50, 100];
const OUT_VALUES = [0, 2, OUTLIER, 12, 20, 50];
const WORLDS = 1000;
const CHUNK = 50;
const STREAM_DATA = 3;
const STREAM_WORLDS = 4;
const TILES_MAX = 12;
const AXIS_BAND = { x0: -10.8, x1: 10.8, y0: 3.4, y1: 9.6 };
const TILE_BAND = { x0: -10.8, x1: 10.8, y0: -1.6, y1: 1.9 };

interface Settings {
  n: number;
  typical: number;
  spread: number;
  outlier: number;
  outliers: number;
  skew: number;
  round: number;
}

interface Worlds {
  done: number;
  w: number;
  t: number;
  sign: number;
}

interface SandboxState {
  s: Settings;
  diffs: number[];
  worlds: Worlds | null;
}

const settings = (env: Env): Settings => {
  const n = Number(env.params.n);
  return {
    n,
    typical: Number(env.params.typ),
    spread: Number(env.params.rozrzut),
    outlier: Number(env.params.odst),
    outliers: Math.min(n, Number(env.params.ile)),
    skew: Number(env.params.skos),
    round: Number(env.params.zaokr),
  };
};

/** Różnice jednego świata: typowa zmiana + rozrzut × (skośny) szum; pierwsze pary odstające mają zadaną różnicę. */
function drawDiffs(s: Settings, rng: Rng): number[] {
  return Array.from({ length: s.n }, (_, i) => {
    const z = rng.normal();
    const d = i < s.outliers ? s.outlier : s.typical + s.spread * skewed(z, s.skew);
    return s.round > 0 ? round1(Math.round(d / s.round) * s.round) : d;
  });
}

const alarm = (p: number): boolean => Number.isFinite(p) && p <= ALPHA;

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe pary z suwaków (inne losowanie: pole „Ziarno” pod sceną), więc liczby różnią się od kroków. Przesuwaj wielkość i liczbę odstających par i patrz, jak inaczej reagują p testu t i p Wilcoxona. „${fmtInt(WORLDS)} światów” liczy odsetek alarmów (p ≤ ${fmtPct(ALPHA)}) trzech testów przy tych ustawieniach: przy typowej zmianie 0 to fałszywe alarmy, przy innej — moc.`,
  params: [
    { id: 'n', label: 'liczba par', kind: 'slider', default: 12, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'typ', label: 'prawdziwa typowa zmiana (ms)', kind: 'slider', default: -0.8, min: -2, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'rozrzut', label: 'rozrzut zmian (ms)', kind: 'slider', default: 0.7, min: 0.2, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'odst', label: 'wielkość odstającej pary (ms)', kind: 'slider', default: OUTLIER, values: OUT_VALUES, format: (v) => fmtNum(v, 1) },
    { id: 'ile', label: 'liczba odstających par', kind: 'slider', default: 1, min: 0, max: 3, step: 1, format: (v) => fmtInt(v) },
    { id: 'skos', label: 'skośność różnic (σ)', kind: 'slider', default: 0, min: 0, max: 1, step: 0.2, format: (v) => fmtNum(v, 1) },
    {
      id: 'zaokr',
      label: 'zaokrąglenie do',
      kind: 'choice',
      default: '0.1',
      options: [
        { value: '0', label: 'bez zaokrąglania' },
        { value: '0.1', label: `${fmtNum(0.1, 1)} ms` },
        { value: '0.5', label: `${fmtNum(0.5, 1)} ms` },
      ],
    },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, diffs: drawDiffs(s, env.rng(STREAM_DATA)), worlds: null };
  },
  view: (st) => {
    const core = st.diffs.filter((_, i) => i >= st.s.outliers);
    const lo = Math.floor(Math.min(0, ...core));
    const hi = Math.max(lo + 2, Math.ceil(Math.max(0, ...core)));
    const big = st.s.outliers > 0 ? Math.max(...st.diffs) : null;
    const pm = pseudomedian(st.diffs);
    const mean = meanOf(st.diffs);
    const actors: ActorSpec[] = middleBand(st.diffs, {
      band: AXIS_BAND,
      id: 'pias-os',
      core: [lo, hi],
      big,
      ranked: 0,
      title: 'różnice po − przed (ms)',
      marks: { pseudo: pm, mean },
      summary: `pseudomediana ${fmtFixed(pm, 2)} · średnia ${fmtFixed(mean, 2)} ms`,
    });
    if (st.s.n <= TILES_MAX) actors.push(...middleBand(st.diffs, { band: TILE_BAND, id: 'pias-rangi', core: [lo, hi], big, ranked: 1, title: 'rangi odległości od zera' }));
    const labels: LabelItem[] = [];
    if (st.worlds) {
      const k = Math.max(1, st.worlds.done);
      labels.push(
        { key: 'w0', pos: [-10.8, -4.6, 0], text: `${fmtCount(st.worlds.done, 'świat', 'światy', 'światów')} — odsetek alarmów (p ≤ ${fmtPct(ALPHA)}):`, style: 'title', anchor: 'left' },
        { key: 'w1', pos: [-10.8, -5.6, 0], text: `Wilcoxon dla par ${fmtPct(st.worlds.w / k, 1)}`, style: 'value', color: 'accent', anchor: 'left' },
        { key: 'w2', pos: [-10.8, -6.5, 0], text: `test t dla par ${fmtPct(st.worlds.t / k, 1)}`, style: 'value', anchor: 'left' },
        { key: 'w3', pos: [-10.8, -7.4, 0], text: `test znaków ${fmtPct(st.worlds.sign / k, 1)}`, style: 'value', anchor: 'left' },
      );
    }
    actors.push({ kind: 'labels', id: 'pias-swiaty', items: labels });
    return {
      camera: flatCamera(23.4, 21.6, [0, 0, 0]),
      actors,
      caption: st.s.n <= TILES_MAX ? 'U góry różnice na osi (kreska akcentu — pseudomediana, przerywana — średnia), niżej te same różnice jako kafelki rang.' : 'Różnice na osi: kreska akcentu — pseudomediana, przerywana — średnia.',
    };
  },
  readouts: (st) => {
    const w = signedRankP(st.diffs);
    const sign = signTest(st.diffs);
    const k = st.worlds ? Math.max(1, st.worlds.done) : 1;
    const out: Readout[] = [
      Number.isFinite(w.wPlus) ? { label: 'suma rang dodatnich', text: fmtNum(w.wPlus, 1), value: w.wPlus, strong: true } : { label: 'suma rang dodatnich', text: NO_VALUE, strong: true },
      { label: `p Wilcoxona dla par (${w.exact ? 'wszystkie układy znaków' : `dzwon; dokładnie do ${fmtInt(EXACT_MAX)} par`})`, text: fmtP(w.p), strong: true },
      { label: 'p testu t dla par', text: fmtP(tP(st.diffs)) },
      { label: 'p testu znaków', text: fmtP(sign.pValue) },
      { label: 'pseudomediana różnic', text: `${fmtFixed(pseudomedian(st.diffs), 2)} ms`, value: pseudomedian(st.diffs) },
      { label: 'mediana różnic', text: `${fmtFixed(median(st.diffs), 2)} ms`, value: median(st.diffs) },
      { label: 'średnia różnic', text: `${fmtFixed(meanOf(st.diffs), 2)} ms`, value: meanOf(st.diffs) },
      { label: 'zera usunięte', text: fmtInt(st.diffs.length - w.n), value: st.diffs.length - w.n },
    ];
    if (st.worlds) out.push({ label: 'alarmy Wilcoxona (światy)', text: fmtPct(st.worlds.w / k, 1), value: st.worlds.w / k });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w: Worlds = { done: 0, w: 0, t: 0, sign: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawDiffs(st.s, rng);
          w = { done: w.done + 1, w: w.w + (alarm(signedRankP(d).p) ? 1 : 0), t: w.t + (alarm(tP(d)) ? 1 : 0), sign: w.sign + (alarm(signTest(d).pValue) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
