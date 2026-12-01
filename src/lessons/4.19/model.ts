/**
 * Lekcja 4.19 — model: stałe i rachunki sprawdzianów generatora. Bez tekstów.
 * Generatory deterministyczne (glibc z ziarnem 2026, RANDU z ziarnem 1, LCG 3 × stan, LCG o zakresie 2^24,
 * zabawka z 4.1) liczone raz i trzymane w pamięci modułu; liczby PCG idą z env.rng (zależą od ziarna).
 */
import type { Env } from '../../engine/types';
import { chi2Cdf, chi2QuantileUpper, chi2Sf } from '../../stats/dist';
import {
  GENERATOR_CATALOG, LCG_PRESETS, Lcg, birthdaySpacingsTest, chiSquareCounts, chiSquareUniformity, createGenerator, gapTest,
  moduloBiasTable, randomnessBattery, runsTest, serialCorrelation, serialTest,
  type GeneratorId, type LcgParams, type Prng, type Uint32Source,
} from '../../stats/generators';
import type { Rng } from '../../stats/rng';

export const STEP_ORDER = ['szkic', 'chi', 'dane', 'serie', 'odstepy', 'korelacja', 'trojki', 'baterie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const DEFAULT_SEED_X = 7;
export const STREAM_CHI = 1, STREAM_MOD = 2, STREAM_TRIPLE = 3, STREAM_BDAY = 4, STREAM_HUNDRED = 5, STREAM_JITTER = 6, STREAM_TRAP = 9;

// ───────────── chi-kwadrat równomierności ─────────────
export const BINS = 10, N_CHI = 10_000, EXPECTED_BIN = N_CHI / BINS, DF = BINS - 1, ALPHA = 0.05;
export const THRESHOLD = chi2QuantileUpper(ALPHA, DF);
/** Próg „porażki” w bateriach: szansa poniżej 10^−10 u doskonałego generatora. */
export const FAIL_P = 1e-10, SUSPECT_P = 1e-3;
export const FAIL_THRESHOLD = chi2QuantileUpper(FAIL_P, DF);

export function binCounts(us: ArrayLike<number>, bins = BINS): number[] {
  const c = new Array<number>(bins).fill(0);
  for (let i = 0; i < us.length; i++) c[Math.min(bins - 1, Math.floor(us[i] * bins))]++;
  return c;
}
export const chiStat = (counts: readonly number[]): number => chiSquareCounts(counts).statistic;
export function drawPcgCounts(env: Env): number[] {
  const r = env.rng(STREAM_CHI), us = new Float64Array(N_CHI);
  for (let i = 0; i < N_CHI; i++) us[i] = r.float();
  return binCounts(us);
}

/** Zabawka z 4.1: nowy stan = (21 × stan + 7) modulo 100, ziarno 42, 1 000 liczb. */
export const TOY: LcgParams = { multiplier: 21, increment: 7, modulus: 100 };
export const TOY_SEED = 42, TOY_COUNT = 1000, TOY_EXPECTED = TOY_COUNT / BINS;
export function toyCounts(): number[] {
  const g = new Lcg(TOY, TOY_SEED), c = new Array<number>(BINS).fill(0);
  for (let i = 0; i < TOY_COUNT; i++) c[Math.floor(g.nextOutput() / (TOY.modulus / BINS))]++;
  return c;
}
export const TINY = 0.01;
/** Szansa, że doskonały generator da statystykę ≤ 0,01 (9 stopni swobody). */
export const TINY_CHANCE = chi2Cdf(TINY, DF);

// ───────────── ile danych: obciążenie modulo bajt → 10 punktów ─────────────
export const BYTE = 256;
export const BIAS = moduloBiasTable(BYTE, BINS);
export const BIAS_P = BIAS.rows.map((r) => r.probability);
export const N_MIN = 1000, N_MAX = 1_000_000, N_DEFAULT = 10_000, N_BIG = 100_000;
/** Średnia statystyka chi-kwadrat przy n losowaniach z obciążeniem: suma (p(1 − p) + n(p − 0,1)²) / 0,1. */
export function biasMeanStat(n: number): number {
  const q = 1 / BINS;
  return BIAS_P.reduce((s, p) => s + (p * (1 - p) + n * (p - q) ** 2) / q, 0);
}
/** Przesunięcie średniej (niecentralność): n × suma (p − 0,1)² / 0,1. */
export const biasShift = (n: number): number => BIAS_P.reduce((s, p) => s + (n * (p - 1 / BINS) ** 2) * BINS, 0);
/** Szansa wykrycia (statystyka > próg) — rozkład chi-kwadrat niecentralny jako mieszanka Poissona. */
export function detectChance(n: number, threshold = THRESHOLD, df = DF): number {
  const half = biasShift(n) / 2;
  if (half === 0) return chi2Sf(threshold, df);
  if (half > 100) return 1; // średnia statystyka > 200 przy progu ok. 17: brak wykrycia ma szansę poniżej 10^−30
  const top = Math.ceil(half + 12 * Math.sqrt(half) + 30);
  let s = 0, logW = -half;
  for (let j = 0; j <= top; j++) {
    if (j > 0) logW += Math.log(half) - Math.log(j);
    if (logW > -40) s += Math.exp(logW) * chi2Sf(threshold, df + 2 * j);
  }
  return Math.min(1, s);
}
export function drawByteCounts(rng: Rng, n: number): number[] {
  const c = new Array<number>(BINS).fill(0);
  for (let i = 0; i < n; i++) c[(rng.next() >>> 24) % BINS]++;
  return c;
}
export const drawModCounts = (env: Env, n: number): number[] => drawByteCounts(env.rng(STREAM_MOD), n);

// ───────────── generator zespołu: glibc z ziarnem 2026 ─────────────
export const TEAM_SEED = 2026, BOTS = 10_000, ZONE_N = 6, GAP_DRAWS = 60_000, GAP_MAX = 10, STRIP = 40;
let teamCache: Float64Array | null = null;
/** 60 000 kolejnych stanów glibc (zakres 2^31) z ziarnem 2026. */
export function teamStates(): Float64Array {
  if (!teamCache) {
    const g = new Lcg(LCG_PRESETS.glibc, TEAM_SEED), xs = new Float64Array(GAP_DRAWS);
    for (let i = 0; i < GAP_DRAWS; i++) xs[i] = g.nextOutput();
    teamCache = xs;
  }
  return teamCache;
}
export function zoneCounts(): number[] {
  const xs = teamStates(), c = new Array<number>(ZONE_N).fill(0);
  for (let i = 0; i < BOTS; i++) c[xs[i] % ZONE_N]++;
  return c;
}
export const lowBits = (): number[] => Array.from(teamStates().subarray(0, BOTS), (x) => x % 2);
export const highBits = (): number[] => Array.from(teamStates().subarray(0, BOTS), (x) => Math.floor(x / 2 ** 30));
export const countRuns = (bits: readonly number[]): number => bits.reduce((s, b, i) => s + (i === 0 || b !== bits[i - 1] ? 1 : 0), 0);
export const runsOf = (bits: readonly number[]) => runsTest(bits, 0.5);
/** Test odstępów dla Holu (strefa 0): odstępy 0 … 9 osobno, dłuższe razem. */
export function holGaps() {
  const xs = teamStates(), vals = Array.from(xs, (x) => (x % ZONE_N) / ZONE_N);
  return gapTest(vals, 0, 1 / ZONE_N, GAP_MAX);
}
export const idealGapShare = (r: number): number => (1 / ZONE_N) * (1 - 1 / ZONE_N) ** r;

// ───────────── korelacja: LCG 3 × stan modulo 2^31 ─────────────
export const TRIPLE_LCG: LcgParams = { multiplier: 3, increment: 0, modulus: 2 ** 31 };
export const CORR_N = 10_000, SCATTER_N = 1500;
let corrCache: Float64Array | null = null;
export function corrValues(): Float64Array {
  if (!corrCache) {
    const g = new Lcg(TRIPLE_LCG, TEAM_SEED), us = new Float64Array(CORR_N);
    for (let i = 0; i < CORR_N; i++) us[i] = g.nextFloat();
    corrCache = us;
  }
  return corrCache;
}
export const corrR = (): number => serialCorrelation(corrValues(), 1).r;

// ───────────── trójki: RANDU, zachodzące trójki w 16³ kratkach ─────────────
export const TRIPLE_COUNT = 300_002, CELLS_AXIS = 16, CELLS = CELLS_AXIS ** 3, RANDU_SEED = 1;
/** Zachodzące trójki (x_i, x_{i+1}, x_{i+2}) w kratkach 16 × 16 × 16; zwraca liczebności kratek. */
export function tripleCounts(us: ArrayLike<number>): number[] {
  const c = new Array<number>(CELLS).fill(0), k = CELLS_AXIS;
  const cell = (u: number): number => Math.min(k - 1, Math.floor(u * k));
  for (let i = 0; i + 2 < us.length; i++) c[(cell(us[i]) * k + cell(us[i + 1])) * k + cell(us[i + 2])]++;
  return c;
}
export interface TripleSummary { stat: number; empty: number; tuples: number }
export function summarize(counts: readonly number[]): TripleSummary {
  return { stat: chiStat(counts), empty: counts.filter((v) => v === 0).length, tuples: counts.reduce((a, b) => a + b, 0) };
}
let randuCache: { counts: number[]; sum: TripleSummary } | null = null;
export function randuTriples(): { counts: number[]; sum: TripleSummary } {
  if (!randuCache) {
    const g = new Lcg(LCG_PRESETS.randu, RANDU_SEED), us = new Float64Array(TRIPLE_COUNT);
    for (let i = 0; i < TRIPLE_COUNT; i++) us[i] = g.nextFloat();
    const counts = tripleCounts(us);
    randuCache = { counts, sum: summarize(counts) };
  }
  return randuCache;
}
export function pcgTriples(env: Env): TripleSummary {
  const r = env.rng(STREAM_TRIPLE), us = new Float64Array(TRIPLE_COUNT);
  for (let i = 0; i < TRIPLE_COUNT; i++) us[i] = r.float();
  return summarize(tripleCounts(us));
}

// ───────────── odstępy urodzinowe ─────────────
export const BDAYS = 512, YEAR = 2 ** 24, YEARS = 300;
export const BDAY_MEAN = BDAYS ** 3 / (4 * YEAR);
export const LCG24: LcgParams = { multiplier: 1140671485, increment: 12820163, modulus: 2 ** 24 };
let lcg24Cache: number | null = null;
/** Średnia liczba powtórzonych odstępów na „rok” dla LCG o zakresie 2^24 (ziarno 1, 300 lat). */
export function lcg24Mean(): number {
  if (lcg24Cache === null) lcg24Cache = birthdaySpacingsTest(new Lcg(LCG24, 1), { years: YEARS }).totalRepeats / YEARS;
  return lcg24Cache;
}
export const pcgBdayMean = (env: Env): number => birthdaySpacingsTest(env.rng(STREAM_BDAY), { years: YEARS }).totalRepeats / YEARS;

// ───────────── wiele testów naraz ─────────────
export const TESTS = 100;
export const EXPECTED_FAILS = TESTS * ALPHA;
/** Szansa, że wśród 100 testów doskonałego generatora przekroczeń (progu o szansie `alpha`) będzie dokładnie k. */
export function failsPmf(k: number, alpha = ALPHA): number {
  let logC = 0;
  for (let i = 1; i <= k; i++) logC += Math.log(TESTS - k + i) - Math.log(i);
  return Math.exp(logC + k * Math.log(alpha) + (TESTS - k) * Math.log(1 - alpha));
}
export const failsBetween = (a: number, b: number, alpha = ALPHA): number => {
  let s = 0;
  for (let k = a; k <= b; k++) s += failsPmf(k, alpha);
  return s;
};
/** Zadanie 3: surowszy próg (1%), żeby rachunek nie powtarzał predykcji z kroku o bateriach (5%). */
export const Z3_ALPHA = 0.01, Z3_THRESHOLD = chi2QuantileUpper(Z3_ALPHA, DF), Z3_EXPECTED = TESTS * Z3_ALPHA;
/** Typowy zakres przekroczeń w jednej setce przy progu 1% (0–3: ok. 98% setek). */
export const Z3_LO = 0, Z3_HI = 3;
/** 100 razy chi-kwadrat równomierności na PCG, za każdym razem 10 000 nowych liczb. */
export function hundredPcgStats(env: Env, stream = STREAM_HUNDRED): number[] {
  const r = env.rng(stream), out: number[] = [], us = new Float64Array(N_CHI);
  for (let t = 0; t < TESTS; t++) {
    for (let i = 0; i < N_CHI; i++) us[i] = r.float();
    out.push(chiSquareUniformity(us, BINS).statistic);
  }
  return out;
}
export const SERIAL_THRESHOLD = chi2QuantileUpper(ALPHA, CELLS - 1), RANDU_CHUNK = 30_000;
let randuHundred: number[] | null = null;
/** 100 razy test trójek (rozłączne trójki, 16³ kratek) na kolejnych kawałkach RANDU po 30 000 liczb. */
export function hundredRanduStats(): number[] {
  if (!randuHundred) {
    const g = new Lcg(LCG_PRESETS.randu, RANDU_SEED), us = new Float64Array(RANDU_CHUNK), out: number[] = [];
    for (let t = 0; t < TESTS; t++) {
      for (let i = 0; i < RANDU_CHUNK; i++) us[i] = g.nextFloat();
      out.push(serialTest(us, 3, CELLS_AXIS).statistic);
    }
    randuHundred = out;
  }
  return randuHundred;
}

/** Werdykt zadania 3 (próg 1%): trafione w typowym zakresie 0–3; reszta (w tym 5 — próg 5% z kroku o bateriach) daleko. */
export function hundredVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  return g >= Z3_LO && g <= Z3_HI ? 'trafione' : 'daleko';
}

// ───────────── piaskownica: katalog, wyjście, bateria ─────────────
export const SANDBOX_GENS: GeneratorId[] = ['randu', 'minstd', 'glibc', 'numerical-recipes', 'java', 'xorshift32', 'xoshiro256**', 'xoroshiro128+', 'splitmix64', 'mt19937', 'pcg32', 'counter-hash'];
export const genName = (id: string): string => (id === 'lcg' ? 'LCG własny' : GENERATOR_CATALOG.find((g) => g.id === id)?.name ?? id);
export type OutMode = 'u' | 'bit' | 'mod';
export interface GenChoice { gen: string; mult: number; inc: number; bits: number; mode: OutMode; n: number }

export function makeGenerator(c: GenChoice, seed: number): Prng {
  if (c.gen === 'lcg') return new Lcg({ multiplier: c.mult, increment: c.inc, modulus: 2 ** c.bits }, seed, 'lcg', 'LCG własny');
  return createGenerator(c.gen as GeneratorId, seed);
}
const modOut = (o: number | bigint, n: number): number => (typeof o === 'bigint' ? Number(o % BigInt(n)) : o % n);

/**
 * Źródło do baterii: tryb „liczba 0–1” to sam generator; tryby „najniższa lampka” i „wyjście % n” dają symbol k
 * z 0 … n − 1, który rozsmarowujemy na ułamek (k + losowy ułamek PCG) / n. Doskonały generator symboli daje wtedy
 * doskonale równe ułamki, a każda regularność symboli zostaje w ułamkach.
 */
export function outputSource(c: GenChoice, seed: number, jitter: Rng): Uint32Source {
  const g = makeGenerator(c, seed);
  if (c.mode === 'u') return g;
  const n = c.mode === 'bit' ? 2 : c.n;
  return { next: () => Math.floor(((modOut(g.nextOutput(), n) + jitter.float()) / n) * 2 ** 32) };
}

export type Verdict = 'zgodnie' | 'podejrzane' | 'porażka' | 'za mało danych';
export const verdictOf = (p: number): Verdict => (!(p >= FAIL_P) ? 'porażka' : p < SUSPECT_P ? 'podejrzane' : 'zgodnie');
export interface BatteryRow { name: string; stat: number; expected: number; p: number; verdict: Verdict }
/** Oczekiwane wartości miar baterii: 99, 4 095, 0, 30, 0, 20 × 2. */
export const BATTERY_EXPECTED = [99, CELLS - 1, 0, 30, 0, 20 * BDAY_MEAN];
export function battery(src: Uint32Source, count: number): BatteryRow[] {
  const rows = randomnessBattery(src, { count });
  return rows.map((r, i) => {
    let v = verdictOf(r.pValue);
    if (i === 1 && Math.floor(count / 3) / CELLS < 1) v = 'za mało danych';
    if (i === 3 && count * 0.01 * 0.9 ** 29 < 1) v = 'za mało danych';
    return { name: r.name, stat: r.statistic, expected: BATTERY_EXPECTED[i], p: r.pValue, verdict: v };
  });
}
export const REPEATS = 100, REPEAT_COUNT = 20_000;
