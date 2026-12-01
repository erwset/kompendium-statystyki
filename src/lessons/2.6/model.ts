/**
 * Lekcja 2.6 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dwa przykłady:
 *   - rozgrzewka na Tunelu: szansa przycięcia przy wejściu 0,3 (DEFAULT_TUNNEL z src/world), wejścia niezależne;
 *   - rzadki błąd krytyczny: szansa 0,001 na sesję, 5 000 sesji dziennie.
 * Rachunki („ani razu”, „co najmniej raz”, najmniejsze n dla progu) nie zależą od ziarna. Losowy jest tylko
 * kalendarz: dla każdego dnia osobny generator (`rng.fork()`), w nim sesje z błędem.
 *
 * Losowanie dnia: zamiast 5 000 rzutów „błąd / bez błędu” losujemy odstępy między kolejnymi sesjami z błędem
 * (rozkład geometryczny z src/stats/dist). To ten sam rozkład liczby błędów co 5 000 osobnych losowań, a dzień
 * kosztuje kilka losowań zamiast pięciu tysięcy. Wariant „w paczkach”: sesje idą blokami po k (jedna instancja
 * serwera), blok pada cały z szansą 0,001 — losujemy wtedy odstępy między padniętymi blokami.
 */
import { geometricDist } from '../../stats/dist';
import { binomialBetween, probAtLeastOnce, probNone } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_TUNNEL } from '../../world';

// ───────────────────────────── rzadki błąd ─────────────────────────────

/** „Błąd trafia średnio 1 sesję na 1 000”. */
export const ONE_IN = 1000;
/** Szansa błędu krytycznego w jednej sesji. */
export const P_ERR = 1 / ONE_IN;
/** Sesje jednego dnia. */
export const DAY_SESSIONS = 5000;
/** Dni w roku (kalendarz kroku 7). */
export const YEAR_DAYS = 365;
/** Kalendarz: kolumny-tygodnie i rzędy-dni tygodnia (7 × 53 klocki, ostatni tydzień niepełny). */
export const WEEK = 7;
export const WEEKS = Math.ceil(YEAR_DAYS / WEEK);
/** Krok 8 i pułapka 3: tester przejrzał tyle sesji po poprawce. */
export const TESTER_N = 200;
/** Progi „ile sesji, żeby…”: połowa i 95%. */
export const T_HALF = 0.5;
export const T_HIGH = 0.95;
/** Granica przybliżenia rzadkiego zdarzenia: n × p do ok. 0,1. */
export const APPROX_LIMIT = 0.1;
/** Oś liczby sesji na wykresie kroków: od 0 do tylu sesji. */
export const N_MAX = 10000;
/** Suwak n w kroku 5 (wartości do wyboru) i ustawienie domyślne. */
export const N_STEP_VALUES: readonly number[] = [10, 20, 50, 100, 150, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000];
export const N_STEP_DEFAULT = 100;
/** Rozmiary paczek (pułapka 2, piaskownica) i paczka z zadania 5. */
export const BATCH_SIZES: readonly number[] = [1, 2, 5, 10, 50];
export const BATCH_DEMO = 10;
/** Zadanie 5: kalendarz miesiąca. */
export const MONTH_DAYS = 30;

// ───────────────────────────── Tunel ─────────────────────────────

/** Szansa przycięcia przy jednym wejściu do Tunelu (lekcja 2.1). */
export const P_CLIP = DEFAULT_TUNNEL.stutterChance;
/** Liczby wejść w krokach 2, 3 i 4. */
export const ENTRIES_TWO = 2;
export const ENTRIES_THREE = 3;
export const ENTRIES_TEN = 10;

// ───────────────────────────── kroki i strumienie ─────────────────────────────

export const STEP_ORDER = ['zgadnij', 'dwa', 'trzy', 'regula', 'krzywa', 'odwrocone', 'rok', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Strumienie losowości: rok kroków, piaskownica, pułapka „paczki”, zadanie 5. */
export const STREAM_YEAR = 1;
export const STREAM_SANDBOX = 2;
export const STREAM_TRAP = 3;
export const STREAM_TASK = 4;

/** Krok 1: typ trafiony, gdy najwyżej tyle sesji od wyniku; bliski — najwyżej tyle. */
export const GUESS_HIT = 50;
export const GUESS_NEAR = 150;
/** Zadanie 5: trafione ±4 dni, blisko ±8. */
export const MONTH_HIT = 4;
export const MONTH_NEAR = 8;

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

/** Szansa, że nie wydarzy się ani razu w n niezależnych powtórzeniach. */
export const none = (p: number, n: number): number => probNone(p, n);
/** Szansa, że wydarzy się co najmniej raz w n niezależnych powtórzeniach. */
export const atLeast = (p: number, n: number): number => probAtLeastOnce(p, n);

/** Ułamek zaokrąglony do d miejsc (do składania pokazanych liczb). */
export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Najmniejsza liczba powtórzeń (wielokrotność paczki k), przy której szansa „co najmniej raz” osiąga próg.
 * Przejście po n, bez logarytmów: j paczek po k sesji. Zwraca null, gdy próg nie pada do `limit` sesji.
 */
export function firstReaching(p: number, target: number, k = 1, limit = 1_000_000): number | null {
  if (p <= 0) return null;
  for (let j = 1; j * k <= limit; j++) if (probAtLeastOnce(p, j) >= target) return j * k;
  return null;
}

/** Najmniejsza wartość z listy (rosnącej), przy której szansa „co najmniej raz” osiąga próg; null — żadna. */
export function firstOnGrid(p: number, target: number, grid: readonly number[]): number | null {
  for (const n of grid) if (probAtLeastOnce(p, n) >= target) return n;
  return null;
}

/** Krok 6: odpowiedzi na odwrócone pytanie. */
export const N_HALF = firstReaching(P_ERR, T_HALF)!;
export const N_HIGH = firstReaching(P_ERR, T_HIGH)!;

/** Szansa dnia bez błędu i z błędem (cały dzień = DAY_SESSIONS sesji). */
export const DAY_NONE = none(P_ERR, DAY_SESSIONS);
/** Zwykły zakres liczby dni bez błędu w roku i jaka część lat w nim leży (rozkład dwumianowy). */
export const YEAR_TYPICAL: readonly [number, number] = [0, 5];
export const YEAR_TYPICAL_SHARE = binomialBetween(YEAR_TYPICAL[0], YEAR_TYPICAL[1], YEAR_DAYS, DAY_NONE);

/** Szansa dnia bez błędu, gdy błędy psują naraz paczki po k sesji: 0,999 do potęgi (5 000 / k). */
export const dayNoneBatched = (k: number, p: number = P_ERR, sessions: number = DAY_SESSIONS): number => none(p, sessions / k);

// ───────────────────────────── losowanie ─────────────────────────────

/**
 * Liczba sesji z błędem w jednym dniu: `blocks` niezależnych paczek po `k` sesji, każda pada z szansą p.
 * Odstępy między padniętymi paczkami z rozkładu geometrycznego (numer paczki z pierwszym błędem).
 */
export function drawDayErrors(rng: Rng, p: number, blocks: number, k = 1, total = blocks * k): number {
  if (p <= 0 || blocks <= 0) return 0;
  if (p >= 1) return total;
  const gap = geometricDist(p);
  let at = 0;
  let errors = 0;
  for (;;) {
    at += gap.sample(rng);
    if (at > blocks) return errors;
    // ostatnia paczka bywa niepełna (piaskownica: liczba sesji niepodzielna przez k)
    errors += Math.min(k, total - (at - 1) * k);
  }
}

/** Liczba niezależnych paczek dnia: n sesji w paczkach po k (ostatnia może być niepełna). */
export const blocksOf = (n: number, k: number): number => Math.ceil(n / k);

/**
 * Kalendarz: liczba sesji z błędem w każdym dniu. Dzień d ma własny generator — kolejny potomek `parent`
 * (`parent.fork()`), więc dni są od siebie niezależne. Akcja piaskownicy woła ją porcjami na tym samym `parent`.
 * `sessions` — sesje dnia; paczek jest `blocksOf(sessions, k)`.
 */
export function drawDays(parent: Rng, days: number, p: number, sessions: number, k = 1): number[] {
  const out: number[] = [];
  const blocks = blocksOf(sessions, k);
  for (let d = 0; d < days; d++) out.push(drawDayErrors(parent.fork(), p, blocks, k, sessions));
  return out;
}

/** Liczba dni bez żadnego błędu. */
export const zeroDays = (errors: readonly number[]): number => errors.filter((e) => e === 0).length;
