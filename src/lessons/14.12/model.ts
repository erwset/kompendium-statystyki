/**
 * 14.12 — krzywa ROC i AUC: stałe i czyste obliczenia (bez tekstów).
 * Liczby przeliczone w Pythonie (numpy/scipy): AUC dwudziestki 73 / 84 = 0,869 (trapezy = Mann–Whitney),
 * populacja AUC 0,9 → przesunięcie 1,812, odsetek fałszywych alarmów przy czułości 0,5 = 0,0350,
 * średnia precyzja 0,812 (30%) i 0,202 (1%); zadanie 3: AUC ≥ 0,966; pułapka 2: A (AUC 0,86, równe rozrzuty),
 * B (AUC 0,84, rozrzut odchodzących 1,5) — krzywe przecinają się przy odsetku fałszywych alarmów ok. 0,16.
 */
import type { Env } from '../../engine/types';
import { normalQuantile, normalQuantileUpper, normalSf } from '../../stats/dist';
import { rocAuc, rocCurve } from '../../stats/predict';
import { normalCdf } from '../../stats/prob';
import { drawPlayerPopulation } from '../../world/players';

export const DEFAULT_SEED_X = 7;
export const STREAM_RANDOM = 1, STREAM_WORLD = 2;

// ── dwudziestu graczy z 14.11 (stali) ──
export const SCORES: readonly number[] = [0.92, 0.85, 0.78, 0.71, 0.64, 0.58, 0.52, 0.47, 0.41, 0.36, 0.33, 0.28, 0.24, 0.21, 0.17, 0.14, 0.11, 0.08, 0.06, 0.03];
const LEFT = [0.92, 0.85, 0.71, 0.64, 0.47, 0.28];
export const CHURNED: readonly number[] = SCORES.map((s) => (LEFT.includes(s) ? 1 : 0));
export const LEAVERS: readonly number[] = SCORES.filter((_, i) => CHURNED[i] === 1);
export const STAYERS: readonly number[] = SCORES.filter((_, i) => CHURNED[i] === 0);
export const N1 = LEAVERS.length, N0 = STAYERS.length, PAIRS = N1 * N0;
export const T_STEP1 = 0.5;
/** Liczba miejsc: szanse, czułość/odsetek/precyzja/AUC, próg. */
export const D_RATE = 3, D_THR = 2;

const roc20 = rocCurve(CHURNED, SCORES);
export const ROC20 = { fpr: Array.from(roc20.fpr), tpr: Array.from(roc20.tpr) };
export const AUC20 = rocAuc(CHURNED, SCORES);
/** Dla każdego odchodzącego: ilu zostających ma niższy wynik (wygrane pary). */
export const WINS: readonly number[] = LEAVERS.map((v) => STAYERS.filter((s) => s < v).length);
export const WINS_TOTAL = WINS.reduce((a, b) => a + b, 0);
/** Wysokość kolumny pod schodkami (w szóstych): ilu odchodzących ma wynik wyższy niż k-ty najwyższy zostający. */
export const COLUMNS: readonly number[] = [...STAYERS].sort((a, b) => b - a).map((s) => LEAVERS.filter((v) => v > s).length);

export interface Counts { tp: number; fp: number; fn: number; tn: number }
export function countsAt(t: number, scores: readonly number[] = SCORES, y: readonly number[] = CHURNED): Counts {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  scores.forEach((s, i) => {
    if (s >= t) { if (y[i] === 1) tp++; else fp++; } else if (y[i] === 1) fn++; else tn++;
  });
  return { tp, fp, fn, tn };
}

/** Zmiana zadania 4: gracz z wynikiem 0,28 dostaje 0,45. */
export const T4_FROM = 0.28, T4_TO = 0.45;
export const T4_SCORES: readonly number[] = SCORES.map((s) => (s === T4_FROM ? T4_TO : s));
export const T4_AUC = rocAuc(CHURNED, T4_SCORES);
export const T4_GAINED: readonly number[] = STAYERS.filter((s) => s > T4_FROM && s < T4_TO);

// ── populacja: dwa dzwony, odchodzący przesunięci o „przesunięcie” odchyleń ──
export const AUC_POP = 0.9, RECALL_POP = 0.5, PREV_HIGH = 0.3, PREV_LOW = 0.01, PLAYERS = 100_000;
/** AUC = szansa, że losowy odchodzący ma wyższy wynik = dystrybuanta(przesunięcie / pierwiastek z 2). */
export const shiftOf = (auc: number): number => Math.SQRT2 * normalQuantile(auc);
export const aucOfShift = (d: number): number => normalCdf(d / Math.SQRT2);
export const D_POP = shiftOf(AUC_POP);
/** Model dwóch dzwonów: zostający średnia 0, odchylenie 1; odchodzący średnia mu, odchylenie sd. */
export interface Bells { mu: number; sd: number }
export const bellsAuc = (b: Bells): number => normalCdf(b.mu / Math.sqrt(1 + b.sd * b.sd));
/** Próg (na skali wyniku), przy którym czułość = r. */
export const thresholdForRecall = (b: Bells, r: number): number => b.mu + b.sd * normalQuantileUpper(r);
export const fprAtRecall = (b: Bells, r: number): number => normalSf(thresholdForRecall(b, r));
export const tprAt = (b: Bells, z: number): number => normalSf(z, b.mu, b.sd);
export const fprAt = (z: number): number => normalSf(z);
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
/** Odsetek fałszywych alarmów przy czułości 0,5 i AUC 0,9 — zaokrąglony tak, jak go pokazujemy (rachunki z pokazanej liczby). */
export const FPR_POP = round(fprAtRecall({ mu: D_POP, sd: 1 }, RECALL_POP), D_RATE);

/** precyzja = częstość × czułość / (częstość × czułość + (1 − częstość) × odsetek fałszywych alarmów). */
export function precisionAt(prev: number, tpr: number, fpr: number): number {
  const a = prev * tpr, b = (1 - prev) * fpr;
  return a + b > 0 ? a / (a + b) : NaN;
}

/** Telefony na 100 000 graczy: odchodzący, zostający, trafione, fałszywe alarmy, precyzja. */
export interface Calls { leavers: number; stayers: number; tp: number; fp: number; precision: number }
export function callsAt(prev: number, recall: number = RECALL_POP, fpr: number = FPR_POP, players: number = PLAYERS): Calls {
  const leavers = Math.round(players * prev), stayers = players - leavers;
  const tp = Math.round(leavers * recall), fp = Math.round(stayers * fpr);
  return { leavers, stayers, tp, fp, precision: tp / (tp + fp) };
}

const GRID_N = 400;
/** Punkty krzywych modelu dzwonów (próg od góry do dołu): ROC (fpr, tpr) i PR (tpr, precyzja). */
export interface Curve { fpr: number[]; tpr: number[] }
const curveCache = new Map<string, Curve>();
export function bellsCurve(b: Bells, n = 60): Curve {
  const key = `${b.mu}|${b.sd}|${n}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const fpr = [0], tpr = [0];
  for (let k = 1; k < n; k++) {
    // siatka po czułości z zagęszczeniem przy końcach
    const r = 0.5 - 0.5 * Math.cos((Math.PI * k) / n);
    tpr.push(r);
    fpr.push(fprAtRecall(b, r));
  }
  fpr.push(1); tpr.push(1);
  const c = { fpr, tpr };
  curveCache.set(key, c);
  return c;
}
/** Średnia precyzja modelu dzwonów = pole pod krzywą precyzja–czułość (punkt środkowy na siatce czułości). */
export function bellsAveragePrecision(b: Bells, prev: number): number {
  let total = 0;
  for (let k = 0; k < GRID_N; k++) {
    const r = (k + 0.5) / GRID_N;
    total += precisionAt(prev, r, fprAtRecall(b, r)) / GRID_N;
  }
  return total;
}
/** Średnia precyzja danych przy zadanej częstości: suma (przyrost czułości × precyzja przeliczona na tę częstość). */
export function dataAveragePrecision(c: Curve, prev: number): number {
  let total = 0;
  for (let k = 1; k < c.tpr.length; k++) {
    const dt = c.tpr[k] - c.tpr[k - 1];
    if (dt > 0) total += dt * precisionAt(prev, c.tpr[k], c.fpr[k]);
  }
  return total;
}
export const AP_HIGH = bellsAveragePrecision({ mu: D_POP, sd: 1 }, PREV_HIGH);
export const AP_LOW = bellsAveragePrecision({ mu: D_POP, sd: 1 }, PREV_LOW);

// ── zadanie 3: jakie AUC daje precyzję ≥ 0,5 przy 1% i czułości 0,5 ──
export const T3_TARGET = 0.5;
/** Najwyższy odsetek fałszywych alarmów, przy którym precyzja dochodzi do celu, i potrzebne AUC. */
export const T3_FPR_MAX = (PREV_LOW * RECALL_POP * (1 - T3_TARGET)) / (T3_TARGET * (1 - PREV_LOW));
export const T3_AUC_MIN = aucOfShift(normalQuantileUpper(T3_FPR_MAX) - normalQuantileUpper(RECALL_POP));

// ── pułapka 2: dwa modele o przecinających się krzywych ──
export const MODEL_A: Bells = { mu: shiftOf(0.86), sd: 1 };
export const SD_B = 1.5;
export const MODEL_B: Bells = { mu: normalQuantile(0.84) * Math.sqrt(1 + SD_B * SD_B), sd: SD_B };
export const tprAtFpr = (b: Bells, f: number): number => normalSf((normalQuantileUpper(f) - b.mu) / b.sd);
/** Odsetek fałszywych alarmów, przy którym krzywe A i B się przecinają (bisekcja na (0,001; 0,9)). */
export const CROSS_FPR = ((): number => {
  let lo = 0.001, hi = 0.9;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (tprAtFpr(MODEL_B, mid) > tprAtFpr(MODEL_A, mid)) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
})();
export const TRAP_RECALL = 0.3;

// ── świat: 2 000 graczy, wynik = prawdziwa szansa odejścia ──
export const WORLD_N = 2000;
export interface WorldData { scores: number[]; y: number[] }
const worldCache = new Map<number, WorldData>();
export function drawWorld(env: Env): WorldData {
  const hit = worldCache.get(env.seed);
  if (hit) return hit;
  const pop = drawPlayerPopulation({ players: WORLD_N }, env.rng(STREAM_WORLD));
  const d = { scores: Array.from(pop.churnProbability), y: Array.from(pop.churned) };
  worldCache.set(env.seed, d);
  return d;
}

/** Losowy model dla 20 graczy (krok 3): wyniki niezależne od odejścia. */
export function randomScores(env: Env): number[] {
  const r = env.rng(STREAM_RANDOM);
  return SCORES.map(() => Math.round(r.float() * 100) / 100);
}

export const STEP_ORDER = ['punkt', 'schodki', 'przekatna', 'pole', 'pary', 'rzadkie', 'pr', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
