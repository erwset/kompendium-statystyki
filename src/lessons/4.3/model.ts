/**
 * Lekcja 4.3 „Arytmetyka zegarowa” — stałe i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Wszystkie liczby przebiegu są stałe (to temat lekcji: reszta z dzielenia nie zależy od losowania).
 * Od ziarna lekcji zależy tylko „drugi odczyt z logu” w kroku 8 (drawReading) — sprawdzian reguły
 * na oknie, którego nikt nie dobierał ręcznie, i to, że inne ziarno daje inny stan (jak w lekcji 4.1).
 */
import type { Env } from '../../engine/types';
import { clockWalk, findCycle, gcd, lcgNextState, mod, type CycleInfo } from '../../stats/generators';

// ───────────────────────────── zegar bufora ─────────────────────────────

/** Liczba miejsc bufora kołowego (zegar kroków 1–6). */
export const CLOCK = 16;
/** Krok 1: numer ostatniej próbki w animacji (próbki 0…SAMPLE). */
export const SAMPLE = 21;
/** Krok 2: próbka o dużym numerze. */
export const BIG_SAMPLE = 1000;
/** Krok 3: dodawanie z zawinięciem. */
export const ADD = { from: 14, by: 3 };
/** Krok 3: doba w minutach, start sesji o 23:00 i jej długość. */
export const DAY = { minutes: 1440, start: 1380, duration: 150 };
/** Krok 4: odejmowanie — z miejsca `from` do miejsca `to`. */
export const SUB = { from: 13, to: 2 };
/** Krok 5: krok obchodzący wszystko, krok domyślny suwaka i krok z predykcji. */
export const STRIDE = { full: 3, short: 4, predict: 6 };
/** Krok 6: „razy 3” od 1 i „razy 3 plus 1” od 0. */
export const TIMES = { a: 3, start: 1 };
export const RECIPE = { a: 3, c: 1, start: 0 };

// ───────────────────────────── zegar komputera ─────────────────────────────

/** Liczba wartości liczby 32-bitowej bez znaku: 2^32. */
export const WORD = 2 ** 32;
/** Krok 7: dodawanie, które przechodzi przez zero. */
export const OVERFLOW = { a: 4_000_000_000, b: 500_000_000 };
/** Pytanie lekcji: odczyty licznika klatek o 12:00 i 12:10 (minuty doby). */
export const COUNTER = { start: 4_294_950_000, end: 18_704, startMin: 12 * 60, endMin: 12 * 60 + 10 };
/** Sekundy między odczytami. */
export const COUNTER_SECONDS = (COUNTER.endMin - COUNTER.startMin) * 60;

/** Strumień generatora lekcji dla drugiego odczytu z logu (krok 8). */
export const STREAM_READING = 1;
/** Zakres drugiego odczytu: ile klatek brakowało do przekręcenia i ile klatek minęło (najwyżej). */
export const READING = { beforeMin: 1_000, beforeMax: 40_000, extraMin: 1_000, framesMax: 60_000 };

// ───────────────────────────── rachunki ─────────────────────────────

export { gcd, mod };

/** Liczba pełnych obiegów zegara m w liczbie n (n ≥ 0). */
export const lapsOf = (n: number, m: number): number => Math.floor(n / m);

/** Różnica na zegarze: (koniec − początek) modulo zegar. */
export const clockDiff = (from: number, to: number, m: number): number => mod(to - from, m);

/** Liczba różnych miejsc, które odwiedza krok o stałej długości: zegar / NWD(krok, zegar). */
export const visitedCount = (stride: number, m: number): number => m / gcd(stride, m);

/** Jeden krok przepisu „razy a plus c na zegarze m”. */
export const recipeStep = (x: number, a: number, c: number, m: number): number => lcgNextState(x, { multiplier: a, increment: c, modulus: m });

/** Stany od `start` (włącznie) po `steps` krokach przepisu: [start, x1, …, x_steps]. */
export function walk(start: number, a: number, c: number, m: number, steps: number): number[] {
  return [mod(start, m), ...clockWalk(start, a, c, m, steps).map((s) => s.to)];
}

/** Pętla przepisu od startu (findCycle ze src/stats). */
export const cycleOf = (start: number, a: number, c: number, m: number): CycleInfo => findCycle(mod(start, m), (x) => recipeStep(x, a, c, m), m + 1);

/** Ciąg „co krok” od 0 aż do pierwszego powrotu do 0 (powrót włącznie). */
export function strideWalk(stride: number, m: number): number[] {
  return walk(0, 1, stride, m, visitedCount(stride, m));
}

/** Ciąg przepisu od startu aż do pierwszej powtórki (powtórka włącznie). */
export function loopWalk(start: number, a: number, c: number, m: number): number[] {
  const o = cycleOf(start, a, c, m);
  return [...o.sequence, o.firstRepeat ?? o.sequence[0]];
}

/** Minuta doby jako „HH:MM”. */
export function fmtClockTime(minute: number): string {
  const m = mod(Math.round(minute), DAY.minutes);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Drugi odczyt licznika z logu (krok 8): start tuż przed przekręceniem, koniec tuż po nim. */
export interface Reading {
  start: number;
  end: number;
}

export function drawReading(env: Env): Reading {
  const r = env.rng(STREAM_READING);
  const before = r.int(READING.beforeMin, READING.beforeMax);
  const frames = r.int(before + READING.extraMin, READING.framesMax);
  return { start: WORD - before, end: frames - before };
}

// ───────────────────────────── kolejność kroków ─────────────────────────────

export const STEP_ORDER = ['bufor', 'tysiac', 'dodawanie', 'odejmowanie', 'krok', 'mnozenie', 'komputer', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── piaskownica ─────────────────────────────

export const SANDBOX = { clockMin: 2, clockMax: 64, valueMax: 63, stepsMin: 1, stepsMax: 64, defClock: 16, defStart: 0, defMult: 1, defInc: 3, defSteps: 16 };

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 1: zdarzenie o 01:00 UTC i przesunięcie strefy czasowej (minuty). */
export const TZ = { utcMin: 60, offset: 120 };
/** Reszta jak w BigQuery `MOD` i w JavaScripcie `%`: znak dzielnej. */
export const truncMod = (a: number, m: number): number => {
  const r = a % m;
  return r === 0 ? 0 : r;
};
/** Bezpieczny wzór: MOD(MOD(x, m) + m, m). */
export const safeMod = (a: number, m: number): number => truncMod(truncMod(a, m) + m, m);

/** Pułapka 2: identyfikatory sesji, liczba serwerów, kroki numeracji do wyboru. */
export const SHARD = { ids: 1600, servers: 16, strides: [1, 2, 4, 3] };
/** Liczba identyfikatorów w każdym z miejsc 0…servers−1: ids 0, k, 2k, … */
export function shardCounts(stride: number, ids: number = SHARD.ids, servers: number = SHARD.servers): number[] {
  const out = new Array<number>(servers).fill(0);
  for (let i = 0; i < ids; i++) out[(i * stride) % servers] += 1;
  return out;
}

/** Pułapka 3: mnożnik PCG (64 bity) i przykładowy stan. Liczby na BigInt — przekraczają 2^53. */
export const PCG_MULT = 6364136223846793005n;
export const PCG_STATE = 12345n;
export const INT64_MAX = 2n ** 63n - 1n;
export const TWO64 = 2n ** 64n;
export const pcgProduct = (): bigint => PCG_MULT * PCG_STATE;
export const pcgWrapped = (): bigint => pcgProduct() % TWO64;

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1 (główne zadanie planu): „razy 5 plus 3 na zegarze 16” od 1, pięć kroków. */
export const TASK_RECIPE = { a: 5, c: 3, start: 1, steps: 5 };
/** Zadanie 2: odczyty licznika o 9:00 i 9:02. */
export const TASK_COUNTER = { start: 4_294_963_296, end: 3_200, startMin: 9 * 60, endMin: 9 * 60 + 2 };
/** Zadanie 3: krok wskazówki. */
export const TASK_STRIDE = 10;
/** Zadanie 4: kroki do oceny. */
export const TASK_CHOICES = [3, 6, 9, 12, 15];
/** Zadanie 5: przesunięcie raportu (UTC+2) i zdarzenie o 01:00 UTC. */
export const TASK_TZ = TZ;
