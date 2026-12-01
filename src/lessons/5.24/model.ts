/**
 * Lekcja 5.24 — model: Monte Carlo i trzy sposoby zmniejszania rozrzutu.
 *
 * Wszystkie cztery zadania (objętość kuli efektu, czas przejścia Tunelu, mała strefa testowa, pole widzenia)
 * są zapisane jako funkcja f na sześcianie jednostkowym (u, v, w) ∈ [0, 1]³. Sposoby losowania działają na tym
 * sześcianie, więc jeden kod obsługuje wszystkie zadania. Prawdę i rozrzut liczymy dokładnie (wzorami), a symulacja
 * z ziarna tylko je pokazuje.
 *
 * Arena: x −4…10, y 0…6, z −10…−4 m (504 m³). Kula efektu: środek (7; 1,5; −7), promień 3 m, przycięta podłogą
 * (czasza 1,5 m) i ścianami. Połowy Areny: płaszczyzna x = 3 m, czyli u = 0,5.
 */
import { binCounts, niceTicks } from '../../engine/scales';
import type { Env, Vec3 } from '../../engine/types';
import { sd } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { boxIntersectionVolume, zoneBox, type Box3 } from '../../world';

// ───────────────────────────── stałe ─────────────────────────────

export const ARENA: Box3 = zoneBox('arena');
export const SIZE: Vec3 = [ARENA.max[0] - ARENA.min[0], ARENA.max[1] - ARENA.min[1], ARENA.max[2] - ARENA.min[2]];
export const V_ARENA = SIZE[0] * SIZE[1] * SIZE[2];
export const X_SPLIT = (ARENA.min[0] + ARENA.max[0]) / 2;
export const V_HALF = V_ARENA / 2;
export const BALL_C: Vec3 = [7, 1.5, -7];
export const R0 = 3;
export const N = 1000;            // punkty w kroku
export const REPS = 1000;         // powtórzenia całego losowania (histogramy)
export const CELL0 = 2;           // bok komórki, m
export const SHARE0 = 0.5;        // udział punktów w sześcianie przy losowaniu ważonym
export const ACCURACY_GOAL = 1;   // cel z predykcji: ±1 m³
export const ZONE_C0: Vec3 = [0, 1.5, -7];
export const ZONE_SIDE = 1;
export const CUBE_SIDE = 3;
export const TUNNEL_M = 6;        // długość Tunelu, m
export const V_MIN = 1;           // najwolniejszy przechodzień, m/s
export const V_SPAN = 0.8;        // prędkość = V_MIN + V_SPAN × u
export const SCREEN = { w: 4, h: 2, d: 5 } as const;       // ekran 4 × 2 m z odległości 5 m
export const VIEWER: Vec3 = [0, 3, -7];
export const SPHERE_R = 2.5;      // promień kuli kierunków na scenie
export const DISPLAY_MAX = 1000;  // ile punktów rysuje scena

export const STREAM_FIRST = 1;    // + numer sposobu: punkty pierwszego losowania
export const STREAM_REPS = 20;    // + numer sposobu: powtórzenia (histogramy)
export const STREAM_WALK = 40;    // pary przechodniów na scenie Tunelu
export const STREAM_TASK = 41;    // sceny zadań
export const PAIRS_SHOWN = 5;

export type TaskId = 'objetosc' | 'czas' | 'strefa' | 'widzenie';
export type Method = 'jednostajnie' | 'polowy-prop' | 'polowy-opt' | 'komorki' | 'pary' | 'wazone';
export const TASKS: TaskId[] = ['objetosc', 'czas', 'strefa', 'widzenie'];
export const METHODS: Method[] = ['jednostajnie', 'polowy-prop', 'polowy-opt', 'komorki', 'pary', 'wazone'];
export const TASK_LABEL: Record<TaskId, string> = {
  objetosc: 'objętość kuli efektu', czas: 'czas przejścia Tunelu', strefa: 'mała strefa testowa 1 m³', widzenie: 'pole widzenia ekranu',
};
export const METHOD_LABEL: Record<Method, string> = {
  jednostajnie: 'jednostajnie',
  'polowy-prop': 'połowy, punkty po równo',
  'polowy-opt': 'połowy, przydział optymalny',
  komorki: 'komórki z drganiem',
  pary: 'pary przeciwstawne',
  wazone: 'losowanie ważone',
};

// ───────────────────────────── kula w Arenie (dokładnie) ─────────────────────────────

const ZH = SIZE[2] / 2;                          // kula stoi na środku osi z
const Y_LO = ARENA.min[1] - BALL_C[1];           // −1,5: podłoga względem środka kuli
const Y_HI = ARENA.max[1] - BALL_C[1];           // 4,5: sufit
const clamp1 = (x: number): number => Math.max(-1, Math.min(1, x));
/** Całka z √(ρ² − s²) od 0 do t. */
const prim = (rho: number, t: number): number => 0.5 * (t * Math.sqrt(Math.max(0, rho * rho - t * t)) + rho * rho * Math.asin(clamp1(t / rho)));
/** Całka od 0 do t z min(ZH, √(ρ² − s²)): cięciwa w osi z ucięta ścianami. */
function chordIntegral(rho: number, t: number): number {
  if (t < 0) return -chordIntegral(rho, -t);
  if (rho <= ZH) return prim(rho, t);
  const s = Math.sqrt(rho * rho - ZH * ZH);
  return t <= s ? ZH * t : ZH * s + prim(rho, t) - prim(rho, s);
}
/** Pole przekroju kuli płaszczyzną x = const (promień koła ρ), przyciętego podłogą, sufitem i ścianami z. */
function sliceArea(rho: number): number {
  if (!(rho > 0)) return 0;
  const a = Math.max(Y_LO, -rho), b = Math.min(Y_HI, rho);
  return b > a ? 2 * (chordIntegral(rho, b) - chordIntegral(rho, a)) : 0;
}
const volCache = new Map<string, number>();
/** Objętość części kuli w Arenie między x0 a x1 (całka z pól przekrojów, 1 500 plasterków). */
export function ballVolume(r: number, x0: number = ARENA.min[0], x1: number = ARENA.max[0]): number {
  const key = `${r}|${x0}|${x1}`;
  const hit = volCache.get(key);
  if (hit !== undefined) return hit;
  const lo = Math.max(x0 - BALL_C[0], -r), hi = Math.min(x1 - BALL_C[0], r);
  let total = 0;
  if (hi > lo) {
    const K = 1500, d = (hi - lo) / K;
    for (let k = 0; k < K; k++) {
      const dx = lo + (k + 0.5) * d;
      total += sliceArea(Math.sqrt(Math.max(0, r * r - dx * dx)));
    }
    total *= d;
  }
  volCache.set(key, total);
  return total;
}
/** Kula i czasza ucięta podłogą (wzory ze szkoły) — dokładne dla r ≤ 3, gdy kula nie dotyka sufitu ani ścian poza stycznością. */
export function ballParts(r: number): { ball: number; capHeight: number; cap: number; volume: number } {
  const ball = (4 / 3) * Math.PI * r ** 3, h = Math.max(0, r - BALL_C[1]);
  const cap = (Math.PI * h * h * (3 * r - h)) / 3;
  return { ball, capHeight: h, cap, volume: ball - cap };
}
/** Objętość kuli efektu w Arenie. */
export const ballTruth = (r: number): number => (r <= R0 ? ballParts(r).volume : ballVolume(r));
const inBall = (x: number, y: number, z: number, r2: number): boolean => (x - BALL_C[0]) ** 2 + (y - BALL_C[1]) ** 2 + (z - BALL_C[2]) ** 2 <= r2;

/** Objętość części kuli w jednej komórce (całka 2D po x, z; w osi y cięciwa dokładnie). */
function cellBallVolume(r: number, b: Box3, M = 32): number {
  let s = 0;
  const dx = (b.max[0] - b.min[0]) / M, dz = (b.max[2] - b.min[2]) / M;
  for (let i = 0; i < M; i++) {
    const x = b.min[0] + (i + 0.5) * dx;
    for (let k = 0; k < M; k++) {
      const z = b.min[2] + (k + 0.5) * dz, h2 = r * r - (x - BALL_C[0]) ** 2 - (z - BALL_C[2]) ** 2;
      if (h2 <= 0) continue;
      const h = Math.sqrt(h2);
      s += Math.max(0, Math.min(b.max[1], BALL_C[1] + h) - Math.max(b.min[1], BALL_C[1] - h));
    }
  }
  return s * dx * dz;
}

// ───────────────────────────── mała strefa, ekran, Tunel ─────────────────────────────

const boxAround = (c: Vec3, side: number, dx = 0): Box3 => ({
  min: [c[0] + dx - side / 2, c[1] - side / 2, c[2] - side / 2], max: [c[0] + dx + side / 2, c[1] + side / 2, c[2] + side / 2],
});
export const CUBE: Box3 = boxAround(ZONE_C0, CUBE_SIDE);
export const V_CUBE = CUBE_SIDE ** 3;
export const zoneAt = (shift: number): Box3 => boxAround(ZONE_C0, ZONE_SIDE, shift);
const westPart: Box3 = { min: ARENA.min, max: [X_SPLIT, ARENA.max[1], ARENA.max[2]] };
/** Objętość strefy testowej (w Arenie), jej część w sześcianie losowania i w zachodniej połowie. */
export function zoneParts(shift: number): { zone: Box3; volume: number; inCube: number; west: number; east: number } {
  const zone = zoneAt(shift), volume = boxIntersectionVolume(zone, ARENA), west = boxIntersectionVolume(zone, westPart);
  return { zone, volume, inCube: boxIntersectionVolume(zone, CUBE), west, east: volume - west };
}

/** Udział wszystkich kierunków, w których widać ekran: wzór na kąt bryłowy prostokąta ÷ pełny kąt. */
export function fovShare(): number {
  const a = SCREEN.w, b = SCREEN.h, d = SCREEN.d;
  return (4 * Math.asin((a * b) / Math.sqrt((a * a + 4 * d * d) * (b * b + 4 * d * d)))) / (4 * Math.PI);
}
export const timeOf = (u: number): number => TUNNEL_M / (V_MIN + V_SPAN * u);
export const speedOf = (u: number): number => V_MIN + V_SPAN * u;
const V_MAX = V_MIN + V_SPAN;
/** Średnia czasu przejścia, gdy u jest jednostajne w [a, b]. */
const timeMean = (a: number, b: number): number => ((TUNNEL_M / V_SPAN) * Math.log((V_MIN + V_SPAN * b) / (V_MIN + V_SPAN * a))) / (b - a);
const timeSecond = (a: number, b: number): number => ((TUNNEL_M * TUNNEL_M) / V_SPAN) * (1 / (V_MIN + V_SPAN * a) - 1 / (V_MIN + V_SPAN * b)) / (b - a);
/** Korelacja czasów w parze (u, 1 − u) i ile razy pary zmniejszają wariancję przy tej samej liczbie przechodniów. */
export function pairStats(): { rho: number; ratio: number; truth: number; sd: number } {
  const truth = timeMean(0, 1), v = timeSecond(0, 1) - truth * truth;
  const cross = (TUNNEL_M * TUNNEL_M * 2 * Math.log(V_MAX / V_MIN)) / (V_SPAN * (2 * V_MIN + V_SPAN));
  const rho = (cross - truth * truth) / v;
  return { rho, ratio: 1 / (1 + rho), truth, sd: Math.sqrt(v) };
}

// ───────────────────────────── zadanie jako funkcja na sześcianie jednostkowym ─────────────────────────────

export interface Cfg { task: TaskId; r: number; shift: number }
export const CFG0: Cfg = { task: 'objetosc', r: R0, shift: 0 };
export interface Problem {
  task: TaskId;
  /** Mnożnik: wynik = S × średnia f (objętość Areny, 1 s, 100 punktów procentowych). */
  S: number;
  unit: string;
  digits: number;
  /** Prawda = S × średnia f. */
  truth: number;
  /** Odchylenie f na całym sześcianie (dokładne). */
  sd: number;
  /** Średnia i odchylenie f w połowach u < 0,5 i u ≥ 0,5 (dokładne). */
  half: [{ mean: number; sd: number }, { mean: number; sd: number }];
  /** Obszar losowania ważonego w współrzędnych jednostkowych. */
  box: { lo: Vec3; hi: Vec3 };
  hasPoints: boolean;
  f: (u: number, v: number, w: number) => number;
  toScene: (u: number, v: number, w: number) => Vec3;
}
const unitBox = (b: Box3): { lo: Vec3; hi: Vec3 } => ({
  lo: [0, 1, 2].map((k) => Math.min(1, Math.max(0, (b.min[k] - ARENA.min[k]) / SIZE[k]))) as Vec3,
  hi: [0, 1, 2].map((k) => Math.min(1, Math.max(0, (b.max[k] - ARENA.min[k]) / SIZE[k]))) as Vec3,
});
export const boxUnitVolume = (b: { lo: Vec3; hi: Vec3 }): number => (b.hi[0] - b.lo[0]) * (b.hi[1] - b.lo[1]) * (b.hi[2] - b.lo[2]);
const toArena = (u: number, v: number, w: number): Vec3 => [ARENA.min[0] + SIZE[0] * u, ARENA.min[1] + SIZE[1] * v, ARENA.min[2] + SIZE[2] * w];
const bern = (p: number): { mean: number; sd: number } => ({ mean: p, sd: Math.sqrt(Math.max(0, p * (1 - p))) });
/** Kierunek z (u, v): u = składowa w stronę ekranu (−1…1), v = kąt dookoła tej osi. */
export function directionOf(u: number, v: number): Vec3 {
  const ax = 2 * u - 1, ry = Math.sqrt(Math.max(0, 1 - ax * ax)), phi = 2 * Math.PI * v;
  return [ax, ry * Math.cos(phi), ry * Math.sin(phi)];
}
const seesScreen = (ax: number, dy: number, dz: number): boolean => ax > 0 && Math.abs(dz) * SCREEN.d <= (SCREEN.w / 2) * ax && Math.abs(dy) * SCREEN.d <= (SCREEN.h / 2) * ax;

const problems = new Map<string, Problem>();
export function problemOf(cfg: Cfg): Problem {
  const key = `${cfg.task}|${cfg.task === 'objetosc' ? cfg.r : ''}|${cfg.task === 'strefa' ? cfg.shift : ''}`;
  const hit = problems.get(key);
  if (hit) return hit;
  let pr: Problem;
  if (cfg.task === 'objetosc') {
    const r = cfg.r, r2 = r * r, truth = ballTruth(r), west = r > 4 ? ballVolume(r, ARENA.min[0], X_SPLIT) : 0;
    pr = {
      task: 'objetosc', S: V_ARENA, unit: 'm³', digits: 2, truth, sd: bern(truth / V_ARENA).sd,
      half: [bern(west / V_HALF), bern((truth - west) / V_HALF)],
      box: unitBox({ min: [BALL_C[0] - r, BALL_C[1] - r, BALL_C[2] - r], max: [BALL_C[0] + r, BALL_C[1] + r, BALL_C[2] + r] }),
      hasPoints: true,
      f: (u, v, w) => { const p = toArena(u, v, w); return inBall(p[0], p[1], p[2], r2) ? 1 : 0; },
      toScene: toArena,
    };
  } else if (cfg.task === 'strefa') {
    const z = zoneParts(cfg.shift), zone = z.zone;
    pr = {
      task: 'strefa', S: V_ARENA, unit: 'm³', digits: 2, truth: z.volume, sd: bern(z.volume / V_ARENA).sd,
      half: [bern(z.west / V_HALF), bern(z.east / V_HALF)],
      box: unitBox(CUBE), hasPoints: true,
      f: (u, v, w) => {
        const p = toArena(u, v, w);
        return p[0] >= zone.min[0] && p[0] <= zone.max[0] && p[1] >= zone.min[1] && p[1] <= zone.max[1] && p[2] >= zone.min[2] && p[2] <= zone.max[2] ? 1 : 0;
      },
      toScene: toArena,
    };
  } else if (cfg.task === 'czas') {
    const m = pairStats();
    const half = (a: number, b: number): { mean: number; sd: number } => ({ mean: timeMean(a, b), sd: Math.sqrt(Math.max(0, timeSecond(a, b) - timeMean(a, b) ** 2)) });
    pr = {
      task: 'czas', S: 1, unit: 's', digits: 3, truth: m.truth, sd: m.sd, half: [half(0, 0.5), half(0.5, 1)],
      box: { lo: [0, 0, 0], hi: [0.5, 1, 1] }, hasPoints: false,
      f: (u) => timeOf(u), toScene: () => [0, 0, 0],
    };
  } else {
    const p = fovShare();
    pr = {
      task: 'widzenie', S: 100, unit: '%', digits: 2, truth: 100 * p, sd: bern(p).sd, half: [bern(0), bern(2 * p)],
      box: { lo: [0.95, 0, 0], hi: [1, 1, 1] }, hasPoints: true,
      f: (u, v) => { const d = directionOf(u, v); return seesScreen(d[0], d[1], d[2]) ? 1 : 0; },
      toScene: (u, v) => { const d = directionOf(u, v); return [VIEWER[0] + SPHERE_R * d[0], VIEWER[1] + SPHERE_R * d[1], VIEWER[2] + SPHERE_R * d[2]]; },
    };
  }
  if (problems.size > 200) problems.clear();
  problems.set(key, pr);
  return pr;
}

// ───────────────────────────── plan losowania i jedno losowanie ─────────────────────────────

export interface Plan { method: Method; n: number; used: number; nH: [number, number]; grid: Vec3; k: number; share: number }
export const gridOf = (cell: number): Vec3 => SIZE.map((L) => Math.max(1, Math.round(L / cell))) as Vec3;
export function makePlan(pr: Problem, method: Method, n: number, cell: number = CELL0, share: number = SHARE0): Plan {
  const grid = gridOf(cell), cells = grid[0] * grid[1] * grid[2], k = Math.max(1, Math.round(n / cells));
  let nH: [number, number] = [Math.floor(n / 2), n - Math.floor(n / 2)];
  if (method === 'polowy-opt') {
    const sw = pr.half[0].sd, se = pr.half[1].sd;
    if (sw + se > 0) {
      const nW = sw === 0 ? 0 : se === 0 ? n : Math.min(n - 1, Math.max(1, Math.round((n * sw) / (sw + se))));
      nH = [nW, n - nW];
    }
  }
  const used = method === 'komorki' ? cells * k : method === 'pary' ? 2 * Math.floor(n / 2) : n;
  return { method, n, used, nH, grid, k, share };
}

/** Zapis punktów do pokazania na scenie: co `stride`-ty punkt (albo para). */
export interface Rec { stride: number; seen: number; pts: number[] }
const newRec = (used: number): Rec => ({ stride: Math.max(1, Math.ceil(used / DISPLAY_MAX)), seen: 0, pts: [] });
function take(rec: Rec | undefined): boolean {
  if (!rec) return false;
  const t = rec.seen % rec.stride === 0;
  rec.seen += 1;
  return t;
}
function put(rec: Rec, pr: Problem, u: number, v: number, w: number, val: number): void {
  const p = pr.toScene(u, v, w);
  rec.pts.push(p[0], p[1], p[2], val > 0 ? 1 : 0);
}

/** Jedno losowanie całego wyniku (oszacowanie w jednostkach zadania). */
export function estimateOnce(pr: Problem, pl: Plan, rng: Rng, rec?: Rec): number {
  const f = pr.f, rc = pr.hasPoints ? rec : undefined;
  let sum = 0;
  switch (pl.method) {
    case 'jednostajnie': {
      for (let i = 0; i < pl.n; i++) {
        const u = rng.float(), v = rng.float(), w = rng.float(), val = f(u, v, w);
        sum += val;
        if (take(rc) && rc) put(rc, pr, u, v, w, val);
      }
      return (pr.S * sum) / pl.n;
    }
    case 'polowy-prop':
    case 'polowy-opt': {
      let total = 0;
      for (let h = 0; h < 2; h++) {
        const m = pl.nH[h];
        if (m === 0) { total += 0.5 * pr.half[h].mean; continue; }   // połowa o zerowej zmienności: znamy ją z geometrii
        let s = 0;
        for (let i = 0; i < m; i++) {
          const u = (h + rng.float()) / 2, v = rng.float(), w = rng.float(), val = f(u, v, w);
          s += val;
          if (take(rc) && rc) put(rc, pr, u, v, w, val);
        }
        total += (0.5 * s) / m;
      }
      return pr.S * total;
    }
    case 'komorki': {
      const [nx, ny, nz] = pl.grid;
      for (let iz = 0; iz < nz; iz++) for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
        for (let j = 0; j < pl.k; j++) {
          const u = (ix + rng.float()) / nx, v = (iy + rng.float()) / ny, w = (iz + rng.float()) / nz, val = f(u, v, w);
          sum += val;
          if (take(rc) && rc) put(rc, pr, u, v, w, val);
        }
      }
      return (pr.S * sum) / pl.used;
    }
    case 'pary': {
      const m = Math.floor(pl.n / 2);
      for (let i = 0; i < m; i++) {
        const u = rng.float(), v = rng.float(), w = rng.float(), a = f(u, v, w), b = f(1 - u, 1 - v, 1 - w);
        sum += a + b;
        if (take(rc) && rc) { put(rc, pr, u, v, w, a); put(rc, pr, 1 - u, 1 - v, 1 - w, b); }
      }
      return (pr.S * sum) / (2 * m);
    }
    case 'wazone': {
      const s = pl.share, b = pr.box, vb = boxUnitVolume(b), qIn = 1 - s + s / vb, qOut = 1 - s;
      for (let i = 0; i < pl.n; i++) {
        let u: number, v: number, w: number;
        if (rng.float() < s) {
          u = b.lo[0] + rng.float() * (b.hi[0] - b.lo[0]); v = b.lo[1] + rng.float() * (b.hi[1] - b.lo[1]); w = b.lo[2] + rng.float() * (b.hi[2] - b.lo[2]);
        } else { u = rng.float(); v = rng.float(); w = rng.float(); }
        const inside = u >= b.lo[0] && u <= b.hi[0] && v >= b.lo[1] && v <= b.hi[1] && w >= b.lo[2] && w <= b.hi[2];
        const q = inside ? qIn : qOut, val = f(u, v, w);
        if (q > 0) sum += val / q;
        if (take(rc) && rc) put(rc, pr, u, v, w, val);
      }
      return (pr.S * sum) / pl.n;
    }
  }
}

// ───────────────────────────── wzory (dokładne) ─────────────────────────────

/** Błąd standardowy zwykłego losowania n punktów: odchylenie jednego punktu × S / √n. */
export const seUniform = (pr: Problem, n: number): number => (pr.S * pr.sd) / Math.sqrt(n);
/** Błąd standardowy dla połów: wkłady tylko tych połów, w których losujemy. */
export function seHalves(pr: Problem, nH: readonly [number, number]): number {
  let v = 0;
  pr.half.forEach((h, i) => { if (nH[i] > 0) v += (0.25 * h.sd * h.sd) / nH[i]; });
  return pr.S * Math.sqrt(v);
}
/** Wariancja jednego punktu: udział × (1 − udział) (dla zadań z trafieniem). */
export const varPoint = (pr: Problem): number => pr.sd * pr.sd;
/** Licznik wariancji przy punktach po równo i przy przydziale optymalnym (wariancja = licznik / liczba punktów). */
export const varHalvesProp = (pr: Problem): number => 0.5 * (pr.half[0].sd ** 2 + pr.half[1].sd ** 2);
export const varHalvesOpt = (pr: Problem): number => 0.25 * (pr.half[0].sd + pr.half[1].sd) ** 2;
export const ratioHalvesProp = (pr: Problem): number => varPoint(pr) / varHalvesProp(pr);
export const ratioHalvesOpt = (pr: Problem): number => varPoint(pr) / varHalvesOpt(pr);

const cellCache = new Map<string, { ratio: number; used: number; seCells: number; seUniform: number }>();
/** Komórki z drganiem w kuli efektu: dokładny rachunek po komórkach (n punktów w każdej: k), porównany ze zwykłym losowaniem tej samej liczby punktów. */
export function cellsAnalysis(r: number, grid: Vec3, k: number): { ratio: number; used: number; seCells: number; seUniform: number } {
  const key = `${r}|${grid.join('x')}|${k}`;
  const hit = cellCache.get(key);
  if (hit) return hit;
  const dx = SIZE[0] / grid[0], dy = SIZE[1] / grid[1], dz = SIZE[2] / grid[2], vc = dx * dy * dz;
  let variance = 0, total = 0;
  for (let ix = 0; ix < grid[0]; ix++) for (let iy = 0; iy < grid[1]; iy++) for (let iz = 0; iz < grid[2]; iz++) {
    const b: Box3 = {
      min: [ARENA.min[0] + ix * dx, ARENA.min[1] + iy * dy, ARENA.min[2] + iz * dz],
      max: [ARENA.min[0] + (ix + 1) * dx, ARENA.min[1] + (iy + 1) * dy, ARENA.min[2] + (iz + 1) * dz],
    };
    const v = cellBallVolume(r, b), p = v / vc;
    total += v;
    variance += (vc * vc * p * (1 - p)) / k;
  }
  const used = grid[0] * grid[1] * grid[2] * k, p = total / V_ARENA, uni = (V_ARENA * V_ARENA * p * (1 - p)) / used;
  const out = { ratio: uni / variance, used, seCells: Math.sqrt(variance), seUniform: Math.sqrt(uni) };
  cellCache.set(key, out);
  return out;
}

/** Losowanie ważone małej strefy: oczekiwany wynik i rozrzut jednego losowania (w m³), wagi i gęstości. */
export function importanceStrefa(shift: number, share: number): {
  mean: number; sdOne: number; sdUniform: number; ratio: number; densIn: number; densOut: number; wIn: number; wOut: number; zIn: number; zOut: number;
} {
  const z = zoneParts(shift), zIn = z.inCube, zOut = z.volume - z.inCube;
  const densIn = 1 - share + (share * V_ARENA) / V_CUBE, densOut = 1 - share;
  let second = (V_ARENA * zIn) / densIn, mean = zIn;
  if (densOut > 0) { second += (V_ARENA * zOut) / densOut; mean += zOut; }
  const sdOne = Math.sqrt(Math.max(0, second - mean * mean));
  const sdUniform = Math.sqrt(V_ARENA * z.volume - z.volume * z.volume);
  return { mean, sdOne, sdUniform, ratio: sdOne > 0 ? (sdUniform * sdUniform) / (sdOne * sdOne) : Infinity, densIn, densOut, wIn: 1 / densIn, wOut: densOut > 0 ? 1 / densOut : NaN, zIn, zOut };
}

/** Ile punktów trzeba do dokładności ±E (E = 2 błędy standardowe): 4 × wariancja jednego punktu × S² / E². */
export const pointsFor = (pr: Problem, accuracy: number, varShown: number = varPoint(pr)): number => (4 * varShown * pr.S * pr.S) / (accuracy * accuracy);

// ───────────────────────────── histogram, powtórzenia, symulacja ─────────────────────────────

export const BINS = 20;
export interface Axis { lo: number; hi: number; ticks: number[]; digits: number }
const axisCache = new Map<string, Axis>();
/** Oś histogramu wokół prawdy: ±4 błędy standardowe zwykłego losowania n punktów (nie niżej niż 0). */
export function histAxis(pr: Problem, n: number): Axis {
  const key = `${pr.task}|${pr.truth}|${n}`;
  const hit = axisCache.get(key);
  if (hit) return hit;
  const se = seUniform(pr, n), lo = Math.max(0, pr.truth - 4 * se), hi = pr.truth + 4 * se;
  const ticks = niceTicks(lo, hi, 4), step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  const out = { lo, hi, ticks, digits: Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)) };
  axisCache.set(key, out);
  return out;
}

export interface Sim {
  /** Punkty pierwszego losowania do pokazania: x, y, z, trafienie (1/0). */
  pts: number[];
  first: number;
  used: number;
  /** Histogram oszacowań z powtórzeń. */
  counts: number[];
  mean: number;
  /** Rozrzut oszacowań = odchylenie z powtórzeń (przez liczbę powtórzeń − 1). */
  spread: number;
  reps: number;
  clipped: number;
}
export const spreadOf = (xs: readonly number[]): number => (xs.length > 1 ? sd(xs, 1) : 0);
export const meanOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const methodIdx = (m: Method): number => METHODS.indexOf(m);
export interface SimOpts { cell?: number; share?: number; reps?: number; axisN?: number }

const simCache = new Map<string, Sim>();
/** Pierwsze losowanie (punkty) i `reps` powtórzeń (histogram, rozrzut). Strumienie zależą tylko od ziarna i sposobu. */
export function simulate(env: Env, cfg: Cfg, method: Method, n: number, opt: SimOpts = {}): Sim {
  const cell = opt.cell ?? CELL0, share = opt.share ?? SHARE0, reps = opt.reps ?? REPS;
  const key = `${env.seed}|${cfg.task}|${cfg.task === 'objetosc' ? cfg.r : ''}|${cfg.task === 'strefa' ? cfg.shift : ''}|${method}|${n}|${cell}|${share}|${reps}|${opt.axisN ?? n}`;
  const hit = simCache.get(key);
  if (hit) return hit;
  const pr = problemOf(cfg), pl = makePlan(pr, method, n, cell, share), ax = histAxis(pr, opt.axisN ?? n);
  const rec = newRec(pl.used), firstRng = env.rng(STREAM_FIRST + methodIdx(method));
  const first = estimateOnce(pr, pl, firstRng, rec);
  const repRng = env.rng(STREAM_REPS + methodIdx(method)), est: number[] = [];
  for (let i = 0; i < reps; i++) est.push(estimateOnce(pr, pl, repRng));
  const counts = binCounts(est, { min: ax.lo, max: ax.hi, bins: BINS });
  const out: Sim = { pts: rec.pts, first, used: pl.used, counts, mean: meanOf(est), spread: spreadOf(est), reps, clipped: reps - counts.reduce((a, b) => a + b, 0) };
  if (simCache.size > 120) simCache.clear();
  simCache.set(key, out);
  return out;
}

/**
 * Powtórzenia liczone porcjami (akcja „Więcej powtórzeń” w piaskownicy): ten sam strumień co w `simulate`,
 * więc po `addReps` do łącznie `reps` powtórzeń wynik `simFromRun` jest identyczny z `simulate(..., { reps })`.
 */
export interface RepRun { pr: Problem; pl: Plan; ax: Axis; rng: Rng; est: number[] }
export function repRun(env: Env, cfg: Cfg, method: Method, n: number, opt: SimOpts = {}): RepRun {
  const pr = problemOf(cfg), pl = makePlan(pr, method, n, opt.cell ?? CELL0, opt.share ?? SHARE0);
  return { pr, pl, ax: histAxis(pr, opt.axisN ?? n), rng: env.rng(STREAM_REPS + methodIdx(method)), est: [] };
}
export function addReps(run: RepRun, k: number): void {
  for (let i = 0; i < k; i++) run.est.push(estimateOnce(run.pr, run.pl, run.rng));
}
/** Sim z punktami i pierwszym losowaniem z `base`, a histogramem i rozrzutem z dotychczasowych powtórzeń. */
export function simFromRun(base: Sim, run: RepRun): Sim {
  const est = run.est, reps = est.length, counts = binCounts(est, { min: run.ax.lo, max: run.ax.hi, bins: BINS });
  return { ...base, counts, mean: meanOf(est), spread: spreadOf(est), reps, clipped: reps - counts.reduce((a, b) => a + b, 0) };
}

/** Pary przechodniów do pokazania: u zaokrąglone do setnych, czasy dla u i 1 − u. [u, czas A, czas B] × PAIRS_SHOWN. */
export function walkers(env: Env): number[] {
  const rng = env.rng(STREAM_WALK), out: number[] = [];
  for (let i = 0; i < PAIRS_SHOWN; i++) {
    const u = Math.min(0.99, Math.max(0.01, Math.round(rng.float() * 100) / 100));
    out.push(u, timeOf(u), timeOf(Math.round((1 - u) * 100) / 100));
  }
  return out;
}

/** Liczba punktów jednostajnych, którą zastępuje `used` punktów sposobu o danym stosunku wariancji. */
export const equalCost = (n: number, ratio: number): number => Math.round(n / ratio);

// ───────────────────────────── kroki ─────────────────────────────

export const STEP_ORDER = ['probkowanie', 'dluzej', 'warstwy', 'pary', 'wazone', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
export const N_BIG = 4 * N;           // krok 2: cztery razy więcej punktów
export const REPS_BIG = 400;          // powtórzenia dla N_BIG (koszt: 4 × N × REPS_BIG losowań)
export const CFG_TUNNEL: Cfg = { task: 'czas', r: R0, shift: 0 };
export const CFG_ZONE: Cfg = { task: 'strefa', r: R0, shift: 0 };
export const CFG_SCREEN: Cfg = { task: 'widzenie', r: R0, shift: 0 };
export const r5 = (x: number): number => Math.round(x * 1e5) / 1e5;
