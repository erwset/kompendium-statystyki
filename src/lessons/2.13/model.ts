/**
 * Lekcja 2.13 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: klatki Areny, przy każdej dwie liczby — ile awatarów było w kadrze (0–4) i w którym koszyku
 * czasu klatki wypadła (12–16, 16–20, 20–24, 24–28, 28–32 ms). Tabela łączna liczebności jest
 * ustawieniem świata (specyfikacja lekcji); klatki losuje generator Stacji `drawCategories`
 * (src/world/util.ts): w trybie dokładnym liczebności pól są dokładnie takie jak w tabeli, a losowa jest
 * tylko kolejność klatek; w trybie losowym każda klatka losuje swoje pole osobno.
 *
 * Tabela to zawsze 25 liczb w kolejności wierszy: pole (a, b) = a × 5 + b, gdzie a — liczba awatarów,
 * b — numer koszyka czasu.
 */
import type { Rng } from '../../stats/rng';
import { drawCategories, type DrawMode } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Liczby awatarów w kadrze (wiersze tabeli). */
export const AVATARS: readonly number[] = [0, 1, 2, 3, 4];
/** Krawędzie koszyków czasu klatki w ms (kolumny tabeli). */
export const EDGES: readonly number[] = [12, 16, 20, 24, 28, 32];
/** Liczba wierszy i kolumn. */
export const K = 5;
/** Środki koszyków (ms) — do średniej warunkowej. */
export const MIDS: readonly number[] = EDGES.slice(0, K).map((e, b) => (e + EDGES[b + 1]) / 2);
/** Klatka „za wolna": dłuższa niż tyle ms. */
export const SLOW_MS = 24;
/** Pierwszy koszyk w całości powyżej SLOW_MS. */
export const SLOW_BIN = EDGES.indexOf(SLOW_MS);
/** Liczba klatek w lekcji. */
export const FRAMES = 10_000;

/** Świat zależny (z lekcji): liczba klatek w polu, wiersze = awatary 0…4, kolumny = koszyki czasu. */
export const DEP_TABLE: readonly number[] = [
  1200, 1200, 450, 150, 0,
  500, 1000, 700, 250, 50,
  200, 500, 800, 350, 150,
  100, 200, 400, 450, 350,
  0, 100, 150, 300, 450,
];

/**
 * Świat „ta sama średnia, inny rozrzut" (zadanie 1): przekrój przy każdej liczbie awatarów. Każdy ma średnią
 * w środku skali (22 ms), ale kształty są różne. Liczby wierszy — jak w świecie zależnym.
 */
export const SAME_MEAN_SECTIONS: readonly (readonly number[])[] = [
  [0, 0.1, 0.8, 0.1, 0],
  [0.05, 0.15, 0.6, 0.15, 0.05],
  [0.1, 0.2, 0.4, 0.2, 0.1],
  [0.15, 0.2, 0.3, 0.2, 0.15],
  [0.2, 0.2, 0.2, 0.2, 0.2],
];

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Krok 4: nóż na tej liczbie awatarów. */
export const KNIFE_FIRST = 4;
/** Krok 5: drugi przekrój. */
export const KNIFE_SECOND = 0;
/** Krok 1: pole, którego szansę łączną liczymy (0 awatarów, 12–16 ms). */
export const CELL_FIRST = { a: 0, b: 0 };
/** Krok 2: koszyk, którego szansę brzegową liczymy (24–28 ms). */
export const BIN_MARGIN = 3;
/** Krok 4: koszyk, którego szansę warunkową liczymy (28–32 ms). */
export const BIN_COND = 4;
/** Krok 7: pole liczone przy niezależności (0 awatarów, 20–24 ms). */
export const CELL_INDEP = { a: 0, b: 2 };
/** Zadanie 3: próg „ponad połowa". */
export const HALF = 0.5;

/** Strumienie generatora. Piaskownica w trybie dokładnym przy sile 1 bierze strumień kroków — te same klatki. */
export const STREAM_MAIN = 0;
export const STREAM_INDEP = 1;
export const STREAM_RANDOM = 2;
export const STREAM_TRAP_NOISE = 300;
export const STREAM_TASK = 500;

/** Kolejność kroków (id) — teksty liczą z niej numery kroków. */
export const STEP_ORDER = ['gora', 'brzeg-czas', 'brzeg-awatary', 'noz-4', 'noz-0', 'srednie', 'niezalezny', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── tabela ─────────────────────────────

export type Table = readonly number[];
export type Dir = 'awatary' | 'czas';

export const cellIndex = (a: number, b: number): number => a * K + b;
export const total = (t: Table): number => t.reduce((s, v) => s + v, 0);

/** Sumy wierszy: klatki z daną liczbą awatarów. */
export function rowSums(t: Table): number[] {
  return AVATARS.map((a) => t.slice(a * K, a * K + K).reduce((s, v) => s + v, 0));
}

/** Sumy kolumn: klatki w danym koszyku czasu. */
export function colSums(t: Table): number[] {
  return Array.from({ length: K }, (_, b) => AVATARS.reduce((s, a) => s + t[cellIndex(a, b)], 0));
}

/** Tabela, jaka byłaby przy niezależności: pole = suma wiersza × suma kolumny / wszystkie. */
export function expectedTable(t: Table): number[] {
  const r = rowSums(t);
  const c = colSums(t);
  const n = total(t);
  return t.map((_, i) => (n > 0 ? (r[Math.floor(i / K)] * c[i % K]) / n : 0));
}

/** Świat niezależny z tymi samymi brzegami co świat zależny (wszystkie pola są tu liczbami całkowitymi). */
export const INDEP_TABLE: readonly number[] = expectedTable(DEP_TABLE);

/**
 * Mieszanka „siła zależności" s ∈ [0, 1]: pole = niezależne + s × (zależne − niezależne), w całych klatkach,
 * z brzegami DOKŁADNIE jak w świecie z lekcji. Różnica (zależne − niezależne) ma zerowe sumy wierszy i kolumn;
 * jej część s zaokrąglamy w polach 4 × 4, a ostatni wiersz i ostatnia kolumna dopełniają sumy do zera.
 * Przy s = 0 wychodzi świat niezależny, przy s = 1 — zależny.
 */
export function mixTable(s: number): number[] {
  const d = DEP_TABLE.map((v, i) => v - INDEP_TABLE[i]);
  const r = new Array<number>(K * K).fill(0);
  for (let a = 0; a < K - 1; a++) for (let b = 0; b < K - 1; b++) r[cellIndex(a, b)] = Math.round(s * d[cellIndex(a, b)]);
  for (let a = 0; a < K - 1; a++) {
    let sum = 0;
    for (let b = 0; b < K - 1; b++) sum += r[cellIndex(a, b)];
    r[cellIndex(a, K - 1)] = -sum;
  }
  for (let b = 0; b < K; b++) {
    let sum = 0;
    for (let a = 0; a < K - 1; a++) sum += r[cellIndex(a, b)];
    r[cellIndex(K - 1, b)] = -sum;
  }
  return INDEP_TABLE.map((v, i) => v + r[i]);
}

/** Świat „ta sama średnia, inny rozrzut": liczba wierszy jak w świecie zależnym × przekrój. */
export const SAME_MEAN_TABLE: readonly number[] = (() => {
  const rows = rowSums(DEP_TABLE);
  return AVATARS.flatMap((a) => SAME_MEAN_SECTIONS[a].map((p) => Math.round(rows[a] * p)));
})();

// ───────────────────────────── klatki ─────────────────────────────

/** Klatki z generatora Stacji: dla każdej klatki numer pola 0…24. */
export function drawFrames(t: Table, n: number, mode: DrawMode, rng: Rng): Uint8Array {
  const all = total(t);
  return drawCategories(mode, n, t.map((v) => v / all), rng);
}

/** Liczebności pól z listy klatek (opcjonalnie tylko z pierwszych `limit` klatek). */
export function tally(cells: ArrayLike<number>, limit: number = cells.length): number[] {
  const out = new Array<number>(K * K).fill(0);
  const m = Math.min(limit, cells.length);
  for (let i = 0; i < m; i++) out[cells[i]] += 1;
  return out;
}

// ───────────────────────────── przekroje ─────────────────────────────

/** Przekrój nożem: liczebności pięciu pól. `awatary` — wiersz o tej liczbie awatarów, `czas` — kolumna koszyka. */
export function section(t: Table, dir: Dir, at: number): number[] {
  return Array.from({ length: K }, (_, k) => (dir === 'awatary' ? t[cellIndex(at, k)] : t[cellIndex(k, at)]));
}

/** Przekrój przeskalowany do sumy 1 (rozkład warunkowy). Pusty przekrój — same zera. */
export function shares(counts: readonly number[]): number[] {
  const sum = counts.reduce((s, v) => s + v, 0);
  return counts.map((v) => (sum > 0 ? v / sum : 0));
}

/** Średnia warunkowa: przy nożu wzdłuż awatarów — średni czas klatki (ms, środki koszyków); wzdłuż czasu — średnia liczba awatarów. */
export function condMean(counts: readonly number[], dir: Dir): number {
  const values = dir === 'awatary' ? MIDS : AVATARS;
  const sum = counts.reduce((s, v) => s + v, 0);
  return sum > 0 ? counts.reduce((s, v, k) => s + v * values[k], 0) / sum : NaN;
}

/** Klatki dłuższe niż SLOW_MS w wierszu `a` i liczba wszystkich klatek w tym wierszu. */
export function slowCount(t: Table, a: number): { slow: number; all: number } {
  const row = section(t, 'awatary', a);
  return { slow: row.slice(SLOW_BIN).reduce((s, v) => s + v, 0), all: row.reduce((s, v) => s + v, 0) };
}
