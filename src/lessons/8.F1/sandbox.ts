/**
 * Lekcja 8.F1 — piaskownica: pary ze świata Stacji (siła i kształt zależności, liczba sesji, sesja-bot),
 * odczyty testu Pearsona na żywo, akcje „Tasuj” (p z tasowań, porcjami) i „1 000 światów” (odsetek alarmów).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { binCounts, linearScale } from '../../engine/scales';
import { flatCamera, valueAxis } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { pearson } from '../../stats/describe';
import { pearsonTest, type TestResult } from '../../stats/htest';
import type { PairShape } from '../../world';
import { ALPHA, LEVEL, N, STREAM_SANDBOX, STREAM_WORLDS, drawPairs, rCrit, rNullPdf, type Data, type PairSettings } from './model';
import { niceDomain, scatter } from './scene';

const N_VALUES = [6, 8, 12, 20, 30, 50, 100, 200, 500, 1000, 2000];
const SHUFFLES = [1000, 2000, 5000, 10000, 20000];
const WORLDS = 1000;
const WORLD_CHUNK = 50;
const WORK_PER_YIELD = 200_000;
const STREAM_SHUFFLE = 7;
const BINS = 40;

interface SandboxState {
  s: PairSettings;
  shuffles: number;
  data: Data;
  res: TestResult;
  perm: { done: number; extreme: number; values: Float64Array } | null;
  worlds: { done: number; alarms: number } | null;
}

function settings(env: Env): { s: PairSettings; shuffles: number } {
  const p = env.params;
  return { s: { strength: Number(p.sila), n: Number(p.n), shape: String(p.ksztalt) as PairShape, bot: Number(p.bot) }, shuffles: Number(p.tasowania) };
}

const nTotal = (st: SandboxState): number => st.data.x.length;

function histogram(st: SandboxState): ActorSpec[] {
  const band = { x0: 1.6, x1: 10.8, y0: -9, y1: 3 };
  const axisY = band.y0 + 0.9;
  const sx = linearScale([-1, 1], [band.x0, band.x1]);
  const n = nTotal(st);
  const peak = rNullPdf(0, n);
  const counts = st.perm ? binCounts(st.perm.values, { min: -1, max: 1, bins: BINS, count: st.perm.done }) : new Array<number>(BINS).fill(0);
  const binW = 2 / BINS;
  const k = Math.max(1, st.perm?.done ?? 1);
  const maxDens = Math.max(peak, ...counts.map((c) => c / (k * binW)));
  const h = (d: number): number => (d / maxDens) * (band.y1 - 1.9 - axisY);
  const r = st.res.statistic;
  const items: BlockItem[] = counts.map((c, i) => {
    const mid = -1 + (i + 0.5) * binW;
    const hh = Math.max(h(c / (k * binW)), 0.001);
    return { key: `h${i}`, pos: [sx(mid), axisY + hh / 2, 0], size: [(sx(1) - sx(-1)) / BINS * 0.9, hh, 0.02], color: Math.abs(mid) >= Math.abs(r) ? 'orangeSoft' : 'blueSoft', opacity: c > 0 ? 0.85 : 0, tags: ['symulacja'] };
  });
  const curve = Array.from({ length: 121 }, (_, i) => {
    const v = -1 + (2 * i) / 120;
    return [sx(v), axisY + h(rNullPdf(v, n)), 0.01] as [number, number, number];
  });
  const markX = Number.isFinite(r) ? sx(r) : sx(0);
  const labels: LabelItem[] = [
    { key: 'title', pos: [band.x0, band.y1, 0], text: 'świat bez związku: r z tasowań', style: 'title', anchor: 'left', keepLit: true },
    { key: 'r', pos: [markX, band.y1 - 1.45, 0], text: `r = ${fmtFixed(r, 3)}`, style: 'value', color: 'accent', anchor: markX > (band.x0 + band.x1) / 2 ? 'right' : 'left' },
    { key: 'count', pos: [band.x0, band.y1 - 0.7, 0], text: st.perm ? fmtCount(st.perm.done, 'tasowanie', 'tasowania', 'tasowań') : 'kliknij „Tasuj”', style: 'muted', anchor: 'left' },
  ];
  return [
    valueAxis('pias-hist-os', [-1, 1], band.x0, band.x1, axisY, 'korelacja r', (v) => fmtNum(v, 1), 5),
    { kind: 'blocks', id: 'pias-hist', shape: 'box', items },
    { kind: 'lines', id: 'pias-krzywa', series: [{ key: 'null', points: curve, color: 'ink', width: 2 }, { key: 'obs', points: [[markX, axisY, 0.02], [markX, band.y1 - 1.7, 0.02]], color: 'accent', width: 3 }] },
    { kind: 'labels', id: 'pias-hist-podpisy', items: labels },
  ];
}

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe sesje ze świata Stacji (nie te ${fmtInt(N)} z kroków). Ustaw siłę i kształt zależności, liczbę sesji i sesję-bota (dodatkowa sesja daleko od chmury). „Tasuj” liczy p z tasowań, „${fmtInt(WORLDS)} światów” — jak często test alarmuje przy tych ustawieniach. Przy sile 0 albo kształcie „brak” to odsetek fałszywych alarmów. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'sila', label: 'siła zależności', help: 'przy kształcie „prosta” to prawdziwa korelacja', kind: 'slider', default: 0.6, min: -0.9, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'ksztalt', label: 'kształt zależności', kind: 'choice', default: 'linear', options: [{ value: 'linear', label: 'prosta' }, { value: 'curvedIncreasing', label: 'krzywa rosnąca' }, { value: 'uShape', label: 'U' }, { value: 'none', label: 'brak' }] },
    { id: 'bot', label: 'sesja-bot: odległość (odchylenia)', help: '0 = bez bota', kind: 'slider', default: 0, min: 0, max: 8, step: 1, format: (v) => fmtInt(v) },
    { id: 'tasowania', label: 'liczba tasowań', kind: 'slider', default: 10000, values: SHUFFLES, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const { s, shuffles } = settings(env);
    const data = drawPairs(s, env.rng(STREAM_SANDBOX));
    return { s, shuffles, data, res: pearsonTest(data.x, data.y), perm: null, worlds: null };
  },
  view: (st) => {
    const big = st.data.x.length > 100;
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [
        ...scatter({
          x: st.data.x, y: st.data.y, color: 'blue', id: 'pias',
          band: { x0: -11, x1: 0.2, y0: -9, y1: 8 },
          xDomain: niceDomain(st.data.x, 2, 12, true), yDomain: niceDomain(st.data.y, 2, 8),
          size: big ? 0.14 : 0.3, fit: true,
          label: { text: `${fmtInt(st.data.x.length)} sesji, r = ${fmtFixed(st.res.statistic, 3)}`, color: 'accent', style: 'value' },
        }),
        ...histogram(st),
      ],
      caption: st.s.bot > 0 ? 'Sesja-bot siedzi w prawym górnym rogu i ciągnie prostą za sobą.' : 'Lewa strona — sesje i prosta testu; prawa — korelacje z tasowań na tle krzywej ze wzoru.',
    };
  },
  readouts: (st) => {
    const r = st.res;
    const n = nTotal(st);
    const t = r.steps.find((x) => x.key === 't')?.value as number;
    const out: Readout[] = [
      { label: 'r', text: fmtFixed(r.statistic, 3), value: r.statistic, strong: true },
      { label: 't', text: fmtFixed(t, 2), value: t },
      { label: 'stopnie swobody', text: fmtInt(n - 2), value: n - 2 },
      { label: 'wartość p (wzór t)', text: fmtP(r.pValue), strong: true },
      { label: 'wartość p (tasowania)', text: st.perm ? `${fmtP((st.perm.extreme + 1) / (st.perm.done + 1))} (${fmtInt(st.perm.done)})` : '—' },
      { label: `granica ${fmtPct(ALPHA)} dla |r|`, text: fmtFixed(rCrit(n), 3), value: rCrit(n) },
      { label: `przedział ${fmtPct(LEVEL)} (Fisher)`, text: r.ci ? `${fmtFixed(r.ci.lower, 2)} … ${fmtFixed(r.ci.upper, 2)}` : '—' },
      { label: 'r do kwadratu', text: fmtPct(r.statistic * r.statistic, 1), value: r.statistic * r.statistic },
    ];
    if (st.worlds) out.push({ label: `alarmy w ${fmtInt(st.worlds.done)} światach`, text: fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1), value: st.worlds.alarms / Math.max(1, st.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'tasuj',
      label: 'Tasuj',
      run: function* (st, env) {
        const rng = env.rng(STREAM_SHUFFLE);
        const n = st.data.x.length;
        const mx = st.data.x.reduce((a, b) => a + b, 0) / n;
        const my = st.data.y.reduce((a, b) => a + b, 0) / n;
        const xc = Float64Array.from(st.data.x, (v) => v - mx);
        const yc = Float64Array.from(st.data.y, (v) => v - my);
        let sxx = 0;
        let syy = 0;
        for (let i = 0; i < n; i++) {
          sxx += xc[i] * xc[i];
          syy += yc[i] * yc[i];
        }
        const norm = Math.sqrt(sxx * syy);
        const obs = Math.abs(pearson(st.data.x, st.data.y)) - 1e-12;
        const values = new Float64Array(st.shuffles);
        const chunk = Math.max(1, Math.floor(WORK_PER_YIELD / n));
        let extreme = 0;
        for (let k = 0; k < st.shuffles; k++) {
          for (let i = n - 1; i > 0; i--) {
            const j = rng.int(0, i);
            const tmp = yc[i];
            yc[i] = yc[j];
            yc[j] = tmp;
          }
          let s = 0;
          for (let i = 0; i < n; i++) s += xc[i] * yc[i];
          values[k] = s / norm;
          if (Math.abs(values[k]) >= obs) extreme++;
          if ((k + 1) % chunk === 0 && k + 1 < st.shuffles) yield { ...st, perm: { done: k + 1, extreme, values: values.slice(0, k + 1) } };
        }
        return { ...st, perm: { done: st.shuffles, extreme, values } };
      },
      progress: (st) => (st.perm ? st.perm.done / st.shuffles : 0),
    },
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        const crit = rCrit(st.data.x.length);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawPairs(st.s, rng);
          const alarm = Math.abs(pearson(d.x, d.y)) > crit ? 1 : 0;
          w = { done: w.done + 1, alarms: w.alarms + alarm };
          if ((i + 1) % WORLD_CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
