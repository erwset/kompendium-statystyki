/**
 * Lekcja 8.F3 — piaskownica: sesje wzdłuż Tunelu (kształt i siła zależności, liczba sesji, sesje na gracza),
 * wybór miary związku, akcje: „Tasuj” (p z tasowań, porcjami), „1 000 światów bez związku” (odsetek alarmów wybranej miary)
 * i „1 000 światów, najlepsza z 4 miar” (pułapka 1).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { binCounts, linearScale } from '../../engine/scales';
import { flatCamera, valueAxis } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { mean, percentile } from '../../stats/describe';
import {
  ALPHA, BEST_OF, LEVEL, N, SEGMENTS, STREAM_SANDBOX, STREAM_SB_SHUFFLE, STREAM_TRAP1, STREAM_WORLDS, TRAP_CHUNK, TRAP_WORLDS, addTrapWorld, atLeast, drawSandbox, formulaP, measureOf,
  nullMeanEta, shuffleInPlace, trapWorldPs, twoSided, type Data, type MeasureId, type SandboxSettings, type Shape, type TrapCounts,
} from './model';
import { plot } from './scene';

const N_VALUES = [10, 15, 25, 40, 60, 100, 150, 200];
const M_VALUES = [1, 2, 5, 10, 20];
const SHUFFLES = [1000, 2000, 5000, 10000, 20000];
const WORLDS = 1000;
const WORLD_CHUNK = 25;
const WORK_PER_YIELD = 400_000;
const MED_SHUFFLES = 199;
const BINS = 40;

const MEASURE_NAMES: Record<MeasureId, string> = {
  r: 'r (Pearson)',
  abs: '|r|',
  rho: 'rho (Spearman)',
  tau: 'tau (Kendall)',
  eta: 'eta kwadrat po odcinkach',
  med: 'mediany: środek − brzegi',
};

interface SandboxState {
  s: SandboxSettings;
  shuffles: number;
  data: Data;
  value: number;
  pFormula: number | null;
  perm: { done: number; extreme: number; values: Float64Array } | null;
  worlds: { done: number; alarms: number } | null;
  best: TrapCounts | null;
}

function settings(env: Env): { s: SandboxSettings; shuffles: number } {
  const p = env.params;
  return {
    s: { shape: String(p.ksztalt) as Shape, strength: Number(p.sila), n: Number(p.n), measure: String(p.miara) as MeasureId, k: Number(p.k), m: Number(p.m) },
    shuffles: Number(p.tasowania),
  };
}

const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const PLOT_RECT = { x0: -8.6, x1: 0.4, axisY: -4.2, top: 4.6 };
const HIST = { x0: 2.4, x1: 11, axisY: -4.2, top: 3.4 };

function domainOf(st: SandboxState): [number, number] {
  const id = st.s.measure;
  if (id === 'r' || id === 'rho' || id === 'tau') return [-1, 1];
  if (id === 'abs' || id === 'eta') return [0, 1];
  let m = Math.abs(st.value);
  if (st.perm) for (let i = 0; i < st.perm.done; i++) m = Math.max(m, Math.abs(st.perm.values[i]));
  const half = Math.max(1, Math.ceil(m));
  return [-half, half];
}

function histogram(st: SandboxState): ActorSpec[] {
  const dom = domainOf(st);
  const sx = linearScale(dom, [HIST.x0, HIST.x1]);
  const counts = st.perm ? binCounts(st.perm.values, { min: dom[0], max: dom[1], bins: BINS, count: st.perm.done }) : new Array<number>(BINS).fill(0);
  const peak = Math.max(1, ...counts);
  const w = (HIST.x1 - HIST.x0) / BINS;
  const items: BlockItem[] = counts.map((c, i) => {
    const mid = dom[0] + ((i + 0.5) * (dom[1] - dom[0])) / BINS;
    const hh = Math.max(((HIST.top - HIST.axisY) * c) / peak, 0.001);
    return { key: `h${i}`, pos: [HIST.x0 + (i + 0.5) * w, HIST.axisY + hh / 2, 0], size: [w * 0.9, hh, 0.02], color: atLeast(st.s.measure, mid, st.value) ? 'orangeSoft' : 'blueSoft', opacity: c > 0 ? 0.85 : 0, tags: ['symulacja'] };
  });
  const ox = sx(Math.min(dom[1], Math.max(dom[0], st.value)));
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [HIST.x0, HIST.top + 1.9, 0], text: 'miara z tasowań', style: 'title', anchor: 'left', keepLit: true },
    { key: 'licz', pos: [HIST.x1, HIST.top + 1.15, 0], text: st.perm ? fmtCount(st.perm.done, 'tasowanie', 'tasowania', 'tasowań') : 'kliknij „Tasuj”', style: 'muted', anchor: 'right' },
    { key: 'obs', pos: [ox, HIST.top + 0.35, 0], text: fmtFixed(st.value, 3), style: 'value', color: 'accent', anchor: ox > (HIST.x0 + HIST.x1) / 2 ? 'right' : 'left' },
  ];
  return [
    valueAxis('pias-hist-os', dom, HIST.x0, HIST.x1, HIST.axisY, MEASURE_NAMES[st.s.measure], (v) => fmtNum(v, 1), 5),
    { kind: 'blocks', id: 'pias-hist', shape: 'box', items },
    { kind: 'lines', id: 'pias-wynik', series: [{ key: 'obs', points: [[ox, HIST.axisY, 0.02], [ox, HIST.top, 0.02]], color: 'accent', width: 3 }] },
    { kind: 'labels', id: 'pias-hist-podpisy', items: labels },
  ];
}

function yDomain(ys: readonly number[]): [number, number] {
  const lo = Math.floor(Math.min(...ys) / 2) * 2;
  return [lo, Math.max(Math.ceil(Math.max(...ys) / 2) * 2, lo + 8)];
}

const nullP = (st: SandboxState): number | null => (st.perm ? (st.perm.extreme + 1) / (st.perm.done + 1) : null);

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe sesje (nie te ${fmtInt(N)} z kroków). Ustaw kształt i siłę zależności, liczbę sesji i to, ile sesji ma jeden gracz (sesje gracza mają wspólne miejsce i wspólny sprzęt). Wybierz miarę — najlepiej zanim spojrzysz na wykres. „Tasuj” liczy p z tasowań; „${fmtInt(WORLDS)} światów bez związku” — jak często wybrana miara alarmuje, gdy pozycja nie ma znaczenia. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'ksztalt', label: 'kształt zależności', kind: 'choice', default: 'garb', options: [{ value: 'brak', label: 'brak' }, { value: 'prosta', label: 'prosta' }, { value: 'garb', label: 'garb' }, { value: 'dwa', label: 'dwa garby' }, { value: 'skok', label: 'skok w połowie' }] },
    { id: 'sila', label: 'siła zależności (ms)', kind: 'slider', default: 5, min: 0, max: 6, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'miara', label: 'miara związku', kind: 'choice', default: 'eta', options: (Object.keys(MEASURE_NAMES) as MeasureId[]).map((id) => ({ value: id, label: MEASURE_NAMES[id] })) },
    { id: 'k', label: 'liczba odcinków (dla eta kwadrat)', kind: 'slider', default: SEGMENTS, min: 2, max: 10, step: 1, format: (v) => fmtInt(v) },
    { id: 'm', label: 'sesje na gracza', kind: 'slider', default: 1, values: M_VALUES, format: (v) => fmtInt(v) },
    { id: 'tasowania', label: 'liczba tasowań', kind: 'slider', default: 10000, values: SHUFFLES, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const { s, shuffles } = settings(env);
    const data = drawSandbox(s, env.rng(STREAM_SANDBOX));
    return { s, shuffles, data, value: measureOf(s.measure, data.x, data.y, s.k), pFormula: formulaP(s.measure, data.x, data.y, s.k), perm: null, worlds: null, best: null };
  },
  view: (st) => {
    const p = plot({ id: 'pias', rect: PLOT_RECT, x: st.data.x, y: st.data.y, yDomain: yDomain(st.data.y), k: st.s.measure === 'eta' ? st.s.k : 1, size: st.data.x.length > 60 ? 0.16 : 0.26 });
    return {
      camera: CAM,
      actors: [
        ...p.actors,
        { kind: 'labels', id: 'pias-miara', items: [{ key: 'm', pos: [PLOT_RECT.x1, PLOT_RECT.top + 2.4, 0], text: `${MEASURE_NAMES[st.s.measure]} = ${fmtFixed(st.value, 3)}`, style: 'value', color: 'accent', anchor: 'right' }] },
        ...histogram(st),
      ],
      caption: st.s.m > 1 ? 'Sesje jednego gracza leżą blisko siebie i mają podobny czas klatki — wiersze nie są wymienialne.' : 'Lewa strona — sesje wzdłuż Tunelu; prawa — wybrana miara z tasowań.',
    };
  },
  readouts: (st) => {
    const out: Readout[] = [{ label: MEASURE_NAMES[st.s.measure], text: fmtFixed(st.value, 3), value: st.value, strong: true }];
    out.push({ label: st.s.measure === 'med' ? 'wartość p (wzór)' : `wartość p (wzór, ${twoSided(st.s.measure) ? 'dwustronnie' : 'w górę'})`, text: st.pFormula === null ? 'brak wzoru — tylko tasowanie' : fmtP(st.pFormula) });
    if (st.perm) {
      const v = st.perm.values.subarray(0, st.perm.done);
      out.push(
        { label: 'średnia z tasowań', text: fmtFixed(mean(v), 3), value: mean(v) },
        { label: `${fmtPct(LEVEL)} tasowań poniżej`, text: fmtFixed(percentile(v, 100 * LEVEL), 3), value: percentile(v, 100 * LEVEL) },
        { label: 'wartość p (tasowania)', text: `${fmtP(nullP(st)!)} (${fmtInt(st.perm.done)})`, strong: true },
      );
    }
    if (st.s.measure === 'eta') {
      const n = st.data.x.length;
      out.push({ label: 'bez związku średnio: (odcinki − 1) / (sesje − 1)', text: `${fmtInt(st.s.k - 1)} / ${fmtInt(n - 1)} = ${fmtFixed(nullMeanEta(st.s.k, n), 3)}`, value: nullMeanEta(st.s.k, n) });
    }
    if (st.worlds) out.push({ label: `alarmy w ${fmtInt(st.worlds.done)} światach bez związku`, text: fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1), value: st.worlds.alarms / Math.max(1, st.worlds.done), strong: true });
    if (st.best) out.push({ label: `najmniejsze p z ${fmtInt(BEST_OF[0])} miar: alarmy w ${fmtInt(st.best.done)} światach`, text: fmtPct(st.best.four / Math.max(1, st.best.done), 1), value: st.best.four / Math.max(1, st.best.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'tasuj',
      label: 'Tasuj',
      run: function* (st, env) {
        const rng = env.rng(STREAM_SB_SHUFFLE);
        const y = Float64Array.from(st.data.y);
        const n = y.length;
        const cost = st.s.measure === 'tau' ? n * n : n * 4;
        const chunk = Math.max(1, Math.floor(WORK_PER_YIELD / cost));
        const values = new Float64Array(st.shuffles);
        let extreme = 0;
        for (let i = 0; i < st.shuffles; i++) {
          shuffleInPlace(y, rng);
          values[i] = measureOf(st.s.measure, st.data.x, y, st.s.k);
          if (atLeast(st.s.measure, values[i], st.value)) extreme++;
          if ((i + 1) % chunk === 0 && i + 1 < st.shuffles) yield { ...st, perm: { done: i + 1, extreme, values } };
        }
        return { ...st, perm: { done: st.shuffles, extreme, values } };
      },
      progress: (st) => (st.perm ? st.perm.done / st.shuffles : 0),
    },
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez związku`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawSandbox({ ...st.s, shape: 'brak', strength: 0 }, rng);
          let p = formulaP(st.s.measure, d.x, d.y, st.s.k);
          if (p === null) {
            const obs = measureOf(st.s.measure, d.x, d.y, st.s.k);
            const y = Float64Array.from(d.y);
            let e = 0;
            for (let j = 0; j < MED_SHUFFLES; j++) {
              shuffleInPlace(y, rng);
              if (atLeast(st.s.measure, measureOf(st.s.measure, d.x, y, st.s.k), obs)) e++;
            }
            p = (e + 1) / (MED_SHUFFLES + 1);
          }
          w = { done: w.done + 1, alarms: w.alarms + (p < ALPHA ? 1 : 0) };
          if ((i + 1) % WORLD_CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
    {
      id: 'najlepsza',
      label: `${fmtInt(TRAP_WORLDS)} światów, najlepsza z ${fmtInt(BEST_OF[0])} miar`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_TRAP1);
        let c: TrapCounts = { done: 0, one: 0, four: 0, six: 0 };
        for (let i = 0; i < TRAP_WORLDS; i++) {
          c = addTrapWorld(c, trapWorldPs(rng, st.data.x));
          if ((i + 1) % TRAP_CHUNK === 0 && i + 1 < TRAP_WORLDS) yield { ...st, best: c };
        }
        return { ...st, best: c };
      },
      progress: (st) => (st.best ? st.best.done / TRAP_WORLDS : 0),
    },
  ],
};
