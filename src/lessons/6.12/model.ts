/**
 * Lekcja 6.12 — czyste obliczenia: stałe przebiegu, przekonania beta, aktualizacja, szansa przekroczenia
 * progu, przedział wiarygodności, przedział Wilsona. Bez sceny i bez tekstów.
 *
 * Dane kroków są stałe (rachunek do powtórzenia na kartce): 4 awarie w 50 sesjach nowego buildu.
 * Losowe są tylko: powtórzenia „metody” w kroku 6 (ile razy przedział Wilsona obejmuje prawdę)
 * i dane piaskownicy (dane losowane).
 */
import { betaDist, binomialPmf, sampleBinomial } from '../../stats/dist';
import { betaBelief, betaCredibleInterval, betaUpdate, proportionCI } from '../../stats/estimate';
import type { Rng } from '../../stats/rng';

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── dane kroków ─────────────────────────────

/** 50 sesji nowego buildu, 4 awarie. */
export const N = 50;
/** Numery sesji (od 1) zakończonych awarią — kolejność stała. */
export const CRASH_AT: readonly number[] = [7, 19, 33, 41];
export const K = CRASH_AT.length;
/** Odsetek awarii starego buildu (miesiące danych) — zarazem próg w pytaniu kierownika. */
export const OLD = 0.05;
/** Odsetek awarii w danych nowego buildu (8%) — używany w „więcej danych”. */
export const DATA_RATE = K / N;
/** Poziom przedziałów. */
export const LEVEL = 0.95;

/** Przekonanie wstępne beta(a, b): a = wirtualne awarie, a + b = wirtualne sesje. */
export interface Prior {
  a: number;
  b: number;
}

export type PriorId = 'plaskie' | 'slabe' | 'mocne';
export const PRIOR_IDS: readonly PriorId[] = ['plaskie', 'slabe', 'mocne'];
/** Wirtualne sesje słabego i mocnego przekonania (średnia wstępna = OLD). */
export const WEAK_V = 20;
export const STRONG_V = 400;
/** Przekonanie wstępne o średniej `mean` i sile `v` wirtualnych sesji. */
export const priorOf = (mean: number, v: number): Prior => ({ a: roundTo(mean * v, 6), b: roundTo((1 - mean) * v, 6) });
export const PRIORS: Record<PriorId, Prior> = {
  plaskie: { a: 1, b: 1 },
  slabe: priorOf(OLD, WEAK_V),
  mocne: priorOf(OLD, STRONG_V),
};
export const PRIOR_NAME: Record<PriorId, string> = { plaskie: 'płaskie', slabe: 'słabe', mocne: 'mocne' };

/** Krok 2: suwak wirtualnych sesji (skala log). */
export const VIRT_VALUES: readonly number[] = [2, 5, 10, 20, 50, 100, 200, 400, 1000];
/** Krok 5: suwak liczby sesji (skala log; awarie = 8% sesji). */
export const N_VALUES: readonly number[] = [50, 100, 200, 500, 1000, 2000, 5000];
/** Krok 5: liczby sesji przytaczane w tekście. */
export const N_MID = 500;
export const N_HUGE = 5000;
/** Krok 5: próg średniej, który mocne przekonanie przekracza dopiero przy dużej liczbie sesji. */
export const MEAN_GOAL = 0.07;
/** Krok 7 i zadanie 2: odpowiedź „wszystkie trzy ponad 0,9” przy tej liczbie sesji. */
export const N_ANSWER = 300;
export const CHANCE_GOAL = 0.9;

/** Krok 6: ile powtórzeń po 50 sesji (prawdziwy odsetek = DATA_RATE) sprawdza „metodę” Wilsona. */
export const REPS = 40;

/** Oś odsetka awarii na wykresach. */
export const AXIS: [number, number] = [0, 0.3];
/** Liczba punktów krzywej na osi (stała — przejścia bez skoków). */
export const GRID_N = 241;

/** Ziarno domyślne (dobrane skryptem — tests/lessons/6.12.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_12 = 1;

// Strumienie generatora
export const STREAM_REPS = 1;
export const STREAM_SANDBOX = 2;

// ───────────────────────────── rachunki ─────────────────────────────

/** Liczba awarii przy danych „bez losowania”: odsetek × sesje, zaokrąglone do całej awarii. */
export const crashesAt = (n: number, rate: number = DATA_RATE): number => Math.round(rate * n + 1e-9);

/** Przekonanie zaktualizowane po k awariach w n sesjach: a + awarie, b + sesje bez awarii. */
export const posteriorOf = (p: Prior, k: number, n: number): Prior => {
  const u = betaUpdate({ alpha: p.a, beta: p.b }, k, n - k);
  return { a: u.alpha, b: u.beta };
};
export const meanOf = (p: Prior): number => betaBelief(p.a, p.b).mean;

const distCache = new Map<string, ReturnType<typeof betaDist>>();
/** Rozkład beta(a, b) (pamięć podręczna: te same krzywe liczone w wielu klatkach). */
export function distOf(p: Prior): ReturnType<typeof betaDist> {
  const key = `${p.a}|${p.b}`;
  let d = distCache.get(key);
  if (!d) {
    if (distCache.size > 500) distCache.clear();
    distCache.set(key, (d = betaDist(p.a, p.b)));
  }
  return d;
}
/** Szansa, że odsetek > próg: pole pod krzywą na prawo od progu. */
export const chanceAbove = (p: Prior, threshold: number = OLD): number => distOf(p).sf(threshold);
/** Przedział wiarygodności z równymi ogonami. */
export function credible(p: Prior, level: number = LEVEL): [number, number] {
  const ci = betaCredibleInterval({ alpha: p.a, beta: p.b }, level);
  return [ci.lower, ci.upper];
}
/** Przedział Wilsona (lekcja 6.6). */
export function wilson(k: number, n: number, level: number = LEVEL): [number, number] {
  const ci = proportionCI(k, n, level, 'wilson');
  return [ci.lower, ci.upper];
}

/** Wszystko, co pokazuje jeden pas / jeden wykres. */
export interface Summary {
  prior: Prior;
  post: Prior;
  k: number;
  n: number;
  mean: number;
  chance: number;
  ci: [number, number];
}
export function summarize(prior: Prior, k: number, n: number, threshold: number = OLD, level: number = LEVEL): Summary {
  const post = posteriorOf(prior, k, n);
  return { prior, post, k, n, mean: meanOf(post), chance: chanceAbove(post, threshold), ci: credible(post, level) };
}

/** Najmniejsza liczba sesji z siatki (co `step`), przy której szansa > progu ≥ cel (dane: awarie = 8% sesji). */
export function minSessions(prior: Prior, step = 50, max = 5000, goal = CHANCE_GOAL): number {
  for (let n = step; n <= max; n += step) if (chanceAbove(posteriorOf(prior, crashesAt(n), n)) >= goal) return n;
  return NaN;
}

/** Najmniejsza liczba sesji (całkowita), od której średnia mocnego przekonania osiąga `goal` przy 8% w danych. */
export function sessionsToMean(prior: Prior, goal: number = MEAN_GOAL, rate: number = DATA_RATE): number {
  // (a + rate × n) / (a + b + n) ≥ goal  ⇔  n ≥ (goal × (a + b) − a) / (rate − goal)
  return Math.ceil((goal * (prior.a + prior.b) - prior.a) / (rate - goal) - 1e-9);
}

/** Krzywa gęstości beta na siatce osi (GRID_N punktów). */
export function curve(p: Prior): Float64Array {
  const d = distOf(p);
  const out = new Float64Array(GRID_N);
  for (let i = 0; i < GRID_N; i++) {
    const x = AXIS[0] + ((AXIS[1] - AXIS[0]) * i) / (GRID_N - 1);
    const v = d.pdf(x);
    out[i] = Number.isFinite(v) ? v : 1e6;
  }
  return out;
}

// ───────────────────────────── krok 6: powtórzenia metody ─────────────────────────────

/** Liczby awarii w REPS powtórzeniach po N sesji przy prawdziwym odsetku DATA_RATE. */
export function drawReps(rng: Rng, reps: number = REPS, n: number = N, p: number = DATA_RATE): number[] {
  return Array.from({ length: reps }, () => sampleBinomial(rng, n, p));
}
/** Czy przedział Wilsona dla k awarii na n sesji obejmuje prawdę p. */
export const wilsonCovers = (k: number, n: number, p: number = DATA_RATE): boolean => {
  const [lo, hi] = wilson(k, n);
  return lo <= p && p <= hi;
};
/** Pokrycie Wilsona bez losowania: suma szans wyników k, dla których przedział obejmuje prawdę. */
export function wilsonCoverage(n: number = N, p: number = DATA_RATE): number {
  let s = 0;
  for (let k = 0; k <= n; k++) if (wilsonCovers(k, n, p)) s += binomialPmf(k, n, p);
  return s;
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1 (studium): nowy build Tarasu, stary build 4%; słabe i mocne przekonanie. */
export const TASK_STUDY = { k: 6, n: 60, old: 0.04, weak: 25, strong: 500 };
/** Zadanie 2 (manipulacja): suwak liczby sesji przy mocnym przekonaniu. */
export const TASK_MANIP = { min: 50, max: 1000, step: 50 };
/** Zadanie 4: 3 awarie na 100 sesji, przekonanie 100 wirtualnych sesji ze średnią 6%. */
export const TASK_LAST = { k: 3, n: 100, v: 100, mean: 0.06 };
/** Średnia ważona (wirtualne sesje × średnia przed + awarie) / (wirtualne sesje + sesje). */
export const weightedMean = (v: number, mean: number, k: number, n: number): number => (v * mean + k) / (v + n);
