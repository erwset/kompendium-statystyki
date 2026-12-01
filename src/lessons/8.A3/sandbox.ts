/**
 * Lekcja 8.A3 — piaskownica: dane z lekcji albo losowe (liczba sesji, prawdziwa mediana, rozrzut), wartość odniesienia,
 * zaokrąglenie zapisu i sposób liczenia remisów; odczyty testu znaków na żywo i — dla porównania — test t „średnia = norma”;
 * akcja „1 000 światów” (odsetek alarmów obu testów).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { oneSampleTTest } from '../../stats/htest';
import {
  LEVEL, LOAD_MEDIAN_S, LOAD_SIGMA, REFERENCE_S, STREAM_SANDBOX, STREAM_WORLDS, TIMES,
  countSigns, drawTimes, medianCI, medianOf, oneWorld, roundTo, signP, type Signs, type WorldSettings,
} from './model';
import { domainFor, legendOf, offScale, refLabel, strip } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
const BAND = { x0: -10.6, x1: 10.6, y0: -1.5, y1: 7.5 };
const ROUNDING = [0, 0.1, 0.5];

interface Settings {
  fromLesson: boolean;
  n: number;
  medianS: number;
  sigma: number;
  ref: number;
  step: number;
  tiesAsMinus: boolean;
}

interface SandboxState {
  s: Settings;
  shown: number[];
  signs: Signs;
  inTest: number;
  p: number;
  worlds: { done: number; sign: number; t: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return {
    fromLesson: p.zrodlo !== 'losowe',
    n: Number(p.n),
    medianS: Number(p.mediana),
    sigma: Number(p.rozrzut),
    ref: Math.round(Number(p.odniesienie) * 10) / 10,
    step: Number(p.zaokraglenie),
    tiesAsMinus: p.remisy === true,
  };
}

const worldOf = (s: Settings): WorldSettings => ({ n: s.n, medianS: s.medianS, sigma: s.sigma, ref: s.ref, step: s.step, tiesAsMinus: s.tiesAsMinus });

export const sandbox: Demo<SandboxState> = {
  intro: `Na starcie to te same ${fmtCount(TIMES.length, 'sesja', 'sesje', 'sesji')} co w krokach. Zmieniaj wartość odniesienia, zaokrąglenie zapisu i sposób liczenia remisów. „Dane losowe” zastępują sesje z lekcji losowaniem z ustawień liczby sesji, mediany i rozrzutu; „${fmtInt(WORLDS)} światów” zawsze losuje z tych ustawień. Ziarno zmienisz w polu „Ziarno” pod sceną.`,
  params: [
    { id: 'zrodlo', label: 'dane', kind: 'choice', default: 'lekcja', options: [{ value: 'lekcja', label: 'sesje z lekcji' }, { value: 'losowe', label: 'dane losowe' }] },
    { id: 'n', label: 'liczba sesji (tylko dane losowe)', kind: 'slider', default: TIMES.length, min: 5, max: 200, step: 1, format: (v) => fmtInt(v) },
    { id: 'mediana', label: 'prawdziwa mediana (s, dane losowe)', kind: 'slider', default: LOAD_MEDIAN_S, min: 2, max: 5, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'rozrzut', label: 'rozrzut w skali logarytmicznej (dane losowe)', kind: 'slider', default: LOAD_SIGMA, min: 0.1, max: 1, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'odniesienie', label: 'wartość odniesienia (s)', kind: 'slider', default: REFERENCE_S, min: 2, max: 5, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'zaokraglenie', label: 'zaokrąglenie zapisu', kind: 'choice', default: String(ROUNDING[0]), options: ROUNDING.map((v) => ({ value: String(v), label: v === 0 ? 'bez zaokrąglenia' : `do ${fmtNum(v, 1)} s` })) },
    { id: 'remisy', label: 'remisy liczone jako minus', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    const raw = s.fromLesson ? [...TIMES] : drawTimes(env.rng(STREAM_SANDBOX), s.n, s.medianS, s.sigma);
    const shown = raw.map((x) => roundTo(x, s.step));
    const signs = countSigns(shown, s.ref);
    const inTest = s.tiesAsMinus ? signs.plus + signs.minus + signs.ties : signs.plus + signs.minus;
    return { s, shown, signs, inTest, p: signP(signs.plus, inTest), worlds: null };
  },
  view: (st) => {
    const domain = domainFor(st.shown, st.s.ref);
    const legend = legendOf(st.signs);
    if (st.s.tiesAsMinus && st.signs.ties > 0) legend[2] = { ...legend[2], text: `${legend[2].text}, liczone jako minus` };
    const labels: LabelItem[] = [];
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      labels.push({ key: 'worlds', pos: [BAND.x0, -5.2, 0], text: `${fmtInt(st.worlds.done)} światów: test znaków alarmuje w ${fmtPct(st.worlds.sign / done, 1)}`, style: 'value', anchor: 'left' });
      labels.push({ key: 'student', pos: [BAND.x0, -6.0, 0], text: `test t (pyta o średnią): ${fmtPct(st.worlds.t / done, 1)}`, style: 'muted', color: 'neutral', anchor: 'left' });
    }
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [
        ...strip({ id: 'pias', values: st.shown, ref: st.s.ref, refLabel: refLabel(st.s.ref), band: BAND, domain, axisTitle: 'czas ładowania (s)', legend }),
        { kind: 'labels', id: 'pias-worlds', items: labels },
      ],
      caption: 'Sesje na osi czasu ładowania: pomarańczowe powyżej wartości odniesienia, niebieskie poniżej.',
    };
  },
  readouts: (st) => {
    const med = medianOf(st.shown);
    const ci = medianCI(st.shown, LEVEL);
    const t = oneSampleTTest(st.shown, st.s.ref);
    const off = offScale(st.shown, domainFor(st.shown, st.s.ref));
    const out: Readout[] = [
      { label: 'plusy (powyżej normy)', text: fmtInt(st.signs.plus), value: st.signs.plus, tag: 'plus' },
      { label: 'minusy (poniżej normy)', text: fmtInt(st.signs.minus), value: st.signs.minus, tag: 'minus' },
      { label: 'remisy (równe normie)', text: fmtInt(st.signs.ties), value: st.signs.ties },
      { label: 'remisy w teście', text: st.signs.ties === 0 ? 'brak' : st.s.tiesAsMinus ? 'liczone jako minus' : 'odrzucone' },
      { label: 'sesji w teście', text: fmtInt(st.inTest), value: st.inTest },
      { label: 'wartość p testu znaków', text: fmtP(st.p), value: st.p, strong: true },
      { label: 'mediana z próby', text: `${fmtFixed(med, 1)} s`, value: med },
      { label: `przedział ${fmtInt(LEVEL * 100)}% z pozycji`, text: Number.isNaN(ci.lower) || Number.isNaN(ci.upper) ? 'brak: za mało sesji' : `${fmtFixed(ci.lower, 1)} … ${fmtFixed(ci.upper, 1)} s` },
      { label: 'wartość p testu t (pyta o średnią)', text: Number.isFinite(t.pValue) ? fmtP(t.pValue) : '—', ...(Number.isFinite(t.pValue) ? { value: t.pValue } : {}) },
    ];
    if (off > 0) out.push({ label: 'sesje poza osią (narysowane na brzegu)', text: fmtInt(off), value: off });
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      out.push({ label: 'alarmy testu znaków w światach', text: fmtPct(st.worlds.sign / done, 1), value: st.worlds.sign / done, strong: true });
      out.push({ label: 'alarmy testu t w światach', text: fmtPct(st.worlds.t / done, 1), value: st.worlds.t / done });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        const w = worldOf(st.s);
        let acc = { done: 0, sign: 0, t: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const r = oneWorld(rng, w);
          acc = { done: acc.done + 1, sign: acc.sign + (r.sign ? 1 : 0), t: acc.t + (r.t ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: acc };
        }
        return { ...st, worlds: acc };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
