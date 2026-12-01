/**
 * Lekcja 8.B13 „Test ilorazu temp Poissona” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe: Galeria, build 1.6 (20 graczy po 4 godziny, 24 błędy) i build 1.7 (10 graczy po 2 godziny, 15 błędów).
 * Od ziarna zależą tylko rozsypania z kroku „Świat bez efektu”, odpowiednik symulacyjny, piaskownica, pokazy pułapek i światy zadania 3.
 * Test karty to `poissonRatioTest` z src/stats: warunkowy dwumianowy (liczba błędów „po” przy ustalonej sumie).
 */
import { binomialCdf, binomialPmf, binomialSf, negativeBinomialDist, poissonDist, samplePoisson, sampleStandardGamma } from '../../stats/dist';
import { poissonRatioTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export const BUILD_BEFORE = '1.6';
export const BUILD_AFTER = '1.7';
/** Norma z lekcji 8.A7 (błędy klienta na godzinę gry); to też prawdziwe tempo w światach bez efektu z pułapki 2 i zadania 3. */
export const NORM = 0.3;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
/** Tolerancja względna reguły „słupki nie wyższe” (jak scipy.stats.binomtest). */
export const TOL = 1e-7;
export const HOURS_BEFORE = 80;
export const HOURS_AFTER = 20;
export const PLAYERS_BEFORE = 20;
export const PLAYERS_AFTER = 10;
export const HOURS_EACH_BEFORE = HOURS_BEFORE / PLAYERS_BEFORE;
export const HOURS_EACH_AFTER = HOURS_AFTER / PLAYERS_AFTER;
/** Godziny gry w tygodniu (do przeliczenia różnicy temp na sztuki błędów). */
export const WEEK_HOURS = 5000;
/** Liczba rozsypań w animacji kroku 2; odpowiednik symulacyjny. */
export const ROUNDS = 10;
export const RESAMPLES = 10_000;
/** Zakres słupków świata bez efektu na scenie kroków: 0…BAR_MAX. */
export const BAR_MAX = 25;
/** Pułapka 2 i zadanie 3: zmienność tempa między graczami (odchylenie / średnia). */
export const CV_VALUES = [0, 0.45, 0.71, 1, 1.41];
export const BREAK_WORLDS = 20_000;
export const BREAK_THRESHOLD = 0.1;
export const BREAK_EXPECTED = 1;

export const STREAM_SPRINKLE = 1;
export const STREAM_SANDBOX = 3;
export const STREAM_SANDBOX_WORLDS = 4;
export const STREAM_TRAP_SHOW = 5;
export const STREAM_TRAP_WORLDS = 6;
export const STREAM_BREAK = 7;

/** Liczby błędów kolejnych graczy (średnio 1,2 i 1,5 błędu na gracza, bez skupienia u kilku). */
const COUNTS_BEFORE: readonly number[] = [1, 2, 0, 1, 3, 1, 0, 2, 1, 1, 2, 0, 1, 1, 3, 0, 2, 1, 2, 0];
const COUNTS_AFTER: readonly number[] = [2, 1, 0, 3, 1, 2, 1, 2, 0, 3];

const frac = (x: number): number => x - Math.floor(x);

/** Chwile błędów gracza (godziny od początku jego gry): rozłożone po równo, ale nieregularnie — bez losowania. */
function timesOf(counts: readonly number[], hoursEach: number, salt: number): number[][] {
  return counts.map((c, i) =>
    Array.from({ length: c }, (_, j) => Math.round(((j + 0.15 + 0.7 * frac(0.6180339887 * (i * 5 + j * 3 + salt + 1))) / c) * hoursEach * 100) / 100),
  );
}

export interface Data {
  /** Dla każdego gracza okresu „przed”: chwile błędów w godzinach jego gry. */
  before: number[][];
  /** To samo dla okresu „po”. */
  after: number[][];
}

export const lessonData = (): Data => ({ before: timesOf(COUNTS_BEFORE, HOURS_EACH_BEFORE, 0), after: timesOf(COUNTS_AFTER, HOURS_EACH_AFTER, 7) });
const total = (rows: readonly (readonly number[])[]): number => rows.reduce((s, r) => s + r.length, 0);
export const errorsBefore = (d: Data): number => total(d.before);
export const errorsAfter = (d: Data): number => total(d.after);
export const countsOf = (rows: readonly (readonly number[])[]): number[] => rows.map((r) => r.length);

export const K_BEFORE = COUNTS_BEFORE.reduce((a, b) => a + b, 0);
export const K_AFTER = COUNTS_AFTER.reduce((a, b) => a + b, 0);
export const TOTAL = K_BEFORE + K_AFTER;
export const HOURS_ALL = HOURS_BEFORE + HOURS_AFTER;
/** Udział czasu „po” w całym czasie gry: szansa, że błąd świata bez efektu trafi do okresu „po”. */
export const shareOf = (hoursBefore: number, hoursAfter: number): number => hoursAfter / (hoursBefore + hoursAfter);
export const SHARE = shareOf(HOURS_BEFORE, HOURS_AFTER);
export const EXPECTED_AFTER = TOTAL * SHARE;

/** Test karty: iloraz temp Poissona (okres „po” względem „przed”), dwustronnie. */
export const ratioTest = (d: Data): TestResult => poissonRatioTest(errorsBefore(d), HOURS_BEFORE, errorsAfter(d), HOURS_AFTER, 'two-sided', LEVEL);

// ───────────────────────────── słupki i wartości p ─────────────────────────────

export const pmfAt = (x: number, n: number, p0: number): number => binomialPmf(x, n, p0);
/** Czy wynik x jest co najmniej tak skrajny jak k w regule „słupki nie wyższe”. */
export const notHigher = (x: number, k: number, n: number, p0: number): boolean => pmfAt(x, n, p0) <= pmfAt(k, n, p0) * (1 + TOL);
/** Szansa k lub więcej błędów „po”. */
export const atLeast = (k: number, n: number, p0: number): number => (k <= 0 ? 1 : binomialSf(k - 1, n, p0));
/** Suma szans słupków od a do b włącznie (b = null: do końca). */
export const barSum = (a: number, b: number | null, n: number, p0: number): number =>
  b === null ? atLeast(a, n, p0) : Math.max(0, binomialCdf(b, n, p0) - (a <= 0 ? 0 : binomialCdf(a - 1, n, p0)));

const tableMemo = new Map<string, Float64Array>();

/** Wartość p dwustronna (słupki nie wyższe) dla każdego wyniku 0…n przy sumie n i udziale p0. */
export function pTable(n: number, p0: number): Float64Array {
  const key = `${n}|${p0}`;
  let t = tableMemo.get(key);
  if (!t) {
    if (tableMemo.size > 2000) tableMemo.clear();
    const pm = Float64Array.from({ length: n + 1 }, (_, x) => pmfAt(x, n, p0));
    const sorted = Float64Array.from(pm).sort();
    const prefix = new Float64Array(sorted.length);
    let acc = 0;
    for (let i = 0; i < sorted.length; i++) {
      acc += sorted[i];
      prefix[i] = acc;
    }
    t = Float64Array.from(pm, (p) => {
      const limit = p * (1 + TOL);
      let lo = 0;
      let hi = sorted.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sorted[mid] <= limit) lo = mid + 1;
        else hi = mid;
      }
      return Math.min(1, prefix[lo - 1]);
    });
    tableMemo.set(key, t);
  }
  return t;
}

/** Wartość p testu ilorazu temp dla `k` błędów „po” z sumy `n` (bez błędów: 1). */
export const pValueSplit = (k: number, n: number, p0: number): number => (n <= 0 ? 1 : pTable(n, p0)[k]);

/** Najdalszy od wyniku k słupek po drugiej stronie środka, który nie jest wyższy niż słupek wyniku (tu k = 15 → 1). −1 / ∞, gdy takiego nie ma. */
export function mirrorEdge(k: number, n: number, p0: number): number {
  const mean = n * p0;
  if (k >= mean) {
    for (let x = Math.floor(mean); x >= 0; x--) if (notHigher(x, k, n, p0)) return x;
    return -1;
  }
  for (let x = Math.ceil(mean); x <= n; x++) if (notHigher(x, k, n, p0)) return x;
  return Infinity;
}

/** Środek, wokół którego „odległość od środka” daje te same skrajne wyniki co reguła „słupki nie wyższe” (15 i 1 → 8). */
export function mirrorCenter(k: number, n: number, p0: number): number {
  const e = mirrorEdge(k, n, p0);
  return Number.isFinite(e) && e >= 0 ? (k + e) / 2 : n * p0;
}

/** Funkcja „czy test alarmuje” dla podziału k z sumy n (tabele pamiętane po sumie). */
export function alarmRule(p0: number): (k: number, n: number) => boolean {
  return (k, n) => n > 0 && pTable(n, p0)[k] <= ALPHA;
}

// ───────────────────────────── gracze o różnym tempie ─────────────────────────────

/** Liczby błędów graczy: tempo gracza ma rozkład gamma o średniej `rate` i zmienności `cv` (0 = wszyscy tacy sami). */
export function playerCounts(rate: number, hoursEach: number, players: number, cv: number, rng: Rng): number[] {
  const shape = cv > 0 ? 1 / (cv * cv) : 0;
  return Array.from({ length: players }, () => {
    const lam = rate * hoursEach * (cv > 0 ? sampleStandardGamma(rng, shape) / shape : 1);
    return lam > 0 ? samplePoisson(rng, lam) : 0;
  });
}

/** Jak `playerCounts`, ale z chwilami błędów (równomiernie w godzinach gry gracza) — do rysunku. */
export function playerTimes(rate: number, hoursEach: number, players: number, cv: number, rng: Rng): number[][] {
  return playerCounts(rate, hoursEach, players, cv, rng).map((c) => Array.from({ length: c }, () => Math.round(rng.float() * hoursEach * 100) / 100).sort((a, b) => a - b));
}

/** Suma błędów grupy graczy (suma tempa gamma to gamma): szybkie losowanie bez graczy z osobna. */
export function worldTotal(mean: number, players: number, cv: number, rng: Rng): number {
  const shape = cv > 0 ? players / (cv * cv) : 0;
  const lam = mean * (cv > 0 ? sampleStandardGamma(rng, shape) / shape : 1);
  return lam > 0 ? samplePoisson(rng, lam) : 0;
}

/**
 * Wskaźnik rozproszenia błędów na gracza dla dwóch okresów: suma kwadratów różnic między liczbą błędów gracza a oczekiwaną z tempa
 * JEGO okresu (błędy okresu / godziny okresu), każda podzielona przez oczekiwaną, przez liczbę stopni swobody: (liczba graczy − 2),
 * bo tempo każdego okresu szacujemy osobno. Różnica temp między okresami (testowany efekt) nie wchodzi więc do wskaźnika.
 * Okres bez błędów nic nie wnosi i jest pomijany (wtedy dzielnik to liczba graczy drugiego okresu − 1).
 * Około 1 dla błędów niezależnych o jednakowym tempie w obrębie okresu. NaN bez błędów albo bez stopni swobody.
 */
export function dispersion(before: readonly number[], hoursEachBefore: number, after: readonly number[], hoursEachAfter: number): number {
  let chi = 0;
  let dof = 0;
  for (const [xs, h] of [[before, hoursEachBefore], [after, hoursEachAfter]] as const) {
    const k = xs.reduce((a, b) => a + b, 0);
    if (k === 0 || xs.length === 0 || !(h > 0)) continue;
    const expected = (k / (xs.length * h)) * h;
    chi += xs.reduce((s, y) => s + (y - expected) ** 2 / expected, 0);
    dof += xs.length - 1;
  }
  return dof > 0 ? chi / dof : NaN;
}

/** Oczekiwany wskaźnik rozproszenia jednego okresu przy zmienności `cv`: 1 + (oczekiwane błędy na gracza) × cv². */
export const dispersionFormula = (perPlayer: number, cv: number): number => 1 + perPlayer * cv * cv;

/** Sumy świata bez efektu (tempo jak norma w obu okresach, dane zadania 3 i pułapki 2). */
const MEAN_BEFORE = NORM * HOURS_BEFORE;
const MEAN_AFTER = NORM * HOURS_AFTER;

/**
 * Dokładny odsetek fałszywych alarmów testu przy tempie normy w obu okresach i zmienności `cv` między graczami (bez losowania):
 * liczba błędów okresu to rozkład Poissona (cv = 0) albo ujemny dwumianowy (poissonowska liczba z tempem gamma), okresy niezależne.
 */
const falseMemo = new Map<number, number>();
export function falseAlarm(cv: number): number {
  const known = falseMemo.get(cv);
  if (known !== undefined) return known;
  const spec = (mean: number, players: number): { pmf: Float64Array } => {
    const r = players / (cv * cv);
    const sd = Math.sqrt(cv > 0 ? mean + (mean * mean) / r : mean);
    const cap = Math.ceil(mean + 12 * sd + 25);
    const dist = cv > 0 ? negativeBinomialDist(r, r / (r + mean)) : poissonDist(mean);
    return { pmf: Float64Array.from({ length: cap }, (_, k) => dist.pmf(k)) };
  };
  const a = spec(MEAN_BEFORE, PLAYERS_BEFORE).pmf;
  const b = spec(MEAN_AFTER, PLAYERS_AFTER).pmf;
  const rule = alarmRule(SHARE);
  let s = 0;
  for (let k1 = 0; k1 < a.length; k1++) for (let k2 = 0; k2 < b.length; k2++) if (rule(k2, k1 + k2)) s += a[k1] * b[k2];
  falseMemo.set(cv, s);
  return s;
}

/** Odsetek fałszywych alarmów z losowania BREAK_WORLDS światów bez efektu na każde zróżnicowanie z CV_VALUES (zadanie 3). */
export function cvRates(rng: Rng, worlds = BREAK_WORLDS): number[] {
  const rule = alarmRule(SHARE);
  return CV_VALUES.map((cv) => {
    let hits = 0;
    for (let w = 0; w < worlds; w++) {
      const k1 = worldTotal(MEAN_BEFORE, PLAYERS_BEFORE, cv, rng);
      const k2 = worldTotal(MEAN_AFTER, PLAYERS_AFTER, cv, rng);
      if (rule(k2, k1 + k2)) hits++;
    }
    return hits / worlds;
  });
}
