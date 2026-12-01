/**
 * Lekcja 8.C1 „Test t dla par” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: ta sama tabela 12 graczy Areny co w 8.C0 (tryb dokładny, liczby nie zależą od ziarna).
 * Od ziarna zależą tylko odpowiedniki symulacyjne (odwracanie znaków, bootstrap) i światy pułapek / zadań.
 */
import { pairedTTest, signFlipTest, type TestResult } from '../../stats/htest';
import { tQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

export const BUILDS = ['1.4', '1.5'] as const;
export const BEFORE = [16.2, 17.0, 17.8, 18.5, 19.4, 20.1, 20.6, 21.3, 22.4, 23.5, 24.6, 25.8];
export const DIFFS = [-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, 0.4, -1.5, -0.9, -1.0];
export const AFTER = BEFORE.map((b, i) => Math.round((b + DIFFS[i]) * 10) / 10);
export const N = BEFORE.length;
export const LEVEL = 0.95;
export const ALPHA = 0.05;
export const RESAMPLES = 10_000;
export const BOOT_RESAMPLES = 100_000;
/** Oś wartości górnego pasa i oś różnic (ms). */
export const VALUE_DOMAIN: [number, number] = [14, 27];
export const DIFF_DOMAIN: [number, number] = [-2.5, 1];

export interface Data {
  before: number[];
  after: number[];
}

export const lessonData = (): Data => ({ before: [...BEFORE], after: [...AFTER] });
/** Test karty: t dla par, różnice po − przed. */
export const pairedT = (d: Data): TestResult => pairedTTest(d.before, d.after);
export const diffsOf = (d: Data): number[] => d.after.map((a, i) => a - d.before[i]);

export function meanOf(xs: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
}

/** Odchylenie standardowe z dzielnikiem (liczba − ddof). */
export function sdOf(xs: ArrayLike<number>, ddof: number): number {
  const m = meanOf(xs);
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return Math.sqrt(ss / (xs.length - ddof));
}

/** Szybkie t dla jednej próby (różnic) względem 0. */
export function tOf(xs: ArrayLike<number>, n = xs.length): number {
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  return m / Math.sqrt(ss / (n - 1) / n);
}

const CRIT = new Map<number, number>();
/** Granica dwustronna rozkładu t (5%) dla całkowitych stopni swobody (pamięć podręczna — tysiące światów). */
export function criticalT(df: number): number {
  let c = CRIT.get(df);
  if (c === undefined) {
    c = tQuantile(1 - ALPHA / 2, df);
    CRIT.set(df, c);
  }
  return c;
}
export const alarm = (xs: ArrayLike<number>, n = xs.length): boolean => Math.abs(tOf(xs, n)) > criticalT(n - 1);

/** Jedno losowe odwrócenie znaków różnic; wynik: t na odwróconych różnicach. */
export function signFlipDraw(diffs: ArrayLike<number>): (rng: Rng) => number {
  const w = new Float64Array(diffs.length);
  return (rng) => {
    for (let i = 0; i < w.length; i++) w[i] = rng.bool(0.5) ? -diffs[i] : diffs[i];
    return tOf(w);
  };
}

/** Jedno losowanie bootstrapu różnic: średnia z próby ze zwracaniem. */
export function bootMeanDraw(diffs: ArrayLike<number>): (rng: Rng) => number {
  const n = diffs.length;
  return (rng) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += diffs[rng.int(0, n - 1)];
    return s / n;
  };
}

/** Odwracanie znaków — wszystkie 2^12 układów (dokładnie, bez losowania). */
export const EXACT_FLIP = signFlipTest(DIFFS, { exact: true });
export const FLIP_LAYOUTS = 2 ** N;
export const flipExtreme = (): number => EXACT_FLIP.details!.extreme as number;

/** Kwantyle dzwonu dla wykresu kwantyl–kwantyl (pozycje Bloma: (i − 0,375) / (n + 0,25)). */
export function blomPositions(n: number): number[] {
  return Array.from({ length: n }, (_, i) => (i + 1 - 0.375) / (n + 0.25));
}

// ───────────────────────────── pułapka 1: regresja do średniej ─────────────────────────────

export const REG_PLAYERS = 200;
export const REG_PICK = 12;
export const REG_LEVEL_SD = 3;
export const REG_NOISE_SD = 1;
export const REG_BASE_MS = 20.6;

/** Jeden świat bez zmiany: 200 graczy w dwóch tygodniach; wybór 12 najwolniejszych z tygodnia 1 albo 12 losowych. */
export function regressionWorld(rng: Rng, slowest: boolean): Data {
  const w1: number[] = [];
  const w2: number[] = [];
  for (let i = 0; i < REG_PLAYERS; i++) {
    const level = REG_BASE_MS + REG_LEVEL_SD * rng.normal();
    w1.push(level + REG_NOISE_SD * rng.normal());
    w2.push(level + REG_NOISE_SD * rng.normal());
  }
  const idx = slowest ? w1.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, REG_PICK).map((p) => p[1]) : Array.from({ length: REG_PICK }, (_, i) => i);
  return { before: idx.map((i) => w1[i]), after: idx.map((i) => w2[i]) };
}

// ───────────────────────────── pułapka 2 i zadanie 3: pseudopary z sesji ─────────────────────────────

export const PS_PLAYERS = 12;
export const PS_SESSIONS = 10;
export const PS_WOBBLE_SD = 0.6;
export const PS_SESSION_SD = 1.5;
export const PS_LEVEL_SD = 3;
export const SESSION_VALUES = [1, 2, 5, 10, 20];
export const PS_THRESHOLD = 0.1;
export const PS_WORLDS = 6000;

/** Sesje 12 graczy w dwóch tygodniach (bez zmiany): [gracz][sesja] przed i po. Wahanie tygodnia wspólne dla sesji gracza. */
export function pseudoWorld(rng: Rng, sessions: number): { before: number[][]; after: number[][] } {
  const before: number[][] = [];
  const after: number[][] = [];
  for (let p = 0; p < PS_PLAYERS; p++) {
    const level = REG_BASE_MS + PS_LEVEL_SD * rng.normal();
    const w1 = level + PS_WOBBLE_SD * rng.normal();
    const w2 = level + PS_WOBBLE_SD * rng.normal();
    before.push(Array.from({ length: sessions }, () => w1 + PS_SESSION_SD * rng.normal()));
    after.push(Array.from({ length: sessions }, () => w2 + PS_SESSION_SD * rng.normal()));
  }
  return { before, after };
}

/** Różnice po graczach (średnia po − średnia przed) i „pary sesji” (k-ta po − k-ta przed). */
export function pseudoDiffs(w: { before: number[][]; after: number[][] }): { players: number[]; sessions: number[] } {
  return {
    players: w.before.map((b, p) => meanOf(w.after[p]) - meanOf(b)),
    sessions: w.before.flatMap((b, p) => b.map((x, k) => w.after[p][k] - x)),
  };
}

/**
 * Zadanie 3: odsetek fałszywych alarmów testu par „po parach sesji” dla każdej liczby sesji z SESSION_VALUES,
 * na wspólnych liczbach losowych (w każdym świecie 20 sesji na gracza, analiza bierze pierwsze k).
 */
export function sessionPairRates(rng: Rng, worlds = PS_WORLDS): number[] {
  const kMax = Math.max(...SESSION_VALUES);
  const shift = new Float64Array(PS_PLAYERS);
  const hits = SESSION_VALUES.map(() => 0);
  const crit = SESSION_VALUES.map((k) => criticalT(k * PS_PLAYERS - 1));
  // różnica dwóch niezależnych składników o odchyleniu s ma odchylenie s × pierwiastek z 2
  const wob = PS_WOBBLE_SD * Math.SQRT2;
  const ses = PS_SESSION_SD * Math.SQRT2;
  for (let w = 0; w < worlds; w++) {
    for (let p = 0; p < PS_PLAYERS; p++) shift[p] = wob * rng.normal();
    // sumy narastające: po k-tej sesji każdego gracza mamy test na pierwszych k parach sesji
    let s = 0;
    let ss = 0;
    let j = 0;
    for (let k = 1; k <= kMax; k++) {
      for (let p = 0; p < PS_PLAYERS; p++) {
        const v = shift[p] + ses * rng.normal();
        s += v;
        ss += v * v;
      }
      if (k === SESSION_VALUES[j]) {
        const n = k * PS_PLAYERS;
        const m = s / n;
        const t = m / Math.sqrt((ss - n * m * m) / (n - 1) / n);
        if (Math.abs(t) > crit[j]) hits[j]++;
        j++;
      }
    }
  }
  return hits.map((h) => h / worlds);
}

// ───────────────────────────── pułapka 3: gubienie par ─────────────────────────────

export const DROP_PLAYERS = 15;
export const DROP_SD = 0.8;
export const DROP_CUT = 1.0;

/** Zmiany 15 graczy (bez efektu); przy `drop` odchodzą ci, którym pogorszyło się o więcej niż DROP_CUT. */
export function dropoutWorld(rng: Rng, drop: boolean): { all: number[]; kept: number[] } {
  const all = Array.from({ length: DROP_PLAYERS }, () => DROP_SD * rng.normal());
  return { all, kept: drop ? all.filter((c) => c <= DROP_CUT) : all };
}
