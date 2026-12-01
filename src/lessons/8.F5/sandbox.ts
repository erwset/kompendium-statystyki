/**
 * Lekcja 8.F5 — piaskownica: losowe sondy w hali, układ wartości (brak / spadek od ściany / gorące miejsce / dwa),
 * siła, szum, liczba tasowań, przegląd wszystkich ułożeń (do 8 sond), druga macierz (czas klatki / liczba graczy).
 * Odczyty: r, wartość p z ułożeń sond, wartość p naiwna (pary jak niezależne), rozrzut r bez związku.
 * Akcja „1 000 światów”: odsetek alarmów testu Mantela i testu naiwnego przy tych ustawieniach.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { BlockItem, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { pearsonTest } from '../../stats/htest';
import {
  ALPHA, HALL, alarmsFor, differenceMatrix, distanceMatrix, drawPlayers, drawWorld, exactDistribution, mantelSetup, monteCarlo, naiveSd, pairCount, rOf, identity, upperPairs, type Pattern,
} from './model';
import { rHistogram, scatterPlot } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
const EXACT_MAX = 8;
const STREAM_WORLD = 31;
const STREAM_PLAYERS = 32;
const STREAM_SHUFFLE = 33;
const STREAM_WORLDS = 34;
const CAM = flatCamera(23.4, 13, [0, 0, 0]);

interface Settings {
  n: number;
  pattern: Pattern;
  strength: number;
  noise: number;
  resamples: number;
  all: boolean;
  players: boolean;
}

interface State {
  s: Settings;
  x: number[];
  z: number[];
  vals: number[];
  a: Float64Array;
  b: Float64Array;
  r: number;
  rs: Float64Array;
  exact: boolean;
  p: number;
  pNaive: number;
  sd: number;
  worlds: { done: number; mantel: number; naive: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return {
    n: Math.max(4, Math.min(40, Math.round(Number(p.n)))),
    pattern: (['brak', 'sciana', 'srodek', 'dwa'].includes(String(p.uklad)) ? String(p.uklad) : 'brak') as Pattern,
    strength: Number(p.sila),
    noise: Number(p.szum),
    resamples: Number(p.tasowania),
    all: p.wszystkie === true,
    players: p.gracze === true,
  };
}

const pNaiveText = (p: number): string => (!Number.isFinite(p) ? '—' : p < 0.0001 ? '< 0,0001' : fmtFixed(p, 4));

function sd(xs: Float64Array): number {
  let m = 0;
  for (const x of xs) m += x;
  m /= xs.length;
  let ss = 0;
  for (const x of xs) ss += (x - m) ** 2;
  return Math.sqrt(ss / xs.length);
}

function analyse(s: Settings, env: Env): State {
  const world = drawWorld(s.n, s.pattern, s.strength, s.noise, env.rng(STREAM_WORLD));
  const vals = s.players ? drawPlayers(world, s.strength, env.rng(STREAM_PLAYERS)) : world.v;
  const A = distanceMatrix(world.x, world.z);
  const B = differenceMatrix(vals);
  const setup = mantelSetup(A, B, s.n);
  const r = rOf(setup, identity(s.n));
  const exact = s.all && s.n <= EXACT_MAX;
  let rs: Float64Array;
  let p: number;
  if (exact) {
    const e = exactDistribution(setup);
    rs = e.rs;
    p = e.count / e.total;
  } else {
    const mc = monteCarlo(setup, r, env.rng(STREAM_SHUFFLE), s.resamples);
    rs = mc.rs;
    p = mc.p;
  }
  const a = upperPairs(A, s.n);
  const b = upperPairs(B, s.n);
  return { s, x: world.x, z: world.z, vals, a, b, r, rs, exact, p, pNaive: pearsonTest(a, b, 'greater').pValue, sd: sd(rs), worlds: null };
}

// ───────────────────────────── obraz ─────────────────────────────

const MAP = { x0: -11.2, top: 9.4, w: 10.8 };

function view(st: State) {
  const k = MAP.w / HALL.w;
  const lo = Math.min(...st.vals);
  const hi = Math.max(...st.vals);
  const spheres: BlockItem[] = st.x.map((x, i) => ({
    key: `s${i}`,
    pos: [MAP.x0 + x * k, MAP.top - st.z[i] * k, 0.05],
    size: 0.3,
    color: 'orange',
    opacity: hi > lo ? 0.25 + (0.75 * (st.vals[i] - lo)) / (hi - lo) : 0.6,
    tags: ['sonda'],
    info: `sonda ${i + 1}: ${st.s.players ? `${fmtInt(st.vals[i])} graczy` : `${fmtFixed(st.vals[i], 1)} ms`}`,
  }));
  const m = pairCount(st.s.n);
  const unitName = st.s.players ? 'różnica liczby graczy' : 'różnica czasu klatki (ms)';
  const yMax = st.s.players ? Math.max(2, Math.ceil(Math.max(...st.b))) : Math.max(0.5, Math.ceil(Math.max(...st.b) * 2) / 2);
  const labels: LabelItem[] = [{ key: 'hala', pos: [MAP.x0, MAP.top + 0.75, 0], text: `plan hali (${fmtInt(HALL.w)} × ${fmtInt(HALL.d)} m)`, style: 'muted', anchor: 'left', keepLit: true }];
  if (st.worlds) labels.push({ key: 'swiaty', pos: [-11.2, 0.9, 0], text: `${fmtInt(st.worlds.done)} światów: Mantel ${fmtPct(st.worlds.mantel / Math.max(1, st.worlds.done), 1)}, naiwny ${fmtPct(st.worlds.naive / Math.max(1, st.worlds.done), 1)}`, style: 'value', anchor: 'left' });
  return {
    camera: CAM,
    actors: [
      { kind: 'plane' as const, id: 'hala', center: [MAP.x0 + (HALL.w * k) / 2, MAP.top - (HALL.d * k) / 2, -0.05] as [number, number, number], size: [HALL.w * k, HALL.d * k] as [number, number], normal: 'z' as const, color: 'neutral' as const, opacity: 0.16, outline: true },
      { kind: 'blocks' as const, id: 'sondy', shape: 'sphere' as const, items: spheres },
      ...scatterPlot({
        id: 'wykres',
        a: st.a,
        b: st.b,
        xDomain: [0, 90],
        yDomain: [0, yMax],
        left: 2.9,
        right: 11.3,
        axisY: 4.3,
        top: 9.0,
        xTitle: 'odległość między sondami (m)',
        yTitle: unitName,
        yFormat: st.s.players ? (v) => fmtInt(v) : (v) => fmtFixed(v, 1),
        xTicks: 3,
        yTicks: 4,
        size: m > 100 ? 0.1 : 0.2,
        fit: true,
      }),
      ...rHistogram({ id: 'swiat', rs: st.rs, obs: st.r, naiveM: m, showNaive: true, domain: [-1, 1], bins: 40, x0: -11, x1: 11, axisY: -8.3, top: -1.5, obsText: `r = ${fmtFixed(st.r, 3)}` }),
      { kind: 'labels' as const, id: 'sandbox-podpisy', items: labels },
    ],
    caption: 'Im mocniejszy pomarańcz, tym dłuższy czas klatki sondy. Szara przerywana krzywa to rachunek naiwny.',
  };
}

// ───────────────────────────── demo ─────────────────────────────

export const sandbox: Demo<State> = {
  intro: `Piaskownica losuje nowe sondy w hali (nie te z lekcji) i układ wartości z suwaków, więc liczby różnią się od kroków. Inne rozmieszczenie: pole „Ziarno” pod sceną. Do ${fmtInt(EXACT_MAX)} sond test przegląda wszystkie ułożenia (przełącznik „wszystkie ułożenia”); przy większej liczbie sond, albo po wyłączeniu przełącznika, losuje tasowania sond. „Druga macierz” zamienia czas klatki na liczbę graczy przy sondzie. Przycisk „${fmtInt(WORLDS)} światów” puszcza nowe światy z tymi ustawieniami i liczy, jak często alarmuje test Mantela i jak często test naiwny; z układem „brak związku” zobaczysz alarmy bez żadnego związku: test Mantela alarmuje w ok. ${fmtPct(ALPHA)} światów, test naiwny częściej.`,
  params: [
    { id: 'n', label: 'liczba sond', kind: 'slider', default: 8, min: 4, max: 40, step: 1, format: (v) => fmtInt(v) },
    {
      id: 'uklad',
      label: 'układ wartości',
      kind: 'choice',
      default: 'sciana',
      options: [
        { value: 'brak', label: 'brak związku' },
        { value: 'sciana', label: 'spadek od lewej ściany' },
        { value: 'srodek', label: 'gorące miejsce w środku' },
        { value: 'dwa', label: 'dwa gorące miejsca' },
      ],
    },
    { id: 'sila', label: 'siła układu (ms)', kind: 'slider', default: 1, min: 0, max: 3, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'szum', label: 'szum pomiaru (ms)', kind: 'slider', default: 0.4, min: 0.1, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'tasowania', label: 'liczba tasowań', kind: 'slider', default: 999, values: [999, 1999, 4999, 9999], format: (v) => fmtInt(v) },
    { id: 'wszystkie', label: `wszystkie ułożenia (do ${fmtInt(EXACT_MAX)} sond)`, kind: 'toggle', default: true },
    { id: 'gracze', label: 'druga macierz: liczba graczy zamiast czasu klatki', kind: 'toggle', default: false },
  ],
  init: (env) => analyse(settings(env), env),
  view,
  readouts: (st) => {
    const m = pairCount(st.s.n);
    const how = st.exact ? `wszystkie ${fmtCount(st.rs.length, 'ułożenie', 'ułożenia', 'ułożeń')}` : st.s.n > EXACT_MAX ? `${fmtInt(st.rs.length)} losowych tasowań (wszystkich ułożeń jest za dużo)` : `${fmtInt(st.rs.length)} losowych tasowań`;
    const out: Readout[] = [
      { label: 'r (korelacja par)', text: fmtFixed(st.r, 3), value: st.r, strong: true },
      { label: 'liczba par', text: fmtInt(m), value: m },
      { label: 'sposób liczenia p', text: how },
      { label: 'wartość p z ułożeń sond', text: fmtP(st.p), strong: true },
      { label: 'wartość p naiwna (pary jak niezależne)', text: pNaiveText(st.pNaive) },
      { label: 'typowy rozrzut r bez związku', text: fmtFixed(st.sd, 3), value: st.sd },
      { label: 'typowy rozrzut r przy niezależnych parach', text: fmtFixed(naiveSd(m), 3), value: naiveSd(m) },
    ];
    if (st.worlds) {
      const d = Math.max(1, st.worlds.done);
      out.push({ label: 'alarmy testu Mantela w światach', text: fmtPct(st.worlds.mantel / d, 1), value: st.worlds.mantel / d, strong: true }, { label: 'alarmy testu naiwnego w światach', text: fmtPct(st.worlds.naive / d, 1), value: st.worlds.naive / d });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, mantel: 0, naive: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const world = drawWorld(st.s.n, st.s.pattern, st.s.strength, st.s.noise, rng);
          const vals = st.s.players ? drawPlayers(world, st.s.strength, rng) : world.v;
          const al = alarmsFor(world.x, world.z, vals, rng);
          w = { done: w.done + 1, mantel: w.mantel + (al.mantel ? 1 : 0), naive: w.naive + (al.naive ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
