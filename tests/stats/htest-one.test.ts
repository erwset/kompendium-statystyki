import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/htest.json';
import { Rng } from '../../src/stats/rng';
import {
  binomialTest, mcNemarTest, oneSampleTTest, pairedPermutationTest, pairedSignTest, pairedTTest, pairedWilcoxon, poissonRateTest, proportionZTest,
  signFlipTest, signTest, varianceChiSquareTest, wilcoxonExactCounts, wilcoxonSignedRank, zTest,
} from '../../src/stats/htest-one';
import type { Alternative } from '../../src/stats/htest-core';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = fixtureJson as any;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  if (!Number.isFinite(e)) return void expect(actual).toBe(e);
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}
const data: Record<string, number[]> = { small: [12.1, 9.8, 11.4, 10.2, 13.5, 8.9, 10.7], ties: [3, 5, 5, 6, 7, 7, 7, 9, 10, 12] };

describe('A. jedna próba', () => {
  it('t dla jednej próby = scipy.ttest_1samp (miara, p, przedział)', () => {
    for (const c of fx.one.t) {
      if (!data[c.data]) continue;
      const r = oneSampleTTest(data[c.data], c.ref, c.alt as Alternative);
      close(r.statistic, c.t);
      close(r.pValue, c.p, 1e-9, 1e-14);
      close(r.df!, c.df);
      close(r.ci!.lower, c.lo);
      close(r.ci!.upper, c.hi);
      expect(r.steps.map((s) => s.key)).toContain('standardError');
    }
  });

  it('z (znane odchylenie)', () => {
    for (const c of fx.one.z) {
      if (!data[c.data]) continue;
      close(zTest(data[c.data], c.ref, c.sigma).statistic, c.z);
      close(zTest(data[c.data], c.ref, c.sigma).pValue, c.p);
      close(zTest(data[c.data], c.ref, c.sigma, 'greater').pValue, c.pGreater);
    }
  });

  it('test znaków = binomtest na liczbie wartości powyżej normy', () => {
    for (const c of fx.one.sign) {
      if (!data[c.data]) continue;
      const r = signTest(data[c.data], c.ref, c.alt as Alternative);
      expect(r.statistic).toBe(c.above);
      close(r.pValue, c.p, 1e-10);
    }
  });

  it('chi² dla wariancji', () => {
    for (const c of fx.one.variance) {
      if (!data[c.data]) continue;
      const r = varianceChiSquareTest(data[c.data], c.sigma0);
      close(r.statistic, c.stat);
      close(r.pValue, c.pTwo, 1e-9, 1e-15);
      close(varianceChiSquareTest(data[c.data], c.sigma0, 'greater').pValue, c.pGreater, 1e-9, 1e-15);
      close(r.ci!.lower, c.lo, 1e-8);
      close(r.ci!.upper, c.hi, 1e-8);
    }
  });

  it('Wilcoxon: dokładny i asymptotyczny (z poprawką na remisy i zera) = scipy.wilcoxon', () => {
    for (const c of fx.one.wilcoxon) {
      const r = wilcoxonSignedRank(data[c.data], c.ref, { alternative: c.alt, method: c.method, correction: c.correction ?? false });
      close(r.statistic, c.wPlus);
      close(r.pValue, c.p, 1e-9, 1e-14);
      expect(r.method).toBe(c.method);
    }
  });

  it('Wilcoxon: rozkład dokładny sumuje się do 2^n i jest symetryczny', () => {
    const counts = wilcoxonExactCounts(10);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1024);
    for (let w = 0; w < counts.length; w++) expect(counts[w]).toBe(counts[counts.length - 1 - w]);
  });

  it('dwumianowy = scipy.binomtest (p i przedział Cloppera–Pearsona), także p0 skrajne', () => {
    for (const c of fx.one.binomial) {
      const r = binomialTest(c.k, c.n, c.p0, c.alt as Alternative);
      close(r.pValue, c.p, 1e-9, 1e-14);
      // przy 0 albo n sukcesach scipy daje granicę jednostronną (całe alfa po jednej stronie); estimate.ts — α/2 jak w pozostałych
      if (c.k === 0 || c.k === c.n || c.alt !== 'two-sided') continue; // scipy daje przedział jednostronny dla testu jednostronnego
      close(r.ci!.lower, c.lo, 1e-8, 1e-12);
      close(r.ci!.upper, c.hi, 1e-8, 1e-12);
    }
    expect(binomialTest(0, 5, 0).pValue).toBe(1);
    expect(binomialTest(1, 5, 0).pValue).toBe(0);
    expect(binomialTest(5, 5, 1).pValue).toBe(1);
    expect(() => binomialTest(6, 5)).toThrow();
  });

  it('z dla odsetka: z² = chi² zgodności', () => {
    for (const c of fx.one.proportionZ) {
      const r = proportionZTest(c.k, c.n, c.p0);
      close(r.statistic, c.z);
      close(r.pValue, c.p, 1e-9, 1e-15);
      close(r.pValue, c.chi2p, 1e-8, 1e-15);
    }
    expect(proportionZTest(1, 10, 0.5).warnings.length).toBeGreaterThan(0);
  });

  it('tempo Poissona: dokładne ogony i dwustronne „mniej prawdopodobne"', () => {
    for (const c of fx.one.poisson) {
      close(poissonRateTest(c.k, c.exposure, c.rate).pValue, c.pTwo, 1e-8, 1e-14);
      close(poissonRateTest(c.k, c.exposure, c.rate, 'less').pValue, c.pLess, 1e-9, 1e-15);
      close(poissonRateTest(c.k, c.exposure, c.rate, 'greater').pValue, c.pGreater, 1e-9, 1e-15);
    }
  });

  it('przypadki brzegowe: puste dane i n = 1 dają NaN z ostrzeżeniem', () => {
    const r = oneSampleTTest([5]);
    expect(r.pValue).toBeNaN();
    expect(r.warnings.length).toBe(1);
    expect(zTest([], 0, 1).pValue).toBeNaN();
    expect(signTest([3, 3, 3], 3).pValue).toBeNaN();
    expect(wilcoxonSignedRank([2, 2], 2).pValue).toBeNaN();
    expect(() => oneSampleTTest([1, NaN])).toThrow();
    expect(() => oneSampleTTest([1, 2], 0, 'wrong' as Alternative)).toThrow();
  });
});

describe('C. pary', () => {
  const { before, after } = fx.one.paired;
  it('t dla par = ttest_rel(after, before)', () => {
    for (const c of fx.one.pairedT) {
      const r = pairedTTest(before, after, c.alt);
      close(r.statistic, c.t);
      close(r.pValue, c.p, 1e-9, 1e-15);
    }
    expect(() => pairedTTest([1, 2], [1])).toThrow();
  });

  it('odwracanie znaków (dokładne) = scipy.permutation_test(samples)', () => {
    const d = fx.one.signFlip.diffs as number[];
    close(signFlipTest(d).pValue, fx.one.signFlip.pTwo, 1e-12);
    close(signFlipTest(d, { alternative: 'greater' }).pValue, fx.one.signFlip.pGreater, 1e-12);
    const b = d.map(() => 0);
    close(pairedPermutationTest(b, d, { exact: true }).pValue, fx.one.signFlip.pTwo, 1e-12);
  });

  it('odwracanie znaków (losowe): powtarzalne z ziarnem i bliskie dokładnemu', () => {
    const d = fx.one.signFlip.diffs as number[];
    const r1 = signFlipTest(d, { rng: new Rng(5), resamples: 4000 });
    const r2 = signFlipTest(d, { rng: new Rng(5), resamples: 4000 });
    expect(r1.pValue).toBe(r2.pValue);
    expect(Math.abs(r1.pValue - N(fx.one.signFlip.pTwo))).toBeLessThan(0.02);
    expect(() => signFlipTest(d, { exact: false })).toThrow();
  });

  it('Wilcoxon i znaków dla par działają na różnicach po − przed', () => {
    const w = pairedWilcoxon(before, after);
    const direct = wilcoxonSignedRank(after.map((v: number, i: number) => v - before[i]));
    expect(w.pValue).toBe(direct.pValue);
    expect(pairedSignTest(before, after).test).toBe('sign-paired');
  });

  it('McNemar: dokładny i chi² z poprawką (jak statsmodels)', () => {
    for (const c of fx.one.mcnemar) {
      close(mcNemarTest(c.table).pValue, c.pExact, 1e-10, 1e-15);
      const r = mcNemarTest(c.table, { exact: false });
      const [[, b], [cc]] = c.table;
      if (b === cc) {
        // ODSTĘPSTWO: statsmodels liczy (|b − c| − 1)² = 1 także przy b = c; u nas poprawka nie schodzi poniżej zera → chi² = 0, p = 1
        expect(r.statistic).toBe(0);
        expect(r.pValue).toBe(1);
        continue;
      }
      close(r.statistic, c.chi2);
      close(r.pValue, c.pChi2, 1e-9, 1e-15);
    }
    expect(mcNemarTest([[5, 0], [0, 5]]).pValue).toBeNaN();
  });
});

describe('własności', () => {
  it('przy braku efektu wartości p z testu t są ≈ jednostajne (5% poniżej 0,05)', () => {
    const rng = new Rng(11);
    let hits = 0;
    const sims = 2000;
    for (let s = 0; s < sims; s++) {
      const xs = Array.from({ length: 12 }, () => rng.normal());
      if (oneSampleTTest(xs).pValue < 0.05) hits++;
    }
    expect(Math.abs(hits / sims - 0.05)).toBeLessThan(0.015);
  });

  it('jednostronne wartości p sumują się do 1 (+ szansa remisu) w teście dwumianowym', () => {
    const lo = binomialTest(7, 20, 0.3, 'less').pValue;
    const hi = binomialTest(7, 20, 0.3, 'greater').pValue;
    const at = binomialTest(7, 20, 0.3, 'less').pValue - binomialTest(6, 20, 0.3, 'less').pValue;
    expect(lo + hi - at).toBeCloseTo(1, 12);
  });
});
