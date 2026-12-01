/**
 * Lekcja 4.16 — czyste obliczenia, bez tekstów i bez sceny.
 *
 * Wszystko, co ma być losowe, bierze liczby jednostajne z env.rng (osobny strumień na każdą rzecz) i zamienia je
 * gotowymi funkcjami z src/stats/generators.ts: odwracanie dystrybuanty, odcinki osi, tabela aliasów,
 * odrzucanie pod krzywą, Box–Muller. Rachunki z kroków (20,79 s; 66,7%; 0,480 i 1,476; szansa Holu 0,30) od ziarna nie zależą.
 */
import type { Env } from '../../engine/types';
import { binCounts } from '../../engine/scales';
import { aliasPick, boxMuller, buildAliasTable, discreteInverseTransform, exponentialFromUniform, rejectionSampling, type AliasTable, type RejectionPoint } from '../../stats/generators';
import { normalPdf } from '../../stats/prob';
import { normalSf, paretoDist } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { HARDWARE, ZONES } from '../../world';

export const DEFAULT_SEED_X = 7;
export const S_U = 1, S_ZONE = 2, S_ALIAS = 3, S_REJECT = 4, S_CLOUD = 5, S_SAND = 6, S_TRAP1 = 7, S_TRAP2 = 8, S_TASK = 9;

// ───────────── przerwy między błędami (krok 1) ─────────────

export const MEAN_GAP = 30;
export const GAP_MAX = 150, GAP_BIN = 10, GAP_BINS = GAP_MAX / GAP_BIN;
export const N_GAPS = 2000;
/** Przykład kroku 1, zadanie liczbowe i próg z pułapki. */
export const U_GAP = 0.5, U_TASK = 0.8;
export const gapOf = (u: number, mean: number = MEAN_GAP): number => exponentialFromUniform(u, 1 / mean);
export const wrongGap = (u: number): number => MEAN_GAP * u;
export const expCdf = (t: number, mean: number = MEAN_GAP): number => 1 - Math.exp(-t / mean);
/** Przerwy z 2 000 liczb u: poprawnie albo błędnym przepisem z pytania. */
export function drawU(env: Env, stream: number, n: number): number[] {
  const rng = env.rng(stream);
  return Array.from({ length: n }, () => rng.float());
}
export const gapCounts = (gaps: readonly number[]): { counts: number[]; over: number } => {
  const counts = binCounts(gaps, { min: 0, max: GAP_MAX, bins: GAP_BINS });
  return { counts, over: gaps.length - counts.reduce((a, b) => a + b, 0) };
};

// ───────────── strefy: odcinki osi i aliasy (kroki 2–3) ─────────────

export const ZONE_NAMES: readonly string[] = ZONES.map((z) => z.name);
export const ZONE_SHARES: readonly number[] = [0.3, 0.2, 0.15, 0.1, 0.05, 0.2];
export const NZ = ZONE_SHARES.length;
export const N_ZONES = 2000, N_ALIAS = 2000;
export const U_ZONE = 0.72;
/** Przykład aliasów: pierwsza liczba 0,75 wybiera kolumnę 4 (Tunel), druga 0,45 leży ponad progiem. */
export const ALIAS_U1 = 0.75, ALIAS_U2 = 0.45;
export const zoneOf = (u: number, shares: readonly number[] = ZONE_SHARES): number => discreteInverseTransform(u, shares).index;
export const cumulativeShares = (shares: readonly number[] = ZONE_SHARES): number[] => discreteInverseTransform(0, shares).cumulative;
export const countsOf = (indices: readonly number[], n: number): number[] => {
  const c = new Array<number>(n).fill(0);
  for (const i of indices) c[i]++;
  return c;
};
export const aliasTable = (weights: readonly number[] = ZONE_SHARES): AliasTable => buildAliasTable(weights);
export const ALIAS: AliasTable = aliasTable();
/** Kolumna 0-1 → kolumna aliasów: (część własna, dopełnienie z aliasu). */
export interface AliasColumn { own: number; fill: number; from: number | null }
/** Stan kolumn po `done` pełnych krokach budowy i ułamku `part` kolejnego (animacja dopełniania). */
export function aliasColumns(table: AliasTable, weights: readonly number[], done: number, part = 0): AliasColumn[] {
  const n = weights.length, total = weights.reduce((a, b) => a + b, 0);
  const cols: AliasColumn[] = weights.map((w) => ({ own: (w * n) / total, fill: 0, from: null }));
  table.steps.forEach((st, i) => {
    const f = i < done ? 1 : i === done ? part : 0;
    if (f <= 0) return;
    const need = (1 - st.smallHeight) * f;
    cols[st.small] = { ...cols[st.small], fill: need, from: st.large };
    cols[st.large] = { ...cols[st.large], own: cols[st.large].own - need };
  });
  return cols;
}
/** Szansa strefy odczytana z tabeli: własna kolumna plus kawałki w kolumnach, które ją mają za alias — te kawałki podajemy osobno. */
export function aliasChanceParts(table: AliasTable, zone: number): { own: number; pieces: Array<{ column: number; amount: number }>; chance: number } {
  const own = table.threshold[zone], pieces: Array<{ column: number; amount: number }> = [];
  for (let j = 0; j < table.n; j++) if (table.threshold[j] < 1 && table.alias[j] === zone) pieces.push({ column: j, amount: 1 - table.threshold[j] });
  return { own, pieces, chance: (own + pieces.reduce((a, p) => a + p.amount, 0)) / table.n };
}
export function drawAlias(env: Env, table: AliasTable, n: number): number[] {
  const rng = env.rng(S_ALIAS);
  return Array.from({ length: n }, () => aliasPick(table, rng.float(), rng.float()));
}
export const drawZones = (env: Env, n: number, shares: readonly number[] = ZONE_SHARES): number[] => {
  const rng = env.rng(S_ZONE);
  return Array.from({ length: n }, () => zoneOf(rng.float(), shares));
};

// ───────────── odrzucanie pod krzywą (krok 4) ─────────────

export const REJ = { lo: 10, hi: 30 };
export const N_REJECT = 800, REJ_BIN = 1, REJ_BINS = (REJ.hi - REJ.lo) / REJ_BIN;
const hump = (t: number, a: number, b: number, area: number): number => (t <= a || t >= b ? 0 : (area * 6 * (t - a) * (b - t)) / (b - a) ** 3);
export interface Density { id: 'garb' | 'dwa'; f: (t: number) => number; peak: number }
export const HUMP: Density = { id: 'garb', f: (t) => hump(t, 10, 30, 1), peak: 0.075 };
export const TWO_HUMPS: Density = { id: 'dwa', f: (t) => hump(t, 10, 20, 0.7) + hump(t, 20, 30, 0.3), peak: 0.105 };
/** Współczynnik garbu: gęstość = współczynnik × s × (1 − s), gdzie s to miejsce w przedziale od 0 do 1 (0,3 na ms). */
export const HUMP_COEF = 6 / (REJ.hi - REJ.lo);
export const RECT_AREA = (REJ.hi - REJ.lo) * HUMP.peak;
export const ACCEPT_HUMP = 1 / RECT_AREA;
/** Czy sufit jest nie niżej niż najwyższy punkt krzywej (porównanie z zapasem na zaokrąglenie suwaka). */
export const ceilingOk = (c: number, d: Density): boolean => c >= d.peak - 1e-9;
/** Pole pod krzywą ścięte sufitem, podzielone przez pole prostokąta: odsetek przyjętych punktów (Simpson). */
export function acceptShare(d: Density, ceiling: number): number {
  if (ceilingOk(ceiling, d)) return 1 / ((REJ.hi - REJ.lo) * ceiling);
  const n = 2000, h = (REJ.hi - REJ.lo) / n;
  let s = 0;
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * Math.min(d.f(REJ.lo + i * h), ceiling);
  return (s * h) / 3 / ((REJ.hi - REJ.lo) * ceiling);
}
export interface RejectRun { samples: number[]; points: RejectionPoint[]; rate: number; tries: number }
export function runRejection(rng: Rng, d: Density, ceiling: number, count: number, keep: number): RejectRun {
  const r = rejectionSampling({ density: (x) => Math.min(d.f(x), ceiling), xMin: REJ.lo, xMax: REJ.hi, ceiling, count, src: rng });
  return { samples: r.samples, points: r.points.slice(0, keep), rate: r.acceptanceRate, tries: r.points.length };
}
export const rejectCounts = (xs: readonly number[]): number[] => binCounts(xs, { min: REJ.lo, max: REJ.hi, bins: REJ_BINS });

// ───────────── Box–Muller (krok 5) ─────────────

export const FRAME_MEAN = 12, FRAME_SD = 1.5;
export const BM_U1 = 0.3, BM_U2 = 0.2, TASK_BM_U1 = 0.9, TASK_BM_U2 = 0.25;
export const N_CLOUD = 500;
export interface BmPoint { radius: number; turn: number; angle: number; z1: number; z2: number; t1: number; t2: number }
export function bmPoint(u1: number, u2: number): BmPoint {
  const [z1, z2] = boxMuller(u1, u2), radius = Math.sqrt(-2 * Math.log(u1)), angle = 2 * Math.PI * u2;
  return { radius, turn: u2, angle, z1, z2, t1: FRAME_MEAN + FRAME_SD * z1, t2: FRAME_MEAN + FRAME_SD * z2 };
}
/** Pary liczb normalnych z par jednostajnych; u1 z (0, 1], jak robi to Rng.normal. */
export function drawCloud(env: Env, n: number): Array<[number, number]> {
  const rng = env.rng(S_CLOUD);
  return Array.from({ length: n }, () => boxMuller(1 - rng.float(), rng.float()));
}

// ───────────── suma 12 liczb jednostajnych (pułapka 2, piaskownica) ─────────────

export const SUM_N = 12, SUM_REACH = SUM_N / 2;
/** Próg „dalej niż tyle odchyleń” w pułapce 2 i piaskownicy. */
export const TAIL_K = 4;
/** Dystrybuanta sumy n liczb jednostajnych (rozkład Irwina–Halla): suma z (−1)^j × C(n, j) × (x − j)^n po j ≤ x, podzielona przez n!. */
export function sumCdf(x: number, n: number = SUM_N): number {
  if (x <= 0) return 0;
  if (x >= n) return 1;
  let fact = 1;
  for (let i = 2; i <= n; i++) fact *= i;
  let total = 0, binom = 1;
  for (let j = 0; j <= Math.floor(x); j++) {
    total += (j % 2 ? -1 : 1) * binom * (x - j) ** n;
    binom = (binom * (n - j)) / (j + 1);
  }
  return total / fact;
}
export function sumPdf(x: number, n: number = SUM_N): number {
  if (x <= 0 || x >= n) return 0;
  let fact = 1;
  for (let i = 2; i < n; i++) fact *= i;
  let total = 0, binom = 1;
  for (let j = 0; j <= Math.floor(x); j++) {
    total += (j % 2 ? -1 : 1) * binom * (x - j) ** (n - 1);
    binom = (binom * (n - j)) / (j + 1);
  }
  return Math.max(0, total / fact);
}
/** Szansa wyniku dalej niż k odchyleń od średniej: suma 12 (rachunek) i dzwon (rachunek). Odchylenie sumy 12 to dokładnie 1. */
export const sumTail = (k: number): number => (k >= SUM_REACH ? 0 : 2 * sumCdf(SUM_REACH - k));
export const bellTail = (k: number): number => 2 * normalSf(k);
export const bellPdf = (z: number): number => normalPdf(z, 0, 1);
export function drawSum12(rng: Rng): number {
  let s = 0;
  for (let i = 0; i < SUM_N; i++) s += rng.float();
  return s - SUM_REACH;
}
export function drawBell(rng: Rng): number {
  return boxMuller(1 - rng.float(), rng.float())[0];
}
/** Ile z liczb leży dalej niż k odchyleń od średniej (średnia 0, odchylenie 1). */
export const beyond = (zs: readonly number[], k: number): number => zs.reduce((a, z) => a + (Math.abs(z) > k ? 1 : 0), 0);

// ───────────── pułapka 1: ln(0) ─────────────

export const LAMPS = [4, 8, 12, 32] as const;
export const DRAWS_PER_SECOND = 1e9;
export const SIM_MAX_LAMPS = 12, SIM_CAP = 200_000;
export const sourceSize = (lamps: number): number => 2 ** lamps;
export const secondsToZero = (lamps: number): number => sourceSize(lamps) / DRAWS_PER_SECOND;
/** Losowania do pierwszego u = 0 przy źródle z `lamps` lampek (null: nie doszło w limicie). */
export function drawsToFirstZero(rng: Rng, lamps: number): number | null {
  const top = sourceSize(lamps) - 1;
  for (let i = 1; i <= SIM_CAP; i++) if (rng.int(0, top) === 0) return i;
  return null;
}

// ───────────── piaskownica: rozkłady do odwracania ─────────────

export const PARETO_SCALE = 10;
export const paretoOf = (shape: number): ReturnType<typeof paretoDist> => paretoDist(shape, PARETO_SCALE);
/** Średnia i odchylenie z próby (opis zebranych liczb, więc przez liczbę wartości). */
export function moments(xs: readonly number[]): { mean: number; sd: number } {
  const n = xs.length;
  if (n === 0) return { mean: 0, sd: 0 };
  let s = 0;
  for (const x of xs) s += x;
  const mean = s / n;
  let q = 0;
  for (const x of xs) q += (x - mean) ** 2;
  return { mean, sd: Math.sqrt(q / n) };
}
/** Średnia i odchylenie krzywej gęstości (Simpson). */
export function densityMoments(d: Density): { mean: number; sd: number } {
  const n = 2000, h = (REJ.hi - REJ.lo) / n;
  let m = 0, q = 0;
  for (let i = 0; i <= n; i++) {
    const w = (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * d.f(REJ.lo + i * h), x = REJ.lo + i * h;
    m += w * x;
    q += w * x * x;
  }
  const mean = (m * h) / 3, second = (q * h) / 3;
  return { mean, sd: Math.sqrt(second - mean * mean) };
}

// ───────────── zadania ─────────────

export const HW_SHARES: readonly number[] = HARDWARE.map((h) => h.share);
export const SPAWN_POINTS = 12_000, NIGHT_DRAWS = 10_000_000, TASK_BELL_MEAN = 16.7;
export const binarySearchSteps = (n: number): number => Math.ceil(Math.log2(n));
