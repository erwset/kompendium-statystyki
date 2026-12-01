/**
 * Lekcja 6.6 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Cztery przedziały z pytania lekcji:
 *   • średnia — populacja Areny jak w 6.1–6.5 (2 000 sesji, sprzęt w trybie dokładnych udziałów, czas klasy + szum
 *     sesji 2 ms, zaokrąglenie do 0,1 ms; strumień env.rng(0) — te same sesje przy tym samym ziarnie). Próby po
 *     10 sesji bez zwracania; liczby żywe;
 *   • odsetek — 3 awarie na 200 sesji (stałe); w pokazach liczby awarii losowane z rozkładu dwumianowego;
 *   • różnica — dwie próby po 50 sesji: 20,6 i 18,8 ms, odchylenie 3,9 ms (stałe);
 *   • tempo — 12 błędów w 40 godzinach (stałe); w pokazach liczby błędów z rozkładu Poissona.
 *
 * Każdy przedział liczony „jak na ekranie”: każda pośrednia liczba zaokrąglona do tylu miejsc, ile pokazujemy,
 * a następna liczona z zaokrąglonej. Pokazane składniki dają więc pokazany wynik co do cyfry, a trafienie
 * („obejmuje prawdę”) liczymy na tych samych liczbach. Dokładne pokrycie odsetka — sumą dwumianową, bez losowania.
 */
import type { Env } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { binomialPmf, normalQuantile, sampleBinomial, samplePoisson, tQuantile } from '../../stats/dist';
import { rateCI } from '../../stats/estimate';
import { sampleIndices } from '../../stats/generators';
import { Rng, streamSeed } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, HARDWARE_SHARES, drawCategories, zoneFrameMs, type HardwareIndex } from '../../world';

// ───────────────────────────── zaokrąglenia ─────────────────────────────

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const r2 = (x: number): number => roundTo(x, 2);
const r3 = (x: number): number => roundTo(x, 3);

// ───────────────────────────── świat ─────────────────────────────

export const POP_N = 2000;
export const CLASS_MS: readonly number[] = [0, 1, 2].map((k) => zoneFrameMs('arena', k as HardwareIndex));
export const SESSION_SD = DEFAULT_BEFORE_AFTER.sessionSdMs;

export const STREAM_POP = 0;
export const STREAM_SAMPLES = 100;
export const STREAM_PROP = 200;
export const STREAM_RATE = 300;

/** Liczba przedziałów w pokazach. */
export const COUNT = 100;
/** Poziom ufności z raportu (%) i poziomy w piaskownicy. */
export const LEVEL = 95;
export const LEVELS: readonly number[] = [90, 95, 99];

/** Średnia: liczebność próby z pierwszego dnia. */
export const N_MEAN = 10;
/** Liczba prób w symulacji pokrycia dla średniej (offline, Python). */
export const SIM_N = 20000;
/** Pokrycie metod dla średniej (symulacja SIM_N prób na populacji Areny; przeliczone w Pythonie). */
export const COVERAGE_Z: Readonly<Record<number, number>> = { 5: 0.867, 10: 0.915, 25: 0.94, 50: 0.946 };
export const COVERAGE_T: Readonly<Record<number, number>> = { 5: 0.941, 10: 0.946, 25: 0.951, 50: 0.952 };
/** Liczebność, od której mnożnik t prawie nie różni się od 1,96. */
export const N_LARGE = 50;
/** Tabela mnożników t w kroku 3 (liczebności). */
export const T_TABLE_N: readonly number[] = [5, 10, 25, 50, 100];

/** Odsetek: awarie i sesje z raportu; prawdziwy odsetek w pokazie kroku 4. */
export const PROP = { k: 3, n: 200, pTrue: 0.015 };
/** Różnica: dwie niezależne próby. */
export const DIFF = { n: 50, oldMean: 20.6, newMean: 18.8, sd: 3.9 };
/** Tempo: błędy i godziny gry; godziny (od 0), w których padły błędy — rysunek, nie rachunek. */
export const RATE = { k: 12, hours: 40 };
export const ERROR_HOURS: readonly number[] = [1, 4, 5, 9, 14, 15, 19, 23, 27, 28, 33, 37];
/** Prawdziwe tempo w piaskownicy (na godzinę). */
export const RATE_TRUE = 0.3;

/** Osie. */
export const AXIS_MEAN: [number, number] = [14, 26];
export const AXIS_PROP: [number, number] = [-2, 7];
export const AXIS_PROP_STRIP: [number, number] = [-1, 6];
export const AXIS_FRAME: [number, number] = [16, 23];
export const AXIS_DIFF: [number, number] = [-1, 4];
export const AXIS_RATE: [number, number] = [0, 0.7];

/** Kolejność kroków. */
export const STEP_ORDER = ['przepis', 'srednia', 'mnoznik', 'naiwny', 'wilson', 'roznica', 'tempo', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/6.6.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_6 = 1601;

// ───────────────────────────── mnożniki ─────────────────────────────

/** Mnożnik z dzwonu dla poziomu (w %), dwa miejsca: 95 → 1,96. */
export const zOf = (level: number): number => r2(normalQuantile(1 - (1 - level / 100) / 2));
/** Mnożnik z rozkładu t dla poziomu (w %) i stopni swobody, trzy miejsca: 95%, 9 → 2,262. */
export const tOf = (level: number, df: number): number => r3(tQuantile(1 - (1 - level / 100) / 2, df));

// ───────────────────────────── populacja i próby ─────────────────────────────

export interface Population {
  values: Float64Array;
  /** Prawdziwa średnia, dwa miejsca (tak pokazywana i porównywana). */
  truth: number;
  sd: number;
}

const popCache = new Map<number, Population>();

export function population(env: Env): Population {
  const hit = popCache.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_POP);
  const hw = drawCategories('exact', POP_N, HARDWARE_SHARES, rng);
  const values = new Float64Array(POP_N);
  for (let i = 0; i < POP_N; i++) values[i] = roundTo(CLASS_MS[hw[i]] + rng.normal(0, SESSION_SD), 1);
  const pop: Population = { values, truth: r2(mean(values)), sd: sd(values, 0) };
  if (popCache.size > 6) popCache.delete(popCache.keys().next().value as number);
  popCache.set(env.seed, pop);
  return pop;
}

export interface Samples {
  n: number;
  means: Float64Array;
  sds: Float64Array;
  /** Wartości pierwszej próby. */
  first: Float64Array;
}

const sampleCache = new Map<string, Samples>();

/** `count` prób po n sesji bez zwracania; każda (liczebność, paczka) ma własny, niezależny generator. */
export function drawSamples(env: Env, n: number, count = COUNT, batch = 0): Samples {
  const key = `${env.seed}|${n}|${count}|${batch}`;
  const hit = sampleCache.get(key);
  if (hit) return hit;
  const pop = population(env);
  const rng = new Rng(streamSeed(env.seed, STREAM_SAMPLES + n * 1000 + batch), STREAM_SAMPLES);
  const means = new Float64Array(count);
  const sds = new Float64Array(count);
  const buf = new Float64Array(n);
  let first = new Float64Array(0);
  for (let w = 0; w < count; w++) {
    const pick = sampleIndices(POP_N, n, rng);
    for (let i = 0; i < n; i++) buf[i] = pop.values[pick[i]];
    if (w === 0) first = Float64Array.from(buf);
    means[w] = mean(buf);
    sds[w] = sd(buf, 1);
  }
  const out = { n, means, sds, first };
  if (sampleCache.size > 30) sampleCache.delete(sampleCache.keys().next().value as string);
  sampleCache.set(key, out);
  return out;
}

/** Liczby awarii w `count` próbach po n sesji przy prawdziwym odsetku p. */
export function drawCounts(env: Env, n: number, p: number, count = COUNT, batch = 0): Int32Array {
  const rng = new Rng(streamSeed(env.seed, STREAM_PROP + batch), STREAM_PROP);
  const out = new Int32Array(count);
  for (let i = 0; i < count; i++) out[i] = sampleBinomial(rng, n, p);
  return out;
}

/** Liczby błędów w `count` okresach o średniej liczbie mu. */
export function drawEvents(env: Env, mu: number, count = COUNT, batch = 0): Int32Array {
  const rng = new Rng(streamSeed(env.seed, STREAM_RATE + batch), STREAM_RATE);
  const out = new Int32Array(count);
  for (let i = 0; i < count; i++) out[i] = samplePoisson(rng, mu);
  return out;
}

// ───────────────────────────── przedziały „jak na ekranie” ─────────────────────────────

/** Ogólny wynik: oszacowanie, połowa (lub dwie granice) i końce — w jednostkach osi. */
export interface Iv {
  est: number;
  lo: number;
  hi: number;
}

export interface MeanIv extends Iv {
  /** Średnia i odchylenie (2 miejsca), pierwiastek z liczebności (2), błąd standardowy (3), mnożnik, połowa (2). */
  s: number;
  root: number;
  se: number;
  mult: number;
  half: number;
}

/** Średnia ± mnożnik × odchylenie / pierwiastek z liczebności. */
export function meanIv(m: number, s: number, n: number, mult: number): MeanIv {
  const est = r2(m);
  const ss = r2(s);
  const root = r2(Math.sqrt(n));
  const se = r3(ss / root);
  const half = r2(mult * se);
  return { est, s: ss, root, se, mult, half, lo: r2(est - half), hi: r2(est + half) };
}

export interface WaldIv extends Iv {
  /** Odsetek (ułamek, do wzoru), błąd standardowy w punktach procentowych (4 miejsca), mnożnik, połowa (pp, 2). Końce w %. */
  p: number;
  sePp: number;
  z: number;
  half: number;
}

/** Naiwny: odsetek ± mnożnik × pierwiastek z (odsetek × (1 − odsetek) / sesje). Wszystko w procentach. */
export function waldIv(k: number, n: number, z: number): WaldIv {
  const p = k / n;
  const est = r2(100 * p);
  const sePp = roundTo(100 * Math.sqrt((p * (1 - p)) / n), 4);
  const half = r2(z * sePp);
  return { p, est, sePp, z, half, lo: r2(est - half), hi: r2(est + half) };
}

export interface WilsonIv extends Iv {
  /** Stałe z mnożnika: z²/2, z², z²/4 (dwa miejsca). */
  a: number;
  b: number;
  c: number;
  z: number;
  /** Środek w % (3 miejsca), składniki połowy: mnożnik / (sesje + b) (6), iloczyn / sesje (3), suma (3), pierwiastek (4), połowa w pp (3). */
  center: number;
  factor: number;
  inner: number;
  sum: number;
  root: number;
  half: number;
}

export function wilsonIv(k: number, n: number, z: number): WilsonIv {
  const a = r2((z * z) / 2);
  const b = r2(z * z);
  const c = r2((z * z) / 4);
  const center = r3((100 * (k + a)) / (n + b));
  const factor = roundTo(z / (n + b), 6);
  const inner = r3((k * (n - k)) / n);
  const sum = r3(inner + c);
  const root = roundTo(Math.sqrt(sum), 4);
  const half = r3(100 * factor * root);
  return { est: r2((100 * k) / n), a, b, c, z, center, factor, inner, sum, root, half, lo: r3(center - half), hi: r3(center + half) };
}

export interface DiffIv extends Iv {
  /** Różnica (2), pierwiastek z liczebności (2), błąd jednej średniej (2), błąd różnicy (2), mnożnik, połowa (2). */
  root: number;
  se1: number;
  se2: number;
  sed: number;
  mult: number;
  half: number;
}

/** Różnica średnich ± mnożnik × pierwiastek z (błąd₁² + błąd₂²). */
export function diffIv(m1: number, s1: number, m2: number, s2: number, n: number, mult: number): DiffIv {
  const root = r2(Math.sqrt(n));
  const se1 = r2(r2(s1) / root);
  const se2 = r2(r2(s2) / root);
  const sed = r2(Math.sqrt(se1 * se1 + se2 * se2));
  const est = r2(r2(m1) - r2(m2));
  const half = r2(mult * sed);
  return { est, root, se1, se2, sed, mult, half, lo: r2(est - half), hi: r2(est + half) };
}

export interface RateNaiveIv extends Iv {
  /** Pierwiastek z liczby zdarzeń (2), połowa (3), tempo (3). */
  rootK: number;
  z: number;
  half: number;
}

/** Naiwny: zdarzenia / czas ± mnożnik × pierwiastek z liczby zdarzeń / czas. */
export function rateNaiveIv(k: number, t: number, z: number): RateNaiveIv {
  const est = r3(k / t);
  const rootK = r2(Math.sqrt(k));
  const half = r3((z * rootK) / t);
  return { est, rootK, z, half, lo: r3(est - half), hi: r3(est + half) };
}

export interface RateExactIv extends Iv {
  /** Granice liczby zdarzeń (2 miejsca), czas. */
  kLo: number;
  kHi: number;
  t: number;
}

/** Dokładny (Poisson): granice liczby zdarzeń z rozkładu Poissona, podzielone przez czas. */
export function rateExactIv(k: number, t: number, level: number): RateExactIv {
  const ci = rateCI(k, 1, level / 100);
  const kLo = r2(ci.lower);
  const kHi = r2(ci.upper);
  return { est: r3(k / t), kLo, kHi, t, lo: r3(kLo / t), hi: r3(kHi / t) };
}

/** Czy przedział obejmuje prawdę (końce włącznie). */
export const covers = (iv: Iv, truth: number): boolean => iv.lo <= truth + 1e-9 && truth <= iv.hi + 1e-9;

// ───────────────────────────── liczby stałe kroków ─────────────────────────────

export const Z95 = zOf(LEVEL);
export const T_MEAN = tOf(LEVEL, N_MEAN - 1);
export const PROP_WALD = waldIv(PROP.k, PROP.n, Z95);
export const PROP_WILSON = wilsonIv(PROP.k, PROP.n, Z95);
/** Stopnie swobody różnicy: obie próby razem minus 2; jednej średniej: liczebność − 1. */
export const DIFF_DF = 2 * DIFF.n - 2;
export const T_DIFF = tOf(LEVEL, DIFF_DF);
export const T_ONE = tOf(LEVEL, DIFF.n - 1);
export const DIFF_IV = diffIv(DIFF.oldMean, DIFF.sd, DIFF.newMean, DIFF.sd, DIFF.n, T_DIFF);
export const OLD_IV = meanIv(DIFF.oldMean, DIFF.sd, DIFF.n, T_ONE);
export const NEW_IV = meanIv(DIFF.newMean, DIFF.sd, DIFF.n, T_ONE);
export const RATE_NAIVE = rateNaiveIv(RATE.k, RATE.hours, Z95);
export const RATE_EXACT = rateExactIv(RATE.k, RATE.hours, LEVEL);
/** Osobne przedziały stary/nowy przy przesunięciu d (ms): pokrycie się (lo starego ≤ hi nowego) na setnych. */
export const overlapAt = (d100: number): boolean => Math.round(DIFF.newMean * 100) + d100 - Math.round(OLD_IV.half * 100) <= Math.round(DIFF.newMean * 100) + Math.round(NEW_IV.half * 100);
/** Przedział różnicy obejmuje zero przy różnicy d (setne ms). */
export const diffCoversZeroAt = (d100: number): boolean => d100 - Math.round(DIFF_IV.half * 100) <= 0;

// ───────────────────────────── pokrycie bez losowania ─────────────────────────────

export type PropMethod = 'wald' | 'wilson';

/**
 * Dokładne pokrycie: suma po liczbach awarii k = 0…n szansy dwumianowej P(k), dla tych k, których przedział
 * obejmuje prawdziwy odsetek p. Przedziały bez zaokrągleń (wzór z mnożnikiem z). Sumujemy tylko k w zasięgu
 * ok. 12 odchyleń od n × p — reszta ma szansę poniżej 10⁻³⁰.
 */
export function exactCoverage(n: number, p: number, method: PropMethod, z: number): number {
  const m = n * p;
  const w = 12 * Math.sqrt(m * (1 - p)) + 12;
  const k0 = Math.max(0, Math.floor(m - w));
  const k1 = Math.min(n, Math.ceil(m + w));
  const z2 = z * z;
  let out = 0;
  for (let k = k0; k <= k1; k++) {
    let lo: number;
    let hi: number;
    if (method === 'wald') {
      const ph = k / n;
      const h = z * Math.sqrt((ph * (1 - ph)) / n);
      lo = ph - h;
      hi = ph + h;
    } else {
      const c = (k + z2 / 2) / (n + z2);
      const h = (z / (n + z2)) * Math.sqrt((k * (n - k)) / n + z2 / 4);
      lo = c - h;
      hi = c + h;
    }
    if (lo <= p && p <= hi) out += binomialPmf(k, n, p);
  }
  return out;
}

/** Liczby awarii k (0…n), dla których przedział obejmuje prawdziwy odsetek p (rachunek jak w exactCoverage). */
export function coveringCounts(n: number, p: number, method: PropMethod, z: number): number[] {
  const out: number[] = [];
  const z2 = z * z;
  const kMax = Math.min(n, Math.ceil(n * p + 12 * Math.sqrt(n * p * (1 - p)) + 12));
  for (let k = 0; k <= kMax; k++) {
    const ph = k / n;
    const h = method === 'wald' ? z * Math.sqrt((ph * (1 - ph)) / n) : (z / (n + z2)) * Math.sqrt((k * (n - k)) / n + z2 / 4);
    const c = method === 'wald' ? ph : (k + z2 / 2) / (n + z2);
    if (c - h <= p && p <= c + h) out.push(k);
  }
  return out;
}

/** Siatka prawdziwych odsetków (skala log, 0,2%…50%) i krzywe pokrycia obu metod — pamięć podręczna. */
export const P_GRID_RANGE: [number, number] = [0.002, 0.5];
const curveCache = new Map<string, { ps: number[]; wald: number[]; wilson: number[] }>();
export function coverageCurves(n: number, z: number, points = 240): { ps: number[]; wald: number[]; wilson: number[] } {
  const key = `${n}|${z}|${points}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const [a, b] = P_GRID_RANGE;
  const ps: number[] = [];
  for (let i = 0; i < points; i++) ps.push(a * (b / a) ** (i / (points - 1)));
  const out = { ps, wald: ps.map((p) => exactCoverage(n, p, 'wald', z)), wilson: ps.map((p) => exactCoverage(n, p, 'wilson', z)) };
  if (curveCache.size > 20) curveCache.delete(curveCache.keys().next().value as string);
  curveCache.set(key, out);
  return out;
}

/** Pokrycia z kroków (dokładne, przy n = 200 i 1,5%). */
export const COV_WALD_STEP = exactCoverage(PROP.n, PROP.pTrue, 'wald', Z95);
export const COV_WILSON_STEP = exactCoverage(PROP.n, PROP.pTrue, 'wilson', Z95);

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 2: próba z treści. */
export const T2 = { n: 16, mean: 21.0, sd: 4.0 };
/** Zadanie 3: prawdziwy odsetek i liczba sesji; werdykt „trafione” i „blisko”. */
export const T3 = { p: 0.01, n: 200, hit: [78, 93] as [number, number], near: [70, 94] as [number, number] };
/** Zadanie 5: zero błędów w 40 godzinach. */
export const T5 = { k: 0, hours: 40 };
