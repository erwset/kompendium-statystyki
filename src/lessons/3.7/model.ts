/**
 * Lekcja 3.7 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Maszyna: awatar startuje w losowym z sześciu punktów `SPAWN_POINTS` (src/world). Liczba u z generatora
 * spada na pasek 0…1 podzielony na sześć równych odcinków (`cumulative` + `pickCategory` ze src/world/util);
 * odcinek wskazuje punkt, punkt — strefę. Dzień = 120 startów; liczby startów w pięciu strefach to jedno
 * losowanie z rozkładu wielomianowego. Kroki: 1000 dni, każdy dzień z potomka jednego strumienia.
 * Piaskownica, pułapki i zadania losują dni od razu wektorem liczb (`multinomialDist` ze src/stats/dist.ts).
 * Rachunki bez losowania: n × szansa, pierwiastek z (n × szansa × (1 − szansa)), ogony dwumianowe.
 */
import type { Env } from '../../engine/types';
import { mean, pearson, sdPopulation } from '../../stats/describe';
import { binomialPmf, binomialSf, multinomialDist } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { SPAWN_POINTS, ZONES, cumulative, pickCategory, spawnChance, type ZoneId } from '../../world';

// ───────────────────────────── strefy ─────────────────────────────

/** Pięć stref z punktami startu, w kolejności z pytania lekcji. */
export const ZONE_IDS: ZoneId[] = ['hol', 'galeria', 'taras', 'warsztat', 'arena'];
export const K = ZONE_IDS.length;
export const ZONE_NAMES: string[] = ZONE_IDS.map((id) => ZONES.find((z) => z.id === id)!.name);
export const HOL = 0;
export const TARAS = 2;
export const ARENA = 4;
/** Punkty startu w strefach (Hol 2, reszta po 1) i ich liczba. */
export const POINTS_IN: number[] = ZONE_IDS.map((z) => spawnChance(z).matching);
export const N_POINTS = SPAWN_POINTS.length;
/** Szanse stref: liczba punktów w strefie / liczba wszystkich punktów. */
export const PROBS: number[] = ZONE_IDS.map((z) => spawnChance(z).chance);
/** Strefa każdego z sześciu punktów (indeks w ZONE_IDS). */
export const POINT_ZONE: number[] = SPAWN_POINTS.map((p) => ZONE_IDS.indexOf(p.zone));
if (POINT_ZONE.some((z) => z < 0) || POINTS_IN.reduce((a, b) => a + b, 0) !== N_POINTS) {
  throw new Error('Lekcja 3.7: punkty startu leżą poza pięcioma strefami lekcji.');
}

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Startów w dniu i liczba dni w krokach. */
export const N_DAY = 120;
export const DAYS = 1000;
/** Wczorajsze liczby z pytania (Hol, Galeria, Taras, Warsztat, Arena). */
export const YESTERDAY = [52, 14, 21, 18, 15];
if (YESTERDAY.reduce((a, b) => a + b, 0) !== N_DAY) throw new Error('Lekcja 3.7: wczorajsze liczby nie sumują się do liczby startów.');
/** Próg „za daleko”: tyle odchyleń od średniej. */
export const SD_K = 2;
/** Wspólna oś histogramów: 0…70 startów. */
export const AXIS_MAX = 70;
/** Krok 4: mały zestaw — 6 awatarów, 2 w Holu, po 1 w pozostałych. */
export const SMALL = [2, 1, 1, 1, 1];
export const SMALL_N = SMALL.reduce((a, b) => a + b, 0);
/** Krok 4: ile kolejek pokazać na scenie. */
export const PERMS_SHOWN = 24;
/** Drganie punktów na wykresie rozrzutu (± tyle startów). */
export const JITTER = 0.3;
/** Pułapka 1: dni z Holem co najmniej tyle. */
export const TRAP_HOL_MIN = 48;
/** Pułapka 1: pula dni, z której wybieramy dni z dużym Holem. */
export const TRAP_POOL = 4000;
/** Pułapka 2: dni w jednej porcji akcji i najwięcej porcji. */
export const TRAP_DAYS = 100;
export const TRAP_MAX_ROUNDS = 20;
/** Piaskownica. */
export const SB_N = [10, 20, 50, 120, 200, 500, 1000, 2000];
export const SB_DAYS = [100, 200, 500, 1000, 2000];
export const SB_SHARE = { min: 0, max: 0.8, step: 0.01 };
/** Zadanie 1: odchylenie liczby startów na Tarasie przy 300 startach. */
export const Z1 = { n: 300, zone: TARAS };
/** Zadanie 2: sampler po zmianie kodu — 600 startów, udział Holu 0,40; warunek ±0,02; suwak 0…0,8 co 0,01. */
export const Z2 = { n: 600, share: 0.4, tol: 0.02, start: 0.2 };
/** Zadanie 4: 1000 zwyczajnych dni; werdykt „trafione” dla 110…210. */
export const Z4 = { days: 1000, lo: 110, hi: 210 };

/**
 * Ziarno domyślne, dobrane skryptem (tests/lessons/3.7.test.ts: „przebieg domyślny”): w dniu 1 Hol 37–44 startów i żadna
 * strefa poza ±2 odchylenia, korelacja Hol–Arena z 1000 dni od −0,35 do −0,29, dni z którąkolwiek strefą poza ±2: 145–180,
 * pierwszy awatar startuje w Holu.
 */
export const DEFAULT_SEED = 14;

/** Strumienie generatora. */
export const STREAM_MAIN = 0;
export const STREAM_JITTER = 1;
export const STREAM_TRAP_SELECT = 10;
export const STREAM_TRAP_MANY = 11;
export const STREAM_SB = 20;
export const STREAM_TASK_FIT = 30;
export const STREAM_TASK_DAYS = 31;

/** Kolejność kroków (id). Teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['maszyna', 'strefy', 'powiazanie', 'zestaw', 'odpowiedz', 'gdzie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

/** Szanse sześciu punktów, gdy Hol ma udział `holShare`, a reszta stref dzieli się po równo. */
export function zoneShares(holShare: number): number[] {
  return ZONE_IDS.map((_, z) => (z === HOL ? holShare : (1 - holShare) / (K - 1)));
}
export const pointShares = (zs: number[]): number[] => SPAWN_POINTS.map((_, i) => zs[POINT_ZONE[i]] / POINTS_IN[POINT_ZONE[i]]);
export const CUM = cumulative(pointShares(PROBS));

/** Dni: liczby startów w strefach, płasko (dzień d, strefa z → d × K + z). */
export interface World {
  days: number;
  n: number;
  counts: Int16Array;
  /** Dzień 1: liczby u z generatora — pozycje wskaźnika na pasku, kolejno. */
  first: Float64Array;
}

/** Punkt startu (0…5) dla liczby u. */
export const pointOf = (u: number): number => pickCategory(u, CUM);

/** Kroki: każdy dzień z potomka strumienia, start po starcie (maszyna z paskiem). */
export function drawWorld(env: Env, days = DAYS, n = N_DAY, stream = STREAM_MAIN): World {
  const parent = env.rng(stream);
  const counts = new Int16Array(days * K);
  const first = new Float64Array(n);
  for (let d = 0; d < days; d++) {
    const r = parent.fork();
    for (let i = 0; i < n; i++) {
      const u = r.float();
      if (d === 0) first[i] = u;
      counts[d * K + POINT_ZONE[pointOf(u)]]++;
    }
  }
  return { days, n, counts, first };
}

/** Dni losowane od razu wektorem (rozkład wielomianowy) — piaskownica, pułapki, zadania. */
export function drawDays(parent: Rng, days: number, n: number, probs: number[]): Int32Array {
  const dist = multinomialDist(n, probs);
  const out = new Int32Array(days * K);
  for (let d = 0; d < days; d++) {
    const c = dist.sample(parent.fork());
    for (let z = 0; z < K; z++) out[d * K + z] = c[z];
  }
  return out;
}

/** Liczby startów w strefie z w kolejnych dniach (pierwsze `upto`). */
export function zoneSeries(counts: ArrayLike<number>, z: number, upto = Math.floor(counts.length / K)): number[] {
  const out: number[] = [];
  for (let d = 0; d < upto; d++) out.push(counts[d * K + z]);
  return out;
}

/** Wektor jednego dnia. */
export const dayVector = (counts: ArrayLike<number>, d: number): number[] => Array.from({ length: K }, (_, z) => counts[d * K + z]);

/** Liczby stref po pierwszych k startach dnia 1. */
export function firstCounts(w: World, k: number): number[] {
  const c = new Array(K).fill(0);
  for (let i = 0; i < Math.min(k, w.n); i++) c[POINT_ZONE[pointOf(w.first[i])]]++;
  return c;
}

/** Drganie punktów wykresu rozrzutu: dwie liczby z −JITTER…JITTER na dzień. */
export function drawJitter(env: Env, days = DAYS): Float64Array {
  const r = env.rng(STREAM_JITTER).fork();
  const out = new Float64Array(days * 2);
  for (let i = 0; i < out.length; i++) out[i] = (2 * r.float() - 1) * JITTER;
  return out;
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

export const meanOf = (n: number, p: number): number => n * p;
export const sdOf = (n: number, p: number): number => Math.sqrt(n * p * (1 - p));
/** Korelacja liczb w dwóch kategoriach: −pierwiastek z ((pi × pj) / ((1 − pi) × (1 − pj))). */
export function corrOf(pi: number, pj: number): number {
  const den = (1 - pi) * (1 - pj);
  return den > 0 ? -Math.sqrt((pi * pj) / den) : 0;
}
/** Czy x leży dalej niż SD_K odchyleń od średniej (ściśle). Przy odchyleniu 0 — nigdy. */
export function outside(x: number, n: number, p: number): boolean {
  const m = n * p;
  const v = n * p * (1 - p);
  return v > 1e-12 && (x - m) * (x - m) > SD_K * SD_K * v + 1e-9;
}
/** Szansa, że jedna strefa wyjdzie poza ±SD_K odchyleń (ogony dwumianowe). */
export function outsideChance(n: number, p: number): number {
  let s = 0;
  for (let x = 0; x <= n; x++) if (outside(x, n, p)) s += binomialPmf(x, n, p);
  return s;
}
/**
 * Szansa, że w dniu KTÓRAKOLWIEK z pięciu stref wyjdzie poza ±SD_K odchyleń, gdy Hol ma udział `hol`,
 * a cztery pozostałe strefy po (1 − hol) / 4. Rachunek dokładny, bez losowania: Hol dwumianowy, a reszta
 * startów dzieli się na cztery strefy kolejnymi losowaniami dwumianowymi (1/4, potem 1/3 reszty, potem 1/2).
 * P(żadna poza) = suma po h w paśmie Holu: P(Hol = h) × P(wszystkie cztery w paśmie | zostało n − h).
 */
export function anyOutsideChance(n: number, hol: number): number {
  const po = (1 - hol) / (K - 1);
  const inO = (x: number): boolean => !outside(x, n, po);
  const pmfRow = (r: number, p: number): number[] => Array.from({ length: r + 1 }, (_, k) => binomialPmf(k, r, p));
  // g3[r]: dwie ostatnie strefy w paśmie, gdy zostało r startów (połowa na połowę)
  const g3 = Array.from({ length: n + 1 }, (_, r) => {
    const row = pmfRow(r, 0.5);
    let s = 0;
    for (let c = 0; c <= r; c++) if (inO(c) && inO(r - c)) s += row[c];
    return s;
  });
  const g2 = Array.from({ length: n + 1 }, (_, r) => {
    const row = pmfRow(r, 1 / 3);
    let s = 0;
    for (let b = 0; b <= r; b++) if (inO(b)) s += row[b] * g3[r - b];
    return s;
  });
  const g1 = (m: number): number => {
    const row = pmfRow(m, 1 / 4);
    let s = 0;
    for (let a = 0; a <= m; a++) if (inO(a)) s += row[a] * g2[m - a];
    return s;
  };
  let none = 0;
  for (let h = 0; h <= n; h++) if (!outside(h, n, hol)) none += binomialPmf(h, n, hol) * g1(n - h);
  return 1 - none;
}
/** Szansa co najmniej k startów w strefie. */
export const atLeast = (k: number, n: number, p: number): number => (k <= 0 ? 1 : binomialSf(k - 1, n, p));
export function factorial(n: number): number {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
}
/** Liczba ułożeń zestawu: n! / (iloczyn silni liczb w kategoriach). */
export const arrangements = (c: number[]): number => factorial(c.reduce((a, b) => a + b, 0)) / c.reduce((a, x) => a * factorial(x), 1);

/** Kolejne różne kolejki zestawu (strefy awatarów po kolei), od najmniejszej w porządku stref; najwyżej `limit`. */
export function orderings(c: number[], limit: number): number[][] {
  const a: number[] = [];
  c.forEach((x, z) => {
    for (let i = 0; i < x; i++) a.push(z);
  });
  const out: number[][] = [];
  for (;;) {
    out.push([...a]);
    if (out.length >= limit) return out;
    let i = a.length - 2;
    while (i >= 0 && a[i] >= a[i + 1]) i--;
    if (i < 0) return out;
    let j = a.length - 1;
    while (a[j] <= a[i]) j--;
    [a[i], a[j]] = [a[j], a[i]];
    for (let l = i + 1, r = a.length - 1; l < r; l++, r--) [a[l], a[r]] = [a[r], a[l]];
  }
}

// ───────────────────────────── z danych ─────────────────────────────

export interface ZoneStats {
  mean: number;
  sd: number;
}
const statsCache = new WeakMap<object, Map<string, ZoneStats[]>>();
/** Średnia i odchylenie (dzielone przez liczbę dni) w każdej strefie z pierwszych `upto` dni. */
export function zoneStats(counts: ArrayLike<number>, upto = Math.floor(counts.length / K)): ZoneStats[] {
  let m = statsCache.get(counts as object);
  if (!m) statsCache.set(counts as object, (m = new Map()));
  const key = String(upto);
  let s = m.get(key);
  if (!s) {
    s = ZONE_IDS.map((_, z) => {
      const xs = zoneSeries(counts, z, upto);
      return xs.length > 0 ? { mean: mean(xs), sd: sdPopulation(xs) } : { mean: 0, sd: 0 };
    });
    m.set(key, s);
  }
  return s;
}
/** Korelacja Hol–Arena z danych (NaN, gdy któraś strefa się nie zmienia). */
export function dataCorr(counts: ArrayLike<number>, a = HOL, b = ARENA, upto = Math.floor(counts.length / K)): number {
  if (upto < 2) return NaN;
  return pearson(zoneSeries(counts, a, upto), zoneSeries(counts, b, upto));
}
/** Kowariancja (dzielona przez liczbę dni) dwóch stref. */
export function dataCov(counts: ArrayLike<number>, a = HOL, b = ARENA): number {
  const xs = zoneSeries(counts, a);
  const ys = zoneSeries(counts, b);
  const mx = mean(xs);
  const my = mean(ys);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i] - mx) * (ys[i] - my);
  return s / xs.length;
}
/** Strefy dnia d, które wychodzą poza ±SD_K odchyleń. */
export function outsideZones(counts: ArrayLike<number>, d: number, n: number, probs: number[]): number[] {
  const out: number[] = [];
  for (let z = 0; z < K; z++) if (outside(counts[d * K + z], n, probs[z])) out.push(z);
  return out;
}
/** Liczba dni (z pierwszych `upto`), w których którakolwiek strefa wychodzi poza ±SD_K odchyleń. */
export function daysAnyOutside(counts: ArrayLike<number>, n: number, probs: number[], upto = Math.floor(counts.length / K)): number {
  let s = 0;
  for (let d = 0; d < upto; d++) if (outsideZones(counts, d, n, probs).length > 0) s++;
  return s;
}
/** Liczba dni, w których strefa z wychodzi poza ±SD_K odchyleń. */
export function daysZoneOutside(counts: ArrayLike<number>, z: number, n: number, p: number, upto = Math.floor(counts.length / K)): number {
  let s = 0;
  for (let d = 0; d < upto; d++) if (outside(counts[d * K + z], n, p)) s++;
  return s;
}

/** Zaokrąglenie „połówka w górę” odporne na zapis binarny. */
export function round(x: number, d: number): number {
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
}

// ───────────────────────────── stałe liczone ─────────────────────────────

export const MEANS = PROBS.map((p) => meanOf(N_DAY, p));
export const SDS = PROBS.map((p) => sdOf(N_DAY, p));
export const CORR = corrOf(PROBS[HOL], PROBS[ARENA]);
export const Z_YESTERDAY = YESTERDAY.map((x, z) => (x - MEANS[z]) / SDS[z]);
export const P_HOL_YESTERDAY = atLeast(YESTERDAY[HOL], N_DAY, PROBS[HOL]);
export const P_OUT_ZONE = PROBS.map((p) => outsideChance(N_DAY, p));
/** Dzień z którąkolwiek strefą poza ±2 odchylenia — rachunek dokładny (ok. 0,16). */
export const P_ANY_OUT = anyOutsideChance(N_DAY, PROBS[HOL]);
/** Pułapka 1: szansa dnia z Holem ≥ TRAP_HOL_MIN. */
export const P_HOL_TRAP = atLeast(TRAP_HOL_MIN, N_DAY, PROBS[HOL]);
export const SMALL_ARR = arrangements(SMALL);
export const SMALL_PMF = multinomialDist(SMALL_N, PROBS).pmf(SMALL);
/** Zadanie 1. */
export const Z1_P = PROBS[Z1.zone];
export const Z1_VAR = Z1.n * Z1_P * (1 - Z1_P);
export const Z1_ANSWER = Math.sqrt(Z1_VAR);
/** Zadanie 2: warunek na siatce suwaka (co 0,01) — na liczbach całkowitych: |600 × j / 100 − Hol| ≤ 600 × 0,02. */
export function z2Fits(share: number, hol: number): boolean {
  const j = Math.round(share * 100);
  return Math.abs(j * Z2.n - 100 * hol) <= Math.round(Z2.tol * 100 * Z2.n);
}
