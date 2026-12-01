/**
 * Lekcja 5.2 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: sesje w Arenie z „dnia Stacji” (część 5). Sesja ma klasę sprzętu (słaby / średni / mocny),
 * średni czas klatki z dzwonu klasy (25 / 20 / 16 ms, odchylenia 8 / 3 / 1,5 ms) i awarię z szansą klasy
 * (27 / 14 / 7%). Czasy klas i szanse awarii pochodzą ze src/world; odchylenia w klasach i skład kanału beta
 * są stałymi tej lekcji (src/world ich jeszcze nie ma — patrz raport).
 *
 * Jedna próba = jeden strzał: n sesji losowanych niezależnie ze źródła (cała Stacja albo kanał beta),
 * z których liczymy dwie liczby — średni czas klatki i odsetek awarii. Próbę losujemy od razu na poziomie
 * klas (bez generowania każdej sesji osobno), i to DOKŁADNIE w rozkładzie:
 *   liczba sesji w klasie      — dwumianowy krok po kroku (czyli wielomianowy),
 *   suma czasów klatki w klasie — dzwon o średniej m × czas klasy i odchyleniu odchylenie klasy × pierwiastek z m,
 *   liczba awarii w klasie     — dwumianowy (m, szansa awarii klasy).
 * Suma czasów klatki jest zaokrąglana do 0,1 ms (jak w logu), więc oszacowanie = suma / n daje się pokazać
 * co do cyfry. Populacja jest bardzo duża (losowanie bez poprawki na skończoną populację).
 */
import { sd as sdOf, mean } from '../../stats/describe';
import { normalSf, sampleBinomial } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { CRASH_CHANCE, HARDWARE_SHARES, sessionFramesTruth } from '../../world';

// ───────────────────────────── prawda o świecie ─────────────────────────────

export type Shares = [number, number, number];

/** Średni czas klatki klas w Arenie (ms): 25 / 20 / 16 — ze src/world. */
export const CLASS_MS: Shares = sessionFramesTruth({ zone: 'arena' }).classMs.map((v) => Math.round(v * 100) / 100) as Shares;
/** Odchylenie czasu klatki między sesjami w klasie (ms) — wspólne dane części 5. */
export const CLASS_SD: Shares = [8, 3, 1.5];
/** Szansa awarii w sesji według klasy: 27 / 14 / 7%. */
export const CLASS_CRASH: Shares = [...CRASH_CHANCE] as Shares;
/** Skład sprzętu całej Stacji: 25 / 45 / 30%. */
export const SHARES_ALL: Shares = [...HARDWARE_SHARES] as Shares;
/** Skład sprzętu kanału beta: 10 / 30 / 60%. */
export const SHARES_BETA: Shares = [0.1, 0.3, 0.6];
/** Nazwy klas. */
export const CLASS_NAMES = ['słaby', 'średni', 'mocny'] as const;

export type Source = 'stacja' | 'beta';
export const SOURCES: readonly Source[] = ['stacja', 'beta'];
export const SOURCE_SHARES: Record<Source, Shares> = { stacja: SHARES_ALL, beta: SHARES_BETA };

export interface Truth {
  /** Średni czas klatki sesji (ms) = Σ udział × czas klasy. */
  ms: number;
  /** Odchylenie czasu klatki między sesjami (ms): rozrzut w klasach + różnice między klasami. */
  sd: number;
  /** Odsetek awarii (ułamek) = Σ udział × szansa awarii klasy. */
  crash: number;
}

/** Udziały znormalizowane do sumy 1 (same zera → po równo). */
export function normalize(sh: readonly number[]): Shares {
  const s = sh[0] + sh[1] + sh[2];
  if (!(s > 0)) return [1 / 3, 1 / 3, 1 / 3];
  return [sh[0] / s, sh[1] / s, sh[2] / s];
}

/** Prawda dla źródła o danym składzie (bez losowania). */
export function truthOf(shares: readonly number[]): Truth {
  const w = normalize(shares);
  const ms = w[0] * CLASS_MS[0] + w[1] * CLASS_MS[1] + w[2] * CLASS_MS[2];
  let v = 0;
  for (let k = 0; k < 3; k++) v += w[k] * (CLASS_SD[k] ** 2 + (CLASS_MS[k] - ms) ** 2);
  const crash = w[0] * CLASS_CRASH[0] + w[1] * CLASS_CRASH[1] + w[2] * CLASS_CRASH[2];
  return { ms, sd: Math.sqrt(v), crash };
}

/** Prawda: cała Stacja (20,05 ms; 5,64 ms; 15,15%). */
export const TRUTH = truthOf(SHARES_ALL);
/** Środek wyników z kanału beta (18,10 ms; 4,35 ms; 11,10%). */
export const BETA = truthOf(SHARES_BETA);
export const SOURCE_TRUTH: Record<Source, Truth> = { stacja: TRUTH, beta: BETA };

/** Błąd standardowy średniej = odchylenie / pierwiastek z liczebności. */
export const seMean = (sd: number, n: number): number => sd / Math.sqrt(n);
/** Błąd standardowy odsetka = pierwiastek z (odsetek × (1 − odsetek) / liczebność). */
export const seProp = (p: number, n: number): number => Math.sqrt((p * (1 - p)) / n);

/**
 * Średnia odległość oszacowania od prawdy (bez losowania), gdy oszacowania mają rozkład dzwonu
 * przesunięty o `bias` z odchyleniem `se`: se × pierwiastek z (2 / π) × e^(−bias² / (2 se²)) + |bias| × (1 − 2 × P(Z > |bias| / se)).
 */
export function meanAbsError(bias: number, se: number): number {
  const b = Math.abs(bias);
  if (!(se > 0)) return b;
  return se * Math.sqrt(2 / Math.PI) * Math.exp(-(b * b) / (2 * se * se)) + b * (1 - 2 * normalSf(b / se));
}

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Liczebności prób na czterech tarczach (od przodu do tyłu sceny). */
export const SIZES = [25, 100, 400, 1600] as const;
/** Tarcza kroków 1–2 (próby po 100 sesji). */
export const FOCUS = 1;
/** Liczba strzałów (prób) na każdej tarczy. */
export const SHOTS = 100;
/** Pytanie lekcji: dziś 100 sesji dziennie, szef proponuje 1 000. */
export const DAILY = 100;
export const BIG = 1000;
/** Krok 7: tyle symulowanych prób na każdy z czterech przypadków. */
export const SIMS = 1000;
/** Krok 3: predykcja trafiona, gdy typ leży najwyżej tyle od wyniku; bliska — najwyżej tyle. */
export const P3 = { hit: 0.5, near: 1.5 };
/** Krok 7: predykcja (ms). */
export const P7 = { hit: 0.15, near: 0.5, min: 0, max: 3, step: 0.05 };

export const STREAM_STEPS = 1;
export const STREAM_SIMS = 2;
export const STREAM_SANDBOX = 3;
export const STREAM_TRAP = 4;
export const STREAM_TASK = 5;

/** Kolejność kroków (id). Teksty odwołują się do numerów kroków przez `stepNo`. */
export const STEP_ORDER = ['strzal', 'sto', 'wieksze', 'beta', 'sklad', 'bok', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie prób ─────────────────────────────

/** Strzały jednej tarczy: n sesji w każdej próbie; czas klatki (ms) i liczba awarii każdej próby. */
export interface Cloud {
  n: number;
  /** Oszacowanie średniego czasu klatki z każdej próby (ms) = suma (zaokrąglona do 0,1 ms) / n. */
  ms: Float64Array;
  /** Liczba sesji z awarią w każdej próbie. */
  crashes: Int32Array;
}

/** Jedna próba n sesji ze źródła o składzie `shares`: suma czasów klatki (do 0,1 ms) i liczba awarii. */
export function drawSample(rng: Rng, shares: readonly number[], n: number): { sum: number; crashes: number } {
  const w = normalize(shares);
  let left = n;
  let rest = 1;
  let sum = 0;
  let crashes = 0;
  for (let k = 0; k < 3; k++) {
    let m: number;
    if (k === 2 || rest <= 0) m = k === 2 ? left : 0;
    else m = sampleBinomial(rng, left, Math.min(1, Math.max(0, w[k] / rest)));
    left -= m;
    rest -= w[k];
    if (m > 0) {
      sum += m * CLASS_MS[k] + Math.sqrt(m) * CLASS_SD[k] * rng.normal();
      crashes += sampleBinomial(rng, m, CLASS_CRASH[k]);
    }
  }
  return { sum: Math.round(sum * 10) / 10, crashes };
}

/** `count` prób po n sesji. */
export function drawCloud(rng: Rng, shares: readonly number[], n: number, count: number): Cloud {
  const ms = new Float64Array(count);
  const crashes = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const d = drawSample(rng, shares, n);
    ms[i] = d.sum / n;
    crashes[i] = d.crashes;
  }
  return { n, ms, crashes };
}

/** Odsetek awarii w każdej próbie (ułamek). */
export const crashShares = (c: Cloud): Float64Array => Float64Array.from(c.crashes, (k) => k / c.n);

export interface CloudStats {
  /** Środek strzałów: średnia oszacowań czasu klatki (ms) i odsetka awarii (ułamek). */
  cx: number;
  cy: number;
  /** Rozrzut strzałów: odchylenie standardowe oszacowań (ms; ułamek). */
  sx: number;
  sy: number;
}

export function cloudStats(c: Cloud): CloudStats {
  const y = crashShares(c);
  const many = c.ms.length > 1;
  return { cx: mean(c.ms), cy: mean(y), sx: many ? sdOf(c.ms) : 0, sy: many ? sdOf(y) : 0 };
}

/** Średnia odległość oszacowań czasu klatki od prawdy (ms) — i suma odległości. */
export function meanDistance(ms: ArrayLike<number>, truth: number): { sum: number; mean: number } {
  let s = 0;
  for (let i = 0; i < ms.length; i++) s += Math.abs(ms[i] - truth);
  return { sum: s, mean: ms.length > 0 ? s / ms.length : 0 };
}

/** Średnia odległość oszacowań odsetka awarii od prawdy (ułamek). */
export function meanCrashDistance(c: Cloud, truth: number): number {
  let s = 0;
  for (let i = 0; i < c.crashes.length; i++) s += Math.abs(c.crashes[i] / c.n - truth);
  return c.crashes.length > 0 ? s / c.crashes.length : 0;
}

/** Cztery tarcze jednego źródła (każda z własnego, niezależnego generatora). */
export function drawDials(rng: Rng, source: Source): Cloud[] {
  return SIZES.map((n) => drawCloud(rng.fork(), SOURCE_SHARES[source], n, SHOTS));
}

// ───────────────────────────── zadanie 2: skład próby ─────────────────────────────

/** Zadanie 2: przesunięcie poniżej 0,1 ms przy co najmniej 40% mocnego sprzętu; suwaki co 1%. */
export const Z2 = { tol: 0.1, strongMin: 0.4, example: [32, 28, 40] as Shares, nearMiss: [30, 30, 40] as Shares };

/**
 * Warunek zadania 2 na liczbach całkowitych (udziały w procentach, czasy klas w setnych ms):
 * |Σ udział × czas − prawda| < tolerancja  ⇔  |Σ udział × 100 × czas − 100 × prawda × suma udziałów| < 100 × tolerancja × suma udziałów.
 */
export function z2Check(pct: readonly number[]): { total: number; shiftOk: boolean; strongOk: boolean } {
  const total = pct[0] + pct[1] + pct[2];
  if (total <= 0) return { total, shiftOk: false, strongOk: false };
  const cms = CLASS_MS.map((v) => Math.round(v * 100));
  const truth = Math.round(TRUTH.ms * 100);
  const lhs = Math.abs(pct[0] * cms[0] + pct[1] * cms[1] + pct[2] * cms[2] - truth * total);
  const shiftOk = lhs < Math.round(Z2.tol * 100) * total;
  const strongOk = pct[2] * 100 >= Math.round(Z2.strongMin * 100) * total;
  return { total, shiftOk, strongOk };
}

// ───────────────────────────── zadanie 1: kanał nocny ─────────────────────────────

/** Zadanie 1: skład kanału nocnego (słaby / średni / mocny): 40 / 40 / 20%. Inne źródło niż beta z kroku 7. */
export const SHARES_NIGHT: Shares = [0.4, 0.4, 0.2];
/** Środek wyników z kanału nocnego (21,20 ms; odchylenie 6,44 ms). */
export const NIGHT = truthOf(SHARES_NIGHT);

// ───────────────────────────── zadanie 3: przykładowe wyniki ─────────────────────────────

/** Cztery wyniki do zadania 3: źródło, liczebność, wynik (ms). */
export const Z3 = [
  { id: 'a', source: 'stacja' as Source, n: 100, ms: 20.6 },
  { id: 'b', source: 'beta' as Source, n: 5000, ms: 18.1 },
  { id: 'c', source: 'stacja' as Source, n: 25, ms: 21.3 },
  { id: 'd', source: 'stacja' as Source, n: 1000, ms: 20.1 },
];

/** Zadanie 5: 20 000 sesji z beta, budżet 19 ms. */
export const Z5 = { n: 20000, budget: 19 };

/** Zakres oszacowania: ± tyle błędów standardowych (pułapka 1, zadanie 5). */
export const RANGE_K = 2;

/** Pułapki: liczebności. */
export const TRAP_N = { big: 50000, days: 14, perDay: 100, strip: 20 };
