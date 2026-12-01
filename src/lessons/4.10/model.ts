/**
 * Lekcja 4.10 — model: stałe Mersenne Twistera, czyste obliczenia na słowach stanu, atak 624 wynikami
 * i krzywa „udział jedynek w paczce” po starcie z prawie samych zer. Bez tekstów (teksty: scene.ts, lesson.ts).
 * Generator liczy klasa MersenneTwister z src/stats (zgodna z init_genrand i Pythonem).
 */
import { MersenneTwister, formatHex, mtRecoverState, mtTemper, mtUntemper, popCount } from '../../stats/generators';

export const WORDS = 624;
export const WORD_BITS = 32;
export const BYTES_PER_WORD = 4;
/** Odległość trzeciego słowa w przekręceniu (i + 397). */
export const TAP = 397;
/** Tablica stanu na scenie: 24 kolumny × 26 wierszy = 624 klocki. */
export const COLS = 24;
export const ROWS = 26;
/** Lampek stanu: 624 × 32 − 31 (z pierwszego słowa liczy się tylko najwyższa lampka). */
export const STATE_LAMPS = WORDS * WORD_BITS - (WORD_BITS - 1);
export const MEM_BYTES = WORDS * BYTES_PER_WORD;
export const PCG_BYTES = 16;
/** Cyfr dziesiętnych liczby 2^19 937 − 1. */
export const PERIOD_DIGITS = Math.floor(STATE_LAMPS * Math.log10(2)) + 1;
/** Lampek w jednej paczce 624 wyników. */
export const BATCH_LAMPS = WORDS * WORD_BITS;
export const MATRIX = 0x9908b0df;
export const MASK_B = 0x9d2c5680;
export const MASK_C = 0xefc60000;
export const SHIFTS = [11, 7, 15, 18] as const;
/** Słowo z opisu lekcji i jego wygładzona postać. */
export const DEMO_WORD = 0x12345678;
export const DEFAULT_SEED_MT = 2026;
/** Ile kolejnych identyfikatorów przewiduje atak. */
export const PREDICTED = 10;
/** Krzywa z kroku 4: 3 000 paczek po 624 wyniki (ok. 1,9 mln wyników), liczona raz. */
export const CURVE_BATCHES = 3000;
/** Poziomy z kroku 4 i zadania 3. */
export const LEVEL_NEAR = 0.49;
export const LEVEL_QUARTER = 0.25;
/** „Po tylu wynikach” czytamy udział jedynek w pułapce 2. */
export const FIRST_RESULTS = 1000;
/** Największa liczba paczek liczonych na żywo (piaskownica, pułapka). */
export const LIVE_BATCHES = 500;
export const KEY_BATCHES = [1, 51, 201, 801] as const;

export const STEP_ORDER = ['slowa', 'przekrecenie', 'wygladzanie', 'zera', 'przewidywanie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Słowo szesnastkowo w dwóch czwórkach cyfr („2B7E_4A2D”, podkreślenie jak w lekcji 4.7 — poprawny literał Pythona). */
export const hexPlain = (x: number): string => {
  const h = formatHex(x, 32).toUpperCase();
  return `${h.slice(0, 4)}_${h.slice(4)}`;
};
export const hex = (x: number): string => `0x${hexPlain(x)}`;
export const ones = (x: number): number => popCount(x >>> 0);

// ───────────────────────────── stan i przekręcenie ─────────────────────────────

/** Słowa stanu zaraz po zasianiu liczbą (init_genrand). */
export function seedKey(seed: number): Uint32Array {
  return new MersenneTwister(seed).getState().key;
}

/** Stan po jednym przekręceniu (tablica 624 słów, z której wychodzą kolejne wyniki). */
export function twistKey(key: Uint32Array): Uint32Array {
  const g = new MersenneTwister(0);
  g.setState({ key, pos: WORDS });
  g.nextOutput();
  return g.getState().key;
}

export interface TwistParts {
  upper: number;
  lower: number;
  /** Sklejka: górna lampka słowa i + 31 dolnych lampek słowa i + 1. */
  joined: number;
  half: number;
  constant: number;
  far: number;
  result: number;
}
/** Rozbiór przekręcenia dla słowa i < 227 (wszystkie trzy słowa źródłowe są jeszcze stare). */
export function twistParts(key: Uint32Array, i: number): TwistParts {
  const upper = (key[i] & 0x80000000) >>> 0;
  const lower = key[i + 1] & 0x7fffffff;
  const joined = (upper | lower) >>> 0;
  const half = joined >>> 1;
  const constant = joined & 1 ? MATRIX : 0;
  const far = key[i + TAP];
  return { upper, lower, joined, half, constant, far, result: (far ^ half ^ constant) >>> 0 };
}

// ───────────────────────────── wygładzanie ─────────────────────────────

export interface TemperTrace {
  /** Słowo stanu i wynik po kolejnych czterech krokach. */
  stages: number[];
  /** Przesunięta (i zamaskowana) kopia, z którą robimy XOR w każdym z czterech kroków. */
  shifted: number[];
}
export function temperTrace(word: number): TemperTrace {
  const w = word >>> 0;
  const sh1 = w >>> SHIFTS[0];
  const s1 = (w ^ sh1) >>> 0;
  const sh2 = ((s1 << SHIFTS[1]) & MASK_B) >>> 0;
  const s2 = (s1 ^ sh2) >>> 0;
  const sh3 = ((s2 << SHIFTS[2]) & MASK_C) >>> 0;
  const s3 = (s2 ^ sh3) >>> 0;
  const sh4 = s3 >>> SHIFTS[3];
  const s4 = (s3 ^ sh4) >>> 0;
  return { stages: [w, s1, s2, s3, s4], shifted: [sh1, sh2, sh3, sh4] };
}
export const temper = mtTemper;
export const untemper = mtUntemper;

// ───────────────────────────── atak 624 wynikami ─────────────────────────────

export function outputsOf(seed: number, n: number): number[] {
  const g = new MersenneTwister(seed);
  return Array.from({ length: n }, () => g.nextOutput());
}

export interface Attack {
  /** Ile wyników zaobserwowano. */
  observed: number;
  /** Ile słów stanu udało się odtworzyć z obserwacji (reszta okna to zgadnięte zera). */
  known: number;
  /** Okno 624 słów (pozycje bez obserwacji = 0), jak je widzi napastnik. */
  recovered: Uint32Array;
  predicted: number[];
  actual: number[];
  hits: number;
}
/**
 * Napastnik widzi pierwsze `observed` wyników generatora zasianego `seed`. Bierze z nich ostatnie 624 (brakujące
 * starsze uzupełnia zerami), odwraca wygładzanie i liczy dalej. Porównujemy 10 kolejnych przewidzianych z prawdziwymi.
 */
export function attack(seed: number, observed: number, outs?: number[]): Attack {
  const all = outs ?? outputsOf(seed, observed + PREDICTED);
  const window = Array.from({ length: WORDS }, (_, j) => (observed - WORDS + j >= 0 ? all[observed - WORDS + j] : 0));
  const state = mtRecoverState(window);
  const g = new MersenneTwister(0);
  g.setState(state);
  const predicted = Array.from({ length: PREDICTED }, () => g.nextOutput());
  const actual = all.slice(observed, observed + PREDICTED);
  return {
    observed,
    known: Math.min(observed, WORDS),
    recovered: state.key,
    predicted,
    actual,
    hits: predicted.filter((v, i) => v === actual[i]).length,
  };
}

// ───────────────────────────── wolne wychodzenie z zer ─────────────────────────────

export type StartKind = 'ziarno' | 'lampka' | 'dziesiec';
export const START_KINDS: readonly StartKind[] = ['ziarno', 'lampka', 'dziesiec'];

/** Stan startowy: z ziarna / jedna zapalona lampka (najwyższa lampka słowa 0) / 10 słów z ziarna, reszta zer. */
export function startKey(kind: StartKind, seed: number): Uint32Array {
  if (kind === 'ziarno') return seedKey(seed);
  const key = new Uint32Array(WORDS);
  if (kind === 'lampka') key[0] = 0x80000000;
  else key.set(seedKey(seed).subarray(0, 10));
  return key;
}

export interface WarmRun {
  /** shares[b] = udział jedynek w paczce b (b = 1…batches); shares[0] = 0. */
  shares: Float64Array;
  /** ones[b] = liczba jedynek w paczce b. */
  ones: Int32Array;
  /** Udział jedynek w pierwszych FIRST_RESULTS wynikach. */
  firstShare: number;
  /** Zapalone lampki w każdym słowie stanu po b przekręceniach — dla wybranych b (0 = stan startowy). */
  snaps: Map<number, Uint8Array>;
}

const wordPops = (key: Uint32Array): Uint8Array => Uint8Array.from(key, (w) => popCount(w));

/** Kolejne paczki po 624 wyniki ze stanu `key` (pozycja: przed pierwszym wynikiem czeka przekręcenie). */
export function warmRun(key: Uint32Array, batches: number, snapAt: readonly number[] = []): WarmRun {
  const g = new MersenneTwister(0);
  g.setState({ key, pos: WORDS });
  const shares = new Float64Array(batches + 1);
  const onesList = new Int32Array(batches + 1);
  const snaps = new Map<number, Uint8Array>();
  if (snapAt.includes(0)) snaps.set(0, wordPops(key));
  let firstOnes = 0;
  let n = 0;
  for (let b = 1; b <= batches; b++) {
    let c = 0;
    for (let i = 0; i < WORDS; i++) {
      const v = popCount(g.nextOutput());
      c += v;
      if (n < FIRST_RESULTS) firstOnes += v;
      n++;
    }
    onesList[b] = c;
    shares[b] = c / BATCH_LAMPS;
    if (snapAt.includes(b)) snaps.set(b, wordPops(g.getState().key));
  }
  return { shares, ones: onesList, firstShare: firstOnes / (FIRST_RESULTS * WORD_BITS), snaps };
}

/** Numery paczek, dla których zapisujemy obraz tablicy w animacji kroku 4. */
export const SNAP_BATCHES = [0, 1, 2, 3, 5, 8, 12, 20, 35, 51, 80, 120, 201, 300, 450, 671, 801, 1100, 1600, 2200, CURVE_BATCHES];
let curveCache: WarmRun | null = null;
/** Krzywa z kroku 4 (jedna zapalona lampka), policzona raz. */
export function lampCurve(): WarmRun {
  curveCache ??= warmRun(startKey('lampka', 0), CURVE_BATCHES, SNAP_BATCHES);
  return curveCache;
}
/** Obraz tablicy dla paczki b: najbliższy zapisany nie później niż b. */
export function snapFor(run: WarmRun, b: number): Uint8Array {
  let best = 0;
  for (const k of run.snaps.keys()) if (k <= b && k >= best) best = k;
  return run.snaps.get(best)!;
}

/** Pierwsza paczka (od 1), w której udział jedynek jest co najmniej `level`; null, gdy żadna. */
export function firstBatchAtLeast(shares: ArrayLike<number>, level: number): number | null {
  for (let b = 1; b < shares.length; b++) if (shares[b] >= level) return b;
  return null;
}
/** Ile wyników minęło przed początkiem paczki b. */
export const resultsBefore = (b: number): number => (b - 1) * WORDS;

/** Paczki rysowane na krzywej: wszystkie do 1 000, potem co czwarta. */
export function drawnBatches(max: number): number[] {
  const out: number[] = [];
  for (let b = 1; b <= max; b += b < 1000 ? 1 : 4) out.push(b);
  if (out[out.length - 1] !== max) out.push(max);
  return out;
}
