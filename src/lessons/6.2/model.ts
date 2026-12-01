/**
 * Lekcja 6.2 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Populacja jak w lekcji 6.1: 2 000 sesji Areny z jednego tygodnia, sprzęt w trybie dokładnych udziałów
 * (500 / 900 / 600), czas klatki sesji = zoneFrameMs('arena', klasa) + szum sesji z dzwonu (2 ms).
 * „Prawda” lekcji to liczby policzone z wygenerowanej populacji (jak w 6.1), więc zależą od ziarna.
 * Dodatkowa kolumna: przycięcie przy wejściu do Areny, 30% w trybie dokładnym (600 z 2 000).
 * Druga populacja (piaskownica, zadanie 1): 2 000 sesji tylko na mocnym sprzęcie (16 ms, rozrzut 2 ms).
 *
 * Próby: n sesji bez zwracania (sampleIndices), każda próba po kolei z jednego generatora — pierwsze
 * próby nie zależą od liczby prób. Z każdej próby: średnia, odchylenie w próbie (przez n − 1), odsetek przycięć.
 */
import type { Env } from '../../engine/types';
import { mean, variance } from '../../stats/describe';
import { sampleIndices } from '../../stats/generators';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, DEFAULT_TUNNEL, HARDWARE_SHARES, drawCategories, drawFlags, sessionFramesTruth, zoneFrameMs, type HardwareIndex, type PerHardware } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Liczba sesji w populacji (tydzień Areny). */
export const N_POP = 2000;
/** Rozrzut sesji tej samej klasy sprzętu (ms). */
export const SESSION_SD = DEFAULT_BEFORE_AFTER.sessionSdMs;
/** Rozrzut próbek czasu klatki wokół poziomu sesji (ms) — pułapka 2. */
export const SAMPLE_SD = DEFAULT_BEFORE_AFTER.sampleSdMs;
/** Szansa przycięcia przy wejściu do Areny (ta sama co w Tunelu, lekcja 2.1). */
export const CLIP_RATE = DEFAULT_TUNNEL.stutterChance;

/** Prawda generatora bez losowania (Arena, wszystkie klasy): wariancja sesji w ms², dwa miejsca. */
export const THEORY_VAR = Math.round(sessionFramesTruth({ zone: 'arena', hardwareShares: HARDWARE_SHARES, sdMs: SESSION_SD }).spreadSq * 100) / 100;

export type PopKind = 'arena' | 'mocny';
const SHARES: Record<PopKind, PerHardware> = { arena: HARDWARE_SHARES, mocny: [0, 0, 1] };

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Liczebność próby analityka. */
export const N_BASE = 25;
/** Liczba prób w symulacji (histogram). */
export const TRIALS = 1000;
/** Krok 5: ile pojedynczych prób daje osobny szacunek. */
export const FEW = 20;
/** Dozwolone liczebności (suwak w kroku 3, piaskownica). */
export const N_VALUES: readonly number[] = [4, 9, 16, 25, 49, 100, 196, 400];
/** Krok 3: liczebność z predykcji (cztery razy więcej sesji). */
export const N_PRED = 100;
/** Krok 7: ile razy mniejszy ma być błąd. */
export const SHRINK = 2;
/** Oś czasu klatki (ms). */
export const MS_AXIS: [number, number] = [10, 32];
/** Szerokość koszyka histogramu średnich (ms). */
export const MEAN_BIN = 0.25;

/** Pułapka 2: dwa schematy po 25 próbek czasu klatki. */
export const TRAP2 = { sessionsA: 25, perA: 1, sessionsB: 5, perB: 5 };
/** Pułapka 3: wielkości bazy i liczebność próby. */
export const TRAP3_SIZES: readonly number[] = [2000, 20_000, 200_000];
export const TRAP3_N = 100;
/** Pułapka 3: więcej prób, żeby szum symulacji (ok. ±1%) nie zasłaniał porównania. */
export const TRAP3_TRIALS = 4000;
/** Pułapka 1: rozrzut w raporcie (ms) i liczebność. */
export const REPORT = { mean: 20.1, sd: 3.9, n: 400, newMean: 19.6, nSmall: 100 };

/** Zadanie 1: mocny sprzęt, próby po 16 sesji; „dalej niż 1 ms” = dwa błędy standardowe. */
export const T1 = { n: 16, sd: 2.0, far: 1.0, hit: [30, 65] as [number, number], near: [15, 90] as [number, number], simText: 0.49, formulaText: 0.5 };
/** Zadanie 2: awarie. */
export const T2 = { k: 30, n: 200 };
/** Zadanie 3: obecny i docelowy błąd (ms). */
export const T3 = { now: 0.8, target: 0.2 };
/** Zadanie 5: dwie bazy i próba. */
export const T5 = { bigA: 2_000_000, bigB: 20_000, n: 1000 };

// ───────────────────────────── strumienie i kroki ─────────────────────────────

export const STREAM_POP = 0;
export const STREAM_SAMPLES = 1;
export const STREAM_CLIP = 2;
export const STREAM_STRONG = 3;
export const STREAM_PAIRS = 4;
export const STREAM_TRAP2 = 5;
export const STREAM_TRAP3 = 6;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/6.2.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_2 = 2660;

export const STEP_ORDER = ['nazwa', 'pierwiastek', 'cztery', 'jedna', 'waha', 'odsetek', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── zaokrąglenia „jak na ekranie” ─────────────────────────────

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── populacja ─────────────────────────────

export interface Population {
  kind: PopKind;
  /** Średni czas klatki każdej sesji (ms). */
  frame: Float64Array;
  /** Przycięcie przy wejściu (1/0). */
  clip: Uint8Array;
  /** Prawda: średnia, odchylenie (przez liczbę sesji — cała populacja), odsetek przycięć. */
  mean: number;
  sd: number;
  p: number;
}

/** Populacja sesji Areny o zadanym składzie sprzętu i liczebności (z jednego generatora). */
export function arenaFrames(rng: Rng, size: number, shares: PerHardware): Float64Array {
  const hw = drawCategories('exact', size, shares, rng);
  const base = [0, 1, 2].map((k) => zoneFrameMs('arena', k as HardwareIndex));
  const out = new Float64Array(size);
  for (let i = 0; i < size; i++) out[i] = base[hw[i]] + rng.normal(0, SESSION_SD);
  return out;
}

const popCache = new Map<string, Population>();

export function population(env: Env, kind: PopKind = 'arena'): Population {
  const key = `${env.seed}|${kind}`;
  const hit = popCache.get(key);
  if (hit) return hit;
  const frame = arenaFrames(env.rng(kind === 'arena' ? STREAM_POP : STREAM_STRONG), N_POP, SHARES[kind]);
  const clip = drawFlags('exact', new Uint8Array(N_POP), [CLIP_RATE], env.rng(STREAM_CLIP));
  let ones = 0;
  for (let i = 0; i < N_POP; i++) ones += clip[i];
  const pop: Population = { kind, frame, clip, mean: mean(frame), sd: Math.sqrt(variance(frame, 0)), p: ones / N_POP };
  if (popCache.size > 8) popCache.delete(popCache.keys().next().value as string);
  popCache.set(key, pop);
  return pop;
}

// ───────────────────────────── próby ─────────────────────────────

export interface Trials {
  n: number;
  trials: number;
  /** Numery sesji próba po próbie (próba k: pozycje k·n … k·n + n − 1). */
  idx: Uint32Array;
  /** Wyniki każdej próby. */
  means: Float64Array;
  sds: Float64Array;
  props: Float64Array;
}

const trialCache = new Map<string, Trials>();

/** `trials` prób po n sesji z populacji, bez zwracania. */
export function drawTrials(env: Env, kind: PopKind, n: number, trials: number = TRIALS): Trials {
  const key = `${env.seed}|${kind}|${n}|${trials}`;
  const hit = trialCache.get(key);
  if (hit) return hit;
  const pop = population(env, kind);
  const base = env.rng(STREAM_SAMPLES);
  const j = (kind === 'arena' ? 0 : 20) + Math.max(0, N_VALUES.indexOf(n));
  let rng = base.fork();
  for (let k = 0; k < j; k++) rng = base.fork();
  const idx = new Uint32Array(n * trials);
  const means = new Float64Array(trials);
  const sds = new Float64Array(trials);
  const props = new Float64Array(trials);
  const buf = new Float64Array(n);
  for (let t = 0; t < trials; t++) {
    const pick = sampleIndices(N_POP, n, rng);
    let c = 0;
    for (let i = 0; i < n; i++) {
      idx[t * n + i] = pick[i];
      buf[i] = pop.frame[pick[i]];
      c += pop.clip[pick[i]];
    }
    means[t] = mean(buf);
    sds[t] = Math.sqrt(variance(buf, 1));
    props[t] = c / n;
  }
  const out = { n, trials, idx, means, sds, props };
  if (trialCache.size > 24) trialCache.delete(trialCache.keys().next().value as string);
  trialCache.set(key, out);
  return out;
}

/** Numery sesji próby k. */
export const trialIdx = (t: Trials, k: number): Uint32Array => t.idx.subarray(k * t.n, k * t.n + t.n);

// ───────────────────────────── rozrzut wyników z prób ─────────────────────────────

export interface Spread {
  /** Środek wyników (ich średnia). */
  center: number;
  /** Suma kwadratów odległości od środka, pokazana z jednym miejscem po przecinku. */
  ssShown: number;
  /** Odchylenie wyników = pierwiastek z (pokazana suma kwadratów / liczba prób). */
  sd: number;
  count: number;
}

const spreadCache = new WeakMap<Float64Array, Spread>();

/** Odchylenie wyników z prób (przez liczbę prób), liczone z pokazanej sumy kwadratów. */
export function spreadOf(xs: Float64Array, digits = 1): Spread {
  const hit = spreadCache.get(xs);
  if (hit) return hit;
  const c = mean(xs);
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - c) ** 2;
  const ssShown = roundTo(ss, digits);
  const out = { center: c, ssShown, sd: Math.sqrt(ssShown / xs.length), count: xs.length };
  spreadCache.set(xs, out);
  return out;
}

// ───────────────────────────── rachunek bez losowania ─────────────────────────────

/** Odchylenie populacji pokazane z dwoma miejscami i wariancja = to odchylenie do kwadratu (dwa miejsca). */
export function shownSd(pop: Population): { sd: number; variance: number } {
  const sd = roundTo(pop.sd, 2);
  return { sd, variance: roundTo(sd * sd, 2) };
}

/** Błąd standardowy ze wzoru: odchylenie / pierwiastek z liczebności (na pokazanym odchyleniu). */
export const seFormula = (sd: number, n: number): number => sd / Math.sqrt(n);
/** Poprawka na losowanie bez zwracania (lekcja 5.3): pierwiastek z ((N − n) / (N − 1)). */
export const fpc = (n: number, size: number = N_POP): number => Math.sqrt((size - n) / (size - 1));
/** Błąd standardowy odsetka: pierwiastek z (odsetek × (1 − odsetek) / liczebność). */
export const seProp = (p: number, n: number): number => Math.sqrt((p * (1 - p)) / n);

/** Krok 2: rachunek przez wariancję sumy na pokazanych liczbach. */
export function sumRoute(pop: Population, n: number = N_BASE): { variance: number; sumVar: number; sumSd: number; se: number } {
  const { variance: v } = shownSd(pop);
  const sumVar = roundTo(n * v, 2);
  const sumSd = roundTo(Math.sqrt(sumVar), 2);
  return { variance: v, sumVar, sumSd, se: sumSd / n };
}

/** Krok 2: sumy dwóch różnych sesji (do pokazu „rozrzut sumy rośnie jak pierwiastek z 2”). */
const pairCache = new Map<string, Float64Array>();
export function pairSums(env: Env, count: number = TRIALS): Float64Array {
  const key = `${env.seed}|${count}`;
  const hit = pairCache.get(key);
  if (hit) return hit;
  const pop = population(env);
  const rng = env.rng(STREAM_PAIRS);
  const out = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    const [a, b] = sampleIndices(N_POP, 2, rng);
    out[k] = pop.frame[a] + pop.frame[b];
  }
  if (pairCache.size > 4) pairCache.delete(pairCache.keys().next().value as string);
  pairCache.set(key, out);
  return out;
}

/** Krok 7: potrzebna liczebność = (odchylenie / docelowy błąd)². */
export const neededN = (sd: number, target: number): number => (sd / target) ** 2;

// ───────────────────────────── pułapka 2: próbki w sesjach ─────────────────────────────

export interface Clustered {
  sessions: number;
  per: number;
  /** Średnie wszystkich próbek z każdej z prób. */
  means: Float64Array;
  /** Pierwsza próba: wartości próbek i numer sesji (0…sessions − 1) każdej próbki. */
  first: Float64Array;
  firstSession: Uint8Array;
}

const clusterCache = new Map<string, Clustered>();

/** `trials` prób: `sessions` losowych sesji, z każdej `per` próbek czasu klatki (poziom sesji + szum próbek). */
export function drawClustered(env: Env, sessions: number, per: number, trials: number = TRIALS): Clustered {
  const key = `${env.seed}|${sessions}|${per}|${trials}`;
  const hit = clusterCache.get(key);
  if (hit) return hit;
  const pop = population(env);
  const rng = env.rng(STREAM_TRAP2).fork(sessions);
  const means = new Float64Array(trials);
  const first = new Float64Array(sessions * per);
  const firstSession = new Uint8Array(sessions * per);
  for (let t = 0; t < trials; t++) {
    const pick = sampleIndices(N_POP, sessions, rng);
    let s = 0;
    for (let i = 0; i < sessions; i++) {
      for (let j = 0; j < per; j++) {
        const v = rng.normal(pop.frame[pick[i]], SAMPLE_SD);
        s += v;
        if (t === 0) {
          first[i * per + j] = v;
          firstSession[i * per + j] = i;
        }
      }
    }
    means[t] = s / (sessions * per);
  }
  const out = { sessions, per, means, first, firstSession };
  if (clusterCache.size > 6) clusterCache.delete(clusterCache.keys().next().value as string);
  clusterCache.set(key, out);
  return out;
}

/** Rachunek bez losowania: odchylenie średniej przy `sessions` sesjach po `per` próbek. */
export const clusteredSe = (popVar: number, sessions: number, per: number): number => Math.sqrt(popVar / sessions + (SAMPLE_SD * SAMPLE_SD) / (sessions * per));
/** Odchylenie pojedynczej próbki = pierwiastek z (wariancja sesji + wariancja próbek w sesji). */
export const sampleLevelSd = (popVar: number): number => Math.sqrt(popVar + SAMPLE_SD * SAMPLE_SD);

// ───────────────────────────── pułapka 3: wielkość bazy ─────────────────────────────

export interface BaseRun {
  size: number;
  frame: Float64Array;
  sd: number;
  means: Float64Array;
  /** Pierwsza próba (czasy klatki). */
  first: Float64Array;
}

const baseCache = new Map<string, BaseRun>();

/** Baza Areny o `size` sesjach i TRAP3_TRIALS prób po TRAP3_N sesji z niej. */
export function baseRun(env: Env, size: number): BaseRun {
  const key = `${env.seed}|${size}`;
  const hit = baseCache.get(key);
  if (hit) return hit;
  const rng = env.rng(STREAM_TRAP3).fork(TRAP3_SIZES.indexOf(size) + 1);
  const frame = size === N_POP ? population(env).frame : arenaFrames(rng, size, HARDWARE_SHARES);
  const means = new Float64Array(TRAP3_TRIALS);
  const first = new Float64Array(TRAP3_N);
  for (let t = 0; t < TRAP3_TRIALS; t++) {
    const pick = sampleIndices(size, TRAP3_N, rng);
    let s = 0;
    for (let i = 0; i < TRAP3_N; i++) {
      s += frame[pick[i]];
      if (t === 0) first[i] = frame[pick[i]];
    }
    means[t] = s / TRAP3_N;
  }
  const out = { size, frame, sd: Math.sqrt(variance(frame, 0)), means, first };
  if (baseCache.size > 6) baseCache.delete(baseCache.keys().next().value as string);
  baseCache.set(key, out);
  return out;
}

// ───────────────────────────── zadania ─────────────────────────────

/** Względny szum odchylenia policzonego z `count` wyników: około 1 / pierwiastek z (2 × (count − 1)). */
export const sdNoise = (count: number): number => 1 / Math.sqrt(2 * (count - 1));

/** Ile wyników leży dalej niż `far` od środka `center`. */
export function countFar(xs: ArrayLike<number>, center: number, far: number): number {
  let c = 0;
  for (let i = 0; i < xs.length; i++) if (Math.abs(xs[i] - center) > far) c++;
  return c;
}
