import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  analyzeABTest, assignByHash, clusterRobustComparison, compareBandits, compareMeans, compareProportions, effectByExposureDay,
  epsilonGreedy, equalSplit, fitNoveltyCurve, guardrailCheck, probabilityBest, sampleRatioMismatch, segmentEffects,
  simulateInterference, thompsonSampling,
} from '../../src/stats/experiments';
import fixtureJson from '../fixtures/experiments.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).experiments;

function close(actual: number, expected: number, rel = 1e-9, abs = 1e-12): void {
  const tol = Math.max(abs, rel * Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`oczekiwano ${expected}, jest ${actual} (tolerancja ${tol})`);
}

describe('przydział przez skrót i kontrola proporcji', () => {
  it('przydział jest stały, zależy od soli i trzyma udziały', () => {
    const ids = Array.from({ length: 20000 }, (_, i) => 5000 + i);
    const a = assignByHash(ids, [0.5, 0.5], 7);
    const b = assignByHash(ids, [0.5, 0.5], 7);
    const c = assignByHash(ids, [0.5, 0.5], 8);
    expect(Array.from(a)).toEqual(Array.from(b));
    let same = 0, ones = 0;
    for (let i = 0; i < ids.length; i++) {
      if (a[i] === c[i]) same++;
      ones += a[i];
    }
    expect(Math.abs(ones / ids.length - 0.5)).toBeLessThan(0.02);
    expect(Math.abs(same / ids.length - 0.5)).toBeLessThan(0.03); // inna sól ≈ niezależny podział
    const three = assignByHash(ids, [0.2, 0.3, 0.5], 1);
    const counts = [0, 0, 0];
    for (const v of three) counts[v]++;
    expect(Math.abs(counts[0] / ids.length - 0.2)).toBeLessThan(0.02);
    expect(Math.abs(counts[2] / ids.length - 0.5)).toBeLessThan(0.02);
    // udział 0 → nikt; identyfikatory tekstowe działają
    expect(Array.from(assignByHash(ids.slice(0, 100), [1, 0], 3)).every((v) => v === 0)).toBe(true);
    expect(assignByHash(['gracz-1', 'gracz-1'], [0.5, 0.5])[0]).toBe(assignByHash(['gracz-1'], [0.5, 0.5])[0]);
    expect(() => assignByHash([1], [0, 0])).toThrow();
  });
  it('SRM jak scipy.stats.chisquare', () => {
    const r = sampleRatioMismatch(fx.srm.counts);
    close(r.statistic, fx.srm.statistic);
    close(r.pValue, fx.srm.p, 1e-8);
    expect(r.mismatch).toBe(false);
    const r3 = sampleRatioMismatch(fx.srm3.counts, fx.srm3.shares);
    close(r3.statistic, fx.srm3.statistic);
    close(r3.pValue, fx.srm3.p, 1e-7, 1e-15);
    expect(r3.mismatch).toBe(true);
    expect(() => sampleRatioMismatch([10])).toThrow();
  });
});

describe('porównanie wariantów względem scipy', () => {
  for (const key of ['proportions', 'proportionsSmall'] as const) {
    it(`odsetki (${key})`, () => {
      const c = fx[key];
      const r = compareProportions(c.sA, c.nA, c.sB, c.nB);
      close(r.difference, c.difference);
      close(r.standardError, c.se);
      close(r.lower, c.lower);
      close(r.upper, c.upper);
      close(r.newcombeLower, c.newcombeLower, 1e-8);
      close(r.newcombeUpper, c.newcombeUpper, 1e-8);
      close(r.z, c.z);
      close(r.pValue, c.p, 1e-8);
      close(r.relativeLift, c.relativeLift);
      close(r.relativeLower, c.relativeLower, 1e-9);
      close(r.relativeUpper, c.relativeUpper, 1e-9);
    });
  }
  it('odsetki: przypadki brzegowe', () => {
    const zero = compareProportions(0, 100, 0, 100);
    expect(zero.difference).toBe(0);
    expect(zero.pValue).toBe(1);
    expect(Number.isNaN(zero.relativeLift)).toBe(true);
    const all = compareProportions(50, 50, 50, 50);
    expect(all.pValue).toBe(1);
    expect(() => compareProportions(5, 4, 1, 10)).toThrow();
  });
  it('średnie (Welch) i wzrost względny', () => {
    const c = fx.means;
    const r = compareMeans(c.a, c.b);
    close(r.difference, c.difference);
    close(r.standardError, c.se);
    close(r.df, c.df, 1e-9);
    close(r.lower, c.lower, 1e-9);
    close(r.upper, c.upper, 1e-9);
    close(r.t, c.t, 1e-9);
    close(r.pValue, c.p, 1e-8);
    close(r.relativeLift, c.relativeLift);
    close(r.relativeLower, c.relativeLower, 1e-9);
    close(r.relativeUpper, c.relativeUpper, 1e-9);
    expect(() => compareMeans([1], [1, 2])).toThrow();
  });
  it('metryki zabezpieczające: ok, szkoda i niejasne', () => {
    const base = Array.from({ length: 200 }, (_, i) => 10 + ((i * 37) % 11) - 5);
    const worse = base.map((v) => v - 3);
    const same = base.map((v, i) => v + (i % 2 ? 0.01 : -0.01));
    const rows = guardrailCheck([
      { name: 'retencja', a: base, b: same, higherIsBetter: true, tolerance: 1 },
      { name: 'minuty', a: base, b: worse, higherIsBetter: true, tolerance: 1 },
      { name: 'czas klatki', a: base, b: worse, higherIsBetter: false, tolerance: 0.1 },
      { name: 'szum', a: base.slice(0, 6), b: worse.slice(0, 6), higherIsBetter: true, tolerance: 0.5 },
    ]);
    expect(rows.map((r) => r.status)).toEqual(['ok', 'harm', 'ok', 'unclear']);
    expect(rows[1].worstHarm).toBeGreaterThan(rows[1].leastHarm);
    expect(() => guardrailCheck([{ name: 'x', a: base, b: base, higherIsBetter: true, tolerance: -1 }])).toThrow();
  });
});

describe('analiza testu A/B od początku do końca', () => {
  function makeTest(effect: number, srmBroken = false, harm = false) {
    const rng = new Rng(42);
    const variant: number[] = [], primary: number[] = [], covariate: number[] = [], crashes: number[] = [];
    for (let i = 0; i < 4000; i++) {
      const v = srmBroken ? (rng.float() < 0.55 ? 1 : 0) : i % 2;
      const pre = rng.normal(30, 8);
      variant.push(v);
      covariate.push(pre);
      primary.push(0.8 * pre + 6 + rng.normal(0, 4) + v * effect);
      crashes.push(rng.float() < (harm && v ? 0.2 : 0.05) ? 1 : 0);
    }
    return { variant, primary, covariate, guardrails: [{ name: 'awarie', values: crashes, higherIsBetter: false, tolerance: 0.02 }] };
  }
  it('prawdziwy efekt → wdrażaj; CUPED zwęża przedział', () => {
    const r = analyzeABTest(makeTest(1));
    expect(r.decision).toBe('ship');
    expect(r.cuped).not.toBeNull();
    expect(r.cuped!.widthRatio).toBeLessThan(0.8);
    expect(r.counts[0] + r.counts[1]).toBe(4000);
    expect(r.srm.mismatch).toBe(false);
    expect(r.guardrails[0].status).toBe('ok');
  });
  it('brak efektu → brak rozstrzygnięcia; zepsuty podział → napraw przydział; szkoda → nie wdrażaj', () => {
    expect(analyzeABTest(makeTest(0)).decision).toBe('inconclusive');
    expect(analyzeABTest(makeTest(1, true)).decision).toBe('fix-assignment');
    expect(analyzeABTest(makeTest(1, false, true)).decision).toBe('dont-ship');
    expect(analyzeABTest({ ...makeTest(-1), covariate: undefined }).decision).toBe('dont-ship');
  });
  it('złe dane', () => {
    expect(() => analyzeABTest({ variant: [0, 1, 2], primary: [1, 2, 3] })).toThrow();
    expect(() => analyzeABTest({ variant: [0, 1], primary: [1] })).toThrow();
  });
});

describe('efekt w czasie ekspozycji', () => {
  it('różnica po dniu jak w numpy', () => {
    const c = fx.exposure;
    const rows = effectByExposureDay(c.day, c.variant, c.values);
    expect(rows.length).toBe(c.rows.length);
    rows.forEach((r, d) => {
      expect(r.nA).toBe(c.rows[d].nA);
      expect(r.nB).toBe(c.rows[d].nB);
      close(r.difference, c.rows[d].difference, 1e-9);
      close(r.standardError, c.rows[d].se, 1e-8);
      close(r.lower, c.rows[d].lower, 1e-8);
      close(r.upper, c.rows[d].upper, 1e-8);
    });
  });
  it('dzień z jednym graczem → NaN, zły dzień → wyjątek', () => {
    const rows = effectByExposureDay([0, 0, 0, 0, 1], [0, 0, 1, 1, 1], [1, 2, 3, 4, 5]);
    expect(rows[0].difference).toBe(2);
    expect(Number.isNaN(rows[1].standardError)).toBe(true);
    expect(() => effectByExposureDay([-1], [0], [1])).toThrow();
    expect(() => effectByExposureDay([0.5], [0], [1])).toThrow();
  });
  it('krzywa nowości: ta sama siatka co numpy', () => {
    const c = fx.novelty;
    const r = fitNoveltyCurve(c.days, c.effects, c.weights);
    close(r.halfLife, c.halfLife);
    close(r.longRun, c.longRun, 1e-8);
    close(r.novelty, c.novelty, 1e-8);
    close(r.sse, c.sse, 1e-7);
    close(r.curve(0), c.longRun + c.novelty, 1e-8);
  });
  it('krzywa nowości odtwarza dokładne dane', () => {
    const days = Array.from({ length: 20 }, (_, i) => i);
    const eff = days.map((d) => 0.7 + 2 * Math.pow(0.5, d / 4));
    const r = fitNoveltyCurve(days, eff);
    expect(r.halfLife).toBe(4);
    close(r.longRun, 0.7, 1e-9);
    close(r.novelty, 2, 1e-9);
    expect(r.sse).toBeLessThan(1e-20);
    expect(() => fitNoveltyCurve([0, 1], [1, 2])).toThrow();
  });
});

describe('efekty w segmentach', () => {
  it('p, Holm, Q i ściąganie jak w numpy', () => {
    const c = fx.segments;
    const r = segmentEffects(c.values, c.variant, c.segment);
    const bySeg = new Map(r.rows.map((row) => [row.segment, row]));
    for (let g = 0; g < c.effects.length; g++) {
      const row = bySeg.get(g)!;
      close(row.difference, c.effects[g], 1e-9);
      close(row.standardError, c.ses[g], 1e-9);
      close(row.pValue, c.p[g], 1e-7, 1e-14);
      close(row.adjustedP, c.holm[g], 1e-7, 1e-14);
      close(row.shrunkEffect, c.shrunk[g], 1e-8);
      close(row.shrinkWeight, c.weights[g], 1e-8);
    }
    close(r.heterogeneity.q, c.q, 1e-8);
    close(r.prior.variance, c.tau2, 1e-8);
    expect(r.skipped).toEqual([]);
  });
  it('segment z jednym graczem jest pomijany; ściągnięty efekt leży między surowym a średnią', () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 5];
    const variant = [0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1];
    const seg = ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'c', 'c', 'c', 'd'];
    const r = segmentEffects(values, variant, seg, { method: 'bh' });
    expect(r.skipped).toEqual(['d']);
    expect(r.method).toBe('bh');
    for (const row of r.rows) {
      const lo = Math.min(row.difference, r.prior.mean) - 1e-12;
      const hi = Math.max(row.difference, r.prior.mean) + 1e-12;
      expect(row.shrunkEffect).toBeGreaterThanOrEqual(lo);
      expect(row.shrunkEffect).toBeLessThanOrEqual(hi);
    }
    expect(() => segmentEffects([1, 2, 3, 4], [0, 0, 1, 1], ['a', 'a', 'a', 'a'])).toThrow();
  });
});

describe('losowanie po klastrach i interferencja', () => {
  it('błąd grupowy CR1, ICC i efekt schematu jak w numpy', () => {
    const c = fx.cluster;
    const r = clusterRobustComparison(c.values, c.variant, c.clusters);
    close(r.difference, c.difference, 1e-9);
    close(r.naive.standardError, c.naiveSe, 1e-9);
    close(r.clustered.standardError, c.clusteredSe, 1e-9);
    close(r.clustered.lower, c.clusteredLower, 1e-9);
    close(r.clustered.upper, c.clusteredUpper, 1e-9);
    close(r.clustered.pValue, c.clusteredP, 1e-7, 1e-15);
    close(r.icc, c.icc, 1e-9);
    close(r.designEffect, c.designEffect, 1e-9);
    expect(r.seRatio).toBeGreaterThan(1);
    expect(() => clusterRobustComparison([1, 2], [0, 2], ['a', 'b'])).toThrow();
  });
  it('interferencja: losowanie graczy widzi efekt bezpośredni, losowanie meczów — całkowity', () => {
    const r = simulateInterference({ matches: 150, reps: 40 }, new Rng(3));
    const again = simulateInterference({ matches: 150, reps: 40 }, new Rng(3));
    expect(Array.from(r.designs.match.estimates)).toEqual(Array.from(again.designs.match.estimates));
    const tol = (sd: number) => 4 * sd / Math.sqrt(40);
    expect(Math.abs(r.designs.player.mean - r.truth.direct)).toBeLessThan(tol(r.designs.player.sd));
    expect(Math.abs(r.designs.team.mean - r.truth.direct)).toBeLessThan(tol(r.designs.team.sd));
    expect(Math.abs(r.designs.match.mean - r.truth.total)).toBeLessThan(tol(r.designs.match.sd));
    expect(r.designs.match.sd).toBeGreaterThan(r.designs.player.sd); // losowanie meczów: mniej niezależnych jednostek
    expect(() => simulateInterference({ treatShare: 1 }, new Rng(1))).toThrow();
  });
});

describe('bandyci', () => {
  const rates = [0.04, 0.06];
  it('przebiegi są powtarzalne i spójne', () => {
    const a = thompsonSampling(rates, 500, new Rng(5));
    const b = thompsonSampling(rates, 500, new Rng(5));
    expect(Array.from(a.choices)).toEqual(Array.from(b.choices));
    expect(a.pulls[0] + a.pulls[1]).toBe(500);
    expect(a.cumulativeReward[499]).toBe(a.successes[0] + a.successes[1]);
    expect(a.posterior[1].a).toBe(a.successes[1] + 1);
    for (let t = 1; t < 500; t++) expect(a.cumulativeRegret[t]).toBeGreaterThanOrEqual(a.cumulativeRegret[t - 1]);
    const eq = equalSplit(rates, 501, new Rng(1));
    expect(eq.pulls).toEqual([251, 250]);
    close(eq.cumulativeRegret[500], 251 * 0.02, 1e-9);
  });
  it('epsilon = 0 trzyma się najlepszego dotąd; epsilon = 1 losuje', () => {
    const greedy = epsilonGreedy([0, 1], 100, 0, new Rng(2));
    expect(greedy.pulls[1]).toBeGreaterThanOrEqual(98);
    const random = epsilonGreedy([0.5, 0.5], 2000, 1, new Rng(2));
    expect(Math.abs(random.pulls[0] / 2000 - 0.5)).toBeLessThan(0.05);
    expect(() => epsilonGreedy(rates, 10, 2, new Rng(1))).toThrow();
  });
  it('wariant pewny: Thompson szybko przestaje tracić', () => {
    const r = thompsonSampling([0, 1], 300, new Rng(9));
    expect(r.cumulativeRegret[299]).toBeLessThan(15);
    expect(r.bestArmShare[299]).toBeGreaterThan(0.95);
  });
  it('porównanie: Thompson traci mniej niż równy podział', () => {
    const c = compareBandits([0.05, 0.08, 0.1], 1500, 12, new Rng(21));
    expect(c.strategies.length).toBe(3);
    const [eq, eps, ts] = c.finalRegretMean;
    expect(ts).toBeLessThan(eq);
    expect(eps).toBeLessThan(eq);
    expect(c.bestArmShare[2]).toBeGreaterThan(c.bestArmShare[0]);
    close(c.bestArmShare[0], 1 / 3, 1e-9);
    expect(c.meanRegret[0][1499]).toBeCloseTo(eq, 9);
  });
  it('szansa bycia najlepszym', () => {
    const p = probabilityBest([30, 60], [970, 940], 4000, new Rng(4));
    close(p[0] + p[1], 1);
    expect(p[1]).toBeGreaterThan(0.99);
    const tie = probabilityBest([10, 10], [90, 90], 4000, new Rng(4));
    expect(Math.abs(tie[0] - 0.5)).toBeLessThan(0.04);
    expect(() => probabilityBest([1], [1], 10, new Rng(1))).toThrow();
  });
  it('złe dane', () => {
    expect(() => thompsonSampling([0.5], 10, new Rng(1))).toThrow();
    expect(() => thompsonSampling([0.5, 1.2], 10, new Rng(1))).toThrow();
    expect(() => equalSplit([0.1, 0.2], 0, new Rng(1))).toThrow();
  });
  it('wydajność: Thompson 2 warianty × 10 000 kroków', () => {
    const t0 = performance.now();
    thompsonSampling(rates, 10000, new Rng(1));
    const ms = performance.now() - t0;
    console.log(`thompsonSampling 10 000 kroków: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(500);
    const ids = Array.from({ length: 100000 }, (_, i) => i);
    const t1 = performance.now();
    assignByHash(ids, [0.5, 0.5], 3);
    const t2 = performance.now();
    compareBandits([0.05, 0.08], 2000, 20, new Rng(1));
    const t3 = performance.now();
    effectByExposureDay(Array.from(ids, (i) => i % 28), Array.from(ids, (i) => i % 2), Array.from(ids, (i) => (i * 7919) % 101));
    const t4 = performance.now();
    console.log(`assignByHash 100 000 id: ${(t2 - t1).toFixed(1)} ms; compareBandits 2000 kroków × 20 powtórzeń × 3 strategie: ${(t3 - t2).toFixed(1)} ms; effectByExposureDay 100 000 wierszy: ${(t4 - t3).toFixed(1)} ms`);
  });
});
