/**
 * 14.7 Analiza kohort — stałe świata i czyste obliczenia (bez tekstów).
 *
 * Świat kroków: 10 kohort po 2 000 graczy (dni startu 1–10), dziś = dzień 10, zwykła krzywa retencji
 * 100, 40, 30, 25, 22, 20, 18, 17% (dzień od startu 0…7). Dwa zaburzenia: kohorta 4 × 0,75 w każdym dniu ≥ 1
 * (kampania) i dzień kalendarza 8 × 0,5 (awaria) — w komórkach z dniem od startu ≥ 1.
 * W krokach aktywni = round(retencja × 2 000) — liczby całkowite, bez losowania.
 * Piaskownica: aktywni losowani dwumianowo w każdej komórce (osobny rng na komórkę, więc „dziś” tylko odsłania komórki).
 */
import type { Env } from '../../engine/types';
import { median } from '../../stats/describe';
import { sampleBinomial } from '../../stats/dist';
import { cohortTable } from '../../stats/shrink';

export const BASE_CURVE: readonly number[] = [1, 0.4, 0.3, 0.25, 0.22, 0.2, 0.18, 0.17];
export const MAX_AGE = BASE_CURVE.length - 1;
export const COHORTS = 10;
export const COHORT_SIZE = 2000;
export const TODAY = 10;
export const WEAK_COHORT = 4;
export const WEAK_FACTOR = 0.75;
export const BAD_DAY = 8;
export const BAD_FACTOR = 0.5;
export const WEEKEND_FACTOR = 1.2;
/** Kampania w pułapce 2: kohorta z dnia 2 trzy razy większa i o połowę słabsza. */
export const CAMPAIGN_COHORT = 2;
export const CAMPAIGN_SIZE_FACTOR = 3;
export const CAMPAIGN_FACTOR = 0.5;
export const STREAM_SANDBOX = 1;
export const DEFAULT_SEED_X = 147;

export const STEP_ORDER = ['tabela', 'trojkat', 'wiersz', 'kolumna', 'kohorta4', 'przekatna', 'wskazniki', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Ustawienia świata kohort. Kohorty mają dni startu 1…cohorts. */
export interface World {
  cohorts: number;
  sizes: readonly number[];
  today: number;
  /** Mnożnik retencji każdej kohorty (indeks = dzień startu − 1), dni od startu ≥ 1. */
  cohortFactor: readonly number[];
  badDay: number;
  badFactor: number;
  weekend: boolean;
}

export function makeWorld(o: Partial<{ cohorts: number; size: number; today: number; weakCohort: number; weakFactor: number; badDay: number; badFactor: number; weekend: boolean }> = {}): World {
  const cohorts = o.cohorts ?? COHORTS, weak = o.weakCohort ?? WEAK_COHORT, wf = o.weakFactor ?? WEAK_FACTOR;
  return {
    cohorts, today: o.today ?? TODAY, badDay: o.badDay ?? BAD_DAY, badFactor: o.badFactor ?? BAD_FACTOR, weekend: o.weekend ?? false,
    sizes: Array.from({ length: cohorts }, () => o.size ?? COHORT_SIZE),
    cohortFactor: Array.from({ length: cohorts }, (_, i) => (i + 1 === weak ? wf : 1)),
  };
}

export const STEP_WORLD: World = makeWorld();

/** Dzień 1 = poniedziałek, więc soboty i niedziele to dni 6, 7, 13, 14, 20. */
export const isWeekend = (day: number): boolean => day % 7 === 6 || day % 7 === 0;
export const calendarDay = (cohort: number, age: number): number => cohort + age;
export const isVisible = (w: World, cohort: number, age: number): boolean => cohort + age <= w.today;

/** Prawdziwa szansa aktywności gracza kohorty (dzień startu) w danym dniu od startu. */
export function cellChance(w: World, cohort: number, age: number): number {
  if (age === 0) return 1;
  let p = BASE_CURVE[age] * w.cohortFactor[cohort - 1];
  if (cohort + age === w.badDay) p *= w.badFactor;
  if (w.weekend && isWeekend(cohort + age)) p *= WEEKEND_FACTOR;
  return Math.min(1, p);
}

/** Tabela kohort: [kohorta − 1][dzień od startu]; NaN = komórka jeszcze niewidoczna. */
export interface Grid {
  world: World;
  active: number[][];
  retention: number[][];
}

function gridFrom(w: World, activeAt: (c: number, d: number) => number): Grid {
  const active: number[][] = [], retention: number[][] = [];
  for (let c = 1; c <= w.cohorts; c++) {
    const a: number[] = [], r: number[] = [];
    for (let d = 0; d <= MAX_AGE; d++) {
      const v = isVisible(w, c, d) ? activeAt(c, d) : NaN;
      a.push(v);
      r.push(v / w.sizes[c - 1]);
    }
    active.push(a);
    retention.push(r);
  }
  return { world: w, active, retention };
}

/** Bez losowania: aktywni = round(szansa × liczba graczy). */
export const truthGrid = (w: World): Grid => gridFrom(w, (c, d) => Math.round(cellChance(w, c, d) * w.sizes[c - 1]));

let stepGridCache: Grid | null = null;
/**
 * Tabela kroków zbudowana z listy graczy (jak w kroku 1): gracz = dzień startu, wiersze aktywności = (gracz, dzień kalendarza).
 * W każdej komórce aktywni są pierwsi gracze kohorty, ilu wynika z retencji. Wynik liczy cohortTable.
 */
export function stepGrid(): Grid {
  if (stepGridCache) return stepGridCache;
  const w = STEP_WORLD, truth = truthGrid(w);
  const starts: number[] = [], who: number[] = [], when: number[] = [];
  for (let c = 1; c <= w.cohorts; c++) {
    const first = starts.length;
    for (let i = 0; i < w.sizes[c - 1]; i++) starts.push(c);
    for (let d = 0; d <= MAX_AGE; d++) {
      const k = truth.active[c - 1][d];
      for (let i = 0; i < (Number.isNaN(k) ? 0 : k); i++) { who.push(first + i); when.push(c + d); }
    }
  }
  const t = cohortTable(starts, who, when, { lastDay: w.today, maxAge: MAX_AGE });
  stepGridCache = { world: w, active: t.active, retention: t.retention };
  return stepGridCache;
}

/** Przykładowy gracz z listy kroków (losowany z ziarna): numer, dzień startu i dni kalendarza, w których grał. */
export interface ExamplePlayer { id: number; cohort: number; days: number[] }
export const STREAM_PLAYER = 2;
export function pickPlayer(env: Env): ExamplePlayer {
  const g = stepGrid(), r = env.rng(STREAM_PLAYER);
  const cohort = r.int(1, g.world.today - 1), i = r.int(0, g.world.sizes[cohort - 1] - 1);
  const days: number[] = [];
  for (let d = 0; d <= MAX_AGE; d++) if (i < g.active[cohort - 1][d]) days.push(cohort + d); // NaN → false
  let id = i + 1;
  for (let c = 1; c < cohort; c++) id += g.world.sizes[c - 1];
  return { id, cohort, days };
}

/** Piaskownica: aktywni dwumianowo; każda komórka ma własny rng (kolejność stała), losujemy też komórki niewidoczne. */
export function drawGrid(w: World, env: Env): Grid {
  const r = env.rng(STREAM_SANDBOX);
  const draws: number[][] = [];
  for (let c = 1; c <= w.cohorts; c++) {
    const row: number[] = [];
    for (let d = 0; d <= MAX_AGE; d++) {
      const cell = r.fork();
      row.push(d === 0 ? w.sizes[c - 1] : sampleBinomial(cell, w.sizes[c - 1], cellChance(w, c, d)));
    }
    draws.push(row);
  }
  return gridFrom(w, (c, d) => draws[c - 1][d]);
}

/** Wskaźnik komórki = retencja / zwykła retencja w tym dniu od startu (dni ≥ 1). */
export const cellIndex = (g: Grid, cohort: number, age: number): number => (age === 0 ? NaN : g.retention[cohort - 1][age] / BASE_CURVE[age]);

const medianOrNaN = (xs: number[]): number => (xs.length === 0 ? NaN : median(xs));

/** Komórki wiersza (dni ≥ 1, widoczne). */
export function rowIndices(g: Grid, cohort: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= MAX_AGE; d++) { const v = cellIndex(g, cohort, d); if (Number.isFinite(v)) out.push(v); }
  return out;
}

/** Komórki przekątnej danego dnia kalendarza (dni od startu ≥ 1, widoczne), od najstarszej kohorty. */
export function diagonalCells(g: Grid, day: number): Array<{ cohort: number; age: number }> {
  const out: Array<{ cohort: number; age: number }> = [];
  for (let c = 1; c <= g.world.cohorts; c++) {
    const d = day - c;
    if (d >= 1 && d <= MAX_AGE && isVisible(g.world, c, d)) out.push({ cohort: c, age: d });
  }
  return out;
}

export const diagonalIndices = (g: Grid, day: number): number[] => diagonalCells(g, day).map((x) => cellIndex(g, x.cohort, x.age));

/** Efekt kohorty = typowy (środkowy) wskaźnik wiersza. NaN, gdy wiersz nie ma jeszcze komórek d1+. */
export const rowEffect = (g: Grid, cohort: number): number => medianOrNaN(rowIndices(g, cohort));
/** Efekt kalendarza = typowy (środkowy) wskaźnik przekątnej. */
export const dayEffect = (g: Grid, day: number): number => medianOrNaN(diagonalIndices(g, day));

/** Dni kalendarza, które mają komórki d1+ (rosnąco). */
export function calendarDays(g: Grid): number[] {
  const out: number[] = [];
  for (let day = 2; day <= g.world.cohorts + MAX_AGE; day++) if (diagonalCells(g, day).length > 0) out.push(day);
  return out;
}

/** Średnia ważona kolumny: suma aktywnych / suma graczy widocznych kohort. */
export function columnWeightedMean(g: Grid, age: number): { active: number; players: number; value: number } {
  let active = 0, players = 0;
  for (let c = 1; c <= g.world.cohorts; c++) {
    const a = g.active[c - 1][age];
    if (Number.isNaN(a)) continue;
    active += a;
    players += g.world.sizes[c - 1];
  }
  return { active, players, value: players === 0 ? NaN : active / players };
}

/** Świat pułapki 2: bez zaburzeń; z kampanią kohorta 2 jest trzy razy większa i o połowę słabsza. */
export function campaignWorld(campaign: boolean): World {
  const w = makeWorld({ weakFactor: 1, badFactor: 1 });
  if (!campaign) return w;
  return {
    ...w,
    sizes: w.sizes.map((s, i) => (i + 1 === CAMPAIGN_COHORT ? s * CAMPAIGN_SIZE_FACTOR : s)),
    cohortFactor: w.cohortFactor.map((f, i) => (i + 1 === CAMPAIGN_COHORT ? CAMPAIGN_FACTOR : f)),
  };
}

/** Świat zadania 1 (dziś = dzień 8, 7 kohort): kohorta 3 × 0,7, dzień kalendarza 7 × 0,5. */
export const TASK_WORLD: World = makeWorld({ cohorts: 7, today: 8, weakCohort: 3, weakFactor: 0.7, badDay: 7, badFactor: 0.5 });

/** Predykcja kroku 4: które odpowiedzi. */
export type ColumnGuess = 'k4' | 'k7' | 'obie' | 'nie';
export function columnVerdict(g: ColumnGuess): 'trafione' | 'blisko' | 'daleko' {
  if (g === 'nie') return 'trafione';
  if (g === 'obie') return 'daleko'; // nazwana pomyłka — zawsze „daleko”
  return g === 'k4' ? 'blisko' : 'daleko';
}
