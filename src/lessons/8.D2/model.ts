/**
 * Lekcja 8.D2 „Analiza wariancji Welcha” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: trzy buildy Areny (średni sprzęt), sesje z drawSessionFrames i liniowo przeskalowane w każdej grupie do dokładnych
 * liczb ze specyfikacji — od ziarna zależy tylko układ klocków, nie liczby kroków.
 * Światy bez efektu (odsetki fałszywych alarmów): szybki rachunek zwykłej analizy wariancji, Welcha i testu Levene’a
 * na surowych liczbach, bez klas i bez alokacji w pętli.
 */
import { fQuantile, fSf, tQuantile } from '../../stats/dist';
import { welchAnova, type TestResult } from '../../stats/htest';
import { Rng } from '../../stats/rng';
import { drawSessionFrames } from '../../world';

export const BUILDS = ['1.5', '1.6', '1.7-beta'] as const;
export const SIZES: readonly number[] = [20, 20, 6];
export const MEANS: readonly number[] = [19.0, 19.4, 21.4];
export const SDS: readonly number[] = [1.5, 1.5, 4.0];
/** Indeks małej, rozrzuconej grupy (beta). */
export const BETA = 2;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 9_999;
/** Docelowy błąd standardowy średnich bety w raporcie (ms). */
export const TARGET_SE = 0.5;
/** Odchylenie kształtu „długi ogon” (przesunięty log-normalny) w piaskownicy i pułapce 2. */
export const TAIL_SIGMA = 0.8;
export const STREAM_DATA = 1;
/** Zakres osi czasu klatki w krokach (ms): przeskalowane sesje bety nie wychodzą poza 13,2 … 29,6 ms. */
export const DOMAIN: [number, number] = [12, 30];

export interface Data {
  groups: number[][];
}

/** Przeskalowanie grupy do dokładnej średniej i odchylenia (dzielnik liczba sesji − 1). */
export function rescale(xs: ArrayLike<number>, targetMean: number, targetSd: number): number[] {
  const n = xs.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  const s = Math.sqrt(ss / (n - 1));
  return Array.from(xs, (x) => targetMean + ((x - m) * targetSd) / s);
}

/** Sesje Areny, średni sprzęt (drawSessionFrames), każda grupa przeskalowana do średniej i odchylenia z tabeli. */
export function lessonData(rng: Rng): Data {
  return {
    groups: SIZES.map((n, j) => rescale(drawSessionFrames(n, rng, { zone: 'arena', hardwareShares: [0, 1, 0], decimals: null }).frameMs, MEANS[j], SDS[j])),
  };
}

/** Test karty: analiza wariancji Welcha. */
export const welch = (d: Data): TestResult => welchAnova(d.groups);

// ───────────────────────────── liczby kroków ─────────────────────────────

export interface Nums {
  k: number;
  N: number;
  n: number[];
  mean: number[];
  /** Suma kwadratów odchyleń od średniej własnej grupy. */
  ss: number[];
  variance: number[];
  sd: number[];
  /** Błąd standardowy średniej z własnego rozrzutu grupy. */
  seOwn: number[];
  /** Błąd standardowy średniej ze wspólnego szumu (średni kwadrat wewnątrz / liczba sesji). */
  seCommon: number[];
  sumAll: number;
  grand: number;
  between: number;
  within: number;
  total: number;
  msBetween: number;
  msWithin: number;
  dfWithin: number;
  F: number;
  p: number;
  /** Welch: wagi, ich suma, średnia ważona, odchylenia średnich od niej i składniki sumy. */
  w: number[];
  W: number;
  mw: number;
  dev: number[];
  terms: number[];
  termSum: number;
  A: number;
  lambda: number;
  B: number;
  Fw: number;
  df2: number;
  pw: number;
}

export function numsOf(groups: ReadonlyArray<ArrayLike<number>>): Nums {
  const k = groups.length;
  const n = groups.map((g) => g.length);
  const N = n.reduce((a, b) => a + b, 0);
  const mean = groups.map((g) => {
    let s = 0;
    for (let i = 0; i < g.length; i++) s += g[i];
    return s / g.length;
  });
  const sumAll = groups.reduce((a, g) => {
    let s = 0;
    for (let i = 0; i < g.length; i++) s += g[i];
    return a + s;
  }, 0);
  const grand = sumAll / N;
  const ss = groups.map((g, j) => {
    let s = 0;
    for (let i = 0; i < g.length; i++) s += (g[i] - mean[j]) ** 2;
    return s;
  });
  const variance = ss.map((s, j) => s / (n[j] - 1));
  const within = ss.reduce((a, b) => a + b, 0);
  const between = mean.reduce((a, m, j) => a + n[j] * (m - grand) ** 2, 0);
  const dfWithin = N - k;
  const msBetween = between / (k - 1);
  const msWithin = within / dfWithin;
  const F = msBetween / msWithin;
  const w = variance.map((v, j) => n[j] / v);
  const W = w.reduce((a, b) => a + b, 0);
  const mw = w.reduce((a, x, j) => a + x * mean[j], 0) / W;
  const dev = mean.map((m) => m - mw);
  const terms = w.map((x, j) => x * dev[j] ** 2);
  const termSum = terms.reduce((a, b) => a + b, 0);
  const A = termSum / (k - 1);
  const lambda = w.reduce((a, x, j) => a + (1 - x / W) ** 2 / (n[j] - 1), 0);
  const B = 1 + ((2 * (k - 2)) / (k * k - 1)) * lambda;
  const Fw = A / B;
  const df2 = (k * k - 1) / (3 * lambda);
  return {
    k, N, n, mean, ss, variance, sd: variance.map(Math.sqrt),
    seOwn: variance.map((v, j) => Math.sqrt(v / n[j])),
    seCommon: n.map((m) => Math.sqrt(msWithin / m)),
    sumAll, grand, between, within, total: between + within, msBetween, msWithin, dfWithin, F, p: fSf(F, k - 1, dfWithin),
    w, W, mw, dev, terms, termSum, A, lambda, B, Fw, df2, pw: fSf(Fw, k - 1, df2),
  };
}

const NUMS_CACHE = new WeakMap<object, Nums>();
/** Liczby kroków dla danych lekcji (raz na zestaw danych). */
export function dataNums(d: Data): Nums {
  let r = NUMS_CACHE.get(d);
  if (!r) NUMS_CACHE.set(d, (r = numsOf(d.groups)));
  return r;
}

/** Granica rozkładu t dla przedziału o poziomie `level` (dwustronnie). */
export const tCritOf = (df: number, level: number = LEVEL): number => tQuantile((1 + level) / 2, df);

// ───────────────────────────── szybkie światy bez efektu ─────────────────────────────

export interface WorldCfg {
  n: readonly number[];
  sd: readonly number[];
  mean: readonly number[];
  /** Odchylenie log-normalne kształtu (0 = dzwon). */
  sigma: number;
}

/** Szum standaryzowany: dzwon (sigma = 0) albo przesunięty log-normalny o średniej 0 i odchyleniu 1 (długi prawy ogon). */
export function shapedNoise(z: number, sigma: number): number {
  if (sigma <= 0) return z;
  const mu = Math.exp((sigma * sigma) / 2);
  const s = Math.sqrt((Math.exp(sigma * sigma) - 1) * Math.exp(sigma * sigma));
  return (Math.exp(sigma * z) - mu) / s;
}

const F_CRIT = new Map<string, number>();
function fCrit(d1: number, d2: number): number {
  const key = `${d1}/${d2}`;
  let c = F_CRIT.get(key);
  if (c === undefined) F_CRIT.set(key, (c = fQuantile(1 - ALPHA, d1, d2)));
  return c;
}

/** Zwykłe F (jedna wspólna wariancja) na gotowych tablicach. */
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
    let m = 0;
    for (let i = 0; i < g.length; i++) m += g[i];
    m /= g.length;
    between += g.length * (m - grand) ** 2;
    for (let i = 0; i < g.length; i++) within += (g[i] - m) ** 2;
  }
  return between / (groups.length - 1) / (within / (n - groups.length));
}

/** F Welcha i jego drugi stopień swobody na gotowych tablicach (bez fSf — tysiące tasowań i światów). */
export function fastWelch(groups: ReadonlyArray<ArrayLike<number>>): { F: number; df2: number } {
  const k = groups.length;
  const w = new Array<number>(k);
  const mean = new Array<number>(k);
  let W = 0;
  let wm = 0;
  for (let j = 0; j < k; j++) {
    const g = groups[j];
    let m = 0;
    for (let i = 0; i < g.length; i++) m += g[i];
    m /= g.length;
    let ss = 0;
    for (let i = 0; i < g.length; i++) ss += (g[i] - m) ** 2;
    mean[j] = m;
    w[j] = (g.length * (g.length - 1)) / ss;
    W += w[j];
    wm += w[j] * m;
  }
  wm /= W;
  let a = 0;
  let lam = 0;
  for (let j = 0; j < k; j++) {
    a += w[j] * (mean[j] - wm) ** 2;
    lam += (1 - w[j] / W) ** 2 / (groups[j].length - 1);
  }
  const F = a / (k - 1) / (1 + ((2 * (k - 2)) / (k * k - 1)) * lam);
  return { F, df2: (k * k - 1) / (3 * lam) };
}

/** Wynik jednego świata: które z procedur ogłaszają alarm (p poniżej 5%). */
export interface Alarms {
  ordinary: boolean;
  welch: boolean;
  /** Test Levene’a (środek = średnia) wykrył różnicę rozrzutów. */
  levene: boolean;
  /** Procedura dwuetapowa: Levene → (wykryto ? Welch : zwykła). */
  twoStage: boolean;
}

export interface Scratch {
  groups: Float64Array[];
  dev: Float64Array[];
}
export const makeScratch = (n: readonly number[]): Scratch => ({ groups: n.map((m) => new Float64Array(m)), dev: n.map((m) => new Float64Array(m)) });

export function alarmsOf(s: Scratch): Alarms {
  const k = s.groups.length;
  let N = 0;
  for (const g of s.groups) N += g.length;
  const ordinary = fastF(s.groups) > fCrit(k - 1, N - k);
  const wf = fastWelch(s.groups);
  const welch = fSf(wf.F, k - 1, wf.df2) < ALPHA;
  s.groups.forEach((g, j) => {
    let m = 0;
    for (let i = 0; i < g.length; i++) m += g[i];
    m /= g.length;
    for (let i = 0; i < g.length; i++) s.dev[j][i] = Math.abs(g[i] - m);
  });
  const levene = fastF(s.dev) > fCrit(k - 1, N - k);
  return { ordinary, welch, levene, twoStage: levene ? welch : ordinary };
}

/** Wypełnia scratch jednym światem: średnia + odchylenie × szum o wskazanym kształcie. */
export function fillWorld(s: Scratch, cfg: WorldCfg, rng: Rng): void {
  s.groups.forEach((g, j) => {
    for (let i = 0; i < g.length; i++) g[i] = cfg.mean[j] + cfg.sd[j] * shapedNoise(rng.normal(), cfg.sigma);
  });
}

export interface Rates {
  worlds: number;
  ordinary: number;
  welch: number;
  levene: number;
  twoStage: number;
}
export const emptyRates = (): Rates => ({ worlds: 0, ordinary: 0, welch: 0, levene: 0, twoStage: 0 });
export function addAlarms(r: Rates, a: Alarms): Rates {
  return { worlds: r.worlds + 1, ordinary: r.ordinary + (a.ordinary ? 1 : 0), welch: r.welch + (a.welch ? 1 : 0), levene: r.levene + (a.levene ? 1 : 0), twoStage: r.twoStage + (a.twoStage ? 1 : 0) };
}
export const share = (count: number, worlds: number): number => (worlds > 0 ? count / worlds : 0);

/** `worlds` światów o ustawieniach cfg: liczniki alarmów (losowość tylko z rng). */
export function drawRates(cfg: WorldCfg, rng: Rng, worlds: number): Rates {
  const s = makeScratch(cfg.n);
  let r = emptyRates();
  for (let w = 0; w < worlds; w++) {
    fillWorld(s, cfg, rng);
    r = addAlarms(r, alarmsOf(s));
  }
  return r;
}

// ───────────────────────────── układy światów ─────────────────────────────

/** Wspólne średnie światów bez efektu (wartość nie ma znaczenia dla alarmów — liczy się to, że jest taka sama). */
export const NULL_MEAN = 19.4;
const sameMeans = (k: number): number[] => Array.from({ length: k }, () => NULL_MEAN);

/** Układ z lekcji: 20 + 20 + 6 sesji, odchylenia 1,5 / 1,5 / sdBeta, bez efektu. */
export const mainCfg = (sdBeta: number, sigma = 0): WorldCfg => ({ n: SIZES, sd: [SDS[0], SDS[1], sdBeta], mean: sameMeans(3), sigma });
/** Odwrotny układ: dwie małe grupy z małym rozrzutem i duża z dużym (6 + 6 + 20; 1,5 / 1,5 / 4,0). */
export const reversedCfg = (): WorldCfg => ({ n: [SIZES[BETA], SIZES[BETA], SIZES[0]], sd: [SDS[0], SDS[1], SDS[BETA]], mean: sameMeans(3), sigma: 0 });

/** Odchylenie bety w pułapce 1. */
export const TRAP1_SD_BETA = 3;

export type FixedKey = 'glowny' | 'zamiana';
export const FIXED_WORLDS = 4_000;
const FIXED_SEED = 19;
const FIXED_STREAM: Record<FixedKey, number> = { glowny: 1, zamiana: 2 };
const FIXED_MEMO = new Map<FixedKey, Rates>();
/** Stałe światy do tekstów (jeden strumień na układ — liczby niezależne od ziarna lekcji). */
export function fixedRates(key: FixedKey): Rates {
  let r = FIXED_MEMO.get(key);
  if (!r) FIXED_MEMO.set(key, (r = drawRates(key === 'glowny' ? mainCfg(SDS[BETA]) : reversedCfg(), new Rng(FIXED_SEED, FIXED_STREAM[key]), FIXED_WORLDS)));
  return r;
}

// ───────────────────────────── zadanie stałe 3: złam założenie ─────────────────────────────

export const Z3_SD_BETA = [1.5, 2, 3, 4, 6];
export const Z3_WORLDS = 4_000;
export const Z3_THRESHOLD = 0.12;
export const Z3_EXPECTED = 3;
export const STREAM_Z3 = 21;

export interface BetaRates {
  ordinary: number[];
  welch: number[];
}

/** Odsetki alarmów zwykłej analizy i Welcha przy każdym odchyleniu bety — wspólne liczby losowe, świat bez efektu. */
export function betaRates(rng: Rng, worlds: number = Z3_WORLDS): BetaRates {
  const z = SIZES.map((n) => new Float64Array(n));
  const scratch = Z3_SD_BETA.map(() => makeScratch(SIZES));
  const ordinary = Z3_SD_BETA.map(() => 0);
  const welchCount = Z3_SD_BETA.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    for (const g of z) for (let i = 0; i < g.length; i++) g[i] = rng.normal();
    Z3_SD_BETA.forEach((sd, c) => {
      const s = scratch[c];
      s.groups.forEach((g, j) => {
        const sdj = j === BETA ? sd : SDS[j];
        for (let i = 0; i < g.length; i++) g[i] = NULL_MEAN + sdj * z[j][i];
      });
      const a = alarmsOf(s);
      if (a.ordinary) ordinary[c]++;
      if (a.welch) welchCount[c]++;
    });
  }
  return { ordinary: ordinary.map((c) => c / worlds), welch: welchCount.map((c) => c / worlds) };
}

// ───────────────────────────── tasowanie (odpowiednik symulacyjny) ─────────────────────────────

/** Jedno tasowanie: wszystkie sesje losowo między grupami (liczebności zostają), F Welcha od nowa. */
export function welchShuffleDraw(groups: ReadonlyArray<ArrayLike<number>>): (rng: Rng) => number {
  const pool = Float64Array.from(groups.flatMap((g) => Array.from(g)));
  const views: Float64Array[] = [];
  let o = 0;
  for (const g of groups) {
    views.push(pool.subarray(o, o + g.length));
    o += g.length;
  }
  return (rng) => {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = pool[i];
      pool[i] = pool[j];
      pool[j] = t;
    }
    return fastWelch(views).F;
  };
}

// ───────────────────────────── zadanie stałe 1 ─────────────────────────────

/** Trzy buildy z zadania 1: [liczba sesji, średnia, odchylenie]. */
export const Z1_GROUPS: ReadonlyArray<readonly [number, number, number]> = [
  [10, 20, 1],
  [10, 21, 1],
  [5, 23, 2],
];

/** Dokładne grupy o podanych parametrach (kształt: kwantyle dzwonu) — do testu na pełnych danych zadania. */
export function exactGroup(n: number, mean: number, sd: number, quantile: (p: number) => number): number[] {
  return rescale(Array.from({ length: n }, (_, i) => quantile((i + 0.5) / n)), mean, sd);
}

/** Drugi stopień swobody Welcha z samych liczebności i odchyleń grup (średnie nie mają znaczenia). */
export function welchDf2(n: readonly number[], sd: readonly number[]): number {
  const k = n.length;
  const w = n.map((m, j) => m / sd[j] ** 2);
  const W = w.reduce((a, b) => a + b, 0);
  const lambda = w.reduce((a, x, j) => a + (1 - x / W) ** 2 / (n[j] - 1), 0);
  return (k * k - 1) / (3 * lambda);
}
