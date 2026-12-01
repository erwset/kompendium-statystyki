/**
 * Lekcja 4.17 — stałe i czyste obliczenia: chmury punktów (kula, sfera kierunków, koło, trójkąt), liczniki
 * w obszarach i dokładne odsetki z rachunku. Punkty losują generatory z `src/stats/generators`; ich trzecia
 * współrzędna (oś biegunów) staje się w scenie pionem y (`up`).
 */
import type { Env, Vec3 } from '../../engine/types';
import {
  normalPair, pointInBall, pointInBallNaive, pointInBox, pointInDisk, pointInDiskNaive, pointInTriangleNaive,
  pointOnSphere, pointOnSphereNaiveAngles, pointOnSphereNormalizedCube, type Uint32Source,
} from '../../stats/generators';

/** Liczba punktów w krokach, promień kuli teleportów [m], bok sześcianu, połowa promienia. */
export const N = 2000;
export const R = 5;
export const EDGE = 2 * R;
export const HALF = R / 2;
/** Kąt świetlika wokół pionu, promień czap przy narożnikach (krok 5), stożek z zadania 2. */
export const CONE = 30;
export const CORNER = 15;
export const Z2_CONE = 45;
export const BINS = 10;
export const N_Z1 = 3000;
export const N_Z3 = 1000;
/** Oś biegunów wadliwego generatora C w zadaniu 1 (azymut, elewacja). */
export const Z1_AZ = 120;
export const Z1_EL = 30;
export const Z1_MAX_DEV = 15;
/** Widok domyślny (z ukosa) i widok wzdłuż przekątnej sześcianu. */
export const VIEW = { az: 30, el: 20 };
export const DIAG = { az: 45, el: (Math.atan(1 / Math.SQRT2) * 180) / Math.PI };
export const DEFAULT_SEED_X = 127;

export const STREAM = { box: 1, naive: 2, angles: 3, sphere: 4, cube: 5, triNaive: 6, tri: 7, z1: 8, z3: 9, sandbox: 10, trap: 11 } as const;

export const STEP_ORDER = ['odrzucanie', 'promien', 'katy', 'wysokosc', 'szescian', 'trojkat', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── rachunki stałe ─────────────────────────────

const rad = (d: number): number => (d * Math.PI) / 180;
export const cosDeg = (d: number): number => Math.cos(rad(d));
/** Część wszystkich kierunków w stożku o kącie `deg` wokół osi: (1 − cos kąta) / 2. */
export const capFrac = (deg: number): number => (1 - cosDeg(deg)) / 2;
/** To samo przy losowych kątach (kąt od bieguna równomiernie z 0–180°): kąt / 180. */
export const anglesCapFrac = (deg: number): number => deg / 180;
export const BALL_VOL = (4 / 3) * Math.PI * R ** 3;
export const CUBE_VOL = EDGE ** 3;
export const ACCEPT = BALL_VOL / CUBE_VOL;
export const THROWS = 1 / ACCEPT;
export const DISK_ACCEPT = Math.PI / 4;
export const THROWS_2D = 1 / DISK_ACCEPT;
/** Szansa „bliżej niż połowa promienia”: poprawnie (1/2)³, przy promieniu = R × u — 1/2. */
export const SMALL_FRAC = (HALF / R) ** 3;
export const SMALL_NAIVE = HALF / R;
export const CORNER_UNIFORM = 8 * capFrac(CORNER);

// ───────────────────────────── wektory ─────────────────────────────

export const up = (p: readonly number[]): Vec3 => [p[0], p[2], p[1]];
export const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: readonly number[]): number => Math.sqrt(dot(a, a));
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const scale = (a: readonly number[], k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: readonly number[], b: readonly number[]): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const unit = (a: readonly number[]): Vec3 => scale(a, 1 / len(a));
export const VERTICAL: Vec3 = [0, 1, 0];
export const SIDE: Vec3 = [1, 0, 0];

/** Kierunek od celu do kamery: azymut od +z ku +x, elewacja w górę (jak w 4.5). */
export function viewDir(az: number, el: number): Vec3 {
  return [Math.sin(rad(az)) * cosDeg(el), Math.sin(rad(el)), Math.cos(rad(az)) * cosDeg(el)];
}
/** „W prawo na ekranie” i „w górę na ekranie” dla kamery (azymut, elewacja). */
export function screenAxes(az: number, el: number): { right: Vec3; upv: Vec3; d: Vec3 } {
  const d = viewDir(az, el);
  const right: Vec3 = [Math.cos(rad(az)), 0, -Math.sin(rad(az))];
  return { right, upv: cross(d, right), d };
}
/** Kąt między kierunkiem a osią (w dowolną stronę osi), w stopniach. */
export const axisDev = (d: readonly number[], axis: readonly number[]): number =>
  (Math.acos(Math.min(1, Math.abs(dot(d, axis)) / (len(d) * len(axis)))) * 180) / Math.PI;

// ───────────────────────────── kula ─────────────────────────────

export interface Throws { pts: Vec3[]; inside: boolean[] }
/** Rzuty w sześcian o połowie boku `half`, aż `accepted` z nich trafi do kuli (metoda odrzucania). */
export function throwInCube(src: Uint32Source, accepted: number, half = R): Throws {
  const pts: Vec3[] = [];
  const inside: boolean[] = [];
  let k = 0;
  while (k < accepted) {
    const p = pointInBox([-half, -half, -half], [half, half, half], src) as Vec3;
    const ok = len(p) <= half;
    pts.push(p);
    inside.push(ok);
    if (ok) k++;
  }
  return { pts, inside };
}
export const acceptedOf = (t: Throws): Vec3[] => t.pts.filter((_, i) => t.inside[i]);

export type BallGen = 'pierwiastek' | 'promien' | 'odrzucanie';
export function ballCloud(gen: BallGen, n: number, src: Uint32Source, radius = R): Vec3[] {
  if (gen === 'odrzucanie') return acceptedOf(throwInCube(src, n, radius));
  const f = gen === 'pierwiastek' ? pointInBall : pointInBallNaive;
  return Array.from({ length: n }, () => up(f(src, radius)));
}
export const countWithin = (pts: readonly Vec3[], r: number): number => pts.reduce((c, p) => c + (len(p) < r ? 1 : 0), 0);

// ───────────────────────────── sfera kierunków ─────────────────────────────

export type SphereGen = 'katy' | 'wysokosc' | 'normalny' | 'szescian' | 'odrzucanie';
function normalDir(src: Uint32Source): Vec3 {
  for (;;) {
    const [a, b] = normalPair(src);
    const [c] = normalPair(src);
    const l = Math.hypot(a, b, c);
    if (l > 1e-12) return [a / l, b / l, c / l];
  }
}
function rejectedDir(src: Uint32Source): Vec3 {
  for (;;) {
    const p = pointInBox([-1, -1, -1], [1, 1, 1], src);
    const l = len(p);
    if (l <= 1 && l > 1e-12) return scale(p, 1 / l);
  }
}
export function sphereCloud(gen: SphereGen, n: number, src: Uint32Source): Vec3[] {
  const one = (): Vec3 => {
    switch (gen) {
      case 'katy': return up(pointOnSphereNaiveAngles(src));
      case 'wysokosc': return up(pointOnSphere(src));
      case 'normalny': return normalDir(src);
      case 'szescian': return up(pointOnSphereNormalizedCube(src));
      case 'odrzucanie': return rejectedDir(src);
    }
  };
  return Array.from({ length: n }, one);
}
/** Punkty (na sferze) w stożku o kącie `deg` wokół osi. */
export const countInCap = (pts: readonly Vec3[], axis: Vec3, deg: number): number => {
  const c = cosDeg(deg);
  return pts.reduce((k, p) => k + (dot(p, axis) >= c ? 1 : 0), 0);
};
/** Punkty w promieniu `deg` od któregoś z 8 kierunków narożnikowych sześcianu. */
export const countNearCorners = (pts: readonly Vec3[], deg: number): number => {
  const c = cosDeg(deg) * Math.sqrt(3);
  return pts.reduce((k, p) => k + (Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) >= c ? 1 : 0), 0);
};
/** Histogram wysokości (rzutu na oś) w BINS koszykach od −1 do 1. */
export function heightHist(pts: readonly Vec3[], axis: Vec3, bins = BINS): number[] {
  const out = new Array<number>(bins).fill(0);
  for (const p of pts) out[Math.min(bins - 1, Math.max(0, Math.floor(((dot(p, axis) + 1) / 2) * bins)))]++;
  return out;
}

/** Losowe kąty z osią biegunów obróconą na `axis` (generator C z zadania 1). */
export function tiltedAngles(src: Uint32Source, n: number, axis: Vec3): Vec3[] {
  const e1 = unit(cross(VERTICAL, axis));
  const e2 = cross(axis, e1);
  return Array.from({ length: n }, () => {
    const p = pointOnSphereNaiveAngles(src);
    return add(add(scale(e1, p[0]), scale(e2, p[1])), scale(axis, p[2]));
  });
}
export const Z1_POLE = viewDir(Z1_AZ, Z1_EL);
export type Z1Gen = 'A' | 'B' | 'C';
const z1Cache = new Map<string, Vec3[]>();
export function z1Cloud(gen: Z1Gen, env: Env): Vec3[] {
  const key = `${env.seed}|${gen}`;
  let pts = z1Cache.get(key);
  if (!pts) {
    const src = env.rng(STREAM.z1 * 10 + 'ABC'.indexOf(gen));
    pts = gen === 'A' ? sphereCloud('wysokosc', N_Z1, src) : gen === 'B' ? sphereCloud('normalny', N_Z1, src) : tiltedAngles(src, N_Z1, Z1_POLE);
    z1Cache.set(key, pts);
  }
  return pts;
}

// ───────────────────────────── koło (piaskownica) ─────────────────────────────

export function diskCloud(gen: BallGen, n: number, src: Uint32Source, radius = R): Vec3[] {
  const flat = (q: readonly number[]): Vec3 => [q[0], 0, q[1]];
  if (gen === 'odrzucanie') {
    const out: Vec3[] = [];
    while (out.length < n) {
      const q = pointInBox([-radius, -radius], [radius, radius], src);
      if (Math.hypot(q[0], q[1]) <= radius) out.push(flat(q));
    }
    return out;
  }
  const f = gen === 'pierwiastek' ? pointInDisk : pointInDiskNaive;
  return Array.from({ length: n }, () => flat(f(src, radius)));
}

// ───────────────────────────── trójkąt podłogi ─────────────────────────────

/** Trójkąt siatki nawigacyjnej na podłodze (x, z) [m]. */
export const TRI: Array<[number, number]> = [[-3.5, 2.2], [3.5, 2.6], [0.6, -3]];
export interface UV { u: number; v: number }
/** Surowe u, v z [0, 1) — w tej samej kolejności co `pointInTriangle`. */
export const drawUV = (src: Uint32Source, n: number): UV[] => Array.from({ length: n }, () => ({ u: src.next() / 4294967296, v: src.next() / 4294967296 }));
export const reflectUV = (q: UV): UV => (q.u + q.v > 1 ? { u: 1 - q.u, v: 1 - q.v } : q);
export const uvPoint = (q: UV): [number, number] => {
  const [a, b, c] = TRI;
  return [a[0] + q.u * (b[0] - a[0]) + q.v * (c[0] - a[0]), a[1] + q.u * (b[1] - a[1]) + q.v * (c[1] - a[1])];
};
export const naiveTri = (src: Uint32Source, n: number): Array<[number, number]> =>
  Array.from({ length: n }, () => pointInTriangleNaive(TRI[0], TRI[1], TRI[2], src) as [number, number]);
/** Wagi wierzchołków (A, B, C) punktu płaskiego. */
export function weights(p: readonly number[]): [number, number, number] {
  const [a, b, c] = TRI;
  const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  const wb = ((p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1])) / det;
  const wc = ((b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1])) / det;
  return [1 - wb - wc, wb, wc];
}
/** Trójkąt środkowy (wierzchołki w połowach boków) = wszystkie wagi poniżej 1/2. */
export const inMiddle = (p: readonly number[]): boolean => weights(p).every((w) => w < 0.5);
export const countMiddle = (pts: ReadonlyArray<readonly number[]>): number => pts.reduce((k, p) => k + (inMiddle(p) ? 1 : 0), 0);
export const MIDDLE_FRAC = 1 / 4;

// ───────────────────────────── oceny predykcji ─────────────────────────────

type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Krok 2: odsetek bliżej niż połowa promienia przy promieniu = R × u (w procentach). */
export function naiveBallVerdict(g: number): Verdict {
  const truth = SMALL_NAIVE * 100;
  const d = Math.abs(g - truth);
  if (d <= 1) return 'trafione';
  if (Math.abs(g - SMALL_FRAC * 100) < d) return 'daleko';
  return d <= 5 ? 'blisko' : 'daleko';
}
/** Zadanie 3: średnia liczba rzutów na przyjęty punkt. */
export function throwsVerdict(g: number): Verdict {
  if (g >= 1.8 && g <= 2.0) return 'trafione';
  if (Math.abs(g - THROWS_2D) < Math.abs(g - THROWS)) return 'daleko';
  return g >= 1.5 && g <= 2.5 ? 'blisko' : 'daleko';
}
