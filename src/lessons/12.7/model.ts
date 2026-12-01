/**
 * Lekcja 12.7 — model: tydzień błędów fizyki w Stacji (exposureEvents) i Arena w 3D.
 * Arena: obecność graczy = równomiernie po podłodze / tłum przy tablicy / schody; błędy tła padają tam, gdzie są gracze
 * (ten sam rozkład co punkty kontrolne), do tego skupisko na stopniu schodów (zepsuta kolizja).
 * K Ripleya bez poprawki brzegowej: dane i obie koperty liczone w tym samym pudełku tym samym estymatorem.
 */
import type { Env, Vec3 } from '../../engine/types';
import { poissonSf, normalSf } from '../../stats/dist';
import { adjustPValues } from '../../stats/htest-multiple';
import { poissonRatioTest } from '../../stats/htest-two';
import type { Rng } from '../../stats/rng';
import { cellCoords, countPointsInGrid, makeGrid, regionIntensities, ripleyKCorrected, type Grid } from '../../stats/spatial';
import { DEFAULT_EXPOSURE, ZONES, boxVolume, exposureEvents, tunnelScenario, zoneBox, type ZoneId } from '../../world';

export const STREAM_WEEK = 1, STREAM_PREV = 2, STREAM_ARENA = 3, STREAM_UNI = 4, STREAM_MOT = 5, STREAM_CTRL = 6;
export const DEFAULT_SEED_127 = 16;
export const TUNNEL_K = 3, CLUSTER_N = 20, CLUSTER_SPREAD = 0.3, CROWD_SHARE = 0.475, STAIRS_SHARE = 0.05;
export const CLUSTER_C: Vec3 = [4.5, 3.1, -9.3];
export const CROWD = { x: 8.5, z: -6.5, sd: 1.5, near: 3 } as const;
/** Wysokość „rąk i przedmiotów” nad podłogą, na której padają błędy tła. */
export const HAND = [0.5, 2.5] as const;
/** Schody przy północnej ścianie: wznoszą się na zachód od x = 7 (poziom 0) do x = 3 (balkon 3,6 m). */
export const STAIRS = { x0: 3, x1: 7, z0: -10, z1: -8.6, top: 3.6, band: 2 } as const;
export const BALCONY = { x0: -4, x1: 3, z0: -10, z1: -8.6, y: 3.6 } as const;
export const RADII = [0.25, 0.5, 1, 1.5, 2, 2.5, 3];
export const SIMS = 39, ALPHA = 0.05, N_CTRL_SHOWN = 2000;
export const ARENA = zoneBox('arena');
export const X0 = ARENA.min[0], X1 = ARENA.max[0], Y1 = ARENA.max[1], Z0 = ARENA.min[2], Z1 = ARENA.max[2];
export const ARENA_VOLUME = boxVolume(ARENA);
export const ZONE_IDS_ORDER: ZoneId[] = ZONES.map((z) => z.id);

export const STEP_ORDER = ['mapa', 'tempo', 'tydzien', 'ryzyko', 'kontrolne', 'skale', 'woksele', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const stairY = (x: number): number => (STAIRS.top * (STAIRS.x1 - Math.min(STAIRS.x1, Math.max(STAIRS.x0, x)))) / (STAIRS.x1 - STAIRS.x0);
/** Zaokrąglenie do d miejsc — liczby, które pokazujemy i z których liczymy dalej. */
export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

export interface Config { timeK: number; rateK: number; sessions: number; clusterN: number; spread: number; crowd: number; side: number }
export const BASE: Config = { timeK: TUNNEL_K, rateK: 1, sessions: DEFAULT_EXPOSURE.sessions, clusterN: CLUSTER_N, spread: CLUSTER_SPREAD, crowd: CROWD_SHARE, side: 1 };

// ───────────────────────────── Stacja: strefy ─────────────────────────────

export interface ZoneRow {
  id: ZoneId; name: string; volume: number; events: number;
  /** Godziny obecności zaokrąglone do 0,01 h (z nich liczymy tempo). */
  hours: number;
  perVolume: number; rate: number; lo: number; hi: number;
  /** Tempo do 0,01 i ryzyko względne z pokazanych liczb. */
  rateShown: number; rr: number;
}
export interface Week { rows: ZoneRow[]; events: number; hours: number; overall: number; overallShown: number; positions: Array<{ pos: Vec3; zone: ZoneId }> }

function weekOf(cfg: Partial<typeof DEFAULT_EXPOSURE>, rng: Rng, extraArena: number): { week: Week; arenaBackground: number } {
  const d = exposureEvents(cfg, rng);
  const regions = ZONES.map((z) => {
    const events = d.countsByZone[z.id] + (z.id === 'arena' ? extraArena : 0);
    return { name: z.id, events, volume: boxVolume(zoneBox(z.id)), exposure: roundTo(d.truth.exposureSeconds[z.id] / 3600, 2) };
  });
  const ri = regionIntensities(regions);
  const events = regions.reduce((a, r) => a + r.events, 0), hours = roundTo(regions.reduce((a, r) => a + r.exposure, 0), 2);
  const overall = events / hours, overallShown = roundTo(overall, 2);
  const rows: ZoneRow[] = ZONES.map((z, i) => {
    const rateShown = roundTo(ri[i].perExposure, 2);
    return { id: z.id, name: z.name, volume: regions[i].volume, events: regions[i].events, hours: regions[i].exposure, perVolume: ri[i].perVolume,
      rate: ri[i].perExposure, lo: ri[i].perExposureLower, hi: ri[i].perExposureUpper, rateShown, rr: roundTo(rateShown / overallShown, 2) };
  });
  return { week: { rows, events, hours, overall, overallShown, positions: d.events.filter((e) => e.zone !== 'arena').map((e) => ({ pos: e.pos as Vec3, zone: e.zone })) }, arenaBackground: d.countsByZone.arena };
}

export const rowOf = (w: Week, id: ZoneId): ZoneRow => w.rows.find((r) => r.id === id)!;

// ───────────────────────────── Arena: obecność, błędy ─────────────────────────────

const unif = (rng: Rng, a: number, b: number): number => a + rng.float() * (b - a);

/** Jedna „sekunda obecności” gracza w Arenie: miejsce, w którym mógłby paść błąd. */
export function presencePoint(rng: Rng, crowd: number): Vec3 {
  const u = rng.float(), floor = 1 - crowd - STAIRS_SHARE;
  if (u < floor) return [unif(rng, X0, X1), unif(rng, HAND[0], HAND[1]), unif(rng, Z0, Z1)];
  if (u < floor + crowd) {
    for (;;) {
      const x = rng.normal(CROWD.x, CROWD.sd), z = rng.normal(CROWD.z, CROWD.sd);
      if (x >= X0 && x <= X1 && z >= Z0 && z <= Z1) return [x, unif(rng, HAND[0], HAND[1]), z];
    }
  }
  const x = unif(rng, STAIRS.x0, STAIRS.x1);
  return [x, stairY(x) + rng.float() * STAIRS.band, unif(rng, STAIRS.z0, STAIRS.z1)];
}
export const presencePoints = (n: number, rng: Rng, crowd: number): Vec3[] => Array.from({ length: n }, () => presencePoint(rng, crowd));

const onStairs = (p: Vec3): boolean =>
  p[0] >= STAIRS.x0 && p[0] <= STAIRS.x1 && p[2] >= STAIRS.z0 && p[2] <= STAIRS.z1 && p[1] >= stairY(p[0]) && p[1] <= stairY(p[0]) + STAIRS.band;

/** Skupisko: punkty wokół stopnia, tylko w pasie nad schodami (tam, gdzie gracz może stać). */
export function clusterPoints(n: number, spread: number, rng: Rng): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    let p: Vec3 = CLUSTER_C;
    for (let k = 0; k < 2000; k++) {
      const q: Vec3 = [rng.normal(CLUSTER_C[0], spread), rng.normal(CLUSTER_C[1], spread), rng.normal(CLUSTER_C[2], spread)];
      if (onStairs(q)) { p = q; break; }
    }
    out.push(p);
  }
  return out;
}

// ───────────────────────────── K Ripleya i koperty ─────────────────────────────

export interface Ripley { L: number[]; uniLo: number[]; uniHi: number[]; motLo: number[]; motHi: number[]; aboveUni: number[]; aboveMot: number[] }
const lOf = (pts: Vec3[]): number[] => ripleyKCorrected(pts, ARENA, RADII, { correction: 'none' }).L;

export function ripleyOf(points: Vec3[], crowd: number, rngUni: Rng, rngMot: Rng): Ripley {
  const uni = ripleyKCorrected(points, ARENA, RADII, { correction: 'none', rng: rngUni, simulations: SIMS });
  const motLo = RADII.map(() => Infinity), motHi = RADII.map(() => -Infinity);
  for (let s = 0; s < SIMS; s++) {
    lOf(presencePoints(points.length, rngMot, crowd)).forEach((v, i) => { motLo[i] = Math.min(motLo[i], v); motHi[i] = Math.max(motHi[i], v); });
  }
  const L = uni.L;
  return { L, uniLo: uni.lower, uniHi: uni.upper, motLo, motHi, aboveUni: RADII.filter((_, i) => L[i] > uni.upper[i]), aboveMot: RADII.filter((_, i) => L[i] > motHi[i]) };
}

// ───────────────────────────── woksele ─────────────────────────────

const overlap = (a0: number, a1: number, b0: number, b1: number): number => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
const normMass = (a: number, b: number, m: number, s: number): number => normalSf(a, m, s) - normalSf(b, m, s);
const shareCache = new Map<string, Float64Array>();

/** Dokładny udział czasu obecności w każdym wokselu (to, do czego zmierza udział punktów kontrolnych przy ich ogromnej liczbie). */
export function presenceShares(grid: Grid, crowd: number): Float64Array {
  const key = `${grid.cellSize}|${crowd}`, hit = shareCache.get(key);
  if (hit) return hit;
  const s = grid.cellSize, out = new Float64Array(grid.cellCount), floor = 1 - crowd - STAIRS_SHARE;
  const mx = normMass(X0, X1, CROWD.x, CROWD.sd), mz = normMass(Z0, Z1, CROWD.z, CROWD.sd), M = 48;
  for (let c = 0; c < grid.cellCount; c++) {
    const [kx, ky, kz] = cellCoords(grid, c);
    const x0 = grid.origin[0] + kx * s, y0 = grid.origin[1] + ky * s, z0 = grid.origin[2] + kz * s;
    const oy = overlap(y0, y0 + s, HAND[0], HAND[1]) / (HAND[1] - HAND[0]);
    let v = floor * (overlap(x0, x0 + s, X0, X1) / (X1 - X0)) * (overlap(z0, z0 + s, Z0, Z1) / (Z1 - Z0)) * oy;
    v += crowd * (normMass(Math.max(x0, X0), Math.min(x0 + s, X1), CROWD.x, CROWD.sd) / mx) * (normMass(Math.max(z0, Z0), Math.min(z0 + s, Z1), CROWD.z, CROWD.sd) / mz) * oy;
    const a = Math.max(x0, STAIRS.x0), b = Math.min(x0 + s, STAIRS.x1), oz = overlap(z0, z0 + s, STAIRS.z0, STAIRS.z1) / (STAIRS.z1 - STAIRS.z0);
    if (b > a && oz > 0) {
      let acc = 0;
      for (let k = 0; k < M; k++) {
        const h = stairY(a + ((k + 0.5) * (b - a)) / M);
        acc += overlap(y0, y0 + s, h, h + STAIRS.band) / STAIRS.band;
      }
      v += STAIRS_SHARE * oz * (acc / M) * ((b - a) / (STAIRS.x1 - STAIRS.x0));
    }
    out[c] = v;
  }
  shareCache.set(key, out);
  return out;
}

export type Correction = 'none' | 'bonferroni' | 'bh';
export interface Voxels {
  grid: Grid; n: number; share: Float64Array; obs: Float64Array;
  /** Woksele z obecnością (testowane) — numery komórek, oczekiwane i p w tej samej kolejności. */
  cells: number[]; expected: number[]; p: number[];
  hot: Record<Correction, number[]>;
  /** Przy oczekiwaniu równomiernym (wszystkie błędy × objętość woksela / objętość Areny): p < 0,05 bez poprawki. */
  uniformHot: number[];
}

export function voxelsOf(points: Vec3[], side: number, crowd: number): Voxels {
  const grid = makeGrid(ARENA, side), share = presenceShares(grid, crowd), obs = countPointsInGrid(grid, points), n = points.length;
  const cells: number[] = [], expected: number[] = [], p: number[] = [], uniformHot: number[] = [];
  const cellVol = side ** 3;
  for (let c = 0; c < grid.cellCount; c++) {
    if (obs[c] > 0 && poissonSf(obs[c] - 1, (n * cellVol) / ARENA_VOLUME) < ALPHA) uniformHot.push(c);
    if (!(share[c] > 0)) continue;
    cells.push(c); expected.push(n * share[c]); p.push(obs[c] > 0 ? poissonSf(obs[c] - 1, n * share[c]) : 1);
  }
  const pick = (m: Correction): number[] => {
    const r = m === 'none' ? p.map((v) => v < ALPHA) : adjustPValues(p, m, ALPHA).rejected;
    return cells.filter((_, i) => r[i]);
  };
  return { grid, n, share, obs, cells, expected, p, hot: { none: pick('none'), bonferroni: pick('bonferroni'), bh: pick('bh') }, uniformHot };
}

/** Środek komórki siatki. */
export const centerOf = (g: Grid, c: number): Vec3 => {
  const k = cellCoords(g, c);
  return [g.origin[0] + (k[0] + 0.5) * g.cellSize, g.origin[1] + (k[1] + 0.5) * g.cellSize, g.origin[2] + (k[2] + 0.5) * g.cellSize];
};
/** Woksel „na schodach”: jego środek w pasie obecności nad schodami (z zapasem pół woksela). */
export const voxelOnStairs = (g: Grid, c: number): boolean => {
  const [x, y, z] = centerOf(g, c), h = g.cellSize / 2;
  return x >= STAIRS.x0 - h && x <= STAIRS.x1 + h && z >= STAIRS.z0 - h && z <= STAIRS.z1 + h && y >= stairY(x) - h && y <= stairY(x) + STAIRS.band + h;
};
/** Woksel „w tłumie przy tablicy”: w poziomie bliżej niż 3 m od środka tłumu. */
export const voxelInCrowd = (g: Grid, c: number): boolean => {
  const [x, , z] = centerOf(g, c);
  return Math.hypot(x - CROWD.x, z - CROWD.z) < CROWD.near;
};

// ───────────────────────────── cały świat ─────────────────────────────

export interface World {
  cfg: Config; week: Week;
  prev: { events: number; hours: number; rateShown: number };
  ratio: { shown: number; lo: number; hi: number; ok: boolean };
  arena: { points: Vec3[]; cluster: boolean[]; controls: Vec3[] };
  ripley: Ripley; vox: Voxels;
}

export const scenarioOf = (cfg: Config) => tunnelScenario('riskier', cfg.rateK, tunnelScenario('busier', cfg.timeK, { sessions: cfg.sessions }));

const worldCache = new Map<string, World>();

export function makeWorld(env: Env, cfg: Config = BASE): World {
  const key = `${env.seed}|${JSON.stringify(cfg)}`, hit = worldCache.get(key);
  if (hit) return hit;
  const { week, arenaBackground } = weekOf(scenarioOf(cfg), env.rng(STREAM_WEEK), cfg.clusterN);
  const before = weekOf({ ...DEFAULT_EXPOSURE, sessions: cfg.sessions }, env.rng(STREAM_PREV), 0).week;
  const tb = rowOf(before, 'tunel'), tn = rowOf(week, 'tunel');
  const prev = { events: tb.events, hours: tb.hours, rateShown: tb.rateShown };
  const t = poissonRatioTest(prev.events, prev.hours, tn.events, tn.hours);
  const ok = prev.events > 0 && tn.events > 0;
  const ratio = { shown: ok ? roundTo(tn.rateShown / prev.rateShown, 2) : NaN, lo: t.ci?.lower ?? NaN, hi: t.ci?.upper ?? NaN, ok };
  const ra = env.rng(STREAM_ARENA);
  const bg = presencePoints(arenaBackground, ra, cfg.crowd), cl = clusterPoints(cfg.clusterN, cfg.spread, ra);
  const points = [...bg, ...cl];
  const w: World = {
    cfg, week, prev, ratio,
    arena: { points, cluster: points.map((_, i) => i >= bg.length), controls: presencePoints(N_CTRL_SHOWN, env.rng(STREAM_CTRL), cfg.crowd) },
    ripley: ripleyOf(points, cfg.crowd, env.rng(STREAM_UNI), env.rng(STREAM_MOT)),
    vox: voxelsOf(points, cfg.side, cfg.crowd),
  };
  if (worldCache.size > 40) worldCache.clear();
  worldCache.set(key, w);
  return w;
}

/** Strefa z największą liczbą błędów na m³ i z największym tempem (remisy: wszystkie). */
export const topBy = (w: Week, f: (r: ZoneRow) => number): ZoneId[] => {
  const m = Math.max(...w.rows.map(f));
  return w.rows.filter((r) => f(r) === m).map((r) => r.id);
};
