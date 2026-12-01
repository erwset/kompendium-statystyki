import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { probabilityOfSuperiority } from '../../src/stats/htest-effect';
import {
  accuracy, applyIsotonic, applyPlatt, areaUnderCurve, averagePrecision, bayesThreshold, bestCostThreshold, brierScore, calibrationBins,
  classificationMetrics, coefficientPath, confusionMatrix, crossValidate, crossValidatePenalty, decisionTree, evaluateSplits,
  expectedCalibrationError, foldSplits, forestProbabilities, groupFolds, impurity, isotonicCalibration, lambdaGrid, lambdaMaxLasso,
  logLoss, misclassificationCost, penalizedLogistic, permutationImportance, plattScaling, precisionRecallCurve, predictPenalized,
  randomForest, rocAuc, rocCurve, rowFolds, takeRows, thresholdTable, timeSplits, treeImportance, treeLeaf, treePredictClass,
  treeProbabilities, type DecisionTree,
} from '../../src/stats/predict';
import fixtureJson from '../fixtures/predict.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).predict;
const columns: number[][] = fx.columns;
const y: number[] = fx.y;
const scores: number[] = fx.scores;

const toNum = (v: number | string): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : (v as number));
function close(actual: number, expected: number | string, rel = 1e-9, abs = 1e-12): void {
  const e = toNum(expected);
  if (Number.isNaN(e)) {
    expect(actual).toBeNaN();
    return;
  }
  if (e === actual) return;
  const tol = Math.max(abs, rel * Math.abs(e));
  if (!(Math.abs(actual - e) <= tol)) throw new Error(`oczekiwano ${e}, jest ${actual} (tolerancja ${tol})`);
}
function closeAll(actual: ArrayLike<number>, expected: readonly (number | string)[], rel = 1e-9, abs = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel, abs);
}

describe('regresja logistyczna z karą', () => {
  for (const ref of fx.penalized) {
    it(`${ref.penalty} λ = ${ref.lambda} = scipy.optimize`, () => {
      const fit = penalizedLogistic(columns, y, { penalty: ref.penalty, lambda: ref.lambda });
      expect(fit.converged).toBe(true);
      close(fit.intercept, ref.intercept, 0, 1e-6);
      closeAll(fit.coefficients, ref.coefficients, 0, 1e-6);
      close(fit.originalIntercept, ref.originalIntercept, 0, 1e-5);
      closeAll(fit.originalCoefficients, ref.originalCoefficients, 0, 1e-6);
      close(fit.meanLogLoss, ref.meanLogLoss, 1e-8);
      if (ref.penalty === 'lasso') {
        // zera lasso są DOKŁADNE tam, gdzie wzorzec ma (prawie) zero
        ref.coefficients.forEach((c: number, j: number) => {
          if (Math.abs(c) < 1e-7) expect(fit.coefficients[j]).toBe(0);
        });
      }
    });
  }
  it('warunki optymalności lasso (KKT): |gradient| ≤ λ przy zerach, = λ przy niezerowych', () => {
    const lambda = 0.03;
    const fit = penalizedLogistic(columns, y, { penalty: 'lasso', lambda });
    const n = y.length;
    const p = predictPenalized(fit, columns);
    for (let j = 0; j < columns.length; j++) {
      let g = 0;
      for (let i = 0; i < n; i++) g += ((columns[j][i] - fit.means[j]) / fit.scales[j]) * (p[i] - y[i]);
      g /= n;
      if (fit.coefficients[j] === 0) expect(Math.abs(g)).toBeLessThanOrEqual(lambda + 1e-8);
      else close(g, -lambda * Math.sign(fit.coefficients[j]), 0, 1e-7);
    }
  });
  it('λ_max = numpy; przy λ_max lasso zeruje wszystko, tuż poniżej — nie', () => {
    const lmax = lambdaMaxLasso(columns, y);
    close(lmax, fx.lambdaMax);
    expect(penalizedLogistic(columns, y, { penalty: 'lasso', lambda: lmax }).nonzero).toBe(0);
    expect(penalizedLogistic(columns, y, { penalty: 'lasso', lambda: lmax * 0.95 }).nonzero).toBe(1);
  });
  it('λ = 0 daje zwykłą regresję logistyczną (gradient zerowy); ridge kurczy współczynniki', () => {
    const fit0 = penalizedLogistic(columns, y, { penalty: 'ridge', lambda: 0 });
    const big = penalizedLogistic(columns, y, { penalty: 'ridge', lambda: 10 });
    const norm = (c: Float64Array) => Math.hypot(...c);
    expect(norm(big.coefficients)).toBeLessThan(norm(fit0.coefficients));
    const p = predictPenalized(fit0, columns);
    let g0 = 0;
    for (let i = 0; i < y.length; i++) g0 += p[i] - y[i];
    expect(Math.abs(g0)).toBeLessThan(1e-7);
  });
  it('ścieżka współczynników: liczba niezerowych rośnie, gdy kara maleje; zgodna z osobnymi dopasowaniami', () => {
    const grid = lambdaGrid(lambdaMaxLasso(columns, y), 12, 0.01);
    expect(grid[0]).toBeGreaterThan(grid[11]);
    const path = coefficientPath(columns, y, grid, 'lasso');
    expect(path[0].nonzero).toBe(0);
    expect(path[path.length - 1].nonzero).toBeGreaterThanOrEqual(4);
    const solo = penalizedLogistic(columns, y, { penalty: 'lasso', lambda: path[6].lambda });
    closeAll(path[6].coefficients, Array.from(solo.coefficients), 0, 1e-7);
    // pierwsza wchodząca cecha to „dni od ostatniej sesji" — ta sama, którą zostawia lasso λ = 0,06 we wzorcu
    const firstIn = path.find((r) => r.nonzero > 0);
    expect(firstIn?.coefficients[1]).not.toBe(0);
    expect(lambdaGrid(2, 1)[0]).toBe(2);
  });
  it('wyjątki: zła kara, złe etykiety, brak danych', () => {
    expect(() => penalizedLogistic(columns, y, { penalty: 'ridge', lambda: -1 })).toThrow();
    expect(() => penalizedLogistic([[1, 2]], [0, 2], { penalty: 'ridge', lambda: 1 })).toThrow();
    expect(() => penalizedLogistic([[]], [], { penalty: 'ridge', lambda: 1 })).toThrow();
    expect(() => penalizedLogistic([[1, 2, 3]], [0, 1], { penalty: 'ridge', lambda: 1 })).toThrow();
  });
  it('wybór kary walidacją krzyżową: best i oneSe na siatce, oneSe ≥ best', () => {
    const grid = lambdaGrid(lambdaMaxLasso(columns, y), 8, 0.02);
    const splits = foldSplits(rowFolds(y.length, 5, new Rng(4)));
    const cv = crossValidatePenalty(columns, y, grid, 'lasso', splits);
    expect(cv.rows.length).toBe(8);
    expect(Array.from(grid)).toContain(cv.best);
    expect(cv.oneSe).toBeGreaterThanOrEqual(cv.best);
    const bestRow = cv.rows.find((r) => r.lambda === cv.best);
    for (const r of cv.rows) expect(r.mean).toBeGreaterThanOrEqual((bestRow as { mean: number }).mean);
    const auc = crossValidatePenalty(columns, y, grid, 'ridge', splits, 'auc');
    expect(auc.rows.every((r) => r.mean > 0.5 && r.mean <= 1)).toBe(true);
  });
});

describe('podziały do walidacji', () => {
  it('po wierszach: każda część prawie równa, każdy wiersz testowy dokładnie raz', () => {
    const splits = foldSplits(rowFolds(23, 5, new Rng(1)));
    expect(splits.length).toBe(5);
    const seen = new Int32Array(23);
    for (const s of splits) {
      expect(s.test.length === 4 || s.test.length === 5).toBe(true);
      expect(s.train.length + s.test.length).toBe(23);
      for (const i of s.test) seen[i]++;
    }
    expect(Array.from(seen).every((c) => c === 1)).toBe(true);
  });
  it('po graczach: wiersze gracza zawsze razem, części zbalansowane', () => {
    const groups = Array.from({ length: 60 }, (_, i) => `gracz${i % 13}`);
    const folds = groupFolds(groups, 4, new Rng(2));
    const foldOf = new Map<string, number>();
    groups.forEach((g, i) => {
      if (foldOf.has(g)) expect(foldOf.get(g)).toBe(folds[i]);
      else foldOf.set(g, folds[i]);
    });
    const sizes = [0, 0, 0, 0];
    for (const f of folds) sizes[f]++;
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(5);
    expect(() => groupFolds(['a', 'a', 'b'], 3, new Rng(1))).toThrow();
    expect(Array.from(groupFolds(groups, 4, new Rng(2)))).toEqual(Array.from(folds));
  });
  it('po czasie: test zawsze później niż uczenie; okno rosnące, przesuwane i przerwa', () => {
    const times = Array.from({ length: 20 }, (_, i) => (i * 7) % 20); // wiersze pomieszane w czasie
    const expanding = timeSplits(times, { initialTrain: 8, testSize: 4 });
    expect(expanding.length).toBe(3);
    for (const s of expanding) {
      const lastTrain = Math.max(...Array.from(s.train, (i) => times[i]));
      const firstTest = Math.min(...Array.from(s.test, (i) => times[i]));
      expect(firstTest).toBeGreaterThan(lastTrain);
    }
    expect(expanding[2].train.length).toBe(16);
    const rolling = timeSplits(times, { initialTrain: 8, testSize: 4, window: 'rolling', gap: 2, step: 3 });
    for (const s of rolling) {
      expect(s.train.length).toBe(8);
      const lastTrain = Math.max(...Array.from(s.train, (i) => times[i]));
      const firstTest = Math.min(...Array.from(s.test, (i) => times[i]));
      expect(firstTest - lastTrain).toBe(3);
    }
    expect(timeSplits([1, 2], { initialTrain: 2, testSize: 1 })).toEqual([]);
    expect(() => timeSplits([1, 2, 3], { initialTrain: 0, testSize: 1 })).toThrow();
  });
  it('crossValidate: miara w każdej części i przewidywania spoza części', () => {
    const splits = foldSplits(rowFolds(y.length, 4, new Rng(9)));
    const res = crossValidate(splits, y, (train, test) => {
      const fit = penalizedLogistic(takeRows(columns, train), Array.from(train, (i) => y[i]), { penalty: 'ridge', lambda: 0.1 });
      return predictPenalized(fit, takeRows(columns, test));
    }, rocAuc);
    expect(res.perFold.length).toBe(4);
    expect(Array.from(res.outOfFold).every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(res.mean).toBeGreaterThan(0.6);
    expect(() => crossValidate(splits, y, () => [0.5], rocAuc)).toThrow();
  });
});

describe('tabela pomyłek i koszty', () => {
  it('tabela przy progu 0,5 i miary = numpy', () => {
    const cm = confusionMatrix(y, scores, 0.5);
    const ref = fx.confusion05;
    expect([cm.tp, cm.fp, cm.tn, cm.fn]).toEqual([ref.tp, ref.fp, ref.tn, ref.fn]);
    const m = classificationMetrics(cm);
    close(m.precision, ref.precision);
    close(m.recall, ref.recall);
    close(m.specificity, ref.specificity);
    close(m.f1, ref.f1);
    close(m.accuracy, ref.accuracy);
    close(accuracy(y, scores), ref.accuracy);
    close(m.falsePositiveRate, 1 - ref.specificity);
  });
  it('wynik równy progowi liczy się jako alarm; 0/0 → NaN; prawda/fałsz jako wynik', () => {
    expect(confusionMatrix([1, 0], [0.5, 0.5], 0.5).fp).toBe(1);
    const none = classificationMetrics(confusionMatrix([0, 0, 1], [0.1, 0.2, 0.3], 0.9));
    expect(none.precision).toBeNaN();
    expect(none.recall).toBe(0);
    expect(confusionMatrix([true, false], [0.9, 0.1], 0.5).tp).toBe(1);
    expect(() => confusionMatrix([1, 0], [0.5], 0.5)).toThrow();
  });
  it('koszty dla wszystkich progów i próg najtańszy = brute force w Pythonie', () => {
    const costs = { falsePositive: fx.cost.falsePositive, falseNegative: fx.cost.falseNegative };
    const table = thresholdTable(y, scores, costs);
    closeAll(table.map((r) => r.cost), fx.cost.costs);
    closeAll(table.map((r) => r.threshold), fx.roc.thresholds);
    const best = bestCostThreshold(y, scores, costs);
    close(best.threshold, fx.cost.bestThreshold);
    close(best.cost, fx.cost.bestCost);
    expect(misclassificationCost(best, costs).total).toBe(best.cost);
    close(bayesThreshold(costs), 1 / 6);
    close(misclassificationCost({ threshold: 0.5, tp: 2, fp: 1, tn: 3, fn: 1 }, { falsePositive: 1, falseNegative: 5, truePositive: 0.5 }).perCase, 7 / 7);
  });
});

describe('ROC i precyzja–czułość', () => {
  it('krzywa ROC = liczenie wprost; AUC = U Manna–Whitneya = pole trapezów = szansa przewyższenia', () => {
    const roc = rocCurve(y, scores);
    closeAll(roc.fpr, fx.roc.fpr);
    closeAll(roc.tpr, fx.roc.tpr);
    closeAll(roc.thresholds, fx.roc.thresholds);
    close(rocAuc(y, scores), fx.auc);
    close(areaUnderCurve(roc.fpr, roc.tpr), fx.roc.trapezoid);
    close(areaUnderCurve(roc.fpr, roc.tpr), fx.auc, 1e-12);
    const ones = scores.filter((_, i) => y[i] === 1);
    const zeros = scores.filter((_, i) => y[i] === 0);
    close(rocAuc(y, scores), probabilityOfSuperiority(zeros, ones).value, 1e-15);
  });
  it('AUC: idealny 1, odwrócony 0, wszystkie remisy 0,5, jedna klasa NaN', () => {
    expect(rocAuc([0, 0, 1, 1], [0.1, 0.2, 0.8, 0.9])).toBe(1);
    expect(rocAuc([0, 0, 1, 1], [0.9, 0.8, 0.2, 0.1])).toBe(0);
    expect(rocAuc([0, 1, 0, 1], [0.5, 0.5, 0.5, 0.5])).toBe(0.5);
    expect(rocAuc([1, 1], [0.1, 0.2])).toBeNaN();
    const roc = rocCurve([0, 1], [0.3, 0.7]);
    expect(Array.from(roc.fpr)).toEqual([0, 0, 1]);
    expect(Array.from(roc.tpr)).toEqual([0, 1, 1]);
  });
  it('precyzja–czułość i średnia precyzja = liczenie wprost', () => {
    const pr = precisionRecallCurve(y, scores);
    closeAll(pr.precision, fx.pr.precision);
    closeAll(pr.recall, fx.pr.recall);
    closeAll(pr.thresholds, fx.pr.thresholds);
    close(averagePrecision(y, scores), fx.pr.averagePrecision);
  });
  it('rzadkie zdarzenie: AUC wysokie, a średnia precyzja niska', () => {
    const rng = new Rng(5);
    const yy: number[] = [];
    const ss: number[] = [];
    for (let i = 0; i < 3000; i++) {
      const event = rng.bool(0.01);
      yy.push(event ? 1 : 0);
      ss.push(rng.normal(event ? 1.8 : 0, 1));
    }
    expect(rocAuc(yy, ss)).toBeGreaterThan(0.85);
    expect(averagePrecision(yy, ss)).toBeLessThan(0.3);
    expect(averagePrecision([0, 0], [0.1, 0.2])).toBeNaN();
  });
});

describe('kalibracja', () => {
  it('strata logarytmiczna i wynik Briera = numpy; przycinanie skrajności', () => {
    close(logLoss(y, scores), fx.logLoss);
    close(brierScore(y, scores), fx.brier);
    expect(Number.isFinite(logLoss([1], [0]))).toBe(true);
    close(logLoss([1], [0]), -Math.log(1e-15), 1e-12);
    expect(brierScore([1, 0], [1, 0])).toBe(0);
    expect(brierScore([], [])).toBeNaN();
  });
  it('koszyki równej szerokości i kwantylowe = logika sklearn (z pustymi koszykami)', () => {
    for (const [bins, strategy, ref] of [[10, 'uniform', fx.calibUniform], [5, 'quantile', fx.calibQuantile]] as const) {
      const res = calibrationBins(y, scores, { bins, strategy });
      closeAll(res.map((b) => b.count), ref.count);
      closeAll(res.map((b) => b.meanPredicted), ref.meanPredicted);
      closeAll(res.map((b) => b.observedRate), ref.observedRate);
      closeAll([res[0].lower, ...res.map((b) => b.upper)], ref.edges);
    }
    close(expectedCalibrationError(calibrationBins(y, scores)), fx.ece);
    const edge = calibrationBins([0, 1, 1], [0.5, 1, 0], { bins: 2 });
    expect(edge.map((b) => b.count)).toEqual([2, 1]);
  });
  it('Platt = scipy.optimize (z wygładzeniem celów i bez)', () => {
    const raw: number[] = fx.rawScores;
    const fit = plattScaling(raw, y);
    close(fit.slope, fx.platt.slope, 1e-7, 1e-9);
    close(fit.intercept, fx.platt.intercept, 1e-7, 1e-9);
    const fitRaw = plattScaling(raw, y, { smoothTargets: false });
    close(fitRaw.slope, fx.plattRaw.slope, 1e-7, 1e-9);
    close(fitRaw.intercept, fx.plattRaw.intercept, 1e-7, 1e-9);
    // model „zbyt pewny" (wyniki ×3): Platt spłaszcza nachylenie poniżej 1/3 skali surowej, a kalibracja się poprawia
    const before = Float64Array.from(raw, (s) => 1 / (1 + Math.exp(-s)));
    const after = applyPlatt(fit, raw);
    expect(fit.slope).toBeLessThan(0.5);
    expect(logLoss(y, after)).toBeLessThan(logLoss(y, before));
  });
  it('izotoniczna = scipy.optimize.isotonic_regression; przewidywanie = np.interp', () => {
    const fit = isotonicCalibration(scores, y);
    closeAll(fit.x, fx.isotonic.x);
    closeAll(fit.fitted, fx.isotonic.fitted, 1e-12, 1e-12);
    closeAll(applyIsotonic(fit, fx.isotonic.newPoints), fx.isotonic.predicted, 1e-12, 1e-12);
    for (let k = 1; k < fit.fitted.length; k++) expect(fit.fitted[k]).toBeGreaterThanOrEqual(fit.fitted[k - 1]);
    // średnia skalibrowanych szans = odsetek zdarzeń (PAV zachowuje sumę)
    const calibrated = applyIsotonic(fit, scores);
    close(calibrated.reduce((a, b) => a + b, 0), y.reduce((a, b) => a + b, 0), 1e-12);
    expect(fit.merges).toBeGreaterThan(0);
    expect(Array.from(applyIsotonic(isotonicCalibration([], []), [0.5]))[0]).toBeNaN();
  });
});

describe('drzewa decyzyjne i lasy', () => {
  it('nieczystość: Gini i entropia', () => {
    expect(impurity([5, 5])).toBe(0.5);
    expect(impurity([5, 5], 'entropy')).toBe(1);
    expect(impurity([10, 0])).toBe(0);
    expect(impurity([0, 0])).toBe(0);
    close(impurity([1, 1, 1, 1], 'entropy'), 2);
  });
  it('wszystkie podziały jednej cechy (12 graczy) = Python', () => {
    const res = evaluateSplits(fx.small.x, fx.small.y);
    closeAll(res.candidates.map((c) => c.threshold), fx.small.candidates.map((c: Json) => c.threshold));
    closeAll(res.candidates.map((c) => c.gain), fx.small.candidates.map((c: Json) => c.gain), 1e-12, 1e-14);
    const bestGain = Math.max(...fx.small.candidates.map((c: Json) => c.gain));
    close(res.best?.gain as number, bestGain, 1e-12);
    close(res.parentImpurity, 0.5);
  });
  const checkTree = (tree: DecisionTree, ref: Json) => {
    expect(tree.nodes.length).toBe(ref.nodes.length);
    tree.nodes.forEach((node, k) => {
      const r = ref.nodes[k];
      expect(node.depth).toBe(r.depth);
      expect(node.samples).toBe(r.samples);
      expect(node.counts).toEqual(r.counts);
      close(node.impurity, r.impurity, 1e-12, 1e-14);
      expect(node.feature).toBe(r.feature);
      if (r.feature !== undefined) {
        close(node.threshold as number, r.threshold);
        close(node.gain as number, r.gain, 1e-10, 1e-13);
      }
    });
    closeAll(treeImportance(tree), ref.importance, 1e-10, 1e-13);
  };
  it('CART Gini (głębokość 3, min. 5 w liściu) = niezależna rekurencja w Pythonie', () => {
    const tree = decisionTree(columns.slice(0, 3), y, { maxDepth: 3, minSamplesLeaf: 5 });
    checkTree(tree, fx.treeGini);
    expect(tree.depth).toBeLessThanOrEqual(3);
    expect(tree.splits.length).toBe(tree.nodes.length - tree.leaves);
    for (const s of tree.splits) {
      expect(s.leftSamples).toBeGreaterThanOrEqual(5);
      expect(s.candidates.length).toBe(3);
      expect(Math.max(...s.candidates.map((c) => c.gain))).toBeCloseTo(s.gain, 12);
    }
  });
  it('CART entropia (głębokość 4, min. 8 w liściu) = Python', () => {
    checkTree(decisionTree(columns.slice(0, 3), y, { criterion: 'entropy', maxDepth: 4, minSamplesLeaf: 8 }), fx.treeEntropy);
  });
  it('drzewo bez limitów zapamiętuje dane uczące; przewidywania i liście', () => {
    const full = decisionTree(columns, y);
    expect(treePredictClass(full, columns)).toEqual(y); // w danych nie ma dwóch graczy o tych samych cechach
    const probs = treeProbabilities(full, columns);
    expect(Array.from(probs).every((p) => p === 0 || p === 1)).toBe(true);
    const row = columns.map((c) => c[0]);
    expect(treeLeaf(full, row).feature).toBeUndefined();
    const stump = decisionTree(columns, y, { maxDepth: 0 });
    expect(stump.nodes.length).toBe(1);
    expect(Array.from(treeImportance(stump))).toEqual([0, 0, 0, 0, 0]);
    close(treeProbabilities(stump, columns)[0], y.reduce((a, b) => a + b, 0) / y.length);
    expect(() => decisionTree([[1]], [])).toThrow();
    expect(() => decisionTree(columns, y, { maxFeatures: 2 })).toThrow();
  });
  it('XOR: pierwszy podział ma zerowy zysk, ale drzewo i tak uczy się wzoru (jak sklearn)', () => {
    const a = [0, 0, 1, 1];
    const b = [0, 1, 0, 1];
    const tree = decisionTree([a, b], [0, 1, 1, 0]);
    expect(tree.splits[0].gain).toBe(0);
    expect(treePredictClass(tree, [a, b])).toEqual([0, 1, 1, 0]);
    const blocked = decisionTree([a, b], [0, 1, 1, 0], { minImpurityDecrease: 0.01 });
    expect(blocked.nodes.length).toBe(1);
  });
  it('las losowy: powtarzalny, ocena poza workiem, ważność sumuje się do 1, cechy-szum mało ważne', () => {
    const forest = randomForest(columns, y, new Rng(3), { trees: 25, minSamplesLeaf: 3 });
    const again = randomForest(columns, y, new Rng(3), { trees: 25, minSamplesLeaf: 3 });
    expect(Array.from(forest.oobProbability)).toEqual(Array.from(again.oobProbability));
    expect(forest.trees.length).toBe(25);
    close(forest.importance.reduce((s, v) => s + v, 0), 1);
    expect(forest.importance[0] + forest.importance[3]).toBeGreaterThan(forest.importance[2]);
    expect(forest.oobAccuracy).toBeGreaterThan(0.55);
    const probs = forestProbabilities(forest, columns);
    expect(Array.from(probs).every((p) => p >= 0 && p <= 1)).toBe(true);
    // każdy wiersz z oceną OOB ma szansę z drzew, które go nie widziały
    const oobAuc = rocAuc(y.filter((_, i) => !Number.isNaN(forest.oobProbability[i])), Array.from(forest.oobProbability).filter((v) => !Number.isNaN(v)));
    expect(oobAuc).toBeGreaterThan(0.6);
    // las z jednym drzewem bez bootstrapu i ze wszystkimi cechami = pojedyncze drzewo
    const single = randomForest(columns, y, new Rng(1), { trees: 1, bootstrap: false, maxFeatures: 5, maxDepth: 3 });
    const tree = decisionTree(columns, y, { maxDepth: 3 });
    expect(Array.from(forestProbabilities(single, columns))).toEqual(Array.from(treeProbabilities(tree, columns)));
  });
  it('ważność permutacyjna: cecha związana z wynikiem ważniejsza niż szum', () => {
    const fit = penalizedLogistic(columns, y, { penalty: 'ridge', lambda: 0.05 });
    const res = permutationImportance((cols) => predictPenalized(fit, cols), columns, y, rocAuc, new Rng(6), 4);
    expect(res.mean[0]).toBeGreaterThan(res.mean[4]);
    expect(res.mean[0]).toBeGreaterThan(0.05);
    expect(res.drops[0].length).toBe(4);
    close(res.baseline, rocAuc(y, predictPenalized(fit, columns)));
  });
});

describe('wydajność', () => {
  it('AUC, tabela progów, kara, drzewo i las w budżecie', () => {
    const rng = new Rng(77);
    const n = 2000;
    const yy = Array.from({ length: n }, () => (rng.bool(0.3) ? 1 : 0));
    const ss = yy.map((v) => rng.normal(v, 1));
    let t = performance.now();
    for (let r = 0; r < 50; r++) rocAuc(yy, ss);
    const aucMs = (performance.now() - t) / 50;
    t = performance.now();
    thresholdTable(yy, ss);
    const tableMs = performance.now() - t;
    const cols = [ss, Array.from({ length: n }, () => rng.normal()), Array.from({ length: n }, () => rng.normal())];
    t = performance.now();
    penalizedLogistic(cols, yy, { penalty: 'lasso', lambda: 0.01 });
    const lassoMs = performance.now() - t;
    t = performance.now();
    decisionTree(cols, yy, { maxDepth: 6 });
    const treeMs = performance.now() - t;
    t = performance.now();
    randomForest(columns, y, rng, { trees: 50 });
    const forestMs = performance.now() - t;
    console.log(`[predict] rocAuc n=2000: ${aucMs.toFixed(2)} ms; thresholdTable n=2000: ${tableMs.toFixed(1)} ms; lasso n=2000 p=3: ${lassoMs.toFixed(1)} ms; drzewo n=2000 gł. 6: ${treeMs.toFixed(1)} ms; las 50 drzew n=120: ${forestMs.toFixed(1)} ms`);
    expect(aucMs).toBeLessThan(20);
  });
});
