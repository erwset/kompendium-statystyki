/**
 * Lekcja 6.7 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Populacja jak w lekcjach 6.1 i 6.5: 2 000 sesji Areny z jednego tygodnia, sprzęt w trybie dokładnych udziałów
 * (500 / 900 / 600), czas klatki sesji = czas klasy (zoneFrameMs) + szum sesji z dzwonu (2 ms), zaokrąglony do 0,1 ms
 * (strumień env.rng(0) — te same sesje co w 6.1 i 6.5 przy tym samym ziarnie). „Prawda” lekcji to percentyl
 * wygenerowanej populacji (interpolacja liniowa, jak numpy).
 *
 * Próba raportu: 200 sesji bez zwracania z pierwszego potomka env.rng(1). Maszyna prób z kroku 3: kolejne potomki
 * tego samego strumienia, z każdej próby tylko liczba sesji nie wyższych niż prawdziwe p95 (sesje równe prawdzie
 * liczymy razem z niższymi — wtedy „przedział obejmuje prawdę” ⇔ dolny numer ≤ ta liczba ≤ górny numer − 1).
 *
 * Numery granic przedziału z pozycji: dokładnie z rozkładu dwumianowego (quantileCI ze src/stats na szeregu 1…n —
 * to samo co scipy.stats.quantile_test) i przybliżenie słowne „n × p ∓ 1,96 × odchylenie (+ 1)”.
 *
 * Piaskownica i pułapka 2 losują z populacji „nieskończonych” (każda sesja prosto z generatora): czas klatki Areny
 * (drawSessionFrames), długość sesji (drawSessionDurations) i zawieszenie klienta (Pareto z lekcji 6.3);
 * prawda to kwantyl rozkładu generatora.
 */
import type { Env } from '../../engine/types';
import { percentileSorted } from '../../stats/describe';
import { binomialPmf, logNormalDist, mixtureDist, normalDist, normalQuantile, paretoDist, sampleByInversion, type Distribution } from '../../stats/dist';
import { quantileCI } from '../../stats/estimate';
import { sampleIndices } from '../../stats/generators';
import { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, HARDWARE_SHARES, drawCategories, drawSessionDurations, drawSessionFrames, zoneFrameMs, type HardwareIndex } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Liczba sesji Areny w tygodniu (populacja). */
export const POP_N = 2000;
/** Czas klatki klasy sprzętu w Arenie: słaby, średni, mocny (ms). */
export const CLASS_MS: readonly number[] = [0, 1, 2].map((k) => zoneFrameMs('arena', k as HardwareIndex));
/** Szum sesji wokół czasu klasy i szum pojedynczych klatek wokół poziomu sesji (ms). */
export const SESSION_SD = DEFAULT_BEFORE_AFTER.sessionSdMs;
export const FRAME_SD = DEFAULT_BEFORE_AFTER.sampleSdMs;
/** Czas klatki sesji Areny jako rozkład (mieszanka trzech dzwonów) — prawda bez losowania. */
export const ARENA_DIST = mixtureDist(CLASS_MS.map((m) => normalDist(m, SESSION_SD)), HARDWARE_SHARES);
/** Czas pojedynczej klatki: poziom sesji + szum klatek (odchylenie pierwiastek z 2² + 4²). */
export const FRAME_DIST = mixtureDist(CLASS_MS.map((m) => normalDist(m, Math.hypot(SESSION_SD, FRAME_SD))), HARDWARE_SHARES);
/** Długość sesji (min): logarytmiczno-normalna, mediana 12, rozrzut w skali log 0,9 (lekcja 6.3). */
export const DUR_DIST = logNormalDist(Math.log(DEFAULT_BEFORE_AFTER.durationMedianMin), DEFAULT_BEFORE_AFTER.durationSigma);
/** Zawieszenie klienta (s): Pareto, minimum 1 s, wykładnik 1,5 — rozrzut nieskończony (lekcja 6.3). */
export const PARETO_DIST = paretoDist(1.5, 1);

// ───────────────────────────── stałe przebiegu ─────────────────────────────

export const STREAM_POP = 0;
export const STREAM_SAMPLE = 1;
export const STREAM_TRAP1 = 3;
export const STREAM_SB = 4;
export const STREAM_FRAMES = 5;

/** Liczba sesji w próbie raportu. */
export const N = 200;
/** Poziom ufności i część na każdy ogon. */
export const LEVEL = 0.95;
export const TAIL = (1 - LEVEL) / 2;
/** Mnożnik przybliżenia słownego (dwa miejsca, jak w lekcji 6.5). */
export const Z = Math.round(normalQuantile(1 - TAIL) * 100) / 100;
/** Wymaganie wydajności: p95 czasu klatki najwyżej tyle ms. */
export const REQ_MS = 27;
/** Miary z przełącznika (percentyle w %). */
export const MEASURES: readonly number[] = [50, 90, 95, 99];
export const P_MAIN = 95;
export const P_MED = 50;
export const P_TOP = 99;
/** Liczba prób maszyny w kroku 3. */
export const MACHINE = 1000;
/** Suwak liczebności w kroku 7 (skala log; progi i wartości tuż obok nich). */
export const STEP_N_VALUES: readonly number[] = [50, 60, 70, 71, 72, 80, 100, 150, 200, 300, 360, 367, 368, 400, 500, 700, 1000];
/** Oś czasu klatki (ms) w szeregu i na pasku wartości. */
export const AXIS_MS: [number, number] = [10, 32];

/**
 * Liczby kontrolne z symulacji offline (5 000 prób po 200 sesji z populacji Areny, numpy; specyfikacja i przeliczenie):
 * średnia szerokość przedziału w ms (mediana 1,35, p95 2,0), odchylenie oszacowań z prób (0,35 / 0,43 / 0,60 ms; numpy, 20 000 prób po 200 z rozkładu Areny),
 * odsetek prób, w których górny odcinek przedziału p95 jest dłuższy od dolnego (ok. 87–89%), i w których górna
 * granica p95 przekracza 27 ms (94%).
 */
export const AVG_WIDTH: Readonly<Record<number, number>> = { 50: 1.35, 95: 2.0 };
export const EST_SD: Readonly<Record<number, number>> = { 50: 0.35, 95: 0.43, 99: 0.6 };
export const UPPER_LONGER_SHARE = 0.88;
export const ABOVE_REQ_SHARE = 0.94;
/** Typowa odległość granic przedziału p95 od oszacowania (średnio w 5 000 prób, ms). */
export const TYPICAL_GAP = { below: 0.7, above: 1.3 };

/** Kolejność kroków. Teksty odwołują się do numerów przez stepNo. */
export const STEP_ORDER = ['szereg', 'odwracamy', 'maszyna', 'numery', 'mediana', 'p99', 'ile', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/6.7.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_7 = 1250;

// ───────────────────────────── drobne rachunki ─────────────────────────────

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/** Wysokość krzywej populacji Areny w punkcie (część sesji na 1 ms). */
export const arenaDensity = (v: number): number => ARENA_DIST.density(v);
/** Prawdziwy percentyl mieszanki Areny bez losowania (pct w %). */
export const arenaQuantile = (pct: number): number => ARENA_DIST.quantile(pct / 100);

export interface Ranks {
  /** Numery (od 1) granic w szeregu n pomiarów; NaN — granicy brak. */
  lo: number;
  hi: number;
  /** Pokrycie tej pary numerów z rozkładu dwumianowego (NaN, gdy brak granicy). */
  coverage: number;
}

const rankCache = new Map<string, Ranks>();
/** Dokładne numery granic przedziału z pozycji (quantileCI na szeregu 1…n). */
export function ranksOf(n: number, pct: number, level = LEVEL): Ranks {
  const key = `${n}|${pct}|${level}`;
  const hit = rankCache.get(key);
  if (hit) return hit;
  const q = quantileCI(Float64Array.from({ length: n }, (_, i) => i + 1), pct / 100, level);
  const out = { lo: q.lowerRank, hi: q.upperRank, coverage: q.coverage };
  rankCache.set(key, out);
  return out;
}

export interface Approx {
  /** n × p; odchylenie z dwoma miejscami; mnożnik × odchylenie (dokładnie, bez zaokrąglania). */
  mean: number;
  sd: number;
  /** n × p × (1 − p) — liczba pod pierwiastkiem. */
  inner: number;
  /** Miejsca przed zaokrągleniem: n × p − z × odchylenie oraz n × p + z × odchylenie + 1. */
  loRaw: number;
  hiRaw: number;
  /** Zaokrąglone do najbliższej liczby całkowitej. */
  lo: number;
  hi: number;
}

/** Przybliżenie słowne numerów granic (odchylenie zaokrąglone do dwóch miejsc, jak na ekranie). */
export function approxRanks(n: number, pct: number, z = Z): Approx {
  const p = pct / 100;
  const mean = roundTo(n * p, 6);
  const inner = roundTo(n * p * (1 - p), 6);
  const sd = roundTo(Math.sqrt(inner), 2);
  const loRaw = mean - z * sd;
  const hiRaw = mean + z * sd + 1;
  return { mean, sd, inner, loRaw, hiRaw, lo: Math.round(loRaw), hi: Math.round(hiRaw) };
}

/** Najmniejsza liczebność, przy której górna granica istnieje: p^n ≤ część na ogon, czyli n ≥ log(ogon) / log(p). */
export const minNRaw = (pct: number, tail = TAIL): number => Math.log(tail) / Math.log(pct / 100);
export const minN = (pct: number, tail = TAIL): number => Math.ceil(minNRaw(pct, tail) - 1e-9);
/** Szansa, że wszystkie n pomiarów leżą poniżej prawdziwego percentyla: p^n. */
export const allBelow = (pct: number, n: number): number => (pct / 100) ** n;

/** Rozkład dwumianowy liczby pomiarów poniżej prawdziwego percentyla, na zakresie [a, b]. */
export function binomRow(n: number, pct: number, a: number, b: number): Float64Array {
  return Float64Array.from({ length: b - a + 1 }, (_, i) => binomialPmf(a + i, n, pct / 100));
}

/** Zakres osi histogramu „ile sesji poniżej prawdy” dla miary pct (krok 2 i dalej). */
export function histDomain(pct: number, n = N): [number, number] {
  if (pct >= 95) return [n - 25, n];
  if (pct >= 90) return [n - 40, n];
  return [Math.round(n * 0.375), Math.round(n * 0.625)];
}

// ───────────────────────────── populacja i próba ─────────────────────────────

export interface Population {
  values: Float64Array;
  sorted: Float64Array;
}

const popCache = new Map<number, Population>();
export function population(env: Env): Population {
  const hit = popCache.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_POP);
  const hw = drawCategories('exact', POP_N, HARDWARE_SHARES, rng);
  const values = new Float64Array(POP_N);
  for (let i = 0; i < POP_N; i++) values[i] = roundTo(CLASS_MS[hw[i]] + rng.normal(0, SESSION_SD), 1);
  const out = { values, sorted: Float64Array.from(values).sort() };
  if (popCache.size > 8) popCache.delete(popCache.keys().next().value as number);
  popCache.set(env.seed, out);
  return out;
}

/** Prawdziwy percentyl populacji (pct w %). */
export const truthOf = (pop: Population, pct: number): number => percentileSorted(pop.sorted, pct);

export interface Sample {
  /** Czasy klatki w kolejności losowania i posortowane rosnąco. */
  raw: Float64Array;
  sorted: Float64Array;
}

export interface Draws {
  sample: Sample;
  /** Maszyna: liczba sesji nie wyższych niż prawdziwe p95 w każdej z MACHINE prób. */
  machine: Int32Array;
}

const drawCache = new Map<number, Draws>();
export function draws(env: Env): Draws {
  const hit = drawCache.get(env.seed);
  if (hit) return hit;
  const pop = population(env);
  const root = env.rng(STREAM_SAMPLE);
  const pick = sampleIndices(POP_N, N, root.fork());
  const raw = Float64Array.from(pick, (i) => pop.values[i]);
  const t95 = truthOf(pop, P_MAIN);
  const machine = new Int32Array(MACHINE);
  for (let k = 0; k < MACHINE; k++) {
    let c = 0;
    for (const i of sampleIndices(POP_N, N, root.fork())) if (pop.values[i] <= t95) c++;
    machine[k] = c;
  }
  const out = { sample: { raw, sorted: Float64Array.from(raw).sort() }, machine };
  if (drawCache.size > 8) drawCache.delete(drawCache.keys().next().value as number);
  drawCache.set(env.seed, out);
  return out;
}

/** Oszacowanie percentyla z posortowanej próby: miejsce = 1 + (n − 1) × p; między dwoma pomiarami — interpolacja. */
export interface Estimate {
  place: number;
  left: number;
  frac: number;
  a: number;
  b: number;
  value: number;
}
export function estimateOf(sorted: ArrayLike<number>, pct: number): Estimate {
  const n = sorted.length;
  const place = roundTo(1 + ((n - 1) * pct) / 100, 6);
  const left = Math.floor(place);
  const frac = roundTo(place - left, 6);
  const a = sorted[left - 1];
  const b = left < n ? sorted[left] : a;
  return { place, left, frac, a, b, value: percentileSorted(sorted as Float64Array, pct) };
}

/** Pomiar nr k (od 1) albo NaN. */
export const valueAt = (sorted: ArrayLike<number>, k: number): number => (Number.isFinite(k) && k >= 1 && k <= sorted.length ? sorted[k - 1] : NaN);

// ───────────────────────────── populacje „nieskończone” (piaskownica, pułapka 2) ─────────────────────────────

export type PopKind = 'arena' | 'dlugosc' | 'pareto';
export const POP_KINDS: readonly PopKind[] = ['arena', 'dlugosc', 'pareto'];
const DIST: Record<PopKind, Distribution> = { arena: ARENA_DIST, dlugosc: DUR_DIST, pareto: PARETO_DIST };
/** Prawda: kwantyl rozkładu generatora (pct w %). */
export const sbTruth = (kind: PopKind, pct: number): number => DIST[kind].quantile(pct / 100);

/** n wartości z populacji; czas klatki z dokładnością 0,1 ms, długość sesji 0,1 min, zawieszenie 0,01 s. */
export function drawFrom(kind: PopKind, n: number, rng: Rng): Float64Array {
  if (kind === 'arena') return drawSessionFrames(n, rng, { zone: 'arena', hardwareShares: HARDWARE_SHARES, sdMs: SESSION_SD, decimals: 1 }).frameMs;
  if (kind === 'dlugosc') return Float64Array.from(drawSessionDurations(n, rng), (v) => roundTo(v, 1));
  return Float64Array.from({ length: n }, () => roundTo(sampleByInversion(PARETO_DIST, rng), 2));
}

export interface Trial {
  est: number;
  lo: number;
  hi: number;
}

/** Przedział z pozycji z jednej posortowanej próby. */
export function trialOf(sorted: Float64Array, pct: number, level = LEVEL): Trial {
  const r = ranksOf(sorted.length, pct, level);
  return { est: percentileSorted(sorted, pct), lo: valueAt(sorted, r.lo), hi: valueAt(sorted, r.hi) };
}

/** Czy przedział obejmuje prawdę (brak granicy = półprosta). */
export const coversTruth = (t: Trial, truth: number): boolean => (Number.isNaN(t.lo) || t.lo <= truth) && (Number.isNaN(t.hi) || truth <= t.hi);

// ───────────────────────────── pułapka 2: klatki w sesjach ─────────────────────────────

/** 20 sesji × 100 klatek albo 200 sesji × 1 klatka. */
export const FRAMES = { sessions: 20, perSession: 100, single: 200 };
export const FRAME_TRUTH_P95 = FRAME_DIST.quantile(P_MAIN / 100);

/** Pomiary jednej próby pułapki 2 (posortowane): klatki = poziom sesji + szum klatek, zaokrąglone do 0,1 ms. */
export function frameTrial(mode: 'sesje' | 'klatki', rng: Rng): Float64Array {
  const sessions = mode === 'klatki' ? FRAMES.sessions : FRAMES.single;
  const per = mode === 'klatki' ? FRAMES.perSession : 1;
  const levels = drawSessionFrames(sessions, rng, { zone: 'arena', hardwareShares: HARDWARE_SHARES, sdMs: SESSION_SD, decimals: null, minMs: 0 }).frameMs;
  const out = new Float64Array(sessions * per);
  for (let s = 0; s < sessions; s++) for (let j = 0; j < per; j++) out[s * per + j] = roundTo(levels[s] + rng.normal(0, FRAME_SD), 1);
  return out.sort();
}
