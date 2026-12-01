/**
 * Lekcja 6.8 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Próba: 40 długości sesji Tarasu (logarytmiczno-normalne, mediana 12 min, rozrzut w skali log 0,9 —
 * DEFAULT_BEFORE_AFTER), zaokrąglone do 0,1 min, ze strumienia env.rng(STREAM_SAMPLE).
 * Losowania bootstrapu: numery sesji 0…n−1 ze zwracaniem, porcjami po CHUNK losowań; każda porcja z osobnego
 * potomka env.rng(STREAM_BOOT).fork(). Ten sam ciąg co `resample` z src/stats/estimate.ts (rng.int(0, n − 1)).
 * Maszyna z lekcji 6.1 (krok 7, „sprawdzian z prawdą”): nowe próby z prawdziwego rozkładu, porcjami z potomków
 * env.rng(STREAM_TRUTH).fork().
 */
import { mean, percentile, sd, sortedCopy } from '../../stats/describe';
import { resample, sampleMedian, samplePercentile } from '../../stats/estimate';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, drawSessionDurations, meanDuration } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Prawdziwa mediana długości sesji (min) i rozrzut w skali logarytmicznej. */
export const TRUE_MEDIAN = DEFAULT_BEFORE_AFTER.durationMedianMin;
export const SIGMA = DEFAULT_BEFORE_AFTER.durationSigma;
/** Próg „długiej” sesji (min) dla miary „odsetek”. */
export const LONG_MIN = 30;
/** Percentyl w mierze „p90”. */
export const PCT = 90;
/** Do ilu miejsc zaokrąglamy długość sesji. */
const DECIMALS = 1;

// ───────────────────────────── przebieg ─────────────────────────────

export const STREAM_SAMPLE = 1;
export const STREAM_BOOT = 2;
export const STREAM_TRUTH = 3;
/** Liczba sesji w próbie Tarasu. */
export const N = 40;
/** Liczebności na suwaku piaskownicy. */
export const N_VALUES: readonly number[] = [10, 20, 40, 80, 160, 320];
/** Liczba losowań bootstrapu w krokach. */
export const B = 10_000;
export const B_VALUES: readonly number[] = [100, 1000, 10_000];
/** Losowań w jednej porcji (jeden potomek strumienia). */
export const CHUNK = 1000;
/** Krok 5: tyle pierwszych losowań idzie powoli. */
export const SLOW = 20;
/** Poziom przedziału (%) i poziomy na suwaku. */
export const LEVEL = 95;
export const LEVELS: readonly number[] = [90, 95, 99];
/** Próba w zadaniu-predykcji (ile razy węższy przedział). */
export const BIG_N = 160;
/**
 * Krok 7: typowy zakres ilorazu „odchylenie z bootstrapu / prawdziwe odchylenie” między próbami
 * (na 60 ziarnach ok. 88% w tym zakresie; test: tests/lessons/6.8.test.ts).
 */
export const RATIO_TYPICAL: [number, number] = [0.6, 1.6];

export const STEP_ORDER = ['proba', 'pomysl', 'jedno', 'odloz', 'tysiace', 'przedzial', 'prawda', 'miara', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── prawda (bez losowania) ─────────────────────────────

/** Prawdziwe wartości miar w populacji: mediana, p90, odsetek > 30 min (%), średnia. */
export const TRUTH = {
  median: TRUE_MEDIAN,
  p90: TRUE_MEDIAN * Math.exp(SIGMA * 1.2815515655446004),
  share: 100 * (1 - normalCdf(Math.log(LONG_MIN / TRUE_MEDIAN) / SIGMA)),
  mean: meanDuration(TRUE_MEDIAN, SIGMA),
  sd: meanDuration(TRUE_MEDIAN, SIGMA) * Math.sqrt(Math.exp(SIGMA * SIGMA) - 1),
} as const;

/** Szansa, że dana sesja nie trafi ani razu do losowania n z n ze zwracaniem: (1 − 1/n)^n. */
export const missChance = (n: number): number => (1 - 1 / n) ** n;
/** Średnia liczba różnych sesji w jednym losowaniu: n × (1 − szansa pominięcia). */
export const expectedDistinct = (n: number): number => n * (1 - missChance(n));

// ───────────────────────────── miary ─────────────────────────────

export type Measure = 'median' | 'p90' | 'share' | 'mean' | 'sd';
export const STEP_MEASURES: readonly Measure[] = ['median', 'p90', 'share', 'mean'];
export const ALL_MEASURES: readonly Measure[] = ['median', 'p90', 'mean', 'share', 'sd'];

/** Miara z wartości (nie zmienia tablicy). Odsetek — w procentach. */
export function measureOf(xs: ArrayLike<number>, m: Measure): number {
  switch (m) {
    case 'median':
      return percentile(xs, 50);
    case 'p90':
      return percentile(xs, PCT);
    case 'mean':
      return mean(xs);
    case 'sd':
      return xs.length > 1 ? sd(xs) : 0;
    case 'share': {
      let k = 0;
      for (let i = 0; i < xs.length; i++) if (xs[i] > LONG_MIN) k++;
      return (100 * k) / xs.length;
    }
  }
}

const P90 = samplePercentile(PCT);

/** Miara z tablicy roboczej (wolno ją przestawiać) — szybka wersja do pętli bootstrapu. */
export function measureWork(work: Float64Array, m: Measure): number {
  if (m === 'median') return sampleMedian(work);
  if (m === 'p90') return P90(work);
  return measureOf(work, m);
}

// ───────────────────────────── losowanie ─────────────────────────────

const round = (v: number): number => Math.round(v * 10 ** DECIMALS) / 10 ** DECIMALS;

/** n długości sesji (min), zaokrąglonych do 0,1 min. */
export function drawSample(n: number, rng: Rng): Float64Array {
  return Float64Array.from(drawSessionDurations(n, rng), round);
}

/**
 * Numery sesji (0…n−1) dla `count` losowań po n: porcjami po CHUNK, każda porcja z `parent.fork()`.
 * Ze zwracaniem — rng.int(0, n − 1) n razy (ten sam ciąg co `resample`); bez zwracania — losowa kolejność n sesji.
 */
export function drawIndices(n: number, count: number, parent: Rng, replace = true): Uint16Array {
  const out = new Uint16Array(count * n);
  let r = parent;
  for (let j = 0; j < count; j++) {
    if (j % CHUNK === 0) r = parent.fork();
    const o = j * n;
    if (replace) for (let k = 0; k < n; k++) out[o + k] = r.int(0, n - 1);
    else {
      for (let k = 0; k < n; k++) out[o + k] = k;
      for (let k = n - 1; k > 0; k--) {
        const i = r.int(0, k);
        const t = out[o + k];
        out[o + k] = out[o + i];
        out[o + i] = t;
      }
    }
  }
  return out;
}

/** Wyniki miary z losowań zapisanych w `idx` (po n numerów na losowanie). */
export function resultsFromIndices(sample: ArrayLike<number>, idx: Uint16Array, m: Measure): Float64Array {
  const n = sample.length;
  const count = idx.length / n;
  const out = new Float64Array(count);
  const work = new Float64Array(n);
  for (let j = 0; j < count; j++) {
    for (let k = 0; k < n; k++) work[k] = sample[idx[j * n + k]];
    out[j] = measureWork(work, m);
  }
  return out;
}

/**
 * Wyniki miary z `count` losowań, bez zapamiętywania numerów (piaskownica, pułapki): ten sam ciąg co drawIndices.
 * `skip` — tyle pierwszych losowań pominąć (dolosowanie porcjami w akcji; skip musi być wielokrotnością CHUNK).
 */
export function bootResults(sample: ArrayLike<number>, m: Measure, count: number, parent: Rng, replace = true, skip = 0): Float64Array {
  const n = sample.length;
  const out = new Float64Array(count);
  if (!replace) return out.fill(measureOf(sample, m));
  for (let c = 0; c < skip / CHUNK; c++) parent.fork();
  const work = new Float64Array(n);
  let r = parent;
  for (let j = 0; j < count; j++) {
    if (j % CHUNK === 0) r = parent.fork();
    out[j] = measureWork(resample(sample, r, work), m);
  }
  return out;
}

/** Maszyna z lekcji 6.1: miara z `count` nowych prób po n sesji z prawdziwego rozkładu (porcje z potomków `parent`). */
export function truthMachine(n: number, m: Measure, count: number, parent: Rng): Float64Array {
  const out = new Float64Array(count);
  let r = parent;
  for (let j = 0; j < count; j++) {
    if (j % CHUNK === 0) r = parent.fork();
    out[j] = measureWork(drawSample(n, r), m);
  }
  return out;
}

// ───────────────────────────── przedział i opis wyników ─────────────────────────────

/** Numery (od 1) wyników na granicach: zaokrąglone (1 − poziom)/2 × B i (1 + poziom)/2 × B. */
export function cutRanks(count: number, level: number = LEVEL): { lo: number; hi: number } {
  const a = (100 - level) / 200;
  return { lo: Math.max(1, Math.round(a * count)), hi: Math.min(count, Math.round((1 - a) * count)) };
}

/** Przedział percentylowy: wynik nr lo i nr hi po posortowaniu (bez interpolacji — tak jak w zapisie słownym). */
export function percentileInterval(results: ArrayLike<number>, level: number = LEVEL): { lo: number; hi: number; loRank: number; hiRank: number } {
  const s = sortedCopy(results);
  const r = cutRanks(s.length, level);
  return { lo: s[r.lo - 1], hi: s[r.hi - 1], loRank: r.lo, hiRank: r.hi };
}

/** Odchylenie wyników (dzielimy przez liczbę wyników − 1, jak `bootstrap` w estimate.ts). */
export const spreadOf = (xs: ArrayLike<number>): number => (xs.length > 1 ? sd(xs) : 0);

/** Ile różnych numerów w losowaniu j. */
export function distinctIn(idx: Uint16Array, n: number, j: number): number {
  return new Set(idx.subarray(j * n, (j + 1) * n)).size;
}

/** Ile razy każda sesja trafiła do losowania j. */
export function hitsIn(idx: Uint16Array, n: number, j: number): Uint16Array {
  const out = new Uint16Array(n);
  for (let k = 0; k < n; k++) out[idx[j * n + k]]++;
  return out;
}

/** Wartości losowania j. */
export function drawValues(sample: ArrayLike<number>, idx: Uint16Array, j: number): Float64Array {
  const n = sample.length;
  const out = new Float64Array(n);
  for (let k = 0; k < n; k++) out[k] = sample[idx[j * n + k]];
  return out;
}

/**
 * Pamięć podręczna wyniku czystej funkcji (klucz → wartość; klucz zawiera ziarno i ustawienia), najwyżej `max` wpisów.
 * Losowania bootstrapu są drogie, a stan liczony jest od nowa przy każdym kroku wstecz i każdej zmianie suwaka.
 */
export function memo<V>(cache: Map<string, V>, key: string, make: () => V, max = 12): V {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const v = make();
  cache.set(key, v);
  if (cache.size > max) cache.delete(cache.keys().next().value as string);
  return v;
}

/** Wartość zaokrąglona do d miejsc — liczba „z ekranu”, żeby rachunki z pokazanych liczb się zgadzały. */
export const shown = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── zadania (stałe treści) ─────────────────────────────

/** Zadanie 2: mała próba 7 sesji i numery wskazane przez generator. */
export const Z2 = { data: [4, 7, 9, 12, 15, 22, 41], picks: [3, 7, 3, 1, 5, 6, 2], draws: 2000, lo: 7, hi: 15 } as const;
/** Zadanie 3: werdykt „trafione” dla ilorazu szerokości. */
export const Z3_HIT: [number, number] = [1.6, 2.6];
/** Zadanie 4: odchylenie wyników z treści (min). */
export const Z4_SD = 2.3;
/** Zadanie 5: liczba sesji w błędnym losowaniu. */
export const Z5_SMALL = 10;
/** Pułapka 3: mała próba. */
export const T3_N = 10;
/** Pułapka 3 i akcja „100 prób z prawdy”: ile prób i ile losowań bootstrapu na próbę. */
export const COVER_TRIES = 100;
export const COVER_B = 1000;
