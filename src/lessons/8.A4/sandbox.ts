/**
 * Lekcja 8.A4 — piaskownica: liczba sesji, prawdziwe przesunięcie, kształt odchyleń, udział sesji z przycięciami;
 * trzy testy obok siebie (Wilcoxon, znaków, t), pseudomediana, mediana i średnia; akcja „1 000 światów”.
 * Przełącznik „dane z lekcji” (domyślnie włączony) pokazuje dokładnie te sesje, co kroki lekcji.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { dotRows, flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { binomialCdf, tQuantile } from '../../stats/dist';
import { oneSampleTTest, signTest, wilcoxonSignedRank } from '../../stats/htest';
import {
  ALPHA,
  N,
  STUTTER_MS,
  drawDeviations,
  lessonData,
  meanOf,
  medianOf,
  pseudomedian,
  wilcoxonAlarm,
  type SandboxWorld,
} from './model';

const N_VALUES = [5, 8, 10, 15, 20, 30, 50, 100, 200];
const WORLDS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;
const DOMAIN: [number, number] = [-4, 12];
const BAND = { x0: -10.6, x1: 10.6, y0: -6, y1: 8 };

interface Rates {
  done: number;
  wilcoxon: number;
  sign: number;
  t: number;
}

interface SandboxState {
  fromLesson: boolean;
  world: SandboxWorld;
  devs: number[];
  rates: Rates | null;
}

function settings(env: Env): { fromLesson: boolean; world: SandboxWorld } {
  const p = env.params;
  return { fromLesson: p.lekcja === true, world: { n: Number(p.n), shift: Number(p.shift), sigma: Number(p.sigma), stutter: Number(p.stutter) } };
}

// ───────────────────────────── szybkie alarmy dla światów ─────────────────────────────

const signCrit = new Map<number, number>();
function signCritical(n: number): number {
  let c = signCrit.get(n);
  if (c === undefined) {
    c = -1;
    for (let k = 0; k <= n; k++) {
      if (2 * binomialCdf(k, n, 0.5) < ALPHA) c = k;
      else break;
    }
    signCrit.set(n, c);
  }
  return c;
}

const tCrit = new Map<number, number>();
function tCritical(df: number): number {
  let c = tCrit.get(df);
  if (c === undefined) {
    c = tQuantile(1 - ALPHA / 2, df);
    tCrit.set(df, c);
  }
  return c;
}

function signAlarm(d: readonly number[]): boolean {
  let above = 0;
  let n = 0;
  for (const v of d) {
    if (v > 0) above++;
    if (v !== 0) n++;
  }
  return n > 0 && Math.min(above, n - above) <= signCritical(n);
}

function tAlarm(d: readonly number[]): boolean {
  const n = d.length;
  const m = meanOf(d);
  let ss = 0;
  for (const v of d) ss += (v - m) ** 2;
  const se = Math.sqrt(ss / (n - 1) / n);
  return se > 0 && Math.abs(m / se) > tCritical(n - 1);
}

const rateText = (k: number, done: number): string => fmtPct(k / Math.max(1, done), 1);

export const sandbox: Demo<SandboxState> = {
  intro: `Zacznij od domyślnego widoku: to te same ${fmtInt(N)} sesji co w krokach. Wyłącz „dane z lekcji”, żeby losować własne sesje: zmieniaj liczbę sesji, przesunięcie, długość ogona w prawo i udział sesji z przycięciami (do każdej takiej sesji dodajemy ${fmtInt(STUTTER_MS)} ms). Trzy wartości p stoją obok siebie. „${fmtInt(WORLDS)} światów” losuje światy z ustawień suwaków (nie z danych lekcji) i liczy, jak często każdy test alarmuje.`,
  params: [
    { id: 'lekcja', label: `dane z lekcji (${fmtCount(N, 'sesja', 'sesje', 'sesji')})`, kind: 'toggle', default: true },
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'shift', label: 'prawdziwe przesunięcie mediany (ms)', kind: 'slider', default: 0.9, min: -1, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sigma', label: 'długi ogon w prawo (0 = dzwon)', kind: 'slider', default: 0.3, min: 0, max: 0.9, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'stutter', label: 'udział sesji z przycięciami', kind: 'slider', default: 0.1, min: 0, max: 0.2, step: 0.01, format: (v) => fmtPct(v) },
  ],
  init: (env) => {
    const s = settings(env);
    const devs = s.fromLesson ? lessonData().deviations : drawDeviations(env.rng(STREAM_SANDBOX), s.world);
    return { ...s, devs, rates: null };
  },
  view: (st) => {
    const clip = (v: number): number => Math.min(DOMAIN[1], Math.max(DOMAIN[0], v));
    const rows = dotRows({
      id: 'pias',
      groups: [
        { values: st.devs.filter((v) => v < 0).map(clip), color: 'blue', name: 'szybciej niż norma' },
        { values: st.devs.filter((v) => v >= 0).map(clip), color: 'orange', name: 'wolniej niż norma' },
      ],
      domain: DOMAIN,
      band: BAND,
      axisTitle: 'odchylenie od normy (ms)',
    });
    const outside = st.devs.filter((v) => v < DOMAIN[0] || v > DOMAIN[1]).length;
    const labels: LabelItem[] = [
      { key: 'norma', pos: [rows.x(0), BAND.y1 + 0.3, 0], text: 'norma', style: 'normal', anchor: 'center' },
    ];
    if (outside > 0) labels.push({ key: 'poza', pos: [BAND.x1, BAND.y0 - 2.1, 0], text: `poza osią (przy brzegu): ${fmtInt(outside)}`, style: 'muted', anchor: 'right' });
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [
        ...rows.actors,
        { kind: 'lines', id: 'pias-norma', series: [{ key: 'n', points: [[rows.x(0), rows.axisY, 0.01], [rows.x(0), BAND.y1, 0.01]], color: 'ink', dashed: true, width: 2 }] },
        { kind: 'labels', id: 'pias-labels', items: labels },
      ],
      caption: st.fromLesson ? 'Sesje z lekcji: odchylenia od normy.' : `Wylosowane sesje: ${fmtInt(st.devs.length)}, odchylenia od normy.`,
    };
  },
  readouts: (st) => {
    const w = wilcoxonSignedRank(st.devs, 0);
    const sg = signTest(st.devs, 0);
    const tt = oneSampleTTest(st.devs, 0);
    const wMinus = w.steps.find((x) => x.key === 'wMinus')?.value as number;
    const out: Readout[] = [
      { label: 'suma rang ujemnych', text: fmtNum(wMinus, 0), value: wMinus, strong: true },
      { label: 'wartość p: Wilcoxon', text: fmtP(w.pValue), value: w.pValue, strong: true },
      { label: 'wartość p: test znaków', text: fmtP(sg.pValue), value: sg.pValue },
      { label: 'wartość p: test t', text: fmtP(tt.pValue), value: tt.pValue },
      { label: 'pseudomediana', text: `${fmtFixed(pseudomedian(st.devs), 2)} ms`, value: pseudomedian(st.devs) },
      { label: 'mediana', text: `${fmtFixed(medianOf(st.devs), 2)} ms`, value: medianOf(st.devs) },
      { label: 'średnia', text: `${fmtFixed(meanOf(st.devs), 2)} ms`, value: meanOf(st.devs) },
    ];
    if (st.rates) {
      const r = st.rates;
      out.push(
        { label: `alarmy Wilcoxona w ${fmtInt(r.done)} światach`, text: rateText(r.wilcoxon, r.done), value: r.wilcoxon / Math.max(1, r.done) },
        { label: 'alarmy testu znaków', text: rateText(r.sign, r.done), value: r.sign / Math.max(1, r.done) },
        { label: 'alarmy testu t', text: rateText(r.t, r.done), value: r.t / Math.max(1, r.done) },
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
        let r: Rates = { done: 0, wilcoxon: 0, sign: 0, t: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawDeviations(rng, st.world);
          r = {
            done: r.done + 1,
            wilcoxon: r.wilcoxon + (wilcoxonAlarm(d) ? 1 : 0),
            sign: r.sign + (signAlarm(d) ? 1 : 0),
            t: r.t + (tAlarm(d) ? 1 : 0),
          };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, rates: r };
        }
        return { ...st, rates: r };
      },
      progress: (st) => (st.rates ? st.rates.done / WORLDS : 0),
    },
  ],
};
