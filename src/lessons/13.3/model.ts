/** Lekcja 13.3 — model raportu z testu poprawki 1.7 (stałe i czyste obliczenia, bez tekstów). */
import type { Env } from '../../engine/types';
import { boxplotStats, mean, median, pearson } from '../../stats/describe';
import { chi2Sf, gammaDist, normalSf } from '../../stats/dist';
import { WEEKLY_PATTERN } from '../../world';

// ── wynik testu (stałe zgodne z 13.2) ──
export const RATE_BEFORE = 2;           // przycięcia na godzinę na słabym sprzęcie w buildzie 1.5
export const RATE_HOLD = 6;             // grupa wstrzymana (1.6)
export const RATE_TEST = 4.7;           // grupa testowa (1.7)
export const SD_HOLD = 5;               // rozrzut między graczami (z planu 13.2)
export const GAMMA_SHAPE = (RATE_HOLD / SD_HOLD) ** 2;   // 1,44
export const SD_TEST = RATE_TEST / Math.sqrt(GAMMA_SHAPE); // ten sam kształt → rozrzut 3,9
export const N_GROUP = 1000;
export const Z_CI = 1.96;
export const THRESHOLD = 1;             // próg ważności z planu 13.2
export const DIFF = RATE_TEST - RATE_HOLD;               // −1,3
export const TAIL_CUT = 15;             // „gracze powyżej 15 przycięć na godzinę”
export const TOP_SHARE = 0.2;           // pułapka 3: poprawa tylko dla 20% najgorszych
export const OVERLAP_EFFECT = -0.5;     // pokaz nakładania w kroku 6
export const TRAP1_MIN = -0.7, TRAP1_MAX = -0.3;
// zabezpieczenie i sprawdziany (z analizy testu)
export const LOAD_DIFF = 0.2, LOAD_LO = 0.1, LOAD_HI = 0.3, LOAD_MARGIN = 0.5;
export const SRM_A = 1004, SRM_B = 996;
export const PLACEBO = -0.02, PLACEBO_LO = -0.1, PLACEBO_HI = 0.06;
// historia dzienna
export const DAYS_15 = 28, DAYS_16 = 28, DAYS_TEST = 14, DAYS = DAYS_15 + DAYS_16 + DAYS_TEST;
export const DAY_16 = DAYS_15, DAY_TEST = DAYS_15 + DAYS_16;   // dzień wydania 1.6 i startu testu
export const DAILY_SD = 0.3, PLAYERS_BASE = 1000, PLAYERS_TREND = 3, PLAYERS_WEEK = 120, PLAYERS_SD = 30;
export const STREAM_JITTER = 1, STREAM_DAILY = 2;
export const DEFAULT_SEED_X = 7;

export const STEP_ORDER = ['odpowiedz', 'liczba', 'zalozenia', 'efekt', 'os', 'wasy', 'gracze', 'okno', 'raport'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Zaokrąglenie „od połowy w górę”. */
export const rnd = (x: number, k: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** k * (1 + Number.EPSILON))) / 10 ** k;

// ── niepewność ──
export const seMean = (sd: number, n: number): number => sd / Math.sqrt(n);
export const seDiff = (sd: number, n: number): number => sd * Math.sqrt(2 / n);
export const SE_DIFF = seDiff(SD_HOLD, N_GROUP);
export const HALF = Z_CI * SE_DIFF;
export const CI_LO = DIFF - HALF, CI_HI = DIFF + HALF;
export const REL = DIFF / RATE_HOLD;
export const REL_LO = CI_LO / RATE_HOLD, REL_HI = CI_HI / RATE_HOLD;
export const SE_ONE = seMean(SD_HOLD, N_GROUP);
export const CI_ONE = Z_CI * SE_ONE;
export const SRM_CHI = ((SRM_A - (SRM_A + SRM_B) / 2) ** 2 + (SRM_B - (SRM_A + SRM_B) / 2) ** 2) / ((SRM_A + SRM_B) / 2);
export const SRM_P = chi2Sf(SRM_CHI, 1);

export type Whisker = 'sd' | 'se' | 'ci';
export const WHISKERS: readonly Whisker[] = ['sd', 'se', 'ci'];
export function whiskerHalf(kind: Whisker, sd: number, n: number): number {
  return kind === 'sd' ? sd : kind === 'se' ? seMean(sd, n) : Z_CI * seMean(sd, n);
}

export interface Overlap {
  effect: number; n: number; se: number;
  a: [number, number]; b: [number, number];
  overlaps: boolean; diffLo: number; diffHi: number; p: number; significant: boolean;
}
/** Pokaz nakładania: grupa 1.6 (6,0) i grupa ze zmianą o `effect`, przedziały 95% grup i przedział różnicy. */
export function overlapOf(effect: number, n: number = N_GROUP, sd: number = SD_HOLD): Overlap {
  const h1 = Z_CI * seMean(sd, n), se = seDiff(sd, n), hd = Z_CI * se, mB = RATE_HOLD + effect;
  const a: [number, number] = [RATE_HOLD - h1, RATE_HOLD + h1], b: [number, number] = [mB - h1, mB + h1];
  const p = Math.abs(effect) < 1e-12 ? 1 : 2 * normalSf(Math.abs(effect) / se);
  return { effect, n, se, a, b, overlaps: b[1] >= a[0] && a[1] >= b[0], diffLo: effect - hd, diffHi: effect + hd, p, significant: effect + hd < 0 || effect - hd > 0 };
}
/** Pas efektów, przy których przedziały grup zachodzą, a różnica jest istotna (równe grupy). */
export const bandOf = (n: number = N_GROUP, sd: number = SD_HOLD): [number, number] => [-2 * Z_CI * seMean(sd, n), -Z_CI * seDiff(sd, n)];

// ── geometria słupków ──
/** Wysokość słupka nad początkiem osi (ucięta część nie istnieje na rysunku). */
export const barHeight = (v: number, start: number): number => Math.max(0, v - start);
/** „Wygląda na”: o ile krótszy jest słupek mniejszy — z wysokości na rysunku. */
export const lookShrink = (small: number, big: number, start: number): number => 1 - barHeight(small, start) / barHeight(big, start);
export const trueShrink = (small: number, big: number): number => (big - small) / big;
export const LOOK_45 = lookShrink(RATE_TEST, RATE_HOLD, 4.5);
export const AXIS_DRAFT = 4.5;

/** Predykcja kroku 5: trafione w granicach odczytu, „prawdziwy spadek” zawsze daleko. */
export function shrinkVerdict(guessPct: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = lookShrink(RATE_TEST, RATE_HOLD, AXIS_DRAFT) * 100, d = Math.abs(guessPct - truth);
  if (d <= 2) return 'trafione';
  if (Math.abs(guessPct - trueShrink(RATE_TEST, RATE_HOLD) * 100) < d) return 'daleko';
  return d <= 8 ? 'blisko' : 'daleko';
}

// ── gracze (wartości stałe: kwantyle rozkładu gamma; od ziarna zależy tylko rozsunięcie w poziomie) ──
let cache: { hold: number[]; test: number[]; top: number[] } | null = null;
function players(): { hold: number[]; test: number[]; top: number[] } {
  if (cache) return cache;
  const g = gammaDist(GAMMA_SHAPE, RATE_HOLD / GAMMA_SHAPE);
  const hold = Array.from({ length: N_GROUP }, (_, i) => g.quantile((i + 0.5) / N_GROUP));
  const test = hold.map((v) => (v * RATE_TEST) / RATE_HOLD);
  // pułapka 3: tylko 20% najgorszych dostaje mnożnik dający ten sam spadek średniej
  const cut = Math.round(N_GROUP * (1 - TOP_SHARE));
  const topMean = mean(hold.slice(cut));
  const f = 1 - (RATE_HOLD - RATE_TEST) / (TOP_SHARE * topMean);
  const top = hold.map((v, i) => (i >= cut ? v * f : v));
  cache = { hold, test, top };
  return cache;
}
export const holdPlayers = (): readonly number[] => players().hold;
export const testPlayers = (): readonly number[] => players().test;
export const topOnlyPlayers = (): readonly number[] => players().top;
export interface TopWorld { cutValue: number; topMean: number; factor: number; minAfter: number }
export function topWorld(): TopWorld {
  const h = players().hold, cut = Math.round(N_GROUP * (1 - TOP_SHARE));
  const topMean = mean(h.slice(cut)), factor = 1 - (RATE_HOLD - RATE_TEST) / (TOP_SHARE * topMean);
  return { cutValue: h[cut], topMean, factor, minAfter: h[cut] * factor };
}
export interface GroupSummary { mean: number; median: number; q1: number; q3: number; whiskerLow: number; whiskerHigh: number; tail: number }
export function summarize(xs: readonly number[]): GroupSummary {
  const b = boxplotStats(xs);
  return { mean: mean(xs), median: median(xs), q1: b.q1, q3: b.q3, whiskerLow: b.whiskerLow, whiskerHigh: b.whiskerHigh, tail: xs.filter((v) => v > TAIL_CUT).length / xs.length };
}
/** Rozsunięcie punktów w poziomie: 2 × N liczb z (0, 1). */
export function jitter(env: Env): number[] {
  const r = env.rng(STREAM_JITTER);
  return Array.from({ length: 2 * N_GROUP }, () => r.float());
}

// ── historia dzienna ──
export interface Daily { hold: number[]; test: number[]; active: number[] }
/** Dzienne przycięcia na godzinę (słaby sprzęt): 1.5 → 1.6 → test (grupa wstrzymana i 1.7) oraz aktywni gracze. */
export function drawDaily(env: Env): Daily {
  const r = env.rng(STREAM_DAILY);
  const hold = Array.from({ length: DAYS }, (_, d) => Math.max(0, (d < DAY_16 ? RATE_BEFORE : RATE_HOLD) + r.normal(0, DAILY_SD)));
  const test = Array.from({ length: DAYS_TEST }, () => Math.max(0, RATE_TEST + r.normal(0, DAILY_SD)));
  const active = Array.from({ length: DAYS }, (_, d) => PLAYERS_BASE + PLAYERS_TREND * d + PLAYERS_WEEK * WEEKLY_PATTERN[d % 7] + r.normal(0, PLAYERS_SD));
  return { hold, test, active };
}
export const dailyCorrelation = (d: Daily): number => pearson(d.active, d.hold);
export const levelMean = (xs: readonly number[], from: number, to: number): number => mean(xs.slice(from, to));
