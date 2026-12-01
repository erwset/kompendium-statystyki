/**
 * Lekcja 2.7 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Prawda o detektorze (2000 sesji, 1% z problemem, czułość 95%, 5% fałszywych alarmów) pochodzi ze
 * src/world (DEFAULT_DETECTOR). Generator działa w trybie „dokładnych udziałów": liczby klocków
 * zgadzają się z rachunkiem na papierze (20, 19, 99), a losowe jest tylko to, KTÓRE sesje je dostały.
 * Tutaj leżą stałe przebiegu lekcji i funkcje liczące tabelę 2×2 z surowych tablic tak/nie.
 */
import type { Env } from '../../engine/types';
import { bayes, naturalFrequencies, type BayesResult, type NaturalFrequencies } from '../../stats/prob';
import { DEFAULT_DETECTOR, generateDetector } from '../../world';

// ───────────────────────────── prawda o świecie (z src/world) ─────────────────────────────

/** Liczba sesji (klocków) w scenie. */
export const SESSIONS = DEFAULT_DETECTOR.sessions;
/** Częstość problemu: jaka część sesji ma prawdziwy problem. */
export const RATE = DEFAULT_DETECTOR.problemRate;
/** Czułość: szansa alarmu, gdy problem jest. */
export const SENS = DEFAULT_DETECTOR.sensitivity;
/** Odsetek fałszywych alarmów: szansa alarmu, gdy problemu nie ma. */
export const FPR = DEFAULT_DETECTOR.falseAlarmRate;

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Ile razy detektor sprawdza każdą sesję (krok 8 potrzebuje drugiego sprawdzenia). */
export const SCANS = 2;
/** Krok 7: częstości problemu, przy których tekst podaje wynik (1% → 16%, 10% → 68%, 50% → 95%). */
export const REF_RATES: readonly number[] = [RATE, 0.1, 0.5];
/** Krok 7: suwak częstości problemu. */
export const RATE_SLIDER = { min: 0.01, max: 0.5, step: 0.01 };
/** Krok 1: typ uznajemy za trafiony, gdy leży najwyżej tyle punktów procentowych od wyniku… */
export const GUESS_HIT = 5;
/** …a za bliski — gdy najwyżej tyle. */
export const GUESS_NEAR = 15;
/**
 * Strumień generatora dla świata kroków (i dla suwaka w kroku 7 — ta sama kolejka sesji).
 * Piaskownica i pułapka „odwrócenie warunku" celowo biorą ten sam strumień: przy ustawieniach
 * domyślnych pokazują te same klocki co kroki.
 */
export const STREAM_MAIN = 0;
/** Strumienie scen pomocniczych. */
export const STREAM_TRAP_BASE = 200;
export const STREAM_TRAP_P = 400;
export const STREAM_TASK = 500;

/** Kolejność kroków (id). Teksty odwołują się do numerów kroków przez `stepNo`, nie wpisują ich ręcznie. */
export const STEP_ORDER = ['typ', 'problemy', 'skan-chore', 'skan-zdrowe', 'zawezenie', 'dlaczego', 'suwak', 'drugi', 'wzor'] as const;
export type StepId = (typeof STEP_ORDER)[number];
/** Numer kroku (od 1) o podanym id. */
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Piaskownica: ustawienia, które wstęp każe porównać przy częstości problemu RATE. */
export const SANDBOX_TRY = { sens: 1, fpr: 0.01 };

/** Zadanie 5 i ściąga: strefy sprawdzane co godzinę przez dobę. */
export const Z5 = { zones: 50, hours: 24 };

// ───────────────────────────── dane ─────────────────────────────

export interface WorldConfig {
  n: number;
  rate: number;
  sens: number;
  fpr: number;
  scans?: number;
}

/** Surowe wyniki: czy sesja ma problem i czy kolejne sprawdzenia dały alarm (1/0). */
export interface WorldData {
  problem: Uint8Array;
  /** alarms[k][i] — czy sprawdzenie numer k dało alarm przy sesji i. */
  alarms: Uint8Array[];
}

/**
 * Sesje i alarmy z generatora Stacji (tryb dokładnych udziałów). Ten sam strumień przy innej częstości
 * problemu daje tę samą kolejkę sesji: chore sesje przy 10% to chore przy 1% plus nowe.
 */
export function drawWorld(env: Env, cfg: WorldConfig, stream: number = STREAM_MAIN): WorldData {
  const data = generateDetector(
    { sessions: cfg.n, mode: 'exact', problemRate: cfg.rate, sensitivity: cfg.sens, falseAlarmRate: cfg.fpr, scans: cfg.scans ?? 1 },
    env.rng(stream),
  );
  return { problem: data.problem, alarms: data.alarms };
}

/** Cztery pola tabeli 2×2 i ich sumy. */
export interface Counts {
  /** Liczba sesji branych pod uwagę. */
  all: number;
  /** Sesje z problemem. */
  sick: number;
  /** Sesje bez problemu. */
  healthy: number;
  /** Prawdziwe alarmy: problem jest i alarm zadzwonił. */
  tp: number;
  /** Przeoczenia: problem jest, alarmu nie było. */
  fn: number;
  /** Fałszywe alarmy: problemu nie ma, a alarm zadzwonił. */
  fp: number;
  /** Cisza przy zdrowej sesji. */
  tn: number;
  /** Wszystkie alarmy = prawdziwe + fałszywe. */
  alarms: number;
  /** Sesje bez alarmu. */
  quiet: number;
}

/**
 * Zlicza tabelę 2×2 dla jednego sprawdzenia. `among` zawęża świat: liczone są tylko sesje z 1 w tej tablicy
 * (np. pierwszy alarm — wtedy liczymy drugie sprawdzenie tylko wśród sesji z pierwszym alarmem).
 */
export function tally(problem: ArrayLike<number>, alarm: ArrayLike<number>, among?: ArrayLike<number>): Counts {
  let all = 0;
  let sick = 0;
  let tp = 0;
  let fp = 0;
  for (let i = 0; i < problem.length; i++) {
    if (among && !among[i]) continue;
    all += 1;
    if (problem[i]) {
      sick += 1;
      tp += alarm[i];
    } else fp += alarm[i];
  }
  const healthy = all - sick;
  return { all, sick, healthy, tp, fn: sick - tp, fp, tn: healthy - fp, alarms: tp + fp, quiet: all - tp - fp };
}

/** Szansa problemu pod warunkiem alarmu policzona na klockach: prawdziwe alarmy / wszystkie alarmy. */
export function posterior(c: Pick<Counts, 'tp' | 'alarms'>): number {
  return c.alarms > 0 ? c.tp / c.alarms : NaN;
}

/** Szansa alarmu pod warunkiem problemu (czułość zmierzona na klockach): prawdziwe alarmy / sesje z problemem. */
export function hitShare(c: Pick<Counts, 'tp' | 'sick'>): number {
  return c.sick > 0 ? c.tp / c.sick : NaN;
}

/** Rachunek bez losowania na szansach (wzór Bayesa). */
export function theory(rate: number, sens: number = SENS, fpr: number = FPR): BayesResult {
  return bayes({ prior: rate, sensitivity: sens, falseAlarmRate: fpr });
}

/** Rachunek na całych klockach (częstości naturalne) — te same liczby, które daje generator w trybie dokładnym. */
export function blocksTheory(n: number, rate: number, sens: number = SENS, fpr: number = FPR): NaturalFrequencies {
  return naturalFrequencies({ n, prior: rate, sensitivity: sens, falseAlarmRate: fpr });
}

/** Indeksy sesji spełniających warunek, rosnąco. */
export function indicesWhere(n: number, pred: (i: number) => boolean): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (pred(i)) out.push(i);
  return out;
}

// ───────────────────────────── krok 1: ocena typu ─────────────────────────────

/** Ocena typu (w punktach procentowych) względem wyniku (ułamek 0…1), na liczbach całkowitych procentów. */
export function guessVerdict(guessPct: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(Math.round(guessPct) - Math.round(truth * 100));
  return miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
}
