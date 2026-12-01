import { describe, expect, it } from 'vitest';
import { histogramPeaks, modes } from '../../src/stats/describe';
import fixtureJson from '../fixtures/describe3.json';

interface PeaksCase {
  counts: number[];
  minProminence: number;
  index: number[];
  height: number[];
  prominence: number[];
  leftBase: number[];
  rightBase: number[];
}
interface ModesCase {
  values: number[];
  modes: number[];
  count: number;
}
const fixture = fixtureJson as unknown as { peaks: PeaksCase[]; modes: ModesCase[] };

describe('histogramPeaks — zgodność ze scipy.signal.find_peaks', () => {
  it.each(fixture.peaks.map((c, k) => [k, c] as const))('przypadek %i', (_, c) => {
    const got = histogramPeaks(c.counts, c.minProminence);
    expect(got.map((p) => p.index)).toEqual(c.index);
    expect(got.map((p) => p.height)).toEqual(c.height);
    expect(got.map((p) => p.prominence)).toEqual(c.prominence);
    expect(got.map((p) => p.leftBase)).toEqual(c.leftBase);
    expect(got.map((p) => p.rightBase)).toEqual(c.rightBase);
  });

  it('przykład z komentarza: [1, 5, 2, 4, 1]', () => {
    const got = histogramPeaks([1, 5, 2, 4, 1]);
    expect(got.map((p) => [p.index, p.prominence])).toEqual([
      [1, 5],
      [3, 2],
    ]);
    expect(histogramPeaks([1, 5, 2, 4, 1], 3).map((p) => p.index)).toEqual([1]);
  });

  it('przyjmuje tablice typowane i nie zmienia wejścia', () => {
    const counts = Uint32Array.from([0, 4, 1, 6, 0]);
    const copy = Array.from(counts);
    expect(histogramPeaks(counts).map((p) => p.index)).toEqual([1, 3]);
    expect(Array.from(counts)).toEqual(copy);
  });
});

describe('modes — zgodność ze statistics.multimode', () => {
  it.each(fixture.modes.map((c, k) => [k, c] as const))('przypadek %i', (_, c) => {
    const got = modes(c.values);
    expect(got.values).toEqual(c.modes);
    expect(got.count).toBe(c.count);
  });

  it('remis daje wszystkie wartości rosnąco; pusta tablica — brak', () => {
    expect(modes([3, 1, 3, 2, 1])).toEqual({ values: [1, 3], count: 2 });
    expect(modes(new Float64Array(0))).toEqual({ values: [], count: 0 });
  });
});
