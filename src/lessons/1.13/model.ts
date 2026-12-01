/**
 * Lekcja 1.13 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dane kroków są stałe (specyfikacja): trzech graczy, sześć sesji, próbka = pomiar czasu klatki co 1 s.
 * Ziarno losuje tylko szum POJEDYNCZYCH próbek wewnątrz sesji; szum jest przesunięty tak, żeby średnia każdej
 * sesji była dokładnie tą ze specyfikacji (25, 18, 20, 15, 16, 17 ms). Dzięki temu „suma czasów wszystkich
 * próbek” w kroku 2 to prawdziwa suma 1000 wylosowanych liczb, a wynik zawsze wynosi 20 500.
 *
 * Trzy średnie to jedna formuła z różnymi wagami sesji (`sessionWeights`):
 *   po próbkach      — waga = liczba próbek sesji,
 *   po sesjach       — waga = 1,
 *   po użytkownikach — waga = próbki sesji / próbki jej gracza (każdy gracz waży razem 1; przy sesjach gracza
 *                      o równej liczbie próbek to 1 / liczba jego sesji).
 */
import { mean, weightedMean } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, drawCategories, generateObservationLevels, zoneFrameMs, type HardwareIndex } from '../../world';

// ───────────────────────────── dane kroków ─────────────────────────────

export const PLAYERS = ['Ala', 'Bartek', 'Celina'] as const;
/** Dopełniacz imion: „sesja Ali”, „średnia Bartka”. */
export const PLAYERS_GEN = ['Ali', 'Bartka', 'Celiny'] as const;
/** Sprzęt graczy (tylko do opisu). */
export const PLAYER_HW = ['słaby', 'średni', 'mocny'] as const;

export interface SessionDef {
  id: string;
  /** Numer gracza (indeks w PLAYERS). */
  player: number;
  /** Liczba próbek (pomiar co sekundę, więc też liczba sekund gry). */
  n: number;
  /** Średni czas klatki sesji (ms). */
  mean: number;
}

export const SESSIONS: readonly SessionDef[] = [
  { id: 's1', player: 0, n: 400, mean: 25 },
  { id: 's2', player: 1, n: 150, mean: 18 },
  { id: 's3', player: 1, n: 150, mean: 20 },
  { id: 's4', player: 2, n: 100, mean: 15 },
  { id: 's5', player: 2, n: 100, mean: 16 },
  { id: 's6', player: 2, n: 100, mean: 17 },
];
/** Krok 6: druga sesja Ali (taka sama jak pierwsza). */
export const EXTRA: SessionDef = { id: 's7', player: 0, n: 400, mean: 25 };
export const ALL_SESSIONS: readonly SessionDef[] = [...SESSIONS, EXTRA];

/** Oś czasu klatki w krokach (ms). */
export const AXIS_MS: [number, number] = [12, 28];
/** Rozrzut pojedynczych próbek wokół średniej sesji (ms) — tylko szum, średnia sesji zostaje dokładna. */
export const SAMPLE_SD = 2;

/** Strumienie generatora. */
export const STREAM_SAMPLES = 0;
export const STREAM_SANDBOX = 100;

/** Predykcja kroku 3: trafione, gdy najwyżej tyle ms od wyniku; blisko — do drugiej liczby. */
export const GUESS_HIT = 0.3;
export const GUESS_NEAR = 1;

// ───────────────────────────── wagi i średnie ─────────────────────────────

export type Mode = 'probki' | 'sesje' | 'uzytkownicy';
export const MODES: readonly Mode[] = ['probki', 'sesje', 'uzytkownicy'];

/** Wagi sesji w danym trybie. Sesja bez próbek ma wagę 0 w każdym trybie (nie ma czego uśredniać). */
export function sessionWeights(sessions: readonly SessionDef[], mode: Mode): number[] {
  if (mode === 'probki') return sessions.map((s) => s.n);
  if (mode === 'sesje') return sessions.map((s) => (s.n > 0 ? 1 : 0));
  const perPlayer = new Map<number, number>();
  for (const s of sessions) perPlayer.set(s.player, (perPlayer.get(s.player) ?? 0) + s.n);
  return sessions.map((s) => {
    const tot = perPlayer.get(s.player) ?? 0;
    return tot > 0 ? s.n / tot : 0;
  });
}

/** Średnia ważona średnich sesji (NaN, gdy suma wag 0). */
export function modeMean(sessions: readonly SessionDef[], mode: Mode): number {
  return weightedMean(
    sessions.map((s) => s.mean),
    sessionWeights(sessions, mode),
  );
}

export interface PlayerAgg {
  player: number;
  sessions: number;
  n: number;
  /** Suma czasów próbek gracza (ms). */
  sum: number;
  /** Średnia gracza: suma jego próbek / liczba jego próbek. */
  mean: number;
}

/** Gracze, którzy mają choć jedną próbkę, w kolejności numerów. */
export function playersOf(sessions: readonly SessionDef[]): PlayerAgg[] {
  const ids = [...new Set(sessions.map((s) => s.player))].sort((a, b) => a - b);
  return ids
    .map((p) => {
      const own = sessions.filter((s) => s.player === p);
      const n = own.reduce((a, s) => a + s.n, 0);
      const sum = own.reduce((a, s) => a + s.n * s.mean, 0);
      return { player: p, sessions: own.filter((s) => s.n > 0).length, n, sum, mean: n > 0 ? sum / n : NaN };
    })
    .filter((g) => g.n > 0);
}

/** Średnia ze średnich: zwykła średnia liczb (bez wag). */
export const plainMean = (xs: readonly number[]): number => mean(xs);

/** Ułamek prosty, jeśli waga jest nim dokładnie (mianownik do 12): 0,5 → „1/2”; 1 → „1”; inaczej null. */
export function simpleFraction(w: number): [number, number] | null {
  for (let d = 1; d <= 12; d++) {
    const k = Math.round(w * d);
    if (Math.abs(w * d - k) < 1e-9) return [k, d];
  }
  return null;
}

/** Liczba miejsc (1 albo 2), przy której wszystkie liczby zapisują się dokładnie z jednym miejscem; inaczej 2. */
export function meanDigits(values: readonly number[]): number {
  return values.every((v) => Number.isFinite(v) && Math.abs(v * 10 - Math.round(v * 10)) < 1e-9) ? 1 : 2;
}

// ───────────────────────────── próbki kroków ─────────────────────────────

export interface Samples {
  /** Czas klatki każdej próbki (ms). */
  times: Float64Array;
  /** Numer sesji próbki (indeks w ALL_SESSIONS). */
  session: Uint8Array;
}

/**
 * Próbki wszystkich sesji (także s7): szum normalny o rozrzucie SAMPLE_SD, przesunięty tak, żeby średnia
 * każdej sesji była dokładnie `mean`. Każda sesja z osobnego potomka strumienia.
 */
export function drawSamples(rng: Rng, sessions: readonly SessionDef[] = ALL_SESSIONS): Samples {
  const total = sessions.reduce((a, s) => a + s.n, 0);
  const times = new Float64Array(total);
  const session = new Uint8Array(total);
  let at = 0;
  sessions.forEach((s, k) => {
    const r = rng.fork();
    const e: number[] = [];
    for (let i = 0; i < s.n; i++) e.push(r.normal(0, SAMPLE_SD));
    const shift = e.length > 0 ? mean(e) : 0;
    for (let i = 0; i < s.n; i++) {
      times[at] = s.mean + e[i] - shift;
      session[at] = k;
      at++;
    }
  });
  return { times, session };
}

/** Suma czasów i liczba próbek każdej sesji — policzone z surowych próbek. */
export function sessionSums(sm: Samples, count: number): { sum: number[]; n: number[] } {
  const sum = new Array<number>(count).fill(0);
  const n = new Array<number>(count).fill(0);
  for (let i = 0; i < sm.times.length; i++) {
    sum[sm.session[i]] += sm.times[i];
    n[sm.session[i]]++;
  }
  return { sum, n };
}

// ───────────────────────────── piaskownica: generator ─────────────────────────────

export const GEN = { users: 6, sessions: 15, sampleEverySec: 1, sdMs: 1.5, minMs: 12, maxMs: 30 };

/**
 * Dane z generatora: 6 graczy z długim ogonem aktywności, 15 sesji o różnej długości (`generateObservationLevels`,
 * próbka co sekundę). Każdy gracz dostaje klasę sprzętu, sesja — czas klatki z `zoneFrameMs('arena', sprzęt)`
 * plus szum (zaokrąglony do 0,5 ms, przycięty do osi piaskownicy). Numery graczy przepisane na 0, 1, 2… .
 */
export function generatorSessions(rng: Rng): SessionDef[] {
  const lv = generateObservationLevels({ users: GEN.users, sessions: GEN.sessions, sampleEverySec: GEN.sampleEverySec }, rng.fork());
  const hw = drawCategories('random', GEN.users, HARDWARE_SHARES, rng.fork());
  const noise = rng.fork();
  const ids = [...new Set(Array.from(lv.sessions.user))].sort((a, b) => a - b);
  const out: SessionDef[] = [];
  for (let s = 0; s < lv.sessions.n; s++) {
    const u = lv.sessions.user[s];
    const base = zoneFrameMs('arena', hw[u] as HardwareIndex);
    const ms = Math.min(GEN.maxMs, Math.max(GEN.minMs, Math.round((base + noise.normal(0, GEN.sdMs)) * 2) / 2));
    out.push({ id: `s${s + 1}`, player: ids.indexOf(u), n: lv.sessions.samples[s], mean: ms });
  }
  return out;
}

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 1: tydzień — pięć dni roboczych i weekend. */
export const WEEK = { workdays: 5, workSessions: 1000, workMs: 19.6, weekendDays: 2, weekendSessions: 2000, weekendMs: 20.8, min: 250, max: 5000, step: 250 };
/** Pułapka 2: odsetki przycięć w klasach sprzętu (jak w lekcji 1.12). */
export const CLIP_GROUPS: ReadonlyArray<{ name: string; n: number; rate: number }> = [
  { name: 'słaby', n: 200, rate: 0.3 },
  { name: 'średni', n: 500, rate: 0.15 },
  { name: 'mocny', n: 300, rate: 0.05 },
];
/** Pułapka 3: ile klatek na sekundę daje sesja o danym czasie klatki. */
export const MS_PER_S = 1000;
export const framesPerSec = (ms: number): number => MS_PER_S / ms;

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1 (studium): Taras, dwóch graczy. */
export const STUDY: readonly SessionDef[] = [
  { id: 'd1', player: 0, n: 600, mean: 12 },
  { id: 'e1', player: 1, n: 100, mean: 8 },
  { id: 'e2', player: 1, n: 100, mean: 9 },
  { id: 'e3', player: 1, n: 100, mean: 9 },
  { id: 'e4', player: 1, n: 100, mean: 10 },
];
export const STUDY_PLAYERS = ['Dawid', 'Ewa'] as const;
/** Zadanie 1, etap 4: próg czasu klatki w pytaniu o łączny czas. */
export const STUDY_THRESHOLD = 11;

/** Zadanie 2: suwak próbek pierwszej sesji Ali. */
export const Z2 = { min: 50, max: 1000, step: 50 };
export const Z2_SETTINGS: number[] = Array.from({ length: (Z2.max - Z2.min) / Z2.step + 1 }, (_, k) => Z2.min + k * Z2.step);
/** Dane lekcji z inną liczbą próbek sesji s1. */
export const withAla = (n: number): SessionDef[] => SESSIONS.map((s, k) => (k === 0 ? { ...s, n } : s));
/**
 * Czy średnia po próbkach równa się średniej po użytkownikach. Średnie graczy są tu liczbami całkowitymi,
 * więc porównujemy na liczbach całkowitych: suma czasów × liczba graczy == próbki × suma średnich graczy.
 */
export function z2Equal(n: number): boolean {
  const ss = withAla(n);
  const sumMs = ss.reduce((a, s) => a + s.n * s.mean, 0);
  const total = ss.reduce((a, s) => a + s.n, 0);
  const pl = playersOf(ss);
  const sumMeans = pl.reduce((a, g) => a + g.mean, 0);
  return Math.round(sumMs * pl.length) === Math.round(total * sumMeans);
}

/** Zadanie 3: trzy serwery (C bez sesji). */
export const SERVERS: ReadonlyArray<{ name: string; n: number; ms: number }> = [
  { name: 'A', n: 900, ms: 16 },
  { name: 'B', n: 100, ms: 30 },
  { name: 'C', n: 0, ms: 0 },
];

/** Zadanie 4: odsetki awarii w dwóch strefach i liczby sesji. */
export const CRASH_ZONES: ReadonlyArray<{ name: string; n: number; rate: number }> = [
  { name: 'Hol', n: 9000, rate: 0.01 },
  { name: 'Arena', n: 1000, rate: 0.04 },
];
