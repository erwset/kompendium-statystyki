/**
 * Lekcja 8.D7 „Q Cochrana” — model: stała tabela testerów (tryb dokładny), rachunek Q z sum kolumn i wierszy,
 * dokładne p z przestawiania odpowiedzi wewnątrz wierszy, losowe światy (piaskownica, pułapka, zadanie 3).
 * Specyfikacja: docs/specs/8.D7.md. Bez tekstów.
 */
import { chi2Sf } from '../../stats/dist';
import { mcNemarTest } from '../../stats/htest';
import { adjustHolm } from '../../stats/htest-multiple';
import type { Rng } from '../../stats/rng';

export const ALPHA = 0.05;
export const BUILDS = ['1.5', '1.6', '1.7'] as const;
export const K = BUILDS.length;
export const STREAM_ANIM = 5;
export const STREAM_SANDBOX = 6;
export const STREAM_WORLDS = 7;
export const STREAM_TRAP = 8;
export const RESAMPLES = 9999;
/** Próg Q przy 2 stopniach swobody: chi-kwadrat o 2 stopniach ma ogon exp(−x / 2), więc próg to −2 ln(alfa). */
export const Q_CRITICAL = -2 * Math.log(ALPHA);

/** Tabela 12 × 3 (1 = przycięcie przy wejściu do Tunelu; kolumny: build 1.5, 1.6, 1.7). */
const ROWS: ReadonlyArray<readonly number[]> = [
  [1, 1, 1], [1, 1, 1], [1, 1, 1],
  [0, 0, 0], [0, 0, 0], [0, 0, 0],
  [1, 1, 0], [1, 1, 0],
  [1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0],
];

export interface Data {
  rows: number[][];
}

export const lessonData = (): Data => ({ rows: ROWS.map((r) => [...r]) });
export const LESSON_ROWS: readonly (readonly number[])[] = ROWS;

// ───────────────────────────── rachunek Q ─────────────────────────────

const sumOf = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s;
};

export const colSums = (rows: readonly (readonly number[])[], k: number = K): number[] =>
  Array.from({ length: k }, (_, j) => rows.reduce((a, r) => a + r[j], 0));
export const rowSums = (rows: readonly (readonly number[])[]): number[] => rows.map((r) => sumOf(r));
export const isVariable = (r: readonly number[]): boolean => {
  const s = sumOf(r);
  return s > 0 && s < r.length;
};
export const variableIndexes = (rows: readonly (readonly number[])[]): number[] => rows.flatMap((r, i) => (isVariable(r) ? [i] : []));

export interface QParts {
  k: number;
  n: number;
  C: number[];
  R: number[];
  N: number;
  sumC2: number;
  sumR2: number;
  /** warunki × suma C² − N² */
  spread: number;
  /** (warunki − 1) × spread */
  numerator: number;
  /** warunki × N − suma R² */
  denominator: number;
  /** NaN, gdy mianownik jest zerem (nikt nie zmieniał odpowiedzi). */
  Q: number;
}

export function qParts(rows: readonly (readonly number[])[]): QParts {
  const k = rows[0]?.length ?? K;
  const C = colSums(rows, k);
  const R = rowSums(rows);
  const N = sumOf(R);
  const sumC2 = C.reduce((a, c) => a + c * c, 0);
  const sumR2 = R.reduce((a, r) => a + r * r, 0);
  const spread = k * sumC2 - N * N;
  const numerator = (k - 1) * spread;
  const denominator = k * N - sumR2;
  return { k, n: rows.length, C, R, N, sumC2, sumR2, spread, numerator, denominator, Q: denominator === 0 ? NaN : numerator / denominator };
}

// ───────────────────────────── dokładne p: przestawianie wewnątrz wierszy ─────────────────────────────

export interface ExactQ {
  /** Ile równie możliwych tabel (iloczyn liczby ułożeń w zmiennych wierszach). */
  total: number;
  /** Ile z nich ma Q co najmniej tak duże jak z danych. */
  extreme: number;
  p: number;
  /** Rozkład Q: wartość i liczba ułożeń. */
  dist: Array<{ q: number; ways: number }>;
}

/** Wszystkie ułożenia r jedynek w k kolumnach (maski 0/1). */
function placements(k: number, r: number): number[][] {
  const out: number[][] = [];
  for (let mask = 0; mask < 1 << k; mask++) {
    const cols = Array.from({ length: k }, (_, j) => (mask >> j) & 1);
    if (sumOf(cols) === r) out.push(cols);
  }
  return out;
}

/** Dokładny rozkład Q przy przestawianiu „tak” wewnątrz każdego wiersza (liczone po sumach kolumn, nie po 3^m tabelach). */
export function exactQ(rows: readonly (readonly number[])[]): ExactQ {
  const parts = qParts(rows);
  if (!(parts.denominator > 0)) return { total: 1, extreme: 0, p: NaN, dist: [] };
  const { k, N, denominator } = parts;
  const base = new Array<number>(k).fill(0);
  const varR: number[] = [];
  rows.forEach((r, i) => {
    if (isVariable(r)) varR.push(parts.R[i]);
    else for (let j = 0; j < k; j++) base[j] += r[j];
  });
  let states = new Map<string, { c: number[]; ways: number }>([[base.join(','), { c: base, ways: 1 }]]);
  let total = 1;
  for (const r of varR) {
    const opts = placements(k, r);
    total *= opts.length;
    const next = new Map<string, { c: number[]; ways: number }>();
    for (const s of states.values()) {
      for (const o of opts) {
        const c = s.c.map((v, j) => v + o[j]);
        const key = c.join(',');
        const hit = next.get(key);
        if (hit) hit.ways += s.ways;
        else next.set(key, { c, ways: s.ways });
      }
    }
    states = next;
  }
  const byQ = new Map<string, { q: number; ways: number }>();
  let extreme = 0;
  for (const s of states.values()) {
    const q = ((k - 1) * (k * s.c.reduce((a, v) => a + v * v, 0) - N * N)) / denominator;
    const key = q.toFixed(6);
    const hit = byQ.get(key);
    if (hit) hit.ways += s.ways;
    else byQ.set(key, { q, ways: s.ways });
    if (q >= parts.Q - 1e-9) extreme += s.ways;
  }
  const dist = [...byQ.values()].sort((a, b) => a.q - b.q);
  return { total, extreme, p: extreme / total, dist };
}

/** Q jednego losowego ułożenia (świat bez efektu): w zmiennych wierszach „tak” wpadają w losowe kolumny, reszta stoi. */
export function drawShuffledQ(rows: readonly (readonly number[])[]): (rng: Rng) => number {
  const parts = qParts(rows);
  const k = parts.k;
  const base = new Array<number>(k).fill(0);
  const varR: number[] = [];
  rows.forEach((r, i) => {
    if (isVariable(r)) varR.push(parts.R[i]);
    else for (let j = 0; j < k; j++) base[j] += r[j];
  });
  const c = new Array<number>(k).fill(0);
  const idx = new Array<number>(k).fill(0);
  return (rng) => {
    for (let j = 0; j < k; j++) c[j] = base[j];
    for (const r of varR) {
      for (let j = 0; j < k; j++) idx[j] = j;
      for (let a = 0; a < r; a++) {
        const b = rng.int(a, k - 1);
        const t = idx[a];
        idx[a] = idx[b];
        idx[b] = t;
        c[idx[a]] += 1;
      }
    }
    let s2 = 0;
    for (let j = 0; j < k; j++) s2 += c[j] * c[j];
    return ((k - 1) * (k * s2 - parts.N * parts.N)) / parts.denominator;
  };
}

/** Jedno losowe ułożenie jedynek wiersza (kolumny rosnąco) — do animacji tasowania. */
export function shuffleRow(r: number, k: number, rng: Rng): number[] {
  const idx = Array.from({ length: k }, (_, j) => j);
  for (let a = 0; a < r; a++) {
    const b = rng.int(a, k - 1);
    const t = idx[a];
    idx[a] = idx[b];
    idx[b] = t;
  }
  return idx.slice(0, r).sort((x, y) => x - y);
}

// ───────────────────────────── tabela build × przycięcie (szary odczyt „inne pytanie”) ─────────────────────────────

/** Chi-kwadrat niezależności dla tabeli build × przycięcie (k × 2), 36 przejść traktowane jak 36 testerów. */
export function tableChi(C: readonly number[], n: number): { stat: number; p: number; expectedYes: number } {
  const k = C.length;
  const yes = sumOf(C);
  const e = yes / k;
  if (yes === 0 || yes === n * k) return { stat: 0, p: 1, expectedYes: e };
  const stat = C.reduce((a, c) => a + (c - e) * (c - e), 0) * (1 / e + 1 / (n - e));
  return { stat, p: chi2Sf(stat, k - 1), expectedYes: e };
}

// ───────────────────────────── pary buildów: McNemar i Holm ─────────────────────────────

export interface PairResult {
  a: number;
  b: number;
  gone: number;
  fresh: number;
  p: number;
}

export function pairResults(rows: readonly (readonly number[])[]): PairResult[] {
  const out: PairResult[] = [];
  for (let a = 0; a < K; a++) {
    for (let b = a + 1; b < K; b++) {
      let both = 0;
      let gone = 0;
      let fresh = 0;
      let neither = 0;
      for (const r of rows) {
        if (r[a] === 1 && r[b] === 1) both++;
        else if (r[a] === 1) gone++;
        else if (r[b] === 1) fresh++;
        else neither++;
      }
      out.push({ a, b, gone, fresh, p: mcNemarTest([[both, gone], [fresh, neither]], { exact: true }).pValue });
    }
  }
  return out;
}

export const holmAdjusted = (ps: readonly number[]): number[] => adjustHolm(ps, ALPHA).adjusted;

// ───────────────────────────── losowe światy ─────────────────────────────

export interface World {
  n: number;
  /** Szansa przycięcia w każdym buildzie (0…1), gdy zróżnicowanie = 0. */
  rates: readonly number[];
  /** 0 = wszyscy testerzy jednakowi, 1 = każdy „zawsze” albo „nigdy”. */
  spread: number;
  /** Spadek szansy przycięcia na rundę (ułamek: 0,15 = 15 punktów procentowych). */
  learn: number;
  /** Czy kolejność buildów jest losowana u każdego testera (inaczej stała 1.5 → 1.6 → 1.7). */
  random: boolean;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Kolejność rund: pozycja buildu j w grze testera (0, 1, 2). */
function positions(random: boolean, rng: Rng): number[] {
  if (!random) return Array.from({ length: K }, (_, j) => j);
  const keys = Array.from({ length: K }, () => rng.float());
  return keys.map((key) => keys.filter((o) => o < key).length);
}

/** Tabela n × 3: skłonność testera (zawsze / nigdy z szansą średniej) wymieszana z szansą buildu, minus uczenie się. */
export function drawWorld(w: World, rng: Rng): number[][] {
  const mean = sumOf(w.rates) / w.rates.length;
  const rows: number[][] = [];
  for (let i = 0; i < w.n; i++) {
    const always = rng.bool(mean) ? 1 : 0;
    const pos = positions(w.random, rng);
    rows.push(w.rates.map((r, j) => (rng.float() < clamp01((1 - w.spread) * r + w.spread * always - w.learn * pos[j]) ? 1 : 0)));
  }
  return rows;
}

export interface WorldsResult {
  done: number;
  q: number;
  table: number;
}

/** Jeden świat: czy Q (chi-kwadrat) i czy tabela build × przycięcie dają alarm. */
export function alarmsOf(rows: readonly (readonly number[])[]): { q: boolean; table: boolean } {
  const parts = qParts(rows);
  return { q: parts.denominator > 0 && parts.Q > Q_CRITICAL, table: tableChi(parts.C, rows.length).stat > Q_CRITICAL };
}

// ───────────────────────────── zadanie 3: uczenie się przy stałej kolejności ─────────────────────────────

export const LEARN_VALUES = [0, 5, 10, 15, 20];
export const LEARN_EXPECTED = 15;
export const LEARN_THRESHOLD = 0.2;
export const LEARN_WORLDS = 4000;
export const LEARN_N = 12;
/** Średnia skłonność testera do przycięć w zadaniu 3 (średnia rozkładu beta(2, 2)). */
export const LEARN_BASE = 0.5;

/**
 * Odsetek alarmów Q dla każdego uczenia się z `values` (punkty procentowe na rundę) na WSPÓLNYCH liczbach losowych.
 * Skłonność testera ma rozkład beta(2, 2) (mediana trzech liczb jednostajnych), buildy bez efektu.
 */
export function learnRates(rng: Rng, random: boolean, values: readonly number[] = LEARN_VALUES, worlds: number = LEARN_WORLDS): number[] {
  const alarms = new Array<number>(values.length).fill(0);
  const theta = new Array<number>(LEARN_N).fill(0);
  const u = Array.from({ length: LEARN_N }, () => new Array<number>(K).fill(0));
  const pos = Array.from({ length: LEARN_N }, () => new Array<number>(K).fill(0));
  const rows = Array.from({ length: LEARN_N }, () => new Array<number>(K).fill(0));
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < LEARN_N; i++) {
      const a = rng.float();
      const b = rng.float();
      const c = rng.float();
      theta[i] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
      for (let j = 0; j < K; j++) u[i][j] = rng.float();
      const p = positions(random, rng);
      for (let j = 0; j < K; j++) pos[i][j] = p[j];
    }
    values.forEach((delta, v) => {
      for (let i = 0; i < LEARN_N; i++) for (let j = 0; j < K; j++) rows[i][j] = u[i][j] < clamp01(theta[i] - (delta / 100) * pos[i][j]) ? 1 : 0;
      const parts = qParts(rows);
      if (parts.denominator > 0 && parts.Q > Q_CRITICAL) alarms[v]++;
    });
  }
  return alarms.map((a) => a / worlds);
}
