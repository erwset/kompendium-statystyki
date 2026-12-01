// Lekcja 10.4 — stałe i czyste obliczenia (bez tekstów).
import type { Env } from '../../engine/types';
import { pearson, sd } from '../../stats/describe';
import { tQuantile } from '../../stats/dist';
import { pearsonTest } from '../../stats/htest-assoc';
import type { Rng } from '../../stats/rng';
import { acf, difference, effectiveSampleSize, randomWalk, simulateAR1 } from '../../stats/timeseries';
import { WEEKLY_PATTERN, generateSeries } from '../../world';

// ── świat pary pozornej i prawdziwej ──
export const N_DAYS = 100, WEEK = 7;
export const A_START = 500, A_SD = 15; // gracze w Galerii: błądzenie o dziennej zmianie 15 graczy
export const B_START = 4, B_SD = 0.08; // ładowanie Tarasu [s]: błądzenie o dziennej zmianie 0,08 s
export const C_BASE = 20, C_SLOPE = 0.04, C_NOISE = 0.5; // czas odpowiedzi serwera Galerii [ms] = 20 + 0,04 × gracze + szum
export const BAND = 0.2; // pas „świata bez związku” dla szeregów bez pamięci: ok. 1,96 / √100, zaokrąglone w górę
export const BIG = 0.5, MID = 0.3; // progi „dużej” i „średniej” korelacji
export const ALPHA = 0.05, Z95 = 1.96; // poziom istotności testu i kwantyl pasa 95%
export const PAIRS = 1000, CHUNK = 100;
export const STREAM_DATA = 1, STREAM_SIM = 2, STREAM_RHYTHM = 3, STREAM_SAND = 4, STREAM_TRAP1 = 17, STREAM_TRAP2 = 24;   // dobrane: przy ziarnie domyślnym |autokorelacja(1)| < 0,05 (pułapka 1) i |korelacja tydzień do tygodnia| < 0,1 (pułapka 2)
export const DEFAULT_SEED_104 = 1170;
export const STEP_ORDER = ['dwa', 'tysiac', 'roznicowanie', 'prawdziwy', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Korelacja zmian pary prawdziwej: 0,04 × 15 / √((0,04 × 15)² + 2 × 0,5²). */
export const R_DIFF_TRUE = (C_SLOPE * A_SD) / Math.sqrt((C_SLOPE * A_SD) ** 2 + 2 * C_NOISE ** 2);
/** Z przeliczenia offline (numpy, 400 000 par niezależnych szeregów błądzących po 100 dni). */
export const OFFLINE = {
  sdLevel: 0.49, big: 0.398, mid: 0.638, sig: 0.762, // poziomy: rozrzut korelacji, |r| > 0,5, |r| > 0,3, test „istotny”
  sdDiff: 0.101, bigDiff: 0.047, sigDiff: 0.05, // zmiany dzień do dnia: rozrzut, |r| > 0,2, test „istotny”
  pairs: 400000, trueCover: 0.9, // liczba par w przeliczeniu; odsetek par w podanym przedziale pary prawdziwej
  weekWalkSd: 0.22, // rozrzut korelacji zmian tydzień do tygodnia dwóch błądzeń
  trueLevel: 0.97, trueDiffLo: 0.53, trueDiffHi: 0.74, // para prawdziwa: poziomy, 90% par zmian
};
/** Wspólny rytm tygodniowy (pułapka 2 i para S): przeliczenie offline, 56 dni. */
export const RHYTHM_DAYS = 56;
export const S_TIME = { level: 20, amp: 1, noise: 0.3 }, S_SESS = { level: 2400, amp: 400, noise: 60 };
export const OFFLINE_RHYTHM = { level: 0.84, day: 0.74, week: 0 };
/** Różnicowanie szeregu bez pamięci: autokorelacja zmian przy opóźnieniu 1 i krotność odchylenia. */
export const OVERDIFF_ACF = -0.5, OVERDIFF_SD = Math.SQRT2;
export const TRAP1_DAYS = 200, TRAP1_LEVEL = 20, TRAP1_SD = 0.5, TRAP1_LAGS = 10;

// ── widoki: poziomy / zmiany dzień do dnia / zmiany tydzień do tygodnia ──
export type View = 'poziomy' | 'dzien' | 'tydzien';
export const LAG_OF: Record<View, number> = { poziomy: 0, dzien: 1, tydzien: WEEK };
export const VIEW_OPTIONS: Array<{ value: View; label: string }> = [
  { value: 'poziomy', label: 'poziomy' }, { value: 'dzien', label: 'zmiany dzień do dnia' }, { value: 'tydzien', label: 'zmiany tydzień do tygodnia' },
];
export const asView = (v: unknown): View => (v === 'dzien' || v === 'tydzien' ? v : 'poziomy');
export const shown = (xs: readonly number[], v: View): number[] => (v === 'poziomy' ? [...xs] : Array.from(difference(xs, LAG_OF[v])));
export const corrOf = (x: readonly number[], y: readonly number[], v: View): number => pearson(shown(x, v), shown(y, v));
export function testOf(x: readonly number[], y: readonly number[], v: View): { r: number; p: number; n: number } {
  const xs = shown(x, v), t = pearsonTest(xs, shown(y, v));
  return { r: t.statistic, p: t.pValue, n: xs.length };
}

const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
export const inBand = (r: number): boolean => Math.abs(r) <= BAND;

// ── dane pary: gracze (A), ładowanie Tarasu (B), serwer Galerii (C) ──
export interface DayData { a: number[]; b: number[]; c: number[] }
/** A i B to niezależne błądzenia, C zależy od A. Liczby całkowite graczy, sekundy i milisekundy do setnych. */
export function drawPair(env: Env, n: number = N_DAYS): DayData {
  const r = env.rng(STREAM_DATA), rA = r.fork(), rB = r.fork(), rC = r.fork();
  const a = Array.from(randomWalk(n, rA, A_SD, A_START), (v) => Math.round(v));
  const b = Array.from(randomWalk(n, rB, B_SD, B_START), (v) => round(v, 2));
  const c = a.map((x) => round(C_BASE + C_SLOPE * x + rC.normal(0, C_NOISE), 2));
  return { a, b, c };
}
/** Para S: czas klatki w Arenie i sesje na dobę — wspólny rytm tygodniowy i nic poza tym. */
export function drawRhythm(rng: Rng, n: number, on: boolean): { time: number[]; sessions: number[] } {
  const t = generateSeries({ points: n, level: S_TIME.level, weeklyAmplitude: on ? S_TIME.amp : 0, noiseSd: S_TIME.noise, noiseAutocorrelation: 0 }, rng.fork());
  const s = generateSeries({ points: n, level: S_SESS.level, weeklyAmplitude: on ? S_SESS.amp : 0, noiseSd: S_SESS.noise, noiseAutocorrelation: 0 }, rng.fork());
  return { time: Array.from(t.value, (v) => round(v, 2)), sessions: Array.from(s.value, (v) => Math.round(v)) };
}

// ── symulacja wielu par (piaskownica, kroki 2–3) ──
export interface SimConfig { n: number; memory: number; strength: number; noise: number; rhythm: boolean }
export const DEFAULT_CFG: SimConfig = { n: N_DAYS, memory: 1, strength: 0, noise: C_NOISE, rhythm: false };
export const RHYTHM_A = 40, RHYTHM_Y = 1;
/** Szereg z pamięcią: 1 = błądzenie (dzisiaj = wczoraj + zmiana), mniej = szereg wracający do poziomu (AR(1)). */
export function memorySeries(n: number, memory: number, step: number, start: number, rng: Rng): number[] {
  return memory >= 1 ? Array.from(randomWalk(n, rng, step, start)) : Array.from(simulateAR1(n, memory, step, rng), (v) => start + v);
}
/** Gracze (A) i druga metryka: własna część z pamięcią + siła × gracze (+ wspólny rytm tygodniowy). */
export function drawSim(c: SimConfig, r: Rng): { a: number[]; y: number[] } {
  const rA = r.fork(), rY = r.fork();
  const a = memorySeries(c.n, c.memory, A_SD, A_START, rA), own = memorySeries(c.n, c.memory, c.noise, C_BASE, rY);
  const y = own.map((v, t) => v + c.strength * a[t] + (c.rhythm ? RHYTHM_Y * WEEKLY_PATTERN[t % WEEK] : 0));
  return { a: a.map((v, t) => Math.round(v + (c.rhythm ? RHYTHM_A * WEEKLY_PATTERN[t % WEEK] : 0))), y: y.map((v) => round(v, 2)) };
}
export interface PairStats { level: number[]; day: number[]; week: number[] }
export function simulatePairs(c: SimConfig, rng: Rng, count: number): PairStats {
  const out: PairStats = { level: [], day: [], week: [] };
  for (let i = 0; i < count; i++) {
    const { a, y } = drawSim(c, rng);
    out.level.push(corrOf(a, y, 'poziomy'));
    out.day.push(corrOf(a, y, 'dzien'));
    out.week.push(corrOf(a, y, 'tydzien'));
  }
  return out;
}
export const joinStats = (a: PairStats, b: PairStats): PairStats => ({ level: [...a.level, ...b.level], day: [...a.day, ...b.day], week: [...a.week, ...b.week] });
export const EMPTY_STATS: PairStats = { level: [], day: [], week: [] };
export const statsOf = (s: PairStats, v: View): number[] => (v === 'poziomy' ? s.level : v === 'dzien' ? s.day : s.week);

const critCache = new Map<number, number>();
/** Najmniejsza |r|, przy której test korelacji na m punktach daje p < 0,05. */
export function rCrit(m: number): number {
  let v = critCache.get(m);
  if (v === undefined) {
    const df = m - 2, t = tQuantile(0.975, df);
    v = t / Math.sqrt(t * t + df);
    critCache.set(m, v);
  }
  return v;
}
export const share = (flags: readonly boolean[]): number => (flags.length === 0 ? 0 : flags.filter(Boolean).length / flags.length);
export interface SimSummary { count: number; spread: number; big: number; mid: number; band: number; sig: number }
/** Streszczenie korelacji z wielu par: rozrzut (przez liczbę par), odsetki |r| > 0,5, > 0,3, > 0,2 i „istotnych” (p < 0,05 przy m punktach). */
export function summarize(rs: readonly number[], m: number): SimSummary {
  const crit = rCrit(m);
  return {
    count: rs.length, spread: rs.length > 1 ? sd(rs, 0) : 0,
    big: share(rs.map((r) => Math.abs(r) > BIG)), mid: share(rs.map((r) => Math.abs(r) > MID)),
    band: share(rs.map((r) => Math.abs(r) > BAND)), sig: share(rs.map((r) => Math.abs(r) > crit)),
  };
}
/** Liczba punktów po przekształceniu. */
export const pointsOf = (n: number, v: View): number => n - LAG_OF[v];

const simCache = new Map<number, PairStats>();
/** Tysiąc par niezależnych błądzeń z kroków 2–3 (pamięć podręczna według ziarna). */
export function stepSimulation(env: Env): PairStats {
  const hit = simCache.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_SIM);
  let stats = EMPTY_STATS;
  for (let k = 0; k < PAIRS; k += CHUNK) stats = joinStats(stats, simulatePairs(DEFAULT_CFG, rng, CHUNK));
  if (simCache.size > 8) simCache.clear();
  simCache.set(env.seed, stats);
  return stats;
}

// ── statystyki jednego szeregu: autokorelacja(1), efekt schematu, efektywna liczebność (z pokazanej sumy) ──
export interface SeriesInfo { r1: number; sum: number; deff: number; neff: number }
export function seriesInfo(xs: readonly number[]): SeriesInfo {
  const e = effectiveSampleSize(xs), sum = round((e.inflation - 1) / 2, 2), deff = 1 + 2 * sum;
  return { r1: acf(xs, 1)[1], sum, deff, neff: xs.length / deff };
}

// ── predykcja z kroku 2 ──
export function bigShareVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = OFFLINE.big * 100;
  if (g <= 15) return 'daleko'; // „pas istotności” (5%) i „prawie nigdy”
  if (Math.abs(g - truth) <= 8) return 'trafione';
  return Math.abs(g - truth) <= 20 ? 'blisko' : 'daleko';
}

// ── zadanie 1 (stałe) ──
export const Z1 = { a: [10, 12, 11, 14, 16, 15, 18], b: [4.0, 4.1, 4.3, 4.4, 4.6, 4.7, 4.9] };
/** Korelacja zmian z zadania 1 — dokładne zero zapisane jako zero, nie 1e-16. */
export const z1Change = (): number => { const r = pearson(shown(Z1.a, 'dzien'), shown(Z1.b, 'dzien')); return Math.abs(r) < 1e-9 ? 0 : r; };

export const Z3 = { days: 90, r: 0.78 };

// ── zadanie 2 i pokazy: trzy pary ──
export type PairId = 'P' | 'R' | 'S';
export interface TriState { P: [number[], number[]]; R: [number[], number[]]; S: [number[], number[]] }
export function drawTriple(env: Env): TriState {
  const d = drawPair(env), s = drawRhythm(env.rng(STREAM_RHYTHM), N_DAYS, true);
  return { P: [d.a, d.b], R: [d.a, d.c], S: [s.time, s.sessions] };
}
