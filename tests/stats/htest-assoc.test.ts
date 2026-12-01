import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/htest.json';
import { Rng } from '../../src/stats/rng';
import {
  adfTest, autocorrelation, chowTest, correlationPermutationTest, cusumTest, durbinWatson, kendallExactDistribution, kendallTest, kpssTest, ljungBox,
  mannKendall, mantelTest, pearsonTest, pettittTest, pointBiserialTest, runsTest, spearmanTest,
} from '../../src/stats/htest-assoc';
import type { Alternative } from '../../src/stats/htest-core';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = fixtureJson as any;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}

describe('F. zależność', () => {
  it('Pearson = scipy.pearsonr (p, przedział Fishera także jednostronny); Spearman = scipy.spearmanr', () => {
    const { x, y } = fx.assoc.pearson[0];
    for (const c of fx.assoc.pearson) {
      const r = pearsonTest(x, y, c.alt as Alternative);
      close(r.statistic, c.r, 1e-12);
      close(r.pValue, c.p, 1e-8, 1e-15);
      close(r.ci!.lower, c.lo, 1e-9);
      close(r.ci!.upper, c.hi, 1e-9);
    }
    for (const c of fx.assoc.spearman) {
      const r = spearmanTest(x, y, c.alt as Alternative);
      close(r.statistic, c.rho, 1e-12);
      close(r.pValue, c.p, 1e-8, 1e-15);
    }
  });

  it('Kendall = scipy.kendalltau (dokładny bez remisów, asymptotyczny z remisami)', () => {
    for (const c of fx.assoc.kendall) {
      const r = kendallTest(c.x, c.y, { alternative: c.alt, method: c.method });
      close(r.statistic, c.tau, 1e-12);
      close(r.pValue, c.p, 1e-9, 1e-15);
    }
    const dist = kendallExactDistribution(6);
    expect(dist.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 14);
    expect(dist[0]).toBeCloseTo(1 / 720, 15);
  });

  it('punktowo-dwuseryjna = scipy.pointbiserialr', () => {
    const r = pointBiserialTest(fx.assoc.pb.v, fx.assoc.pb.g);
    close(r.statistic, fx.assoc.pb.r, 1e-12);
    close(r.pValue, fx.assoc.pb.p, 1e-8, 1e-15);
    expect(() => pointBiserialTest([1, 2], [0, 2])).toThrow();
  });

  it('permutacyjny zależności i Mantel: powtarzalne, zgodne z testem Pearsona', () => {
    const { x, y } = fx.assoc.pearson[0];
    const p1 = correlationPermutationTest(x, y, { rng: new Rng(3), resamples: 3000 });
    expect(p1.pValue).toBe(correlationPermutationTest(x, y, { rng: new Rng(3), resamples: 3000 }).pValue);
    expect(Math.abs(p1.pValue - N(fx.assoc.pearson[0].p))).toBeLessThan(0.03);
    // Mantel: odległości między punktami 1D kontra odległości wartości silnie z nimi związanych
    const pos = Array.from({ length: 12 }, (_, i) => i);
    const val = pos.map((p) => 2 * p + (p % 3));
    const dA = pos.map((p) => pos.map((q) => Math.abs(p - q)));
    const dB = val.map((p) => val.map((q) => Math.abs(p - q)));
    const m = mantelTest(dA, dB, { rng: new Rng(4), resamples: 500 });
    expect(m.statistic).toBeGreaterThan(0.9);
    expect(m.pValue).toBeLessThan(0.01);
  });
});

describe('G. kolejność i czas', () => {
  it('serie: dokładnie i dzwonem', () => {
    for (const c of fx.assoc.runs) {
      const ex = runsTest(c.x, { method: 'exact' });
      expect(ex.statistic).toBe(c.R);
      close(ex.pValue, c.pExactTwo, 1e-9, 1e-15);
      close(runsTest(c.x, { method: 'exact', alternative: 'less' }).pValue, c.pExactLess, 1e-9, 1e-15);
      close(runsTest(c.x, { method: 'asymptotic' }).pValue, c.pNormal, 1e-9, 1e-15);
    }
    expect(runsTest([5, 5, 5]).pValue).toBeNaN();
  });

  it('autokorelacja, Ljung–Box, Box–Pierce, Durbin–Watson', () => {
    const lb = fx.assoc.ljung;
    Array.from(autocorrelation(lb.x, 10)).forEach((v, k) => close(v, lb.acf[k], 1e-11, 1e-14));
    const r = ljungBox(lb.x, 10);
    close(r.statistic, lb.Q, 1e-10);
    close(r.pValue, lb.p, 1e-8, 1e-15);
    close(ljungBox(lb.x, 10, { variant: 'box-pierce' }).statistic, lb.Qbp, 1e-10);
    close(durbinWatson(fx.assoc.dw.e).statistic, fx.assoc.dw.dw, 1e-12);
    expect(ljungBox([1, 2, 3], 5).pValue).toBeNaN();
  });

  it('Mann–Kendall (z remisami) i nachylenie Sena', () => {
    for (const c of fx.assoc.mk) {
      const r = mannKendall(c.x);
      close(r.statistic, c.S);
      close(r.steps.find((s) => s.key === 'variance')!.value as number, c.var);
      close(r.pValue, c.p, 1e-9, 1e-15);
      close(r.estimate!, c.sen, 1e-12);
    }
  });

  it('KPSS (η) i ADF (tau) = te same regresje w numpy', () => {
    for (const c of fx.assoc.kpss) close(kpssTest(c.x, { regression: c.regression }).statistic, c.eta, 1e-9);
    for (const c of fx.assoc.adf) {
      const r = adfTest(c.x, { regression: c.regression, lags: c.lags });
      close(r.statistic, c.tau, 1e-8);
      expect(r.steps.find((s) => s.key === 'nobs')!.value).toBe(c.nobs);
    }
  });

  it('ADF: wartości krytyczne MacKinnona zgodne z symulacją błądzenia losowego', () => {
    // 5% błądzeń losowych ma tau poniżej wartości krytycznej 5% (± błąd symulacji)
    const rng = new Rng(21);
    const n = 100;
    const crit5 = adfTest(Array.from({ length: n }, (_, i) => i % 7), { lags: 1 }).steps.find((s) => s.key === 'critical')!.value as number[];
    let below = 0;
    const sims = 600;
    for (let s = 0; s < sims; s++) {
      const walk = new Float64Array(n);
      for (let t = 1; t < n; t++) walk[t] = walk[t - 1] + rng.normal();
      if (adfTest(walk, { lags: 1 }).statistic < crit5[1]) below++;
    }
    expect(Math.abs(below / sims - 0.05)).toBeLessThan(0.025);
  });

  it('Pettitt, CUSUM, Chow', () => {
    const pt = fx.assoc.pettitt;
    const r = pettittTest(pt.x);
    close(r.statistic, pt.K);
    expect(r.details!.changeIndex).toBe(pt.at);
    close(r.pValue, pt.p, 1e-9);
    const cs = cusumTest(pt.x);
    expect(Math.abs((cs.details!.changeIndex as number) - pt.at)).toBeLessThanOrEqual(2);
    expect(cs.pValue).toBeLessThan(0.05);
    const csMc = cusumTest(pt.x, { rng: new Rng(5), resamples: 500 });
    expect(csMc.pValue).toBeLessThan(0.05);
    const ch = fx.assoc.chow;
    const c = chowTest(ch.x, ch.y, ch.break);
    close(c.statistic, ch.F, 1e-8);
    close(c.pValue, ch.p, 1e-7, 1e-15);
    expect(chowTest(null, [1, 2, 3, 10, 11, 12], 3).pValue).toBeLessThan(0.01);
  });
});
