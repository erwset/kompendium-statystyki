import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  blockMaxima, bootstrapGevReturnLevel, bootstrapTailQuantile, empiricalQuantileQQ, expectedExceedances, fitGev, fitGpd,
  gevDistribution, gevLogLikelihood, gevReturnLevel, gevReturnLevelProfile, gpdDistribution, gpdLogLikelihood, meanExcess,
  minimizeNelderMead, minimizeScalar, returnLevelFromTail, shapeStability, tailExceedanceProbability, tailQuantile,
  tailQuantileProfile, thresholdExceedances, thresholdGrid,
} from '../../src/stats/extremes';
import fixtureJson from '../fixtures/missing.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).extremes;
const num = (a: (number | null)[]): number[] => a.map((v) => (v === null ? NaN : v));
const frames = Float64Array.from(num(fx.frames));
const maxima = Float64Array.from(num(fx.maxima));

function close(actual: number, expected: number, rel = 1e-9, abs = 1e-12): void {
  if (Number.isNaN(expected)) {
    expect(Number.isNaN(actual)).toBe(true);
    return;
  }
  if (!Number.isFinite(expected)) {
    expect(actual).toBe(expected);
    return;
  }
  const tol = Math.max(abs, rel * Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`oczekiwano ${expected}, jest ${actual} (tolerancja ${tol})`);
}

describe('rozkład GEV względem scipy.stats.genextreme (c = −kształt)', () => {
  for (const c of fx.gev) {
    it(`GEV(${c.loc}, ${c.scale}, ${c.shape})`, () => {
      const d = gevDistribution(c.loc, c.scale, c.shape);
      c.x.forEach((x: number, i: number) => {
        close(d.pdf(x), c.pdf[i], 1e-11);
        close(d.logPdf(x), c.logpdf[i], 1e-11, 1e-12);
        close(d.cdf(x), c.cdf[i], 1e-11);
        close(d.sf(x), c.sf[i], 1e-10);
      });
      c.p.forEach((p: number, i: number) => close(d.quantile(p), c.ppf[i], 1e-11, 1e-12));
      c.q.forEach((q: number, i: number) => close(d.quantileUpper(q), c.isf[i], 1e-11, 1e-12));
      close(d.mean, c.mean, 1e-10);
      close(d.variance, c.var, 1e-10);
    });
  }
  it('nośnik, krańce i zachowanie poza nośnikiem', () => {
    const heavy = gevDistribution(10, 2, 0.5); // dolny koniec 10 − 2/0,5 = 6
    expect(heavy.support).toEqual([6, Infinity]);
    expect(heavy.cdf(5)).toBe(0);
    expect(heavy.sf(5)).toBe(1);
    expect(heavy.pdf(5)).toBe(0);
    expect(heavy.quantile(0)).toBe(6);
    expect(heavy.quantile(1)).toBe(Infinity);
    const bounded = gevDistribution(0, 1, -0.5); // górny koniec 2
    expect(bounded.support).toEqual([-Infinity, 2]);
    expect(bounded.cdf(3)).toBe(1);
    expect(bounded.sf(3)).toBe(0);
    expect(gevDistribution(0, 1, 1.2).mean).toBe(Infinity);
    expect(gevDistribution(0, 1, 0.6).variance).toBe(Infinity);
    expect(() => gevDistribution(0, 0, 0.1)).toThrow();
    expect(() => heavy.quantile(1.5)).toThrow();
  });
  it('kształt bliski zera przechodzi płynnie w Gumbela', () => {
    const g = gevDistribution(0, 1, 0);
    const near = gevDistribution(0, 1, 1e-9);
    for (const x of [-1, 0, 2, 5]) close(near.cdf(x), g.cdf(x), 1e-7);
    close(near.quantile(0.99), g.quantile(0.99), 1e-7);
  });
  it('kwantyl odwraca dystrybuantę, dystrybuanta rośnie, losowanie ma właściwą średnią', () => {
    const d = gevDistribution(20, 3, 0.1);
    for (const p of [0.001, 0.2, 0.5, 0.9, 0.999]) close(d.cdf(d.quantile(p)), p, 1e-12);
    let prev = 0;
    for (let x = 12; x < 60; x += 2) {
      expect(d.cdf(x)).toBeGreaterThanOrEqual(prev);
      prev = d.cdf(x);
    }
    const s = d.sampleMany(new Rng(5), 20000);
    const mean = s.reduce((a, v) => a + v, 0) / s.length;
    expect(Math.abs(mean - d.mean)).toBeLessThan(4 * Math.sqrt(d.variance / s.length));
    expect(d.sampleMany(new Rng(5), 3)).toEqual(gevDistribution(20, 3, 0.1).sampleMany(new Rng(5), 3));
  });
});

describe('rozkład GPD względem scipy.stats.genpareto', () => {
  for (const c of fx.gpd) {
    it(`GPD(σ=${c.scale}, ξ=${c.shape}, próg ${c.threshold})`, () => {
      const d = gpdDistribution(c.scale, c.shape, c.threshold);
      c.x.forEach((x: number, i: number) => {
        close(d.pdf(x), c.pdf[i], 1e-11);
        close(d.logPdf(x), c.logpdf[i], 1e-11, 1e-12);
        close(d.cdf(x), c.cdf[i], 1e-11, 1e-15);
        close(d.sf(x), c.sf[i], 1e-11);
      });
      c.p.forEach((p: number, i: number) => close(d.quantile(p), c.ppf[i], 1e-11));
      c.q.forEach((q: number, i: number) => close(d.quantileUpper(q), c.isf[i], 1e-11));
      close(d.mean, c.mean, 1e-12);
      close(d.variance, c.var, 1e-12);
    });
  }
  it('poniżej progu i za górnym końcem', () => {
    const d = gpdDistribution(1, -0.5, 2); // górny koniec 2 + 1/0,5 = 4
    expect(d.support).toEqual([2, 4]);
    expect(d.cdf(1)).toBe(0);
    expect(d.sf(1)).toBe(1);
    expect(d.cdf(5)).toBe(1);
    expect(d.pdf(5)).toBe(0);
    expect(d.quantile(1)).toBe(4);
    expect(d.quantile(0)).toBe(2);
    const s = gpdDistribution(2, 0.2).sampleMany(new Rng(9), 20000);
    const mean = s.reduce((a, v) => a + v, 0) / s.length;
    expect(Math.abs(mean - 2.5)).toBeLessThan(4 * Math.sqrt(gpdDistribution(2, 0.2).variance / s.length));
  });
});

describe('log-wiarygodność', () => {
  it('GEV i GPD jak suma scipy logpdf; poza nośnikiem −Infinity', () => {
    close(gevLogLikelihood(maxima, 30, 4, 0.1), fx.gevFit.logLikAt, 1e-11);
    const exc = thresholdExceedances(frames, fx.gpdFit.threshold).excesses;
    close(gpdLogLikelihood(exc, 3, 0.2), fx.gpdFit.logLikAt, 1e-11);
    expect(gevLogLikelihood([1, 2, 100], 0, 1, -0.5)).toBe(-Infinity);
    expect(gpdLogLikelihood([1], -1, 0.1)).toBe(-Infinity);
    expect(gpdLogLikelihood([-0.1], 1, 0.1)).toBe(-Infinity);
  });
});

describe('maksima z bloków i dopasowanie GEV', () => {
  it('blockMaxima: pełne bloki, pozycje, remisy, pominięty ogon', () => {
    const r = blockMaxima([1, 5, 5, 2, 9, 0, 7], 3);
    expect(Array.from(r.maxima)).toEqual([5, 9]);
    expect(Array.from(r.positions)).toEqual([1, 4]);
    expect(r.dropped).toBe(1);
    expect(blockMaxima([], 5).blocks).toBe(0);
    expect(Array.from(blockMaxima(frames, 100).maxima)).toEqual(Array.from(maxima));
    expect(() => blockMaxima([1], 0)).toThrow();
  });
  it('fitGev = największa wiarygodność ze scipy (parametry, log-wiarygodność, błędy)', () => {
    const f = fitGev(maxima);
    close(f.logLikelihood, fx.gevFit.logLik, 1e-9);
    close(f.loc, fx.gevFit.loc, 2e-5);
    close(f.scale, fx.gevFit.scale, 2e-5);
    close(f.shape, fx.gevFit.shape, 1e-4);
    f.standardErrors.forEach((se, i) => close(se, fx.gevFit.se[i], 2e-3));
    close(gevReturnLevel(f, fx.gevFit.period), fx.gevFit.returnLevel, 1e-4);
  });
  it('fitGev: za mało danych i stałe dane', () => {
    expect(() => fitGev([1, 2])).toThrow();
    expect(() => fitGev([3, 3, 3, 3])).toThrow();
    expect(() => gevReturnLevel({ loc: 0, scale: 1, shape: 0 }, 1)).toThrow();
  });
  it('poziom zwrotu z profilu wiarygodności = scipy (minimize + brentq)', () => {
    const r = gevReturnLevelProfile(maxima, fx.gevFit.period);
    close(r.estimate, fx.gevFit.returnLevel, 1e-4);
    close(r.lower, fx.gevFit.profileLower, 1e-3);
    close(r.upper, fx.gevFit.profileUpper, 1e-3);
    expect(r.upper - r.estimate).toBeGreaterThan(r.estimate - r.lower); // ciężki ogon → przedział dłuższy w górę
    expect(r.curve.length).toBe(25);
  });
  it('bootstrap poziomu zwrotu: deterministyczny, obejmuje oszacowanie', () => {
    const a = bootstrapGevReturnLevel(maxima, 20, new Rng(3), { resamples: 30 });
    const b = bootstrapGevReturnLevel(maxima, 20, new Rng(3), { resamples: 30 });
    expect(Array.from(a.samples)).toEqual(Array.from(b.samples));
    expect(a.lower).toBeLessThan(a.estimate);
    expect(a.upper).toBeGreaterThan(a.estimate);
  });
});

describe('przekroczenia progu i GPD', () => {
  const g = fx.gpdFit;
  it('thresholdExceedances i siatka progów', () => {
    const e = thresholdExceedances([1, 5, 3, 5, 8], 4);
    expect(Array.from(e.excesses)).toEqual([1, 1, 4]);
    expect(Array.from(e.indices)).toEqual([1, 3, 4]);
    expect(e.rate).toBe(0.6);
    expect(thresholdExceedances([], 1).count).toBe(0);
    expect(Array.from(thresholdGrid([0, 10], 0, 100, 3))).toEqual([0, 5, 10]);
    expect(() => thresholdGrid([], 0, 100, 3)).toThrow();
  });
  it('wykres średniej nadwyżki = numpy', () => {
    const rows = meanExcess(frames, g.meanExcess.map((r: number[]) => r[0]));
    rows.forEach((row, i) => {
      close(row.meanExcess, g.meanExcess[i][1], 1e-10);
      expect(row.count).toBe(g.meanExcess[i][2]);
      close(row.lower, g.meanExcess[i][3], 1e-9);
    });
    const empty = meanExcess([1, 2], [5])[0];
    expect(empty.count).toBe(0);
    expect(Number.isNaN(empty.meanExcess)).toBe(true);
  });
  it('fitGpd = największa wiarygodność ze scipy', () => {
    const f = fitGpd(frames, g.threshold);
    expect(f.count).toBe(g.count);
    close(f.exceedanceRate, g.rate, 1e-15);
    close(f.logLikelihood, g.logLik, 1e-10);
    close(f.scale, g.scale, 1e-5);
    close(f.shape, g.shape, 1e-5);
    f.standardErrors.forEach((se, i) => close(se, g.se[i], 2e-3));
    expect(() => fitGpd([1, 2, 3], 2.5)).toThrow();
  });
  it('skrajny kwantyl, szansa przekroczenia, oczekiwana liczba, poziom zwrotu', () => {
    const f = fitGpd(frames, g.threshold);
    close(tailQuantile(f, 0.999), g.q999, 1e-5);
    close(tailExceedanceProbability(f, g.x200), g.prob, 1e-5);
    close(expectedExceedances(f, g.x200, 1e6), 1e6 * g.prob, 1e-5);
    close(returnLevelFromTail(f, 1000), g.q999, 1e-5);
    close(tailQuantile(f, 1 - f.exceedanceRate), g.threshold, 1e-12); // na samym progu
    expect(() => tailQuantile(f, 0.5)).toThrow();
    expect(() => tailExceedanceProbability(f, g.threshold - 1)).toThrow();
    // własność: szansa przekroczenia kwantyla p = 1 − p
    for (const p of [0.97, 0.999, 0.99999]) close(tailExceedanceProbability(f, tailQuantile(f, p)), 1 - p, 1e-9);
  });
  it('skrajny kwantyl z profilu = scipy (minimize_scalar + brentq)', () => {
    const r = tailQuantileProfile(frames, g.threshold, 0.999);
    close(r.lower, g.profileLower, 1e-3);
    close(r.upper, g.profileUpper, 1e-3);
    expect(r.lower).toBeLessThan(r.estimate);
    expect(r.upper).toBeGreaterThan(r.estimate);
  });
  it('bootstrap skrajnego kwantyla: deterministyczny, sensowny', () => {
    const a = bootstrapTailQuantile(frames, g.threshold, 0.999, new Rng(11), { resamples: 25 });
    const b = bootstrapTailQuantile(frames, g.threshold, 0.999, new Rng(11), { resamples: 25 });
    expect(Array.from(a.samples)).toEqual(Array.from(b.samples));
    expect(a.lower).toBeLessThan(a.estimate);
    expect(a.upper).toBeGreaterThan(a.estimate);
  });
  it('stabilność kształtu: dane z GPD dają podobny kształt przy różnych progach', () => {
    const d = gpdDistribution(2, 0.2);
    const data = d.sampleMany(new Rng(21), 4000);
    const rows = shapeStability(data, [0, 1, 2, 1e9]);
    expect(rows.length).toBe(3); // próg 1e9 bez przekroczeń — pominięty
    for (const r of rows) {
      expect(Math.abs(r.shape - 0.2)).toBeLessThan(4 * r.shapeStandardError);
      expect(Math.abs(r.modifiedScale - 2)).toBeLessThan(0.6);
    }
  });
  it('kwantyl–kwantyl', () => {
    const qq = empiricalQuantileQQ([3, 1, 2], (p) => p);
    expect(Array.from(qq.empirical)).toEqual([1, 2, 3]);
    expect(Array.from(qq.theoretical)).toEqual([0.25, 0.5, 0.75]);
  });
});

describe('optymalizatory', () => {
  it('Nelder–Mead: funkcja Rosenbrocka; minimizeScalar: parabola', () => {
    const r = minimizeNelderMead((p) => (1 - p[0]) ** 2 + 100 * (p[1] - p[0] ** 2) ** 2, [-1.2, 1], [0.5, 0.5]);
    close(r.point[0], 1, 1e-6);
    close(r.point[1], 1, 1e-6);
    close(minimizeScalar((x) => (x - 0.3) ** 2, -2, 2).x, 0.3, 1e-8);
    expect(() => minimizeScalar((x) => x, 1, 1)).toThrow();
  });
});
