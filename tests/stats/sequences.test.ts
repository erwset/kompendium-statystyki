import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  FIRST_PRIMES,
  SOBOL_TABLE,
  cellCounts,
  centeredL2Discrepancy,
  haltonPoint,
  haltonSequence,
  jitteredGrid,
  l2StarDiscrepancy,
  localDiscrepancy,
  minPairDistance,
  nearestNeighborDistances,
  poissonDisk,
  radicalInverse,
  radicalInverseDigits,
  randomPoints,
  regularGrid,
  runningEstimate,
  scalePoints,
  sobolDirectionNumbers,
  sobolPoint,
  sobolSequence,
  starDiscrepancyGrid,
  type Point,
} from '../../src/stats/sequences';
import fixtures from '../fixtures/generators.json';

const F = fixtures.sequences;

function expectPointsClose(actual: Point[], expected: number[][], tol = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) {
    for (let d = 0; d < expected[i].length; d++) expect(Math.abs(actual[i][d] - expected[i][d])).toBeLessThanOrEqual(tol);
  }
}

describe('Halton', () => {
  it('radicalInverse: przykłady z komentarza i brzegi', () => {
    expect(radicalInverse(0, 2)).toBe(0);
    expect(radicalInverse(1, 2)).toBe(0.5);
    expect(radicalInverse(6, 2)).toBe(0.375);
    expect(radicalInverse(1, 3)).toBeCloseTo(1 / 3, 15);
    expect(radicalInverse(5, 3)).toBeCloseTo(2 / 3 + 1 / 9, 15); // 5 = 12 trójkowo → 0,21
    expect(() => radicalInverse(-1, 2)).toThrow();
    expect(() => radicalInverse(1.5, 2)).toThrow();
    expect(() => radicalInverse(3, 1)).toThrow();
  });

  it('radicalInverseDigits: składniki sumują się do wartości', () => {
    const r = radicalInverseDigits(6, 2);
    expect(r.digits).toEqual([0, 1, 1]);
    expect(r.weights).toEqual([0.5, 0.25, 0.125]);
    expect(r.terms.reduce((a, b) => a + b, 0)).toBe(r.value);
    expect(radicalInverseDigits(0, 5).digits).toEqual([]);
  });

  it('64 punkty w 5 wymiarach zgodne ze scipy.stats.qmc.Halton(scramble=False)', () => {
    expect(F.halton.bases).toEqual(FIRST_PRIMES.slice(0, 5));
    expectPointsClose(haltonSequence(64, F.halton.bases), F.halton.points);
  });

  it('dalekie numery zgodne ze scipy (fast_forward)', () => {
    for (const { index, point } of F.halton_far) expectPointsClose([haltonPoint(index, F.halton.bases)], [point]);
  });

  it('start przesuwa ciąg; count = 0 daje pustą listę', () => {
    expect(haltonSequence(3, [2, 3], 1)).toEqual(haltonSequence(4, [2, 3]).slice(1));
    expect(haltonSequence(0)).toEqual([]);
  });

  it('własność: pierwsze 2^k punktów bazy 2 trafia po jednym do każdego z 2^k przedziałów', () => {
    const xs = haltonSequence(16, [2]).map((p) => Math.floor(p[0] * 16)).sort((a, b) => a - b);
    expect(xs).toEqual(Array.from({ length: 16 }, (_, i) => i));
  });
});

describe('Sobol', () => {
  it('tabela ma 10 wymiarów, startowe m nieparzyste i mniejsze od 2^k', () => {
    expect(SOBOL_TABLE.length).toBe(10);
    for (const row of SOBOL_TABLE) {
      expect(row.initial.length).toBe(row.degree);
      row.initial.forEach((m, k) => {
        expect(m % 2).toBe(1);
        expect(m).toBeLessThan(2 ** (k + 1));
      });
    }
  });

  it('liczby kierunkowe wymiaru 1 to kolejne potęgi dwójki', () => {
    const v = sobolDirectionNumbers(1);
    expect(v[0]).toBe(2 ** 31);
    expect(v[31]).toBe(1);
    expect(() => sobolDirectionNumbers(11)).toThrow();
    expect(() => sobolDirectionNumbers(0)).toThrow();
  });

  it('256 punktów w 10 wymiarach zgodne ze scipy.stats.qmc.Sobol(scramble=False)', () => {
    expectPointsClose(sobolSequence(256, F.sobol.dims), F.sobol.points, 0);
  });

  it('sobolPoint (kod Graya) daje to samo co sobolSequence i scipy dla dalekich numerów', () => {
    const seq = sobolSequence(300, 3);
    for (const i of [0, 1, 2, 7, 128, 299]) expect(sobolPoint(i, 3)).toEqual(seq[i]);
    for (const { index, point } of F.sobol_far) expectPointsClose([sobolPoint(index, 10)], [point], 0);
    expect(() => sobolPoint(-1)).toThrow();
  });

  it('własność: 2^k punktów 2D to sieć (0, k, 2) — każde pudełko dwójkowe o polu 1/2^k ma jeden punkt', () => {
    const pts = sobolSequence(64, 2);
    for (const [a, b] of [[1, 64], [8, 8], [64, 1], [2, 32]]) {
      const seen = new Set(pts.map((p) => `${Math.floor(p[0] * a)},${Math.floor(p[1] * b)}`));
      expect(seen.size).toBe(64);
    }
  });
});

describe('rozbieżność — zgodność ze scipy.stats.qmc.discrepancy', () => {
  for (const [name, set] of Object.entries(F.discrepancy)) {
    it(`${name}: L2-star i CD`, () => {
      expect(l2StarDiscrepancy(set.points)).toBeCloseTo(set['L2-star'], 12);
      expect(centeredL2Discrepancy(set.points)).toBeCloseTo(set.CD, 12);
    });
  }

  it('puste dane → NaN; jeden punkt daje skończoną wartość', () => {
    expect(l2StarDiscrepancy([])).toBeNaN();
    expect(centeredL2Discrepancy([])).toBeNaN();
    expect(starDiscrepancyGrid([]).value).toBeNaN();
    expect(Number.isFinite(l2StarDiscrepancy([[0.5, 0.5]]))).toBe(true);
  });

  it('własność: Sobol i Halton mają mniejszą rozbieżność niż punkty losowe', () => {
    const rnd = randomPoints(256, 2, new Rng(5));
    const r = l2StarDiscrepancy(rnd);
    expect(l2StarDiscrepancy(sobolSequence(256, 2))).toBeLessThan(r);
    expect(l2StarDiscrepancy(haltonSequence(256))).toBeLessThan(r);
    expect(starDiscrepancyGrid(sobolSequence(256, 2), 32).value).toBeLessThan(starDiscrepancyGrid(rnd, 32).value);
  });

  it('localDiscrepancy: ręczny przykład i starDiscrepancyGrid zgodny z bezpośrednim przeglądem rogów', () => {
    const pts = [[0.1, 0.2], [0.5, 0.7], [0.9, 0.4]];
    expect(localDiscrepancy(pts, [0.6, 0.8])).toBeCloseTo(2 / 3 - 0.48, 15);
    const steps = 10;
    let brute = 0;
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) brute = Math.max(brute, Math.abs(localDiscrepancy(pts, [i / steps, j / steps])));
    const grid = starDiscrepancyGrid(pts, steps);
    expect(grid.value).toBeCloseTo(brute, 12);
    expect(Math.abs(localDiscrepancy(pts, grid.worstCorner))).toBeCloseTo(grid.value, 12);
  });

  it('starDiscrepancyGrid w 3D zgodny z bezpośrednim przeglądem', () => {
    const pts = randomPoints(30, 3, new Rng(8));
    const steps = 6;
    let brute = 0;
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps; j++)
        for (let k = 0; k <= steps; k++) brute = Math.max(brute, Math.abs(localDiscrepancy(pts, [i / steps, j / steps, k / steps])));
    expect(starDiscrepancyGrid(pts, steps).value).toBeCloseTo(brute, 12);
  });
});

describe('siatki i drganie', () => {
  it('regularGrid: środki kratek, pierwsza oś najszybciej', () => {
    expect(regularGrid([2, 2])).toEqual([[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]);
    expect(regularGrid([1])).toEqual([[0.5]]);
    expect(() => regularGrid([0, 2])).toThrow();
  });

  it('jitteredGrid: dokładnie jeden punkt w każdej kratce (2D i 3D), powtarzalny dla ziarna', () => {
    const pts = jitteredGrid([8, 8], new Rng(1));
    const cc = cellCounts(pts, [8, 8]);
    expect(cc.empty).toBe(0);
    expect(cc.coefficientOfVariation).toBe(0);
    const pts3 = jitteredGrid([4, 3, 5], new Rng(2));
    expect(pts3.length).toBe(60);
    expect(cellCounts(pts3, [4, 3, 5]).coefficientOfVariation).toBe(0);
    expect(jitteredGrid([8, 8], new Rng(1))).toEqual(pts);
  });

  it('randomPoints: w kostce, średnia ok. 0,5', () => {
    const pts = randomPoints(20000, 3, new Rng(3));
    for (let d = 0; d < 3; d++) {
      const mean = pts.reduce((a, p) => a + p[d], 0) / pts.length;
      expect(Math.abs(mean - 0.5)).toBeLessThan(4 * Math.sqrt(1 / 12 / 20000));
    }
    expect(pts.every((p) => p.every((v) => v >= 0 && v < 1))).toBe(true);
  });

  it('cellCounts: ręczny przykład z pustymi kratkami', () => {
    const r = cellCounts([[0.1, 0.1], [0.2, 0.2], [0.9, 0.1]], [2, 2]);
    expect(Array.from(r.counts)).toEqual([2, 1, 0, 0]);
    expect(r.mean).toBe(0.75);
    expect(r.empty).toBe(2);
    expect(r.coefficientOfVariation).toBeCloseTo(Math.sqrt((1.5625 + 0.0625 + 0.5625 * 2) / 4) / 0.75, 14);
  });

  it('scalePoints: przeniesienie do prostopadłościanu', () => {
    expect(scalePoints([[0, 0.5], [0.25, 1]], [10, -2], [20, 2])).toEqual([[10, 0], [12.5, 2]]);
  });
});

describe('dysk Poissona (Bridson)', () => {
  it('2D: żadne dwa punkty bliżej niż promień, wszystkie w obszarze, gęste pokrycie', () => {
    const res = poissonDisk({ size: [1, 1], radius: 0.05 }, new Rng(11));
    expect(minPairDistance(res.points)).toBeGreaterThanOrEqual(0.05);
    expect(res.points.every((p) => p[0] >= 0 && p[0] < 1 && p[1] >= 0 && p[1] < 1)).toBe(true);
    // gęstość maksymalnego upakowania dla dysku Poissona to ok. 0,6–0,7 / r²
    expect(res.points.length).toBeGreaterThan(0.5 / 0.05 ** 2 * 0.6);
    expect(res.candidates).toBeGreaterThan(res.rejected);
    // nasycenie: żadna kratka 0,1 × 0,1 nie jest pusta (dziura większa niż 2r niemożliwa)
    expect(cellCounts(res.points, [10, 10]).empty).toBe(0);
  });

  it('3D: odstęp zachowany, prostopadłościan niesześcienny, powtarzalny dla ziarna', () => {
    const opts = { size: [2, 1, 1], radius: 0.15 };
    const res = poissonDisk(opts, new Rng(4));
    expect(res.points[0].length).toBe(3);
    expect(minPairDistance(res.points)).toBeGreaterThanOrEqual(0.15);
    expect(res.points.every((p) => p[0] < 2 && p[1] < 1 && p[2] < 1)).toBe(true);
    expect(res.points.length).toBeGreaterThan(300);
    expect(poissonDisk(opts, new Rng(4)).points).toEqual(res.points);
  });

  it('brzegi: maxPoints, promień większy niż obszar, błędne argumenty', () => {
    expect(poissonDisk({ size: [1, 1], radius: 0.01, maxPoints: 10 }, new Rng(1)).points.length).toBe(10);
    expect(poissonDisk({ size: [1, 1], radius: 5 }, new Rng(1)).points.length).toBe(1);
    expect(() => poissonDisk({ size: [1], radius: 0.1 }, new Rng(1))).toThrow();
    expect(() => poissonDisk({ size: [1, 1], radius: 0 }, new Rng(1))).toThrow();
  });

  it('szum niebieski: najmniejszy odstęp dysku Poissona większy niż przy losowaniu i drganiu', () => {
    const pd = poissonDisk({ size: [1, 1], radius: 0.06 }, new Rng(9)).points;
    const rnd = randomPoints(pd.length, 2, new Rng(9));
    expect(minPairDistance(pd)).toBeGreaterThan(minPairDistance(rnd));
  });
});

describe('odległości i Monte Carlo', () => {
  it('nearestNeighborDistances: ręczny przykład; jeden punkt → Infinity', () => {
    const d = nearestNeighborDistances([[0, 0], [3, 4], [3, 5]]);
    expect(Array.from(d)).toEqual([5, 1, 1]);
    expect(Array.from(nearestNeighborDistances([[1, 1]]))).toEqual([Infinity]);
    expect(minPairDistance([])).toBe(Infinity);
  });

  it('runningEstimate: średnie narastające; Sobol szacuje pole ćwiartki koła lepiej niż losowanie', () => {
    expect(Array.from(runningEstimate([[1], [3], [5]], (p) => p[0]))).toEqual([1, 2, 3]);
    const inQuarter = (p: Point): number => (p[0] * p[0] + p[1] * p[1] < 1 ? 1 : 0);
    const n = 4096;
    const sob = runningEstimate(sobolSequence(n, 2), inQuarter)[n - 1];
    const rnd = runningEstimate(randomPoints(n, 2, new Rng(21)), inQuarter)[n - 1];
    expect(Math.abs(sob - Math.PI / 4)).toBeLessThan(0.002);
    expect(Math.abs(rnd - Math.PI / 4)).toBeLessThan(4 * Math.sqrt(0.17 / n));
  });
});

describe('wydajność', () => {
  it('czasy typowych wywołań', () => {
    const times: Record<string, number> = {};
    let t0 = performance.now();
    sobolSequence(100_000, 3);
    times['sobol 1e5×3'] = Math.round(performance.now() - t0);
    t0 = performance.now();
    haltonSequence(100_000, [2, 3, 5]);
    times['halton 1e5×3'] = Math.round(performance.now() - t0);
    t0 = performance.now();
    const pd = poissonDisk({ size: [1, 1], radius: 0.01 }, new Rng(1));
    times[`poisson 2D (${pd.points.length} pkt)`] = Math.round(performance.now() - t0);
    t0 = performance.now();
    const pd3 = poissonDisk({ size: [1, 1, 1], radius: 0.05 }, new Rng(1));
    times[`poisson 3D (${pd3.points.length} pkt)`] = Math.round(performance.now() - t0);
    t0 = performance.now();
    l2StarDiscrepancy(sobolSequence(1024, 2));
    times['L2-star n=1024'] = Math.round(performance.now() - t0);
    console.info('czasy [ms]:', JSON.stringify(times));
    expect(Object.values(times).every((t) => t < 2000)).toBe(true);
  });
});
