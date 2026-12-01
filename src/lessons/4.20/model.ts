/**
 * Lekcja 4.20 — model: stałe i czyste rachunki (entropia ziarna, kolizje ziaren, taśmy strumieni, atak na ziarno z zegara).
 * Wszystko poza taśmami „spawn”, sekundą startu serwera i symulacją kolizji jest stałe (nie zależy od ziarna).
 */
import type { Env } from '../../engine/types';
import { MersenneTwister, Pcg32 } from '../../stats/generators';
import { Rng, streamSeed } from '../../stats/rng';

export const STEP_ORDER = ['wymagania', 'entropia', 'kolizje', 'strumienie', 'narzedzia', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const DEFAULT_SEED_X = 2026;
export const STREAM_FAN = 1, STREAM_ATTACK = 2, STREAM_SIM = 3, STREAM_SECRETS = 4;

/** Mersenne Twister: tyle kolejnych wyników wystarcza, żeby odtworzyć stan (4.10). */
export const MT_WORDS = 624;
/** Pytanie lekcji: liczba procesów nocnej symulacji i odsetek graczy w stałej próbie. */
export const SIM_PROCS = 1000, SAMPLE_PCT = 5;

// ───────────── entropia ziarna ─────────────

export const SEC_HOUR = 3600, SEC_DAY = 86_400, SEC_YEAR = 365 * SEC_DAY;
export const CLOCKS = {
  s: { perSec: 1, label: 'sekunda', gen: 'sekundy' },
  ms: { perSec: 1000, label: 'milisekunda', gen: 'milisekundy' },
  us: { perSec: 1_000_000, label: 'mikrosekunda', gen: 'mikrosekundy' },
} as const;
export const WINDOWS = {
  h: { sec: SEC_HOUR, label: 'godzina', gen: 'godziny', acc: 'godzinę' },
  d: { sec: SEC_DAY, label: 'doba', gen: 'doby', acc: 'dzień' },
  y: { sec: SEC_YEAR, label: 'rok', gen: 'roku', acc: 'rok' },
} as const;
export type ClockId = keyof typeof CLOCKS;
export type WindowId = keyof typeof WINDOWS;
export const clockOf = (v: unknown): ClockId => (v === 'ms' || v === 'us' ? v : 's');
export const windowOf = (v: unknown): WindowId => (v === 'h' || v === 'y' ? v : 'd');

/** Liczba możliwych ziaren = sekundy w oknie × odczyty zegara na sekundę. */
export const seedCount = (clock: ClockId, win: WindowId): number => WINDOWS[win].sec * CLOCKS[clock].perSec;
/** Entropia = log₂(liczba równie możliwych wartości). */
export const entropyBits = (count: number): number => Math.log2(count);
/** Ziarno z porządnego źródła 32-bitowego i z secrets.randbits(128). */
export const GOOD_SEED_BITS = 32, CRYPTO_SEED_BITS = 128;
/** Szybkości przeszukiwania (prób na sekundę) w piaskownicy. */
export const RATE_SLOW = 1e6, RATE_FAST = 1e9;

// ───────────── kolizje ziaren ─────────────

export const pairsOf = (n: number): number => (n * (n - 1)) / 2;
/** Spodziewana liczba kolizji = liczba par / liczba możliwych ziaren. */
export const expectedCollisions = (n: number, bits: number): number => pairsOf(n) / 2 ** bits;
/** Szansa co najmniej jednej kolizji ≈ 1 − e^(−n(n − 1) / (2 × liczba ziaren)). */
export const collisionChance = (n: number, bits: number): number => -Math.expm1(-expectedCollisions(n, bits));
/** Liczba procesów, przy której szansa kolizji dochodzi do 50%: √(2 × ln 2 × liczba ziaren). */
export const procsFor50 = (bits: number): number => Math.sqrt(2 * Math.LN2 * 2 ** bits);
/** Zaokrąglenie „ok. 77 000” — do tysięcy. */
export const roundThousands = (x: number): number => Math.round(x / 1000) * 1000;

/** Przykłady kroku 3 i zadań. */
export const N_STEP = 10_000, N_BIG = 100_000, N_TRAP = 50_000, N_SMALL = 1000;

/** Symulacja: n ziaren 32-bitowych z jednego strumienia — ile zdublowanych (n − liczba różnych). */
export function simulateDuplicates(env: Env, n: number): number {
  const r = env.rng(STREAM_SIM), seen = new Set<number>();
  let dup = 0;
  for (let i = 0; i < n; i++) {
    const v = r.int(0, 4294967295);
    if (seen.has(v)) dup++;
    else seen.add(v);
  }
  return dup;
}

// ───────────── taśmy strumieni ─────────────

export const FAN = 8, TAPE = 6;
export type FanMode = 'spawn' | 'klon' | 'numer';
export const fanModeOf = (v: unknown): FanMode => (v === 'klon' || v === 'numer' ? v : 'spawn');
/** Generator-zabawka z lekcji 4.1: nowy stan = (21 × stan + 7) modulo 100. */
export const TOY_A = 21, TOY_C = 7, TOY_M = 100;

/** Ziarno przebiegu (zapisywane w logu) — z ziarna lekcji. */
export const runSeed = (env: Env): number => env.rng(STREAM_FAN).int(100_000, 999_999);

const tapeOf = (r: Rng): number[] => Array.from({ length: TAPE }, () => r.int(0, 99));

/**
 * Taśmy liczb 0–99 dla FAN procesów:
 *  spawn — potomek k dostaje ziarno wymieszane z (ziarno przebiegu, k) → niezależne taśmy;
 *  klon — każdy proces dostaje kopię stanu rodzica → identyczne taśmy;
 *  numer — ziarno = numer procesu, generator-zabawka bez mieszania → taśmy o stałej różnicy.
 */
export function fanTapes(mode: FanMode, seed: number): number[][] {
  if (mode === 'klon') {
    const parent = tapeOf(new Rng(seed));
    return Array.from({ length: FAN }, () => [...parent]);
  }
  if (mode === 'spawn') return Array.from({ length: FAN }, (_, k) => tapeOf(new Rng(streamSeed(seed, k + 1))));
  return Array.from({ length: FAN }, (_, k) => {
    let s = k + 1;
    return Array.from({ length: TAPE }, () => (s = (TOY_A * s + TOY_C) % TOY_M));
  });
}

/** Różnice (modulo 100) między taśmami sąsiednich procesów na każdej pozycji; null, gdy różne pary mają różne różnice. */
export function commonNeighborDiffs(tapes: readonly number[][]): number[] | null {
  const diffs = tapes[0].map((v, j) => (((tapes[1][j] - v) % TOY_M) + TOY_M) % TOY_M);
  for (let i = 1; i + 1 < tapes.length; i++) {
    for (let j = 0; j < diffs.length; j++) if ((((tapes[i + 1][j] - tapes[i][j]) % TOY_M) + TOY_M) % TOY_M !== diffs[j]) return null;
  }
  return diffs;
}

export const distinctTapes = (tapes: readonly number[][]): number => new Set(tapes.map((t) => t.join(','))).size;

// ───────────── atak na ziarno z zegara ─────────────

export const TOKENS_SHOWN = 3;
export type TokenSource = 'mt' | 'pcg' | 'secrets';

/** Sekunda startu serwera w ciągu doby (0 … 86 399). */
export const serverSecond = (env: Env): number => env.rng(STREAM_ATTACK).int(0, SEC_DAY - 1);

/** Cztery tokeny 32-bitowe: Python random.seed(sekunda) + getrandbits(32) (MT, sianie z tablicy), PCG32 albo źródło „systemowe”. */
export function serverTokens(source: TokenSource, second: number, env: Env): number[] {
  if (source === 'secrets') {
    const r = env.rng(STREAM_SECRETS);
    return Array.from({ length: TOKENS_SHOWN + 1 }, () => r.int(0, 4294967295));
  }
  const g = source === 'mt' ? new MersenneTwister([second]) : new Pcg32(second);
  return Array.from({ length: TOKENS_SHOWN + 1 }, () => g.next());
}

/** Czy ziarno s daje pokazane tokeny (pierwszy porównujemy od razu, resztę tylko przy trafieniu). */
export function seedMatches(source: 'mt' | 'pcg', s: number, shown: readonly number[]): boolean {
  const g = source === 'mt' ? new MersenneTwister([s]) : new Pcg32(s);
  for (const t of shown) if (g.next() !== t) return false;
  return true;
}

/** Czwarty token przewidziany z ziarna. */
export function predictNext(source: 'mt' | 'pcg', s: number): number {
  const g = source === 'mt' ? new MersenneTwister([s]) : new Pcg32(s);
  let v = 0;
  for (let i = 0; i <= TOKENS_SHOWN; i++) v = g.next();
  return v;
}

export interface AttackProgress {
  /** Ile ziaren sprawdzono. */
  tried: number;
  /** Znalezione ziarno albo null. */
  found: number | null;
  done: boolean;
}

/** Przeszukanie ziaren od `from` do `to − 1` (z zatrzymaniem na pierwszym pasującym). */
export function searchSeeds(source: 'mt' | 'pcg', shown: readonly number[], from: number, to: number): AttackProgress {
  for (let s = from; s < to; s++) if (seedMatches(source, s, shown)) return { tried: s + 1, found: s, done: true };
  return { tried: to, found: null, done: to >= SEC_DAY };
}

/** Token szesnastkowo w dwóch grupach po 4 znaki („2203 5a90”) — czytelniej i bez długich ciągów cyfr. */
export const hex8 = (x: number): string => (x >>> 0).toString(16).padStart(8, '0').replace(/^(.{4})/, '$1 ');
export const clockText = (sec: number): string =>
  [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((v) => String(v).padStart(2, '0')).join(':');
