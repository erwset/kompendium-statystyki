import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/htest.json';
import { Rng } from '../../src/stats/rng';
import { mean } from '../../src/stats/describe';
import {
  brunnerMunzel, fTestVariances, hodgesLehmannShift, ksTwoSample, mannWhitneyExactCounts, mannWhitneyU, percentileDiffTest, poissonRatioTest,
  studentTTest, twoSampleBootstrap, twoSamplePermutation, welchTTest,
} from '../../src/stats/htest-two';
import {
  chiSquareIndependence, cochranArmitageTrend, contingencyPermutationTest, fisherExact, moodMedianTest, twoProportionZTest,
} from '../../src/stats/htest-tables';
import { cohensD, cramersV, hedgesG, oddsRatio, probabilityOfSuperiority, relativeRisk } from '../../src/stats/htest-effect';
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
const a: number[] = fx.two.a;
const b: number[] = fx.two.b;

describe('B. testy t i wielkości efektu', () => {
  it('Welch i Student = scipy.ttest_ind(b, a)', () => {
    for (const c of fx.two.t) {
      const r = (c.equalVar ? studentTTest : welchTTest)(a, b, c.alt as Alternative);
      close(r.statistic, c.t);
      close(r.pValue, c.p, 1e-9, 1e-15);
      close(r.df!, c.df);
      close(r.ci!.lower, c.lo);
      close(r.ci!.upper, c.hi);
    }
  });

  it('d Cohena, g Hedgesa, szansa przewyższenia, Hodges–Lehmann', () => {
    const e = fx.two.effects;
    const d = cohensD(a, b);
    close(d.value, e.d);
    close(d.upper! - d.value, 1.959963984540054 * e.dSe, 1e-9);
    close(hedgesG(a, b).value, e.g);
    close(probabilityOfSuperiority(a, b).value, e.ps);
    close(hodgesLehmannShift(a, b), e.hl);
  });

  it('za mało danych → NaN z ostrzeżeniem', () => {
    expect(welchTTest([1], [1, 2]).pValue).toBeNaN();
    expect(mannWhitneyU([], [1]).pValue).toBeNaN();
    expect(ksTwoSample([1, 2], []).pValue).toBeNaN();
  });
});

describe('B. testy rangowe i rozkładów', () => {
  it('Mann–Whitney = scipy.mannwhitneyu(b, a): dokładny i asymptotyczny z remisami', () => {
    for (const c of fx.two.mwu) {
      const r = mannWhitneyU(c.a, c.b, { alternative: c.alt, method: c.method });
      close(r.statistic, c.U);
      close(r.pValue, c.p, 1e-9, 1e-14);
    }
  });

  it('rozkład dokładny U sumuje się do C(m + n, m) i jest symetryczny', () => {
    const counts = mannWhitneyExactCounts(4, 6);
    expect(counts.reduce((x, y) => x + y, 0)).toBe(210);
    for (let u = 0; u < counts.length; u++) expect(counts[u]).toBe(counts[counts.length - 1 - u]);
  });

  it('Brunner–Munzel: miara = scipy(a, b), nasze greater = scipy less', () => {
    for (const c of fx.two.bm) {
      const r = brunnerMunzel(c.a, c.b, c.alt as Alternative);
      close(r.statistic, c.W, 1e-9);
      close(r.pValue, c.p, 1e-8, 1e-14);
    }
  });

  it('KS dla dwóch prób: dokładnie i asymptotycznie', () => {
    for (const c of fx.two.ks) {
      const exact = ksTwoSample(c.a, c.b, { alternative: c.alt, method: 'exact' });
      close(exact.statistic, c.D, 1e-12);
      close(exact.pValue, c.pExact, 1e-7, 1e-12);
      const asym = ksTwoSample(c.a, c.b, { alternative: c.alt, method: 'asymptotic' });
      if (c.alt === 'two-sided') close(asym.pValue, c.pKolmogorov, 1e-9, 1e-12);
      else close(asym.pValue, c.pAsymp, 1e-9, 1e-12);
    }
  });

  it('F dla wariancji i iloraz temp Poissona', () => {
    for (const c of fx.two.f) {
      const r = fTestVariances(a, b, c.alt as Alternative);
      close(r.statistic, c.F);
      close(r.pValue, c.p, 1e-9, 1e-15);
      close(r.ci!.lower, c.lo, 1e-8);
      close(r.ci!.upper, c.hi, 1e-8);
    }
    for (const c of fx.two.poissonRatio) close(poissonRatioTest(c.eA, c.xA, c.eB, c.xB, c.alt).pValue, c.p, 1e-9, 1e-14);
    expect(poissonRatioTest(0, 1, 0, 1).pValue).toBeNaN();
  });
});

describe('B. symulacyjne odpowiedniki', () => {
  it('permutacyjny i bootstrap: powtarzalne, zgodne kierunkiem z testem t', () => {
    const p1 = twoSamplePermutation(a, b, { rng: new Rng(1), resamples: 2000 });
    const p2 = twoSamplePermutation(a, b, { rng: new Rng(1), resamples: 2000 });
    expect(p1.pValue).toBe(p2.pValue);
    expect(p1.statistic).toBeCloseTo(mean(b) - mean(a), 12);
    const welch = welchTTest(a, b);
    expect(Math.abs(p1.pValue - welch.pValue)).toBeLessThan(0.05);
    const boot = twoSampleBootstrap(a, b, mean, { rng: new Rng(2), resamples: 2000 });
    expect(boot.estimate).toBeCloseTo(mean(b) - mean(a), 12);
    // przedział bootstrapowy podobny do przedziału Welcha (w granicach błędu symulacji)
    expect(Math.abs(boot.lower - welch.ci!.lower)).toBeLessThan(0.35);
    expect(Math.abs(boot.upper - welch.ci!.upper)).toBeLessThan(0.35);
  });

  it('test percentyli zwraca przedział i wartość p', () => {
    const r = percentileDiffTest(a, b, 90, { rng: new Rng(3), resamples: 1000 });
    expect(r.ci!.lower).toBeLessThanOrEqual(r.estimate!);
    expect(r.ci!.upper).toBeGreaterThanOrEqual(r.estimate!);
    expect(r.pValue).toBeGreaterThan(0);
    expect(r.warnings.length).toBe(1); // w ogonie p90 przy 15 wartościach — mniej niż 10 obserwacji
  });
});

describe('tabele', () => {
  it('dwa odsetki: z² = chi² bez poprawki; ryzyko względne = scipy.relative_risk', () => {
    for (const c of fx.tables.twoProp) {
      const r = twoProportionZTest(c.kA, c.nA, c.kB, c.nB);
      close(r.statistic, c.z);
      close(r.statistic ** 2, c.z2, 1e-9);
      close(r.pValue, c.p, 1e-8, 1e-15);
    }
    for (const c of fx.tables.rr) {
      const rr = relativeRisk(c.kA, c.nA, c.kB, c.nB);
      close(rr.value, c.rr);
      close(rr.lower!, c.lo, 1e-9);
      close(rr.upper!, c.hi, 1e-9);
    }
  });

  it('chi² niezależności = scipy.chi2_contingency (z Yatesem i bez), V Craméra', () => {
    for (const c of fx.tables.chi2) {
      const r = chiSquareIndependence(c.table, { correction: c.correction });
      close(r.statistic, c.stat, 1e-10, 1e-13);
      close(r.pValue, c.p, 1e-9, 1e-15);
      expect(r.df).toBe(c.df);
      (r.details!.expected as number[][]).flat().forEach((v, i) => close(v, c.expected[i]));
    }
    for (const c of fx.tables.cramer) close(cramersV(c.table).value, c.v, 1e-10);
    expect(chiSquareIndependence([[0, 0], [3, 4]]).pValue).toBeNaN();
    expect(chiSquareIndependence([[1, 2], [3, 1]]).warnings.length).toBe(1);
  });

  it('Fisher = scipy.fisher_exact; iloraz szans z przedziałem = scipy.odds_ratio(sample)', () => {
    for (const c of fx.tables.fisher) {
      const r = fisherExact(c.table, c.alt as Alternative);
      close(r.statistic, c.or);
      close(r.pValue, c.p, 1e-9, 1e-14);
    }
    for (const c of fx.tables.or) {
      const o = oddsRatio(c.table);
      close(o.value, c.or);
      close(o.lower!, c.lo, 1e-9);
      close(o.upper!, c.hi, 1e-9);
    }
  });

  it('mediana Mooda = scipy.median_test; trend Cochrana–Armitage’a', () => {
    const m = fx.tables.mood;
    const r = moodMedianTest(m.groups);
    close(r.statistic, m.stat, 1e-10);
    close(r.pValue, m.p, 1e-9);
    close(r.details!.grandMedian as number, m.median);
    const t = fx.tables.trend;
    const tr = cochranArmitageTrend(t.events, t.totals);
    close(tr.statistic, t.z);
    close(tr.pValue, t.p, 1e-9, 1e-15);
  });

  it('permutacyjny chi² zbliża się do chi² przy dużych liczebnościach', () => {
    const table = [[50, 30], [40, 60]];
    const asym = chiSquareIndependence(table, { correction: false });
    const perm = contingencyPermutationTest(table, { rng: new Rng(4), resamples: 3000 });
    expect(perm.statistic).toBeCloseTo(asym.statistic, 10);
    expect(Math.abs(perm.pValue - asym.pValue)).toBeLessThan(0.01);
  });
});
