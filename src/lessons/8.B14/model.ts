/**
 * Lekcja 8.B14 „F / Levene’a / Browna–Forsythe’a” — stałe, dane i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (specyfikacja: ręczny rachunek, mediana = średnia); od ziarna zależą tylko symulacje.
 */
import { median } from '../../stats/describe';
import { fQuantile, tQuantile } from '../../stats/dist';
import { fTestVariances, leveneTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { addStutterSessions } from '../../world';

export const BEFORE: readonly number[] = [11.3, 11.7, 12.0, 12.2, 12.4, 12.6, 12.8, 13.0, 13.3, 13.7];
export const AFTER: readonly number[] = [9.4, 10.6, 11.4, 11.9, 12.3, 12.7, 13.1, 13.6, 14.4, 15.6];

export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
/** Typowa błędna odpowiedź w predykcji granicy ilorazu wariancji. */
export const TYPICAL_GUESS = 1.5;

export interface Data {
  before: number[];
  after: number[];
}

export const lessonData = (): Data => ({ before: [...BEFORE], after: [...AFTER] });

// ───────────────────────────── statystyki grupy ─────────────────────────────

export interface GroupStats {
  n: number;
  sum: number;
  mean: number;
  /** Suma kwadratów odchyłek od średniej. */
  ss: number;
  /** Wariancja przez (liczba sesji − 1). */
  variance: number;
  sd: number;
  median: number;
}

export function groupStats(xs: ArrayLike<number>): GroupStats {
  const n = xs.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += xs[i];
  const mean = sum / n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - mean) ** 2;
  const variance = ss / (n - 1);
  return { n, sum, mean, ss, variance, sd: Math.sqrt(variance), median: median(Array.from(xs)) };
}

export const meanOf = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
};

export type Center = 'mean' | 'median';

/** Odległości |wartość − środek grupy|; środek: średnia (Levene) albo mediana (Brown–Forsythe). */
export function deviations(xs: ArrayLike<number>, center: Center): number[] {
  const c = center === 'mean' ? meanOf(xs) : median(Array.from(xs));
  return Array.from(xs, (v) => Math.abs(v - c));
}

/** Środek grupy: średnia albo mediana. */
export const centerOf = (xs: ArrayLike<number>, center: Center): number => (center === 'mean' ? meanOf(xs) : median(Array.from(xs)));

/** Test karty: F dla dwóch wariancji, kierunek „po / przed”. */
export const fTest = (d: Data): TestResult => fTestVariances(d.before, d.after);
/** Levene (średnia) i Brown–Forsythe (mediana) dla dwóch grup. */
export const leveneOf = (d: Data, center: Center): TestResult => leveneTest([d.before, d.after], center);

/** Odległości obu grup (przed, po) od środka. */
export const deviationsOf = (d: Data, center: Center): [number[], number[]] => [deviations(d.before, center), deviations(d.after, center)];

/** Różnica średnich odległości (po − przed) — miara symulacji tasowania. */
export function devGap(d: Data, center: Center): number {
  const [a, b] = deviationsOf(d, center);
  return meanOf(b) - meanOf(a);
}

// ───────────────────────────── szybkie testy do światów ─────────────────────────────

const T_CRIT = new Map<number, number>();
const F_CRIT = new Map<string, [number, number]>();
const tCrit = (df: number): number => {
  let c = T_CRIT.get(df);
  if (c === undefined) T_CRIT.set(df, (c = tQuantile(1 - ALPHA / 2, df)));
  return c;
};
const fBounds = (d1: number, d2: number): [number, number] => {
  const key = `${d1}/${d2}`;
  let c = F_CRIT.get(key);
  if (c === undefined) F_CRIT.set(key, (c = [fQuantile(ALPHA / 2, d1, d2), fQuantile(1 - ALPHA / 2, d1, d2)]));
  return c;
};

const meanSs = (xs: ArrayLike<number>): [number, number] => {
  const m = meanOf(xs);
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return [m, ss];
};

function medianOfCopy(xs: ArrayLike<number>): number {
  const s = Float64Array.from(xs).sort();
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/** Czy test t Studenta na dwóch tablicach odległości daje p < α (odpowiada Levene’owi / Brownowi–Forsythe’owi dla dwóch grup). */
function studentAlarm(da: Float64Array, db: Float64Array): boolean {
  const [ma, sa] = meanSs(da);
  const [mb, sb] = meanSs(db);
  const df = da.length + db.length - 2;
  const pooled = (sa + sb) / df;
  if (!(pooled > 0)) return false;
  const t = (mb - ma) / Math.sqrt(pooled * (1 / da.length + 1 / db.length));
  return Math.abs(t) > tCrit(df);
}

const absAround = (xs: ArrayLike<number>, c: number): Float64Array => Float64Array.from(xs, (v) => Math.abs(v - c));

export interface Alarms {
  f: boolean;
  lev: boolean;
  bf: boolean;
}

export type TestId = 'f' | 'lev' | 'bf';
const ALL_TESTS: readonly TestId[] = ['f', 'lev', 'bf'];

/** Które z wybranych testów rozrzutu (domyślnie wszystkie trzy) ogłasza alarm (p < 5%) na tych dwóch grupach; pozostałe zostają `false`. */
export function alarmsOf(a: ArrayLike<number>, b: ArrayLike<number>, tests: readonly TestId[] = ALL_TESTS): Alarms {
  const out: Alarms = { f: false, lev: false, bf: false };
  const [ma, sa] = meanSs(a);
  if (tests.includes('f')) {
    const [, sb] = meanSs(b);
    const ratio = sb / (b.length - 1) / (sa / (a.length - 1));
    const [lo, hi] = fBounds(b.length - 1, a.length - 1);
    out.f = ratio > hi || ratio < lo;
  }
  if (tests.includes('lev')) out.lev = studentAlarm(absAround(a, ma), absAround(b, meanOf(b)));
  if (tests.includes('bf')) out.bf = studentAlarm(absAround(a, medianOfCopy(a)), absAround(b, medianOfCopy(b)));
  return out;
}

export interface Rates {
  f: number;
  lev: number;
  bf: number;
}

export const emptyRates = (): Rates => ({ f: 0, lev: 0, bf: 0 });
export const addAlarms = (r: Rates, a: Alarms): void => {
  if (a.f) r.f++;
  if (a.lev) r.lev++;
  if (a.bf) r.bf++;
};
export const ratesOf = (r: Rates, worlds: number): Rates => ({ f: r.f / worlds, lev: r.lev / worlds, bf: r.bf / worlds });

// ───────────────────────────── pułapka 1 i zadanie 3: sesje z przycięciami ─────────────────────────────

export const WORLD_N = 30;
export const WORLD_MEAN = 12.5;
export const WORLD_SD = 1;
export const STUTTER_FACTOR = 1.5;
/** Udziały sesji z przycięciami w procentach (suwak pułapki 1 i zadania 3). */
export const STUTTER_PERCENTS = [0, 0.2, 0.5, 1, 2];
export const STUTTER_WORLDS = 3000;
export const STREAM_STUTTER = 5;

/** Sesja z przycięciem: czas × mnożnik, gdy los (liczba z [0, 1)) wypadł poniżej udziału — jak addStutterSessions w trybie „random”. */
export const stutterValue = (v: number, u: number, share: number): number => (u < share ? v * STUTTER_FACTOR : v);

/**
 * Światy bez efektu: 30 + 30 sesji z dzwonu (12,5; 1), część z przycięciami. Wspólne liczby losowe dla wszystkich udziałów
 * (ten sam świat, coraz więcej sesji z przycięciami), więc odsetki rosną z udziałem bez szumu losowania między ustawieniami.
 */
export function stutterWorlds(rng: Rng, worlds: number = STUTTER_WORLDS, percents: readonly number[] = STUTTER_PERCENTS, tests: readonly TestId[] = ALL_TESTS): Rates[] {
  const n = WORLD_N * 2;
  const z = new Float64Array(n);
  const u = new Float64Array(n);
  const x = new Float64Array(n);
  const counts = percents.map(emptyRates);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < n; i++) {
      z[i] = rng.normal();
      u[i] = rng.float();
    }
    percents.forEach((pct, k) => {
      const share = pct / 100;
      for (let i = 0; i < n; i++) x[i] = stutterValue(WORLD_MEAN + WORLD_SD * z[i], u[i], share);
      addAlarms(counts[k], alarmsOf(x.subarray(0, WORLD_N), x.subarray(WORLD_N), tests));
    });
  }
  return counts.map((c) => ratesOf(c, worlds));
}

// ───────────────────────────── pułapka 2: czasy ładowania ─────────────────────────────

export const LOAD_MEDIAN_S = 3;
export const LOAD_SIGMAS = [0.4, 0.6];
export const LOAD_MIN_S = 0.1;
export const LOAD_WORLDS = 1000;
export const STREAM_LOAD = 6;

/** Czas ładowania: log-normalny (mediana 3 s) albo dzwon o tej samej medianie i odchyleniu równym 3 s × σ, obcięty od dołu. */
export function loadingTime(z: number, sigma: number, skewed: boolean): number {
  return skewed ? LOAD_MEDIAN_S * Math.exp(sigma * z) : Math.max(LOAD_MIN_S, LOAD_MEDIAN_S * (1 + sigma * z));
}

export function loadingGroup(n: number, sigma: number, skewed: boolean, rng: Rng): number[] {
  return Array.from({ length: n }, () => loadingTime(rng.normal(), sigma, skewed));
}

/** Światy bez efektu: 30 + 30 czasów ładowania z tego samego rozkładu; odsetki alarmów trzech testów. */
export function loadingWorlds(rng: Rng, sigma: number, skewed: boolean, worlds: number = LOAD_WORLDS): Rates {
  const c = emptyRates();
  const x = new Float64Array(WORLD_N * 2);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < x.length; i++) x[i] = loadingTime(rng.normal(), sigma, skewed);
    addAlarms(c, alarmsOf(x.subarray(0, WORLD_N), x.subarray(WORLD_N)));
  }
  return ratesOf(c, worlds);
}

// ───────────────────────────── piaskownica ─────────────────────────────

export type Shape = 'dzwon' | 'lognormalny' | 'przyciecia';
export const SKEW_SIGMA = 0.6;

/** Szum o średniej 0 i odchyleniu 1: dzwon (σ = 0) albo przesunięty log-normalny z długim prawym ogonem. */
export function standardized(z: number, sigma: number): number {
  if (sigma <= 0) return z;
  const mu = Math.exp((sigma * sigma) / 2);
  const s = Math.sqrt((Math.exp(sigma * sigma) - 1) * Math.exp(sigma * sigma));
  return (Math.exp(sigma * z) - mu) / s;
}

/**
 * Jedna grupa sesji: średnia, odchylenie, kształt; dla „przycięć” część sesji ma czas × mnożnik (addStutterSessions).
 * Losy przycięć idą z osobnego generatora `flagRng`, więc czasy sesji przed przycięciem są te same co przy „dzwonie”
 * (przy udziale 0 dane są identyczne).
 */
export function drawGroup(n: number, mean: number, sd: number, shape: Shape, share: number, rng: Rng, flagRng: Rng): number[] {
  const base = Array.from({ length: n }, () => mean + sd * standardized(rng.normal(), shape === 'lognormalny' ? SKEW_SIGMA : 0));
  if (shape !== 'przyciecia') return base;
  return Array.from(addStutterSessions(base, flagRng, { share, factor: STUTTER_FACTOR, mode: 'random' }).values);
}
