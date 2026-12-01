import { NO_VALUE, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import {
  DEPTH_DEFAULT, DEPTH_MAX_SANDBOX, FEATURES, STEP_IDX, activeIdx, bestDepths, curveOf, drawWorld, evalTree, fitTree, importanceAt, permAt, type Curve, type TreeEval,
} from './model';
import { BARS_SMALL, CHART_SMALL, barsScene, chartScene, fmtAuc } from './scene';

// ───────────── pułapka 1: zero pomyłek na uczących ─────────────

interface DepthState { depth: number; curve: Curve; ev: TreeEval }
const finite = (v: number): { value?: number } => (Number.isFinite(v) ? { value: v } : {});

export const depthDemo: Demo<DepthState> = {
  params: [{ id: 'maxDepth', label: 'Największa głębokość', kind: 'slider', default: DEPTH_DEFAULT, min: 1, max: DEPTH_MAX_SANDBOX, step: 1, format: (v) => fmtInt(v) }],
  init: (env: Env) => {
    const w = drawWorld(env), tree = fitTree(w, STEP_IDX, 1), depth = typeof env.params.maxDepth === 'number' ? env.params.maxDepth : DEPTH_DEFAULT;
    return { depth, curve: curveOf(w, STEP_IDX, tree, DEPTH_MAX_SANDBOX), ev: evalTree(w, STEP_IDX, tree, depth) };
  },
  view: (s) => chartScene({ ...CHART_SMALL, curve: s.curve, dMax: DEPTH_MAX_SANDBOX, marker: s.depth, forest: null, best: bestDepths(s.curve.test)[0] }, 'Niebieska linia: AUC na uczących, pomarańczowa: na testowych. Duże kółko: najwyższe AUC testowe.'),
  readouts: (s): Readout[] => [
    { label: 'pomyłki na uczących', text: Number.isFinite(s.ev.accTrain) ? fmtPct(1 - s.ev.accTrain) : NO_VALUE, ...finite(1 - s.ev.accTrain), strong: true },
    { label: 'AUC uczące', text: Number.isFinite(s.ev.aucTrain) ? fmtAuc(s.ev.aucTrain) : NO_VALUE, ...finite(s.ev.aucTrain), tag: 'uczace' },
    { label: 'AUC testowe', text: Number.isFinite(s.ev.aucTest) ? fmtAuc(s.ev.aucTest) : NO_VALUE, ...finite(s.ev.aucTest), tag: 'testowe', strong: true },
    { label: 'liczba liści', text: fmtInt(s.ev.leaves), value: s.ev.leaves },
  ],
  intro: `Przesuń „Największa głębokość” z ${fmtInt(DEPTH_DEFAULT)} w prawo i obserwuj odczyty na uczących i na testowych.`,
};

// ───────────── pułapka 2: ważność cech ─────────────

interface ImpState { names: string[]; gini: number[]; perm: number[] }
export const importanceDemo: Demo<ImpState> = {
  params: [
    { id: 'numer', label: 'Kolumna „numer gracza”', kind: 'toggle', default: true },
    { id: 'kopia', label: 'Druga kopia sesji (korelacja 0,95)', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const idx = activeIdx(env.params.numer !== false, env.params.kopia === true), w = drawWorld(env), tree = fitTree(w, idx, 1);
    return { names: idx.map((j) => FEATURES[j]), gini: importanceAt(tree, Infinity), perm: permAt(env, w, idx, tree, Infinity) };
  },
  view: (s) => barsScene({ ...BARS_SMALL, names: s.names, gini: s.gini, perm: s.perm }, 'Niebieskie słupki: ważność z nieczystości. Pomarańczowe: spadek AUC na testowych po przetasowaniu cechy.'),
  readouts: (s): Readout[] => {
    const out: Readout[] = [];
    for (const name of ['sesja', 'numer gracza', 'kopia sesji']) {
      const k = s.names.indexOf(name);
      if (k < 0) continue;
      out.push({ label: `z nieczystości: ${name}`, text: fmtPct(s.gini[k]), value: s.gini[k], strong: name === 'numer gracza' });
      out.push({ label: `permutacyjna: ${name}`, text: fmtFixed(s.perm[k], 3), value: s.perm[k], strong: name === 'numer gracza' });
    }
    return out;
  },
  intro: 'Włącz i wyłącz „numer gracza” oraz „kopię sesji”. Porównaj niebieskie słupki z pomarańczowymi i odczyty obok.',
};

export const traps: Trap[] = [
  {
    id: '14.15-t1', title: 'Drzewo bez pomyłek na uczących',
    claim: '„Drzewo nie myli się ani razu na naszych graczach, więc wdrażamy.”',
    body: 'Zero pomyłek na graczach, na których drzewo się uczyło, to sygnał ostrzegawczy, a nie ideał. Drzewo bez ograniczeń potrafi pociąć dane do pojedynczych graczy, więc uczy się ich szumu: każdego nietypowego gracza zapisuje jako osobną regułę. Na nowych graczach takie drzewo wypada gorzej niż płytkie. Ocena na danych uczących jest zawsze zbyt optymistyczna; liczy się ocena na graczach, których drzewo nie widziało.',
    watch: `Przesuń „Największa głębokość” z ${fmtInt(DEPTH_DEFAULT)} do ${fmtInt(DEPTH_MAX_SANDBOX)}. AUC na uczących rośnie ku 1 i pomyłek na uczących ubywa, a AUC na testowych po szczycie zwykle spada.`,
    demo: depthDemo,
    fix: { lessonId: '9.13', text: 'Przeuczenie i walidacja krzyżowa' },
  },
  {
    id: '14.15-t2', title: 'Ważność cechy to nie wpływ cechy',
    claim: '„Ważność cech pokazuje, co wpływa na odejście. Numer gracza ma wysoką ważność, dziwne, ale skoro model tak mówi, to coś w nim jest.”',
    body: 'Ważność z nieczystości opisuje drzewo, a nie świat. Rośnie z liczbą możliwych cięć: cecha z wieloma różnymi wartościami, na przykład numer gracza, ma najwięcej okazji, żeby przypadkiem dobrze rozdzielić uczących. Ważność dzieli się też między skorelowane kopie: druga kopia sesji zabiera część ważności oryginałowi. Ważność permutacyjna na danych testowych pyta o co innego: czy model traci, gdy cechę zepsujemy. Dla numeru gracza odpowiedź to prawie zero.',
    watch: 'Włącz i wyłącz „numer gracza”, potem „kopię sesji”. Niebieskie słupki zmieniają się wyraźnie, a pomarańczowy słupek numeru gracza zostaje mały, na poziomie szumu innych cech (ujemne wartości to też szum).',
    demo: importanceDemo,
    fix: { lessonId: '14.14', text: 'Regularyzacja' },
  },
];
