// Lekcja 10.8 — model: kalendarz 14 dni (pt tydzień wcześniej … czw po wdrożeniu), kompletność danych spóźnionych,
// przesunięcia od błędów okien porównania liczone z `rate` (bez losowania). Bez tekstów.
import type { Env } from '../../engine/types';
import { Rng } from '../../stats/rng';
import { alignToFullWeeks, completeDays } from '../../stats/timeseries';
import { HOURLY_RHYTHM, WEEKLY_PATTERN, WEEKLY_RHYTHM, generateHourlySessions } from '../../world';

export const DEFAULT_SEED_X = 3;
export const STREAM_DATA = 1;
/** Kalendarz kroków: dzień 0 = piątek tydzień przed wdrożeniem; build 1.6 wchodzi w dniu 7 (piątek) o 00:00. */
export const DAYS = 14, START_WD = 4, BUILD_DAY = 7, BUILD_NAME = '1.6';
/** Chwila raportu: poniedziałek (dzień 10) o 10:00, w godzinach od początku dnia 0. */
export const NOW_HOUR = 10, NOW = (BUILD_DAY + 3) * 24 + NOW_HOUR;
/** Kompletność: 85% sesji od razu, reszta z opóźnieniem wykładniczym, średnio 24 h. */
export const IMMEDIATE = 0.85, MEAN_DELAY = 24;
/** Czekanie na kompletność: 3 dni (pn 10:00 → czw 10:00) — domyślna pozycja suwaka w kroku 4. */
export const WAIT = 72, WAIT_MAX = 72, WAIT_STEP = 2;
export const ZONE = -5, HOLIDAY_DAY = 12, HOLIDAY_FACTOR = 1.5;
export const COMPLETE_TARGET = 0.99;
export const WD = ['pn', 'wt', 'śr', 'czw', 'pt', 'sob', 'nd'] as const;
export const WD_LONG = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'] as const;
export const wdOf = (d: number, startWd: number = START_WD): number => (((startWd + d) % 7) + 7) % 7;

export const STEP_ORDER = ['raport', 'niepelny', 'sklad', 'spoznione', 'strefa', 'swieto', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const sumOf = (xs: ArrayLike<number>): number => { let s = 0; for (let i = 0; i < xs.length; i++) s += xs[i]; return s; };
export const SUM_HOURLY = sumOf(HOURLY_RHYTHM);
/** Zaokrąglenie do 0,1 — tak pokazujemy sesje na dobę; średnie okien liczymy z pokazanych liczb. */
export const r1 = (x: number): number => Math.round(x * 10) / 10;
export const meanOf = (xs: readonly number[]): number => sumOf(xs) / xs.length;

/** Odsetek sesji jednej godziny, który jest już w bazie po `age` godzinach od środka tej godziny. */
export function arrival(age: number, imm: number = IMMEDIATE, delay: number = MEAN_DELAY): number {
  return age < 0 ? 0 : imm + (1 - imm) * (1 - Math.exp(-age / delay));
}
/** Godzina zaczynająca się w `start` (h) widziana w chwili R: 0, gdy jeszcze nie minęła; inaczej odsetek w bazie. */
export function hourInBase(R: number, start: number, imm: number = IMMEDIATE, delay: number = MEAN_DELAY): number {
  if (R < start + 1) return 0;
  return R === Infinity ? 1 : arrival(R - start - 0.5, imm, delay);
}
/** Część doby `day` (według rytmu dobowego), która w chwili R jest już w bazie. Godziny, które nie minęły, dają 0. */
export function dayInBase(R: number, day: number, imm: number = IMMEDIATE, delay: number = MEAN_DELAY): number {
  let s = 0;
  for (let h = 0; h < 24; h++) s += HOURLY_RHYTHM[h] * hourInBase(R, day * 24 + h, imm, delay);
  return s / SUM_HOURLY;
}
/** Część doby, która w chwili R już minęła (bez względu na to, czy dotarła do bazy). */
export function dayPassed(R: number, day: number): number {
  let s = 0;
  for (let h = 0; h < 24; h++) if (R >= day * 24 + h + 1) s += HOURLY_RHYTHM[h];
  return s / SUM_HOURLY;
}
/** Kompletność doby odczytanej T godzin po jej końcu (T = 10 → 92,7%). */
export const completenessAfter = (T: number): number => dayInBase(24 + T, 0);

/** PRAWDA: oczekiwane sesje na dobę w kalendarzu kroków (z `rate`, bez losowania). */
const TRUTH = generateHourlySessions({ days: DAYS, startWeekday: START_WD }, new Rng(0));
export const DAY_RATE: readonly number[] = Array.from({ length: DAYS }, (_, d) => sumOf(TRUTH.rate.subarray(d * 24, d * 24 + 24)));
export const HOUR_RATE: readonly number[] = Array.from(TRUTH.rate);

/** Dane jednego losowania: liczba sesji w każdej godzinie (Poisson wokół `rate`). */
export function drawCounts(env: Env): number[] {
  return Array.from(generateHourlySessions({ days: DAYS, startWeekday: START_WD }, env.rng(STREAM_DATA)).count);
}
/** Słupek dnia z danych: sesje, które już się wydarzyły, i te, które już są w bazie. */
export function dayBar(counts: readonly number[], d: number, R: number, opts: { immediateAll?: boolean; factor?: number } = {}): { happened: number; inBase: number } {
  let happened = 0, inBase = 0;
  const f = opts.factor ?? 1;
  for (let h = 0; h < 24; h++) {
    const c = counts[d * 24 + h] * f;
    if (R < d * 24 + h + 1) continue;
    happened += c;
    inBase += opts.immediateAll ? c : c * hourInBase(R, d * 24 + h);
  }
  return { happened, inBase };
}

// ───────────── wartości okien (prawda, zaokrąglone jak na ekranie) ─────────────

export type DayRange = readonly [number, number];
export const days = ([a, b]: DayRange): number[] => Array.from({ length: b - a }, (_, i) => a + i);
/** Sesje dnia widziane w chwili R (Infinity = komplet), opcjonalnie ze świętem. */
export function dayValue(d: number, R: number, holiday = false): number {
  const f = holiday && d === HOLIDAY_DAY ? HOLIDAY_FACTOR : 1;
  return r1(DAY_RATE[d] * f * (R === Infinity ? 1 : dayInBase(R, d)));
}
export interface WindowCalc { values: number[]; mean: number }
export function windowCalc(range: DayRange, R: number, holiday = false): WindowCalc {
  const values = days(range).map((d) => dayValue(d, R, holiday));
  return { values, mean: r1(meanOf(values)) };
}
/** Zmiana z ilorazu zaokrąglonego do 3 miejsc — tak, jak pokazujemy „po / przed = 0,962, więc zmiana = 0,962 − 1”. */
export const change = (after: number, before: number): number => Math.round((after / before) * 1000) / 1000 - 1;
export const rawChange = (after: number, before: number): number => after / before - 1;

export const W_BEFORE: DayRange = [3, 7];        // pn–czw przed wdrożeniem
export const W_REPORT: DayRange = [7, 11];       // pt–pn (poniedziałek do 10:00)
export const W_AFTER3: DayRange = [7, 10];       // pt–nd po
export const W_SAME: DayRange = [0, 3];          // pt–nd tydzień wcześniej
export const W_WEEK_BEFORE: DayRange = [0, 7];   // pt–czw przed
export const W_WEEK_AFTER: DayRange = [7, 14];   // pt–czw po

/** Dni sprzed wdrożenia traktujemy w krokach jako kompletne (w chwili raportu mają w bazie ≥ 99,6%). */
export const BEFORE = windowCalc(W_BEFORE, Infinity);
export const REPORT = windowCalc(W_REPORT, NOW);
export const AFTER3 = windowCalc(W_AFTER3, NOW);
export const SAME = windowCalc(W_SAME, Infinity);
export const afterAt = (wait: number): WindowCalc => windowCalc(W_AFTER3, NOW + wait);
export const WEEK_BEFORE = windowCalc(W_WEEK_BEFORE, Infinity);
export const weekAfter = (holiday: boolean): WindowCalc => windowCalc(W_WEEK_AFTER, Infinity, holiday);
/** Najstarszy dzień „przed” w chwili raportu: ile ma w bazie (uzasadnienie uproszczenia). */
export const BEFORE_MIN_COMPLETE = Math.min(...days(W_BEFORE).map((d) => dayInBase(NOW, d)));

export const CH_REPORT = change(REPORT.mean, BEFORE.mean);
export const CH_FULLDAYS = change(AFTER3.mean, BEFORE.mean);
export const CH_CALENDAR = change(SAME.mean, BEFORE.mean);
export const CH_SAMEDAYS = change(AFTER3.mean, SAME.mean);
export const chWait = (wait: number): number => change(afterAt(wait).mean, SAME.mean);
export const chHoliday = (holiday: boolean): number => change(weekAfter(holiday).mean, WEEK_BEFORE.mean);
export const CH_FINAL = chHoliday(false);
/** Udział poniedziałku w chwili raportu: minione godziny i to, co z nich już w bazie. */
export const MON_PASSED = dayPassed(NOW, 10), MON_IN_BASE = dayInBase(NOW, 10);
/** Czynniki łańcucha: skład dni × niepełny poniedziałek × spóźnione dane = raport / przed. */
export const F_CALENDAR = Math.round((SAME.mean / BEFORE.mean) * 1000) / 1000;
export const F_PARTIAL = Math.round((REPORT.mean / AFTER3.mean) * 1000) / 1000;
export const F_LATE = Math.round((AFTER3.mean / SAME.mean) * 1000) / 1000;
/** Kompletność niedzieli w chwili raportu (4 miejsca — do przeliczenia „obserwowane / kompletność”). */
export const SUN_C = Math.round(dayInBase(NOW, 9) * 10000) / 10000;

// ───────────── strefa czasowa ─────────────

/** Część doby (według rytmu dobowego) od godziny `fromHour` do końca doby. */
export const eveningShare = (fromHour: number): number => sumOf(HOURLY_RHYTHM.slice(fromHour)) / SUM_HOURLY;
/** Gracze z UTC−5: od 19:00 lokalnie zaczyna się następna doba UTC. */
export const UTC_CUT = 24 + ZONE;
export const SHARE_NEXT = Math.round(eveningShare(UTC_CUT) * 10000) / 10000;
export const SHARE_KEEP = Math.round((1 - SHARE_NEXT) * 10000) / 10000;
export const MON_LOCAL = r1(DAY_RATE[10]), SUN_LOCAL = r1(DAY_RATE[9]);
export const MON_UTC = r1(SHARE_KEEP * MON_LOCAL + SHARE_NEXT * SUN_LOCAL);
export const CH_UTC = change(MON_UTC, MON_LOCAL);
/** Typowa pomyłka w zadaniu 5: każda godzina równie ruchliwa (5 / 24). */
export const NAIVE_SHARE = -ZONE / 24;
export function shareVerdict(guessPct: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = 100 * eveningShare(UTC_CUT), naive = 100 * NAIVE_SHARE;
  if (guessPct >= 30 && guessPct <= 45) return 'trafione';
  if (Math.abs(guessPct - naive) < Math.abs(guessPct - truth)) return 'daleko';
  return guessPct >= 20 && guessPct <= 55 ? 'blisko' : 'daleko';
}

// ───────────── święto ─────────────
export const HOLIDAY_EXTRA = (HOLIDAY_FACTOR - 1) * r1(DAY_RATE[HOLIDAY_DAY]);
export const WEEK_SUM = r1(sumOf(DAY_RATE.slice(W_WEEK_BEFORE[0], W_WEEK_BEFORE[1])));

// ───────────── rytm czasu klatki (zadania 1–2) ─────────────
export const PAT_BEFORE = meanOf(WEEKLY_PATTERN.slice(0, 4));
export const PAT_AFTER = meanOf(WEEKLY_PATTERN.slice(4, 7));
export const PAT_SHIFT = PAT_AFTER - PAT_BEFORE;
/** Zadanie 1: przed = sob–pn, po = wt–czw. */
export const Z1_BEFORE_PAT = (WEEKLY_PATTERN[5] + WEEKLY_PATTERN[6] + WEEKLY_PATTERN[0]) / 3;
export const Z1_AFTER_PAT = (WEEKLY_PATTERN[1] + WEEKLY_PATTERN[2] + WEEKLY_PATTERN[3]) / 3;
export const Z1_BASE = 20, Z1_BEFORE = Z1_BASE + Z1_BEFORE_PAT, Z1_AFTER = Z1_BASE + Z1_AFTER_PAT;
export const WEEKEND_RATIO = (WEEKLY_RHYTHM[5] + WEEKLY_RHYTHM[6]) / 2 / WEEKLY_RHYTHM[0];

// ───────────── piaskownica ─────────────

export type WindowRule = 'wszystko' | 'pelne' | 'te-same' | 'tygodnie';
export interface SandboxCfg {
  wd: number; reading: number; length: number; rule: WindowRule; imm: number; delay: number; correct: boolean;
  zone: number; utc: boolean; holiday: number; factor: number; effect: number;
}
/** Wdrożenie w dniu 28 osi piaskownicy; 8 dni po; jeden dzień zapasu po obu stronach na przesunięcie strefy. */
export const SB_D0 = 28, SB_DAYS = SB_D0 + 8, SB_SHOW = 14;
export interface SandboxWorld { rate: number[]; count: number[] }
/** Godziny osi analityka (doba UTC albo lokalna): sesje lokalne przesunięte o strefę, efekt buildu po wdrożeniu. */
export function sandboxWorld(cfg: SandboxCfg, env: Env): SandboxWorld {
  const local = generateHourlySessions({
    days: SB_DAYS + 2, startWeekday: wdOf(-SB_D0 - 1, cfg.wd),
    holidays: cfg.holiday >= 0 ? [SB_D0 + cfg.holiday + 1] : [], holidayFactor: cfg.factor,
  }, env.rng(STREAM_DATA));
  const s = cfg.utc ? cfg.zone : 0, rate: number[] = [], count: number[] = [];
  for (let t = 0; t < SB_DAYS * 24; t++) {
    const li = t + s + 24, f = t >= SB_D0 * 24 ? 1 + cfg.effect : 1;
    rate.push(local.rate[li] * f);
    count.push(local.count[li] * f);
  }
  return { rate, count };
}
export interface SandboxReport { before: DayRange; after: DayRange; mBefore: number; mAfter: number; q: number }
/** Wartość dnia w osi piaskownicy: sesje w bazie (albo przeliczone przez kompletność = sesje, które minęły). */
function sbDay(hourly: readonly number[], d: number, cfg: SandboxCfg, R: number, deseason: boolean): number {
  let s = 0;
  for (let h = 0; h < 24; h++) {
    const t = d * 24 + h;
    if (R < t + 1) continue;
    s += hourly[t] * (cfg.correct ? 1 : arrival(R - t - 0.5, cfg.imm, cfg.delay));
  }
  return deseason ? s / (WEEKLY_RHYTHM[wdOf(d - SB_D0, cfg.wd)] / meanOf(WEEKLY_RHYTHM)) : s;
}
export function sandboxWindows(cfg: SandboxCfg): { before: DayRange; after: DayRange } {
  const R = SB_D0 * 24 + cfg.reading, D0 = SB_D0;
  const anyEnd = Math.ceil(R / 24), fullEnd = completeDays(0, R).endDay;
  if (cfg.rule === 'wszystko') return { before: [D0 - cfg.length, D0], after: [D0, Math.min(D0 + cfg.length, anyEnd)] };
  const m = Math.max(0, Math.min(D0 + cfg.length, fullEnd) - D0);
  if (cfg.rule === 'pelne') return { before: [D0 - cfg.length, D0], after: [D0, D0 + m] };
  if (cfg.rule === 'te-same') { const back = 7 * Math.ceil(m / 7); return { before: [D0 - back, D0 - back + m], after: [D0, D0 + m] }; }
  const a = alignToFullWeeks(D0, D0 + m, D0 % 7);
  return { before: [D0 - 7 * a.weeks, D0], after: [a.start, a.end] };
}
export function sandboxReport(hourly: readonly number[], cfg: SandboxCfg, deseason = false): SandboxReport {
  const { before, after } = sandboxWindows(cfg), R = SB_D0 * 24 + cfg.reading;
  const m = (r: DayRange): number => (r[1] > r[0] ? meanOf(days(r).map((d) => sbDay(hourly, d, cfg, R, deseason))) : NaN);
  const mBefore = m(before), mAfter = m(after);
  return { before, after, mBefore, mAfter, q: rawChange(mAfter, mBefore) };
}
/** Rozbicie przesunięcia: kolejne naprawy (strefa → święto → kompletność → niepełny dzień → skład dni), czynniki × . */
export const SB_PARTS = ['strefa', 'swieto', 'spoznione', 'niepelny', 'sklad'] as const;
export function sandboxDecomposition(cfg: SandboxCfg, env: Env): { q: number[]; factors: number[] } {
  const steps: SandboxCfg[] = [cfg];
  steps.push({ ...steps[0], utc: false });
  steps.push({ ...steps[1], holiday: -1 });
  steps.push({ ...steps[2], correct: true });
  steps.push({ ...steps[3], rule: steps[3].rule === 'wszystko' ? 'pelne' : steps[3].rule });
  const q = steps.map((c) => sandboxReport(sandboxWorld(c, env).rate, c).q);
  const last = steps[4];
  q.push(sandboxReport(sandboxWorld(last, env).rate, last, true).q);
  const factors = SB_PARTS.map((_, i) => (1 + q[i]) / (1 + q[i + 1]));
  return { q, factors };
}
