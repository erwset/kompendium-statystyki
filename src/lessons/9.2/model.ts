/**
 * Lekcja 9.2 „Reszty i R²” — stałe i czyste obliczenia (bez tekstów).
 *
 * Trzy zestawy danych:
 *   piec  — pięć sesji z 1.10 i 9.1 (obiekty w setkach, czas klatki w ms), prosta 13,75 + 0,85 × obiekty;
 *   para  — 200 sesji z `generateRelatedPair(DEFAULT_PAIR)` (korelacja 0,7), obiekty przeliczone na setki;
 *   arena — 20 sesji Areny: awatary 5, 8, …, 62 i stała tablica czasów (prawda 10 + 0,004 × awatary²).
 * Model: prosta (opcjonalnie z kolumną awatary² i kolumnami czystego szumu), dopasowana `linearRegression`.
 * Odchylenia w tej lekcji liczone przez liczbę sesji (opis zebranych danych, jak w 1.4 i 1.10).
 */
import type { Env } from '../../engine/types';
import { mean } from '../../stats/describe';
import { linearRegression } from '../../stats/models';
import type { Rng } from '../../stats/rng';
import { DEFAULT_PAIR, generateRelatedPair } from '../../world';

export const STREAM_PAIR = 1, STREAM_TRAP1 = 2, STREAM_TRAP2 = 3, STREAM_NOISE = 4;
export const DEFAULT_SEED_92 = 8;

export const STEP_ORDER = ['reszty', 'calkowita', 'zostalo', 'r2', 'odchylenie', 'wykres', 'luk', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

/** Pięć sesji z 1.10: obiekty w kadrze (setki) i czas klatki (ms). */
export const FIVE_X: readonly number[] = [2, 4, 5, 6, 8];
export const FIVE_Y: readonly number[] = [15, 19, 17, 18, 21];

/** Arena: liczba awatarów (co 3, od 5 do 62) i czas klatki (ms). Wspólna z 9.1 (pułapka 2). */
export const ARENA_AVATARS: readonly number[] = Array.from({ length: 20 }, (_, i) => 5 + 3 * i);
export const ARENA_MS: readonly number[] = [9.4, 10.3, 11.2, 11.3, 11.0, 11.7, 12.3, 13.3, 13.7, 13.5, 14.4, 15.4, 16.4, 17.7, 17.9, 20.0, 21.5, 22.8, 23.7, 26.4];
/** Prawda generatora Areny (tylko w symulacji). */
export const ARENA_BASE = 10, ARENA_CURVE = 0.004;
export const arenaTruth = (avatars: number): number => ARENA_BASE + ARENA_CURVE * avatars * avatars;
/** Szum, z którym zbudowano tablicę (odchylenie w ms); suwak piaskownicy skaluje odstępy od prawdy względem niego. */
export const ARENA_NOISE = 0.5;
/** Liczba awatarów w pytaniu lekcji (poza danymi). */
export const FAR_AVATARS = 80;

/** 200 sesji: konfiguracja z `src/world` (korelacja 0,7, rozrzut czasu klatki 4 ms). */
export const PAIR_N = DEFAULT_PAIR.n, PAIR_R = DEFAULT_PAIR.strength, PAIR_SD_Y = DEFAULT_PAIR.ySd;
/** Prawdziwe R² i prawdziwe odchylenie reszt dla 200 sesji. */
export const PAIR_TRUE_R2 = PAIR_R * PAIR_R;
export const PAIR_TRUE_RES_SD = PAIR_SD_Y * Math.sqrt(1 - PAIR_TRUE_R2);

export interface Data {
  x: number[];
  y: number[];
}

/** 200 sesji (obiekty w setkach). `strength` — siła zależności (suwak piaskownicy). */
export function drawPair(rng: Rng, strength: number = PAIR_R, n: number = PAIR_N): Data {
  const p = generateRelatedPair({ ...DEFAULT_PAIR, n, strength }, rng);
  return { x: Array.from(p.x, (v) => v / 100), y: Array.from(p.y) };
}
export const pairOf = (env: Env): Data => drawPair(env.rng(STREAM_PAIR));

/** Arena z szumem przeskalowanym: przy `noise` = 0,5 ms dokładnie stała tablica. */
export function arenaScaled(noise: number = ARENA_NOISE): Data {
  const f = noise / ARENA_NOISE;
  return { x: [...ARENA_AVATARS], y: ARENA_AVATARS.map((a, i) => arenaTruth(a) + f * (ARENA_MS[i] - arenaTruth(a))) };
}
/** Arena z nowym, losowym szumem o odchyleniu `noise` (pułapka 1). */
export function arenaDrawn(rng: Rng, noise: number): Data {
  return { x: [...ARENA_AVATARS], y: ARENA_AVATARS.map((a) => arenaTruth(a) + rng.normal(0, noise)) };
}

/** k kolumn czystego szumu; każda z własnego odgałęzienia, więc k + 1 nie zmienia pierwszych k. */
export function noiseColumns(rng: Rng, n: number, k: number): number[][] {
  return Array.from({ length: k }, () => {
    const r = rng.fork();
    return Array.from({ length: n }, () => r.normal());
  });
}

// ───────────────────────────── dopasowanie ─────────────────────────────

export interface Fit {
  n: number;
  coef: number[];
  fitted: number[];
  residuals: number[];
  tss: number;
  rss: number;
  r2: number;
  /** Odchylenie y i odchylenie reszt — oba przez liczbę sesji. */
  sdY: number;
  sdRes: number;
}

/**
 * Model najmniejszych kwadratów: przesunięcie + x (+ x², gdy `quad`) + kolumny `extra`.
 *   całkowita suma kwadratów = suma (y − średnia y)²,  suma kwadratów reszt = suma reszt²,
 *   R² = 1 − suma kwadratów reszt / całkowita suma kwadratów,  odchylenie reszt = √(suma kwadratów reszt / liczba).
 */
export function fitModel(d: Data, quad = false, extra: readonly number[][] = []): Fit {
  const cols: number[][] = [d.x];
  if (quad) cols.push(d.x.map((v) => v * v));
  cols.push(...extra);
  const f = linearRegression(cols, d.y);
  const residuals = Array.from(f.residuals);
  const m = mean(d.y);
  let tss = 0, rss = 0;
  d.y.forEach((v, i) => {
    tss += (v - m) ** 2;
    rss += residuals[i] ** 2;
  });
  const n = d.y.length;
  return { n, coef: Array.from(f.coefficients), fitted: Array.from(f.fitted), residuals, tss, rss, r2: 1 - rss / tss, sdY: Math.sqrt(tss / n), sdRes: Math.sqrt(rss / n) };
}

/** Przewidywanie modelu (bez kolumn szumu) w punkcie x. */
export const predictAt = (fit: Fit, x: number, quad: boolean): number => fit.coef[0] + fit.coef[1] * x + (quad ? fit.coef[2] * x * x : 0);

/** Odsetek, o który zmalał typowy błąd przewidywania: 1 − √(1 − R²). */
export const errorDrop = (r2: number): number => 1 - Math.sqrt(Math.max(0, 1 - r2));

/** Znaki reszt w kolejności x: „+” dla dodatniej, „−” dla ujemnej, „0” dla zera (do 1e-9). */
export function signString(x: readonly number[], res: readonly number[]): string {
  const idx = x.map((_, i) => i).sort((a, b) => x[a] - x[b]);
  return idx.map((i) => (res[i] > 1e-9 ? '+' : res[i] < -1e-9 ? '−' : '0')).join('');
}
/** Liczba serii jednakowych znaków (łuk = 3 serie). */
export const runCount = (signs: string): number => (signs.length === 0 ? 0 : 1 + [...signs].filter((c, i) => i > 0 && c !== signs[i - 1]).length);

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── predykcja kroku 5 ─────────────────────────────

/** Typowa pomyłka: „R² prawie 0,5, więc błąd o połowę mniejszy” — ok. 2 ms. */
export const HALF_GUESS = PAIR_SD_Y * (1 - PAIR_TRUE_R2);
export function residualGuessVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= 0.15) return 'trafione';
  if (Math.abs(g - HALF_GUESS) <= 0.25 || Math.abs(g - PAIR_SD_Y / 2) <= 0.25) return 'daleko';
  return d <= 0.5 ? 'blisko' : 'daleko';
}
