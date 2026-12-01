/**
 * Lekcja 8.G2 — piaskownica: szereg z pamięcią szumu, skokiem w połowie, trendem i rytmem dobowym;
 * na żywo korelogram, wykres par, Q Ljunga–Boxa, efektywna liczebność i dwa przedziały; akcja „1 000 szeregów”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { chi2Sf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { DAILY_PATTERN } from '../../world';
import { Z95, acfList, bandOf, chi2Crit, effectiveN, memoryNoise, meanOf, quickLB, sdOf } from './model';
import { corrActors, pairsActors, seriesActors } from './scene';

const N_VALUES = [20, 30, 45, 60, 90, 120, 200, 360, 720, 1440];
const LEVEL_MS = 19.7;
const NOISE_SD = 0.8;
const DAILY_AMP = 0.8;
const SERIES = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_SERIES = 4;
const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const R_SERIES = bandFromPx(76, 664, 40, 200, CAM);
const R_CORR = bandFromPx(90, 330, 330, 520, CAM);
const R_PAIRS = bandFromPx(430, 600, 330, 500, CAM);

interface Settings {
  n: number;
  phi: number;
  jump: number;
  trend: number;
  daily: boolean;
  h: number;
  lag: number;
  /** h z suwaka (przed przycięciem do długości szeregu). */
  hWanted: number;
}

interface SandboxState {
  s: Settings;
  xs: number[];
  runs: { done: number; alarms: number; anyOutside: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  const n = Number(p.n);
  return { n, phi: Number(p.phi), jump: Number(p.jump), trend: Number(p.trend), daily: p.daily === true, h: Math.min(Number(p.h), n - 2), lag: Math.min(Number(p.lag), n - 2), hWanted: Number(p.h) };
}

function draw(s: Settings, rng: Rng): number[] {
  const noise = memoryNoise(s.n, s.phi, NOISE_SD, rng);
  return Array.from(noise, (e, i) => LEVEL_MS + e + (i >= Math.floor(s.n / 2) ? s.jump : 0) + s.trend * i + (s.daily ? DAILY_AMP * DAILY_PATTERN[i % DAILY_PATTERN.length] : 0));
}

const r1Safe = (r: number): number => Math.max(-0.95, Math.min(0.95, r));

/** Pamięć szumu, z której wygenerowano szereg z kroków (docs/specs/8.G2.md). */
const PHI_DEFAULT = 0.6;

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe szeregi z tą samą pamięcią co szereg z kroków (${fmtFixed(PHI_DEFAULT, 1)}), ale to inne losowanie, więc jeden szereg może wyjść wyraźnie inaczej (pole „Ziarno” pod sceną). Zmieniaj pamięć szumu, skok w połowie, trend i rytm dobowy; patrz na korelogram, Q i przedziały. „${fmtInt(SERIES)} szeregów” pokazuje, jak często test alarmuje przy tych ustawieniach.`,
  params: [
    { id: 'n', label: 'liczba punktów', kind: 'slider', default: 60, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'phi', label: 'pamięć szumu (autokorelacja sąsiadów)', kind: 'slider', default: PHI_DEFAULT, min: -0.9, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'jump', label: 'skok poziomu w połowie (ms)', kind: 'slider', default: 0, min: 0, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'trend', label: 'trend (ms na punkt)', kind: 'slider', default: 0, min: 0, max: 0.05, step: 0.005, format: (v) => fmtFixed(v, 3) },
    { id: 'daily', label: 'rytm dobowy (punkty to godziny)', kind: 'toggle', default: false },
    { id: 'h', label: 'h — liczba opóźnień w teście', kind: 'slider', default: 10, min: 1, max: 40, step: 1, format: (v) => fmtInt(v) },
    { id: 'lag', label: 'opóźnienie na wykresie par', kind: 'slider', default: 1, min: 1, max: 20, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, xs: draw(s, env.rng(STREAM_SANDBOX)), runs: null };
  },
  view: (st) => {
    const { s, xs } = st;
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of xs) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const domain: [number, number] = [Math.floor(lo * 2) / 2, Math.max(Math.ceil(hi * 2) / 2, Math.floor(lo * 2) / 2 + 1)];
    const word = s.daily ? 'godzina' : 'minuta';
    return {
      camera: CAM,
      actors: [
        ...seriesActors({ id: 'pias-szereg', xs, rect: R_SERIES, domain, timeTitle: word }),
        ...corrActors({ id: 'pias-kor', acf: acfList(xs, s.h), band: bandOf(s.n), rect: R_CORR, domain: [-1, 1] }),
        ...pairsActors({ id: 'pias-pary', xs, lag: s.lag, rect: R_PAIRS, domain, notes: [], notesX: R_PAIRS.x1, timeWord: word }),
      ],
      caption: `Szereg (${fmtCount(s.n, 'punkt', 'punkty', 'punktów')}), korelogram dla opóźnień 1–${fmtInt(s.h)} i pary (t, t + ${fmtInt(s.lag)}).`,
    };
  },
  readouts: (st) => {
    const { s, xs } = st;
    const acf = acfList(xs, s.h);
    const lb = quickLB(xs, s.h);
    const sd = sdOf(xs);
    const neff = effectiveN(s.n, r1Safe(acf[0]));
    const m = meanOf(xs);
    const out: Readout[] = [
      { label: 'autokorelacje 1, 2, 3', text: acf.slice(0, 3).map((r) => fmtFixed(r, 3)).join('; ') },
      { label: 'pas (szereg bez pamięci)', text: `± ${fmtFixed(bandOf(s.n), 3)}` },
      { label: `Q Ljunga–Boxa (h = ${fmtInt(s.h)})`, text: fmtFixed(lb.q, 2), value: lb.q, strong: true },
      { label: 'wartość p', text: fmtP(chi2Sf(lb.q, s.h)), strong: true },
      { label: 'efektywna liczebność (z autokorelacji 1)', text: acf[0] < 0 ? `${fmtNum(neff, 1)} (więcej niż liczba punktów: przy naprzemienności sąsiedzi się znoszą i średnia jest pewniejsza niż przy niezależnych pomiarach)` : fmtNum(neff, 1), value: neff },
      { label: 'przedział naiwny', text: `${fmtFixed(m, 2)} ± ${fmtFixed((Z95 * sd) / Math.sqrt(s.n), 3)} ms` },
      { label: 'przedział z poprawką', text: `${fmtFixed(m, 2)} ± ${fmtFixed((Z95 * sd) / Math.sqrt(neff), 3)} ms` },
    ];
    if (s.hWanted > s.h) out.push({ label: 'uwaga', text: `h przycięte do ${fmtInt(s.h)} (szereg za krótki)` });
    if (st.runs) {
      out.push({ label: 'alarmy Ljunga–Boxa w szeregach', text: fmtPct(st.runs.alarms / Math.max(1, st.runs.done), 1), value: st.runs.alarms / Math.max(1, st.runs.done) });
      out.push({ label: 'szeregi z co najmniej jednym słupkiem poza pasem', text: fmtPct(st.runs.anyOutside / Math.max(1, st.runs.done), 1), value: st.runs.anyOutside / Math.max(1, st.runs.done) });
    }
    return out;
  },
  actions: [
    {
      id: 'szeregi',
      label: `${fmtInt(SERIES)} szeregów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SERIES);
        const crit = chi2Crit(st.s.h);
        let r = { done: 0, alarms: 0, anyOutside: 0 };
        for (let i = 0; i < SERIES; i++) {
          const lb = quickLB(draw(st.s, rng), st.s.h);
          r = { done: r.done + 1, alarms: r.alarms + (lb.q > crit ? 1 : 0), anyOutside: r.anyOutside + (lb.outside > 0 ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < SERIES) yield { ...st, runs: r };
        }
        return { ...st, runs: r };
      },
      progress: (st) => (st.runs ? st.runs.done / SERIES : 0),
    },
  ],
};
