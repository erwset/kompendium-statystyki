/**
 * Lekcja 4.2 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Metoda środka kwadratu jest deterministyczna: ciągi, grafy i histogram nie zależą od ziarna lekcji.
 * Od ziarna (`env.seed`) zależą tylko ziarna metody rozdane botom symulatora w kroku 4 — jedyny element losowy.
 * Statystyki wszystkich ziaren (2, 4 i 6 cyfr) liczone raz i trzymane w pamięci podręcznej.
 */
import type { Env } from '../../engine/types';
import { findCycle, functionalGraph, middleSquareGraph, middleSquareOrbit, middleSquareStep, type CycleInfo, type FunctionalGraph } from '../../stats/generators';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Liczba cyfr stanu w krokach 1–2 i 4. */
export const DIGITS = 4;
/** Wersja do grafu (krok 3). */
export const SMALL = 2;
/** Wersja „więcej cyfr” (pułapka, piaskownica). */
export const BIG = 6;
/** Liczby cyfr do wyboru w piaskownicy. */
export const DIGIT_CHOICES = [SMALL, DIGITS, BIG] as const;
/** Ziarno metody z pytania lekcji. */
export const SEED0 = 1234;
/** Szerokość koszyka histogramu w kroku 4 (liczba różnych stanów). */
export const BIN = 10;
/** Rok, w którym von Neumann zaproponował metodę (w przybliżeniu). */
export const YEAR = 1946;
/** Boty symulatora z losowymi ziarnami metody (krok 4) i strumień generatora lekcji dla nich. */
export const BOTS = 20;
export const STREAM_BOTS = 1;
/** Generator-zabawka z lekcji 4.1: nowy stan = (21 × stan + 7) modulo 100, ziarno 42. */
export const TOY = { multiplier: 21, increment: 7, modulus: 100, seed: 42 };
/** Zadanie 2: ziarno z najdłuższym ciągiem (sprawdzane testem z `digitStats(DIGITS).argmax`). */
export const TASK_SEED = 6239;

/** Kolejność kroków (id). */
export const STEP_ORDER = ['przepis', 'ciag', 'graf', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── przepis ─────────────────────────────

export const stateCount = (digits: number): number => 10 ** digits;
/** Stan zapisany zawsze pełną liczbą cyfr: 422 → „0422”. */
/** Miejsca po przecinku dla średniej liczby różnych stanów: przy 2 cyfrach wynik jest dokładny (5,77), wyżej — jedno miejsce. */
export const meanPlaces = (digits: number): number => (digits === SMALL ? 2 : 1);
export const pad = (x: number, digits: number): string => String(x).padStart(digits, '0');
export const msNext = (x: number, digits: number): number => middleSquareStep(x, digits).next;

/** Jeden krok rozpisany: kwadrat, zapis z zerami, ile zer dopisano, środek. */
export interface StepTrace {
  state: number;
  square: number;
  /** Kwadrat zapisany 2 × digits cyframi. */
  squareText: string;
  /** Ile zer dopisano z przodu. */
  zeros: number;
  /** Pozycja pierwszej wyciętej cyfry (od 0). */
  cutFrom: number;
  next: number;
}

export function trace(x: number, digits: number): StepTrace {
  const t = middleSquareStep(x, digits);
  const square = Number(t.square);
  return { state: x, square, squareText: t.squareText, zeros: t.squareText.length - String(square).length, cutFrom: t.cutFrom, next: t.next };
}

/** Ciąg od ziarna do pierwszej powtórki (dobieg, pętla). */
export const orbit = (seed: number, digits: number): CycleInfo => middleSquareOrbit(seed, digits);
/** Liczba różnych stanów = dobieg + długość pętli. */
export const distinctOf = (o: CycleInfo): number => o.sequence.length;
/** Ile różnych liczb dostaje bot: stany PO ziarnie (ziarno to stan startowy, nie wydana liczba — lekcja 4.1). Ziarno wraca do bota tylko, gdy leży na pętli. */
export const botDistinctOf = (o: CycleInfo): number => (o.tailLength > 0 ? o.sequence.length - 1 : o.sequence.length);

// ───────────────────────────── wszystkie ziarna ─────────────────────────────

export interface DigitStats {
  digits: number;
  count: number;
  graph: FunctionalGraph;
  /** Liczba różnych stanów przed powtórką dla każdego ziarna. */
  distinct: Int32Array;
  /** 1 — ziarno kończy w zerze. */
  zero: Uint8Array;
  total: number;
  mean: number;
  max: number;
  /** Wszystkie ziarna z największą liczbą różnych stanów (rosnąco). */
  argmax: number[];
  zeroCount: number;
}

const statsCache = new Map<number, DigitStats>();

/** Graf przejść i liczby dla wszystkich 10^digits ziaren (6 cyfr: szybki przepis na liczbach, ten sam rachunek). */
export function digitStats(digits: number): DigitStats {
  const hit = statsCache.get(digits);
  if (hit) return hit;
  const count = stateCount(digits);
  const half = 10 ** (digits / 2);
  const graph = digits <= DIGITS ? middleSquareGraph(digits) : functionalGraph(count, (x) => Math.floor((x * x) / half) % count);
  const distinct = new Int32Array(count);
  const zero = new Uint8Array(count);
  const zeroCycle = graph.cycleOf[0];
  let total = 0;
  let max = 0;
  let zeroCount = 0;
  for (let x = 0; x < count; x++) {
    const d = graph.tailLength[x] + graph.cycleLength[x];
    distinct[x] = d;
    total += d;
    if (d > max) max = d;
    if (graph.cycleOf[x] === zeroCycle) {
      zero[x] = 1;
      zeroCount += 1;
    }
  }
  const argmax: number[] = [];
  for (let x = 0; x < count; x++) if (distinct[x] === max) argmax.push(x);
  const out: DigitStats = { digits, count, graph, distinct, zero, total, mean: total / count, max, argmax, zeroCount };
  statsCache.set(digits, out);
  return out;
}

/** Ziarna, które przechodzą same w siebie (pętla długości 1), rosnąco. */
export function fixedPoints(digits: number): number[] {
  const out: number[] = [];
  for (let x = 0; x < stateCount(digits); x++) if (msNext(x, digits) === x) out.push(x);
  return out;
}

/** Histogram liczby różnych stanów: koszyki [k·BIN, (k+1)·BIN), osobno ziarna kończące w zerze. */
export interface Hist {
  counts: number[];
  zeros: number[];
  bins: number;
}

export function distinctHistogram(st: DigitStats, bin: number = BIN): Hist {
  const bins = Math.floor(st.max / bin) + 1;
  const counts = new Array<number>(bins).fill(0);
  const zeros = new Array<number>(bins).fill(0);
  for (let x = 0; x < st.count; x++) {
    const k = Math.floor(st.distinct[x] / bin);
    counts[k] += 1;
    zeros[k] += st.zero[x];
  }
  return { counts, zeros, bins };
}

/** Okres generatora-zabawki z lekcji 4.1. */
export function toyPeriod(): number {
  const { multiplier: a, increment: c, modulus: m, seed } = TOY;
  return findCycle(seed, (x) => (a * x + c) % m).cycleLength ?? 0;
}

// ───────────────────────────── graf 2-cyfrowy: układ ─────────────────────────────

export interface GraphNode {
  x: number;
  depth: number;
  /** Położenie w kolumnach (od 0, może być połówkowe). */
  col: number;
  /** Numer obszaru (pętli) od lewej. */
  region: number;
}

export interface GraphLayout {
  nodes: GraphNode[];
  /** Szerokość całości w kolumnach (z odstępami między obszarami). */
  width: number;
  maxDepth: number;
  /** Pętle w kolejności obszarów od lewej. */
  cycles: number[][];
  /** Lewy brzeg i szerokość każdego obszaru (w kolumnach). */
  regions: Array<{ from: number; width: number }>;
}

/** Odstęp między obszarami w kolumnach. */
export const REGION_GAP = 0.6;

/**
 * „Drzewa nad pętlami”: każdy obszar to jedna pętla (na dole) i stany, które do niej spływają.
 * Wiersz = dobieg (odległość od pętli). W wierszu stany ułożone według położenia następnika — linie się mało krzyżują.
 */
export function graphLayout(digits: number = SMALL): GraphLayout {
  const g = digitStats(digits).graph;
  const n = stateCount(digits);
  const members = g.cycles.map(() => [] as number[]);
  for (let x = 0; x < n; x++) members[g.cycleOf[x]].push(x);
  const order = g.cycles.map((_, i) => i).sort((a, b) => members[b].length - members[a].length || g.cycles[a][0] - g.cycles[b][0]);
  let maxDepth = 0;
  for (let x = 0; x < n; x++) maxDepth = Math.max(maxDepth, g.tailLength[x]);
  const nodes: GraphNode[] = new Array(n);
  const regions: Array<{ from: number; width: number }> = [];
  let from = 0;
  order.forEach((ci, r) => {
    const byDepth: number[][] = [];
    for (const x of members[ci]) (byDepth[g.tailLength[x]] ??= []).push(x);
    const width = Math.max(...byDepth.map((row) => row?.length ?? 0));
    regions.push({ from, width });
    byDepth.forEach((row, depth) => {
      const sorted = depth === 0 ? [...g.cycles[ci]] : [...row].sort((a, b) => nodes[g.next[a]].col - nodes[g.next[b]].col || a - b);
      const off = (width - sorted.length) / 2;
      sorted.forEach((x, j) => (nodes[x] = { x, depth, col: from + off + j, region: r }));
    });
    from += width + REGION_GAP;
  });
  return { nodes, width: from - REGION_GAP, maxDepth, cycles: order.map((ci) => g.cycles[ci]), regions };
}

// ───────────────────────────── boty (jedyny element losowy) ─────────────────────────────

/** Ziarna metody (4 cyfry) rozdane botom symulatora. */
export function drawBots(env: Env): number[] {
  const r = env.rng(STREAM_BOTS);
  return Array.from({ length: BOTS }, () => r.int(0, stateCount(DIGITS) - 1));
}
