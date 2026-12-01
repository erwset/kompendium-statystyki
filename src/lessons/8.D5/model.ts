/**
 * Lekcja 8.D5 „Dwuczynnikowa i interakcje” — stałe, dane i czyste obliczenia (bez sceny i tekstów).
 * Dane (tryb dokładny): Arena, buildy 1.4 i 1.5 × trzy klasy sprzętu, po 8 sesji w komórce. Sesje losuje drawSessionFrames
 * (po jednym potomku generatora na komórkę), a potem przeskalowuje się je w komórce do średniej z tabeli i odchylenia 1,5 ms —
 * liczby kroków nie zależą od ziarna, od ziarna zależy tylko rozsypanie klocków i tasowania symulacji.
 * Indeksy: [build][klasa sprzętu][sesja]; build 0 = 1.4, 1 = 1.5; klasa 0 słaby, 1 średni, 2 mocny.
 */
import { tQuantile } from '../../stats/dist';
import { makeResult, step, twoWayAnova, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, drawSessionFrames, zoneFrameMs } from '../../world';

export const BUILDS = ['1.4', '1.5'] as const;
export const HW_NAMES = ['słaby', 'średni', 'mocny'] as const;
/** Średni czas klatki Areny w klasach sprzętu dla buildu 1.4 (świat Stacji: 25 / 20 / 16 ms). */
export const BASE_MS: readonly number[] = [0, 1, 2].map((k) => zoneFrameMs('arena', k as 0 | 1 | 2));
/** Efekt buildu 1.5 w klasach (ms): słaby −3, średni −1, mocny 0. */
export const EFFECTS: readonly number[] = [-3, -1, 0];
export const N_CELL = 8;
export const SD_CELL = 1.5;
export const ALPHA = 0.05;
export const RESAMPLES = 9_999;
export const MAX_SESSIONS = 200;
/** Ile sesji komórki rysujemy jako klocki (reszta liczy się tylko w analizie). */
export const SHOWN = 16;
export const STREAM_DATA = 1;
export const STREAM_SANDBOX = 3;
export const STREAM_PROP = 21;
/** Udziały klas w Stacji i po zmianie składu (pułapka 2). */
export const SHARES_STATION: readonly number[] = HARDWARE_SHARES;
export const SHARES_SHIFTED: readonly number[] = [0.1, 0.4, 0.5];
export const SHARES_EQUAL: readonly number[] = [1 / 3, 1 / 3, 1 / 3];
/** Pułapka 1: build skraca klatkę o 10% w każdej klasie. */
export const PROP_FACTOR = 0.9;
export const PROP_SESSIONS = [8, 25, 50, 100, 200];

export type Cells = number[][][];
export interface Data {
  cells: Cells;
}

export const meansOf = (effects: readonly number[]): number[][] => [[...BASE_MS], BASE_MS.map((b, k) => b + effects[k])];
export const propMeans = (): number[][] => [[...BASE_MS], BASE_MS.map((b) => b * PROP_FACTOR)];

const ONE_HOT: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

export interface CellSpec {
  means: number[][];
  n: number;
  sd: number;
  /** true: średnia i odchylenie KAŻDEJ komórki dokładnie jak zadane; false: zwykłe losowanie z rozkładu o tych parametrach. */
  exact: boolean;
}

/** Sześć komórek, każda z własnego potomka generatora; początek komórki nie zależy od liczby sesji n. */
export function drawCells(rng: Rng, o: CellSpec): Cells {
  const all: Cells = [[], []];
  for (let b = 0; b < 2; b++) {
    for (let k = 0; k < 3; k++) {
      const child = rng.fork();
      const raw = drawSessionFrames(MAX_SESSIONS, child, { hardwareShares: ONE_HOT[k], sdMs: o.exact ? 2 : o.sd, decimals: null, minMs: -1e9 }).frameMs;
      const xs = Array.from(raw.subarray(0, o.n));
      const mu = o.means[b][k];
      if (o.exact) {
        const m = xs.reduce((a, v) => a + v, 0) / xs.length;
        const s = Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / (xs.length - 1));
        all[b].push(xs.map((v) => mu + (o.sd * (v - m)) / s));
      } else {
        const shift = mu - zoneFrameMs('arena', k as 0 | 1 | 2);
        all[b].push(xs.map((v) => v + shift));
      }
    }
  }
  return all;
}

export const lessonData = (rng: Rng): Data => ({ cells: drawCells(rng, { means: meansOf(EFFECTS), n: N_CELL, sd: SD_CELL, exact: true }) });

/** Czasy nie mogą być ujemne (skrajne suwaki piaskownicy): obcięcie do `min` i liczba obciętych sesji. */
export function floorAt(cells: Cells, min: number): { cells: Cells; clipped: number } {
  let clipped = 0;
  const out = cells.map((r) => r.map((c) => c.map((v) => (v < min ? (clipped++, min) : v))));
  return { cells: out, clipped };
}

export const logCells = (cells: Cells): Cells => cells.map((r) => r.map((c) => c.map((v) => Math.log(v))));

// ───────────────────────────── analiza ─────────────────────────────

export interface Analysis {
  n: number;
  /** Średnie komórek [build][klasa]. */
  cell: number[][];
  rowMean: number[];
  colMean: number[];
  grand: number;
  /** Efekt buildu w klasie: średnia 1.5 − średnia 1.4. */
  effect: number[];
  /** Efekt główny buildu = średnia z efektów w klasach. */
  main: number;
  /** Przewidywanie modelu bez interakcji [build][klasa]. */
  add: number[][];
  /** Reszty interakcji = komórka − przewidywanie bez interakcji. */
  resid: number[][];
  sumResid2: number;
  sumRowDev2: number;
  sumColDev2: number;
  ss: { build: number; hw: number; inter: number; within: number; total: number };
  df: { build: number; hw: number; inter: number; within: number };
  ms: { build: number; hw: number; inter: number; within: number };
  F: { build: number; hw: number; inter: number };
  p: { build: number; hw: number; inter: number };
  /** Błąd standardowy różnicy dwóch średnich komórek = pierwiastek z (MS wewnątrz / n + MS wewnątrz / n). */
  se: number;
  tCrit: number;
  margin: number;
  /** Przedział efektu w klasie: efekt ± margines. */
  ci: Array<{ lo: number; hi: number }>;
}

const mean = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
};

const memo = new WeakMap<Cells, Analysis>();

/** Analiza wariancji dwuczynnikowa układu zrównoważonego (stopnie i sumy z twoWayAnova z src/stats). */
export function analyse(cells: Cells): Analysis {
  const hit = memo.get(cells);
  if (hit) return hit;
  const n = cells[0][0].length;
  const values: number[] = [];
  const fa: string[] = [];
  const fb: string[] = [];
  cells.forEach((row, b) => row.forEach((c, k) => c.forEach((v) => (values.push(v), fa.push(BUILDS[b]), fb.push(HW_NAMES[k])))));
  const r = twoWayAnova(values, fa, fb);
  const cell = cells.map((row) => row.map(mean));
  const rowMean = cell.map(mean);
  const colMean = [0, 1, 2].map((k) => (cell[0][k] + cell[1][k]) / 2);
  const grand = mean(rowMean);
  const effect = [0, 1, 2].map((k) => cell[1][k] - cell[0][k]);
  const add = cell.map((row, b) => row.map((_, k) => grand + (rowMean[b] - grand) + (colMean[k] - grand)));
  const resid = cell.map((row, b) => row.map((v, k) => v - add[b][k]));
  const sumResid2 = resid.flat().reduce((a, v) => a + v * v, 0);
  const sumRowDev2 = rowMean.reduce((a, v) => a + (v - grand) ** 2, 0);
  const sumColDev2 = colMean.reduce((a, v) => a + (v - grand) ** 2, 0);
  const [rb, rh, ri] = r.rows;
  const df = { build: rb.df, hw: rh.df, inter: ri.df, within: r.residual.df };
  const ms = { build: rb.ms, hw: rh.ms, inter: ri.ms, within: r.residual.ms };
  const se = Math.sqrt(ms.within / n + ms.within / n);
  const tCrit = tQuantile(1 - ALPHA / 2, df.within);
  const margin = tCrit * se;
  const out: Analysis = {
    n, cell, rowMean, colMean, grand, effect, main: mean(effect), add, resid, sumResid2, sumRowDev2, sumColDev2,
    ss: { build: rb.ss, hw: rh.ss, inter: ri.ss, within: r.residual.ss, total: rb.ss + rh.ss + ri.ss + r.residual.ss },
    df, ms,
    F: { build: rb.F, hw: rh.F, inter: ri.F },
    p: { build: rb.pValue, hw: rh.pValue, inter: ri.pValue },
    se, tCrit, margin,
    ci: effect.map((e) => ({ lo: e - margin, hi: e + margin })),
  };
  memo.set(cells, out);
  return out;
}

/** Test karty: F interakcji czynników (rozkład F o df i df2 stopniach swobody, prawy ogon). */
export function interactionTest(d: Data): TestResult {
  const a = analyse(d.cells);
  return makeResult({
    test: 'two-way-anova-interaction', name: 'analiza wariancji dwuczynnikowa (interakcja czynników)', statistic: a.F.inter, statisticName: 'F',
    df: a.df.inter, df2: a.df.within, pValue: a.p.inter, alternative: 'greater', method: 'exact',
    steps: [
      step('ssInteraction', 'suma kwadratów interakcji', a.ss.inter, 'liczba sesji w komórce × suma reszt²'),
      step('ssWithin', 'suma kwadratów wewnątrz', a.ss.within),
      step('msInteraction', 'średni kwadrat interakcji', a.ms.inter),
      step('msWithin', 'średni kwadrat wewnątrz', a.ms.within),
    ],
  });
}

/** F interakcji z płaskiego układu [(build × 3 + klasa) × n + sesja] — do tasowań. */
export function fastInteractionF(v: ArrayLike<number>, n: number): number {
  const cm: number[] = [];
  let within = 0;
  for (let c = 0; c < 6; c++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += v[c * n + i];
    const m = s / n;
    cm.push(m);
    for (let i = 0; i < n; i++) within += (v[c * n + i] - m) ** 2;
  }
  const row = [(cm[0] + cm[1] + cm[2]) / 3, (cm[3] + cm[4] + cm[5]) / 3];
  const grand = (row[0] + row[1]) / 2;
  let sumRes2 = 0;
  for (let b = 0; b < 2; b++) {
    for (let k = 0; k < 3; k++) {
      const col = (cm[k] + cm[3 + k]) / 2;
      sumRes2 += (cm[b * 3 + k] - row[b] - col + grand) ** 2;
    }
  }
  return (n * sumRes2 / 2) / (within / (6 * (n - 1)));
}

/**
 * Jedno tasowanie: odchylenia sesji od modelu bez interakcji (komórka według modelu), potasowane między wszystkimi sesjami;
 * F interakcji liczone od nowa. Stan między wywołaniami to tylko bufor roboczy.
 */
export function interactionShuffle(cells: Cells): (rng: Rng) => number {
  const a = analyse(cells);
  const n = a.n;
  const pool = new Float64Array(6 * n);
  cells.forEach((row, b) => row.forEach((c, k) => c.forEach((v, i) => (pool[(b * 3 + k) * n + i] = v - a.add[b][k]))));
  return (rng) => {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = pool[i];
      pool[i] = pool[j];
      pool[j] = t;
    }
    return fastInteractionF(pool, n);
  };
}

/** Zakres osi czasu: okrągłe granice co 2 ms wokół pokazywanych sesji (albo środków komórek). */
export function domainOf(cells: Cells): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const row of cells) for (const c of row) for (const v of c.slice(0, SHOWN)) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  const a = analyse(cells);
  for (const row of a.cell) for (const v of row) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  const l = Math.floor((lo - 0.2) / 2) * 2;
  const h = Math.max(Math.ceil((hi + 0.2) / 2) * 2, l + 8);
  return [Math.max(l, 0), h];
}

/** Efekt dla gracza o danym składzie klas = średnia ważona efektów w klasach. */
export const weightedEffect = (effects: readonly number[], shares: readonly number[]): number => effects.reduce((a, e, k) => a + shares[k] * e, 0);

/** Średnie komórek, odchylenie i liczebność → dane pułapki 1 i zadania 3 (świat „−10% wszędzie”). */
export function propCells(rng: Rng, n: number): Cells {
  return drawCells(rng, { means: propMeans(), n, sd: SD_CELL, exact: true });
}

/** Efekt buildu w klasie wyrażony w procentach (z logarytmów): e^(różnica logarytmów) − 1. */
export const pctEffect = (logDiff: number): number => Math.exp(logDiff) - 1;
