/**
 * Lekcja 8.B5 „Test Manna–Whitneya” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: stałe 12 + 12 czasów ładowania z Tarasu (mocny sprzęt) ze specyfikacji — od ziarna nie zależą.
 * Konwencja lekcji: U = liczba par (przed, po), w których sesja „po” ładuje się KRÓCEJ (wygrana „po”).
 * W htest mannWhitneyU(a, b) liczy pary b > a, więc wołamy mannWhitneyU(po, przed): pary przed > po = po krótsze.
 */
import { median } from '../../stats/describe';
import { mannWhitneyExactCounts, mannWhitneyU, pValueFromTails, pValueNormal, welchTTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { DEFAULT_TELEMETRY } from '../../world';

export const BEFORE = [2.8, 3.0, 3.3, 3.5, 3.7, 3.9, 4.2, 4.5, 4.9, 5.4, 6.6, 8.8];
export const AFTER = [2.3, 2.4, 2.6, 2.7, 2.9, 3.1, 3.2, 3.4, 3.6, 3.8, 4.6, 11.5];
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
export const DEFAULT_SEED_B5 = 1;

/** Taras, mocny sprzęt: mediana ładowania i rozrzut w logarytmie (świat Stacji). */
export const LOAD_MEDIAN_SEC = DEFAULT_TELEMETRY.loadMedianSec[2];
export const LOAD_SIGMA = DEFAULT_TELEMETRY.loadSigma;

/** Pułapka 1 / zadanie 3: „to nie test median”. */
export const TRAP_N = 200;
export const TRAP_X = [1, 1.1, 1.2, 1.3, 1.5];
export const TRAP_WORLDS = 1000;
export const TRAP_THRESHOLD = 0.6;
export const STREAM_TRAP = 7;

/** Pułapka 3: różne rozrzuty przy tej samej medianie, grupy 60 + 20 (szczegóły w 8.B6). */
export const SPREAD_N = [60, 20] as const;

export interface Data {
  before: number[];
  after: number[];
}

export const lessonData = (): Data => ({ before: [...BEFORE], after: [...AFTER] });

/** Test karty: U = pary wygrane przez „po” (po krótsze), p dokładne. */
export const mw = (d: Data): TestResult => mannWhitneyU(d.after, d.before, { method: 'exact' });

/** Pary (przed, po), w których „po” krótsze; remis = pół pary. */
export function winsAfter(before: ArrayLike<number>, after: ArrayLike<number>): number {
  let u = 0;
  for (let i = 0; i < before.length; i++) for (let j = 0; j < after.length; j++) u += after[j] < before[i] ? 1 : after[j] === before[i] ? 0.5 : 0;
  return u;
}

/** Rangi w łącznym szeregu (remis = średnia ranga): rangi grupy przed, grupy po. */
export function jointRanks(before: ArrayLike<number>, after: ArrayLike<number>): { before: number[]; after: number[] } {
  const all = [...Array.from(before, (v) => ({ v, g: 0 })), ...Array.from(after, (v) => ({ v, g: 1 }))];
  const order = all.map((_, i) => i).sort((i, j) => all[i].v - all[j].v);
  const r = new Array<number>(all.length);
  let s = 0;
  while (s < order.length) {
    let e = s + 1;
    while (e < order.length && all[order[e]].v === all[order[s]].v) e++;
    for (let k = s; k < e; k++) r[order[k]] = (s + 1 + e) / 2;
    s = e;
  }
  return { before: r.slice(0, before.length), after: r.slice(before.length) };
}

export const sumOf = (xs: ArrayLike<number>): number => {
  let t = 0;
  for (let i = 0; i < xs.length; i++) t += xs[i];
  return t;
};

/** Mediana wszystkich różnic po − przed (przesunięcie Hodgesa–Lehmanna). */
export function hlShift(before: ArrayLike<number>, after: ArrayLike<number>): number {
  const d: number[] = [];
  for (let j = 0; j < after.length; j++) for (let i = 0; i < before.length; i++) d.push(after[j] - before[i]);
  return median(d);
}

/** Odchylenie U bez efektu (bez remisów): pierwiastek z (m × n × (m + n + 1) / 12). */
export const sdU = (m: number, n: number): number => Math.sqrt((m * n * (m + n + 1)) / 12);

/** Najkrótszy symetryczny pas wokół środka, w którym mieści się co najmniej `level` podziałów (rozkład dokładny). */
export function centralRange(m: number, n: number, level = LEVEL): { lo: number; hi: number; share: number } {
  const c = mannWhitneyExactCounts(m, n);
  const total = sumOf(c);
  const max = m * n;
  for (let lo = Math.floor(max / 2); lo >= 0; lo--) {
    let s = 0;
    for (let u = lo; u <= max - lo; u++) s += c[u];
    if (s / total >= level) return { lo, hi: max - lo, share: s / total };
  }
  return { lo: 0, hi: max, share: 1 };
}

/** Szansa U ≥ u w świecie bez efektu (rozkład dokładny, bez remisów). */
export function upperTail(m: number, n: number, u: number): number {
  const c = mannWhitneyExactCounts(m, n);
  let s = 0;
  for (let k = Math.ceil(u); k < c.length; k++) s += c[k];
  return s / sumOf(c);
}

/** Welch na tych samych danych (inne pytanie: średnia). */
export const welchP = (d: Data): number => welchTTest(d.before, d.after).pValue;

// ───────────────────────────── szybki Mann–Whitney do tysięcy światów ─────────────────────────────

const COUNTS = new Map<string, { counts: Float64Array; total: number }>();
function exactCounts(m: number, n: number): { counts: Float64Array; total: number } {
  const key = `${m}x${n}`;
  let c = COUNTS.get(key);
  if (!c) {
    const counts = mannWhitneyExactCounts(m, n);
    c = { counts, total: sumOf(counts) };
    COUNTS.set(key, c);
  }
  return c;
}

/**
 * Mann–Whitney jak w htest (mannWhitneyU(po, przed)): U = pary „po krótsze”, dwustronnie; dokładnie, gdy brak remisów
 * i obie grupy ≤ `exactMax`, inaczej dzwon z poprawką na remisy i na ciągłość. Sortowanie zamiast wszystkich par.
 */
export function fastMW(before: ArrayLike<number>, after: ArrayLike<number>, exactMax = 0): { u: number; p: number; exact: boolean } {
  const m = before.length;
  const n = after.length;
  const N = m + n;
  const vals = new Float64Array(N);
  for (let i = 0; i < m; i++) vals[i] = before[i];
  for (let j = 0; j < n; j++) vals[m + j] = after[j];
  const order = Array.from({ length: N }, (_, i) => i).sort((i, j) => vals[i] - vals[j]);
  let rBefore = 0;
  let tieSum = 0;
  let s = 0;
  while (s < N) {
    let e = s + 1;
    while (e < N && vals[order[e]] === vals[order[s]]) e++;
    const r = (s + 1 + e) / 2;
    for (let k = s; k < e; k++) if (order[k] < m) rBefore += r;
    const t = e - s;
    if (t > 1) tieSum += t * t * t - t;
    s = e;
  }
  const u = rBefore - (m * (m + 1)) / 2;
  if (tieSum === 0 && m <= exactMax && n <= exactMax) {
    const { counts, total } = exactCounts(m, n);
    let lower = 0;
    let upper = 0;
    for (let k = 0; k < counts.length; k++) {
      if (k <= u) lower += counts[k];
      if (k >= u) upper += counts[k];
    }
    return { u, p: pValueFromTails(lower / total, upper / total, 'two-sided'), exact: true };
  }
  const sd = Math.sqrt(((m * n) / 12) * (N + 1 - tieSum / (N * (N - 1))));
  const z = (Math.abs(u - (m * n) / 2) - 0.5) / sd;
  return { u, p: sd > 0 ? pValueNormal(z, 'two-sided') : 1, exact: false };
}

// ───────────────────────────── świat pułapki 1 / zadania 3 ─────────────────────────────

/** Czas „po”: ładowania dłuższe niż mediana trwają `x` razy dłużej (mediana zostaje). */
export const stretchAbove = (v: number, x: number, med = LOAD_MEDIAN_SEC): number => (v > med ? v * x : v);

export interface TrapWorlds {
  /** Dla każdego X z TRAP_X: odsetek światów, w których Mann–Whitney odrzuca (p < 5%). */
  alarm: number[];
  /** Średnia szansa, że sesja „po” jest dłuższa (U „po dłuższe” / wszystkie pary). */
  longer: number[];
}

/** Pary „po krótsze” przy posortowanej grupie przed: dla każdej sesji po — ile sesji przed jest dłuższych (remis = pół). */
export function winsSorted(sortedBefore: Float64Array, after: ArrayLike<number>): number {
  const m = sortedBefore.length;
  let u = 0;
  for (let j = 0; j < after.length; j++) {
    const v = after[j];
    let lo = 0;
    let hi = m;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sortedBefore[mid] <= v) lo = mid + 1;
      else hi = mid;
    }
    let eq = 0;
    for (let k = lo - 1; k >= 0 && sortedBefore[k] === v; k--) eq++;
    u += m - lo + eq / 2;
  }
  return u;
}

/** p dzwonem (dwustronnie, z poprawką na ciągłość, bez remisów) dla U przy grupach m i n. */
export function bellP(u: number, m: number, n: number): number {
  const z = (Math.abs(u - (m * n) / 2) - 0.5) / sdU(m, n);
  return pValueNormal(Math.max(0, z), 'two-sided');
}

/** Światy pułapki 1 na wspólnych liczbach losowych: te same losowania dla każdego X. */
export function trapWorlds(rng: Rng, worlds = TRAP_WORLDS): TrapWorlds {
  const a = new Float64Array(TRAP_N);
  const z = new Float64Array(TRAP_N);
  const b = new Float64Array(TRAP_N);
  const alarm = TRAP_X.map(() => 0);
  const longer = TRAP_X.map(() => 0);
  const pairs = TRAP_N * TRAP_N;
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < TRAP_N; i++) a[i] = LOAD_MEDIAN_SEC * Math.exp(LOAD_SIGMA * rng.normal());
    for (let i = 0; i < TRAP_N; i++) z[i] = LOAD_MEDIAN_SEC * Math.exp(LOAD_SIGMA * rng.normal());
    a.sort();
    TRAP_X.forEach((x, k) => {
      for (let i = 0; i < TRAP_N; i++) b[i] = stretchAbove(z[i], x);
      const u = winsSorted(a, b);
      if (bellP(u, TRAP_N, TRAP_N) < ALPHA) alarm[k]++;
      longer[k] += 1 - u / pairs;
    });
  }
  return { alarm: alarm.map((c) => c / worlds), longer: longer.map((c) => c / worlds) };
}
