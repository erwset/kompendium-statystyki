/**
 * Lekcja 4.9 — model: stałe i czyste rachunki (bez tekstów). Liczby wielkie (2^256, 2^19 937) trzymamy jako logarytmy
 * dziesiętne — nie mieszczą się w liczbach JS. Prawdziwe lampki xoshiro256** liczy `xoshiroStages` (osiem podkroków kroku);
 * test sprawdza, że ostatni podkrok daje to samo co `Xoshiro256StarStar.step`.
 */
import { MASK64, Xoshiro256StarStar, createGenerator, rotl64, type GeneratorId } from '../../stats/generators';
import type { Rng } from '../../stats/rng';

export const DEFAULT_SEED_49 = 22;
export const STREAM_RING = 1, STREAM_FARM = 2, STREAM_JUMP = 3;

// ───────────────────────────── farma ─────────────────────────────
export const MACHINES = 1000;
export const RATE = 1e9; // liczb na sekundę na maszynę
export const DAY_S = 86_400;
export const YEAR_S = 365.25 * DAY_S;
export const UNIVERSE_YEARS = 1.38e10;
export const PIECE = RATE * DAY_S; // kawałek ciągu na maszynę przez dobę: 8,64 × 10^13
export const FARM_RATE = MACHINES * RATE;
export const LOG10_2 = Math.log10(2);
/** Co ile potęg dziesięciu stoi kreska na osi czasu i na osi par. */
export const TICK_STEP = 10;

export const STEP_ORDER = ['stan', 'okres', 'nakladanie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── generatory ─────────────────────────────
export type GenKey = 'xs32' | 'xs64' | 'xor128' | 'xos256' | 'mt';
export interface Gen { key: GenKey; id: GeneratorId; name: string; log2: number }
const gen = (key: GenKey, id: GeneratorId, name: string): Gen => ({ key, id, name, log2: createGenerator(id).period.log2 ?? 0 });
export const GENS: Record<GenKey, Gen> = {
  xs32: gen('xs32', 'xorshift32', 'xorshift32'),
  xs64: gen('xs64', 'xorshift64', 'xorshift64'),
  xor128: gen('xor128', 'xoroshiro128+', 'xoroshiro128+'),
  xos256: gen('xos256', 'xoshiro256**', 'xoshiro256**'),
  mt: gen('mt', 'mt19937', 'Mersenne Twister'),
};
/** Trzy generatory, na których stoją kroki 2–4: od najkrótszego okresu. */
export const STEP_GENS: GenKey[] = ['xs32', 'xs64', 'xor128', 'xos256'];

/** log10(2^k − 1); dla bardzo dużego k liczone wprost jako k × log10(2). */
export const log10Period = (log2: number): number => (log2 <= 1000 ? Math.log10(2 ** log2 - 1) : log2 * LOG10_2);
/** Czas wyczerpania okresu w sekundach (log10) przy danym tempie. */
export const exhaustLog10 = (log2: number, rate: number = RATE): number => log10Period(log2) - Math.log10(rate);
export const exhaustYearsLog10 = (log2: number, rate: number = RATE): number => exhaustLog10(log2, rate) - Math.log10(YEAR_S);
/** log10 spodziewanej liczby nakładających się par = n (n − 1) × kawałek / okres; −∞ przy n < 2. */
export function pairsLog10(n: number, pieceLog10: number, log2: number): number {
  return n < 2 ? -Infinity : Math.log10(n * (n - 1)) + pieceLog10 - log10Period(log2);
}
/** Ta sama liczba jako zwykła liczba (0 przy niedomiarze). */
export const pairsValue = (n: number, pieceLog10: number, log2: number): number => 10 ** pairsLog10(n, pieceLog10, log2);
/** Ułamek okresu zajęty przez jeden kawałek. */
export const pieceFraction = (pieceLog10: number, log2: number): number => 10 ** (pieceLog10 - log10Period(log2));
/** Liczba cyfr dziesiętnych liczby 2^k − 1. */
export const digitsOf = (log2: number): number => Math.floor(log10Period(log2)) + 1;
/** 10^lg jako liczba skończona (bardzo duże wartości obcięte do 10^300, bardzo małe dają 0). */
export const finite = (lg: number): number => Math.min(1e300, 10 ** lg);
export const floorLog10 = (x: number): number => Math.floor(Math.log10(x) + 1e-9);

// ───────────────────────────── lampki xoshiro256** ─────────────────────────────
export const WORDS = 4, WORD_BITS = 64, XS32_BITS = 32;
export const MUL_A = 5, ROT_A = 7, MUL_B = 9, SHIFT_T = 17, ROT_S3 = 45;
export type Words = [bigint, bigint, bigint, bigint];
export interface Stage { s: Words; t: bigint | null }
export const wordHex = (w: bigint): string => w.toString(16).padStart(16, '0');
export const wordsFromHex = (h: readonly string[]): Words => h.map((x) => BigInt(`0x${x}`)) as Words;
export const startWords = (seed: number): Words => new Xoshiro256StarStar(seed).getState();
export const xs32Start = (seed: number): number => Number(createGenerator('xorshift32', seed).getState());

/** Stan po każdym z ośmiu podkroków (indeks 0 = przed krokiem). Podkrok 1 (wyjście) stanu nie zmienia, podkrok 2 tylko tworzy t. */
export function xoshiroStages(start: Words): Stage[] {
  let [s0, s1, s2, s3] = start;
  let t: bigint | null = null;
  const out: Stage[] = [{ s: [s0, s1, s2, s3], t }];
  const push = (): void => { out.push({ s: [s0, s1, s2, s3], t }); };
  push(); // 1: wyjście = obróć(s1 × 5, 7) × 9 — czyta s1, niczego nie zmienia
  t = (s1 << BigInt(SHIFT_T)) & MASK64; push(); // 2
  s2 ^= s0; push(); // 3
  s3 ^= s1; push(); // 4
  s1 ^= s2; push(); // 5
  s0 ^= s3; push(); // 6
  s2 ^= t; push(); // 7
  s3 = rotl64(s3, ROT_S3); t = null; push(); // 8
  return out;
}

export interface Substep { id: string; rows: number[]; from?: number; to?: number; note: { row: number; text: string } }
/** Wiersze: 0–3 = s0…s3, 4 = t. */
export const SUBSTEPS: Substep[] = [
  { id: 'wyjscie', rows: [1], note: { row: 1, text: 'wyjście' } },
  { id: 't', rows: [1, 4], from: 1, to: 4, note: { row: 4, text: `t = s1 << ${SHIFT_T}` } },
  { id: 's2', rows: [0, 2], from: 0, to: 2, note: { row: 2, text: 's2 ^= s0' } },
  { id: 's3', rows: [1, 3], from: 1, to: 3, note: { row: 3, text: 's3 ^= s1' } },
  { id: 's1', rows: [2, 1], from: 2, to: 1, note: { row: 1, text: 's1 ^= s2' } },
  { id: 's0', rows: [3, 0], from: 3, to: 0, note: { row: 0, text: 's0 ^= s3' } },
  { id: 's2t', rows: [4, 2], from: 4, to: 2, note: { row: 2, text: 's2 ^= t' } },
  { id: 'obrot', rows: [3], note: { row: 3, text: `s3 obrót o ${ROT_S3}` } },
];

// ───────────────────────────── pierścień okresu ─────────────────────────────
export const RING_PIECES = 8;
/** Długość kawałka na schemacie (ułamek pierścienia) — wielokrotnie większa niż prawdziwa, żeby było ją widać. */
export const RING_ARC = 0.1;
export const circDist = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
};
export const overlapPairs = (starts: readonly number[], arc: number): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < starts.length; i++) for (let j = i + 1; j < starts.length; j++) if (circDist(starts[i], starts[j]) < arc) out.push([i, j]);
  return out;
};
/** Osiem losowych miejsc startu na schemacie; losujemy od nowa, aż jakaś para się nałoży (rysunek ma pokazać, jak wygląda nakładanie). */
export function randomRing(rng: Rng, k: number = RING_PIECES, arc: number = RING_ARC): number[] {
  for (let attempt = 0; attempt < 200; attempt++) {
    const xs = Array.from({ length: k }, () => rng.float());
    if (overlapPairs(xs, arc).length > 0) return xs;
  }
  const xs = Array.from({ length: k }, (_, i) => i / k);
  xs[k - 1] = (xs[0] + arc / 2) % 1; // nieosiągalne w praktyce
  return xs;
}
/** Miejsca po skokach: równo rozłożone, z losowym przesunięciem całości. */
export const jumpRing = (shift: number, k: number = RING_PIECES): number[] => Array.from({ length: k }, (_, i) => (shift + i / k) % 1);

// ───────────────────────────── symulacja farmy ─────────────────────────────
/** Najwyżej tyle punktów rysujemy na pierścieniu. */
export const DOTS_MAX = 1000;
export interface FarmSim {
  n: number;
  /** Ułamek okresu zajęty przez jeden kawałek. */
  f: number;
  pairs: number;
  /** Odstęp najbliższych początków w długościach kawałka (Infinity przy n < 2 albo f = 0). */
  gapRatio: number;
  shown: Array<{ at: number; hit: boolean }>;
}
/** Początki kawałków maszyn: losowe ziarna albo skoki (równo). */
export function farmStarts(mode: 'los' | 'skok', n: number, rng: Rng, shift: number): Float64Array {
  const xs = new Float64Array(n);
  for (let i = 0; i < n; i++) xs[i] = mode === 'los' ? rng.float() : (shift + i / n) % 1;
  return xs;
}
/**
 * Liczy pary kawałków długości f (ułamek pierścienia), które się nakładają: początki bliżej niż f. Dwa wskaźniki po posortowanych
 * początkach, O(n log n). Przy f ≥ 1/2 nakładają się wszystkie pary.
 */
export function simulateFarm(starts: Float64Array, f: number): FarmSim {
  const n = starts.length;
  const a = Float64Array.from(starts).sort();
  let pairs = 0, gap = Infinity;
  const hitValues = new Set<number>();
  if (n >= 2) {
    if (f >= 0.5) {
      pairs = (n * (n - 1)) / 2;
      for (const v of a) hitValues.add(v);
    } else {
      let j = 0;
      for (let i = 0; i < n; i++) {
        if (j < i + 1) j = i + 1;
        while (j < i + n && (j < n ? a[j] : a[j - n] + 1) - a[i] < f) j++;
        if (j - i - 1 > 0) {
          pairs += j - i - 1;
          hitValues.add(a[i]);
          hitValues.add(a[(i + 1) % n]);
        }
      }
    }
    for (let i = 0; i < n; i++) gap = Math.min(gap, (i + 1 < n ? a[i + 1] : a[0] + 1) - a[i]);
  }
  const stride = Math.max(1, Math.floor(n / DOTS_MAX));
  const shown: FarmSim['shown'] = [];
  for (let i = 0; i < n && shown.length < DOTS_MAX; i += stride) shown.push({ at: starts[i], hit: hitValues.has(starts[i]) });
  return { n, f, pairs, gapRatio: f > 0 && Number.isFinite(gap) ? gap / f : Infinity, shown };
}
