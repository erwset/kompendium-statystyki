/**
 * Lekcja 8.G6 — piaskownica: nowy szereg ze świata Stacji (skok albo trend, druga zmiana, szum z pamięcią);
 * odczyty CUSUM (wierzchołek, miara, p z tasowań i z rozkładu granicznego), Pettitta (K, dzień, p) i różnica średnich;
 * akcje „1 000 szeregów bez zmiany” (fałszywe alarmy) i „1 000 szeregów z tą zmianą” (moc i rozrzut wskazanej daty).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { flatCamera, type Band } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { median } from '../../stats/describe';
import { cusumTest } from '../../stats/htest';
import {
  ACTION_CHUNK,
  ACTION_WORLDS,
  ALPHA,
  DATE_LEVEL,
  NEAR_DAYS,
  DIGITS_GROUP,
  DIGITS_P,
  DIGITS_SUM,
  N_DAYS,
  WORLD,
  dateRange,
  emptySummary,
  mergeSummary,
  numbersOf,
  runWorlds,
  shareNear,
  worldSeries,
  type WorldSettings,
  type WorldsSummary,
} from './model';
import { dayAxis, dayX, fmtPv, pathSeries, seriesActors, sumDomain, valueAxisY } from './scene';

const N_VALUES = [20, 30, 40, 60, 80, 100, 150, 200];
const WORLDS = ACTION_WORLDS;
const CHUNK = ACTION_CHUNK;
const SHUFFLES = 2000;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;
const STREAM_SHUFFLE = 5;
const TOP_S: Band = { x0: -8, x1: 11, y0: 2.2, y1: 8.6 };
const BOT_S: Band = { x0: -8, x1: 11, y0: -7.6, y1: -1.6 };

interface State {
  s: WorldSettings;
  xs: number[];
  pShuffle: number;
  worlds: { kind: 'bez' | 'z'; sum: WorldsSummary } | null;
}

function settings(env: Env): WorldSettings {
  const p = env.params;
  const n = Number(p.n);
  const second = p.second === true;
  return {
    ...WORLD,
    n,
    lastBefore: Math.max(1, Math.min(n - 1, Math.round((n * Number(p.at)) / 100))),
    step: Number(p.step),
    noise: Number(p.noise),
    memory: Number(p.memory),
    trend: p.trend === true,
    secondAfter: second ? Math.max(1, Math.min(n - 1, Math.round((n * Number(p.at2)) / 100))) : null,
    secondStep: second ? Number(p.step2) : 0,
  };
}

const rate = (k: number, w: WorldsSummary): number => k / Math.max(1, w.worlds);

function worldsText(st: State): string {
  if (!st.worlds) return `${fmtInt(WORLDS)} szeregów`; // podpis ukryty (krycie 0), ale niepusty
  const w = st.worlds.sum;
  const head = `${fmtInt(w.worlds)} szeregów: alarmy Pettitta ${fmtPct(rate(w.alarmsPett, w), 1)}`;
  if (st.worlds.kind === 'bez') return head;
  const r = dateRange(w.counts);
  return `${head}; ${fmtPct(DATE_LEVEL)} wskazań: dni ${fmtInt(r.lo)}–${fmtInt(r.hi)}`;
}

/** Odczyt wartości p tym samym zapisem co kroki („0,00066”, „< 0,00001” — wtedy bez liczby, bo napis nie jest wartością). */
export function pReadout(label: string, p: number, strong = false): Readout {
  const r: Readout = { label, text: fmtPv(p), strong };
  return p < 0.00001 ? r : { ...r, value: p };
}

export const sandbox: Demo<State> = {
  intro: `Piaskownica losuje nowy szereg ze świata Stacji (nie dane z kroków); inne losowanie — pole „Ziarno” pod sceną. Ustaw wielkość skoku na 0 i patrz: wierzchołek i wskazany dzień są dalej, tylko p rośnie. Włącz pamięć szumu i sprawdź akcją „${fmtInt(WORLDS)} szeregów bez zmiany”, jak często test alarmuje bez powodu. Włącz trend zamiast skoku i uruchom „${fmtInt(WORLDS)} szeregów z tą zmianą”: test często alarmuje, choć skoku nie ma.`,
  params: [
    { id: 'n', label: 'liczba dni', kind: 'slider', default: N_DAYS, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'at', label: 'dzień zmiany (% długości)', kind: 'slider', default: 65, min: 40, max: 90, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'step', label: 'wielkość skoku (ms)', kind: 'slider', default: WORLD.step, min: -2, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'noise', label: 'szum dnia (ms)', kind: 'slider', default: WORLD.noise, min: 0.2, max: 1.5, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'memory', label: 'pamięć szumu', kind: 'slider', default: 0, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1), help: 'Korelacja szumu dwóch sąsiednich dni.' },
    { id: 'trend', label: 'trend zamiast skoku', kind: 'toggle', default: false, help: 'Ta sama łączna zmiana rozłożona równo na cały okres.' },
    { id: 'second', label: 'druga zmiana', kind: 'toggle', default: false },
    { id: 'at2', label: 'dzień drugiej zmiany (% długości)', kind: 'slider', default: 85, min: 50, max: 95, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'step2', label: 'wielkość drugiej zmiany (ms)', kind: 'slider', default: 1, min: -2, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
  ],
  init: (env) => {
    const s = settings(env);
    const xs = worldSeries(s, env.rng(STREAM_SANDBOX));
    return { s, xs, pShuffle: cusumTest(xs, { rng: env.rng(STREAM_SHUFFLE), resamples: SHUFFLES }).pValue, worlds: null };
  },
  view: (st) => {
    const nb = numbersOf(st.xs);
    const n = st.xs.length;
    const lo = Math.floor(Math.min(...st.xs) - 0.3);
    const hi = Math.ceil(Math.max(...st.xs) + 0.3);
    const top = seriesActors({ id: 'pias', values: st.xs, band: TOP_S, domain: [lo, hi], yTitle: 'czas klatki (ms)', xTitle: 'dzień', dot: n > 80 ? 0.1 : 0.17 });
    const x = dayX(BOT_S, n);
    const dom = sumDomain([nb.path]);
    const yS = (v: number): number => BOT_S.y0 + ((v - dom[0]) / (dom[1] - dom[0])) * (BOT_S.y1 - BOT_S.y0);
    const cut = x(nb.peakDay - 0.5);
    const labels: LabelItem[] = [
      // nad punktem także przy wierzchołku w dół (pod nim stoją podpisy osi dni)
      { key: 'szczyt', pos: [x(nb.peakDay - 1), yS(nb.path[nb.peakDay - 1]) + 0.15, 0.05], text: `${fmtFixed(nb.path[nb.peakDay - 1], DIGITS_SUM)} po dniu ${fmtInt(nb.peakDay)}`, style: 'value', color: 'accent', anchor: 'bottom' },
      { key: 'w', pos: [TOP_S.x1, TOP_S.y1 + 1.1, 0], text: worldsText(st), style: 'muted', anchor: 'right', opacity: st.worlds ? 1 : 0 },
    ];
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [
        ...top.actors,
        dayAxis('pias-dol-x', BOT_S, n, 'dzień'),
        valueAxisY('pias-dol-y', BOT_S, dom, 'suma skumulowana (ms)', 0),
        {
          kind: 'lines',
          id: 'pias-suma',
          series: [
            pathSeries('suma', nb.path, x, yS, 'ink', { width: 3, tags: ['suma'] }),
            { key: 'zero', points: [[BOT_S.x0, yS(0), -0.01], [BOT_S.x1, yS(0), -0.01]], color: 'grid', width: 1 },
            { key: 'zmiana', points: [[cut, BOT_S.y0, 0.02], [cut, TOP_S.y1, 0.02]], color: 'accent', width: 2, opacity: 0.8, tags: ['zmiana'] },
          ],
        },
        { kind: 'labels', id: 'pias-podpisy', items: labels },
      ],
      caption: 'Górny wykres: szereg; dolny: suma skumulowana z wierzchołkiem (accent).',
    };
  },
  readouts: (st) => {
    const nb = numbersOf(st.xs);
    const out: Readout[] = [
      { label: 'wierzchołek sumy (dzień)', text: `${fmtFixed(nb.path[nb.peakDay - 1], DIGITS_SUM)} (${fmtInt(nb.peakDay)})`, value: nb.peak },
      { label: 'miara CUSUM', text: fmtFixed(nb.stat, 2), value: nb.stat, strong: true },
      { label: `p CUSUM z ${fmtInt(SHUFFLES)} tasowań`, text: fmtFixed(st.pShuffle, DIGITS_P), value: st.pShuffle },
      pReadout('p CUSUM z rozkładu granicznego', nb.pKolm),
      { label: 'K Pettitta (dzień)', text: `${fmtInt(nb.K)} (${fmtInt(nb.pettDay)})`, value: nb.K },
      pReadout('p Pettitta', nb.pPett, true),
      { label: 'średnia po − średnia przed (ms)', text: fmtFixed(nb.split.diff, DIGITS_GROUP), value: nb.split.diff },
    ];
    if (st.worlds) {
      const w = st.worlds.sum;
      out.push({ label: `alarm Pettitta (p < ${fmtNum(ALPHA)})`, text: fmtPct(rate(w.alarmsPett, w), 1), value: rate(w.alarmsPett, w) });
      out.push({ label: 'alarm CUSUM (rozkład graniczny)', text: fmtPct(rate(w.alarmsCusum, w), 1), value: rate(w.alarmsCusum, w) });
      if (st.worlds.kind === 'bez') out.push({ label: 'mediana p Pettitta', text: fmtFixed(median(w.pValues), 2), value: median(w.pValues) });
      else {
        const truth = st.s.trend ? null : st.s.lastBefore;
        const near = truth === null ? 0 : shareNear(w.counts, truth, NEAR_DAYS);
        if (truth !== null) out.push({ label: `wskazany dzień najwyżej ${fmtCount(NEAR_DAYS, 'dzień', 'dni', 'dni')} od prawdziwego`, text: fmtPct(near, 1), value: near });
      }
    }
    return out;
  },
  actions: [
    {
      id: 'bez',
      label: `${fmtInt(WORLDS)} szeregów bez zmiany`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        const s: WorldSettings = { ...st.s, step: 0, secondAfter: null, secondStep: 0 };
        let sum = emptySummary(s.n);
        while (sum.worlds < WORLDS) {
          sum = mergeSummary(sum, runWorlds(s, rng, CHUNK));
          if (sum.worlds < WORLDS) yield { ...st, worlds: { kind: 'bez', sum } };
        }
        return { ...st, worlds: { kind: 'bez', sum } };
      },
      progress: (st) => (st.worlds?.kind === 'bez' ? st.worlds.sum.worlds / WORLDS : 0),
    },
    {
      id: 'z',
      label: `${fmtInt(WORLDS)} szeregów z tą zmianą`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS + 1);
        let sum = emptySummary(st.s.n);
        while (sum.worlds < WORLDS) {
          sum = mergeSummary(sum, runWorlds(st.s, rng, CHUNK));
          if (sum.worlds < WORLDS) yield { ...st, worlds: { kind: 'z', sum } };
        }
        return { ...st, worlds: { kind: 'z', sum } };
      },
      progress: (st) => (st.worlds?.kind === 'z' ? st.worlds.sum.worlds / WORLDS : 0),
    },
  ],
};
