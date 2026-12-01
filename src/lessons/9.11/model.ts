/**
 * Lekcja 9.11 — czyste obliczenia, bez tekstów.
 * Dane główne: 20 graczy × 30 sesji zbudowane z kwantyli rozkładu normalnego (bez losowania wartości):
 *   czas klatki sesji = średnia ogólna + poziom gracza + szum sesji.
 * Ziarno tasuje tylko ułożenie szumu u graczy i rozrzut kulek na scenie, więc liczby kroków 1–4 są stałe.
 * Losowe są: symulacja powtórzeń (krok 5), regresja ze sprzętem (krok 6) i nierówne liczby sesji w piaskownicy.
 */
import { makeEnv } from '../../engine/env';
import type { Env } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { normalQuantile, tQuantile } from '../../stats/dist';
import { clusterCovariance, linearRegression, randomInterceptModel } from '../../stats/models';
import { Rng, streamSeed } from '../../stats/rng';

export const STEP_ORDER = ['sesje', 'gracze', 'rozrzut', 'przedzial', 'sprawdzian', 'regresja', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const DEFAULT_SEED_911 = 10;
export const G0 = 20, M0 = 30, MU0 = 17.7, TAU0 = 1, SIGMA0 = 2, BUDGET = 18, LEVEL = 0.95;
export const TAU2_0 = TAU0 * TAU0, SIGMA2_0 = SIGMA0 * SIGMA0;
/** Prawdziwa średnia świata z symulacji (krok 5) i efekt mocnego sprzętu w regresji (krok 6). */
export const WORLD_MEAN = 18, HW_EFFECT = -1.5, HW_BASE = 18.5;
export const SIM_REPS = 4000, SIM_CHUNK = 500, SIM_SHOW = 100;
export const MAX_DOTS = 1500, MAX_PER_PLAYER_UNEQUAL = 100;
export const STREAM_SHUFFLE = 1, STREAM_JITTER = 2, STREAM_SIM = 3, STREAM_REG = 4, STREAM_UNEQUAL = 5;
/** Cyfry po przecinku: średnie, błędy standardowe, połówki przedziałów, rozrzuty, korelacja, efekt schematu. */
export const D_MS = 2, D_SE = 4, D_HALF = 3, D_VAR = 2, D_ICC = 2, D_DEFF = 1, D_T = 3;

// ───────────────────────────── dane ─────────────────────────────

export interface Dataset {
  G: number;
  sizes: number[];
  n: number;
  /** Czasy klatki wszystkich sesji, gracz po graczu. */
  values: Float64Array;
  /** Numer gracza (kolumny: 0 = najniższa średnia) dla każdej sesji. */
  players: Int32Array;
  /** Rozrzut poziomy kulki −1…1 (puste, gdy sesji jest za dużo, by je rysować). */
  jx: Float64Array;
  mu: number;
}

const quantileCache = new Map<number, number[]>();
/** k kwantyli rozkładu normalnego (i + 0,5) / k, rosnąco. */
export function quantileSet(k: number): number[] {
  let q = quantileCache.get(k);
  if (!q) {
    q = Array.from({ length: k }, (_, i) => normalQuantile((i + 0.5) / k));
    quantileCache.set(k, q);
  }
  return q;
}
/** Kwantyle przeskalowane tak, by odchylenie (przez liczbę − 1) wynosiło dokładnie `target`; jedna wartość → zero. */
export function scaledQuantiles(k: number, target: number): number[] {
  const q = quantileSet(k);
  if (k < 2) return q.map(() => 0);
  const s = sd(q, 1);
  return q.map((v) => (v / s) * target);
}

const jitterOf = (env: Env, n: number): Float64Array => {
  if (n > MAX_DOTS) return new Float64Array(0);
  const rng = env.rng(STREAM_JITTER);
  return Float64Array.from({ length: n }, () => rng.float() * 2 - 1);
};

/** Równe grupy: poziomy graczy i szum z kwantyli — oszacowania wychodzą dokładnie, jak w konstrukcji. */
export function buildEqual(env: Env, G: number, m: number, mu: number, tau: number, sigma: number): Dataset {
  const levels = scaledQuantiles(G, Math.sqrt(tau * tau + (sigma * sigma) / m));
  const noise = scaledQuantiles(m, sigma);
  const rng = env.rng(STREAM_SHUFFLE);
  const values = new Float64Array(G * m);
  const players = new Int32Array(G * m);
  const row = new Float64Array(m);
  for (let j = 0; j < G; j++) {
    row.set(noise);
    rng.shuffle(row);
    for (let k = 0; k < m; k++) {
      values[j * m + k] = mu + levels[j] + row[k];
      players[j * m + k] = j;
    }
  }
  return { G, sizes: new Array<number>(G).fill(m), n: G * m, values, players, jx: jitterOf(env, G * m), mu };
}

/** Nierówne liczby sesji (1–100 na gracza, długi ogon): wszystko losowane normalnie, gracze ułożeni według średniej. */
export function buildUnequal(env: Env, G: number, medianM: number, mu: number, tau: number, sigma: number): Dataset {
  const rng = env.rng(STREAM_UNEQUAL);
  const raw = Array.from({ length: G }, () => {
    const m = Math.min(MAX_PER_PLAYER_UNEQUAL, Math.max(1, Math.round(medianM * Math.exp(rng.normal(0, 1)))));
    const level = rng.normal(0, tau);
    const vals = Array.from({ length: m }, () => mu + level + rng.normal(0, sigma));
    return { vals, level, mean: mean(vals) };
  });
  // model potrzebuje co najmniej jednej grupy z dwiema sesjami
  if (raw.every((p) => p.vals.length < 2)) { raw[0].vals.push(mu + raw[0].level + rng.normal(0, sigma)); raw[0].mean = mean(raw[0].vals); }
  raw.sort((a, b) => a.mean - b.mean);
  const n = raw.reduce((s, p) => s + p.vals.length, 0);
  const values = new Float64Array(n), players = new Int32Array(n);
  let i = 0;
  raw.forEach((p, j) => p.vals.forEach((v) => { values[i] = v; players[i++] = j; }));
  return { G, sizes: raw.map((p) => p.vals.length), n, values, players, jx: jitterOf(env, n), mu };
}

// ───────────────────────────── dopasowanie ─────────────────────────────

export interface Fit {
  G: number;
  n: number;
  sizes: number[];
  /** Średnia wszystkich sesji (wiersze traktowane jak niezależne). */
  mean: number;
  groupMeans: number[];
  /** Poziomy graczy z modelu: średnie ściągnięte w stronę średniej ogólnej. */
  shrunken: number[];
  /** Ufność w średnią gracza, 0…1. */
  shrinkage: number[];
  /** Średnia ogólna z modelu (ważona ufnością). */
  grand: number;
  within: number;
  between: number;
  /** Średni kwadrat między graczami. */
  msb: number;
  icc: number;
  deff: number;
  effN: number;
  naiveSd: number;
  naiveSe: number;
  naiveMult: number;
  naiveHalf: number;
  naiveLo: number;
  naiveHi: number;
  groupedSe: number;
  groupedMult: number;
  groupedHalf: number;
  groupedLo: number;
  groupedHi: number;
  /** Ile razy błąd grupowy jest większy od naiwnego. */
  seRatio: number;
  /** Ile razy przedział grupowy jest szerszy od naiwnego (z mnożnikami t). */
  widthRatio: number;
}

export function fitOf(d: Dataset): Fit {
  const m = randomInterceptModel(d.values, d.players, LEVEL);
  const ybar = mean(d.values);
  const naiveSd = sd(d.values, 1), naiveSe = naiveSd / Math.sqrt(d.n);
  const naiveHalf = (m.naiveCI[1] - m.naiveCI[0]) / 2, groupedHalf = (m.groupedCI[1] - m.groupedCI[0]) / 2;
  const groupedMult = tQuantile(0.5 + LEVEL / 2, d.G - 1);
  let ss = 0;
  m.groupMeans.forEach((gm, j) => { ss += m.groupSizes[j] * (gm - ybar) ** 2; });
  const groupedSe = groupedHalf / groupedMult;
  return {
    G: d.G, n: d.n, sizes: m.groupSizes, mean: ybar, groupMeans: m.groupMeans, shrunken: m.shrunkenMeans, shrinkage: m.shrinkage,
    grand: m.grandMean, within: m.withinVariance, between: m.betweenVariance, msb: ss / (d.G - 1), icc: m.icc, deff: m.designEffect, effN: m.effectiveN,
    naiveSd, naiveSe, naiveMult: naiveHalf / naiveSe, naiveHalf, naiveLo: m.naiveCI[0], naiveHi: m.naiveCI[1],
    groupedSe, groupedMult, groupedHalf, groupedLo: m.groupedCI[0], groupedHi: m.groupedCI[1],
    seRatio: groupedSe / naiveSe, widthRatio: groupedHalf / naiveHalf,
  };
}

// ───────────────────────────── wzory zamknięte (zadania, pułapki) ─────────────────────────────

/** Efekt schematu = 1 + (sesji na gracza − 1) × korelacja wewnątrzgrupowa. */
export const designEffect = (m: number, icc: number): number => 1 + (m - 1) * icc;
export const iccOf = (tau2: number, sigma2: number): number => tau2 / (tau2 + sigma2);
/** Błąd grupowy średniej = pierwiastek z ((między + wewnątrz / sesji na gracza) / liczba graczy). */
export const groupedSeOf = (G: number, m: number, tau2: number, sigma2: number): number => Math.sqrt((tau2 + sigma2 / m) / G);
export const groupedHalfOf = (G: number, m: number, tau2: number, sigma2: number): number => tQuantile(0.5 + LEVEL / 2, G - 1) * groupedSeOf(G, m, tau2, sigma2);
/** Ufność w średnią gracza = między / (między + wewnątrz / liczba jego sesji). */
export const confidenceOf = (tau2: number, sigma2: number, m: number): number => tau2 / (tau2 + sigma2 / m);
/** Poziom gracza z modelu = średnia ogólna + ufność × (średnia gracza − średnia ogólna). */
export const levelOf = (grand: number, conf: number, playerMean: number): number => grand + conf * (playerMean - grand);

// ───────────────────────────── symulacja powtórzeń ─────────────────────────────

export interface Rep { cn: number; hn: number; cg: number; hg: number; okN: boolean; okG: boolean }
/** naive, grouped — ile przedziałów objęło prawdę; belowNaive, belowGrouped — ile leżało w całości poniżej prawdziwej średniej. */
export interface Sim { done: number; naive: number; grouped: number; belowNaive: number; belowGrouped: number; shown: Rep[] }

/** Kwadrat odchylenia chi-kwadrat: dla małych liczb suma kwadratów normalnych, dla dużych przybliżenie Wilsona–Hilferty. */
function chiSquare(rng: Rng, df: number): number {
  if (df <= 0) return 0;
  if (df <= 40) {
    let s = 0;
    for (let i = 0; i < df; i++) { const z = rng.normal(); s += z * z; }
    return s;
  }
  const k = 2 / (9 * df), c = 1 - k + rng.normal() * Math.sqrt(k);
  return df * c * c * c;
}

/**
 * Powtórzenia testu (powtórzenia od `from` do `to`): w każdym losujemy nowych graczy i ich sesje, liczymy oba przedziały
 * i sprawdzamy, czy objęły prawdziwą średnię `mu`. Liczymy z wielkości wystarczających (średnie graczy i suma kwadratów
 * wewnątrz graczy), a nie ze wszystkich sesji — wynik ma ten sam rozkład, a 4 000 powtórzeń liczy się w ułamku sekundy.
 * Estymator jak w randomInterceptModel: rozrzuty z analizy wariancji, wagi 1 / (między + wewnątrz / sesji gracza).
 */
export function simulateReps(seed: number, sizes: readonly number[], mu: number, tau: number, sigma: number, from: number, to: number): { naive: number; grouped: number; belowNaive: number; belowGrouped: number; shown: Rep[] } {
  const G = sizes.length;
  const n = sizes.reduce((s, m) => s + m, 0);
  const sumSq = sizes.reduce((s, m) => s + m * m, 0);
  const n0 = (n - sumSq / n) / (G - 1);
  const tG = tQuantile(0.5 + LEVEL / 2, G - 1), tN = tQuantile(0.5 + LEVEL / 2, n - 1);
  let naive = 0, grouped = 0, belowNaive = 0, belowGrouped = 0;
  const shown: Rep[] = [];
  const ybar = new Float64Array(G);
  for (let k = from; k < to; k++) {
    const rng = new Rng(streamSeed(seed, 1000 + k), STREAM_SIM);
    let total = 0;
    for (let j = 0; j < G; j++) { ybar[j] = mu + rng.normal(0, tau) + rng.normal(0, sigma / Math.sqrt(sizes[j])); total += sizes[j] * ybar[j]; }
    const ssw = sigma * sigma * chiSquare(rng, n - G);
    const all = total / n;
    let ssb = 0;
    for (let j = 0; j < G; j++) ssb += sizes[j] * (ybar[j] - all) ** 2;
    const within = n > G ? ssw / (n - G) : 0;
    const between = Math.max(0, (ssb / (G - 1) - within) / n0);
    let sw = 0, swy = 0;
    for (let j = 0; j < G; j++) { const w = 1 / Math.max(1e-12, between + within / sizes[j]); sw += w; swy += w * ybar[j]; }
    const cg = swy / sw, hg = tG / Math.sqrt(sw);
    const hn = tN * Math.sqrt((ssw + ssb) / (n - 1) / n);
    const okN = Math.abs(all - mu) <= hn, okG = Math.abs(cg - mu) <= hg;
    if (okN) naive++;
    if (okG) grouped++;
    if (all + hn < mu) belowNaive++;
    if (cg + hg < mu) belowGrouped++;
    if (k < SIM_SHOW) shown.push({ cn: all, hn, cg, hg, okN, okG });
  }
  return { naive, grouped, belowNaive, belowGrouped, shown };
}

/** Wszystkie powtórzenia naraz (kroki lekcji). */
export function simulateAll(seed: number, sizes: readonly number[], mu: number, tau: number, sigma: number, reps: number = SIM_REPS): Sim {
  const r = simulateReps(seed, sizes, mu, tau, sigma, 0, reps);
  return { done: reps, ...r };
}

// ───────────────────────────── regresja: sprzęt zmienia się tylko między graczami ─────────────────────────────

export interface Reg {
  x: Float64Array;
  y: Float64Array;
  players: Int32Array;
  jx: Float64Array;
  slope: number;
  intercept: number;
  seOrdinary: number;
  seCluster: number;
  df: number;
  mult: number;
  ordLo: number;
  ordHi: number;
  cluLo: number;
  cluHi: number;
  ratio: number;
  /** Średnie graczy (10 ze słabym sprzętem, potem 10 z mocnym). */
  playerMeans: number[];
}

/** 10 graczy ze słabym i 10 z mocnym sprzętem po 30 sesji; te same τ i σ co w głównym przykładzie. */
export function buildRegression(env: Env): Reg {
  const rng = env.rng(STREAM_REG);
  const n = G0 * M0;
  const x = new Float64Array(n), y = new Float64Array(n), players = new Int32Array(n);
  const playerMeans: number[] = [];
  for (let j = 0; j < G0; j++) {
    const strong = j >= G0 / 2 ? 1 : 0, level = rng.normal(0, TAU0);
    let s = 0;
    for (let k = 0; k < M0; k++) {
      const i = j * M0 + k;
      x[i] = strong; players[i] = j;
      y[i] = HW_BASE + HW_EFFECT * strong + level + rng.normal(0, SIGMA0);
      s += y[i];
    }
    playerMeans.push(s / M0);
  }
  const fit = linearRegression([x], y, { names: ['sprzęt'] });
  const cl = clusterCovariance(fit, players);
  const slope = fit.coefficients[1], seOrdinary = fit.table[1].standardError, seCluster = Math.sqrt(cl.covariance[1][1]);
  const mult = tQuantile(0.5 + LEVEL / 2, cl.df);
  return {
    x, y, players, jx: jitterOf(env, n), slope, intercept: fit.coefficients[0], seOrdinary, seCluster, df: cl.df, mult,
    ordLo: fit.table[1].lower, ordHi: fit.table[1].upper, cluLo: slope - mult * seCluster, cluHi: slope + mult * seCluster,
    ratio: seCluster / seOrdinary, playerMeans,
  };
}

// ───────────────────────────── pułapka 2: gracz z dwiema sesjami ─────────────────────────────

/** Liczby sesji graczy w świecie z nierównymi grupami (gracz 17 ma dwie), przypisanie poziomów i szumu — stałe. */
export const UNEQUAL_SIZES = [30, 45, 8, 100, 12, 3, 60, 20, 5, 35, 25, 70, 15, 4, 40, 10, 2, 50, 6, 80] as const;
const PERM_LEVEL = [13, 0, 18, 19, 1, 7, 16, 8, 17, 3, 11, 12, 14, 5, 4, 15, 6, 10, 9, 2] as const;
const PERM_NOISE = [14, 6, 18, 10, 3, 7, 5, 1, 17, 11, 4, 16, 19, 12, 13, 2, 0, 8, 9, 15] as const;
export const PLAYER_17 = { id: 17, sessions: 2, mean: 21.1 } as const;
/** Mianownik ufności gracza 17: ufność = 1 / (1 + szum sesji / (sesji × rozrzut poziomów)) = 1 / 3. */
export const P17_DENOM = 1 + SIGMA2_0 / (TAU2_0 * PLAYER_17.sessions);

export interface ShrinkPlayer {
  id: number;
  sessions: number;
  mean: number;
  conf: number;
  level: number;
  values: number[];
}
export interface ShrinkDemo {
  unequal: boolean;
  /** Gracze od najniższej do najwyższej średniej; id to numer gracza 1–20. */
  players: ShrinkPlayer[];
  jx: Float64Array;
}

/** Znane parametry (średnia ogólna, τ² = 1, σ² = 4): ufność i poziom z modelu liczone wzorem, bez estymacji. */
export function buildShrink(env: Env, unequal: boolean): ShrinkDemo {
  const lv = scaledQuantiles(G0, TAU0), zq = quantileSet(G0);
  const players: ShrinkPlayer[] = Array.from({ length: G0 }, (_, j) => {
    const m = unequal ? UNEQUAL_SIZES[j] : M0;
    const special = unequal && j === PLAYER_17.id - 1;
    const ybar = special ? PLAYER_17.mean : MU0 + lv[PERM_LEVEL[j]] + (SIGMA0 / Math.sqrt(m)) * zq[PERM_NOISE[j]];
    const conf = confidenceOf(TAU2_0, SIGMA2_0, m);
    return { id: j + 1, sessions: m, mean: ybar, conf, level: levelOf(MU0, conf, ybar), values: scaledQuantiles(m, SIGMA0).map((e) => ybar + e) };
  });
  players.sort((a, b) => a.mean - b.mean);
  return { unequal, players, jx: jitterOf(env, players.reduce((s, p) => s + p.sessions, 0)) };
}

/** Numery graczy od najwyższej wartości (remisy: wszyscy najlepsi, kolejność po numerze). */
export const rankBy = (players: readonly ShrinkPlayer[], key: 'mean' | 'level'): ShrinkPlayer[] =>
  [...players].sort((a, b) => b[key] - a[key] || a.id - b.id);

/** Dopasowanie dla danych głównych o innej liczbie graczy i sesji (zadania i pułapki liczą z niego, nie z liter). */
export const refFit = (G: number, m: number): Fit => fitOf(buildEqual(makeEnv(DEFAULT_SEED_911, {}), G, m, MU0, TAU0, SIGMA0));

/** Zaokrąglenie do d miejsc (do liczenia wyniku z pokazanych liczb). */
export const rd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;
