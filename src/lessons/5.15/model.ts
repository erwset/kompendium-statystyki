/**
 * Lekcja 5.15 — model: sesja wzorcowa (deterministyczna) i rachunki obu metod liczenia.
 * Zapis co klatkę: wiersz powstaje z każdą klatką, więc wierszy na sekundę = 1000 / czas klatki [ms].
 * Ziarno wpływa tylko na sprawdzenie na prawdziwych trajektoriach (krok 6 i akcja piaskownicy).
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS, FRAME_FACTOR, HARDWARE_SHARES, ZONES, generateTrajectory, sampleEveryFrame, trackTimeInZones } from '../../world';

const r6 = (x: number): number => Math.round(x * 1e6) / 1e6;
const loadOf = (id: string): number => ZONES.find((z) => z.id === id)!.load;

export const SESSION_S = 600;
export const SESSION_MIN = SESSION_S / 60;
export const ARENA_S = 240;
export const TARAS_S = SESSION_S - ARENA_S;
/** Czas klatki [ms] na sprzęcie średnim: Arena 12,5 × 1,6 = 20, Taras 12,5 × 0,8 = 10. */
export const ARENA_MS = r6(BASE_FRAME_MS * loadOf('arena') * FRAME_FACTOR[1]);
export const TARAS_MS = r6(BASE_FRAME_MS * loadOf('taras') * FRAME_FACTOR[1]);
/** Co która klatka jest rysowana w grzebieniu. */
export const COMB_STRIDE = 500;
/** Zapis co czas w piaskownicy [s]. */
export const INTERVAL_S = 0.1;
/** Zakładane 60 FPS z pułapki 2 i zadania 1. */
export const ASSUMED_FPS = 60;
export const REAL_SESSIONS = 5;
export const REAL_SESSIONS_SANDBOX = 50;
export const STREAM_REAL = 1;
export const DEFAULT_SEED_515 = 1;

export const STEP_ORDER = ['tabela', 'wiersze', 'szansa', 'waga', 'srednie', 'sprzet', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Liczby jednej sesji z dwiema strefami. `mode`: 'frame' = wiersz co klatkę, 'interval' = wiersz co 0,1 s. */
export interface Session {
  mode: 'frame' | 'interval';
  arenaS: number; tarasS: number; msA: number; msT: number;
  framesA: number; framesT: number; frames: number;
  /** Prawdziwy czas sesji = suma czasów klatek [s]. */
  totalS: number;
  rowsA: number; rowsT: number; rows: number;
  /** Czas w Arenie i na Tarasie [s]: po wierszach (udział wierszy × czas sesji) i ważony czasem (suma wag). */
  rowTimeA: number; rowTimeT: number; wTimeA: number; wTimeT: number;
  rowShareA: number; timeShareA: number; truthShareA: number;
  /** Średni czas klatki [ms]: po wierszach i ważony czasem trwania wiersza. */
  meanMsRows: number; meanMsTime: number;
  /** Średnia z kolumny fps po wierszach i FPS sesji (liczba klatek / czas). */
  meanFpsRows: number; fpsSession: number;
}

export function session(arenaS = ARENA_S, msA = ARENA_MS, msT = TARAS_MS, mode: 'frame' | 'interval' = 'frame'): Session {
  const tarasS = SESSION_S - arenaS;
  const framesA = Math.round((arenaS * 1000) / msA), framesT = Math.round((tarasS * 1000) / msT), frames = framesA + framesT;
  const realA = (framesA * msA) / 1000, realT = (framesT * msT) / 1000, totalS = realA + realT;
  const rowsA = mode === 'frame' ? framesA : Math.round(realA / INTERVAL_S), rowsT = mode === 'frame' ? framesT : Math.round(realT / INTERVAL_S);
  const rows = rowsA + rowsT;
  const holdA = mode === 'frame' ? msA / 1000 : INTERVAL_S, holdT = mode === 'frame' ? msT / 1000 : INTERVAL_S;
  const wTimeA = rowsA * holdA, wTimeT = rowsT * holdT, wTotal = wTimeA + wTimeT;
  const rowShareA = rowsA / rows;
  return {
    mode, arenaS, tarasS, msA, msT, framesA, framesT, frames, totalS, rowsA, rowsT, rows,
    rowTimeA: rowShareA * totalS, rowTimeT: (rowsT / rows) * totalS, wTimeA, wTimeT,
    rowShareA, timeShareA: wTimeA / wTotal, truthShareA: realA / totalS,
    meanMsRows: (rowsA * msA + rowsT * msT) / rows,
    meanMsTime: (wTimeA * msA + wTimeT * msT) / wTotal,
    meanFpsRows: (rowsA * (1000 / msA) + rowsT * (1000 / msT)) / rows,
    fpsSession: frames / totalS,
  };
}

/** Sesja wzorcowa z lekcji. */
export const BASE = session();
/** Wierszy na sekundę w strefie = 1000 / czas klatki [ms]. */
export const rowsPerSecond = (ms: number): number => 1000 / ms;

// ─────────────── trzy klasy sprzętu w Arenie (krok 6) ───────────────

/** Udział czasu gry w Arenie na słabym / średnim / mocnym sprzęcie. */
export const HW_TIME: readonly number[] = HARDWARE_SHARES;
export const HW_MS: readonly number[] = FRAME_FACTOR.map((f) => r6(ARENA_MS * f));
/** Wierszy na sekundę gry w Arenie (wszystkich graczy): udział czasu × 1000 / czas klatki. */
export const HW_ROWS_PER_S: readonly number[] = HW_TIME.map((s, i) => (s * 1000) / HW_MS[i]);
export const HW_ROWS_TOTAL = HW_ROWS_PER_S.reduce((a, b) => a + b, 0);
export const HW_ROW_SHARE: readonly number[] = HW_ROWS_PER_S.map((r) => r / HW_ROWS_TOTAL);
/** Średni czas klatki po wierszach = 1000 / wierszy na sekundę; ważony czasem = suma (udział czasu × czas klatki). */
export const HW_MEAN_ROWS = 1000 / HW_ROWS_TOTAL;
export const HW_MEAN_TIME = HW_TIME.reduce((a, s, i) => a + s * HW_MS[i], 0);
/** Pasy sprzętu na scenie: tyle sekund gry w Arenie, kreska = jedna klatka. */
export const HW_DEMO_S = 1.6;
export const hwTicks = (i: number, times: readonly number[] = HW_TIME): number => Math.round((HW_DEMO_S * times[i] * 1000) / HW_MS[i]);
/** Udziały wierszy przy dowolnym podziale czasu gry (czas klatki jak w Arenie). */
export function hwRowShares(times: readonly number[]): number[] {
  const per = times.map((s, i) => s / HW_MS[i]), tot = per.reduce((a, b) => a + b, 0);
  return per.map((r) => r / tot);
}
/** Zadanie 2: inny podział czasu gry w Arenie (turniej na sprzęcie szkolnym). */
export const TASK_TIME: readonly number[] = [0.5, 0.3, 0.2];

// ─────────────── prawdziwe trajektorie (sampleEveryFrame) ───────────────

export interface RealCheck { sessions: number; rowShare: number; timeShare: number; truthShare: number }
export const EMPTY_REAL: RealCheck = { sessions: 0, rowShare: 0, timeShare: 0, truthShare: 0 };

/** Dokłada jedną sesję (średni sprzęt, szum klatek) do sum; zwraca nowe sumy i udziały Areny. */
export interface RealSums { n: number; rowA: number; timeA: number; truthA: number; observed: number; total: number }
export const EMPTY_SUMS: RealSums = { n: 0, rowA: 0, timeA: 0, truthA: 0, observed: 0, total: 0 };
export function addRealSession(sums: RealSums, rng: Rng): RealSums {
  const traj = generateTrajectory({ dt: 0.5 }, rng.fork());
  const track = sampleEveryFrame(traj, { hardware: 1 }, rng.fork());
  const ps = trackTimeInZones(track, 'perSample'), tw = trackTimeInZones(track, 'timeWeighted');
  const observed = track.duration - track.times[0];
  return {
    n: sums.n + 1, rowA: sums.rowA + ps.seconds.arena, timeA: sums.timeA + tw.seconds.arena,
    truthA: sums.truthA + traj.truth.timeInZone.arena, observed: sums.observed + observed, total: sums.total + traj.duration,
  };
}
export const realOf = (s: RealSums): RealCheck =>
  s.n === 0 ? EMPTY_REAL : { sessions: s.n, rowShare: s.rowA / s.observed, timeShare: s.timeA / s.observed, truthShare: s.truthA / s.total };
export function drawReal(env: Env, n = REAL_SESSIONS): RealCheck {
  const rng = env.rng(STREAM_REAL);
  let sums = EMPTY_SUMS;
  for (let k = 0; k < n; k++) sums = addRealSession(sums, rng.fork());
  return realOf(sums);
}

/** Minuty Tarasu policzone z udziału wierszy (predykcja kroku 2): 36 000 / 48 000 × 10 = 7,5. */
export const TARAS_ROW_MIN = (BASE.rowsT / BASE.rows) * SESSION_MIN;
/** Ocena predykcji w minutach (krok 2, Taras): nazwana pomyłka „6 min” (czas z nagrania) nigdy nie jest „blisko”. */
export function minutesVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - TARAS_ROW_MIN);
  if (d <= 0.25) return 'trafione';
  if (Math.abs(g - TARAS_S / 60) <= 0.5) return 'daleko';
  return d <= 1 ? 'blisko' : 'daleko';
}
