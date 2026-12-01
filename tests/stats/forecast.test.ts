import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  accuracyMeasures, bandCoverage, capacityForPeak, compareForecastErrors, erlangC, fitHoltWinters, holtWintersForecaster,
  naiveForecaster, residualQuantileBand, rollingOriginEvaluation, seasonalNaiveForecaster, serversNeeded, simulateHoltWintersPaths,
  simulateQueue, trendSeasonForecaster, trendSeasonRegression, waitingCurve, waitProbabilityAbove,
} from '../../src/stats/forecast';
import { holtWintersAdditive } from '../../src/stats/timeseries';
import fixtureJson from '../fixtures/experiments.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).forecast;

function close(actual: number, expected: number, rel = 1e-9, abs = 1e-12): void {
  const tol = Math.max(abs, rel * Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`oczekiwano ${expected}, jest ${actual} (tolerancja ${tol})`);
}
function closeAll(actual: ArrayLike<number>, expected: number[], rel = 1e-9): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel);
}

describe('prognozy względem numpy', () => {
  it('regresja z trendem i dniem cyklu', () => {
    const c = fx.trend;
    const r = trendSeasonRegression(c.series, 7, 7);
    close(r.intercept, c.coefficients[0], 1e-9);
    close(r.slope, c.coefficients[1], 1e-9);
    closeAll(r.seasonal, c.coefficients.slice(2), 1e-8);
    close(r.residualSd, c.sigma, 1e-9);
    closeAll(r.forecast.mean, c.mean, 1e-10);
    closeAll(r.forecast.lower, c.lower, 1e-9);
    closeAll(r.forecast.upper, c.upper, 1e-9);
    closeAll(r.forecast.meanLower, c.meanLower, 1e-9);
    closeAll(r.forecast.meanUpper, c.meanUpper, 1e-9);
  });
  it('regresja: przesunięcie pozycji cyklu i złe dane', () => {
    const c = fx.trend;
    // historia od pozycji 3: poziomy cyklu przesuwają się, prognoza punktowa zostaje ta sama
    const shifted = trendSeasonRegression(c.series.slice(3), 7, 4, 0.95, 3);
    const direct = trendSeasonRegression(c.series.slice(3), 7, 4, 0.95, 0);
    expect(shifted.forecast.mean.length).toBe(4);
    expect(Math.abs(shifted.slope - direct.slope)).toBeLessThan(1e-9);
    expect(() => trendSeasonRegression([1, 2, 3], 7, 1)).toThrow();
    expect(() => trendSeasonRegression(c.series, 7, 0)).toThrow();
  });
  it('Holt–Winters: dobór parametrów z siatki jak w niezależnym przeliczeniu', () => {
    const c = fx.holtWinters;
    const r = fitHoltWinters(fx.trend.series, 7, 7);
    expect(r.alpha).toBe(c.alpha);
    expect(r.beta).toBe(c.beta);
    expect(r.gamma).toBe(c.gamma);
    close(r.sse, c.sse, 1e-9);
    expect(r.evaluated).toBe(144);
    expect(() => fitHoltWinters(fx.trend.series, 7, 7, 0.95, { alpha: [] })).toThrow();
  });
  it('pas z reszt: percentyle jak numpy', () => {
    const c = fx.band;
    const r = residualQuantileBand([100, 110], c.residuals);
    close(r.lower[0], 100 + c.lo, 1e-12);
    close(r.upper[1], 110 + c.hi, 1e-12);
    expect(() => residualQuantileBand([1], [NaN, 2])).toThrow();
  });
});

describe('pas symulacyjny Holta–Wintersa', () => {
  const series = fx.trend.series as number[];
  it('przy szumie z dzwonu zgadza się z pasem ze wzoru', () => {
    const sim = simulateHoltWintersPaths(series, 7, 0.3, 0.1, 0.2, 10, 3000, new Rng(8));
    const formula = holtWintersAdditive(series, 7, 0.3, 0.1, 0.2, 10);
    for (let h = 0; h < 10; h++) {
      const halfSim = (sim.upper[h] - sim.lower[h]) / 2;
      const halfFormula = (formula.upper[h] - formula.lower[h]) / 2;
      expect(Math.abs(halfSim / halfFormula - 1)).toBeLessThan(0.08);
      expect(Math.abs(sim.mean[h] - formula.mean[h])).toBeLessThan(0.1 * halfFormula);
    }
    expect(sim.samplePaths.length).toBe(20);
  });
  it('jest powtarzalny; wersja z reszt też działa', () => {
    const a = simulateHoltWintersPaths(series, 7, 0.3, 0.1, 0.2, 5, 200, new Rng(1), { bootstrap: true, keepPaths: 3 });
    const b = simulateHoltWintersPaths(series, 7, 0.3, 0.1, 0.2, 5, 200, new Rng(1), { bootstrap: true, keepPaths: 3 });
    expect(Array.from(a.upper)).toEqual(Array.from(b.upper));
    expect(a.samplePaths.length).toBe(3);
    for (let h = 0; h < 5; h++) expect(a.lower[h]).toBeLessThan(a.upper[h]);
    expect(() => simulateHoltWintersPaths(series, 7, 0.3, 0.1, 0.2, 5, 1, new Rng(1))).toThrow();
  });
});

describe('ocena prognoz', () => {
  it('miary trafności jak numpy, z ostrzeżeniem przy zerach', () => {
    const c = fx.accuracy;
    const r = accuracyMeasures(c.actual, c.forecast, { training: c.training });
    close(r.mae, c.mae);
    close(r.rmse, c.rmse);
    close(r.mape, c.mape);
    close(r.smape, c.smape);
    close(r.mase, c.mase);
    expect(r.nearZeroCount).toBe(2);
    expect(r.warning).toContain('MAPE');
    const clean = accuracyMeasures([10, 20], [11, 19]);
    expect(clean.warning).toBeNull();
    expect(Number.isNaN(clean.mase)).toBe(true);
    const empty = accuracyMeasures([], []);
    expect(empty.n).toBe(0);
    expect(accuracyMeasures([0, 0], [0, 0]).smape).toBeNaN();
    expect(() => accuracyMeasures([1], [1, 2])).toThrow();
  });
  it('pokrycie pasa', () => {
    const r = bandCoverage([1, 5, 10, 3], [0, 0, 0, 4], [2, 6, 8, 6]);
    expect(r.inside).toBe(2);
    expect(r.above).toBe(1);
    expect(r.below).toBe(1);
    close(r.coverage, 0.5);
  });
  it('Diebold–Mariano jak w niezależnym przeliczeniu', () => {
    const c = fx.dm;
    const r = compareForecastErrors(c.errorsA, c.errorsB, { horizon: c.horizon });
    close(r.meanDifference, c.meanDifference, 1e-10);
    close(r.longRunVariance, c.longRunVariance, 1e-9);
    close(r.statistic, c.statistic, 1e-9);
    close(r.pValue, c.p, 1e-7, 1e-15);
    const same = compareForecastErrors([1, -2, 3], [1, -2, 3]);
    expect(same.meanDifference).toBe(0);
    expect(() => compareForecastErrors([1, 2], [1, 2])).toThrow();
  });
  it('kroczące okno: regresja z trendem i tygodniem wygrywa z prognozami naiwnymi', () => {
    const series = fx.trend.series as number[];
    const r = rollingOriginEvaluation(series, [
      { name: 'naiwna', forecaster: naiveForecaster() },
      { name: 'sezonowa', forecaster: seasonalNaiveForecaster(7) },
      { name: 'regresja', forecaster: trendSeasonForecaster(7) },
      { name: 'holt-winters', forecaster: holtWintersForecaster(7, 0.3, 0.1, 0.2) },
    ], { initial: 21, horizon: 7, step: 7, period: 7 });
    expect(r.origins).toEqual([21, 28, 35]);
    for (const m of r.methods) {
      expect(m.actual.length).toBe(21);
      expect(m.maeByStep.length).toBe(7);
      expect(m.coverage.n).toBe(21);
      expect(Number.isFinite(m.accuracy.mase)).toBe(true);
    }
    const mae = Object.fromEntries(r.methods.map((m) => [m.name, m.accuracy.mae]));
    expect(mae.regresja).toBeLessThan(mae.naiwna);
    expect(mae.regresja).toBeLessThan(mae.sezonowa); // przy silnym trendzie sezonowa naiwna spóźnia się o cały tydzień trendu
    // ostatni punkt startu może mieć krótszy horyzont
    const short = rollingOriginEvaluation(series.slice(0, 30), [{ name: 'n', forecaster: naiveForecaster() }], { initial: 25, horizon: 7, step: 3 });
    expect(short.origins).toEqual([25, 28]);
    expect(short.methods[0].actual.length).toBe(5 + 2);
    expect(() => rollingOriginEvaluation(series, [], { initial: 1, horizon: 1 })).toThrow();
  });
});

describe('kolejki M/M/c', () => {
  it('Erlang C jak wzór z silniami', () => {
    for (const q of fx.queues) {
      const r = erlangC(q.lam, q.mu, q.c);
      close(r.utilization, q.utilization);
      close(r.erlangB, q.erlangB, 1e-9);
      close(r.waitProbability, q.waitProbability, 1e-9);
      close(r.meanWait, q.meanWait, 1e-9);
      close(r.meanTimeInSystem, q.meanTimeInSystem, 1e-9);
      close(r.meanQueueLength, q.meanQueueLength, 1e-9);
      close(waitProbabilityAbove(r, 0.5), q.pAbove, 1e-9);
    }
  });
  it('najmniejsza liczba serwerów', () => {
    const c = fx.serversNeeded;
    const r = serversNeeded(c.lam, c.mu, { maxWaitProbability: c.maxWaitProbability });
    expect(r.servers).toBe(c.servers);
    expect(erlangC(c.lam, c.mu, c.servers - 1).waitProbability).toBeGreaterThan(c.maxWaitProbability);
    const util = serversNeeded(10, 1, { maxUtilization: 0.8 });
    expect(util.servers).toBe(13);
    const sl = serversNeeded(10, 1, { serviceLevel: { time: 0.1, share: 0.9 } });
    expect(1 - waitProbabilityAbove(sl.result, 0.1)).toBeGreaterThanOrEqual(0.9);
    expect(() => serversNeeded(10, 1, {})).toThrow();
  });
  it('przypadki brzegowe: brak napływu, przeciążenie, złe parametry', () => {
    const idle = erlangC(0, 1, 2);
    expect(idle.waitProbability).toBe(0);
    expect(idle.meanWait).toBe(0);
    const over = erlangC(5, 1, 5);
    expect(over.stable).toBe(false);
    expect(over.waitProbability).toBe(1);
    expect(over.meanWait).toBe(Infinity);
    expect(waitProbabilityAbove(over, 10)).toBe(1);
    expect(() => erlangC(1, 0, 1)).toThrow();
    expect(() => erlangC(1, 1, 0)).toThrow();
  });
  it('czekanie rośnie gwałtownie przy wykorzystaniu blisko 100%', () => {
    const w = waitingCurve(1, 4, [0.5, 0.8, 0.9, 0.95, 0.99]);
    for (let i = 1; i < 5; i++) expect(w.meanWait[i]).toBeGreaterThan(w.meanWait[i - 1]);
    expect(w.meanWait[4] / w.meanWait[1]).toBeGreaterThan(20);
  });
  it('zapas na szczyt: percentyl wymaga więcej serwerów niż średnia', () => {
    const rates = Array.from({ length: 100 }, (_, i) => 20 + (i % 10) * 2);
    const r = capacityForPeak(rates, 95, 0.25, { maxWaitProbability: 0.2 });
    expect(r.designRate).toBeGreaterThan(r.meanRate);
    expect(r.servers).toBeGreaterThan(r.serversForMean);
    expect(() => capacityForPeak([], 95, 1, { maxUtilization: 0.9 })).toThrow();
  });
  it('symulacja kolejki zgadza się z Erlangiem C', () => {
    const lam = 3.2, mu = 1, c = 4;
    const sim = simulateQueue(lam, mu, c, 40000, new Rng(12), 2000);
    const theory = erlangC(lam, mu, c);
    expect(Math.abs(sim.waitProbability - theory.waitProbability)).toBeLessThan(0.04);
    expect(Math.abs(sim.meanWait / theory.meanWait - 1)).toBeLessThan(0.15);
    expect(Math.abs(sim.utilization - theory.utilization)).toBeLessThan(0.03);
    const again = simulateQueue(lam, mu, c, 100, new Rng(12));
    expect(Array.from(again.waits)).toEqual(Array.from(simulateQueue(lam, mu, c, 100, new Rng(12)).waits));
    expect(again.waits[0]).toBe(0);
    expect(() => simulateQueue(1, 1, 1, 10, new Rng(1), 10)).toThrow();
  });
  it('wydajność: symulacja 100 000 graczy na 8 serwerach', () => {
    const t0 = performance.now();
    simulateQueue(7, 1, 8, 100000, new Rng(1));
    const ms = performance.now() - t0;
    console.log(`simulateQueue 100 000 graczy: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(1000);
  });
});
