import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/htest.json';
import { Rng } from '../../src/stats/rng';
import {
  cochranQ, dunnTest, friedmanTest, gamesHowell, kGroupPermutationTest, kruskalWallis, leveneTest, oneWayAnova, repeatedMeasuresAnova, tukeyHSD,
  twoWayAnova, welchAnova,
} from '../../src/stats/htest-groups';
import { noncentralTCdf, noncentralTSf, studentizedRangeCdf, studentizedRangeQuantile } from '../../src/stats/htest-core';
import { etaSquared } from '../../src/stats/htest-effect';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = fixtureJson as any;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}
const g3: number[][] = fx.groups.g3;

describe('rozkłady pomocnicze', () => {
  it('rozstęp studentyzowany = scipy.studentized_range (dystrybuanta i kwantyl 95%)', () => {
    for (const c of fx.groups.srange) {
      close(studentizedRangeCdf(c.q, c.k, c.df), c.cdf, 0, 2e-8);
      close(studentizedRangeQuantile(0.95, c.k, c.df), c.ppf95, 1e-6);
    }
  });

  it('niecentralny t = scipy.nct', () => {
    for (const c of fx.groups.nct) {
      close(noncentralTCdf(c.t, c.df, c.nc), c.cdf, 0, 2e-8);
      close(noncentralTSf(c.t, c.df, c.nc), c.sf, 0, 2e-8);
    }
  });

  it('dystrybuanta rozstępu rośnie i dąży do 1', () => {
    let prev = 0;
    for (let q = 0.5; q < 8; q += 0.5) {
      const c = studentizedRangeCdf(q, 4, 12);
      expect(c).toBeGreaterThanOrEqual(prev);
      prev = c;
    }
    expect(prev).toBeGreaterThan(0.999);
  });
});

describe('D. analiza wariancji i rangi', () => {
  it('jednoczynnikowa = scipy.f_oneway; eta² = SS między / SS całkowita', () => {
    const r = oneWayAnova(g3);
    close(r.statistic, fx.groups.anova.F);
    close(r.pValue, fx.groups.anova.p, 1e-9, 1e-15);
    expect(r.effects[0].value).toBeCloseTo(etaSquared(g3).value, 14);
  });

  it('Welch (wzór Welcha 1951 w numpy)', () => {
    const r = welchAnova(g3);
    close(r.statistic, fx.groups.welch.F);
    close(r.df2!, fx.groups.welch.df2);
    close(r.pValue, fx.groups.welch.p, 1e-9, 1e-15);
  });

  it('Kruskal–Wallis = scipy.kruskal (z remisami)', () => {
    for (const c of fx.groups.kruskal) {
      const r = kruskalWallis(c.groups);
      close(r.statistic, c.H);
      close(r.pValue, c.p, 1e-9, 1e-15);
    }
  });

  it('Levene i Brown–Forsythe = scipy.levene', () => {
    for (const c of fx.groups.levene) {
      const r = leveneTest(g3, c.center);
      close(r.statistic, c.W);
      close(r.pValue, c.p, 1e-9, 1e-15);
    }
  });

  it('Tukey HSD = scipy.tukey_hsd (różnica j − i, p, przedział)', () => {
    const r = tukeyHSD(g3);
    fx.groups.tukey.pairs.forEach((c: { i: number; j: number; diff: number; p: number; lo: number; hi: number }, k: number) => {
      const pair = r.pairs[k];
      expect([pair.a, pair.b]).toEqual([c.i, c.j]);
      close(pair.difference, c.diff);
      close(pair.pValue, c.p, 0, 2e-7);
      close(pair.lower!, c.lo, 1e-6);
      close(pair.upper!, c.hi, 1e-6);
    });
  });

  it('Games–Howell i Dunn (Holm)', () => {
    const gh = gamesHowell(g3);
    fx.groups.gamesHowell.forEach((c: { q: number; df: number; p: number }, k: number) => {
      close(gh.pairs[k].statistic, c.q);
      close(gh.pairs[k].df!, c.df);
      close(gh.pairs[k].pValue, c.p, 0, 2e-7);
    });
    const dn = dunnTest(fx.groups.dunnGroups);
    fx.groups.dunn.forEach((c: { z: number; pHolm: number }, k: number) => {
      close(dn.pairs[k].statistic, c.z);
      close(dn.pairs[k].pValue, c.pHolm, 1e-9, 1e-15);
    });
  });

  it('powtarzane pomiary (z ε Greenhouse’a–Geissera), Friedman = scipy, Q Cochrana', () => {
    const rm = repeatedMeasuresAnova(fx.groups.friedman.rows);
    close(rm.statistic, fx.groups.rm.F);
    close(rm.pValue, fx.groups.rm.p, 1e-9, 1e-15);
    close(rm.details!.epsilon as number, fx.groups.rm.epsilon);
    close(rm.details!.pValueGreenhouseGeisser as number, fx.groups.rm.pGG, 1e-9, 1e-15);
    const fr = friedmanTest(fx.groups.friedman.rows);
    close(fr.statistic, fx.groups.friedman.stat);
    close(fr.pValue, fx.groups.friedman.p, 1e-9, 1e-15);
    const q = cochranQ(fx.groups.cochranQ.rows);
    close(q.statistic, fx.groups.cochranQ.Q);
    close(q.pValue, fx.groups.cochranQ.p, 1e-9, 1e-15);
  });

  it('dwuczynnikowa (typ II przez regresję) — układ zrównoważony i niezrównoważony', () => {
    for (const c of fx.groups.twoWay) {
      const r = twoWayAnova(c.y, c.a, c.b);
      c.rows.forEach((row: { source: string; ss: number; df: number; F: number; p: number }, k: number) => {
        expect(r.rows[k].source).toBe(row.source);
        expect(r.rows[k].df).toBe(row.df);
        close(r.rows[k].ss, row.ss, 1e-8, 1e-10);
        close(r.rows[k].F, row.F, 1e-8);
        close(r.rows[k].pValue, row.p, 1e-7, 1e-14);
      });
    }
  });

  it('przypadki brzegowe', () => {
    expect(oneWayAnova([[1, 2, 3]]).pValue).toBeNaN();
    expect(oneWayAnova([[1], [2]]).pValue).toBeNaN();
    expect(kruskalWallis([[1, 1], [1, 1]]).pValue).toBeNaN();
    expect(welchAnova([[1, 1, 1], [2, 3, 4]]).pValue).toBeNaN();
    expect(cochranQ([[1, 1], [0, 0]]).pValue).toBeNaN();
    expect(() => friedmanTest([[1, 2, 3], [1, 2]])).toThrow();
  });

  it('permutacyjny odpowiednik analizy wariancji jest bliski F i powtarzalny', () => {
    const r1 = kGroupPermutationTest(g3, { rng: new Rng(7), resamples: 2000 });
    const r2 = kGroupPermutationTest(g3, { rng: new Rng(7), resamples: 2000 });
    expect(r1.pValue).toBe(r2.pValue);
    expect(r1.statistic).toBeCloseTo(fx.groups.anova.F, 10);
    expect(Math.abs(r1.pValue - N(fx.groups.anova.p))).toBeLessThan(0.02);
  });
});
