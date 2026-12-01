import { NO_VALUE, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import type { Criterion } from '../../stats/predict';
import {
  DEPTH_DEFAULT, DEPTH_MAX_SANDBOX, FEATURES, FOREST_LEAF, FOREST_MTRY, FOREST_TREES, N12, POP_N, POP_TRAIN, STREAM_FOREST, activeIdx, bestDepths, curveOf, drawWorld, evalTree,
  fitTree, growForest, importanceAt, permAt, splitOf, type Curve, type ForestSummary, type TreeEval,
} from './model';
import { BARS_SANDBOX, CHART_SANDBOX, fmtAuc, stackedScene } from './scene';

export interface SandboxState {
  players: number; nTrain: number; nTest: number; idx: number[]; names: string[];
  depth: number; minLeaf: number; criterion: Criterion; trees: number; mtry: number;
  curve: Curve; ev: TreeEval; gini: number[]; perm: number[]; forest: ForestSummary | null;
}

const num = (env: Env, id: string, d: number): number => (typeof env.params[id] === 'number' ? (env.params[id] as number) : d);
const flag = (env: Env, id: string, d: boolean): boolean => (typeof env.params[id] === 'boolean' ? (env.params[id] as boolean) : d);
const shown = (v: number, f: (x: number) => string): string => (Number.isFinite(v) ? f(v) : NO_VALUE);
const numFmt = (v: number): string => fmtInt(v);

export function sandboxState(env: Env): SandboxState {
  const players = num(env, 'players', POP_N), { nTrain, nTest } = splitOf(players);
  const depth = num(env, 'maxDepth', DEPTH_DEFAULT), minLeaf = num(env, 'minLeaf', 1), criterion: Criterion = env.params.criterion === 'entropy' ? 'entropy' : 'gini';
  const idx = activeIdx(flag(env, 'numer', true), flag(env, 'kopia', false)), w = drawWorld(env, nTrain, nTest), tree = fitTree(w, idx, minLeaf, criterion);
  return {
    players, nTrain, nTest, idx, names: idx.map((j) => FEATURES[j]), depth, minLeaf, criterion,
    trees: num(env, 'trees', FOREST_TREES), mtry: Math.min(num(env, 'mtry', FOREST_MTRY), idx.length),
    curve: curveOf(w, idx, tree, DEPTH_MAX_SANDBOX), ev: evalTree(w, idx, tree, depth),
    gini: importanceAt(tree, depth), perm: permAt(env, w, idx, tree, depth), forest: null,
  };
}

export function sandboxView(s: SandboxState) {
  const caption = s.forest
    ? 'Pozioma linia to AUC lasu na testowych. Słupki pokazują ważność cech w pojedynczym drzewie o wybranej głębokości.'
    : 'Linie: AUC drzewa na uczących i testowych w funkcji głębokości. Słupki: ważność cech w drzewie o wybranej głębokości.';
  return stackedScene(
    { ...CHART_SANDBOX, curve: s.curve, dMax: DEPTH_MAX_SANDBOX, marker: s.depth, forest: s.forest ? s.forest.aucTest : null, best: bestDepths(s.curve.test)[0] },
    { ...BARS_SANDBOX, names: s.names, gini: s.gini, perm: s.perm }, caption,
  );
}

export function sandboxReadouts(s: SandboxState): Readout[] {
  const e = s.ev, r: Readout[] = [
    { label: 'AUC uczące', text: shown(e.aucTrain, fmtAuc), ...(Number.isFinite(e.aucTrain) ? { value: e.aucTrain } : {}), tag: 'uczace' },
    { label: 'AUC testowe', text: shown(e.aucTest, fmtAuc), ...(Number.isFinite(e.aucTest) ? { value: e.aucTest } : {}), tag: 'testowe', strong: true },
    { label: 'trafność na uczących', text: shown(e.accTrain, (v) => fmtPct(v)), ...(Number.isFinite(e.accTrain) ? { value: e.accTrain } : {}) },
    { label: 'trafność na testowych', text: shown(e.accTest, (v) => fmtPct(v)), ...(Number.isFinite(e.accTest) ? { value: e.accTest } : {}) },
    { label: 'liczba liści', text: fmtInt(e.leaves), value: e.leaves },
    { label: 'gracze: uczący / testowi', text: `${fmtInt(s.nTrain)} / ${fmtInt(s.nTest)}` },
  ];
  for (const name of ['numer gracza', 'kopia sesji', 'sesja']) {
    const k = s.names.indexOf(name);
    if (k < 0) continue;
    r.push({ label: `ważność z nieczystości: ${name}`, text: fmtPct(s.gini[k]), value: s.gini[k] });
    r.push({ label: `ważność permutacyjna: ${name}`, text: shown(s.perm[k], (v) => fmtFixed(v, 3)), ...(Number.isFinite(s.perm[k]) ? { value: s.perm[k] } : {}) });
  }
  const f = s.forest;
  r.push({ label: 'cech losowanych w węźle lasu', text: s.mtry === 0 ? NO_VALUE : `${fmtInt(s.mtry)} z ${fmtInt(s.names.length)}`, tag: 'las' });
  if (!f) r.push({ label: 'las', text: 'naciśnij „Ucz las”', tag: 'las' });
  else {
    r.push({ label: 'drzew w lesie', text: `${fmtInt(f.trees)} z ${fmtInt(s.trees)}`, value: f.trees, tag: 'las' });
    r.push({ label: 'las: AUC uczące', text: shown(f.aucTrain, fmtAuc), ...(Number.isFinite(f.aucTrain) ? { value: f.aucTrain } : {}), tag: 'las' });
    r.push({ label: 'las: AUC testowe', text: shown(f.aucTest, fmtAuc), ...(Number.isFinite(f.aucTest) ? { value: f.aucTest } : {}), tag: 'las', strong: true });
    r.push({ label: 'las: trafność na testowych', text: shown(f.accTest, (v) => fmtPct(v)), ...(Number.isFinite(f.accTest) ? { value: f.accTest } : {}), tag: 'las' });
  }
  return r;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'maxDepth', label: 'Największa głębokość', kind: 'slider', default: DEPTH_DEFAULT, min: 1, max: DEPTH_MAX_SANDBOX, step: 1, format: numFmt },
    { id: 'minLeaf', label: 'Najmniejsza liczba graczy w liściu', kind: 'slider', default: 1, min: 1, max: 100, step: 1, format: numFmt },
    { id: 'trees', label: 'Liczba drzew w lesie', kind: 'slider', default: FOREST_TREES, min: 1, max: 300, step: 1, format: numFmt },
    { id: 'mtry', label: 'Liczba cech losowanych w węźle', kind: 'slider', default: FOREST_MTRY, min: 1, max: 6, step: 1, format: numFmt },
    { id: 'players', label: 'Liczba graczy', kind: 'slider', default: POP_N, values: [12, 200, 500, 1000, POP_N, 5000], format: numFmt, help: `Przy ${fmtInt(N12)} graczach drzewo uczy się na tych ${fmtInt(N12)} graczach, a sprawdzamy je na zwykłych graczach testowych.` },
    { id: 'criterion', label: 'Miara nieczystości', kind: 'choice', default: 'gini', options: [{ value: 'gini', label: 'Gini' }, { value: 'entropy', label: 'entropia' }] },
    { id: 'numer', label: 'Kolumna „numer gracza”', kind: 'toggle', default: true, help: 'Losowa liczba bez związku z odejściem.' },
    { id: 'kopia', label: 'Druga kopia sesji (korelacja 0,95)', kind: 'toggle', default: false, help: 'Prawie ta sama cecha drugi raz.' },
  ],
  init: sandboxState,
  view: sandboxView,
  readouts: sandboxReadouts,
  actions: [{
    id: 'las', label: 'Ucz las',
    progress: (s) => (s.forest ? s.forest.trees / s.trees : 0),
    run: function* (s, env) {
      const w = drawWorld(env, s.nTrain, s.nTest), g = growForest(w, s.idx, s.trees, s.mtry, env.rng(STREAM_FOREST));
      let r = g.next();
      while (!r.done) { yield { ...s, forest: r.value }; r = g.next(); }
      return { ...s, forest: r.value };
    },
  }],
  intro: `Suwaki głębokości i najmniejszego liścia zmieniają jedno drzewo: wykres pokazuje je dla wszystkich głębokości naraz. Drzewo uczy się na ${fmtPct(POP_TRAIN / POP_N)} graczy, a sprawdzamy je na pozostałych ${fmtPct(1 - POP_TRAIN / POP_N)}. „Ucz las” uczy las z ustawioną liczbą drzew i cech w węźle; drzewa lasu mają stałe ustawienie (bez ograniczenia głębokości, w liściu co najmniej ${fmtInt(FOREST_LEAF)} graczy). Po zmianie suwaka naciśnij przycisk jeszcze raz. Przełączniki „numer gracza” i „kopia sesji” pokazują, jak zmieniają się słupki ważności. Ziarno zmienisz polem „Ziarno” pod sceną.`,
};
