/**
 * Lekcja 4.4 — czyste obliczenia generatora liniowego kongruencyjnego (LCG). Bez sceny, bez tekstów.
 *
 * Przepis: nowy stan = (mnożnik × stan + przyrost) modulo zakres (lcgNextState ze src/stats/generators.ts).
 * Liczby kroków i zadań są stałe (temat lekcji to arytmetyka, nie losowanie). Od `env.seed` zależy tylko
 * ziarno „drugiego bota” w kroku 3 (który pierścień wybiera ziarno) i losowy start w piaskownicy.
 */
import type { Env } from '../../engine/types';
import {
  LCG_PRESETS,
  functionalGraph,
  gcd,
  hullDobell,
  latticeTest,
  lcgNextState,
  lcgPeriod,
  mod,
  planesCovering,
  primeFactors,
} from '../../stats/generators';

// ───────────────────────────── stałe lekcji ─────────────────────────────

/** Przepis lekcji: zegar 64, 21 × stan + 7 (preset clock64). */
export const M = LCG_PRESETS.clock64.modulus;
export const A = LCG_PRESETS.clock64.multiplier;
export const C = LCG_PRESETS.clock64.increment;
/** Ziarno tarczy (krok 2, zadanie 1). */
export const SEED0 = 0;
/** Krok 3: przyrost zmieniony o jeden. */
export const C_BAD = C + 1;
/** Krok 5: mnożnik, przy którym mnożnik − 1 dzieli się przez 2, ale nie przez 4. */
export const A_BAD = 23;
/** Przepis kolegi z pytania i ziarno, które stoi w miejscu. */
export const FRIEND = { a: 13, c: 8, stuck: 10 };
/** Naprawa przepisu kolegi (krok 8): ten sam mnożnik, przyrost nieparzysty. */
export const FIX = { a: FRIEND.a, c: C };
/** Krok 7 i zadanie 4: generator bez przyrostu, ziarna 1, 2 i 0. */
export const MULT0 = { a: 5, c: 0, seeds: [1, 2, 0] as const };
/** Krok 6: zakres 100 i dwa generatory z lekcji 4.1 (ziarno 42 z piaskownicy 4.1). */
export const R100 = { m: 100, good: { a: 21, c: 7 }, bad: { a: 13, c: 5 }, seed: 42 };
/** Pułapka 3 i zadanie 5: zakres milion. */
export const BIG = { m: 1_000_000, a: 11, c: 7, fixA: 21 };
/** Pułapka 1: licznik (1 × stan + 1) i przepis lekcji. */
export const COUNTER = { a: 1, c: 1 };
/** Zadanie 3: pary (mnożnik, przyrost) na zakresie 100. */
export const Z3 = {
  m: 100,
  options: [
    { id: 'a', a: 21, c: 7 },
    { id: 'b', a: 13, c: 5 },
    { id: 'c', a: 41, c: 3 },
    { id: 'd', a: 11, c: 10 },
    { id: 'e', a: 31, c: 9 },
  ],
};

/** Zadanie 1: przykładowe pary z pełnym okresem (podpowiedź 3, obok przepisu lekcji). */
export const EXAMPLES = [
  { a: 5, c: 3 },
  { a: 13, c: 7 },
];

/** Strumień ziarna drugiego bota (krok 3) i losowego startu piaskownicy. */
export const STREAM_BOT = 1;
export const STREAM_SANDBOX = 2;

// ───────────────────────────── przepis i pętle ─────────────────────────────

export const step = (x: number, a: number, c: number, m: number = M): number => lcgNextState(x, { multiplier: a, increment: c, modulus: m });

/** Rachunek przed resztą: mnożnik × stan + przyrost. */
export const raw = (x: number, a: number, c: number): number => a * x + c;

/** Stany od ziarna do pierwszej powtórki (bez niej); długość = dobieg + okres. */
export function orbit(seed: number, a: number, c: number, m: number = M): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  let x = mod(seed, m);
  while (!seen.has(x)) {
    seen.add(x);
    out.push(x);
    x = step(x, a, c, m);
  }
  return out;
}

/** Okres z danego ziarna (lcgPeriod). */
export const periodFrom = (seed: number, a: number, c: number, m: number = M): number => lcgPeriod({ multiplier: a, increment: c, modulus: m }, seed).cycleLength ?? 0;

export interface Loops {
  /** Pętle od najdłuższej (przy równej długości — od najmniejszego stanu). */
  cycles: number[][];
  /** Czy jakiś stan leży poza pętlą (dobieg). */
  hasTail: boolean;
  /** Numer pętli (indeks w `cycles`), w którą wpada stan. */
  ringOf: number[];
}

const loopCache = new Map<string, Loops>();

/** Wszystkie pętle tarczy (functionalGraph), posortowane od najdłuższej. */
export function loops(a: number, c: number, m: number = M): Loops {
  const key = `${a},${c},${m}`;
  const hit = loopCache.get(key);
  if (hit) return hit;
  const g = functionalGraph(m, (x) => step(x, a, c, m));
  const order = g.cycles
    .map((cyc, i) => ({ cyc, i, min: Math.min(...cyc) }))
    .sort((p, q) => q.cyc.length - p.cyc.length || p.min - q.min);
  const rank = new Map(order.map((o, k) => [o.i, k]));
  // pętla zaczyna się od najmniejszego stanu i idzie po strzałkach
  const cycles = order.map((o) => {
    const start = o.cyc.indexOf(o.min);
    return [...o.cyc.slice(start), ...o.cyc.slice(0, start)];
  });
  const ringOf = Array.from(g.cycleOf, (k) => rank.get(k) ?? -1);
  const out: Loops = { cycles, hasTail: Array.from(g.tailLength).some((t) => t > 0), ringOf };
  loopCache.set(key, out);
  return out;
}

/** Długości pętli od najdłuższej. */
export const loopLengths = (a: number, c: number, m: number = M): number[] => loops(a, c, m).cycles.map((x) => x.length);

// ───────────────────────────── warunki pełnego okresu ─────────────────────────────

export interface Conditions {
  a: number;
  c: number;
  m: number;
  /** Warunek 1: największy wspólny dzielnik przyrostu i zakresu. */
  g: number;
  inc: boolean;
  /** Warunek 2: mnożnik − 1 i liczby pierwsze zakresu. */
  am1: number;
  primes: Array<{ p: number; ok: boolean }>;
  prime: boolean;
  /** Warunek 3: czy zakres dzieli się przez 4 i czy mnożnik − 1 też. */
  needs4: boolean;
  four: boolean;
  full: boolean;
}

/** Trzy warunki Hulla–Dobella (hullDobell) z liczbami do opisu. Mnożnik i przyrost brane modulo zakres. */
export function conditions(a0: number, c0: number, m: number): Conditions {
  const a = mod(a0, m);
  const c = mod(c0, m);
  const hd = hullDobell(a, c, m);
  const holds = (id: string): boolean => hd.conditions.find((x) => x.id === id)?.holds ?? false;
  const am1 = a - 1;
  const primes = (m > 1 ? primeFactors(m) : []).map((f) => ({ p: f.prime, ok: mod(am1, f.prime) === 0 }));
  return {
    a,
    c,
    m,
    g: gcd(c, m),
    inc: holds('increment-coprime'),
    am1,
    primes,
    prime: holds('prime-factors'),
    needs4: m % 4 === 0,
    four: holds('divisible-by-4'),
    full: hd.fullPeriod,
  };
}

/** Rozkład zakresu na czynniki pierwsze jako lista czynników z powtórzeniami: 100 → [2, 2, 5, 5]. */
export const factorList = (m: number): number[] => primeFactors(m).flatMap((f) => new Array<number>(f.power).fill(f.prime));

// ───────────────────────────── liczby zakresu 64 ─────────────────────────────

let periodTable: Int16Array | null = null;

/** Okres z ziarna 0 dla każdej pary (mnożnik, przyrost) z zakresu 0–63; liczony raz (4 096 pętli). */
export function periods64(): Int16Array {
  if (periodTable) return periodTable;
  const t = new Int16Array(M * M);
  for (let a = 0; a < M; a++) for (let c = 0; c < M; c++) t[a * M + c] = periodFrom(SEED0, a, c);
  periodTable = t;
  return t;
}

export const period64 = (a: number, c: number): number => periods64()[a * M + c];

/** Ile par (mnożnik, przyrost) ma pełny okres; ile mnożników i przyrostów spełnia swoje warunki. */
export function pairCounts(): { full: number; pairs: number; mults: number; incs: number } {
  const t = periods64();
  let full = 0;
  for (const p of t) if (p === M) full++;
  let mults = 0;
  let incs = 0;
  for (let a = 0; a < M; a++) if (conditions(a, 1, M).prime && conditions(a, 1, M).four) mults++;
  for (let c = 0; c < M; c++) if (conditions(1, c, M).inc) incs++;
  return { full, pairs: M * M, mults, incs };
}

/** Mnożniki z resztą 1 z dzielenia przez 4 (pierwsze n): 1, 5, 9, 13… */
export const goodMults = (n: number): number[] => Array.from({ length: n }, (_, i) => 4 * i + 1);

// ───────────────────────────── duże zakresy (liczone raz) ─────────────────────────────

const bigCache = new Map<string, number>();

/** Okres z ziarna 0 przy zakresie milion (pętla do 1 000 000 kroków — liczona raz). */
export function bigPeriod(a: number): number {
  const key = String(a);
  const hit = bigCache.get(key);
  if (hit !== undefined) return hit;
  const p = periodFrom(SEED0, a, BIG.c, BIG.m);
  bigCache.set(key, p);
  return p;
}

// ───────────────────────────── pary kolejnych stanów ─────────────────────────────

/** Na ilu prostych leżą punkty (stan, następny stan): najlepsza rodzina z latticeTest. */
export function pairLines(a: number, c: number, m: number = M): { lines: number; h: number[] } {
  const pts = Array.from({ length: m }, (_, x) => [x, step(x, a, c, m)]);
  const fams = latticeTest(a, m, 2, 12, 10);
  let best = { lines: m, h: [0, 1] };
  for (const f of fams) {
    const cov = planesCovering(pts, f.h, m);
    if (cov.sameResidue && cov.planes < best.lines) best = { lines: cov.planes, h: f.h };
  }
  return best;
}

// ───────────────────────────── losowe elementy ─────────────────────────────

/** Ziarno drugiego bota w kroku 3: 1–63 z generatora kompendium. */
export const botSeed = (env: Env): number => env.rng(STREAM_BOT).int(1, M - 1);

/** Losowe ziarno piaskownicy: 0 … zakres − 1. */
export const sandboxSeed = (env: Env, m: number): number => env.rng(STREAM_SANDBOX).int(0, m - 1);

// ───────────────────────────── kolejność kroków ─────────────────────────────

export const STEP_ORDER = ['przepis', 'okres', 'zmiana', 'warunek1', 'warunek2', 'sprawdzian', 'bez-przyrostu', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
