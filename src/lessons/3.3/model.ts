/**
 * Lekcja 3.3 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: tester gra sesję za sesją; każda sesja ma tę samą szansę błędu p (kolumna tak/nie z lekcji 3.1).
 * Liczymy sesje do pierwszego błędu łącznie z sesją z błędem (od 1) — rozkład geometryczny.
 * Do k-tego błędu: suma k takich czekań — rozkład ujemny dwumianowy (liczony jako liczba sesji, nie porażek).
 *
 * Każdy tester dostaje KMAX liczb z generatora (potomek jednego strumienia env.rng); czekanie numer j to
 * geometricDist(p).quantile(u_j) — dokładnie ten sam rozkład co gra sesja po sesji, a przy zmianie p
 * (suwak) wyniki zmieniają się płynnie, bo liczby z generatora zostają te same.
 * Teoria (średnia, odchylenie, mediana, percentyle) zawsze ze wzoru — ze src/stats/dist.ts.
 */
import type { Env } from '../../engine/types';
import { geometricDist, negativeBinomialDist } from '../../stats/dist';
import { DEFAULT_TUNNEL } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Szansa błędu „zawieszenie przy teleporcie” w jednej sesji. */
export const P0 = 0.05;
/** Liczba nagrań błędu potrzebna do zgłoszenia. */
export const K0 = 3;
/** Plan „w 9 przypadkach na 10”. */
export const Q90 = 0.9;
/** Środek rozkładu (mediana) i dolny koniec pasa w zadaniu 4. */
export const Q50 = 0.5;
export const Q10 = 0.1;
/** Testerzy w krokach i w animacji kroku 1 (pięciu powoli). */
export const N_TESTERS = 500;
export const SLOW = 5;
/** Tester, którego taśmę widać od kroku 1 do kroku 5 (ostatni z pięciu). */
export const TAPE_TESTER = SLOW - 1;
/** Ile liczb z generatora dostaje każdy tester (największe k na suwaku). */
export const KMAX = 10;
/** Suwaki. */
export const P_SLIDER = { min: 0.01, max: 0.5, step: 0.01 };
export const K_SLIDER = { min: 1, max: KMAX, step: 1 };
/** Histogram w krokach: oś 1…100, koszyki co 1 do 40, dalej co 5; słupek zbiorczy „> 100”. */
export const AXIS_MAX = 100;
export const FINE_MAX = 40;
export const WIDE = 5;
/** Plan „na średnią” (krok 4, pułapka 1): budżet = średnia ze wzoru. */
export const PLAN = Math.round(1 / P0);
/** Pułapka 2: ile sesji bez błędu za testerem. */
export const STREAK = 30;
export const T2_TESTERS = 2000;

/** Piaskownica: liczby testerów (suwak logarytmiczny) i budżet. */
export const SB_TESTERS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
export const SB_BUDGET = { min: 1, max: 300, def: PLAN };

/** Zadanie 1: przycięcie przy wejściu do Tunelu (szansa ze świata) i numer wejścia. */
export const Z1_P = DEFAULT_TUNNEL.stutterChance;
export const Z1_ENTRY = 4;
/** Zadanie 2: 400 użytkowników, próby teleportu do pierwszej udanej; ukryte p i tolerancja. */
export const Z2 = { users: 400, p: 0.4, tol: 0.03, slider: { min: 0.05, max: 0.95, step: 0.01 }, fine: 15 };
/** Zadanie 4: 1000 testerów, oś 0…200 (koszyki co 5), trafienie: oba końce najwyżej 10 sesji od prawdy. */
export const Z4 = { testers: 1000, axis: 200, bin: 5, hit: 10, near: 20 };

/**
 * Ziarno domyślne, dobrane skryptem (tests/lessons/3.3.test.ts: „przebieg domyślny”): pięciu pierwszych
 * testerów kończy w najwyżej 50 sesjach, a jeden z nich w pierwszych pięciu; najwyższy słupek danych stoi
 * przy 1 (bez remisu); mediana z danych 13…16 i odsetek „≤ 20” 61…67% (wzór: 14 i 64%); tester z taśmy
 * zbiera 3 błędy w 30…110 sesjach, a pierwszy trafia po co najmniej 3.
 */
export const DEFAULT_SEED = 172;

/** Strumienie generatora. */
export const STREAM_MAIN = 0;
export const STREAM_TRAP2 = 200;
export const STREAM_TASK_FIT = 300;
export const STREAM_TASK_RANGE = 400;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'ksztalt', 'srednia', 'plan', 'ktego', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── maszyna ─────────────────────────────

/** n testerów × KMAX liczb z generatora; każdy tester to osobny potomek jednego strumienia. */
export function drawTesters(env: Env, n: number, stream: number = STREAM_MAIN): Float64Array {
  const parent = env.rng(stream);
  const u = new Float64Array(n * KMAX);
  for (let t = 0; t < n; t++) {
    const child = parent.fork();
    for (let j = 0; j < KMAX; j++) u[t * KMAX + j] = child.float();
  }
  return u;
}

export const testerCount = (u: Float64Array): number => u.length / KMAX;

/** Czekania jednego testera: sesje do 1., 2., …, k-tego błędu (każde liczone od poprzedniego błędu). */
export function waitsOf(u: Float64Array, t: number, p: number, k: number): number[] {
  const g = geometricDist(p);
  const out: number[] = [];
  for (let j = 0; j < k; j++) out.push(g.quantile(u[t * KMAX + j]));
  return out;
}

const cache = new WeakMap<Float64Array, Map<string, Int32Array>>();

/** Wynik każdego testera: liczba sesji do zebrania k błędów (suma k czekań). Wynik zapamiętany. */
export function totalsOf(u: Float64Array, p: number, k: number): Int32Array {
  let m = cache.get(u);
  if (!m) {
    m = new Map();
    cache.set(u, m);
  }
  const key = `${p}|${k}`;
  const hit = m.get(key);
  if (hit) return hit;
  const g = geometricDist(p);
  const n = testerCount(u);
  const out = new Int32Array(n);
  for (let t = 0; t < n; t++) {
    let s = 0;
    for (let j = 0; j < k; j++) s += g.quantile(u[t * KMAX + j]);
    out[t] = s;
  }
  m.set(key, out);
  return out;
}

// ───────────────────────────── teoria ─────────────────────────────

export const meanOf = (k: number, p: number): number => k / p;
export const sdOf = (k: number, p: number): number => Math.sqrt(k * (1 - p)) / p;

/** Szansa, że k błędów zbierze się w najwyżej n sesjach. */
export function cdfTrials(k: number, p: number, n: number): number {
  if (n < k) return 0;
  return k === 1 ? geometricDist(p).cdf(n) : negativeBinomialDist(k, p).cdf(n - k);
}

/** Szansa, że k-ty błąd wypadnie dokładnie w sesji n. */
export function pmfTrials(k: number, p: number, n: number): number {
  if (n < k) return 0;
  return k === 1 ? geometricDist(p).pmf(n) : negativeBinomialDist(k, p).pmf(n - k);
}

/** Najmniejsza liczba sesji, która wystarcza w ułamku q przypadków (kwantyl w konwencji „liczba sesji”). */
const qCache = new Map<string, number>();
export function quantileTrials(k: number, p: number, q: number): number {
  const key = `${k}|${p}|${q}`;
  let v = qCache.get(key);
  if (v === undefined) {
    v = k === 1 ? geometricDist(p).quantile(q) : negativeBinomialDist(k, p).quantile(q) + k;
    if (qCache.size > 2000) qCache.clear();
    qCache.set(key, v);
  }
  return v;
}

/** Zaokrąglenie „połówka w górę” odporne na zapis binarny (0,045125 → 0,0451; 22,55 → 22,6 przy d = 1). */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return Math.round(x * f * (1 + 1e-12)) / f;
}

// ───────────────────────────── koszyki histogramu ─────────────────────────────

export interface Bins {
  lo: number[];
  hi: number[];
  /** Ostatnia wartość na osi; większe trafiają do słupka zbiorczego. */
  max: number;
  /** Szerokość słupka zbiorczego w jednostkach wartości (do rysowania i wysokości). */
  overW: number;
}

/** Koszyki kroków: 1…40 po jednej wartości, 41…100 po pięć. */
export function stepBins(): Bins {
  const lo: number[] = [];
  const hi: number[] = [];
  for (let v = 1; v <= FINE_MAX; v++) {
    lo.push(v);
    hi.push(v);
  }
  for (let v = FINE_MAX + 1; v <= AXIS_MAX; v += WIDE) {
    lo.push(v);
    hi.push(v + WIDE - 1);
  }
  return { lo, hi, max: AXIS_MAX, overW: WIDE };
}

/** Równe koszyki szerokości w od 1 do max (max podzielne przez w). */
export function evenBins(max: number, w: number): Bins {
  const lo: number[] = [];
  const hi: number[] = [];
  for (let v = 1; v <= max; v += w) {
    lo.push(v);
    hi.push(v + w - 1);
  }
  return { lo, hi, max, overW: Math.max(w, max / 20) };
}

/** Zliczenia w koszykach i w słupku zbiorczym. Wartości poniżej 1 pomijane. */
export function countBins(values: ArrayLike<number>, b: Bins): { counts: number[]; over: number } {
  const counts = b.lo.map(() => 0);
  let over = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v < 1) continue;
    if (v > b.max) {
      over++;
      continue;
    }
    // koszyki rosną, więc szukanie binarne
    let a = 0;
    let z = b.lo.length - 1;
    while (a < z) {
      const m = (a + z + 1) >> 1;
      if (b.lo[m] <= v) a = m;
      else z = m - 1;
    }
    counts[a]++;
  }
  return { counts, over };
}

const expCache = new Map<string, { counts: number[]; over: number }>();

/** Oczekiwane zliczenia ze wzoru (n testerów): w koszykach i w słupku zbiorczym. Wynik zapamiętany. */
export function expectedBins(n: number, k: number, p: number, b: Bins): { counts: number[]; over: number } {
  const key = `${n}|${k}|${p}|${b.max}|${b.lo.length}|${b.overW}`;
  const hit = expCache.get(key);
  if (hit) return hit;
  const d = k === 1 ? geometricDist(p) : negativeBinomialDist(k, p);
  const cdf = (m: number): number => (m < k ? 0 : d.cdf(k === 1 ? m : m - k));
  const edges = [cdf(b.lo[0] - 1), ...b.hi.map(cdf)];
  const out = { counts: b.lo.map((_, i) => n * (edges[i + 1] - edges[i])), over: n * (1 - edges[edges.length - 1]) };
  if (expCache.size > 500) expCache.clear();
  expCache.set(key, out);
  return out;
}

/** Ile wyników jest nie większych niż n. */
export function countAtMost(values: ArrayLike<number>, n: number): number {
  let c = 0;
  for (let i = 0; i < values.length; i++) if (values[i] <= n) c++;
  return c;
}

/** Najmniejszy zakres osi w piaskownicy: 50 · 2^j ≥ kwantyl 0,97 (koszyki po 2^j). */
export function sandboxAxis(k: number, p: number): { max: number; w: number } {
  const need = quantileTrials(k, p, 0.97);
  let w = 1;
  while (50 * w < need && w < 128) w *= 2;
  return { max: 50 * w, w };
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1: szansa, że pierwsze przycięcie trafi się dopiero przy wejściu numer Z1_ENTRY. */
export const Z1_ANSWER = (1 - Z1_P) ** (Z1_ENTRY - 1) * Z1_P;

/** Zadanie 2: próby teleportu do pierwszej udanej u każdego użytkownika (ukryte p = Z2.p). */
export function drawTeleports(env: Env): Int32Array {
  const parent = env.rng(STREAM_TASK_FIT);
  const g = geometricDist(Z2.p);
  const out = new Int32Array(Z2.users);
  for (let i = 0; i < Z2.users; i++) out[i] = g.quantile(parent.fork().float());
  return out;
}

/** Wartość suwaka na siatce co 0,01. */
export const onGrid = (p: number): number => Math.round(p * 100) / 100;

/** Warunek zadania 2: |p − 1 / średnia z danych| ≤ tolerancja (na setnych, bez błędów zaokrągleń). */
export function z2Fits(p: number, dataMean: number): boolean {
  return Math.abs(onGrid(p) - 1 / dataMean) <= Z2.tol + 1e-9;
}
