import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  eggerTest, fixedEffectMeta, forestPlotData, funnelPlotData, heterogeneity, inverseVarianceWeights, randomEffectsMeta,
  rosenthalFailSafeN, simulateFileDrawer,
} from '../../src/stats/meta';
import { estimateNormalPrior } from '../../src/stats/shrink';
import fixtureJson from '../fixtures/experiments.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).meta;

function close(actual: number, expected: number, rel = 1e-9, abs = 1e-12): void {
  const tol = Math.max(abs, rel * Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`oczekiwano ${expected}, jest ${actual} (tolerancja ${tol})`);
}
function closeAll(actual: ArrayLike<number>, expected: number[], rel = 1e-9): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel);
}

describe('metaanaliza względem numpy/scipy', () => {
  for (const name of ['heterogeneous', 'homogeneous'] as const) {
    const c = fx[name];
    it(`efekt stały i niejednorodność (${name})`, () => {
      const r = fixedEffectMeta(c.effects, c.ses);
      close(r.estimate, c.fixed.estimate);
      close(r.standardError, c.fixed.se);
      close(r.lower, c.fixed.lower);
      close(r.upper, c.fixed.upper);
      close(r.z, c.fixed.z);
      close(r.pValue, c.fixed.p, 1e-7);
      closeAll(r.weightPercent, c.fixed.weightPercent);
      close(r.heterogeneity.q, c.q);
      expect(r.heterogeneity.df).toBe(c.df);
      close(r.heterogeneity.pValue, c.pQ, 1e-7);
      close(r.heterogeneity.iSquared, c.i2, 1e-9, 1e-12);
      close(r.heterogeneity.hSquared, c.h2);
    });
    it(`efekty losowe DerSimonian–Laird (${name})`, () => {
      const r = randomEffectsMeta(c.effects, c.ses);
      close(r.tau2, c.random.tau2, 1e-9, 1e-14);
      close(r.estimate, c.random.estimate);
      close(r.standardError, c.random.se);
      close(r.lower, c.random.lower);
      close(r.upper, c.random.upper);
      close(r.pValue, c.random.p, 1e-7, 1e-15);
      close(r.predictionLower, c.random.predLower, 1e-8);
      close(r.predictionUpper, c.random.predUpper, 1e-8);
      closeAll(r.weightPercent, c.random.weightPercent);
      // ten sam τ² co w shrink.estimateNormalPrior('moments')
      close(r.tau2, estimateNormalPrior(c.effects, c.ses, 'moments').variance, 1e-12, 1e-15);
    });
    it(`test Eggera (${name})`, () => {
      const r = eggerTest(c.effects, c.ses);
      close(r.intercept, c.egger.intercept, 1e-8);
      close(r.interceptSe, c.egger.se, 1e-8);
      close(r.slope, c.egger.slope, 1e-8);
      close(r.t, c.egger.t, 1e-8);
      close(r.pValue, c.egger.p, 1e-7);
      close(r.lower, c.egger.lower, 1e-8);
      close(r.upper, c.egger.upper, 1e-8);
      expect(r.df).toBe(c.effects.length - 2);
    });
  }

  it('liczba z szuflady Rosenthala', () => {
    close(rosenthalFailSafeN(fx.rosenthal.zs).failSafeN, fx.rosenthal.failSafeN, 1e-9);
    expect(rosenthalFailSafeN([0.1, -0.2]).failSafeN).toBe(0);
  });
});

describe('metaanaliza: własności i przypadki brzegowe', () => {
  it('jeden test: wynik = ten test, Q = 0, brak przedziału predykcji', () => {
    const f = fixedEffectMeta([1.3], [0.4]);
    close(f.estimate, 1.3);
    close(f.standardError, 0.4);
    expect(f.heterogeneity.q).toBeCloseTo(0, 12);
    expect(f.heterogeneity.iSquared).toBe(0);
    const r = randomEffectsMeta([1.3], [0.4]);
    expect(r.tau2).toBe(0);
    expect(Number.isNaN(r.predictionLower)).toBe(true);
  });
  it('identyczne efekty: τ² = 0, model losowy = stały', () => {
    const f = fixedEffectMeta([2, 2, 2, 2], [0.1, 0.3, 0.2, 0.5]);
    const r = randomEffectsMeta([2, 2, 2, 2], [0.1, 0.3, 0.2, 0.5]);
    expect(r.tau2).toBe(0);
    close(r.estimate, f.estimate);
    close(r.standardError, f.standardError);
  });
  it('wagi: τ² wyrównuje udziały testów', () => {
    const ses = [0.1, 1];
    const w0 = inverseVarianceWeights(ses, 0);
    const w1 = inverseVarianceWeights(ses, 1);
    expect(w0[0] / w0[1]).toBeGreaterThan(w1[0] / w1[1]);
    expect(() => inverseVarianceWeights(ses, -1)).toThrow();
  });
  it('model losowy ma szerszy przedział niż stały przy niejednorodności', () => {
    const c = fx.heterogeneous;
    const f = fixedEffectMeta(c.effects, c.ses);
    const r = randomEffectsMeta(c.effects, c.ses);
    expect(r.upper - r.lower).toBeGreaterThan(f.upper - f.lower);
    expect(r.predictionUpper - r.predictionLower).toBeGreaterThan(r.upper - r.lower);
  });
  it('złe dane wejściowe', () => {
    expect(() => fixedEffectMeta([], [])).toThrow();
    expect(() => fixedEffectMeta([1, 2], [0.1])).toThrow();
    expect(() => fixedEffectMeta([1], [0])).toThrow();
    expect(() => eggerTest([1, 2], [0.1, 0.2])).toThrow();
    expect(() => heterogeneity([NaN], [1])).toThrow();
  });
  it('dane do wykresu lasu i lejka', () => {
    const c = fx.heterogeneous;
    const forest = forestPlotData(c.effects, c.ses, ['a', 'b', 'c', 'd', 'e', 'f']);
    expect(forest.rows.length).toBe(6);
    expect(forest.rows[0].label).toBe('a');
    close(forest.rows.reduce((s, r) => s + r.weightFixed, 0), 100);
    close(forest.rows.reduce((s, r) => s + r.weightRandom, 0), 100);
    close(forest.fixed.estimate, c.fixed.estimate);
    close(forest.random.estimate, c.random.estimate);
    const funnel = funnelPlotData(c.effects, c.ses);
    close(funnel.center, c.fixed.estimate);
    expect(funnel.lines[0].lower).toBe(funnel.center);
    expect(funnel.lines[funnel.lines.length - 1].standardError).toBeGreaterThan(Math.max(...c.ses));
  });
});

describe('symulacja szuflady', () => {
  it('jest powtarzalna i zawyża efekt z opublikowanych', () => {
    const cfg = { studies: 60, trueEffect: 0.1, minPerGroup: 20, maxPerGroup: 200 };
    const a = simulateFileDrawer(cfg, new Rng(7));
    const b = simulateFileDrawer(cfg, new Rng(7));
    expect(Array.from(a.effects)).toEqual(Array.from(b.effects));
    expect(a.publishedCount).toBeGreaterThan(2);
    // wszyscy razem ≈ prawda (w granicach 3 błędów), opublikowani zawyżają
    expect(Math.abs(a.allMeta.estimate - 0.1)).toBeLessThan(3 * a.allMeta.standardError);
    expect(a.inflation).toBeGreaterThan(0);
    expect(a.egger).not.toBeNull();
  });
  it('bez selekcji (publikuj wszystko) nie ma zawyżenia ponad szum', () => {
    const r = simulateFileDrawer({ studies: 80, publishNonSignificant: 1 }, new Rng(11));
    expect(r.publishedCount).toBe(80);
    close(r.publishedMeta!.estimate, r.allMeta.estimate);
  });
  it('przy kilku ziarnach wyraz wolny Eggera po selekcji jest średnio większy niż bez selekcji', () => {
    let selected = 0, all = 0;
    for (let s = 0; s < 10; s++) {
      const sel = simulateFileDrawer({ studies: 120, trueEffect: 0.1, publishNonSignificant: 0.1 }, new Rng(100 + s));
      const full = simulateFileDrawer({ studies: 120, trueEffect: 0.1, publishNonSignificant: 1 }, new Rng(100 + s));
      selected += sel.egger!.intercept / 10;
      all += full.egger!.intercept / 10;
    }
    expect(selected).toBeGreaterThan(all + 0.5);
  });
  it('złe ustawienia', () => {
    expect(() => simulateFileDrawer({ studies: 0 }, new Rng(1))).toThrow();
    expect(() => simulateFileDrawer({ minPerGroup: 50, maxPerGroup: 10 }, new Rng(1))).toThrow();
  });
});
