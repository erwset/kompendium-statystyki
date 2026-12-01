/**
 * Lekcja 5.1 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * „Dzień Stacji” (część 5): 10 000 sesji z generatora Stacji w trybie dokładnym (sprzęt 25 / 45 / 30%,
 * awarie 27 / 14 / 7%). Do tego dwie rzeczy, których wspólny generator jeszcze nie ma (życzenie w raporcie):
 *   - stary klient bez telemetrii — udział zależny od sprzętu (40 / 10 / 0%), losowany w trybie dokładnym
 *     osobno w każdej komórce „sprzęt × awaria”, więc liczby (1 450 brakujących, 333 awarie) nie zależą od ziarna;
 *   - boty testów automatycznych — 250 wierszy bez awarii dopisanych na końcu tabeli.
 * Ziarno zmienia tylko, KTÓRE sesje mają daną cechę, i to, które wiersze trafią do próby.
 *
 * Tabela (operat) = sesje nowego klienta w kolejności numerów, potem wiersze botów.
 * Wiersz r < liczba sesji w tabeli to sesja real[r]; dalsze wiersze to boty.
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { simpleRandomSample } from '../../stats/sampling';
import { CRASH_CHANCE, HARDWARE_SHARES, drawFlags, generateSessions, type PerHardware } from '../../world';

// ───────────────────────────── stałe świata ─────────────────────────────

/** Liczba wczorajszych sesji Stacji (populacja). */
export const N_POP = 10_000;
/** Udział starego klienta (bez telemetrii) w klasach sprzętu: słaby, średni, mocny. */
export const OLD_SHARE: PerHardware = [0.4, 0.1, 0];
/** Wiersze botów testów automatycznych w tabeli. */
export const BOTS = 250;
/** Wielkość próby w kroku 6. */
export const SAMPLE_N = 500;
/** Ile dodatkowych losowań pokazuje krok 6 (i akcja piaskownicy). */
export const REPEATS = 20;
/** Zadanie 3: większa próba. */
export const BIG_N = 5000;
/** Jeden klocek na scenie = tyle sesji (wierszy). */
export const PER_BLOCK = 10;
/** Miejsca po przecinku w odsetkach (w procentach): „13,43%”. */
export const PCT_DIGITS = 2;

/** Nazwy klas sprzętu w tekstach i podpisach. */
export const HW_NAMES = ['słaby', 'średni', 'mocny'] as const;

/** Strumienie losowości. */
export const STREAM_DAY = 1;
export const STREAM_OLD = 2;
export const STREAM_LAYOUT = 3;
export const STREAM_SAMPLE = 4;
export const STREAM_TRAP_RANDOM = 40;
export const STREAM_TRAP_SAMPLE = 41;
export const STREAM_TRAP_ENTRIES = 42;
export const STREAM_TASK = 50;

/** Kolejność kroków (id). Teksty liczą numery kroków przez `stepNo`. */
export const STEP_ORDER = ['populacja', 'operat', 'braki', 'boty', 'spis', 'proba', 'filtr', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── prawda bez losowania ─────────────────────────────

const roundCount = (x: number): number => Math.floor(x + 0.5 + 1e-9);

/** Liczby dnia wynikające wprost z ustawień (tryb dokładny) — do tekstów stałych (pytanie, zadania, pułapki). */
export interface Truth {
  pop: PerHardware;
  crash: PerHardware;
  old: PerHardware;
  oldCrash: PerHardware;
}

export function truth(oldShare: PerHardware = OLD_SHARE): Truth {
  const pop = HARDWARE_SHARES.map((s) => roundCount(N_POP * s)) as PerHardware;
  const crash = pop.map((p, k) => roundCount(p * CRASH_CHANCE[k])) as PerHardware;
  const oldCrash = crash.map((c, k) => roundCount(c * oldShare[k])) as PerHardware;
  const old = pop.map((p, k) => oldCrash[k] + roundCount((p - crash[k]) * oldShare[k])) as PerHardware;
  return { pop, crash, old, oldCrash };
}

/** Zliczenia z prawdy (te same pola co z danych). */
export function truthCounts(t: Truth = truth(), bots = BOTS): Counts {
  const byHw = [0, 1, 2].map((k) => ({ pop: t.pop[k], crash: t.crash[k], old: t.old[k], oldCrash: t.oldCrash[k] }));
  return countsFrom(byHw, bots);
}

// ───────────────────────────── dane ─────────────────────────────

/** Surowe dane dnia: jedna pozycja = jedna sesja Stacji. */
export interface Day {
  /** Klasa sprzętu: 0 słaby, 1 średni, 2 mocny. */
  hardware: Uint8Array;
  /** 1 = awaria w sesji. */
  crash: Uint8Array;
  /** 1 = stary klient bez telemetrii (sesji nie ma w tabeli). */
  old: Uint8Array;
}

/** Sesje dnia z generatora Stacji + stary klient (tryb dokładny w komórkach sprzęt × awaria). */
export function drawDay(env: Env, oldShare: PerHardware = OLD_SHARE): Day {
  const t = generateSessions({ sessions: N_POP, mode: 'exact', hardwareShares: HARDWARE_SHARES, crashChance: CRASH_CHANCE }, env.rng(STREAM_DAY));
  const cell = new Uint8Array(N_POP);
  for (let i = 0; i < N_POP; i++) cell[i] = t.hardware[i] * 2 + t.crash[i];
  const rates = [oldShare[0], oldShare[0], oldShare[1], oldShare[1], oldShare[2], oldShare[2]];
  const old = drawFlags('exact', cell, rates, env.rng(STREAM_OLD));
  return { hardware: t.hardware, crash: t.crash, old };
}

/** Pułapka 2: tyle samo brakujących, ale wybranych zupełnie losowo (prosta próba losowa sesji). */
export function randomOld(day: Day, count: number, rng: Rng): Uint8Array {
  const old = new Uint8Array(day.old.length);
  for (const i of simpleRandomSample(day.old.length, count, rng).indices) old[i] = 1;
  return old;
}

/** Numery sesji, które mają wiersz w tabeli (nowy klient), rosnąco. */
export function realRows(day: Pick<Day, 'old'>): Uint32Array {
  let n = 0;
  for (let i = 0; i < day.old.length; i++) if (!day.old[i]) n++;
  const out = new Uint32Array(n);
  let j = 0;
  for (let i = 0; i < day.old.length; i++) if (!day.old[i]) out[j++] = i;
  return out;
}

/** Zliczenia dnia w klasach sprzętu i całości. */
export interface Counts {
  byHw: Array<{ pop: number; crash: number; old: number; oldCrash: number }>;
  /** Wszystkie sesje Stacji i sesje z awarią. */
  pop: number;
  popCrash: number;
  /** Brakujące w tabeli (stary klient) i awarie wśród nich. */
  old: number;
  oldCrash: number;
  /** Sesje graczy w tabeli i awarie wśród nich. */
  real: number;
  realCrash: number;
  /** Wiersze botów i wszystkie wiersze tabeli. */
  bots: number;
  rows: number;
}

function countsFrom(byHw: Counts['byHw'], bots: number): Counts {
  const s = (f: (x: Counts['byHw'][number]) => number): number => byHw.reduce((a, x) => a + f(x), 0);
  const pop = s((x) => x.pop);
  const popCrash = s((x) => x.crash);
  const old = s((x) => x.old);
  const oldCrash = s((x) => x.oldCrash);
  return { byHw, pop, popCrash, old, oldCrash, real: pop - old, realCrash: popCrash - oldCrash, bots, rows: pop - old + bots };
}

export function dayCounts(day: Day, bots: number, old: ArrayLike<number> = day.old): Counts {
  const byHw = [0, 1, 2].map(() => ({ pop: 0, crash: 0, old: 0, oldCrash: 0 }));
  for (let i = 0; i < day.hardware.length; i++) {
    const h = byHw[day.hardware[i]];
    h.pop++;
    h.crash += day.crash[i];
    h.old += old[i];
    h.oldCrash += old[i] & day.crash[i];
  }
  return countsFrom(byHw, bots);
}

/** Iloraz bez dzielenia przez zero (NaN, gdy mianownik 0). */
export const ratio = (a: number, b: number): number => (b > 0 ? a / b : NaN);

/** Odsetki dnia: w Stacji, wśród brakujących, w tabeli bez botów, w całej tabeli. */
export function rates(c: Counts): { pop: number; missing: number; real: number; table: number } {
  return { pop: ratio(c.popCrash, c.pop), missing: ratio(c.oldCrash, c.old), real: ratio(c.realCrash, c.real), table: ratio(c.realCrash, c.rows) };
}

/** Odsetek zaokrąglony tak, jak na ekranie (w punktach procentowych, PCT_DIGITS miejsc). */
export const shownPts = (x: number): number => Math.round(x * 100 * 10 ** PCT_DIGITS) / 10 ** PCT_DIGITS;

/** Czy wiersz tabeli r ma awarię. */
export function rowCrash(day: Pick<Day, 'crash'>, real: Uint32Array, r: number): number {
  return r < real.length ? day.crash[real[r]] : 0;
}

/** n różnych wierszy z `rows` (prosta próba losowa bez zwracania), rosnąco. */
export function drawSample(rows: number, n: number, rng: Rng): Uint32Array {
  return Uint32Array.from(simpleRandomSample(rows, Math.min(n, rows), rng).indices);
}

/** Liczba awarii wśród wierszy próby. */
export function sampleCrashes(day: Pick<Day, 'crash'>, real: Uint32Array, idx: ArrayLike<number>): number {
  let k = 0;
  for (let j = 0; j < idx.length; j++) k += rowCrash(day, real, idx[j]);
  return k;
}

/** Kolejne niezależne losowania po n wierszy: liczby awarii w każdym. */
export function repeatCrashes(day: Pick<Day, 'crash'>, real: Uint32Array, rows: number, n: number, reps: number, rng: Rng): number[] {
  const out: number[] = [];
  for (let r = 0; r < reps; r++) out.push(sampleCrashes(day, real, drawSample(rows, n, rng.fork())));
  return out;
}

/** Typowy rozrzut odsetka z prostej próby n z N (błąd standardowy z poprawką na skończoną populację). */
export function typicalSpread(p: number, n: number, N: number): number {
  if (!(n > 0) || N <= 1) return 0;
  return Math.sqrt(((p * (1 - p)) / n) * Math.max(0, (N - n) / (N - 1)));
}

// ───────────────────────────── pułapka 3: wejścia do stref ─────────────────────────────

/** Liczba wejść do stref w sesji: równomiernie od 1 do max (sesja z awarią kończy się wcześniej). */
export const ENTRIES_MAX = { ok: 7, crash: 3 };
/** Średnia liczba wejść (bez losowania). */
export const entriesMean = (crash: boolean): number => (1 + (crash ? ENTRIES_MAX.crash : ENTRIES_MAX.ok)) / 2;

export function drawEntries(crash: ArrayLike<number>, rng: Rng): Uint8Array {
  const out = new Uint8Array(crash.length);
  for (let i = 0; i < crash.length; i++) out[i] = rng.int(1, crash[i] ? ENTRIES_MAX.crash : ENTRIES_MAX.ok);
  return out;
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 4: odsetek awarii z raportu sprzed miesiąca (inny operat — porównanie, które kusi). */
export const LAST_MONTH_RATE = 0.15;
/** Zadanie 3: ocena typu — trafiony, gdy najwyżej tyle punktów od wyniku tabeli; bliski — gdy najwyżej tyle. */
export const GUESS_HIT = 0.6;
export const GUESS_NEAR = 1.2;
