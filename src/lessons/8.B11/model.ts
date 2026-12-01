/**
 * Lekcja 8.B11 „Test chi-kwadrat 2×2” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków stałe (te same co 8.B10): Arena, średni sprzęt, 420 / 3 000 awarii przed buildem 1.7, 360 / 3 000 po.
 * Od ziarna zależą tylko tasowania (symulacja karty, piaskownica).
 */
import { binomialPmf } from '../../stats/dist';
import { chiSquareIndependence, fisherExact, twoProportionZTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { CRASH_CHANCE } from '../../world';

export const N_SESSIONS = 3000;
export const AFTER_CHANCE = 0.12;
export const K_BEFORE = Math.round(CRASH_CHANCE[1] * N_SESSIONS);
export const K_AFTER = Math.round(AFTER_CHANCE * N_SESSIONS);
export const BUILD = '1.7';
export const LEVEL = 0.95;
export const ALPHA = 0.05;
export const RESAMPLES = 2000;
/** Poprawka Yatesa: o ile zmniejszamy każdą odległość. */
export const HALF = 0.5;
/** Warunek przybliżenia: najmniejsza liczebność oczekiwana co najmniej tyle. */
export const MIN_EXPECTED = 5;
/** Mnożnik w pułapce 1 i zadaniu 2. */
export const TIMES = 10;
/** Scena: 1 klocek = tyle sesji; kratki „bez awarii” — pierwsze BREAK_BLOCKS klocków zwinięte w jeden pasek. */
export const BLOCK = 30;
export const BREAK_BLOCKS = 80;
/** Małe tabele (pułapki 2–3, zadanie 3): po tyle sesji w grupie; domyślnie 1 i 6 awarii. */
export const SMALL_N = 10;
export const SMALL_K: readonly [number, number] = [1, 6];
/** Ustawienie startowe pokazu pułapki 3 i zadania 3 (tabela, która jeszcze nie łamie założenia). */
export const DEMO_K: readonly [number, number] = [3, 5];
/** Przykład z podpowiedzi 3 zadania 3 — inna tabela niż SMALL_K z pułapek. */
export const HINT_K: readonly [number, number] = [2, 7];
/** Rzeczywisty odsetek fałszywych alarmów (pułapka 3): szansa awarii w świecie bez efektu. */
export const NULL_CHANCE = 0.3;
export const STREAM_SANDBOX = 5;

/** Tabela 2 × 2: wiersze przed / po, kolumny awaria / bez awarii. */
export type Table = [[number, number], [number, number]];

export interface Data {
  kBefore: number;
  nBefore: number;
  kAfter: number;
  nAfter: number;
}

export const lessonData = (): Data => ({ kBefore: K_BEFORE, nBefore: N_SESSIONS, kAfter: K_AFTER, nAfter: N_SESSIONS });
export const tableOf = (d: Data): Table => [[d.kBefore, d.nBefore - d.kBefore], [d.kAfter, d.nAfter - d.kAfter]];
export const scaleTable = (t: Table, f: number): Table => [[t[0][0] * f, t[0][1] * f], [t[1][0] * f, t[1][1] * f]];
/** Tabela w procentach wiersza (każdy wiersz udaje PER_ROW sesji). */
export const PER_ROW = 100;
export const percentTable = (t: Table): Table => t.map((r) => { const n = r[0] + r[1]; return [(PER_ROW * r[0]) / n, (PER_ROW * r[1]) / n]; }) as Table;
export const smallTable = (kBefore: number, kAfter: number, n = SMALL_N): Table => [[kBefore, n - kBefore], [kAfter, n - kAfter]];

/** Test karty: chi-kwadrat bez poprawki (jak rachunek ręczny). */
export const chi = (t: Table, correction = false): TestResult => chiSquareIndependence(t, { correction });
export const testOf = (d: Data): TestResult => chi(tableOf(d));
export const fisherP = (t: Table): number => fisherExact(t).pValue;
/** Test dwóch odsetków jak w 8.B10: z = (odsetek przed − odsetek po) / błąd. */
export const zTestOf = (d: Data): TestResult => twoProportionZTest(d.kAfter, d.nAfter, d.kBefore, d.nBefore, 'two-sided', LEVEL);

export interface Cell {
  obs: number;
  exp: number;
  /** zaobserwowane − oczekiwane */
  gap: number;
  /** odległość po poprawce (Yates: |gap| − 0,5, nie mniej niż 0) */
  dist: number;
  contrib: number;
}

export interface Sums {
  rows: [number, number];
  cols: [number, number];
  total: number;
}

export function sumsOf(t: Table): Sums {
  const rows: [number, number] = [t[0][0] + t[0][1], t[1][0] + t[1][1]];
  const cols: [number, number] = [t[0][0] + t[1][0], t[0][1] + t[1][1]];
  return { rows, cols, total: rows[0] + rows[1] };
}

/** Cztery kratki wierszami (przed-awaria, przed-bez, po-awaria, po-bez). */
export function cellsOf(t: Table, correction = false): Cell[] {
  const s = sumsOf(t);
  const out: Cell[] = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const exp = (s.rows[i] * s.cols[j]) / s.total;
    const gap = t[i][j] - exp;
    const dist = correction ? Math.max(0, Math.abs(gap) - HALF) : Math.abs(gap);
    out.push({ obs: t[i][j], exp, gap, dist, contrib: (dist * dist) / exp });
  }
  return out;
}

export const minExpected = (t: Table): number => Math.min(...cellsOf(t).map((c) => c.exp));

/** Jedno tasowanie etykiet buildów: ile awarii trafia do „przed”, gdy losowo rozdajemy etykiety (hipergeometryczne). */
export function shuffledBefore(kTotal: number, nTotal: number, nBefore: number, rng: Rng): number {
  let k = 0;
  let remK = kTotal;
  let remN = nTotal;
  for (let i = 0; i < nBefore && remK > 0; i++) {
    if (rng.float() * remN < remK) {
      k++;
      remK--;
    }
    remN--;
  }
  return k;
}

/** Chi-kwadrat (bez poprawki) tabeli o danych sumach, gdy „przed” ma a awarii. */
export function chiFromBefore(a: number, s: Sums): number {
  const t: Table = [[a, s.rows[0] - a], [s.cols[0] - a, s.rows[1] - s.cols[0] + a]];
  let x = 0;
  for (const c of cellsOf(t)) x += c.contrib;
  return x;
}

/** Jedno losowanie odpowiednika symulacyjnego karty. */
export function drawShuffledChi(d: Data, rng: Rng): number {
  const s = sumsOf(tableOf(d));
  return chiFromBefore(shuffledBefore(s.cols[0], s.total, s.rows[0], rng), s);
}

/**
 * Rzeczywisty odsetek fałszywych alarmów testu chi-kwadrat (p < ALPHA) przy n + n sesjach i szansie awarii `chance`
 * w obu grupach — dokładnie, z wyliczenia wszystkich tabel (tabele z pustą kolumną nie alarmują).
 */
export function actualAlpha(n: number, chance: number, correction: boolean): number {
  let total = 0;
  for (let a = 0; a <= n; a++) for (let b = 0; b <= n; b++) {
    if (a + b === 0 || a + b === 2 * n) continue;
    if (chi(smallTable(a, b, n), correction).pValue < ALPHA) total += binomialPmf(a, n, chance) * binomialPmf(b, n, chance);
  }
  return total;
}

/** Warunek zadania 3: chi-kwadrat bez poprawki ogłasza p < ALPHA, a Fisher daje p ≥ ALPHA. */
export function brokenTable(kBefore: number, kAfter: number): boolean {
  const t = smallTable(kBefore, kAfter);
  const r = chi(t);
  return Number.isFinite(r.pValue) && r.pValue < ALPHA && fisherP(t) >= ALPHA;
}
