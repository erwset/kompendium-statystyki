import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { mean, pearson, sd } from '../../src/stats/describe';
import {
  acf, acfBands, acfBartlettBands, alignToFullWeeks, binarySegmentation, blockBootstrapSeries, chooseAlpha, classicalDecomposition,
  completeDays, controlChart, crossCorrelation, cusumChart, cusumPath, difference, driftForecast, effectiveSampleSize, ewmaChart,
  falseAlarmsPerPeriod, fitAR, forecastAccuracy, holtLinear, holtWintersAdditive, ljungBoxTable, meanCIAutocorrelated, meanForecast,
  meanShiftScan, naiveForecast, outsideBand, pacf, randomWalk, rollingRobustZ, seasonalNaiveForecast, seasonalThresholds, simpleStl,
  simpleExponentialSmoothing, simulateAR1, smoothingDelay, smoothingNoiseRatio, stepResponseDelay, suggestBlockLength,
  thresholdForFalseAlarms, undifference, weekdayCounts, type Forecast,
} from '../../src/stats/timeseries';
import fixtureJson from '../fixtures/models.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).timeseries;

const toNum = (v: number | string): number => (v === 'NaN' ? NaN : (v as number));

function close(actual: number, expected: number | string, rel = 1e-9, abs = 1e-12): void {
  const e = toNum(expected);
  if (Number.isNaN(e)) {
    expect(actual).toBeNaN();
    return;
  }
  const tol = Math.max(abs, rel * Math.abs(e));
  if (!(Math.abs(actual - e) <= tol)) throw new Error(`oczekiwano ${e}, jest ${actual} (tolerancja ${tol})`);
}

function closeAll(actual: ArrayLike<number>, expected: readonly (number | string)[], rel = 1e-9, abs = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel, abs);
}

describe('autokorelacja (10.2)', () => {
  it('acf, pacf, pas Bartletta, Ljung–Box zgodne z wzorcem', () => {
    const r = acf(fx.ar, 10);
    closeAll(r, fx.acf);
    closeAll(pacf(fx.ar, 10), fx.pacf, 1e-9, 1e-12);
    closeAll(acfBartlettBands(r, fx.ar.length), fx.bartlett);
    const lb = ljungBoxTable(fx.ar, 10);
    closeAll(lb.map((row) => row.statistic), fx.ljungQ);
    closeAll(lb.map((row) => row.pValue), fx.ljungP, 1e-8, 1e-300);
    expect(ljungBoxTable(fx.ar, 3, 1)[0].pValue).toBeNaN();
    close(acfBands(100), 1.959963984540054 / 10);
  });
  it('AR(1): pacf ma jeden wyraźny słupek', () => {
    const p = pacf(fx.ar, 5);
    expect(p[1]).toBeGreaterThan(0.4);
    for (let k = 2; k <= 5; k++) expect(Math.abs(p[k])).toBeLessThan(0.2);
  });
  it('efektywna liczba obserwacji i przedział średniej', () => {
    const e = effectiveSampleSize(fx.ar);
    close(e.effectiveN, fx.ess);
    close(e.effectiveNAR1, fx.essAR1);
    expect(e.effectiveN).toBeLessThan(fx.ar.length / 2);
    const ci = meanCIAutocorrelated(fx.ar);
    expect(ci.adjusted[1] - ci.adjusted[0]).toBeGreaterThan(ci.naive[1] - ci.naive[0]);
    // biały szum: efektywna ≈ n
    const rng = new Rng(3);
    const noise = Array.from({ length: 400 }, () => rng.normal());
    expect(effectiveSampleSize(noise).effectiveN).toBeGreaterThan(250);
  });
  it('korelacja wzajemna', () => {
    const c = crossCorrelation(fx.walk1, fx.walk2, 5);
    expect(Array.from(c.lags)).toEqual([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
    closeAll(c.values, fx.ccf);
    close(c.values[5], pearson(fx.walk1, fx.walk2), 1e-12);
  });
  it('przypadki brzegowe', () => {
    expect(() => acf([1, 2, 3], 3)).toThrow();
    const flat = acf([5, 5, 5, 5], 2);
    expect(flat[1]).toBeNaN();
    expect(() => effectiveSampleSize([1, 2])).toThrow();
  });
});

describe('różnicowanie i procesy (10.4)', () => {
  it('difference / undifference; sezonowe', () => {
    expect(Array.from(difference([1, 4, 9, 16]))).toEqual([3, 5, 7]);
    expect(Array.from(difference([1, 4, 9, 16], 1, 2))).toEqual([2, 2]);
    closeAll(difference(fx.seasonal, 7), fx.diffSeasonal, 1e-12, 1e-12);
    expect(Array.from(undifference([3, 5, 7], 1))).toEqual([1, 4, 9, 16]);
    expect(difference([1], 1).length).toBe(0);
  });
  it('błądzenia losowe „korelują"; zmiany już nie (pozorna korelacja)', () => {
    let bigLevels = 0;
    let bigChanges = 0;
    for (let s = 0; s < 12; s++) {
      const a = randomWalk(300, new Rng(100 + s));
      const b = randomWalk(300, new Rng(200 + s));
      if (Math.abs(pearson(a, b)) > 0.3) bigLevels++;
      if (Math.abs(pearson(difference(a), difference(b))) > 0.3) bigChanges++;
    }
    expect(bigLevels).toBeGreaterThanOrEqual(4);
    expect(bigChanges).toBe(0);
  });
  it('AR(1): autokorelacja sąsiadów ≈ phi, powtarzalność', () => {
    const x = simulateAR1(4000, 0.7, 1, new Rng(9));
    close(acf(x, 1)[1], 0.7, 0, 0.05);
    close(sd(x), 1 / Math.sqrt(1 - 0.49), 0.08);
    expect(Array.from(simulateAR1(10, 0.7, 1, new Rng(9)))).toEqual(Array.from(x.subarray(0, 10)));
    expect(() => simulateAR1(10, 1, 1, new Rng(1))).toThrow();
  });
});

describe('składniki szeregu (10.1)', () => {
  it('dekompozycja klasyczna jak seasonal_decompose (okres nieparzysty i parzysty)', () => {
    const d = classicalDecomposition(fx.seasonal, 7);
    closeAll(d.trend, fx.classical7.trend);
    closeAll(d.seasonal, fx.classical7.seasonal);
    closeAll(d.residual, fx.classical7.residual);
    closeAll(d.pattern, fx.classical7.pattern);
    const d4 = classicalDecomposition(fx.seasonal.slice(0, 40), 4);
    closeAll(d4.trend, fx.classical4.trend);
    closeAll(d4.pattern, fx.classical4.pattern);
    close(mean(d.pattern), 0, 0, 1e-12);
  });
  it('uproszczony STL: zgodny z przeliczeniem, składniki sumują się do szeregu, wzór sezonu bliski prawdziwego', () => {
    const s = simpleStl(fx.seasonal, 7);
    closeAll(s.trend, fx.stl.trend, 1e-9, 1e-9);
    closeAll(s.pattern, fx.stl.pattern, 1e-8, 1e-9);
    for (let t = 0; t < fx.seasonal.length; t++) close(s.trend[t] + s.seasonal[t] + s.residual[t], fx.seasonal[t], 1e-12);
    const truth = [5, 3, 0, -1, -2, -6, 1].map((v) => v - 0);
    const tm = mean(truth);
    s.pattern.forEach((p, i) => close(p, truth[i] - tm, 0, 1.2));
    expect(Number.isNaN(s.trend[0])).toBe(false);
  });
  it('za krótki szereg → wyjątek', () => {
    expect(() => classicalDecomposition([1, 2, 3, 4, 5], 7)).toThrow();
  });
});

describe('wygładzanie i opóźnienie (10.3)', () => {
  it('stosunek szumu i opóźnienie', () => {
    close(smoothingNoiseRatio('moving-average', 4), 0.5);
    close(smoothingNoiseRatio('exponential', 0.2), Math.sqrt(0.2 / 1.8));
    close(smoothingDelay('moving-average', 7), 3);
    close(smoothingDelay('exponential', 0.25), 3);
    // średnia krocząca z 7: połowa skoku po 3 krokach (4/7 ≥ 0,5 w kroku 3)
    expect(stepResponseDelay('moving-average', 7)).toBe(3);
    // wykładnicza α = 0,5: od razu połowa
    expect(stepResponseDelay('exponential', 0.5)).toBe(0);
    expect(stepResponseDelay('exponential', 0.1, 0.9)).toBe(Math.ceil(Math.log(0.1) / Math.log(0.9)) - 1);
    expect(() => smoothingDelay('moving-average', 1.5)).toThrow();
  });
  it('kompromis: im mniej szumu, tym większe opóźnienie', () => {
    let prevNoise = Infinity, prevDelay = -1;
    for (const w of [1, 3, 7, 15]) {
      const noise = smoothingNoiseRatio('moving-average', w);
      const delay = stepResponseDelay('moving-average', w);
      expect(noise).toBeLessThan(prevNoise);
      expect(delay).toBeGreaterThan(prevDelay);
      prevNoise = noise;
      prevDelay = delay;
    }
  });
});

describe('prognozy (10.5)', () => {
  const check = (f: Forecast, ref: Json) => {
    closeAll(f.mean, ref.mean, 1e-10, 1e-10);
    closeAll(Array.from(f.upper, (u, i) => u - f.mean[i]), ref.half, 1e-9, 1e-9);
    closeAll(Array.from(f.mean, (m, i) => m - f.lower[i]), ref.half, 1e-9, 1e-9);
    close(f.residualSd, ref.sd, 1e-10);
  };
  const x = fx.seasonal as number[];
  it('naiwna, sezonowa, dryf, średnia', () => {
    check(naiveForecast(x, 10), fx.forecasts.naive);
    check(seasonalNaiveForecast(x, 7, 10), fx.forecasts.snaive);
    check(driftForecast(x, 10), fx.forecasts.drift);
    check(meanForecast(x, 10), fx.forecasts.mean);
  });
  it('wygładzanie wykładnicze: proste, Holt, Holt–Winters', () => {
    check(simpleExponentialSmoothing(x, 0.3, 10), fx.forecasts.ses);
    check(holtLinear(x, 0.4, 0.1, 10), fx.forecasts.holt);
    check(holtWintersAdditive(x, 7, 0.3, 0.05, 0.2, 10), fx.forecasts.hw);
  });
  it('AR(2)', () => {
    const m = fitAR(fx.ar, 2);
    closeAll([m.intercept, ...m.phi], fx.forecasts.ar2.beta, 1e-10);
    close(m.residualSd, fx.forecasts.ar2.sd, 1e-10);
    check({ ...m.forecast(10), residualSd: m.residualSd }, fx.forecasts.ar2);
    close(m.processMean, 10, 0, 0.6);
  });
  it('pas rośnie z horyzontem; trafność; obserwacje poza pasem', () => {
    const f = naiveForecast(x, 5);
    for (let h = 1; h < 5; h++) expect(f.upper[h] - f.lower[h]).toBeGreaterThan(f.upper[h - 1] - f.lower[h - 1]);
    const acc = forecastAccuracy([10, 12, 8], [11, 11, 11], [1, 2, 3, 4, 5]);
    close(acc.mae, 5 / 3);
    close(acc.rmse, Math.sqrt(11 / 3));
    close(acc.mase, 5 / 3);
    close(acc.mape, (100 * (0.1 + 1 / 12 + 3 / 8)) / 3);
    const o = outsideBand([1, 5, -3, 0], [0, 0, 0, 0], [2, 2, 2, 2]);
    expect(o.above).toEqual([1]);
    expect(o.below).toEqual([2]);
    close(o.share, 0.5);
  });
  it('chooseAlpha: dla błądzenia losowego najlepsze duże α', () => {
    const walk = randomWalk(300, new Rng(4));
    const c = chooseAlpha(walk);
    expect(c.alpha).toBeGreaterThan(0.7);
    expect(c.sse.length).toBe(20);
  });
});

describe('anomalie (10.6)', () => {
  const ar = fx.ar as number[];
  it('karta Shewharta: σ z odchylenia i z ruchomego rozstępu', () => {
    const c = controlChart(ar, { baselineLength: 100 });
    close(c.center, fx.control.center);
    close(c.sigma, fx.control.sdSigma);
    const mr = controlChart(ar, { baselineLength: 100, sigma: 'moving-range', k: 2 });
    close(mr.sigma, fx.control.mrSigma);
    close(mr.upper, fx.control.center + 2 * fx.control.mrSigma);
    for (const t of mr.alarms) expect(ar[t] > mr.upper || ar[t] < mr.lower).toBe(true);
  });
  it('EWMA i CUSUM zgodne z wzorcem', () => {
    const e = ewmaChart(ar, { lambda: 0.2, L: 3, baselineLength: 100 });
    closeAll(e.ewma, fx.control.ewma);
    closeAll(e.upper, fx.control.ewmaUpper);
    closeAll(e.lower, fx.control.ewmaLower);
    const c = cusumChart(ar, { target: 10, sd: 1.25, reset: false, h: 1e9 });
    closeAll(c.upper, fx.control.cusumUp);
    closeAll(c.lower, fx.control.cusumDown);
  });
  it('CUSUM wykrywa przesunięcie o 1σ i szacuje jego początek', () => {
    const rng = new Rng(21);
    const x = Array.from({ length: 200 }, (_, t) => rng.normal(t >= 120 ? 1 : 0, 1));
    const c = cusumChart(x, { target: 0, sd: 1 });
    const first = c.alarms.find((a) => a.index >= 120);
    expect(first).toBeDefined();
    expect(first!.direction).toBe('up');
    expect(first!.index - 120).toBeLessThan(40);
    expect(Math.abs(first!.changeStart - 120)).toBeLessThan(15);
  });
  it('progi sezonowe i odporny wynik z', () => {
    const period = 24;
    const rng = new Rng(8);
    const x = Array.from({ length: 24 * 14 }, (_, t) => 100 + 30 * Math.sin((2 * Math.PI * (t % period)) / period) + rng.normal(0, 3));
    x[200] += 40;
    const s = seasonalThresholds(x, period, { k: 4 });
    expect(s.alarms).toContain(200);
    expect(s.alarms.length).toBeLessThan(4);
    const z = rollingRobustZ([1, 2, 1, 2, 1, 2, 30], 6);
    expect(z[6]).toBeGreaterThan(10);
    expect(z[5]).toBeNaN();
  });
  it('rachunek fałszywych alarmów', () => {
    close(falseAlarmsPerPeriod(3, 168), 168 * 2 * 0.0013498980316301035, 1e-9);
    const k = thresholdForFalseAlarms(1, 168);
    close(falseAlarmsPerPeriod(k, 168), 1, 1e-9);
    expect(() => thresholdForFalseAlarms(0, 10)).toThrow();
  });
});

describe('punkt zmiany (10.7)', () => {
  it('skan przesunięcia średniej zgodny z pełnym przeliczeniem', () => {
    const cp = fx.changePoint;
    const s = meanShiftScan(cp.y, 2);
    expect(s.changeIndex).toBe(cp.best);
    closeAll(s.cost, cp.cost, 1e-9, 1e-9);
    closeAll(s.probability, cp.prob, 1e-7, 1e-12);
    close(mean(Array.from(s.probability)) * cp.y.length, 1, 1e-12);
    expect(s.dateRange[0]).toBeLessThanOrEqual(cp.best);
    expect(s.dateRange[1]).toBeGreaterThanOrEqual(cp.best);
    close(s.shift, mean(cp.y.slice(cp.best)) - mean(cp.y.slice(0, cp.best)), 1e-10);
  });
  it('ścieżka CUSUM wskazuje tę samą okolicę', () => {
    const p = cusumPath(fx.changePoint.y);
    expect(Math.abs(p.changeIndex - fx.changePoint.best)).toBeLessThanOrEqual(3);
    close(p.path[p.path.length - 1], 0, 0, 1e-9);
  });
  it('podział binarny znajduje dwie zasadzone zmiany (w zdecydowanej większości prób)', () => {
    let exact = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const rng = new Rng(seed);
      const x = Array.from({ length: 150 }, (_, t) => rng.normal(t < 50 ? 0 : t < 100 ? 3 : 1, 1));
      const b = binarySegmentation(x);
      expect(b.segmentMeans.length).toBe(b.changes.length + 1);
      if (b.changes.length === 2 && Math.abs(b.changes[0] - 50) <= 3 && Math.abs(b.changes[1] - 100) <= 3) exact++;
    }
    expect(exact).toBeGreaterThanOrEqual(10);
    let falseChanges = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const rng = new Rng(500 + seed);
      falseChanges += binarySegmentation(Array.from({ length: 100 }, () => rng.normal(0, 1))).changes.length;
    }
    expect(falseChanges).toBeLessThanOrEqual(2);
  });
});

describe('higiena okien (10.8)', () => {
  it('pełne tygodnie i dni tygodnia', () => {
    // dzień 3 = czwartek; pierwszy poniedziałek = 7; do dnia 40 mieszczą się 4 tygodnie (7…35)
    expect(alignToFullWeeks(3, 40)).toEqual({ start: 7, end: 35, weeks: 4, droppedStart: 4, droppedEnd: 5 });
    expect(alignToFullWeeks(0, 14)).toEqual({ start: 0, end: 14, weeks: 2, droppedStart: 0, droppedEnd: 0 });
    expect(Array.from(weekdayCounts(0, 10))).toEqual([2, 2, 2, 1, 1, 1, 1]);
    const w = alignToFullWeeks(3, 40);
    const c = weekdayCounts(w.start, w.end);
    expect(new Set(c).size).toBe(1);
  });
  it('pełne dni w danych', () => {
    expect(completeDays(5, 100)).toEqual({ firstDay: 1, endDay: 4, partialFirst: true, partialLast: true });
    expect(completeDays(0, 48)).toEqual({ firstDay: 0, endDay: 2, partialFirst: false, partialLast: false });
  });
});

describe('bootstrap blokowy szeregu', () => {
  it('jeden szereg z bloków: długość, zawartość bloków, powtarzalność', () => {
    const x = Array.from({ length: 20 }, (_, i) => i);
    const a = blockBootstrapSeries(x, 5, new Rng(2));
    const b = blockBootstrapSeries(x, 5, new Rng(2));
    expect(Array.from(a.series)).toEqual(Array.from(b.series));
    expect(a.series.length).toBe(20);
    a.starts.forEach((s, j) => {
      for (let k = 0; k < 5 && j * 5 + k < 20; k++) expect(a.series[j * 5 + k]).toBe(s + k);
    });
    const c = blockBootstrapSeries(x, 5, new Rng(3), true);
    c.starts.forEach((s, j) => expect(c.series[j * 5]).toBe(s));
    expect(suggestBlockLength(1000)).toBe(10);
    expect(suggestBlockLength(1)).toBe(1);
  });
});
