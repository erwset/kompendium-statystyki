/**
 * Lekcja 3.16 — model: stałe, losowanie sesji, cztery miary (wynik z, suma kwadratów, t, F),
 * ich rachunki teoretyczne i koszyki histogramu. Bez tekstów (teksty: scene.ts i lesson.ts).
 *
 * Świat: średni czas klatki sesji w Holu (sprzęt średni) ma rozkład normalny, średnia = BASE_FRAME_MS,
 * odchylenie między sesjami = SIGMA. „Nic się nie zmieniło” = sesje po poprawce z tego samego dzwonu.
 */
import { chi2Cdf, chi2Quantile, chi2QuantileUpper, fQuantileUpper, fSf, tQuantile, tSf } from '../../stats/dist';
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS } from '../../world';

export const MU = BASE_FRAME_MS;
export const SIGMA = 1.5;
/** Sesji w pytaniu lekcji. */
export const N5 = 5;
/** Powtórzeń „N sesji” w krokach. */
export const REPS = 10_000;
/** Granica z dzwonu standardowego (zaokrąglona tak, jak w tablicach). */
export const Z_LIMIT = 1.96;
/** Pierwsze powtórzenia pokazane po kolei na taśmie; po nich histogram rośnie szybko. */
export const SLOW_REPS = 6;
export const SHOW_REP = SLOW_REPS - 1;
export const K_MAX = 30;
export const K_DEFAULT = N5;
export const K_SLIDER = { min: 1, max: K_MAX, step: 1 };
export const N_DEFAULT = 10;
export const N_SLIDER = { min: 3, max: 100, step: 1 };
/** Sesji w każdej z dwóch grup w kroku F. */
export const F_N = 10;
/** „Mniej niż połowa prawdziwego odchylenia”. */
export const HALF = 0.5;
export const FACTOR_TWO = 2;
export const LOG_SIGMA = 0.8;
export const DEFAULT_SEED_X = 7;

export const STEP_ORDER = ['z', 'chi2', 't', 'swobody', 'f', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const STREAM = { sesje: 1, dodatkowe: 2, grupaA: 3, grupaB: 4, krok4: 5, zadanie: 6, pulapka1: 7, pulapka2: 8, piaskownica: 1, piaskownicaB: 4 } as const;

// ───────────────────────────── dane ─────────────────────────────

export type Kind = 'normalne' | 'lognormalne';
const LN_MEAN = Math.exp((LOG_SIGMA * LOG_SIGMA) / 2);
const LN_SD = Math.sqrt((Math.exp(LOG_SIGMA * LOG_SIGMA) - 1) * Math.exp(LOG_SIGMA * LOG_SIGMA));

/**
 * `count` wartości o PRAWDZIWEJ średniej `mu` i PRAWDZIWYM odchyleniu `sd`.
 * Normalne: dzwon. Log-normalne (σ = LOG_SIGMA w skali logarytmu): skośne, przesunięte i przeskalowane tak, żeby miały tę samą średnią i odchylenie.
 */
export function drawData(rng: Rng, count: number, mu: number, sd: number, kind: Kind = 'normalne'): Float64Array {
  const out = new Float64Array(count);
  if (kind === 'normalne') for (let i = 0; i < count; i++) out[i] = rng.normal(mu, sd);
  else for (let i = 0; i < count; i++) out[i] = mu + (sd * (Math.exp(LOG_SIGMA * rng.normal()) - LN_MEAN)) / LN_SD;
  return out;
}

/** Średnia i odchylenie z próby (przez liczba − 1) każdego powtórzenia; dane wierszami po `n`. */
export interface Rows {
  n: number;
  reps: number;
  mean: Float64Array;
  sd: Float64Array;
}
export function rowStats(x: ArrayLike<number>, reps: number, n: number): Rows {
  const mean = new Float64Array(reps);
  const sd = new Float64Array(reps);
  for (let r = 0; r < reps; r++) {
    let s = 0;
    for (let j = 0; j < n; j++) s += x[r * n + j];
    const m = s / n;
    let q = 0;
    for (let j = 0; j < n; j++) q += (x[r * n + j] - m) ** 2;
    mean[r] = m;
    sd[r] = n > 1 ? Math.sqrt(q / (n - 1)) : 0;
  }
  return { n, reps, mean, sd };
}

/** Wynik z średniej przy ZNANYM odchyleniu: (średnia − norma) / (odchylenie / pierwiastek z liczby sesji). */
export function zValues(r: Rows, mu: number, sigma: number): Float64Array {
  return r.mean.map((m) => (m - mu) / (sigma / Math.sqrt(r.n)));
}
/** t: to samo, ale z odchyleniem z próby. */
export function tValues(r: Rows, mu: number): Float64Array {
  return r.mean.map((m, i) => (m - mu) / (r.sd[i] / Math.sqrt(r.n)));
}
/** Suma kwadratów wyników z liczonych od średniej z próby: (liczba − 1) × wariancja z próby / prawdziwa wariancja. */
export function chiValues(r: Rows, sigma: number): Float64Array {
  return r.sd.map((s) => ((r.n - 1) * s * s) / (sigma * sigma));
}
/** F: wariancja z próby A / wariancja z próby B. */
export function fValues(a: Rows, b: Rows): Float64Array {
  return a.sd.map((s, i) => (s * s) / (b.sd[i] * b.sd[i]));
}

/** Wynik z (ze znanym odchyleniem), suma kwadratów od normy: kolumny wiersza `r` w macierzy `z` o K_MAX kolumnach, pierwsze k. */
export function sumSquares(zs: ArrayLike<number>, reps: number, k: number, width = K_MAX): Float64Array {
  const out = new Float64Array(reps);
  for (let r = 0; r < reps; r++) {
    let q = 0;
    for (let j = 0; j < k; j++) q += zs[r * width + j] ** 2;
    out[r] = q;
  }
  return out;
}

export const countAbs = (v: ArrayLike<number>, limit: number): number => {
  let c = 0;
  for (let i = 0; i < v.length; i++) if (Math.abs(v[i]) > limit) c++;
  return c;
};
export const countAbove = (v: ArrayLike<number>, limit: number): number => {
  let c = 0;
  for (let i = 0; i < v.length; i++) if (v[i] > limit) c++;
  return c;
};
export const countBelow = (v: ArrayLike<number>, limit: number): number => {
  let c = 0;
  for (let i = 0; i < v.length; i++) if (v[i] < limit) c++;
  return c;
};
/** Powtórzenia, w których jedna wariancja jest co najmniej `factor` razy większa od drugiej (w którąkolwiek stronę). */
export const countRatioBeyond = (f: ArrayLike<number>, factor: number): number => {
  let c = 0;
  for (let i = 0; i < f.length; i++) if (f[i] >= factor || f[i] <= 1 / factor) c++;
  return c;
};
export const meanOf = (v: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i];
  return s / v.length;
};
/** Odchylenie wartości w tablicy, przez liczba − 1 (to samo, co robi się z próbą). */
export const sdOf = (v: ArrayLike<number>): number => {
  const m = meanOf(v);
  let q = 0;
  for (let i = 0; i < v.length; i++) q += (v[i] - m) ** 2;
  return Math.sqrt(q / (v.length - 1));
};

// ───────────────────────────── rachunki teoretyczne ─────────────────────────────

export interface TTheory {
  df: number;
  /** Granica, za którą (po obu stronach razem) jest 5%. */
  limit: number;
  /** Szansa |t| > 1,96. */
  outside: number;
  /** Odchylenie t; NaN, gdy nie istnieje (df ≤ 2). */
  sd: number;
}
/** Pamięć podręczna rachunków teoretycznych: kwantyle liczone iteracyjnie są drogie, a klatki animacji pytają o nie wiele razy. */
const THEORY_CACHE = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  if (!THEORY_CACHE.has(key)) THEORY_CACHE.set(key, Object.freeze(make()));
  return THEORY_CACHE.get(key) as T;
}
export const tTheory = (df: number): TTheory =>
  cached(`t${df}`, () => ({
    df,
    limit: tQuantile(0.975, df),
    outside: 2 * tSf(Z_LIMIT, df),
    sd: df > 2 ? Math.sqrt(df / (df - 2)) : NaN,
  }));
export interface ChiTheory {
  df: number;
  mean: number;
  sd: number;
  /** Granica, powyżej której jest 5%. */
  limit: number;
}
export const chiTheory = (df: number): ChiTheory => cached(`chi${df}`, () => ({ df, mean: df, sd: Math.sqrt(2 * df), limit: chi2QuantileUpper(0.05, df) }));
export interface FTheory {
  d1: number;
  d2: number;
  limit: number;
  mean: number;
  sd: number;
  /** Szansa, że jedna wariancja jest co najmniej FACTOR_TWO razy większa od drugiej, w którąkolwiek stronę. */
  twice: number;
}
export const fTheory = (d1: number, d2: number): FTheory =>
  cached(`f${d1}/${d2}`, () => ({
    d1,
    d2,
    limit: fQuantileUpper(0.05, d1, d2),
    mean: d2 > 2 ? d2 / (d2 - 2) : NaN,
    sd: d2 > 4 ? Math.sqrt((2 * d2 * d2 * (d1 + d2 - 2)) / (d1 * (d2 - 2) * (d2 - 2) * (d2 - 4))) : NaN,
    twice: 2 * fSf(FACTOR_TWO, d1, d2),
  }));
/** Szansa, że odchylenie z n sesji jest mniejsze niż `h` prawdziwego: P(chi-kwadrat(n − 1) < (n − 1) h²). */
export const smallSdShare = (n: number, h: number): number => chi2Cdf((n - 1) * h * h, n - 1);
/** Środkowe 90% odchyleń z n sesji, jako ułamek prawdziwego odchylenia. */
export const sdRange90 = (n: number): [number, number] => [Math.sqrt(chi2Quantile(0.05, n - 1) / (n - 1)), Math.sqrt(chi2Quantile(0.95, n - 1) / (n - 1))];

/** Najmniejsza liczba sesji z podanego zakresu, przy której granica 95% rozkładu t jest poniżej `bound`. */
export function smallestSessions(bound: number, lo = N_SLIDER.min, hi = N_SLIDER.max): number {
  for (let n = lo; n <= hi; n++) if (tQuantile(0.975, n - 1) < bound) return n;
  return hi;
}

// ───────────────────────────── koszyki ─────────────────────────────

/** Brzegi koszyków od `lo` do `hi` co `w`, plus dodatkowe cięcia (granice kolorowania) wewnątrz zakresu. */
export function edgesOf(lo: number, hi: number, w: number, cuts: readonly number[] = []): number[] {
  const out: number[] = [];
  const bins = Math.round((hi - lo) / w);
  for (let i = 0; i <= bins; i++) out.push(lo + i * w);
  for (const c of cuts) if (c > lo + 1e-9 && c < hi - 1e-9 && !out.some((e) => Math.abs(e - c) < 1e-9)) out.push(c);
  return out.sort((a, b) => a - b);
}

/**
 * Liczebności pierwszych `upTo` wartości w koszykach o brzegach `edges`. Wartości poza zakresem trafiają do koszyka skrajnego
 * (`collect`) albo są pomijane.
 */
export function histCounts(v: ArrayLike<number>, upTo: number, edges: readonly number[], collect: boolean): number[] {
  const bins = edges.length - 1;
  const out = new Array<number>(bins).fill(0);
  const lo = edges[0];
  const hi = edges[bins];
  const n = Math.min(upTo, v.length);
  for (let i = 0; i < n; i++) {
    const x = v[i];
    if (!collect && (x < lo || x >= hi)) continue;
    if (x <= lo) {
      out[0]++;
      continue;
    }
    if (x >= hi) {
      out[bins - 1]++;
      continue;
    }
    let a = 0;
    let b = bins - 1;
    while (a < b) {
      const mid = (a + b + 1) >> 1;
      if (edges[mid] <= x) a = mid;
      else b = mid - 1;
    }
    out[a]++;
  }
  return out;
}

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/** Zakres i szerokość koszyka histogramu chi-kwadrat o `k` stopniach (bez skrajnych ogonów). */
export function chiDomain(k: number): { lo: number; hi: number; w: number } {
  return cached(`dom${k}`, () => chiDomainRaw(k));
}
function chiDomainRaw(k: number): { lo: number; hi: number; w: number } {
  const hiQ = chi2Quantile(0.998, k);
  const loQ = chi2Quantile(0.002, k);
  const w = [0.25, 0.5, 1, 1.5, 2, 3].find((x) => hiQ / x <= 44) ?? 3;
  return { lo: k <= 10 ? 0 : Math.floor(loQ / w) * w, hi: Math.ceil(hiQ / w) * w, w };
}

// ───────────────────────────── symulacja piaskownicy i pułapek ─────────────────────────────

export type Measure = 'z' | 'chi2' | 't' | 'f';
/** Górna granica liczby wylosowanych sesji w jednej symulacji (żeby suwaki nie zamrażały strony). */
export const MAX_CELLS = 1_200_000;
export const SANDBOX = { n: N5, sigma: SIGMA, nB: F_N, reps: REPS, repsMin: 1000, repsMax: 50_000, nMin: 2, nMax: 100, sigmaMin: 0.5, sigmaMax: 4 };

export interface Sim {
  measure: Measure;
  kind: Kind;
  n: number;
  nB: number;
  /** Ile powtórzeń naprawdę policzono (może być mniej niż żądano). */
  reps: number;
  wanted: number;
  values: Float64Array;
}

/** `reps` powtórzeń miary: z, suma kwadratów (od średniej z próby), t albo F. Dane grupy A ze strumienia `sesje`, grupy B z `piaskownicaB`. */
export function simulate(env: Env, measure: Measure, kind: Kind, n: number, nB: number, sigma: number, wanted: number, stream: number = STREAM.sesje): Sim {
  const per = measure === 'f' ? n + nB : n;
  const reps = Math.max(1, Math.min(wanted, Math.floor(MAX_CELLS / per)));
  const a = rowStats(drawData(env.rng(stream), reps * n, MU, sigma, kind), reps, n);
  let values: Float64Array;
  if (measure === 'z') values = zValues(a, MU, sigma);
  else if (measure === 'chi2') values = chiValues(a, sigma);
  else if (measure === 't') values = tValues(a, MU);
  else values = fValues(a, rowStats(drawData(env.rng(STREAM.piaskownicaB), reps * nB, MU, sigma, kind), reps, nB));
  return { measure, kind, n, nB, reps, wanted, values };
}

/** Pułapka 1: 10 sesji, dane log-normalne (σ = LOG_SIGMA), granica z tablicy t. Liczby z symulacji 400 000 powtórzeń (Python). */
export const TRAP1 = { n: 10, nBig: 30, lognormalAlarm: 0.123, lognormalAlarmBig: 0.09 };
/** Pułapka 2: 8 sesji, 400 klatek. */
export const TRAP2 = { sessions: 8, rows: 400, repsT: REPS };
/** Szansa fałszywego alarmu, gdy t z `df` stopni swobody porównujemy z granicą dla innej liczby stopni `dfUsed`. */
export const alarmWithLimitOf = (df: number, dfUsed: number): number => 2 * tSf(tQuantile(0.975, dfUsed), df);
