/**
 * Lekcja 8.A1 „Test z (znany rozrzut)” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane karty są stałe (dziewięć sesji Holu, ta sama lista co w 8.A2); losowe są tylko światy bez efektu
 * (histogram w kroku „Świat bez efektu”, odpowiednik symulacyjny, pokaz pułapek i piaskownica).
 */
import { normalQuantile, normalSf } from '../../stats/dist';
import { zTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS } from '../../world';

/** Dziewięć sesji Holu po poprawce oświetlenia (ms), średni sprzęt. */
export const SESSIONS: readonly number[] = [11.2, 12.1, 12.8, 13.1, 13.3, 13.5, 14.1, 15.6, 15.8];
export const N = SESSIONS.length;
/** Zadanie z predykcją: ta sama średnia, czterokrotnie więcej sesji. */
export const N_MORE = 4 * N;
/** Wartość odniesienia: norma ze specyfikacji wydajności (czas klatki Holu, średni sprzęt). */
export const REFERENCE_MS = BASE_FRAME_MS;
/** Znane odchylenie sesji wokół normy (z historii tysięcy sesji). */
export const SIGMA = 1.5;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
/** Granica odrzucenia dwustronnie (≈ 1,96) i jednostronnie (≈ 1,64) przy poziomie ALPHA. */
export const Z_TWO = normalQuantile(1 - ALPHA / 2);
export const Z_ONE = normalQuantile(1 - ALPHA);
/** Mnożnik przedziału ufności (dwustronny, poziom LEVEL). */
export const Z_CI = normalQuantile((1 + LEVEL) / 2);
/** Liczba światów w odpowiedniku symulacyjnym i w histogramie kroku „Świat bez efektu”. */
export const RESAMPLES = 100_000;
export const WORLDS_SHOWN = 200;
/** Dziedzina środkowego pasa: średnie z dziewięciu sesji, w jednostkach z od −Z_SPAN do +Z_SPAN. */
export const Z_SPAN = 4;

export const STREAM_WORLDS = 2;
export const STREAM_SANDBOX = 3;
export const STREAM_TRAP = 4;

/** Dopełniacz liczby sesji słowami („dziewięciu sesji”) — do tytułu z liczby, nie z kapelusza. */
const WORD_GEN = ['zera', 'jednej', 'dwóch', 'trzech', 'czterech', 'pięciu', 'sześciu', 'siedmiu', 'ośmiu', 'dziewięciu', 'dziesięciu'];
export const N_WORD = WORD_GEN[N] ?? String(N);

/** Świat 3.16 w pułapce 2: sesje po FRAMES_PER_SESSION klatek, szum klatki wokół poziomu sesji. */
export const FRAMES_PER_SESSION = 400;
export const FRAME_NOISE_MS = 4;

export interface Data {
  sessions: number[];
  /** Test jednostronny („czy zwolnił”) zamiast dwustronnego — suwak w kroku „Wartość p”. */
  oneSided: boolean;
}

export const sumOf = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s;
};
export const meanOf = (xs: ArrayLike<number>): number => sumOf(xs) / xs.length;

/** Test z karty: średnia kontra norma przy znanym odchyleniu; kierunek jednostronny = „wolniej niż norma”. */
export function cardTest(d: Data): TestResult {
  return zTest(d.sessions, REFERENCE_MS, SIGMA, d.oneSided ? 'greater' : 'two-sided', LEVEL);
}

/** Wszystkie liczby kroków z jednego wyniku testu (tak, jak je pokazujemy). */
export function numsOf(r: TestResult, oneSided: boolean) {
  const step = (key: string): number => {
    const s = r.steps.find((x) => x.key === key);
    return s && typeof s.value === 'number' ? s.value : NaN;
  };
  const se = step('standardError');
  const diff = step('difference');
  const sf = normalSf(Math.abs(r.statistic));
  return {
    n: step('n'),
    mean: step('mean'),
    diff,
    se,
    z: r.statistic,
    p: r.pValue,
    /** Szansa dzwonu powyżej |z| (jeden ogon). */
    tail: sf,
    limit: oneSided ? Z_ONE : Z_TWO,
    margin: Z_CI * se,
    lo: r.ci?.lower ?? NaN,
    hi: r.ci?.upper ?? NaN,
    d: r.effects.find((e) => e.key === 'cohensD')?.value ?? NaN,
  };
}

export type Nums = ReturnType<typeof numsOf>;

// ───────────────────────────── z podsumowania (piaskownica, zadania) ─────────────────────────────

export interface ZSummary {
  root: number;
  se: number;
  diff: number;
  z: number;
  p: number;
  /** Szansa dzwonu powyżej |z| (jeden ogon). */
  tail: number;
  margin: number;
  lo: number;
  hi: number;
  d: number;
  limit: number;
}

/** Mnożnik przedziału tak, jak go pokazujemy w piaskownicy (dwa miejsca). */
export const Z_CI_SHOWN = Math.round(Z_CI * 100) / 100;
const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Test z z samych liczb podsumowania: średnia, liczba sesji, znane odchylenie, wartość odniesienia, strona.
 * `shown` — pośrednie wielkości zaokrąglone tak, jak je pokazuje piaskownica (pierwiastek i błąd standardowy do czterech miejsc),
 * żeby pokazane składniki dawały pokazany wynik.
 */
export function zFromSummary(mean: number, n: number, sigma: number, reference: number, oneSided: boolean, shown = false): ZSummary {
  const root = shown ? round(Math.sqrt(n), 4) : Math.sqrt(n);
  const se = shown ? round(sigma / root, 4) : sigma / root;
  const diff = shown ? round(mean - reference, 1) : mean - reference;
  const z = diff / se;
  const tail = normalSf(Math.abs(z));
  const margin = shown ? round(Z_CI_SHOWN * se, 3) : Z_CI * se;
  return {
    root,
    se,
    diff,
    z,
    p: oneSided ? normalSf(z) : Math.min(1, 2 * tail),
    tail,
    margin,
    lo: mean - margin,
    hi: mean + margin,
    d: diff / sigma,
    limit: oneSided ? Z_ONE : Z_TWO,
  };
}

/** Odsetek fałszywych alarmów (dwustronnie), gdy test zakłada błąd standardowy `seTest`, a prawdziwy wynosi `seTrue`. */
export function alarmRate(seTest: number, seTrue: number): number {
  return Math.min(1, 2 * normalSf((Z_TWO * seTest) / seTrue));
}

/** To samo z odchyleń sesji (ten sam n w obu błędach standardowych): test dzieli przez `assumedSd`, prawda to `trueSd`. */
export const falseAlarmRate = (assumedSd: number, trueSd: number): number => alarmRate(assumedSd, trueSd);

// ───────────────────────────── światy bez efektu ─────────────────────────────

/** Średnia z n sesji z dzwonu o środku `centre` i odchyleniu `sd`. */
export function worldMean(rng: Rng, n: number, centre: number, sd: number): number {
  let s = 0;
  for (let i = 0; i < n; i++) s += rng.normal(centre, sd);
  return s / n;
}

/** z jednego świata: średnia z n sesji (dzwon: norma, znane odchylenie) w jednostkach błędu standardowego. */
export function worldZ(rng: Rng, n: number): number {
  return (worldMean(rng, n, REFERENCE_MS, SIGMA) - REFERENCE_MS) / (SIGMA / Math.sqrt(n));
}

const WORLD_CACHE = new Map<number, Float64Array>();
/** Średnie WORLDS_SHOWN światów bez efektu (krok „Świat bez efektu”), pamiętane na ziarno. */
export function shownWorlds(seed: number, rngOf: (stream: number) => Rng): Float64Array {
  let w = WORLD_CACHE.get(seed);
  if (!w) {
    const rng = rngOf(STREAM_WORLDS);
    w = new Float64Array(WORLDS_SHOWN);
    for (let i = 0; i < w.length; i++) w[i] = worldMean(rng, N, REFERENCE_MS, SIGMA);
    WORLD_CACHE.set(seed, w);
  }
  return w;
}

/** Prawdziwy błąd standardowy średniej z N sesji po FRAMES_PER_SESSION klatek (rozrzut sesji + szum klatek). */
export const trueSeFrames = (sessionSd: number): number => Math.sqrt((sessionSd * sessionSd) / N + (FRAME_NOISE_MS * FRAME_NOISE_MS) / (N * FRAMES_PER_SESSION));
/** Błąd standardowy, który „widzi” test liczony po klatkach: odchylenie wszystkich klatek / pierwiastek z liczby klatek. */
export const seenSeFrames = (sessionSd: number): number => Math.sqrt(sessionSd * sessionSd + FRAME_NOISE_MS * FRAME_NOISE_MS) / Math.sqrt(N * FRAMES_PER_SESSION);
