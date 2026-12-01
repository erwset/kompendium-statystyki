import { describe, expect, it } from 'vitest';
import {
  histogram,
  max,
  mean,
  median,
  medianSorted,
  min,
  percentile,
  percentileSorted,
  runningCount,
  runningFrequency,
  runningMean,
  sd,
  sortedCopy,
  sum,
  variance,
} from '../../src/stats/describe';
import fixtureJson from '../fixtures/describe.json';

/** Wartości wzorcowe z numpy — tests/fixtures/generate_fixtures.py. */
interface DescribeDataset {
  values: number[];
  sum: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  variance_ddof0: number;
  sd_ddof0: number;
  variance_ddof1: number | null;
  sd_ddof1: number | null;
  percentiles: Array<{ p: number; value: number }>;
  running_mean: number[];
  histograms: Array<{ min: number; max: number; bins: number; edges: number[]; counts: number[]; below: number; above: number }>;
}
interface DescribeFixture {
  datasets: Record<string, DescribeDataset>;
  running: { hits: number[]; running_count: number[]; running_frequency: number[] };
}
const fixture = fixtureJson as unknown as DescribeFixture;

/** Zgodność z dokładnością do błędu zaokrągleń (inna kolejność sumowania niż w numpy). */
function expectClose(actual: number, expected: number, rel = 1e-12): void {
  const tolerance = rel * Math.max(1, Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tolerance)) {
    expect.fail(`oczekiwano ${expected}, dostałem ${actual} (tolerancja ${tolerance})`);
  }
}

describe('describe — zgodność z numpy', () => {
  for (const [name, d] of Object.entries(fixture.datasets)) {
    describe(name, () => {
      it('suma, średnia, mediana, min, max', () => {
        expectClose(sum(d.values), d.sum);
        expectClose(mean(d.values), d.mean);
        expectClose(median(d.values), d.median);
        expect(min(d.values)).toBe(d.min);
        expect(max(d.values)).toBe(d.max);
      });

      it('wariancja i odchylenie standardowe (ddof 0 i 1)', () => {
        expectClose(variance(d.values, 0), d.variance_ddof0);
        expectClose(sd(d.values, 0), d.sd_ddof0);
        if (d.variance_ddof1 === null || d.sd_ddof1 === null) {
          // jedna wartość: dzielenie przez n − 1 = 0 nie ma sensu
          expect(variance(d.values)).toBeNaN();
          expect(sd(d.values)).toBeNaN();
        } else {
          expectClose(variance(d.values), d.variance_ddof1); // domyślnie ddof = 1
          expectClose(variance(d.values, 1), d.variance_ddof1);
          expectClose(sd(d.values), d.sd_ddof1);
        }
      });

      it('percentyle (interpolacja liniowa jak w numpy)', () => {
        for (const { p, value } of d.percentiles) expectClose(percentile(d.values, p), value);
      });

      it('średnia narastająco', () => {
        const running = runningMean(d.values);
        expect(running.length).toBe(d.running_mean.length);
        d.running_mean.forEach((v, i) => expectClose(running[i], v));
      });

      it('histogram: krawędzie, liczebności, wartości spoza zakresu', () => {
        for (const h of d.histograms) {
          const got = histogram(d.values, { min: h.min, max: h.max, bins: h.bins });
          expect(got.edges.length).toBe(h.bins + 1);
          h.edges.forEach((e, i) => expectClose(got.edges[i], e));
          expect(Array.from(got.counts)).toEqual(h.counts);
          expect(got.below).toBe(h.below);
          expect(got.above).toBe(h.above);
          // nic nie ginie: koszyki + spoza zakresu = wszystkie wartości
          expect(sum(got.counts) + got.below + got.above).toBe(d.values.length);
        }
      });

      it('tablica typowana daje to samo, a wejście zostaje nietknięte', () => {
        const typed = Float64Array.from(d.values);
        const copy = Float64Array.from(d.values);
        expect(mean(typed)).toBe(mean(d.values));
        expect(median(typed)).toBe(median(d.values));
        expect(percentile(typed, 95)).toBe(percentile(d.values, 95));
        expect(variance(typed)).toBe(variance(d.values));
        expect(Array.from(typed)).toEqual(Array.from(copy));
      });
    });
  }
});

describe('describe — przypadki szczególne', () => {
  it('pusta tablica: suma 0, reszta NaN', () => {
    expect(sum([])).toBe(0);
    expect(mean([])).toBeNaN();
    expect(median([])).toBeNaN();
    expect(percentile([], 50)).toBeNaN();
    expect(min([])).toBeNaN();
    expect(max([])).toBeNaN();
    expect(variance([])).toBeNaN();
    expect(runningMean([]).length).toBe(0);
  });

  it('wzór słowny średniej z CLAUDE.md: 412 / 10 = 41,2', () => {
    const xs = [40, 45, 38, 41, 44, 39, 42, 43, 37, 43];
    expect(sum(xs)).toBe(412);
    expect(mean(xs)).toBeCloseTo(41.2, 12);
  });

  it('mediana: środkowa przy nieparzystej liczbie, średnia dwóch środkowych przy parzystej', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([5, 1, 3, 2])).toBe(2.5);
    expect(medianSorted([1, 2, 3, 4])).toBe(2.5);
  });

  it('percentyl: 0 = minimum, 50 = mediana, 100 = maksimum; pozycja między miejscami', () => {
    const xs = [10, 20, 30, 40, 50, 60];
    expect(percentile(xs, 0)).toBe(10);
    expect(percentile(xs, 100)).toBe(60);
    expect(percentile(xs, 50)).toBe(median(xs));
    // pozycja = 5 × 95 / 100 = 4,75 → 50 + 0,75 × (60 − 50) = 57,5
    expect(percentile(xs, 95)).toBeCloseTo(57.5, 12);
    expect(percentileSorted(sortedCopy([3, 1, 2]), 50)).toBe(2);
    expect(() => percentile(xs, 101)).toThrow();
    expect(() => percentile(xs, -1)).toThrow();
  });

  it('wariancja ręcznie: 2, 4, 4, 4, 5, 5, 7, 9 → suma kwadratów 32', () => {
    const xs = [2, 4, 4, 4, 5, 5, 7, 9];
    expect(variance(xs, 0)).toBe(4); // 32 / 8
    expect(sd(xs, 0)).toBe(2);
    expect(variance(xs)).toBeCloseTo(32 / 7, 12); // 32 / (8 − 1)
  });

  it('histogram: wartość równa prawej krawędzi ostatniego koszyka wpada do niego', () => {
    const h = histogram([0, 0.5, 1, 1.5, 2], { min: 0, max: 2, bins: 2 });
    // koszyk 0: [0, 1) → 0 i 0,5; koszyk 1: [1, 2] → 1, 1,5 i 2
    expect(Array.from(h.counts)).toEqual([2, 3]);
    expect(Array.from(h.edges)).toEqual([0, 1, 2]);
    expect(h.below + h.above).toBe(0);
  });

  it('histogram: wartości spoza zakresu są policzone osobno, złe ustawienia zgłaszają błąd', () => {
    const h = histogram([-1, 0, 5, 10, 11, 12], { min: 0, max: 10, bins: 5 });
    expect(Array.from(h.counts)).toEqual([1, 0, 1, 0, 1]);
    expect(h.below).toBe(1);
    expect(h.above).toBe(2);
    expect(() => histogram([1], { min: 0, max: 0, bins: 3 })).toThrow();
    expect(() => histogram([1], { min: 0, max: 1, bins: 0 })).toThrow();
  });
});

describe('describe — częstość narastająco (lekcja 2.1)', () => {
  it('zgadza się z numpy (cumsum / numer próby)', () => {
    const { hits, running_count, running_frequency } = fixture.running;
    const freq = runningFrequency(hits);
    const count = runningCount(hits);
    expect(Array.from(count)).toEqual(running_count);
    running_frequency.forEach((v, i) => expectClose(freq[i], v));
  });

  it('przyjmuje prawda/fałsz, 0/1 i tablice typowane', () => {
    const expected = [0, 0.5, 2 / 3, 0.5, 0.6];
    const fromBool = runningFrequency([false, true, true, false, true]);
    const fromTyped = runningFrequency(Uint8Array.from([0, 1, 1, 0, 1]));
    expected.forEach((v, i) => {
      expect(fromBool[i]).toBeCloseTo(v, 12);
      expect(fromTyped[i]).toBeCloseTo(v, 12);
    });
    // ostatnia pozycja to zwykła częstość: liczba trafień / liczba prób
    expect(fromBool[4]).toBe(3 / 5);
  });

  it('zadanie 1 z lekcji 2.1: 18 przycięć na 60 wejść → częstość 0,3', () => {
    const hits = Array.from({ length: 60 }, (_, i) => i < 18);
    const freq = runningFrequency(hits);
    expect(freq[59]).toBeCloseTo(0.3, 12);
    expect(runningCount(hits)[59]).toBe(18);
  });
});
