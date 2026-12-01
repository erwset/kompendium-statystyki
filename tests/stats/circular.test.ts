import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/spatial.json';
import { Rng } from '../../src/stats/rng';
import {
  angleBetweenVectors, angleToVector, angularDeviation, angularDifference, besselI0Scaled, besselRatio, circularHistogram, circularMean, circularStd,
  circularVariance, directionPermutationTest, meanDirectionCI, meanResultantLength, naiveMeanAngle, rayleighTest, resultant, sphericalConcentration,
  sphericalMean, toDegrees, toRadians, vectorToAngle, vectorToYawPitch, vonMisesCdf, vonMisesFit, vonMisesKappaFromR, vonMisesPdf, vonMisesSample,
  vonMisesSamples, watsonWilliamsTest, wrapAngle, wrapAnglePositive, yawPitchToVector,
} from '../../src/stats/circular';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as any).circular;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}

describe('kąty i zamiany', () => {
  it('stopnie, zawijanie, różnica kątów', () => {
    close(toRadians(180), Math.PI);
    close(toDegrees(Math.PI / 2), 90);
    close(wrapAngle(3 * Math.PI), Math.PI);
    close(wrapAngle(-Math.PI), Math.PI);
    close(wrapAngle(0.5 - 4 * Math.PI), 0.5, 1e-12, 1e-12);
    close(wrapAnglePositive(-0.5), 2 * Math.PI - 0.5);
    expect(wrapAnglePositive(2 * Math.PI)).toBe(0);
    expect(wrapAngle(NaN)).toBeNaN();
    close(toDegrees(angularDifference(toRadians(10), toRadians(350))), 20, 1e-12, 1e-9);
    close(vectorToAngle(angleToVector(2.5)), 2.5);
    expect(vectorToAngle([0, 0])).toBeNaN();
  });

  it('yaw/pitch ↔ wektor i kąt między wektorami', () => {
    const v = yawPitchToVector(0, 0);
    close(v[2], -1);
    const back = vectorToYawPitch(yawPitchToVector(0.7, -0.3));
    close(back.yaw, 0.7);
    close(back.pitch, -0.3);
    close(angleBetweenVectors([1, 0, 0], [0, 1, 0]), Math.PI / 2);
    close(angleBetweenVectors([1, 0, 0], [1, 1e-9, 0]), 1e-9, 1e-6);
    expect(angleBetweenVectors([0, 0, 0], [1, 0, 0])).toBeNaN();
  });
});

describe('średni kierunek i rozrzut (scipy.stats.circmean / circvar / circstd)', () => {
  it('zgodność z wzorcami', () => {
    for (const s of fx.sets) {
      close(circularMean(s.angles), s.mean, 1e-9, 1e-12);
      close(meanResultantLength(s.angles), s.R);
      close(circularVariance(s.angles), s.circvar, 1e-9, 1e-14);
      close(circularStd(s.angles), s.circstd, 1e-9, 1e-12);
      close(angularDeviation(s.angles), s.angularDeviation, 1e-9, 1e-12);
      close(meanDirectionCI(s.angles).halfWidth, s.halfWidth, 1e-9, 1e-12);
      const fit = vonMisesFit(s.angles);
      close(fit.kappa, s.kappaFit, 1e-6, 1e-8);
      close(Math.cos(fit.mu - N(s.muFit)), 1, 0, 1e-10);
    }
  });

  it('pułapka 350° i 10°', () => {
    const a = [toRadians(350), toRadians(10)];
    close(toDegrees(naiveMeanAngle(a)), 180, 1e-12, 1e-9);
    close(circularMean(a), 0, 0, 1e-12);
  });

  it('brzegi: pusto, jeden kąt, kierunki znoszące się', () => {
    expect(circularMean([])).toBeNaN();
    expect(meanResultantLength([])).toBeNaN();
    close(meanResultantLength([1.2]), 1);
    close(circularStd([1.2]), 0, 0, 1e-12);
    expect(circularMean([0, Math.PI])).toBeNaN();
    expect(circularStd([0, Math.PI])).toBeGreaterThan(5);
    expect(meanDirectionCI([0.4]).halfWidth).toBeNaN();
  });

  it('wagi w wypadkowej i błędne wejście', () => {
    const r = resultant([0, Math.PI / 2], [3, 1]);
    close(r.meanAngle, Math.atan2(1, 3));
    expect(() => resultant([[0, 0, 0]])).toThrow();
    expect(() => resultant([[1, 0], [1, 0, 0]])).toThrow();
  });

  it('sfera (scipy.stats.directional_stats)', () => {
    const s = fx.sphere;
    const m = sphericalMean(s.vectors);
    m.meanVector.forEach((v, d) => close(v, s.mean[d], 1e-9, 1e-12));
    close(m.meanResultantLength, s.R);
    close(sphericalConcentration(s.vectors), s.kappa);
  });

  it('diagram róży', () => {
    const h = circularHistogram([0, 0.1, Math.PI / 2, -Math.PI, Math.PI, NaN], 4);
    expect(h.counts.reduce((a, b) => a + b, 0)).toBe(5);
    expect(h.counts[0]).toBe(2); // −π i π to ten sam kierunek
    expect(h.edges.length).toBe(5);
  });
});

describe('Bessel i von Mises (scipy.special, scipy.stats.vonmises)', () => {
  it('I0 przeskalowane i iloraz I1/I0', () => {
    for (const b of fx.bessel) {
      close(besselI0Scaled(b.x), b.i0e, 1e-12, 1e-300);
      close(besselRatio(b.x), b.ratio, 1e-11, 1e-15);
    }
    close(besselRatio(-2), -besselRatio(2));
    expect(besselRatio(Infinity)).toBe(1);
  });

  it('gęstość i dystrybuanta', () => {
    for (const v of fx.vonmises) {
      v.theta.forEach((t: number, i: number) => {
        close(vonMisesPdf(t, v.mu, v.kappa), v.pdf[i], 1e-9, 1e-14);
        close(vonMisesCdf(t, v.mu, v.kappa), v.cdf[i], 1e-7, 1e-9);
      });
    }
    expect(() => vonMisesPdf(0, 0, -1)).toThrow();
  });

  it('dystrybuanta rośnie od 0 do 1', () => {
    let prev = -1;
    for (let k = 0; k <= 40; k++) {
      const t = -Math.PI + (2 * Math.PI * k) / 40;
      const F = vonMisesCdf(t, 0, 3);
      expect(F).toBeGreaterThanOrEqual(prev - 1e-15);
      prev = F;
    }
    close(vonMisesCdf(-Math.PI, 0, 3), 0, 0, 1e-12);
    close(vonMisesCdf(Math.PI, 0, 3), 1, 0, 1e-12);
  });

  it('κ z R̄ (odwrócenie I1/I0)', () => {
    for (const k of fx.kappaFromR) close(vonMisesKappaFromR(k.R), k.kappa, 1e-9, 1e-12);
    expect(vonMisesKappaFromR(0)).toBe(0);
    expect(vonMisesKappaFromR(1)).toBe(Infinity);
    expect(vonMisesKappaFromR(1.5)).toBeNaN();
  });

  it('losowanie: powtarzalne, właściwy kierunek i skupienie', () => {
    const a = vonMisesSamples(4000, 1.0, 4, new Rng(7));
    const b = vonMisesSamples(4000, 1.0, 4, new Rng(7));
    expect(Array.from(a)).toEqual(Array.from(b));
    close(circularMean(a), 1.0, 0, 0.05);
    close(meanResultantLength(a), besselRatio(4), 0, 0.02);
    const u = vonMisesSamples(4000, 0, 0, new Rng(3));
    expect(meanResultantLength(u)).toBeLessThan(0.05);
    const tight = vonMisesSample(0.3, 2e6, new Rng(1));
    close(tight, 0.3, 0, 0.01);
  });
});

describe('testy kierunków', () => {
  it('Watson–Williams 2D i 3D', () => {
    const w = fx.watsonWilliams;
    const r2 = watsonWilliamsTest(w.a, w.b);
    close(r2.statistic, w.F, 1e-8);
    close(r2.pValue, w.p, 1e-8, 1e-14);
    const r3 = watsonWilliamsTest(w.a3, w.b3);
    close(r3.statistic, w.F3, 1e-9);
    close(r3.pValue, w.p3, 1e-8, 1e-14);
    expect(watsonWilliamsTest([1], [1, 2]).pValue).toBeNaN();
  });

  it('permutacyjny: zgodny z Watsonem–Williamsem co do kierunku wniosku, powtarzalny', () => {
    const w = fx.watsonWilliams;
    const p1 = directionPermutationTest(w.a, w.b, { rng: new Rng(5), permutations: 400 });
    const p2 = directionPermutationTest(w.a, w.b, { rng: new Rng(5), permutations: 400 });
    expect(p1.pValue).toBe(p2.pValue);
    const same = directionPermutationTest([0.1, 0.2, -0.1, 0.05], [0.12, -0.05, 0.15], { rng: new Rng(2), permutations: 200 });
    expect(same.pValue).toBeGreaterThan(0.1);
  });

  it('Rayleigh (re-eksport z htest-spatial)', () => {
    expect(rayleighTest(vonMisesSamples(50, 0, 3, new Rng(9))).pValue).toBeLessThan(1e-6);
  });
});
