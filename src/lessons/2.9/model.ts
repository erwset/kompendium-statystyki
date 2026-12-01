/**
 * Lekcja 2.9 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: 1 000 sesji z liczbą błędów 0 / 1 / 2 / 6 w trybie dokładnych udziałów (`drawCategories('exact')`
 * z src/world): liczebności 500 / 300 / 150 / 50 nie zależą od ziarna, ziarno ustala tylko kolejkę sesji.
 * Krok 7: 30 dni po 5 000 sesji losowanych z tabeli szans (tryb 'random'), każdy dzień z osobnego potomka
 * jednego strumienia (`env.rng(S).fork()`).
 */
import type { Env } from '../../engine/types';
import { mean, modes } from '../../stats/describe';
import { drawCategories, largestRemainder } from '../../world';

// ───────────────────────────── tabela szans z logów ─────────────────────────────

/** Możliwe liczby błędów w sesji (ostatnia — seria przy awarii modułu sieci). */
export const VALUES: readonly number[] = [0, 1, 2, 6];
/** Szanse kolejnych wartości (sumują się do 1). */
export const PROBS: readonly number[] = [0.5, 0.3, 0.15, 0.05];
/** Indeks wartości skrajnej w tabeli. */
export const EXTREME_INDEX = 3;
/** Liczba sesji na scenie. */
export const SESSIONS = 1000;
/** Klocków w jednej warstwie stosu (podstawa 10 × 10). */
export const LAYER = 100;
export const LAYER_SIDE = 10;
/** Sesje dziennie (skalowanie w kroku 7 i pytanie lekcji). */
export const DAY_SESSIONS = 5000;
/** Liczba symulowanych dni w kroku 7. */
export const DAYS = 30;
/** Krok 5 i zadanie 3: dłuższa seria przy awarii. */
export const EXTREME_ALT = 12;
/** Suwak wartości skrajnej w kroku 5. */
export const EXTREME_SLIDER = { min: VALUES[EXTREME_INDEX], max: EXTREME_ALT, step: 1 };
/** Krok 6: zmienna tak/nie „czy w sesji była awaria” i jej szansa. */
export const CRASH_P = 0.15;
/** Podpora przed krokiem 2 (środek podziałki 0–6) — belka wyraźnie przechylona. */
export const START_SUPPORT = 3;
/** Fizyka belki: stopnie przechyłu na jednostkę różnicy momentów i ograniczenie. */
export const TILT_PER_UNIT = 8;
export const TILT_MAX = 12;
/** Predykcja kroku 2: suwak i progi oceny (odległość od punktu równowagi). */
export const GUESS_SLIDER = { min: 0, max: 6, step: 0.05 };
export const GUESS_HIT = 0.05;
export const GUESS_NEAR = 0.3;

/** Strumienie generatora. */
export const STREAM_QUEUE = 1;
export const STREAM_DAYS = 2;
export const STREAM_SB_DRAW = 3;

/** Kolejność kroków (id) — teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['liczba', 'rownowaga', 'szanse', 'typowa', 'dzwignia', 'tak-nie', 'dzien', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── tabela „wartość → szansa” ─────────────────────────────

export interface Table {
  values: readonly number[];
  probs: readonly number[];
}

export const TABLE: Table = { values: VALUES, probs: PROBS };

/** Ta sama tabela z inną wartością skrajną (ostatnią). */
export const withExtreme = (t: Table, x: number): Table => ({ values: [...t.values.slice(0, -1), x], probs: t.probs });

/** Wkłady: wartość × szansa dla każdej pozycji tabeli. */
export const contributions = (t: Table): number[] => t.values.map((v, k) => v * t.probs[k]);

/** Suma szans (tabela poprawna: 1). */
export const totalProb = (t: Table): number => t.probs.reduce((a, b) => a + b, 0);

/** Wartość oczekiwana = suma (wartość × szansa) / suma szans (dla tabeli sumującej się do 1 — zwykła suma). */
export function expected(t: Table): number {
  const total = totalProb(t);
  return total > 0 ? contributions(t).reduce((a, b) => a + b, 0) / total : NaN;
}

/** Wartości o największej szansie (przy remisie wszystkie), porównanie na tysięcznych częściach. */
export function modeValues(t: Table): number[] {
  const h = t.probs.map((p) => Math.round(p * 1000));
  const top = Math.max(...h);
  return t.values.filter((_, k) => h[k] === top);
}

/** Tabela po odrzuceniu pozycji `drop`: pozostałe szanse dzielone przez ich sumę. */
export function withoutIndex(t: Table, drop: number): Table {
  const keep = t.probs.reduce((a, p, k) => (k === drop ? a : a + p), 0);
  return { values: t.values.filter((_, k) => k !== drop), probs: t.probs.filter((_, k) => k !== drop).map((p) => p / keep) };
}

/** Każda wartość z tą samą masą (pułapka 2). */
export const equalMasses = (t: Table): Table => ({ values: t.values, probs: t.values.map(() => 1 / t.values.length) });

/** Średnia z samych możliwych wartości, bez szans (pułapka 2, pomyłki w zadaniach). */
export const plainMean = (values: readonly number[]): number => mean([...values]);

// ───────────────────────────── belka ─────────────────────────────

/** Moment na jednostkę masy: suma masa × (wartość − podpora) / suma mas. Dodatni — prawa strona cięższa. */
export function momentPerMass(t: Table, support: number): number {
  const total = totalProb(t);
  if (!(total > 0)) return 0;
  return t.values.reduce((a, v, k) => a + t.probs[k] * (v - support), 0) / total;
}

/**
 * Przechył belki w stopniach (dodatni = lewy koniec w dół). Kąt proporcjonalny do momentu na jednostkę masy,
 * ograniczony do ±TILT_MAX.
 */
export function tiltDeg(t: Table, support: number): number {
  const deg = -TILT_PER_UNIT * momentPerMass(t, support);
  return Math.max(-TILT_MAX, Math.min(TILT_MAX, deg));
}

// ───────────────────────────── dane ─────────────────────────────

/** Kolejka 1 000 sesji: indeks pozycji tabeli (0…3) dla każdej sesji, liczebności dokładne. */
export function drawQueue(env: Env, n: number = SESSIONS, probs: readonly number[] = PROBS): Uint8Array {
  return drawCategories('exact', n, probs, env.rng(STREAM_QUEUE));
}

/** Liczebności pozycji tabeli przy n sesjach (największe reszty, jak generator w trybie dokładnym). */
export const exactCounts = (n: number, probs: readonly number[]): number[] => largestRemainder(n, probs);

/** Liczba błędów każdej sesji z kolejki. */
export const sessionErrors = (queue: ArrayLike<number>, values: readonly number[] = VALUES): number[] =>
  Array.from(queue, (k) => values[k]);

/** Liczebności pozycji w kolejce. */
export function countsOf(queue: ArrayLike<number>, k = VALUES.length): number[] {
  const out = new Array<number>(k).fill(0);
  for (let i = 0; i < queue.length; i++) out[queue[i]] += 1;
  return out;
}

/** Tabela szans z danych: liczebność / liczba sesji. */
export function tableOf(queue: ArrayLike<number>, values: readonly number[] = VALUES): Table {
  const c = countsOf(queue, values.length);
  return { values, probs: c.map((x) => x / queue.length) };
}

/** Średnia z listy sesji (src/stats). */
export const dataMean = (queue: ArrayLike<number>, values: readonly number[] = VALUES): number => mean(sessionErrors(queue, values));

/** Najczęstsza liczba błędów w danych (src/stats: `modes`, przy remisie wszystkie). */
export const dataModes = (queue: ArrayLike<number>, values: readonly number[] = VALUES): number[] => modes(sessionErrors(queue, values)).values;

/** Krok 7: dzienne sumy błędów w `days` dniach po `perDay` sesji losowanych z tabeli. */
export function drawDays(env: Env, t: Table = TABLE, days: number = DAYS, perDay: number = DAY_SESSIONS): number[] {
  const r = env.rng(STREAM_DAYS);
  const out: number[] = [];
  for (let d = 0; d < days; d++) {
    const cats = drawCategories('random', perDay, t.probs, r.fork());
    let s = 0;
    for (let i = 0; i < cats.length; i++) s += t.values[cats[i]];
    out.push(s);
  }
  return out;
}

/** Ocena typu (odległość od prawdy) z progami `hit` i `near`. */
export function guessVerdict(guess: number, truth: number, hit = GUESS_HIT, near = GUESS_NEAR): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(guess - truth);
  return miss <= hit + 1e-9 ? 'trafione' : miss <= near + 1e-9 ? 'blisko' : 'daleko';
}

// ───────────────────────────── piaskownica ─────────────────────────────

export const SB = {
  extreme: { min: 3, max: 20, step: 1, def: VALUES[EXTREME_INDEX] },
  prob: { min: 0, max: 1, step: 0.05 },
  support: { min: 0, max: 20, step: 0.05 },
  draw: 1000,
  /** Akcja losowania: tyle sesji na jeden stan pośredni. */
  drawChunk: 50,
};

/**
 * Tabela piaskownicy z suwaków: szanse 1, 2 i wartości skrajnej; szansa 0 to reszta do 1. Gdy suma suwaków
 * przekracza 1, szansa wartości skrajnej (a w razie potrzeby szansa 2) jest obcinana — liczone w setnych.
 */
export function sandboxTable(p1: number, p2: number, pX: number, x: number): { table: Table; clipped: boolean; clippedP2: boolean } {
  const h = (v: number): number => Math.max(0, Math.round(v * 100));
  const a = Math.min(h(p1), 100);
  const b = Math.min(h(p2), 100 - a);
  const c = Math.min(h(pX), 100 - a - b);
  const clipped = b !== h(p2) || c !== h(pX);
  return { table: { values: [0, 1, 2, x], probs: [(100 - a - b - c) / 100, a / 100, b / 100, c / 100] }, clipped, clippedP2: b !== h(p2) };
}

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 3: dzienny plan pojemności z tabeli bez serii. */
export const dailyPlan = (t: Table): number => DAY_SESSIONS * expected(t);

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1: tabela po nowym buildzie. */
export const Z1: Table = { values: [0, 1, 2, 3], probs: [0.6, 0.25, 0.1, 0.05] };
/** Zadanie 2: masy na belce i suwak podpory. */
export const Z2: Table = { values: [0, 1, 3, 10], probs: [0.4, 0.4, 0.15, 0.05] };
export const Z2_SLIDER = { min: 0, max: 10, step: 0.05 };
/** Zadanie 3: predykcja — trafione i blisko. */
export const Z3_HIT = 0.05;
export const Z3_NEAR = 0.2;
/** Zadanie 4: liczba sesji w poprawnej odpowiedzi. */
export const Z4_SESSIONS = 10_000;
