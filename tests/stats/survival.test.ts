import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/spatial.json';
import {
  censorAtHorizon, compareSurvivalAt, kaplanMeier, lifeTable, logRankTest, medianSurvival, naiveRetention, nelsonAalen, restrictedMeanSurvival,
  survivalAt, survivalQuantile,
} from '../../src/stats/survival';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as any).survival;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}

describe('krzywa retencji (scipy.stats.ecdf z CensoredData)', () => {
  it('odsetek i pasmo log-log w wybranych chwilach', () => {
    const pts = survivalAt(fx.times, fx.events, fx.checkpoints);
    pts.forEach((p, i) => {
      close(p.survival, fx.sfAt[i]);
      // przed pierwszym zdarzeniem scipy daje pasmo NaN, my [1, 1]
      if (Number.isNaN(N(fx.lowerAt[i]))) {
        expect(p.lower).toBe(1);
      } else {
        close(p.lower, fx.lowerAt[i], 1e-8, 1e-12);
        close(p.upper, fx.upperAt[i], 1e-8, 1e-12);
      }
    });
    expect(pts[0].atRisk).toBe(fx.times.length);
  });

  it('krzywa nie rośnie', () => {
    const grid = Array.from({ length: 50 }, (_, k) => k);
    const pts = survivalAt(fx.times, fx.events, grid);
    for (let k = 1; k < pts.length; k++) expect(pts[k].survival).toBeLessThanOrEqual(pts[k - 1].survival);
  });

  it('kwantyle i mediana z przedziałem (Brookmeyer–Crowley)', () => {
    for (const q of fx.quantiles) {
      const r = survivalQuantile(fx.times, fx.events, q.q);
      close(r.time, q.time);
      close(r.lower, q.lower);
      close(r.upper, q.upper);
      expect(r.lower).toBeLessThanOrEqual(r.time);
      if (!Number.isNaN(r.upper)) expect(r.upper).toBeGreaterThanOrEqual(r.time);
    }
    const m = medianSurvival(fx.times, fx.events);
    close(m.time, fx.quantiles[1].time);
    expect(() => survivalQuantile([1], [1], 1)).toThrow();
  });

  it('brzegi: wszyscy urwani, wszyscy odeszli, puste dane', () => {
    const allCensored = medianSurvival([1, 2, 3], [0, 0, 0]);
    expect(allCensored.time).toBeNaN();
    const allEvents = survivalAt([1, 2, 3], [1, 1, 1], [0.5, 3, 10]);
    expect(allEvents.map((p) => p.survival)).toEqual([1, 0, 0]);
    expect(allEvents[2].lower).toBe(0);
    expect(survivalAt([], [], [1])[0].survival).toBe(1);
    close(medianSurvival([1, 2, 3, 4], [1, 1, 1, 1]).time, 2);
    expect(() => survivalAt([1, -1], [1, 1], [1])).toThrow();
    expect(() => survivalAt([1, 2], [1, 2], [1])).toThrow();
  });
});

describe('miary pomocnicze', () => {
  it('pole pod krzywą do horyzontu (RMST)', () => {
    for (const r of fx.rmst) {
      const out = restrictedMeanSurvival(fx.times, fx.events, r.horizon);
      close(out.estimate, r.estimate);
      close(out.standardError, r.se);
      expect(out.lower).toBeLessThan(out.estimate);
    }
    close(restrictedMeanSurvival([5, 6], [0, 0], 3).estimate, 3);
    expect(restrictedMeanSurvival([], [], 3).estimate).toBeNaN();
  });

  it('Nelson–Aalen', () => {
    const rows = nelsonAalen(fx.times, fx.events);
    expect(rows.length).toBe(fx.nelsonAalen.length);
    rows.forEach((r, i) => {
      const e = fx.nelsonAalen[i];
      close(r.time, e.time);
      close(r.cumulativeHazard, e.H);
      close(r.standardError, e.se);
      close(r.lower, e.lower);
      close(r.upper, e.upper);
      close(r.survival, Math.exp(-N(e.H)));
    });
  });

  it('tablica trwania z hazardem na jednostkę czasu', () => {
    const rows = lifeTable(fx.times, fx.events, fx.lifeTable.edges);
    rows.forEach((r, i) => {
      const e = fx.lifeTable.rows[i];
      expect([r.atStart, r.events, r.censored]).toEqual([e.atStart, e.events, e.censored]);
      close(r.conditionalProbability, e.q);
      close(r.survivalAtEnd, e.S);
      close(r.personTime, e.personTime);
      close(r.hazardRate, e.hazard);
      close(r.hazardLower, e.hLower, 1e-9, 1e-14);
      close(r.hazardUpper, e.hUpper, 1e-9, 1e-14);
    });
    expect(() => lifeTable([1], [1], [0])).toThrow();
    expect(() => lifeTable([1], [1], [0, 5, 3])).toThrow();
  });

  it('porównanie w jednej chwili (Greenwood)', () => {
    const c = fx.compare;
    const r = compareSurvivalAt(fx.times, fx.events, fx.timesB, fx.eventsB, c.time);
    close(r.survivalA, c.Sa);
    close(r.survivalB, c.Sb);
    close(r.difference, c.diff);
    close(r.standardError, c.se);
    close(r.pValue, c.p, 1e-8, 1e-14);
  });

  it('urwanie na horyzoncie i naiwna retencja', () => {
    const h = censorAtHorizon([2, 8, 12], [1, 1, 1], 10);
    expect(Array.from(h.times)).toEqual([2, 8, 10]);
    expect(Array.from(h.events)).toEqual([1, 1, 0]);
    // naiwnie: urwany w t = 3 przed punktem kontrolnym 5
    const nr = naiveRetention([3, 10, 1], [0, 1, 1], [5]);
    close(nr[0].censoredAsLost, 1 / 3);
    close(nr[0].censoredDropped, 1 / 2);
    expect(nr[0].keptForDropped).toBe(2);
    // KM jest między obiema złymi metodami w tym przykładzie
    const km = survivalAt([3, 10, 1], [0, 1, 1], [5])[0].survival;
    expect(km).toBeGreaterThanOrEqual(nr[0].censoredAsLost);
  });

  it('re-eksporty z htest-survival działają', () => {
    expect(kaplanMeier(fx.times, fx.events).rows.length).toBeGreaterThan(0);
    expect(logRankTest(fx.times, fx.events, fx.timesB, fx.eventsB).pValue).toBeGreaterThan(0);
  });
});
