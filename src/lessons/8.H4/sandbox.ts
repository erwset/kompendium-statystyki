/**
 * Lekcja 8.H4 — piaskownica: nowa mapa Areny z mechanizmu (obszar przy telebimie, szybki róg, spadek wzdłuż x, szum),
 * wygładzanie, szachownica, odjęcie prostej, wybór sąsiedztwa; I Morana ze wzoru i z tasowań.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { CELLS, DEFAULT_MAP, SANDBOX_RESAMPLES, STREAM_SANDBOX, STREAM_SANDBOX_PERM, checkerboard, detrendX, drawMap, effectiveN, moran, quadrants, shuffleDraw, smooth, type Hood, type MapSettings, type Moran } from './model';
import { arenaActors, moranPlotActors, projector } from './scene';

const CAM = flatCamera(23.4, 13);
const AREA = SCENE_AREA.piaskownica;
const px = (l: number, r: number, t: number, b: number) => bandFromPx(l, r, t, b, CAM, AREA);
const FRAME = px(30, 654, 46, 330);
const TITLE = px(20, 21, 20, 21);
const PLOT = px(150, 390, 380, 556);
const LEGEND_X = px(430, 431, 0, 1).x0;
const LEGEND_TOP = px(0, 1, 400, 401).y1;
const LEGEND_STEP = px(0, 1, 0, 24).y1 - px(0, 1, 24, 25).y1;
const { proj, scale } = projector(FRAME);
const CHUNK = 100;

export const HOOD_OPTIONS: Array<{ value: Hood; label: string }> = [
  { value: 'sciana', label: 'wspólna ściana' },
  { value: 'krawedz', label: 'wspólna krawędź' },
  { value: 'wierzcholek', label: 'wspólny wierzchołek' },
  { value: 'poziomo', label: 'tylko w poziomie (ściana)' },
];

interface Settings extends MapSettings {
  smooth: number;
  hood: Hood;
  detrend: boolean;
  checker: boolean;
}

export interface SandboxState {
  s: Settings;
  values: number[];
  m: Moran;
  perm: { values: number[]; done: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  const hood = HOOD_OPTIONS.some((o) => o.value === p.sasiedztwo) ? (p.sasiedztwo as Hood) : 'sciana';
  return { screen: Number(p.sila), radius: Number(p.promien), corner: Number(p.rog), trend: Number(p.spadek), noise: Number(p.szum), smooth: Number(p.wygladzanie), hood, detrend: p.prosta === true, checker: p.szachownica === true };
}

/** Mapa po kolei: mechanizm → wygładzanie → szachownica (przestawienie wartości) → odjęcie prostej wzdłuż x. */
export function sandboxValues(s: Settings, env: Env): number[] {
  let v = drawMap(s, env.rng(STREAM_SANDBOX));
  if (s.smooth > 0) v = smooth(v, s.smooth);
  if (s.checker) v = checkerboard(v);
  if (s.detrend) v = detrendX(v);
  return v;
}

function permP(st: SandboxState): number | null {
  if (!st.perm || st.perm.done === 0) return null;
  const far = Math.abs(st.m.I - st.m.expected) - 1e-12;
  const extreme = st.perm.values.filter((v) => Math.abs(v - st.m.expected) >= far).length;
  return (extreme + 1) / (st.perm.done + 1);
}

export const sandbox: Demo<SandboxState> = {
  intro:
    'Piaskownica losuje nową mapę Areny (inną niż w krokach) z tego samego mechanizmu: obszar wolnych klatek przy telebimie, szybki górny róg, szum sond. Zmieniaj suwaki i patrz na wykres Morana i I. Spróbuj: spadek wzdłuż x bez telebimu (wysokie I bez obszaru), „odejmij prostą”, „szachownica” (I ujemne), wygładzanie na mapie z samym szumem, sąsiedztwo „tylko w poziomie”. Inne losowanie: pole „Ziarno” pod sceną.',
  params: [
    { id: 'sila', label: 'siła obszaru przy telebimie (ms)', kind: 'slider', default: DEFAULT_MAP.screen, min: 0, max: 6, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'promien', label: 'promień obszaru (m)', kind: 'slider', default: DEFAULT_MAP.radius, min: 1, max: 5, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'rog', label: 'siła szybkiego rogu (ms)', kind: 'slider', default: DEFAULT_MAP.corner, min: 0, max: 4, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'spadek', label: 'spadek wzdłuż x (ms na woksel)', kind: 'slider', default: DEFAULT_MAP.trend, min: 0, max: 0.8, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'szum', label: 'szum sondy (ms)', kind: 'slider', default: DEFAULT_MAP.noise, min: 0.2, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'wygladzanie', label: 'wygładzanie a', kind: 'slider', default: 0, min: 0, max: 0.5, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sasiedztwo', label: 'sąsiedztwo', kind: 'choice', default: 'sciana', options: HOOD_OPTIONS },
    { id: 'prosta', label: 'odejmij prostą wzdłuż x', kind: 'toggle', default: false },
    { id: 'szachownica', label: 'szachownica', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    const values = sandboxValues(s, env);
    return { s, values, m: moran(values, s.hood), perm: null };
  },
  view: (st) => {
    const actors = arenaActors(st.values, { proj, scale });
    actors.push({ kind: 'labels', id: 'pias-podpisy', items: [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `nowa mapa: ${fmtCount(CELLS, 'woksel', 'woksele', 'wokseli')}, I = ${fmtFixed(st.m.I, 3)}`, style: 'title', anchor: 'left' }] });
    actors.push(...moranPlotActors(st.m, { plot: PLOT, legendX: LEGEND_X, legendTop: LEGEND_TOP, legendStep: LEGEND_STEP, opacity: 1, slopeOpacity: 1 }));
    return { camera: CAM, actors, caption: 'Góra — Arena (pomarańczowe wolniej niż średnia mapy, niebieskie szybciej); dół — wykres Morana z prostą o nachyleniu I.' };
  },
  readouts: (st) => {
    const m = st.m;
    const q = quadrants(m);
    const out: Readout[] = [
      { label: 'I Morana', text: fmtFixed(m.I, 3), value: m.I, tag: 'prosta', strong: true },
      { label: 'I bez związku = −1 / (liczba wokseli − 1)', text: fmtFixed(m.expected, 3), value: m.expected },
      { label: 'odchylenie I przy tasowaniu (wzór)', text: fmtFixed(m.sd, 3), value: m.sd },
      { label: 'z = (I − I bez związku) / odchylenie', text: fmtFixed(m.z, 2), value: m.z },
      { label: 'wartość p ze wzoru (dwustronnie)', text: fmtP(m.p), strong: true },
      { label: 'ćwiartki: wolny–wolni / szybki–szybcy / wolny–szybcy / szybki–wolni', text: q.map((v) => fmtInt(v)).join(' / ') },
      m.I >= 0
        ? { label: 'efektywna liczebność ≤ liczba wokseli × (1 − I) / (1 + I)', text: fmtFixed(effectiveN(CELLS, m.I), 1), value: effectiveN(CELLS, m.I) }
        : { label: 'efektywna liczebność ≤ liczba wokseli × (1 − I) / (1 + I)', text: '— (górna granica tylko dla I ≥ 0)' },
    ];
    const p = permP(st);
    if (p !== null && st.perm) out.push({ label: `wartość p z ${fmtInt(st.perm.done)} tasowań (dwustronnie)`, text: fmtFixed(p, 3), value: p });
    return out;
  },
  actions: [
    {
      id: 'tasowania',
      label: `${fmtInt(SANDBOX_RESAMPLES)} tasowań`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_PERM);
        const draw = shuffleDraw(st.values, st.s.hood);
        const values: number[] = [];
        for (let i = 0; i < SANDBOX_RESAMPLES; i++) {
          values.push(draw(rng));
          if ((i + 1) % CHUNK === 0 && i + 1 < SANDBOX_RESAMPLES) yield { ...st, perm: { values: [...values], done: values.length } };
        }
        return { ...st, perm: { values, done: values.length } };
      },
      progress: (st) => (st.perm ? st.perm.done / SANDBOX_RESAMPLES : 0),
    },
  ],
};
