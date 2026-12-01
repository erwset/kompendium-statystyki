/**
 * Lekcja 8.G6 „Testy punktu zmiany: CUSUM i Pettitta” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: 40 dziennych średnich czasu klatki w Arenie (stałe ze specyfikacji; świat: poziom 20 ms, szum 0,5,
 * od dnia 27 o 1 ms szybciej). Od ziarna zależą: tasowania, wiązka ścieżek, mapa niepewności daty, pułapki, zadania 3–4.
 */
import type { Env } from '../../engine/types';
import { mean } from '../../stats/describe';
import { cusumTest, pettittTest, welchTTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { cusumPath } from '../../stats/timeseries';
import { generateSeries } from '../../world';

export const DAYS = [
  19.7, 20.3, 20.5, 20.5, 20.9, 19.8, 20.3, 19.8, 19.3, 19.6, 20.1, 19.5, 19.9, 20.6, 20.3, 20.3, 20.2, 19.9, 19.1, 20.5,
  19.2, 20.1, 19.9, 20.1, 20.1, 19.8, 19.5, 18.4, 19.4, 18.2, 19.6, 18.7, 19.2, 19.8, 17.9, 18.8, 19.3, 19.4, 19.7, 19.3,
] as const;
export const N_DAYS = DAYS.length;
/** Podział testu t „na ślepo”: dni 1–20 kontra 21–40. */
export const HALF = N_DAYS / 2;
/** Świat, z którego pochodzą dane (spec.): poziom, szum dnia, skok i ostatni dzień „przed”. */
export const WORLD_LEVEL = 20;
export const WORLD_NOISE = 0.5;
export const WORLD_STEP = -1;
export const WORLD_LAST_BEFORE = 26;
/** Akcje pułapek i piaskownicy: liczba szeregów i porcja między klatkami. */
export const ACTION_WORLDS = 1000;
export const ACTION_CHUNK = 50;

export const ALPHA = 0.05;
export const RESAMPLES = 10_000;
export const BUNDLE = 30;
export const DATE_WORLDS = 4000;
/** Zakres wskazań daty: środkowe 90% (od 5% do 95% skumulowanego odsetka). */
export const DATE_LEVEL = 0.9;
/** „Blisko prawdy”: wskazany dzień najwyżej tyle dni od prawdziwego. */
export const NEAR_DAYS = 2;
/** Zadanie 4: skok tyle razy większy niż w danych. */
export const BIG_FACTOR = 2;

export const DIGITS_MS = 1; // dane dzienne
export const DIGITS_MEAN = 4; // średnia całego okresu (19,6875 — dokładnie)
export const DIGITS_GROUP = 3; // średnie przed / po i różnica (3 miejsca: 19,086 − 20,012 = −0,926 zgadza się z pokazanych liczb)
export const DIGITS_SUM = 3; // sumy skumulowane
export const DIGITS_SD = 3;
export const DIGITS_STAT = 2;
export const DIGITS_P = 5;

export const DEFAULT_SEED = 7;
export const STREAM_PATHS = 11;
export const STREAM_DATES = 12;

export interface Data {
  x: number[];
}

export const lessonData = (): Data => ({ x: [...DAYS] });
export const cusum = (d: Data): TestResult => cusumTest(d.x);

// ───────────────────────────── liczby kroków ─────────────────────────────

export interface Split {
  /** Ostatni dzień „przed” (numer dnia od 1). */
  day: number;
  before: number;
  after: number;
  diff: number;
  /** Pary (dzień przed, dzień po): przed wolniejszy / remis / przed szybszy. */
  slower: number;
  ties: number;
  faster: number;
  total: number;
  /** „Przed wolniejszy”, remis liczony po połowie (= U Manna–Whitneya). */
  slowerHalf: number;
}

/** Średnie i pary po podziale za dniem `day` (numer od 1). */
export function splitAt(xs: readonly number[], day: number): Split {
  const a = xs.slice(0, day);
  const b = xs.slice(day);
  let slower = 0;
  let ties = 0;
  let faster = 0;
  for (const u of a) for (const v of b) {
    if (u > v) slower++;
    else if (u < v) faster++;
    else ties++;
  }
  const before = mean(a);
  const after = mean(b);
  return { day, before, after, diff: after - before, slower, ties, faster, total: a.length * b.length, slowerHalf: slower + ties / 2 };
}

export interface Numbers {
  n: number;
  total: number;
  mean: number;
  sd: number;
  path: number[];
  peak: number;
  /** Dzień wierzchołka (numer od 1) = ostatni dzień „przed”. */
  peakDay: number;
  stat: number;
  pKolm: number;
  pett: TestResult;
  U: number[];
  K: number;
  pettDay: number;
  pPett: number;
  split: Split;
  halves: TestResult;
}

const numsCache = new WeakMap<readonly number[], Numbers>();
/** Wszystkie liczby kroków z danych (raz na zestaw danych). */
export function numbersOf(xs: readonly number[]): Numbers {
  let r = numsCache.get(xs);
  if (r) return r;
  const n = xs.length;
  const c = cusumTest(xs);
  const total = xs.reduce((s, v) => s + v, 0);
  const m = total / n;
  const path = Array.from(cusumPath(xs).path);
  const peakIdx = Number(c.steps.find((s) => s.key === 'changeIndex')?.value);
  const peak = Number(c.steps.find((s) => s.key === 'maxAbs')?.value);
  const pett = pettittTest(xs);
  const pettDay = Number(pett.steps.find((s) => s.key === 'changeIndex')?.value) + 1;
  const ss = xs.reduce((s, v) => s + (v - m) ** 2, 0);
  r = {
    n,
    total,
    mean: m,
    sd: Math.sqrt(ss / (n - 1)),
    path,
    peak,
    peakDay: peakIdx + 1,
    stat: c.statistic,
    pKolm: c.pValue,
    pett,
    U: Array.from(pett.steps.find((s) => s.key === 'U')?.value as number[]),
    K: pett.statistic,
    pettDay,
    pPett: pett.pValue,
    split: splitAt(xs, pettDay),
    halves: welchTTest(xs.slice(HALF), xs.slice(0, HALF)),
  };
  numsCache.set(xs, r);
  return r;
}

/** Najwyższe |suma skumulowana| (bez skalowania). */
export function peakOf(xs: ArrayLike<number>): number {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let s = 0;
  let best = 0;
  for (let i = 0; i < xs.length; i++) {
    s += xs[i] - m;
    if (Math.abs(s) > best) best = Math.abs(s);
  }
  return best;
}

/** Jedno tasowanie kolejności dni → miara CUSUM (wierzchołek / (odchylenie × √liczba dni); odchylenie się nie zmienia). */
export function shuffleDraw(xs: readonly number[]): (rng: Rng) => number {
  const buf = Float64Array.from(xs);
  const { sd, n } = numbersOf(xs);
  const scale = sd * Math.sqrt(n);
  return (rng) => {
    buf.set(xs);
    shuffleInPlace(buf, rng);
    return peakOf(buf) / scale;
  };
}

function shuffleInPlace(buf: Float64Array, rng: Rng): void {
  for (let i = buf.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const t = buf[i];
    buf[i] = buf[j];
    buf[j] = t;
  }
}

/** Wiązka ścieżek sum skumulowanych z tasowań (do obrazu kroku „tasowanie”). */
export function bundlePaths(xs: readonly number[], rng: Rng, count = BUNDLE): number[][] {
  const buf = Float64Array.from(xs);
  const out: number[][] = [];
  for (let k = 0; k < count; k++) {
    buf.set(xs);
    shuffleInPlace(buf, rng);
    out.push(Array.from(cusumPath(buf).path));
  }
  return out;
}

// ───────────────────────────── światy ─────────────────────────────

export interface WorldSettings {
  n: number;
  level: number;
  noise: number;
  memory: number;
  /** Ostatni dzień „przed” (numer od 1); skok działa od następnego dnia. */
  lastBefore: number;
  step: number;
  /** Zamiast skoku: równa zmiana o `step` rozłożona na cały okres. */
  trend: boolean;
  /** Druga zmiana (np. powrót): od dnia po `secondAfter` dochodzi `secondStep`. */
  secondAfter: number | null;
  secondStep: number;
}

export const WORLD: WorldSettings = { n: N_DAYS, level: WORLD_LEVEL, noise: WORLD_NOISE, memory: 0, lastBefore: WORLD_LAST_BEFORE, step: WORLD_STEP, trend: false, secondAfter: null, secondStep: 0 };

/** Szereg ze świata Stacji (generateSeries: dni bez rytmu tygodnia) ze skokiem, trendem albo drugą zmianą. */
export function worldSeries(s: WorldSettings, rng: Rng): number[] {
  const g = generateSeries(
    {
      granularity: 'day',
      points: s.n,
      level: s.level,
      weeklyAmplitude: 0,
      dailyAmplitude: 0,
      trendPerDay: s.trend ? s.step / (s.n - 1) : 0,
      noiseSd: s.noise,
      noiseAutocorrelation: s.memory,
      stepAt: s.trend ? null : Math.min(s.n - 1, s.lastBefore),
      stepSize: s.trend ? 0 : s.step,
      spikeCount: 0,
    },
    rng,
  );
  return Array.from(g.value, (v, t) => v + (s.secondAfter !== null && t >= s.secondAfter ? s.secondStep : 0));
}

export interface WorldsSummary {
  worlds: number;
  /** Ile razy Pettitt wskazał dzień d (indeks d − 1, d = 1…n − 1). */
  counts: number[];
  /** Alarmy (p < 5%): Pettitt i CUSUM (Kołmogorow). */
  alarmsPett: number;
  alarmsCusum: number;
  /** Wartości p Pettitta (do mediany). */
  pValues: number[];
}

export function emptySummary(n: number): WorldsSummary {
  return { worlds: 0, counts: Array.from({ length: n - 1 }, () => 0), alarmsPett: 0, alarmsCusum: 0, pValues: [] };
}

/** Dwa zestawienia w jedno (nowy obiekt; akcje liczą porcjami). */
export function mergeSummary(a: WorldsSummary, b: WorldsSummary): WorldsSummary {
  return {
    worlds: a.worlds + b.worlds,
    counts: a.counts.map((c, i) => c + b.counts[i]),
    alarmsPett: a.alarmsPett + b.alarmsPett,
    alarmsCusum: a.alarmsCusum + b.alarmsCusum,
    pValues: [...a.pValues, ...b.pValues],
  };
}

/** Wiele światów naraz (bez kopiowania przy każdym kroku). */
export function runWorlds(s: WorldSettings, rng: Rng, worlds: number): WorldsSummary {
  const out = emptySummary(s.n);
  for (let w = 0; w < worlds; w++) {
    const xs = worldSeries(s, rng);
    const p = pettittTest(xs);
    out.counts[Number(p.steps.find((st) => st.key === 'changeIndex')?.value)]++;
    if (p.pValue < ALPHA) out.alarmsPett++;
    if (cusumTest(xs).pValue < ALPHA) out.alarmsCusum++;
    out.pValues.push(p.pValue);
  }
  out.worlds = worlds;
  return out;
}

/** Środkowe `level` wskazań: pierwszy dzień, gdzie skumulowany odsetek ≥ (1 − level) / 2, i pierwszy, gdzie ≥ (1 + level) / 2. */
export function dateRange(counts: readonly number[], level = DATE_LEVEL): { lo: number; hi: number; share: number } {
  const total = counts.reduce((a, b) => a + b, 0);
  let cum = 0;
  let lo = 0;
  let hi = 0;
  counts.forEach((c, i) => {
    cum += c;
    if (!lo && cum >= ((1 - level) / 2) * total) lo = i + 1;
    if (!hi && cum >= ((1 + level) / 2) * total) hi = i + 1;
  });
  const inside = counts.slice(lo - 1, hi).reduce((a, b) => a + b, 0);
  return { lo, hi, share: inside / total };
}

/** Odsetek wskazań w odległości najwyżej `k` dni od dnia `truth`. */
export function shareNear(counts: readonly number[], truth: number, k: number): number {
  const total = counts.reduce((a, b) => a + b, 0);
  let near = 0;
  counts.forEach((c, i) => {
    if (Math.abs(i + 1 - truth) <= k) near += c;
  });
  return near / total;
}

/** Mapa niepewności daty: światy z tą samą zmianą (różnica średnich z danych) i tym samym szumem. Raz na ziarno. */
const datesMemo = new Map<number, WorldsSummary>();
export function dateWorlds(env: Env, step: number): WorldsSummary {
  let w = datesMemo.get(env.seed);
  if (!w) {
    w = runWorlds({ ...WORLD, step }, env.rng(STREAM_DATES), DATE_WORLDS);
    datesMemo.set(env.seed, w);
  }
  return w;
}

/**
 * Ocena przewidywanego zakresu dni (krok 6). Nazwana pomyłka „dzień to dzień” (zakres węższy niż połowa prawdziwego)
 * zawsze „daleko” — sprawdzana przed progiem „blisko”.
 */
export function rangeVerdict(a: readonly [number, number], lo: number, hi: number): 'trafione' | 'blisko' | 'daleko' {
  const [a0, a1] = a[0] <= a[1] ? a : [a[1], a[0]];
  if (Math.abs(a0 - lo) <= 1 && Math.abs(a1 - hi) <= 1) return 'trafione';
  if (a1 - a0 <= (hi - lo) / 2) return 'daleko';
  return Math.abs(a0 - lo) <= 3 && Math.abs(a1 - hi) <= 3 ? 'blisko' : 'daleko';
}
