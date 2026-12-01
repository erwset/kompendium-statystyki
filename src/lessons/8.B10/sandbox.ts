/**
 * Lekcja 8.B10 — piaskownica: liczebności, prawdziwe szanse, gracze z wieloma sesjami, skład sprzętu „po”;
 * odczyty testu dwóch odsetków na żywo, akcja „1 000 tygodni” (odsetek alarmów).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { CRASH_CHANCE } from '../../world';
import { ALPHA, ICC, LEVEL, MIN_CELL, N_SESSIONS, AFTER_CHANCE, SHARES_BEFORE, alarms, drawCrashes, mixRate, numsOf, sharesAfter } from './model';
import { FLAT_CAM, flatPair, pct1, pct2, pp2, type Counts } from './scene';

const N_VALUES = [50, 100, 200, 500, 1000, 2000, 3000, 5000, 10000, 20000];
const M_VALUES = [1, 2, 3, 5, 10, 20, 30];
const WEEKS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_WEEKS = 4;

interface Settings {
  nB: number;
  nA: number;
  pB: number;
  pA: number;
  m: number;
  rho: number;
  strong: number;
}

interface SandboxState {
  s: Settings;
  c: Counts;
  weeks: { done: number; alarms: number } | null;
}

/** Szansa „po” przy składzie sprzętu jak przed; inny udział mocnego sprzętu skaluje ją jak średnia ważona klas. */
export const effectiveAfter = (pA: number, strong: number): number => pA * (mixRate(sharesAfter(strong)) / mixRate(SHARES_BEFORE));

function settings(env: Env): Settings {
  const p = env.params;
  return { nB: Number(p.nB), nA: Number(p.nA), pB: Number(p.pB) / 100, pA: Number(p.pA) / 100, m: Number(p.m), rho: Number(p.rho), strong: Number(p.strong) / 100 };
}

function draw(s: Settings, rng: Rng): Counts {
  return { kB: drawCrashes(rng, s.nB, s.pB, s.m, s.rho), nB: s.nB, kA: drawCrashes(rng, s.nA, effectiveAfter(s.pA, s.strong), s.m, s.rho), nA: s.nA };
}

const minCell = (c: Counts): number => Math.min(c.kB, c.nB - c.kB, c.kA, c.nA - c.kA);
const weekRate = (w: { done: number; alarms: number }): number => w.alarms / Math.max(1, w.done);

export const sandbox: Demo<SandboxState> = {
  intro: `Każde ustawienie to nowe losowanie jednego tygodnia „przed” i jednego „po” z prawdziwych szans. Ustaw równe szanse i puść ${fmtInt(WEEKS)} tygodni: odsetek alarmów to fałszywe alarmy. Potem zwiększ liczbę sesji na gracza albo udział mocnego sprzętu „po”.`,
  params: [
    { id: 'nB', label: 'sesji przed', kind: 'slider', default: N_SESSIONS, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'nA', label: 'sesji po', kind: 'slider', default: N_SESSIONS, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'pB', label: 'prawdziwa szansa awarii przed (%)', kind: 'slider', default: Math.round(CRASH_CHANCE[1] * 100), min: 1, max: 40, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'pA', label: 'prawdziwa szansa awarii po (%)', help: 'Przy składzie sprzętu jak przed. Więcej mocnego sprzętu obniża ją jak średnia ważona klas.', kind: 'slider', default: Math.round(AFTER_CHANCE * 100), min: 1, max: 40, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'm', label: 'sesji na gracza', kind: 'slider', default: 1, values: M_VALUES, format: (v) => fmtInt(v) },
    { id: 'rho', label: 'podobieństwo sesji gracza', kind: 'slider', default: ICC, min: 0, max: 0.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'strong', label: 'udział mocnego sprzętu po (%)', kind: 'slider', default: Math.round(SHARES_BEFORE[2] * 100), min: 20, max: 50, step: 5, format: (v) => `${fmtInt(v)}%` },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, c: draw(s, env.rng(STREAM_SANDBOX)), weeks: null };
  },
  view: (st) => {
    const labels: LabelItem[] = st.weeks
      ? [{ key: 'weeks', pos: [-10.6, 6.1, 0], text: `${fmtInt(st.weeks.done)} tygodni: test alarmuje w ${fmtPct(weekRate(st.weeks), 1)}`, style: 'value', anchor: 'left' }]
      : [];
    return {
      camera: FLAT_CAM,
      actors: [...flatPair(st.c, { whiskers: 1, pooled: 1, ruler: 0, ci: 1 }, 'pias'), { kind: 'labels', id: 'pias-tygodnie', items: labels }],
      caption: 'Jeden wylosowany tydzień przed i po: odsetki z wąsami Wilsona, na dole różnica z przedziałem.',
    };
  },
  readouts: (st) => {
    const c = st.c;
    const n = numsOf(c.kB, c.nB, c.kA, c.nA);
    const cell = minCell(c);
    const out: Readout[] = [
      { label: 'odsetek przed (Wilson)', text: `${pct1(n.pBefore)} (${pct2(n.wBefore[0])} … ${pct2(n.wBefore[1])}%)`, value: n.pBefore },
      { label: 'odsetek po (Wilson)', text: `${pct1(n.pAfter)} (${pct2(n.wAfter[0])} … ${pct2(n.wAfter[1])}%)`, value: n.pAfter },
      { label: 'wspólny odsetek', text: fmtFixed(n.pooled, 4), value: n.pooled },
      { label: 'błąd standardowy (świat bez efektu)', text: fmtFixed(n.se0, 5), value: n.se0 },
      { label: 'z', text: fmtFixed(n.z, 2), value: n.z, strong: true },
      { label: 'wartość p', text: fmtP(n.p), value: n.p, strong: true },
      { label: `przedział ${fmtInt(LEVEL * 100)}% różnicy (pp)`, text: `${pp2(n.lo)} … ${pp2(n.hi)}` },
      { label: 'ryzyko względne', text: Number.isFinite(n.rr) ? fmtFixed(n.rr, 2) : '— (brak awarii przed)', value: Number.isFinite(n.rr) ? n.rr : undefined },
      { label: cell < MIN_CELL ? `najmniejsza komórka: poniżej ${fmtInt(MIN_CELL)} — użyj testu Fishera (8.B12)` : 'najmniejsza komórka (awarie albo sesje bez awarii)', text: fmtInt(cell), value: cell },
    ];
    if (st.weeks) out.push({ label: `alarmy (p < ${fmtNum(ALPHA)}) w tygodniach`, text: fmtPct(weekRate(st.weeks), 1), value: weekRate(st.weeks), strong: true });
    return out;
  },
  actions: [
    {
      id: 'tygodnie',
      label: `${fmtInt(WEEKS)} tygodni`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WEEKS);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WEEKS; i++) {
          const c = draw(st.s, rng);
          w = { done: w.done + 1, alarms: w.alarms + (alarms(c.kB, c.nB, c.kA, c.nA) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WEEKS) yield { ...st, weeks: w };
        }
        return { ...st, weeks: w };
      },
      progress: (st) => (st.weeks ? st.weeks.done / WEEKS : 0),
    },
  ],
};
