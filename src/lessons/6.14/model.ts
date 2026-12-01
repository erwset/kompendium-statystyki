/**
 * Lekcja 6.14 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Populacja jak w lekcjach 6.1, 6.5 i 6.7: 2 000 sesji Areny z jednego tygodnia (strumień env.rng(0), sprzęt w trybie
 * dokładnych udziałów, czas klatki = czas klasy + szum sesji z dzwonu, zaokrąglony do 0,1 ms). Lekcja bierze z niej
 * 600 sesji mocnego sprzętu. „Prawdziwe p95” to percentyl tych 600 sesji (interpolacja liniowa, jak numpy).
 *
 * Próba: sesje bez zwracania z pierwszego potomka env.rng(1) — losujemy od razu 100 numerów; pierwsze 40 to próba
 * kroków (losowanie bez zwracania po kolei, więc pierwsze 40 z 100 to zwykła próba 40 sesji), pierwsze 59 i całe 100 —
 * przełącznik kroku 6. Pokaz „100 prób” z kroku 4: kolejne potomki env.rng(3), z każdej próby średnia i odchylenie.
 *
 * Rachunki pokazywane w krokach liczymy z POKAZANYCH liczb (średnia i odchylenie z jednym miejscem, mnożniki z trzema),
 * żeby składniki wzoru dawały wynik co do cyfry. Mnożnik k — dokładnie, `upperToleranceBound` (zgodne ze scipy nct).
 */
import type { Env } from '../../engine/types';
import { percentileSorted } from '../../stats/describe';
import { logNormalDist, mixtureDist, normalDist, normalQuantile, tQuantile, type Distribution } from '../../stats/dist';
import { toleranceInterval, upperToleranceBound } from '../../stats/estimate';
import { sampleIndices } from '../../stats/generators';
import { binomialAtMost, normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, DEFAULT_TELEMETRY, HARDWARE_SHARES, drawCategories, drawSessionFrames, zoneFrameMs, type HardwareIndex } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

export const POP_N = 2000;
/** Indeks klasy „mocny” w tablicach sprzętu. */
export const STRONG: HardwareIndex = 2;
export const CLASS_MS: readonly number[] = [0, 1, 2].map((k) => zoneFrameMs('arena', k as HardwareIndex));
export const SESSION_SD = DEFAULT_BEFORE_AFTER.sessionSdMs;
/** Prawda bez losowania dla mocnego sprzętu: dzwon (16, 2). */
export const STRONG_DIST = normalDist(CLASS_MS[STRONG], SESSION_SD);
export const ARENA_DIST = mixtureDist(CLASS_MS.map((m) => normalDist(m, SESSION_SD)), HARDWARE_SHARES);
/** Czas ładowania na mocnym sprzęcie: log-normalny, mediana 3 s, rozrzut w skali log 0,4 (lekcja 3.12). */
export const LOAD_MEDIAN = DEFAULT_TELEMETRY.loadMedianSec[STRONG];
export const LOAD_SIGMA = DEFAULT_TELEMETRY.loadSigma;
export const LOAD_DIST = logNormalDist(Math.log(LOAD_MEDIAN), LOAD_SIGMA);

// ───────────────────────────── stałe przebiegu ─────────────────────────────

export const STREAM_POP = 0;
export const STREAM_SAMPLE = 1;
export const STREAM_TRIALS = 3;
export const STREAM_SB = 4;
export const STREAM_T2 = 5;

/** Liczebność próby kroków. */
export const N = 40;
/** Pokrycie populacji i ufność (95% sesji, w 95 próbach na 100). */
export const COV = 0.95;
export const LEVEL = 0.95;
export const COV_PCT = 95;
/** Mnożnik dzwonu dla p95 (lekcja 3.9) z trzema miejscami. */
export const Z95 = Math.round(normalQuantile(COV) * 1000) / 1000;
/** Wymaganie produktu: p95 czasu klatki poniżej tylu ms. */
export const REQ_MS = 20;
/** Pokaz w kroku 4. */
export const TRIALS = 100;
/** Suwak liczebności w krokach 3 i 5 (próba „stała”: średnia i odchylenie z kroku 1). */
export const STEP_N_VALUES: readonly number[] = [10, 20, 40, 100, 119, 120, 200, 1000, 4000];
/** Duża liczebność w predykcji kroku 3. */
export const N_BIG = 4000;
/** Przełącznik kroku 6. */
export const POS_N_VALUES: readonly number[] = [40, 59, 100];
export const N_DRAW = 100;
/** Tabela k na scenie kroku 4. */
export const K_TABLE_N: readonly number[] = [10, 20, 40, 100, 1000];
/** Oś czasu klatki i koszyk histogramu populacji (ms). */
export const AXIS_MS: [number, number] = [10, 26];
export const BIN_MS = 0.5;

/**
 * Liczby kontrolne z symulacji offline (20 000 prób po 40 z dzwonu 16 / 2, numpy; zgodne ze specyfikacją):
 * jak często granica stoi nad prawdziwym p95 i jaki odsetek sesji leży średnio pod granicą.
 */
export const ABOVE_SHARE = { ci: 0, naive: 0.48, pred: 0.58, tol: 0.95 };
export const BELOW_AVG = { ci: 0.6, naive: 0.94, pred: 0.95, tol: 0.979 };
/** Pułapka 1 i zadania: średnia i odchylenie z próby kroku 1 przy ziarnie domyślnym (dane stałe, bez losowania). */
export const FIX_M = 16.2;
export const FIX_S = 2.0;
/** Pułapka 2 (offline, 20 000 prób): granica „z dzwonu” nad prawdziwym p95 czasu ładowania; druga największa ze 100. */
export const LOAD_ABOVE: Readonly<Record<number, number>> = { 40: 0.65, 100: 0.53, 200: 0.39 };
export const LOAD_POS_ABOVE = 0.96;

export const STEP_ORDER = ['pytania', 'srednia', 'nastepna', 'populacja', 'liczebnosc', 'pozycja', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/6.14.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_14 = 144;

// ───────────────────────────── drobne rachunki ─────────────────────────────

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;

/** Mnożnik t jednostronny (poziom ufności) dla n pomiarów. */
const tCache = new Map<string, number>();
export function tOne(n: number, level = LEVEL): number {
  const key = `${n}|${level}`;
  let t = tCache.get(key);
  if (t === undefined) tCache.set(key, (t = tQuantile(level, n - 1)));
  return t;
}

/**
 * Niecentralny rozkład t: szansa, że (Z + przesunięcie) / √(V / df) ≤ x — średnia po S = √V (rozkład chi, df stopni)
 * z normalCdf(x × S / √df − przesunięcie), całka Simpsona na 200 kawałkach wokół √df (± 7). Waga gęstości liczona
 * bez stałej (normujemy sumą wag), więc nie trzeba funkcji gamma.
 */
function nctCdf(x: number, df: number, shift: number): number {
  const lo = Math.max(0, Math.sqrt(df) - 7);
  const hi = Math.sqrt(df) + 7;
  const steps = 200;
  const h = (hi - lo) / steps;
  const peak = Math.sqrt(Math.max(df - 1, 1e-9));
  const top = (df - 1) * Math.log(peak) - (peak * peak) / 2;
  let wsum = 0;
  let total = 0;
  for (let i = 0; i <= steps; i++) {
    const s = lo + i * h;
    const dens = s === 0 ? (df === 1 ? 1 : 0) : Math.exp((df - 1) * Math.log(s) - (s * s) / 2 - top);
    const w = (i === 0 || i === steps ? 1 : i % 2 === 1 ? 4 : 2) * dens;
    wsum += w;
    total += w * normalCdf((x * s) / Math.sqrt(df) - shift);
  }
  return total / wsum;
}

const kCache = new Map<string, number>();
/**
 * Mnożnik tolerancji jednostronnej k (zależy tylko od n, pokrycia i ufności): kwantyl niecentralnego t / √n.
 * Ten sam wzór co `upperToleranceBound` ze src/stats, ale szybciej (tamten liczy ok. 0,3 s na wartość, a lekcja
 * potrzebuje kilkudziesięciu); test lekcji porównuje oba do 6 miejsc.
 */
export function kOf(n: number, cov = COV, level = LEVEL): number {
  const key = `${n}|${cov}|${level}`;
  let k = kCache.get(key);
  if (k === undefined) {
    const shift = normalQuantile(cov) * Math.sqrt(n);
    let a = shift;
    let b = shift + 10;
    while (nctCdf(b, n - 1, shift) < level) b += 10 + (b - shift);
    for (let i = 0; i < 50 && b - a > 1e-9 * b; i++) {
      const mid = (a + b) / 2;
      if (nctCdf(mid, n - 1, shift) < level) a = mid;
      else b = mid;
    }
    k = (a + b) / 2 / Math.sqrt(n);
    kCache.set(key, k);
  }
  return k;
}
/** Dokładny mnożnik prosto ze src/stats (wolny) — do sprawdzenia kOf w testach. */
export const kExact = (n: number, cov = COV, level = LEVEL): number => upperToleranceBound(Float64Array.from({ length: n }, (_, i) => i % 2), cov, level).k;
const k2Cache = new Map<string, number>();
/** Mnożnik tolerancji dwustronnej (przybliżenie Howe'a, `toleranceInterval`). */
export function k2Of(n: number, cov = COV, level = LEVEL): number {
  const key = `${n}|${cov}|${level}`;
  let k = k2Cache.get(key);
  if (k === undefined) {
    k = toleranceInterval(Float64Array.from({ length: n }, (_, i) => i % 2), cov, level).k;
    k2Cache.set(key, k);
  }
  return k;
}

/** Granica tolerancji z pozycji (jednostronna): najmniejszy numer r, przy którym szansa „poniżej p leży najwyżej r − 1 pomiarów” ≥ ufność. */
export function posRank(n: number, cov = COV, level = LEVEL): { rank: number; conf: number } {
  for (let r = 1; r <= n; r++) {
    const c = binomialAtMost(r - 1, n, cov);
    if (c >= level) return { rank: r, conf: c };
  }
  return { rank: NaN, conf: binomialAtMost(n - 1, n, cov) };
}
/** Wersja dwustronna: największe r, przy którym od pomiaru nr r do nr n + 1 − r leży co najmniej p populacji z ufnością. */
export function posRank2(n: number, cov = COV, level = LEVEL): { rank: number; conf: number } {
  let best = { rank: NaN, conf: n >= 2 ? binomialAtMost(n - 2, n, cov) : 0 };
  for (let r = 1; 2 * r <= n; r++) {
    const c = binomialAtMost(n - 2 * r, n, cov);
    if (c >= level) best = { rank: r, conf: c };
    else break;
  }
  return best;
}
/** Najmniejsza liczba sesji, przy której największa wystarcza: pokrycie^n ≤ 1 − ufność. */
export const minPosN = (cov = COV, level = LEVEL): number => Math.ceil(Math.log(1 - level) / Math.log(cov) - 1e-9);
/** Szansa, że wszystkie n sesji leżą poniżej prawdziwego percentyla. */
export const allBelow = (n: number, cov = COV): number => cov ** n;

// ───────────────────────────── trzy granice z pokazanych liczb ─────────────────────────────

export interface Bounds {
  n: number;
  /** Średnia i odchylenie (już zaokrąglone, jak na ekranie). */
  m: number;
  s: number;
  t: number;
  sqrtN: number;
  se: number;
  ciGap: number;
  ci: number;
  sd2: number;
  sd2n: number;
  inner: number;
  spread: number;
  predGap: number;
  pred: number;
  zGap: number;
  naive: number;
  k: number;
  tolGap: number;
  tol: number;
  margin: number;
}

/**
 * Trzy granice z średniej m i odchylenia s pokazanych na ekranie (m z jednym miejscem, s z jednym miejscem):
 *   błąd standardowy = s / √n (3 miejsca), granica dla średniej = m + t × błąd (2 miejsca),
 *   rozrzut następnej sesji = √(s² + s² / n) (3 miejsca), granica predykcji = m + t × rozrzut,
 *   szacunek p95 = m + 1,645 × s, granica tolerancji = m + k × s (k z trzema miejscami).
 */
export function boundsOf(m: number, s: number, n: number): Bounds {
  const t = roundTo(tOne(n), 3);
  const sqrtN = roundTo(Math.sqrt(n), 3);
  const se = roundTo(s / sqrtN, 3);
  const ciGap = roundTo(t * se, 2);
  const sd2 = roundTo(s * s, 2);
  const sd2n = roundTo(sd2 / n, 3);
  const inner = roundTo(sd2 + sd2n, 3);
  const spread = roundTo(Math.sqrt(inner), 3);
  const predGap = roundTo(t * spread, 2);
  const zGap = roundTo(Z95 * s, 2);
  const k = roundTo(kOf(n), 3);
  const tolGap = roundTo(k * s, 2);
  return {
    n, m, s, t, sqrtN, se, ciGap, ci: roundTo(m + ciGap, 2), sd2, sd2n, inner, spread, predGap, pred: roundTo(m + predGap, 2),
    zGap, naive: roundTo(m + zGap, 2), k, tolGap, tol: roundTo(m + tolGap, 2), margin: roundTo(tolGap - zGap, 2),
  };
}

/** Granica tolerancji z k z czterema miejscami (zadanie 3: rozróżnia 119 i 120 sesji). */
export function tolFine(m: number, s: number, n: number): { k: number; tol: number } {
  const k = roundTo(kOf(n), 4);
  return { k, tol: roundTo(m + k * s, 4) };
}

const needCache = new Map<string, number>();
/**
 * Najmniejsza liczebność, przy której granica tolerancji (k z czterema miejscami) przy średniej m i odchyleniu s
 * spada do progu lub niżej (szukanie połówkowe — granica maleje z n). NaN, gdy nawet nieskończenie wiele sesji
 * nie wystarczy (szacunek p95 = m + 1,645 × s już przekracza próg) albo potrzeba ponad 100 000.
 */
export function smallestN(m: number, s: number, req = REQ_MS): number {
  const key = `${m}|${s}|${req}`;
  const hit = needCache.get(key);
  if (hit !== undefined) return hit;
  let out = NaN;
  if (m + normalQuantile(COV) * s < req) {
    let lo = 2;
    let hi = 100000;
    if (tolFine(m, s, lo).tol <= req) out = lo;
    else if (tolFine(m, s, hi).tol <= req) {
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (tolFine(m, s, mid).tol <= req) hi = mid;
        else lo = mid;
      }
      out = hi;
    }
  }
  needCache.set(key, out);
  return out;
}

// ───────────────────────────── populacja i próba ─────────────────────────────

export interface Population {
  /** 600 sesji mocnego sprzętu (ms, 0,1) w kolejności generowania i posortowane. */
  values: Float64Array;
  sorted: Float64Array;
  p95: number;
}

const popCache = new Map<number, Population>();
export function population(env: Env): Population {
  const hit = popCache.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_POP);
  const hw = drawCategories('exact', POP_N, HARDWARE_SHARES, rng);
  const all: number[] = [];
  for (let i = 0; i < POP_N; i++) {
    const v = roundTo(CLASS_MS[hw[i]] + rng.normal(0, SESSION_SD), 1);
    if (hw[i] === STRONG) all.push(v);
  }
  const values = Float64Array.from(all);
  const sorted = Float64Array.from(values).sort();
  const out = { values, sorted, p95: percentileSorted(sorted, COV_PCT) };
  if (popCache.size > 8) popCache.delete(popCache.keys().next().value as number);
  popCache.set(env.seed, out);
  return out;
}

/** Odsetek sesji populacji nie wyższych niż granica (0…1). */
export function shareBelow(pop: Population, bound: number): number {
  let lo = 0;
  let hi = pop.sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pop.sorted[mid] <= bound + 1e-9) lo = mid + 1;
    else hi = mid;
  }
  return lo / pop.sorted.length;
}

export interface Draws {
  /** 100 sesji w kolejności losowania; pierwsze 40 to próba kroków. */
  raw: Float64Array;
  /** Pokaz „100 prób” z kroku 4: średnia i odchylenie każdej próby po 40 sesji. */
  tm: Float64Array;
  ts: Float64Array;
}

const drawCache = new Map<number, Draws>();
export function draws(env: Env): Draws {
  const hit = drawCache.get(env.seed);
  if (hit) return hit;
  const pop = population(env);
  const pn = pop.values.length;
  const raw = Float64Array.from(sampleIndices(pn, N_DRAW, env.rng(STREAM_SAMPLE).fork()), (i) => pop.values[i]);
  const root = env.rng(STREAM_TRIALS);
  const tm = new Float64Array(TRIALS);
  const ts = new Float64Array(TRIALS);
  for (let j = 0; j < TRIALS; j++) {
    const idx = sampleIndices(pn, N, root.fork());
    const ms = meanSd(idx.map((i) => pop.values[i]));
    tm[j] = ms.mean;
    ts[j] = ms.sd;
  }
  const out = { raw, tm, ts };
  if (drawCache.size > 8) drawCache.delete(drawCache.keys().next().value as number);
  drawCache.set(env.seed, out);
  return out;
}

/** Średnia i odchylenie (przez n − 1). */
export function meanSd(xs: ArrayLike<number>): { mean: number; sd: number; sum: number } {
  const n = xs.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += xs[i];
  const mean = sum / n;
  let q = 0;
  for (let i = 0; i < n; i++) q += (xs[i] - mean) ** 2;
  return { mean, sd: n > 1 ? Math.sqrt(q / (n - 1)) : NaN, sum };
}

export interface SampleStats {
  /** Suma z jednym miejscem (pomiary mają 0,1 ms), średnia i odchylenie z jednym miejscem. */
  sum: number;
  mean: number;
  sd: number;
  /** Bez zaokrągleń. */
  meanRaw: number;
  sdRaw: number;
}
export function sampleStats(raw: Float64Array, n = N): SampleStats {
  const x = meanSd(raw.subarray(0, n));
  return { sum: roundTo(x.sum, 1), mean: roundTo(roundTo(x.sum, 1) / n, 1), sd: roundTo(x.sd, 1), meanRaw: x.mean, sdRaw: x.sd };
}

/** Granice jednej próby z pokazu „100 prób” (bez zaokrągleń). */
export function trialBounds(m: number, s: number, n = N): { ci: number; naive: number; pred: number; tol: number } {
  const t = tOne(n);
  return { ci: m + (t * s) / Math.sqrt(n), naive: m + normalQuantile(COV) * s, pred: m + t * s * Math.sqrt(1 + 1 / n), tol: m + kOf(n) * s };
}

/** Ile prób (z pierwszych k) ma granicę danego rodzaju nad prawdziwym p95. */
export function aboveCount(d: Draws, p95: number, kind: 'ci' | 'naive' | 'pred' | 'tol', k = TRIALS): number {
  let c = 0;
  for (let j = 0; j < k; j++) if (trialBounds(d.tm[j], d.ts[j])[kind] >= p95) c++;
  return c;
}

// ───────────────────────────── piaskownica i pułapka 2 ─────────────────────────────

export type DataKind = 'mocny' | 'arena' | 'ladowanie';
export const DATA_KINDS: readonly DataKind[] = ['mocny', 'arena', 'ladowanie'];
export const DATA_DIST: Record<DataKind, Distribution> = { mocny: STRONG_DIST, arena: ARENA_DIST, ladowanie: LOAD_DIST };

/** n wartości z populacji „nieskończonej”: czas klatki z dokładnością 0,1 ms, czas ładowania 0,01 s. */
export function drawData(kind: DataKind, n: number, rng: Rng): Float64Array {
  if (kind === 'ladowanie') return Float64Array.from({ length: n }, () => roundTo(LOAD_MEDIAN * Math.exp(LOAD_SIGMA * rng.normal(0, 1)), 2));
  const shares: [number, number, number] = kind === 'mocny' ? [0, 0, 1] : [HARDWARE_SHARES[0], HARDWARE_SHARES[1], HARDWARE_SHARES[2]];
  return drawSessionFrames(n, rng, { zone: 'arena', hardwareShares: shares, sdMs: SESSION_SD, decimals: 1 }).frameMs;
}
