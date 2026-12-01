import { describe, expect, it } from 'vitest';
import fixtureJson from '../fixtures/spatial.json';
import { Rng } from '../../src/stats/rng';
import {
  bootstrapDensityMap, cellCenter, cellCoords, cellIndexOf, cellVolumesInBox, clarkEvansCorrected, compareDensityMaps, countPointsInGrid, densityMap,
  discreteFrechet, dwellTimeData, dwellTimeSummary, dynamicTimeWarping, effectiveSampleSizeForMean, effectiveSampleSizeMoran, exponentialCorrelation,
  exposureRateMap, gridAdjacencyWeights, gridClusters, gridNeighbors, gridSensitivity, makeGrid, quadratChiSquare, regionIntensities, resampleTrackByDistance,
  resampleTrackByTime, ripleyKCorrected, sessionDominance, sessionMaps, smoothMap, spatialCorrelogram, trackSummaryAtStep, transitionTable,
  zoneVisitsFromSamples,
} from '../../src/stats/spatial';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as any).spatial;
const N = (v: unknown): number => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
function close(actual: number, expected: unknown, rtol = 1e-9, atol = 1e-12): void {
  const e = N(expected);
  if (Number.isNaN(e)) return void expect(actual).toBeNaN();
  expect(Math.abs(actual - e)).toBeLessThanOrEqual(atol + rtol * Math.abs(e));
}
const arrClose = (a: ArrayLike<number>, b: readonly unknown[], rtol = 1e-9, atol = 1e-12): void => {
  expect(a.length).toBe(b.length);
  for (let i = 0; i < b.length; i++) close(a[i], b[i], rtol, atol);
};

/** Losowe punkty w pudełku. */
function uniformPoints(n: number, max: number[], rng: Rng): number[][] {
  return Array.from({ length: n }, () => max.map((m) => rng.float() * m));
}

describe('siatka', () => {
  const box = { min: [0, 0, 0], max: [10, 4, 6] };
  it('numery, środki, sąsiedzi, objętości', () => {
    const g = makeGrid(box, 2);
    expect(g.shape).toEqual([5, 2, 3]);
    expect(g.cellCount).toBe(30);
    expect(cellIndexOf(g, [0, 0, 0])).toBe(0);
    expect(cellIndexOf(g, [10, 4, 6])).toBe(29); // górna granica pudełka należy do ostatniej komórki
    expect(cellIndexOf(g, [10.1, 1, 1])).toBe(-1);
    expect(cellCoords(g, 7)).toEqual([2, 1, 0]);
    expect(cellCenter(g, 7)).toEqual([5, 3, 1]);
    expect(gridNeighbors(g, 0).sort((a, b) => a - b)).toEqual([1, 5, 10]);
    expect(gridNeighbors(g, 7).sort((a, b) => a - b)).toEqual([2, 6, 8, 17]);
    const vols = cellVolumesInBox(g);
    close(vols.reduce((a, b) => a + b, 0), 240);
    const shifted = makeGrid(box, 2, 1);
    expect(shifted.shape).toEqual([6, 3, 4]);
    close(cellVolumesInBox(shifted).reduce((a, b) => a + b, 0), 240);
    expect(() => makeGrid(box, 2, 2)).toThrow();
    expect(() => makeGrid(box, 0)).toThrow();
  });

  it('liczenie punktów z wagami', () => {
    const g = makeGrid({ min: [0, 0], max: [4, 2] }, 2);
    const c = countPointsInGrid(g, [[0.5, 0.5], [3, 1], [3.5, 1.9], [9, 9]], [1, 2, 3, 4]);
    expect(Array.from(c)).toEqual([1, 5]);
  });
});

describe('mapy gęstości', () => {
  it('normalizacje i limit na sesję (wzorce numpy)', () => {
    const m = fx.maps;
    arrClose(densityMap(m.maps, { normalization: 'total' }), m.total);
    arrClose(densityMap(m.maps), m.perSession);
    arrClose(densityMap(m.maps, { normalization: 'equalSessions' }), m.equal);
    arrClose(densityMap(m.maps, { normalization: 'presence' }), m.presence);
    arrClose(densityMap(m.maps, { capPerSession: m.cap }), m.cappedPerSession);
    arrClose(densityMap(m.maps, { normalization: 'equalSessions', capPerSession: m.cap }), m.cappedEqual);
    expect(densityMap([]).length).toBe(0);
    expect(() => densityMap([[1, 2], [1]])).toThrow();
  });

  it('dominacja jednej sesji', () => {
    const d = sessionDominance(fx.maps.maps);
    close(d.topShare[0], 40 / 44);
    expect(d.topSession[0]).toBe(1);
    expect(d.contributors[5]).toBe(3);
    expect(d.topShare[4]).toBeNaN();
    expect(d.topSession[4]).toBe(-1);
  });

  it('mapy sesji z punktów', () => {
    const g = makeGrid({ min: [0, 0], max: [2, 1] }, 1);
    const maps = sessionMaps([[[0.2, 0.2], [1.5, 0.5]], [[1.2, 0.1]]], g, [[2, 1], [5]]);
    expect(maps.map((m) => Array.from(m))).toEqual([[2, 1], [0, 5]]);
  });

  it('tempo na ekspozycję (Poisson, scipy.stats.chi2)', () => {
    const e = fx.exposure;
    const r = exposureRateMap(e.events, e.exposure);
    arrClose(r.rate, e.rate);
    arrClose(r.lower, e.lower, 1e-9, 1e-14);
    arrClose(r.upper, e.upper, 1e-9, 1e-14);
    const limited = exposureRateMap(e.events, e.exposure, { minExposure: 1 });
    expect(limited.rate[2]).toBeNaN();
  });

  it('wygładzanie (średnia z kostki 3 × 3)', () => {
    const g = makeGrid({ min: [0, 0], max: [4, 3] }, 1);
    arrClose(smoothMap(g, fx.smooth.values, 1), fx.smooth.smoothed);
    arrClose(smoothMap(g, fx.smooth.values, 0), fx.smooth.values);
  });
});

describe('niepewność i porównanie map', () => {
  it('bootstrap po sesjach: powtarzalny, przedział obejmuje wynik, pusta komórka bez błędu', () => {
    const maps = fx.maps.maps;
    const a = bootstrapDensityMap(maps, { rng: new Rng(1), resamples: 300, normalization: 'equalSessions', threshold: 0.1 });
    const b = bootstrapDensityMap(maps, { rng: new Rng(1), resamples: 300, normalization: 'equalSessions', threshold: 0.1 });
    expect(Array.from(a.standardError)).toEqual(Array.from(b.standardError));
    for (let c = 0; c < a.estimate.length; c++) {
      expect(a.lower[c]).toBeLessThanOrEqual(a.upper[c]);
      expect(a.exceedance[c]).toBeGreaterThanOrEqual(0);
      expect(a.exceedance[c]).toBeLessThanOrEqual(1);
    }
    expect(a.standardError[4]).toBe(0);
    expect(a.relativeError[4]).toBeNaN();
    // komórka zdominowana przez jedną sesję ma duży błąd względny
    expect(a.relativeError[0]).toBeGreaterThan(a.relativeError[5]);
  });

  it('bootstrap: identyczne sesje → zerowy błąd i przedział [wynik, wynik] przy każdej normalizacji', () => {
    const same = [[3, 0, 9], [3, 0, 9], [3, 0, 9], [0, 0, 0]].slice(0, 3);
    for (const normalization of ['total', 'perSession', 'equalSessions', 'presence'] as const) {
      const r = bootstrapDensityMap(same, { rng: new Rng(3), resamples: 50, normalization, capPerSession: 5 });
      for (let c = 0; c < 3; c++) {
        close(r.standardError[c], 0, 0, 1e-12);
        close(r.lower[c], r.estimate[c], 0, 1e-12);
        close(r.upper[c], r.estimate[c], 0, 1e-12);
      }
    }
    // sesja pusta w 'equalSessions' jest pomijana tak samo jak w densityMap
    const withEmpty = bootstrapDensityMap([[1, 1], [0, 0]], { rng: new Rng(3), resamples: 200, normalization: 'equalSessions' });
    close(withEmpty.upper[0], 0.5, 0, 1e-12);
  });

  it('bootstrap: błąd średniej z sesji ≈ odchylenie / pierwiastek(n)', () => {
    const rng = new Rng(11);
    const maps = Array.from({ length: 40 }, () => [rng.normal(10, 2)]);
    const r = bootstrapDensityMap(maps, { rng: new Rng(4), resamples: 600 });
    const xs = maps.map((m) => m[0]);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
    close(r.standardError[0], sd / Math.sqrt(40), 0.15);
  });

  it('skupiska komórek', () => {
    const g = makeGrid({ min: [0, 0], max: [4, 2] }, 1);
    // układ [y][x]: dodatnie skupisko 3 komórek, osobna ujemna komórka
    const v = [0.5, 0.6, 0, -0.7, 0.2, 0, 0, 0.9];
    const cl = gridClusters(g, v, 0.4);
    expect(cl.length).toBe(3);
    expect(cl[0].cells).toEqual([0, 1]);
    close(cl[0].mass, 1.1);
    expect(cl.find((c) => c.sign === -1)!.cells).toEqual([3]);
  });

  it('porównanie: brak zmiany → nic istotnego po poprawce; prawdziwe przesunięcie → wykryte', () => {
    const rng = new Rng(21);
    const g = makeGrid({ min: [0, 0], max: [5, 4] }, 1);
    const session = (hot: number): number[] => {
      const m = Array.from({ length: g.cellCount }, () => rng.int(0, 3));
      m[hot] += 25;
      return m;
    };
    const before = Array.from({ length: 12 }, () => session(3));
    const afterSame = Array.from({ length: 12 }, () => session(3));
    const afterMoved = Array.from({ length: 12 }, () => session(16));
    const same = compareDensityMaps(before, afterSame, { rng: new Rng(1), permutations: 199, grid: g, clusterThreshold: 0.05 });
    expect(Math.min(...same.pValueMax)).toBeGreaterThan(0.05);
    for (let c = 0; c < g.cellCount; c++) expect(same.pValueMax[c]).toBeGreaterThanOrEqual(same.pValueUncorrected[c]);
    const moved = compareDensityMaps(before, afterMoved, { rng: new Rng(1), permutations: 199, grid: g, clusterThreshold: 0.05 });
    expect(moved.pValueMax[3]).toBeLessThan(0.01);
    expect(moved.pValueMax[16]).toBeLessThan(0.01);
    expect(moved.difference[3]).toBeLessThan(0);
    expect(moved.ratio[16]).toBeGreaterThan(2);
    expect(moved.clusters[0].pValue).toBeLessThan(0.05);
    const sum = moved.difference.reduce((a, b) => a + b, 0);
    close(sum, 0, 0, 1e-12);
    expect(() => compareDensityMaps([], afterSame, { rng: new Rng(1) })).toThrow();
  });
});

describe('skupianie punktów', () => {
  it('chi² Pearsona dla komórek (scipy.stats.chisquare)', () => {
    const q = fx.quadrat;
    const eq = quadratChiSquare(q.counts);
    close(eq.statistic, q.chi2);
    close(eq.pValue, q.p, 1e-9, 1e-15);
    const vol = quadratChiSquare(q.counts, q.volumes);
    close(vol.statistic, q.chi2Vol);
    close(vol.pValue, q.pVol, 1e-9, 1e-15);
    expect(quadratChiSquare([0, 0]).pValue).toBeNaN();
  });

  it('Clark–Evans z poprawką Donnelly’ego i pasem brzegowym (2D, 3D)', () => {
    const c = fx.clark;
    const d = clarkEvansCorrected(c.points2, c.box2);
    close(d.statistic, c.donnellyR);
    close(d.steps.find((s) => s.key === 'z')!.value as number, c.donnellyZ);
    close(d.pValue, c.donnellyP, 1e-9, 1e-15);
    const b2 = clarkEvansCorrected(c.points2, c.box2, { correction: 'border' });
    close(b2.statistic, c.borderR2);
    close(b2.pValue, c.borderP2, 1e-9, 1e-15);
    expect(b2.steps.find((s) => s.key === 'used')!.value).toBe(c.used2);
    const b3 = clarkEvansCorrected(c.points3, c.box3);
    close(b3.statistic, c.borderR3);
    close(b3.steps.find((s) => s.key === 'z')!.value as number, c.borderZ3);
    expect(() => clarkEvansCorrected(c.points3, c.box3, { correction: 'donnelly' })).toThrow();
    expect(clarkEvansCorrected([[1, 1]], c.box2).pValue).toBeNaN();
  });

  it('Clark–Evans: losowe rozsianie daje R ≈ 1 po poprawce', () => {
    const rng = new Rng(5);
    const box = { min: [0, 0], max: [10, 10] };
    const Rs: number[] = [];
    for (let s = 0; s < 12; s++) Rs.push(clarkEvansCorrected(uniformPoints(150, [10, 10], rng), box).statistic);
    close(Rs.reduce((a, b) => a + b, 0) / Rs.length, 1, 0, 0.04);
  });

  it('K Ripleya: poprawki translacyjna, brzegowa i bez (2D, 3D)', () => {
    for (const e of fx.ripley) {
      for (const corr of ['translation', 'border', 'none'] as const) {
        const r = ripleyKCorrected(e.points, e.box, e.radii, { correction: corr });
        arrClose(r.K, e[corr].K, 1e-9, 1e-12);
        arrClose(r.L, e[corr].L, 1e-9, 1e-12);
      }
    }
  });

  it('K Ripleya: koperta, kolejność promieni bez znaczenia, losowo L ≈ r', () => {
    const rng = new Rng(8);
    const box = { min: [0, 0], max: [10, 10] };
    const pts = uniformPoints(120, [10, 10], rng);
    const a = ripleyKCorrected(pts, box, [0.5, 1, 2]);
    const b = ripleyKCorrected(pts, box, [2, 0.5, 1]);
    close(a.K[0], b.K[1]);
    close(a.K[2], b.K[0]);
    a.LminusR.forEach((v) => expect(Math.abs(v)).toBeLessThan(0.3));
    const env = ripleyKCorrected(pts, box, [0.5, 1, 2], { rng: new Rng(2), simulations: 19 });
    env.lower.forEach((lo, i) => expect(lo).toBeLessThanOrEqual(env.upper[i]));
    // skupiska: punkty wokół 5 środków
    const centres = uniformPoints(5, [10, 10], rng);
    const clustered = Array.from({ length: 120 }, (_, i) => centres[i % 5].map((c) => Math.min(10, Math.max(0, c + rng.normal(0, 0.3)))));
    const cl = ripleyKCorrected(clustered, box, [0.5, 1], { rng: new Rng(2), simulations: 19 });
    expect(cl.clusteredAt).toEqual([0.5, 1]);
  });

  it('intensywność na objętość i na ekspozycję', () => {
    const r = regionIntensities([
      { name: 'Tunel', events: 30, volume: 100, exposure: 600 },
      { name: 'Hol', events: 90, volume: 900, exposure: 1800 },
    ]);
    close(r[0].perVolume, 0.3);
    close(r[1].perVolume, 0.1);
    close(r[0].perExposure, 0.05);
    close(r[0].relativeRisk, 1); // więcej zdarzeń na m³, ale tyle samo na sekundę obecności
    close(r[1].relativeRisk, 1);
    expect(r[0].perExposureLower).toBeLessThan(0.05);
  });
});

describe('autokorelacja i efektywna liczebność', () => {
  it('korelogram (wzorzec numpy)', () => {
    const c = fx.correlogram;
    const rows = spatialCorrelogram(c.points, c.values, c.edges);
    rows.forEach((r, i) => {
      expect(r.pairs).toBe(c.rows[i].pairs);
      close(r.moranI, c.rows[i].I);
    });
  });

  it('efektywna liczebność dla średniej', () => {
    const c = fx.correlogram;
    close(effectiveSampleSizeForMean(c.points, exponentialCorrelation(2)), c.neffRange2);
    close(effectiveSampleSizeForMean(c.points, () => 0), 30);
    close(effectiveSampleSizeForMean(c.points, () => 1), 1);
    expect(effectiveSampleSizeForMean([], () => 1)).toBe(0);
    close(effectiveSampleSizeMoran(100, 0), 100);
    close(effectiveSampleSizeMoran(100, 0.5), 100 / 3);
    expect(effectiveSampleSizeMoran(100, -0.5)).toBe(100);
    expect(effectiveSampleSizeMoran(100, 1)).toBe(1);
    expect(() => exponentialCorrelation(0)).toThrow();
  });

  it('macierz sąsiedztwa komórek', () => {
    const g = makeGrid({ min: [0, 0], max: [3, 2] }, 1);
    const w = gridAdjacencyWeights(g);
    expect(w[0]).toEqual([0, 1, 0, 1, 0, 0]);
    const sub = gridAdjacencyWeights(g, [0, 1, 5]);
    expect(sub).toEqual([[0, 1, 0], [1, 0, 0], [0, 0, 0]]);
  });

  it('problem zmiennej jednostki: przesunięcie siatki zmienia najgorętszą komórkę', () => {
    const box = { min: [0, 0], max: [8, 8] };
    // skupisko dokładnie na granicy komórek przy boku 2
    const pts = [...Array.from({ length: 20 }, (_, i) => [3.9 + 0.01 * (i % 2 ? 1 : 0) + 0.2 * (i % 2), 3.9 + 0.2 * ((i >> 1) % 2)]), [1, 1], [7, 7]];
    const rows = gridSensitivity(pts, box, [2, 4], [0, 0.5]);
    expect(rows.length).toBe(4);
    const a = rows.find((r) => r.cellSize === 2 && r.offset === 0)!;
    const b = rows.find((r) => r.cellSize === 2 && r.offset === 1)!;
    expect(b.maxCount).toBeGreaterThan(a.maxCount);
    expect(b.hottestShare).toBeGreaterThan(0.8);
    // przy boku 4 skupisko rozpada się na 4 komórki — mapa wygląda wręcz równomiernie
    expect(rows.find((r) => r.cellSize === 4 && r.offset === 0)!.dispersionIndex).toBeLessThan(1);
    expect(b.dispersionIndex).toBeGreaterThan(5);
  });
});

describe('trajektorie', () => {
  it('przepróbkowanie w czasie i po drodze (numpy.interp)', () => {
    const t = fx.track;
    const r = resampleTrackByTime(t.times, t.positions, t.step);
    arrClose(r.times, t.resampledTimes);
    r.positions.forEach((p, i) => arrClose(p, t.resampled[i]));
    const d = resampleTrackByDistance(t.positions, t.spacing);
    expect(d.length).toBe(t.byDistance.length);
    d.forEach((p, i) => arrClose(p, t.byDistance[i], 1e-9, 1e-9));
    expect(resampleTrackByTime([], [], 1).times.length).toBe(0);
    expect(resampleTrackByTime([0], [[1, 2]], 1).positions).toEqual([[1, 2]]);
    expect(() => resampleTrackByTime([1, 0], [[0], [1]], 1)).toThrow();
  });

  it('miary przy wspólnym kroku', () => {
    const t = fx.track;
    const s = trackSummaryAtStep(t.times, t.positions, t.step, t.stopSpeed);
    close(s.pathLength, t.pathLength);
    close(s.netDisplacement, t.net);
    close(s.stopTime, t.stopTime);
    close(s.straightness, N(t.net) / N(t.pathLength));
  });

  it('porównywalność między buildami: ta sama krzywa zapisana co 0,05 s i co 0,2 s', () => {
    const curve = (time: number): number[] => [Math.cos(time), Math.sin(2 * time), 0];
    const record = (dt: number) => {
      const times = Array.from({ length: Math.round(8 / dt) + 1 }, (_, k) => k * dt);
      return { times, positions: times.map(curve) };
    };
    const dense = record(0.05);
    const sparse = record(0.2);
    const rawDense = trackSummaryAtStep(dense.times, dense.positions, 0.05).pathLength;
    const rawSparse = trackSummaryAtStep(sparse.times, sparse.positions, 0.2).pathLength;
    const commonDense = trackSummaryAtStep(dense.times, dense.positions, 0.4).pathLength;
    const commonSparse = trackSummaryAtStep(sparse.times, sparse.positions, 0.4).pathLength;
    expect(Math.abs(commonDense - commonSparse) / commonDense).toBeLessThan(Math.abs(rawDense - rawSparse) / rawDense / 3);
  });

  it('Fréchet i DTW (wzorce numpy)', () => {
    const s = fx.similarity;
    close(discreteFrechet(s.a, s.b), s.frechet);
    const d = dynamicTimeWarping(s.a, s.b);
    close(d.distance, s.dtw);
    expect(d.pathLength).toBe(s.dtwPath);
    close(discreteFrechet(s.a, s.a), 0);
    close(dynamicTimeWarping(s.a, s.a).distance, 0);
    expect(discreteFrechet([], s.a)).toBeNaN();
    // trasa przebyta wstecz jest daleka dla Frécheta
    const line = [[0, 0], [1, 0], [2, 0], [3, 0]];
    close(discreteFrechet(line, [...line].reverse()), 3);
  });
});

describe('przepływy między strefami', () => {
  const sessions = [
    { times: [0, 1, 2, 3, 4, 5], zones: ['hol', 'hol', 'tunel', 'tunel', 'arena', 'arena'], end: 7 },
    { times: [0, 2, 3, 6], zones: ['tunel', null, 'tunel', 'hol'], end: 9 },
  ];
  const visits = sessions.map((s) => zoneVisitsFromSamples(s.times, s.zones, s.end));

  it('wizyty z cenzurowaniem', () => {
    expect(visits[0]).toEqual([
      { zone: 'hol', enter: 0, exit: 2, duration: 2, censored: false },
      { zone: 'tunel', enter: 2, exit: 4, duration: 2, censored: false },
      { zone: 'arena', enter: 4, exit: 7, duration: 3, censored: true },
    ]);
    expect(visits[1].map((v) => v.zone)).toEqual(['tunel', 'tunel', 'hol']);
    expect(visits[1][0].duration).toBe(2);
    expect(zoneVisitsFromSamples([], [], 5)).toEqual([]);
  });

  it('tabela przejść', () => {
    const t = transitionTable(visits.map((v) => v.map((x) => x.zone)), ['hol', 'tunel', 'arena']);
    expect(t.counts).toEqual([[0, 1, 0], [1, 1, 1], [0, 0, 0]]);
    close(t.proportions[1][2], 1 / 3);
    expect(t.proportions[2][0]).toBeNaN();
    expect(t.endings).toEqual([1, 0, 1]);
    expect(t.starts).toEqual([1, 1, 0]);
  });

  it('czas w strefie z cenzurowaniem', () => {
    const d = dwellTimeData(visits, 'hol');
    expect(Array.from(d.times)).toEqual([2, 3]);
    expect(Array.from(d.events)).toEqual([1, 0]);
    const s = dwellTimeSummary(visits, 'tunel');
    expect(s.visits).toBe(3);
    expect(s.censored).toBe(0);
    close(s.median, 2);
    const empty = dwellTimeSummary(visits, 'brak');
    expect(empty.median).toBeNaN();
    // urwane wizyty: naiwna mediana zaniżona względem KM
    const many = [Array.from({ length: 10 }, (_, i) => ({ zone: 'a', enter: 0, exit: 0, duration: i + 1, censored: i % 2 === 0 }))];
    const m = dwellTimeSummary(many, 'a');
    expect(m.median).toBeGreaterThan(m.naiveMedian);
  });
});
