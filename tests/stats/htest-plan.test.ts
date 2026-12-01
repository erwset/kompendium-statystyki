import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/htest.json';
import { Rng } from '../../src/stats/rng';
import {
  groupSequentialCrossing, minimumDetectableEffectT, minimumDetectableProportion, nonInferiorityTest, obrienFlemingBoundary, pocockBoundary,
  powerProportions, powerTTest, pValueDensity, sampleSizeProportions, sampleSizeTTest, simulatePeeking, simulatePowerProportions,
  simulatePowerTTest, simulatePValues, tostOneSample, tostPaired, tostTwoSample,
} from '../../src/stats/htest-plan';
import { adjustBenjaminiHochberg, adjustBonferroni, adjustHolm, adjustPValues } from '../../src/stats/htest-multiple';
import { oneSampleTTest } from '../../src/stats/htest-one';
import { ksTwoSample, mannWhitneyU, twoSamplePermutation, welchTTest } from '../../src/stats/htest-two';
import { signFlipTest } from '../../src/stats/htest-one';
import { kGroupPermutationTest, tukeyHSD } from '../../src/stats/htest-groups';
import { shapiroWilk } from '../../src/stats/htest-fit';
import { studentizedRangeSf } from '../../src/stats/htest-core';
import type { TDesign } from '../../src/stats/htest-plan';
import type { Alternative } from '../../src/stats/htest-core';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = fixtureJson as any;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}

describe('moc i liczebność', () => {
  it('moc testu t = scipy.nct (z drugim ogonem)', () => {
    for (const c of fx.plan.powerT) {
      close(powerTTest({ effect: c.effect, n: c.n, design: c.design as TDesign, alternative: c.alt as Alternative }), c.power, 0, 2e-8);
    }
    expect(powerTTest({ effect: 0, n: 30 })).toBeCloseTo(0.05, 7);
  });

  it('liczebność i najmniejszy wykrywalny efekt odwracają moc', () => {
    for (const c of fx.plan.sampleSize) expect(sampleSizeTTest({ effect: c.effect })).toBe(c.n);
    const d = minimumDetectableEffectT({ n: 64 });
    expect(powerTTest({ effect: d, n: 64 })).toBeCloseTo(0.8, 8);
    expect(sampleSizeTTest({ effect: 0 })).toBe(Infinity);
  });

  it('moc symulowana zgadza się z rachunkiem (w granicach błędu Monte Carlo)', () => {
    const calc = powerTTest({ effect: 0.5, n: 30 });
    const sim = simulatePowerTTest({ effect: 0.5, n: 30, rng: new Rng(1), simulations: 2000 });
    expect(Math.abs(sim.power - calc)).toBeLessThan(4 * sim.standardError);
    const calcP = powerProportions({ pA: 0.1, pB: 0.15, n: 500 });
    const simP = simulatePowerProportions({ pA: 0.1, pB: 0.15, n: 500, rng: new Rng(2), simulations: 1500 });
    expect(Math.abs(simP.power - calcP)).toBeLessThan(4 * simP.standardError + 0.01);
  });

  it('moc i liczebność dla odsetków (wzór klasyczny)', () => {
    for (const c of fx.plan.powerProp) {
      close(powerProportions({ pA: c.pA, pB: c.pB, n: c.n }), c.power, 1e-12);
      expect(sampleSizeProportions({ pA: c.pA, pB: c.pB })).toBe(c.nRequired);
    }
    const p = minimumDetectableProportion({ pA: 0.1, n: 1000 });
    expect(powerProportions({ pA: 0.1, pB: p, n: 1000 })).toBeCloseTo(0.8, 8);
  });
});

describe('wiele porównań', () => {
  it('Bonferroni, Holm, BH = scipy.false_discovery_control / wzory', () => {
    const a = fx.plan.adjust;
    adjustBenjaminiHochberg(a.p).adjusted.forEach((v, i) => close(v, a.bh[i], 1e-12));
    adjustHolm(a.p).adjusted.forEach((v, i) => close(v, a.holm[i], 1e-12));
    adjustBonferroni(a.p).adjusted.forEach((v, i) => close(v, a.bonf[i], 1e-12));
    // kolejność odrzuceń: BH ≥ Holm ≥ Bonferroni
    expect(adjustBenjaminiHochberg(a.p).discoveries).toBeGreaterThanOrEqual(adjustHolm(a.p).discoveries);
    expect(adjustHolm(a.p).discoveries).toBeGreaterThanOrEqual(adjustBonferroni(a.p).discoveries);
    expect(adjustPValues(a.p, 'none').adjusted).toEqual(a.p);
    expect(adjustHolm([]).rows).toEqual([]);
    expect(() => adjustHolm([1.2])).toThrow();
  });

  it('wiersze kroków: progi Holma alfa/(m − i + 1), BH i·alfa/m', () => {
    const r = adjustHolm([0.01, 0.04, 0.03]);
    [0.05 / 3, 0.05 / 2, 0.05].forEach((t, i) => expect(r.rows[i].threshold).toBeCloseTo(t, 15));
    const bh = adjustBenjaminiHochberg([0.01, 0.04, 0.03]);
    [0.05 / 3, (2 * 0.05) / 3, 0.05].forEach((t, i) => expect(bh.rows[i].threshold).toBeCloseTo(t, 15));
  });
});

describe('równoważność', () => {
  it('TOST dla dwóch grup = dwa jednostronne Welche (scipy)', () => {
    for (const c of fx.plan.tost) {
      const r = tostTwoSample(fx.two.a, fx.two.b, c.low, c.high);
      close(r.pValue, c.p, 1e-9, 1e-15);
      close(r.ci!.lower, c.lo, 1e-10);
      close(r.ci!.upper, c.hi, 1e-10);
      expect(r.details!.equivalent).toBe(r.ci!.lower > c.low && r.ci!.upper < c.high);
    }
  });

  it('TOST jednej próby i par; „nie gorzej niż"', () => {
    const xs = [0.1, -0.2, 0.05, 0.3, -0.1, 0.0, 0.15, -0.05, 0.2, -0.15];
    const r = tostOneSample(xs, -0.5, 0.5);
    expect(r.pValue).toBeCloseTo(Math.max(oneSampleTTest(xs, -0.5, 'greater').pValue, oneSampleTTest(xs, 0.5, 'less').pValue), 14);
    expect(r.details!.equivalent).toBe(true);
    const zeros = xs.map(() => 0);
    expect(tostPaired(zeros, xs, -0.5, 0.5).pValue).toBeCloseTo(r.pValue, 14);
    const ni = nonInferiorityTest(fx.two.a, fx.two.b, 0.5);
    expect(ni.pValue).toBeCloseTo(welchTTest(fx.two.a, (fx.two.b as number[]).map((v) => v + 0.5), 'greater').pValue, 14);
    expect(() => tostOneSample(xs, 1, -1)).toThrow();
  });
});

describe('podglądanie i granice sekwencyjne', () => {
  it('szansa przekroczenia granic = scipy.multivariate_normal (rachunek rekurencyjny)', () => {
    for (const c of fx.plan.sequential) close(groupSequentialCrossing(c.boundaries).total, c.total, 0, 2e-4);
    close(groupSequentialCrossing([1.959963984540054]).total, 0.05, 1e-12);
  });

  it('granice Pococka i O’Briena–Fleminga = tablice (Jennison i Turnbull)', () => {
    for (const k of ['2', '3', '4', '5']) {
      close(pocockBoundary(Number(k)).boundaries[0], fx.plan.pocock[k], 0, 2e-3);
      const obf = obrienFlemingBoundary(Number(k));
      close(obf.boundaries[obf.boundaries.length - 1], fx.plan.obf[k], 0, 2e-3);
      expect(obf.spent.reduce((a, b) => a + b, 0)).toBeCloseTo(0.05, 4);
    }
  });

  it('podglądanie 20 razy przy progu 1,96 daje > 20% fałszywych alarmów; granica Pococka wraca do ≈ 5%', () => {
    const naive = simulatePeeking({ rng: new Rng(3), looks: 20, perLook: 10, simulations: 1500 });
    expect(naive.cumulativeRejection[19]).toBeGreaterThan(0.2);
    expect(Math.abs(naive.fixedDesignRejection - 0.05)).toBeLessThan(0.02);
    const fixed = simulatePeeking({ rng: new Rng(4), looks: 5, perLook: 10, simulations: 1500, boundaries: pocockBoundary(5).boundaries });
    expect(Math.abs(fixed.cumulativeRejection[4] - 0.05)).toBeLessThan(0.02);
    expect(naive.cumulativeRejection.every((v, i, arr) => i === 0 || v >= arr[i - 1])).toBe(true);
  });
});

describe('rozkład wartości p', () => {
  it('bez efektu wartości p są jednostajne, z efektem stłoczone przy zerze', () => {
    const none = simulatePValues({ rng: new Rng(5), n: 20, simulations: 2000 });
    const share = (ps: Float64Array, t: number) => ps.filter((p) => p < t).length / ps.length;
    expect(Math.abs(share(none, 0.05) - 0.05)).toBeLessThan(0.015);
    expect(Math.abs(share(none, 0.5) - 0.5)).toBeLessThan(0.04);
    const some = simulatePValues({ rng: new Rng(6), n: 20, effect: 0.8, simulations: 2000 });
    expect(share(some, 0.05)).toBeGreaterThan(0.6);
  });

  it('gęstość teoretyczna: 1 bez efektu, całkuje się do 1 z efektem', () => {
    expect(pValueDensity(0.3, 0)).toBeCloseTo(1, 14);
    // całkujemy po u = −ln p (gęstość rośnie bez granic przy p → 0): szansa(p < próg) = całka od −ln(próg) do ∞ z gęstość(e^−u) × e^−u
    const massBelow = (threshold: number) => {
      let total = 0;
      const du = 0.001;
      for (let u = -Math.log(threshold) + du / 2; u < 80; u += du) {
        const p = Math.exp(-u);
        total += pValueDensity(p, 2) * p * du;
      }
      return total;
    };
    expect(massBelow(1)).toBeCloseTo(1, 4);
    // dwustronnie przy przesunięciu 2: szansa p < 0,05 = moc testu z = Φ(2 − 1,96) + Φ(−2 − 1,96) ≈ 0,51604
    expect(massBelow(0.05)).toBeCloseTo(0.51604, 4);
  });
});

describe('wydajność (pomiar do raportu)', () => {
  it('mierzy czasy typowych wywołań', () => {
    const rng = new Rng(8);
    const xs = Array.from({ length: 100 }, () => rng.normal());
    const ys = Array.from({ length: 100 }, () => rng.normal(0.2, 1));
    const time = (label: string, reps: number, fn: () => unknown) => {
      const t0 = performance.now();
      for (let i = 0; i < reps; i++) fn();
      const per = (performance.now() - t0) / reps;
      console.log(`[wydajność] ${label}: ${per < 1 ? (per * 1000).toFixed(1) + ' µs' : per.toFixed(2) + ' ms'}`);
      return per;
    };
    expect(time('welchTTest n=100+100', 2000, () => welchTTest(xs, ys))).toBeLessThan(1);
    time('oneSampleTTest n=100', 2000, () => oneSampleTTest(xs));
    time('powerTTest', 200, () => powerTTest({ effect: 0.3, n: 50 }));
    time('sampleSizeTTest d=0,2', 5, () => sampleSizeTTest({ effect: 0.2 }));
    time('simulatePowerTTest 1000 symulacji n=30+30', 3, () => simulatePowerTTest({ effect: 0.5, n: 30, rng, simulations: 1000 }));
    time('pocockBoundary(5)', 2, () => pocockBoundary(5));
    time('pocockBoundary(20)', 1, () => pocockBoundary(20));
    time('studentizedRangeSf', 200, () => studentizedRangeSf(3.2, 4, 20));
    time('tukeyHSD 3 grupy', 20, () => tukeyHSD(fx.groups.g3));
    time('mannWhitneyU 100+100', 500, () => mannWhitneyU(xs, ys));
    time('ksTwoSample 100+100 (dokładny)', 50, () => ksTwoSample(xs, ys));
    time('shapiroWilk n=1000', 50, () => shapiroWilk(Array.from({ length: 1000 }, (_, i) => Math.sin(i) * 3 + i / 500)));
    time('signFlipTest n=100, 10 000 losowań', 2, () => signFlipTest(xs, { rng, resamples: 10000 }));
    time('twoSamplePermutation 100+100, 10 000 tasowań', 2, () => twoSamplePermutation(xs, ys, { rng, resamples: 10000 }));
    time('kGroupPermutationTest 3 grupy, 10 000 tasowań', 2, () => kGroupPermutationTest(fx.groups.g3, { rng, resamples: 10000 }));
  }, 30000);
});
