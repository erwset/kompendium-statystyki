// Lekcja 10.7 — model: stałe dane 60 dni, koszt podziału, szanse dat, podział binarny z drzewem, generatory szeregów.
import { MAD_TO_SD, mad, mean, median } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { difference, meanShiftScan, type MeanShiftScan } from '../../stats/timeseries';
import { generateSeries } from '../../world';

/**
 * Średni dzienny czas klatki w Arenie, dni 0–59 (wygenerowane raz: poziom 20 ms, szum 0,5,
 * od dnia 22 zmiana −0,8 ms, od dnia 41 zmiana +0,8 ms; zaokrąglone do 0,1).
 */
export const DAYS: readonly number[] = [
  19.7, 19.5, 19.9, 20.7, 19.9, 19.8, 19.8, 19.8, 20.1, 19.8, 20.8, 19.3, 20.7, 20.3, 19.8, 19.4, 19.2, 20.4, 19.6, 20.3,
  19.7, 19.9, 19.5, 18.9, 19.1, 20.2, 18.6, 18.4, 18.7, 19.6, 19.7, 18.3, 19.0, 18.6, 18.7, 19.5, 19.7, 20.3, 19.5, 18.5,
  18.9, 20.1, 19.8, 20.0, 20.2, 20.3, 20.1, 19.8, 20.1, 19.7, 20.1, 20.6, 20.5, 19.7, 19.0, 20.4, 20.2, 20.3, 21.3, 20.2,
];
export const N_ALL = DAYS.length;
/** Kroki 2–5: pierwsze 41 dni (jedna zmiana). */
export const N_FIRST = 41;
export const FIRST: readonly number[] = DAYS.slice(0, N_FIRST);
/** Prawdziwe dni zmian z generatora (pierwszy dzień „po”) i ich wielkości. */
export const TRUE_CHANGES = [22, 41] as const;
export const TRUE_SIZES = [-0.8, 0.8] as const;
export const LEVEL_MS = 20, NOISE_SD = 0.5;
/** Najmniejszy odcinek: skan kosztu (kroki 2–5) i podział binarny. */
export const SCAN_MIN = 2, SEG_MIN = 3, CONF = 0.95;
/** Podział pokazowy w kroku 2 i zakres suwaka „dzień podziału”. */
export const SPLIT_DEMO = 30, SPLIT_LO = SCAN_MIN, SPLIT_HI = N_FIRST - SCAN_MIN;
/** Kary na suwaku zadania 3 i wartości pokazywane w krokach. */
export const PENALTY_VALUES = [0.1, 0.2, 0.4, 0.6, 0.85, 1, 2, 4, 6, 10] as const;
export const PENALTY_SHOW = [0.2, 0.6, 6] as const;
export const PENALTY_ASK = 6;
export const TOLERANCE_DAYS = 2;

export const STREAM_STEP5 = 1, STREAM_SANDBOX = 2, STREAM_TRAP = 3, STREAM_TASK1 = 4, STREAM_SIM = 5;
/** Ziarno domyślne: zadanie 1 ma przedział 4–10 dni z prawdziwym dniem, krok 5 obejmuje dzień 22, piaskownica znajduje dwie zmiany w ±2 dni, pułapka 1 tnie trend na dwa schodki. */
export const DEFAULT_SEED_107 = 6;

export const STEP_ORDER = ['pytanie', 'koszt', 'dolina', 'szanse', 'pewnosc', 'binarny', 'kara', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const round1 = (x: number): number => Math.round(x * 10) / 10;
export const round2 = (x: number): number => Math.round(x * 100) / 100;

/** Suma kwadratów odchyleń od własnej średniej. */
export function sumSq(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const m = mean(xs);
  let s = 0;
  for (const v of xs) s += (v - m) ** 2;
  return s;
}

export interface Split { tau: number; meanBefore: number; meanAfter: number; ssBefore: number; ssAfter: number; cost: number }
/** Koszt podziału przed dniem tau (tau = pierwszy dzień „po”). */
export function splitAt(xs: readonly number[], tau: number): Split {
  const b = xs.slice(0, tau), a = xs.slice(tau);
  const ssBefore = sumSq(b), ssAfter = sumSq(a);
  return { tau, meanBefore: mean(b), meanAfter: mean(a), ssBefore, ssAfter, cost: ssBefore + ssAfter };
}

const scanCache = new WeakMap<readonly number[], MeanShiftScan>();
/** Skan kosztu (meanShiftScan) z pamięcią podręczną. */
export function scanOf(xs: readonly number[], minSize = SCAN_MIN): MeanShiftScan {
  if (minSize !== SCAN_MIN) return meanShiftScan(xs, minSize, CONF);
  let s = scanCache.get(xs);
  if (!s) { s = meanShiftScan(xs, minSize, CONF); scanCache.set(xs, s); }
  return s;
}
export const SCAN_FIRST = scanOf(FIRST);
/** Wariancja szumu ze skanu: najmniejszy koszt / (liczba dni − 2). */
export const noiseVar = (s: MeanShiftScan, n: number): number => s.bestCost / (n - 2);
export const widthOf = (s: MeanShiftScan): number => s.dateRange[1] - s.dateRange[0] + 1;
/** Waga daty przed znormalizowaniem. */
export const weightOf = (s: MeanShiftScan, n: number, tau: number): number => Math.exp(-(s.cost[tau] - s.bestCost) / (2 * noiseVar(s, n)));
/** Daty uporządkowane od najbardziej prawdopodobnej (remisy: wcześniejszy dzień). */
export function topDates(s: MeanShiftScan, k: number): number[] {
  return Array.from(s.probability.keys()).filter((i) => s.probability[i] > 0).sort((a, b) => s.probability[b] - s.probability[a] || a - b).slice(0, k);
}

/** Odporna wariancja szumu z różnic dzień do dnia: (1,4826 × MAD różnic)² / 2. */
export function diffNoise(xs: readonly number[]): { mad: number; sd: number; v: number } {
  const m = mad(difference(xs));
  const sd = m * MAD_TO_SD;
  return { mad: m, sd, v: (sd * sd) / 2 };
}
/** Kara domyślna = 3 × wariancja szumu z różnic × ln(liczba dni). */
export const defaultPenalty = (xs: readonly number[]): number => 3 * diffNoise(xs).v * Math.log(xs.length);

export interface SegNode { a: number; b: number; tau: number | null; gain: number; accepted: boolean; children: SegNode[] }
export interface SegResult { root: SegNode; changes: number[]; means: number[]; penalty: number; accepted: SegNode[]; rejected: SegNode[] }

/** Podział binarny z zapisem drzewa (ten sam algorytm co binarySegmentation; zgodność w teście). */
export function segment(xs: readonly number[], penalty: number, minSize = SEG_MIN): SegResult {
  const accepted: SegNode[] = [], rejected: SegNode[] = [];
  const grow = (a: number, b: number): SegNode => {
    const node: SegNode = { a, b, tau: null, gain: 0, accepted: false, children: [] };
    if (b - a < 2 * minSize + 1) return node;
    const part = xs.slice(a, b);
    const s = meanShiftScan(part, minSize, CONF);
    node.tau = a + s.changeIndex;
    node.gain = s.totalCost - s.bestCost;
    node.accepted = node.gain > penalty;
    if (node.accepted) { accepted.push(node); node.children = [grow(a, node.tau), grow(node.tau, b)]; } else rejected.push(node);
    return node;
  };
  const root = grow(0, xs.length);
  const changes = accepted.map((n) => n.tau!).sort((p, q) => p - q);
  const bounds = [0, ...changes, xs.length];
  const means = bounds.slice(0, -1).map((a, i) => mean(xs.slice(a, bounds[i + 1])));
  return { root, changes, means, penalty, accepted, rejected };
}
export const bestRejected = (r: SegResult): SegNode | null => r.rejected.reduce<SegNode | null>((best, n) => (!best || n.gain > best.gain ? n : best), null);

const segCache = new Map<number, SegResult>();
/** Podział binarny lekcyjnych 60 dni przy danej karze (pamięć podręczna). */
export function segmentDays(penalty: number): SegResult {
  let r = segCache.get(penalty);
  if (!r) { r = segment(DAYS, penalty); segCache.set(penalty, r); }
  return r;
}
export const PENALTY_DEFAULT = defaultPenalty(DAYS);
export const SEG_DEFAULT = segmentDays(PENALTY_DEFAULT);
/** Przedział kary, przy którym wychodzą dokładnie dwie zmiany: od zysku odrzuconej trzeciej do zysku pierwszego podziału. */
export const GAIN_FIRST = SEG_DEFAULT.root.gain;
export const GAIN_THIRD = bestRejected(SEG_DEFAULT)!.gain;

/** Czy znalezione zmiany to dokładnie dwie, każda w ±2 dni od prawdziwej. */
export const matchesTruth = (changes: readonly number[]): boolean =>
  changes.length === TRUE_CHANGES.length && changes.every((c, i) => Math.abs(c - TRUE_CHANGES[i]) <= TOLERANCE_DAYS);

/** Przedział daty dla zmiany i: skan kosztu w jej kawałku (między sąsiednimi zmianami). */
export function changeInterval(xs: readonly number[], changes: readonly number[], i: number, minSize = SEG_MIN): { best: number; lo: number; hi: number; p: number } {
  const a = i > 0 ? changes[i - 1] : 0, b = i < changes.length - 1 ? changes[i + 1] : xs.length;
  const part = xs.slice(a, b);
  const m = Math.max(1, Math.min(minSize, Math.floor((part.length - 1) / 2)));
  const s = meanShiftScan(part, m, CONF);
  return { best: a + s.changeIndex, lo: a + s.dateRange[0], hi: a + s.dateRange[1], p: s.probability[s.changeIndex] };
}

// ── generatory ──

export interface SeriesCfg { n: number; changes: number; size: number; noise: number; memory: number; trend: boolean; slope: number }
export const SANDBOX_DEFAULT: SeriesCfg = { n: N_ALL, changes: 2, size: 0.8, noise: NOISE_SD, memory: 0, trend: false, slope: -0.03 };
/** Położenia zmian jako ułamek długości (przy 60 dniach: 22, 41, 52) i ich kierunki (w dół, w górę, w dół). */
const CHANGE_FRAC = [22 / 60, 41 / 60, 52 / 60], CHANGE_SIGN = [-1, 1, -1];
export const changeDays = (n: number, k: number): number[] => CHANGE_FRAC.slice(0, k).map((f) => Math.round(n * f));

/** Szereg do piaskownicy i pułapek: generateSeries (szum, pamięć, trend) + skoki dodane po kolei; zaokrąglony do 0,1. */
export function makeSeries(cfg: SeriesCfg, rng: Rng): { xs: number[]; truth: number[]; days: number[] } {
  const s = generateSeries({ granularity: 'day', points: cfg.n, level: LEVEL_MS, weeklyAmplitude: 0, noiseSd: cfg.noise, noiseAutocorrelation: cfg.memory, trendPerDay: cfg.trend ? cfg.slope : 0, stepAt: null }, rng);
  const days = cfg.trend ? [] : changeDays(cfg.n, cfg.changes);
  const truth = Array.from(s.expected, (v, t) => v + days.reduce((acc, d, i) => acc + (t >= d ? CHANGE_SIGN[i] * cfg.size : 0), 0));
  return { xs: truth.map((v, t) => round1(v + s.parts.noise[t])), truth, days };
}

/** Krok 5: 41 dni, jedna zmiana przed dniem 22 o −wielkość, szum 0,5 (szum nie zależy od wielkości). */
export function stepFiveSeries(rng: Rng, size: number): number[] {
  const s = generateSeries({ granularity: 'day', points: N_FIRST, level: LEVEL_MS, weeklyAmplitude: 0, noiseSd: NOISE_SD, noiseAutocorrelation: 0, stepAt: TRUE_CHANGES[0], stepSize: -size }, rng);
  return Array.from(s.value, round1);
}

/** Zadanie 1: 60 dni czasu ładowania Tarasu (s), jedna zmiana przed dniem 33 o −0,5 s. */
export const T1 = { n: 60, level: 4, noise: 0.4, at: 33, size: -0.5 } as const;
export function taskOneSeries(rng: Rng): number[] {
  const s = generateSeries({ granularity: 'day', points: T1.n, level: T1.level, weeklyAmplitude: 0, noiseSd: T1.noise, noiseAutocorrelation: 0, stepAt: T1.at, stepSize: T1.size, label: 'czas ładowania Tarasu', unit: 's' }, rng);
  return Array.from(s.value, round1);
}

/** Ocena zaznaczonego zakresu dni: trafione — zawiera prawdziwy dzień i jest najwyżej 2 razy szerszy niż przedział algorytmu (co najmniej 3 dni). */
export function rangeVerdict(r: [number, number], truth: number, algoWidth: number): 'trafione' | 'blisko' | 'daleko' {
  const lo = Math.min(r[0], r[1]), hi = Math.max(r[0], r[1]);
  if (truth < lo || truth > hi) return 'daleko';
  return hi - lo + 1 <= Math.max(2 * algoWidth, 3) ? 'trafione' : 'blisko';
}

// ── symulacje (liczone raz, na stałym ziarnie) ──

export const SIM_COUNT = 1000, SIM_SEED = 107;
export const WIDTH_SIZES = [0.4, 0.8, 1.2, 1.6] as const;
let widthCache: Array<{ size: number; width: number; near: number; cover: number }> | null = null;
/** Szerokość przedziału dat a wielkość zmiany: 1 000 szeregów po 41 dni na każdą wielkość. */
export function widthStudy(): Array<{ size: number; width: number; near: number; cover: number }> {
  if (widthCache) return widthCache;
  widthCache = WIDTH_SIZES.map((size, k) => {
    const base = new Rng(SIM_SEED, k + 1), w: number[] = [];
    let near = 0, cover = 0;
    for (let i = 0; i < SIM_COUNT; i++) {
      const s = scanOf(stepFiveSeries(base.fork(), size));
      w.push(widthOf(s));
      if (Math.abs(s.changeIndex - TRUE_CHANGES[0]) <= 1) near++;
      if (s.dateRange[0] <= TRUE_CHANGES[0] && TRUE_CHANGES[0] <= s.dateRange[1]) cover++;
    }
    return { size, width: median(w), near: near / SIM_COUNT, cover: cover / SIM_COUNT };
  });
  return widthCache;
}

/** Odsetki szeregów z co najmniej 1 i co najmniej 2 zmianami (kara domyślna albo podana). */
export function countChanges(cfg: SeriesCfg, rng: Rng, count: number, penalty: number | null, minSize = SEG_MIN): { atLeast1: number; atLeast2: number; exact: number; dates: number[] } {
  let a1 = 0, a2 = 0, ex = 0;
  const dates: number[] = [];
  const want = cfg.trend ? 0 : cfg.changes;
  for (let i = 0; i < count; i++) {
    const { xs } = makeSeries(cfg, rng.fork());
    const r = segment(xs, penalty ?? defaultPenalty(xs), minSize);
    if (r.changes.length >= 1) a1++;
    if (r.changes.length >= 2) a2++;
    if (r.changes.length === want) ex++;
    dates.push(...r.changes);
  }
  return { atLeast1: a1, atLeast2: a2, exact: ex, dates };
}
export const TREND_CFG: SeriesCfg = { ...SANDBOX_DEFAULT, trend: true, slope: -0.03 };
export const FLAT_CFG: SeriesCfg = { ...SANDBOX_DEFAULT, changes: 0 };
let trendCache: { trend1: number; trend2: number; flat1: number } | null = null;
/** Pułapka 1: równy spadek bez skoku (1 000 szeregów) i szereg bez spadku i bez skoku. */
export function trendStudy(): { trend1: number; trend2: number; flat1: number } {
  if (trendCache) return trendCache;
  const t = countChanges(TREND_CFG, new Rng(SIM_SEED, 11), SIM_COUNT, null);
  const f = countChanges(FLAT_CFG, new Rng(SIM_SEED, 12), SIM_COUNT, null);
  trendCache = { trend1: t.atLeast1 / SIM_COUNT, trend2: t.atLeast2 / SIM_COUNT, flat1: f.atLeast1 / SIM_COUNT };
  return trendCache;
}
