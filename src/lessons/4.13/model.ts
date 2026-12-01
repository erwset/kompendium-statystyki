/**
 * Lekcja 4.13 — stałe i czyste rachunki: ułamek z lampek, liczba z zakresu przez resztę, mnożenie, zaokrąglanie
 * i odrzucanie. Rachunki są dokładne (liczby całkowite; BigInt tam, gdzie iloczyn przekracza 2^53).
 * Losowanie tylko w krokach 4 i 6, w piaskownicy i w scenach zadań (env.rng).
 */
import type { Env } from '../../engine/types';
import { moduloBiasTable } from '../../stats/generators';
import type { Rng } from '../../stats/rng';
import { ZONES } from '../../world';

export const TOY_BITS = 3, TOY = 2 ** TOY_BITS, ZONE_N = 3;
export const BYTE_BITS = 8, BYTE = 2 ** BYTE_BITS, SPAWNS = 10;
export const BITS32 = 32, TWO32 = 2 ** 32, SIX = 6;
export const ROW_BITS = 31, TWO31 = 2 ** 31, ROWS = 1_500_000_000, SAMPLE = 100_000, NEAR_ROW = 100, FAR_ROW = 1_000_000_000, HIST_BINS = 20;
export const BITS64 = 64;
/** Ile wyników zbiera animacja odrzucania w kroku 6. */
export const RESULTS = 6;
/** Zadanie 4: zakres 0–4 z 3 lampek; zadanie 2: lampki 3–16. */
export const Z4_N = 5, Z4_RESULTS = 1000, Z2_MIN_BITS = 3, Z2_MAX_BITS = 16;
/** Pułapka 3: round(ułamek × 5) — sześć stref; liczba losowań w pokazie. */
export const ROUND_ZONES = 6, TRAP_DRAWS = 60_000;
export const STREAM_ROWS = 1, STREAM_REJECT = 2, STREAM_SANDBOX = 3, STREAM_TASK = 4, STREAM_TRAP = 5;
export const DEFAULT_SEED_X = 28;

export const ZONE_NAMES: readonly string[] = ZONES.map((z) => z.name);

export const STEP_ORDER = ['ulamek', 'reszta', 'ogolnie', 'tabela', 'mnozenie', 'odrzucanie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────── rozpisanie źródła ─────────────

export interface Split { size: number; n: number; full: number; rest: number }
/** liczba możliwości źródła = zakres × pełne obiegi + reszta (dokładnie, dla rozmiarów do 2^53). */
export const split = (size: number, n: number): Split => ({ size, n, full: Math.floor(size / n), rest: size % n });
/** Iloraz najczęstsza / najrzadsza przy reszcie: (obiegi + 1) / obiegi; Infinity, gdy część wartości nie wypada. */
export const biasRatio = (sp: Split): number => (sp.full === 0 ? Infinity : sp.rest === 0 ? 1 : (sp.full + 1) / sp.full);

/** Pełne obiegi przy 2^64 możliwościach (BigInt — 2^64 nie mieści się dokładnie w liczbie JS). */
export const full64 = (n: number): number => Number((1n << 64n) / BigInt(n));

// ───────────── przepisy ─────────────

export type Method = 'reszta' | 'mnozenie' | 'zaokr' | 'odrzucanie';
export const METHODS: readonly Method[] = ['reszta', 'mnozenie', 'zaokr', 'odrzucanie'];

/** Wynik przepisu dla liczby źródła u (0 … size − 1); −1 = odrzucona. Zaokrąglanie: round(ułamek × (n − 1)). */
export function mapValue(method: Method, u: number, size: number, n: number): number {
  switch (method) {
    case 'reszta': return u % n;
    case 'mnozenie': return Math.floor((u / size) * n);
    case 'zaokr': return Math.round((u / size) * (n - 1));
    case 'odrzucanie': return u < n * Math.floor(size / n) ? u % n : -1;
  }
}

const ceilDiv = (a: bigint, b: bigint): bigint => (a <= 0n ? -((-a) / b) : (a + b - 1n) / b);
const clampBig = (x: bigint, lo: bigint, hi: bigint): bigint => (x < lo ? lo : x > hi ? hi : x);

/** Ile liczb źródła trafia na wartość v (dokładnie). Przy odrzucaniu liczy tylko przyjęte. */
export function sourceCount(method: Method, size: number, n: number, v: number): number {
  const S = BigInt(size), N = BigInt(n), V = BigInt(v);
  switch (method) {
    case 'reszta': return Math.floor(size / n) + (v < size % n ? 1 : 0);
    case 'odrzucanie': return Math.floor(size / n);
    case 'mnozenie': return Number(clampBig(ceilDiv((V + 1n) * S, N), 0n, S) - clampBig(ceilDiv(V * S, N), 0n, S));
    case 'zaokr': {
      if (n === 1) return size;
      const M2 = 2n * (N - 1n);
      return Number(clampBig(ceilDiv((2n * V + 1n) * S, M2), 0n, S) - clampBig(ceilDiv((2n * V - 1n) * S, M2), 0n, S));
    }
  }
}

/** Liczby źródeł wszystkich wartości 0 … n − 1 (dla małych zakresów). Reszta liczona funkcją wspólną. */
export function sourceCounts(method: Method, size: number, n: number): number[] {
  if (method === 'reszta') return moduloBiasTable(size, n).rows.map((r) => r.sources);
  return Array.from({ length: n }, (_, v) => sourceCount(method, size, n, v));
}

/** Liczby źródeł dla przepisu, który przypisuje kolejne liczby źródła (mnożenie): strefa każdej liczby 0 … size − 1. */
export const assignment = (method: Method, size: number, n: number): number[] => Array.from({ length: size }, (_, u) => mapValue(method, u, size, n));

/** Odrzucanie: granica, szansa odrzucenia i średnia liczba losowań na wynik. */
export function rejection(size: number, n: number): { limit: number; rejectChance: number; meanDraws: number } {
  const limit = n * Math.floor(size / n);
  return { limit, rejectChance: (size - limit) / size, meanDraws: limit > 0 ? size / limit : Infinity };
}

/** Liczba z `bits` lampek: górne lampki 32-bitowego wyjścia generatora. */
export const drawBits = (rng: Rng, bits: number): number => (bits >= 32 ? rng.next() : rng.next() >>> (32 - bits));

// ───────────── krok 4: 100 000 wierszy ─────────────

export interface RowSample { bins: number[]; inFirst: number }
export const BIN_ROWS = ROWS / HIST_BINS;
export const ROW_SPLIT = split(TWO31, ROWS);

/** Losuje SAMPLE wierszy przepisem `liczba % ROWS` z 31 lampek; zapamiętuje tylko histogram i liczbę w uprzywilejowanej części. */
export function drawRows(env: Env): RowSample {
  const rng = env.rng(STREAM_ROWS), bins = new Array<number>(HIST_BINS).fill(0);
  let inFirst = 0;
  for (let i = 0; i < SAMPLE; i++) {
    const row = drawBits(rng, ROW_BITS) % ROWS;
    bins[Math.floor(row / BIN_ROWS)]++;
    if (row < ROW_SPLIT.rest) inFirst++;
  }
  return { bins, inFirst };
}

/** Część losowań przypadająca na wiersze o dwóch źródłach (z rachunku). */
export const FIRST_SHARE = (2 * ROW_SPLIT.rest) / TWO31;
export const FIRST_ROWS_SHARE = ROW_SPLIT.rest / ROWS;

/** Spodziewana liczba losowań w koszyku k (z rachunku). */
export function expectedBin(k: number): number {
  const a = k * BIN_ROWS, b = (k + 1) * BIN_ROWS, cut = ROW_SPLIT.rest;
  const dbl = Math.max(0, Math.min(b, cut) - a), single = b - a - dbl;
  return (SAMPLE * (2 * dbl + single)) / TWO31;
}

// ───────────── krok 6: odrzucanie ─────────────

/** Losuje z 3 lampek, aż zbierze RESULTS przyjętych wyników; zwraca wszystkie surowe liczby po kolei. */
export function drawRejection(env: Env): number[] {
  const rng = env.rng(STREAM_REJECT), limit = rejection(TOY, ZONE_N).limit, raws: number[] = [];
  let ok = 0;
  while (ok < RESULTS) {
    const u = drawBits(rng, TOY_BITS);
    raws.push(u);
    if (u < limit) ok++;
  }
  return raws;
}

// ───────────── zadanie 4: 1000 wyników 0–4 ─────────────

export function drawsFor(env: Env, size: number, n: number, results: number, bits: number): number {
  const rng = env.rng(STREAM_TASK), limit = rejection(size, n).limit;
  let draws = 0, ok = 0;
  while (ok < results) {
    draws++;
    if (drawBits(rng, bits) < limit) ok++;
  }
  return draws;
}

/** Werdykt zadania 4: nazwana pomyłka (granica 6, czyli 8 / 6) sprawdzana przed progiem „blisko”. */
export function drawsVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - TOY / (ZONE_N * Math.floor(TOY / ZONE_N))) < 0.02) return 'daleko';
  if (g >= 1.5 && g <= 1.7) return 'trafione';
  return g >= 1.3 && g <= 2 ? 'blisko' : 'daleko';
}

// ───────────── zadanie 2: najmniej lampek ─────────────

/** Najmniejsza liczba lampek z zakresu suwaka, przy której iloraz reszty spada poniżej 1,01 (liczone po wszystkich ustawieniach). */
export function minBitsBelow(n: number, limit: number, lo = Z2_MIN_BITS, hi = Z2_MAX_BITS): number {
  for (let b = lo; b <= hi; b++) if (biasRatio(split(2 ** b, n)) < limit) return b;
  return hi;
}

// ───────────── histogram losowań (piaskownica, pułapki) ─────────────

export interface DrawHist { counts: number[]; draws: number; results: number }

/** `results` wyników przepisem `method` z `bits` lampek; histogram w `bins` równych koszykach zakresu 0 … n − 1. */
export function drawHistogram(rng: Rng, method: Method, bits: number, n: number, results: number, bins: number): DrawHist {
  const size = 2 ** bits, counts = new Array<number>(bins).fill(0);
  if (method === 'odrzucanie' && Math.floor(size / n) === 0) return { counts, draws: 0, results: 0 };
  let draws = 0;
  for (let i = 0; i < results; i++) {
    let v = -1;
    while (v < 0) { v = mapValue(method, drawBits(rng, bits), size, n); draws++; }
    counts[bins === n ? v : Math.min(bins - 1, Math.floor((v * bins) / n))]++;
  }
  return { counts, draws, results };
}

/** Szanse sześciu stref przy round(ułamek × 5): długości odcinków osi ułamka. */
export const roundShares = (zones: number): number[] =>
  Array.from({ length: zones }, (_, v) => (v === 0 || v === zones - 1 ? 0.5 : 1) / (zones - 1));
