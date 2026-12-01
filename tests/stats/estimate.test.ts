import { describe, expect, it } from 'vitest';
import { mean, medianSorted, percentile, sd, variance } from '../../src/stats/describe';
import { chi2Quantile, normalQuantile, tCdf, tQuantile } from '../../src/stats/dist';
import { betaIncomplete, betaIncompleteInverse, gammaP, gammaQ, logGamma } from '../../src/stats/special';
import {
  betaBelief,
  betaCredibleInterval,
  betaSequentialUpdate,
  betaUpdate,
  blockBootstrap,
  bootstrap,
  bootstrapInterval,
  clusterBootstrap,
  diffMeansCI,
  diffProportionsCI,
  estimatorProperties,
  logLikelihoodBernoulli,
  logLikelihoodCurve,
  logLikelihoodExponential,
  logLikelihoodLogNormal,
  logLikelihoodNormal,
  logLikelihoodPoisson,
  logLikelihoodSurfaceNormal,
  meanCI,
  medianCI,
  mleBernoulli,
  mleExponential,
  mleLogNormal,
  mleNormal,
  mlePoisson,
  momentsBeta,
  momentsGamma,
  predictionInterval,
  proportionCI,
  quantileCI,
  rateCI,
  ratioBootstrap,
  ratioDeltaMethod,
  resample,
  sampleMedian,
  samplePercentile,
  standardErrorDiffMeans,
  standardErrorDiffProportions,
  standardErrorMean,
  standardErrorProportion,
  toleranceInterval,
  upperToleranceBound,
} from '../../src/stats/estimate';
import { Rng } from '../../src/stats/rng';
import fixtureJson from '../fixtures/estimate.json';

// ───────────────────────────── wczytanie wzorców ─────────────────────────────

type Num = number | string;
function num(v: Num | null): number {
  if (v === null) return NaN;
  if (typeof v === 'number') return v;
  if (v === 'NaN') return NaN;
  if (v === 'Infinity') return Infinity;
  if (v === '-Infinity') return -Infinity;
  throw new Error(`nieznana wartość ${v}`);
}

interface Fixture {
  means: Record<string, {
    values: number[]; sem: number;
    mean_ci: Array<{ level: number; lower: number; upper: number; critical: number }>;
    prediction: Array<{ level: number; lower: number; upper: number }>;
    tolerance: Array<{ coverage: number; level: number; k: number; lower: number; upper: number }>;
    upper_tolerance: Array<{ coverage: number; level: number; k: number; upper: number }>;
  }>;
  proportions: Array<{ k: number; n: number; level: number; se: number; wald: number[]; wilson: number[]; exact: number[] }>;
  diff_proportions: Array<{ ka: number; na: number; kb: number; nb: number; level: number; se: number; wald: number[]; newcombe: number[] }>;
  rates: Array<{ events: number; exposure: number; level: number; lower: number; upper: number }>;
  welch: Array<{ a: number[]; b: number[]; df: number; se: number; ci: Array<{ level: number; lower: number; upper: number }> }>;
  quantiles: Array<{
    values: number[]; p: number; level: number; lower: Num; upper: Num; lower_rank: number | null; upper_rank: number | null;
    coverage: number | null; estimate: number;
  }>;
  bootstrap: {
    distribution: number[]; estimate: number;
    intervals: Array<{ level: number; percentile: number[]; basic: number[] }>;
    scipy: Record<string, { lower: number; upper: number; se: number }> & { values: number[] };
  };
  ratios: Array<{ numerators: number[]; denominators: number[]; ratio: number; se: number; ci: Array<{ level: number; lower: number; upper: number }> }>;
  likelihood: {
    bernoulli: { values: number[]; p_hat: number; loglik: Array<{ p: number; value: Num }> };
    poisson: { values: number[]; rate_hat: number; loglik: Array<{ rate: number; value: number }> };
    exponential: { values: number[]; scale_hat: number; loglik: Array<{ rate: number; value: number }> };
    normal: { values: number[]; mean_hat: number; sd_hat: number; loglik: Array<{ mean: number; sd: number; value: number }> };
    lognormal: { values: number[]; sigma_hat: number; scale_hat: number; loglik: Array<{ mu: number; sigma: number; value: number }> };
  };
  moments: { gamma: { values: number[]; shape: number; scale: number }; beta: { values: number[]; alpha: number; beta: number } };
  bayes: Array<{
    prior: [number, number]; successes: number; failures: number; level: number;
    alpha: number; beta: number; mean: number; sd: number; mode: Num; lower: number; upper: number;
  }>;
  distributions: {
    normal_quantile: Array<{ p: number; value: number }>;
    t_quantile: Array<{ p: number; df: number; value: number }>;
    t_cdf: Array<{ t: number; df: number; value: number }>;
    chi2_quantile: Array<{ p: number; k: number; value: number }>;
    beta_quantile: Array<{ p: number; a: number; b: number; value: number }>;
    ln_gamma: Array<{ x: number; value: number }>;
    reg_beta: Array<{ x: number; a: number; b: number; value: number }>;
    reg_gamma: Array<{ x: number; a: number; lower: number; upper: number }>;
  };
}
const fx = fixtureJson as unknown as Fixture;

function expectClose(actual: number, expected: number, rel = 1e-12, abs = 0): void {
  if (Number.isNaN(expected) || !Number.isFinite(expected)) {
    if (!Object.is(actual, expected) && !(Number.isNaN(actual) && Number.isNaN(expected))) {
      expect.fail(`oczekiwano ${expected}, dostałem ${actual}`);
    }
    return;
  }
  const tolerance = Math.max(abs, rel * Math.max(1e-300, Math.abs(expected)));
  if (!(Math.abs(actual - expected) <= tolerance)) expect.fail(`oczekiwano ${expected}, dostałem ${actual} (tolerancja ${tolerance})`);
}

// ───────────────────────────── prywatne funkcje rozkładów ─────────────────────────────

// estimate.ts bierze je z dist.ts i special.ts; sprawdzamy, że na wartościach, których używa, zgadzają się ze scipy.
describe('estimate — funkcje rozkładów z dist.ts / special.ts kontra scipy (wartości używane przez estimate)', () => {
  const d = fx.distributions;
  it('ln Γ, niepełne funkcje beta i gamma', () => {
    for (const c of d.ln_gamma) expectClose(logGamma(c.x), c.value, 1e-13, 1e-14);
    for (const c of d.reg_beta) expectClose(betaIncomplete(c.a, c.b, c.x), c.value, 1e-12, 1e-15);
    for (const c of d.reg_gamma) {
      expectClose(gammaP(c.a, c.x), c.lower, 1e-12, 1e-15);
      expectClose(gammaQ(c.a, c.x), c.upper, 1e-12, 1e-15);
    }
  });

  it('kwantyle: normalny, t, chi-kwadrat, beta; dystrybuanta t', () => {
    for (const c of d.normal_quantile) expectClose(normalQuantile(c.p), c.value, 1e-12);
    for (const c of d.t_quantile) expectClose(tQuantile(c.p, c.df), c.value, 1e-11);
    for (const c of d.t_cdf) expectClose(tCdf(c.t, c.df), c.value, 1e-11, 1e-15);
    for (const c of d.chi2_quantile) expectClose(chi2Quantile(c.p, c.k), c.value, 1e-11);
    for (const c of d.beta_quantile) expectClose(betaIncompleteInverse(c.a, c.b, c.p), c.value, 1e-10);
  });

  it('brzegi: p = 0 i p = 1, mediana rozkładu t to 0', () => {
    expect(normalQuantile(0)).toBe(-Infinity);
    expect(normalQuantile(1)).toBe(Infinity);
    expect(normalQuantile(0.5)).toBe(0);
    expect(tQuantile(0.5, 3)).toBe(0);
    expect(chi2Quantile(0, 4)).toBe(0);
  });
});

// ───────────────────────────── średnia, predykcja, tolerancja ─────────────────────────────

describe('estimate — średnia: błąd standardowy, przedział t, predykcja, tolerancja', () => {
  for (const [name, m] of Object.entries(fx.means)) {
    it(`${name}`, () => {
      const xs = m.values;
      expectClose(standardErrorMean(xs), m.sem, 1e-12);
      for (const c of m.mean_ci) {
        const ci = meanCI(xs, c.level);
        expectClose(ci.lower, c.lower, 1e-11);
        expectClose(ci.upper, c.upper, 1e-11);
        expectClose(ci.critical, c.critical, 1e-11);
        expect(ci.df).toBe(xs.length - 1);
      }
      for (const c of m.prediction) {
        const pi = predictionInterval(xs, c.level);
        expectClose(pi.lower, c.lower, 1e-11);
        expectClose(pi.upper, c.upper, 1e-11);
      }
      for (const c of m.tolerance) {
        const ti = toleranceInterval(xs, c.coverage, c.level);
        expectClose(ti.k, c.k, 1e-10);
        expectClose(ti.lower, c.lower, 1e-10);
        expectClose(ti.upper, c.upper, 1e-10);
      }
      for (const c of m.upper_tolerance) {
        const ub = upperToleranceBound(xs, c.coverage, c.level);
        expectClose(ub.k, c.k, 2e-6);
        expectClose(ub.upper, c.upper, 2e-6);
      }
    });
  }

  it('kolejność szerokości: ufności < predykcji < tolerancji; przy dużej próbie ufności maleje, predykcji nie', () => {
    const xs = fx.means.big.values;
    const ci = meanCI(xs);
    const pi = predictionInterval(xs);
    const ti = toleranceInterval(xs, 0.95, 0.95);
    expect(ci.upper - ci.lower).toBeLessThan(pi.upper - pi.lower);
    expect(pi.upper - pi.lower).toBeLessThan(ti.upper - ti.lower);
    // predykcja przy dużym n ≈ średnia ± 1,96 × odchylenie
    expectClose((pi.upper - pi.lower) / 2 / sd(xs), 1.96, 0.01);
    expect(upperToleranceBound(xs).upper).toBeLessThan(ti.upper);
  });

  it('za mało danych: granice NaN, a nie wyjątek; zły poziom — wyjątek', () => {
    expect(meanCI([5]).lower).toBeNaN();
    expect(predictionInterval([5]).upper).toBeNaN();
    expect(toleranceInterval([5]).k).toBeNaN();
    expect(upperToleranceBound([5]).k).toBeNaN();
    expect(() => meanCI([1, 2], 95)).toThrow();
    expect(() => meanCI([1, 2], 0)).toThrow();
  });
});

// ───────────────────────────── odsetki, różnice, tempo ─────────────────────────────

describe('estimate — odsetek: Wald, Wilson, Clopper–Pearson', () => {
  it('zgodność ze scipy.stats.binomtest(...).proportion_ci i wzorem Walda', () => {
    for (const c of fx.proportions) {
      expectClose(standardErrorProportion(c.k, c.n), c.se, 1e-13, 1e-17);
      const wald = proportionCI(c.k, c.n, c.level, 'wald');
      expectClose(wald.lower, c.wald[0], 1e-11, 1e-15);
      expectClose(wald.upper, c.wald[1], 1e-11, 1e-15);
      const wilson = proportionCI(c.k, c.n, c.level);
      expectClose(wilson.lower, c.wilson[0], 1e-11, 1e-15);
      expectClose(wilson.upper, c.wilson[1], 1e-11, 1e-15);
      const exact = proportionCI(c.k, c.n, c.level, 'clopper-pearson');
      expectClose(exact.lower, c.exact[0], 1e-10, 1e-15);
      expectClose(exact.upper, c.exact[1], 1e-10, 1e-15);
    }
  });

  it('lekcja 6.6: 3 awarie na 200 sesji — Wald zaniża dolną granicę, przy 0 awarii jest bezużyteczny', () => {
    const wald = proportionCI(3, 200, 0.95, 'wald');
    const wilson = proportionCI(3, 200, 0.95, 'wilson');
    expect(wald.lower).toBeLessThan(0.001);
    expect(wilson.lower).toBeGreaterThan(0.005);
    const zero = proportionCI(0, 400, 0.95, 'wald');
    expect([zero.lower, zero.upper]).toEqual([0, 0]);
    const zeroExact = proportionCI(0, 400, 0.95, 'clopper-pearson');
    expect(zeroExact.lower).toBe(0);
    expectClose(zeroExact.upper, 1 - Math.pow(0.025, 1 / 400), 1e-10); // przy 0 sukcesów wzór w zamkniętej postaci
  });

  it('pokrycie z symulacji: Wilson blisko 95%, Clopper–Pearson co najmniej 95%, Wald za nisko przy rzadkich', () => {
    const rng = new Rng(42);
    const p = 0.02;
    const n = 100;
    const hits = { wald: 0, wilson: 0, 'clopper-pearson': 0 };
    const reps = 4000;
    for (let r = 0; r < reps; r++) {
      let k = 0;
      for (let i = 0; i < n; i++) if (rng.float() < p) k++;
      for (const method of ['wald', 'wilson', 'clopper-pearson'] as const) {
        const ci = proportionCI(k, n, 0.95, method);
        if (ci.lower <= p && p <= ci.upper) hits[method]++;
      }
    }
    expect(hits.wald / reps).toBeLessThan(0.9);
    expect(hits.wilson / reps).toBeGreaterThan(0.92);
    expect(hits['clopper-pearson'] / reps).toBeGreaterThan(0.95);
  });

  it('złe liczby zgłaszają błąd', () => {
    expect(() => proportionCI(5, 3)).toThrow();
    expect(() => proportionCI(1.5, 3)).toThrow();
    expect(() => proportionCI(1, 0)).toThrow();
  });
});

describe('estimate — różnice i tempo', () => {
  it('różnica średnich (Welch) jak scipy.stats.ttest_ind(B, A, equal_var=False)', () => {
    for (const w of fx.welch) {
      expectClose(standardErrorDiffMeans(w.a, w.b), w.se, 1e-12);
      for (const c of w.ci) {
        const ci = diffMeansCI(w.a, w.b, c.level);
        expectClose(ci.df, w.df, 1e-12);
        expectClose(ci.lower, c.lower, 1e-10);
        expectClose(ci.upper, c.upper, 1e-10);
        expectClose(ci.estimate, mean(w.b) - mean(w.a), 1e-12);
      }
    }
  });

  it('różnica odsetków: Wald i Newcombe (wzór na przedziałach Wilsona ze scipy)', () => {
    for (const c of fx.diff_proportions) {
      expectClose(standardErrorDiffProportions(c.ka, c.na, c.kb, c.nb), c.se, 1e-12);
      const wald = diffProportionsCI(c.ka, c.na, c.kb, c.nb, c.level);
      expectClose(wald.lower, c.wald[0], 1e-11, 1e-15);
      expectClose(wald.upper, c.wald[1], 1e-11, 1e-15);
      const nc = diffProportionsCI(c.ka, c.na, c.kb, c.nb, c.level, 'newcombe');
      expectClose(nc.lower, c.newcombe[0], 1e-10, 1e-14);
      expectClose(nc.upper, c.newcombe[1], 1e-10, 1e-14);
    }
  });

  it('tempo zdarzeń (Poisson, Garwood) jak wzór na scipy.stats.chi2.ppf', () => {
    for (const c of fx.rates) {
      const ci = rateCI(c.events, c.exposure, c.level);
      expectClose(ci.lower, c.lower, 1e-10, 1e-15);
      expectClose(ci.upper, c.upper, 1e-10);
      expectClose(ci.estimate, c.events / c.exposure, 1e-15);
    }
    // 0 zdarzeń: górna granica 95% = −ln(0,025) ≈ 3,689 na jednostkę ekspozycji
    expectClose(rateCI(0).upper, -Math.log(0.025), 1e-10);
    expect(() => rateCI(-1)).toThrow();
    expect(() => rateCI(1, 0)).toThrow();
  });
});

// ───────────────────────────── percentyle ─────────────────────────────

describe('estimate — przedział percentyla z pozycji w szeregu', () => {
  it('zgodność ze scipy.stats.quantile_test(...).confidence_interval', () => {
    for (const c of fx.quantiles) {
      const ci = quantileCI(c.values, c.p, c.level);
      expectClose(ci.lower, num(c.lower), 0);
      expectClose(ci.upper, num(c.upper), 0);
      expectClose(ci.lowerRank, c.lower_rank ?? NaN, 0);
      expectClose(ci.upperRank, c.upper_rank ?? NaN, 0);
      if (c.coverage === null) expect(ci.coverage).toBeNaN();
      else {
        expectClose(ci.coverage, c.coverage, 1e-11);
        expect(ci.coverage).toBeGreaterThanOrEqual(c.level - 1e-12);
      }
      expectClose(ci.estimate, c.estimate, 1e-12);
    }
  });

  it('lekcja 1.2: p99 z 50 pomiarów nie ma górnej granicy; mediana = quantileCI(0,5)', () => {
    const rng = new Rng(7);
    const xs = Array.from({ length: 50 }, () => rng.normal(16.7, 2.4));
    expect(quantileCI(xs, 0.99).upper).toBeNaN();
    const m = medianCI(xs);
    const q = quantileCI(xs, 0.5);
    expect([m.lower, m.upper]).toEqual([q.lower, q.upper]);
    expect(m.lower).toBeLessThanOrEqual(m.estimate);
    expect(m.upper).toBeGreaterThanOrEqual(m.estimate);
    expect(quantileCI([], 0.5).lower).toBeNaN();
    expect(() => quantileCI(xs, 1)).toThrow();
  });

  it('pokrycie z symulacji: przedział p90 łapie prawdziwy percentyl co najmniej w ok. 95% prób', () => {
    const rng = new Rng(11);
    const truth = 16.7 + 2.4 * 1.2815515655446004; // 90. percentyl dzwonu
    let caught = 0;
    const reps = 2000;
    for (let r = 0; r < reps; r++) {
      const xs = Array.from({ length: 80 }, () => rng.normal(16.7, 2.4));
      const ci = quantileCI(xs, 0.9);
      if (ci.lower <= truth && truth <= ci.upper) caught++;
    }
    expect(caught / reps).toBeGreaterThan(0.94);
  });
});

// ───────────────────────────── bootstrap ─────────────────────────────

describe('estimate — bootstrap', () => {
  it('przedział z gotowego rozkładu: percentylowy i podstawowy jak numpy', () => {
    const b = fx.bootstrap;
    for (const c of b.intervals) {
      const pct = bootstrapInterval(b.distribution, b.estimate, c.level, 'percentile');
      expectClose(pct.lower, c.percentile[0], 1e-12);
      expectClose(pct.upper, c.percentile[1], 1e-12);
      const basic = bootstrapInterval(b.distribution, b.estimate, c.level, 'basic');
      expectClose(basic.lower, c.basic[0], 1e-12);
      expectClose(basic.upper, c.basic[1], 1e-12);
    }
  });

  it('zgodność ze scipy.stats.bootstrap w granicach błędu Monte Carlo (średnia i mediana, długi ogon)', () => {
    const ref = fx.bootstrap.scipy;
    const xs = ref.values;
    for (const [name, statistic] of [['mean', mean], ['median', sampleMedian]] as const) {
      for (const method of ['percentile', 'basic'] as const) {
        const got = bootstrap(xs, statistic, { rng: new Rng(2026), resamples: 40000, method });
        const want = ref[`${name}_${method}`];
        const tolerance = 0.06 * want.se * (name === 'median' ? 3 : 1); // mediana skacze po wartościach danych
        expect(Math.abs(got.lower - want.lower)).toBeLessThan(tolerance + 0.03 * want.se);
        expect(Math.abs(got.upper - want.upper)).toBeLessThan(tolerance + 0.03 * want.se);
        expect(Math.abs(got.standardError / want.se - 1)).toBeLessThan(0.03);
      }
    }
  });

  it('błąd standardowy z bootstrapu średniej ≈ odchylenie / pierwiastek z n', () => {
    const xs = fx.means.frame_times.values;
    const b = bootstrap(xs, mean, { rng: new Rng(1), resamples: 20000 });
    // bootstrap używa odchylenia „przez n", stąd czynnik pierwiastek((n − 1) / n)
    const expected = standardErrorMean(xs) * Math.sqrt((xs.length - 1) / xs.length);
    expect(Math.abs(b.standardError / expected - 1)).toBeLessThan(0.02);
    expect(b.estimate).toBe(mean(xs));
    expect(b.distribution.length).toBe(20000);
    expect(b.lower).toBeLessThan(b.estimate);
    expect(b.upper).toBeGreaterThan(b.estimate);
  });

  it('powtarzalność: ten sam stan generatora → ten sam wynik; wejście nietknięte', () => {
    const xs = [5, 1, 4, 2, 3, 9, 7];
    const copy = [...xs];
    const a = bootstrap(xs, sampleMedian, { rng: new Rng(5), resamples: 500 });
    const b = bootstrap(xs, sampleMedian, { rng: new Rng(5), resamples: 500 });
    expect(Array.from(a.distribution)).toEqual(Array.from(b.distribution));
    expect(xs).toEqual(copy);
    const c = bootstrap(xs, sampleMedian, { rng: new Rng(6), resamples: 500 });
    expect(Array.from(c.distribution)).not.toEqual(Array.from(a.distribution));
  });

  it('losowanie ze zwracaniem: tylko wartości z danych, każda z równą szansą', () => {
    const rng = new Rng(3);
    const xs = [10, 20, 30, 40];
    const counts = new Map<number, number>();
    const out = new Float64Array(10000);
    resample(xs, rng, out);
    for (const v of out) counts.set(v, (counts.get(v) ?? 0) + 1);
    expect([...counts.keys()].sort()).toEqual(xs);
    for (const c of counts.values()) expect(Math.abs(c / 10000 - 0.25)).toBeLessThan(0.02);
    expect(resample(xs, rng).length).toBe(4);
    expect(() => resample([], rng)).toThrow();
  });

  it('miary pomocnicze: mediana i percentyl na tablicy roboczej', () => {
    expect(sampleMedian(Float64Array.from([3, 1, 2]))).toBe(2);
    expect(samplePercentile(95)(Float64Array.from([10, 20, 30, 40, 50, 60]))).toBeCloseTo(57.5, 12);
  });
});

describe('estimate — bootstrap grupowy i blokowy', () => {
  /** Sesje: każda ma własny poziom czasu klatki, próbki wewnątrz sesji są do siebie podobne. */
  function sessions(rng: Rng, count: number, perSession: number): { values: number[]; groups: number[] } {
    const values: number[] = [];
    const groups: number[] = [];
    for (let s = 0; s < count; s++) {
      const level = rng.normal(17, 3);
      for (let k = 0; k < perSession; k++) {
        values.push(level + rng.normal(0, 0.5));
        groups.push(100 + s);
      }
    }
    return { values, groups };
  }

  it('próbki zależne: bootstrap po próbkach zaniża niepewność, grupowy — nie', () => {
    const { values, groups } = sessions(new Rng(8), 20, 50);
    const naive = bootstrap(values, mean, { rng: new Rng(1), resamples: 3000 });
    const grouped = clusterBootstrap(values, groups, (s) => mean(s), { rng: new Rng(1), resamples: 3000 });
    expect(grouped.standardError / naive.standardError).toBeGreaterThan(3);
    // grupowy ≈ odchylenie średnich sesji / pierwiastek z liczby sesji
    const sessionMeans: number[] = [];
    for (let s = 0; s < 20; s++) sessionMeans.push(mean(values.slice(s * 50, s * 50 + 50)));
    const expected = sd(sessionMeans, 0) / Math.sqrt(20);
    expect(Math.abs(grouped.standardError / expected - 1)).toBeLessThan(0.1);
    expect(grouped.estimate).toBeCloseTo(mean(values), 12);
  });

  it('numer losowania pozwala liczyć średnią ze średnich grup; ta sama grupa dwa razy = dwa numery', () => {
    const values = [1, 1, 1, 10];
    const groups = ['a', 'a', 'a', 'b'];
    const meanOfMeans = (s: Float64Array, slot: Int32Array): number => {
      const sums = new Map<number, [number, number]>();
      for (let i = 0; i < s.length; i++) {
        const cur = sums.get(slot[i]) ?? [0, 0];
        sums.set(slot[i], [cur[0] + s[i], cur[1] + 1]);
      }
      return mean([...sums.values()].map(([t, c]) => t / c));
    };
    const r = clusterBootstrap(values, groups, meanOfMeans, { rng: new Rng(4), resamples: 2000 });
    expect(r.estimate).toBe(5.5);
    // możliwe wyniki: obie grupy a (1), a + b (5,5), obie b (10)
    for (const v of r.distribution) expect([1, 5.5, 10]).toContain(v);
    const share = r.distribution.filter((v) => v === 5.5).length / 2000;
    expect(Math.abs(share - 0.5)).toBeLessThan(0.05);
  });

  it('blokowy: blok 1 = zwykły bootstrap; szereg z autokorelacją — blokowy daje szerszy przedział', () => {
    const rng = new Rng(12);
    const series: number[] = [];
    let level = 0;
    for (let i = 0; i < 600; i++) {
      level = 0.9 * level + rng.normal(); // autokorelacja 0,9
      series.push(level);
    }
    const plain = bootstrap(series, mean, { rng: new Rng(2), resamples: 2000 });
    const one = blockBootstrap(series, 1, mean, { rng: new Rng(2), resamples: 2000 });
    expect(Array.from(one.distribution)).toEqual(Array.from(plain.distribution));
    const blocks = blockBootstrap(series, 50, mean, { rng: new Rng(2), resamples: 2000 });
    expect(blocks.standardError / plain.standardError).toBeGreaterThan(2);
    expect(() => blockBootstrap(series, 0, mean, { rng })).toThrow();
    expect(() => blockBootstrap(series, 601, mean, { rng })).toThrow();
  });
});

// ───────────────────────────── iloraz ─────────────────────────────

describe('estimate — niepewność ilorazu', () => {
  it('metoda delta jak wzór w numpy', () => {
    for (const r of fx.ratios) {
      for (const c of r.ci) {
        const got = ratioDeltaMethod(r.numerators, r.denominators, c.level);
        expectClose(got.estimate, r.ratio, 1e-13);
        expectClose(got.standardError, r.se, 1e-10);
        expectClose(got.lower, c.lower, 1e-10);
        expectClose(got.upper, c.upper, 1e-10);
      }
    }
  });

  it('bootstrap po jednostkach zgadza się z metodą delta przy dużej liczbie jednostek', () => {
    const r = fx.ratios[2];
    const boot = ratioBootstrap(r.numerators, r.denominators, { rng: new Rng(77), resamples: 8000 });
    expectClose(boot.estimate, r.ratio, 1e-13);
    expect(Math.abs(boot.standardError / r.se - 1)).toBeLessThan(0.05);
    expect(() => ratioBootstrap([1], [1, 2], { rng: new Rng(1) })).toThrow();
  });
});

// ───────────────────────────── największa wiarygodność, momenty ─────────────────────────────

describe('estimate — największa wiarygodność', () => {
  const L = fx.likelihood;
  it('log-wiarygodności jak suma logpdf/logpmf ze scipy', () => {
    for (const c of L.bernoulli.loglik) expectClose(logLikelihoodBernoulli(L.bernoulli.values, c.p), num(c.value), 1e-12);
    for (const c of L.poisson.loglik) expectClose(logLikelihoodPoisson(L.poisson.values, c.rate), c.value, 1e-12);
    for (const c of L.exponential.loglik) expectClose(logLikelihoodExponential(L.exponential.values, c.rate), c.value, 1e-12);
    for (const c of L.normal.loglik) expectClose(logLikelihoodNormal(L.normal.values, c.mean, c.sd), c.value, 1e-12);
    for (const c of L.lognormal.loglik) expectClose(logLikelihoodLogNormal(L.lognormal.values, c.mu, c.sigma), c.value, 1e-12);
  });

  it('parametry jak scipy …fit (normalny przez n, wykładniczy i log-normalny z floc=0)', () => {
    expectClose(mleBernoulli(L.bernoulli.values).p, L.bernoulli.p_hat, 1e-15);
    expectClose(mlePoisson(L.poisson.values).rate, L.poisson.rate_hat, 1e-15);
    expectClose(mleExponential(L.exponential.values).scale, L.exponential.scale_hat, 1e-12);
    const n = mleNormal(L.normal.values);
    expectClose(n.mean, L.normal.mean_hat, 1e-12);
    expectClose(n.sd, L.normal.sd_hat, 1e-10);
    const ln = mleLogNormal(L.lognormal.values);
    expectClose(ln.sigma, L.lognormal.sigma_hat, 1e-6); // scipy szuka numerycznie
    expectClose(ln.median, L.lognormal.scale_hat, 1e-6);
  });

  it('szczyt „wzgórza" leży w estymatorze największej wiarygodności', () => {
    const xs = L.poisson.values;
    const best = mlePoisson(xs);
    const grid = Array.from({ length: 201 }, (_, i) => 1 + i * 0.02);
    const curve = logLikelihoodCurve(grid, (r) => logLikelihoodPoisson(xs, r));
    const top = grid[curve.indexOf(Math.max(...curve))];
    expect(Math.abs(top - best.rate)).toBeLessThanOrEqual(0.01);
    for (const v of curve) expect(v).toBeLessThanOrEqual(best.logLikelihood + 1e-9);

    const normal = L.normal.values;
    const fit = mleNormal(normal);
    const means = [fit.mean - 0.1, fit.mean, fit.mean + 0.1];
    const sds = [fit.sd * 0.95, fit.sd, fit.sd * 1.05];
    const surface = logLikelihoodSurfaceNormal(normal, means, sds);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(surface[i][j]).toBeLessThanOrEqual(surface[1][1]);
    expectClose(surface[1][1], fit.logLikelihood, 1e-14);
  });

  it('przypadki brzegowe: p = 0 i 1, wartości spoza nośnika', () => {
    expect(logLikelihoodBernoulli([0, 0, 0], 0)).toBe(0);
    expect(logLikelihoodBernoulli([1, 0], 0)).toBe(-Infinity);
    expect(logLikelihoodBernoulli([true, true], 1)).toBe(0);
    expect(logLikelihoodExponential([1, -1], 1)).toBe(-Infinity);
    expect(logLikelihoodLogNormal([1, 0], 0, 1)).toBe(-Infinity);
    expect(logLikelihoodNormal([1], 0, 0)).toBeNaN();
    expect(logLikelihoodPoisson([0, 0], 0)).toBe(0);
  });
});

describe('estimate — metoda momentów', () => {
  it('gamma i beta jak wzór w numpy (wariancja przez n)', () => {
    const g = momentsGamma(fx.moments.gamma.values);
    expectClose(g.shape, fx.moments.gamma.shape, 1e-11);
    expectClose(g.scale, fx.moments.gamma.scale, 1e-11);
    expectClose(g.rate, 1 / fx.moments.gamma.scale, 1e-11);
    const b = momentsBeta(fx.moments.beta.values);
    expectClose(b.alpha, fx.moments.beta.alpha, 1e-11);
    expectClose(b.beta, fx.moments.beta.beta, 1e-11);
  });

  it('dopasowany rozkład ma średnią i wariancję danych; beta spoza zakresu → NaN', () => {
    const xs = fx.moments.gamma.values;
    const g = momentsGamma(xs);
    expectClose(g.shape * g.scale, mean(xs), 1e-12);
    expectClose(g.shape * g.scale * g.scale, variance(xs, 0), 1e-12);
    expect(momentsBeta([0.2, 1.5]).alpha).toBeNaN();
    expect(momentsBeta([0.5, 0.5]).alpha).toBeNaN(); // wariancja 0
  });
});

// ───────────────────────────── Bayes ─────────────────────────────

describe('estimate — aktualizacja beta–dwumianowa', () => {
  it('przekonanie zaktualizowane i przedział wiarygodności jak scipy.stats.beta', () => {
    for (const c of fx.bayes) {
      const post = betaUpdate({ alpha: c.prior[0], beta: c.prior[1] }, c.successes, c.failures);
      expect([post.alpha, post.beta]).toEqual([c.alpha, c.beta]);
      expectClose(post.mean, c.mean, 1e-14);
      expectClose(post.sd, c.sd, 1e-13);
      expectClose(post.mode, num(c.mode), 1e-14);
      const ci = betaCredibleInterval(post, c.level);
      expectClose(ci.lower, c.lower, 1e-10);
      expectClose(ci.upper, c.upper, 1e-10);
    }
  });

  it('obserwacja po obserwacji kończy się tym samym co aktualizacja naraz; mocne przekonanie zmienia się wolniej', () => {
    const outcomes = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0];
    const steps = betaSequentialUpdate({ alpha: 1, beta: 1 }, outcomes);
    expect(steps.length).toBe(outcomes.length + 1);
    const last = steps[steps.length - 1];
    const once = betaUpdate({ alpha: 1, beta: 1 }, 2, 10);
    expect([last.alpha, last.beta]).toEqual([once.alpha, once.beta]);
    const weak = betaUpdate({ alpha: 1, beta: 1 }, 3, 197);
    const strong = betaUpdate({ alpha: 20, beta: 980 }, 3, 197);
    // mocne przekonanie: węższe i mniej przesunięte od swojej wartości wstępnej niż słabe
    expect(strong.sd).toBeLessThan(weak.sd);
    expect(Math.abs(strong.mean - 0.02)).toBeLessThan(Math.abs(weak.mean - 0.5));
    expect(betaBelief(1, 1).mode).toBeNaN();
    expect(() => betaBelief(0, 1)).toThrow();
    expect(() => betaUpdate({ alpha: 1, beta: 1 }, -1, 0)).toThrow();
  });
});

// ───────────────────────────── własności estymatora ─────────────────────────────

describe('estimate — obciążenie, wariancja i błąd średniokwadratowy z symulacji', () => {
  it('wariancja przez n jest obciążona w dół o czynnik (n − 1) / n; przez n − 1 — nie (lekcja 1.5)', () => {
    const n = 5;
    const draw = (rng: Rng): number[] => Array.from({ length: n }, () => rng.normal(0, 2));
    const biased = estimatorProperties(draw, (s) => variance(s, 0), 4, { rng: new Rng(1), repetitions: 40000 });
    const unbiased = estimatorProperties(draw, (s) => variance(s, 1), 4, { rng: new Rng(1), repetitions: 40000 });
    expect(Math.abs(biased.bias - (-4 / n))).toBeLessThan(0.06);
    expect(Math.abs(unbiased.bias)).toBeLessThan(0.07);
    // MSE = obciążenie² + wariancja — dokładnie (wariancja przez liczbę powtórzeń)
    for (const r of [biased, unbiased]) expectClose(r.mse, r.bias ** 2 + r.variance, 1e-10);
    expectClose(biased.rmse, Math.sqrt(biased.mse), 1e-15);
    // ciekawostka z lekcji 6.4: obciążona wersja ma MNIEJSZY błąd średniokwadratowy
    expect(biased.mse).toBeLessThan(unbiased.mse);
  });

  it('mediana z dzwonu: nieobciążona, ale z większym rozrzutem niż średnia', () => {
    const draw = (rng: Rng): number[] => Array.from({ length: 25 }, () => rng.normal(10, 1));
    const ofMean = estimatorProperties(draw, mean, 10, { rng: new Rng(2), repetitions: 10000 });
    const ofMedian = estimatorProperties(draw, (s) => medianSorted(Float64Array.from(s).sort()), 10, { rng: new Rng(2), repetitions: 10000 });
    expect(Math.abs(ofMedian.bias)).toBeLessThan(0.01);
    expect(ofMedian.variance / ofMean.variance).toBeGreaterThan(1.3);
    expect(ofMean.estimates.length).toBe(10000);
    expect(percentile(ofMean.estimates, 50)).toBeCloseTo(10, 1);
  });
});

// ───────────────────────────── wydajność ─────────────────────────────

describe('estimate — wydajność', () => {
  it('bootstrap średniej i mediany (n = 1000, 10 000 losowań), przedziały t i Clopper–Pearson', () => {
    const rng = new Rng(99);
    const xs = Float64Array.from({ length: 1000 }, () => rng.normal(16.7, 2.4));
    const time = (f: () => void): number => {
      const t0 = performance.now();
      f();
      return performance.now() - t0;
    };
    const tMean = time(() => bootstrap(xs, mean, { rng, resamples: 10000 }));
    const tMedian = time(() => bootstrap(xs, sampleMedian, { rng, resamples: 10000 }));
    const groups = Array.from(xs, (_, i) => Math.floor(i / 50));
    const tCluster = time(() => clusterBootstrap(xs, groups, (s) => mean(s), { rng, resamples: 10000 }));
    const tMeanCI = time(() => {
      for (let i = 0; i < 1000; i++) meanCI(xs.subarray(0, 10 + (i % 50)));
    });
    const tExact = time(() => {
      for (let k = 0; k < 1000; k++) proportionCI(k % 200, 200, 0.95, 'clopper-pearson');
    });
    const tWilson = time(() => {
      for (let k = 0; k < 1000; k++) proportionCI(k % 200, 200, 0.95, 'wilson');
    });
    const tTol = time(() => upperToleranceBound(xs));
    console.log(
      `[wydajność estimate] bootstrap średniej: ${tMean.toFixed(0)} ms; mediany: ${tMedian.toFixed(0)} ms; ` +
        `grupowy (20 grup × 50): ${tCluster.toFixed(0)} ms; 1000 × meanCI: ${tMeanCI.toFixed(0)} ms; ` +
        `1000 × Clopper–Pearson: ${tExact.toFixed(0)} ms; 1000 × Wilson: ${tWilson.toFixed(0)} ms; upperToleranceBound: ${tTol.toFixed(0)} ms`,
    );
    expect(tMean).toBeLessThan(3000);
    expect(tMedian).toBeLessThan(10000);
  });
});
