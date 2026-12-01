/**
 * Lekcja 8.A8 „Test chi-kwadrat dla wariancji” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane karty są stałe (dziesięć sesji Holu, średni sprzęt, odchylenie z próby dokładnie 2,2 ms); losowe są tylko światy
 * bez efektu: histogram w odpowiedniku symulacyjnym, przełącznik z przycięciami w kroku „Założenia”, pokazy i piaskownica.
 */
import { chi2Quantile, chi2Sf } from '../../stats/dist';
import { varianceChiSquareTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS } from '../../world';

/** Dziesięć sesji Holu po zmianie poziomów szczegółowości (ms), średni sprzęt; średnia 12,5, suma kwadratów odchyleń 43,56. */
export const SESSIONS: readonly number[] = [8.7, 10.3, 11.1, 11.4, 12.3, 12.9, 13.4, 14.1, 14.8, 16.0];
export const N = SESSIONS.length;
/** Średnia Holu (ms) i norma odchylenia z karty stabilności. */
export const MEAN_MS = BASE_FRAME_MS;
export const SD_NORM = 1.5;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
/** Osie: czas klatki sesji i miara testu (długi prawy ogon rozkładu chi-kwadrat). */
export const AXIS_MS: [number, number] = [8, 17];
export const MEASURE_DOMAIN: [number, number] = [0, 35];

/** Sesje z przycięciami: rozrzut jest tyle razy większy; całkowite odchylenie zostaje równe zadanemu. */
export const STUTTER_RATIO = 3;
/** Krok „Założenia”: przełącznik. */
export const TOGGLE_N = 30;
export const TOGGLE_SHARE = 0.02;
export const TOGGLE_WORLDS = 1000;
/** Zadanie stałe 3: ustawienia suwaka (w procentach), liczebność, próg, liczba światów, odpowiedź. */
export const TASK_SHARES = [0, 1, 2, 3, 5, 10];
export const TASK_N = 30;
export const TASK_THRESHOLD = 0.1;
export const TASK_WORLDS = 6000;
export const TASK_ANSWER = 2;
/** Pułapka 1. */
export const TRAP_N_VALUES = [10, 30, 100];
export const TRAP_WORLDS = 1000;
export const SANDBOX_WORLDS = 1000;
export const BOOT_RESAMPLES = 1000;
/** Ogon „jak t o 5 stopniach swobody” (pułapka 1). */
export const T_DF = 5;

export const STREAM_TOGGLE = 3;
export const STREAM_TASK = 4;
export const STREAM_TRAP = 5;
export const STREAM_SANDBOX = 6;
export const STREAM_WORLDS = 7;
export const STREAM_BOOT = 8;

/**
 * Odsetki fałszywych alarmów policzone offline (Python, 1 000 000 światów na komórkę; dwustronnie, poziom 5%):
 * świat bez zmiany rozrzutu, udział sesji z przycięciami (3 razy większy rozrzut) 0 / 1 / 2 / 3 / 5 / 10%.
 * To „prawda” do porównania z krótkimi symulacjami w lekcji.
 */
export const OFFLINE_SHARES = [0, 0.01, 0.02, 0.03, 0.05, 0.1];
export const OFFLINE_MIX: Record<number, number[]> = {
  10: [0.05, 0.068, 0.085, 0.101, 0.13, 0.179],
  30: [0.05, 0.089, 0.123, 0.153, 0.201, 0.266],
  100: [0.05, 0.114, 0.164, 0.204, 0.258, 0.298],
};
/** Ten sam odsetek, gdy dane mają ogon jak rozkład t o 5 stopniach swobody (bez przycięć). */
export const OFFLINE_T: Record<number, number> = { 10: 0.128, 30: 0.174, 100: 0.213 };

export interface Data {
  sessions: number[];
}

export const cardData = (): Data => ({ sessions: [...SESSIONS] });

/** Test karty: rozrzut kontra norma, dwustronnie (podwojony mniejszy ogon). */
export const cardTest = (d: Data): TestResult => varianceChiSquareTest(d.sessions, SD_NORM, 'two-sided', LEVEL);

export function sumOf(xs: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s;
}
export const meanOf = (xs: ArrayLike<number>): number => sumOf(xs) / xs.length;

/** Suma kwadratów odchyleń od średniej. */
export function sumSquares(xs: ArrayLike<number>): number {
  const m = meanOf(xs);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i] - m) ** 2;
  return s;
}

/** Odchylenie z próby (dzielnik liczba sesji − 1). */
export const sampleSd = (xs: ArrayLike<number>): number => Math.sqrt(sumSquares(xs) / (xs.length - 1));

/** Miara testu: suma kwadratów odchyleń / wariancja normy. */
export const measureOf = (xs: ArrayLike<number>, sigma0: number = SD_NORM): number => sumSquares(xs) / (sigma0 * sigma0);

const LIMITS = new Map<number, [number, number]>();
/** Granice środkowych 95% rozkładu chi-kwadrat o df stopniach (pamięć podręczna). */
export function limitsOf(df: number): [number, number] {
  let l = LIMITS.get(df);
  if (!l) {
    l = [chi2Quantile(ALPHA / 2, df), chi2Quantile(1 - ALPHA / 2, df)];
    LIMITS.set(df, l);
  }
  return l;
}

/** Czy test dwustronny przy poziomie 5% alarmuje dla tej miary (miara poza granicami środkowych 95%). */
export function alarms(measure: number, df: number): boolean {
  const [lo, hi] = limitsOf(df);
  return measure < lo || measure > hi;
}

/** Liczby kroków tak, jak je pokazujemy (z jednego wyniku testu). */
export function numsOf(r: TestResult) {
  const step = (key: string): number => {
    const s = r.steps.find((x) => x.key === key);
    return s && typeof s.value === 'number' ? s.value : NaN;
  };
  const df = r.df ?? NaN;
  const variance = step('variance');
  const [lo, hi] = limitsOf(df);
  const pUpper = chi2Sf(r.statistic, df);
  const ci = r.ci!;
  return {
    n: df + 1,
    df,
    variance,
    sd: Math.sqrt(variance),
    ss: df * variance,
    refVar: step('referenceVariance'),
    stat: r.statistic,
    lo,
    hi,
    pUpper,
    /** Miara, za którą (z lewej strony) leży tyle samo pola co za wynikiem z prawej: lustro dla dwóch ogonów. */
    mirror: chi2Quantile(pUpper, df),
    pTwo: r.pValue,
    sdLo: Math.sqrt(ci.lower),
    sdHi: Math.sqrt(ci.upper),
  };
}
export type Nums = ReturnType<typeof numsOf>;

/** Liczby karty (dane są stałe): do tekstów predykcji i zadań, które nie zależą od ziarna. */
export const NUMS0 = numsOf(cardTest(cardData()));
/** Środek dwóch ogonów równych pól: |x − środek| ≥ |wynik − środek| ⇔ x ≥ wynik lub x ≤ lustro. */
export const TAIL_CENTER = (NUMS0.stat + NUMS0.mirror) / 2;

/** Jedno losowanie świata bez efektu: miara z n sesji z dzwonu o odchyleniu normy. */
export function worldMeasure(n: number, rng: Rng, sigma0: number = SD_NORM): number {
  let s = 0;
  let q = 0;
  for (let i = 0; i < n; i++) {
    const x = rng.normal(MEAN_MS, sigma0);
    s += x;
    q += x * x;
  }
  return (q - (s * s) / n) / (sigma0 * sigma0);
}

/** Skala zwykłych sesji, gdy udział `share` sesji ma rozrzut STUTTER_RATIO razy większy, a całość odchylenie `sd`. */
export const plainScale = (sd: number, share: number): number => sd / Math.sqrt(1 + (STUTTER_RATIO * STUTTER_RATIO - 1) * share);

export type Shape = 'przyciecia' | 'ogon-t';

/** Jedna próba n sesji o całkowitym odchyleniu `sd` (ms): z przycięciami albo z ogonem t. Średnia = MEAN_MS. */
export function drawSample(n: number, sd: number, share: number, shape: Shape, rng: Rng): number[] {
  const out: number[] = [];
  const s = plainScale(sd, share);
  const ts = sd / Math.sqrt(T_DF / (T_DF - 2));
  for (let i = 0; i < n; i++) {
    if (shape === 'ogon-t') {
      let chi = 0;
      for (let k = 0; k < T_DF; k++) chi += rng.normal() ** 2;
      out.push(MEAN_MS + (ts * rng.normal()) / Math.sqrt(chi / T_DF));
    } else {
      const z = rng.normal();
      out.push(MEAN_MS + s * (rng.float() < share ? STUTTER_RATIO : 1) * z);
    }
  }
  return out;
}

/**
 * Odsetki alarmów dla kilku udziałów sesji z przycięciami na WSPÓLNYCH liczbach losowych (te same z i u w każdym świecie).
 * Świat bez zmiany rozrzutu: całkowite odchylenie zawsze równe normie. Zwraca odsetek (0…1) dla każdego udziału.
 */
export function alarmRates(n: number, shares: readonly number[], worlds: number, rng: Rng, sigma0: number = SD_NORM): number[] {
  const scales = shares.map((p) => plainScale(sigma0, p));
  const hits = shares.map(() => 0);
  const sum = shares.map(() => 0);
  const sq = shares.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    sum.fill(0);
    sq.fill(0);
    for (let i = 0; i < n; i++) {
      const z = rng.normal();
      const u = rng.float();
      for (let k = 0; k < shares.length; k++) {
        const x = scales[k] * (u < shares[k] ? STUTTER_RATIO : 1) * z;
        sum[k] += x;
        sq[k] += x * x;
      }
    }
    for (let k = 0; k < shares.length; k++) if (alarms((sq[k] - (sum[k] * sum[k]) / n) / (sigma0 * sigma0), n - 1)) hits[k]++;
  }
  return hits.map((h) => h / worlds);
}

/** Odsetek alarmów w jednym świecie (dla piaskownicy i pokazu): test na świeżej próbie. */
export function alarmOnSample(xs: ArrayLike<number>, sigma0: number): boolean {
  return alarms(measureOf(xs, sigma0), xs.length - 1);
}
