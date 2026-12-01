/**
 * Lekcja 4.6 — czyste obliczenia: generatory, strefy botów, tabele par, okresy reszt. Bez sceny i tekstów.
 *
 * Wszystkie liczby kroków są deterministyczne (ziarno generatora 2026 to stała lekcji — temat lekcji).
 * Od ziarna kompendium zależy tylko ziarno „sprawdzenia na innym ziarnie” w kroku 6 (`otherSeed`).
 * Iloczyny mnożnik × stan przekraczają 2^53 — liczymy je `lcgNextState` (przez `mulMod`) ze src/stats.
 */
import type { Env } from '../../engine/types';
import { LCG_PRESETS, findCycle, lcgNextState, lcgTheoreticalPeriod, mod, runsTest, type LcgParams } from '../../stats/generators';
import { ZONES } from '../../world';

// ───────────────────────────── generator-zabawka z lekcji 4.1 ─────────────────────────────

/** `nowy stan = (21 × stan + 7) modulo 100`, ziarno 42; 12 stanów na taśmie (z ziarnem). */
export const TOY = { a: 21, c: 7, m: 100, seed: 42, rows: 12, base: 10 };
export const TOY_PARAMS: LcgParams = { multiplier: TOY.a, increment: TOY.c, modulus: TOY.m };

/** n kolejnych stanów PO ziarnie. */
export function lcgRun(params: LcgParams, seed: number, n: number): number[] {
  const out: number[] = [];
  let x = mod(seed, params.modulus);
  for (let i = 0; i < n; i++) {
    x = lcgNextState(x, params);
    out.push(x);
  }
  return out;
}

/** Taśma zabawki: ziarno i 11 następnych stanów. */
export const TOY_TAPE: readonly number[] = [TOY.seed, ...lcgRun(TOY_PARAMS, TOY.seed, TOY.rows - 1)];
export const lastDigit = (x: number): number => x % TOY.base;

/** Okres reszty z d dla LCG (o ile zakres dzieli się przez d): mały generator „reszta → reszta” na zegarze d. */
export function residuePeriod(params: LcgParams, seed: number, d: number): number | null {
  if (params.modulus % d !== 0) return null;
  const a = mod(params.multiplier, d);
  const c = mod(params.increment, d);
  return findCycle(mod(seed, d), (r) => (a * r + c) % d, d + 1).cycleLength;
}

export const TOY_DIGIT_PERIOD = residuePeriod(TOY_PARAMS, TOY.seed, TOY.base) ?? 0;

// ───────────────────────────── generator lekcji ─────────────────────────────

export const GEN: LcgParams = LCG_PRESETS.glibc;
export const SEED = 2026;
/** Botów w histogramie i tabeli par. */
export const BOTS = 10000;
/** Wierszy taśmy w krokach 1–3. */
export const ROWS = 12;
/** Botów na pasie w kroku 4. */
export const STRIP = 20;
/** Liczba stref (Hol … Arena). */
export const ZONE_N = ZONES.length;
export const ZONE_NAMES: readonly string[] = ZONES.map((z) => z.name);
/** Dzielniki rzędów taśmy w krokach 2–3. */
export const DIVS = [2, 4, 8] as const;
/** Suwak „dzielnik 2^k” w kroku 3. */
export const K_STEP = { min: 1, max: 10, def: 4 };
/** Zakres ziarna generatora (piaskownica, sprawdzenie w kroku 6). */
export const SEED_MAX = 9999;

/** 10 000 kolejnych stanów generatora z ziarnem 2026 (bot k dostaje stan numer k). */
export const MAIN: readonly number[] = lcgRun(GEN, SEED, BOTS);

/** Mnożnik i przyrost modulo d (do reguły „reszta z iloczynu”). */
export const aMod = (d: number, p: LcgParams = GEN): number => mod(p.multiplier, d);
export const cMod = (d: number, p: LcgParams = GEN): number => mod(p.increment, d);

// ───────────────────────────── strefy ─────────────────────────────

export type Method = 'reszta' | 'gora' | 'ciecie';

/** `stan % n`. */
export const zoneMod = (x: number, n: number): number => x % n;
/** Część całkowita z (stan × n / zakres) — „górna część” stanu. */
export const zoneHigh = (x: number, n: number, m: number): number => Math.min(n - 1, Math.floor((x * n) / m));
/** `(stan / 2^k) % n` — po odcięciu k niskich bitów. */
export const zoneCut = (x: number, n: number, k: number): number => Math.floor(x / 2 ** k) % n;

export function zonesOf(states: readonly number[], method: Method, n: number, m: number, k = 0): number[] {
  if (method === 'gora') return states.map((x) => zoneHigh(x, n, m));
  if (method === 'ciecie') return states.map((x) => zoneCut(x, n, k));
  return states.map((x) => zoneMod(x, n));
}

/** Liczebności stref 0…n−1. */
export function zoneCounts(zones: readonly number[], n: number, count = zones.length): number[] {
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < count; i++) out[zones[i]] += 1;
  return out;
}

/** Tabela par n × n (wiersz = strefa bota, kolumna = strefa następnego) z pierwszych `count` botów. */
export function pairCounts(zones: readonly number[], n: number, count = zones.length): number[] {
  const out = new Array<number>(n * n).fill(0);
  for (let i = 0; i + 1 < count; i++) out[zones[i] * n + zones[i + 1]] += 1;
  return out;
}

export interface PairStats {
  n: number;
  pairs: number;
  empty: number;
  /** Najmniej par w jednej komórce. */
  minCell: number;
  maxCell: number;
  /** Pary „ta sama strefa” (przekątna). */
  same: number;
  /** Pary strefa parzysta → parzysta i nieparzysta → nieparzysta. */
  evenEven: number;
  oddOdd: number;
  evenOdd: number;
  oddEven: number;
}

export function pairStats(counts: readonly number[], n: number): PairStats {
  let empty = 0;
  let same = 0;
  const par = [0, 0, 0, 0];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = counts[r * n + c];
      if (v === 0) empty++;
      if (r === c) same += v;
      par[(r % 2) * 2 + (c % 2)] += v;
    }
  }
  return {
    n,
    pairs: counts.reduce((a, b) => a + b, 0),
    empty,
    minCell: Math.min(...counts),
    maxCell: Math.max(...counts),
    same,
    evenEven: par[0],
    evenOdd: par[1],
    oddEven: par[2],
    oddOdd: par[3],
  };
}

/** Wszystko o strefach jednego przebiegu (pary z pierwszych `count` botów). */
export interface ZoneRun {
  zones: number[];
  hist: number[];
  pairs: number[];
  stats: PairStats;
}

export function zoneRun(states: readonly number[], method: Method, n: number, m: number, k = 0): ZoneRun {
  const zones = zonesOf(states, method, n, m, k);
  const pairs = pairCounts(zones, n);
  return { zones, hist: zoneCounts(zones, n), pairs, stats: pairStats(pairs, n) };
}

/** Przebieg główny: `stan % 6` i górna część. */
export const RUN_MOD = zoneRun(MAIN, 'reszta', ZONE_N, GEN.modulus);
export const RUN_HIGH = zoneRun(MAIN, 'gora', ZONE_N, GEN.modulus);

// ───────────────────────────── bity ─────────────────────────────

/** Liczba serii w ciągu zer i jedynek (kawałków tej samej cyfry) — `runsTest` ze src/stats. */
export const runsOf = (bits: readonly number[]): number => runsTest(bits, 0.5).runs;
/** Bit numer k od dołu (licząc od 0): reszta z 2 po odcięciu k niskich bitów. */
export const bitOf = (x: number, k: number): number => Math.floor(x / 2 ** k) % 2;
/** Najwyższy bit stanu: stan podzielony przez połowę zakresu, w dół (zakres = potęga dwójki). */
export const topBitOf = (x: number, m: number): number => (x >= m / 2 ? 1 : 0);
export const TOP_BITS = MAIN.map((x) => topBitOf(x, GEN.modulus));
export const LOW_BITS = MAIN.map((x) => bitOf(x, 0));
export const ones = (bits: readonly number[]): number => bits.reduce((a, b) => a + b, 0);

/**
 * Okres bitu numer k od dołu = okres reszty z 2^(k+1) (gdy zakres jest potęgą dwójki i reszta ma pełny okres).
 * Liczony z teorii (warunki pełnego okresu dla zegara 2^(k+1)); null, gdy zakres nie dzieli się przez 2^(k+1).
 */
export function bitPeriod(params: LcgParams, k: number): number | null {
  const d = 2 ** (k + 1);
  if (params.modulus % d !== 0) return null;
  const info = lcgTheoreticalPeriod({ multiplier: mod(params.multiplier, d), increment: mod(params.increment, d), modulus: d });
  return info.length === null ? null : Number(info.length);
}

// ───────────────────────────── generatory piaskownicy ─────────────────────────────

export type GenId = 'glibc' | 'nr' | 'minstd' | 'zegar64';
export const GENS: Record<GenId, { params: LcgParams; label: string }> = {
  glibc: { params: LCG_PRESETS.glibc, label: 'norma C (glibc), zakres 2^31' },
  nr: { params: LCG_PRESETS.numericalRecipes, label: 'Numerical Recipes, zakres 2^32' },
  minstd: { params: LCG_PRESETS.minstd, label: 'minstd, zakres 2^31 − 1' },
  zegar64: { params: { multiplier: TOY.a, increment: TOY.c, modulus: 64 }, label: `${TOY.a} × stan + ${TOY.c}, zegar 64` },
};

/** Zakres jest potęgą dwójki. */
export const isPow2 = (m: number): boolean => Number.isInteger(Math.log2(m));

// ───────────────────────────── krok 6: sprawdzenie na innym ziarnie ─────────────────────────────

export const STREAM_OTHER = 1;

/** Ziarno generatora 0…9 999 inne niż 2026, wylosowane generatorem kompendium z jego ziarna. */
export function otherSeed(env: Env): number {
  const v = env.rng(STREAM_OTHER).int(0, SEED_MAX - 1);
  return v >= SEED ? v + 1 : v;
}

const otherCache = new Map<number, { mod: ZoneRun; high: ZoneRun }>();
/** Strefy przebiegu z innym ziarnem (pamięć podręczna — liczone raz na ziarno). */
export function otherRuns(seed: number): { mod: ZoneRun; high: ZoneRun } {
  let r = otherCache.get(seed);
  if (!r) {
    const states = lcgRun(GEN, seed, BOTS);
    r = { mod: zoneRun(states, 'reszta', ZONE_N, GEN.modulus), high: zoneRun(states, 'gora', ZONE_N, GEN.modulus) };
    otherCache.set(seed, r);
  }
  return r;
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 2: Numerical Recipes, ziarno 7, wyjście `stan % 16`. */
export const Z2 = { seed: 7, d: 16 };
/** Zadanie 3: n od 2 do 12. */
export const Z3 = { min: 2, max: 12 };
/** Zadanie 1: losowanie grup A/B — przedział „zwykle” dla liczby A przy 10 000 sesjach (około ±2 odchyleń). */
export const AB = { sessions: 10000 };
/** Połowa przedziału „zwykle” (dwa typowe rozrzuty) dla liczby sesji w grupie A przy uczciwym losowaniu: 2 × pierwiastek z (sesje × 1/2 × 1/2). */
export const abHalfWidth = (): number => 2 * Math.sqrt(AB.sessions * 0.5 * 0.5);

// ───────────────────────────── kolejność kroków ─────────────────────────────

export const STEP_ORDER = ['cyfra', 'parzystosc', 'reszty', 'strefy', 'naprawa', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── liczby kroków ─────────────────────────────

/** Ostatnie cyfry taśmy zabawki (reszty z 10). */
export const TOY_DIGITS: readonly number[] = TOY_TAPE.map(lastDigit);
/** Pierwsze stany taśmy glibc (bez ziarna). */
export const TAPE: readonly number[] = MAIN.slice(0, ROWS);
export const residues = (d: number, n: number = ROWS): number[] => MAIN.slice(0, n).map((x) => x % d);
/** Okres reszty z d dla generatora lekcji (z reguły „reszta z reszty”). */
export const periodOf = (d: number): number => residuePeriod(GEN, SEED, d) ?? 0;
/** Predykcja kroku 1: stan kończy się na 2, następny kończy się na…? */
export const PRED_DIGIT = { from: 2, answer: lastDigit(TOY.a * 2 + TOY.c), wrong: Math.floor((TOY.a * 2) / TOY.base) };
/** Strefa pierwszego bota z górnej części i rachunek z kroku 5. */
export const HIGH_FIRST = { state: MAIN[0], ratio: (MAIN[0] * ZONE_N) / GEN.modulus, zone: zoneHigh(MAIN[0], ZONE_N, GEN.modulus) };
/** Połowa zakresu, 2^30: dzielnik „najwyższego bitu”. */
export const HALF = GEN.modulus / 2;
export const TOP_STATS = { ones: ones(TOP_BITS), runs: runsOf(TOP_BITS) };
export const LOW_STATS = { ones: ones(LOW_BITS), runs: runsOf(LOW_BITS) };
/** Pary stref „parzysta → parzysta” itd. dla udziału w pustych komórkach. */
export const PAIRS_ALL = BOTS - 1;
/** Pustych komórek tabeli par `stan % n`, n = 2…12, na 10 000 botach (zadanie 3). */
export const EMPTY_BY_N: readonly number[] = Array.from({ length: Z3.max - Z3.min + 1 }, (_, i) => {
  const n = Z3.min + i;
  return pairStats(pairCounts(zonesOf(MAIN, 'reszta', n, GEN.modulus), n), n).empty;
});
export const emptyAt = (n: number): number => EMPTY_BY_N[n - Z3.min];
/** Największe n z zakresu zadania 3, przy którym tabela par nie ma pustej komórki. */
export const Z3_ANSWER = Math.max(...EMPTY_BY_N.flatMap((e, i) => (e === 0 ? [Z3.min + i] : [])));
/** Najmniej par w jednej komórce przy odpowiedzi zadania 3. */
export const Z3_MIN_CELL = pairStats(pairCounts(zonesOf(MAIN, 'reszta', Z3_ANSWER, GEN.modulus), Z3_ANSWER), Z3_ANSWER).minCell;

/** Minstd, ziarno 1: reszty z 2 pierwszych 12 wyników (kontrast z krokiem 6). */
export const MINSTD = { seed: 1, shown: 12, params: LCG_PRESETS.minstd };
export const MINSTD_STATES: readonly number[] = lcgRun(MINSTD.params, MINSTD.seed, BOTS);
export const MINSTD_BITS: readonly number[] = MINSTD_STATES.map((x) => x % 2);
export const MINSTD_SHOWN: readonly number[] = MINSTD_BITS.slice(0, MINSTD.shown);

/** Zadanie 2: reszty z 16 kolejnych wyjść generatora Numerical Recipes od ziarna 7 (i dwa następne, żeby zobaczyć powrót). */
export const Z2_RESIDUES: readonly number[] = lcgRun(LCG_PRESETS.numericalRecipes, Z2.seed, 18).map((x) => x % Z2.d);
export const Z2_PARAMS = LCG_PRESETS.numericalRecipes;
export const Z2_ANSWER = residuePeriod(Z2_PARAMS, Z2.seed, Z2.d) ?? 0;

// ───────────────────────────── okres ciągu wartości ─────────────────────────────

/** Najmniejszy okres p ciągu (values[i] = values[i + p] w całej próbce) albo null, gdy próbka zbyt krótka na dwa okresy. */
export function seqPeriod(values: readonly number[], maxP = 4096): number | null {
  const top = Math.min(maxP, values.length >> 1);
  for (let p = 1; p <= top; p++) {
    let same = true;
    for (let i = 0; i + p < values.length; i++) {
      if (values[i] !== values[i + p]) {
        same = false;
        break;
      }
    }
    if (same) return p;
  }
  return null;
}

// ───────────────────────────── bit numer k (pułapka 2) ─────────────────────────────

/** Najwyższe k w pokazie pułapki 2 i w piaskownicy. */
export const K_MAX = 20;
export interface BitRun {
  k: number;
  bits: number[];
  /** Tabela par 2 × 2 (wiersz = bit bota, kolumna = bit następnego). */
  pairs: number[];
  empty: number;
  runs: number;
  period: number;
}
const bitRuns = new Map<number, BitRun>();
export function bitRun(k: number): BitRun {
  let r = bitRuns.get(k);
  if (!r) {
    const bits = MAIN.map((x) => bitOf(x, k));
    r = { k, bits, pairs: pairCounts(bits, 2), empty: 0, runs: runsOf(bits), period: bitPeriod(GEN, k) ?? 0 };
    r.empty = r.pairs.filter((v) => v === 0).length;
    bitRuns.set(k, r);
  }
  return r;
}

// ───────────────────────────── przebieg piaskownicy ─────────────────────────────

const stateCache = new Map<string, readonly number[]>();
/** Ziarno użyte naprawdę: generator bez przyrostu stoi w miejscu w zerze, więc zero zamieniamy na 1. */
export const usedSeed = (gen: GenId, seed: number): number => (GENS[gen].params.increment === 0 && seed % GENS[gen].params.modulus === 0 ? 1 : seed);
/** 10 000 kolejnych stanów wybranego generatora (pamięć podręczna). */
export function statesOf(gen: GenId, seed: number): readonly number[] {
  const s = usedSeed(gen, seed);
  const key = `${gen}-${s}`;
  let v = stateCache.get(key);
  if (!v) {
    if (stateCache.size > 12) stateCache.clear();
    v = lcgRun(GENS[gen].params, s, BOTS);
    stateCache.set(key, v);
  }
  return v;
}

export interface SandboxRun {
  states: readonly number[];
  run: ZoneRun;
  /** Okresy reszt z 2, 4, 8 w pierwszych `bots` stanach (null — brak powtórzenia w próbce). */
  periods: Array<number | null>;
  /** Bit, którego serie liczymy: najniższy używany (numer od dołu) albo najwyższy. */
  bitLabel: string;
  runs: number;
}

export function sandboxRun(gen: GenId, seed: number, bots: number, method: Method, n: number, k: number): SandboxRun {
  const states = statesOf(gen, seed).slice(0, bots);
  const m = GENS[gen].params.modulus;
  const zones = zonesOf(states, method, n, m, k);
  const pairs = pairCounts(zones, n);
  const run: ZoneRun = { zones, hist: zoneCounts(zones, n), pairs, stats: pairStats(pairs, n) };
  const periods = DIVS.map((d) => seqPeriod(states.map((x) => x % d)));
  const low = method === 'ciecie' ? k : 0;
  const bits = method === 'gora' ? states.map((x) => Math.min(1, Math.floor((2 * x) / m))) : states.map((x) => bitOf(x, low));
  const bitLabel = method === 'gora' ? 'najwyższy bit' : low === 0 ? 'najniższy bit' : `bit numer ${low} od dołu`;
  return { states, run, periods, bitLabel, runs: runsOf(bits) };
}
