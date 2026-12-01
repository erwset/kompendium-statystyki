/**
 * 14.15 — Drzewa decyzyjne i lasy: stałe i czyste obliczenia (bez tekstów).
 * Część ręczna: 12 stałych graczy (liczby przeliczone w Pythonie): nieczystość korzenia 0,486; spadki 0,227 (sesja < 16,5),
 * 0,210 (słaby sprzęt), 0,174 (sesja < 33,5), 0,136 (Arena < 2,5); prawa gałąź (9 graczy) 0,346 → „słaby sprzęt” 0,198.
 * Część świata: drawPlayerPopulation (days: 1, jak w 14.11) podzielona na uczących i testowych; kolumny: sesja, Arena,
 * teleporty (bez wpływu), słaby sprzęt, płacący, „numer gracza” (losowy, bez wpływu), „kopia sesji” (korelacja 0,95).
 * Jedno drzewo bez ograniczeń głębokości jest budowane raz; drzewo „do głębokości d” to to samo drzewo ucięte na poziomie d
 * (CART buduje się zachłannie, więc wynik jest identyczny jak przy maxDepth = d).
 */
import { fmtNum } from '../../engine/format';
import type { Env } from '../../engine/types';
import {
  decisionTree, impurity, permutationImportance, rocAuc, treeProbabilities, type Criterion, type DecisionTree,
} from '../../stats/predict';
import type { Rng } from '../../stats/rng';
import { drawPlayerPopulation } from '../../world/players';

export const DEFAULT_SEED_X = 9;
export const STEP_ORDER = ['gini', 'kandydaci', 'galaz', 'pelne', 'przeuczenie', 'las', 'waznosc'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const r2 = (x: number): number => Math.round((x + Number.EPSILON) * 100) / 100;
export const r3 = (x: number): number => Math.round((x + Number.EPSILON) * 1000) / 1000;

// ═══════════════════════════ 12 graczy ═══════════════════════════

export const SESJA12: readonly number[] = [8, 12, 15, 18, 25, 28, 32, 35, 40, 44, 50, 22];
export const SLABY12: readonly number[] = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0];
export const ARENA12: readonly number[] = [2, 5, 1, 9, 12, 3, 20, 15, 6, 25, 8, 4];
export const ODSZEDL12: readonly number[] = [1, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0];
export const N12 = SESJA12.length;
export const LEFT12 = ODSZEDL12.reduce((a, b) => a + b, 0);
/** Kolumny dla biblioteki: Arena stoi PIERWSZA, bo przy remisie zysku drzewo bierze wcześniejszą cechę (patrz krok 4). */
export const COLS12: readonly (readonly number[])[] = [ARENA12, SESJA12, SLABY12];
export const NAMES12 = ['Arena', 'sesja', 'słaby sprzęt'] as const;
export const BINARY12 = [false, false, true] as const;
export const ALL12: readonly number[] = Array.from({ length: N12 }, (_, i) => i);

/** Pytanie tak/nie: „cecha < próg” (tak = wartość poniżej progu) albo cecha zero-jedynkowa (tak = 1). */
export interface Question { feature: 0 | 1 | 2; threshold: number; yesHigh: boolean; text: string }
function question(feature: 0 | 1 | 2, threshold: number, yesHigh = false): Question {
  return { feature, threshold, yesHigh, text: yesHigh ? NAMES12[feature] : `${NAMES12[feature]} < ${fmtNum(threshold, 1)}` };
}
export const Q = {
  sesja: question(1, 16.5), slaby: question(2, 0.5, true), sesjaDluga: question(1, 33.5), arenaMala: question(0, 2.5),
  arenaPrawa: question(0, 10.5), arena9: question(0, 9), sesja36: question(1, 36),
};
/** Kandydaci w tabelach, od największego spadku (test pilnuje kolejności). */
export const ROOT_CANDIDATES: readonly Question[] = [Q.sesja, Q.slaby, Q.sesjaDluga, Q.arenaMala];
export const BRANCH_CANDIDATES: readonly Question[] = [Q.slaby, Q.arenaPrawa, Q.sesjaDluga];
export const LEAF_CANDIDATES: readonly Question[] = [Q.arena9, Q.sesja36];

export const isYes = (q: Question, i: number): boolean => (q.yesHigh ? COLS12[q.feature][i] > q.threshold : COLS12[q.feature][i] <= q.threshold);
export const rowsYes = (rows: readonly number[], q: Question): number[] => rows.filter((i) => isYes(q, i));
export const rowsNo = (rows: readonly number[], q: Question): number[] => rows.filter((i) => !isYes(q, i));
/** Prawa gałąź po pierwszym cięciu (gracze 4–12) i liść z trzema graczami (5, 7, 9) po drugim. */
export const ROWS_BRANCH: readonly number[] = rowsNo(ALL12, Q.sesja);
export const ROWS_LEAF: readonly number[] = rowsYes(ROWS_BRANCH, Q.slaby);

export interface SplitStats {
  n: number; yesN: number; yesLeft: number; noN: number; noLeft: number;
  before: number; impYes: number; impNo: number; after: number;
  /** Spadek liczony z pokazanych (zaokrąglonych do tysięcznych) nieczystości przed i po. */
  drop: number;
}
const giniOf = (left: number, n: number): number => impurity([left, n - left]);

/** Rachunek jednego pytania w węźle z podanymi graczami: nieczystość przed, w obu grupach, średnia ważona po i spadek. */
export function splitStats(rows: readonly number[], q: Question): SplitStats {
  const yes = rowsYes(rows, q), no = rowsNo(rows, q);
  const left = (xs: readonly number[]): number => xs.reduce((a, i) => a + ODSZEDL12[i], 0);
  const n = rows.length, yesLeft = left(yes), noLeft = left(no);
  const before = giniOf(left(rows), n), impYes = giniOf(yesLeft, yes.length), impNo = giniOf(noLeft, no.length);
  const after = (yes.length * impYes + no.length * impNo) / n;
  return { n, yesN: yes.length, yesLeft, noN: no.length, noLeft, before, impYes, impNo, after, drop: r3(r3(before) - r3(after)) };
}

let tree12Cache: DecisionTree | null = null;
/** Drzewo bez ograniczeń z biblioteki na 12 graczach (głębokość 3, 4 liście, 0 pomyłek). */
export function tree12(): DecisionTree {
  tree12Cache ??= decisionTree(COLS12.map((c) => Float64Array.from(c)), ODSZEDL12);
  return tree12Cache;
}

export interface ImpRow { feature: 0 | 1 | 2; name: string; parts: Array<{ n: number; gain: number }>; sum: number; share: number }
/**
 * Ważność cech z nieczystości w drzewie z 12 graczy: suma po podziałach (gracze w węźle × spadek), potem udział w sumie.
 * Spadki pokazujemy z trzema miejscami, sumy z dwoma; udział liczony z tych pokazanych liczb (jak we wzorze na ekranie).
 */
export function importance12(): { rows: ImpRow[]; total: number } {
  const t = tree12();
  const rows: ImpRow[] = ([1, 2, 0] as const).map((f) => ({
    feature: f, name: NAMES12[f], parts: t.nodes.filter((nd) => nd.feature === f).map((nd) => ({ n: nd.samples, gain: r3(nd.gain as number) })), sum: 0, share: 0,
  }));
  const exact = rows.map((r) => r.parts.reduce((a, p) => a + p.n * p.gain, 0));
  const total = r2(t.nodes.reduce((a, nd) => (nd.feature === undefined ? a : a + nd.samples * (nd.gain as number)), 0));
  rows.forEach((r, k) => { r.sum = r2(exact[k]); r.share = exact[k] / total; });
  return { rows, total };
}

// ═══════════════════════════ gracze ze świata ═══════════════════════════

export const STREAM_POP = 1, STREAM_ID = 3, STREAM_COPY = 4, STREAM_FOREST = 7, STREAM_PERM = 9;
export const FEATURES = ['sesja', 'Arena', 'teleporty', 'słaby sprzęt', 'płacący', 'numer gracza', 'kopia sesji'] as const;
export const BINARY = [false, false, false, true, true, false, false] as const;
export const F = { sesja: 0, arena: 1, teleporty: 2, slaby: 3, platny: 4, numer: 5, kopia: 6 } as const;
export const POP_TRAIN = 1400, POP_TEST = 600, POP_N = POP_TRAIN + POP_TEST, COPY_CORR = 0.95;
export const DEPTH_DEFAULT = 3, DEPTH_MAX = 12, DEPTH_MAX_SANDBOX = 15, PERM_REPEATS = 20;
/** Las: stałe ustawienie drzew (bez ograniczenia głębokości, w liściu co najmniej tylu graczy), liczba drzew i cech w węźle. */
export const FOREST_LEAF = 10, FOREST_TREES = 100, FOREST_MTRY = 2;

export interface World {
  key: string; nTrain: number; nTest: number;
  train: Float64Array[]; test: Float64Array[]; yTrain: Uint8Array; yTest: Uint8Array;
}
const worlds = new Map<string, World>();

/** Podział graczy z suwaka: 12 → 12 uczących i zwykłe 600 testowych; inaczej 70% / 30%. */
export function splitOf(players: number): { nTrain: number; nTest: number } {
  if (players <= N12) return { nTrain: N12, nTest: POP_TEST };
  const nTrain = Math.round(players * (POP_TRAIN / POP_N));
  return { nTrain, nTest: players - nTrain };
}

export function drawWorld(env: Env, nTrain: number = POP_TRAIN, nTest: number = POP_TEST): World {
  const key = `${env.seed}|${nTrain}|${nTest}`;
  const hit = worlds.get(key);
  if (hit) return hit;
  const n = nTrain + nTest;
  const pop = drawPlayerPopulation({ players: n, days: 1 }, env.rng(STREAM_POP));
  const rId = env.rng(STREAM_ID), rCopy = env.rng(STREAM_COPY);
  const numer = Float64Array.from({ length: n }, () => rId.int(10000, 99999));
  const m = pop.sessionMinutes.reduce((a, v) => a + v, 0) / n;
  const sd = Math.sqrt(pop.sessionMinutes.reduce((a, v) => a + (v - m) ** 2, 0) / n);
  const noise = Math.sqrt(1 - COPY_CORR * COPY_CORR);
  const kopia = Float64Array.from(pop.sessionMinutes, (v) => Math.max(0, m + sd * (COPY_CORR * ((v - m) / sd) + noise * rCopy.normal())));
  const all = [pop.sessionMinutes, pop.arenaMinutes, pop.teleports, Float64Array.from(pop.hardware, (h) => (h === 0 ? 1 : 0)), Float64Array.from(pop.payer), numer, kopia];
  const w: World = {
    key, nTrain, nTest,
    train: all.map((c) => Float64Array.from(c.subarray(0, nTrain))), test: all.map((c) => Float64Array.from(c.subarray(nTrain))),
    yTrain: pop.churned.slice(0, nTrain), yTest: pop.churned.slice(nTrain),
  };
  if (worlds.size >= 16) worlds.clear();
  worlds.set(key, w);
  return w;
}

/** Numery używanych kolumn: pięć stałych cech plus (opcjonalnie) numer gracza i kopia sesji. */
export function activeIdx(numer: boolean, kopia: boolean): number[] {
  const idx: number[] = [F.sesja, F.arena, F.teleporty, F.slaby, F.platny];
  if (numer) idx.push(F.numer);
  if (kopia) idx.push(F.kopia);
  return idx;
}
export const STEP_IDX: readonly number[] = activeIdx(true, false);
export const pickCols = (cols: readonly Float64Array[], idx: readonly number[]): Float64Array[] => idx.map((j) => cols[j]);

const trees = new WeakMap<World, Map<string, DecisionTree>>();
/** Drzewo bez ograniczenia głębokości (zapamiętane); głębokość d wybiera się przy ocenie. */
export function fitTree(w: World, idx: readonly number[], minLeaf: number, criterion: Criterion = 'gini'): DecisionTree {
  let per = trees.get(w);
  if (!per) trees.set(w, (per = new Map()));
  const key = `${idx.join('')}|${minLeaf}|${criterion}`;
  let t = per.get(key);
  if (!t) per.set(key, (t = decisionTree(pickCols(w.train, idx), w.yTrain, { minSamplesLeaf: minLeaf, criterion })));
  return t;
}

/** Szansa odejścia z drzewa ściętego na głębokości d (węzeł na poziomie d zachowuje się jak liść). */
export function probsAtDepth(tree: DecisionTree, cols: readonly ArrayLike<number>[], d: number): Float64Array {
  const n = cols.length ? cols[0].length : 0, k = tree.classes.indexOf(1);
  return Float64Array.from({ length: n }, (_, i) => {
    let node = tree.nodes[0];
    while (node.feature !== undefined && node.depth < d) node = tree.nodes[(cols[node.feature][i] <= (node.threshold as number) ? node.left : node.right) as number];
    return k < 0 ? 0 : node.probabilities[k];
  });
}
export const leavesAt = (tree: DecisionTree, d: number): number => tree.nodes.filter((nd) => nd.depth === d || (nd.feature === undefined && nd.depth < d)).length;
/** Ważność z nieczystości drzewa ściętego na głębokości d: udziały sumują się do 1 (drzewo bez podziałów → zera). */
export function importanceAt(tree: DecisionTree, d: number): number[] {
  const imp = new Array<number>(tree.featureCount).fill(0);
  for (const nd of tree.nodes) if (nd.feature !== undefined && nd.depth < d) imp[nd.feature] += nd.samples * (nd.gain as number);
  const total = imp.reduce((a, v) => a + v, 0);
  return total > 0 ? imp.map((v) => v / total) : imp;
}
export const accuracyOf = (p: ArrayLike<number>, y: ArrayLike<number>): number => {
  let ok = 0;
  for (let i = 0; i < y.length; i++) if ((p[i] > 0.5 ? 1 : 0) === y[i]) ok++;
  return y.length ? ok / y.length : NaN;
};

export interface TreeEval { leaves: number; aucTrain: number; aucTest: number; accTrain: number; accTest: number }
export function evalTree(w: World, idx: readonly number[], tree: DecisionTree, d: number): TreeEval {
  const pTr = probsAtDepth(tree, pickCols(w.train, idx), d), pTe = probsAtDepth(tree, pickCols(w.test, idx), d);
  return { leaves: leavesAt(tree, d), aucTrain: rocAuc(w.yTrain, pTr), aucTest: rocAuc(w.yTest, pTe), accTrain: accuracyOf(pTr, w.yTrain), accTest: accuracyOf(pTe, w.yTest) };
}

export interface Curve { train: number[]; test: number[]; leaves: number[] }
/** AUC uczące i testowe oraz liczba liści dla głębokości 1…dMax (pozycja k ↔ głębokość k + 1). */
export function curveOf(w: World, idx: readonly number[], tree: DecisionTree, dMax: number): Curve {
  const c: Curve = { train: [], test: [], leaves: [] };
  for (let d = 1; d <= dMax; d++) {
    const e = evalTree(w, idx, tree, d);
    c.train.push(e.aucTrain); c.test.push(e.aucTest); c.leaves.push(e.leaves);
  }
  return c;
}
/** Najpłytsza głębokość z największym AUC testowym i wszystkie takie głębokości. */
export function bestDepths(test: readonly number[]): number[] {
  const top = Math.max(...test.filter(Number.isFinite));
  return test.flatMap((v, k) => (Math.abs(v - top) < 1e-12 ? [k + 1] : []));
}

/** Ważność permutacyjna na testowych (spadek AUC po przetasowaniu cechy; średnia z kilku powtórzeń). */
export function permAt(env: Env, w: World, idx: readonly number[], tree: DecisionTree, d: number): number[] {
  const test = pickCols(w.test, idx);
  return Array.from(permutationImportance((c) => probsAtDepth(tree, c, d), test, w.yTest, rocAuc, env.rng(STREAM_PERM), PERM_REPEATS).mean);
}

export interface ForestSummary { trees: number; mtry: number; aucTrain: number; aucTest: number; accTest: number; exSum: number; exMin: number; exMax: number }
/** Las losowy ziarno po ziarnie: próba bootstrapowa graczy i losowy podzbiór cech w każdym węźle; stan pośredni co `every` drzew. */
export function* growForest(w: World, idx: readonly number[], count: number, mtry: number, rng: Rng, every = 2): Generator<ForestSummary, ForestSummary> {
  const train = pickCols(w.train, idx), test = pickCols(w.test, idx), n = w.nTrain, mf = Math.min(mtry, idx.length);
  const sumTr = new Float64Array(n), sumTe = new Float64Array(w.nTest);
  let exSum = 0, exMin = Infinity, exMax = -Infinity;
  const snap = (t: number): ForestSummary => {
    const pTr = sumTr.map((v) => v / t), pTe = sumTe.map((v) => v / t);
    return { trees: t, mtry: mf, aucTrain: rocAuc(w.yTrain, pTr), aucTest: rocAuc(w.yTest, pTe), accTest: accuracyOf(pTe, w.yTest), exSum, exMin, exMax };
  };
  for (let t = 0; t < count; t++) {
    const bag = Int32Array.from({ length: n }, () => rng.int(0, n - 1));
    const tree = decisionTree(train, w.yTrain, { minSamplesLeaf: FOREST_LEAF, maxFeatures: mf, rng, rows: bag });
    const pTr = treeProbabilities(tree, train), pTe = treeProbabilities(tree, test);
    for (let i = 0; i < n; i++) sumTr[i] += pTr[i];
    for (let i = 0; i < w.nTest; i++) sumTe[i] += pTe[i];
    exSum += pTe[0]; exMin = Math.min(exMin, pTe[0]); exMax = Math.max(exMax, pTe[0]);
    if ((t + 1) % every === 0 && t + 1 < count) yield snap(t + 1);
  }
  return snap(count);
}
const forests = new Map<string, ForestSummary>();
/** Las do końca (zapamiętany): te same liczby co w piaskownicy przy tych samych ustawieniach. */
export function forestOf(env: Env, w: World, idx: readonly number[], count: number, mtry: number): ForestSummary {
  const key = `${w.key}|${idx.join('')}|${count}|${mtry}`;
  let f = forests.get(key);
  if (!f) {
    const g = growForest(w, idx, count, mtry, env.rng(STREAM_FOREST), count);
    let r = g.next();
    while (!r.done) r = g.next();
    if (forests.size >= 16) forests.clear();
    forests.set(key, (f = r.value));
  }
  return f;
}
