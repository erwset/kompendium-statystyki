/**
 * Lekcja 3.1 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna rozkładu zero-jedynkowego: liczba z generatora (0…1) porównana z szansą awarii.
 * Wynik 1, gdy liczba < szansa — dokładnie to robi `bernoulliDist(p).sample(rng)` ze src/stats/dist.ts,
 * tylko tu zapamiętujemy same liczby z generatora, żeby scena mogła pokazać, gdzie spadł wskaźnik,
 * a suwak p mógł „przeciąć” te same liczby w innym miejscu.
 * Prawda o świecie (szansa awarii sprzętu średniego, udziały sprzętu) pochodzi ze src/world.
 */
import type { Env } from '../../engine/types';
import { bernoulliDist } from '../../stats/dist';
import { CRASH_CHANCE, HARDWARE_SHARES, HW_MID, sessionsTruth } from '../../world';

// ───────────────────────────── prawda o świecie ─────────────────────────────

/** Szansa awarii w sesji na sprzęcie średnim (14%). */
export const P0 = CRASH_CHANCE[HW_MID];
/** Odsetek awarii w całym świecie trzech klas sprzętu: 0,25 × 0,27 + 0,45 × 0,14 + 0,30 × 0,07. */
export const CRASH_ALL = sessionsTruth({ hardwareShares: HARDWARE_SHARES, crashChance: CRASH_CHANCE }).crashOverall;

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Liczba sesji w kolumnie danych (siatka 5 × 10). */
export const N0 = 50;
export const GRID_COLS = 10;
/** Suwak p w krokach i zadaniach. */
export const P_SLIDER = { min: 0, max: 1, step: 0.01 };
/** Piaskownica: liczby sesji na suwaku (skala logarytmiczna) i liczba powtórzeń akcji. */
export const SB_N_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000];
export const SB_REPEATS = 100;
/** Krok 8: próg czasu klatki, który robi z liczby kolumnę tak/nie. */
export const FRAME_LIMIT_MS = 33;
/** Krok 3: typ średniej trafiony, gdy leży najwyżej tyle od wyniku; bliski — najwyżej tyle. */
export const GUESS_HIT = 0.02;
export const GUESS_NEAR = 0.08;

/**
 * Ziarno domyślne, dobrane skryptem: w kolumnie wychodzi dokładnie N0 × P0 = 7 awarii (jak w pytaniu ze
 * specyfikacji), a pierwsza sesja ma awarię, więc krok 1 pokazuje trafienie w pomarańczowe
 * (tests/lessons/3.1.test.ts: „przebieg domyślny”).
 */
export const DEFAULT_SEED = 65;

/** Strumienie generatora. */
export const STREAM_MAIN = 0;
export const STREAM_SB_REPEAT = 100;
/** Pułapka 1: strumień dobrany skryptem — przy ziarnie domyślnym oba światy dają ok. 15%, a klasy sprzętu leżą blisko prawdy. */
export const STREAM_TRAP_MIX = 219;
export const STREAM_TASK_RETURN = 300;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'piecdziesiat', 'srednia', 'teoria', 'rozrzut', 'najwiekszy', 'odpowiedz', 'gdzie', 'pokrewne'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── maszyna ─────────────────────────────

/** n liczb z generatora (0…1) — po jednej na sesję. Te same liczby przy każdym p. */
export function drawMachine(env: Env, n: number, stream: number = STREAM_MAIN): Float64Array {
  const rng = env.rng(stream);
  const u = new Float64Array(n);
  for (let i = 0; i < n; i++) u[i] = rng.float();
  return u;
}

/** Wynik sesji: 1, gdy liczba z generatora < szansa awarii. */
export const outcome = (u: number, p: number): 0 | 1 => (u < p ? 1 : 0);

/** Liczba jedynek wśród pierwszych `upto` sesji. */
export function countOnes(u: ArrayLike<number>, p: number, upto: number = u.length): number {
  let k = 0;
  for (let i = 0; i < upto; i++) k += outcome(u[i], p);
  return k;
}

/** Wariancja i odchylenie ze wzoru dla parametru p (src/stats: rozkład zero-jedynkowy). */
export const theoryVar = (p: number): number => bernoulliDist(Math.min(1, Math.max(0, p))).variance;
export const theorySd = (p: number): number => Math.sqrt(theoryVar(p));

/** Wszystko, co lekcja pokazuje o kolumnie 0/1 z k jedynkami na n wierszy (dzielenie przez n). */
export interface ColumnStats {
  n: number;
  ones: number;
  zeros: number;
  mean: number;
  /** Odległość jedynki od średniej (1 − średnia) i zera od średniej (średnia). */
  d1: number;
  d0: number;
  variance: number;
  sd: number;
}

export function columnStats(n: number, ones: number): ColumnStats {
  const mean = n > 0 ? ones / n : 0;
  const d1 = 1 - mean;
  const d0 = mean;
  const variance = n > 0 ? (ones * d1 * d1 + (n - ones) * d0 * d0) / n : 0;
  return { n, ones, zeros: n - ones, mean, d1, d0, variance, sd: Math.sqrt(variance) };
}

/** Najmniej miejsc po przecinku (do `max`), przy których zapis jest dokładny. */
export function exactDigits(x: number, max: number): number {
  for (let d = 0; d < max; d++) if (Math.abs(Math.round(x * 10 ** d) - x * 10 ** d) < 1e-7) return d;
  return max;
}

/**
 * Liczba z generatora zapisana tak, żeby porównanie z p było widać z cyfr: najmniej 3 miejsca,
 * więcej, gdy po zaokrągleniu wyszłoby „równo p” albo po złej stronie.
 */
export function machineDigits(u: number, p: number): number {
  for (let d = 3; d < 8; d++) {
    const shown = Math.round(u * 10 ** d) / 10 ** d;
    if (shown !== p && shown < p === u < p) return d;
  }
  return 8;
}

/** Ocena typu średniej. */
export function guessVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(Math.round(guess * 100) - Math.round(truth * 100)) / 100;
  return miss <= GUESS_HIT + 1e-9 ? 'trafione' : miss <= GUESS_NEAR + 1e-9 ? 'blisko' : 'daleko';
}

// ───────────────────────────── pułapka 2: wiersz = próbka ─────────────────────────────

/**
 * Świat nie ma generatora długości sesji z „awaria kończy sesję”, więc pułapka liczy na stałych
 * ze specyfikacji: sesja bez awarii trwa średnio 18 min, z awarią 6 min, próbka pozycji co 10 s.
 */
export const T2 = { sessions: 1000, minutesOk: 18, minutesCrash: 6, sampleEverySec: 10 };
/** Odsetek awarii w pokazie: pełny świat w zaokrągleniu do całego procentu (15%). */
export const T2_RATE = Math.round(CRASH_ALL * 100) / 100;

export interface RowsView {
  crashSessions: number;
  okSessions: number;
  rowsPerCrash: number;
  rowsPerOk: number;
  crashRows: number;
  okRows: number;
  /** AVG(awaria) po wierszach sesji i po wierszach próbek. */
  bySession: number;
  bySample: number;
}

export function rowsView(): RowsView {
  const crashSessions = Math.round(T2.sessions * T2_RATE);
  const okSessions = T2.sessions - crashSessions;
  const perMin = 60 / T2.sampleEverySec;
  const rowsPerCrash = T2.minutesCrash * perMin;
  const rowsPerOk = T2.minutesOk * perMin;
  const crashRows = crashSessions * rowsPerCrash;
  const okRows = okSessions * rowsPerOk;
  return { crashSessions, okSessions, rowsPerCrash, rowsPerOk, crashRows, okRows, bySession: crashSessions / T2.sessions, bySample: crashRows / (crashRows + okRows) };
}
