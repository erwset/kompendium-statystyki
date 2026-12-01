/**
 * Lekcja 8.D6 — piaskownica: liczba testerów i buildów, efekt buildu, rozrzut między testerami, szum reszty,
 * niezgodność w ostatnim buildzie, uczenie się i losowa kolejność. Odczyty: rozbicie sum kwadratów, F (powtarzane / grupy),
 * Friedman, wariancje różnic par; akcja „1 000 światów” — odsetki alarmów trzech testów.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { bandFromPx, CARD_CAMERA } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout, Vec3 } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { friedmanTest, oneWayAnova, repeatedMeasuresAnova } from '../../stats/htest';
import { STREAM_SANDBOX, STREAM_WORLDS, alarmsOf, drawWorld, pairVariances, partsOf, type Parts, type World } from './model';
import { at, centeredActors, fmtPx, rawActors, rawDomain, type Box } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
const BAND_TOP = bandFromPx(14, 670, 46, 320);
const BAND_BOTTOM = bandFromPx(14, 670, 340, 580);

interface SandboxState {
  w: World;
  x: Float64Array;
  rows: number[][];
  parts: Parts;
  rm: TestResult;
  groups: TestResult;
  friedman: TestResult;
  worlds: { done: number; rm: number; groups: number; friedman: number } | null;
}

function worldOf(env: Env): World {
  const p = env.params;
  return { n: Number(p.n), k: Number(p.k), step: Number(p.step), sdSubj: Number(p.sdSubj), sdNoise: Number(p.sdNoise), extra: Number(p.extra), learn: Number(p.learn), random: p.random === true };
}

const toRows = (x: Float64Array, n: number, k: number): number[][] => Array.from({ length: n }, (_, i) => Array.from({ length: k }, (_, j) => x[i * k + j]));

export const sandbox: Demo<SandboxState> = {
  intro: 'Piaskownica losuje nowych testerów z ustawieniami z suwaków, bez dopasowania do dokładnych liczb jak w krokach, więc nawet przy ustawieniach domyślnych liczby różnią się od kroków. Inne losowanie: pole „Ziarno” pod sceną. Zmieniaj efekt buildu i rozrzut między testerami, patrz, kto traci widoczność efektu, i dołóż niezgodność, uczenie się albo stałą kolejność. „1 000 światów” liczy odsetki alarmów trzech testów przy tych ustawieniach.',
  params: [
    { id: 'n', label: 'liczba testerów', kind: 'slider', default: 8, min: 4, max: 60, step: 1, format: (v) => fmtInt(v) },
    { id: 'k', label: 'liczba buildów', kind: 'slider', default: 3, min: 3, max: 6, step: 1, format: (v) => fmtInt(v) },
    { id: 'step', label: 'efekt kolejnego buildu (ms)', kind: 'slider', default: -0.6, min: -2, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sdSubj', label: 'rozrzut między testerami (ms)', kind: 'slider', default: 3, min: 0.5, max: 5, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sdNoise', label: 'szum reszty (ms)', kind: 'slider', default: 0.3, min: 0.1, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'extra', label: 'niezgodność w ostatnim buildzie (ms)', kind: 'slider', default: 0, min: 0, max: 3, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'learn', label: 'efekt uczenia (ms na rundę)', kind: 'slider', default: 0, min: 0, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'random', label: 'losowa kolejność buildów', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const w = worldOf(env);
    const x = drawWorld(w, env.rng(STREAM_SANDBOX));
    const rows = toRows(x, w.n, w.k);
    return {
      w,
      x,
      rows,
      parts: partsOf(x, w.n, w.k),
      rm: repeatedMeasuresAnova(rows),
      groups: oneWayAnova(Array.from({ length: w.k }, (_, j) => rows.map((r) => r[j]))),
      friedman: friedmanTest(rows),
      worlds: null,
    };
  },
  view: (s) => {
    const rawBox: Box = { band: BAND_TOP, domain: rawDomain(s.x), left: 100, top: 6, bottom: 28, right: 30 };
    const cenBox: Box = { band: BAND_BOTTOM, domain: [-1.2, 1.2], left: 100, top: 36, bottom: 6, right: 30 };
    const labels: LabelItem[] = [];
    if (s.worlds) {
      const d = Math.max(1, s.worlds.done);
      labels.push({ key: 'w', pos: at(BAND_BOTTOM, 330, 250).concat(0) as Vec3, text: `${fmtInt(s.worlds.done)} światów: powtarzane ${fmtPct(s.worlds.rm / d, 1)}, grupy ${fmtPct(s.worlds.groups / d, 1)}, Friedman ${fmtPct(s.worlds.friedman / d, 1)}`, style: 'value', anchor: 'center' });
    }
    return {
      camera: CARD_CAMERA,
      actors: [
        ...rawActors(s.rows, rawBox),
        ...centeredActors(s.rows, { move: 1, opacity: 1, avg: 1 }, cenBox, rawBox),
        { kind: 'labels', id: 'pias-worlds', items: labels },
      ],
      caption: 'Góra: nitki testerów. Dół: te same nitki po odjęciu średniej testera; pomarańczowa linia to wspólny spadek.',
    };
  },
  readouts: (s) => {
    const p = s.parts;
    const pv = pairVariances(s.x, s.w.n, s.w.k);
    const vs = pv.map((q) => q.variance);
    const out: Readout[] = [
      { label: 'suma kwadratów: testerzy / buildy / reszta', text: `${fmtFixed(p.ssSubj, 2)} / ${fmtFixed(p.ssCond, 2)} / ${fmtFixed(p.ssErr, 2)}` },
      { label: 'F z powtarzanymi pomiarami', text: fmtFixed(s.rm.statistic, 2), value: s.rm.statistic, strong: true },
      { label: 'wartość p (powtarzane pomiary)', text: fmtPx(s.rm.pValue), value: s.rm.pValue, strong: true },
      { label: 'F dla grup (8.D1)', text: fmtFixed(s.groups.statistic, 2), value: s.groups.statistic },
      { label: 'wartość p (grupy, testerzy zignorowani)', text: fmtPx(s.groups.pValue), value: s.groups.pValue },
      { label: 'Q Friedmana', text: fmtFixed(s.friedman.statistic, 2), value: s.friedman.statistic },
      { label: 'wartość p (Friedman)', text: fmtPx(s.friedman.pValue), value: s.friedman.pValue },
      { label: `wariancje różnic par (${fmtCount(pv.length, 'para', 'pary', 'par')}): najmniejsza / największa`, text: `${fmtFixed(Math.min(...vs), 3)} / ${fmtFixed(Math.max(...vs), 3)}` },
    ];
    if (s.worlds) {
      const d = Math.max(1, s.worlds.done);
      out.push(
        { label: 'alarmy: powtarzane pomiary', text: fmtPct(s.worlds.rm / d, 1), value: s.worlds.rm / d },
        { label: 'alarmy: grupy (8.D1)', text: fmtPct(s.worlds.groups / d, 1), value: s.worlds.groups / d },
        { label: 'alarmy: Friedman', text: fmtPct(s.worlds.friedman / d, 1), value: s.worlds.friedman / d },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, rm: 0, groups: 0, friedman: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const a = alarmsOf(drawWorld(s.w, rng), s.w.n, s.w.k);
          w = { done: w.done + 1, rm: w.rm + (a.rm ? 1 : 0), groups: w.groups + (a.groups ? 1 : 0), friedman: w.friedman + (a.friedman ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};
