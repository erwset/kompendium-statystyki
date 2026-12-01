/**
 * Lekcja 4.7 — model: stałe i czyste rachunki na lampkach (bez tekstów).
 * Wszystkie operacje liczą funkcje z src/stats/generators.ts (szerokość słowa jako parametr).
 * Jedyny element losowy kroków: stan, na którym krok odpowiedzi powtarza `stan XOR (stan << 3)` — z env.rng.
 */
import { MINUS, THIN_NBSP } from '../../engine/format';
import type { Env } from '../../engine/types';
import {
  andBits,
  formatBinary,
  formatHex,
  fromBits,
  hammingDistance,
  maskOf,
  notBits,
  orBits,
  popCount,
  rotateLeftBits,
  rotateRightBits,
  shiftLeftBits,
  shiftRightBits,
  toBits,
  xorBits,
} from '../../stats/generators';

export const W = 8;
export const STREAM_EVENT = 1;
export const STREAM_SANDBOX = 2;
export const STREAM_TASK = 3;
export const DEFAULT_SEED_47 = 7;

/** Znaczenia lampek kolumny `flagi` (indeks = numer lampki). */
export const MEANINGS = ['interakcja', 'przycięcie', 'błąd', 'teleport', 'w Arenie', 'słaby sprzęt', 'nowy build', 'bot testowy'] as const;
export const FLAGS = 178;
export const BIT_CLIP = 1;
export const BIT_BOT = 7;
export const MASK_CLIP = 2 ** BIT_CLIP;
export const MASK_BOT = 2 ** BIT_BOT;
export const LOW_K = 3;
export const MASK_LOW = 2 ** LOW_K - 1;
export const K = 3;

export const AND_CLIP = andBits(FLAGS, MASK_CLIP, W);
export const AND_BOT = andBits(FLAGS, MASK_BOT, W);
export const AND_LOW = andBits(FLAGS, MASK_LOW, W);
export const LOW_DIV = Math.floor(FLAGS / 2 ** LOW_K);
export const SHL = shiftLeftBits(FLAGS, K, W);
export const SHR = shiftRightBits(FLAGS, K, W);
export const SHL_RAW = FLAGS * 2 ** K;
export const SHL_LAPS = Math.floor(SHL_RAW / 2 ** W);
export const ROTL = rotateLeftBits(FLAGS, K, W);
export const XORED = xorBits(FLAGS, SHL, W);
export const UNDONE = xorBits(XORED, SHL, W);
export const REPROCESSED = 150;
export const DIFF = xorBits(FLAGS, REPROCESSED, W);
export const HAM = hammingDistance(FLAGS, REPROCESSED);

/** Predykcja kroku 1: lampki `0110 0101`. */
export const PRED_BITS = [0, 1, 1, 0, 0, 1, 0, 1] as const;
export const PRED_VALUE = fromBits(PRED_BITS);
export const PRED_REVERSED = fromBits([...PRED_BITS].reverse());
export const PRED_COUNT = popCount(PRED_VALUE);
/** Predykcja kroku „cofnięcie”: typowe błędne odpowiedzi. */
export const PRED_UNDO_WRONG = [0, SHL] as const;

/** Słowa i ich zakresy. */
export const WORD32 = 32;
export const MAX8 = 2 ** W - 1;
export const MAX32 = 2 ** WORD32 - 1;
export const MAX64 = (1n << 64n) - 1n;
export const WRAP = { a: 4_000_000_000, b: 500_000_000 };
export const WRAP_SUM = WRAP.a + WRAP.b;
export const WRAP_RESULT = WRAP_SUM - 2 ** WORD32;

/** Zadania. */
export const TX = 0b01101101;
export const TX_SHIFT = 2;
export const TX_SHR = shiftRightBits(TX, TX_SHIFT, W);
export const TX_RESULT = xorBits(TX, TX_SHR, W);
export const TROT = 3;
export const TROT_RESULT = rotateRightBits(TX, TROT, W);
export const TROT_SHR = shiftRightBits(TX, TROT, W);
export const TROT_LEFT = rotateLeftBits(TX, TROT, W);
export const TROT_REVERSED = fromBits(toBits(TX, W).reverse());
export const TP_BIT = 2;
export const TP_SHIFT = 3;
/** Różnica wyników dwóch stanów różniących się lampką TP_BIT po „x XOR (x << TP_SHIFT)”. */
export const TP_DIFF = xorBits(2 ** TP_BIT, shiftLeftBits(2 ** TP_BIT, TP_SHIFT, W), W);
export const TP_TRUTH = popCount(TP_DIFF);

/** Pułapka 1: −8 na 8 lampkach i przesunięcie w prawo o 1. */
export const NEG = -8;
export const NEG_BITS8 = NEG & maskOf(W);
export const NEG_ARITH8 = (NEG >> 1) & maskOf(W);
export const NEG_LOGIC8 = shiftRightBits(NEG_BITS8, 1, W);
export function pyShift(x: number): number {
  return Math.floor(x / 2);
}
export function bqShift(x: number): bigint {
  return BigInt.asUintN(64, BigInt(x)) >> 1n;
}
export function jsUnsignedShift(x: number): number {
  return x >>> 1;
}

/** Pułapka 2: zdarzenie bez przycięcia. */
export const FLAGS_NO_CLIP = andBits(FLAGS, notBits(MASK_CLIP, W), W);
export function reprocess(start: number, times: number, mode: 'xor' | 'or'): number {
  let v = start;
  for (let i = 0; i < times; i++) v = mode === 'xor' ? xorBits(v, MASK_CLIP, W) : orBits(v, MASK_CLIP, W);
  return v;
}

/** Pułapka 3: `x ^= x << 13` w Pythonie (bez maski liczba rośnie) i z maską 32 lampek. */
export const XS_SEED = 2463534242n;
export const XS_SHIFT = 13;
export function pythonXorShift(steps: number, masked: boolean): bigint {
  let x = XS_SEED;
  const m = (1n << 32n) - 1n;
  for (let i = 0; i < steps; i++) {
    x ^= x << BigInt(XS_SHIFT);
    if (masked) x &= m;
  }
  return x;
}
export const bitLength = (x: bigint): number => x.toString(2).length;

// ───────────────────────────── operacje i zapis ─────────────────────────────

export type Op = 'and' | 'or' | 'xor' | 'not' | 'shl' | 'shr' | 'rotl' | 'rotr';
export function applyOp(op: Op, x: number, mask: number, k: number, w: number): number {
  switch (op) {
    case 'and': return andBits(x, mask, w);
    case 'or': return orBits(x, mask, w);
    case 'xor': return xorBits(x, mask, w);
    case 'not': return notBits(x, w);
    case 'shl': return shiftLeftBits(x, k, w);
    case 'shr': return shiftRightBits(x, k, w);
    case 'rotl': return rotateLeftBits(x, k, w);
    case 'rotr': return rotateRightBits(x, k, w);
  }
}
/** Czy z wyniku da się odtworzyć wejście (dla każdego wejścia). */
export function reversible(op: Op, mask: number, k: number, w: number): boolean {
  if (op === 'and') return (mask & maskOf(w)) >>> 0 === maskOf(w);
  if (op === 'or') return mask === 0;
  if (op === 'shl' || op === 'shr') return k === 0;
  return true;
}

/** `1011 0010` — grupy po 4 lampki. */
export function nibbles(x: number, w: number = W): string {
  return formatBinary(x, w).replace(/(.{4})(?=.)/g, '$1 ');
}
/** `0xB2`; dłuższe słowa w grupach po 4 znaki, jak w Pythonie: `0x0000_00B2`. */
export function hex(x: number, w: number = W): string {
  const h = formatHex(x, w).toUpperCase();
  return `0x${h.length > 4 ? h.replace(/\B(?=(.{4})+$)/g, '_') : h}`;
}
/** Wagi zapalonych lampek od największej. */
export function litWeights(x: number, w: number = W): number[] {
  return toBits(x, w).flatMap((b, i) => (b ? [2 ** (w - 1 - i)] : []));
}
/** Numery zapalonych lampek od najwyższej. */
export function litBits(x: number, w: number = W): number[] {
  return toBits(x, w).flatMap((b, i) => (b ? [w - 1 - i] : []));
}
export const bitOf = (x: number, i: number): number => Math.floor(x / 2 ** i) % 2;

/** Liczba całkowita BigInt po polsku (spacje tysięcy, minus „−”). */
export function fmtBig(x: bigint): string {
  const s = (x < 0n ? -x : x).toString();
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += THIN_NBSP;
    out += s[i];
  }
  return x < 0n ? MINUS + out : out;
}

/** Losowy stan 8-bitowy kroku odpowiedzi („ta sama linijka na innym stanie”). */
export function drawState(env: Env): number {
  return env.rng(STREAM_EVENT).int(0, MAX8);
}

export const STEP_ORDER = ['lampki', 'slowo', 'and', 'przesuniecie', 'obrot', 'xor', 'cofniecie', 'hamming', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Werdykt predykcji liczby: trafione = dokładnie; nazwane pomyłki = daleko; jedna lampka różnicy = blisko. */
export function bitsVerdict(answer: number, truth: number, named: readonly number[]): 'trafione' | 'blisko' | 'daleko' {
  if (answer === truth) return 'trafione';
  if (named.includes(answer)) return 'daleko';
  if (Number.isInteger(answer) && answer >= 0 && answer <= MAX8 && hammingDistance(answer, truth) === 1) return 'blisko';
  return 'daleko';
}
