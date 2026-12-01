/**
 * Lekcja 8.A2 „Test t dla jednej próby” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: te same 9 sesji Holu po poprawce oświetlenia co w 8.A1 (zbiór stały, nie zależy od ziarna).
 * Losowe są tylko: światy bez efektu (odpowiednik symulacyjny szablonu), bootstrap, pokazy pułapek i piaskownica.
 */
import { tCritical } from '../../engine/testCard';
import { mean, sd } from '../../stats/describe';
import { chi2Cdf, normalQuantile, normalSf } from '../../stats/dist';
import { oneSampleTTest, pValueT, zTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS, DEFAULT_BEFORE_AFTER } from '../../world';

/** Czasy klatki 9 sesji Holu (ms) — zbiór z 8.A1. */
export const HOL: readonly number[] = [11.2, 12.1, 12.8, 13.1, 13.3, 13.5, 14.1, 15.6, 15.8];
/** Wartość odniesienia: norma Holu (ms). */
export const REFERENCE = BASE_FRAME_MS;
/** Historyczne odchylenie sesji, którego używał test z (8.A1). */
export const SIGMA_KNOWN = 1.5;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
/** Granica dzwonu dla 5% dwustronnie (1,96). */
export const Z_CRIT = normalQuantile((1 + LEVEL) / 2);

export const WORLDS = 10_000;
export const BOOT_RESAMPLES = 10_000;
/** Próg „małego” odchylenia w krokach o światach (ms). */
export const SMALL_SD = 1.0;
/** Krok 5: t trzymane na tej wartości przy zmianie liczby sesji. */
export const T_HELD = 2.0;
export const N_MIN = 3;
export const N_MAX = 100;
/** Liczby sesji, przy których krok 5 podaje p dla t = T_HELD. */
export const ANCHOR_N = [5, 9, 16, 30, 100];
/** Odpowiedź: ile sesji zebrać (krok 9). */
export const PLAN_N = 30;

/** Pułapka 1: ostatnia sesja zastąpiona sesją z przycięciami. */
export const OUTLIER_MS = 27.8;
/** Pułapka 2 i zadanie 4: próbek (klatek) na sesję i szum klatki. */
export const FRAMES_PER_SESSION = 400;
export const FRAME_SD = DEFAULT_BEFORE_AFTER.sampleSdMs;
export const FRAME_VALUES = [1, 2, 5, 10, 20, 50, 100, 400];
export const FRAME_THRESHOLD = 0.2;
/** Pułapka 3: prawdziwe efekty do wyboru (ms). */
export const EFFECT_VALUES = [0, 0.5, 1, 1.5, 2];
export const TRAP3_EFFECT = 1;

export interface Data {
  xs: number[];
}

export const lessonData = (): Data => ({ xs: [...HOL] });
export const tTest = (d: Data): TestResult => oneSampleTTest(d.xs, REFERENCE, 'two-sided', LEVEL);
/** Test z z 8.A1 na tych samych liczbach (znane odchylenie). */
export const zResult = (xs: readonly number[]): TestResult => zTest(xs, REFERENCE, SIGMA_KNOWN, 'two-sided', LEVEL);

export const deviations = (xs: readonly number[]): number[] => {
  const m = mean(xs);
  return xs.map((x) => x - m);
};
export const sumSquares = (xs: readonly number[]): number => deviations(xs).reduce((a, d) => a + d * d, 0);
export const sampleSd = (xs: readonly number[]): number => sd(xs, 1);

/** Dwustronne p dla t = T_HELD przy n sesjach (n − 1 stopni swobody). */
export const pHeld = (n: number): number => pValueT(T_HELD, n - 1, 'two-sided');
export const critAt = (n: number): number => tCritical(n - 1, LEVEL);

/** Najmniejsza liczba sesji, przy której t = T_HELD daje p < ALPHA. */
export const N_SIGNIFICANT = ((): number => {
  let n = 2;
  while (pHeld(n) >= ALPHA) n++;
  return n;
})();

/** Szansa (wzór), że |t| o df stopniach przekroczy granicę dzwonu. */
export const pastBell = (df: number): number => pValueT(Z_CRIT, df, 'two-sided');
/** Szansa (wzór), że odchylenie z n sesji wyjdzie poniżej SMALL_SD przy prawdziwym SIGMA_KNOWN. */
export const smallSdChance = (n: number): number => chi2Cdf(((n - 1) * SMALL_SD * SMALL_SD) / (SIGMA_KNOWN * SIGMA_KNOWN), n - 1);

/** Jeden świat bez efektu: n sesji z dzwonu (norma, SIGMA_KNOWN), t liczone z JEGO odchylenia. */
export function nullWorldT(n: number, rng: Rng): number {
  let s = 0;
  let ss = 0;
  const xs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = REFERENCE + SIGMA_KNOWN * rng.normal();
    s += xs[i];
  }
  const m = s / n;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  return (m - REFERENCE) / Math.sqrt(ss / (n - 1) / n);
}

export const meanOf = (xs: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  return m / xs.length;
};

/** Jedno losowanie bootstrapu średniej (ze zwracaniem z danych). */
export function bootMeanDraw(xs: readonly number[]): (rng: Rng) => number {
  const buf = new Float64Array(xs.length);
  return (rng) => {
    for (let i = 0; i < buf.length; i++) buf[i] = xs[rng.int(0, xs.length - 1)];
    return meanOf(buf);
  };
}

/** t i liczba obserwacji dla wartości (sesji albo klatek). */
export function tOf(xs: ArrayLike<number>, ref: number): { t: number; df: number } {
  const n = xs.length;
  const m = meanOf(xs);
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  return { t: (m - ref) / Math.sqrt(ss / (n - 1) / n), df: n - 1 };
}

/**
 * Świat sesji z klatkami: poziom sesji z dzwonu (średnia `mu`, odchylenie `sessionSd`), klatki = poziom + szum klatki.
 * Zwraca poziomy zmierzone (średnie klatek każdej sesji) i wszystkie klatki.
 */
export function drawSessionsWithFrames(n: number, frames: number, mu: number, sessionSd: number, rng: Rng): { sessions: Float64Array; frames: Float64Array } {
  const sessions = new Float64Array(n);
  const all = new Float64Array(n * frames);
  for (let i = 0; i < n; i++) {
    const level = mu + sessionSd * rng.normal();
    let s = 0;
    for (let j = 0; j < frames; j++) {
      const v = level + FRAME_SD * rng.normal();
      all[i * frames + j] = v;
      s += v;
    }
    sessions[i] = s / frames;
  }
  return { sessions, frames: all };
}

/**
 * Zadanie 4 (wzór, deterministyczny): odsetek alarmów testu liczonego po klatkach w świecie bez efektu.
 * Błąd naiwny / błąd prawdziwy = pierwiastek z ((rozrzut sesji² + szum klatki²) / (próbki × rozrzut sesji² + szum klatki²));
 * alarm = |dzwon| > 1,96 × ten iloraz.
 */
export function frameAlarmRate(framesPerSession: number): number {
  const s2 = SIGMA_KNOWN * SIGMA_KNOWN;
  const f2 = FRAME_SD * FRAME_SD;
  const ratio = Math.sqrt((s2 + f2) / (framesPerSession * s2 + f2));
  return 2 * normalSf(Z_CRIT * ratio);
}
