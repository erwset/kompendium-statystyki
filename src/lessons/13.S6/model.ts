/**
 * Lekcja 13.S6 — model (bez tekstów): dzień z restartem serwera, ziarna sesji, odrodzenia, bateria 20 testów,
 * dane łupów z ponowionymi wysyłkami.
 *
 * Dzień: 10 000 sesji; 600 startuje w ciągu 2 s po restarcie o 4:00, reszta jednostajnie w ciągu doby.
 * Czas startu losujemy w mikrosekundach (milisekundy = część całkowita z µs / 1000), więc źródło „zegar ms”
 * i „zegar µs” różnią się tylko rozdzielczością. Ziarno z zegara: (1 103 515 245 × czas + 12 345) mod 2³¹.
 * Odrodzenie k = (k-ty stan LCG od ziarna) mod 6. Naprawa: ziarno = SplitMix64(skrót(gracz_id, sesja_id)),
 * odrodzenia z górnych bitów SplitMix64 metodą odrzucania.
 */
import type { Env } from '../../engine/types';
import {
  LCG_PRESETS, Pcg32, SplitMix64, birthdaySpacingsTest, chiSquareCounts, chiSquareUniformity, gapTest, hashPair32,
  runsTest, serialCorrelation, serialTest, splitmix64Step, type ChiSquareResult,
} from '../../stats/generators';
import { adjustHolm } from '../../stats/htest-multiple';
import type { Rng } from '../../stats/rng';
import { logFactorial } from '../../stats/special';
import { SPAWN_POINTS } from '../../world';

// ───────────── stałe ─────────────
export const LCG = LCG_PRESETS.glibc;                 // a = 1 103 515 245, c = 12 345, m = 2³¹
export const SEED_SPACE = LCG.modulus;                // 2 147 483 648
export const SEED_BITS = Math.log2(SEED_SPACE);       // 31
export const K = SPAWN_POINTS.length;                 // 6 punktów odrodzenia
export const SESSIONS = 10_000, RUSH = 600, RUSH_MS = 2_000, RESTART_H = 4, DAY_MS = 86_400_000;
export const PER_SESSION = 5;
export const SPAWNS = SESSIONS * PER_SESSION;         // 50 000
export const PAIRS = SESSIONS * (PER_SESSION - 1);    // 40 000
export const CELLS = K * K;                            // 36
export const TESTS = 20, BATTERY_N = 100_000, ALPHA = 0.05;
export const BITS_SHOWN = 16;
export const S_DAY = 1, S_BATTERY = 2, S_LOOT = 3;
// zadanie 1 i pułapka 3: łupy
export const OPENS = 100_000, RARE_P = 0.01, RARE_SEEN = 1_200, RARE_DEDUP = 1_010, RESEND_P = 0.19;
// zadanie 2 i 3
export const Z2_SESSIONS = 50_000, Z3_RUSH = 1_200, Z3_RUSH_MS = 3_000;
// pułapka 2
export const BIG_SESSIONS = 100_000;
export const MOD_LIMIT = 1_000;                        // zadanie 1, etap 2: „% 1 000” na 32 bitach

export const STEP_ORDER = ['kolizje', 'zegar', 'histogram', 'pary', 'naprawa', 'bateria', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────── kotwice bez losowania ─────────────
/** Oczekiwana liczba par z tym samym ziarnem = n × (n − 1) / 2 / liczba możliwych wartości. */
export const pairsExpected = (n: number, space: number): number => (n * (n - 1)) / 2 / space;
export const EXP_RANDOM = pairsExpected(SESSIONS, SEED_SPACE);           // 0,0233
export const EXP_RUSH = pairsExpected(RUSH, RUSH_MS);                    // 89,85
export const EXP_REST = pairsExpected(SESSIONS - RUSH, DAY_MS);          // 0,51
export const EXP_64 = pairsExpected(SESSIONS, 2 ** 64);                  // 2,7 × 10⁻¹²
export const EXP_BIG = pairsExpected(BIG_SESSIONS, SEED_SPACE);          // 2,33
export const MOD_REST = SEED_SPACE % K;                                  // 2
export const MOD_Q = Math.floor(SEED_SPACE / K);                         // 357 913 941
export const FALSE_ALARM = 1 - (1 - ALPHA) ** TESTS;                     // 0,64
export const LOOT_SD = Math.sqrt(OPENS * RARE_P * (1 - RARE_P));         // 31,46
export const LOOT_EXP = OPENS * RARE_P;                                  // 1 000
export const MOD_BIAS_REST = 2 ** 32 % MOD_LIMIT;                        // 296
export const MOD_BIAS_REL = 1 / Math.floor(2 ** 32 / MOD_LIMIT);         // 2,3 × 10⁻⁷

/** log10 szansy P(X ≥ k) dla Poissona o małej średniej λ (suma kilkudziesięciu wyrazów od k w górę). */
export function log10PoissonAtLeast(k: number, lambda: number): number {
  if (k <= 0) return 0;
  const lead = -lambda + k * Math.log(lambda) - logFactorial(k);
  let s = 0, term = 1;
  for (let j = 0; j < 60; j++) { s += term; term *= lambda / (k + j + 1); }
  return (lead + Math.log(s)) / Math.LN10;
}

// ───────────── generatory ─────────────
export type GenKind = 'lcg-mod' | 'lcg-top' | 'pcg32' | 'splitmix64';
export type Source = 'zegar-ms' | 'zegar-us' | 'skrot';
export type Bits = 16 | 24 | 31 | 32 | 64;

/** Jeden krok LCG: (1 103 515 245 × stan + 12 345) mod 2³¹ — dokładnie (Math.imul liczy modulo 2³²). */
export const lcgStep = (s: number): number => (Math.imul(LCG.multiplier, s) + LCG.increment) & 0x7fffffff;
const Q6 = Math.floor(2 ** 32 / K);
/** Metoda odrzucania na górnych bitach: u < 6 × q → punkt = część całkowita z u / q; inaczej losuj znowu. */
function spawnTop(next: () => number): number {
  for (;;) { const u = next(); if (u < Q6 * K) return Math.floor(u / Q6); }
}
export interface Gen { next(): number; spawn(): number; bit(): number }
/** Generator odrodzeń z danego ziarna. `next` — 32 bity (dla LCG: stan × 2, czyli górne bity na swoim miejscu). */
export function makeGen(kind: GenKind, seed: bigint): Gen {
  if (kind === 'lcg-mod' || kind === 'lcg-top') {
    let s = Number(seed & 0x7fffffffn);
    const next = (): number => { s = lcgStep(s); return s * 2; };
    return { next, bit: () => { s = lcgStep(s); return s & 1; },
      spawn: kind === 'lcg-mod' ? () => { s = lcgStep(s); return s % K; } : () => spawnTop(next) };
  }
  const g = kind === 'pcg32' ? new Pcg32(Number(seed & 0xfffffffffffffn)) : new SplitMix64(seed);
  const next = (): number => g.next();
  return { next, bit: () => g.next() & 1, spawn: () => spawnTop(next) };
}

const mask = (bits: Bits): bigint => (1n << BigInt(bits)) - 1n;
/** Ziarno sesji: zegar (do 31 bitów — przepis LCG z pytania; 32 i 64 bity — SplitMix64 czasu) albo skrót identyfikatorów. */
export function seedOf(source: Source, bits: Bits, tUs: number, gracz: number, sesja: number): bigint {
  let s: bigint;
  if (source !== 'skrot') {
    const t = source === 'zegar-ms' ? Math.floor(tUs / 1000) : tUs;
    s = bits <= 31 ? BigInt(lcgStep(t)) : splitmix64Step(BigInt(t)).output;
  } else {
    s = splitmix64Step((BigInt(hashPair32(gracz, sesja)) << 32n) | BigInt(hashPair32(sesja, gracz ^ 0x5bd1e995))).output;
  }
  return s & mask(bits);
}

// ───────────── dzień ─────────────
export interface DayCfg { n: number; rush: number; rushMs: number; source: Source; bits: Bits; gen: GenKind; spawns?: boolean }
export const STEP_CFG: DayCfg = { n: SESSIONS, rush: RUSH, rushMs: RUSH_MS, source: 'zegar-ms', bits: 31, gen: 'lcg-mod' };
export const FIX_CFG: DayCfg = { ...STEP_CFG, source: 'skrot', bits: 64, gen: 'splitmix64' };

export interface Day {
  n: number; rush: number; rushMs: number; ticks: number;   // ticks — liczba możliwych chwil startu w tłoku
  hours: number[];                                          // starty w każdej godzinie doby
  rushX: number[]; rushLevel: number[]; rushShared: boolean[]; // tłok: chwila startu [ms od restartu], piętro, czy dzieli ziarno
  pairs: number; rushPairs: number; sharing: number;        // pary z tym samym ziarnem, w tym w tłoku; sesje dzielące ziarno
  counts: number[]; table: number[]; bits: number[];        // liczebności odrodzeń, tablica par 6 × 6 (wiersz = poprzedni), ostatnie bity
}

const dayCache = new Map<string, Day>();
/** Jeden dzień telemetrii z danego strumienia. Te same (ziarno, n, tłok) → te same starty i gracze przy każdym źródle. */
export function simulateDay(env: Env, cfg: DayCfg): Day {
  const key = `${env.seed}|${JSON.stringify(cfg)}`;
  const hit = dayCache.get(key);
  if (hit) return hit;
  const rng = env.rng(S_DAY);
  const n = cfg.n, rush = Math.min(cfg.rush, n), rushUs = Math.round(cfg.rushMs * 1000);
  const tUs: number[] = [], gracz: number[] = [];
  for (let i = 0; i < n; i++) {
    tUs.push(i < rush ? RESTART_H * 3_600_000_000 + rng.int(0, rushUs - 1) : rng.int(0, DAY_MS - 1) * 1000 + rng.int(0, 999));
    gracz.push(rng.int(1, 0x7fffffff));
  }
  const seeds = tUs.map((t, i) => seedOf(cfg.source, cfg.bits, t, gracz[i], i + 1));
  const groups = new Map<bigint, number>();
  for (const s of seeds) groups.set(s, (groups.get(s) ?? 0) + 1);
  let pairs = 0, sharing = 0;
  for (const c of groups.values()) if (c > 1) { pairs += (c * (c - 1)) / 2; sharing += c; }
  const rushGroups = new Map<bigint, number>();
  for (let i = 0; i < rush; i++) rushGroups.set(seeds[i], (rushGroups.get(seeds[i]) ?? 0) + 1);
  let rushPairs = 0;
  for (const c of rushGroups.values()) rushPairs += (c * (c - 1)) / 2;
  const hours = new Array<number>(24).fill(0);
  for (const t of tUs) hours[Math.floor(t / 3_600_000_000)]++;
  const us = cfg.source === 'zegar-us';
  const level = new Map<number, number>(), rushX: number[] = [], rushLevel: number[] = [], rushShared: boolean[] = [];
  for (let i = 0; i < rush; i++) {
    const off = tUs[i] - RESTART_H * 3_600_000_000, tick = us ? off : Math.floor(off / 1000);
    const lv = level.get(tick) ?? 0;
    level.set(tick, lv + 1);
    rushX.push(us ? off / 1000 : tick); rushLevel.push(lv); rushShared.push((groups.get(seeds[i]) ?? 0) > 1);
  }
  const counts = new Array<number>(K).fill(0), table = new Array<number>(CELLS).fill(0), bits: number[] = [];
  if (cfg.spawns !== false) {
    for (const s of seeds) {
      const g = makeGen(cfg.gen, s);
      let prev = -1;
      for (let k = 0; k < PER_SESSION; k++) {
        const sp = g.spawn();
        counts[sp]++;
        if (prev >= 0) table[prev * K + sp]++;
        prev = sp;
      }
    }
    if (n > 0) { const g = makeGen(cfg.gen, seeds[0]); for (let k = 0; k < BITS_SHOWN; k++) bits.push(g.bit()); }
  }
  const day: Day = { n, rush, rushMs: cfg.rushMs, ticks: us ? rushUs : cfg.rushMs, hours, rushX, rushLevel, rushShared, pairs, rushPairs, sharing, counts, table, bits };
  if (dayCache.size > 40) dayCache.clear();
  dayCache.set(key, day);
  return day;
}

export const chiOf = (counts: readonly number[]): ChiSquareResult => chiSquareCounts(counts);
export const emptyCells = (table: readonly number[]): number => table.filter((c) => c === 0).length;
export const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
/** Suma (zaobserwowane − oczekiwane)² przy równych oczekiwanych. */
export function sqDev(counts: readonly number[]): { e: number; s: number } {
  const e = sumOf(counts) / counts.length;
  return { e, s: counts.reduce((a, c) => a + (c - e) ** 2, 0) };
}

// ───────────── bateria 20 testów ─────────────
type UTest = (u: Float64Array) => number;
const U_TESTS: UTest[] = [
  (u) => chiSquareUniformity(u, 10).pValue, (u) => chiSquareUniformity(u, 100).pValue, (u) => chiSquareUniformity(u, 1000).pValue,
  (u) => serialTest(u, 2, 8).pValue, (u) => serialTest(u, 2, 64).pValue, (u) => serialTest(u, 3, 4).pValue,
  (u) => serialTest(u, 3, 8).pValue, (u) => serialTest(u, 3, 16).pValue,
  (u) => runsTest(u, 0.5).pValue, (u) => gapTest(u, 0, 0.1, 30).pValue, (u) => gapTest(u, 0.5, 1, 10).pValue,
  (u) => gapTest(u, 0.9, 1, 30).pValue,
  (u) => serialCorrelation(u, 1).pValue, (u) => serialCorrelation(u, 2).pValue, (u) => serialCorrelation(u, 5).pValue,
];
type SpTest = (sp: Uint8Array) => number;
function pairCounts(sp: Uint8Array, f: (a: number, b: number) => number, cells: number): number[] {
  const c = new Array<number>(cells).fill(0);
  for (let i = 0; i + 1 < sp.length; i += 2) c[f(sp[i], sp[i + 1])]++;
  return c;
}
const SP_TESTS: SpTest[] = [
  (sp) => { const c = new Array<number>(K).fill(0); for (const v of sp) c[v]++; return chiSquareCounts(c).pValue; },
  (sp) => chiSquareCounts(pairCounts(sp, (a, b) => a * K + b, CELLS)).pValue,
  (sp) => chiSquareCounts(pairCounts(sp, (a, b) => (a & 1) * 2 + (b & 1), 4)).pValue,
  (sp) => runsTest(Array.from(sp, (v) => v & 1), 0.5).pValue,
];
/** Numer testu, przy którym zaczynają się testy na samych odrodzeniach (po testach na liczbach z [0, 1) i odstępach urodzinowych). */
export const SPAWN_TEST_FROM = U_TESTS.length + 1;

/** Ziarno i-tego testu baterii (każdy test na własnym, niezależnym ciągu). */
const testSeed = (base: number, i: number): bigint => (BigInt(hashPair32(base, i)) << 32n) | BigInt(hashPair32(i ^ 0x2545f491, base));

/** Wartość p jednego testu baterii (0…19) dla generatora `kind`; ciąg ma `n` wyjść. */
export function batteryTest(kind: GenKind, base: number, i: number, n: number = BATTERY_N): number {
  const g = makeGen(kind, testSeed(base, i));
  if (i < U_TESTS.length) {
    const u = new Float64Array(n);
    for (let j = 0; j < n; j++) u[j] = g.next() / 4294967296;
    return U_TESTS[i](u);
  }
  if (i === U_TESTS.length) return birthdaySpacingsTest({ next: g.next }, { years: 20 }).pValue;
  const sp = new Uint8Array(n);
  for (let j = 0; j < n; j++) sp[j] = g.spawn();
  return SP_TESTS[i - U_TESTS.length - 1](sp);
}

const batteryCache = new Map<string, number[]>();
export function battery(kind: GenKind, base: number, n: number = BATTERY_N): number[] {
  const key = `${kind}|${base}|${n}`;
  const hit = batteryCache.get(key);
  if (hit) return hit;
  const ps = Array.from({ length: TESTS }, (_, i) => batteryTest(kind, base, i, n));
  if (batteryCache.size > 40) batteryCache.clear();
  batteryCache.set(key, ps);
  return ps;
}
export const batteryBase = (env: Env): number => env.rng(S_BATTERY).int(0, 0xffffffff);

export interface BatteryRead { minP: number; minAt: number[]; below: number; holmMin: number; holmAny: boolean }
/** Odczyt baterii: najmniejsze p (wszystkie testy z tym p), ile poniżej 0,05, Holm. */
export function readBattery(ps: readonly number[]): BatteryRead {
  const minP = Math.min(...ps), minAt = ps.flatMap((p, i) => (p === minP ? [i] : []));
  const h = adjustHolm(ps, ALPHA);
  return { minP, minAt, below: ps.filter((p) => p < ALPHA).length, holmMin: Math.min(...h.adjusted), holmAny: h.discoveries > 0 };
}

// ───────────── łupy (pułapka 3) ─────────────
export interface Loot { rare: number; resent: number }
export function drawLoot(rng: Rng): Loot {
  let rare = 0, resent = 0;
  for (let i = 0; i < OPENS; i++) if (rng.bool(RARE_P)) rare++;
  for (let i = 0; i < rare; i++) if (rng.bool(RESEND_P)) resent++;
  return { rare, resent };
}

// ───────────── oceny predykcji ─────────────
export type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Krok 1: prawda 0,023. Zero („2 mld możliwości”) i setki (pomylone z obserwacją) — daleko. */
export function collisionVerdict(g: number): Verdict {
  if (!(g > 0) || g > 1) return 'daleko';
  return g >= 0.01 && g <= 0.05 ? 'trafione' : 'blisko';
}
/** Krok 4: prawda z danych (zawsze 18); 0 — daleko. */
export function emptyVerdict(g: number, truth: number): Verdict {
  if (g === 0 && truth > 3) return 'daleko';
  const d = Math.abs(g - truth);
  return d === 0 ? 'trafione' : d <= 3 ? 'blisko' : 'daleko';
}
/** Zadanie 3: kotwica 239,8. Nazwane pomyłki (liniowo w graczach: 179,7; liniowo w graczach i czasie: 119,8) — daleko. */
export const Z3_EXP = pairsExpected(Z3_RUSH, Z3_RUSH_MS);
export const Z3_LIN_PLAYERS = EXP_RUSH * (Z3_RUSH / RUSH);                        // 179,7
export const Z3_LIN_BOTH = EXP_RUSH * (Z3_RUSH / RUSH) / (Z3_RUSH_MS / RUSH_MS);  // 119,8
export function rushVerdict(g: number): Verdict {
  if (Math.abs(g - Z3_LIN_PLAYERS) <= 15 || Math.abs(g - Z3_LIN_BOTH) <= 15) return 'daleko';
  const d = Math.abs(g - Z3_EXP);
  return d <= 25 ? 'trafione' : d <= 80 ? 'blisko' : 'daleko';
}
