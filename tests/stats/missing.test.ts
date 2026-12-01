import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  applyMissing, applyMissingAtRandom, applyMissingCompletelyAtRandom, applyMissingNotAtRandom, completeCaseComparison, deltaSensitivity,
  driverByMissingness, inverseProbabilityWeightedMean, meanImputation, missingChances, missingPatterns, multipleImputation,
  naiveMeanInterval, observationChances, observedMask, regressionImputation, rubinPool, shiftImputed, stochasticRegressionImputation,
} from '../../src/stats/missing';
import fixtureJson from '../fixtures/missing.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).missing;
const num = (a: (number | null)[]): number[] => a.map((v) => (v === null ? NaN : v));
const hardware = num(fx.hardware);
const frame = num(fx.frame);
const session = num(fx.session);
const target = num(fx.target);
const mask: number[] = fx.mask;

function close(actual: number, expected: number, rel = 1e-9, abs = 1e-12): void {
  if (Number.isNaN(expected)) {
    expect(Number.isNaN(actual)).toBe(true);
    return;
  }
  const tol = Math.max(abs, rel * Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`oczekiwano ${expected}, jest ${actual} (tolerancja ${tol})`);
}
const meanOf = (xs: ArrayLike<number>) => Array.from(xs).reduce((s, v) => s + v, 0) / xs.length;

describe('mechanizmy braków', () => {
  it('missingChances = brentq ze scipy (średnia szans = rate)', () => {
    for (const key of ['chances_mar', 'chances_neg']) {
      const c = fx[key];
      const got = missingChances(hardware, c.rate, c.strength);
      got.forEach((v, i) => close(v, c.chances[i], 1e-9));
      close(meanOf(got), c.rate, 1e-12);
    }
  });
  it('missingChances: brzegi (rate 0 i 1, siła 0, stały sprawca, puste)', () => {
    expect(Array.from(missingChances([1, 2, 3], 0, 2))).toEqual([0, 0, 0]);
    expect(Array.from(missingChances([1, 2, 3], 1, 2))).toEqual([1, 1, 1]);
    expect(Array.from(missingChances([1, 2, 3], 0.3, 0))).toEqual([0.3, 0.3, 0.3]);
    expect(Array.from(missingChances([5, 5], 0.3, 2))).toEqual([0.3, 0.3]);
    expect(missingChances([], 0.3, 1).length).toBe(0);
    expect(() => missingChances([1], 1.2, 1)).toThrow();
    // siła > 0: szansa rośnie z wartością sprawcy
    const c = missingChances([1, 2, 3, 4], 0.5, 1);
    for (let i = 1; i < 4; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
  });
  it('trzy mechanizmy: maska, NaN, powtarzalność, wspólna liczba losowa na wiersz', () => {
    const a = applyMissingCompletelyAtRandom(frame, 0.3, new Rng(1));
    const b = applyMissingCompletelyAtRandom(frame, 0.3, new Rng(1));
    expect(Array.from(a.observed)).toEqual(Array.from(b.observed));
    a.values.forEach((v, i) => expect(Number.isNaN(v)).toBe(a.observed[i] === 0));
    expect(a.missingCount).toBe(a.observed.length - a.observed.reduce((s, v) => s + v, 0));
    // MAR z siłą 0 = MCAR z tym samym ziarnem
    const mar0 = applyMissingAtRandom(frame, hardware, 0.3, 0, new Rng(1));
    expect(Array.from(mar0.observed)).toEqual(Array.from(a.observed));
    expect(applyMissingCompletelyAtRandom(frame, 0, new Rng(2)).missingCount).toBe(0);
    expect(applyMissingCompletelyAtRandom(frame, 1, new Rng(2)).missingCount).toBe(frame.length);
    expect(applyMissing(frame, 'MNAR', { rate: 0.2 }, new Rng(3)).mechanism).toBe('MNAR');
    expect(() => applyMissing(frame, 'MAR', { rate: 0.2 }, new Rng(3))).toThrow();
    expect(() => applyMissingAtRandom(frame, [1], 0.2, 1, new Rng(3))).toThrow();
  });
  it('MNAR z siłą > 0 zaniża średnią z pełnych wierszy; MCAR prawie nie (średnio z kilkunastu ziaren)', () => {
    let biasMcar = 0;
    let biasMnar = 0;
    const seeds = 12;
    for (let s = 0; s < seeds; s++) {
      biasMcar += completeCaseComparison(frame, applyMissingCompletelyAtRandom(frame, 0.4, new Rng(s)).observed).bias / seeds;
      biasMnar += completeCaseComparison(frame, applyMissingNotAtRandom(frame, 0.4, 2, new Rng(s)).observed).bias / seeds;
    }
    expect(Math.abs(biasMcar)).toBeLessThan(0.3);
    expect(biasMnar).toBeLessThan(-1);
  });
  it('MAR: sprawca zdradza mechanizm (driverByMissingness)', () => {
    const r = applyMissingAtRandom(frame, hardware, 0.3, -2, new Rng(4));
    const d = driverByMissingness(hardware, r.observed);
    expect(d.meanWhenMissing).toBeLessThan(d.meanWhenObserved);
    expect(d.observedCount + d.missingCount).toBe(hardware.length);
  });
  it('maska i wzorce braków', () => {
    expect(Array.from(observedMask([1, NaN, Infinity, 0]))).toEqual([1, 0, 0, 1]);
    const p = missingPatterns([[1, NaN, 3, NaN], [1, 2, NaN, NaN]]);
    expect(p[0]).toEqual({ pattern: '✓✓', count: 1, share: 0.25 });
    expect(p.map((r) => r.count).reduce((a, b) => a + b, 0)).toBe(4);
    expect(missingPatterns([])).toEqual([]);
  });
});

describe('pełne wiersze i przedziały', () => {
  it('naiveMeanInterval = scipy t; pomija NaN; n = 1 i puste', () => {
    const r = naiveMeanInterval(target);
    const e = fx.naiveInterval;
    expect(r.n).toBe(e.n);
    close(r.mean, e.mean);
    close(r.sd, e.sd);
    close(r.lower, e.lower);
    close(r.upper, e.upper);
    expect(Number.isNaN(naiveMeanInterval([5]).lower)).toBe(true);
    expect(Number.isNaN(naiveMeanInterval([]).mean)).toBe(true);
  });
  it('completeCaseComparison: obciążenie względem prawdy', () => {
    const r = completeCaseComparison(frame, mask);
    close(r.completeCase.mean, fx.naiveInterval.mean);
    close(r.truth.mean, meanOf(frame));
    close(r.bias, fx.naiveInterval.mean - meanOf(frame));
    const all = completeCaseComparison(frame, frame.map(() => 1));
    close(all.bias, 0, 0, 1e-12);
    expect(all.coversTruth).toBe(true);
  });
});

describe('uzupełnianie', () => {
  it('meanImputation: wstawia średnią, zaniża rozrzut, przedział za wąski', () => {
    const r = meanImputation(target);
    close(r.fillValue, fx.meanFill);
    expect(r.fillCount).toBe(mask.filter((m) => m === 0).length);
    const ci = naiveMeanInterval(r.values, 0.9);
    close(ci.mean, fx.meanFilledInterval90.mean);
    close(ci.lower, fx.meanFilledInterval90.lower);
    expect(ci.sd).toBeLessThan(naiveMeanInterval(target).sd);
    expect(() => meanImputation([NaN, NaN])).toThrow();
    expect(meanImputation([1, 2]).fillCount).toBe(0);
  });
  it('regressionImputation = numpy lstsq', () => {
    const r = regressionImputation(target, [hardware, session]);
    r.coefficients.forEach((c, i) => close(c, fx.regression.coefficients[i], 1e-9));
    close(r.residualSd, fx.regression.residualSd, 1e-9);
    r.values.forEach((v, i) => close(v, fx.regression.filled[i], 1e-9));
    expect(r.stochastic).toBe(false);
    expect(() => regressionImputation([NaN, 1, 2, 3], [[NaN, 1, 2, 3]])).toThrow();
  });
  it('z losowym składnikiem: rozrzut wstawionych reszt ≈ odchylenie reszt; powtarzalne', () => {
    const a = stochasticRegressionImputation(target, [hardware, session], new Rng(7));
    const b = stochasticRegressionImputation(target, [hardware, session], new Rng(7));
    expect(Array.from(a.values)).toEqual(Array.from(b.values));
    const det = regressionImputation(target, [hardware, session]).values;
    const noise: number[] = [];
    a.values.forEach((v, i) => { if (a.imputed[i]) noise.push(v - det[i]); });
    const sd = Math.sqrt(noise.reduce((s, v) => s + v * v, 0) / noise.length);
    expect(sd / a.residualSd).toBeGreaterThan(0.7);
    expect(sd / a.residualSd).toBeLessThan(1.3);
  });
  it('rubinPool = wzory Rubina i Barnarda–Rubina', () => {
    const e = fx.rubin;
    const r = rubinPool(e.estimates, e.variances);
    close(r.estimate, e.estimate);
    close(r.within, e.within);
    close(r.between, e.between);
    close(r.total, e.total);
    close(r.relativeIncrease, e.r);
    close(r.df, e.df);
    close(r.fractionMissingInfo, e.fmi);
    close(r.lower, e.lower, 1e-10);
    close(r.upper, e.upper, 1e-10);
    const br = rubinPool(e.estimates, e.variances, { dfComplete: e.dfc });
    close(br.df, e.dfBR);
    close(br.fractionMissingInfo, e.fmiBR);
    close(br.lower, e.lowerBR, 1e-10);
    // brak rozrzutu między wersjami → df = ∞ (przedział z) albo dfComplete
    const same = rubinPool([3, 3, 3], [0.04, 0.04, 0.04]);
    expect(same.df).toBe(Infinity);
    close(same.lower, 3 - 1.959963984540054 * 0.2, 1e-12);
    expect(rubinPool([3, 3], [1, 1], { dfComplete: 10 }).df).toBe(10);
    expect(() => rubinPool([1], [1])).toThrow();
  });
  it('multipleImputation: powtarzalne, szerszy przedział niż jedno uzupełnienie, bez braków B = 0', () => {
    const a = multipleImputation(target, [hardware, session], 20, new Rng(8));
    const b = multipleImputation(target, [hardware, session], 20, new Rng(8));
    expect(Array.from(a.estimates)).toEqual(Array.from(b.estimates));
    expect(a.pooled.between).toBeGreaterThan(0);
    expect(a.pooled.total).toBeGreaterThan(a.pooled.within);
    const single = naiveMeanInterval(regressionImputation(target, [hardware, session]).values);
    expect(a.pooled.upper - a.pooled.lower).toBeGreaterThan(single.upper - single.lower);
    // prawda leży w przedziale (dane MCAR, model poprawny)
    const truth = meanOf(frame);
    expect(a.pooled.lower).toBeLessThan(truth);
    expect(a.pooled.upper).toBeGreaterThan(truth);
    a.datasets.forEach((d) => d.forEach((v, i) => { if (!a.imputed[i]) expect(v).toBe(target[i]); }));
    const full = multipleImputation(frame, [hardware], 3, new Rng(1));
    expect(full.pooled.between).toBe(0);
    expect(() => multipleImputation(target, [hardware], 1, new Rng(1))).toThrow();
  });
  it('ważenie odwrotnością szansy obserwacji = IRLS w numpy', () => {
    const chances = observationChances(mask, [hardware]);
    chances.forEach((c, i) => close(c, fx.ipw.chances[i], 1e-7));
    const r = inverseProbabilityWeightedMean(frame, mask, chances);
    close(r.mean, fx.ipw.mean, 1e-8);
    close(r.effectiveSize, fx.ipw.effectiveSize, 1e-7);
    close(r.naiveMean, fx.ipw.naiveMean);
    const eq = inverseProbabilityWeightedMean([1, 2, 3], [1, 1, 0], [0.5, 0.5, 0.5]);
    close(eq.mean, 1.5);
    close(eq.effectiveSize, 2);
    expect(() => inverseProbabilityWeightedMean([1], [1], [0])).toThrow();
  });
  it('ważenie naprawia MAR (średnio z kilkunastu ziaren)', () => {
    let naiveBias = 0;
    let ipwBias = 0;
    const truth = meanOf(frame);
    for (let s = 0; s < 12; s++) {
      const r = applyMissingAtRandom(frame, hardware, 0.4, -2, new Rng(100 + s));
      const w = inverseProbabilityWeightedMean(frame, r.observed, observationChances(r.observed, [hardware]));
      naiveBias += (w.naiveMean - truth) / 12;
      ipwBias += (w.mean - truth) / 12;
    }
    expect(Math.abs(ipwBias)).toBeLessThan(Math.abs(naiveBias) / 2);
  });
  it('analiza wrażliwości: przesunięcie o delta przesuwa wynik o delta × odsetek braków', () => {
    const shifted = shiftImputed([1, 2, 3], [0, 1, 1], 10);
    expect(Array.from(shifted)).toEqual([1, 12, 13]);
    const mi = multipleImputation(target, [hardware, session], 5, new Rng(9));
    const rows = deltaSensitivity(mi.datasets, mi.imputed, [0, 2, 5]);
    const missingShare = mi.imputed.reduce((s, v) => s + v, 0) / mi.imputed.length;
    close(rows[0].pooled.estimate, mi.pooled.estimate, 1e-12);
    close(rows[2].pooled.estimate - rows[0].pooled.estimate, 5 * missingShare, 1e-10);
    expect(() => deltaSensitivity([mi.datasets[0]], mi.imputed, [0])).toThrow();
  });
});
