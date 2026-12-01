import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { mean } from '../../src/stats/describe';
import { randomWalk, simulateAR1 } from '../../src/stats/timeseries';
import {
  compositionDecomposition, counterfactualGap, cupedAdjust, cupedDiffMeans, diffInDiff, diffInDiffFromMeans, diffInDiffPlacebo,
  directStandardization, discontinuityInTime, doseResponse, eValue, instrumentalVariableWald, interruptedTimeSeries,
  inverseProbabilityWeighting, itsPlaceboDates, naiveBeforeAfterFalseAlarms, nearestNeighborMatching, omittedVariableBias,
  pairedComparison, parallelTrends, placeboOutcomes, rankPValue, regressionToMeanExpected, selectAndRemeasure, syntheticControl,
  syntheticControlPlacebo, syntheticFit, windowSensitivity,
} from '../../src/stats/causal';
import fixtureJson from '../fixtures/models.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).causal;

function close(actual: number, expected: number, rel = 1e-9, abs = 1e-12): void {
  const tol = Math.max(abs, rel * Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`oczekiwano ${expected}, jest ${actual} (tolerancja ${tol})`);
}

function closeAll(actual: ArrayLike<number>, expected: readonly number[], rel = 1e-9, abs = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel, abs);
}

describe('świat bez zmiany (11.2)', () => {
  it('counterfactualGap', () => {
    const g = counterfactualGap([1, 2, 5, 7], [1, 2, 3, 4], 2);
    expect(Number.isNaN(g.pointwise[0])).toBe(true);
    expect(Array.from(g.pointwise.subarray(2))).toEqual([2, 3]);
    expect(g.total).toBe(5);
    expect(g.average).toBe(2.5);
    close(g.relative, 5 / 7);
    expect(Array.from(g.cumulative.subarray(2))).toEqual([2, 5]);
  });
});

describe('przerwany szereg czasowy (11.7)', () => {
  const its = fx.its;
  it('regresja segmentowa: zwykłe błędy, z rytmem tygodnia, z Neweyem–Westem', () => {
    const plain = interruptedTimeSeries(its.y, its.t0);
    closeAll(plain.fit.coefficients, its.plain.beta);
    closeAll(plain.table.map((r) => r.standardError), its.plain.se);
    close(plain.averageEffect.estimate, its.plain.avg);
    close(plain.averageEffect.standardError, its.plain.avgSe);
    const season = interruptedTimeSeries(its.y, its.t0, { seasonPeriod: 7 });
    closeAll(season.fit.coefficients, its.season.beta);
    closeAll(season.table.map((r) => r.standardError), its.season.se);
    const hac = interruptedTimeSeries(its.y, its.t0, { seasonPeriod: 7, hacLag: 2 });
    closeAll(hac.table.map((r) => r.standardError), its.hac2.se);
    close(hac.averageEffect.estimate, its.hac2.avg);
    close(hac.averageEffect.standardError, its.hac2.avgSe);
    expect(hac.levelChange.lower).toBeLessThan(15);
    expect(hac.levelChange.upper).toBeGreaterThan(15);
  });
  it('świat bez zmiany = linia przed zmianą; dopasowanie = świat + efekt', () => {
    const r = interruptedTimeSeries(its.y, its.t0, { seasonPeriod: 7 });
    const b = r.fit.coefficients;
    for (let t = 0; t < its.y.length; t++) {
      const effect = t >= its.t0 ? b[2] + b[3] * (t - its.t0) : 0;
      close(r.fitted[t], r.counterfactual[t] + effect, 1e-12, 1e-9);
    }
    expect(r.steps.find((s) => s.key === 'levelChange')?.formula).toBeTruthy();
  });
  it('fałszywe daty: prawdziwy skok wyróżnia się; nieciągłość w wąskim oknie', () => {
    const p = itsPlaceboDates(its.y, its.t0, { minSegment: 7, step: 3, seasonPeriod: 7 });
    expect(p.dates.length).toBeGreaterThan(10);
    close(p.pValue, 1 / (1 + p.dates.length));
    const rd = discontinuityInTime(its.y, its.t0, 21, { hacLag: 2 });
    expect(rd.window).toEqual([39, 81]);
    expect(rd.levelChange.estimate).toBeGreaterThan(5);
    expect(() => interruptedTimeSeries([1, 2, 3, 4], 2)).toThrow();
  });
});

describe('różnica w różnicach (11.8)', () => {
  const d = fx.did;
  it('z czterech liczb', () => {
    const r = diffInDiffFromMeans(100, 112, 90, 95);
    expect(r.effect).toBe(7);
    expect(r.treatedChange).toBe(12);
    expect(r.steps.length).toBe(3);
  });
  it('z dwóch szeregów: efekt i błąd jak regresja luki', () => {
    const r = diffInDiff(d.treated, d.control, 60);
    close(r.effect.estimate, d.effect);
    close(r.effect.standardError, d.se);
    close(r.treatedBefore, d.tb);
    close(r.treatedAfter, d.ta);
    close(r.controlBefore, d.cb);
    close(r.controlAfter, d.ca);
    close(r.effect.estimate, (d.ta - d.tb) - (d.ca - d.cb), 1e-10);
    expect(r.naive).toBeGreaterThan(r.effect.estimate + 5); // naiwne przed/po łapie też trend
    const hac = diffInDiff(d.treated, d.control, 60, { hacLag: 3 });
    close(hac.effect.estimate, d.effect);
  });
  it('równoległe trendy i placebo', () => {
    const p = parallelTrends(d.treated, d.control, 60);
    close(p.gapSlope, d.gapSlope);
    close(p.pValue, d.gapSlopeP, 1e-8);
    close(p.gapSlope, p.treatedSlope - p.controlSlope, 1e-9);
    const pl = diffInDiffPlacebo(d.treated, d.control, 60, 30);
    close(pl.effect.estimate, d.placebo30);
    expect(() => diffInDiffPlacebo(d.treated, d.control, 60, 70)).toThrow();
  });
});

describe('syntetyczna grupa (11.9)', () => {
  const s = fx.synth;
  it('wagi zgodne z SLSQP; sobowtór i luka', () => {
    const r = syntheticControl(s.treated, s.donors, 60);
    closeAll(r.weights, s.weights, 0, 2e-5);
    let sum = 0;
    for (const w of r.weights) { sum += w; expect(w).toBeGreaterThanOrEqual(0); }
    close(sum, 1, 1e-12);
    let obj = 0;
    for (let t = 0; t < 60; t++) obj += r.gap[t] ** 2;
    expect(obj).toBeLessThanOrEqual(s.objective * (1 + 1e-9) + 1e-9);
    close(r.preRmspe, s.preRmspe, 1e-6);
    close(r.averageEffect, s.avgEffect, 1e-5);
    expect(r.ratio).toBeGreaterThan(3);
  });
  it('wagi ręczne i placebo w przestrzeni', () => {
    const manual = syntheticFit(s.treated, s.donors, [0.25, 0.25, 0.25, 0.25], 60);
    const best = syntheticControl(s.treated, s.donors, 60);
    expect(manual.preRmspe).toBeGreaterThan(best.preRmspe);
    const p = syntheticControlPlacebo(s.treated, s.donors, 60);
    expect(p.placeboRatios.length).toBe(4);
    expect(p.pValue).toBeCloseTo(1 / 5, 12);
  });
});

describe('wyrównywanie składu (11.11–11.12)', () => {
  const c = fx.composition;
  it('standaryzacja bezpośrednia', () => {
    const r = directStandardization(c.after, c.groupsAfter, c.before, c.groupsBefore);
    close(r.standardizedAfter, c.standardizedAfter);
    close(r.rawEffect, c.rawEffect);
    expect(r.rawEffect).toBeLessThan(0); // więcej słabego sprzętu: surowo FPS spadł
    expect(r.adjustedEffect).toBeGreaterThan(0); // wewnątrz klas wzrósł
    expect(() => directStandardization([1], ['x'], [1, 2], ['x', 'y'])).toThrow();
  });
  it('rozkład Kitagawy sumuje się do całej zmiany', () => {
    const r = compositionDecomposition(c.before, c.groupsBefore, c.after, c.groupsAfter);
    close(r.composition, c.composition);
    close(r.within, c.within);
    close(r.composition + r.within, r.totalChange, 1e-10);
  });
  it('IPW z warstw', () => {
    const y = [...c.before, ...c.after];
    const g = [...c.groupsBefore, ...c.groupsAfter];
    const t = [...c.before.map(() => 0), ...c.after.map(() => 1)];
    const r = inverseProbabilityWeighting(y, t, { strata: g });
    close(r.effect.estimate, c.ipw);
    close(r.effect.standardError, c.ipwSe);
    expect(() => inverseProbabilityWeighting([1, 2, 3], [1, 1, 0], { strata: ['a', 'a', 'b'] })).toThrow(/nakładania/);
  });
  it('IPW z regresji logistycznej usuwa zakłócenie', () => {
    const rng = new Rng(41);
    const n = 2000;
    const x = Array.from({ length: n }, () => rng.normal());
    const t = x.map((v) => (rng.float() < 1 / (1 + Math.exp(-1.2 * v)) ? 1 : 0));
    const y = x.map((v, i) => 3 * v + 2 * t[i] + rng.normal());
    const r = inverseProbabilityWeighting(y, t, { covariates: [x] });
    expect(Math.abs(r.rawDifference - 2)).toBeGreaterThan(1.5);
    expect(Math.abs(r.effect.estimate - 2)).toBeLessThan(3 * r.effect.standardError);
    expect(Math.abs(r.effect.estimate - 2)).toBeLessThan(Math.abs(r.rawDifference - 2) / 3);
  });
  it('dopasowanie par', () => {
    const m = fx.matching;
    const r = nearestNeighborMatching([m.t1, m.t2], m.yt, [m.c1, m.c2], m.yc);
    expect(r.pairs.map((p) => p[1])).toEqual(m.pairs);
    close(r.effect.estimate, m.att);
    close(r.effect.standardError, m.se);
    const tight = nearestNeighborMatching([m.t1, m.t2], m.yt, [m.c1, m.c2], m.yc, { caliper: 0.3 });
    expect(tight.unmatched.length + tight.pairs.length).toBe(15);
  });
});

describe('pary i CUPED (11.13)', () => {
  it('przedział z par węższy niż z grup niezależnych (scipy ttest_rel / ttest_ind)', () => {
    const p = fx.paired;
    const r = pairedComparison(p.before, p.after);
    closeAll([r.paired.lower, r.paired.upper], p.pairedCI);
    closeAll([r.unpaired.lower, r.unpaired.upper], p.unpairedCI);
    expect(r.widthRatio).toBeLessThan(0.6);
  });
  it('CUPED', () => {
    const c = fx.cuped;
    const r = cupedDiffMeans(c.yA, c.xA, c.yB, c.xB);
    close(r.theta, c.theta);
    closeAll([r.raw.lower, r.raw.upper], c.rawCI);
    closeAll([r.adjusted.lower, r.adjusted.upper], c.adjCI);
    close(r.adjusted.estimate, c.adjDiff);
    expect(r.widthRatio).toBeLessThan(0.7);
    const a = cupedAdjust([1, 2, 3, 4], [1, 2, 3, 4]);
    close(a.theta, 1);
    close(a.varianceReduction, 1);
    close(mean(a.adjusted), 2.5);
  });
});

describe('regresja do średniej (9.7)', () => {
  it('wybrane najgorsze strefy „poprawiają się" same', () => {
    const r = fx.rtm;
    const s = selectAndRemeasure(r.first, r.second, 5, 'lowest');
    expect(s.selected).toEqual(r.selected);
    close(s.meanFirst, r.meanFirst);
    close(s.meanSecond, r.meanSecond);
    close(s.reliability, r.reliability);
    close(s.expectedFromChance, r.expected);
    expect(s.apparentChange).toBeGreaterThan(0);
    expect(s.expectedFromChance).toBeGreaterThan(0);
  });
  it('oczekiwany drugi pomiar', () => {
    expect(Array.from(regressionToMeanExpected([80, 100, 130], 0.5, 100))).toEqual([90, 100, 115]);
    expect(Array.from(regressionToMeanExpected([80], 1, 100))).toEqual([80]);
    expect(Array.from(regressionToMeanExpected([80], 0, 100))).toEqual([100]);
    expect(() => regressionToMeanExpected([1], 1.2, 0)).toThrow();
  });
});

describe('sprawdziany wiarygodności (11.6, 11.14)', () => {
  it('A/A w czasie: szum ≈ alfa, błądzenie losowe — dużo fałszywych alarmów', () => {
    const noiseRng = new Rng(1000);
    const noise = Array.from({ length: 300 }, () => noiseRng.normal());
    const a = naiveBeforeAfterFalseAlarms(noise, new Rng(1), { simulations: 1000 });
    expect(a.falseAlarmRate).toBeLessThan(0.15);
    const walk = randomWalk(300, new Rng(2));
    const b = naiveBeforeAfterFalseAlarms(walk, new Rng(1), { simulations: 1000 });
    expect(b.falseAlarmRate).toBeGreaterThan(0.5);
    const ar = simulateAR1(300, 0.8, 1, new Rng(3));
    const c = naiveBeforeAfterFalseAlarms(ar, new Rng(1), { simulations: 1000 });
    expect(c.falseAlarmRate).toBeGreaterThan(0.15);
    const again = naiveBeforeAfterFalseAlarms(walk, new Rng(1), { simulations: 1000 });
    expect(Array.from(again.pValues)).toEqual(Array.from(b.pValues));
  });
  it('metryki placebo, wrażliwość okna, dawka–efekt, p rangowe', () => {
    const its = fx.its;
    const rng = new Rng(77);
    const flat = its.y.map(() => 50 + rng.normal(0, 2));
    const res = placeboOutcomes({ 'wynik': its.y, 'metryka bez związku': flat }, its.t0, { seasonPeriod: 7 });
    expect(res[0].pValue).toBeLessThan(0.001);
    expect(res[1].pValue).toBeGreaterThan(0.01);
    const w = windowSensitivity(its.y, its.t0, [7, 14, 28]);
    expect(w.map((r) => r.window)).toEqual([7, 14, 28]);
    for (const r of w) expect(r.effect).toBeGreaterThan(0);
    expect(() => windowSensitivity(its.y, its.t0, [61])).toThrow();
    const d = doseResponse([0.1, 0.25, 0.5, 0.75, 1], [0.6, 1.4, 2.4, 3.9, 5.1]);
    expect(d.slope).toBeGreaterThan(4);
    expect(d.pValue).toBeLessThan(0.01);
    expect(rankPValue(3, [1, -2, 4, 0.5])).toBe(2 / 5);
    expect(rankPValue(-5, [1, 2])).toBe(1 / 3);
  });
});

describe('wrażliwość i zmienne instrumentalne (11.14, 11.16)', () => {
  it('wartość E (VanderWeele–Ding)', () => {
    close(eValue(2).point, 2 + Math.SQRT2);
    close(eValue(0.5).point, 2 + Math.SQRT2);
    close(eValue(2, 1.5, 2.7).interval, 1.5 + Math.sqrt(1.5 * 0.5));
    expect(eValue(1.3, 0.9, 1.8).interval).toBe(1);
    expect(eValue(1).point).toBe(1);
    expect(() => eValue(0)).toThrow();
  });
  it('obciążenie pominiętą zmienną', () => {
    const r = omittedVariableBias(5, 1, [0, 1, 2], [0, 2.5]);
    expect(Array.from(r.adjusted[2])).toEqual([5, 0]);
    close(r.nullifyingBias, 5 - 1.959963984540054, 1e-12);
  });
  it('estymator Walda = 2SLS; zwykła regresja jest obciążona', () => {
    const v = fx.iv;
    const r = instrumentalVariableWald(v.y, v.x, v.z);
    close(r.effect.estimate, v.effect);
    close(r.effect.estimate, v.effect2sls, 1e-10);
    close(r.effect.standardError, v.se);
    close(r.firstStageF, v.firstF);
    close(r.ols, v.ols);
    expect(r.ols).toBeGreaterThan(r.effect.estimate);
  });
});
