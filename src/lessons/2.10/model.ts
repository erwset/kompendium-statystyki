/**
 * Lekcja 2.10 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: czas wejścia do Areny = wczytanie zasobów + kompilacja shaderów. `src/world` nie ma jeszcze „czasu wejścia
 * do strefy”, więc średnie 40 / 25 ms i odchylenia 9 / 12 ms to stałe tej lekcji (parametry ze specyfikacji).
 * Dane: 2 000 wejść; każde ma trzy liczby z dzwonu (`drawStandardNormals` z src/world): W — wspólny czynnik
 * „wolny sprzęt”, Z₁ i Z₂ — własne zakłócenia etapów. Składniki o korelacji k:
 *   zasoby  = 40 +  9 × (√|k| × W + √(1 − |k|) × Z₁)
 *   shadery = 25 + 12 × (znak(k) × √|k| × W + √(1 − |k|) × Z₂)
 * (znak przy W w drugim składniku pozwala na ujemne k — specyfikacja podaje wzór tylko dla k ≥ 0).
 * Ten sam zestaw W, Z₁, Z₂ służy każdemu k: suwak korelacji nie losuje od nowa, tylko przestawia te same wejścia.
 *
 * Tabela błędów na sesję jak w lekcji 2.9 (wartości 0, 1, 2, 6 z szansami 0,5 / 0,3 / 0,15 / 0,05). Lekcja nie
 * importuje cudzych folderów, więc tabela jest tu powtórzona. Krok 5: 30 dni po 5 000 sesji losowanych z tabeli.
 */
import type { Env } from '../../engine/types';
import { mean, pearson, sd, variance } from '../../stats/describe';
import { drawCategories, drawStandardNormals } from '../../world';

// ───────────────────────────── zmienna z lekcji 2.9 ─────────────────────────────

/** Liczby błędów w sesji i ich szanse (lekcja 2.9). */
export const VALUES: readonly number[] = [0, 1, 2, 6];
export const PROBS: readonly number[] = [0.5, 0.3, 0.15, 0.05];

/** Wartość oczekiwana = suma (wartość × szansa). */
export const rvMean = (v: readonly number[], p: readonly number[]): number => v.reduce((a, x, i) => a + x * p[i], 0);
/** Kwadraty odległości od wartości oczekiwanej. */
export const sqDistances = (v: readonly number[], p: readonly number[]): number[] => {
  const m = rvMean(v, p);
  return v.map((x) => (x - m) ** 2);
};
/** Wkłady do wariancji: szansa × kwadrat odległości. */
export const varContribs = (v: readonly number[], p: readonly number[]): number[] => sqDistances(v, p).map((d, i) => p[i] * d);
/** Wariancja zmiennej losowej = suma (szansa × (wartość − wartość oczekiwana)²). */
export const rvVariance = (v: readonly number[], p: readonly number[]): number => varContribs(v, p).reduce((a, b) => a + b, 0);

export const EV = rvMean(VALUES, PROBS);
export const VAR = rvVariance(VALUES, PROBS);
export const SD = Math.sqrt(VAR);

// ───────────────────────────── czas wejścia ─────────────────────────────

export interface Part {
  mu: number;
  sd: number;
}
/** Wczytanie zasobów i kompilacja shaderów (ms). */
export const A: Part = { mu: 40, sd: 9 };
export const B: Part = { mu: 25, sd: 12 };
/** Liczba wejść w krokach. */
export const ENTRIES = 2000;
/** Suwak korelacji (krok 4, piaskownica, pułapki). */
export const K_SLIDER = { min: -1, max: 1, step: 0.1 };
/** Korelacja „oba zwalniają razem na słabym sprzęcie” (pytanie, odpowiedź). */
export const K_HALF = 0.5;
/** Korelacje z tabeli rachunku (specyfikacja: −1, −0,5, 0, 0,5, 1). */
export const K_LIST: readonly number[] = [-1, -0.5, 0, 0.5, 1];
/** Szerokość koszyka histogramu sumy (ms). */
export const BIN_MS = 2;
/** Zakres osi histogramu sumy w krokach (ms). */
export const SUM_DOMAIN: [number, number] = [0, 130];
/** Zakresy osi wykresu rozrzutu (ms). */
export const A_DOMAIN: [number, number] = [0, 80];
export const B_DOMAIN: [number, number] = [-20, 70];

/** Krok 5: sesje dziennie i liczba dni. */
export const DAY_SESSIONS = 5000;
export const DAYS = 30;

/** Predykcja przed krokiem 3: suwak/pole i progi oceny (ms). */
export const GUESS = { min: 0, max: 40, step: 0.5, hit: 1, near: 3 };

/** Strumienie generatora. */
export const STREAM_ENTRY = 1;
export const STREAM_DAYS = 2;
export const STREAM_SB = 3;
export const STREAM_TRAP1 = 4;
export const STREAM_TRAP2 = 8;
export const STREAM_TASK = 6;

/** Kolejność kroków (id) — teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['zmienna', 'srednie', 'kwadraty', 'powiazane', 'wiele', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Korelacja z suwaka zaokrąglona do dziesiątych (0,1 × 3 = 0,30000000000000004). */
export const roundK = (k: number): number => Math.max(-1, Math.min(1, Math.round(k * 10) / 10));

// ───────────────────────────── rachunek bez losowania ─────────────────────────────

/** Wkład wspólny = 2 × odchylenie 1 × odchylenie 2 × korelacja (podwojona kowariancja). */
export const sharedPart = (s1: number, s2: number, k: number): number => 2 * k * s1 * s2;
/** Wariancja sumy (sign = 1) albo różnicy (sign = −1). */
export const comboVar = (s1: number, s2: number, k: number, sign: 1 | -1 = 1): number => Math.max(0, s1 * s1 + s2 * s2 + sign * sharedPart(s1, s2, k));
export const comboSd = (s1: number, s2: number, k: number, sign: 1 | -1 = 1): number => Math.sqrt(comboVar(s1, s2, k, sign));
/** Typowy rozrzut odchylenia z próby n wartości ≈ odchylenie / √(2n). */
export const sdSpread = (s: number, n: number): number => s / Math.sqrt(2 * n);

// ───────────────────────────── dane ─────────────────────────────

export interface Noise {
  w: Float64Array;
  z1: Float64Array;
  z2: Float64Array;
}

/** n wejść: wspólny czynnik i dwa zakłócenia, każde z osobnego potomka jednego strumienia. */
export function drawNoise(env: Env, stream: number, n: number): Noise {
  const r = env.rng(stream);
  const w = drawStandardNormals(n, r.fork());
  const z1 = drawStandardNormals(n, r.fork());
  const z2 = drawStandardNormals(n, r.fork());
  return { w, z1, z2 };
}

/** Składniki o korelacji k ze wspólnego czynnika i zakłóceń (wzór w nagłówku pliku). */
export function components(noise: Noise, k: number, p1: Part = A, p2: Part = B): { a: Float64Array; b: Float64Array } {
  const kk = roundK(k);
  const c = Math.sqrt(Math.abs(kk));
  const own = Math.sqrt(1 - Math.abs(kk));
  const sg = kk < 0 ? -1 : 1;
  const n = noise.w.length;
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    a[i] = p1.mu + p1.sd * (c * noise.w[i] + own * noise.z1[i]);
    b[i] = p2.mu + p2.sd * (sg * c * noise.w[i] + own * noise.z2[i]);
  }
  return { a, b };
}

/** Suma (sign = 1) albo różnica b − a (sign = −1) wejście po wejściu. */
export function combine(a: ArrayLike<number>, b: ArrayLike<number>, sign: 1 | -1 = 1): Float64Array {
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = sign === 1 ? a[i] + b[i] : b[i] - a[i];
  return out;
}

export interface SampleStats {
  meanA: number;
  meanB: number;
  meanC: number;
  sdA: number;
  sdB: number;
  sdC: number;
  varC: number;
  corr: number;
}

/** Średnie, odchylenia (dzielone przez n − 1) i korelacja z danych (src/stats). */
export function sampleStats(a: ArrayLike<number>, b: ArrayLike<number>, sign: 1 | -1 = 1): SampleStats {
  const c = combine(a, b, sign);
  return { meanA: mean(a), meanB: mean(b), meanC: mean(c), sdA: sd(a), sdB: sd(b), sdC: sd(c), varC: variance(c), corr: pearson(a, b) };
}

/** Krok 5: dzienne sumy błędów w `days` dniach po `perDay` sesji losowanych z tabeli (każdy dzień z osobnego potomka). */
export function drawDays(env: Env, days: number = DAYS, perDay: number = DAY_SESSIONS): number[] {
  const r = env.rng(STREAM_DAYS);
  const out: number[] = [];
  for (let d = 0; d < days; d++) {
    const cats = drawCategories('random', perDay, PROBS, r.fork());
    let s = 0;
    for (let i = 0; i < cats.length; i++) s += VALUES[cats[i]];
    out.push(s);
  }
  return out;
}

/** Liczba dni w pasie oczekiwanie ± odchylenie (z rachunku). */
export function daysInBand(days: readonly number[], center: number, half: number): number {
  return days.filter((d) => Math.abs(d - center) <= half).length;
}

/** Ocena typu: odległość od prawdy z progami `hit` i `near`. */
export function verdictOf(guess: number, truth: number, hit: number, near: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(guess - truth);
  return miss <= hit + 1e-9 ? 'trafione' : miss <= near + 1e-9 ? 'blisko' : 'daleko';
}

// ───────────────────────────── piaskownica ─────────────────────────────

export const SB = {
  mu: { min: 0, max: 100, step: 1 },
  sd: { min: 1, max: 30, step: 1 },
  n: [200, 2000, 20000],
  /** Najwięcej kropek na wykresie rozrzutu (histogram bierze wszystkie wejścia). */
  maxDots: 2000,
};

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 2: czas „przed” i „po”, oba z odchyleniem 10 ms. */
export const T2 = { before: { mu: 30, sd: 10 }, after: { mu: 30, sd: 10 }, kShow: 0.8 };

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1: CPU i GPU w klatce (ms), korelacja 0,6; progi oceny. */
export const Z1 = { cpu: { mu: 12, sd: 3 } as Part, gpu: { mu: 16, sd: 4 } as Part, k: 0.6, n: 2000, hit: 0.3, near: 0.6, max: 10 };
/** Zadanie 2: trzy niezależne etapy ładowania strefy (odchylenia w ms). */
export const Z2 = [12, 9, 8];
/** Zadanie 3: odchylenia pomiaru „przed” i „po”. */
export const Z3 = 10;
/** Zadanie 4: dzień z tyloma błędami. */
export const Z4_DAY = 6000;

/** Odchylenie sumy niezależnych składników = pierwiastek z sumy kwadratów odchyleń. */
export const rootSumSq = (sds: readonly number[]): number => Math.sqrt(sds.reduce((a, s) => a + s * s, 0));
