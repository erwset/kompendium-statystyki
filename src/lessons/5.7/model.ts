/**
 * Lekcja 5.7 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: „Dzień Stacji” (część 5), sesje w Arenie podzielone na trzy warstwy = klasy sprzętu
 * (2 500 / 4 500 / 3 000 sesji). Średni czas klatki sesji jest w każdej warstwie STANDARYZOWANY do
 * średniej 25 / 20 / 16 ms i odchylenia 8 / 3 / 1,5 ms (liczone przez liczbę sesji), więc prawda nie zależy od ziarna.
 * Populacja = 500 klocków po 20 sesji: wszystkie sesje klocka mają ten sam czas klatki. Kształt w warstwie:
 * kwantyle rozkładu logarytmiczno-normalnego (czas klatki nie bywa ujemny także przy dużych odchyleniach
 * z piaskownicy), przeskalowane liniowo do dokładnej średniej i odchylenia. Awarie: 27 / 14 / 7% sesji warstwy.
 *
 * Wzory (bez poprawki na skończoną populację — próba to 2% całości):
 *   błąd standardowy² warstwowej = suma (udział² × odchylenie² / liczba w próbie warstwy),
 *   błąd standardowy prostej próby = odchylenie w całej populacji / pierwiastek z liczebności,
 *   przydział proporcjonalny / optymalny — stratifiedAllocation ze src/stats (największe reszty).
 */
import type { Env } from '../../engine/types';
import { normalQuantile } from '../../stats/dist';
import { Rng } from '../../stats/rng';
import { simpleRandomSample, stratifiedAllocation, type Stratum } from '../../stats/sampling';
import { CRASH_CHANCE, HARDWARE_SHARES, sessionFramesTruth } from '../../world';

export type Trio = [number, number, number];
export const H3 = [0, 1, 2] as const;

// ───────────────────────────── populacja ─────────────────────────────

export const N_TOTAL = 10_000;
export const BUDGET = 200;
export const PER_BLOCK = 20;
export const SIZES = HARDWARE_SHARES.map((s) => Math.round(s * N_TOTAL)) as Trio;
export const SHARES = SIZES.map((n) => n / N_TOTAL) as Trio;
export const BLOCKS = SIZES.map((n) => n / PER_BLOCK) as Trio;
export const BLOCK_TOTAL = N_TOTAL / PER_BLOCK;
export const CLASS_MS = sessionFramesTruth({ zone: 'arena' }).classMs.map((v) => Math.round(v * 100) / 100) as Trio;
export const CLASS_SD: Trio = [8, 3, 1.5];
export const CRASH = [...CRASH_CHANCE] as Trio;
export const CRASH_COUNT = SIZES.map((n, h) => Math.round(CRASH[h] * n)) as Trio;
/** Budżet czasu klatki w zadaniu „znajdź błąd” (ms). */
export const FRAME_BUDGET = 21;
/** Próg zadania-manipulacji (ms): spełnia go tylko garstka podziałów najbliższych optimum. */
export const SE_GOAL = 0.2695;
/** Odchylenie słabych po nowym sterowniku (zadanie-predykcja). */
export const NEW_WEAK_SD = 3;

export const sum3 = (a: readonly number[]): number => a[0] + a[1] + a[2];
export const TRUTH = sum3(H3.map((h) => SHARES[h] * CLASS_MS[h]));

/** Rozkład wariancji czasu klatki: wewnątrz warstw + między warstwami = całość (ms²). */
export function frameVariance(sds: readonly number[] = CLASS_SD): { within: number; between: number; total: number } {
  const within = sum3(H3.map((h) => SHARES[h] * sds[h] ** 2));
  const between = sum3(H3.map((h) => SHARES[h] * (CLASS_MS[h] - TRUTH) ** 2));
  return { within, between, total: within + between };
}
export const CRASH_TRUTH = sum3(H3.map((h) => SHARES[h] * CRASH[h]));
/** Odchylenie „awaria tak/nie” w warstwie = pierwiastek z (odsetek × (1 − odsetek)). */
export const CRASH_SD = CRASH.map((p) => Math.sqrt(p * (1 - p))) as Trio;

/** Stała permutacja klocków (bez ziarna): kolejność w pasie i w wymieszanym rzędzie. */
const FIXED = 57;
const STRIP_ORDER = H3.map((h) => new Rng(FIXED, 10 + h).shuffle(Array.from({ length: BLOCKS[h] }, (_, i) => i)));
/** Wymieszany rząd przed podziałem na warstwy: lista [warstwa, klocek]. */
export const MIXED_ORDER: Array<[number, number]> = new Rng(FIXED, 20).shuffle(
  H3.flatMap((h) => Array.from({ length: BLOCKS[h] }, (_, b) => [h, b] as [number, number])),
);
export const MIXED_SLOT: number[][] = H3.map((h) => new Array<number>(BLOCKS[h]).fill(0));
MIXED_ORDER.forEach(([h, b], i) => (MIXED_SLOT[h][b] = i));

const cache = new Map<string, number[]>();
/** Czas klatki klocków warstwy h (ms) przy odchyleniu sd: dokładna średnia CLASS_MS[h] i odchylenie sd. */
export function blockValues(h: number, sd: number = CLASS_SD[h]): number[] {
  const key = `${h}:${sd}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const B = BLOCKS[h], m = CLASS_MS[h];
  const s2 = Math.log(1 + (sd / m) ** 2), mu = Math.log(m) - s2 / 2;
  const raw = Array.from({ length: B }, (_, i) => Math.exp(mu + Math.sqrt(s2) * normalQuantile((i + 0.5) / B)));
  const rm = raw.reduce((a, b) => a + b, 0) / B;
  const rs = Math.sqrt(raw.reduce((a, b) => a + (b - rm) ** 2, 0) / B);
  const sorted = raw.map((v) => m + (sd * (v - rm)) / rs);
  const out = STRIP_ORDER[h].map((i) => sorted[i]);
  cache.set(key, out);
  return out;
}

// ───────────────────────────── przydziały i błędy ─────────────────────────────

export type Method = 'equal' | 'proportional' | 'neyman';
export function allocate(method: Method, sds: readonly number[] = CLASS_SD, n: number = BUDGET): Trio {
  const strata: Stratum[] = H3.map((h) => ({ size: SIZES[h], sd: sds[h] }));
  return stratifiedAllocation(strata, n, method).allocation as Trio;
}
/** Dokładny (ułamkowy) przydział optymalny: n × udział × odchylenie / suma (udział × odchylenie). */
export function neymanExact(sds: readonly number[] = CLASS_SD, n: number = BUDGET): Trio {
  const ws = H3.map((h) => SHARES[h] * sds[h]);
  return ws.map((x) => (n * x) / sum3(ws)) as Trio;
}
export const PROP = allocate('proportional');
export const OPT = allocate('neyman');
export const EQUAL: Trio = [67, 67, 66];

/** Wkład warstwy do błędu standardowego²: udział² × odchylenie² / liczba w próbie. */
export const parts = (alloc: readonly number[], sds: readonly number[] = CLASS_SD): Trio =>
  H3.map((h) => (SHARES[h] ** 2 * sds[h] ** 2) / alloc[h]) as Trio;
export const seStrat = (alloc: readonly number[], sds: readonly number[] = CLASS_SD): number => Math.sqrt(sum3(parts(alloc, sds)));
export const seSrs = (totalVar: number, n: number = BUDGET): number => Math.sqrt(totalVar / n);
/** Średnia z całej próby BEZ udziałów: gdzie się średnio ustawia i jak się rozrzuca. */
export const unweightedCenter = (alloc: readonly number[], means: readonly number[] = CLASS_MS): number =>
  sum3(H3.map((h) => alloc[h] * means[h])) / sum3(alloc);
export const seUnweighted = (alloc: readonly number[], sds: readonly number[] = CLASS_SD): number =>
  Math.sqrt(sum3(H3.map((h) => alloc[h] * sds[h] ** 2))) / sum3(alloc);

/** Najmniejszy błąd po WSZYSTKICH podziałach 200 sesji (każda warstwa ≥ 1) i liczba podziałów spełniających próg. */
let best: { se: number; alloc: Trio; count: number; within: number } | null = null;
export function bestPartition(): { se: number; alloc: Trio; count: number; within: number } {
  if (best) return best;
  let se = Infinity, alloc: Trio = [0, 0, 0], within = 0, count = 0;
  for (let a = 1; a <= BUDGET - 2; a++) {
    for (let b = 1; a + b <= BUDGET - 1; b++) {
      const v = seStrat([a, b, BUDGET - a - b]);
      count++;
      if (Math.round(v * 1e4) / 1e4 <= SE_GOAL) within++;
      if (v < se) { se = v; alloc = [a, b, BUDGET - a - b]; }
    }
  }
  best = { se, alloc, count, within };
  return best;
}

/** Suwaki „słaby” i „średni”; mocny dostaje resztę. Za duża suma → średni przycięty, żeby mocny miał ≥ 1. */
export function splitBudget(n0: number, n1: number): { alloc: Trio; trimmed: boolean } {
  const a = Math.round(n0), b0 = Math.round(n1);
  const b = Math.min(b0, BUDGET - 1 - a);
  return { alloc: [a, b, BUDGET - a - b], trimmed: b !== b0 };
}

// ───────────────────────────── losowanie prób ─────────────────────────────

export const STREAM_SRS = 1, STREAM_PROP = 2, STREAM_OPT = 3, STREAM_SIM = 4, STREAM_TRAP = 5, STREAM_SANDBOX = 6;

/** Wylosowana próba: klocki (po warstwach), średnie warstw i średnia z całej próby bez udziałów. */
export interface Drawn {
  alloc: Trio;
  blocks: number[][];
  means: Trio;
  raw: number;
}

/** Floyd: k różnych liczb z 0…N−1. */
function distinct(N: number, k: number, rng: Rng): number[] {
  const set = new Set<number>();
  for (let j = N - k; j < N; j++) {
    const t = rng.int(0, j);
    set.add(set.has(t) ? j : t);
  }
  return [...set];
}

function summarize(blocks: number[][], sds: readonly number[]): Drawn {
  const alloc = blocks.map((b) => b.length) as Trio;
  const sums = H3.map((h) => blocks[h].reduce((a, b) => a + blockValues(h, sds[h])[b], 0));
  const means = H3.map((h) => (alloc[h] > 0 ? sums[h] / alloc[h] : 0)) as Trio;
  return { alloc, blocks, means, raw: sum3(sums) / sum3(alloc) };
}

/** Próba warstwowa: w każdej warstwie osobna prosta próba sesji (bez zwracania). */
export function drawStratified(rng: Rng, alloc: readonly number[], sds: readonly number[] = CLASS_SD): Drawn {
  return summarize(H3.map((h) => distinct(SIZES[h], alloc[h], rng).map((j) => Math.floor(j / PER_BLOCK))), sds);
}

/** Prosta próba 200 sesji z całości: liczba w każdej warstwie wychodzi z losowania. */
export function drawSimple(rng: Rng, n: number = BUDGET): Drawn {
  const blocks: number[][] = [[], [], []];
  for (const i of simpleRandomSample(N_TOTAL, n, rng).indices) {
    const h = i < SIZES[0] ? 0 : i < SIZES[0] + SIZES[1] ? 1 : 2;
    const j = i - (h === 0 ? 0 : h === 1 ? SIZES[0] : SIZES[0] + SIZES[1]);
    blocks[h].push(Math.floor(j / PER_BLOCK));
  }
  return summarize(blocks, CLASS_SD);
}

/** Do pokazania: średnia warstwy zaokrąglona do 0,01 ms, szacunek liczony z pokazanych średnich. */
export const r2 = (x: number): number => Math.round(x * 100 + 1e-9) / 100;
export const weightedFromShown = (means: readonly number[]): number => sum3(H3.map((h) => SHARES[h] * r2(means[h])));

/** Próba z kroków (ziarno lekcji): prosta, proporcjonalna i optymalna — osobne strumienie. */
export const stepSimple = (env: Env): Drawn => drawSimple(env.rng(STREAM_SRS));
export const stepProp = (env: Env): Drawn => drawStratified(env.rng(STREAM_PROP), PROP);
export const stepOpt = (env: Env): Drawn => drawStratified(env.rng(STREAM_OPT), OPT);

// ───────────────────────────── symulacja (piaskownica) ─────────────────────────────

export type Metric = 'czas' | 'awarie';
export interface SimResult {
  trials: number;
  weightedMean: number;
  weightedSd: number;
  rawMean: number;
  rawSd: number;
}

/** 1 000 prób warstwowych przy danym przydziale: rozrzut szacunku z udziałami i bez. Awarie w ułamkach. */
export function simulate(rng: Rng, alloc: readonly number[], sds: readonly number[], metric: Metric, trials = 1000): SimResult {
  const vals = H3.map((h) => blockValues(h, sds[h]));
  const w: number[] = [], r: number[] = [];
  const n = sum3(alloc);
  for (let t = 0; t < trials; t++) {
    let est = 0, all = 0;
    for (const h of H3) {
      let s = 0;
      for (const j of distinct(SIZES[h], alloc[h], rng)) s += metric === 'czas' ? vals[h][Math.floor(j / PER_BLOCK)] : j < CRASH_COUNT[h] ? 1 : 0;
      est += (SHARES[h] * s) / alloc[h];
      all += s;
    }
    w.push(est);
    r.push(all / n);
  }
  const ms = (xs: number[]): [number, number] => {
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    return [m, Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1))];
  };
  const [wm, ws] = ms(w), [rm, rs] = ms(r);
  return { trials, weightedMean: wm, weightedSd: ws, rawMean: rm, rawSd: rs };
}

// ───────────────────────────── predykcje ─────────────────────────────

/** Krok 5: która warstwa wnosi najwięcej do błędu przy przydziale proporcjonalnym (remisy: wszystkie najlepsze). */
export function biggestParts(alloc: readonly number[], sds: readonly number[] = CLASS_SD): number[] {
  const p = parts(alloc, sds), top = Math.max(...p);
  return H3.filter((h) => p[h] >= top - 1e-12);
}

/** Zadanie-predykcja: ile sesji dostaje słaba warstwa po spadku jej odchylenia. */
export const NEW_WEAK_EXACT = neymanExact([NEW_WEAK_SD, CLASS_SD[1], CLASS_SD[2]])[0];
export function weakGuessVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - PROP[0]) <= 2 || Math.abs(g - OPT[0]) <= 2) return 'daleko'; // „wraca do proporcjonalnego” / „bez zmian”
  const d = Math.abs(g - NEW_WEAK_EXACT);
  if (d <= 1) return 'trafione';
  return d <= 6 ? 'blisko' : 'daleko';
}
