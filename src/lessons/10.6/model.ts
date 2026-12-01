// Lekcja 10.6 — Wykrywanie anomalii: stałe, dane, progi, karty i rachunki (bez tekstów).
import type { Env } from '../../engine/types';
import { MAD_TO_SD, mad, mean, median, sd } from '../../stats/describe';
import { normalSf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { cusumChart, falseAlarmsPerPeriod, seasonalThresholds, thresholdForFalseAlarms } from '../../stats/timeseries';
import { DAILY_PATTERN, generateSeries } from '../../world';

// ───────────── świat ─────────────
export const H_DAY = 24, H_WEEK = 168, DAYS_WEEK = 7, BASE_WEEKS = 4, LEVEL = 20, NOISE_SD = 0.4;
/** Pogorszenie: od środy 14:00 tygodnia obserwacji (godzina liczona od poniedziałku 0:00). */
export const STEP_HOUR = 2 * H_DAY + 14, STEP_SIZE = 0.4;
/** Pojedynczy wyskok we wtorek o 15:00. */
export const SPIKE_HOUR = H_DAY + 15, SPIKE_SIZE = 3;
/** Incydent w okresie bazowym: dzień 10 (licząc od 1), od 10:00 przez 8 godzin, +3 ms. */
export const INCIDENT_DAY = 10, INCIDENT_FROM = 10, INCIDENT_HOURS = 8, INCIDENT_SIZE = 3;
export const EVENING: [number, number] = [18, 21], NIGHT: [number, number] = [0, 6];
export const DAY_NAMES = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'] as const;
export const STREAM_DATA = 1, STREAM_SIM = 2;
export const DEFAULT_SEED_106 = 59;

// ───────────── progi i karty ─────────────
export const K_OLD = 2, BUDGET = 1, K_FINAL = 3, CUSUM_K = 0.5, CUSUM_H = 5, SENSITIVITY = 0.8, PROBLEMS = 0.5;
/** Próg na budżet 1 fałszywego alarmu tygodniowo (2,7504 → na suwaku co 0,05: 2,75). */
export const K_EXACT = thresholdForFalseAlarms(BUDGET, H_WEEK);
export const K_BUDGET = Math.round(K_EXACT * 20) / 20;
/** Symulacja (3 000 tygodni, progi sezonowe z 4 tygodni, odchylenie, k = 2,75): ok. 1,3 alarmu/tydzień; sprawdza test lekcji. */
export const SIM_ESTIMATED = 1.3;
/** Pułapka 2 (2 tygodnie, środek i rozrzut osobno dla każdej godziny, k = 2,75): ok. 3,3 (odchylenie) i ok. 7,6 (MAD) alarmu/tydzień. */
export const SIM_PER_HOUR_SD = 3.3, SIM_PER_HOUR_MAD = 7.6, TRAP2_WEEKS = 2;
/**
 * Reguła z odpowiedzi po sprawdzeniu symulacją: próg karty progowej i próg sumy CUSUM.
 * Symulacja (1 500 tygodni, progi sezonowe z 4 tygodni, mediana i MAD; ziarna 59 i 2): przy k = 3 i progu sumy 5
 * ok. 0,95 (karta progowa) i 0,67 (CUSUM) fałszywego alarmu tygodniowo; przy k = 3,25 i progu sumy 6 ok. 0,45 i 0,27. Sprawdza test lekcji.
 */
export const K_RULE = 3.25, CUSUM_H_RULE = 6;
export const SIM_RULE_THR = 0.95, SIM_RULE_CUS = 0.67, SIM_FINAL_THR = 0.45, SIM_FINAL_CUS = 0.27;

export const STEP_ORDER = ['stara', 'karta', 'sezon', 'ile', 'budzet', 'odporny', 'cusum', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
export const hourName = (t: number): string => `${DAY_NAMES[Math.floor(t / H_DAY) % DAYS_WEEK]} ${t % H_DAY}:00`;
export const inRange = (h: number, [a, b]: [number, number]): boolean => h >= a && h <= b;

// ───────────── dane ─────────────
/** Szereg godzinowy: okres bazowy (tygodnie) + tydzień obserwacji; rytm doby i szum, bez zdarzeń. */
export function drawBase(rng: Rng, baseWeeks = BASE_WEEKS, memory = 0): number[] {
  return Array.from(generateSeries({
    granularity: 'hour', points: (baseWeeks + 1) * H_WEEK, startWeekday: 0, level: LEVEL, weeklyAmplitude: 0, dailyAmplitude: 1,
    noiseSd: NOISE_SD, noiseAutocorrelation: memory, trendPerDay: 0, stepAt: null, stepSize: 0, spikeCount: 0,
  }, rng).value);
}
export const drawData = (env: Env): number[] => drawBase(env.rng(STREAM_DATA));

export interface Events { incident: boolean; step: number; spike: boolean }
export const NO_EVENTS: Events = { incident: false, step: 0, spike: false };
/** Dzień incydentu (przy krótkim okresie bazowym: ostatni dzień okresu). */
export const incidentDay = (baseWeeks: number): number => Math.min(INCIDENT_DAY, baseWeeks * DAYS_WEEK);
export function incidentHours(baseWeeks: number): number[] {
  const t0 = (incidentDay(baseWeeks) - 1) * H_DAY + INCIDENT_FROM;
  return Array.from({ length: INCIDENT_HOURS }, (_, i) => t0 + i);
}
export function withEvents(base: readonly number[], baseWeeks: number, ev: Events): number[] {
  const xs = base.slice(), b = baseWeeks * H_WEEK;
  if (ev.incident) for (const t of incidentHours(baseWeeks)) xs[t] += INCIDENT_SIZE;
  if (ev.step !== 0) for (let t = b + STEP_HOUR; t < xs.length; t++) xs[t] += ev.step;
  if (ev.spike) xs[b + SPIKE_HOUR] += SPIKE_SIZE;
  return xs;
}
/** Czy w godzinie tygodnia obserwacji działa prawdziwa zmiana. */
export const isReal = (t: number, ev: Events): boolean => (ev.step !== 0 && t >= STEP_HOUR) || (ev.spike && t === SPIKE_HOUR);

// ───────────── progi z okresu bazowego ─────────────
export type Mode = 'stale' | 'sezonowe' | 'osobno';
export type Spread = 'sd' | 'mad';
export interface Limits { center: number[]; spread: number[] }   // po 24 wartości (godzina doby)
const madNormal = (xs: readonly number[]): number => mad(xs) * MAD_TO_SD;

export function limitsOf(xs: readonly number[], baseLen: number, mode: Mode, spread: Spread): Limits {
  const base = xs.slice(0, baseLen), loc = spread === 'sd' ? mean : median;
  if (mode === 'osobno') {
    const st = seasonalThresholds(base, H_DAY, { k: 1, robust: spread === 'mad' });
    return { center: Array.from(st.center), spread: Array.from(st.spread) };
  }
  let center: number[];
  if (mode === 'stale') center = Array<number>(H_DAY).fill(loc(base));
  else center = Array.from({ length: H_DAY }, (_, h) => loc(base.filter((_v, t) => t % H_DAY === h)));
  const res = base.map((v, t) => v - center[t % H_DAY]);
  const s = spread === 'sd' ? sd(res, 1) : madNormal(res);
  return { center, spread: Array<number>(H_DAY).fill(s) };
}
/** Odchylenia od środka swojej godziny w okresie bazowym (do wzorów: MAD bez przeliczania). */
export function baseResiduals(xs: readonly number[], baseLen: number, spread: Spread): number[] {
  const lim = limitsOf(xs, baseLen, 'sezonowe', spread);
  return xs.slice(0, baseLen).map((v, t) => v - lim.center[t % H_DAY]);
}

export interface Analysis { lim: Limits; obs: number[]; z: number[]; alarms: number[]; cusum: { upper: number[]; lower: number[]; alarms: number[] } }
/** Karta progowa i CUSUM na tygodniu obserwacji (godziny 0…167 po okresie bazowym). */
export function analyze(xs: readonly number[], baseLen: number, mode: Mode, spread: Spread, k: number, ck = CUSUM_K, ch = CUSUM_H): Analysis {
  const lim = limitsOf(xs, baseLen, mode, spread), obs = xs.slice(baseLen);
  const z = obs.map((v, t) => (v - lim.center[t % H_DAY]) / lim.spread[t % H_DAY]);
  const alarms = z.flatMap((v, t) => (Math.abs(v) > k ? [t] : []));
  const c = cusumChart(z, { target: 0, sd: 1, k: ck, h: ch });
  return { lim, obs, z, alarms, cusum: { upper: Array.from(c.upper), lower: Array.from(c.lower), alarms: c.alarms.map((a) => a.index) } };
}
export interface Setup { baseWeeks: number; ev: Events; mode: Mode; spread: Spread; k: number; ck?: number; ch?: number }
export interface Run { xs: number[]; a: Analysis }
const runCache = new WeakMap<readonly number[], Map<string, Run>>();
/** Dane ze zdarzeniami + analiza; pamięć podręczna po surowym szeregu (klatki animacji, widoki). */
export function runOf(raw: readonly number[], s: Setup): Run {
  let m = runCache.get(raw);
  if (!m) { m = new Map(); runCache.set(raw, m); }
  const key = JSON.stringify(s);
  let r = m.get(key);
  if (!r) {
    const xs = withEvents(raw, s.baseWeeks, s.ev);
    r = { xs, a: analyze(xs, s.baseWeeks * H_WEEK, s.mode, s.spread, s.k, s.ck ?? CUSUM_K, s.ch ?? CUSUM_H) };
    m.set(key, r);
  }
  return r;
}
/** Ile godzin od początku pogorszenia do pierwszego alarmu (godzina zmiany = 1); null — brak alarmu. */
export function hoursToAlarm(alarms: readonly number[], from = STEP_HOUR): number | null {
  const a = alarms.find((t) => t >= from);
  return a === undefined ? null : a - from + 1;
}

// ───────────── rachunki bez losowania ─────────────
/** Ogon pokazywany we wzorach (6 miejsc) i oczekiwanie liczone z pokazanego ogona. */
export const tailShown = (k: number): number => roundTo(normalSf(k), 6);
export const expectedShown = (k: number): number => H_WEEK * 2 * tailShown(k);
export const expectedFalse = (k: number): number => falseAlarmsPerPeriod(k, H_WEEK);
export const TOTAL_SD = Math.sqrt(NOISE_SD ** 2 + DAILY_PATTERN.reduce((a, p) => a + p * p, 0) / H_DAY);
/** Stałe granice 20 ± k × odchylenie całkowite: oczekiwane alarmy w tygodniu, osobno dla każdej godziny doby. */
export function staticExpected(k: number): { perHour: number[]; total: number; evening: number; night: number } {
  const half = k * TOTAL_SD;
  const perHour = DAILY_PATTERN.map((p) => DAYS_WEEK * (normalSf((half - p) / NOISE_SD) + normalSf((half + p) / NOISE_SD)));
  const sumIf = (r: [number, number]): number => perHour.reduce((a, v, h) => a + (inRange(h, r) ? v : 0), 0);
  return { perHour, total: perHour.reduce((a, b) => a + b, 0), evening: sumIf(EVENING), night: sumIf(NIGHT) };
}
/** Szansa alarmu karty progowej w godzinie po przesunięciu o `shift` rozrzutów i średni czas do alarmu. */
export const hourAlarmChance = (k: number, shift: number): number => normalSf(k - shift) + normalSf(k + shift);

const arlCache = new Map<string, number>();
/** Średni czas do alarmu jednostronnej sumy (łańcuch Markowa Brooka–Evansa, 150 stanów). */
function oneSidedArl(mu: number, k: number, h: number, m = 150): number {
  const w = (2 * h) / (2 * m - 1), A: number[][] = [];
  const cdf = (x: number): number => 1 - normalSf(x);
  for (let i = 0; i < m; i++) {
    const row: number[] = [];
    for (let j = 0; j < m; j++) {
      const ci = i * w, cj = j * w;
      const q = j === 0 ? cdf(w / 2 - ci + k - mu) : cdf(cj + w / 2 - ci + k - mu) - cdf(cj - w / 2 - ci + k - mu);
      row.push((i === j ? 1 : 0) - q);
    }
    row.push(1);
    A.push(row);
  }
  for (let c = 0; c < m; c++) {   // eliminacja Gaussa z wyborem elementu głównego
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < m; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      if (f !== 0) for (let j = c; j <= m; j++) A[r][j] -= f * A[c][j];
    }
  }
  return A[0][m] / A[0][0];
}
/** Średni czas do alarmu karty CUSUM (obie strony) przy przesunięciu o `shift` rozrzutów. */
export function cusumArl(shift: number, k = CUSUM_K, h = CUSUM_H): number {
  const key = `${shift}|${k}|${h}`;
  let v = arlCache.get(key);
  if (v === undefined) { v = 1 / (1 / oneSidedArl(shift, k, h) + 1 / oneSidedArl(-shift, k, h)); arlCache.set(key, v); }
  return v;
}
/** Odsetek prawdziwych wśród alarmów: prawdziwe / (prawdziwe + fałszywe). */
export const trueShare = (k: number, problems = PROBLEMS, sens = SENSITIVITY): number => (problems * sens) / (problems * sens + expectedFalse(k));

// ───────────── symulacja wielu tygodni ─────────────
export interface SimCfg { baseWeeks: number; memory: number; mode: Mode; spread: Spread; k: number; ck: number; ch: number; shift: number }
export interface SimAcc { runs: number; thr: number; thrSq: number; cus: number; detThr: number; nThr: number; detCus: number; nCus: number }
export const emptyAcc = (): SimAcc => ({ runs: 0, thr: 0, thrSq: 0, cus: 0, detThr: 0, nThr: 0, detCus: 0, nCus: 0 });
export const SIM_RUNS = 1000, SIM_CHUNK = 50;
/**
 * Tygodnie bez zmian (shift = 0): nowe okno bazowe i tydzień obserwacji, liczba fałszywych alarmów obu kart.
 * Z pogorszeniem (shift > 0, od poniedziałku 0:00 tygodnia obserwacji): godziny do pierwszego alarmu.
 */
export function* simulate(cfg: SimCfg, rng: Rng, runs = SIM_RUNS): Generator<SimAcc, SimAcc, void> {
  let acc = emptyAcc();
  const baseLen = cfg.baseWeeks * H_WEEK;
  for (let i = 0; i < runs; i++) {
    const xs = withEvents(drawBase(rng.fork(), cfg.baseWeeks, cfg.memory), cfg.baseWeeks, NO_EVENTS);
    if (cfg.shift > 0) for (let t = baseLen; t < xs.length; t++) xs[t] += cfg.shift;
    const a = analyze(xs, baseLen, cfg.mode, cfg.spread, cfg.k, cfg.ck, cfg.ch);
    const next = { ...acc, runs: acc.runs + 1 };
    if (cfg.shift > 0) {
      const dt = hoursToAlarm(a.alarms, 0), dc = hoursToAlarm(a.cusum.alarms, 0);
      if (dt !== null) { next.detThr += dt; next.nThr += 1; }
      if (dc !== null) { next.detCus += dc; next.nCus += 1; }
    } else {
      next.thr += a.alarms.length; next.thrSq += a.alarms.length ** 2; next.cus += a.cusum.alarms.length;
    }
    acc = next;
    if ((i + 1) % SIM_CHUNK === 0 && i + 1 < runs) yield acc;
  }
  return acc;
}
