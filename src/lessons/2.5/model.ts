/**
 * Lekcja 2.5 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat trzech klas sprzętu ze src/world (HARDWARE_SHARES, CRASH_CHANCE), 2 000 sesji z generatora
 * `generateSessions` w trybie dokładnym: liczebności grup i liczby awarii zgadzają się z rachunkiem na
 * papierze (500 / 900 / 600, 135 / 126 / 42), a ziarno zmienia tylko to, KTÓRE sesje je dostały.
 */
import type { Env } from '../../engine/types';
import { CRASH_CHANCE, HARDWARE, HARDWARE_SHARES, generateSessions, type PerHardware } from '../../world';

// ───────────────────────────── prawda o świecie (z src/world) ─────────────────────────────

/** Udziały klas sprzętu teraz [słaby, średni, mocny]. */
export const SHARES_NOW: PerHardware = [...HARDWARE_SHARES];
/** Szanse awarii w klasach [słaby, średni, mocny]. */
export const CHANCES: PerHardware = [...CRASH_CHANCE];
/** Nazwy klas: „słaby”, „średni”, „mocny”. */
export const HW_NAMES: readonly string[] = HARDWARE.map((h) => h.name);

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Liczba sesji w tygodniu. */
export const SESSIONS = 2000;
/** Ziarno przykładu w ściądze (numpy) i wynik ostatniego wiersza tego kodu (uruchomione: numpy default_rng(5)). */
export const SHEET_PY_SEED = 5;
export const SHEET_PY_RESULT = 0.1695;
/** Skład po kampanii marketingu (pytanie lekcji, krok 6 i 7). */
export const SHARES_AFTER: PerHardware = [0.1, 0.4, 0.5];
/** Krok 6, porównanie: prawdziwa poprawa mocnego sprzętu przy starym składzie (7% → 5%). */
export const STRONG_FIXED = 0.05;
/** Krok suwaków składu i suwaki szans w piaskownicy. */
export const SHARE_STEP = 0.05;
export const CHANCE_STEP = 0.01;
export const CHANCE_MAX = 0.5;
/** Piaskownica: dozwolone liczby sesji. */
export const N_VALUES = [1000, 2000, 10000];
/** Strumienie generatora. */
export const STREAM_MAIN = 0;
export const STREAM_TRAP = 300;

/** Kolejność kroków (id). Teksty biorą numery kroków stąd. */
export const STEP_ORDER = ['dashboard', 'sklad', 'szanse', 'zlozenie', 'wazona', 'zmiana', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

/** Surowe dane: klasa sprzętu (0/1/2) i awaria (1/0) każdej sesji. */
export interface World {
  hw: Uint8Array;
  crash: Uint8Array;
}

/** Sesje z generatora Stacji (tryb dokładny). Ten sam strumień przy innym składzie daje tę samą kolejkę sesji. */
export function drawWorld(env: Env, shares: PerHardware, n: number = SESSIONS, chances: PerHardware = CHANCES, stream: number = STREAM_MAIN): World {
  const t = generateSessions({ sessions: n, mode: 'exact', hardwareShares: shares, crashChance: chances }, env.rng(stream));
  return { hw: t.hardware, crash: t.crash };
}

/** Zliczenia po grupach. */
export interface Tally {
  n: number;
  sizes: PerHardware;
  crashes: PerHardware;
  total: number;
}

export function tally(w: World): Tally {
  const sizes: PerHardware = [0, 0, 0];
  const crashes: PerHardware = [0, 0, 0];
  for (let i = 0; i < w.hw.length; i++) {
    sizes[w.hw[i]] += 1;
    crashes[w.hw[i]] += w.crash[i];
  }
  return { n: w.hw.length, sizes, crashes, total: crashes[0] + crashes[1] + crashes[2] };
}

/** Udział × szansa dla każdej grupy (ścieżki drzewa). */
export const paths = (shares: readonly number[], chances: readonly number[]): PerHardware => [shares[0] * chances[0], shares[1] * chances[1], shares[2] * chances[2]];

/** Prawdopodobieństwo całkowite: suma po grupach (udział × szansa w grupie). */
export function overall(shares: readonly number[], chances: readonly number[] = CHANCES): number {
  const p = paths(shares, chances);
  return p[0] + p[1] + p[2];
}

/** Średnia prosta z odsetków grup (bez wag) — liczba-pułapka. */
export const simpleMean = (chances: readonly number[] = CHANCES): number => (chances[0] + chances[1] + chances[2]) / chances.length;

/** Liczba z dwoma miejscami po przecinku bez śmieci zmiennoprzecinkowych (0,1 + 0,2 → 0,3). */
export const round2 = (x: number): number => Math.round(x * 100) / 100;

/**
 * Skład z dwóch suwaków (słaby, mocny); średni to reszta. Gdy suma suwaków przekracza 1, mocny jest
 * przycinany do tego, co zostało. `clipped` mówi, czy przycięcie zadziałało.
 */
export function composeShares(weak: number, strong: number): { shares: PerHardware; clipped: boolean } {
  const w = round2(Math.min(1, Math.max(0, weak)));
  const s0 = round2(Math.min(1, Math.max(0, strong)));
  const s = Math.min(s0, round2(1 - w));
  return { shares: [w, round2(1 - w - s), s], clipped: s < s0 };
}

/** Odczyt liczby z parametrów z wartością zapasową. */
export const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
