/**
 * Lekcja 5.10 — model: dzień Stacji z flagą „zawieszenie klienta” (30 na 10 000 sesji, w klasach sprzętu 20 / 8 / 2),
 * próba równomierna 2%, nadpróbkowanie (wszystkie zawieszenia + 2% reszty) i rachunki „zera w n próbach”.
 * Bez tekstów. Losowanie tylko w krokach 1–3 (które sesje wpadły do próby); reszta jest dokładna.
 */
import type { Env } from '../../engine/types';
import { probNone } from '../../stats/prob';
import { oversampleRare, ruleOfThree, simpleRandomSample } from '../../stats/sampling';
import { sampleBinomial } from '../../stats/dist';

export const DEFAULT_SEED_X = 6;
export const STREAM_HANGS = 1, STREAM_SRS = 2, STREAM_OVER = 3, STREAM_TESTS = 4;

/** Sesje dnia: klasy sprzętu 0 słaby, 1 średni, 2 mocny — kolejne zakresy numerów. */
export const SIZES = [2500, 4500, 3000] as const;
export const HANGS_BY = [20, 8, 2] as const;
export const CLASS_NAMES = ['słaby', 'średni', 'mocny'] as const;
export const N = SIZES[0] + SIZES[1] + SIZES[2];
export const HANGS = HANGS_BY[0] + HANGS_BY[1] + HANGS_BY[2];
export const P_HANG = HANGS / N;
export const CLASS_START = [0, SIZES[0], SIZES[0] + SIZES[1]] as const;
export const classOf = (i: number): 0 | 1 | 2 => (i < CLASS_START[1] ? 0 : i < CLASS_START[2] ? 1 : 2);
/** Ile sesji przedstawia jeden klocek na scenie. */
export const BLOCK = 5;

/** Próba równomierna i nadpróbkowanie: szansa zwykłej sesji 2%, waga = 1 / szansa. */
export const RATE = 0.02;
export const SAMPLE_N = Math.round(N * RATE);
export const WEIGHT = Math.round(1 / RATE);

/** Build 1.5 w kanale beta. */
export const N_BETA = 400;
export const LEVEL = 0.05;
/** Licznik reguły dla poziomu 5% (zero w n próbach zdarza się jeszcze w co najmniej 5% przypadków). */
export const RULE = 3;
export const DEFAULT_N = 1000;
/** Poniżej tylu prób reguła trzech zawyża granicę (pokazujemy przykład z SMALL_N). */
export const RULE_MIN_N = 30, SMALL_N = 20;
export const N_MIN = 200, N_MAX = 3000;

export const STEP_ORDER = ['rzadkie', 'nadprobkowanie', 'klasy', 'zero', 'regula', 'ile', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ─────────────── populacja i próby ───────────────

/** Numery sesji z zawieszeniem (rosnąco): w każdej klasie sprzętu losowe HANGS_BY[k] sesji. */
export function drawHangs(env: Env): number[] {
  const rng = env.rng(STREAM_HANGS), out: number[] = [];
  for (let c = 0; c < 3; c++) out.push(...simpleRandomSample(SIZES[c], HANGS_BY[c], rng).indices.map((i) => i + CLASS_START[c]));
  return out;
}
export function hangMask(hangs: readonly number[]): Uint8Array {
  const m = new Uint8Array(N);
  for (const i of hangs) m[i] = 1;
  return m;
}
/** Próba równomierna: dokładnie SAMPLE_N sesji z całości (bez zwracania). */
export const drawSrs = (env: Env): number[] => simpleRandomSample(N, SAMPLE_N, env.rng(STREAM_SRS)).indices;
/** Nadpróbkowanie: wszystkie zawieszenia (szansa 1) i zwykłe sesje z szansą RATE. */
export const drawOver = (env: Env, hangs: readonly number[]): number[] => oversampleRare(hangMask(hangs), 1, RATE, env.rng(STREAM_OVER)).indices;

export interface ClassCounts { hang: number; common: number }
export interface OverStats { rows: number; hang: number; common: number; byClass: ClassCounts[] }
/** Skład próby z nadpróbkowania: ile wierszy z zawieszeniem i bez, ogółem i w klasach sprzętu. */
export function overStats(indices: readonly number[], hangs: readonly number[]): OverStats {
  const mask = hangMask(hangs), byClass: ClassCounts[] = [0, 1, 2].map(() => ({ hang: 0, common: 0 }));
  for (const i of indices) byClass[classOf(i)][mask[i] ? 'hang' : 'common']++;
  const hang = byClass.reduce((a, c) => a + c.hang, 0), common = byClass.reduce((a, c) => a + c.common, 0);
  return { rows: indices.length, hang, common, byClass };
}
export const hangsIn = (indices: readonly number[], hangs: readonly number[]): number => {
  const m = hangMask(hangs);
  return indices.reduce((a, i) => a + m[i], 0);
};

// ─────────────── rachunki ───────────────

/** Odsetek zawieszeń w próbie: bez wag (wiersze) i z wagami (zawieszenie 1, zwykła sesja WEIGHT). */
export const shareNoWeights = (hang: number, common: number): number => hang / (hang + common);
export const weightSum = (hang: number, common: number): number => hang + common * WEIGHT;
export const shareWeighted = (hang: number, common: number): number => hang / weightSum(hang, common);
/** Prawdziwy odsetek zawieszeń w klasie (z całości). */
export const trueShare = (c: number): number => HANGS_BY[c] / SIZES[c];
/** Szansa, że w próbie równomiernej o n sesjach (bez zwracania, z K zawieszeniami na N) nie będzie żadnego zawieszenia. */
export function hypergeomZero(n: number, k: number = HANGS): number {
  let p = 1;
  for (let i = 0; i < n; i++) p *= (N - k - i) / (N - i);
  return p;
}
/** Szansa zera w n sesjach przy szansie zdarzenia p: (1 − p) do potęgi n. */
export const zeroChance = (p: number, n: number): number => probNone(p, n);
/** Reguła trzech: granica = licznik / n (licznik 3 dla 5%, 4,6 dla 1%, 2,3 dla 10%). */
export const NUMERATOR: Record<string, number> = { '1': 4.6, '5': RULE, '10': 2.3 };
export const ruleBound = (n: number, numerator: number = RULE): number => numerator / n;
/** Granica dokładna: 1 − poziom^(1 / n) — największa szansa, przy której zero w n sesjach ma jeszcze szansę ≥ poziom. */
export const exactBound = (n: number, level: number = LEVEL): number => ruleOfThree(n, 1 - level).exactOneSided;
/** Ile sesji bez zdarzenia trzeba, żeby wykluczyć szansę p: reguła (licznik / p) i dokładnie (najmniejsze n z (1 − p)^n ≤ poziom). */
export const sessionsRule = (p: number, numerator: number = RULE): number => numerator / p;
export const sessionsExact = (p: number, level: number = LEVEL): number => Math.ceil(Math.log(level) / Math.log1p(-p) - 1e-9);

/** Oczekiwane liczby przy nadpróbkowaniu populacji N sesji: hang = N × szansa, reszta z szansą `common`. */
export function expectedOversample(chance: number, common: number): { hang: number; commons: number; rows: number; naive: number; weighted: number } {
  const hang = N * chance, commons = common * (N - hang), rows = hang + commons;
  return { hang, commons, rows, naive: hang / rows, weighted: hang / (hang + commons / common) };
}

/** Liczba zawieszeń w każdym z `reps` testów po n sesji przy szansie p (pokaz „zero to zero”). */
export function simulateTests(env: Env, p: number, n: number, reps: number): number[] {
  const rng = env.rng(STREAM_TESTS);
  return Array.from({ length: reps }, () => sampleBinomial(rng, n, p));
}
