/**
 * Lekcja 2.3 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: jeden dzień, 2 000 sesji. Każda sesja ma dwie flagi tak/nie: przycięcie przy wejściu do Tunelu
 * i błąd (wpis `error` w logu). Liczby są dokładne (600 przycięć, 160 błędów, 100 obu) — generator działa
 * w trybie 'exact' (drawFlags z src/world), a od ziarna zależy tylko, KTÓRE sesje mają flagi.
 *
 * Na scenie sesje to klocki kwadratu 50 × 40. Przycięcie = pierwsze klocki w kolejności kolumnami (od lewej),
 * błąd = prostokąt 8 × 20 klocków od kolumny c. Położenie klocka nic nie znaczy — liczy się tylko pole;
 * sesje są przypisywane do klocków swojej kategorii (oba / tylko przycięcie / tylko błąd / żadne).
 */
import type { Rng } from '../../stats/rng';
import { countOnes, drawFlags } from '../../world';

// ───────────────────────────── świat (liczby z raportu dobowego) ─────────────────────────────

/**
 * Ustawienia dnia. Specyfikacja chce ich w świecie Stacji (generator sesji z dwiema flagami) — takiej funkcji
 * w src/world jeszcze nie ma, więc lekcja składa ją z `drawFlags` (zgłoszone jako życzenie).
 */
export const DAY = { sessions: 2000, clips: 600, errors: 160, both: 100 } as const;

/** Przykład w ściądze: dwie szanse o sumie większej niż 1 (zdarzenia muszą się nakładać). */
export const OVERLAP_EXAMPLE = { a: 0.7, b: 0.6 } as const;

/** Kwadrat: kolumny × rzędy = wszystkie sesje. */
export const COLS = 50;
export const ROWS = DAY.sessions / COLS;
/** Prostokąt błędu: wysokość w rzędach (szerokość wynika z liczby błędów). */
export const ERR_H = 20;
export const ERR_W = DAY.errors / ERR_H;
/** Pierwszy rząd prostokąta błędu (prostokąt na środku wysokości). */
export const ERR_ROW0 = (ROWS - ERR_H) / 2;
/** Pas przycięcia: liczba pełnych kolumn. */
export const CLIP_COLS = DAY.clips / ROWS;
/** Położenie prostokąta, przy którym część wspólna to dane z raportu (100 sesji). */
export const C_DATA = CLIP_COLS - DAY.both / ERR_H;
/** Położenie, przy którym prostokąt leży całkiem poza pasem (zdarzenia rozłączne). */
export const C_DISJOINT = CLIP_COLS;
/** Największe położenie prostokąta (prawa krawędź kwadratu). */
export const C_MAX = COLS - ERR_W;

if (!Number.isInteger(ROWS) || !Number.isInteger(ERR_W) || !Number.isInteger(CLIP_COLS) || !Number.isInteger(C_DATA)) {
  throw new Error('Lekcja 2.3: liczby dnia nie układają się w pełne kolumny kwadratu.');
}

/** Strumień losowości świata kroków (zadania i pułapki rysują same pola, bez sesji). */
export const STREAM_MAIN = 0;

// ───────────────────────────── układ kwadratu ─────────────────────────────

/** Układ kwadratu: ile klocków ma przycięcie (od lewej, kolumnami) i gdzie stoi prostokąt błędu. */
export interface Layout {
  /** Liczba klocków z przycięciem (pierwsze w kolejności kolumnami: kolumna × ROWS + rząd). */
  clip: number;
  /** Pierwsza kolumna prostokąta błędu. */
  c: number;
  /** Szerokość prostokąta błędu w kolumnach (0 = brak błędów). */
  w: number;
}

export const DATA_LAYOUT: Layout = { clip: DAY.clips, c: C_DATA, w: ERR_W };

export const layoutAt = (c: number): Layout => ({ clip: DAY.clips, c, w: ERR_W });

export type Category = 'oba' | 'przyciecie' | 'blad' | 'zadne';

/** Numer klocka w kolejności kolumnami. */
export const blockIndex = (col: number, row: number): number => col * ROWS + row;

export function isClip(L: Layout, col: number, row: number): boolean {
  return blockIndex(col, row) < L.clip;
}

export function isErr(L: Layout, col: number, row: number): boolean {
  return col >= L.c && col < L.c + L.w && row >= ERR_ROW0 && row < ERR_ROW0 + ERR_H;
}

/** Kategoria klocka: oba / tylko przycięcie / tylko błąd / żadne. */
export function categoryOf(L: Layout, col: number, row: number): Category {
  const a = isClip(L, col, row);
  const b = isErr(L, col, row);
  return a && b ? 'oba' : a ? 'przyciecie' : b ? 'blad' : 'zadne';
}

/** Liczby sesji w zdarzeniach (z pól). */
export interface Counts {
  all: number;
  clip: number;
  err: number;
  both: number;
  /** przycięcie lub błąd */
  union: number;
  /** ani przycięcia, ani błędu */
  none: number;
  /** dokładnie jedno z dwóch */
  one: number;
}

export function countsFrom(all: number, clip: number, err: number, both: number): Counts {
  const union = clip + err - both;
  return { all, clip, err, both, union, none: all - union, one: union - both };
}

/** Część wspólna z geometrii: tyle rzędów prostokąta, ile kolumn prostokąta leży w pasie (z częściową kolumną). */
export function layoutCounts(L: Layout): Counts {
  let both = 0;
  for (let col = L.c; col < L.c + L.w; col++) for (let row = ERR_ROW0; row < ERR_ROW0 + ERR_H; row++) if (isClip(L, col, row)) both++;
  return countsFrom(DAY.sessions, L.clip, L.w * ERR_H, both);
}

/** Część wspólna przy pasie z pełnych kolumn: ERR_H × max(0, min(ERR_W, CLIP_COLS − c)). */
export const overlapAt = (c: number): number => ERR_H * Math.max(0, Math.min(ERR_W, CLIP_COLS - c));

// ───────────────────────────── sesje (flagi z generatora) ─────────────────────────────

/** Surowe dane dnia: flagi każdej sesji (1/0). */
export interface DayFlags {
  clip: Uint8Array;
  err: Uint8Array;
}

/**
 * Sesje dnia z dokładnymi liczbami: `clips` z przycięciem, `errors` z błędem, z czego `both` z przycięciem.
 * Najpierw przycięcia (jedna grupa „wszyscy"), potem błędy osobno wśród sesji z przycięciem i bez —
 * tak, żeby część wspólna była dokładnie `both`. Ten sam strumień przy innym `both` zostawia te same przycięcia.
 */
export function drawDay(rng: Rng, both: number, cfg: { sessions: number; clips: number; errors: number } = DAY): DayFlags {
  const r1 = rng.fork(1);
  const r2 = rng.fork(2);
  const everyone = new Uint8Array(cfg.sessions);
  const clip = drawFlags('exact', everyone, [cfg.clips / cfg.sessions], r1);
  const err = drawFlags('exact', clip, [(cfg.errors - both) / (cfg.sessions - cfg.clips), both / cfg.clips], r2);
  return { clip, err };
}

/** Liczby zdarzeń policzone wprost z flag sesji. */
export function flagCounts(d: DayFlags): Counts {
  let both = 0;
  for (let i = 0; i < d.clip.length; i++) both += d.clip[i] & d.err[i];
  return countsFrom(d.clip.length, countOnes(d.clip), countOnes(d.err), both);
}

export function categoryOfSession(d: DayFlags, i: number): Category {
  const a = d.clip[i] === 1;
  const b = d.err[i] === 1;
  return a && b ? 'oba' : a ? 'przyciecie' : b ? 'blad' : 'zadne';
}

/**
 * Które sesje stoją na których klockach: klocki każdej kategorii (w kolejności kolumnami) dostają po kolei
 * sesje tej samej kategorii (rosnąco). Zwraca numer sesji dla klocka albo −1, gdy liczby się nie zgadzają.
 */
export function sessionForBlock(L: Layout, d: DayFlags): Int32Array {
  const lists: Record<Category, number[]> = { oba: [], przyciecie: [], blad: [], zadne: [] };
  for (let i = 0; i < d.clip.length; i++) lists[categoryOfSession(d, i)].push(i);
  const used: Record<Category, number> = { oba: 0, przyciecie: 0, blad: 0, zadne: 0 };
  const out = new Int32Array(COLS * ROWS).fill(-1);
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const k = categoryOf(L, col, row);
      const list = lists[k];
      if (used[k] < list.length) out[blockIndex(col, row)] = list[used[k]++];
    }
  }
  return out;
}

// ───────────────────────────── granice z samych odsetków ─────────────────────────────

/** Granice szans „i”, „lub” i „żadne” znając tylko szanse a i b (bez części wspólnej). */
export function bounds(a: number, b: number): { andLo: number; andHi: number; orLo: number; orHi: number; noneLo: number; noneHi: number } {
  const andLo = Math.max(0, a + b - 1);
  const andHi = Math.min(a, b);
  const orLo = Math.max(a, b);
  const orHi = Math.min(1, a + b);
  return { andLo, andHi, orLo, orHi, noneLo: 1 - orHi, noneHi: 1 - orLo };
}

// ───────────────────────────── predykcje ─────────────────────────────

/** Krok 5: typ uznajemy za trafiony, gdy leży najwyżej tyle sesji od wyniku, a za bliski — najwyżej tyle. */
export const UNION_HIT = 10;
export const UNION_NEAR = 50;
/** Krok 6: końce zakresu trafione, gdy leżą najwyżej tyle od granic (ułamki), bliskie — gdy zakres jest najwyżej tyle za wąski. */
export const RANGE_HIT = 0.01;
export const RANGE_NEAR = 0.025;
/** Krok 6: suwak zakresu w predykcji (ułamki). */
export const RANGE_INPUT = { min: 0, max: 0.1, step: 0.002 };

// ───────────────────────────── kolejność kroków ─────────────────────────────

export const STEP_ORDER = ['kwadrat', 'przyciecie', 'nie', 'rozlaczne', 'lub', 'i', 'czyste', 'granica'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
