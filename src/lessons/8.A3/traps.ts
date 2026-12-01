/**
 * Lekcja 8.A3 — pułapki: (1) „norma dotyczy mediany, ale policzę test t”, (2) „sesje równe normie liczę jako minus”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { oneSampleTTest } from '../../stats/htest';
import {
  ALPHA, LOAD_SIGMA, REFERENCE_S, STREAM_TRAP, STREAM_TRAP_WORLDS, TIMES,
  countSigns, drawTimes, lognormalMean, meanShift, oneWorld, roundTo, signAlarmRate, signP, type Signs,
} from './model';
import { domainFor, legendOf, refLabel, strip } from './scene';

const CAM = flatCamera(22, 12, [0, 0, 0]);
const BAND = { x0: -10.2, x1: 10.2, y0: -3.2, y1: 4.8 };
const refS = fmtFixed(REFERENCE_S, 1);

// ───────────────────────────── pułapka 1: test t pyta o średnią ─────────────────────────────

const T1_N = [12, 30, 100];
const T1_WORLDS = 1000;
const T1_CHUNK = 50;
const MEAN_WORLD = lognormalMean(REFERENCE_S, LOAD_SIGMA);

interface TState {
  n: number;
  times: number[];
  signs: Signs;
  worlds: { done: number; sign: number; t: number } | null;
}

const tDemo: Demo<TState> = {
  intro: `Świat, w którym mediana wynosi dokładnie ${refS} s, czyli wymaganie jest spełnione. Wybierz liczbę sesji w próbie i puść ${fmtInt(T1_WORLDS)} światów: zobaczysz, jak często alarmują oba testy.`,
  params: [{ id: 'n', label: 'sesji w próbie', kind: 'slider', default: T1_N[0], values: T1_N, format: (v) => fmtInt(v) }],
  init: (env) => {
    const n = Number(env.params.n);
    const times = drawTimes(env.rng(STREAM_TRAP), n, REFERENCE_S, LOAD_SIGMA);
    return { n, times, signs: countSigns(times, REFERENCE_S), worlds: null };
  },
  view: (s) => {
    const legend = [...legendOf(s.signs), { text: `średnia świata ${fmtFixed(MEAN_WORLD, 2)} s (szara linia)`, color: 'neutral' as const }];
    const labels: LabelItem[] = [];
    if (s.worlds) {
      const done = Math.max(1, s.worlds.done);
      labels.push({ key: 't', pos: [BAND.x0, -5.2, 0], text: `test t (pyta o średnią): alarm w ${fmtPct(s.worlds.t / done, 1)} światów`, style: 'value', color: 'neutral', anchor: 'left' });
      labels.push({ key: 'sign', pos: [BAND.x0, -6.0, 0], text: `test znaków (pyta o medianę): alarm w ${fmtPct(s.worlds.sign / done, 1)} światów`, style: 'value', anchor: 'left' });
    }
    return {
      camera: CAM,
      actors: [
        ...strip({ id: 'p1', values: s.times, ref: REFERENCE_S, refLabel: `mediana świata = norma ${refS} s`, band: BAND, domain: domainFor(s.times, REFERENCE_S), axisTitle: 'czas ładowania (s)', legend, marks: [{ key: 'mean', value: MEAN_WORLD, color: 'neutral' }] }),
        { kind: 'labels', id: 'p1-worlds', items: labels },
      ],
      caption: 'Jeden świat bez efektu: mediana równa normie, średnia nieco wyżej.',
    };
  },
  readouts: (s) => {
    const t = oneSampleTTest(s.times, REFERENCE_S);
    const pSign = signP(s.signs.plus, s.signs.plus + s.signs.minus);
    const shift = meanShift(s.n, REFERENCE_S, LOAD_SIGMA, REFERENCE_S);
    const exact = signAlarmRate(s.n);
    const out: Readout[] = [
      { label: 'mediana świata', text: `${refS} s` },
      { label: 'średnia świata', text: `${fmtFixed(MEAN_WORLD, 2)} s`, value: MEAN_WORLD },
      { label: 'średnia świata nad normą (w błędach standardowych)', text: fmtFixed(shift, 2), value: shift, strong: true },
      { label: 'wartość p testu znaków (ten świat)', text: fmtP(pSign), value: pSign },
      { label: 'wartość p testu t (ten świat)', text: fmtP(t.pValue), value: t.pValue },
      { label: 'alarmy testu znaków, dokładnie (z rachunku)', text: fmtPct(exact, 1), value: exact },
    ];
    if (s.worlds) {
      const done = Math.max(1, s.worlds.done);
      out.push({ label: 'alarmy testu t w światach', text: fmtPct(s.worlds.t / done, 1), value: s.worlds.t / done, strong: true });
      out.push({ label: 'alarmy testu znaków w światach', text: fmtPct(s.worlds.sign / done, 1), value: s.worlds.sign / done });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(T1_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP_WORLDS);
        const w = { n: s.n, medianS: REFERENCE_S, sigma: LOAD_SIGMA, ref: REFERENCE_S, step: 0, tiesAsMinus: false };
        let acc = { done: 0, sign: 0, t: 0 };
        for (let i = 0; i < T1_WORLDS; i++) {
          const r = oneWorld(rng, w);
          acc = { done: acc.done + 1, sign: acc.sign + (r.sign ? 1 : 0), t: acc.t + (r.t ? 1 : 0) };
          if ((i + 1) % T1_CHUNK === 0 && i + 1 < T1_WORLDS) yield { ...s, worlds: acc };
        }
        return { ...s, worlds: acc };
      },
      progress: (s) => (s.worlds ? s.worlds.done / T1_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: remisy ─────────────────────────────

const ROUND_STEP = 0.5;
const ROUNDED = countSigns(TIMES.map((x) => roundTo(x, ROUND_STEP)), REFERENCE_S);
const P_DROPPED = signP(ROUNDED.plus, ROUNDED.plus + ROUNDED.minus);
const P_AS_MINUS = signP(ROUNDED.plus, ROUNDED.plus + ROUNDED.minus + ROUNDED.ties);

interface TieState {
  rounded: boolean;
  asMinus: boolean;
  shown: number[];
  signs: Signs;
  inTest: number;
  p: number;
}

const tieDemo: Demo<TieState> = {
  intro: `Te same ${fmtCount(TIMES.length, 'sesja', 'sesje', 'sesji')} co w krokach. Włącz zapis zaokrąglony do ${fmtNum(ROUND_STEP, 1)} s, a potem przełączaj sposób liczenia remisów.`,
  params: [
    { id: 'zaokr', label: `zapis zaokrąglony do ${fmtNum(ROUND_STEP, 1)} s`, kind: 'toggle', default: false },
    { id: 'remisy', label: 'remisy liczone jako minus', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const rounded = env.params.zaokr === true;
    const asMinus = env.params.remisy === true;
    const shown = TIMES.map((x) => (rounded ? roundTo(x, ROUND_STEP) : x));
    const signs = countSigns(shown, REFERENCE_S);
    const inTest = asMinus ? signs.plus + signs.minus + signs.ties : signs.plus + signs.minus;
    return { rounded, asMinus, shown, signs, inTest, p: signP(signs.plus, inTest) };
  },
  view: (s) => {
    const legend = legendOf(s.signs);
    if (s.asMinus && s.signs.ties > 0) legend[2] = { ...legend[2], text: `${legend[2].text}, liczone jako minus` };
    return {
      camera: CAM,
      actors: strip({ id: 'p2', values: s.shown, ref: REFERENCE_S, refLabel: refLabel(REFERENCE_S), band: BAND, domain: domainFor(s.shown, REFERENCE_S), axisTitle: 'czas ładowania (s)', legend }),
      caption: s.rounded ? 'Zapis zaokrąglony: kilka sesji ląduje dokładnie na normie.' : 'Zapis dokładny: żadna sesja nie leży dokładnie na normie.',
    };
  },
  readouts: (s) => [
    { label: 'plusy', text: fmtInt(s.signs.plus), value: s.signs.plus },
    { label: 'minusy', text: fmtInt(s.signs.minus), value: s.signs.minus },
    { label: 'remisy', text: fmtInt(s.signs.ties), value: s.signs.ties },
    { label: 'remisy w teście', text: s.signs.ties === 0 ? 'brak' : s.asMinus ? 'liczone jako minus' : 'odrzucone' },
    { label: 'sesji w teście', text: fmtInt(s.inTest), value: s.inTest },
    { label: 'wartość p testu znaków', text: fmtP(s.p), value: s.p, strong: true },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.A3-t1',
    title: 'Norma dotyczy mediany, ale policzę test t',
    claim: '„Norma dotyczy mediany, ale policzę test t, bo jest mocniejszy: wykorzystuje wszystkie liczby.”',
    body: `Test t pyta o **średnią**, a norma dotyczy mediany. Czasy ładowania mają [[długi ogon]] ([[rozkład logarytmiczno-normalny]]), który ciągnie średnią w górę: średnia = mediana × e do potęgi (połowa kwadratu rozrzutu) = ${refS} × ${fmtFixed(Math.exp((LOAD_SIGMA * LOAD_SIGMA) / 2), 3)} = ${fmtFixed(MEAN_WORLD, 2)} s (e to liczba Eulera, ok. ${fmtFixed(Math.E, 2)}; rozrzut ${fmtFixed(LOAD_SIGMA, 1)} to odchylenie w skali logarytmicznej). Przy medianie dokładnie ${refS} s wymaganie jest spełnione, a test t porównany z ${refS} s ma co wykrywać, i wykrywa tym częściej, im więcej sesji: średnia świata leży ${fmtFixed(meanShift(T1_N[0], REFERENCE_S, LOAD_SIGMA, REFERENCE_S), 2)} błędu standardowego nad normą przy ${fmtInt(T1_N[0])} sesjach, a ${fmtFixed(meanShift(T1_N[2], REFERENCE_S, LOAD_SIGMA, REFERENCE_S), 2)} przy ${fmtInt(T1_N[2])}. Test znaków pyta o to, o co chodzi w normie, więc w świecie bez efektu alarmuje nie częściej niż ${fmtPct(ALPHA)}: dokładnie w ${fmtPct(signAlarmRate(T1_N[0]), 1)} światów przy ${fmtInt(T1_N[0])} sesjach i w ${fmtPct(signAlarmRate(T1_N[2]), 1)} przy ${fmtInt(T1_N[2])}.`,
    watch: `Ustaw ${fmtInt(T1_N[2])} sesji w próbie, puść ${fmtInt(T1_WORLDS)} światów i porównaj odsetek alarmów obu testów; potem zrób to samo dla ${fmtInt(T1_N[0])} sesji.`,
    demo: tDemo,
    fix: { lessonId: '1.3', text: 'Średnia kontra mediana przy długim ogonie.' },
  },
  {
    id: '8.A3-t2',
    title: 'Sesje równe normie liczę jako minus',
    claim: '„Sesje równe normie liczę jako minus, przecież nie są powyżej.”',
    body: `Każda sesja „musi” dostać znak? Nie. Sesja równa normie nic nie mówi o kierunku, a dopisanie jej do minusów przesuwa wynik w stronę minusów: tu osłabia dowód wzrostu, a gdyby przeważały minusy, sztucznie by go wzmocniło. Zaokrąglenie czasów do ${fmtNum(ROUND_STEP, 1)} s robi takie remisy: ${fmtCount(ROUNDED.plus, 'plus', 'plusy', 'plusów')}, ${fmtCount(ROUNDED.minus, 'minus', 'minusy', 'minusów')} i ${fmtCount(ROUNDED.ties, 'remis', 'remisy', 'remisów')}. Remisy usunięte: ${fmtInt(ROUNDED.plus)} z ${fmtInt(ROUNDED.plus + ROUNDED.minus)}, p = ${fmtP(P_DROPPED)}. Remisy jako minus: ${fmtInt(ROUNDED.plus)} z ${fmtInt(ROUNDED.plus + ROUNDED.minus + ROUNDED.ties)}, p = ${fmtP(P_AS_MINUS)}. Dane te same, wniosek inny; najlepiej nie zaokrąglać czasów przed testem.`,
    watch: 'Włącz zapis zaokrąglony, potem przełączaj sposób liczenia remisów: liczba sesji w teście i wartość p się zmieniają, a dane zostają te same.',
    demo: tieDemo,
    fix: { lessonId: '8.C3', text: 'Test znaków dla par: ta sama zasada obchodzenia się z remisami.' },
  },
];
