import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  COMPARISON_EVENTS,
  DAILY_PATTERN,
  DEFAULT_SERIES,
  SERIES_PARTS,
  SERIES_PRESETS,
  WEEKLY_PATTERN,
  ar1EffectiveSize,
  comparisonTruth,
  generateComparison,
  generateHourlySessions,
  generateSeries,
  generateWorstZones,
  seriesExpected,
  sumParts,
  worstZonesTruth,
  type ComparisonConfig,
  type SeriesConfig,
} from '../../src/world/timeline';
import fixture from '../fixtures/timeline.json';
import { mean, sd } from './helpers';

function close(actual: number, expected: number, rel = 1e-12, abs = 1e-12): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(abs + rel * Math.abs(expected));
}

function closeArray(actual: ArrayLike<number>, expected: ArrayLike<number>, rel = 1e-12, abs = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel, abs);
}

/** Korelacja punktów odległych o `lag`. */
function autocorrelation(x: ArrayLike<number>, lag: number): number {
  const m = mean(x);
  let num = 0;
  let den = 0;
  for (let i = 0; i < x.length; i++) {
    den += (x[i] - m) ** 2;
    if (i + lag < x.length) num += (x[i] - m) * (x[i + lag] - m);
  }
  return num / den;
}

const sumOf = (a: ArrayLike<number>): number => Array.from(a).reduce((x, y) => x + y, 0);

// ───────────────────────────── szereg metryki ─────────────────────────────

describe('Szereg metryki: część przewidywalna zgodna z Pythonem', () => {
  it('wzory tygodnia i doby: wartości i suma zero', () => {
    closeArray(WEEKLY_PATTERN, fixture.series.weeklyPattern);
    closeArray(DAILY_PATTERN, fixture.series.dailyPattern, 1e-13, 1e-14);
    close(sumOf(WEEKLY_PATTERN), 0, 0, 1e-15);
    close(sumOf(DAILY_PATTERN), 0, 0, 1e-13);
  });

  it('seriesExpected dla szeregów dziennych i godzinowych (trend, rytmy, skok, zmiana nachylenia)', () => {
    for (const c of fixture.series.expected) closeArray(seriesExpected(c.config as Partial<SeriesConfig>), c.values, 1e-13, 1e-12);
  });

  it('ar1EffectiveSize zgodne z pełną macierzą korelacji', () => {
    for (const c of fixture.series.ar1EffectiveSize) close(ar1EffectiveSize(c.n, c.phi), c.value, 1e-11);
    expect(ar1EffectiveSize(0, 0.5)).toBe(0);
    close(ar1EffectiveSize(100_000, 0.5), (100_000 * 0.5) / 1.5, 1e-4); // przy dużym n ≈ n × (1 − φ) / (1 + φ)
    expect(() => ar1EffectiveSize(10, 1)).toThrow();
  });
});

describe('Szereg metryki: generator', () => {
  it('wartość = suma składników, część przewidywalna = seriesExpected, powtarzalność', () => {
    const cfg = { ...SERIES_PRESETS.deploy, ...SERIES_PRESETS.spikes, trendPerDay: -0.02 };
    const s = generateSeries(cfg, new Rng(3));
    const all = SERIES_PARTS.map((p) => p.id);
    closeArray(s.value, sumParts(s.parts, all), 0, 1e-12);
    closeArray(s.expected, seriesExpected(cfg), 0, 1e-12);
    closeArray(s.expected, sumParts(s.parts, ['level', 'trend', 'weekly', 'daily', 'step']), 0, 1e-12);
    expect(s.spikeAt.length).toBe(3);
    expect(new Set(s.spikeAt).size).toBe(3);
    for (let t = 0; t < s.n; t++) expect(s.parts.spikes[t]).toBe(s.spikeAt.includes(t) ? 4 : 0);
    expect(Array.from(generateSeries(cfg, new Rng(3)).value)).toEqual(Array.from(s.value));
    expect(Array.from(generateSeries(cfg, new Rng(4)).value)).not.toEqual(Array.from(s.value));
  });

  it('przełączniki nie przestawiają losowości: skok i trend nie zmieniają szumu, wyskoki nie zmieniają szumu', () => {
    const plain = generateSeries({}, new Rng(5));
    const changed = generateSeries({ ...SERIES_PRESETS.deployWithSlope, ...SERIES_PRESETS.trend, ...SERIES_PRESETS.spikes }, new Rng(5));
    expect(Array.from(changed.parts.noise)).toEqual(Array.from(plain.parts.noise));
  });

  it('szum: rozrzut i autokorelacja zgodne z ustawieniami; zmiana rozrzutu działa', () => {
    const long = generateSeries({ points: 40_000, noiseAutocorrelation: 0.7, noiseSd: 2 }, new Rng(6));
    close(sd(long.parts.noise), 2, 0.03);
    close(autocorrelation(long.parts.noise, 1), 0.7, 0, 0.015);
    close(autocorrelation(long.parts.noise, 2), 0.49, 0, 0.02);
    close(autocorrelation(long.parts.noise, 5), 0.7 ** 5, 0, 0.02);
    const change = generateSeries({ points: 40_000, noiseChangeAt: 20_000, noiseSdAfter: 1.5, noiseAutocorrelation: 0.3 }, new Rng(6));
    close(sd(change.parts.noise.subarray(100, 20_000)), 0.5, 0.04);
    close(sd(change.parts.noise.subarray(20_100)), 1.5, 0.04);
  });

  it('średnia z 56 dni skacze tak, jak mówi efektywna liczebność (nie liczba punktów)', () => {
    const means: number[] = [];
    for (let k = 0; k < 2000; k++) means.push(mean(generateSeries({ weeklyAmplitude: 0 }, new Rng(100 + k)).parts.noise));
    const expected = 0.5 / Math.sqrt(ar1EffectiveSize(56, 0.5));
    close(sd(means), expected, 0.06);
    expect(sd(means)).toBeGreaterThan(1.4 * (0.5 / Math.sqrt(56)));
  });

  it('kalendarz szeregu godzinowego: dzień ułamkowy, dzień tygodnia, godzina', () => {
    const s = generateSeries({ ...SERIES_PRESETS.hourly, startWeekday: 5 }, new Rng(1));
    expect(s.n).toBe(336);
    for (const t of [0, 23, 24, 100, 335]) {
      expect(s.hour[t]).toBe(t % 24);
      close(s.day[t], t / 24);
      expect(s.weekday[t]).toBe((5 + Math.floor(t / 24)) % 7);
    }
    // rytm dobowy jest tylko w szeregu godzinowym
    expect(Array.from(generateSeries({}, new Rng(1)).parts.daily).every((x) => x === 0)).toBe(true);
    expect(Math.max(...s.parts.daily)).toBeGreaterThan(2);
  });

  it('przypadki brzegowe: zero punktów, brak szumu, złe ustawienia, sumParts', () => {
    expect(generateSeries({ points: 0 }, new Rng(1)).n).toBe(0);
    const exact = generateSeries({ noiseSd: 0, ...SERIES_PRESETS.deploy }, new Rng(1));
    expect(Array.from(exact.value)).toEqual(Array.from(exact.expected));
    expect(exact.value[27] - exact.value[20]).toBeCloseTo(0, 12); // ten sam dzień tygodnia, przed wdrożeniem
    expect(exact.value[28] - exact.value[21]).toBeCloseTo(-1.8, 12);
    const one = generateSeries({ points: 1, spikeCount: 1 }, new Rng(1));
    expect(one.spikeAt).toEqual([0]);
    expect(() => generateSeries({ spikeCount: 57 }, new Rng(1))).toThrow();
    expect(() => generateSeries({ noiseAutocorrelation: 1 }, new Rng(1))).toThrow();
    expect(() => generateSeries({ granularity: 'minute' as never }, new Rng(1))).toThrow();
    expect(() => generateSeries({ startWeekday: 7 }, new Rng(1))).toThrow();
    expect(() => sumParts({}, ['level'])).toThrow();
    expect(() => sumParts({ level: [1, 2], trend: [1] }, ['level', 'trend'])).toThrow();
    expect(sumParts({}, []).length).toBe(0);
    expect(DEFAULT_SERIES.points).toBe(56);
  });
});

// ───────────────────────────── liczba sesji na godzinę ─────────────────────────────

describe('Liczba sesji na godzinę', () => {
  it('oczekiwana liczba zgodna z Pythonem; pełny tydzień daje średnio 2400 sesji dziennie', () => {
    for (const c of fixture.hourlySessions) closeArray(generateHourlySessions(c.config, new Rng(1)).rate, c.rate, 1e-13);
    const week = generateHourlySessions({ days: 7 }, new Rng(1));
    close(sumOf(week.rate), 7 * 2400, 1e-13);
  });

  it('zliczenia skaczą wokół oczekiwanej liczby jak Poisson', () => {
    const s = generateHourlySessions({ days: 70 }, new Rng(2));
    const total = sumOf(s.count);
    const expected = sumOf(s.rate);
    expect(Math.abs(total - expected)).toBeLessThan(5 * Math.sqrt(expected));
    // reszty standaryzowane mają rozrzut ≈ 1 (wariancja = średnia)
    const z = Array.from(s.count, (c, t) => (c - s.rate[t]) / Math.sqrt(s.rate[t]));
    close(sd(z), 1, 0.06);
  });

  it('przypadki brzegowe', () => {
    expect(generateHourlySessions({ days: 0 }, new Rng(1)).n).toBe(0);
    expect(sumOf(generateHourlySessions({ sessionsPerDay: 0 }, new Rng(1)).count)).toBe(0);
    expect(() => generateHourlySessions({ sessionsPerDay: -1 }, new Rng(1))).toThrow();
    expect(() => generateHourlySessions({ holidays: [1.5] }, new Rng(1))).toThrow();
  });
});

// ───────────────────────────── przed/po z grupą porównawczą ─────────────────────────────

describe('Przed i po z grupą porównawczą', () => {
  it('prawda zgodna z Pythonem (efekt, naiwne przed/po, różnica w różnicach, źródła obciążenia)', () => {
    for (const c of fixture.comparison) {
      const t = comparisonTruth(c.config as Partial<ComparisonConfig>);
      const e = c.truth;
      for (const key of ['effect', 'treatedBefore', 'treatedAfter', 'controlBefore', 'controlAfter', 'naiveDiff', 'controlDiff', 'diffInDiff'] as const) {
        close(t[key], e[key], 1e-12, 1e-12);
      }
      close(t.naiveBias.trend, e.naiveBias.trend, 1e-12, 1e-12);
      close(t.naiveBias.weekly, e.naiveBias.weekly, 1e-12, 1e-12);
      close(t.naiveBias.events, e.naiveBias.events, 1e-12, 1e-12);
      close(t.didBias.trend, e.didBias.trend, 1e-12, 1e-12);
      close(t.didBias.events, e.didBias.events, 1e-12, 1e-12);
      close(t.naiveDiff - t.effect, t.naiveBias.trend + t.naiveBias.weekly + t.naiveBias.events, 1e-12, 1e-12);
      close(t.diffInDiff - t.effect, t.didBias.trend + t.didBias.events, 1e-12, 1e-12);
    }
  });

  it('święto (obie grupy) psuje naiwne przed/po, ale nie różnicę w różnicach; kampania (jedna grupa) psuje obie', () => {
    const holiday = comparisonTruth({ events: [COMPARISON_EVENTS.holiday] });
    expect(holiday.naiveBias.events).toBeGreaterThan(0);
    close(holiday.didBias.events, 0, 0, 1e-12);
    const campaign = comparisonTruth({ events: [COMPARISON_EVENTS.campaign] });
    expect(campaign.didBias.events).toBeGreaterThan(0);
    const clean = comparisonTruth({});
    close(clean.naiveDiff, -2, 0, 1e-12);
    close(clean.diffInDiff, -2, 0, 1e-12);
  });

  it('dane: suma składników, świat bez zmiany, brak szumu → średnie okresów = prawda', () => {
    const cfg = { events: [COMPARISON_EVENTS.holiday, COMPARISON_EVENTS.campaign], commonTrendPerDay: -0.03, treatedExtraTrendPerDay: 0.01 };
    const d = generateComparison({ ...cfg, noiseSd: 0 }, new Rng(1));
    const t = comparisonTruth(cfg);
    const avg = (x: ArrayLike<number>, after: number) => mean(Array.from(x).filter((_, i) => d.after[i] === after));
    close(avg(d.treated.value, 0), t.treatedBefore, 1e-12);
    close(avg(d.treated.value, 1), t.treatedAfter, 1e-12);
    close(avg(d.control.value, 0), t.controlBefore, 1e-12);
    close(avg(d.control.value, 1), t.controlAfter, 1e-12);
    for (let i = 0; i < d.n; i++) {
      close(d.treated.counterfactual[i], d.treated.value[i] - (d.day[i] >= 0 ? -2 : 0), 1e-12, 1e-12);
      const p = d.treated.parts;
      close(d.treated.value[i], p.level[i] + p.trend[i] + p.weekly[i] + p.events[i] + p.effect[i] + p.noise[i], 1e-12, 1e-12);
      expect(d.after[i]).toBe(d.day[i] >= 0 ? 1 : 0);
    }
    expect(d.day[0]).toBe(-28);
    expect(d.day[d.n - 1]).toBe(27);
  });

  it('z szumem: średnio różnica w różnicach trafia w swoją prawdę', () => {
    const cfg = { events: [COMPARISON_EVENTS.holiday], commonTrendPerDay: -0.03 };
    const t = comparisonTruth(cfg);
    const estimates: number[] = [];
    for (let k = 0; k < 400; k++) {
      const d = generateComparison(cfg, new Rng(500 + k));
      const avg = (x: ArrayLike<number>, after: number) => mean(Array.from(x).filter((_, i) => d.after[i] === after));
      estimates.push(avg(d.treated.value, 1) - avg(d.treated.value, 0) - (avg(d.control.value, 1) - avg(d.control.value, 0)));
    }
    expect(Math.abs(mean(estimates) - t.diffInDiff)).toBeLessThan(4 * (sd(estimates) / Math.sqrt(400)));
  });

  it('przypadki brzegowe', () => {
    expect(generateComparison({ daysBefore: 1, daysAfter: 1 }, new Rng(1)).n).toBe(2);
    expect(() => generateComparison({ daysBefore: 0 }, new Rng(1))).toThrow();
    expect(() => generateComparison({ events: [{ ...COMPARISON_EVENTS.holiday, affects: 'nikt' as never }] }, new Rng(1))).toThrow();
    expect(() => comparisonTruth({ deployWeekday: 9 })).toThrow();
  });
});

// ───────────────────────────── regresja do średniej ─────────────────────────────

describe('Regresja do średniej: „naprawa" najgorszych stref', () => {
  it('prawda zgodna z Pythonem (całki statystyk pozycyjnych)', () => {
    for (const c of fixture.worstZones) {
      const t = worstZonesTruth(c.config);
      for (const key of ['reliability', 'expectedWorstWeek1', 'expectedWorstWeek2', 'expectedWorstChange'] as const) close(t[key], c.truth[key], 1e-7, 1e-9);
    }
  });

  it('dane: najgorsze wybrane według tygodnia 1, oczekiwany tydzień 2 ze wzoru', () => {
    const d = generateWorstZones({}, new Rng(2));
    expect(d.worst.length).toBe(10);
    expect(sumOf(d.isWorst)).toBe(10);
    for (let j = 1; j < 10; j++) expect(d.week1[d.worst[j - 1]]).toBeGreaterThanOrEqual(d.week1[d.worst[j]]);
    const cutoff = d.week1[d.worst[9]];
    for (let z = 0; z < 60; z++) if (!d.isWorst[z]) expect(d.week1[z]).toBeLessThanOrEqual(cutoff);
    for (let z = 0; z < 60; z++) close(d.expectedWeek2GivenWeek1[z], 20 + 0.5 * (d.week1[z] - 20), 1e-12);
    close(d.worstChange, mean(Array.from(d.worst, (z) => d.week2[z] - d.week1[z])), 1e-12);
  });

  it('bez żadnej naprawy najgorsze „poprawiają się" średnio tyle, ile mówi prawda', () => {
    const t = worstZonesTruth({});
    const changes: number[] = [];
    const week1: number[] = [];
    for (let k = 0; k < 3000; k++) {
      const d = generateWorstZones({}, new Rng(10_000 + k));
      changes.push(d.worstChange);
      week1.push(mean(Array.from(d.worst, (z) => d.week1[z])));
    }
    expect(t.expectedWorstChange).toBeLessThan(-1.5);
    expect(Math.abs(mean(changes) - t.expectedWorstChange)).toBeLessThan(4 * (sd(changes) / Math.sqrt(3000)));
    expect(Math.abs(mean(week1) - t.expectedWorstWeek1)).toBeLessThan(4 * (sd(week1) / Math.sqrt(3000)));
  });

  it('przypadki brzegowe: pomiar bez szumu nie regresuje, zero najgorszych, złe ustawienia', () => {
    const exact = generateWorstZones({ noiseSd: 0, fixEffectMs: -1 }, new Rng(1));
    close(exact.worstChange, -1, 1e-12);
    expect(worstZonesTruth({ noiseSd: 0 }).reliability).toBe(1);
    expect(worstZonesTruth({ noiseSd: 0, betweenSd: 0 }).reliability).toBe(1);
    expect(generateWorstZones({ worstCount: 0 }, new Rng(1)).worstChange).toBeNaN();
    expect(() => generateWorstZones({ worstCount: 61 }, new Rng(1))).toThrow();
  });
});

describe('Wydajność', () => {
  it('długie szeregi i powtórzenia eksperymentów są szybkie', () => {
    let t0 = performance.now();
    generateSeries({ ...SERIES_PRESETS.hourly, points: 100_000, spikeCount: 50 }, new Rng(1));
    const tSeries = performance.now() - t0;
    t0 = performance.now();
    for (let k = 0; k < 1000; k++) generateComparison({}, new Rng(k));
    const tComparison = performance.now() - t0;
    t0 = performance.now();
    for (let k = 0; k < 1000; k++) generateWorstZones({}, new Rng(k));
    const tWorst = performance.now() - t0;
    t0 = performance.now();
    worstZonesTruth({});
    const tTruth = performance.now() - t0;
    t0 = performance.now();
    generateHourlySessions({ days: 365 }, new Rng(1));
    const tHourly = performance.now() - t0;
    console.log(
      `[wydajność timeline] szereg 100k punktów: ${tSeries.toFixed(0)} ms; 1000 × porównanie 56 dni: ${tComparison.toFixed(0)} ms; 1000 × 60 stref: ${tWorst.toFixed(0)} ms; worstZonesTruth: ${tTruth.toFixed(0)} ms; rok godzin sesji: ${tHourly.toFixed(0)} ms`,
    );
    expect(tSeries).toBeLessThan(2000);
    expect(tComparison).toBeLessThan(3000);
  });
});
