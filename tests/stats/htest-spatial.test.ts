import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/htest.json';
import { Rng } from '../../src/stats/rng';
import {
  clarkEvans, densityMapComparison, distanceBandWeights, energyDistanceTest, getisOrdGiStar, hotellingT2, knnWeights, moransI, quadratCountTest,
  rayleighTest, ripleyK,
} from '../../src/stats/htest-spatial';
import { coxRegression, grubbsTest, kaplanMeier, logRankTest } from '../../src/stats/htest-survival';
import type { Alternative } from '../../src/stats/htest-core';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = fixtureJson as any;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}

describe('H. przestrzeń', () => {
  it('zliczenia w komórkach (wskaźnik rozproszenia)', () => {
    const q = fx.spatial.quadrat;
    const r = quadratCountTest(q.counts, 'greater');
    close(r.statistic, q.chi2);
    close(r.pValue, q.pGreater, 1e-9, 1e-15);
    expect(quadratCountTest([0, 0, 0]).pValue).toBeNaN();
  });

  it('Clark–Evans (2D i 3D) i K Ripleya bez poprawki brzegowej', () => {
    for (const c of fx.spatial.clark) {
      const r = clarkEvans(c.points, c.volume);
      close(r.statistic, c.R);
      close(r.steps.find((s) => s.key === 'z')!.value as number, c.z);
      close(r.pValue, c.p, 1e-9, 1e-15);
      const dim = c.points[0].length;
      const side = dim === 3 ? 10 : 10;
      const box = { min: new Array(dim).fill(0), max: new Array(dim).fill(side) };
      const k = ripleyK(c.points, box, c.radii);
      k.K.forEach((v, i) => close(v, c.K[i]));
      k.L.forEach((v, i) => close(v, c.L[i]));
    }
    // skupiona chmura 2D: R < 1 i istotnie
    expect(clarkEvans(fx.spatial.clark[1].points, 100, { alternative: 'less' }).pValue).toBeLessThan(0.05);
  });

  it('K Ripleya: koperta z symulacji wykrywa skupienie chmury skupionej', () => {
    const c = fx.spatial.clark[1];
    const k = ripleyK(c.points, { min: [0, 0], max: [10, 10] }, [0.5, 1, 1.5], { rng: new Rng(1), simulations: 39 });
    expect(k.lower.length).toBe(3);
    expect(k.clusteredAt.length).toBeGreaterThan(0);
  });

  it('I Morana (wariancja z randomizacji) i Gi* Getisa–Orda', () => {
    const m = fx.spatial.moran;
    const W = distanceBandWeights(m.grid, m.radius);
    const r = moransI(m.values, W);
    close(r.statistic, m.I, 1e-10);
    close(r.steps.find((s) => s.key === 'z')!.value as number, m.z, 1e-9);
    close(r.pValue, m.p, 1e-8, 1e-15);
    const g = getisOrdGiStar(m.values, W);
    g.z.forEach((v, i) => close(v, m.Gi[i], 1e-9, 1e-12));
    const perm = moransI(m.values, W, { rng: new Rng(2), resamples: 499 });
    expect((perm.details!.pValuePermutation as number) < 0.05).toBe(r.pValue < 0.05);
    const knn = knnWeights(m.grid, 4);
    expect(knn.every((row) => row.reduce((a, b) => a + b, 0) === 4)).toBe(true);
  });

  it('Hotelling T², odległość energetyczna (3D i 1D = scipy.energy_distance²)', () => {
    const h = fx.spatial.hotelling;
    const r = hotellingT2(h.a, h.b);
    close(r.statistic, h.T2, 1e-9);
    close(r.pValue, h.p, 1e-8, 1e-15);
    const e = energyDistanceTest(h.a, h.b, { rng: new Rng(3), resamples: 199 });
    close(e.effects[0].value, h.energy, 1e-10);
    const e1 = energyDistanceTest(h.a1d.map((v: number) => [v]), h.b1d.map((v: number) => [v]), { rng: new Rng(3), resamples: 99 });
    close(e1.effects[0].value, h.energy1d, 1e-9);
    expect(hotellingT2([[0, 0, 0]], [[1, 1, 1]]).pValue).toBeNaN();
  });

  it('Rayleigh (2D: wzór Zara, 3D: chi² o 3 stopniach)', () => {
    const r = fx.spatial.rayleigh;
    const r2 = rayleighTest(r.angles);
    close(r2.statistic, r.Z, 1e-10);
    close(r2.pValue, r.p, 1e-9, 1e-15);
    const r3 = rayleighTest(r.vectors);
    close(r3.statistic, r.S3, 1e-6);
    close(r3.pValue, r.p3, 1e-5, 1e-12);
  });

  it('mapy gęstości: tasowanie sesji; brak zmiany → duże p, przeniesiony ruch → małe p', () => {
    const rng = new Rng(4);
    const session = (shift: number) => Array.from({ length: 6 }, (_, c) => Math.round(20 + (c === 0 ? shift : 0) + rng.normal(0, 3)));
    const before = Array.from({ length: 8 }, () => session(0));
    const after = Array.from({ length: 8 }, () => session(25));
    const r = densityMapComparison(before, after, { rng: new Rng(5), resamples: 500 });
    expect(r.pValue).toBeLessThan(0.01);
    const same = densityMapComparison(before.slice(0, 4), before.slice(4), { rng: new Rng(6), resamples: 500 });
    expect(same.pValue).toBeGreaterThan(0.05);
  });
});

describe('I. czas do zdarzenia, J. wartości odstające', () => {
  const km = fx.surv.km;
  it('Kaplan–Meier = scipy.stats.ecdf (odsetek przetrwałych, przedziały linear i log-log)', () => {
    const lin = kaplanMeier(km.times, km.events, { ciMethod: 'linear' });
    const ll = kaplanMeier(km.times, km.events);
    expect(lin.rows.map((r) => r.time)).toEqual(km.at);
    lin.rows.forEach((row, i) => {
      close(row.survival, km.S[i], 1e-12);
      close(row.lower, km.linLo[i], 1e-9);
      close(row.upper, km.linHi[i], 1e-9);
      close(ll.rows[i].lower, km.llLo[i], 1e-9);
      close(ll.rows[i].upper, km.llHi[i], 1e-9);
    });
    expect(lin.survivalAt(-1)).toBe(1);
  });

  it('log-rank = scipy.logrank (te same strony)', () => {
    for (const c of fx.surv.logrank.tests) {
      const r = logRankTest(km.times, km.events, fx.surv.logrank.timesB, fx.surv.logrank.eventsB, c.alt as Alternative);
      close(r.statistic, c.z, 1e-9);
      close(r.pValue, c.p, 1e-8, 1e-15);
    }
  });

  it('model Coxa = maksimum wiarygodności częściowej (scipy.optimize) i błędy z hesjanu', () => {
    const c = fx.surv.cox;
    const r = coxRegression(c.times, c.events, c.X);
    r.coefficients.forEach((b, i) => close(b, c.beta[i], 1e-5, 1e-6));
    r.standardErrors.forEach((s, i) => close(s, c.se[i], 1e-4));
    close(r.likelihoodRatio.statistic, c.lr, 1e-6);
  });

  it('Grubbs', () => {
    const g = fx.surv.grubbs;
    const r = grubbsTest(g.x);
    close(r.statistic, g.G, 1e-12);
    close(r.pValue, g.p, 1e-9, 1e-15);
    close(grubbsTest(g.x, 'greater').pValue, g.pMax, 1e-9, 1e-15);
    expect(r.details!.value).toBe(12.6);
    expect(grubbsTest([1, 1, 1]).pValue).toBeNaN();
  });
});
