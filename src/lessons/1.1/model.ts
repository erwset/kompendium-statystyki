/**
 * Lekcja 1.1 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Kroki 1–8 liczą na stałym zestawie 10 długości sesji w Holu (niezależnym od ziarna) i jednej sesji testera.
 * Od ziarna zależą: „inny dzień” z generatora Stacji (zdanie kontrolne w kroku 8), piaskownica, pokaz pułapki 1
 * i kolejność sesji w pokazie pułapki 3. Długości sesji z generatora świata: logarytmiczno-normalne, mediana 12 min.
 */
import { mean, runningMean, sum } from '../../stats/describe';
import { drawSessionDurations } from '../../world';
import type { Rng } from '../../stats/rng';

// ───────────────────────────── dane kroków ─────────────────────────────

/** 10 długości sesji w Holu (min), w kolejności zapisu. */
export const HALL: readonly number[] = [10, 7, 15, 5, 12, 23, 8, 13, 9, 18];
/** Sesja testera jest tyle razy dłuższa od średniej z raportu. */
export const EXTRA_FACTOR = 10;
/** Długość sesji testera (min) = 10 × średnia z raportu. */
export const EXTRA = EXTRA_FACTOR * mean(HALL);
/** Krok 5: przesuwany klocek — najdłuższa sesja (indeks w HALL). */
export const MOVED = HALL.indexOf(Math.max(...HALL));
/** Krok 5: przesunięcie klocka (min) — wartość domyślna i suwak. */
export const SHIFT_DEFAULT = 30;
export const SHIFT_SLIDER = { min: -20, max: 60, step: 1 };
/** Krok 6: przykład aktualizacji średniej bieżącej — sesja numer (od 1), ta najdłuższa. */
export const EXAMPLE_K = MOVED + 1;

/** Oś długości sesji: domyślnie 0–25 min, po dołożeniu sesji testera 0–130 min. */
export const AXIS_SMALL = 25;
export const AXIS_BIG = 130;
/** Kolejne długości osi (krok 5 i piaskownica wybierają najkrótszą, w której mieści się najdłuższy klocek). */
export const AXIS_STEPS: readonly number[] = [25, 60, 90, 130];
export const AXIS_SANDBOX: readonly number[] = [25, 50, 100, 150, 200, 300, 400, 500];

/** Predykcje: suwaki i progi oceny (minuty). */
export const GUESS3 = { min: 0, max: AXIS_SMALL, step: 0.5, hit: 0.25, near: 0.5 };
export const GUESS7 = { min: 0, max: AXIS_BIG, step: 0.5, hit: 1, near: 4 };
/** Krok 3 bez odpowiedzi w env (testy, zrzut): podparcie startuje w połowie osi. */
export const GUESS3_FALLBACK = AXIS_SMALL / 2;

/** Przechył belki: stopnie na minutę różnicy (średnia − podparcie), najwyżej tyle stopni w każdą stronę. */
export const TILT_PER_MIN = 2.5;
export const TILT_MAX = 12;

// ───────────────────────────── strumienie i dane losowe ─────────────────────────────

export const STREAM_DAY = 1;
export const STREAM_SANDBOX = 2;
export const STREAM_TRAP_TAIL = 3;
export const STREAM_TRAP_CODES = 4;

/** Krok 8: „inny dzień” z generatora — tyle sesji. */
export const DAY_N = 100;
/** Piaskownica: liczba sesji 5–50, sesja dodatkowa 0–300 min, przesunięcie klocka −30…+120 min. */
export const SANDBOX = { nMin: 5, nMax: 50, nDefault: 10, extraMax: 300, extraStep: 5, extraDefault: 120, shiftMin: -30, shiftMax: 120 };

/** Pułapka 1: 1000 sesji z generatora i 3 sesje botów po 600 min. */
export const TRAP_TAIL = { n: 1000, bots: 3, botMin: 600, binMin: 5, maxMin: 100 };
/** Pułapka 2: sesje bez zapisanej długości (zerwane połączenie). */
export const TRAP_NULLS = 3;
/** Pułapka 3: 100 sesji w trzech klasach sprzętu (udziały świata), dwie numeracje tych samych klas. */
export const TRAP_CODES = { n: 100, codesA: [0, 1, 2], codesB: [2, 0, 1] };

/** Długości sesji z generatora świata (min), zaokrąglone do 0,1 min, najkrótsza 0,1 min. */
export function drawDurations(n: number, rng: Rng): number[] {
  return Array.from(drawSessionDurations(n, rng), (v) => Math.max(1, Math.round(v * 10)) / 10);
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 2: czasy klatki 5 sesji w Arenie (ms); ostatni to błąd zapisu, poprawna wartość obok. */
export const Z2 = { ms: [16, 17, 15, 18, 34], wrongIndex: 4, fixed: 19 };
/** Zadanie 3: średnia 10 sesji 14 min, cel 15 min po 11. sesji. */
export const Z3 = { n: 10, mean: 14, target: 15 };
/** Zadanie 4: suwak długości sesji dodatkowej i cel średniej 11 sesji. */
export const Z4 = { min: 0, max: 300, step: 5, target: 15, start: EXTRA };

// ───────────────────────────── obliczenia ─────────────────────────────

/** Suma liczona na dziesiątych częściach (bez błędów zaokrągleń przy wartościach do 0,1). */
export function total(xs: readonly number[]): number {
  return Math.round(sum(xs.map((v) => Math.round(v * 10)))) / 10;
}

export const meanOf = (xs: readonly number[]): number => (xs.length > 0 ? total(xs) / xs.length : NaN);

/** Średnia bieżąca po 1, 2, …, n wartościach. */
export const runningMeans = (xs: readonly number[]): number[] => Array.from(runningMean(xs));

/** Ile wartości jest krótszych (ściśle mniejszych) od podanej. */
export const countBelow = (xs: readonly number[], m: number): number => xs.filter((v) => v < m - 1e-9).length;

/** Zestaw kroków: HALL z przesunięciem klocka MOVED, z sesją testera albo bez. */
export function hallValues(shift: number | null, extra: boolean): number[] {
  const v = HALL.map((x, i) => (i === MOVED && shift !== null ? x + shift : x));
  return extra ? [...v, EXTRA] : v;
}

/** Najkrótsza oś z listy, na której mieści się wartość (z zapasem); ostatnia, gdy żadna. */
export function axisFor(maxValue: number, steps: readonly number[] = AXIS_STEPS): number {
  return steps.find((d) => maxValue <= d * 0.97) ?? steps[steps.length - 1];
}

/** Kąt przechyłu belki (stopnie, dodatni = lewy koniec w dół) dla średniej i położenia podparcia. */
export function tiltDeg(meanValue: number, fulcrum: number): number {
  const raw = -TILT_PER_MIN * (meanValue - fulcrum);
  return Math.max(-TILT_MAX, Math.min(TILT_MAX, raw));
}

/** Ocena przewidywania (minuty) według progów trafienia i bliskości. */
export function guessVerdict(guess: number, truth: number, g: { hit: number; near: number }): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(guess - truth);
  return miss <= g.hit + 1e-9 ? 'trafione' : miss <= g.near + 1e-9 ? 'blisko' : 'daleko';
}

/** Zaokrąglenie do dwóch miejsc (składniki wzoru pokazane z dwoma miejscami). */
export const round2 = (x: number): number => Math.round(x * 100) / 100;

/**
 * Poziom piętra każdego klocka (0 = na belce): klocki, które zachodziłyby na siebie w poziomie
 * (środki bliżej niż `size`), stają jeden na drugim. Kolejność: od najkrótszej sesji.
 */
export function stackLevels(xs: readonly number[], size: number): number[] {
  const order = xs.map((_x, i) => i).sort((a, b) => xs[a] - xs[b] || a - b);
  const levels: number[] = new Array(xs.length).fill(0);
  const placed: Array<{ x: number; level: number }> = [];
  for (const i of order) {
    let level = 0;
    while (placed.some((p) => p.level === level && Math.abs(p.x - xs[i]) < size - 1e-6)) level += 1;
    levels[i] = level;
    placed.push({ x: xs[i], level });
  }
  return levels;
}

/** Kolejność kroków (id). */
export const STEP_ORDER = ['sesje', 'rachunek', 'belka', 'odchylenia', 'klocek', 'biezaca', 'tester', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
