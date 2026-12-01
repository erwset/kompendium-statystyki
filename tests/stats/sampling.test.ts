import { describe, expect, it } from 'vitest';
import { betaDist } from '../../src/stats/dist';
import { Rng } from '../../src/stats/rng';
import {
  adaptiveLimitSample,
  aliasFrequency,
  antitheticMonteCarlo,
  bernoulliSample,
  bernoulliSizeRange,
  blockSample,
  categoryVanishChance,
  clusterMeanEstimate,
  compareMonteCarlo,
  compositionChiSquare,
  countsByPeriod,
  designEffect,
  drawFromProbabilities,
  effectiveSampleSize,
  finitePopulationCorrection,
  groupCompleteness,
  groupSample,
  hajekMean,
  hashSample,
  horvitzThompsonMean,
  horvitzThompsonTotal,
  importanceMonteCarlo,
  intraclassCorrelation,
  isSampledFastEnough,
  kishEffectiveSize,
  ksTwoSample,
  minimumSampleRate,
  monteCarloIntegral,
  monteCarloVolume,
  oversampleRare,
  powerTwoMeans,
  powerTwoProportions,
  ruleOfThree,
  sampleAtLevel,
  sampledJoin,
  sampleRatioMismatch,
  samplePeriodicSignal,
  sampleSizeMean,
  sampleSizePercentile,
  sampleSizeProportion,
  sampleSizeRareEvent,
  sampleSizeToSeeEvent,
  sampleSizeTwoMeans,
  sampleSizeTwoProportions,
  scaleUpCount,
  simpleRandomSample,
  simulateMeanMargin,
  simulatePercentileMargin,
  simulatePowerTwoMeans,
  simulatePowerTwoProportions,
  simulateProportionMargin,
  simulateRareEvent,
  srsMeanEstimate,
  srsProportionEstimate,
  stratifiedAllocation,
  stratifiedMeanEstimate,
  stratifiedMonteCarlo,
  stratifiedSample,
  stratifiedStandardError,
  stratumSizes,
  subsampleSurvival,
  systematicAllStarts,
  systematicSample,
  systematicStep,
  twoStageSample,
  type Stratum,
} from '../../src/stats/sampling';
import fixtureJson from '../fixtures/sampling.json';

type Num = number | string;
function num(v: Num): number {
  if (typeof v === 'number') return v;
  if (v === 'Infinity') return Infinity;
  if (v === 'NaN') return NaN;
  throw new Error(`nieznana wartość ${v}`);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = fixtureJson as any;

function close(actual: number, expected: number, rel = 1e-10): void {
  if (!Number.isFinite(expected)) {
    expect(actual).toBe(expected);
    return;
  }
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(rel * Math.max(1, Math.abs(expected)));
}

// ───────────────────────────── prosta próba losowa ─────────────────────────────

describe('prosta próba losowa', () => {
  it('poprawka dla populacji skończonej = 1 − n / N (wzorzec)', () => {
    for (const c of fx.fpc) {
      const r = finitePopulationCorrection(c.n, c.N);
      close(r.varianceFactor, c.factor);
      close(r.standardErrorFactor, Math.sqrt(c.factor));
      expect(r.steps.length).toBe(3);
    }
    expect(() => finitePopulationCorrection(11, 10)).toThrow();
  });

  it('srsMeanEstimate zgodne ze wzorem Cochrana i kwantylem t scipy', () => {
    for (const c of fx.srs_mean) {
      const r = srsMeanEstimate(fx.srs_values, num(c.N), c.level);
      close(r.mean, c.mean);
      close(r.standardError, c.se);
      close(r.standardErrorNoCorrection, c.se_nc);
      close(r.lower, c.lower, 1e-9);
      close(r.upper, c.upper, 1e-9);
      if (c.total === 'NaN') expect(r.total).toBeNaN();
      else close(r.total, c.total);
    }
  });

  it('srsMeanEstimate: n = N daje błąd zero, n = 1 daje NaN', () => {
    expect(srsMeanEstimate([1, 2, 3], 3).standardError).toBe(0);
    expect(srsMeanEstimate([5], 100).standardError).toBeNaN();
  });

  it('srsProportionEstimate (wzorzec)', () => {
    for (const c of fx.srs_prop) {
      const r = srsProportionEstimate(c.k, c.n, num(c.N), c.level);
      close(r.proportion, c.p);
      close(r.standardError, c.se);
      close(r.lower, c.lower, 1e-9);
      close(r.upper, c.upper, 1e-9);
    }
  });

  it('bez zwracania: różne numery, rosnąco, szansa n / N, waga N / n; powtarzalne', () => {
    const d = simpleRandomSample(1000, 50, new Rng(1));
    expect(new Set(d.indices).size).toBe(50);
    expect(d.indices.every((v, i) => i === 0 || v > d.indices[i - 1])).toBe(true);
    expect(d.probability[0]).toBeCloseTo(0.05, 15);
    expect(d.weight[0]).toBeCloseTo(20, 12);
    expect(simpleRandomSample(1000, 50, new Rng(1)).indices).toEqual(d.indices);
    expect(simpleRandomSample(10, 10, new Rng(2)).indices).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(simpleRandomSample(10, 0, new Rng(2)).indices).toEqual([]);
    expect(() => simpleRandomSample(5, 6, new Rng(2))).toThrow();
  });

  it('ze zwracaniem: powtórki możliwe, szansa „choć raz" = 1 − (1 − 1/N)^n', () => {
    const d = simpleRandomSample(10, 30, new Rng(3), true);
    expect(d.indices.length).toBe(30);
    expect(new Set(d.indices).size).toBeLessThan(30);
    close(d.inclusionAtLeastOnce, 1 - 0.9 ** 30);
    // każda jednostka średnio n / N razy: suma wag na trafienie = N
    close(Array.from(d.weight).reduce((a, b) => a + b, 0), 10);
  });

  it('każda jednostka trafia z szansą n / N (kilkanaście ziaren × wiele powtórzeń)', () => {
    const counts = new Array(20).fill(0);
    const rng = new Rng(4);
    const trials = 4000;
    for (let t = 0; t < trials; t++) for (const i of simpleRandomSample(20, 5, rng).indices) counts[i]++;
    for (const c of counts) expect(Math.abs(c / trials - 0.25)).toBeLessThan(0.03);
  });
});

// ───────────────────────────── systematyczne, procentowe, skrót ─────────────────────────────

describe('systematyczne', () => {
  it('co k-ty od startu; szansa 1 / k', () => {
    expect(systematicStep(1000, 30)).toBe(33);
    expect(systematicStep(5, 10)).toBe(1);
    const d = systematicSample(20, 6, new Rng(1), 2);
    expect(d.indices).toEqual([2, 8, 14]);
    close(d.weight[0], 6);
    const r = systematicSample(100, 7, new Rng(9));
    expect(r.start).toBeGreaterThanOrEqual(0);
    expect(r.start).toBeLessThan(7);
    expect(r.indices.every((v) => (v - r.start) % 7 === 0)).toBe(true);
    expect(() => systematicSample(10, 3, new Rng(1), 3)).toThrow();
  });

  it('rytm zgodny z krokiem: średnie startów bardzo różne; niezgodny — prawie równe', () => {
    const values = Array.from({ length: 240 }, (_, i) => 10 + 5 * Math.sin((2 * Math.PI * i) / 24));
    const matched = systematicAllStarts(values, 24);
    const unmatched = systematicAllStarts(values, 7);
    expect(matched.starts.length).toBe(24);
    expect(matched.spread).toBeGreaterThan(3);
    expect(unmatched.spread).toBeLessThan(0.5);
    close(matched.trueMean, 10, 1e-12);
    // średnia ze średnich startów (równe liczebności) = prawdziwa średnia
    close(matched.starts.reduce((a, s) => a + s.mean, 0) / 24, matched.trueMean, 1e-12);
  });
});

describe('procentowe i przez skrót', () => {
  it('bernoulliSizeRange zgodne z scipy binom.ppf', () => {
    for (const c of fx.bern_range) {
      const r = bernoulliSizeRange(c.N, c.rate, c.level);
      close(r.expected, c.expected);
      close(r.sd, c.sd);
      expect(r.lower).toBe(c.lower);
      expect(r.upper).toBe(c.upper);
    }
  });

  it('bernoulliSample: liczebność losowa wokół N × p; p = 0 i 1', () => {
    const sizes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((s) => bernoulliSample(10000, 0.05, new Rng(s)).indices.length);
    expect(new Set(sizes).size).toBeGreaterThan(3);
    for (const s of sizes) expect(Math.abs(s - 500)).toBeLessThan(5 * 21.8);
    expect(bernoulliSample(50, 0, new Rng(1)).indices).toEqual([]);
    expect(bernoulliSample(50, 1, new Rng(1)).indices.length).toBe(50);
    expect(() => bernoulliSample(10, 1.2, new Rng(1))).toThrow();
  });

  it('hashSample: stabilne między „dniami", zagnieżdżone, ok. właściwy odsetek', () => {
    const ids = Array.from({ length: 20000 }, (_, i) => `user-${i}`);
    const day1 = new Set(hashSample(ids, 0.1).indices.map((i) => ids[i]));
    const subset = ids.filter((_, i) => i % 3 === 0); // „inny dzień": część tych samych użytkowników
    const day2 = hashSample(subset, 0.1).indices.map((i) => subset[i]);
    for (const id of day2) expect(day1.has(id)).toBe(true);
    for (const id of subset) if (day1.has(id)) expect(day2.includes(id)).toBe(true);
    expect(Math.abs(day1.size / 20000 - 0.1)).toBeLessThan(0.01);
    const five = hashSample(ids, 0.05).indices;
    for (const i of five) expect(day1.has(ids[i])).toBe(true);
    const otherSalt = new Set(hashSample(ids, 0.1, 7).indices);
    let overlap = 0;
    for (const i of hashSample(ids, 0.1).indices) if (otherSalt.has(i)) overlap++;
    expect(overlap / day1.size).toBeLessThan(0.2); // inna sól — niezależne losowanie (≈ 10% wspólnych)
    expect(hashSample(ids, 0).indices.length).toBe(0);
    expect(hashSample(ids, 1).indices.length).toBe(20000);
  });
});

// ───────────────────────────── poziom losowania, grupy ─────────────────────────────

const sessionOf: number[] = [];
const userOf: number[] = [];
for (let s = 0; s < 200; s++) for (let k = 0; k < 5 + (s % 7); k++) {
  sessionOf.push(s);
  userOf.push(Math.floor(s / 4));
}

describe('poziom losowania', () => {
  it('sesje i użytkownicy zostają kompletni, zdarzenia — nie', () => {
    const ev = sampleAtLevel(sessionOf, userOf, 'event', 0.3, new Rng(1));
    const se = sampleAtLevel(sessionOf, userOf, 'session', 0.3, new Rng(1));
    const us = sampleAtLevel(sessionOf, userOf, 'user', 0.3, new Rng(1));
    expect(groupCompleteness(sessionOf, ev.indices).completeness).toBeLessThan(0.1);
    expect(groupCompleteness(sessionOf, se.indices).completeness).toBe(1);
    expect(groupCompleteness(userOf, se.indices).completeness).toBeLessThan(1);
    expect(groupCompleteness(userOf, us.indices).completeness).toBe(1);
    for (const d of [ev, se, us]) close(d.probability[0], 0.3);
  });

  it('groupSample bierze całe grupy; szansa = grupy wylosowane / wszystkie', () => {
    const d = groupSample(sessionOf, 20, new Rng(5));
    expect(d.groups.length).toBe(20);
    expect(d.groupCount).toBe(200);
    close(d.probability[0], 0.1);
    expect(groupCompleteness(sessionOf, d.indices)).toMatchObject({ groupsPresent: 20, completeness: 1 });
    expect(groupSample(sessionOf, 0, new Rng(5)).indices).toEqual([]);
    expect(() => groupSample(sessionOf, 201, new Rng(5))).toThrow();
  });

  it('twoStageSample: szansa = (grupy / M) × (k / wielkość grupy); HT liczby rekordów nieobciążony', () => {
    const d = twoStageSample(sessionOf, 50, 3, new Rng(6));
    expect(d.indices.length).toBe(150);
    const size0 = sessionOf.filter((s) => s === sessionOf[d.indices[0]]).length;
    close(d.probability[0], (50 / 200) * (3 / size0));
    let sumEstimates = 0;
    for (let s = 0; s < 12; s++) sumEstimates += horvitzThompsonTotal(new Array(150).fill(1), twoStageSample(sessionOf, 50, 3, new Rng(100 + s)).probability).total;
    expect(Math.abs(sumEstimates / 12 / sessionOf.length - 1)).toBeLessThan(0.05);
  });
});

// ───────────────────────────── warstwowe ─────────────────────────────

describe('warstwowe', () => {
  it('przydział i błąd zgodne ze wzorcem (equal, proportional, neyman, z przycięciem do warstwy)', () => {
    for (const c of fx.strata) {
      const strata: Stratum[] = c.sizes.map((size: number, h: number) => ({ size, sd: c.sds[h] }));
      const r = stratifiedAllocation(strata, c.n, c.method);
      r.exact.forEach((x, h) => close(x, c.exact[h], 1e-9));
      expect(r.allocation).toEqual(c.allocation);
      expect(r.allocation.reduce((a, b) => a + b, 0)).toBe(c.n);
      close(stratifiedStandardError(strata, r.allocation).standardError, num(c.se), 1e-9);
    }
  });

  it('Neyman daje najmniejszy błąd spośród trzech metod', () => {
    const strata: Stratum[] = [{ size: 5000, sd: 10 }, { size: 3000, sd: 25 }, { size: 2000, sd: 60 }];
    const se = (m: 'equal' | 'proportional' | 'neyman') => stratifiedStandardError(strata, stratifiedAllocation(strata, 200, m).allocation).standardError;
    expect(se('neyman')).toBeLessThan(se('proportional'));
    expect(se('neyman')).toBeLessThan(se('equal'));
    expect(stratifiedAllocation(strata, 0, 'neyman').allocation).toEqual([0, 0, 0]);
  });

  it('stratifiedMeanEstimate zgodne ze wzorcem', () => {
    const s = fx.strat_est;
    const r = stratifiedMeanEstimate(s.values, s.strata, s.sizes);
    close(r.mean, s.mean);
    close(r.standardError, s.se);
    close(r.upper - r.mean, s.z95 * s.se, 1e-9);
  });

  it('stratifiedSample: dokładnie przydział z każdej warstwy, szansa n_h / N_h', () => {
    const strataOf = Array.from({ length: 1000 }, (_, i) => (i < 600 ? 0 : i < 900 ? 1 : 2));
    expect(stratumSizes(strataOf, 3)).toEqual([600, 300, 100]);
    const d = stratifiedSample(strataOf, [30, 15, 20], new Rng(7));
    const per = [0, 0, 0];
    d.indices.forEach((i, j) => {
      per[strataOf[i]]++;
      close(d.probability[j], [30 / 600, 15 / 300, 20 / 100][strataOf[i]]);
    });
    expect(per).toEqual([30, 15, 20]);
    expect(() => stratifiedSample(strataOf, [30, 15, 101], new Rng(7))).toThrow();
  });
});

// ───────────────────────────── efekt schematu ─────────────────────────────

describe('grupy i efekt schematu', () => {
  it('ICC z ANOVA zgodne ze wzorcem (grupy nierówne)', () => {
    const c = fx.cluster;
    const r = intraclassCorrelation(c.values, c.groups);
    close(r.betweenMeanSquare, c.msb);
    close(r.withinMeanSquare, c.msw);
    close(r.typicalGroupSize, c.n0);
    close(r.icc, c.icc);
  });

  it('clusterMeanEstimate zgodne ze wzorcem', () => {
    const c = fx.cluster;
    const r = clusterMeanEstimate(c.values, c.groups);
    close(r.mean, c.mean);
    close(r.standardError, c.se_nc);
    close(clusterMeanEstimate(c.values, c.groups, 20).standardError, c.se_fpc20);
    close(r.naiveStandardError, c.naive_se);
    close(r.deff, c.deff);
  });

  it('efekt schematu i efektywna liczebność (zadanie 5.8)', () => {
    const d = designEffect(0.3, 500);
    close(d.deff, 150.7);
    close(effectiveSampleSize(10000, d.deff).effective, 10000 / 150.7);
    expect(designEffect(0, 100).deff).toBe(1);
    expect(d.steps[0].words).toContain('150,7');
  });

  it('ICC bliskie prawdzie na danych z wyraźnymi grupami', () => {
    const rng = new Rng(11);
    const values: number[] = [];
    const groups: number[] = [];
    for (let g = 0; g < 60; g++) {
      const effect = rng.normal(0, 1); // wariancja między = 1, wewnątrz = 1 → ICC = 0,5
      for (let k = 0; k < 20; k++) {
        values.push(effect + rng.normal(0, 1));
        groups.push(g);
      }
    }
    expect(Math.abs(intraclassCorrelation(values, groups).icc - 0.5)).toBeLessThan(0.15);
  });
});

// ───────────────────────────── nierówne szanse ─────────────────────────────

describe('nierówne szanse', () => {
  it('Horvitz–Thompson, Hájek, Kish zgodne ze wzorcem', () => {
    const u = fx.unequal;
    const ht = horvitzThompsonTotal(u.values, u.probs);
    close(ht.total, u.ht_total);
    close(ht.standardError, u.ht_se);
    close(horvitzThompsonMean(u.values, u.probs, u.N).mean, u.ht_mean);
    const h = hajekMean(u.values, u.probs);
    close(h.mean, u.hajek);
    close(h.standardError, u.hajek_se);
    close(h.estimatedPopulation, u.est_N);
    close(kishEffectiveSize(u.weights).effective, u.kish);
  });

  it('brzegi: szansa 1 — błąd zero; równe wagi — Kish = n; zła szansa — wyjątek', () => {
    expect(horvitzThompsonTotal([3, 4], [1, 1])).toMatchObject({ total: 7, standardError: 0 });
    close(kishEffectiveSize([2, 2, 2, 2]).effective, 4);
    expect(kishEffectiveSize([]).effective).toBe(0);
    expect(() => horvitzThompsonTotal([1], [0])).toThrow();
    expect(hajekMean([5], [0.5]).mean).toBe(5);
  });

  it('HT nieobciążony przy losowaniu Poissona (kilkanaście ziaren)', () => {
    const values = Array.from({ length: 500 }, (_, i) => 1 + (i % 13));
    const probs = values.map((v) => Math.min(1, 0.02 * v));
    const truth = values.reduce((a, b) => a + b, 0);
    let sum = 0;
    for (let s = 0; s < 15; s++) {
      const d = drawFromProbabilities(probs, new Rng(200 + s));
      sum += horvitzThompsonTotal(d.indices.map((i) => values[i]), d.probability).total;
    }
    expect(Math.abs(sum / 15 / truth - 1)).toBeLessThan(0.03);
  });

  it('nadpróbkowanie rzadkich: naiwny odsetek zawyżony, ważony — trafia', () => {
    const isRare = Array.from({ length: 20000 }, (_, i) => (i % 100 === 0 ? 1 : 0));
    const r = oversampleRare(isRare, 1, 0.1, new Rng(12));
    expect(r.trueRareCount).toBe(200);
    expect(r.estimatedRareCount).toBe(200); // rzadkie z szansą 1 — wszystkie
    expect(r.naiveRareShare).toBeGreaterThan(0.08);
    expect(Math.abs(r.weightedRareShare - 0.01)).toBeLessThan(0.002);
    expect(Math.abs(r.estimatedTotal / 20000 - 1)).toBeLessThan(0.05);
  });

  it('reguła trzech zgodna z scipy beta.ppf', () => {
    for (const c of fx.rule3) {
      const r = ruleOfThree(c.n, c.level);
      close(r.approximate, c.approx);
      close(r.exactOneSided, c.exact, 1e-9);
      close(r.exactTwoSided, c.two_sided, 1e-9);
      close(r.exactOneSided, betaDist(1, c.n).quantile(c.level), 1e-9);
    }
    expect(ruleOfThree(400).approximate * 400).toBeCloseTo(2.9957, 4);
  });
});

// ───────────────────────────── adaptacyjne, aliasing ─────────────────────────────

describe('adaptacyjne', () => {
  it('limit na okres: szansa min(1, limit / liczba), wagi odtwarzają prawdziwe liczby', () => {
    const counts = [50, 300, 1200, 80];
    const periodOf: number[] = [];
    counts.forEach((c, p) => { for (let i = 0; i < c; i++) periodOf.push(p); });
    const d = adaptiveLimitSample(periodOf, 100, new Rng(13));
    expect(d.periods.map((p) => p.kept)).toEqual([50, 100, 100, 80]);
    close(d.periods[2].probability, 100 / 1200);
    const c = countsByPeriod(periodOf, d.indices, d.weight, 4);
    expect(c.naive).toEqual([50, 100, 100, 80]);
    c.weighted.forEach((w, p) => close(w, counts[p], 1e-9));
    expect(adaptiveLimitSample([], 10, new Rng(1)).indices).toEqual([]);
  });
});

describe('aliasing', () => {
  it('częstość pozorna zgodna ze wzorcem (zawinięcie modulo)', () => {
    for (const c of fx.alias) close(aliasFrequency(c.f, c.fs), c.alias, 1e-9);
  });

  it('próbki sygnału i jego aliasu są identyczne', () => {
    const f = 23;
    const fs = 24;
    const a = samplePeriodicSignal(f, fs, 2);
    const b = samplePeriodicSignal(aliasFrequency(f, fs), fs, 2);
    expect(a.times.length).toBe(49);
    a.values.forEach((v, i) => expect(v).toBeCloseTo(b.values[i], 9));
  });

  it('reguła ponad dwa razy częściej', () => {
    expect(minimumSampleRate(5).nyquistRate).toBe(10);
    expect(isSampledFastEnough(5, 10)).toBe(false);
    expect(isSampledFastEnough(5, 10.1)).toBe(true);
    expect(aliasFrequency(4, 10.1)).toBe(4);
  });
});

// ───────────────────────────── liczebności ─────────────────────────────

describe('kalkulator liczebności', () => {
  it('średnia, odsetek, percentyl, rzadkie zdarzenie (wzorzec)', () => {
    for (const c of fx.size_mean) {
      const r = sampleSizeMean(c.sd, c.margin, c.level, num(c.N));
      close(r.exact, c.exact, 1e-9);
      expect(r.n).toBe(Math.ceil(c.exact - 1e-9));
    }
    for (const c of fx.size_prop) close(sampleSizeProportion(c.p, c.margin, c.level, num(c.N)).exact, c.exact, 1e-9);
    for (const c of fx.size_pct) close(sampleSizePercentile(c.q, c.margin, c.level, c.relative).exact, c.exact, 1e-9);
    for (const c of fx.size_rare) close(sampleSizeRareEvent(c.rate, c.rel, c.level).exact, c.exact, 1e-9);
    for (const c of fx.size_see) close(sampleSizeToSeeEvent(c.rate, c.prob).exact, c.exact, 1e-9);
  });

  it('różnica średnich i odsetków + moc (wzorzec)', () => {
    for (const c of fx.size_2m) {
      const r = sampleSizeTwoMeans(c.sd, c.diff, c.alpha, c.power);
      close(r.exact, c.exact, 1e-9);
      close(powerTwoMeans(r.n, c.sd, c.diff, c.alpha), c.power_at_n, 1e-9);
      expect(powerTwoMeans(r.n, c.sd, c.diff, c.alpha)).toBeGreaterThanOrEqual(c.power - 1e-9);
    }
    for (const c of fx.size_2p) {
      const r = sampleSizeTwoProportions(c.p1, c.p2, c.alpha, c.power);
      close(r.exact, c.exact, 1e-9);
      close(powerTwoProportions(r.n, c.p1, c.p2, c.alpha), c.power_at_n, 1e-9);
    }
  });

  it('własności: 2× mniejszy margines → 4× więcej; p99 wymaga więcej niż p95; kroki po polsku', () => {
    close(sampleSizeMean(10, 1).exact / sampleSizeMean(10, 2).exact, 4, 1e-12);
    expect(sampleSizePercentile(0.99, 0.1, 0.95, true).n).toBeGreaterThan(4.5 * sampleSizePercentile(0.95, 0.1, 0.95, true).n);
    const r = sampleSizeProportion(0.02, 0.005);
    expect(r.n).toBe(3012);
    expect(r.steps.some((s) => s.words.includes('1,96'))).toBe(true);
    expect(sampleSizeProportion(0, 0.01).n).toBe(0);
    expect(() => sampleSizeMean(1, 0)).toThrow();
    expect(() => sampleSizeTwoProportions(0.1, 0.1)).toThrow();
  });

  it('symulacje potwierdzają kalkulator (400 powtórzeń, ±3 błędy Monte Carlo)', () => {
    const within = (s: { share: number; standardError: number }, target: number) =>
      expect(Math.abs(s.share - target)).toBeLessThan(3 * Math.sqrt((target * (1 - target)) / 400) + 0.01);
    within(simulateMeanMargin(12, 2, sampleSizeMean(12, 2).n, 400, new Rng(21)), 0.95);
    within(simulateProportionMargin(0.1, 0.03, sampleSizeProportion(0.1, 0.03).n, 400, new Rng(22)), 0.95);
    within(simulatePercentileMargin(0.99, 0.002, sampleSizePercentile(0.99, 0.002).n, 400, new Rng(23)), 0.95);
    const rare = simulateRareEvent(0.01, sampleSizeToSeeEvent(0.01, 0.9).n, 400, new Rng(24));
    within(rare.seenAtLeastOnce, 0.9);
    const nRare = sampleSizeRareEvent(0.01, 0.2).n;
    within(simulateRareEvent(0.01, nRare, 400, new Rng(25), 0.2).withinMargin, 0.95);
    within(simulatePowerTwoMeans(sampleSizeTwoMeans(10, 4).n, 10, 4, 0.05, 400, new Rng(26)), 0.8);
    within(simulatePowerTwoProportions(sampleSizeTwoProportions(0.2, 0.3).n, 0.2, 0.3, 0.05, 400, new Rng(27)), 0.8);
  });
});

// ───────────────────────────── skalowanie, reprezentatywność ─────────────────────────────

describe('skalowanie do całości', () => {
  it('zgodne ze wzorcem; dolna granica nie mniejsza niż liczba w próbie', () => {
    for (const c of fx.scale_up) {
      const r = scaleUpCount(c.count, c.rate, c.level);
      close(r.estimate, c.estimate);
      close(r.standardError, c.se);
      close(r.lower, c.lower, 1e-9);
      close(r.upper, c.upper, 1e-9);
    }
    expect(scaleUpCount(0, 0.1)).toMatchObject({ estimate: 0, lower: 0, upper: 0 });
  });
});

describe('reprezentatywność', () => {
  it('chi-kwadrat składu i SRM zgodne z scipy.stats.chisquare', () => {
    for (const c of fx.chi) {
      const r = compositionChiSquare(c.observed, c.shares);
      close(r.statistic, c.statistic, 1e-9);
      close(r.pValue, c.p, 1e-7);
      r.rows.forEach((row, i) => close(row.expected, c.expected[i], 1e-9));
      const s = sampleRatioMismatch(c.observed, c.shares);
      expect(s.mismatch).toBe(c.p < 0.001);
    }
  });

  it('KS dwóch prób: dokładny zgodny z scipy (z remisami, nierówne n)', () => {
    for (const c of fx.ks) {
      const r = ksTwoSample(c.a, c.b);
      expect(r.method).toBe('exact');
      close(r.statistic, c.statistic, 1e-12);
      close(r.pValue, c.p, 1e-8);
    }
  });

  it('KS dużych prób: wzór graniczny Kołmogorowa (scipy kstwobign)', () => {
    const c = fx.ks_big;
    const r = ksTwoSample(c.a, c.b);
    expect(r.method).toBe('asymptotic');
    close(r.statistic, c.statistic, 1e-12);
    close(r.pValue, c.p_kstwobign, 1e-8);
    expect(Math.abs(r.pValue - c.p_scipy_asymp) / c.p_scipy_asymp).toBeLessThan(0.1);
    expect(() => ksTwoSample([], [1])).toThrow();
    expect(ksTwoSample([1], [2]).pValue).toBe(1);
  });
});

// ───────────────────────────── podpróbka z bazy ─────────────────────────────

describe('podpróbka z dużej bazy', () => {
  it('bloki: całe bloki kolejnych wierszy', () => {
    const d = blockSample(1000, 100, 0.3, new Rng(31));
    expect(d.indices.length).toBe(d.blocksTaken.length * 100);
    for (const b of d.blocksTaken) expect(d.indices).toContain(b * 100 + 99);
    expect(blockSample(1050, 100, 1, new Rng(1)).indices.length).toBe(1050);
  });

  it('średnie i odsetki przeżywają, maksimum i liczba unikalnych — nie', () => {
    const rng = new Rng(32);
    const values = Array.from({ length: 5000 }, () => Math.round(Math.exp(rng.normal(3, 0.8))));
    const rows = subsampleSurvival(values, 0.1, 30, new Rng(33));
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName['średnia'].survives).toBe(true);
    expect(byName['odsetek powyżej progu'].survives).toBe(true);
    expect(byName['liczba / szansa'].survives).toBe(true);
    expect(byName['maksimum'].survives).toBe(false);
    expect(byName['maksimum'].bias).toBeLessThan(0);
    expect(byName['liczba unikalnych'].survives).toBe(false);
    expect(byName['liczba unikalnych / szansa'].survives).toBe(false);
  });

  it('znikanie kategorii i złączenie osobno próbkowanych tabel', () => {
    close(categoryVanishChance(10, 0.05), 0.95 ** 10);
    expect(categoryVanishChance(0, 0.5)).toBe(1);
    const j = sampledJoin(20000, 0.1, 0.1, new Rng(34));
    expect(Math.abs(j.independentJoin - 200)).toBeLessThan(60);
    expect(Math.abs(j.hashedJoin - 2000)).toBeLessThan(200);
    expect(j.naiveScaledIndependent).toBeLessThan(0.2 * 20000);
  });
});

// ───────────────────────────── Monte Carlo ─────────────────────────────

describe('Monte Carlo', () => {
  it('pole koła i objętość kuli w granicach błędu', () => {
    const disk = monteCarloVolume((p) => p[0] ** 2 + p[1] ** 2 <= 1, { min: [-1, -1], max: [1, 1] }, 20000, new Rng(41));
    expect(Math.abs(disk.estimate - Math.PI)).toBeLessThan(4 * disk.standardError);
    expect(disk.lower).toBeLessThan(disk.upper);
    const ball = monteCarloVolume((p) => p[0] ** 2 + p[1] ** 2 + p[2] ** 2 <= 1, { min: [-1, -1, -1], max: [1, 1, 1] }, 20000, new Rng(42));
    expect(Math.abs(ball.estimate - (4 / 3) * Math.PI)).toBeLessThan(4 * ball.standardError);
    expect(monteCarloVolume(() => true, { min: [0], max: [3] }, 10, new Rng(1))).toMatchObject({ estimate: 3, standardError: 0 });
  });

  it('błąd zwykłego MC ≈ teoria; warstwy i pary przeciwstawne zmniejszają rozrzut', () => {
    const f = (u: number) => u * u; // całka 1/3, wariancja f(U) = 4/45
    const plain = monteCarloIntegral(f, 20000, new Rng(43));
    expect(Math.abs(plain.estimate - 1 / 3)).toBeLessThan(4 * plain.standardError);
    expect(Math.abs(plain.standardError / Math.sqrt(4 / 45 / 20000) - 1)).toBeLessThan(0.05);
    const strat = stratifiedMonteCarlo(f, 100, 10, new Rng(44));
    expect(Math.abs(strat.estimate - 1 / 3)).toBeLessThan(4 * strat.standardError + 1e-12);
    const anti = antitheticMonteCarlo(Math.exp, 5000, new Rng(45));
    expect(Math.abs(anti.estimate - (Math.E - 1))).toBeLessThan(4 * anti.standardError);
    const rows = compareMonteCarlo(Math.exp, 2000, new Rng(46));
    expect(rows[0].samplesSavedFactor).toBe(1);
    expect(rows[1].samplesSavedFactor).toBeGreaterThan(10);
    expect(rows[2].samplesSavedFactor).toBeGreaterThan(10);
  });

  it('losowanie ważone: gęstość podobna do f daje mniejszy błąd', () => {
    const f = (x: number) => 3 * x * x; // całka 1
    const density = (x: number) => 2 * x; // losujemy x = √u
    const imp = importanceMonteCarlo(f, density, (r) => Math.sqrt(1 - r.float()), 5000, new Rng(47));
    const plain = monteCarloIntegral(f, 5000, new Rng(47));
    expect(Math.abs(imp.estimate - 1)).toBeLessThan(4 * imp.standardError);
    expect(imp.standardError).toBeLessThan(plain.standardError);
  });
});

// ───────────────────────────── wydajność ─────────────────────────────

describe('wydajność (orientacyjnie)', () => {
  it('losowania na milionie rekordów mieszczą się w ułamku sekundy', () => {
    const rng = new Rng(51);
    let t = performance.now();
    simpleRandomSample(1_000_000, 10_000, rng);
    const srs = performance.now() - t;
    t = performance.now();
    bernoulliSample(1_000_000, 0.01, rng);
    const bern = performance.now() - t;
    t = performance.now();
    for (let i = 0; i < 1000; i++) simpleRandomSample(10_000, 100, rng);
    const many = performance.now() - t;
    console.log(`[wydajność] SRS 10k z 1M: ${srs.toFixed(1)} ms; procentowe 1% z 1M: ${bern.toFixed(1)} ms; 1000 × SRS 100 z 10k: ${many.toFixed(1)} ms`);
    expect(srs).toBeLessThan(500);
    expect(bern).toBeLessThan(500);
    expect(many).toBeLessThan(1000);
  });
});
