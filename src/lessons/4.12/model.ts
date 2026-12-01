/**
 * Lekcja 4.12 — stałe i czyste obliczenia (bez tekstów). Gracze to numery 1…10 000; skrót z generators.ts:
 * skrót(klucz, sól) = wymieszaj(wymieszaj(klucz) XOR sól) (hashPair32). Wszystko poza krokiem 1 jest
 * deterministyczne — nie zależy od ziarna. Krok 1 (dwa serwery z generatorem ze stanem) losuje z env.rng.
 */
import type { Env } from '../../engine/types';
import { CounterGenerator, fmix32, hashPair32, hashString32, popCount } from '../../stats/generators';

export const N_PLAYERS = 10_000;
export const GRID_SIDE = 100;
export const MOD_BASE = 100;
export const TWO32 = 4_294_967_296;
export const PCT = 5;
export const PCT_WIDE = 10;
export const SALT_A = 1;
export const SALT_B = 2;
export const DAY_1 = 100;
export const DAY_2 = 101;
export const KEY = 42;
export const FAR = 1_000_000;
export const TAPE = [0, 1, 2, 3] as const;
export const EXAMPLE = 1;
export const NEIGHBOUR = 2;
export const N_BIG = 50_000;
export const N_SMALL = 1_000;
export const STEP_CHOICES = [1, 2, 4, 10] as const;
export const DEFAULT_SEED_X = 128;

/** Krok 1: kolejka ośmiu graczy, gracz w centrum uwagi i strumienie losowania. */
export const QUEUE_PLAYERS = [17, 3, 25, 8, 42, 61, 90, 5] as const;
export const FOCUS = 17;
export const STREAM_QUEUE = 1;
export const STREAM_SERVER = 2;

export const STEP_ORDER = ['serwery', 'skrot', 'proba', 'siatka', 'licznik', 'sol', 'ta-sama', 'zagniezdzenie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────── skrót i próba ─────────────

export const hash = (key: number, salt: number): number => hashPair32(key, salt);
export const remainder = (key: number, salt: number): number => hash(key, salt) % MOD_BASE;
export const inSample = (key: number, pct: number, salt: number): boolean => remainder(key, salt) < pct;
export const unitOf = (h: number): number => h / TWO32;

/** Skrót odczytany jako liczba ze znakiem (najwyższa lampka = znak) — model `FARM_FINGERPRINT` w BigQuery. */
export const signedOf = (h: number): number => h | 0;
/** Reszta jak `MOD` w BigQuery i `%` w JavaScripcie: zachowuje znak dzielnej (−7 → −7). */
export const truncMod = (x: number, m: number): number => {
  const r = x % m;
  return r === 0 ? 0 : r;
};

/** Rozpisany skrót jednego klucza (maszynka z kroku 2). */
export interface HashTrace { key: number; salt: number; mixed: number; xored: number; hash: number; unit: number; rem: number }
export function hashTrace(key: number, salt: number): HashTrace {
  const mixed = fmix32(key), xored = (mixed ^ salt) >>> 0, h = fmix32(xored);
  return { key, salt, mixed, xored, hash: h, unit: unitOf(h), rem: h % MOD_BASE };
}
export const TRACE_1 = hashTrace(EXAMPLE, SALT_A);
export const TRACE_2 = hashTrace(NEIGHBOUR, SALT_A);
export const TRACE_3 = hashTrace(NEIGHBOUR + 1, SALT_A);
/** Średnia liczba różnych lampek (z 32) między skrótami sąsiednich graczy 1…N_PLAYERS (sól A): miara lawiny. */
export const NEIGHBOUR_DIFF_MEAN = (() => {
  let sum = 0;
  for (let k = 1; k < N_PLAYERS; k++) sum += popCount((hash(k, SALT_A) ^ hash(k + 1, SALT_A)) >>> 0);
  return sum / (N_PLAYERS - 1);
})();

// ───────────── grupy na siatce (pamięć podręczna) ─────────────

export type Method = 'skrot' | 'reszta' | 'znak';
export type SignedFix = 'zle' | 'abs-mod' | 'mod-abs';

/** Członkowie próby: tablica 0/1 dla graczy 1…n (indeks n − 1); identyfikator gracza = krok numeracji × n. */
export function sampleMask(n: number, pct: number, salt: number, method: Method = 'skrot', idStep = 1, fix: SignedFix = 'zle'): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const id = idStep * (i + 1);
    let hit: boolean;
    if (method === 'reszta') hit = id % MOD_BASE < pct;
    else if (method === 'znak') {
      const s = signedOf(hash(id, salt));
      if (fix === 'abs-mod') hit = Math.abs(truncMod(s, MOD_BASE)) < pct;
      else if (fix === 'mod-abs') hit = Math.abs(s) % MOD_BASE < pct;
      else hit = truncMod(s, MOD_BASE) < pct;
    } else hit = hash(id, salt) % MOD_BASE < pct;
    out[i] = hit ? 1 : 0;
  }
  return out;
}

const maskCache = new Map<string, Uint8Array>();
export function mask(n: number, pct: number, salt: number, method: Method = 'skrot', idStep = 1, fix: SignedFix = 'zle'): Uint8Array {
  const k = `${n}|${pct}|${salt}|${method}|${idStep}|${fix}`;
  let m = maskCache.get(k);
  if (!m) {
    m = sampleMask(n, pct, salt, method, idStep, fix);
    if (maskCache.size > 80) maskCache.clear();
    maskCache.set(k, m);
  }
  return m;
}

export const countOf = (m: Uint8Array): number => m.reduce((a, b) => a + b, 0);
export function overlap(a: Uint8Array, b: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < a.length; i++) c += a[i] & b[i];
  return c;
}
/** Czy każdy członek a jest też w b. */
export function subset(a: Uint8Array, b: Uint8Array): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] && !b[i]) return false;
  return true;
}

/** Wartość spodziewana części wspólnej przy niezależnych losowaniach: liczba graczy × szansa A × szansa B. */
export const expectedOverlap = (n: number, pctA: number, pctB: number): number => (n * pctA * pctB) / (MOD_BASE * MOD_BASE);
/** Typowy rozrzut liczby trafień: pierwiastek z (liczba × szansa × (1 − szansa)). */
export const typicalSpread = (n: number, pct: number): number => Math.sqrt(n * (pct / MOD_BASE) * (1 - pct / MOD_BASE));

export interface Counts { a: number; b: number; ab: number }
export function countsOf(a: Uint8Array, b: Uint8Array): Counts {
  return { a: countOf(a), b: countOf(b), ab: overlap(a, b) };
}

/** Liczby kroków 4–9 (stałe, bez ziarna). */
export const telemetry = (): Uint8Array => mask(N_PLAYERS, PCT, SALT_A);
export const experiment = (): Uint8Array => mask(N_PLAYERS, PCT, SALT_B);
export const wide = (): Uint8Array => mask(N_PLAYERS, PCT_WIDE, SALT_A);
export const day1 = (): Uint8Array => mask(N_PLAYERS, PCT, DAY_1);
export const day2 = (): Uint8Array => mask(N_PLAYERS, PCT, DAY_2);

// ───────────── generator licznikowy ─────────────

export const counterAt = (n: number): number => new CounterGenerator(KEY).at(n);
/** Bez wewnętrznego mieszania: wymieszaj(klucz XOR numer) — sąsiednie klucze dzielą liczby. */
export const naiveCounter = (key: number, n: number): number => fmix32((key ^ n) >>> 0);

// ───────────── krok 1: generator ze stanem na dwóch serwerach ─────────────

export interface Servers { queueA: number[]; queueB: number[]; draws: number[] }
/** Obie kolejki to losowe ułożenia tych samych graczy; oba serwery mają PCG z tym samym ziarnem (te same liczby po kolei). */
export function drawServers(env: Env): Servers {
  const r = env.rng(STREAM_QUEUE);
  const queueA = r.shuffle([...QUEUE_PLAYERS]);
  const queueB = r.shuffle([...QUEUE_PLAYERS]);
  const g = env.rng(STREAM_SERVER);
  const draws = QUEUE_PLAYERS.map(() => g.next() % MOD_BASE);
  return { queueA, queueB, draws };
}
/** Reszta, którą gracz dostaje na serwerze (numer liczby = miejsce w kolejce). */
export const drawFor = (queue: readonly number[], draws: readonly number[], player: number): { pos: number; rem: number } => {
  const i = queue.indexOf(player);
  return { pos: i + 1, rem: draws[i] };
};
/** Gracze, których przydział (w próbie / poza) różni się między serwerami. */
export function flipped(s: Servers): number[] {
  return QUEUE_PLAYERS.filter((p) => (drawFor(s.queueA, s.draws, p).rem < PCT) !== (drawFor(s.queueB, s.draws, p).rem < PCT));
}

// ───────────── pułapka 3: sklejanie bez separatora ─────────────

export const PAIRS = [[12, 3], [1, 23], [7, 45]] as const;
export const SEPARATOR = ':';
export const joined = (p: readonly [number, number], sep: boolean): string => `${p[0]}${sep ? SEPARATOR : ''}${p[1]}`;
export const stringHash = (text: string): number => hashString32(text);

// ───────────── predykcje ─────────────

/** Liczba w próbie: trafione w granicach 2 typowych rozrzutów od wartości spodziewanej (500 ± 45). */
export const SIZE_HIT = 45;
export const SIZE_NEAR = 100;
export function sizeVerdict(g: number, expected: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - expected);
  return d <= SIZE_HIT ? 'trafione' : d <= SIZE_NEAR ? 'blisko' : 'daleko';
}
