/**
 * Lekcja 8.H5 — piaskownica: nowa mapa Areny (obszar przy telebimie, szybki róg, szum sondy — albo przycięcia z obecnością
 * jak w pułapce 2), Gi* z wybranym otoczeniem i poprawką na wielokrotność, wskazany woksel i akcja „100 map z szumu”.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { ALPHA, CELLS, CORRECTIONS, DEFAULT_MAP, EXAMPLE, HOOD_OPTIONS, MAP_KINDS, SANDBOX_MAPS, STREAM_SANDBOX, STREAM_SANDBOX_BATCH, giStar, litOf, noiseBatch, pTwoSided, sandboxMap, voxelBox, type Correction, type GiMap, type Hood, type MapKind, type MapParams } from './model';
import { LAYER_GAP, arenaActors, fmtPv, projector, pruneHidden } from './scene';

const CAM = flatCamera(23.4, 13);
const AREA = SCENE_AREA.piaskownica;
const px = (l: number, r: number, t: number, b: number) => bandFromPx(l, r, t, b, CAM, AREA);
const FRAME = px(30, 654, 46, 330);
const TITLE = px(20, 21, 20, 21);
const PLOT = px(130, 600, 395, 540);
const LEGEND_X = px(380, 381, 0, 1).x0;
const LEGEND_TOP = px(0, 1, 400, 401).y1;
const LEGEND_STEP = px(0, 1, 0, 24).y1 - px(0, 1, 24, 25).y1;
const VIEWS = [projector(FRAME, 0), projector(FRAME, LAYER_GAP)];
const BINS = 13;

interface Settings extends MapParams {
  hood: Hood;
  method: Correction;
  voxel: number;
  gap: boolean;
}

export interface SandboxState {
  s: Settings;
  values: number[];
  g: GiMap;
  raw: boolean[];
  adj: boolean[];
  batch: Array<{ raw: number; adj: number }> | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  const hood = HOOD_OPTIONS.some((o) => o.value === p.otoczenie) ? (p.otoczenie as Hood) : 'sciana';
  const method = CORRECTIONS.some((o) => o.value === p.poprawka) ? (p.poprawka as Correction) : 'bh';
  const kind = MAP_KINDS.some((o) => o.value === p.mapa) ? (p.mapa as MapKind) : 'czas';
  return { kind, strength: Number(p.sila), radius: Number(p.promien), noise: Number(p.szum), events: Number(p.zdarzenia), hood, method, voxel: Math.min(CELLS, Math.max(1, Math.round(Number(p.woksel)))) - 1, gap: p.rozsun === true };
}

const countOf = (xs: readonly boolean[]): number => xs.filter(Boolean).length;
const methodLabel = (m: Correction): string => CORRECTIONS.find((c) => c.value === m)!.label;

export const sandbox: Demo<SandboxState> = {
  intro:
    `Piaskownica losuje nową mapę Areny (inną niż w krokach). Dla czasu klatki: obszar wolnych klatek przy telebimie, szybki górny róg i szum sondy; dla przycięć: obecność graczy jak w pułapce 2 (najwięcej przy wejściu z Tunelu), ze stałym tempem przycięć i wzrostem przy telebimie. Ustaw siłę obszaru na 0 i naciśnij „${fmtInt(SANDBOX_MAPS)} map z szumu”: zobaczysz, ile wokseli świeci, gdy obszarów nie ma, bez poprawki i po niej. Przełącz mapę na „liczba przycięć”, a potem na „tempo przycięć”. Szum sondy działa tylko na czas klatki. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'sila', label: 'siła obszaru przy telebimie (ms)', kind: 'slider', default: 4, min: 0, max: 6, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'promien', label: 'promień obszaru (m)', kind: 'slider', default: 3, min: 1, max: 5, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'szum', label: 'szum sondy (ms)', kind: 'slider', default: DEFAULT_MAP.noise, min: 0.2, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'otoczenie', label: 'otoczenie', kind: 'choice', default: 'sciana', options: HOOD_OPTIONS },
    { id: 'poprawka', label: 'poprawka na wielokrotność', kind: 'choice', default: 'bh', options: CORRECTIONS },
    { id: 'mapa', label: 'rodzaj mapy', kind: 'choice', default: 'czas', options: MAP_KINDS },
    { id: 'zdarzenia', label: 'średnio zdarzeń na woksel (przycięcia)', kind: 'slider', default: 2, min: 0.2, max: 5, step: 0.2, format: (v) => fmtNum(v, 1) },
    { id: 'woksel', label: 'wskazany woksel (numer)', kind: 'slider', default: EXAMPLE + 1, min: 1, max: CELLS, step: 1, format: (v) => fmtInt(v) },
    { id: 'rozsun', label: 'rozsuń warstwy', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    const values = sandboxMap(s, env.rng(STREAM_SANDBOX));
    const g = giStar(values, s.hood);
    return { s, values, g, raw: litOf(g.z, 'brak'), adj: litOf(g.z, s.method), batch: null };
  },
  view: (st) => {
    const view = VIEWS[st.s.gap ? 1 : 0];
    const actors: ActorSpec[] = arenaActors({
      ...view,
      gap: st.s.gap ? LAYER_GAP : 0,
      values: st.values,
      mean: st.g.mean,
      sd: st.g.sd,
      cubes: 0.5,
      select: { voxel: st.s.voxel, hood: st.s.hood, opacity: 1 },
      spheres: { z: st.g.z, lit: st.adj, opacity: 1 },
    });
    const kind = { czas: 'czas klatki', liczby: 'liczba przycięć', tempo: 'tempo przycięć' }[st.s.kind];
    actors.push({ kind: 'labels', id: 'pias-podpisy', items: [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `nowa mapa: ${kind}; poprawka: ${methodLabel(st.s.method)}`, style: 'title', anchor: 'left' }] });
    actors.push(...histogramActors(st.batch));
    return { camera: CAM, actors: pruneHidden(actors), caption: 'Góra — Arena z kulkami Gi* (świecą po wybranej poprawce; obrys — wskazany woksel i jego otoczenie); dół — liczba świecących wokseli na mapach z samego szumu.' };
  },
  readouts: (st) => {
    const g = st.g;
    const i = st.s.voxel;
    const hot = (set: readonly boolean[]): number => set.filter((b, k) => b && g.z[k] > 0).length;
    const b = voxelBox(i);
    const place = `x ${fmtNum(b.x[0])}…${fmtNum(b.x[1])}, y ${fmtNum(b.y[0])}…${fmtNum(b.y[1])}, z ${fmtNum(b.z[0])}…${fmtNum(b.z[1])}`;
    const out: Readout[] = [
      { label: `świeci bez poprawki (p < ${fmtNum(ALPHA)})`, text: `${fmtInt(countOf(st.raw))} (gorących ${fmtInt(hot(st.raw))}, zimnych ${fmtInt(countOf(st.raw) - hot(st.raw))})`, value: countOf(st.raw), strong: true },
      { label: `świeci po poprawce (${methodLabel(st.s.method)})`, text: `${fmtInt(countOf(st.adj))} (gorących ${fmtInt(hot(st.adj))}, zimnych ${fmtInt(countOf(st.adj) - hot(st.adj))})`, value: countOf(st.adj), strong: true },
      { label: `Gi* wskazanego woksela (${place} m)`, text: fmtFixed(g.z[i], 2), value: g.z[i] },
      { label: 'wartość p wskazanego woksela (bez poprawki)', text: fmtPv(pTwoSided(g.z[i])), value: pTwoSided(g.z[i]) },
      { label: 'wskazany woksel po poprawce', text: st.adj[i] ? 'świeci' : 'nie świeci' },
    ];
    if (st.batch) {
      const n = st.batch.length;
      const mean = (f: (x: { raw: number; adj: number }) => number): number => st.batch!.reduce((a, x) => a + f(x), 0) / n;
      out.push(
        { label: `mapy z szumu (${fmtInt(n)}): średnio świeci bez poprawki`, text: fmtFixed(mean((x) => x.raw), 1), value: mean((x) => x.raw), strong: true },
        { label: `mapy z szumu: średnio świeci po poprawce (${methodLabel(st.s.method)})`, text: fmtFixed(mean((x) => x.adj), 2), value: mean((x) => x.adj), strong: true },
        { label: 'mapy z szumu z co najmniej jednym świecącym: bez poprawki / po poprawce', text: `${fmtInt(st.batch.filter((x) => x.raw > 0).length)} / ${fmtInt(st.batch.filter((x) => x.adj > 0).length)} z ${fmtInt(n)}` },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'mapy',
      label: `${fmtInt(SANDBOX_MAPS)} map z szumu`,
      run: function* (st, env) {
        yield st;
        return { ...st, batch: noiseBatch(st.s, st.s.hood, st.s.method, env.rng(STREAM_SANDBOX_BATCH)) };
      },
    },
  ],
};

/** Histogram: ile map z szumu miało 0, 1, 2… świecących wokseli — bez poprawki (szary) i po poprawce (akcent). */
function histogramActors(batch: SandboxState['batch']): ActorSpec[] {
  const maps = batch?.length ?? SANDBOX_MAPS;
  const cnt = (f: (x: { raw: number; adj: number }) => number): number[] => {
    const c = new Array<number>(BINS).fill(0);
    for (const x of batch ?? []) c[Math.min(BINS - 1, f(x))]++;
    return c;
  };
  const raw = cnt((x) => x.raw);
  const adj = cnt((x) => x.adj);
  const cell = (PLOT.x1 - PLOT.x0) / BINS;
  const w = cell * 0.4;
  const hh = (n: number): number => Math.max(0.001, (n / maps) * (PLOT.y1 - PLOT.y0));
  const bar = (key: string, k: number, side: number, n: number, color: 'muted' | 'accent'): BlockItem => ({ key, pos: [PLOT.x0 + (k + 0.5) * cell + side * w * 0.55, PLOT.y0 + hh(n) / 2, 0], size: [w, hh(n), 0.1], color, opacity: batch ? 1 : 0, tags: ['slupek'], info: `${fmtInt(n)} map` });
  const items: BlockItem[] = [];
  for (let k = 0; k < BINS; k++) items.push(bar(`r${k}`, k, -1, raw[k], 'muted'), bar(`a${k}`, k, 1, adj[k], 'accent'));
  const xTicks: AxisTick[] = Array.from({ length: BINS }, (_, k) => ({ t: (k + 0.5) / BINS, label: k === BINS - 1 ? `${fmtInt(k)}+` : fmtInt(k) }));
  const labels: LabelItem[] = [
    { key: 'l1', pos: [LEGEND_X, LEGEND_TOP, 0], text: 'bez poprawki', style: 'normal', color: 'muted', anchor: 'left', opacity: batch ? 1 : 0 },
    { key: 'l2', pos: [LEGEND_X, LEGEND_TOP - LEGEND_STEP, 0], text: 'po poprawce', style: 'normal', color: 'accent', anchor: 'left', opacity: batch ? 1 : 0 },
    { key: 'puste', pos: [(PLOT.x0 + PLOT.x1) / 2, (PLOT.y0 + PLOT.y1) / 2, 0], text: `Naciśnij „${fmtInt(SANDBOX_MAPS)} map z szumu”`, style: 'muted', anchor: 'center', opacity: batch ? 0 : 1 },
  ];
  return [
    { kind: 'axis', id: 'hist-os-x', from: [PLOT.x0, PLOT.y0, 0], to: [PLOT.x1, PLOT.y0, 0], ticks: xTicks, title: 'liczba świecących wokseli na mapie z samego szumu' },
    { kind: 'axis', id: 'hist-os-y', from: [PLOT.x0, PLOT.y0, 0], to: [PLOT.x0, PLOT.y1, 0], ticks: axisTicks([0, maps], 4, (v) => fmtInt(v)), tickDir: [-1, 0, 0], title: 'liczba map' },
    { kind: 'blocks', id: 'hist-slupki', shape: 'box', items },
    { kind: 'labels', id: 'hist-podpisy', items: labels },
  ];
}

