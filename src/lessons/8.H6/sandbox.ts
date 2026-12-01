/**
 * Lekcja 8.H6 — piaskownica: nowe światy z generatora liczebności (sesje, próbki, prawdziwe przesunięcie, różnorodność graczy,
 * sesje wieczorne „po”), jednostka tasowania, poziom mapy (strefy / komórki 2 m), próg skupiska.
 * Akcje: „1 999 tasowań” (p zbiorcze, p stref / komórek, skupiska) i „100 światów” (odsetek alarmów).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  ALPHA, DIVERSITY, DIVERSITY_DEFAULT, EVENING_BEFORE, GAL, K, N_GROUP, RESAMPLES, SAMPLES, STREAM_SANDBOX, STREAM_WORLDS, TAR, WORLD_DEFAULT, ZONE_NAMES,
  drawWorld, meanTvOverWorlds, permScan, samplePermP, sessionAlarm, sessionShares, type PermScan, type WorldSettings,
} from './model';
import { SANDBOX_CAM, stationActors } from './scene';

const WORLDS = 100;
const WORLD_SHUFFLES = 199;
const CHUNK = 10;
const M_VALUES = [20, 40, 60, 120, 240, 360];
/** Światy bez zmiany do odczytu „średni przesunięty ruch bez zmiany (szum)”. */
const NOISE_WORLDS = 100;

interface SandboxState {
  s: WorldSettings;
  bySamples: boolean;
  threshold: number;
  before: number[][];
  after: number[][];
  /** Średnie udziały (ułamki) w każdej pozycji wektora sesji. */
  mb: number[];
  ma: number[];
  /** Średni przesunięty ruch (ułamek) w światach bez zmiany przy tych ustawieniach. */
  noise: number;
  scan: PermScan | null;
  sampleP: number | null;
  worlds: { done: number; alarms: number } | null;
}

function settings(env: Env): { s: WorldSettings; bySamples: boolean; threshold: number } {
  const p = env.params;
  return {
    s: { n: Number(p.n), m: Number(p.m), shift: Number(p.shift), concentration: DIVERSITY[String(p.div)] ?? DIVERSITY[DIVERSITY_DEFAULT], eveningAfter: Number(p.eve) / 100, cells: p.level === 'komorki' },
    bySamples: p.unit === 'probki',
    threshold: Number(p.thr) / 100,
  };
}

const means = (g: number[][], m: number): number[] => {
  const rows = sessionShares(g, m);
  return Array.from(rows[0], (_, c) => rows.reduce((a, r) => a + r[c], 0) / rows.length);
};
/** Udział strefy: na poziomie komórek Galeria i Taras to suma ich komórek. */
const zoneShare = (v: number[], k: number, cells: boolean): number => (cells && (k === GAL || k === TAR) ? v.slice(K + (k === GAL ? 0 : 15), K + (k === GAL ? 15 : 30)).reduce((a, b) => a + b, 0) : v[k]);
const tvOf = (a: number[], b: number[]): number => a.reduce((s, v, c) => s + Math.abs(b[c] - v), 0) / 2;

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje NOWE światy z mechanizmu: udziały sesji rozrzucone wokół udziałów grupy (różnorodność graczy), sesje dzienne i wieczorne (wieczorem więcej Areny). Liczby różnią się więc od kroków. Ustaw przesunięcie na 0 i patrz, ile „przesuwa” sam przypadek. Jeden świat może wypaść daleko od średniej — porównaj go z odczytem „średni przesunięty ruch bez zmiany” i z akcją „${fmtInt(RESAMPLES)} tasowań”; zmień liczbę sesji; przełącz tasowanie na próbki i uruchom „${fmtInt(WORLDS)} światów”. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'n', label: 'sesji na grupę', kind: 'slider', default: N_GROUP, min: 4, max: 48, step: 2, format: (v) => fmtInt(v) },
    { id: 'm', label: 'próbek na sesję', kind: 'slider', default: SAMPLES, values: M_VALUES, format: (v) => fmtInt(v) },
    { id: 'shift', label: 'prawdziwe przesunięcie Galeria → Taras (pp)', kind: 'slider', default: WORLD_DEFAULT.shift, min: 0, max: 15, step: 1, format: (v) => fmtInt(v) },
    { id: 'div', label: 'różnorodność graczy', kind: 'choice', default: DIVERSITY_DEFAULT, options: [{ value: 'mala', label: 'mała' }, { value: 'srednia', label: 'średnia' }, { value: 'duza', label: 'duża' }] },
    { id: 'eve', label: 'sesje wieczorne po wdrożeniu (%)', kind: 'slider', default: 100 * EVENING_BEFORE, min: 50, max: 100, step: 10, format: (v) => `${fmtInt(v)}%`, help: `Przed wdrożeniem zawsze ${fmtPct(EVENING_BEFORE)}.` },
    { id: 'unit', label: 'jednostka tasowania', kind: 'choice', default: 'sesje', options: [{ value: 'sesje', label: 'sesje' }, { value: 'probki', label: 'próbki' }] },
    { id: 'level', label: 'poziom mapy', kind: 'choice', default: 'strefy', options: [{ value: 'strefy', label: 'strefy' }, { value: 'komorki', label: 'komórki 2 m' }] },
    { id: 'thr', label: 'próg skupiska (pp)', kind: 'slider', default: 1, min: 0.5, max: 3, step: 0.5, format: (v) => fmtNum(v, 1) },
  ],
  init: (env) => {
    const { s, bySamples, threshold } = settings(env);
    const d = drawWorld(s, env.rng(STREAM_SANDBOX));
    return { s, bySamples, threshold, before: d.before, after: d.after, mb: means(d.before, s.m), ma: means(d.after, s.m), noise: meanTvOverWorlds({ ...s, shift: 0 }, NOISE_WORLDS, env.rng(STREAM_SANDBOX + 1)), scan: null, sampleP: null, worlds: null };
  },
  view: (st) => {
    const zb = ZONE_NAMES.map((_, k) => zoneShare(st.mb, k, st.s.cells));
    const za = ZONE_NAMES.map((_, k) => zoneShare(st.ma, k, st.s.cells));
    const cellDiff = st.s.cells ? st.ma.slice(K).map((v, i) => v - st.mb[K + i]) : undefined;
    const clusters = st.scan?.clusters.map((c) => ({ cells: c.cells, strong: c.p <= ALPHA }));
    const zoneD = za.map((v, k) => v - zb[k]);
    return {
      camera: SANDBOX_CAM,
      actors: stationActors({
        mode: st.s.cells ? 'cells' : 'diff', before: zb, after: za, diff: zoneD, cellDiff, clusters, sessions: null,
        galText: `${fmtSigned(100 * zoneD[GAL], 1)} pp`, tarText: `${fmtSigned(100 * zoneD[TAR], 1)} pp`,
        bottomText: `przesunięty ruch = ${fmtFixed(100 * tvOf(st.mb, st.ma), 1)}%`,
      }),
      caption: st.s.cells ? 'Komórki 2 m w Galerii i na Tarasie (słupek: 1 m = 2 pp); obrys — skupiska po „1 999 tasowań”.' : 'Różnice udziałów stref: w górę — po więcej, pod podłogę — po mniej.',
    };
  },
  readouts: (st) => {
    const out: Readout[] = ZONE_NAMES.map((name, k) => {
      const b = zoneShare(st.mb, k, st.s.cells);
      const a = zoneShare(st.ma, k, st.s.cells);
      return { label: name, text: `${fmtFixed(100 * b, 1)}% → ${fmtFixed(100 * a, 1)}% (${fmtSigned(100 * (a - b), 1)} pp)` };
    });
    out.push({ label: st.s.cells ? 'przesunięty ruch (komórki)' : 'przesunięty ruch', text: `${fmtFixed(100 * tvOf(st.mb, st.ma), 1)}%`, value: tvOf(st.mb, st.ma), strong: true });
    out.push({ label: `średni przesunięty ruch bez zmiany (szum, ${fmtInt(NOISE_WORLDS)} światów)`, text: `${fmtFixed(100 * st.noise, 1)}%`, value: st.noise });
    if (st.scan && !st.bySamples) {
      const sc = st.scan;
      out.push({ label: 'średni przesunięty ruch z tasowań sesji', text: `${fmtFixed(100 * sc.meanTv, 1)}%`, value: sc.meanTv });
      out.push({ label: 'p zbiorcze (tasowanie sesji)', text: fmtP(sc.pTv), value: sc.pTv, strong: true });
      if (!st.s.cells) {
        for (const k of [GAL, TAR]) out.push({ label: `p: ${ZONE_NAMES[k]} (bez poprawki / maksimum)`, text: `${fmtP(sc.pUnc[k])} / ${fmtP(sc.pMax[k])}` });
      } else {
        const cells = sc.pUnc.slice(K);
        out.push({ label: `komórki z p ≤ ${fmtPct(ALPHA)} (bez poprawki / maksimum)`, text: `${fmtInt(cells.filter((p) => p <= ALPHA).length)} / ${fmtInt(sc.pMax.slice(K).filter((p) => p <= ALPHA).length)}` });
        sc.clusters.slice(0, 3).forEach((c, i) => out.push({ label: `skupisko ${i + 1} (${c.sign > 0 ? 'wzrost' : 'ubytek'}, ${fmtInt(c.cells.length)} kom.)`, text: `masa ${fmtFixed(100 * c.mass, 2)} pp, p = ${fmtP(c.p)}` }));
        if (sc.clusters.length === 0) out.push({ label: 'skupiska', text: 'żadna komórka nie przekracza progu' });
      }
    }
    if (st.sampleP !== null && st.bySamples) out.push({ label: 'p zbiorcze (tasowanie próbek)', text: fmtP(st.sampleP), value: st.sampleP, strong: true });
    if (st.worlds) out.push({ label: `alarmy w światach (${st.bySamples ? 'próbki' : 'sesje'}, p ≤ ${fmtPct(ALPHA)})`, text: `${fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 0)} z ${fmtInt(st.worlds.done)}`, value: st.worlds.alarms / Math.max(1, st.worlds.done) });
    return out;
  },
  actions: [
    {
      id: 'tasowania',
      label: `${fmtInt(RESAMPLES)} tasowań`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS + 10);
        if (st.bySamples) return { ...st, sampleP: samplePermP(st.before, st.after, RESAMPLES, rng) };
        const scan = permScan(st.before, st.after, rng, { fineFrom: st.s.cells ? K : undefined, threshold: st.threshold, perSession: st.s.m });
        return { ...st, scan };
      },
    },
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, alarms: 0 };
        const limit = ALPHA * (WORLD_SHUFFLES + 1) - 1;
        for (let i = 0; i < WORLDS; i++) {
          const d = drawWorld(st.s, rng);
          const alarm = st.bySamples ? samplePermP(d.before, d.after, WORLD_SHUFFLES, rng, limit) <= ALPHA : sessionAlarm(d.before, d.after, WORLD_SHUFFLES, rng);
          w = { done: w.done + 1, alarms: w.alarms + (alarm ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
