/**
 * Lekcja 5.9 — model: „Dzień Stacji” w tabeli zdarzeń (627 000 zwykłych + 3 000 błędów) i próba z nierównymi szansami.
 * Bez tekstów. Zdarzeń nie generujemy po jednym: liczba wierszy w próbie to losowanie dwumianowe, a średnia czasu
 * klatki w grupie to średnia próby ze standaryzowanej grupy (populacja ma dokładnie 20 ms i 45 ms), z poprawką
 * na skończoną populację — przy szansie 100% średnia z próby jest dokładnie średnią grupy.
 */
import type { Env } from '../../engine/types';
import { sampleBinomial } from '../../stats/dist';
import { mean, sd } from '../../stats/describe';
import type { Rng } from '../../stats/rng';

export const NORMAL_COUNT = 627_000;
export const ERROR_COUNT = 3_000;
export const P_NORMAL = 0.1;
export const P_ERROR = 1;
export const MEAN_NORMAL = 20;
export const SD_NORMAL = 5;
export const MEAN_ERROR = 45;
export const SD_ERROR = 10;
/** Jeden klocek na scenie = 1 000 zdarzeń (Stacja) albo 1 000 wierszy (tabela). */
export const BLOCK = 1_000;
export const STREAM_DAY = 1;
export const STREAM_TRAP_DAYS = 2;
export const STREAM_TRAP_HEAVY = 3;
export const STREAM_SIM = 4;
export const DEFAULT_SEED_59 = 1;
/** Liczba miejsc: średnia czasu klatki w ms (grupy i wyniki). */
export const MS_DIGITS = 2;
/** Odsetek błędów w krokach: dwa miejsca w procentach. */
export const PCT_DIGITS = 2;
/** Szanse dla zwykłych w kroku 7 i w zadaniu 3 — wagi całkowite (100 / szansa w procentach). */
export const CHANCE_STEPS = [1, 2, 4, 5, 10, 20, 25, 50, 100] as const;

export const STEP_ORDER = ['szanse', 'raport', 'waga', 'suma', 'srednia', 'warstwy', 'kish', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const round2 = (x: number): number => Math.round(x * 100) / 100;

/** Jeden dzień w tabeli: populacja, szanse, wylosowane liczby wierszy i średnie grup w próbie (do setnych ms). */
export interface Day {
  nNormal: number;
  nError: number;
  pN: number;
  pE: number;
  kN: number;
  kE: number;
  meanN: number;
  meanE: number;
}

/** Średnia z k wartości wylosowanych bez zwracania z grupy n wartości o średniej m i odchyleniu s. */
function sampleMean(rng: Rng, k: number, n: number, m: number, s: number): number {
  const z = rng.normal(0, 1);
  if (k <= 0) return m;
  return round2(m + z * s * Math.sqrt((n - k) / Math.max(1, n - 1) / k));
}

export function drawDay(rng: Rng, pN = P_NORMAL, pE = P_ERROR, nError = ERROR_COUNT): Day {
  const kN = sampleBinomial(rng, NORMAL_COUNT, pN);
  const kE = sampleBinomial(rng, nError, pE);
  const meanN = sampleMean(rng, kN, NORMAL_COUNT, MEAN_NORMAL, SD_NORMAL);
  const meanE = sampleMean(rng, kE, nError, MEAN_ERROR, SD_ERROR);
  return { nNormal: NORMAL_COUNT, nError, pN, pE, kN, kE, meanN, meanE };
}

export const dayOf = (env: Env): Day => drawDay(env.rng(STREAM_DAY));

/** Dzień „oczekiwany”: liczby wierszy równe liczbie × szansa, średnie równe średnim grup (kotwica bez losowania). */
export function expectedDay(pN = P_NORMAL, pE = P_ERROR, nError = ERROR_COUNT): Day {
  return { nNormal: NORMAL_COUNT, nError, pN, pE, kN: Math.round(NORMAL_COUNT * pN), kE: Math.round(nError * pE), meanN: MEAN_NORMAL, meanE: MEAN_ERROR };
}

export interface Estimates {
  rows: number;
  wN: number;
  wE: number;
  weightSum: number;
  errorsWeighted: number;
  naiveShare: number;
  weightedShare: number;
  naiveMean: number;
  weightedMean: number;
  sumSquares: number;
  kish: number;
  rowsPerEffective: number;
}

export function estimates(d: Day): Estimates {
  const wN = 1 / d.pN, wE = 1 / d.pE;
  const rows = d.kN + d.kE;
  const weightSum = d.kN * wN + d.kE * wE;
  const errorsWeighted = d.kE * wE;
  const totN = d.kN > 0 ? d.kN * d.meanN : 0, totE = d.kE > 0 ? d.kE * d.meanE : 0;
  const sumSquares = d.kN * wN * wN + d.kE * wE * wE;
  const kish = sumSquares > 0 ? (weightSum * weightSum) / sumSquares : 0;
  return {
    rows, wN, wE, weightSum, errorsWeighted,
    naiveShare: rows > 0 ? d.kE / rows : 0,
    weightedShare: weightSum > 0 ? errorsWeighted / weightSum : 0,
    naiveMean: rows > 0 ? (totN + totE) / rows : 0,
    weightedMean: weightSum > 0 ? (totN * wN + totE * wE) / weightSum : 0,
    sumSquares, kish,
    rowsPerEffective: kish > 0 ? rows / kish : 0,
  };
}

export function truthOf(nError = ERROR_COUNT): { total: number; share: number; mean: number } {
  const total = NORMAL_COUNT + nError;
  return { total, share: nError / total, mean: (NORMAL_COUNT * MEAN_NORMAL + nError * MEAN_ERROR) / total };
}

/** Efektywna liczebność Kisha na liczbach oczekiwanych przy szansie zwykłych pN (błędy zawsze). */
export const kishExpected = (pN: number): number => estimates(expectedDay(pN)).kish;

// ─────────────── krok 6: warstwy z 5.7 ───────────────

export const STRATA = [
  { id: 'slaby', name: 'słaby', size: 2_500, n: 105, meanMs: 25 },
  { id: 'sredni', name: 'średni', size: 4_500, n: 71, meanMs: 20 },
  { id: 'mocny', name: 'mocny', size: 3_000, n: 24, meanMs: 16 },
] as const;
export const STRATA_TOTAL = STRATA.reduce((a, s) => a + s.size, 0);
export const STRATA_SAMPLE = STRATA.reduce((a, s) => a + s.n, 0);
export const strataWeightedMean = (): number => STRATA.reduce((a, s) => a + s.size * s.meanMs, 0) / STRATA_TOTAL;
/** Zwykła średnia próby bez wag (każda sesja próby liczy się raz). */
export const strataNaiveMean = (): number => STRATA.reduce((a, s) => a + s.n * s.meanMs, 0) / STRATA_SAMPLE;

// ─────────────── pułapka 1: strefy ───────────────

export const ZONE_EVENTS = [
  { zone: 'hol', normal: 160_000, errors: 200 },
  { zone: 'galeria', normal: 110_000, errors: 150 },
  { zone: 'warsztat', normal: 90_000, errors: 350 },
  { zone: 'taras', normal: 80_000, errors: 100 },
  { zone: 'tunel', normal: 17_000, errors: 1_700 },
  { zone: 'arena', normal: 170_000, errors: 500 },
] as const;
export const zoneRows = (z: { normal: number; errors: number }): number => z.normal * P_NORMAL + z.errors;
export const zoneTotal = (z: { normal: number; errors: number }): number => z.normal + z.errors;

// ─────────────── pułapka 2: zmiana szansy w połowie okresu ───────────────

export const TRAP_DAYS = 14;
export const CHANGE_DAY = 8;
export const P_AFTER = 0.05;
export const chanceOnDay = (day: number): number => (day >= CHANGE_DAY ? P_AFTER : P_NORMAL);

export interface PeriodDay { day: number; p: number; kN: number; fixed: number; stored: number }
export function drawPeriod(rng: Rng): PeriodDay[] {
  const out: PeriodDay[] = [];
  for (let day = 1; day <= TRAP_DAYS; day++) {
    const p = chanceOnDay(day);
    const kN = sampleBinomial(rng, NORMAL_COUNT, p);
    out.push({ day, p, kN, fixed: kN * (1 / P_NORMAL) + ERROR_COUNT, stored: kN / p + ERROR_COUNT });
  }
  return out;
}

// ─────────────── pułapka 3: jedna wielka waga ───────────────

export const HEAVY_REGULAR = 200;
export const HEAVY_P_REGULAR = 0.1;
export const HEAVY_P_RARE = 0.001;
export const HEAVY_WORLDS = 20;

export interface HeavyWorld { without: number; withHeavy: number; heavyValue: number }
/** Światy: 200 sesji z wagą 10 (czas klatki 20 ± 5 ms) i jedna sesja z wagą 1 000 z tej samej populacji. */
export function drawHeavyWorlds(rng: Rng): HeavyWorld[] {
  const wR = 1 / HEAVY_P_REGULAR, wH = 1 / HEAVY_P_RARE;
  return Array.from({ length: HEAVY_WORLDS }, () => {
    const r = rng.fork();
    let s = 0;
    for (let i = 0; i < HEAVY_REGULAR; i++) s += r.normal(MEAN_NORMAL, SD_NORMAL);
    const heavyValue = r.normal(MEAN_NORMAL, SD_NORMAL);
    return { without: s / HEAVY_REGULAR, withHeavy: (s * wR + heavyValue * wH) / (HEAVY_REGULAR * wR + wH), heavyValue };
  });
}
export function heavyKish(withHeavy: boolean): number {
  const wR = 1 / HEAVY_P_REGULAR, wH = 1 / HEAVY_P_RARE;
  const sum = HEAVY_REGULAR * wR + (withHeavy ? wH : 0), sq = HEAVY_REGULAR * wR * wR + (withHeavy ? wH * wH : 0);
  return (sum * sum) / sq;
}
export const spreadOf = (xs: readonly number[]): number => sd(xs, 1);
export const meanOf = (xs: readonly number[]): number => mean(xs);

// ─────────────── piaskownica: 200 dni ───────────────

export const SIM_DAYS = 200;
export function simulateTotals(rng: Rng, pN: number, pE: number, nError: number, days = SIM_DAYS): number[] {
  const out: number[] = [];
  for (let i = 0; i < days; i++) {
    const kN = sampleBinomial(rng, NORMAL_COUNT, pN), kE = sampleBinomial(rng, nError, pE);
    out.push(kN / pN + kE / pE);
  }
  return out;
}

// ─────────────── predykcje ───────────────

/** Średnia z wagami: trafione ±0,2 ms; średnia bez wag (nazwana pomyłka) i strona za nią — zawsze „daleko”. */
export function meanVerdict(g: number, truth: number, naive: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (Math.abs(g - naive) <= d) return 'daleko';
  if (d <= 0.2) return 'trafione';
  return d <= 0.5 ? 'blisko' : 'daleko';
}

/** Kish przy 1%: trafione 5 800–6 900; liczba wierszy (nazwana pomyłka) — zawsze „daleko”. */
export function kishVerdict(g: number, truth: number, rows: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - rows) <= Math.abs(g - truth)) return 'daleko';
  if (g >= 5_800 && g <= 6_900) return 'trafione';
  return g >= 4_500 && g <= 7_800 ? 'blisko' : 'daleko';
}
