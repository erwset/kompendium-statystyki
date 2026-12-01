import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { mean } from '../../src/stats/describe';
import {
  addedVariable, anscombeQuartet, bootstrapRegressionLines, breuschPagan, clusterCovariance, crossValidatePolynomial, dummyCode,
  durbinWatson, errorBowl, glm, groupLines, interactionColumn, kFoldIndices, leaveOneOut, linearRegression, loess, logistic,
  logisticRegression, logit, neweyWestCovariance, normalEquations, poissonRegression, polynomialColumns, polynomialFit, predictGlm,
  predictLinear, qrDecomposition, quantileLoss, quantileRegression, randomInterceptModel, regressionDiagnostics, robustCovariance,
  simpleRegression, solveLinearSystem, splineRegression, sumSquaredErrors, varianceInflation, coefficientTable,
} from '../../src/stats/models';
import fixtureJson from '../fixtures/models.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).models;

const toNum = (v: number | string): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : (v as number));

function close(actual: number, expected: number | string, rel = 1e-9, abs = 1e-12): void {
  const e = toNum(expected);
  if (Number.isNaN(e)) {
    expect(actual).toBeNaN();
    return;
  }
  const tol = Math.max(abs, rel * Math.abs(e));
  if (!(Math.abs(actual - e) <= tol)) throw new Error(`oczekiwano ${e}, jest ${actual} (różnica ${Math.abs(actual - e)}, tolerancja ${tol})`);
}

function closeAll(actual: ArrayLike<number>, expected: readonly (number | string)[], rel = 1e-9, abs = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel, abs);
}

const col = (m: number[][], j: number) => m.map((r) => r[j]);

describe('algebra', () => {
  it('QR odtwarza macierz i ma prostopadłe kolumny Q', () => {
    const X = [[1, 2], [1, 3], [1, 7], [1, 4]];
    const { qColumns, R } = qrDecomposition(X);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      let v = 0;
      for (let k = 0; k < 2; k++) v += qColumns[k][i] * R[k][j];
      close(v, X[i][j], 1e-12, 1e-12);
    }
    let d = 0;
    for (let i = 0; i < 4; i++) d += qColumns[0][i] * qColumns[1][i];
    close(d, 0, 0, 1e-12);
  });
  it('współliniowość → wyjątek', () => {
    expect(() => qrDecomposition([[1, 2, 4], [1, 3, 6], [1, 5, 10], [1, 1, 2]])).toThrow(/współliniow/);
  });
  it('układ równań i równania normalne dają te same współczynniki co regresja', () => {
    const x = fx.simple.x as number[];
    const y = fx.simple.y as number[];
    const X = x.map((v) => [1, v]);
    const { XtX, Xty } = normalEquations(X, y);
    const b = solveLinearSystem(XtX, Xty);
    close(b[0], fx.simple.intercept, 1e-10);
    close(b[1], fx.simple.slope, 1e-10);
    expect(() => solveLinearSystem([[1, 2], [2, 4]], [1, 2])).toThrow();
  });
});

describe('regresja prosta (9.1–9.3)', () => {
  const s = fx.simple;
  const fit = simpleRegression(s.x, s.y);
  it('zgodna ze scipy.stats.linregress', () => {
    close(fit.slope, s.slope);
    close(fit.intercept, s.intercept);
    close(fit.r, s.r);
    close(fit.pSlope, s.p, 1e-8);
    close(fit.seSlope, s.seSlope);
    close(fit.seIntercept, s.seIntercept);
    close(fit.residualSd, s.residualSd);
    closeAll(fit.slopeCI, s.slopeCI);
    close(fit.rSquared, s.r * s.r);
  });
  it('przedziały dla linii i nowej obserwacji', () => {
    (s.x0 as number[]).forEach((x0, i) => {
      const p = fit.predict(x0);
      close(p.mean, s.predMean[i]);
      close(p.meanLower, s.meanLower[i]);
      close(p.meanUpper, s.meanUpper[i]);
      close(p.predLower, s.predLower[i]);
      close(p.predUpper, s.predUpper[i]);
      expect(p.predUpper - p.predLower).toBeGreaterThan(p.meanUpper - p.meanLower);
    });
  });
  it('miska błędu i suma kwadratów; dno w linii MNK', () => {
    const bowl = errorBowl(s.x, s.y, s.bowlIntercepts, s.bowlSlopes);
    bowl.forEach((row, i) => closeAll(row, s.bowl[i], 1e-10));
    close(sumSquaredErrors(s.x, s.y, 3, 0.5), s.bowl[1][1], 1e-12);
    const best = sumSquaredErrors(s.x, s.y, fit.intercept, fit.slope);
    close(best, fit.rss, 1e-12);
    for (const [da, db] of [[0.01, 0], [-0.01, 0], [0, 0.001], [0, -0.001]]) {
      expect(sumSquaredErrors(s.x, s.y, fit.intercept + da, fit.slope + db)).toBeGreaterThan(best);
    }
  });
  it('kroki zawierają wzór słowny', () => {
    expect(fit.steps.find((st) => st.key === 'slope')?.formula).toMatch(/suma/);
  });
  it('przypadki brzegowe', () => {
    expect(() => simpleRegression([1, 2], [3, 4])).toThrow();
    expect(() => simpleRegression([2, 2, 2], [1, 2, 3])).toThrow(/równe/);
    const exact = simpleRegression([0, 1, 2, 3], [1, 3, 5, 7]);
    close(exact.slope, 2);
    close(exact.rSquared, 1);
    close(exact.rss, 0, 0, 1e-20);
    const flat = simpleRegression([0, 1, 2], [5, 5, 5]);
    expect(flat.rSquared).toBeNaN();
  });
  it('bootstrap linii: powtarzalny, przedział obejmuje nachylenie, sensowny rozrzut', () => {
    const a = bootstrapRegressionLines(s.x, s.y, new Rng(5), { resamples: 500 });
    const b = bootstrapRegressionLines(s.x, s.y, new Rng(5), { resamples: 500 });
    expect(Array.from(a.slopes)).toEqual(Array.from(b.slopes));
    expect(a.slopeCI[0]).toBeLessThan(fit.slope);
    expect(a.slopeCI[1]).toBeGreaterThan(fit.slope);
    const width = a.slopeCI[1] - a.slopeCI[0];
    const tWidth = fit.slopeCI[1] - fit.slopeCI[0];
    expect(width / tWidth).toBeGreaterThan(0.6);
    expect(width / tWidth).toBeLessThan(1.6);
  });
});

describe('regresja wieloraka (9.4–9.6)', () => {
  const m = fx.multi;
  const cols = [m.x1, m.x2, m.x3];
  const fit = linearRegression(cols, m.y, { names: ['obiekty', 'gracze', 'mocny'] });
  it('współczynniki, błędy, t, p, przedziały', () => {
    closeAll(fit.coefficients, m.beta);
    closeAll(fit.table.map((r) => r.standardError), m.se);
    closeAll(fit.table.map((r) => r.statistic), m.t);
    closeAll(fit.table.map((r) => r.pValue), m.p, 1e-7, 1e-300);
    closeAll(fit.table.map((r) => r.lower), m.lower);
    closeAll(fit.table.map((r) => r.upper), m.upper);
    expect(fit.names).toEqual(['przesunięcie', 'obiekty', 'gracze', 'mocny']);
  });
  it('R², F, log-wiarygodność, AIC, BIC', () => {
    close(fit.rss, m.rss);
    close(fit.rSquared, m.r2);
    close(fit.adjustedRSquared, m.adjR2);
    close(fit.fStatistic, m.F);
    close(fit.fPValue, m.Fp, 1e-6, 1e-300);
    close(fit.logLikelihood, m.llf);
    close(fit.aic, m.aic);
    close(fit.bic, m.bic);
    close(fit.sigma, m.sigma);
  });
  it('przewidywanie z przedziałami', () => {
    const rows = m.newRows as number[][];
    const p = predictLinear(fit, [col(rows, 0), col(rows, 1), col(rows, 2)]);
    closeAll(p.mean, m.prediction.mean);
    closeAll(p.meanLower, m.prediction.meanLower);
    closeAll(p.meanUpper, m.prediction.meanUpper);
    closeAll(p.predLower, m.prediction.predLower);
    closeAll(p.predUpper, m.prediction.predUpper);
  });
  it('błędy odporne HC0, HC1, HC3, grupowe CR1, Newey–West', () => {
    const se = (cov: number[][]) => cov.map((r, i) => Math.sqrt(r[i]));
    closeAll(se(robustCovariance(fit, 'HC0')), m.hc0);
    closeAll(se(robustCovariance(fit, 'HC1')), m.hc1);
    closeAll(se(robustCovariance(fit, 'HC3')), m.hc3);
    const cl = clusterCovariance(fit, m.groups);
    expect(cl.groups).toBe(10);
    expect(cl.df).toBe(9);
    closeAll(se(cl.covariance), m.cr1);
    closeAll(se(neweyWestCovariance(fit, 3)), m.nw3);
    // Newey–West z 0 przesunięć = HC1
    closeAll(se(neweyWestCovariance(fit, 0)), m.hc1);
    const table = coefficientTable(fit.names, fit.coefficients, cl.covariance, cl.df);
    expect(table[1].upper - table[1].lower).toBeGreaterThan(0);
  });
  it('ważone najmniejsze kwadraty (WLS)', () => {
    const w = linearRegression(cols, m.y, { weights: m.weights });
    closeAll(w.coefficients, m.wls.beta);
    closeAll(w.table.map((r) => r.standardError), m.wls.se);
    close(w.rSquared, m.wls.r2);
    close(w.logLikelihood, m.wls.llf);
    expect(() => robustCovariance(w)).toThrow();
  });
  it('diagnostyka: dźwignie, reszty studentyzowane, Cook, VIF, Breusch–Pagan, Durbin–Watson', () => {
    const d = regressionDiagnostics(fit);
    closeAll(d.leverage, m.leverage);
    closeAll(d.standardizedResiduals, m.rInternal);
    closeAll(d.studentizedResiduals, m.rExternal);
    closeAll(d.cooksDistance, m.cooks);
    close(mean(d.leverage), 4 / 60, 1e-12);
    closeAll(varianceInflation(cols), m.vif);
    const bp = breuschPagan(fit);
    close(bp.statistic, m.bp);
    close(bp.pValue, m.bpP, 1e-8);
    close(durbinWatson(fit.residuals), m.dw);
  });
  it('wykres zmiennej dodanej: nachylenie = współczynnik pełnej regresji (Frisch–Waugh)', () => {
    for (let j = 0; j < 3; j++) close(addedVariable(cols, m.y, j).slope, fit.coefficients[j + 1], 1e-9);
  });
  it('bez przesunięcia: R² niecentrowany', () => {
    const x = [1, 2, 3, 4, 5];
    const y = [2.1, 3.9, 6.2, 7.8, 10.1];
    const f = linearRegression([x], y, { intercept: false });
    let sxy = 0, sxx = 0, syy = 0;
    x.forEach((v, i) => { sxy += v * y[i]; sxx += v * v; syy += y[i] * y[i]; });
    close(f.coefficients[0], sxy / sxx);
    close(f.rSquared, 1 - f.rss / syy);
  });
  it('za mało punktów → wyjątek', () => {
    expect(() => linearRegression([[1, 2]], [3, 4])).toThrow();
  });
});

describe('zmienne kategoryczne i interakcje (9.6)', () => {
  it('dummyCode: bez kategorii odniesienia; współczynnik = różnica średnich', () => {
    const cat = ['słaby', 'mocny', 'średni', 'mocny', 'słaby', 'średni', 'mocny'];
    const y = [30, 90, 60, 94, 34, 58, 86];
    const d = dummyCode(cat);
    expect(d.reference).toBe('mocny');
    expect(d.names).toEqual(['słaby', 'średni']);
    const fit = linearRegression(d.columns, y, { names: d.names });
    close(fit.coefficients[0], 90);
    close(fit.coefficients[1], 32 - 90);
    close(fit.coefficients[2], 59 - 90);
    expect(() => linearRegression([...d.columns, Float64Array.from(cat, (c) => (c === 'mocny' ? 1 : 0))], y)).toThrow(/współliniow/);
    expect(() => dummyCode(['a', 'a'])).toThrow();
  });
  it('interakcja: osobne nachylenia grup', () => {
    const x = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4];
    const g = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
    const y = x.map((v, i) => (g[i] ? 5 + 3 * v : 1 + 1 * v) + (i % 3 === 0 ? 0.1 : -0.05));
    const fit = linearRegression([x, g, interactionColumn(x, g)], y);
    const lines = groupLines(x, y, g);
    close(fit.coefficients[1], lines[0].slope, 1e-10);
    close(fit.coefficients[1] + fit.coefficients[3], lines[1].slope, 1e-10);
    expect(lines.map((l) => l.group)).toEqual([0, 1]);
  });
  it('polynomialColumns', () => {
    const c = polynomialColumns([1, 2, 3], 3, 2);
    expect(Array.from(c[2])).toEqual([-1, 0, 1]);
  });
});

describe('punkty wpływowe i kwartet Anscombe’a (9.5)', () => {
  it('kwartet: ta sama prosta i korelacja', () => {
    for (const set of anscombeQuartet()) {
      const f = simpleRegression(set.x, set.y);
      close(f.intercept, 3.0, 0, 0.01);
      close(f.slope, 0.5, 0, 0.001);
      close(f.r, 0.816, 0, 0.001);
    }
  });
  it('leaveOneOut: zbiór IV bez punktu odstającego nie ma nachylenia', () => {
    const iv = anscombeQuartet()[3];
    const loo = leaveOneOut([iv.x], iv.y);
    expect(loo.estimate.length).toBe(11);
    close(loo.full, simpleRegression(iv.x, iv.y).slope, 1e-12);
    expect(loo.estimate[7]).toBeNaN(); // bez punktu x = 19 wszystkie x są równe 8
    close(loo.estimate[0], loo.full, 0.05);
    const set = anscombeQuartet()[2];
    const l3 = leaveOneOut([set.x], set.y);
    const fit = linearRegression([set.x], set.y);
    const d = regressionDiagnostics(fit);
    const worst = d.cooksDistance.indexOf(Math.max(...d.cooksDistance));
    expect(worst).toBe(2);
    expect(Math.abs(l3.estimate[2] - l3.full)).toBeGreaterThan(Math.abs(l3.estimate[0] - l3.full));
    expect(d.influential).toContain(2);
  });
});

describe('uogólnione modele liniowe (9.8, 9.9)', () => {
  it('logistic i logit są odwrotne, bez przepełnienia', () => {
    close(logit(logistic(1.7)), 1.7, 1e-12);
    expect(logistic(1000)).toBe(1);
    expect(logistic(-1000)).toBe(0);
    close(logistic(0), 0.5);
  });
  it('regresja logistyczna zgodna z maksimum wiarygodności (scipy.optimize)', () => {
    const l = fx.logistic;
    const fit = logisticRegression([l.x1, l.x2], l.y, { names: ['minuty', 'mocny'] });
    expect(fit.converged).toBe(true);
    closeAll(fit.coefficients, l.beta, 1e-7);
    closeAll(fit.table.map((r) => r.standardError), l.se, 1e-6);
    close(fit.deviance, l.deviance, 1e-9);
    close(fit.nullDeviance, l.nullDeviance, 1e-10);
    close(fit.logLikelihood, l.llf, 1e-9);
    close(fit.aic, l.aic, 1e-9);
    closeAll(fit.ratios.map((r) => r.ratio), l.oddsRatios, 1e-7);
    closeAll(fit.ratios.map((r) => r.lower), l.orLower, 1e-6);
    closeAll(fit.ratios.map((r) => r.upper), l.orUpper, 1e-6);
    const rows = l.newRows as number[][];
    const p = predictGlm(fit, [col(rows, 0), col(rows, 1)]);
    closeAll(p.mean, l.predMean, 1e-7);
    closeAll(p.lower, l.predLower, 1e-6);
    closeAll(p.upper, l.predUpper, 1e-6);
    expect(fit.iterations.length).toBeLessThan(15);
    expect(fit.pseudoRSquared).toBeGreaterThan(0);
  });
  it('logistyczna przyjmuje true/false i ostrzega przy idealnym rozdzieleniu', () => {
    const x = [1, 2, 3, 4, 5, 6];
    const fit = logisticRegression([x], [false, false, false, true, true, true]);
    expect(fit.warnings.length).toBeGreaterThan(0);
    expect(() => glm([x], [0, 1, 2, 0, 1, 0], { family: 'binomial' })).toThrow();
  });
  it('regresja Poissona z ekspozycją', () => {
    const p = fx.poisson;
    const fit = poissonRegression([p.x], p.y, { exposure: p.exposure, names: ['gracze'] });
    expect(fit.converged).toBe(true);
    closeAll(fit.coefficients, p.beta, 1e-7);
    closeAll(fit.table.map((r) => r.standardError), p.se, 1e-6);
    close(fit.deviance, p.deviance, 1e-9);
    close(fit.nullDeviance, p.nullDeviance, 1e-9);
    close(fit.logLikelihood, p.llf, 1e-9);
    close(fit.pearsonChi2, p.pearsonChi2, 1e-7);
    closeAll(fit.ratios.map((r) => r.ratio), p.rateRatios, 1e-7);
    expect(fit.dispersion).toBeGreaterThan(0.6);
    expect(fit.dispersion).toBeLessThan(1.5);
    expect(() => glm([p.x], p.y, { family: 'binomial', exposure: p.exposure })).toThrow();
  });
  it('rodzina gaussian = zwykła regresja liniowa', () => {
    const m = fx.multi;
    const g = glm([m.x1, m.x2, m.x3], m.y, { family: 'gaussian' });
    const l = linearRegression([m.x1, m.x2, m.x3], m.y);
    closeAll(g.coefficients, Array.from(l.coefficients), 1e-10);
    closeAll(g.table.map((r) => r.standardError), l.table.map((r) => r.standardError), 1e-9);
    close(g.logLikelihood, l.logLikelihood, 1e-10);
  });
});

describe('regresja kwantylowa (9.10)', () => {
  const q = fx.quantile;
  it('zgodna z dokładnym programem liniowym (linprog)', () => {
    const r50 = quantileRegression([q.x], q.y, 0.5);
    close(r50.loss, q.loss50, 1e-9);
    closeAll(r50.coefficients, q.beta50, 1e-7, 1e-8);
    const r90 = quantileRegression([q.x], q.y, 0.9);
    close(r90.loss, q.loss90, 1e-9);
    closeAll(r90.coefficients, q.beta90, 1e-7, 1e-8);
    expect(r90.shareBelow).toBeGreaterThan(0.85);
    expect(r90.shareBelow).toBeLessThan(0.95);
  });
  it('quantileLoss: kara asymetryczna; mediana stałej = mediana danych', () => {
    close(quantileLoss([2, -2], 0.9), 0.9 * 2 + 0.1 * 2);
    const r = quantileRegression([], [1, 2, 3, 10, 50], 0.5);
    close(r.coefficients[0], 3, 1e-9);
    expect(() => quantileRegression([q.x], q.y, 1)).toThrow();
  });
});

describe('model z losowym poziomem (9.11)', () => {
  const r = fx.randomIntercept;
  const fit = randomInterceptModel(r.values, r.groups);
  it('zgodny z niezależnym przeliczeniem', () => {
    closeAll(fit.groupMeans, r.groupMeans);
    closeAll(fit.shrunkenMeans, r.shrunkenMeans);
    close(fit.grandMean, r.grandMean);
    close(fit.betweenVariance, r.betweenVariance);
    close(fit.withinVariance, r.withinVariance);
    close(fit.icc, r.icc);
    close(fit.designEffect, r.designEffect);
    closeAll(fit.naiveCI, r.naiveCI);
    closeAll(fit.groupedCI, r.groupedCI);
  });
  it('własności: ściąganie do średniej, przedział grupowy szerszy', () => {
    fit.shrunkenMeans.forEach((s, j) => expect(Math.abs(s - fit.grandMean)).toBeLessThanOrEqual(Math.abs(fit.groupMeans[j] - fit.grandMean) + 1e-12));
    expect(fit.groupedCI[1] - fit.groupedCI[0]).toBeGreaterThan(fit.naiveCI[1] - fit.naiveCI[0]);
  });
  it('bez rozrzutu między grupami: τ² = 0, ICC = 0', () => {
    const f = randomInterceptModel([1, 2, 3, 1, 2, 3, 1, 2, 3], ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c']);
    expect(f.betweenVariance).toBe(0);
    expect(f.icc).toBe(0);
    expect(f.designEffect).toBe(1);
  });
});

describe('wygładzanie (9.12)', () => {
  const s = fx.smooth;
  it('lowess zgodny z niezależną implementacją', () => {
    closeAll(loess(s.x, s.y, { span: 0.3 }), s.lowess30, 1e-10, 1e-10);
    closeAll(loess(s.x, s.y, { span: 0.3, at: s.lowessAt }), s.lowessAtValues, 1e-10, 1e-10);
  });
  it('lowess odtwarza prostą dokładnie; kolejność danych bez znaczenia', () => {
    const x = [5, 1, 3, 2, 4, 0, 6];
    const y = x.map((v) => 2 + 3 * v);
    closeAll(loess(x, y, { span: 0.6 }), y, 1e-12, 1e-12);
  });
  it('krzywa sklejana i wielomian', () => {
    closeAll(splineRegression(s.x, s.y, s.knots).fitted, s.splineFitted, 1e-8, 1e-8);
    const p = polynomialFit(s.x, s.y, 3);
    closeAll((s.lowessAt as number[]).map(p.predict), s.poly3At, 1e-9, 1e-9);
  });
});

describe('przeuczenie i walidacja krzyżowa (9.13)', () => {
  it('kFoldIndices: równe części, powtarzalne', () => {
    const f = kFoldIndices(23, 5, new Rng(1));
    const counts = [0, 0, 0, 0, 0];
    for (const v of f) counts[v]++;
    expect(counts.sort()).toEqual([4, 4, 5, 5, 5]);
    expect(Array.from(kFoldIndices(23, 5, new Rng(1)))).toEqual(Array.from(f));
  });
  it('błąd uczący maleje ze stopniem, walidacyjny rośnie przy przeuczeniu', () => {
    const rng = new Rng(11);
    const x = Array.from({ length: 40 }, (_, i) => i / 4);
    const y = x.map((v) => 1 + 0.5 * v - 0.08 * v * v + rng.normal(0, 0.5));
    const cv = crossValidatePolynomial(x, y, [1, 2, 3, 6, 10], 5, new Rng(3));
    for (let i = 1; i < cv.length; i++) expect(cv[i].trainMse).toBeLessThanOrEqual(cv[i - 1].trainMse + 1e-12);
    expect(cv[4].validationMse).toBeGreaterThan(cv[1].validationMse);
    expect([2, 3]).toContain(cv.best);
  });
});
