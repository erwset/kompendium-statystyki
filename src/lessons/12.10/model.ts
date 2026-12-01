/**
 * Lekcja 12.10 — model: lejek w sesji (liczby stałe) i dwie kohorty graczy (build 1.5 i 1.6) z czasem do powrotu.
 *
 * UWAGA o kierunku krzywej: funkcje z src/stats/survival.ts liczą „przetrwanie” (zdarzenie = koniec). Tu zdarzeniem
 * jest POWRÓT gracza, więc „przetrwanie” = odsetek jeszcze niepowracających, a retencja do dnia N = 1 − survivalAt(N).
 *
 * Dni są całkowite: gracz zaczyna w dniu `start`, wraca po `returnAfter` dniach (1, 2, …) albo nigdy (null).
 * Okno obserwacji = dzień eksportu − start. Powrót widać, gdy returnAfter ≤ okno; inaczej gracz jest urwany w chwili eksportu.
 */
import type { Env } from '../../engine/types';
import { normalQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { kaplanMeier } from '../../stats/survival';

// ── lejek (kroki 1–2) ──
export const FUNNEL = { sessions: 1000, tunnel: 600, arenaAfter: 450, task: 180, arenaAny: 570 } as const;
export const ARENA_OTHER = FUNNEL.arenaAny - FUNNEL.arenaAfter;

// ── kohorty ──
export interface CohortSpec { build: '1.5' | '1.6'; share: number; firstDay: number; lastDay: number }
export const C15: CohortSpec = { build: '1.5', share: 0.5, firstDay: 14, lastDay: 27 };
export const C16: CohortSpec = { build: '1.6', share: 0.55, firstDay: 28, lastDay: 37 };
export const N_PLAYERS = 600, MEAN_RETURN = 3, EXPORT_DAY = 38, LATER_EXPORT = 45, HORIZON = 7, MIN_AT_RISK = 30, MAX_DAY = 14;
export const STREAM_COHORTS = 1, STREAM_SIMS = 2, DEFAULT_SEED_12_10 = 24;
export const Z95 = normalQuantile(0.975);
/** Co który gracz trafia na rysunek (40 linii na kohortę). */
export const DRAWN_PER_COHORT = 40;

export const STEP_ORDER = ['lejek', 'kolejnosc', 'retencja', 'okno', 'dojrzali', 'krzywa', 'horyzont', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface Player { start: number; returnAfter: number | null }

/** Prawdziwa retencja N-dniowa modelu: udział wracających × (1 − e^(−N / średni czas)). */
export const trueRetention = (share: number, horizon: number, meanReturn = MEAN_RETURN): number => share * (1 - Math.exp(-horizon / meanReturn));

/** Oczekiwany „wrócił do dziś” (bez losowania): średnia po dniach startu z udział × (1 − e^(−okno / średni czas)). */
export function expectedToday(c: CohortSpec, exportDay: number, meanReturn = MEAN_RETURN): number {
  let t = 0;
  for (let d = c.firstDay; d <= c.lastDay; d++) t += 1 - Math.exp(-Math.max(0, exportDay - d) / meanReturn);
  return (c.share * t) / (c.lastDay - c.firstDay + 1);
}

/**
 * Kohorta: każdy gracz zużywa trzy liczby losowe zawsze w tej samej kolejności (start, czy wraca, kiedy),
 * więc zmiana udziału lub średniego czasu w piaskownicy nie przestawia pozostałych graczy.
 */
export function drawCohort(rng: Rng, n: number, share: number, firstDay: number, lastDay: number, meanReturn = MEAN_RETURN): Player[] {
  const out: Player[] = [];
  const days = Math.max(1, lastDay - firstDay + 1);
  for (let i = 0; i < n; i++) {
    const u1 = rng.float(), u2 = rng.float(), u3 = rng.float();
    const start = firstDay + Math.min(days - 1, Math.floor(u1 * days));
    out.push({ start, returnAfter: u2 < share ? Math.max(1, Math.ceil(-meanReturn * Math.log(1 - u3))) : null });
  }
  return out;
}

export function drawLessonCohorts(env: Env): { p15: Player[]; p16: Player[] } {
  const r = env.rng(STREAM_COHORTS);
  const a = r.fork(), b = r.fork();
  return { p15: drawCohort(a, N_PLAYERS, C15.share, C15.firstDay, C15.lastDay), p16: drawCohort(b, N_PLAYERS, C16.share, C16.firstDay, C16.lastDay) };
}

// ── obserwacja w dniu eksportu i metody ──
export interface Obs { times: Float64Array; events: Uint8Array; windows: Int32Array; n: number }

export function observe(players: readonly Player[], exportDay: number): Obs {
  const n = players.length;
  const times = new Float64Array(n), events = new Uint8Array(n), windows = new Int32Array(n);
  players.forEach((p, i) => {
    const w = Math.max(0, exportDay - p.start);
    windows[i] = w;
    const back = p.returnAfter !== null && p.returnAfter <= w;
    events[i] = back ? 1 : 0;
    times[i] = back ? (p.returnAfter as number) : w;
  });
  return { times, events, windows, n };
}

export interface Estimate { value: number; se: number; lower: number; upper: number; count: number }

/** „Wrócił do dziś”: wszyscy, którzy wrócili przed eksportem, przez wszystkich. */
export function naiveToday(o: Obs): number {
  let k = 0;
  for (let i = 0; i < o.n; i++) k += o.events[i];
  return o.n > 0 ? k / o.n : 0;
}
/** „Wrócił w ciągu N dni / wszyscy” — urwani przed N. dniem liczeni jak niepowracający. */
export function naiveWithin(o: Obs, horizon: number): number {
  let k = 0;
  for (let i = 0; i < o.n; i++) if (o.events[i] === 1 && o.times[i] <= horizon) k++;
  return o.n > 0 ? k / o.n : 0;
}
/** Tylko dojrzali (okno ≥ N dni): odsetek, który wrócił w ciągu N dni; błąd = pierwiastek z (odsetek × (1 − odsetek) / liczba dojrzałych). */
export function matureRetention(o: Obs, horizon: number): Estimate {
  let m = 0, k = 0;
  for (let i = 0; i < o.n; i++) {
    if (o.windows[i] < horizon) continue;
    m++;
    if (o.events[i] === 1 && o.times[i] <= horizon) k++;
  }
  if (m === 0) return { value: NaN, se: NaN, lower: NaN, upper: NaN, count: 0 };
  const p = k / m, se = Math.sqrt((p * (1 - p)) / m);
  return { value: p, se, lower: p - Z95 * se, upper: p + Z95 * se, count: m };
}

/** Wiersz krzywej powrotów w dniu d: narażeni, powroty w tym dniu, odsetek jeszcze niepowracających i retencja. */
export interface CurveDay { day: number; atRisk: number; returns: number; notBack: number; retention: number; se: number; lower: number; upper: number }

/** Krzywa powrotów (Kaplan–Meier, zdarzenie = powrót) w dniach 0…maxDay. Przedział log-log z funkcji przetrwania, odwrócony. */
export function returnCurve(o: Obs, maxDay = MAX_DAY): CurveDay[] {
  const km = kaplanMeier(o.times, o.events);
  const out: CurveDay[] = [];
  let k = 0;
  let last = { survival: 1, standardError: 0, lower: 1, upper: 1 };
  for (let d = 0; d <= maxDay; d++) {
    let returns = 0;
    while (k < km.rows.length && km.rows[k].time <= d) {
      if (km.rows[k].time === d) returns = km.rows[k].events;
      last = km.rows[k];
      k++;
    }
    let atRisk = 0;
    for (let i = 0; i < o.n; i++) if (o.times[i] >= d) atRisk++;
    const s = last.survival;
    out.push({ day: d, atRisk, returns, notBack: s, retention: 1 - s, se: s === 0 ? 0 : last.standardError, lower: 1 - last.upper, upper: 1 - last.lower });
  }
  return out;
}

/** Ostatni dzień (1…maxDay), w którym narażonych jest co najmniej `min` (0, gdy żaden). */
export function lastDayWithAtRisk(curve: readonly CurveDay[], min = MIN_AT_RISK): number {
  let last = 0;
  for (const c of curve) if (c.day >= 1 && c.atRisk >= min) last = c.day;
  return last;
}
/** Ostatni dzień, do którego sięga obserwacja (największe okno) — dalej krzywej nie rysujemy. */
export const lastObservedDay = (o: Obs): number => { let m = 0; for (let i = 0; i < o.n; i++) m = Math.max(m, o.times[i]); return m; };

/** Komplet liczb jednego eksportu dla obu kohort — w pamięci podręcznej (stan lekcji jest niezmienny). */
export interface Analysis {
  exportDay: number; o15: Obs; o16: Obs; curve15: CurveDay[]; curve16: CurveDay[];
  today15: number; today16: number; within15: number; within16: number;
  mature15: Estimate; mature16: Estimate; last15: number; last16: number; lastOk16: number;
}
const cache = new WeakMap<readonly Player[], WeakMap<readonly Player[], Map<string, Analysis>>>();
export function analyze(p15: readonly Player[], p16: readonly Player[], exportDay: number, horizon = HORIZON): Analysis {
  let byP16 = cache.get(p15);
  if (!byP16) { byP16 = new WeakMap(); cache.set(p15, byP16); }
  let m = byP16.get(p16);
  if (!m) { m = new Map(); byP16.set(p16, m); }
  const key = `${exportDay}|${horizon}`;
  const hit = m.get(key);
  if (hit) return hit;
  const o15 = observe(p15, exportDay), o16 = observe(p16, exportDay);
  const curve15 = returnCurve(o15), curve16 = returnCurve(o16);
  const a: Analysis = {
    exportDay, o15, o16, curve15, curve16,
    today15: naiveToday(o15), today16: naiveToday(o16), within15: naiveWithin(o15, horizon), within16: naiveWithin(o16, horizon),
    mature15: matureRetention(o15, horizon), mature16: matureRetention(o16, horizon),
    last15: lastObservedDay(o15), last16: lastObservedDay(o16), lastOk16: lastDayWithAtRisk(curve16),
  };
  m.set(key, a);
  return a;
}

// ── liczby pokazywane (procenty z jednym miejscem) i porównanie w jednym dniu ──
/** Zaokrąglenie do jednego miejsca (procenty i punkty procentowe tak są pokazywane w całej lekcji). */
export const r1 = (x: number): number => Math.round(x * 10 * (1 + Number.EPSILON)) / 10;
export const pct1 = (x: number): number => r1(x * 100);

/**
 * Porównanie krzywych w dniu d na POKAZANYCH liczbach (procenty i błędy z jednym miejscem):
 * różnica = retencja 1.6 − retencja 1.5; błąd różnicy = pierwiastek z (błąd 1.5² + błąd 1.6²); przedział = różnica ± 1,96 × błąd.
 */
export interface Comparison { day: number; r15: number; r16: number; se15: number; se16: number; diff: number; se: number; seShown: number; lower: number; upper: number }
export function compareAt(a: Analysis, day: number): Comparison {
  const c15 = a.curve15[day], c16 = a.curve16[day];
  const r15 = pct1(c15.retention), r16 = pct1(c16.retention), se15 = pct1(c15.se), se16 = pct1(c16.se);
  const diff = r1(r16 - r15), se = Math.sqrt(se15 ** 2 + se16 ** 2), seShown = r1(se);
  return { day, r15, r16, se15, se16, diff, se, seShown, lower: diff - Z95_SHOWN * seShown, upper: diff + Z95_SHOWN * seShown };
}
/** Mnożnik przedziału 95% pokazywany w tekstach (1,96). */
export const Z95_SHOWN = 1.96;

/** Werdykt predykcji „który build ma lepszą retencję” (krok 4). Nazwana pomyłka (1.5) zawsze „daleko”. */
export function buildVerdict(answer: string): 'trafione' | 'blisko' | 'daleko' {
  if (answer === 'niewiadomo') return 'trafione';
  if (answer === '16') return 'blisko';
  return 'daleko';
}

/** Werdykt predykcji „wrócił do dziś dla 1.6 przy eksporcie w dniu 45” (w procentach). Nazwana pomyłka: liczba sprzed tygodnia. */
export function laterVerdict(guessPct: number, truthPct: number, oldPct: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guessPct - truthPct);
  if (d <= 3) return 'trafione';
  if (Math.abs(guessPct - oldPct) < d) return 'daleko';
  return d <= 8 ? 'blisko' : 'daleko';
}
