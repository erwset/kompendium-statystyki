/** Lekcja 5.18 — piaskownica: rozmiar i przesunięcie siatki, tło, siła i promień skupiska A, poprawka na brzeg. */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Vec3 } from '../../engine/types';
import { countInVoxels, voxelIndex } from '../../world';
import type { MapStats, World } from './model';
import { A_COUNT, A_RADIUS, BG_COUNT, B_MIN_DIST, LAYER_DIMS, MID, drawWorld, hottestFar, mapStats } from './model';
import { avg, m, sceneOf } from './scene';

interface SandboxState {
  w: World;
  ms: MapStats;
  bPts: Vec3[];
  radius: number;
  bgCount: number;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const divides = (size: number): boolean => LAYER_DIMS.every((d) => Math.abs(d / size - Math.round(d / size)) < 1e-9);

export const sandbox: Demo<SandboxState> = {
  params: [
    // tylko rozmiary dzielące warstwę 14 × 2 × 6 m: każdy woksel pełny, więc typowe maksimum liczone dla pełnych wokseli jest prawdziwe
    { id: 'rozmiar', label: 'Rozmiar woksela', kind: 'slider', default: MID, values: [0.25, 0.5, 1, 2], format: (v) => m(v) },
    { id: 'sx', label: 'Przesunięcie w x (część woksela)', kind: 'slider', default: 0, min: 0, max: 1, step: 0.25, format: (v) => fmtFixed(v, 2) },
    { id: 'sz', label: 'Przesunięcie w z (część woksela)', kind: 'slider', default: 0, min: 0, max: 1, step: 0.25, format: (v) => fmtFixed(v, 2) },
    { id: 'tlo', label: 'Przycięcia tła', kind: 'slider', default: BG_COUNT, min: 100, max: 5000, step: 4, format: (v) => fmtInt(v) },
    { id: 'sila', label: 'Siła skupiska A (przycięcia)', kind: 'slider', default: A_COUNT, min: 0, max: 100, step: 1, format: (v) => fmtInt(v) },
    { id: 'promien', label: 'Promień A', kind: 'slider', default: A_RADIUS, min: 0.2, max: 2, step: 0.1, format: (v) => m(v) },
    { id: 'poprawka', label: 'Poprawka na brzeg', kind: 'toggle', default: false },
    { id: 'prawda', label: 'Pokaż prawdę', kind: 'toggle', default: false },
    { id: 'gora', label: 'Widok z góry', kind: 'toggle', default: false },
  ],
  init(env) {
    const size = num(env.params.rozmiar, MID), bgCount = Math.round(num(env.params.tlo, BG_COUNT)), radius = num(env.params.promien, A_RADIUS);
    const w = drawWorld(env, bgCount, Math.round(num(env.params.sila, A_COUNT)), radius);
    const probe = mapStats(w, [], { size, sx: num(env.params.sx, 0) * size, sz: num(env.params.sz, 0) * size }, bgCount);
    const far = hottestFar(probe.grid, countInVoxels(probe.grid, [...w.bg, ...w.a]), B_MIN_DIST + Math.max(0, radius - A_RADIUS));
    const bPts = [...w.bg, ...w.a].filter((p) => voxelIndex(probe.grid, p) === far.voxel);
    return { w, bPts, radius, bgCount, ms: mapStats(w, bPts, probe.setting, bgCount) };
  },
  view(s, env) {
    const size = s.ms.setting.size;
    const warn = divides(size) ? '' : ` Rozmiar ${m(size)} nie dzieli warstwy (wysokość ${m(LAYER_DIMS[1])}): nie każdy woksel jest pełny, więc odczyty typowego maksimum są tu zawyżone.`;
    return sceneOf({ w: s.w, bPts: s.bPts, map: s.ms, top: env.params.gora === true, truth: env.params.prawda === true, truthRadius: s.radius, correction: env.params.poprawka === true,
      caption: `B = najgorętszy woksel z dala od A. Obwódka = ponad typowym maksimum tła (${fmtInt(s.ms.tmax.median)}).${warn}` });
  },
  readouts(s) {
    const { ms } = s;
    let max = 0;
    for (const c of ms.counts) if (c > max) max = c;
    const t = ms.tmax;
    const d = Math.max(t.median, 1);
    return [
      { label: 'liczba wokseli (pełnych)', text: `${fmtInt(ms.grid.count)} (${fmtFixed(t.n, 1)})`, value: ms.grid.count },
      { label: 'średnio w wokselu (tło)', text: avg(t.mean), value: t.mean, tag: 'mapa' },
      { label: 'największy woksel', text: fmtInt(max), value: max },
      { label: 'typowe maksimum tła (mediana / 95%)', text: `${fmtInt(t.median)} / ${fmtInt(t.q95)}`, value: t.median, strong: true },
      { label: 'A / typowe maksimum', text: `${fmtInt(ms.a.count)} / ${fmtInt(d)} = ${fmtFixed(ms.a.count / d, 2)}`, value: ms.a.count / d, tag: 'A' },
      { label: 'B / typowe maksimum', text: `${fmtInt(ms.b.count)} / ${fmtInt(d)} = ${fmtFixed(ms.b.count / d, 2)}`, value: ms.b.count / d, tag: 'B' },
    ];
  },
  intro: 'Zmieniaj rozmiar woksela i przesunięcie siatki. Ustaw siłę skupiska A na 0: każdy „gorący punkt” jest wtedy szumem i znika po zmianie rozmiaru albo przesunięciu. Liczba pełnych wokseli = objętość warstwy / objętość woksela — z niej liczymy typowe maksimum.',
};
