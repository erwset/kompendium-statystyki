import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { DEFAULT_TUNNEL, frequencySd, tunnelEntries, tunnelTruth, tunnelWorlds } from '../../src/world';
import { mean, sd, seShare, share } from './helpers';

const INDEPENDENT = { ...DEFAULT_TUNNEL, bursty: false };
const BURSTY = { ...DEFAULT_TUNNEL, bursty: true };

/** Częstość przycięć wśród wejść następujących po `run` wejściach z rzędu o wyniku `value`. */
function frequencyAfterRun(entries: Uint8Array, run: number, value: 0 | 1): { count: number; frequency: number } {
  let streak = 0;
  let count = 0;
  let stutters = 0;
  for (let i = 0; i < entries.length; i++) {
    if (streak >= run) {
      count++;
      stutters += entries[i];
    }
    streak = entries[i] === value ? streak + 1 : 0;
  }
  return { count, frequency: stutters / count };
}

describe('Tunel: powtarzalność', () => {
  it('to samo ziarno → te same wejścia; inne ziarno → inne', () => {
    for (const cfg of [INDEPENDENT, BURSTY]) {
      const a = tunnelEntries(500, cfg, new Rng(7));
      const b = tunnelEntries(500, cfg, new Rng(7));
      const c = tunnelEntries(500, cfg, new Rng(8));
      expect(Array.from(b)).toEqual(Array.from(a));
      expect(Array.from(c)).not.toEqual(Array.from(a));
      expect(a.every((x) => x === 0 || x === 1)).toBe(true);
    }
  });

  it('dłuższy ciąg z tego samego ziarna zaczyna się tak samo jak krótszy', () => {
    for (const cfg of [INDEPENDENT, BURSTY]) {
      const short = tunnelEntries(100, cfg, new Rng(31));
      const long = tunnelEntries(10_000, cfg, new Rng(31));
      expect(Array.from(long.subarray(0, 100))).toEqual(Array.from(short));
    }
  });

  it('skrajne szanse: 0 → same gładkie wejścia, 1 → same przycięcia', () => {
    for (const bursty of [false, true]) {
      expect(share(tunnelEntries(1000, { stutterChance: 0, bursty }, new Rng(1)))).toBe(0);
      expect(share(tunnelEntries(1000, { stutterChance: 1, bursty }, new Rng(1)))).toBe(1);
    }
    expect(tunnelEntries(0, INDEPENDENT, new Rng(1))).toHaveLength(0);
  });

  it('odrzuca złe ustawienia', () => {
    expect(() => tunnelEntries(10, { stutterChance: 1.2 }, new Rng(1))).toThrow();
    expect(() => tunnelEntries(-1, {}, new Rng(1))).toThrow();
    expect(() => tunnelEntries(10, { bursty: true, burstStickiness: 1 }, new Rng(1))).toThrow();
    expect(() => frequencySd(0)).toThrow();
  });
});

describe('Tunel: odzyskiwanie prawdy', () => {
  const n = 300_000;

  it('wejścia niezależne: częstość zmierza do szansy, a pięć gładkich z rzędu niczego nie zmienia', () => {
    const entries = tunnelEntries(n, INDEPENDENT, new Rng(11));
    expect(Math.abs(share(entries) - 0.3)).toBeLessThan(5 * frequencySd(n, INDEPENDENT));
    // złudzenie gracza: po pięciu gładkich wejściach szansa przycięcia to dalej 30%
    const after = frequencyAfterRun(entries, 5, 0);
    expect(after.count).toBeGreaterThan(40_000);
    expect(Math.abs(after.frequency - 0.3)).toBeLessThan(5 * seShare(0.3, after.count));
  });

  it('wejścia seryjne: ta sama długofalowa częstość, ale wynik zależy od poprzedniego', () => {
    const truth = tunnelTruth(BURSTY);
    expect(truth.chance).toBe(0.3);
    expect(truth.chanceAfterStutter).toBeCloseTo(0.86, 12);
    expect(truth.chanceAfterSmooth).toBeCloseTo(0.06, 12);
    expect(truth.meanStutterRun).toBeCloseTo(1 / 0.14, 10);

    const entries = tunnelEntries(n, BURSTY, new Rng(12));
    expect(Math.abs(share(entries) - 0.3)).toBeLessThan(5 * frequencySd(n, BURSTY));

    const afterStutter = frequencyAfterRun(entries, 1, 1);
    const afterSmooth = frequencyAfterRun(entries, 1, 0);
    expect(Math.abs(afterStutter.frequency - 0.86)).toBeLessThan(5 * seShare(0.86, afterStutter.count));
    expect(Math.abs(afterSmooth.frequency - 0.06)).toBeLessThan(5 * seShare(0.06, afterSmooth.count));

    // średnia długość serii przycięć = liczba przycięć / liczba serii
    let runs = 0;
    for (let i = 0; i < n; i++) if (entries[i] === 1 && (i === 0 || entries[i - 1] === 0)) runs++;
    const meanRun = (share(entries) * n) / runs;
    expect(Math.abs(meanRun - truth.meanStutterRun) / truth.meanStutterRun).toBeLessThan(0.03);
  });

  it('prawda dla wejść niezależnych: obie szanse warunkowe równe szansie', () => {
    const truth = tunnelTruth(INDEPENDENT);
    expect(truth.chanceAfterStutter).toBe(0.3);
    expect(truth.chanceAfterSmooth).toBe(0.3);
    expect(truth.stickiness).toBe(0);
    expect(frequencySd(100, INDEPENDENT)).toBeCloseTo(Math.sqrt((0.3 * 0.7) / 100), 12);
    // cztery razy więcej wejść → lejek dwa razy węższy
    expect(frequencySd(400, INDEPENDENT)).toBeCloseTo(frequencySd(100, INDEPENDENT) / 2, 12);
  });
});

describe('Tunel: wiele światów', () => {
  const source = (seed: number) => (world: number) => new Rng(seed, world);

  it('świat numer k nie zależy od liczby światów; światy różnią się między sobą', () => {
    for (const src of [source(5), new Rng(5)]) {
      const few = tunnelWorlds(5, 200, INDEPENDENT, src instanceof Rng ? src.clone() : src);
      const many = tunnelWorlds(20, 200, INDEPENDENT, src instanceof Rng ? src.clone() : src);
      expect(many).toHaveLength(20);
      for (let k = 0; k < 5; k++) expect(Array.from(many[k])).toEqual(Array.from(few[k]));
      expect(new Set(many.map((w) => w.join(''))).size).toBe(20);
    }
  });

  it('wariant seryjny: ta sama średnia częstość, ale dużo większy rozrzut częstości ze 100 wejść', () => {
    const worlds = 3000;
    const freqIndependent = tunnelWorlds(worlds, 100, INDEPENDENT, source(21)).map(share);
    const freqBursty = tunnelWorlds(worlds, 100, BURSTY, source(22)).map(share);

    const sdIndependent = sd(freqIndependent);
    const sdBursty = sd(freqBursty);
    const truthIndependent = frequencySd(100, INDEPENDENT); // ≈ 0,046
    const truthBursty = frequencySd(100, BURSTY); // ≈ 0,134

    // ta sama długofalowa częstość (5 błędów standardowych średniej z 3000 światów)
    expect(Math.abs(mean(freqIndependent) - 0.3)).toBeLessThan((5 * truthIndependent) / Math.sqrt(worlds));
    expect(Math.abs(mean(freqBursty) - 0.3)).toBeLessThan((5 * truthBursty) / Math.sqrt(worlds));

    // rozrzut zgodny z prawdą (do 8%) i wyraźnie większy w wariancie seryjnym
    expect(Math.abs(sdIndependent - truthIndependent) / truthIndependent).toBeLessThan(0.08);
    expect(Math.abs(sdBursty - truthBursty) / truthBursty).toBeLessThan(0.08);
    expect(sdBursty / sdIndependent).toBeGreaterThan(2.5);
    expect(truthBursty / truthIndependent).toBeCloseTo(Math.sqrt(8.6), 2);
  });

  it('rzadkie zdarzenie: szansa 1%, 100 wejść → w ok. 37% światów nie ma ani jednego przycięcia', () => {
    const worlds = 4000;
    const empty = tunnelWorlds(worlds, 100, { stutterChance: 0.01 }, source(33)).filter((w) => share(w) === 0).length;
    const expected = Math.pow(0.99, 100); // ≈ 0,366 → ok. 7 światów z 20
    expect(Math.abs(empty / worlds - expected)).toBeLessThan(5 * seShare(expected, worlds));
    expect(Math.round(20 * expected)).toBe(7);
  });
});
