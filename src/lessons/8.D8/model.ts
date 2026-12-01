/**
 * Lekcja 8.D8 „Test chi-kwadrat niezależności (tabela dowolna)” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków stałe: 600 pierwszych awarii sesji (każda od innego gracza), sprzęt (3) × rodzaj awarii (3).
 * Od ziarna zależą tylko tasowania, światy bez związku i piaskownica.
 *
 * Generator awarii z graczem (lekcyjny, bez odpowiednika w src/world): gracz ma klasę sprzętu i własne skłonności
 * do rodzajów awarii — rozkład Dirichleta wokół odsetków swojego wiersza o korelacji wewnątrz gracza ρ
 * (siła skupienia α = (1 − ρ) / ρ). Losujemy go „urną Pólyi”: kolejna awaria gracza ma rodzaj j z szansą
 * (α × odsetek j + dotychczasowe awarie j gracza) / (α + dotychczasowe awarie gracza) — ten sam rozkład,
 * bez losowania samego Dirichleta.
 */
import { chi2QuantileUpper, normalQuantile } from '../../stats/dist';
import { chiSquareIndependence, cramersV, expectedCounts, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import type { Env } from '../../engine/types';

export type Table = number[][];

/** Tabela lekcji: wiersze słaby / średni / mocny, kolumny pamięć / GPU / sieć. */
export const TABLE: readonly (readonly number[])[] = [
  [150, 54, 36],
  [114, 78, 48],
  [36, 48, 36],
];
export const ALPHA = 0.05;
export const RESAMPLES = 9999;
export const MIN_EXPECTED = 5;
/** Domena osi chi-kwadrat w kroku („termometr” i świat bez związku). */
export const CHI_MAX = 40;
/** Kolumny „termometru”: zwykły próg reszty skorygowanej (dwustronnie 5%). */
export const Z_PLAIN = normalQuantile(1 - ALPHA / 2);

export interface Data {
  table: Table;
}
export const lessonData = (): Data => ({ table: TABLE.map((r) => [...r]) });
export const testOf = (d: Data): TestResult => chiSquareIndependence(d.table, { correction: false });

export interface Sums {
  rows: number[];
  cols: number[];
  total: number;
}
export function sumsOf(t: readonly (readonly number[])[]): Sums {
  const rows = t.map((r) => r.reduce((a, b) => a + b, 0));
  const cols = t[0].map((_, j) => t.reduce((a, r) => a + r[j], 0));
  return { rows, cols, total: rows.reduce((a, b) => a + b, 0) };
}

export interface Cell {
  i: number;
  j: number;
  obs: number;
  exp: number;
  /** (zaobserwowane − oczekiwane)² / oczekiwane */
  contrib: number;
  /** reszta skorygowana */
  adj: number;
  /** mianownik reszty skorygowanej: √(oczekiwane × (1 − udział wiersza) × (1 − udział kolumny)) */
  se: number;
}

/** Komórki wierszami. Puste wiersze/kolumny → oczekiwane 0, wkład i reszta NaN. */
export function cellsOf(t: readonly (readonly number[])[]): Cell[] {
  const s = sumsOf(t);
  const out: Cell[] = [];
  t.forEach((row, i) =>
    row.forEach((obs, j) => {
      const exp = s.total > 0 ? (s.rows[i] * s.cols[j]) / s.total : 0;
      const se = s.total > 0 ? Math.sqrt(exp * (1 - s.rows[i] / s.total) * (1 - s.cols[j] / s.total)) : 0;
      out.push({ i, j, obs, exp, contrib: exp > 0 ? (obs - exp) ** 2 / exp : NaN, adj: se > 0 ? (obs - exp) / se : NaN, se });
    }),
  );
  return out;
}

export const dfOf = (t: readonly (readonly number[])[]): number => (t.length - 1) * (t[0].length - 1);
/** Próg reszty skorygowanej z poprawką Bonferroniego na m komórek: granica z dla ALPHA / m (dwustronnie). */
export const bonferroniZ = (m: number): number => normalQuantile(1 - ALPHA / (2 * m));
export const cramer = (t: readonly (readonly number[])[]): number => cramersV(t).value;
export const minExpected = (t: readonly (readonly number[])[]): number => Math.min(...expectedCounts(t).flat());
/** Granica 5% rozkładu chi-kwadrat o df stopniach. */
export const chiCritical = (df: number): number => chi2QuantileUpper(ALPHA, df);

// ───────────────────────────── tasowanie (sumy wierszy i kolumn stałe) ─────────────────────────────

/** Jedno tasowanie rodzajów awarii między sesjami: tabela o tych samych sumach wierszy i kolumn. */
export function shuffleTable(rows: readonly number[], cols: readonly number[], rng: Rng): Table {
  const left = [...cols];
  let remaining = left.reduce((a, b) => a + b, 0);
  const t = rows.map(() => cols.map(() => 0));
  rows.forEach((n, i) => {
    for (let k = 0; k < n; k++) {
      let u = rng.float() * remaining;
      let j = 0;
      while (j < left.length - 1 && u >= left[j]) u -= left[j++];
      t[i][j]++;
      left[j]--;
      remaining--;
    }
  });
  return t;
}

/** Chi-kwadrat tabeli przy znanych oczekiwanych (te same sumy). */
export function chiWith(t: Table, exp: readonly number[]): number {
  let x = 0;
  let k = 0;
  for (const row of t) for (const o of row) { x += (o - exp[k]) ** 2 / exp[k]; k++; }
  return x;
}

/** Jedno losowanie odpowiednika symulacyjnego karty. */
export function drawShuffledChi(d: Data, rng: Rng): number {
  const s = sumsOf(d.table);
  return chiWith(shuffleTable(s.rows, s.cols, rng), expectedCounts(d.table).flat());
}

/** Największa |reszta skorygowana| tabeli (NaN-y pomijane). */
export const maxAbsAdj = (t: Table): number => Math.max(0, ...cellsOf(t).map((c) => (Number.isFinite(c.adj) ? Math.abs(c.adj) : 0)));

/** Offline (scipy, 100 000 światów bez związku przy sumach lekcji): choć jedna |reszta| > 1,96 / > próg z poprawką. */
export const OFFLINE_ANY_PLAIN = 0.29;
export const OFFLINE_ANY_BONF = 0.04;

// ───────────────────────────── generator awarii z graczem ─────────────────────────────

/** Odsetki rodzajów w całej tabeli (50 / 30 / 20%) i w wierszach. */
export const BASE_SHARES: readonly number[] = sumsOf(TABLE).cols.map((c) => c / sumsOf(TABLE).total);
export const ROW_SHARES: readonly (readonly number[])[] = TABLE.map((r, i) => r.map((v) => v / sumsOf(TABLE).rows[i]));
export const HW_SHARES: readonly number[] = sumsOf(TABLE).rows.map((r) => r / sumsOf(TABLE).total);

export interface CrashOptions {
  /** łączna liczba awarii (liczba graczy = awarie / awarii na gracza) */
  n: number;
  /** udziały klas sprzętu (graczy) */
  hw: readonly number[];
  /** siła związku: 0 = te same odsetki w każdym wierszu, 0,5 = jak w danych, 1 = odchylenia od wspólnych × 2 */
  strength: number;
  perPlayer: number;
  /** korelacja wewnątrz gracza (0 = awarie gracza niezależne) */
  rho: number;
}

/** Odsetki rodzajów w wierszu i przy danej sile związku. */
export const rowProbs = (i: number, strength: number): number[] => BASE_SHARES.map((b, j) => Math.max(0, b + 2 * strength * (ROW_SHARES[i][j] - b)));

/** Liczba graczy w każdej klasie sprzętu (podział proporcjonalny, zaokrąglony; suma = gracze). */
export function playersPerRow(players: number, hw: readonly number[]): number[] {
  const out = hw.map((w) => Math.round(players * w));
  out[out.length - 1] = Math.max(0, players - out.slice(0, -1).reduce((a, b) => a + b, 0));
  return out;
}

/** Tabela sprzęt × rodzaj z generatora awarii z graczem. */
export function drawCrashTable(o: CrashOptions, rng: Rng): Table {
  const players = Math.max(1, Math.round(o.n / o.perPlayer));
  const per = playersPerRow(players, o.hw);
  const alpha = o.rho > 0 ? (1 - o.rho) / o.rho : Infinity;
  const t: Table = per.map(() => BASE_SHARES.map(() => 0));
  const own = [0, 0, 0];
  per.forEach((k, i) => {
    const p = rowProbs(i, o.strength);
    const pt = p[0] + p[1] + p[2];
    for (let g = 0; g < k; g++) {
      own[0] = 0; own[1] = 0; own[2] = 0;
      for (let m = 0; m < o.perPlayer; m++) {
        let u = rng.float();
        let j = 0;
        if (alpha === Infinity) {
          u *= pt;
          while (j < 2 && u >= p[j]) u -= p[j++];
        } else {
          u *= alpha * pt + m;
          while (j < 2 && u >= alpha * p[j] + own[j]) u -= alpha * p[j] + own[j++];
        }
        own[j]++;
        t[i][j]++;
      }
    }
  });
  return t;
}

/** Scalenie kolumn GPU i sieć (tabela 3 × 2). */
export const mergeGpuNet = (t: Table): Table => t.map((r) => [r[0], r[1] + r[2]]);

/** Czy test alarmuje (p < ALPHA) — porównanie z granicą; tabela z pustym wierszem lub kolumną nie alarmuje. */
export function alarms(t: Table, crit: number): boolean {
  const s = sumsOf(t);
  if (s.rows.some((r) => r === 0) || s.cols.some((c) => c === 0)) return false;
  return chiWith(t, expectedCounts(t).flat()) > crit;
}

// ───────────────────────────── zadanie stałe 3: awarii na gracza ─────────────────────────────

export const PER_PLAYER_VALUES = [1, 2, 5, 10, 20];
export const TASK_RHO = 0.1;
export const TASK_N = 600;
export const TASK_WORLDS = 1500;
export const TASK_THRESHOLD = 0.1;
export const STREAM_TASK = 31;

/** Odsetek alarmów w światach bez związku dla każdego ustawienia (wspólne liczby losowe: świeży strumień na ustawienie). */
export function alarmRates(env: Env, worlds = TASK_WORLDS, stream = STREAM_TASK, values = PER_PLAYER_VALUES): number[] {
  const crit = chiCritical(4);
  return values.map((m) => {
    const rng = env.rng(stream);
    let hits = 0;
    for (let w = 0; w < worlds; w++) if (alarms(drawCrashTable({ n: TASK_N, hw: HW_SHARES, strength: 0, perPlayer: m, rho: TASK_RHO }, rng), crit)) hits++;
    return hits / worlds;
  });
}

// ───────────────────────────── pułapka 1 i zadania ─────────────────────────────

/** Pułapka 1: 42 000 sesji, sprzęt × strefa startowa (Hol / Galeria / Taras). */
export const ZONE_TABLE: readonly (readonly number[])[] = [
  [5200, 3000, 1800],
  [9900, 6000, 4100],
  [5900, 3700, 2400],
];
/** Zadanie 1: wyjścia w trakcie ładowania (tak / nie) w Holu, Tunelu i Arenie, po 50 sesji. */
export const LOAD_EXITS = [5, 15, 10];
export const LOAD_N = 50;
export const loadTable = (): Table => LOAD_EXITS.map((k) => [k, LOAD_N - k]);
