/**
 * Lekcja 8.B5 — piaskownica: liczebności, przesunięcie, rozrzuty, wydłużenie górnej połowy „po” i zaokrąglenie zapisu;
 * odczyty Manna–Whitneya na żywo, obok (szare) Welch i różnica median; akcja „1 000 światów” — odsetek alarmów.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { median } from '../../stats/describe';
import { mannWhitneyU, welchTTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, LOAD_MEDIAN_SEC, LOAD_SIGMA, fastMW, hlShift } from './model';
import { domainFor, keyImage } from './scene';

const N_VALUES = [4, 6, 8, 12, 20, 30, 50, 100, 200, 300];
/** Do tej liczebności obu grup (bez remisów) p liczymy z rozkładu dokładnego, powyżej — dzwonem. */
export const EXACT_MAX = 20;
const WORLDS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;

interface Settings {
  nBefore: number;
  nAfter: number;
  shift: number;
  spread: number;
  stretch: number;
  round: boolean;
}

export interface SandboxState {
  s: Settings;
  before: number[];
  after: number[];
  mw: TestResult;
  worlds: { done: number; alarms: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { nBefore: Number(p.nBefore), nAfter: Number(p.nAfter), shift: Number(p.shift), spread: Number(p.spread), stretch: Number(p.stretch), round: p.round === true };
}

/** Jeden świat: przed — log-normalne (mediana Tarasu), po — mediana × przesunięcie, rozrzut × stosunek, górna połowa × mnożnik. */
export function drawGroups(s: Settings, rng: Rng): { before: number[]; after: number[] } {
  const rec = (v: number): number => (s.round ? Math.max(0.5, Math.round(v * 2) / 2) : Math.round(v * 100) / 100);
  const medAfter = LOAD_MEDIAN_SEC * s.shift;
  const before = Array.from({ length: s.nBefore }, () => rec(LOAD_MEDIAN_SEC * Math.exp(LOAD_SIGMA * rng.normal())));
  const after = Array.from({ length: s.nAfter }, () => {
    const v = medAfter * Math.exp(LOAD_SIGMA * s.spread * rng.normal());
    return rec(v > medAfter ? v * s.stretch : v);
  });
  return { before, after };
}

/** Mann–Whitney jak w karcie: U = pary „po krótsze”; dokładnie do 20 + 20 bez remisów, potem dzwon. */
export function sandboxTest(before: number[], after: number[]): TestResult {
  const small = before.length <= EXACT_MAX && after.length <= EXACT_MAX;
  return mannWhitneyU(after, before, { method: small ? 'exact' : 'asymptotic' });
}

const stepVal = (r: TestResult, key: string): number => {
  const v = r.steps.find((x) => x.key === key)?.value;
  return typeof v === 'number' ? v : NaN;
};

export const sandbox: Demo<SandboxState> = {
  intro:
    'Każde ustawienie to nowe losowanie sesji z Tarasu (nie dane z kroków). Zmieniaj liczebności, przesunięcie i kształt grupy „po”. Patrz, co dzieje się z szansą przewagi i z p — a co z Welchem i medianami (szare: inne pytania). „1 000 światów” liczy, jak często test alarmuje przy tych ustawieniach.',
  params: [
    { id: 'nBefore', label: 'sesji przed', kind: 'slider', default: 12, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'nAfter', label: 'sesji po', kind: 'slider', default: 12, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'shift', label: 'mnożnik mediany po', kind: 'slider', default: 0.8, min: 0.6, max: 1.4, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'spread', label: 'stosunek rozrzutów po/przed', kind: 'slider', default: 1, min: 0.5, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'stretch', label: 'mnożnik ładowań powyżej mediany po', kind: 'slider', default: 1, min: 1, max: 1.5, step: 0.05, format: (v) => fmtFixed(v, 2), help: 'Wydłuża tylko górną połowę grupy „po”: mediana świata zostaje, ale mediana z próby może skoczyć, bo nad nią powstaje luka.' },
    { id: 'round', label: 'zapis zaokrąglony do 0,5 s', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    const d = drawGroups(s, env.rng(STREAM_SANDBOX));
    return { s, ...d, mw: sandboxTest(d.before, d.after), worlds: null };
  },
  view: (st) => {
    const labels: LabelItem[] = [];
    if (st.worlds) labels.push({ key: 'w', pos: [-10.4, -6.1, 0], text: `${fmtInt(st.worlds.done)} światów: Mann–Whitney alarmuje w ${fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1)}`, style: 'value', anchor: 'left' });
    return {
      camera: flatCamera(23.4, 15, [0, 0, 0]),
      actors: [
        ...keyImage({ before: st.before, after: st.after, matrix: 1, ranks: 0, region: { x0: -10.4, x1: 10.4, y0: -5.4, y1: 6.6 }, domain: domainFor(st.before, st.after), id: 'pias' }),
        { kind: 'labels', id: 'pias-swiaty', items: labels },
      ],
      caption: st.before.length > 30 || st.after.length > 30 ? 'Przy dużych grupach macierz par zastępuje sam licznik wygranych.' : 'Sesje obu grup i macierz wszystkich par.',
    };
  },
  readouts: (st) => {
    const r = st.mw;
    const m = st.before.length;
    const n = st.after.length;
    const share = r.statistic / (m * n);
    const z = (r.statistic - (m * n) / 2) / stepVal(r, 'sdU');
    const welch = welchTTest(st.before, st.after);
    const medDiff = median(st.after) - median(st.before);
    const out: Readout[] = [
      { label: 'wygrane pary po (U)', text: `${fmtNum(r.statistic, 1)} z ${fmtInt(m * n)}`, value: r.statistic },
      { label: 'szansa przewagi (po krótsza)', text: fmtFixed(share, 2), value: share, strong: true },
      { label: 'z', text: fmtFixed(z, 2), value: z },
      { label: r.method === 'exact' ? 'wartość p (rozkład dokładny)' : 'wartość p (dzwon)', text: fmtP(r.pValue), strong: true },
      { label: 'przesunięcie Hodgesa–Lehmanna', text: `${fmtSigned(hlShift(st.before, st.after), 2)} s` },
      { label: 'inne pytanie — p Welcha (średnia)', text: fmtP(welch.pValue) },
      { label: 'inne pytanie — różnica median', text: `${fmtSigned(medDiff, 2)} s` },
    ];
    if (st.worlds) out.push({ label: 'alarmy w światach', text: fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1), value: st.worlds.alarms / Math.max(1, st.worlds.done) });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawGroups(st.s, rng);
          const alarm = fastMW(d.before, d.after, EXACT_MAX).p < ALPHA;
          w = { done: w.done + 1, alarms: w.alarms + (alarm ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
