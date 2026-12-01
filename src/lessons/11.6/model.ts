import { sampleStandardGamma, tSf } from '../../stats/dist';
import { percentile } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { generateSeries } from '../../world';

// ── świat: historia Areny bez żadnej zmiany ──
export const DAYS = 56, PER_DAY = 40, LEVEL = 20, DAY_SD = 0.5, PHI = 0.5, AMP = 1, SESSION_SD = 2;
export const FAKE_DATE = 28, MARGIN = 7, TREND = -0.02, PHI_STRONG = 0.8, PHI_MAX_STEP = 0.8;
export const WORLDS = 1000, HISTORIES = 200, ALPHA = 0.05, BINS = 20, NW_LAG = 3, PER_DAY_MANY = 200, PER_DAY_FEW = 10;
export const STREAM_HIST = 1, STREAM_SIM = 2, STREAM_OTHER = 3, STREAM_TASK = 4;
export const DEFAULT_SEED_116 = 26;
export const WEEKS = DAYS / 7;

/** Wartości offline (Python, 8 000 losowań na wariant; percentyle historii z 5 000 historii) — kotwice do zdań „ok.”. */
export const OFFLINE = {
  sessions: 0.48, days: 0.10, phi0Days: 0.02, phi0Sessions: 0.33, phiStrongDays: 0.25, noRhythmDays: 0.20,
  trendSessions: 0.85, trendDays: 0.51, few: 0.23, many: 0.74, histN: 5000, histP10: 0.16, histP90: 0.86, histMean: 0.47, nwDays: 0.09,
  strict01: 0.36, doubled: 0.61,
} as const;

export const STEP_ORDER = ['historia', 'data', 'tysiac', 'dni', 'pamiec', 'trend', 'kalibracja', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface Config { perDay: number; daySd: number; phi: number; amp: number; trend: number; sessionSd: number; days: number }
export const BASE: Config = { perDay: PER_DAY, daySd: DAY_SD, phi: PHI, amp: AMP, trend: 0, sessionSd: SESSION_SD, days: DAYS };
export type Unit = 'sesje' | 'dni' | 'nw';

/** Streszczenie dni: średnia dnia i suma kwadratów odchyleń sesji od średniej dnia (wystarczą do testu na sesjach). */
export interface DayStats { days: number; perDay: number; mean: readonly number[]; ss: readonly number[] }
export interface History extends DayStats { level: readonly number[]; sessions: readonly number[]; jitter: readonly number[] }

function dayLevels(cfg: Config, rng: Rng): number[] {
  return Array.from(generateSeries({ points: cfg.days, level: LEVEL, trendPerDay: cfg.trend, weeklyAmplitude: cfg.amp, noiseSd: cfg.daySd, noiseAutocorrelation: cfg.phi }, rng).value);
}

/** Jedna historia z pojedynczymi sesjami (to, co widać na scenie). */
export function drawHistory(cfg: Config, rng: Rng): History {
  const level = dayLevels(cfg, rng.fork()), rs = rng.fork(), rj = rng.fork(), m = cfg.perDay;
  const sessions: number[] = [], jitter: number[] = [], mean: number[] = [], ss: number[] = [];
  for (let d = 0; d < cfg.days; d++) {
    let s = 0;
    for (let j = 0; j < m; j++) { const v = level[d] + rs.normal(0, cfg.sessionSd); sessions.push(v); jitter.push(rj.float() * 0.6 - 0.3); s += v; }
    const md = s / m;
    let q = 0; for (let j = 0; j < m; j++) q += (sessions[d * m + j] - md) ** 2;
    mean.push(md); ss.push(q);
  }
  return { days: cfg.days, perDay: m, level, sessions, jitter, mean, ss };
}

/** Świat do symulacji: średnia dnia z rozkładu średniej, suma kwadratów z rozkładu chi-kwadrat (bez losowania sesji). */
export function drawDayStats(cfg: Config, rng: Rng): DayStats {
  const level = dayLevels(cfg, rng.fork()), m = cfg.perDay, sdMean = cfg.sessionSd / Math.sqrt(m);
  const mean = level.map((l) => l + rng.normal(0, sdMean));
  const ss = level.map(() => cfg.sessionSd ** 2 * 2 * sampleStandardGamma(rng, (m - 1) / 2));
  return { days: cfg.days, perDay: m, mean, ss };
}

export interface Split { diff: number; se: number; p: number; n1: number; n2: number; sd1: number; sd2: number; m1: number; m2: number }

function welch(n1: number, s1: number, q1: number, n2: number, s2: number, q2: number): Split {
  const m1 = s1 / n1, m2 = s2 / n2;
  const v1 = Math.max(0, (q1 - n1 * m1 * m1) / (n1 - 1)), v2 = Math.max(0, (q2 - n2 * m2 * m2) / (n2 - 1));
  const a = v1 / n1, b = v2 / n2, se = Math.sqrt(a + b), diff = m2 - m1;
  const df = (a + b) ** 2 / (a * a / (n1 - 1) + b * b / (n2 - 1));
  const p = se > 0 ? 2 * tSf(Math.abs(diff / se), df) : 1;
  return { diff, se, p, n1, n2, sd1: Math.sqrt(v1), sd2: Math.sqrt(v2), m1: m1 + LEVEL, m2: m2 + LEVEL };
}

/** Naiwny test przed/po z datą t (dni < t to „przed”): jednostka = sesje, dni albo dni z błędami Neweya–Westa. */
export function testSplit(st: DayStats, t: number, unit: Unit): Split {
  const m = st.perDay;
  let s1 = 0, q1 = 0, s2 = 0, q2 = 0;
  for (let d = 0; d < st.days; d++) {
    const x = st.mean[d] - LEVEL;
    const s = unit === 'sesje' ? m * x : x, q = unit === 'sesje' ? st.ss[d] + m * x * x : x * x;
    if (d < t) { s1 += s; q1 += q; } else { s2 += s; q2 += q; }
  }
  const k = unit === 'sesje' ? m : 1, w = welch(t * k, s1, q1, (st.days - t) * k, s2, q2);
  if (unit !== 'nw') return w;
  const n = st.days, n1 = t, n2 = n - t, g: number[] = [];
  for (let d = 0; d < n; d++) g.push(d < t ? -(st.mean[d] - w.m1) / n1 : (st.mean[d] - w.m2) / n2);
  let v = 0;
  for (const x of g) v += x * x;
  for (let l = 1; l <= NW_LAG; l++) { let c = 0; for (let d = l; d < n; d++) c += g[d] * g[d - l]; v += 2 * (1 - l / (NW_LAG + 1)) * c; }
  const se = Math.sqrt(Math.max(0, v * n / (n - 2)));
  return { ...w, se, p: se > 0 ? 2 * tSf(Math.abs(w.diff / se), n - 2) : 1 };
}

export const dateRange = (days: number): number[] => Array.from({ length: days - 2 * MARGIN + 1 }, (_, i) => MARGIN + i);
export const rateOf = (ps: readonly number[]): number => (ps.length ? ps.filter((p) => p < ALPHA).length / ps.length : 0);
export function binsOf(ps: readonly number[]): number[] {
  const out = new Array<number>(BINS).fill(0);
  for (const p of ps) out[Math.min(BINS - 1, Math.floor(p * BINS))]++;
  return out;
}

/** Wynik serii fałszywych dat: wartości p obu jednostek dla tych samych światów i dat. */
export interface Sim { sesje: readonly number[]; dni: readonly number[]; nw: readonly number[]; dates: readonly number[] }
export const EMPTY_SIM: Sim = { sesje: [], dni: [], nw: [], dates: [] };

/** Jedno losowanie: nowy świat bez zmiany i losowa data z dni 7 … (dni − 7). */
export function simOne(cfg: Config, w: Rng, withNw = false): { sesje: number; dni: number; nw: number; date: number } {
  const st = drawDayStats(cfg, w), date = w.int(MARGIN, cfg.days - MARGIN);
  return { sesje: testSplit(st, date, 'sesje').p, dni: testSplit(st, date, 'dni').p, nw: withNw ? testSplit(st, date, 'nw').p : 1, date };
}
export function simulate(cfg: Config, rng: Rng, count: number = WORLDS, withNw = false): Sim {
  const sesje: number[] = [], dni: number[] = [], nw: number[] = [], dates: number[] = [];
  for (let i = 0; i < count; i++) { const r = simOne(cfg, rng.fork(), withNw); sesje.push(r.sesje); dni.push(r.dni); nw.push(r.nw); dates.push(r.date); }
  return { sesje, dni, nw, dates };
}

/** Wszystkie daty jednej historii (to, co analityk zrobi na swoich danych). */
export function allDates(st: DayStats, withNw = false): Sim {
  const dates = dateRange(st.days);
  return { dates, sesje: dates.map((t) => testSplit(st, t, 'sesje').p), dni: dates.map((t) => testSplit(st, t, 'dni').p), nw: withNw ? dates.map((t) => testSplit(st, t, 'nw').p) : dates.map(() => 1) };
}

/** Odsetki fałszywych alarmów (test na sesjach, wszystkie daty) w wielu historiach. */
export function historyRates(cfg: Config, rng: Rng, count: number = HISTORIES): { mean: number; p10: number; p90: number } {
  const rates: number[] = [];
  for (let h = 0; h < count; h++) rates.push(rateOf(allDates(drawDayStats(cfg, rng.fork())).sesje));
  return { mean: rates.reduce((a, b) => a + b, 0) / rates.length, p10: percentile(rates, 10), p90: percentile(rates, 90) };
}

/** Efektywna liczba dni przy pamięci φ (wzór z 10.2): liczba dni × (1 − φ) / (1 + φ). */
export const effectiveDays = (days: number, phi: number): number => days * (1 - phi) / (1 + phi);

/** Werdykt predykcji „ile na 100”: nazwana pomyłka (≤ próg) zawsze „daleko”. */
export function per100Verdict(guess: number, truth: number, namedMax: number, hit: number, near: number): 'trafione' | 'blisko' | 'daleko' {
  if (guess <= namedMax && truth > namedMax + hit) return 'daleko';
  const d = Math.abs(guess - truth);
  return d <= hit ? 'trafione' : d <= near ? 'blisko' : 'daleko';
}

