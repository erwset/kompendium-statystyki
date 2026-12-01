/**
 * Lekcja 8.H1 — piaskownica: nowe kolizje w Arenie z wybranego układu, test zliczeń przy wybranym rozmiarze
 * komórki, test w warstwach wysokości i akcja „rozsiania” (świat bez efektu z symulacji).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import { bandFromPx, flatCamera, type Band } from '../../engine/testCard';
import { SCENE_AREA } from '../../engine/pixels';
import { axisTicks, binCounts, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, Readout, Vec3 } from '../../engine/types';
import { chi2Cdf, chi2Sf } from '../../stats/dist';
import {
  ARENA,
  CELL_SIZES,
  SANDBOX_RESAMPLES,
  STREAM_SANDBOX,
  STREAM_SANDBOX_SIM,
  cellGrid,
  clusteredPoints,
  countCells,
  entranceWeight,
  heightWeight,
  layeredTest,
  regularPoints,
  summary,
  uniformScatter,
  weightedPoints,
  type CellSize,
} from './model';
import { arenaActors, fitScale, projector, type Cube } from './scene';
import { randomPointInBox } from '../../world';

const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const AREA = SCENE_AREA.piaskownica;
const FRAME: Band = bandFromPx(30, 654, 50, 360, CAM, AREA);
const HIST: Band = bandFromPx(40, 644, 392, 590, CAM, AREA);
const TITLE = bandFromPx(20, 21, 20, 21, CAM, AREA);
const PITCH = 0.5;
const CHUNK = 100;

export const PATTERNS = [
  { value: 'losowy', label: 'losowy' },
  { value: 'skupiony', label: 'skupiony' },
  { value: 'regularny', label: 'regularny' },
  { value: 'wysokosc', label: 'zależny od wysokości' },
  { value: 'wejscie', label: 'zależny od odległości od wejścia' },
];

const SIZE_OPTIONS = CELL_SIZES.map((s) => ({ value: String(s), label: s === 'plastry' ? 'plastry 2 × 6 × 6 m' : `${fmtNum(s, 1)} m` }));
const sizeOf = (v: unknown): CellSize => (v === 'plastry' ? 'plastry' : (Number(v) as CellSize));

interface Settings {
  size: CellSize;
  n: number;
  pattern: string;
  spread: number;
  strength: number;
  layers: boolean;
  yaw: number;
}

export interface SandboxState {
  s: Settings;
  points: Vec3[];
  counts: number[];
  sim: { values: number[]; done: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { size: sizeOf(p.rozmiar), n: Number(p.n), pattern: String(p.uklad), spread: Number(p.rozrzut), strength: Number(p.sila), layers: p.warstwy === true, yaw: Number(p.obrot) };
}

export function drawPattern(s: Pick<Settings, 'n' | 'pattern' | 'spread' | 'strength'>, rng: Parameters<typeof randomPointInBox>[1]): Vec3[] {
  switch (s.pattern) {
    case 'skupiony':
      return clusteredPoints(s.n, 7, s.spread, rng);
    case 'regularny':
      return regularPoints(s.n, rng);
    case 'wysokosc':
      return weightedPoints(s.n, heightWeight(s.strength), s.strength, rng);
    case 'wejscie':
      return weightedPoints(s.n, entranceWeight(s.strength), s.strength, rng);
    default:
      return Array.from({ length: s.n }, () => randomPointInBox(ARENA, rng));
  }
}

const twoSided = (chi2: number, df: number): number => Math.min(1, 2 * Math.min(chi2Sf(chi2, df), chi2Cdf(chi2, df)));

function cubesOf(counts: readonly number[], size: CellSize): Cube[] {
  if (size === 'plastry') return [];
  const [nx, ny] = cellGrid(size).dims;
  const out: Cube[] = [];
  counts.forEach((n, i) => {
    if (n <= 0) return;
    const ix = i % nx;
    const iy = Math.floor(i / nx) % ny;
    const iz = Math.floor(i / (nx * ny));
    out.push({ key: `c${i}`, center: [ARENA.min[0] + (ix + 0.5) * size, ARENA.min[1] + (iy + 0.5) * size, ARENA.min[2] + (iz + 0.5) * size], count: n, side: size });
  });
  return out;
}

function simReadouts(st: SandboxState): { lo: number; hi: number; p: number } | null {
  if (!st.sim || st.sim.done === 0) return null;
  const v = [...st.sim.values].sort((a, b) => a - b);
  const obs = summary(st.counts).vmr;
  const q = (p: number): number => v[Math.min(v.length - 1, Math.max(0, Math.round(p * (v.length - 1))))];
  const ge = v.filter((x) => x >= obs - 1e-12).length;
  const le = v.filter((x) => x <= obs + 1e-12).length;
  return { lo: q(0.025), hi: q(0.975), p: Math.min(1, (2 * (Math.min(ge, le) + 1)) / (v.length + 1)) };
}

function histogramActors(st: SandboxState): ActorSpec[] {
  if (!st.sim) return [];
  const obs = summary(st.counts).vmr;
  const vals = st.sim.values;
  const hi = Math.max(2, Number.isFinite(obs) ? obs + 0.3 : 2, ...vals);
  const domain: [number, number] = [0, Math.ceil(hi * 2) / 2];
  const bins = 40;
  const counts = binCounts(vals, { min: domain[0], max: domain[1], bins });
  const axisY = HIST.y0 + 0.9;
  const top = HIST.y1 - 1.4;
  const x = linearScale(domain, [HIST.x0, HIST.x1]);
  const peak = Math.max(1, ...counts);
  const w = (HIST.x1 - HIST.x0) / bins;
  const items: BlockItem[] = counts.map((c, i) => {
    const h = Math.max(0.001, (c / peak) * (top - axisY));
    return { key: `h${i}`, pos: [HIST.x0 + (i + 0.5) * w, axisY + h / 2, 0], size: [w * 0.9, h, 0.02], color: 'blueSoft', opacity: c > 0 ? 0.9 : 0 };
  });
  const ox = Math.min(HIST.x1, Math.max(HIST.x0, x(Number.isFinite(obs) ? obs : 0)));
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [HIST.x0, HIST.y1, 0], text: `świat bez efektu: ${fmtCount(st.sim.done, 'rozsianie', 'rozsiania', 'rozsiań')} tych samych zdarzeń`, style: 'normal', anchor: 'left' },
    { key: 'obs', pos: [ox, top + 0.75, 0], text: `wskaźnik ${fmtFixed(obs, 2)}`, style: 'value', color: 'accent', anchor: ox > (HIST.x0 + HIST.x1) / 2 ? 'right' : 'left' },
  ];
  return [
    { kind: 'blocks', id: 'sim-hist', shape: 'box', items },
    { kind: 'axis', id: 'sim-os', from: [HIST.x0, axisY, 0], to: [HIST.x1, axisY, 0], ticks: axisTicks(domain, 6, (v) => fmtNum(v, 1)), title: 'wskaźnik rozproszenia' },
    { kind: 'lines', id: 'sim-wynik', series: [{ key: 'obs', points: [[ox, axisY, 0.05], [ox, top + 0.4, 0.05]], color: 'accent', width: 3 }] },
    { kind: 'labels', id: 'sim-podpisy', items: labels },
  ];
}

export const sandbox: Demo<SandboxState> = {
  intro: 'Piaskownica losuje nowe kolizje (inne niż w krokach) z wybranego układu. Zmieniaj rozmiar komórki, liczbę kolizji i układ; obracaj Arenę suwakiem „obrót”. Patrz, kiedy wskaźnik odstaje od 1. „Test w warstwach” liczy test osobno na każdej wysokości siatki. Akcja „rozsiania” buduje świat bez efektu z symulacji. Inne losowanie: pole „Ziarno” pod sceną.',
  params: [
    { id: 'rozmiar', label: 'rozmiar komórki', kind: 'choice', default: '2', options: SIZE_OPTIONS },
    { id: 'n', label: 'liczba kolizji', kind: 'slider', default: 130, min: 30, max: 500, step: 10, format: (v) => fmtInt(v) },
    { id: 'uklad', label: 'układ kolizji', kind: 'choice', default: 'losowy', options: PATTERNS },
    { id: 'rozrzut', label: 'rozrzut skupisk (m)', kind: 'slider', default: 1, min: 0.3, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'sila', label: 'siła niejednorodności (ile razy)', help: 'Układ wysokości: ile razy więcej kolizji w dolnej warstwie wokseli niż w górnej. Układ wejścia: przy wejściu wobec najdalszego narożnika.', kind: 'slider', default: 6, min: 1, max: 8, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'warstwy', label: 'test w warstwach wysokości', kind: 'toggle', default: false },
    { id: 'obrot', label: 'obrót Areny (°)', kind: 'slider', default: -25, min: -60, max: 60, step: 5, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const s = settings(env);
    const points = drawPattern(s, env.rng(STREAM_SANDBOX));
    return { s, points, counts: Array.from(countCells(points, s.size)), sim: null };
  },
  view: (st) => {
    const view = { yaw: (st.s.yaw * Math.PI) / 180, pitch: PITCH, sep: 0 };
    const scale = fitScale(FRAME, [view]);
    const proj = projector(FRAME, view, scale);
    const size = st.s.size === 'plastry' ? 2 : st.s.size;
    const actors = arenaActors({ proj, scale, points: st.points, cubes: cubesOf(st.counts, st.s.size), cubeOpacity: 1, gridStep: size, gridPlanes: [ARENA.min[1]], highlightMin: Infinity, ballSize: 0.22 });
    const sm = summary(st.counts);
    actors.push({
      kind: 'labels',
      id: 'pias-podpisy',
      items: [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `${fmtCount(st.s.n, 'kolizja', 'kolizje', 'kolizji')}, ${fmtCount(sm.cells, 'komórka', 'komórki', 'komórek')}, wskaźnik ${fmtFixed(sm.vmr, 2)}`, style: 'title', anchor: 'left' }],
    });
    actors.push(...histogramActors(st));
    return { camera: CAM, actors, caption: st.s.size === 'plastry' ? 'Plastry: siatka dzieli Arenę tylko wzdłuż; kulki — kolizje.' : 'Małe kulki — kolizje; duże kule — komórki z kolizjami (mocniejsze = więcej).' };
  },
  readouts: (st) => {
    const sm = summary(st.counts);
    const out: Readout[] = [
      { label: 'średnio na komórkę', text: fmtFixed(sm.mean, 2), value: sm.mean },
      { label: 'wariancja liczebności', text: fmtFixed(sm.variance, 2), value: sm.variance },
      { label: 'wskaźnik rozproszenia', text: fmtFixed(sm.vmr, 2), value: sm.vmr, strong: true },
      { label: 'chi-kwadrat = (komórki − 1) × wskaźnik', text: fmtFixed(sm.chi2, 1), value: sm.chi2 },
      { label: 'stopnie swobody', text: fmtInt(sm.df), value: sm.df },
      { label: 'wartość p (dwustronnie)', text: fmtP(twoSided(sm.chi2, sm.df)), strong: true },
    ];
    if (sm.mean < 1) out.push({ label: 'uwaga', text: 'średnio mniej niż 1 na komórkę — przybliżenie słabe' });
    if (st.s.layers) {
      const L = layeredTest(st.counts, cellGrid(st.s.size).dims);
      out.push({ label: `chi-kwadrat w warstwach (${fmtCount(L.layers.length, 'warstwa', 'warstwy', 'warstw')})`, text: fmtFixed(L.chi2, 1), value: L.chi2 });
      out.push({ label: 'stopnie swobody w warstwach', text: fmtInt(L.df), value: L.df });
      out.push({ label: 'wartość p w warstwach (dwustronnie)', text: L.df > 0 ? fmtP(twoSided(L.chi2, L.df)) : '—', strong: true });
    }
    const sim = simReadouts(st);
    if (sim) {
      out.push({ label: 'środkowe 95% wskaźników bez efektu', text: `${fmtFixed(sim.lo, 2)} … ${fmtFixed(sim.hi, 2)}` });
      out.push({ label: 'wartość p z symulacji (dwustronnie)', text: fmtP(sim.p) });
    }
    return out;
  },
  actions: [
    {
      id: 'rozsiania',
      label: `${fmtInt(SANDBOX_RESAMPLES)} rozsiań`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_SIM);
        const draw = uniformScatter(st.s.n, st.counts.length);
        const values: number[] = [];
        for (let i = 0; i < SANDBOX_RESAMPLES; i++) {
          values.push(draw(rng));
          if ((i + 1) % CHUNK === 0 && i + 1 < SANDBOX_RESAMPLES) yield { ...st, sim: { values: [...values], done: values.length } };
        }
        return { ...st, sim: { values, done: values.length } };
      },
      progress: (st) => (st.sim ? st.sim.done / SANDBOX_RESAMPLES : 0),
    },
  ],
};
