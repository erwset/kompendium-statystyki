/**
 * Lekcja 8.B6 „Test Brunnera–Munzela” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Świat: Hol, średni sprzęt. Przed 60 sesji (odchylenie 1 ms), po 20 sesji (odchylenie 3 ms), ta sama mediana 12,5 ms,
 * więc prawdziwa szansa przewagi wynosi dokładnie 0,5. Dane są prawdziwym losowaniem (bez przeskalowania).
 * Szybkie wersje obu testów (do tysięcy światów) liczą z „wygranych” sesji; zgodność z src/stats/htest sprawdza test.
 */
import { normalQuantile, normalSf, tQuantile } from '../../stats/dist';
import { brunnerMunzel, mannWhitneyU, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS } from '../../world';

export const MEDIAN_MS = BASE_FRAME_MS;
export const N_BEFORE = 60;
export const N_AFTER = 20;
export const SD_BEFORE = 1;
export const RATIO = 3;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const STREAM_DATA = 1;
export const STREAM_WORLDS = 4;
export const WORLDS_STEP = 1000;
export const SIM_RESAMPLES = 5000;
export const DEFAULT_SEED_B6 = 35848;
export const SMALL_GROUP = 10;
/** Szansa przewagi „bez przewagi”: remis grup. */
export const NO_ADVANTAGE = 0.5;
export const OFFLINE_WORLDS = 240_000;

/** Rzeczywisty odsetek fałszywych alarmów — wyniki długiej symulacji offline (240 000 światów w dwóch seriach, Python/numpy, ta sama metoda). */
export const RATIOS = [1, 1.5, 2, 3] as const;
export const OFFLINE = {
  mw: [0.05, 0.078, 0.1, 0.128],
  bm: [0.053, 0.052, 0.052, 0.053],
  swapped: { mw: 0.016, bm: 0.05 },
  equal30: { mw: 0.066, bm: 0.051 },
  smallN: [5, 8, 10],
  smallBm: [0.071, 0.057, 0.055],
};

export interface Data {
  before: number[];
  after: number[];
}

export interface Config {
  nBefore: number;
  nAfter: number;
  /** Stosunek rozrzutu „po” do rozrzutu „przed” (przed ma odchylenie SD_BEFORE). */
  ratio: number;
  /** Przesunięcie grupy „po” w ms (0 = bez efektu). */
  shift: number;
  /** false: dzwon; true: prawy ogon (log-normalny o tej samej medianie — szansa przewagi też 0,5 bez przesunięcia). */
  tail: boolean;
}

export const DEFAULT_CONFIG: Config = { nBefore: N_BEFORE, nAfter: N_AFTER, ratio: RATIO, shift: 0, tail: false };
export const SWAPPED_CONFIG: Config = { ...DEFAULT_CONFIG, nBefore: N_AFTER, nAfter: N_BEFORE };

/** Wartość sesji: z standaryzowanego szumu, odchylenia (ms) i przesunięcia; obcięta od dołu do 1 ms (czas nie bywa ujemny). */
export function sessionValue(z: number, sd: number, shift: number, tail: boolean): number {
  return tail ? MEDIAN_MS * Math.exp((sd / MEDIAN_MS) * z) + shift : Math.max(1, MEDIAN_MS + shift + sd * z);
}

export function drawGroups(rng: Rng, cfg: Config): Data {
  const before = Array.from({ length: cfg.nBefore }, () => sessionValue(rng.normal(), SD_BEFORE, 0, cfg.tail));
  const after = Array.from({ length: cfg.nAfter }, () => sessionValue(rng.normal(), SD_BEFORE * cfg.ratio, cfg.shift, cfg.tail));
  return { before, after };
}

export const lessonData = (rng: Rng): Data => drawGroups(rng, DEFAULT_CONFIG);

/** Testy karty: kierunek „po względem przed” (szansa przewagi = P(po > przed)). */
export const bm = (d: Data): TestResult => brunnerMunzel(d.before, d.after, 'two-sided', LEVEL);
export const mw = (d: Data): TestResult => mannWhitneyU(d.before, d.after);

// ───────────────────────────── wygrane sesji ─────────────────────────────

export interface Placements {
  /** Dla każdej sesji „przed”: ile sesji „po” ma od niej mniejszy czas (remis = ½). */
  u: Float64Array;
  /** Dla każdej sesji „po”: ile sesji „przed” ma od niej mniejszy czas (remis = ½). */
  v: Float64Array;
}

export function placements(a: ArrayLike<number>, b: ArrayLike<number>): Placements {
  const u = new Float64Array(a.length);
  const v = new Float64Array(b.length);
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    for (let j = 0; j < b.length; j++) {
      const y = b[j];
      if (y < x) u[i] += 1;
      else if (y > x) v[j] += 1;
      else {
        u[i] += 0.5;
        v[j] += 0.5;
      }
    }
  }
  return { u, v };
}

const sumOf = (xs: ArrayLike<number>): number => {
  let t = 0;
  for (let i = 0; i < xs.length; i++) t += xs[i];
  return t;
};

const varOf = (xs: ArrayLike<number>): number => {
  const m = sumOf(xs) / xs.length;
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return ss / (xs.length - 1);
};

/** Wygrane sesji jako odsetki sesji drugiej grupy (słupki sceny) i liczby z nimi związane. */
export interface Wins {
  before: number[];
  after: number[];
  /** Wygrane sesji „po” w parach (suma słupków „po” × liczba sesji „przed”). */
  pairsWon: number;
  pairs: number;
  pHat: number;
  varBefore: number;
  varAfter: number;
  /** Błąd standardowy szansy przewagi z rozrzutu słupków osobno w każdej grupie. */
  se: number;
}

export function winsOf(a: ArrayLike<number>, b: ArrayLike<number>): Wins {
  const { u, v } = placements(a, b);
  const before = Array.from(u, (x) => x / b.length);
  const after = Array.from(v, (x) => x / a.length);
  const pairsWon = sumOf(v);
  const pairs = a.length * b.length;
  const varBefore = varOf(before);
  const varAfter = varOf(after);
  return { before, after, pairsWon, pairs, pHat: pairsWon / pairs, varBefore, varAfter, se: Math.sqrt(varBefore / a.length + varAfter / b.length) };
}

/** Szum szansy przewagi zakładany przez test Manna–Whitneya (bez remisów): pierwiastek z ((n + m + 1) / (12 × n × m)). */
export const mwAssumedSe = (n: number, m: number): number => Math.sqrt((n + m + 1) / (12 * n * m));

/**
 * Miara Brunnera–Munzela pokazana w krokach: szansa przewagi z 3 miejsc, błąd standardowy z 4, wynik z POKAZANYCH liczb
 * (pokazany rachunek zawsze się zgadza; od wyniku testu różni się co najwyżej o 0,01).
 */
export function shownBm(pHat: number, se: number): { num: number; se: number; w: number } {
  const num = Math.round((Math.round(pHat * 1e3) / 1e3 - 0.5) * 1e3) / 1e3 + 0;
  const s = Math.round(se * 1e4) / 1e4;
  return { num, se: s, w: Math.round((num / s) * 100) / 100 + 0 };
}

/** Błąd standardowy szansy przewagi odczytany z przedziału wyniku testu. */
export const seOf = (r: TestResult): number => (r.ci && r.df ? (r.ci.upper - r.ci.lower) / (2 * tQuantile((1 + r.ci.level) / 2, r.df)) : NaN);
/** Miara W i jej składniki tak, jak je pokazujemy (rachunek zawsze się zgadza; od wyniku testu różni się co najwyżej o 0,01). */
export const shownOf = (r: TestResult): ReturnType<typeof shownBm> => shownBm(r.estimate ?? NaN, seOf(r));


// ───────────────────────────── szybkie testy do światów ─────────────────────────────

const CRIT = new Map<number, number>();
/** Granica dwustronna 5% rozkładu t; stopnie zaokrąglone do 0,05 (pamięć podręczna — tysiące światów). */
export function criticalT(df: number): number {
  const key = Math.round(Math.max(df, 1) * 20) / 20;
  let c = CRIT.get(key);
  if (c === undefined) {
    c = tQuantile(1 - ALPHA / 2, key);
    CRIT.set(key, c);
  }
  return c;
}
const Z_CRIT = normalQuantile(1 - ALPHA / 2);

export interface FastTests {
  pHat: number;
  /** Miara Brunnera–Munzela (NaN, gdy grupy są całkowicie rozdzielone i rozrzut rang wynosi 0). */
  w: number;
  df: number;
  mwAlarm: boolean;
  bmAlarm: boolean;
}

/** Ile wartości z posortowanego `y` jest mniejszych od każdej wartości z posortowanego `x` (remis = ½); dwa wskaźniki, O(n + m). */
function placeSorted(x: Float64Array, y: Float64Array): Float64Array {
  const out = new Float64Array(x.length);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < x.length; i++) {
    while (lo < y.length && y[lo] < x[i]) lo++;
    if (hi < lo) hi = lo;
    while (hi < y.length && y[hi] <= x[i]) hi++;
    out[i] = lo + (hi - lo) / 2;
  }
  return out;
}

/** Oba testy na już posortowanych grupach (dwustronne, 5%): granica z rozkładu t albo dzwonu z poprawką na ciągłość, bez p. */
export function fastTestsSorted(a: Float64Array, b: Float64Array): FastTests {
  const m = a.length;
  const n = b.length;
  const u = placeSorted(a, b);
  const v = placeSorted(b, a);
  const wins = m * n - sumOf(u); // pary, w których b > a (remis = ½)
  const pHat = wins / (m * n);
  const sx = varOf(u);
  const sy = varOf(v);
  const spread2 = m * sx + n * sy;
  const mwZ = (Math.abs(wins - (m * n) / 2) - 0.5) / Math.sqrt((m * n * (m + n + 1)) / 12);
  const mwAlarm = mwZ > Z_CRIT;
  if (!(spread2 > 0)) return { pHat, w: NaN, df: NaN, mwAlarm, bmAlarm: false };
  const w = ((pHat - 0.5) * m * n) / Math.sqrt(spread2);
  const df = spread2 ** 2 / ((m * sx) ** 2 / (m - 1) + (n * sy) ** 2 / (n - 1));
  return { pHat, w, df, mwAlarm, bmAlarm: Math.abs(w) > criticalT(df) };
}

/** Jak fastTestsSorted, dla dowolnej kolejności (dane ciągłe; remisy liczone jako ½). */
export function fastTests(a: ArrayLike<number>, b: ArrayLike<number>): FastTests {
  return fastTestsSorted(Float64Array.from(a).sort(), Float64Array.from(b).sort());
}

/** Miara Brunnera–Munzela do tasowań (przy rozdzielonych grupach — niemożliwe przy tych liczebnościach — 0). */
export function bmW(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const w = fastTests(a, b).w;
  return Number.isNaN(w) ? 0 : w;
}

export interface Rates {
  mw: number;
  bm: number;
}

/** Odsetek alarmów obu testów w `worlds` światach o ustawieniach `cfg`. */
export function worldRates(rng: Rng, cfg: Config, worlds: number): Rates {
  let mwCount = 0;
  let bmCount = 0;
  for (let i = 0; i < worlds; i++) {
    const d = drawGroups(rng, cfg);
    const t = fastTests(d.before, d.after);
    if (t.mwAlarm) mwCount++;
    if (t.bmAlarm) bmCount++;
  }
  return { mw: mwCount / worlds, bm: bmCount / worlds };
}

/** Odsetki dla kilku stosunków rozrzutów na WSPÓLNYCH liczbach losowych (60 + 20 sesji, bez efektu, dzwon). */
export function ratioRates(rng: Rng, ratios: readonly number[], worlds: number): { mw: number[]; bm: number[] } {
  const mwCount = ratios.map(() => 0);
  const bmCount = ratios.map(() => 0);
  const zb = new Float64Array(N_BEFORE);
  const za = new Float64Array(N_AFTER);
  const before = new Float64Array(N_BEFORE);
  const after = new Float64Array(N_AFTER);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < N_BEFORE; i++) zb[i] = rng.normal();
    for (let i = 0; i < N_AFTER; i++) za[i] = rng.normal();
    zb.sort();
    za.sort();
    for (let i = 0; i < N_BEFORE; i++) before[i] = MEDIAN_MS + SD_BEFORE * zb[i];
    ratios.forEach((r, k) => {
      for (let i = 0; i < N_AFTER; i++) after[i] = MEDIAN_MS + SD_BEFORE * r * za[i];
      const t = fastTestsSorted(before, after);
      if (t.mwAlarm) mwCount[k]++;
      if (t.bmAlarm) bmCount[k]++;
    });
  }
  return { mw: mwCount.map((c) => c / worlds), bm: bmCount.map((c) => c / worlds) };
}

const stepMemo = new Map<number, { normal: Rates; swapped: Rates }>();
/** Światy kroku „świat bez efektu” (WORLDS_STEP światów, ustawienia z kroków i zamienione grupy); liczone raz na ziarno. */
export function stepWorlds(seed: number, rng: (stream: number) => Rng): { normal: Rates; swapped: Rates } {
  let r = stepMemo.get(seed);
  if (!r) {
    const root = rng(STREAM_WORLDS);
    r = { normal: worldRates(root.fork(), DEFAULT_CONFIG, WORLDS_STEP), swapped: worldRates(root.fork(), SWAPPED_CONFIG, WORLDS_STEP) };
    stepMemo.set(seed, r);
  }
  return r;
}

/** Prawdziwa szansa przewagi P(po > przed) dla ustawień (kwadratura po kwantylach grupy „przed”). */
export function trueSuperiority(cfg: Config): number {
  const steps = 400;
  const sdA = SD_BEFORE * cfg.ratio;
  let total = 0;
  for (let i = 0; i < steps; i++) {
    const z = normalQuantile((i + 0.5) / steps);
    const x = sessionValue(z, SD_BEFORE, 0, cfg.tail);
    if (cfg.tail) {
      const y = x - cfg.shift;
      total += y <= 0 ? 1 : normalSf(Math.log(y / MEDIAN_MS) / (sdA / MEDIAN_MS));
    } else total += normalSf((x - MEDIAN_MS - cfg.shift) / sdA);
  }
  return total / steps;
}
