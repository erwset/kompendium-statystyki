/**
 * Lekcja 4.8 — model: stałe i czyste rachunki (bez tekstów). Rejestr 8 lampek liczy ta lekcja, xorshift32 / xorshift64 /
 * fmix32 / SplitMix64 — src/stats/generators.ts. Liczby kroków są stałe (temat lekcji); od `env.seed` zależy tylko
 * drugi stan bazowy w kroku 5 (STREAM_BASE) — „ta sama zmiana lampki na innym stanie”.
 */
import type { Env } from '../../engine/types';
import {
  Xorshift32, Xorshift64, bitAt, fmix32, hammingDistance, popCount, splitmix64Step, xorshift32Substeps,
} from '../../stats/generators';

export const DEFAULT_SEED_48 = 7;
export const STREAM_BASE = 1;
export const TWO32 = 2 ** 32;
export const MAX32 = TWO32 - 1;

// ───────────────────────────── rejestr 8 lampek ─────────────────────────────

export const LFSR_W = 8;
/** Lampki-odczepy: z nich powstaje nowa lampka z lewej. */
export const TAPS = [0, 2, 3, 4] as const;
export const LFSR_STATES = 2 ** LFSR_W;
/** Nowa lampka = XOR lampek-odczepów. */
export const lfsrNewLamp = (s: number): number => TAPS.reduce<number>((acc, t) => acc ^ bitAt(s, t), 0);
/** Wszystkie lampki o jedno w prawo, nowa lampka z lewej. */
export const lfsrStep = (s: number): number => ((s >>> 1) | (lfsrNewLamp(s) << (LFSR_W - 1))) & (LFSR_STATES - 1);
/** Stan startowy i `steps` kolejnych. */
export function lfsrSeq(start: number, steps: number): number[] {
  const out = [start];
  for (let i = 0; i < steps; i++) out.push(lfsrStep(out[i]));
  return out;
}
/** Po ilu krokach stan wraca do siebie (zero: 1, bo stoi w miejscu). */
export function lfsrPeriod(start: number): number {
  let s = lfsrStep(start), n = 1;
  while (s !== start && n <= LFSR_STATES) { s = lfsrStep(s); n++; }
  return n;
}
/** Krok 1: stan sprzed kroku, historia od jedynki i prawdziwy następny stan. */
export const LFSR_PRED_START = 16;
export const LFSR_HISTORY = lfsrSeq(1, 4);
export const LFSR_PRED_TRUTH = lfsrStep(LFSR_PRED_START);
export const LFSR_PRED_NAMED = [LFSR_PRED_START >>> 1, (LFSR_PRED_START >>> 1) + 1] as const;
export const LFSR_TAP_VALUES = TAPS.map((t) => bitAt(LFSR_PRED_START, t));
/** Krok 2: pełny obieg od jedynki. */
export const LFSR_PERIOD = lfsrPeriod(1);
export const LFSR_CYCLE = lfsrSeq(1, LFSR_PERIOD);
export const LFSR_VISITED = new Set(LFSR_CYCLE.slice(0, LFSR_PERIOD)).size;

// ───────────────────────────── xorshift32 ─────────────────────────────

export const SHIFTS = [13, 17, 5] as const;
export const WORD = 32;
const XS32 = new Xorshift32(1);
export const xs32 = (x: number): number => XS32.step(x).state;
/** Krok 3: trzy podkroki od stanu 1. */
export const XS_START = 1;
export const XS_SUBSTEPS = xorshift32Substeps(XS_START);
export const XS_PERIOD = TWO32 - 1;
export const XS_SEEDS = [1, 2, 3] as const;
export const XS_FIRST = XS_SEEDS.map((s) => xs32(s));

// ───────────────────────────── ogólny generator (kroki 4–6, piaskownica) ─────────────────────────────

export type GenId = 'lfsr8' | 'xs32' | 'xs64' | 'fmix32';
export interface Gen { id: GenId; width: number; shifts: readonly number[]; step: (x: bigint) => bigint }
const M32 = 0xffffffffn;
const X64 = new Xorshift64(1);
export function makeGen(id: GenId, shifts: readonly number[] = SHIFTS): Gen {
  const [a, b, c] = shifts.map(BigInt);
  switch (id) {
    case 'lfsr8': return { id, width: LFSR_W, shifts, step: (x) => BigInt(lfsrStep(Number(x))) };
    case 'xs32': return { id, width: WORD, shifts, step: (x) => { let v = x; v ^= (v << a) & M32; v ^= v >> b; v ^= (v << c) & M32; return v; } };
    case 'xs64': return { id, width: 64, shifts, step: (x) => X64.step(x).state };
    case 'fmix32': return { id, width: WORD, shifts, step: (x) => BigInt(fmix32(Number(x))) };
  }
}
export const isDefaultShifts = (sh: readonly number[]): boolean => SHIFTS.every((v, i) => v === sh[i]);
/** Lampki liczby (najstarsza pierwsza). */
export const bitsOfBig = (x: bigint, w: number): number[] => Array.from({ length: w }, (_, i) => Number((x >> BigInt(w - 1 - i)) & 1n));
const onesOf = (x: bigint): number => { let n = 0; for (let v = x; v > 0n; v >>= 1n) n += Number(v & 1n); return n; };

export interface TraceRow { a: number[]; b: number[]; count: number }
export interface Trace { width: number; rows: TraceRow[]; counts: number[] }
const traces = new Map<string, Trace>();
/** Dwa stany różniące się lampką `lamp` (ziarno i ziarno z odwróconą lampką) po 0…steps krokach. Wynik zapamiętany. */
export function traceOf(gen: Gen, seed: bigint, lamp: number, steps: number): Trace {
  const key = `${gen.id}|${gen.shifts.join()}|${seed}|${lamp}|${steps}`;
  const hit = traces.get(key);
  if (hit) return hit;
  const mask = (1n << BigInt(gen.width)) - 1n;
  let a = seed & mask, b = a ^ (1n << BigInt(lamp));
  const rows: TraceRow[] = [];
  for (let k = 0; k <= steps; k++) {
    if (k > 0) { a = gen.step(a); b = gen.step(b); }
    rows.push({ a: bitsOfBig(a, gen.width), b: bitsOfBig(b, gen.width), count: onesOf(a ^ b) });
  }
  const t = { width: gen.width, rows, counts: rows.map((r) => r.count) };
  if (traces.size > 400) traces.clear();
  traces.set(key, t);
  return t;
}
/** Tylko liczby różnych lampek (bez rozpisywania lampek) — do średnich po wszystkich lampkach. */
function countsOf(gen: Gen, seed: bigint, lamp: number, steps: number): number[] {
  const mask = (1n << BigInt(gen.width)) - 1n;
  let a = seed & mask, b = a ^ (1n << BigInt(lamp));
  const out = [onesOf(a ^ b)];
  for (let k = 1; k <= steps; k++) { a = gen.step(a); b = gen.step(b); out.push(onesOf(a ^ b)); }
  return out;
}
const means = new Map<string, { counts: number[][]; mean: number[]; sum: number[] }>();
/** Zmiana każdej z lamp po kolei: liczby różnych lampek po krokach 0…steps, średnia i suma po wszystkich lampkach. */
export function allLamps(gen: Gen, seed: bigint, steps: number): { counts: number[][]; mean: number[]; sum: number[] } {
  const key = `${gen.id}|${gen.shifts.join()}|${seed}|${steps}`;
  const hit = means.get(key);
  if (hit) return hit;
  const counts = Array.from({ length: gen.width }, (_, j) => countsOf(gen, seed, j, steps));
  const sum = counts[0].map((_, k) => counts.reduce((acc, c) => acc + c[k], 0));
  const r = { counts, sum, mean: sum.map((v) => v / gen.width) };
  if (means.size > 100) means.clear();
  means.set(key, r);
  return r;
}

/** Kroki 4–5: ziarna 2026 i 2027 (różnią się lampką 0), diagram do kroku 8, próg „pełnego mieszania”. */
export const AV_BASE = 2026;
export const AV_STEPS = 8;
export const AV_PREDICT_STEPS = 1;
export const AV_THRESHOLD = 15;
export const HALF = WORD / 2;
export const XS32_GEN = makeGen('xs32');
export const avTrace = (lamp: number, base: number = AV_BASE): Trace => traceOf(XS32_GEN, BigInt(base), lamp, AV_STEPS);
export const AV_ALL = allLamps(XS32_GEN, BigInt(AV_BASE), AV_STEPS);
/** Pierwszy krok, po którym średnia sięga progu. */
export const MIX_K = AV_ALL.mean.findIndex((m) => m >= AV_THRESHOLD);
export const MIX_SUM = AV_ALL.sum[MIX_K];
export const MIX_MEAN = AV_ALL.mean[MIX_K];
/** Różnica po jednym kroku: lampki różne (numery od najwyższej). */
export const litLamps = (x: number): number[] => Array.from({ length: WORD }, (_, i) => WORD - 1 - i).filter((i) => bitAt(x, i) === 1);
export function diffAfter(mask: number, k: number): number {
  let x = mask >>> 0;
  for (let i = 0; i < k; i++) x = xs32(x);
  return x;
}
export const lampMask = (lamp: number): number => (2 ** lamp) >>> 0;
/** Lampka różna na starcie → nr lampek różnych po k krokach (liniowość: wystarczy ślad samej różnicy). */
export const diffLamps = (lamp: number, k: number): number[] => litLamps(diffAfter(lampMask(lamp), k));

/** fmix32 po jednym wywołaniu: średnio ile lampek się zmienia (wejścia 1…FMIX_INPUTS, każda z 32 lamp). */
export const FMIX_INPUTS = 2000;
let fmixMeanCache: number | null = null;
export function fmixMean(): number {
  if (fmixMeanCache === null) {
    let total = 0;
    for (let x = 1; x <= FMIX_INPUTS; x++) for (let j = 0; j < WORD; j++) total += hammingDistance(fmix32(x), fmix32((x ^ (1 << j)) >>> 0));
    fmixMeanCache = total / (FMIX_INPUTS * WORD);
  }
  return fmixMeanCache;
}

// ───────────────────────────── boty z ziarnami 1–1000 ─────────────────────────────

export const BOTS = 1000;
export const PAIRS = BOTS - 1;
export const ARENA_P = 0.2;
export const D_ONE = 1;
export const D_FIVE = 5;
/** Ile razy wywołać xorshift32, żeby odrzucić d liczb i wziąć następną. */
export const stepsFor = (d: number): number => d + 1;
export function nthOutput(seed: number, d: number): number {
  let x = seed >>> 0;
  for (let i = 0; i <= d; i++) x = xs32(x);
  return x;
}
/** Ziarno bota przez SplitMix64 (dolne 32 bity; zero → 1, bo zero to martwy stan). */
export function splitSeed(n: number): number {
  const v = Number(splitmix64Step(BigInt(n)).output & M32);
  return v === 0 ? 1 : v;
}
export interface BotStats {
  first: number[];
  arena: number;
  /** table[najwyższa lampka bota n][najwyższa lampka bota n + 1]. */
  table: number[][];
  same: number;
  both: number;
}
const bots = new Map<string, BotStats>();
export function botStats(split: boolean, d: number): BotStats {
  const key = `${split}|${d}`;
  const hit = bots.get(key);
  if (hit) return hit;
  const first = Array.from({ length: BOTS }, (_, i) => nthOutput(split ? splitSeed(i + 1) : i + 1, d));
  const inArena = (v: number): boolean => v / TWO32 < ARENA_P;
  const table = [[0, 0], [0, 0]];
  let arena = 0, both = 0;
  first.forEach((v, i) => {
    if (inArena(v)) arena++;
    if (i < PAIRS) {
      table[bitAt(v, 31)][bitAt(first[i + 1], 31)]++;
      if (inArena(v) && inArena(first[i + 1])) both++;
    }
  });
  const r = { first, arena, table, same: table[0][0] + table[1][1], both };
  bots.set(key, r);
  return r;
}
/** Pary (n, n + 1) według tego, czy bot jest w Arenie. */
export function arenaPairs(st: BotStats): { both: number; onlyN: number; onlyNext: number; none: number } {
  const r = { both: 0, onlyN: 0, onlyNext: 0, none: 0 };
  for (let i = 0; i < PAIRS; i++) {
    const a = st.first[i] / TWO32 < ARENA_P, b = st.first[i + 1] / TWO32 < ARENA_P;
    if (a && b) r.both++; else if (a) r.onlyN++; else if (b) r.onlyNext++; else r.none++;
  }
  return r;
}
export const EXP_ARENA = BOTS * ARENA_P;
export const SD_ARENA = Math.sqrt(BOTS * ARENA_P * (1 - ARENA_P));
export const EXP_BOTH = PAIRS * ARENA_P * ARENA_P;
/**
 * Typowy rozrzut liczby par „obaj w Arenie” przy niezależnych botach. Sąsiednie pary (n, n + 1) i (n + 1, n + 2)
 * dzielą bota, więc ich wskaźniki są skorelowane: kowariancja = p³ − p⁴. Wariancja = liczba par × p² × (1 − p²)
 * + 2 × (liczba par − 1) × (p³ − p⁴).
 */
export const SD_BOTH = Math.sqrt(
  PAIRS * ARENA_P ** 2 * (1 - ARENA_P ** 2) + 2 * (PAIRS - 1) * (ARENA_P ** 3 - ARENA_P ** 4),
);
/** Komórka „obaj w Arenie” odbiega od oczekiwanej o więcej niż 3 typowe rozrzuty. */
export const bothOff = (both: number): boolean => Math.abs(both - EXP_BOTH) > 3 * SD_BOTH;
/** Ile typowych rozrzutów od oczekiwanej (ze znakiem) leży odsetek botów w Arenie. */
export const arenaZ = (arena: number): number => (arena - EXP_ARENA) / SD_ARENA;

/** Pary (n, n + 1) pogrupowane według układu zmienionych lampek (n XOR (n + 1)) i wzór różnic po k krokach. */
export interface MaskGroup { mask: number; pairs: number; diff: number; top: number }
export function maskGroups(k: number): MaskGroup[] {
  const by = new Map<number, number>();
  for (let n = 1; n <= PAIRS; n++) by.set((n ^ (n + 1)) >>> 0, (by.get(n ^ (n + 1)) ?? 0) + 1);
  return [...by].sort((x, y) => x[0] - y[0]).map(([mask, pairs]) => {
    const diff = diffAfter(mask, k);
    return { mask, pairs, diff, top: bitAt(diff, 31) };
  });
}
/** Krok 6: po 5 odrzuconych liczbach liczba bota to szósty wynik generatora. */
export const GROUPS_FIVE = maskGroups(stepsFor(D_FIVE));
export const EVEN_PAIRS = GROUPS_FIVE.find((g) => g.mask === 1)!.pairs;
export const PATTERN_FIVE = diffAfter(1, stepsFor(D_FIVE));
export const PATTERN_FIVE_LIT = popCount(PATTERN_FIVE);
export const TOP_DIFF_PAIRS = GROUPS_FIVE.reduce((acc, g) => acc + g.top * g.pairs, 0);
/** Numery botów n (pary n, n + 1) z różną najwyższą lampką po 5 odrzuconych. */
export const topDiffBots = (): number[] => Array.from({ length: PAIRS }, (_, i) => i + 1).filter((n) => bitAt(diffAfter((n ^ (n + 1)) >>> 0, stepsFor(D_FIVE)), 31) === 1);

export const STATS_NUM = botStats(false, 0);
export const STATS_ONE = botStats(false, D_ONE);
export const STATS_FIVE = botStats(false, D_FIVE);
export const STATS_SPLIT = botStats(true, 0);

// ───────────────────────────── kroki, wspólne pomocniki ─────────────────────────────

export const STEP_ORDER = ['rejestr', 'okres', 'xorshift', 'lawina', 'mieszanie', 'sasiedzi', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Drugi stan bazowy kroku 5 (inny niż AV_BASE, niezerowy): ta sama zmiana lampki na innym stanie. */
export function drawBase(env: Env): number {
  const v = env.rng(STREAM_BASE).int(1, MAX32);
  return v === AV_BASE ? v + 1 : v;
}

/** Predykcje: liczba lampek (blisko = dwie lampki obok). */
export function lampsVerdict(answer: number, truth: number, named: readonly number[], near: number): 'trafione' | 'blisko' | 'daleko' {
  if (answer === truth) return 'trafione';
  if (named.includes(answer)) return 'daleko';
  return Math.abs(answer - truth) <= near ? 'blisko' : 'daleko';
}
/** Predykcja stanu rejestru: dokładnie; nazwane pomyłki — daleko; jedna lampka różnicy — blisko. */
export function stateVerdict(answer: number, truth: number, named: readonly number[]): 'trafione' | 'blisko' | 'daleko' {
  if (answer === truth) return 'trafione';
  if (named.includes(answer)) return 'daleko';
  return Number.isInteger(answer) && answer >= 0 && answer < LFSR_STATES && hammingDistance(answer, truth) === 1 ? 'blisko' : 'daleko';
}
/** Predykcja liczby par: trafione ±5, blisko = prawie wszystkie, nazwana pomyłka (ok. połowa) — daleko. */
export const PAIRS_TOL = 5;
export const PAIRS_NEAR_FROM = 900;
export function pairsVerdict(answer: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(answer - truth) <= PAIRS_TOL) return 'trafione';
  return answer >= PAIRS_NEAR_FROM && answer <= PAIRS ? 'blisko' : 'daleko';
}
export const HALF_PAIRS = Math.round(PAIRS / 2);
