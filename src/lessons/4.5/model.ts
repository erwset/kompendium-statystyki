/**
 * Lekcja 4.5 — czyste obliczenia: ciągi RANDU i innych LCG, trójki kolejnych liczb, płaszczyzny
 * (latticeTest, planesCovering, linearRelationFraction ze src/stats/generators.ts), kąty widoku,
 * przecięcia płaszczyzn z sześcianem i kula testowa. Bez sceny, bez tekstów.
 *
 * Układ sceny: oś x = pierwsza liczba, oś y (pion) = trzecia, oś z = druga. Azymut mierzony od osi +z
 * w stronę +x, elewacja od poziomu w górę. Sześcian ma krawędź Areny w pionie (6 m) i środek w (0, 0, 0).
 * Od `env.seed` zależą tylko liczby PCG32 (generator kompendium): krok 7, zadanie 2, piaskownica, pułapka 1.
 */
import type { Env, Vec3 } from '../../engine/types';
import { histogram } from '../../stats/describe';
import { LCG_PRESETS, Lcg, latticeTest, lcgTheoreticalPeriod, linearRelationFraction, planesCovering } from '../../stats/generators';
import { ZONES, zoneBox } from '../../world';

// ───────────────────────────── stałe lekcji ─────────────────────────────

export const RANDU = LCG_PRESETS.randu;
/** Zakres RANDU: 2^31. */
export const M = RANDU.modulus;
export const A = RANDU.multiplier;
/** Wykładnik zakresu (2^31) — do zapisu „2^31”. */
export const M_EXP = Math.round(Math.log2(M));
/** Ziarno RANDU w całej lekcji (RANDU wymaga nieparzystego). */
export const SEED0 = 1;
/** Generator B z zadania 2: 65 533 × stan modulo 2^31. */
export const B_GEN = { multiplier: 2 ** 16 - 3, increment: 0, modulus: M };
/** Generator C: minstd. */
export const MINSTD = LCG_PRESETS.minstd;
/** Mnożniki „LCG własnego” w piaskownicy. */
export const OWN_MULTS = [3, 5, 9, A, B_GEN.multiplier, 69069, MINSTD.multiplier];

/** Liczba trójek w krokach (3 002 kolejne liczby, trójki zachodzące). */
export const N_TRIPLES = 3000;
/** Liczba trójek do sprawdzenia kuli testowej „przy 300 000 sondach”. */
export const N_BIG = 300_000;
/** Pułapka 1: tyle pojedynczych liczb RANDU w histogramie. */
export const N_HIST = 30_000;
export const HIST_BINS = 10;

/** Krawędź sześcianu w metrach: wysokość Areny. */
const ARENA = zoneBox('arena');
export const EDGE = ARENA.max[1] - ARENA.min[1];
export const ARENA_NAME = ZONES.find((z) => z.id === 'arena')?.name ?? 'Arena';
export const HALF = EDGE / 2;

/** Widok domyślny (krok 3): kamera z ukosa. */
export const DEFAULT_VIEW = { az: 120, el: 25 };
/** Krok suwaków kąta. */
export const ANGLE_STEP = 0.5;
/** Warunek zadań: kierunek patrzenia odchyla się od płaszczyzn najwyżej o tyle stopni. */
export const MAX_DEV = 1;
/** Kula testowa (krok 6): promień w metrach. */
export const TEST_R = 0.25;
/** Strumień generatora kompendium dla liczb PCG32. */
export const STREAM_PCG = 1;
/** Dwa do 32 — liczby PCG32 to 32-bitowe słowa. */
export const TWO32 = 2 ** 32;

// ───────────────────────────── ciągi ─────────────────────────────

const seqCache = new Map<string, number[]>();

/** n kolejnych stanów LCG bez przyrostu, zaczynając od samego ziarna (ziarno to liczba nr 1). */
export function lcgStates(a: number, m: number, n: number, seed = SEED0): number[] {
  const key = `${a},${m},${seed}`;
  const hit = seqCache.get(key);
  if (hit && hit.length >= n) return hit.slice(0, n);
  const g = new Lcg({ multiplier: a, increment: 0, modulus: m }, seed);
  const out = [g.getState()];
  while (out.length < n) out.push(g.advanceState());
  seqCache.set(key, out);
  return out.slice();
}

/** Liczby RANDU od ziarna 1: 1, 65 539, 393 225, … */
export const randuStates = (n: number): number[] => lcgStates(A, M, n);

/** n liczb PCG32 generatora kompendium (32-bitowe słowa) dla ziarna lekcji. */
export function pcgWords(env: Env, n: number, stream = STREAM_PCG): number[] {
  const r = env.rng(stream);
  return Array.from({ length: n }, () => r.next());
}

let randuT: Vec3[] | null = null;
/** 3 000 trójek RANDU z kroków (jedna wspólna tablica — sceny zapamiętują po niej kule). */
export function randuTriples(): Vec3[] {
  if (!randuT) randuT = unitTriples(randuStates(N_TRIPLES + 2), M);
  return randuT;
}

/** Trójki zachodzące (x₁, x₂, x₃), (x₂, x₃, x₄), … jako liczby 0–1. */
export function unitTriples(states: readonly number[], m: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i + 2 < states.length; i++) out.push([states[i] / m, states[i + 1] / m, states[i + 2] / m]);
  return out;
}

/** Trójki „co trzecia liczba na oś”: sonda k dostaje liczby 3k + 1, 3k + 2, 3k + 3 (bez zachodzenia). */
export function blockTriples(states: readonly number[], m: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i + 2 < states.length; i += 3) out.push([states[i] / m, states[i + 1] / m, states[i + 2] / m]);
  return out;
}

/** Trójki całkowite (do planesCovering). */
export function intTriples(states: readonly number[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i + 2 < states.length; i++) out.push([states[i], states[i + 1], states[i + 2]]);
  return out;
}

// ───────────────────────────── zależność RANDU ─────────────────────────────

/** Trzecia liczba z dwóch poprzednich: (6 × druga − 9 × pierwsza) modulo 2^31. */
export const fromRelation = (first: number, second: number): number => (((6 * second - 9 * first) % M) + M) % M;

/** Rozpisanie mnożnika do kwadratu: a × a = obiegi × zakres + reszta. */
export const SQUARE = { value: A * A, turns: Math.floor((A * A) / M), rest: (A * A) % M };
/** 65 539 = 2^16 + 3 → a² = 2^32 + 6 × 2^16 + 9, więc reszta = 6 × a − 9. */
export const SIX = (SQUARE.rest + 9) / A;

/** Pierwsze miejsce w ciągu, w którym 6 × druga − 9 × pierwsza wychodzi poza zegar (przykład z zawinięciem). */
export function wrapExample(): { i: number; first: number; second: number; third: number; raw: number } {
  const xs = randuStates(200);
  for (let i = 0; i + 2 < xs.length; i++) {
    const raw = 6 * xs[i + 1] - 9 * xs[i];
    if (raw < 0 || raw >= M) return { i, first: xs[i], second: xs[i + 1], third: xs[i + 2], raw };
  }
  throw new Error('4.5: brak przykładu z zawinięciem');
}

/** Okres RANDU z teorii (rząd mnożnika) jako wykładnik dwójki: 2^29. */
export const RANDU_PERIOD_EXP = lcgTheoreticalPeriod(RANDU).log2 ?? 0;

// ───────────────────────────── płaszczyzny ─────────────────────────────

export interface Lattice {
  /** Współczynniki h (pierwsza, druga, trzecia liczba): h · trójka = liczba całkowita. */
  h: number[];
  /** Ile płaszczyzn przecina sześcian: suma |h| − 1 (wartości całkowite ściśle między krańcami). */
  planes: number;
  /** Odstęp płaszczyzn w krawędziach sześcianu: 1 / długość h. */
  spacing: number;
}

const latCache = new Map<string, Lattice | null>();

/**
 * Rodzina płaszczyzn LCG z latticeTest: najpierw szybkie szukanie małych współczynników (do 20),
 * a gdy nic — szersze (do 720; ok. 0,3 s, liczone raz na mnożnik).
 */
export function latticeFor(a: number, m: number): Lattice | null {
  const key = `${a},${m}`;
  if (latCache.has(key)) return latCache.get(key)!;
  let found = latticeTest(a, m, 3, 20, 1);
  if (found.length === 0) found = latticeTest(a, m, 3, 720, 1);
  const out = found.length === 0 ? null : { h: found[0].h, planes: found[0].planesBound - 1, spacing: found[0].spacing };
  latCache.set(key, out);
  return out;
}

export const RANDU_LAT = latticeFor(A, M)!;
export const B_LAT = latticeFor(B_GEN.multiplier, M)!;
/** Długość wektora współczynników RANDU: √(9² + 6² + 1²). */
export const H_SUMSQ = RANDU_LAT.h.reduce((s, v) => s + v * v, 0);
export const H_LEN = Math.sqrt(H_SUMSQ);
/** Odstęp płaszczyzn RANDU w metrach. */
export const SPACING_M = EDGE / H_LEN;

/** Wartość h · trójka (w jednostkach 0–1). */
export const hDot = (h: readonly number[], t: readonly number[]): number => h[0] * t[0] + h[1] * t[1] + h[2] * t[2];

/** Liczby całkowite ściśle między najmniejszą a największą wartością h · punkt w sześcianie. */
export function planeValues(h: readonly number[]): number[] {
  const lo = h.reduce((s, v) => s + Math.min(v, 0), 0);
  const hi = h.reduce((s, v) => s + Math.max(v, 0), 0);
  return Array.from({ length: hi - lo - 1 }, (_, i) => lo + 1 + i);
}

/** Na ilu płaszczyznach leżą trójki stanów (planesCovering). */
export const planesHit = (states: readonly number[], h: readonly number[], m: number): number => planesCovering(intTriples(states), h, m).planes;

/** Jaki odsetek kolejnych trójek spełnia h · trójka ≡ 0 (modulo zakres). */
export const relationShare = (states: readonly number[], h: readonly number[], m: number): number => linearRelationFraction(states, h, m);

/** Kierunek do kamery dla azymutu i elewacji (stopnie). */
export function viewDir(az: number, el: number): Vec3 {
  const a = (az * Math.PI) / 180;
  const e = (el * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
}

/** Wektor h w układzie sceny (x = pierwsza, y = trzecia, z = druga). */
export const sceneNormal = (h: readonly number[]): Vec3 => [h[0], h[2], h[1]];

/** O ile stopni kierunek patrzenia odchyla się od płaszczyzn (0 = patrzymy dokładnie wzdłuż nich). */
export function deviationDeg(az: number, el: number, h: readonly number[]): number {
  const n = sceneNormal(h);
  const d = viewDir(az, el);
  const len = Math.hypot(...n);
  const s = Math.min(1, Math.abs(n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / len);
  return (Math.asin(s) * 180) / Math.PI;
}

/** Kierunek poziomy leżący w płaszczyznach: azymut 0–180° (elewacja 0). */
export function edgeAzimuth(h: readonly number[]): number {
  const n = sceneNormal(h);
  if (n[0] === 0 && n[2] === 0) return 0;
  const az = (Math.atan2(-n[2], n[0]) * 180) / Math.PI;
  return ((az % 180) + 180) % 180;
}

/** Kąt zaokrąglony do kroku suwaka. */
export const onGrid = (deg: number): number => Math.round(deg / ANGLE_STEP) * ANGLE_STEP;

export const EDGE_AZ = edgeAzimuth(RANDU_LAT.h);
export const EDGE_AZ_GRID = onGrid(EDGE_AZ);
export const B_EDGE_AZ = edgeAzimuth(B_LAT.h);
export const B_EDGE_AZ_GRID = onGrid(B_EDGE_AZ);

/** Kierunek poziomy w płaszczyznach jako małe liczby całkowite (sceny: x, 0, z), np. (2, 0, 3). */
export function edgeDirInts(h: readonly number[]): Vec3 {
  const n = sceneNormal(h);
  let dx = -n[2];
  let dz = n[0];
  const g = gcd2(Math.abs(dx), Math.abs(dz)) || 1;
  dx /= g;
  dz /= g;
  if (dx < 0 || (dx === 0 && dz < 0)) {
    dx = -dx;
    dz = -dz;
  }
  return [dx + 0, 0, dz + 0];
}
function gcd2(a: number, b: number): number {
  return b === 0 ? a : gcd2(b, a % b);
}

/** Wierzchołki przekroju płaszczyzny h · (u, v, w) = k z sześcianem [0, 1]³ (po obwodzie). */
export function planePolygon(h: readonly number[], k: number): Vec3[] {
  const pts: Vec3[] = [];
  const corners: Vec3[] = [];
  for (let i = 0; i < 8; i++) corners.push([i & 1, (i >> 1) & 1, (i >> 2) & 1]);
  for (let i = 0; i < 8; i++) {
    for (let bit = 0; bit < 3; bit++) {
      if ((i >> bit) & 1) continue;
      const p = corners[i];
      const q = corners[i | (1 << bit)];
      const fp = hDot(h, p) - k;
      const fq = hDot(h, q) - k;
      if (fp === fq || fp * fq > 0) continue;
      const t = fp / (fp - fq);
      const x: Vec3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      if (!pts.some((y) => Math.hypot(y[0] - x[0], y[1] - x[1], y[2] - x[2]) < 1e-9)) pts.push(x);
    }
  }
  if (pts.length < 3) return pts;
  const c: Vec3 = [0, 1, 2].map((j) => pts.reduce((s, p) => s + p[j], 0) / pts.length) as Vec3;
  const len = Math.hypot(...(h as [number, number, number]));
  const n: Vec3 = [h[0] / len, h[1] / len, h[2] / len];
  const ref: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e1 = norm(cross(n, ref));
  const e2 = cross(n, e1);
  const ang = (p: Vec3): number => {
    const d: Vec3 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    return Math.atan2(dot(d, e2), dot(d, e1));
  };
  return pts.sort((p, q) => ang(p) - ang(q));
}
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

// ───────────────────────────── kula testowa ─────────────────────────────

/** Środek kuli testowej (jednostki 0–1): środek sześcianu przesunięty o pół odstępu, w pół drogi między płaszczyznami. */
export function sphereCenter(h: readonly number[] = RANDU_LAT.h): Vec3 {
  const c: Vec3 = [0.5, 0.5, 0.5];
  const v = hDot(h, c);
  const target = Math.floor(v) + 0.5;
  const s = (target - v) / hDot(h, h);
  return [c[0] + h[0] * s, c[1] + h[1] * s, c[2] + h[2] * s];
}
export const SPHERE_C = sphereCenter();
/** Odległość środka kuli od najbliższej płaszczyzny w metrach (pół odstępu). */
export const SPHERE_GAP_M = SPACING_M / 2;

const inSphereCache = new Map<number, number>();
/** Ile z n trójek RANDU leży w kuli testowej (odległość w metrach mniejsza niż promień). */
export function sondesInSphere(n: number): number {
  const hit = inSphereCache.get(n);
  if (hit !== undefined) return hit;
  const xs = randuStates(n + 2);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(xs[i] / M - SPHERE_C[0], xs[i + 1] / M - SPHERE_C[1], xs[i + 2] / M - SPHERE_C[2]) * EDGE;
    if (d < TEST_R) count++;
  }
  inSphereCache.set(n, count);
  return count;
}

/** Objętość kuli testowej (m³), zaokrąglona do 5 miejsc — tak jak na ekranie. */
export const SPHERE_VOL = Math.round(((4 / 3) * Math.PI * TEST_R ** 3) * 1e5) / 1e5;
export const PI_SHOWN = 3.1416;
export const CUBE_VOL = EDGE ** 3;
/** Ilu sond w kuli spodziewalibyśmy się przy równym rozsianiu (z pokazanej objętości). */
export const expectedInSphere = (n: number): number => (n * SPHERE_VOL) / CUBE_VOL;

// ───────────────────────────── odległość od płaszczyzn ─────────────────────────────

/** Odległość punktu (0–1) od najbliższej płaszczyzny rodziny h, w metrach. */
export function planeDistanceM(h: readonly number[], t: readonly number[]): number {
  const v = hDot(h, t);
  return (Math.abs(v - Math.round(v)) / Math.hypot(h[0], h[1], h[2])) * EDGE;
}

/** Suma odległości trójek od najbliższej płaszczyzny RANDU (m). */
export const sumPlaneDistance = (ts: readonly Vec3[], h: readonly number[] = RANDU_LAT.h): number => ts.reduce((s, t) => s + planeDistanceM(h, t), 0);

// ───────────────────────────── histogram ─────────────────────────────

export const histCounts = (us: readonly number[], bins = HIST_BINS): number[] => Array.from(histogram(us, { min: 0, max: 1, bins }).counts);

// ───────────────────────────── kolejność kroków ─────────────────────────────

export const STEP_ORDER = ['randu', 'rzuty', 'chmura', 'plaszczyzny', 'dlaczego', 'sondy', 'pcg', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
