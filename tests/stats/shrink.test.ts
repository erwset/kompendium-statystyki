import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  averageRetention, betaBinomialLogLikelihood, bootstrapLifetimeValue, cohortDiagonals, cohortEffects, cohortTable, compareDecomposition,
  decompositionBootstrap, decompositionDelta, estimateBetaPrior, estimateNormalPrior, fitRetentionCurve, funnelLimitsMean,
  funnelLimitsProportion, lifetimeValue, lifetimeValueFromPlayers, retentionFromPlayers, shrinkMeans, shrinkRates, twoPartModel,
  twoPartTest, zeroHeavySummary,
} from '../../src/stats/shrink';
import fixtureJson from '../fixtures/missing.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).shrink;
const num = (a: (number | null)[]): number[] => a.map((v) => (v === null ? NaN : v));
const before = num(fx.before);
const after = num(fx.after);

function close(actual: number, expected: number, rel = 1e-9, abs = 1e-12): void {
  if (Number.isNaN(expected)) {
    expect(Number.isNaN(actual)).toBe(true);
    return;
  }
  const tol = Math.max(abs, rel * Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`oczekiwano ${expected}, jest ${actual} (tolerancja ${tol})`);
}
function closeRows(actual: number[][], expected: (number | null)[][], rel = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  actual.forEach((row, r) => num(expected[r]).forEach((e, c) => close(row[c], e, rel)));
}
const partEq = (p: { estimate: number; standardError: number; lower: number; upper: number }, e: number[]) => {
  close(p.estimate, e[0]);
  close(p.standardError, e[1]);
  close(p.lower, e[2]);
  close(p.upper, e[3]);
};

describe('metryki z mnóstwem zer', () => {
  it('podsumowanie: średnia = odsetek × średnia niezerowych; brzegi', () => {
    const s = zeroHeavySummary(before);
    close(s.mean, s.shareNonZero * s.meanNonZero, 1e-14);
    close(s.sdNonZero, fx.decBefore.sdNonZero);
    close(s.largestShareOfTotal, fx.decBefore.largestShare);
    const zeros = zeroHeavySummary([0, 0, 0]);
    expect(zeros.shareNonZero).toBe(0);
    expect(Number.isNaN(zeros.meanNonZero)).toBe(true);
    expect(Number.isNaN(zeroHeavySummary([]).mean)).toBe(true);
    expect(zeroHeavySummary([7]).meanNonZero).toBe(7);
  });
  it('metoda delta = wzory w numpy (95% i 90%)', () => {
    const d = decompositionDelta(before);
    partEq(d.share, fx.decBefore.share);
    partEq(d.meanNonZero, fx.decBefore.meanNonZero);
    partEq(d.mean, fx.decBefore.mean);
    const d90 = decompositionDelta(after, 0.9);
    partEq(d90.mean, fx.decAfter90.mean);
    partEq(d90.share, fx.decAfter90.share);
  });
  it('bootstrap: powtarzalny, błąd średniej bliski metodzie delta', () => {
    const a = decompositionBootstrap(before, new Rng(1), { resamples: 400 });
    const b = decompositionBootstrap(before, new Rng(1), { resamples: 400 });
    expect(Array.from(a.samples.mean)).toEqual(Array.from(b.samples.mean));
    const d = decompositionDelta(before);
    expect(a.mean.standardError / d.mean.standardError).toBeGreaterThan(0.8);
    expect(a.mean.standardError / d.mean.standardError).toBeLessThan(1.25);
    expect(a.share.lower).toBeLessThan(a.share.estimate);
    expect(() => decompositionBootstrap([], new Rng(1))).toThrow();
  });
  it('porównanie: ln ilorazu średnich = suma ln ilorazów części', () => {
    const c = compareDecomposition(before, after);
    close(c.mean.logRatio, c.share.logRatio + c.meanNonZero.logRatio, 1e-12, 1e-14);
    close(c.share.difference, fx.decAfter90.share[0] - fx.decBefore.share[0], 1e-12);
    expect(c.share.lower).toBeLessThan(c.share.difference);
  });
  it('test dwuczęściowy = scipy ttest_ind(equal_var=False) na logarytmach + test z', () => {
    const r = twoPartTest(before, after);
    const e = fx.twoPart;
    close(r.part1.z, e.z);
    close(r.part1.pValue, e.pz, 1e-9);
    close(r.part2.t, e.t, 1e-10);
    close(r.part2.df, e.df, 1e-10);
    close(r.part2.pValue, e.pt, 1e-8);
    close(r.part2.ratio, e.ratio, 1e-12);
    close(r.part2.ratioLower, e.ratioLower, 1e-9);
    close(r.part2.ratioUpper, e.ratioUpper, 1e-9);
    expect(() => twoPartTest([-1, 2, 3], after)).toThrow();
    expect(() => twoPartTest([0, 0, 1], after)).toThrow();
  });
  it('model dwuczęściowy z cechą = IRLS + lstsq + poprawka Duana (numpy)', () => {
    const e = fx.twoPartModel;
    const m = twoPartModel([num(e.tenure)], num(e.spend));
    m.hurdleCoefficients.forEach((c, i) => close(c, e.hurdle[i], 1e-7));
    m.amountCoefficients.forEach((c, i) => close(c, e.amount[i], 1e-9));
    close(m.smearing, e.smearing, 1e-9);
    const p = m.predict([num(e.newX)]);
    p.probabilityPositive.forEach((v, i) => close(v, e.prob[i], 1e-7));
    p.expectedIfPositive.forEach((v, i) => close(v, e.expectedIfPositive[i], 1e-9));
    p.expected.forEach((v, i) => close(v, e.expected[i], 1e-7));
  });
});

describe('kohorty', () => {
  const c = fx.cohort;
  const table = cohortTable(c.start, c.player, c.day, { revenue: c.revenue, lastDay: c.lastDay });
  it('tabela = pętle w numpy (powtórzenia dnia liczone raz, przyszłość = NaN)', () => {
    expect(table.cohortDays).toEqual([0, 1, 2, 3, 4, 5]);
    expect(table.sizes).toEqual(c.sizes);
    expect(table.maxAge).toBe(9);
    closeRows(table.active, c.active);
    closeRows(table.retention, c.retention);
    closeRows(table.revenuePerPlayer, c.revenuePerPlayer);
    closeRows(table.cumulativeRevenuePerPlayer, c.cumulative, 1e-10);
    expect(table.retention.every((row) => row[0] === 1)).toBe(true);
    expect(table.calendarDay[2][3]).toBe(5);
  });
  it('średnia krzywa, wskaźniki kohort i dni kalendarza; zły dzień 6 widać na przekątnej', () => {
    const avg = averageRetention(table);
    avg.retention.forEach((v, i) => close(v, c.ageCurve[i], 1e-12));
    expect(avg.playersAtRisk[9]).toBe(c.sizes[0]);
    const eff = cohortEffects(table);
    eff.cohortIndex.forEach((v, i) => close(v, c.cohortIndex[i], 1e-12));
    expect(eff.calendarDays).toEqual(c.calendarDays);
    eff.calendarIndex.forEach((v, i) => close(v, c.calendarIndex[i], 1e-12));
    const day6 = eff.calendarIndex[eff.calendarDays.indexOf(6)];
    expect(day6).toBe(Math.min(...eff.calendarIndex));
    const diag = cohortDiagonals(table);
    const d6 = diag.find((d) => d.day === 6)!;
    expect(d6.cells.length).toBe(6);
    expect(d6.cells.every((cell) => cell.age + table.cohortDays[cell.cohort] === 6)).toBe(true);
  });
  it('brzegi: zły gracz, brak graczy, różne długości', () => {
    expect(() => cohortTable([], [], [])).toThrow();
    expect(() => cohortTable([0], [3], [0])).toThrow();
    expect(() => cohortTable([0], [0], [0, 1])).toThrow();
    const t = cohortTable([0, 0], [0], [0]);
    expect(t.retention[0][0]).toBe(0.5);
  });
});

describe('wartość gracza w czasie', () => {
  const r = fx.retentionFit;
  it('krzywa retencji = numpy polyfit na logarytmach (ważony)', () => {
    const p = fitRetentionCurve(r.ages, r.retention, 'power', r.weights);
    close(p.a, r.powerA, 1e-10);
    close(p.b, r.powerB, 1e-10);
    const e = fitRetentionCurve(r.ages, r.retention, 'exponential', r.weights);
    close(e.a, r.expA, 1e-10);
    close(e.b, r.expB, 1e-10);
    close(lifetimeValue(p.predict, 0.8, 90).value, r.ltv90, 1e-10);
    expect(() => fitRetentionCurve([1], [0.5], 'power')).toThrow();
    expect(() => fitRetentionCurve([-1, 2], [0.5, 0.4], 'power')).toThrow();
    // dzień 0 i zera pomijane po cichu
    expect(fitRetentionCurve([0, 1, 2, 3], [1, 0.4, 0, 0.2], 'power').pointsUsed).toBe(2);
  });
  it('lifetimeValue: dzień 0 = 1, narastająco rośnie, przychód na dzień jako tablica', () => {
    const v = lifetimeValue(() => 0.5, [2, 2, 2], 3);
    expect(Array.from(v.retention)).toEqual([1, 0.5, 0.5]);
    expect(Array.from(v.cumulative)).toEqual([2, 3, 4]);
    expect(lifetimeValue(() => 7, 1, 2).value).toBe(2); // obcięcie do 1
    expect(() => lifetimeValue(() => 0.5, [1], 3)).toThrow();
    expect(() => lifetimeValue(() => 0.5, 1, 0)).toThrow();
  });
  it('z danych graczy = numpy (ucięte kohorty, krzywa, LTV 60 dni)', () => {
    const d = fx.ltvPlayers;
    const ret = retentionFromPlayers(d.activeAges, d.observedUntil, d.atRisk.length - 1);
    expect(ret.atRisk).toEqual(d.atRisk);
    expect(ret.active).toEqual(d.active);
    const est = lifetimeValueFromPlayers(d, { model: 'power', horizon: 60 });
    close(est.curve.a, d.a, 1e-10);
    close(est.curve.b, d.b, 1e-10);
    close(est.revenuePerActiveDay, d.revenuePerActiveDay, 1e-12);
    close(est.value, d.ltv60, 1e-10);
  });
  it('bootstrap LTV: powtarzalny, pas rośnie z horyzontem', () => {
    const d = fx.ltvPlayers;
    const a = bootstrapLifetimeValue(d, { model: 'power', horizon: 60, resamples: 60 }, new Rng(5));
    const b = bootstrapLifetimeValue(d, { model: 'power', horizon: 60, resamples: 60 }, new Rng(5));
    expect(Array.from(a.samples)).toEqual(Array.from(b.samples));
    expect(a.lower).toBeLessThan(a.value);
    expect(a.upper).toBeGreaterThan(a.value);
    const width = (t: number) => a.cumulativeUpper[t] - a.cumulativeLower[t];
    expect(width(59)).toBeGreaterThan(width(10));
    expect(width(10)).toBeGreaterThan(width(1));
  });
});

describe('empiryczny Bayes', () => {
  const bb = fx.betaBinomial;
  it('log-wiarygodność beta–dwumianowa = scipy betabinom', () => {
    close(betaBinomialLogLikelihood(bb.successes, bb.trials, 5, 30), bb.logLikAt, 1e-11);
    expect(betaBinomialLogLikelihood([1], [2], 0, 1)).toBe(-Infinity);
  });
  it('rozkład wstępny: największa wiarygodność (scipy minimize) i metoda momentów', () => {
    const p = estimateBetaPrior(bb.successes, bb.trials);
    close(betaBinomialLogLikelihood(bb.successes, bb.trials, p.alpha, p.beta), bb.logLik, 1e-10);
    close(p.alpha, bb.alpha, 1e-4);
    close(p.beta, bb.beta, 1e-4);
    const m = estimateBetaPrior(bb.successes, bb.trials, 'moments');
    close(m.mean, bb.momentsMean);
    close(m.strength, bb.momentsStrength, 1e-10);
    expect(() => estimateBetaPrior([0, 0], [5, 5])).toThrow();
    expect(() => estimateBetaPrior([6], [5])).toThrow();
  });
  it('bez różnic między grupami: siła ograniczona, całkowite ściągnięcie', () => {
    const p = estimateBetaPrior([10, 10, 10, 10], [100, 100, 100, 100], 'moments');
    expect(p.strength).toBe(1e8);
    const r = shrinkRates([10, 10, 10, 10], [100, 100, 100, 100]);
    expect(r.prior.strength).toBeGreaterThan(1e6);
    for (const g of r.groups) close(g.shrunkRate, 0.1, 1e-4); // wiarygodność jest tu płaska — średnia z dokładnością sympleksu
  });
  it('ściągnięte odsetki, wagi i przedziały = scipy beta.ppf', () => {
    const r = shrinkRates(bb.successes, bb.trials);
    r.groups.forEach((g, i) => {
      close(g.shrunkRate, bb.shrunk[i], 1e-6);
      close(g.weight, bb.weight[i], 1e-6);
      close(g.lower, bb.lower[i], 1e-5);
      close(g.upper, bb.upper[i], 1e-5);
      close(g.shrunkRate, g.weight * g.rawRate + (1 - g.weight) * r.prior.mean, 1e-12);
    });
    // waga rośnie z liczbą sesji
    const sorted = [...r.groups].sort((a, b) => a.trials - b.trials);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].weight).toBeGreaterThanOrEqual(sorted[i - 1].weight);
    const given = shrinkRates([0, 20], [20, 20], { prior: { alpha: 2, beta: 8 } });
    close(given.groups[0].shrunkRate, 2 / 30);
    close(given.groups[1].shrunkRate, 22 / 30);
  });
  it('normalny–normalny: DerSimonian–Laird i największa wiarygodność (scipy)', () => {
    const nn = fx.normalNormal;
    const dl = estimateNormalPrior(nn.means, nn.ses);
    close(dl.variance, nn.tau2DL, 1e-10);
    close(dl.mean, nn.muDL, 1e-12);
    const ml = estimateNormalPrior(nn.means, nn.ses, 'mle');
    close(ml.variance, nn.tau2ML, 1e-6, 1e-8);
    close(ml.mean, nn.muML, 1e-8);
    const s = shrinkMeans(nn.means, nn.ses);
    s.groups.forEach((g, i) => {
      close(g.weight, nn.weight[i], 1e-10);
      close(g.shrunkMean, nn.shrunk[i], 1e-10);
      close(g.lower, nn.lower[i], 1e-10);
      close(g.upper, nn.upper[i], 1e-10);
    });
    const same = estimateNormalPrior([5, 5, 5], [1, 1, 1]);
    expect(same.variance).toBe(0);
    expect(shrinkMeans([5, 5, 5], [1, 1, 1]).groups[0].weight).toBe(0);
    expect(() => estimateNormalPrior([1], [0])).toThrow();
  });
  it('granice lejka = scipy binom.ppf / wzór normalny; zwężają się z liczbą sesji', () => {
    const f = fx.funnel;
    const exact = funnelLimitsProportion(f.center, f.trials, 0.95, true);
    const normal = funnelLimitsProportion(f.center, f.trials);
    exact.forEach((r, i) => {
      close(r.lower, f.exactLower[i], 1e-12);
      close(r.upper, f.exactUpper[i], 1e-12);
      close(normal[i].lower, f.normalLower[i], 1e-12);
      close(normal[i].upper, f.normalUpper[i], 1e-12);
    });
    for (let i = 1; i < normal.length; i++) expect(normal[i].upper - normal[i].lower).toBeLessThan(normal[i - 1].upper - normal[i - 1].lower);
    const m = funnelLimitsMean(10, 2, [4]);
    close(m[0].lower, 10 - 1.959963984540054, 1e-12);
    expect(() => funnelLimitsProportion(1.5, [10])).toThrow();
  });
});
