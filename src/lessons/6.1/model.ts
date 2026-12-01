/**
 * Lekcja 6.1 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Populacja: 2 000 sesji Areny z jednego tygodnia. Sprzęt w trybie dokładnych udziałów (500 / 900 / 600),
 * czas klatki sesji = czas strefy dla klasy (zoneFrameMs) + szum sesji z dzwonu (odchylenie 2 ms),
 * zaokrąglony do 0,1 ms. Prawda tej lekcji to liczby policzone z wygenerowanej populacji.
 *
 * Próby: każda z osobnego potomka env.rng(STREAM_SAMPLES).fork(). Każda próba to losowa KOLEJNOŚĆ
 * MAX_N różnych sesji (częściowe tasowanie Fishera–Yatesa z cofnięciem zamian); próba n sesji to pierwsze n
 * z tej kolejki. Pierwsze n z losowej kolejki to zwykła próba bez zwracania, a ten sam stan obsługuje każdą
 * liczebność z suwaka (próba 100 zawiera próbę 25 — histogramy przy różnych n są porównywalne).
 */
import { mean, percentile, sdPopulation, sortedCopy, percentileSorted } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, HARDWARE_SHARES, drawCategories, drawSessionDurations, sessionFramesTruth, zoneFrameMs } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Liczba sesji Areny w tygodniu (populacja). */
export const POP_N = 2000;
/** Czas klatki klasy sprzętu w Arenie: słaby, średni, mocny (ms). */
export const CLASS_MS: readonly number[] = [0, 1, 2].map((k) => zoneFrameMs('arena', k as 0 | 1 | 2));
/** Szum sesji wokół czasu klasy (ms). */
export const SESSION_SD = DEFAULT_BEFORE_AFTER.sessionSdMs;
/** Prawda bez losowania (rachunek z udziałów): średnia 20,05 ms, odchylenie 3,88 ms. */
export const THEORY = sessionFramesTruth({ zone: 'arena', hardwareShares: HARDWARE_SHARES, sdMs: SESSION_SD });
/** Do ilu miejsc zaokrąglamy czas klatki sesji. */
const DECIMALS = 1;

// ───────────────────────────── przebieg ─────────────────────────────

export const STREAM_POP = 0;
export const STREAM_SAMPLES = 1;
/** Liczebność próby w krokach. */
export const SAMPLE_N = 25;
/** Liczebności na suwaku (kwadraty: pierwiastek jest całkowity). */
export const N_VALUES: readonly number[] = [4, 9, 16, 25, 36, 49, 64, 81, 100];
export const MAX_N = 100;
/** Liczba prób w krokach 4–9. */
export const REPS = 1000;
/** Krok 4: tyle pierwszych prób idzie powoli. */
export const SLOW = 20;
/** Krok 7: liczebność z pytania-predykcji. */
export const BIG_N = 100;
/** Oś x wspólna dla trzech warstw (ms) i koszyki histogramów. */
export const AXIS: [number, number] = [10, 32];
export const POP_BIN = 0.5;
export const RESULT_BIN = 0.25;
/** „Środkowe 95%” i krok osi predykcji. */
export const MIDDLE = 95;
/** Krok 9: „prawie zawsze w ±1,5 ms”. */
export const NEAR_MS = 1.5;
/** „95% wyników leży mniej więcej w ±2 odchyleniach” — mnożnik z reguły kciuka (dokładnie 1,96 — lekcja 6.5). */
export const K95 = 2;
/** Krok 8: percentyl. */
export const PCT = 90;

/** Kolejność kroków. Teksty odwołują się do numerów przez stepNo. */
export const STEP_ORDER = ['arena', 'proba', 'trzy', 'tysiac', 'rozklad', 'szerokosc', 'liczebnosc', 'miara', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── populacje ─────────────────────────────

export type PopKind = 'arena' | 'mocny' | 'dlugosc';

export interface Population {
  kind: PopKind;
  values: Float64Array;
  /** Klasa sprzętu (0 słaby, 1 średni, 2 mocny); przy długości sesji — same zera. */
  hw: Uint8Array;
}

const round = (v: number): number => Math.round(v * 10 ** DECIMALS) / 10 ** DECIMALS;

/**
 * Populacja 2 000 sesji. 'arena' — trzy garby sprzętu (tryb dokładnych udziałów); 'mocny' — tylko mocny sprzęt
 * (jeden garb); 'dlugosc' — długość sesji w minutach (logarytmiczno-normalna, długi ogon w prawo).
 */
export function drawPopulation(kind: PopKind, rng: Rng): Population {
  if (kind === 'dlugosc') {
    const d = drawSessionDurations(POP_N, rng);
    return { kind, values: Float64Array.from(d, round), hw: new Uint8Array(POP_N) };
  }
  const hw = kind === 'arena' ? drawCategories('exact', POP_N, HARDWARE_SHARES, rng) : new Uint8Array(POP_N).fill(2);
  const values = new Float64Array(POP_N);
  for (let i = 0; i < POP_N; i++) values[i] = round(CLASS_MS[hw[i]] + rng.normal(0, SESSION_SD));
  return { kind, values, hw };
}

/**
 * `count` prób: każda to losowa kolejka `size` różnych numerów sesji z 0…N−1, z osobnego potomka `parent.fork()`.
 * Częściowe tasowanie Fishera–Yatesa na jednej tablicy numerów, po każdej próbie zamiany są cofane
 * (bez kopiowania tablicy N dla każdej próby). `skip` — tyle pierwszych potomków pomija (dolosowanie).
 */
export function drawOrderedSamples(N: number, size: number, count: number, parent: Rng, skip = 0): Uint16Array {
  return queuesFromSeeds(N, size, forkSeeds(parent, count, skip));
}

const TWO32 = 2 ** 32;

/**
 * Ziarna `count` kolejnych potomków `parent.fork()` (po pominięciu `skip`) — te same liczby, które fork() przekazuje
 * do new Rng(ziarno, 0). Stan lekcji trzyma te ziarna (kilka KB) zamiast całych kolejek sesji.
 */
export function forkSeeds(parent: Rng, count: number, skip = 0): Float64Array {
  for (let s = 0; s < skip; s++) parent.fork();
  const out = new Float64Array(count);
  for (let s = 0; s < count; s++) {
    const hi = parent.next() & 0x1fffff;
    out[s] = hi * TWO32 + parent.next();
  }
  return out;
}

/** Kolejki sesji z ziaren prób (patrz drawOrderedSamples). */
export function queuesFromSeeds(N: number, size: number, seeds: ArrayLike<number>): Uint16Array {
  const count = seeds.length;
  const out = new Uint16Array(count * size);
  const perm = new Uint16Array(N);
  for (let i = 0; i < N; i++) perm[i] = i;
  const swaps = new Uint16Array(size);
  for (let s = 0; s < count; s++) {
    const r = new Rng(seeds[s], 0);
    for (let k = 0; k < size; k++) {
      const j = r.int(k, N - 1);
      swaps[k] = j;
      const t = perm[k];
      perm[k] = perm[j];
      perm[j] = t;
      out[s * size + k] = perm[k];
    }
    for (let k = size - 1; k >= 0; k--) {
      const j = swaps[k];
      const t = perm[k];
      perm[k] = perm[j];
      perm[j] = t;
    }
  }
  return out;
}

// ───────────────────────────── miary ─────────────────────────────

export type Measure = 'mean' | 'median' | 'p90' | 'share';

/** Próg „długiej” sesji dla miary „odsetek” — osobny dla każdej populacji (ok. 12–16% sesji ponad progiem). */
export const SHARE_THRESHOLD: Record<PopKind, number> = { arena: 25, mocny: 18, dlugosc: 30 };

/** Wartość miary z kilku liczb (sesje próby albo cała populacja). */
export function measureOf(xs: ArrayLike<number>, m: Measure, threshold: number): number {
  switch (m) {
    case 'mean':
      return mean(xs);
    case 'median':
      return percentile(xs, 50);
    case 'p90':
      return percentile(xs, PCT);
    case 'share': {
      let k = 0;
      for (let i = 0; i < xs.length; i++) if (xs[i] > threshold) k++;
      return k / xs.length;
    }
  }
}

/** Wartości pierwszych n sesji próby j. */
export function sampleValues(pop: ArrayLike<number>, idx: Uint16Array, size: number, j: number, n: number): Float64Array {
  const out = new Float64Array(n);
  for (let k = 0; k < n; k++) out[k] = pop[idx[j * size + k]];
  return out;
}

/** Wyniki miary z pierwszych `count` prób (każda: pierwsze n sesji kolejki). */
export function resultsOf(pop: ArrayLike<number>, idx: Uint16Array, size: number, count: number, n: number, m: Measure, threshold: number): Float64Array {
  const out = new Float64Array(count);
  for (let j = 0; j < count; j++) out[j] = measureOf(sampleValues(pop, idx, size, j, n), m, threshold);
  return out;
}

/** Odchylenie zbioru wyników (dzielimy przez liczbę wyników, jak w lekcji 1.4 dla całości). */
export const spreadOf = (xs: ArrayLike<number>): number => (xs.length > 0 ? sdPopulation(xs) : 0);

/** Środkowe `share`% wartości: od percentyla (100 − share)/2 do (100 + share)/2. */
export function middleRange(xs: ArrayLike<number>, share: number = MIDDLE): { lo: number; hi: number } {
  const s = sortedCopy(xs);
  return { lo: percentileSorted(s, (100 - share) / 2), hi: percentileSorted(s, (100 + share) / 2) };
}

/** Ile wartości leży w [lo, hi] (włącznie). */
export function countIn(xs: ArrayLike<number>, lo: number, hi: number): number {
  let k = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] >= lo && xs[i] <= hi) k++;
  return k;
}

/** Wartość zaokrąglona do d miejsc — liczba „z ekranu”, żeby rachunki z pokazanych liczb się zgadzały. */
export const shown = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── zadania i pułapki (stałe treści) ─────────────────────────────

/** Zadanie 1: liczebność próby w predykcji. */
export const Z1_N = 9;
/** Zadanie 1: werdykt „trafione” — co najmniej tyle wyników w zakresie i zakres najwyżej tyle razy szerszy od prawdziwego. */
export const Z1_HIT_SHARE = 0.9;
export const Z1_HIT_WIDTH = 1.5;
/** Zadanie 3: odchylenie 1 000 średnich przy 25 sesjach (dane z treści) i nowa liczebność. */
export const Z3 = { sd: 0.78, n0: 25, n1: 100, tol: 0.02 };
/** Zadanie 4: średnia z próby w treści. */
export const Z4_MEAN = 19.4;
/** Zadanie 5: ile średnich, odległość od prawdy (ms) i wymagany odsetek. */
export const Z5 = { reps: 10_000, within: 1, need: 0.95 };
/** Zadanie 2: populacja dziesięć razy większa. */
export const Z2_BIG_POP = 20_000;

/** Ziarno dobrane skryptem (tests/lessons/6.1.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_1 = 17;

/** Średnia i odchylenie populacji wylosowanej w krokach przy ziarnie domyślnym (do przypisów w zadaniach). */
export const DEFAULT_POP = ((): { mean: number; sd: number } => {
  const p = drawPopulation('arena', new Rng(DEFAULT_SEED_6_1, STREAM_POP));
  return { mean: mean(p.values), sd: spreadOf(p.values) };
})();
