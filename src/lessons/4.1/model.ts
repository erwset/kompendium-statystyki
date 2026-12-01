/**
 * Lekcja 4.1 — czyste obliczenia generatora-zabawki. Bez sceny, bez tekstów.
 *
 * Generator: stan to liczba 0–99; przepis „nowy stan = dwie ostatnie cyfry (21 × stan + 7)”
 * (lcgNextState z src/stats/generators.ts z zakresem 100); wyjście: punkt odrodzenia = cyfra dziesiątek
 * stanu, liczba 0–1 = stan / 100. Liczby kroków nie zależą od ziarna kompendium — to temat lekcji.
 * Od `env.seed` zależy tylko ziarno nowego przebiegu w kroku 8 (i piaskownica przez suwaki).
 */
import type { Env } from '../../engine/types';
import { findCycle, lcgNextState, type CycleInfo } from '../../stats/generators';

// ───────────────────────────── generator-zabawka ─────────────────────────────

/** Liczba możliwych stanów: 0–99. */
export const STATES = 100;
/** Mnożnik przepisu. */
export const MULT = 21;
/** Przyrost przepisu. */
export const INC = 7;
/** Ziarno przebiegu z pytania. */
export const SEED = 42;
/** Sąsiednie ziarno (krok 5, pułapka 2). */
export const SEED_NEXT = SEED + 1;
/** Liczba punktów odrodzenia w Holu (0–9). */
export const POINTS = 10;
/** Ile stanów przypada na jeden punkt (punkt = cyfra dziesiątek). */
export const PER_POINT = STATES / POINTS;
/** Botów na taśmie w krokach 3–5 i 8. */
export const TAPE = 10;
/** Botów w histogramie kroku 6. */
export const HIST_BOTS = 1000;
/** Botów, o których mówi pytanie lekcji („bot 1 w punkcie 8, …”). */
export const QUESTION_BOTS = 4;
/** Ile pierwszych punktów każdego przebiegu stoi w logu (krok 8). */
export const LOG_POINTS = 5;

/** Strumień generatora kompendium dla ziarna nowego przebiegu (krok 8). */
export const STREAM_FRESH = 1;
/** Strumień pułapki z zegarem (sekunda startu botów). */
export const STREAM_CLOCK = 2;

/** Rachunek przepisu przed obcięciem: mnożnik × stan + przyrost. */
export const rawOf = (x: number, a: number = MULT, c: number = INC): number => a * x + c;

/** Nowy stan: dwie ostatnie cyfry rachunku. */
export const nextState = (x: number, a: number = MULT, c: number = INC): number =>
  lcgNextState(x, { multiplier: a, increment: c, modulus: STATES });

/** Punkt odrodzenia: cyfra dziesiątek stanu. */
export const pointOf = (x: number): number => Math.floor(x / PER_POINT);

/** Liczba 0–1: stan / liczba możliwych stanów. */
export const unitOf = (x: number): number => x / STATES;

/** n kolejnych stanów PO ziarnie (ziarna nie liczymy): run(42, 3) = [89, 76, 3]. */
export function run(seed: number, n: number, a: number = MULT, c: number = INC): number[] {
  const out: number[] = [];
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = nextState(x, a, c);
    out.push(x);
  }
  return out;
}

/** Stan po k krokach od ziarna (k = 0 to samo ziarno). */
export const stateAt = (seed: number, k: number, a: number = MULT, c: number = INC): number => (k === 0 ? seed : run(seed, k, a, c)[k - 1]);

/** Pętla z ziarna: findCycle ze src/stats (dobieg i okres). */
export const cycleOf = (seed: number, a: number = MULT, c: number = INC): CycleInfo => findCycle(seed, (x) => nextState(x, a, c), STATES + 1);

/** Liczba trafień w każdy punkt 0–9 wśród podanych stanów. */
export function pointCounts(states: readonly number[]): number[] {
  const out = new Array<number>(POINTS).fill(0);
  for (const x of states) out[pointOf(x)] += 1;
  return out;
}

/** Ten sam rachunek przed obcięciem z rozpisaniem: ile setek odcinamy. */
export interface StepTrace {
  from: number;
  raw: number;
  /** Cyfry przed dwiema ostatnimi (odcinane setki). */
  cut: number;
  to: number;
}

export function traceStep(x: number, a: number = MULT, c: number = INC): StepTrace {
  const raw = rawOf(x, a, c);
  const to = nextState(x, a, c);
  return { from: x, raw, cut: Math.floor(raw / STATES), to };
}

/** Różnica stanów dwóch botów „dwie ostatnie cyfry (b − a)” (ujemna → + 100). */
export const stateDiff = (a: number, b: number): number => (((b - a) % STATES) + STATES) % STATES;

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Pierwszy przebieg z pytania: stany botów 1…HIST_BOTS (bot k dostaje stan numer k). */
export const MAIN_RUN: readonly number[] = run(SEED, HIST_BOTS);
/** Okres generatora z lekcji z ziarna SEED. */
export const MAIN_CYCLE = cycleOf(SEED);
/** Okres (100) — liczony, nie wpisany. */
export const PERIOD = MAIN_CYCLE.cycleLength ?? 0;

/** Kolejność kroków (id) — teksty liczą numery kroków przez stepNo. */
export const STEP_ORDER = ['maszyna', 'przepis', 'wyjscie', 'nastepny', 'ziarno', 'wyglad', 'okres', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/**
 * Ziarno nowego przebiegu w kroku 8: liczba 0–99 inna niż SEED, wylosowana generatorem kompendium
 * (zmienia się razem z ziarnem kompendium — tak jak radzi krok 8).
 */
export function freshSeed(env: Env): number {
  const v = env.rng(STREAM_FRESH).int(0, STATES - 2);
  return v >= SEED ? v + 1 : v;
}

// ───────────────────────────── piaskownica ─────────────────────────────

/** Suwak liczby kroków w piaskownicy i akcja „100 kroków naraz”. */
export const SANDBOX = { steps: 20, maxSteps: 200, burst: 100, chunk: 10 };
/** Przykład krótkiego okresu z planu: mnożnik 13, przyrost 5. */
export const SHORT = { mult: 13, inc: 5 };

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 1: 8 botów startuje w ciągu 0,4 s; taśma każdego bota ma tyle stanów. */
export const CLOCK = { bots: 8, span: 0.4, tape: 8 };
/** Pułapka 2: tyle kroków dwóch sąsiednich ziaren (licząc ziarno). */
export const NEIGHBOR_STEPS = 11;
/** Pułapka 3: podglądamy stan bota 1 i przewidujemy tylu następnych. */
export const PREDICT = { observed: 1, ahead: 5 };

/** Pułapka 1: czasy startu botów w sekundach (sekunda startu + ułamki rosnąco, wszystkie w tej samej sekundzie). */
export function clockStarts(env: Env): number[] {
  const r = env.rng(STREAM_CLOCK);
  const second = r.int(0, 59);
  const base = r.float() * (1 - CLOCK.span) * 0.9;
  const offsets = Array.from({ length: CLOCK.bots }, () => r.float() * CLOCK.span).sort((a, b) => a - b);
  // pierwszy bot rusza dokładnie w chwili `base`, ostatni najpóźniej `span` później
  return offsets.map((o, i) => second + base + (i === 0 ? 0 : o));
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1: inny przepis, wyjściem jest sam stan. */
export const Z1 = { mult: 13, inc: 5, seed: 17, nth: 3 };
/** Zadanie 2: pole liczby i przedział „blisko”. */
export const Z2 = { min: 1, max: 1000, near: 10 };
