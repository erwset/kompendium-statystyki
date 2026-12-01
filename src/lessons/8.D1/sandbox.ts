/**
 * Lekcja 8.D1 — piaskownica: liczba grup, sesje w grupie, rozstaw prawdziwych średnich, odchylenie (wspólne albo
 * różne), kształt; odczyty tabeli analizy wariancji, eta kwadrat i p z tasowania; wieże sum kwadratów na żywo;
 * akcja „1 000 światów” — odsetek alarmów analizy wariancji i „choć jednego testu t dla par”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { kGroupPermutationTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, DOMAIN, anovaAlarm, anyPairAlarm, pairsOf, parts, shapedNoise } from './model';
import { THETA_MAX, domainOf, flatLanes } from './scene';
import { fSf } from '../../stats/dist';

const N_VALUES = [3, 5, 10, 20, 50, 100];
const WORLDS = 1000;
const CHUNK = 50;
const SHUFFLES = 999;
const STREAM_SANDBOX = 3;
const STREAM_SHUFFLE = 4;
const STREAM_WORLDS = 5;
const NAMES = 'ABCDEFGH'.split('').map((x) => `grupa ${x}`);
const MEAN0 = 20;
const CAM = flatCamera(23.4, 13, [0, 0, 0]);

interface Settings {
  k: number;
  n: number;
  spread: number;
  sd: number;
  separate: boolean;
  tail: boolean;
}

interface SandboxState {
  s: Settings;
  groups: number[][];
  permP: number;
  worlds: { done: number; anova: number; pairs: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { k: Number(p.k), n: Number(p.n), spread: Number(p.spread), sd: Number(p.sd), separate: p.osobne === true, tail: p.ogon === true };
}

/** Prawdziwa średnia i odchylenie grupy j (rozstaw średnich równo rozłożony; „różne” odchylenia: od 0,5 do 1,5 × suwaka). */
export function truthOf(s: Settings, j: number): { mean: number; sd: number } {
  const f = s.k > 1 ? j / (s.k - 1) : 0.5;
  return { mean: MEAN0 + s.spread * (f - 0.5), sd: s.separate ? s.sd * (0.5 + f) : s.sd };
}

function draw(s: Settings, rng: Rng): number[][] {
  return Array.from({ length: s.k }, (_, j) => {
    const t = truthOf(s, j);
    return Array.from({ length: s.n }, () => t.mean + t.sd * shapedNoise(rng.normal(), s.tail));
  });
}

const rate = (x: number, w: { done: number }): number => x / Math.max(1, w.done);

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe sesje z prawdziwymi średnimi i odchyleniami z suwaków, więc przy ustawieniach domyślnych liczby różnią się od kroków. Inne losowanie: pole „Ziarno” pod sceną. Ustaw rozstaw średnich na 0 i puść światy: analiza wariancji alarmuje w ok. ${fmtPct(ALPHA)} światów, a „choć jeden test t dla pary grup” — tym częściej, im więcej grup.`,
  params: [
    { id: 'k', label: 'liczba grup', kind: 'slider', default: 4, min: 2, max: 8, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'sesji w grupie', kind: 'slider', default: 10, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'spread', label: 'rozstaw prawdziwych średnich (ms)', help: 'Różnica między najwolniejszą a najszybszą grupą; pozostałe grupy równo pomiędzy.', kind: 'slider', default: 1, min: 0, max: 4, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sd', label: 'odchylenie w grupach (ms)', kind: 'slider', default: 1.4, min: 0.5, max: 4, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'osobne', label: 'różne odchylenia (od połowy do 1,5 × suwaka)', kind: 'toggle', default: false },
    { id: 'ogon', label: 'długi ogon zamiast dzwonu', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    const groups = draw(s, env.rng(STREAM_SANDBOX));
    const permP = kGroupPermutationTest(groups, { rng: env.rng(STREAM_SHUFFLE), resamples: SHUFFLES }).pValue;
    return { s, groups, permP, worlds: null };
  },
  view: (st) => {
    const q = parts(st.groups);
    const summary = `całkowita ${fmtFixed(q.total, 1)} = między ${fmtFixed(q.between, 1)} + wewnątrz ${fmtFixed(q.within, 1)}`;
    const pose = { theta: THETA_MAX, means: 1, own: 1, ownAlpha: 0, between: 0, towers: { total: 1, within: 1, between: 1 }, summary };
    return {
      camera: CAM,
      actors: flatLanes(st.groups, pose, CAM, SCENE_AREA.kroki, NAMES.slice(0, st.s.k), domainOf(st.groups, DOMAIN), 'pias', { squareRoom: false }),
      caption: 'Tory grup z kreskami średnich; wieże: całkowita suma kwadratów obok części wewnątrz (niebieska) i między (pomarańczowa).',
    };
  },
  readouts: (st) => {
    const q = parts(st.groups);
    const out: Readout[] = [
      { label: 'suma kwadratów między / stopnie / średni kwadrat', text: `${fmtFixed(q.between, 1)} / ${fmtInt(q.dfBetween)} / ${fmtFixed(q.msBetween, 3)}`, value: q.msBetween },
      { label: 'suma kwadratów wewnątrz / stopnie / średni kwadrat', text: `${fmtFixed(q.within, 1)} / ${fmtInt(q.dfWithin)} / ${fmtFixed(q.msWithin, 3)}`, value: q.msWithin },
      { label: 'suma kwadratów całkowita', text: fmtFixed(q.total, 1), value: q.total },
      { label: 'F', text: fmtFixed(q.F, 2), value: q.F, strong: true },
      { label: 'wartość p (rozkład F)', text: fmtP(fSf(q.F, q.dfBetween, q.dfWithin)), strong: true },
      { label: 'eta kwadrat', text: fmtFixed(q.between / q.total, 2), value: q.between / q.total },
      { label: `wartość p z ${fmtInt(SHUFFLES)} tasowań`, text: fmtP(st.permP) },
    ];
    if (st.worlds) {
      out.push({ label: `alarmy analizy wariancji (${fmtInt(st.worlds.done)} światów)`, text: fmtPct(rate(st.worlds.anova, st.worlds), 1), value: rate(st.worlds.anova, st.worlds) });
      out.push({ label: `choć jeden z ${fmtInt(pairsOf(st.s.k))} testów t (każda para grup osobno)`, text: fmtPct(rate(st.worlds.pairs, st.worlds), 1), value: rate(st.worlds.pairs, st.worlds) });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, anova: 0, pairs: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const g = draw(st.s, rng);
          w = { done: w.done + 1, anova: w.anova + (anovaAlarm(g) ? 1 : 0), pairs: w.pairs + (anyPairAlarm(g) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
