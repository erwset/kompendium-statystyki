/**
 * Lekcja 8.A7 „Test tempa Poissona” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (10 graczy po 4 godziny, 20 błędów klienta); od ziarna zależą tylko taśmy z animacji kroku 2,
 * odpowiednik symulacyjny, piaskownica, pokazy pułapek i światy zadania 3.
 */
import { negativeBinomialDist, normalSf, poissonCdf, poissonDist, poissonPmf, poissonSf, sampleIndex, samplePoisson, sampleStandardGamma } from '../../stats/dist';
import { variance } from '../../stats/describe';
import { rateCI } from '../../stats/estimate';
import { poissonRateTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

/** Norma z poprzednich wersji (lekcja 6.6): błędy klienta na godzinę gry. */
export const NORM = 0.3;
/** Godziny gry jednego gracza w teście. */
export const HOURS_EACH = 4;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
/** Tolerancja względna reguły „słupki nie wyższe” (jak scipy i R). */
export const TOL = 1e-7;
/** Pułapka 2: czas od uruchomienia klienta (z menu i ładowaniem) zamiast czasu gry. */
export const CLIENT_HOURS = 60;
/** Animacja kroku 2 i odpowiednik symulacyjny. */
export const TAPES = 1000;
export const RESAMPLES = 100_000;
/** Pułapka 1 i zadanie 3: zróżnicowanie graczy (współczynnik zmienności tempa), 0 = wszyscy tacy sami. */
export const CV_VALUES = [0, 0.25, 0.5, 0.75, 1, 1.5];
export const BREAK_WORLDS = 10_000;
export const BREAK_THRESHOLD = 0.1;
export const BREAK_EXPECTED = 0.75;
/** Zadanie 4: te same błędy w dłuższym czasie obserwacji. */
export const LONG_HOURS = 80;
/** Zakres słupków na scenie kroków: 0…BAR_MAX. */
export const BAR_MAX = 30;

export const STREAM_TAPES = 1;
export const STREAM_SANDBOX_SPLIT = 3;
export const STREAM_SANDBOX_WORLDS = 4;
export const STREAM_TRAP_SHOW = 5;
export const STREAM_TRAP_WORLDS = 6;
export const STREAM_BREAK = 7;

/** Godziny błędów (od początku gry) u kolejnych dziesięciu graczy; każdy grał HOURS_EACH godziny. */
const PLAYER_TIMES: readonly (readonly number[])[] = [
  [0.72, 2.28, 3.11], [1.93], [0.79, 1.72], [2.01, 2.15], [], [0.06, 1.22, 2.9, 3.66], [0.24, 0.38], [3.5], [1.02, 2.21, 2.8], [0.24, 1.6],
];

export interface Data {
  /** Dla każdego gracza: chwile błędów w godzinach gry (0…HOURS_EACH). */
  times: number[][];
}

export const lessonData = (): Data => ({ times: PLAYER_TIMES.map((t) => [...t]) });
export const PLAYERS = PLAYER_TIMES.length;
export const ERRORS = PLAYER_TIMES.reduce((s, t) => s + t.length, 0);
export const HOURS = PLAYERS * HOURS_EACH;
export const EXPECTED = NORM * HOURS;
export const countsOf = (d: Data): number[] => d.times.map((t) => t.length);
export const errorsOf = (d: Data): number => d.times.reduce((s, t) => s + t.length, 0);
export const hoursOf = (d: Data): number => d.times.length * HOURS_EACH;

/** Test karty: tempo Poissona, dwustronnie (reguła „słupki nie wyższe”). */
export const poissonTest = (d: Data): TestResult => poissonRateTest(errorsOf(d), hoursOf(d), NORM, 'two-sided', LEVEL);

// ───────────────────────────── słupki i wartości p ─────────────────────────────

export const pmfAt = (x: number, mu: number): number => poissonPmf(x, mu);
/** Czy wynik x jest co najmniej tak skrajny jak k w regule „słupki nie wyższe”. */
export const notHigher = (x: number, k: number, mu: number): boolean => pmfAt(x, mu) <= pmfAt(k, mu) * (1 + TOL);

export type Side = 'two' | 'greater';
export const SIDES: Side[] = ['two', 'greater'];

/** Szansa k lub więcej zdarzeń. */
export const atLeast = (k: number, mu: number): number => (k <= 0 ? 1 : poissonSf(k - 1, mu));

/** Wartość p: dwustronnie „słupki nie wyższe” (jak poissonRateTest) albo jednostronnie „czy wzrosło”. */
export function pValueOf(k: number, mu: number, side: Side): number {
  if (side === 'greater') return atLeast(k, mu);
  return poissonRateTest(k, 1, mu, 'two-sided').pValue;
}

const tableMemo = new Map<string, Float64Array | boolean[]>();
const remember = <T extends Float64Array | boolean[]>(key: string, make: () => T): T => {
  let v = tableMemo.get(key) as T | undefined;
  if (!v) {
    if (tableMemo.size > 24) tableMemo.clear();
    v = make();
    tableMemo.set(key, v);
  }
  return v;
};

/** Do ilu liczymy tabele (dalej wartość p jest mniejsza niż 1e-20). */
const tableSize = (mu: number): number => Math.ceil(mu + 40 * Math.sqrt(mu) + 60);

/** Wartość p dwustronna dla każdej liczby zdarzeń 0…tableSize (suma słupków nie wyższych niż słupek wyniku). */
function twoSidedTable(mu: number): Float64Array {
  return remember(`t|${mu}`, () => {
    const m = tableSize(mu);
    const pm = Float64Array.from({ length: m + 1 }, (_, x) => pmfAt(x, mu));
    const sorted = Float64Array.from(pm).sort();
    const prefix = new Float64Array(sorted.length);
    let acc = 0;
    for (let i = 0; i < sorted.length; i++) {
      acc += sorted[i];
      prefix[i] = acc;
    }
    return Float64Array.from(pm, (p) => {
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
  });
}

/** Obszar odrzucenia (p ≤ 0,05) dla liczb zdarzeń 0…tableSize; dalej zawsze odrzucamy. */
export function rejectRegion(mu: number, side: Side): boolean[] {
  return remember(`r|${mu}|${side}`, () => {
    const m = tableSize(mu);
    if (side === 'two') return Array.from(twoSidedTable(mu), (p) => p <= ALPHA);
    return Array.from({ length: m + 1 }, (_, x) => atLeast(x, mu) <= ALPHA);
  });
}
export const rejected = (reg: readonly boolean[], x: number): boolean => (x >= reg.length ? true : reg[x]);

/** Ciągi kolejnych liczb w obszarze odrzucenia (ostatni kończy się na „+”). */
export function regionRuns(reg: readonly boolean[]): Array<[number, number | null]> {
  const runs: Array<[number, number | null]> = [];
  reg.forEach((on, x) => {
    if (!on) return;
    const last = runs[runs.length - 1];
    if (last && last[1] === x - 1) last[1] = x;
    else runs.push([x, x]);
  });
  const last = runs[runs.length - 1];
  if (last && last[1] === reg.length - 1) last[1] = null;
  return runs;
}

/** Pierwszy wynik po drugiej stronie środka, którego słupek nie jest wyższy niż słupek wyniku k (tu: 4). −1 / ∞, gdy takiego nie ma. */
export function mirrorEdge(k: number, mu: number): number {
  const m = tableSize(mu);
  if (k >= mu) {
    for (let x = Math.floor(mu); x >= 0; x--) if (notHigher(x, k, mu)) return x;
    return -1;
  }
  for (let x = Math.ceil(mu); x <= m; x++) if (notHigher(x, k, mu)) return x;
  return Infinity;
}

/** Środek, wokół którego „odległość od środka” daje te same skrajne wyniki co reguła „słupki nie wyższe” (20 i 4 → 12). */
export const mirrorCenter = (k: number, mu: number): number => {
  const e = mirrorEdge(k, mu);
  return Number.isFinite(e) && e >= 0 ? (k + e) / 2 : mu;
};

/** Suma szans słupków od a do b włącznie (b = null: do nieskończoności). */
export function barSum(a: number, b: number | null, mu: number): number {
  if (b === null) return atLeast(a, mu);
  return Math.max(0, poissonCdf(b, mu) - (a <= 0 ? 0 : poissonCdf(a - 1, mu)));
}

/** Przedział dokładny dla tempa (jak w lekcji 6.6). */
export const rateInterval = (k: number, hours: number) => rateCI(k, hours, LEVEL);

/** Miara z dzwonu: (liczba − oczekiwane) / pierwiastek z oczekiwanych, i jej wartość p. */
export const bellZ = (k: number, mu: number): number => (k - mu) / Math.sqrt(mu);
export function bellP(k: number, mu: number, side: Side): number {
  const z = bellZ(k, mu);
  return side === 'greater' ? normalSf(z) : Math.min(1, 2 * normalSf(Math.abs(z)));
}

// ───────────────────────────── losowanie taśm, graczy i światów ─────────────────────────────

/** Jedna taśma HOURS godzin przy normie: liczba błędów z rozkładu Poissona, chwile błędów rozłożone równomiernie. */
export function tapeTimes(rng: Rng, hours = HOURS, mu = EXPECTED): number[] {
  const n = samplePoisson(rng, mu);
  return Array.from({ length: n }, () => rng.float() * hours).sort((a, b) => a - b);
}

/** Liczby błędów graczy: tempo gracza ma rozkład gamma o średniej `rate` i współczynniku zmienności `cv` (0 = wszyscy tacy sami). */
export function playerCounts(rate: number, hoursEach: number, players: number, cv: number, rng: Rng): number[] {
  const shape = cv > 0 ? 1 / (cv * cv) : 0;
  return Array.from({ length: players }, () => {
    const lam = rate * hoursEach * (cv > 0 ? sampleStandardGamma(rng, shape) / shape : 1);
    return lam > 0 ? samplePoisson(rng, lam) : 0;
  });
}

/** Jak `playerCounts`, ale z chwilami błędów (równomiernie w godzinach gry każdego gracza) — do rysunku. */
export function playerTimes(rate: number, hoursEach: number, players: number, cv: number, rng: Rng): number[][] {
  return playerCounts(rate, hoursEach, players, cv, rng).map((c) => Array.from({ length: c }, () => rng.float() * hoursEach).sort((a, b) => a - b));
}

/** Wskaźnik rozproszenia: wariancja liczb (przez liczbę graczy − 1) podzielona przez średnią; NaN bez błędów albo przy jednym graczu. */
export function dispersion(counts: readonly number[]): number {
  const n = counts.length;
  const m = counts.reduce((a, b) => a + b, 0) / Math.max(1, n);
  return n < 2 || m === 0 ? NaN : variance(counts, 1) / m;
}

/** Podział `k` błędów między `n` graczy: gracze mają wagi z rozkładu gamma o współczynniku zmienności `cv`. */
export function splitErrors(k: number, n: number, cv: number, rng: Rng): number[] {
  const shape = cv > 0 ? 1 / (cv * cv) : 0;
  const w = Array.from({ length: n }, () => (cv > 0 ? sampleStandardGamma(rng, shape) : 1));
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < k; i++) out[sampleIndex(rng, w)]++;
  return out;
}

/** Oczekiwany wskaźnik rozproszenia przy zróżnicowaniu `cv`: 1 + (oczekiwane błędy na gracza) × cv². */
export const dispersionFormula = (perPlayer: number, cv: number): number => 1 + perPlayer * cv * cv;

/**
 * Dokładny odsetek alarmów testu o oczekiwanych `mu0` (strona `side`), gdy prawdziwa średnia liczba błędów wynosi `muTrue`,
 * a `players` graczy ma tempa o współczynniku zmienności `cv`. Suma graczy o tempach gamma to gamma, a poissonowska liczba
 * z tempem gamma to rozkład ujemny dwumianowy — rachunek bez losowania.
 */
export function alarmChance(mu0: number, muTrue: number, side: Side, players = 1, cv = 0): number {
  const reg = rejectRegion(mu0, side);
  if (!(muTrue > 0)) return rejected(reg, 0) ? 1 : 0;
  const dist = cv > 0 ? negativeBinomialDist(players / (cv * cv), players / (cv * cv) / (players / (cv * cv) + muTrue)) : poissonDist(muTrue);
  let s = dist.sf(reg.length - 1);
  for (let x = 0; x < reg.length; x++) if (reg[x]) s += dist.pmf(x);
  return Math.min(1, s);
}

/** Szybkie losowanie samej sumy błędów 10 graczy (suma gamma to gamma): do zadania 3. */
export function worldTotal(muTrue: number, players: number, cv: number, rng: Rng): number {
  const shape = cv > 0 ? players / (cv * cv) : 0;
  const lam = muTrue * (cv > 0 ? sampleStandardGamma(rng, shape) / shape : 1);
  return lam > 0 ? samplePoisson(rng, lam) : 0;
}

/**
 * Odsetek fałszywych alarmów (świat bez zmiany) dla każdego zróżnicowania z CV_VALUES: BREAK_WORLDS światów na ustawienie,
 * suma błędów losowana wprost z rozkładu sumy.
 */
export function cvRates(rng: Rng, worlds = BREAK_WORLDS): number[] {
  const reg = rejectRegion(EXPECTED, 'two');
  return CV_VALUES.map((cv) => {
    let hits = 0;
    for (let w = 0; w < worlds; w++) if (rejected(reg, worldTotal(EXPECTED, PLAYERS, cv, rng))) hits++;
    return hits / worlds;
  });
}
