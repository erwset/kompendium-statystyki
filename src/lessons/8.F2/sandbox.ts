/**
 * Lekcja 8.F2 — piaskownica: sesje ze świata Stacji (kształt i siła zależności, sesje z doczytywaniem, zaokrąglanie do odświeżania),
 * odczyty Pearsona, Spearmana (wzór i tasowanie rang) i Kendalla na żywo; akcja „1 000 światów” — odsetek alarmów trzech testów.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { kendallTest, pearsonTest, spearmanTest, type TestResult } from '../../stats/htest';
import {
  ALPHA, N, STREAM_SANDBOX, STREAM_SHUFFLE, STREAM_WORLDS, drawSandbox, hasTies, pOfZ, pairsOf, rankShuffle, sSpread, zOfS, type Data, type SandboxSettings,
  type SandboxShape,
} from './model';
import { pairPlots, pSci, type Box } from './scene';

const N_VALUES = [6, 8, 12, 20, 30, 50, 100, 200, 500];
const SHUFFLES = [1000, 2000, 5000];
const WORLDS = 1000;
const WORK_PER_YIELD = 30_000;
const PAIRS_MAX = 40;
const BOX_A: Box = { x0: -9.4, x1: -1.4, y0: -7.6, y1: 6.6 };
const BOX_B: Box = { x0: 2.6, x1: 10.8, y0: -7.6, y1: 0.6 };

interface SandboxState {
  s: SandboxSettings;
  data: Data;
  pear: TestResult;
  spear: TestResult;
  kend: TestResult;
  C: number;
  D: number;
  S: number;
  ties: boolean;
  perm: { shuffles: number; extreme: number };
  worlds: { done: number; pearson: number; spearman: number; kendall: number } | null;
}

function settings(env: Env): SandboxSettings {
  const p = env.params;
  return { n: Number(p.n), shape: String(p.ksztalt) as SandboxShape, strength: Number(p.sila), loading: Number(p.doczyt), loadingMs: Number(p.wysokosc), vsync: p.vsync === true };
}

/** Wartość p z tasowań rang (dwustronnie): (skrajne + 1) / (tasowania + 1). */
function permP(d: Data, rho: number, shuffles: number, env: Env): { shuffles: number; extreme: number } {
  if (!Number.isFinite(rho)) return { shuffles, extreme: shuffles };
  const draw = rankShuffle(d);
  const rng = env.rng(STREAM_SHUFFLE);
  const obs = Math.abs(rho) - 1e-12;
  let extreme = 0;
  for (let k = 0; k < shuffles; k++) if (Math.abs(draw(rng)) >= obs) extreme++;
  return { shuffles, extreme };
}

const finite = (v: number): number => (Number.isFinite(v) ? v : 0);
const pOrDash = (r: TestResult): string => (Number.isFinite(r.pValue) ? pSci(r.pValue) : '—');

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe sesje ze świata Stacji (nie te ${fmtInt(N)} z kroków). Ustaw kształt i siłę zależności, sesje z doczytywaniem i ich czas klatki, zaokrąglanie do odświeżania. Odczyty porównują trzy testy; „${fmtInt(WORLDS)} światów” mówi, jak często każdy z nich alarmuje przy tych ustawieniach — przy sile 0 albo kształcie „brak” to odsetek fałszywych alarmów. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
    {
      id: 'ksztalt', label: 'kształt zależności', kind: 'choice', default: 'linear',
      options: [{ value: 'linear', label: 'prosta' }, { value: 'saturating', label: 'krzywa nasycająca' }, { value: 'exponential', label: 'wykładnicza' }, { value: 'hump', label: 'garb' }, { value: 'none', label: 'brak' }],
    },
    { id: 'sila', label: 'siła zależności', help: 'w ukrytej skali dzwonu; przy kształcie „brak” bez znaczenia', kind: 'slider', default: 0.7, min: 0, max: 1, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'doczyt', label: 'sesje z doczytywaniem', kind: 'slider', default: 1, min: 0, max: 3, step: 1, format: (v) => fmtInt(v) },
    { id: 'wysokosc', label: 'czas klatki przy doczytywaniu (ms)', kind: 'slider', default: 38, min: 25, max: 60, step: 1, format: (v) => fmtInt(v) },
    { id: 'vsync', label: 'zaokrąglanie do odświeżania (16,7 ms)', kind: 'toggle', default: false },
    { id: 'tasowania', label: 'liczba tasowań', kind: 'slider', default: 2000, values: SHUFFLES, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const s = settings(env);
    const data = drawSandbox(s, env.rng(STREAM_SANDBOX));
    const spear = spearmanTest(data.x, data.y);
    const pr = pairsOf(data.x, data.y);
    return {
      s, data, pear: pearsonTest(data.x, data.y), spear, kend: kendallTest(data.x, data.y), C: pr.C, D: pr.D, S: pr.S,
      ties: hasTies(data.x) || hasTies(data.y), perm: permP(data, spear.statistic, Number(env.params.tasowania), env), worlds: null,
    };
  },
  view: (st) => {
    const n = st.data.x.length;
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: pairPlots({
        id: 'pias', x: st.data.x, y: st.data.y, boxA: BOX_A, boxB: BOX_B, xTitle: 'gracze w strefie', yTitle: 'czas klatki (ms)',
        colors: st.data.y.map((_, i) => (i < st.s.loading ? 'orange' : 'blue')), pairs: n <= PAIRS_MAX,
        label: `rho = ${fmtFixed(finite(st.spear.statistic), 3)}, tau = ${fmtFixed(finite(st.kend.statistic), 3)}`, labelPos: [BOX_B.x0 - 1, BOX_B.y1 + 3.2],
      }),
      caption: n <= PAIRS_MAX
        ? 'Lewo — sesje (pomarańczowe: doczytywanie); prawo — rangi z odcinkami par: cienkie zgodne, pomarańczowe niezgodne.'
        : `Lewo — sesje (pomarańczowe: doczytywanie); prawo — rangi. Powyżej ${fmtInt(PAIRS_MAX)} sesji pary tylko w licznikach.`,
    };
  },
  readouts: (st) => {
    const n = st.data.x.length;
    const spread = sSpread(n);
    const z = zOfS(st.S, n);
    const out: Readout[] = [
      { label: 'Pearson: r (p)', text: `${fmtFixed(finite(st.pear.statistic), 3)} (${pOrDash(st.pear)})` },
      { label: 'Spearman: rho (p ze wzoru t)', text: `${fmtFixed(finite(st.spear.statistic), 3)} (${pOrDash(st.spear)})`, strong: true },
      { label: 'Spearman: p z tasowań rang', text: `${pSci((st.perm.extreme + 1) / (st.perm.shuffles + 1))} (${fmtInt(st.perm.shuffles)} tasowań)` },
      { label: 'Kendall: tau-b (p)', text: `${fmtFixed(finite(st.kend.statistic), 3)} (${pOrDash(st.kend)})`, strong: true },
      { label: 'pary zgodne / niezgodne', text: `${fmtInt(st.C)} / ${fmtInt(st.D)}` },
      { label: 'S Kendalla', text: fmtInt(st.S), value: st.S },
      { label: 'rozrzut S (bez remisów)', text: fmtFixed(spread, 2), value: spread },
      { label: 'z = S / rozrzut', text: `${fmtFixed(z, 2)} (p ${pSci(pOfZ(z))})` },
    ];
    if (st.ties) out.push({ label: 'uwaga: remisy', text: 'są — liczymy średnie rangi i tau-b; rozrzut S i skrót Spearmana bez poprawki są wtedy przybliżone' });
    if (st.worlds) {
      const w = Math.max(1, st.worlds.done);
      out.push({ label: `alarmy w ${fmtInt(st.worlds.done)} światach: Pearson / Spearman / Kendall`, text: `${fmtPct(st.worlds.pearson / w, 1)} / ${fmtPct(st.worlds.spearman / w, 1)} / ${fmtPct(st.worlds.kendall / w, 1)}`, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        const n = st.s.n;
        const chunk = Math.max(1, Math.floor(WORK_PER_YIELD / (n * n)));
        let w = { done: 0, pearson: 0, spearman: 0, kendall: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawSandbox(st.s, rng);
          const hit = (r: TestResult): number => (r.pValue < ALPHA ? 1 : 0);
          w = { done: w.done + 1, pearson: w.pearson + hit(pearsonTest(d.x, d.y)), spearman: w.spearman + hit(spearmanTest(d.x, d.y)), kendall: w.kendall + hit(kendallTest(d.x, d.y)) };
          if ((i + 1) % chunk === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
