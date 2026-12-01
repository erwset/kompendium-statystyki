/**
 * Lekcja 8.E4 „Testy Shapiro–Wilka i Lillieforsa” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Zestaw A (stały): 25 sesji Galerii z mieszanką sprzętu. Zestaw B (z ziarna): 5 000 sesji log-normalnych.
 * Świat Lillieforsa (symulacja D dla n sesji z dzwonu) nie zależy od ziarna lekcji: stały strumień, liczony raz.
 */
import { normalQuantile, tQuantile } from '../../stats/dist';
import { mean, pearson, sd, skewness } from '../../stats/describe';
import { kolmogorovExactCdf, kolmogorovSf, ksOneSample, lillieforsTest, shapiroWilk } from '../../stats/htest';
import { erfc } from '../../stats/special';
import { Rng } from '../../stats/rng';

export const A_SESSIONS: readonly number[] = [
  14.3, 14.7, 15.2, 15.2, 15.3, 15.4, 16.0, 16.1, 16.3, 16.3, 16.4, 16.5, 16.7, 16.8, 16.9, 17.3, 17.4, 17.5, 17.6, 17.8, 19.5, 20.3, 20.4, 20.8, 20.8,
];
export const N_A = A_SESSIONS.length;
/** Pięć najwolniejszych sesji zestawu A to słaby sprzęt. */
export const WEAK_COUNT = 5;
export const ALPHA = 0.05;

export const N_B = 5000;
export const BASE_MS = 16.5;
export const LOG_SD_B = 0.1;
export const STREAM_B = 5;
export const SW_RESAMPLES = 2000;
/** Granica 5% Lillieforsa dla 25 wartości z tablicy Lillieforsa (1967); symulacja w tym pliku daje to samo z dokładnością do 0,003. */
export const LILLIEFORS_TABLE_25 = 0.173;
/** p Lillieforsa zestawu A z symulacji 20 000 zestawów (do tekstów statycznych; test lekcji sprawdza zgodność z lillieforsWorld). */
export const A_LILLIEFORS_P = 0.11;
/** Strumienie losowe piaskownicy i pułapek (dane kroków: STREAM_B). */
export const STREAM_SANDBOX = 21;
export const STREAM_TRIALS = 22;
export const STREAM_TRAP1 = 31;
export const STREAM_TRAP2_TRIALS = 32;

export interface Data {
  a: number[];
  b: number[];
}

/** Sesje: średni czas klatki = baza × e^(szum o odchyleniu logSd) — log-normalne, lekko prawoskośne. */
export function drawSessions(rng: Rng, n: number, baseMs: number, logSd: number): number[] {
  return Array.from({ length: n }, () => baseMs * Math.exp(logSd * rng.normal()));
}

export function lessonData(rng: Rng): Data {
  return { a: [...A_SESSIONS], b: drawSessions(rng, N_B, BASE_MS, LOG_SD_B) };
}

export const sortedOf = (xs: ArrayLike<number>): Float64Array => Float64Array.from(xs).sort();

// ───────────────────────────── wykres kwantyl–kwantyl i Shapiro–Wilk ─────────────────────────────

/** Położenie i-tej z n wartości w idealnym dzwonie: kwantyl dzwonu na (i − QQ_SHIFT) / (n + QQ_EXTRA). */
export const QQ_SHIFT = 0.375;
export const QQ_EXTRA = 0.25;
const POSITIONS = new Map<number, Float64Array>();
/** Położenia i-tej wartości w idealnym dzwonie: kwantyl normalny na (i − 0,375) / (n + 0,25). */
export function positions(n: number): Float64Array {
  let z = POSITIONS.get(n);
  if (!z) {
    z = Float64Array.from({ length: n }, (_, i) => normalQuantile((i + 1 - QQ_SHIFT) / (n + QQ_EXTRA)));
    POSITIONS.set(n, z);
  }
  return z;
}

export interface SetStats {
  n: number;
  mean: number;
  sd: number;
  skew: number;
  /** kwadrat korelacji punktów wykresu kwantyl–kwantyl */
  r2: number;
  W: number;
  p: number;
}

const STATS = new WeakMap<ArrayLike<number>, SetStats>();
export function setStats(xs: ArrayLike<number>): SetStats {
  let s = STATS.get(xs);
  if (!s) {
    const sorted = sortedOf(xs);
    const sw = shapiroWilk(sorted);
    s = { n: sorted.length, mean: mean(sorted), sd: sd(sorted, 1), skew: skewness(sorted), r2: pearson(positions(sorted.length), sorted) ** 2, W: sw.statistic, p: sw.pValue };
    STATS.set(xs, s);
  }
  return s;
}

const SQRT_2PI = Math.sqrt(2 * Math.PI);
/** Przybliżenie Roystona: ln(1 − W) ma w przybliżeniu rozkład normalny; średnia i odchylenie zależą od ln n (n od 12 do 5 000). */
export function roystonMu(n: number): number {
  const l = Math.log(n);
  return -1.5861 - 0.31082 * l - 0.083751 * l * l + 0.0038915 * l ** 3;
}
export function roystonSigma(n: number): number {
  const l = Math.log(n);
  return Math.exp(-0.4803 - 0.082676 * l + 0.0030302 * l * l);
}
/** Gęstość W w świecie bez efektu (dane z idealnego dzwonu), n sesji. */
export function wNullPdf(w: number, n: number): number {
  if (!(w > 0 && w < 1)) return 0;
  const s = roystonSigma(n);
  const z = (Math.log(1 - w) - roystonMu(n)) / s;
  return Math.exp(-0.5 * z * z) / (SQRT_2PI * s * (1 - w));
}

/** Mediana W w świecie bez efektu (dane z idealnego dzwonu), n sesji. */
export const wMedian = (n: number): number => 1 - Math.exp(roystonMu(n));
/** Granica odrzucenia: W poniżej niej zdarza się w `alpha` zestawów z idealnego dzwonu (z tego samego przybliżenia co wartość p). */
export const wLimit = (n: number, alpha: number = ALPHA): number => 1 - Math.exp(roystonMu(n) + normalQuantile(1 - alpha) * roystonSigma(n));

/** Jedno losowanie symulacji Shapiro–Wilka: W dla n sesji z idealnego dzwonu. */
export function shapiroDraw(n: number): (rng: Rng) => number {
  const buf = new Float64Array(n);
  return (rng) => {
    for (let i = 0; i < n; i++) buf[i] = rng.normal();
    return shapiroWilk(buf).statistic;
  };
}

// ───────────────────────────── Lilliefors ─────────────────────────────

export interface Lill {
  mean: number;
  sd: number;
  D: number;
  /** wartość x, przy której odstęp jest największy */
  at: number;
  /** wysokość schodka i krzywej w tym punkcie (po stronie, gdzie odstęp jest największy) */
  stair: number;
  curve: number;
  n: number;
}

/** Lilliefors „ręcznie”: krzywa normalna o średniej i odchyleniu (przez n − 1) z tych samych danych; największy odstęp schodków od krzywej. */
export function lilliefors(xs: ArrayLike<number>): Lill {
  const x = sortedOf(xs);
  const n = x.length;
  const m = mean(x);
  const s = sd(x, 1);
  let best: Lill = { mean: m, sd: s, D: -1, at: x[0], stair: 0, curve: 0, n };
  for (let i = 0; i < n; i++) {
    const F = 0.5 * erfc(-(x[i] - m) / s / Math.SQRT2);
    const up = (i + 1) / n - F;
    const down = F - i / n;
    if (up > best.D) best = { ...best, D: up, at: x[i], stair: (i + 1) / n, curve: F };
    if (down > best.D) best = { ...best, D: down, at: x[i], stair: i / n, curve: F };
  }
  return best;
}

/** Wartość krzywej normalnej o danej średniej i odchyleniu w punkcie x. */
export const normalCurve = (x: number, m: number, s: number): number => 0.5 * erfc(-(x - m) / s / Math.SQRT2);

/** D do gęstej symulacji: standaryzacja średnią i odchyleniem z próby (fitted) albo krzywa standardowa „z góry”. */
function dOfSorted(sorted: Float64Array, fitted: boolean): number {
  const n = sorted.length;
  let m = 0;
  let s = 1;
  if (fitted) {
    for (let i = 0; i < n; i++) m += sorted[i];
    m /= n;
    let ss = 0;
    for (let i = 0; i < n; i++) ss += (sorted[i] - m) ** 2;
    s = Math.sqrt(ss / (n - 1));
  }
  let D = 0;
  for (let i = 0; i < n; i++) {
    const F = 0.5 * erfc(-(sorted[i] - m) / s / Math.SQRT2);
    D = Math.max(D, (i + 1) / n - F, F - i / n);
  }
  return D;
}

export interface LillWorld {
  n: number;
  /** D z krzywą dopasowaną do każdej próby (posortowane rosnąco) */
  fitted: Float64Array;
  /** D z krzywą ustaloną z góry (te same próby; posortowane) */
  fixed: Float64Array;
  /** te same wartości w kolejności losowania (do histogramu narastającego) */
  fittedSeq: Float64Array;
  fixedSeq: Float64Array;
  /** granica 5% Lillieforsa (z symulacji) */
  crit: number;
}

export const WORLD_N = 20_000;
const WORLD_SEED = 8404;
const WORLDS = new Map<string, LillWorld>();
/** Symulacja D dla `resamples` prób po n wartości z dzwonu — stały strumień, wynik pamiętany (nie zależy od ziarna lekcji). */
export function lillieforsWorld(n: number, resamples = WORLD_N): LillWorld {
  const key = `${n}/${resamples}`;
  let w = WORLDS.get(key);
  if (!w) {
    const rng = new Rng(WORLD_SEED, n);
    const fitted = new Float64Array(resamples);
    const fixed = new Float64Array(resamples);
    const sample = new Float64Array(n);
    for (let r = 0; r < resamples; r++) {
      for (let i = 0; i < n; i++) sample[i] = rng.normal();
      sample.sort();
      fitted[r] = dOfSorted(sample, true);
      fixed[r] = dOfSorted(sample, false);
    }
    const fittedSeq = fitted.slice();
    const fixedSeq = fixed.slice();
    fitted.sort();
    fixed.sort();
    w = { n, fitted, fixed, fittedSeq, fixedSeq, crit: fitted[Math.floor((1 - ALPHA) * resamples)] };
    WORLDS.set(key, w);
  }
  return w;
}

/** Wartość p Lillieforsa z symulacji: (liczba symulowanych D co najmniej tak dużych + 1) / (liczba symulacji + 1). */
export function lillieforsP(world: LillWorld, d: number): number {
  let lo = 0;
  let hi = world.fitted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (world.fitted[mid] < d - 1e-12) lo = mid + 1;
    else hi = mid;
  }
  return (world.fitted.length - lo + 1) / (world.fitted.length + 1);
}

const KS_CRIT = new Map<number, number>();
/** Granica 5% zwykłego KS (krzywa ustalona z góry): dokładnie do 1 000 wartości, dalej wzór dla dużych prób. */
export function ksCritical(n: number): number {
  let c = KS_CRIT.get(n);
  if (c === undefined) {
    let lo = 0;
    let hi = 1;
    const cdf = (d: number): number => (n <= 1000 ? kolmogorovExactCdf(n, d) : 1 - kolmogorovSf(Math.sqrt(n) * d));
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (cdf(mid) < 1 - ALPHA) lo = mid;
      else hi = mid;
    }
    c = (lo + hi) / 2;
    KS_CRIT.set(n, c);
  }
  return c;
}

// ───────────────────────────── światy: ile razy test normalności odrzuca, a test t alarmuje ─────────────────────────────

export const N_VALUES = [20, 50, 200, 1000, 5000];
/** Światy do odczytów na żywo: Shapiro–Wilk jest drogi (5 000 wartości), test t tani, więc t dostaje więcej światów. */
export const SW_WORLDS = 60;
export const T_WORLDS = 240;
/** Dokładniejsze liczenie offline (python, 2 000 prób na ustawienie, 500 przy 5 000 sesji) — odsetek odrzuceń Shapiro–Wilka i fałszywych alarmów testu t. */
export const OFFLINE_SW = [0.08, 0.11, 0.31, 0.94, 1];
export const OFFLINE_T = [0.046, 0.047, 0.056, 0.054, 0.046];

export interface SkewWorlds {
  /** odsetek odrzuceń Shapiro–Wilka dla każdej liczby sesji z N_VALUES */
  sw: number[];
  /** odsetek fałszywych alarmów testu t dla średniej (prawdziwa średnia) */
  t: number[];
}

const T_CRIT = new Map<number, number>();
export function tCriticalTwoSided(df: number): number {
  let c = T_CRIT.get(df);
  if (c === undefined) {
    c = tQuantile(1 - ALPHA / 2, df);
    T_CRIT.set(df, c);
  }
  return c;
}

/** Czy test t dla jednej próby (dwustronny, 5%) odrzuca średnią `mu`. */
export function tRejects(xs: ArrayLike<number>, mu: number): boolean {
  const n = xs.length;
  const m = mean(xs);
  const s = sd(xs, 1);
  if (!(s > 0)) return false;
  return Math.abs((m - mu) / (s / Math.sqrt(n))) > tCriticalTwoSided(n - 1);
}

const WORLD_CACHE = new Map<number, SkewWorlds>();
/** Światy lekko skośne jak zestaw B: dla każdej liczby sesji kilkadziesiąt prób; wspólne liczby losowe (pierwsze n sesji z jednego losowania). */
export function skewWorlds(seed: number, makeRng: (stream: number) => Rng): SkewWorlds {
  let w = WORLD_CACHE.get(seed);
  if (!w) {
    const rng = makeRng(9);
    const nMax = Math.max(...N_VALUES);
    const mu = BASE_MS * Math.exp((LOG_SD_B * LOG_SD_B) / 2);
    const z = new Float64Array(nMax);
    const sw = N_VALUES.map(() => 0);
    const t = N_VALUES.map(() => 0);
    for (let k = 0; k < T_WORLDS; k++) {
      for (let i = 0; i < nMax; i++) z[i] = BASE_MS * Math.exp(LOG_SD_B * rng.normal());
      N_VALUES.forEach((n, j) => {
        const xs = z.subarray(0, n);
        if (k < SW_WORLDS && shapiroWilk(xs).pValue < ALPHA) sw[j]++;
        if (tRejects(xs, mu)) t[j]++;
      });
    }
    w = { sw: sw.map((c) => c / SW_WORLDS), t: t.map((c) => c / T_WORLDS) };
    WORLD_CACHE.set(seed, w);
  }
  return w;
}

// ───────────────────────────── piaskownica i pułapki: próby z mieszanki ─────────────────────────────

export interface MixSettings {
  n: number;
  logSd: number;
  weakShare: number;
  shift: number;
}

/** Sesje: baza (+ przesunięcie dla słabego sprzętu z szansą `weakShare`) × e^(szum o odchyleniu logSd). */
export function drawMix(rng: Rng, s: MixSettings): number[] {
  return Array.from({ length: s.n }, () => {
    const weak = rng.bool(s.weakShare);
    return (BASE_MS + (weak ? s.shift : 0)) * Math.exp(s.logSd * rng.normal());
  });
}

/** Prawdziwa średnia mieszanki (do testu t: tu fałszywy alarm = odrzucenie prawdy). */
export const mixMean = (s: MixSettings): number => (BASE_MS + s.weakShare * s.shift) * Math.exp((s.logSd * s.logSd) / 2);

export interface Trial {
  sw: boolean;
  lill: boolean;
  ksFit: boolean;
  t: boolean;
}

/** Jedna próba piaskownicy: czy każdy test „odrzuca” (5%). Lilliefors: przybliżenie Dallala–Wilkinsona; zwykły KS: granica z tablicy. */
export function trialOf(xs: ArrayLike<number>, mu: number): Trial {
  const n = xs.length;
  const lil = lillieforsTest(xs);
  return { sw: shapiroWilk(xs).pValue < ALPHA, lill: lil.pValue < ALPHA, ksFit: lil.statistic > ksCritical(n), t: tRejects(xs, mu) };
}

export interface LillOfData {
  D: number;
  /** wartość p z symulacji (świat Lillieforsa dla tej liczby sesji) */
  p: number;
  /** ile symulowanych D było co najmniej tak dużych (bez „plus jeden”) i ile symulacji */
  extreme: number;
  total: number;
  crit: number;
  ksCrit: number;
  /** wartość p zwykłego KS z tą samą dopasowaną krzywą (za łagodna) */
  ksP: number;
}

/** Lilliefors zestawu danych: D „ręcznie”, p i granica z symulacji, granica zwykłego KS. */
export function lillieforsOfData(xs: ArrayLike<number>): LillOfData {
  const l = lilliefors(xs);
  const w = lillieforsWorld(xs.length);
  const p = lillieforsP(w, l.D);
  const ksP = ksOneSample(xs, (x) => normalCurve(x, l.mean, l.sd)).pValue;
  return { D: l.D, p, extreme: Math.round(p * (w.fitted.length + 1)) - 1, total: w.fitted.length, crit: w.crit, ksCrit: ksCritical(xs.length), ksP };
}
