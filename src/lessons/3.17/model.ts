/**
 * Lekcja 3.17 — model: stałe świata, rachunki mieszanki (bez tekstów).
 *
 * Mieszanka = kilka grup (składników), każda z własnym dzwonem o wspólnym odchyleniu `sd` i z wagą (udziałem).
 * Wszystkie liczby kroków idą ze wzorów (tryb 'exact' generatora daje dokładnie 400 / 600 sesji);
 * dane z generatora służą do histogramu i do zdań „w tej próbie”.
 */
import type { Env } from '../../engine/types';
import { mixtureDist, normalDist, normalSf } from '../../stats/dist';
import { normalCdf, normalPdf } from '../../stats/prob';
import { DEFAULT_MIXTURE, HARDWARE_SHARES, drawCategories, generateMixture, mixtureTruth, zoneFrameMs } from '../../world';

export const STREAM_DATA = 1;
export const DEFAULT_SEED_M = 7;
export const N = DEFAULT_MIXTURE.n;
export const SD = DEFAULT_MIXTURE.sdMs;
export const BUDGET = 22;
export const BIN = 0.5;
export const DOMAIN: [number, number] = [8, 34];
export const TAIL = 30;
export const P95 = 0.95;
export const SESSION_X = 21; // jedna sesja w kroku 6
export const HEIGHT_X = 20; // punkt, w którym krok 2 dodaje wysokości
export const SLOW = 20; // sesje pokazywane powoli w kroku 1

export const TRUTH = mixtureTruth();
export const W_WEAK = TRUTH.shares[0];
export const M_WEAK = TRUTH.means[0];
export const M_STRONG = TRUTH.means[1];
export const M_MEDIUM = zoneFrameMs('arena', 1);

export interface Comp {
  w: number;
  m: number;
}
export interface Mix {
  comps: Comp[];
  sd: number;
}
export const ARENA: Mix = { comps: [{ w: W_WEAK, m: M_WEAK }, { w: 1 - W_WEAK, m: M_STRONG }], sd: SD };

// ───────────────────────────── rachunki mieszanki ─────────────────────────────

export const compPdf = (mix: Mix, k: number, x: number): number => mix.comps[k].w * normalPdf(x, mix.comps[k].m, mix.sd);
export const mixPdf = (mix: Mix, x: number): number => mix.comps.reduce((s, _, k) => s + compPdf(mix, k, x), 0);
export const mixCdf = (mix: Mix, x: number): number => mix.comps.reduce((s, c) => s + c.w * normalCdf(x, c.m, mix.sd), 0);
export const mixSf = (mix: Mix, x: number): number => mix.comps.reduce((s, c) => s + c.w * normalSf(x, c.m, mix.sd), 0);
export const mixMean = (mix: Mix): number => mix.comps.reduce((s, c) => s + c.w * c.m, 0);
/** Zmienność wewnątrz grup: średnia (ważona) wariancja w grupach = sd², bo odchylenie w grupach jest wspólne. */
export const within = (mix: Mix): number => mix.sd * mix.sd;
/** Zmienność między grupami: suma wag × (środek grupy − średnia całości)². */
export const between = (mix: Mix): number => {
  const m = mixMean(mix);
  return mix.comps.reduce((s, c) => s + c.w * (c.m - m) ** 2, 0);
};
export const mixSd = (mix: Mix): number => Math.sqrt(within(mix) + between(mix));

/** Percentyl mieszanki (bisekcja na sumie ważonych dystrybuant — mixtureDist z src/stats). */
export function mixQuantile(mix: Mix, p: number): number {
  const used = mix.comps.filter((c) => c.w > 0);
  return mixtureDist(used.map((c) => normalDist(c.m, mix.sd)), used.map((c) => c.w)).quantile(p);
}
/** Ważona średnia percentyli grup — typowa pomyłka. */
export function avgQuantile(mix: Mix, p: number): number {
  const tot = mix.comps.reduce((s, c) => s + c.w, 0);
  return mix.comps.reduce((s, c) => s + (c.w / tot) * normalDist(c.m, mix.sd).quantile(p), 0);
}
/** Szansa, że sesja o czasie x pochodzi z grupy k (wzór Bayesa z wysokościami krzywych). */
export const responsibility = (mix: Mix, k: number, x: number): number => compPdf(mix, k, x) / mixPdf(mix, x);

/** Liczba garbów krzywej: gęsta siatka, zmiany kierunku z progiem 1e-6 wysokości (bez szumu numerycznego). */
export function humps(mix: Mix): number {
  const ms = mix.comps.filter((c) => c.w > 0).map((c) => c.m);
  const lo = Math.min(...ms) - 5 * mix.sd;
  const hi = Math.max(...ms) + 5 * mix.sd;
  const K = 1200;
  const ys = Array.from({ length: K + 1 }, (_, i) => mixPdf(mix, lo + ((hi - lo) * i) / K));
  const eps = 1e-6 * Math.max(...ys);
  let peaks = 0;
  let rising = true;
  let ext = ys[0];
  for (const y of ys) {
    if (rising) {
      if (y > ext) ext = y;
      else if (ext - y > eps) {
        peaks++;
        rising = false;
        ext = y;
      }
    } else if (y < ext) ext = y;
    else if (y - ext > eps) {
      rising = true;
      ext = y;
    }
  }
  return rising ? peaks + 1 : peaks;
}

export const twoGroups = (w: number, diff: number, sd = SD, base = M_STRONG): Mix => ({ comps: [{ w, m: base + diff }, { w: 1 - w, m: base }], sd });

/** Pierwsza różnica środków (siatka co `step` ms), przy której krzywa ma dwa garby. */
export function firstTwoHumps(w: number, sd = SD, step = 0.1, max = 12): number {
  for (let i = 0; i * step <= max + 1e-9; i++) {
    const d = Math.round(i * step * 1000) / 1000;
    if (humps(twoGroups(w, d, sd)) >= 2) return d;
  }
  return Number.NaN;
}

/** Granica „po równo”: czas, przy którym szansa słabego = szansa mocnego (bisekcja między środkami). */
export function boundary(mix: Mix): number {
  let lo = mix.comps[1].m;
  let hi = mix.comps[0].m;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (responsibility(mix, 0, mid) < 0.5) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
/** Odsetek pomyłek przy przypisaniu według granicy: słabe poniżej granicy + mocne powyżej. */
export const misassigned = (mix: Mix, g: number): number =>
  mix.comps[0].w * normalCdf(g, mix.comps[0].m, mix.sd) + mix.comps[1].w * normalSf(g, mix.comps[1].m, mix.sd);

/** Liczba z zaokrągleniem do d miejsc (żeby rachunek szedł z pokazanych liczb). */
export const rnd = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── stałe liczby kroków (z pokazanych zaokrągleń) ─────────────────────────────

export const MEAN = mixMean(ARENA);
export const WITHIN = within(ARENA);
export const BETWEEN = between(ARENA);
export const VAR = WITHIN + BETWEEN;
export const TOTAL_SD = Math.sqrt(VAR);
export const DIFF = M_WEAK - M_STRONG;
export const SF_WEAK = rnd(normalSf(BUDGET, M_WEAK, SD), 3);
export const SF_STRONG = rnd(normalSf(BUDGET, M_STRONG, SD), 4);
export const SF_MIX = rnd(W_WEAK * SF_WEAK + (1 - W_WEAK) * SF_STRONG, 3);
export const WEAK_PART = rnd(W_WEAK * SF_WEAK, 4);
export const BELL_Z = rnd((BUDGET - MEAN) / rnd(TOTAL_SD, 2), 2);
export const SF_BELL = normalSf(BUDGET, MEAN, TOTAL_SD);
export const TAIL_MIX = mixSf(ARENA, TAIL);
export const TAIL_BELL = normalSf(TAIL, MEAN, TOTAL_SD);
export const H_WEAK = (x: number): number => rnd(normalPdf(x, M_WEAK, SD), 4);
export const H_STRONG = (x: number): number => rnd(normalPdf(x, M_STRONG, SD), 4);
export const BOUNDARY = boundary(ARENA);
export const MISS = misassigned(ARENA, BOUNDARY);
export const Q_WEAK = rnd(normalDist(M_WEAK, SD).quantile(P95), 1);
export const Q_STRONG = rnd(normalDist(M_STRONG, SD).quantile(P95), 1);
export const Q_AVG = rnd(W_WEAK * Q_WEAK + (1 - W_WEAK) * Q_STRONG, 1);
export const Q_MIX = mixQuantile(ARENA, P95);
export const Q_BELL = normalDist(MEAN, TOTAL_SD).quantile(P95);
export const ABOVE_AVG = mixSf(ARENA, Q_AVG);
export const TWO_HUMPS_EQUAL = firstTwoHumps(0.5);
export const TWO_HUMPS_ARENA = firstTwoHumps(W_WEAK);

// ───────────────────────────── dane ─────────────────────────────

export interface Data {
  /** Średni czas klatki sesji (ms). */
  values: number[];
  /** PRAWDA generatora: 0 słaby, 2 mocny (w tabeli tej kolumny nie ma). */
  hw: number[];
}
export function drawArena(env: Env): Data {
  const m = generateMixture({}, env.rng(STREAM_DATA));
  return { values: Array.from(m.value), hw: Array.from(m.hardware) };
}
/**
 * Mieszanka do trzech grup (kody 0 słaby, 1 średni, 2 mocny) z dowolnymi środkami — ta sama maszyna co
 * `generateMixture` (te same strumienie: fork(1) wybiera grupę, fork(2) daje szum), więc przy udziałach
 * [w, 0, 1 − w] i środkach Areny daje identyczne liczby co kroki. `generateMixture` nie przyjmuje własnych
 * środków ani grupy średniej, stąd kopia w lekcji.
 */
export function drawMix(env: Env, shares: readonly number[], means: readonly number[], sd: number, n: number, stream = STREAM_DATA): Data {
  const rng = env.rng(stream);
  const rClass = rng.fork(1);
  const rValue = rng.fork(2);
  const hw = Array.from(drawCategories('exact', n, shares, rClass));
  return { values: hw.map((g) => means[g] + sd * rValue.normal()), hw };
}
export const count = (xs: readonly number[], f: (x: number, i: number) => boolean): number => xs.reduce((s, x, i) => (f(x, i) ? s + 1 : s), 0);

/** Opis danych z podziałem na grupy (wariancje przez liczbę wartości — opis tych sesji). */
export function dataSplit(d: Data): { mean: number; sd: number; within: number; between: number; groups: { n: number; mean: number }[] } {
  const N = d.values.length;
  const m = d.values.reduce((s, v) => s + v, 0) / N;
  let within = 0;
  let between = 0;
  const groups = [0, 1, 2].map((g) => {
    const xs = d.values.filter((_, i) => d.hw[i] === g);
    if (xs.length === 0) return { n: 0, mean: Number.NaN };
    const mg = xs.reduce((s, v) => s + v, 0) / xs.length;
    within += xs.reduce((s, v) => s + (v - mg) ** 2, 0) / N;
    between += (xs.length / N) * (mg - m) ** 2;
    return { n: xs.length, mean: mg };
  });
  return { mean: m, sd: Math.sqrt(within + between), within, between, groups };
}

/** Liczebności koszyków osobno dla grup (kolejno: słaby, średni, mocny = kody 0, 1, 2). */
export function binGroups(values: readonly number[], hw: readonly number[], domain: [number, number], bin: number, upTo = values.length): number[][] {
  const k = Math.round((domain[1] - domain[0]) / bin);
  const out = [0, 1, 2].map(() => new Array<number>(k).fill(0));
  for (let i = 0; i < upTo; i++) {
    const j = Math.floor((values[i] - domain[0]) / bin);
    if (j >= 0 && j < k) out[hw[i]][j]++;
  }
  return out;
}

// ───────────────────────────── pułapki i zadania ─────────────────────────────

export const G_WEAK = zoneFrameMs('galeria', 0);
export const G_MEDIUM = zoneFrameMs('galeria', 1);
export const G_SHARE = HARDWARE_SHARES[0] / (HARDWARE_SHARES[0] + HARDWARE_SHARES[1]);
export const GALERIA: Mix = { comps: [{ w: G_SHARE, m: G_WEAK }, { w: 1 - G_SHARE, m: G_MEDIUM }], sd: SD };
export const T60 = rnd(1000 / 60, 1);
export const W_AFTER = 0.3;

export const TUNEL_W = 0.3;
export const WS_ZONE = 'warsztat' as const;
export const WS_N = 2000;
export const WS_W = 0.35;
export const WS_SD = 1.5;

// ───────────────────────────── oceny predykcji ─────────────────────────────

/** Krok 4 i zadanie 3: od jakiej różnicy środków dolina (prawda: 2 odchylenia = 4 ms). */
export function valleyVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = 2 * SD;
  if (Math.abs(g - truth) <= 0.5) return 'trafione';
  if (g <= 2.5) return 'daleko'; // „każda różnica da dwa garby”
  return Math.abs(g - truth) <= 1.5 ? 'blisko' : 'daleko';
}
/** Krok 5: odsetek powyżej budżetu (w punktach procentowych). Typowa pomyłka: dzwon całości. */
export function budgetVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = 100 * mixSf(ARENA, BUDGET);
  const bell = 100 * SF_BELL;
  const d = Math.abs(g - truth);
  if (d <= 3) return 'trafione';
  if (Math.abs(g - bell) < d) return 'daleko';
  return d <= 8 ? 'blisko' : 'daleko';
}
