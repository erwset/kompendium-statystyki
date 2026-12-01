/**
 * Lekcja 1.8 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Kroki 1–5 i 7 liczą wszystko ze stałych zestawów dwóch buildów (po 20 pomiarów czasu klatki w Arenie).
 * Krok 6, piaskownica i pułapki losują czasy klatki z długim ogonem: 12 ms + część logarytmiczno-normalna
 * (mediana 4 ms, rozrzut 0,6 w skali logarytmicznej), zaokrąglone do 0,1 ms jak w logu — ten sam świat co
 * w lekcji 1.2. src/world nie ma jeszcze tego generatora (życzenie w raporcie), więc stoi tutaj na
 * `logNormalDist` ze src/stats, jak w lekcjach 1.2 i 1.6.
 *
 * Schodki (dystrybuanta empiryczna): odsetek ≤ x = liczba pomiarów ≤ x / liczba pomiarów, liczone na liczbach
 * całkowitych. Percentyl ze schodków: najmniejszy pomiar, przy którym odsetek ≤ x sięga poziomu p
 * (numpy method="inverted_cdf"). Miejsce = sufit z (liczba × p) liczone z zapasem na błąd zaokrąglenia
 * (0,57 × 20 = 11,399999…; `quantileFromEcdf` ze src/stats tego zapasu nie ma — życzenie w raporcie).
 */
import { ecdfAtSorted, mean, percentileSorted, qqTheoretical, sd, sortedCopy } from '../../stats/describe';
import { logNormalDist, normalDist, normalQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { zoneFrameMs } from '../../world';

// ───────────────────────────── dane lekcji ─────────────────────────────

/** Build 1.4: 20 pomiarów czasu klatki w Arenie (ms), w kolejności zapisu — zestaw z lekcji 1.2. */
export const BUILD_14: readonly number[] = [15, 13, 17, 41, 14, 16, 12, 18, 15, 22, 16, 19, 13, 24, 17, 15, 34, 14, 20, 18];
/** Build 1.5: 20 pomiarów czasu klatki w Arenie (ms), w kolejności zapisu. */
export const BUILD_15: readonly number[] = [19, 17, 21, 16, 20, 18, 22, 15, 19, 21, 17, 20, 18, 14, 22, 19, 16, 21, 18, 20];
export const S14: Float64Array = sortedCopy(BUILD_14);
export const S15: Float64Array = sortedCopy(BUILD_15);
export const N = BUILD_14.length;

/** Nazwy buildów (wersje, nie liczby do liczenia). */
export const NAME_14 = '1.4';
export const NAME_15 = '1.5';

/** Budżet klatki przy danej liczbie klatek na sekundę: 1000 ms / kl./s, zaokrąglone do 0,1 ms jak w raportach. */
export const budgetMs = (fps: number): number => Math.round(10000 / fps) / 10;
export const FPS_LOW = 30;
export const FPS_HIGH = 60;
/** 33,3 ms (30 kl./s) i 16,7 ms (60 kl./s). */
export const BUDGET = budgetMs(FPS_LOW);
export const BUDGET_HIGH = budgetMs(FPS_HIGH);
/** Poziom percentyla z kroku 3 i zadania 1. */
export const LEVEL = 0.95;
/** Dwa progi z kroku 4, między którymi schodki się przecinają. */
export const CROSS_LO = 20;
export const CROSS_HI = 21;

// ───────────────────────────── schodki i percentyle ─────────────────────────────

/** Ile pomiarów z tablicy POSORTOWANEJ jest nie większych niż x (liczba całkowita). */
export function countAtMost(sorted: ArrayLike<number>, x: number): number {
  return Math.round(ecdfAtSorted(sorted, x) * sorted.length);
}

/** Ile pomiarów jest większych niż x („ponad budżetem”). */
export const countAbove = (sorted: ArrayLike<number>, x: number): number => sorted.length - countAtMost(sorted, x);

/** Miejsce (od 1) percentyla ze schodków: sufit z (liczba × p), z zapasem na błąd zaokrąglenia. */
export const stepRank = (n: number, p: number): number => Math.min(n, Math.max(1, Math.ceil(n * p - 1e-9)));

/** Percentyl ze schodków („najbliższe miejsce”): pomiar z miejsca sufit z (liczba × p). */
export const stepQuantile = (sorted: ArrayLike<number>, p: number): number => sorted[stepRank(sorted.length, p) - 1];

/** Percentyl z interpolacją (lekcja 1.2, numpy): p jako ułamek 0…1. */
export const interpQuantile = (sorted: ArrayLike<number>, p: number): number => percentileSorted(sorted, p * 100);

/**
 * Największa pionowa odległość między schodkami dwóch zbiorów (posortowanych), liczona na liczbach całkowitych
 * w każdym pomiarze obu zbiorów. Zwraca też, przy jakim x wypada (pierwsze takie miejsce).
 */
export function stepGap(a: ArrayLike<number>, b: ArrayLike<number>): { gap: number; at: number } {
  let best = { gap: 0, at: a.length ? a[0] : NaN };
  const xs = [...Array.from(a), ...Array.from(b)].sort((u, v) => u - v);
  for (const x of xs) {
    const g = Math.abs(countAtMost(a, x) * b.length - countAtMost(b, x) * a.length) / (a.length * b.length);
    if (g > best.gap + 1e-12) best = { gap: g, at: x };
  }
  return best;
}

/** Pary kwantyl–kwantyl dwóch zbiorów równej długości: (i-ty najmniejszy z A, i-ty najmniejszy z B). */
export function pairs(a: ArrayLike<number>, b: ArrayLike<number>): Array<[number, number]> {
  const sa = sortedCopy(a);
  const sb = sortedCopy(b);
  return Array.from(sa, (x, i) => [x, sb[i]] as [number, number]);
}

/** Pary QQ obu buildów i różnice „pomiar 1.5 − pomiar 1.4” w każdym miejscu szeregu. */
export const PAIRS: ReadonlyArray<[number, number]> = pairs(BUILD_14, BUILD_15);
export const DIFFS: readonly number[] = PAIRS.map(([x, y]) => y - x);
/** Para pokazana we wzorze kroku 5 (10. miejsce). */
export const SHOWN_PAIR = 10;

/**
 * Najmniejszy próg z siatki, od którego (włącznie) build 1.5 przy KAŻDYM wyższym progu z siatki ma nie więcej
 * pomiarów ponad progiem niż build 1.4. NaN, gdy takiego progu nie ma.
 */
export function crossThreshold(grid: readonly number[], a: ArrayLike<number> = S14, b: ArrayLike<number> = S15): number {
  let best = NaN;
  for (let i = grid.length - 1; i >= 0; i--) {
    if (countAbove(b, grid[i]) * a.length > countAbove(a, grid[i]) * b.length) break;
    best = grid[i];
  }
  return best;
}

/** Siatka progów zadania-manipulacji: 10–45 ms co 0,5 ms (liczona z dziesiątych części, bez błędów sumowania). */
export const TASK_STEP = 0.5;
export const BUDGET_MIN = 10;
export const BUDGET_MAX = 45;
export const TASK_GRID: readonly number[] = Array.from({ length: Math.round((BUDGET_MAX - BUDGET_MIN) / TASK_STEP) + 1 }, (_, k) => (BUDGET_MIN * 10 + k * TASK_STEP * 10) / 10);

// ───────────────────────────── generator czasów klatki (jak w 1.2) ─────────────────────────────

export const FLOOR_MS = 12;
export const TAIL_MEDIAN_MS = 4;
export const TAIL_SIGMA = 0.6;
export const LOG_DECIMALS = 1;
const TAIL = logNormalDist(Math.log(TAIL_MEDIAN_MS), TAIL_SIGMA);
const LOG_SCALE = 10 ** LOG_DECIMALS;

/** n czasów klatki z generatora (ms, zaokrąglone do 0,1 ms), w kolejności zapisu. */
export function drawFrames(rng: Rng, n: number): Float64Array {
  const tail = TAIL.sampleMany(rng, n);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round((FLOOR_MS + tail[i]) * LOG_SCALE) / LOG_SCALE;
  return out;
}

/** Prawdziwy odsetek czasów klatki ≤ x (krzywa prawdy, bez zaokrąglenia — do rysowania). */
export const truthCdf = (x: number): number => (x <= FLOOR_MS ? 0 : TAIL.cdf(x - FLOOR_MS));
/** Prawdziwy kwantyl (p jako ułamek). */
export const truthQuantile = (p: number): number => FLOOR_MS + TAIL.quantile(p);
export const TRUTH_MED = truthQuantile(0.5);
export const TRUTH_P95 = truthQuantile(LEVEL);

/**
 * Prawdziwy odsetek ZAPISANYCH pomiarów ≤ x: log ma 0,1 ms, więc pomiar ≤ x, gdy czas przed zaokrągleniem
 * jest mniejszy niż (x zaokrąglone w dół do 0,1) + 0,05.
 */
function loggedTruth(x: number): number {
  const g = Math.floor(x * LOG_SCALE + 1e-6) / LOG_SCALE;
  return truthCdf(g + 0.5 / LOG_SCALE);
}

/**
 * Największa pionowa odległość schodków próby (posortowanej, z logu) od prawdy. Sprawdzane tuż przed
 * każdym pomiarem i w nim samym — tam schodki skaczą.
 */
export function truthGap(sorted: ArrayLike<number>): number {
  const n = sorted.length;
  let g = 0;
  for (let i = 0; i < n; i++) {
    if (i + 1 < n && sorted[i + 1] === sorted[i]) continue;
    const x = sorted[i];
    const at = countAtMost(sorted, x) / n;
    const before = countAtMost(sorted, x - 0.5 / LOG_SCALE) / n;
    g = Math.max(g, Math.abs(at - loggedTruth(x)), Math.abs(before - loggedTruth(x - 1 / LOG_SCALE)));
  }
  return g;
}

/**
 * Typowe wyniki losowania (mediany z wielu ziaren; sprawdza je test „twierdzenia zależne od losowania”):
 * największa odległość schodków od prawdy przy 20 i przy 1000 pomiarach, różnica największych pomiarów
 * i różnica median dwóch prób po 20 z tego samego generatora, próg „dużej” różnicy największych i jak
 * często się zdarza.
 */
export const TYPICAL = { gapSmall: 0.17, gapBig: 0.02, maxDiff: 3.5, bigMaxDiff: 10, bigMaxShare: 0.1, medDiff: 0.6 } as const;

// ───────────────────────────── kwantyl–kwantyl względem dzwonu ─────────────────────────────

/** Pary QQ względem dzwonu o tej samej średniej i odchyleniu (pozycje (i − 0,5) / n). */
export function bellPairs(xs: ArrayLike<number>): { x: Float64Array; y: Float64Array; mean: number; sd: number } {
  const m = mean(xs);
  const s = sd(xs, 0);
  const q = qqTheoretical(xs, (p) => normalQuantile(p, m, s));
  return { x: q.x, y: q.y, mean: m, sd: s };
}

/** Pary QQ w jednostkach „ile odchyleń od średniej” — do małych wykresów zadania 2 (przekątna y = x). */
export function bellPairsZ(xs: ArrayLike<number>): { x: Float64Array; y: Float64Array } {
  const b = bellPairs(xs);
  const z = (v: number): number => (v - b.mean) / b.sd;
  return { x: b.x.map(z), y: b.y.map(z) };
}

// ───────────────────────────── zadanie 2: cztery zbiory ─────────────────────────────

/** Czas klatki w Holu na średnim sprzęcie (ms) i jego rozrzut. */
export const HOL_MS = zoneFrameMs('hol', 1);
export const HOL_SD = 1.2;
/** Czasy ładowania: logarytmiczno-normalne, mediana 3 s, rozrzut 0,8 (jak w lekcjach 1.3 i 1.7). */
export const LOAD_MEDIAN_S = 3;
export const LOAD_SIGMA = 0.8;
/** FPS: dzwon wokół 55 kl./s, przycięty do 50…60 (limit 60 kl./s i dolny próg). */
export const FPS_CENTER = 55;
export const FPS_SPREAD = 4;
export const FPS_FLOOR = 50;
export const FPS_CAP = 60;
export const PANEL_N = 1000;
/** Numer wykresu z długim prawym ogonem (odpowiedź zadania 2) — kolejność paneli ustala PANELS. */
export type PanelKind = 'dzwon' | 'ogon' | 'przyciete' | 'zaokraglone';
export const PANELS: readonly PanelKind[] = ['dzwon', 'ogon', 'przyciete', 'zaokraglone'];
export const panelNo = (k: PanelKind): number => PANELS.indexOf(k) + 1;

/** Cztery zbiory po PANEL_N wartości (każdy z osobnego potomka strumienia). */
export function drawPanels(rng: Rng): Record<PanelKind, Float64Array> {
  const bell = normalDist(HOL_MS, HOL_SD);
  const load = logNormalDist(Math.log(LOAD_MEDIAN_S), LOAD_SIGMA);
  const fps = normalDist(FPS_CENTER, FPS_SPREAD);
  return {
    dzwon: bell.sampleMany(rng.fork(), PANEL_N),
    ogon: load.sampleMany(rng.fork(), PANEL_N),
    przyciete: fps.sampleMany(rng.fork(), PANEL_N).map((v) => Math.min(FPS_CAP, Math.max(FPS_FLOOR, v))),
    zaokraglone: bell.sampleMany(rng.fork(), PANEL_N).map((v) => Math.round(v)),
  };
}

// ───────────────────────────── strumienie i kroki ─────────────────────────────

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.8.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_1_8 = 27;

export const N_BIG = 1000;
export const N_SMALL = N;
/** Ile nowych losowań nakłada akcja piaskownicy i pułapki 1. */
export const DRAWS = 20;

/** Strumienie: krok 6, piaskownica (zbiory i akcja), pułapki, zadanie 2. */
export const STREAM_STEP = 1;
export const STREAM_SB = 11;
export const STREAM_SB_DRAWS = 12;
export const STREAM_TRAP1 = 21;
export const STREAM_TRAP1_DRAWS = 22;
export const STREAM_TRAP2 = 31;
export const STREAM_PANELS = 41;

export const STEP_ORDER = ['buildy', 'schodki', 'odwrotnie', 'dwa', 'qq', 'dzwon', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
