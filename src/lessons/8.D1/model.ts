/**
 * Lekcja 8.D1 „Analiza wariancji jednoczynnikowa” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: tryb dokładny — 4 buildy × 10 sesji Areny (średni sprzęt), stała tabela wspólna z 8.D4. Od ziarna zależą
 * tylko tasowania (krok symulacji), piaskownica i światy w pułapkach / zadaniu 3.
 */
import { oneWayAnova, type TestResult } from '../../stats/htest';
import { fQuantile, normalQuantile, tQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { fmtP } from '../../engine/format';

export const BUILDS = ['1.4', '1.5', '1.6', '1.7'] as const;
/** Podpisy torów na scenie (słowo „build” przed numerem — numer wersji, nie ułamek). */
export const BUILD_LABELS = BUILDS.map((b) => `build ${b}`);
/** 40 sesji: średni czas klatki sesji (ms), po 10 na build (ta sama tabela w 8.D4). */
export const GROUPS: ReadonlyArray<readonly number[]> = [
  [19.4, 19.6, 22.3, 19.3, 19.3, 21.4, 21.0, 19.9, 20.5, 17.3],
  [19.0, 20.0, 20.6, 18.1, 18.2, 20.1, 16.5, 20.3, 18.0, 19.2],
  [21.9, 21.6, 22.4, 20.5, 19.6, 23.1, 20.4, 21.9, 22.4, 18.2],
  [21.5, 18.9, 21.2, 20.6, 18.5, 20.3, 20.9, 19.2, 22.7, 18.2],
];
export const ALPHA = 0.05;
export const RESAMPLES = 9_999;
export const STREAM_DATA = 1;
/** Zakres osi czasu klatki w krokach (ms). */
export const DOMAIN: [number, number] = [16, 24];

export interface Data {
  groups: number[][];
}

export const lessonData = (): Data => ({ groups: GROUPS.map((g) => [...g]) });
export const anova = (d: Data): TestResult => oneWayAnova(d.groups);

export const meanOf = (xs: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  return m / xs.length;
};

/** Rozkład rozrzutu na części: średnie, sumy kwadratów (także wewnątrz każdej grupy osobno), stopnie swobody. */
export interface Parts {
  grand: number;
  means: number[];
  sizes: number[];
  total: number;
  between: number;
  within: number;
  withinByGroup: number[];
  /** Suma (średnia grupy − średnia ogólna)² — bez mnożenia przez liczebność. */
  meanDevSq: number;
  dfBetween: number;
  dfWithin: number;
  msBetween: number;
  msWithin: number;
  F: number;
}

export function parts(groups: ReadonlyArray<ArrayLike<number>>): Parts {
  let n = 0;
  let sum = 0;
  for (const g of groups) for (let i = 0; i < g.length; i++) (sum += g[i]), n++;
  const grand = sum / n;
  const means = groups.map(meanOf);
  const sizes = groups.map((g) => g.length);
  let total = 0;
  for (const g of groups) for (let i = 0; i < g.length; i++) total += (g[i] - grand) ** 2;
  const withinByGroup = groups.map((g, j) => {
    let s = 0;
    for (let i = 0; i < g.length; i++) s += (g[i] - means[j]) ** 2;
    return s;
  });
  const within = withinByGroup.reduce((a, b) => a + b, 0);
  const meanDevSq = means.reduce((a, m) => a + (m - grand) ** 2, 0);
  const between = means.reduce((a, m, j) => a + sizes[j] * (m - grand) ** 2, 0);
  const dfBetween = groups.length - 1;
  const dfWithin = n - groups.length;
  const msBetween = between / dfBetween;
  const msWithin = within / dfWithin;
  return { grand, means, sizes, total, between, within, withinByGroup, meanDevSq, dfBetween, dfWithin, msBetween, msWithin, F: msBetween / msWithin };
}

/** F na gotowych tablicach (tysiące razy w tasowaniach i światach). */
export function fastF(groups: ReadonlyArray<ArrayLike<number>>): number {
  let n = 0;
  let grand = 0;
  for (const g of groups) {
    for (let i = 0; i < g.length; i++) grand += g[i];
    n += g.length;
  }
  grand /= n;
  let between = 0;
  let within = 0;
  for (const g of groups) {
    const m = meanOf(g);
    between += g.length * (m - grand) ** 2;
    for (let i = 0; i < g.length; i++) within += (g[i] - m) ** 2;
  }
  return between / (groups.length - 1) / (within / (n - groups.length));
}

/** Jedno tasowanie: wszystkie sesje losowo między grupami (liczebności zostają), F od nowa. */
export function shuffleDraw(groups: ReadonlyArray<ArrayLike<number>>): (rng: Rng) => number {
  const sizes = groups.map((g) => g.length);
  const pool = Float64Array.from(groups.flatMap((g) => Array.from(g)));
  const views: Float64Array[] = [];
  let o = 0;
  for (const s of sizes) (views.push(pool.subarray(o, o + s)), (o += s));
  return (rng) => {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = pool[i];
      pool[i] = pool[j];
      pool[j] = t;
    }
    return fastF(views);
  };
}

/** Wartość oczekiwana F w świecie bez efektu: stopnie wewnątrz / (stopnie wewnątrz − 2). */
export const expectedNullF = (dfWithin: number): number => dfWithin / (dfWithin - 2);

const F_CRIT = new Map<string, number>();
export function fCrit(df1: number, df2: number): number {
  const key = `${df1}/${df2}`;
  let c = F_CRIT.get(key);
  if (c === undefined) (c = fQuantile(1 - ALPHA, df1, df2)), F_CRIT.set(key, c);
  return c;
}
const T_CRIT = new Map<number, number>();
export function tCrit(df: number): number {
  let c = T_CRIT.get(df);
  if (c === undefined) (c = tQuantile(1 - ALPHA / 2, df)), T_CRIT.set(df, c);
  return c;
}

function mv(g: ArrayLike<number>): [number, number] {
  const m = meanOf(g);
  let ss = 0;
  for (let i = 0; i < g.length; i++) ss += (g[i] - m) ** 2;
  return [m, ss / (g.length - 1)];
}

/** Czy choć jeden test t Studenta dla pary grup (każda para osobno, wariancja łączna z tych dwóch) daje p < 5%. */
export function anyPairAlarm(groups: ReadonlyArray<ArrayLike<number>>): boolean {
  const s = groups.map(mv);
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const ni = groups[i].length;
      const nj = groups[j].length;
      const sp2 = ((ni - 1) * s[i][1] + (nj - 1) * s[j][1]) / (ni + nj - 2);
      const t = (s[j][0] - s[i][0]) / Math.sqrt(sp2 * (1 / ni + 1 / nj));
      if (Math.abs(t) > tCrit(ni + nj - 2)) return true;
    }
  }
  return false;
}

export const anovaAlarm = (groups: ReadonlyArray<ArrayLike<number>>): boolean => {
  const n = groups.reduce((a, g) => a + g.length, 0);
  return fastF(groups) > fCrit(groups.length - 1, n - groups.length);
};

export const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtP(p)}`);

export const pairsOf = (k: number): number => (k * (k - 1)) / 2;

/** Szum standaryzowany: dzwon albo przesunięty log-normalny o średniej 0 i odchyleniu 1 (długi prawy ogon). */
export function shapedNoise(z: number, tail: boolean, sigma = 0.8): number {
  if (!tail) return z;
  const mu = Math.exp((sigma * sigma) / 2);
  const s = Math.sqrt((Math.exp(sigma * sigma) - 1) * Math.exp(sigma * sigma));
  return (Math.exp(sigma * z) - mu) / s;
}

// ───────────── pułapka 2: wiele testów t w świecie bez efektu ─────────────

export const T2_SESSIONS = 10;
export const T2_SD = 1.4;
export const T2_GROUPS = [4, 8];
export const T2_WORLDS = 1000;

export function nullGroups(k: number, n: number, sd: number, rng: Rng, mean = 20): number[][] {
  return Array.from({ length: k }, () => Array.from({ length: n }, () => mean + sd * rng.normal()));
}

// ───────────── zadanie 3: różne rozrzuty i liczebności ─────────────

export const Z3_BIG = 15;
export const Z3_BIG_GROUPS = 3;
export const Z3_SMALL = 5;
export const Z3_SD = 1.5;
export const Z3_SMALL_SD = [1.5, 2, 3, 4, 6];
export const Z3_WORLDS = 4000;
export const Z3_THRESHOLD = 0.12;
export const STREAM_Z3 = 21;

/** Odsetek alarmów analizy wariancji dla każdego odchylenia małej grupy — wspólne liczby losowe. */
export function unequalSpreadRates(rng: Rng, worlds = Z3_WORLDS): number[] {
  const big = Array.from({ length: Z3_BIG_GROUPS }, () => new Float64Array(Z3_BIG));
  const z = new Float64Array(Z3_SMALL);
  const small = new Float64Array(Z3_SMALL);
  const groups: Float64Array[] = [...big, small];
  const crit = fCrit(Z3_BIG_GROUPS, Z3_BIG_GROUPS * Z3_BIG + Z3_SMALL - Z3_BIG_GROUPS - 1);
  const hits = Z3_SMALL_SD.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    for (const g of big) for (let i = 0; i < Z3_BIG; i++) g[i] = Z3_SD * rng.normal();
    for (let i = 0; i < Z3_SMALL; i++) z[i] = rng.normal();
    Z3_SMALL_SD.forEach((sd, k) => {
      for (let i = 0; i < Z3_SMALL; i++) small[i] = sd * z[i];
      if (fastF(groups) > crit) hits[k]++;
    });
  }
  return hits.map((h) => h / worlds);
}

// ───────────── pułapka 3: te same średnie, różna liczba sesji ─────────────

export const T3_SD = 1.4;
export const T3_N = [4, 6, 10, 20, 40];

/** Grupy o średnich buildów z lekcji i odchyleniu dokładnie T3_SD (dzielnik n − 1); kształt — kwantyle dzwonu. */
export function fixedMeanGroups(n: number): number[][] {
  const z = Array.from({ length: n }, (_, i) => normalQuantile((i + 0.5) / n));
  const m = meanOf(z);
  const s = Math.sqrt(z.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1));
  const means = GROUPS.map(meanOf);
  return means.map((mu) => z.map((v) => mu + (T3_SD * (v - m)) / s));
}

// ───────────── zadanie 4: build 1.6 przesunięty do średniej ogólnej ─────────────

export const Z4_BUILD = 2;
/** Przesunięcie wszystkich sesji buildu 1.6 tak, by jego średnia stanęła w średniej ogólnej z kroków. */
export function shiftedGroups(): number[][] {
  const p = parts(GROUPS);
  const shift = p.grand - p.means[Z4_BUILD];
  return GROUPS.map((g, j) => (j === Z4_BUILD ? g.map((v) => v + shift) : [...g]));
}
