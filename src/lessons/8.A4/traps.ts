/**
 * Lekcja 8.A4 — pułapki: (1) „Wilcoxon to test mediany, więc nadaje się do czasów z długim ogonem”,
 * (2) „Wilcoxon wyszedł istotny, więc średnia wzrosła o tyle, ile pokazuje”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { dotRows, flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import { oneSampleTTest, wilcoxonSignedRank } from '../../stats/htest';
import {
  ALPHA,
  DEVIATIONS,
  OUTLIER_BIG_MS,
  REFERENCE_MS,
  TAIL_MEDIAN_S,
  TAIL_N,
  TAIL_SIGMAS,
  drawLoads,
  lessonData,
  meanOf,
  medianOf,
  pseudomedian,
  rankSums,
  tailRates,
  withOutlier,
} from './model';
import { topBand } from './scene';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const BAND = { x0: -10, x1: 10, y0: -1.6, y1: 6.2 };
const NORM_LABEL = `norma ${fmtNum(REFERENCE_MS, 1)} ms`;

// ───────────────────────────── pułapka 1: długi ogon ─────────────────────────────

const T1_WORLDS = 1000;
const T1_CHUNK = 100;
const T1_N_VALUES = [20, 50, TAIL_N, 300];
const T1_RAW: [number, number] = [0, 15];
const T1_LOG: [number, number] = [-3, 3];
const STREAM_LOADS = 11;
const STREAM_T1_WORLDS = 12;

interface TailState {
  n: number;
  sigma: number;
  log: boolean;
  loads: number[];
  worlds: { done: number; raw: number; log: number } | null;
}

const shown = (s: TailState): number[] => (s.log ? s.loads.map((x) => Math.log(x / TAIL_MEDIAN_S)) : s.loads);
const deviationsOf = (s: TailState): number[] => (s.log ? shown(s) : s.loads.map((x) => x - TAIL_MEDIAN_S));

const tailDemo: Demo<TailState> = {
  intro: `Świat, w którym mediana czasu ładowania wynosi dokładnie normę (${fmtNum(TAIL_MEDIAN_S, 1)} s), więc efektu nie ma. Wybierz liczbę sesji i długość ogona (rozrzut logarytmu czasu), potem puść ${fmtInt(T1_WORLDS)} światów: raz na surowych czasach, raz z przełącznikiem „najpierw logarytm”.`,
  params: [
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: TAIL_N, values: T1_N_VALUES, format: (v) => fmtInt(v) },
    { id: 'sigma', label: 'rozrzut logarytmu czasu (długość ogona)', kind: 'slider', default: 0.5, values: [...TAIL_SIGMAS], format: (v) => fmtNum(v, 1) },
    { id: 'log', label: 'najpierw logarytm', kind: 'toggle', default: false },
  ],
  init: (env: Env) => {
    const n = Number(env.params.n);
    const sigma = Number(env.params.sigma);
    return { n, sigma, log: env.params.log === true, loads: drawLoads(env.rng(STREAM_LOADS), n, sigma), worlds: null };
  },
  view: (s) => {
    const domain = s.log ? T1_LOG : T1_RAW;
    const clip = (v: number): number => Math.min(domain[1], Math.max(domain[0], v));
    const rows = dotRows({
      id: 'p1',
      groups: [{ values: shown(s).map(clip), color: 'orange', name: s.log ? 'logarytm (czas / norma)' : 'czasy ładowania' }],
      domain,
      band: BAND,
      axisTitle: s.log ? 'logarytm naturalny z (czas / norma)' : 'czas ładowania (s)',
    });
    const nx = rows.x(s.log ? 0 : TAIL_MEDIAN_S);
    const outside = shown(s).filter((v) => v < domain[0] || v > domain[1]).length;
    const labels: LabelItem[] = [{ key: 'norma', pos: [nx, BAND.y1 + 0.3, 0], text: s.log ? 'norma (logarytm = 0)' : `norma ${fmtNum(TAIL_MEDIAN_S, 1)} s`, style: 'normal', anchor: 'center' }];
    if (outside > 0) labels.push({ key: 'poza', pos: [BAND.x1, BAND.y1 - 0.2, 0], text: `poza osią (przy brzegu): ${fmtInt(outside)}`, style: 'muted', anchor: 'right' });
    if (s.worlds) {
      const w = s.worlds;
      labels.push({ key: 'w', pos: [BAND.x0, BAND.y0 - 1.4, 0], text: `${fmtInt(w.done)} światów: alarmy na surowych czasach ${fmtPct(w.raw / Math.max(1, w.done), 1)}, po logarytmie ${fmtPct(w.log / Math.max(1, w.done), 1)}`, style: 'value', anchor: 'left' });
    }
    return {
      camera: CAM,
      actors: [
        ...rows.actors,
        { kind: 'lines', id: 'p1-norma', series: [{ key: 'n', points: [[nx, rows.axisY, 0.01], [nx, BAND.y1, 0.01]], color: 'ink', dashed: true, width: 2 }] },
        { kind: 'labels', id: 'p1-labels', items: labels },
      ],
      caption: 'Jeden świat bez efektu; długie czasy ucięte na brzegu osi.',
    };
  },
  readouts: (s) => {
    const r = wilcoxonSignedRank(deviationsOf(s), 0);
    const out: Readout[] = [
      { label: 'wartość p Wilcoxona (ten świat)', text: fmtP(r.pValue), value: r.pValue },
      { label: s.log ? 'pseudomediana (logarytm)' : 'pseudomediana (s ponad normą)', text: fmtFixed(pseudomedian(deviationsOf(s)), 2), value: pseudomedian(deviationsOf(s)) },
    ];
    if (s.worlds) {
      const w = s.worlds;
      out.push(
        { label: 'odsetek fałszywych alarmów, surowe czasy', text: fmtPct(w.raw / Math.max(1, w.done), 1), value: w.raw / Math.max(1, w.done), strong: !s.log },
        { label: 'odsetek fałszywych alarmów, po logarytmie', text: fmtPct(w.log / Math.max(1, w.done), 1), value: w.log / Math.max(1, w.done), strong: s.log },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(T1_WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_T1_WORLDS);
        let w = { done: 0, raw: 0, log: 0 };
        for (let i = 0; i < T1_WORLDS; i += T1_CHUNK) {
          const part = tailRates(rng, s.n, [s.sigma], T1_CHUNK);
          w = { done: w.done + T1_CHUNK, raw: w.raw + Math.round(part.raw[0] * T1_CHUNK), log: w.log + Math.round(part.log * T1_CHUNK) };
          if (i + T1_CHUNK < T1_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / T1_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: średnia ≠ wynik testu ─────────────────────────────

interface BigState {
  big: boolean;
  devs: number[];
}

const bigDemo: Demo<BigState> = {
  intro: `Dane z lekcji. Przełącznik zamienia największe odchylenie (${fmtFixed(Math.max(...DEVIATIONS), 1)} ms) na ${fmtInt(OUTLIER_BIG_MS)} ms. Patrz, co robią: średnia, pseudomediana, wartość p Wilcoxona i wartość p testu t.`,
  params: [{ id: 'wielka', label: `największe odchylenie: ${fmtFixed(Math.max(...DEVIATIONS), 1)} → ${fmtInt(OUTLIER_BIG_MS)} ms`, kind: 'toggle', default: false }],
  init: (env) => {
    const big = env.params.wielka === true;
    const devs = lessonData().deviations;
    return { big, devs: big ? withOutlier(devs, OUTLIER_BIG_MS) : devs };
  },
  view: (s) => ({
    camera: CAM,
    actors: topBand(s.devs, NORM_LABEL, { marks: true, band: BAND, id: 'p2' }),
    caption: 'Odchylenia sesji od normy; kreska ciągła to pseudomediana, przerywana — średnia.',
  }),
  readouts: (s) => {
    const w = wilcoxonSignedRank(s.devs, 0);
    const tt = oneSampleTTest(s.devs, 0);
    const mean = meanOf(s.devs);
    return [
      { label: 'średnia', text: `${fmtFixed(mean, 2)} ms`, value: mean, strong: true },
      { label: 'mediana', text: `${fmtFixed(medianOf(s.devs), 2)} ms`, value: medianOf(s.devs) },
      { label: 'pseudomediana', text: `${fmtFixed(pseudomedian(s.devs), 2)} ms`, value: pseudomedian(s.devs), strong: true },
      { label: 'suma rang ujemnych', text: fmtNum(rankSums(s.devs).wMinus, 0), value: rankSums(s.devs).wMinus },
      { label: 'wartość p: Wilcoxon', text: fmtP(w.pValue), value: w.pValue, strong: true },
      { label: 'wartość p: test t', text: fmtP(tt.pValue), value: tt.pValue },
    ];
  },
};

const lessonMean = meanOf(DEVIATIONS);
const outlierShare = Math.max(...DEVIATIONS) / DEVIATIONS.length;

export const traps: Trap[] = [
  {
    id: '8.A4-t1',
    title: 'Wilcoxon to test mediany, więc nadaje się do czasów z długim ogonem',
    claim: '„Test Wilcoxona jest nieparametryczny, więc pyta o medianę i poradzi sobie z czasami ładowania, które mają długi ogon.”',
    body: `Kusi, bo test nie żąda dzwonu. Ale test Wilcoxona rangowanych znaków pyta o [[pseudomediana|pseudomedianę]], a ta pokrywa się z medianą tylko wtedy, gdy odchylenia są symetryczne. Przy długim ogonie w prawo pseudomediana leży nad medianą: nawet gdy mediana jest dokładnie równa normie, test widzi „przesunięcie” i alarmuje za często — tym częściej, im dłuższy ogon i im więcej sesji. Po zlogarytmowaniu czasów ogon znika, odchylenia stają się symetryczne i odsetek fałszywych alarmów wraca do ok. ${fmtPct(ALPHA)} (zob. 3.20).`,
    watch: `Ustaw ${fmtInt(TAIL_N)} sesji i puść ${fmtInt(T1_WORLDS)} światów dla kilku długości ogona, a potem to samo z przełącznikiem „najpierw logarytm”. Zmień też liczbę sesji.`,
    demo: tailDemo,
    fix: { lessonId: '8.A3', text: 'Test znaków (nie wymaga symetrii)' },
  },
  {
    id: '8.A4-t2',
    title: 'Wilcoxon wyszedł istotny, więc średnia wzrosła o tyle, ile pokazuje',
    claim: `„Wilcoxon wyszedł istotny, więc średni czas klatki wzrósł o ${fmtFixed(lessonMean, 1)} ms.”`,
    body: `Kusi, bo średnia leży pod ręką. Test na rangach nie mówi nic o średniej: rangi pamiętają tylko kolejność odległości, a nie to, o ile jedna jest większa od drugiej. Z ${fmtFixed(lessonMean, 2)} ms średniej odchyleń aż ${fmtFixed(outlierShare, 2)} ms pochodzi od jednej sesji (${fmtFixed(Math.max(...DEVIATIONS), 1)} / ${fmtInt(DEVIATIONS.length)} = ${fmtFixed(outlierShare, 2)}). Gdy ta sesja wyniesie ${fmtInt(OUTLIER_BIG_MS)} ms zamiast ${fmtFixed(Math.max(...DEVIATIONS), 1)} ms, średnia skoczy, a wynik testu Wilcoxona i pseudomediana się nie zmienią. Raportuj pseudomedianę (albo medianę), nie średnią.`,
    watch: 'Włącz przełącznik i porównaj średnią z pseudomedianą i z wartością p Wilcoxona; wartość p testu t pokazuje, jak zachowuje się test, który wierzy wielkościom.',
    demo: bigDemo,
    fix: { lessonId: '7.5', text: 'Wielkość efektu obok wartości p' },
  },
];
