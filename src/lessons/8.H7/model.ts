/**
 * Lekcja 8.H7 „Konsola przesunięta — czy gracze stoją przy niej inaczej?” — dane, czyste obliczenia, generator światów.
 * Bez tekstów. Dane kroków to stałe (pozycje głowy w metrach: x, wysokość, z); od ziarna zależą tylko tasowania,
 * piaskownica, pułapki i zadanie 3.
 */
import { fQuantile, fSf } from '../../stats/dist';
import { energyDistanceTest, welchTTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export type Pt = readonly [number, number, number];
export interface Data {
  before: readonly Pt[];
  after: readonly Pt[];
}

export const BUILD = '1.6';
export const ALPHA = 0.05;
export const RESAMPLES = 999;
/** Strumienie losowości (801–802 zajmuje szablon karty). */
export const STREAM_ENERGY = 803;
export const STREAM_SANDBOX = 21;
export const STREAM_WORLDS = 22;
export const STREAM_TRAP1 = 31;
export const STREAM_TRAP2 = 32;
export const STREAM_TASK3 = 41;
export const AXES = ['x', 'wysokość', 'z'] as const;
/** Wartości policzone offline na dużych seriach światów (20 000 w pułapce 2) — do zdań o metodzie, nie o jednym losowaniu. */
export const REF = { claimP: 0.7, minTNull: 0.11, bonfShift: 0.16, hotShift: 0.72 };
/** Odległości od konsoli (± m) w pułapce 1; pierwsza to ta słabsza. */
export const SIDES_VALUES = [0.75, 1];

export const BEFORE: readonly Pt[] = [
  [-6.79, 1.77, -3.92], [-6.65, 1.51, -3.66], [-6.89, 1.57, -3.83], [-7.64, 1.76, -4.47], [-6.64, 1.65, -3.59],
  [-6.81, 1.65, -3.81], [-7.26, 1.56, -4.2], [-6.62, 1.47, -3.89], [-6.74, 1.61, -3.95], [-7.16, 1.61, -3.59],
  [-7.19, 1.5, -3.79], [-6.79, 1.55, -3.75], [-7.36, 1.59, -4.27], [-7.05, 1.52, -4.09], [-7.18, 1.59, -4.23],
];
export const AFTER: readonly Pt[] = [
  [-6.83, 1.64, -4.09], [-6.84, 1.54, -4.13], [-7.2, 1.45, -4.23], [-6.75, 1.56, -3.75], [-6.48, 1.53, -3.76],
  [-6.79, 1.63, -3.93], [-7.2, 1.59, -4.49], [-6.49, 1.44, -3.89], [-7.27, 1.47, -4.16], [-6.48, 1.64, -3.77],
  [-7.2, 1.62, -4.7], [-6.52, 1.52, -3.7], [-6.97, 1.57, -4.04], [-7.33, 1.61, -4.73], [-6.99, 1.61, -4.28],
];
export const N_BEFORE = BEFORE.length;
export const N_AFTER = AFTER.length;
export const lessonData = (): Data => ({ before: BEFORE, after: AFTER });

// ───────────────────────────── rachunek na trzech osiach ─────────────────────────────

type Vec = [number, number, number];
type Mat = [Vec, Vec, Vec];

export const meanOf = (ps: readonly Pt[]): Vec => {
  const m: Vec = [0, 0, 0];
  for (const p of ps) for (let k = 0; k < 3; k++) m[k] += p[k] / ps.length;
  return m;
};

/** Wspólna macierz kowariancji: rozrzut wokół własnych środków obu grup, dzielnik (n przed + n po − 2). */
export function pooledCov(a: readonly Pt[], b: readonly Pt[]): Mat {
  const S: Mat = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const g of [a, b]) {
    const m = meanOf(g);
    for (const p of g) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += (p[r] - m[r]) * (p[c] - m[c]);
  }
  const df = a.length + b.length - 2;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] /= df;
  return S;
}

function inverse3(m: Mat): Mat | null {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 1e-300)) return null;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

export interface Hotelling {
  na: number;
  nb: number;
  ma: Vec;
  mb: Vec;
  d: Vec;
  S: Mat;
  mahal2: number;
  mahal: number;
  T2: number;
  F: number;
  df2: number;
  p: number;
}

/** T² Hotellinga policzone wprost (szybko, bez TestResult); NaN, gdy macierz osobliwa. */
export function hotelling(a: readonly Pt[], b: readonly Pt[]): Hotelling {
  const na = a.length, nb = b.length;
  const ma = meanOf(a), mb = meanOf(b);
  const d: Vec = [mb[0] - ma[0], mb[1] - ma[1], mb[2] - ma[2]];
  const S = pooledCov(a, b);
  const inv = inverse3(S);
  let mahal2 = NaN;
  if (inv) {
    mahal2 = 0;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) mahal2 += d[r] * inv[r][c] * d[c];
  }
  const T2 = ((na * nb) / (na + nb)) * mahal2;
  const df2 = na + nb - 4;
  const F = (df2 / (3 * (na + nb - 2))) * T2;
  return { na, nb, ma, mb, d, S, mahal2, mahal: Math.sqrt(mahal2), T2, F, df2, p: Number.isFinite(F) ? fSf(F, 3, df2) : NaN };
}

/** Jedno tasowanie etykiet „przed / po”: wartość F dla przetasowanych chmur (do symulacji i do 999 tasowań piaskownicy). */
export function permutedF(a: readonly Pt[], b: readonly Pt[]): (rng: Rng) => number {
  const pool = [...a, ...b];
  const na = a.length;
  const order = new Int32Array(pool.length);
  return (rng) => {
    for (let i = 0; i < order.length; i++) order[i] = i;
    for (let i = 0; i < na; i++) {
      const j = rng.int(i, order.length - 1);
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    const x: Pt[] = [], y: Pt[] = [];
    for (let i = 0; i < order.length; i++) (i < na ? x : y).push(pool[order[i]]);
    return hotelling(x, y).F;
  };
}

/** p z tasowań: (tasowania z F co najmniej tak dużym + 1) / (tasowania + 1). */
export function permutationP(a: readonly Pt[], b: readonly Pt[], resamples: number, rng: Rng): number {
  const observed = hotelling(a, b).F;
  const draw = permutedF(a, b);
  let extreme = 0;
  for (let i = 0; i < resamples; i++) if (draw(rng) >= observed - 1e-9) extreme++;
  return (extreme + 1) / (resamples + 1);
}

const dist = (p: Pt, q: Pt): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/** Średnia odległość między punktami dwóch zbiorów, po WSZYSTKICH parach (także punkt z samym sobą, gdy to ten sam zbiór). */
export function meanDistance(a: readonly Pt[], b: readonly Pt[]): number {
  let s = 0;
  for (const p of a) for (const q of b) s += dist(p, q);
  return s / (a.length * b.length);
}

export interface Energy {
  ab: number;
  aa: number;
  bb: number;
  /** E = 2 × średnia a–b − średnia a–a − średnia b–b. */
  E: number;
  /** miara testu: n przed × n po / (n przed + n po) × E. */
  stat: number;
  p: number;
  /** miary testu z tasowań (do histogramu). */
  values: number[];
}

export function energyOf(a: readonly Pt[], b: readonly Pt[], rng: Rng, resamples = RESAMPLES): Energy {
  const ab = meanDistance(a, b), aa = meanDistance(a, a), bb = meanDistance(b, b);
  const r: TestResult = energyDistanceTest(a, b, { rng, resamples });
  const values = Array.from((r.details?.distribution as Float64Array | undefined) ?? []);
  return { ab, aa, bb, E: 2 * ab - aa - bb, stat: r.statistic, p: r.pValue, values };
}

/** Trzy testy t Welcha, po jednym na oś (po względem przed). */
export function axisPValues(a: readonly Pt[], b: readonly Pt[]): number[] {
  return [0, 1, 2].map((k) => welchTTest(a.map((p) => p[k]), b.map((p) => p[k])).pValue);
}

// ───────────────────────────── kształt chmury: wzdłuż, w poprzek, w pionie ─────────────────────────────

export interface Shape {
  /** Kąt przekątnej chmury w płaszczyźnie x–z (rad): wzdłuż = (cos, sin) w (x, z). */
  theta: number;
  sdAlong: number;
  sdAcross: number;
  sdVert: number;
  dAlong: number;
  dAcross: number;
  dVert: number;
  /** Kierunki poziome: wzdłuż [x, z] i w poprzek [x, z]. */
  along: [number, number];
  across: [number, number];
}

export function shapeOf(h: Hotelling): Shape {
  const { S, d } = h;
  const theta = 0.5 * Math.atan2(2 * S[0][2], S[0][0] - S[2][2]);
  const along: [number, number] = [Math.cos(theta), Math.sin(theta)];
  const across: [number, number] = [Math.sin(theta), -Math.cos(theta)];
  const sd = (u: [number, number]): number => Math.sqrt(u[0] * u[0] * S[0][0] + 2 * u[0] * u[1] * S[0][2] + u[1] * u[1] * S[2][2]);
  return {
    theta, along, across, sdAlong: sd(along), sdAcross: sd(across), sdVert: Math.sqrt(S[1][1]),
    dAlong: d[0] * along[0] + d[2] * along[1], dAcross: d[0] * across[0] + d[2] * across[1], dVert: d[1],
  };
}

export const corrXZ = (S: Mat): number => S[0][2] / Math.sqrt(S[0][0] * S[2][2]);

/** Cały rachunek lekcji na danych kroków (liczony raz — dane są stałe). */
export const H = hotelling(BEFORE, AFTER);
export const SHAPE = shapeOf(H);
export const AXIS_P = axisPValues(BEFORE, AFTER);

// ───────────────────────────── generator światów (pułapki, piaskownica, zadanie 3) ─────────────────────────────

/** Mechanizm z danych kroków: rozrzut 0,6 m wzdłuż krawędzi stołu, 0,15 m w poprzek, 0,08 m w pionie; chmura pochylona o 45°. */
export const MECH = { sdAlong: 0.6, sdAcross: 0.15, sdVert: 0.08, tilt: 45, shiftAcross: 0.24 / Math.SQRT2, shiftAlong: 0, shiftVert: -0.03 };
export const CENTER: Vec = [-7, 1.58, -4];

export interface WorldSpec {
  nBefore: number;
  nAfter: number;
  sdAlong: number;
  sdAcross: number;
  sdVert: number;
  /** Kąt przekątnej względem osi x (stopnie): 0 — wzdłuż x, 90 — wzdłuż z. */
  tilt: number;
  shiftAlong: number;
  shiftAcross: number;
  shiftVert: number;
  /** Ile razy większy rozrzut „po” we wszystkich osiach. */
  spread: number;
  /** „Po”: gracze na dwóch stronach konsoli — wzdłuż osi chmury o ± `sides` m (na przemian). */
  twoSides: boolean;
  sides: number;
}

export const MECH_WORLD: WorldSpec = {
  nBefore: N_BEFORE, nAfter: N_AFTER, sdAlong: MECH.sdAlong, sdAcross: MECH.sdAcross, sdVert: MECH.sdVert, tilt: MECH.tilt,
  shiftAlong: MECH.shiftAlong, shiftAcross: MECH.shiftAcross, shiftVert: MECH.shiftVert, spread: 1, twoSides: false, sides: 0,
};
/** Pułapka 1: przed — zwarta chmura 0,25 m w poziomie, po — dwie strony konsoli, ten sam środek. */
export const COMPACT_WORLD: WorldSpec = { ...MECH_WORLD, sdAlong: 0.25, sdAcross: 0.25, tilt: 0, shiftAcross: 0, shiftVert: 0, twoSides: true, sides: 1 };

function cloud(n: number, s: WorldSpec, rng: Rng, shift: boolean, k: number, side: boolean): Pt[] {
  const t = (s.tilt * Math.PI) / 180;
  const u: [number, number] = [Math.cos(t), Math.sin(t)];
  const w: [number, number] = [Math.sin(t), -Math.cos(t)];
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = k * s.sdAlong * rng.normal() + (shift ? s.shiftAlong : 0) + (side ? (i % 2 === 0 ? s.sides : -s.sides) : 0);
    const c = k * s.sdAcross * rng.normal() + (shift ? s.shiftAcross : 0);
    const v = k * s.sdVert * rng.normal() + (shift ? s.shiftVert : 0);
    out.push([CENTER[0] + a * u[0] + c * w[0], CENTER[1] + v, CENTER[2] + a * u[1] + c * w[1]]);
  }
  return out;
}

export function drawWorld(s: WorldSpec, rng: Rng): Data {
  const before = cloud(s.nBefore, s, rng, false, 1, false);
  const after = cloud(s.nAfter, s, rng, true, s.spread, s.twoSides);
  return { before, after };
}

/** Granica F, powyżej której Hotelling alarmuje (poziom 5%). */
export const fCritical = (nA: number, nB: number): number => fQuantile(1 - ALPHA, 3, nA + nB - 4);

export interface AlarmCount {
  done: number;
  hot: number;
  energy: number;
  minT: number;
  bonferroni: number;
}
export const noAlarms = (): AlarmCount => ({ done: 0, hot: 0, energy: 0, minT: 0, bonferroni: 0 });

/** Jeden świat: które testy alarmują (energetyczny — tylko gdy `energyResamples` > 0). */
export function alarmsOf(w: Data, rng: Rng, energyResamples: number): Omit<AlarmCount, 'done'> {
  const h = hotelling(w.before, w.after);
  const ps = axisPValues(w.before, w.after);
  const minP = Math.min(...ps);
  const e = energyResamples > 0 ? energyDistanceTest(w.before, w.after, { rng, resamples: energyResamples }).pValue : 1;
  return {
    hot: h.F > fCritical(h.na, h.nb) ? 1 : 0,
    energy: energyResamples > 0 && e <= ALPHA + 1e-12 ? 1 : 0,
    minT: minP < ALPHA ? 1 : 0,
    bonferroni: minP * 3 < ALPHA ? 1 : 0,
  };
}

// ───────────────────────────── zadanie 3: złam równość kształtów ─────────────────────────────

export const T3_BEFORE = 30;
export const T3_AFTER = 10;
export const T3_SPREADS = [1, 1.5, 2, 3, 4];
export const T3_WORLDS = 4000;
export const T3_THRESHOLD = 0.2;
/** Odsetki fałszywych alarmów Hotellinga dla kolejnych stosunków rozrzutów, offline (40 000 światów na ustawienie). */
export const T3_REF = [0.048, 0.15, 0.251, 0.375, 0.45];

/** Odsetek fałszywych alarmów Hotellinga dla każdego stosunku rozrzutów, na wspólnych liczbach losowych. */
export function t3Rates(rng: Rng): number[] {
  const crit = fCritical(T3_BEFORE, T3_AFTER);
  const hits = T3_SPREADS.map(() => 0);
  const n = T3_BEFORE + T3_AFTER;
  for (let w = 0; w < T3_WORLDS; w++) {
    const z: Pt[] = Array.from({ length: n }, () => [rng.normal(), rng.normal(), rng.normal()] as Pt);
    const before = z.slice(0, T3_BEFORE);
    T3_SPREADS.forEach((k, i) => {
      const after: Pt[] = z.slice(T3_BEFORE).map((p) => [k * p[0], k * p[1], k * p[2]] as Pt);
      if (hotelling(before, after).F > crit) hits[i]++;
    });
  }
  return hits.map((h) => h / T3_WORLDS);
}
