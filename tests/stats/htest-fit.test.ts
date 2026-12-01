import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/htest.json';
import { Rng } from '../../src/stats/rng';
import { normalCdf } from '../../src/stats/prob';
import {
  andersonDarlingNormal, chiSquareGoodnessOfFit, chiSquareGoodnessOfFitMonteCarlo, kolmogorovExactCdf, ksOneSample, lillieforsTest, shapiroWilk,
  smirnovOneSidedSf,
} from '../../src/stats/htest-fit';
import { kolmogorovSf } from '../../src/stats/htest-core';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = fixtureJson as any;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}

describe('E. zgodność z rozkładem', () => {
  it('chi² zgodności = scipy.chisquare (z udziałami i ddof)', () => {
    for (const c of fx.fit.chi2) {
      const r = chiSquareGoodnessOfFit(c.obs, c.exp ?? undefined, c.ddof);
      close(r.statistic, c.stat);
      close(r.pValue, c.p, 1e-9, 1e-15);
    }
    const mc = chiSquareGoodnessOfFitMonteCarlo([18, 25, 22, 15, 20], undefined, { rng: new Rng(1), resamples: 3000 });
    expect(Math.abs(mc.pValue - N(fx.fit.chi2[0].p))).toBeLessThan(0.03);
    expect(chiSquareGoodnessOfFit([5]).pValue).toBeNaN();
  });

  it('dokładne rozkłady KS = mpmath (MTW, 40 cyfr) / scipy.kstwo.cdf i scipy.ksone.sf', () => {
    for (const c of fx.fit.kstwo) {
      close(kolmogorovExactCdf(c.n, c.d), c.cdfMp, 1e-10, 1e-13);
      close(kolmogorovExactCdf(c.n, c.d), c.cdf, 0, 2e-7); // scipy.kstwo przy n = 400 gubi ok. 1e-7
    }
    for (const c of fx.fit.ksone) close(smirnovOneSidedSf(c.n, c.d), c.sf, 1e-9, 1e-14);
  });

  it('KS dla jednej próby = scipy.ks_1samp (exact i asymp)', () => {
    for (const c of fx.fit.ks) {
      const cdf = (x: number) => normalCdf(x, c.loc, c.scale);
      const ex = ksOneSample(c.x, cdf, { alternative: c.alt, method: 'exact' });
      close(ex.statistic, c.D, 1e-9);
      close(ex.pValue, c.pExact, 1e-7, 1e-12);
      const as = ksOneSample(c.x, cdf, { alternative: c.alt, method: 'asymptotic' });
      if (c.alt === 'two-sided') close(as.pValue, kolmogorovSf(Math.sqrt(c.x.length) * c.D), 1e-9);
      else close(as.pValue, Math.exp(-2 * c.x.length * N(c.D) ** 2), 1e-9);
    }
  });

  it('Anderson–Darling: statystyka i wartości krytyczne = scipy.anderson; p ze wzorów D’Agostino–Stephensa', () => {
    for (const c of fx.fit.anderson) {
      const r = andersonDarlingNormal(c.x);
      close(r.statistic, c.A2, 1e-9);
      close(r.pValue, c.p, 1e-8);
      (r.details!.criticalValues as number[]).forEach((v, i) => close(v, c.crit[i], 1e-12));
    }
  });

  it('Shapiro–Wilk = scipy.shapiro (n od 3 do 400)', () => {
    for (const c of fx.fit.shapiro) {
      const r = shapiroWilk(c.x);
      close(r.statistic, c.W, 2e-6);
      close(r.pValue, c.p, 2e-4, 1e-10);
    }
    expect(shapiroWilk([1, 2]).pValue).toBeNaN();
    expect(shapiroWilk([3, 3, 3, 3]).pValue).toBeNaN();
  });

  it('Lilliefors: D, przybliżenie Dallala–Wilkinsona i wersja z symulacji bliska scipy.goodness_of_fit', () => {
    for (const c of fx.fit.lilliefors) {
      const r = lillieforsTest(c.x);
      close(r.statistic, c.D, 1e-10);
      close(r.pValue, c.pDW, 1e-9);
    }
    const c0 = fx.fit.lilliefors[1];
    const mc = lillieforsTest(c0.x, { rng: new Rng(2), resamples: 1500 });
    expect(Math.abs(mc.pValue - N(c0.pMC))).toBeLessThan(0.04);
  });

  it('własność: dla danych z rozkładu normalnego KS rzadko odrzuca (≈ 5% przy α = 0,05)', () => {
    const rng = new Rng(9);
    let hits = 0;
    for (let s = 0; s < 300; s++) {
      const xs = Array.from({ length: 30 }, () => rng.normal());
      if (ksOneSample(xs, (x) => normalCdf(x)).pValue < 0.05) hits++;
    }
    expect(hits / 300).toBeLessThan(0.1);
    expect(hits / 300).toBeGreaterThan(0.01);
  });
});
