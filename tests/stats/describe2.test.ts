import { describe, expect, it } from 'vitest';
import {
  applyTransform,
  boxplotStats,
  centroid,
  covariance,
  covarianceMatrix,
  crossTable,
  cyclicMeans,
  deviations,
  ecdf,
  ecdfAtSorted,
  exponentialSmoothing,
  freedmanDiaconisWidth,
  gaussianKernel,
  geometricMean,
  groupMeans,
  histogram,
  histogramBinsByRule,
  invertTransform,
  iqr,
  kde1d,
  kdeNd,
  kendallTauB,
  kurtosis,
  logTransform,
  mad,
  MAD_TO_SD,
  madNormal,
  mean,
  meanOfGroupMeans,
  median,
  movingAverage,
  normalReferenceBandwidth,
  pearson,
  plottingPositions,
  pointsFromFlat,
  qqTheoretical,
  qqTwoSamples,
  quantileFromEcdf,
  quartiles,
  range,
  rankTransform,
  ranks,
  robustZScores,
  runningMean,
  sd,
  sdPopulation,
  sdSample,
  silvermanBandwidth,
  skewness,
  sortedCopy,
  spearman,
  spreadEllipsoid,
  sqrtTransform,
  standardize,
  sturgesBins,
  sum,
  symmetricEigen,
  timeBinMeans,
  timeWindowMean,
  trimmedMean,
  unstandardize,
  variance,
  variancePopulation,
  varianceSample,
  voxelCounts,
  weightedMean,
  winsorize,
  winsorizedMean,
  zScores,
} from '../../src/stats/describe';
import { Rng } from '../../src/stats/rng';
import fixtureJson from '../fixtures/describe2.json';

// ───────────────────────────── wczytanie wzorców ─────────────────────────────

/** JSON nie zna NaN i nieskończoności — w pliku są zapisane jako napisy. */
type Num = number | string;
function num(v: Num | null): number {
  if (v === null) return NaN;
  if (typeof v === 'number') return v;
  if (v === 'NaN') return NaN;
  if (v === 'Infinity') return Infinity;
  if (v === '-Infinity') return -Infinity;
  throw new Error(`nieznana wartość ${v}`);
}
const nums = (a: Num[]): number[] => a.map(num);

interface OneD {
  values: number[];
  range: number; q1: number; median: number; q3: number; iqr: number; mad: number; mad_normal: number;
  zscores_ddof0: Num[]; zscores_ddof1: Num[]; robust_z: Num[];
  trimmed: Array<{ p: number; value: number }>;
  winsorized: Array<{ p: number; values: number[]; mean: number }>;
  skew: number; skew_adjusted: number;
  kurtosis_excess: number; kurtosis_excess_adjusted: number; kurtosis_pearson: number; kurtosis_pearson_adjusted: number;
  boxplot: Array<{ whis: number; q1: number; median: number; q3: number; iqr: number; whiskerLow: number; whiskerHigh: number; outliers: number[] }>;
  ranks: number[]; ecdf_values: number[]; ecdf_probabilities: number[];
  inverted_cdf: Array<{ p: number; value: number }>;
  sturges_bins: number; fd_bins: number; fd_width: number; silverman_r: number; normal_reference: number;
  geometric_mean: number | null;
  kde: Array<{ h: number; at: number[]; density: number[] }>;
}
interface Pair {
  x: number[]; y: number[]; cov_ddof1: number; cov_ddof0: number; pearson: number; spearman: number; kendall_b: number;
  weighted_mean_x_by_y: number;
}
interface Cloud {
  points: number[][]; centroid: number[]; cov_ddof1: number[][]; cov_ddof0: number[][]; eigenvalues: number[]; eigenvectors: number[][];
}
interface Fixture {
  one_d: Record<string, OneD>;
  pairs: Record<string, Pair>;
  qq: {
    two_samples: Array<{ name: string; a: number[]; b: number[]; x: number[]; y: number[] }>;
    plotting_positions: Array<{ n: number; a: number; positions: number[] }>;
    theoretical_exponential: { values: number[]; rate: number; x: number[]; y: number[] };
  };
  categories: {
    cross: {
      rows: string[]; columns: string[]; row_labels: string[]; column_labels: string[];
      counts: number[][]; share_of_total: number[][]; share_of_row: number[][]; share_of_column: number[][];
    };
    groups: {
      values: number[]; groups: string[]; labels: string[]; counts: number[]; sums: number[]; means: number[];
      mean_per_sample: number; mean_of_means: number; weights: number[]; weighted_mean: number;
    };
  };
  time: {
    series: number[];
    moving: Array<{ window: number; trailing: Num[]; centered: Num[] }>;
    ewm: Array<{ alpha: number; values: number[] }>;
    times: number[]; values: number[];
    windows: Array<{ window: number; means: number[] }>;
    hours: number[]; load: number[];
    bins_6h: Array<{ start: number; count: number; mean: Num }>;
    cyclic_24: Array<{ count: number; mean: Num }>;
  };
  spatial: {
    cloud2d: Cloud; cloud3d: Cloud; flat3d: Cloud;
    matrices: Array<{ name: string; matrix: number[][]; eigenvalues: number[]; eigenvectors: number[][] }>;
    voxels: Array<{ size: number | number[]; offset: number | number[]; cells: Array<{ index: number[]; count: number }> }>;
    kde_nd: Array<{ points: 'cloud2d' | 'cloud3d'; h: number | number[]; at: number[][]; density: number[] }>;
    kde_scipy_check: { points: number[][]; h: number; at: number[][]; density_scipy: number[] };
    normal_reference_3d: number[];
  };
  transforms: { reference: number[]; queries: number[]; forward: number[]; rank_queries: number[]; inverse: number[]; ranks: number[] };
}
const fx = fixtureJson as unknown as Fixture;

/** Zgodność z dokładnością do błędu zaokrągleń; NaN i nieskończoności muszą się zgadzać dokładnie. */
function expectClose(actual: number, expected: number, rel = 1e-12, abs = 0): void {
  if (Number.isNaN(expected) || !Number.isFinite(expected)) {
    if (!Object.is(actual, expected) && !(Number.isNaN(actual) && Number.isNaN(expected))) {
      expect.fail(`oczekiwano ${expected}, dostałem ${actual}`);
    }
    return;
  }
  const tolerance = Math.max(abs, rel * Math.max(1, Math.abs(expected)));
  if (!(Math.abs(actual - expected) <= tolerance)) expect.fail(`oczekiwano ${expected}, dostałem ${actual} (tolerancja ${tolerance})`);
}
function expectAllClose(actual: ArrayLike<number>, expected: ArrayLike<number>, rel = 1e-12, abs = 0): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) expectClose(actual[i], expected[i], rel, abs);
}

// ───────────────────────────── jedna zmienna ─────────────────────────────

describe('describe2 — jedna zmienna, zgodność ze scipy/numpy/matplotlib', () => {
  for (const [name, d] of Object.entries(fx.one_d)) {
    describe(name, () => {
      const xs = d.values;

      it('rozstęp, kwartyle, IQR, wariancje i odchylenia przez n i n − 1', () => {
        expectClose(range(xs), d.range);
        const q = quartiles(xs);
        expectClose(q.q1, d.q1);
        expectClose(q.median, d.median);
        expectClose(q.q3, d.q3);
        expectClose(iqr(xs), d.iqr);
        expect(variancePopulation(xs)).toBe(variance(xs, 0));
        expect(varianceSample(xs)).toBe(variance(xs, 1));
        expect(sdPopulation(xs)).toBe(sd(xs, 0));
        expect(sdSample(xs)).toBe(sd(xs, 1));
      });

      it('MAD, wyniki z, odporne wyniki z', () => {
        expectClose(mad(xs), d.mad);
        expectClose(madNormal(xs), d.mad_normal);
        expectAllClose(zScores(xs, 0), nums(d.zscores_ddof0), 1e-11);
        expectAllClose(zScores(xs), nums(d.zscores_ddof1), 1e-11);
        expectAllClose(robustZScores(xs), nums(d.robust_z), 1e-11);
      });

      it('średnia ucinana i winsoryzowana, średnia geometryczna', () => {
        for (const t of d.trimmed) expectClose(trimmedMean(xs, t.p), t.value);
        for (const w of d.winsorized) {
          expectAllClose(winsorize(xs, w.p), w.values);
          expectClose(winsorizedMean(xs, w.p), w.mean);
        }
        if (d.geometric_mean === null) expect(Number.isNaN(geometricMean(xs)) || geometricMean(xs) === 0).toBe(true);
        else expectClose(geometricMean(xs), d.geometric_mean, 1e-12);
      });

      it('skośność i kurtoza we wszystkich konwencjach scipy', () => {
        expectClose(skewness(xs), d.skew, 1e-10);
        expectClose(skewness(xs, { adjusted: true }), d.skew_adjusted, 1e-10);
        expectClose(kurtosis(xs), d.kurtosis_excess, 1e-10);
        expectClose(kurtosis(xs, { adjusted: true }), d.kurtosis_excess_adjusted, 1e-10);
        expectClose(kurtosis(xs, { excess: false }), d.kurtosis_pearson, 1e-10);
        expectClose(kurtosis(xs, { excess: false, adjusted: true }), d.kurtosis_pearson_adjusted, 1e-10);
      });

      it('wykres pudełkowy jak matplotlib.cbook.boxplot_stats', () => {
        for (const b of d.boxplot) {
          const got = boxplotStats(xs, b.whis);
          expectClose(got.q1, b.q1);
          expectClose(got.median, b.median);
          expectClose(got.q3, b.q3);
          expectClose(got.iqr, b.iqr);
          expectClose(got.whiskerLow, b.whiskerLow);
          expectClose(got.whiskerHigh, b.whiskerHigh);
          expect(Array.from(got.outliers)).toEqual(b.outliers);
          // numery wartości odstających wskazują właśnie te wartości
          expect(Array.from(got.outlierIndices, (i) => xs[i]).sort((p, q) => p - q)).toEqual(b.outliers);
        }
      });

      it('rangi, dystrybuanta empiryczna, kwantyl ze schodków', () => {
        expectAllClose(ranks(xs), d.ranks);
        const e = ecdf(xs);
        expectAllClose(e.values, d.ecdf_values);
        expectAllClose(e.probabilities, d.ecdf_probabilities);
        for (const q of d.inverted_cdf) expect(quantileFromEcdf(xs, q.p)).toBe(q.value);
      });

      it('reguły koszyków histogramu (jak numpy.histogram_bin_edges)', () => {
        expect(histogramBinsByRule(xs, 'sturges').bins).toBe(d.sturges_bins);
        expect(histogramBinsByRule(xs, 'fd').bins).toBe(d.fd_bins);
        expectClose(freedmanDiaconisWidth(xs), d.fd_width);
        expect(sturgesBins(xs.length)).toBe(d.sturges_bins);
      });

      it('szerokość wygładzania i gęstość jądrowa 1D (scipy.stats.gaussian_kde)', () => {
        expectClose(silvermanBandwidth(xs), d.silverman_r);
        expectClose(normalReferenceBandwidth(xs)[0], d.normal_reference);
        for (const k of d.kde) expectAllClose(kde1d(xs, k.h, k.at), k.density, 1e-10, 1e-16);
      });
    });
  }
});

// ───────────────────────────── dwie zmienne ─────────────────────────────

describe('describe2 — dwie zmienne', () => {
  for (const [name, p] of Object.entries(fx.pairs)) {
    it(`${name}: kowariancja, Pearson, Spearman, Kendall tau-b, średnia ważona`, () => {
      expectClose(covariance(p.x, p.y), p.cov_ddof1, 1e-12);
      expectClose(covariance(p.x, p.y, 0), p.cov_ddof0, 1e-12);
      expectClose(pearson(p.x, p.y), p.pearson, 1e-12);
      expectClose(spearman(p.x, p.y), p.spearman, 1e-12);
      expectClose(kendallTauB(p.x, p.y), p.kendall_b, 1e-12);
      expectClose(weightedMean(p.x, p.y.map(Math.abs)), p.weighted_mean_x_by_y, 1e-12);
    });
  }

  it('Anscombe: ta sama korelacja, różne kształty', () => {
    expectClose(pearson(fx.pairs.anscombe_1.x, fx.pairs.anscombe_1.y), pearson(fx.pairs.anscombe_4.x, fx.pairs.anscombe_4.y), 1e-3);
  });

  it('własności: zamiana kolejności, symetria, zależność stale rosnąca', () => {
    const x = [1, 2, 3, 4, 5, 6, 7, 8];
    const curved = x.map((v) => Math.exp(v));
    expect(spearman(x, curved)).toBeCloseTo(1, 12);
    expect(kendallTauB(x, curved)).toBe(1);
    expect(pearson(x, curved)).toBeLessThan(0.9); // Pearson zaniża zależność krzywą
    expect(kendallTauB(x, [...curved].reverse())).toBe(-1);
    expect(covariance(x, curved)).toBeCloseTo(covariance(curved, x), 10);
    expect(pearson(x, x)).toBe(1);
  });

  it('przypadki brzegowe: stała kolumna, za mało danych, różne długości', () => {
    expect(pearson([1, 2, 3], [5, 5, 5])).toBeNaN();
    expect(spearman([1, 2, 3], [5, 5, 5])).toBeNaN();
    expect(kendallTauB([1, 1, 1], [1, 2, 3])).toBeNaN();
    expect(pearson([1], [2])).toBeNaN();
    expect(covariance([1], [2])).toBeNaN();
    expect(covariance([1], [2], 0)).toBe(0);
    expect(() => pearson([1, 2], [1])).toThrow();
    expect(weightedMean([1, 2], [0, 0])).toBeNaN();
  });
});

describe('describe2 — rangi', () => {
  it('remisy dostają średnią z miejsc; suma rang = n(n + 1)/2', () => {
    expect(Array.from(ranks([10, 20, 20, 30]))).toEqual([1, 2.5, 2.5, 4]);
    expect(Array.from(ranks([5, 5, 5]))).toEqual([2, 2, 2]);
    expect(ranks([]).length).toBe(0);
    expectAllClose(ranks(fx.transforms.reference), fx.transforms.ranks);
    const rng = new Rng(3);
    const xs = Array.from({ length: 200 }, () => rng.int(0, 20));
    expect(sum(ranks(xs))).toBe((200 * 201) / 2);
  });
});

// ───────────────────────────── kwantyl–kwantyl ─────────────────────────────

describe('describe2 — kwantyl–kwantyl', () => {
  for (const c of fx.qq.two_samples) {
    it(`dwa zbiory (${c.name}) jak qqplot w R`, () => {
      const got = qqTwoSamples(c.a, c.b);
      expectAllClose(got.x, c.x);
      expectAllClose(got.y, c.y);
    });
  }

  it('pozycje wykresu jak scipy.stats.mstats.plotting_positions', () => {
    for (const p of fx.qq.plotting_positions) expectAllClose(plottingPositions(p.n, p.a), p.positions, 1e-14);
  });

  it('dane kontra rozkład wykładniczy', () => {
    const t = fx.qq.theoretical_exponential;
    const got = qqTheoretical(t.values, (p) => -Math.log1p(-p) / t.rate);
    expectAllClose(got.x, t.x, 1e-12);
    expectAllClose(got.y, t.y);
  });

  it('puste zbiory dają puste pary', () => {
    expect(qqTwoSamples([], [1, 2]).x.length).toBe(0);
  });
});

// ───────────────────────────── kategorie i grupy ─────────────────────────────

describe('describe2 — tabela krzyżowa i średnie grup', () => {
  const c = fx.categories.cross;
  it('jak pandas.crosstab (normalize all / index / columns)', () => {
    const t = crossTable(c.rows, c.columns, { rowLabels: c.row_labels, columnLabels: c.column_labels });
    expect(t.counts).toEqual(c.counts);
    t.shareOfTotal.forEach((row, i) => expectAllClose(row, c.share_of_total[i]));
    t.shareOfRow.forEach((row, i) => expectAllClose(row, c.share_of_row[i]));
    t.shareOfColumn.forEach((row, i) => expectAllClose(row, c.share_of_column[i]));
    expect(t.total).toBe(c.rows.length);
    expect(sum(t.rowTotals)).toBe(t.total);
    expect(sum(t.columnTotals)).toBe(t.total);
  });

  it('domyślnie etykiety w kolejności pierwszego wystąpienia; wartość spoza listy zgłasza błąd', () => {
    const t = crossTable(['b', 'a', 'b', 'c'], [1, 1, 2, 2]);
    expect(t.rowLabels).toEqual(['b', 'a', 'c']);
    expect(t.columnLabels).toEqual([1, 2]);
    expect(t.counts).toEqual([[1, 1], [1, 0], [0, 1]]);
    expect(() => crossTable(['x'], ['y'], { rowLabels: ['z'] })).toThrow();
    // pusta kolumna przy podanej liście → odsetek z kolumny NaN
    const empty = crossTable(['a'], ['y'], { columnLabels: ['y', 'n'] });
    expect(empty.shareOfColumn[0][1]).toBeNaN();
  });

  const g = fx.categories.groups;
  it('średnie w grupach, średnia po próbkach kontra średnia ze średnich, średnia ważona', () => {
    const got = groupMeans(g.values, g.groups);
    expect(got.labels).toEqual(g.labels);
    expect(got.counts).toEqual(g.counts);
    expectAllClose(got.sums, g.sums, 1e-12);
    expectAllClose(got.means, g.means, 1e-12);
    expectClose(mean(g.values), g.mean_per_sample);
    expectClose(meanOfGroupMeans(g.values, g.groups), g.mean_of_means, 1e-12);
    expectClose(weightedMean(g.values, g.weights), g.weighted_mean, 1e-12);
    // średnia po próbkach = średnia średnich grup ważona liczebnościami
    expectClose(weightedMean(got.means, got.counts), mean(g.values), 1e-12);
    expect(meanOfGroupMeans([], [])).toBeNaN();
  });
});

// ───────────────────────────── czas ─────────────────────────────

describe('describe2 — szeregi w czasie', () => {
  const t = fx.time;
  it('średnia krocząca jak pandas rolling (końcowa i wyśrodkowana)', () => {
    for (const m of t.moving) {
      expectAllClose(movingAverage(t.series, m.window), nums(m.trailing), 1e-11);
      expectAllClose(movingAverage(t.series, m.window, 'centered'), nums(m.centered), 1e-11);
    }
    expect(Array.from(movingAverage([1, 2, 3], 1))).toEqual([1, 2, 3]);
    expect(() => movingAverage([1], 0)).toThrow();
  });

  it('wygładzanie wykładnicze jak pandas ewm(adjust=False)', () => {
    for (const e of t.ewm) expectAllClose(exponentialSmoothing(t.series, e.alpha), e.values, 1e-12);
    expect(() => exponentialSmoothing([1], 0)).toThrow();
  });

  it('średnia w oknie czasowym (nierówne odstępy, powtórzony czas) jak pandas rolling("2s")', () => {
    for (const w of t.windows) expectAllClose(timeWindowMean(t.times, t.values, w.window), w.means, 1e-11);
    // okno dłuższe niż cały szereg = średnia narastająco
    expectAllClose(timeWindowMean(t.times, t.values, 1e9), runningMean(t.values), 1e-11);
    expect(() => timeWindowMean([2, 1], [0, 0], 1)).toThrow();
  });

  it('średnie w przedziałach czasu i w rytmie dobowym', () => {
    const b = timeBinMeans(t.hours, t.load, 6);
    expect(b.starts.length).toBe(t.bins_6h.length);
    t.bins_6h.forEach((bin, i) => {
      expectClose(b.starts[i], bin.start);
      expect(b.counts[i]).toBe(bin.count);
      expectClose(b.means[i], num(bin.mean), 1e-12);
    });
    const c = cyclicMeans(t.hours, t.load, 24, 24);
    t.cyclic_24.forEach((part, k) => {
      expect(c.counts[k]).toBe(part.count);
      expectClose(c.means[k], num(part.mean), 1e-12);
    });
    expect(sum(c.counts)).toBe(t.hours.length);
    // ujemne czasy też trafiają do właściwej fazy
    expect(Array.from(cyclicMeans([-1, 23], [5, 7], 24, 24).counts)[23]).toBe(2);
    expect(timeBinMeans([], [], 1).starts.length).toBe(0);
  });
});

// ───────────────────────────── przestrzeń ─────────────────────────────

/** Iloczyn skalarny: dla wektorów jednostkowych ±1 znaczy „ten sam kierunek". */
function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

describe('describe2 — chmury punktów, wartości własne, woksele', () => {
  for (const name of ['cloud2d', 'cloud3d', 'flat3d'] as const) {
    const c = fx.spatial[name];
    it(`${name}: środek ciężkości, macierz kowariancji, osie elipsoidy`, () => {
      expectAllClose(centroid(c.points), c.centroid, 1e-12);
      covarianceMatrix(c.points).forEach((row, i) => expectAllClose(row, c.cov_ddof1[i], 1e-11));
      covarianceMatrix(c.points, 0).forEach((row, i) => expectAllClose(row, c.cov_ddof0[i], 1e-11));
      const e = spreadEllipsoid(c.points, 2);
      expectAllClose(e.axes.map((a) => a.variance), c.eigenvalues, 1e-10, 1e-12);
      e.axes.forEach((a, k) => {
        expect(Math.abs(dot(a.direction, c.eigenvectors[k]))).toBeCloseTo(1, 9);
        expectClose(a.radius, 2 * Math.sqrt(Math.max(0, c.eigenvalues[k])), 1e-9, 1e-9);
      });
    });
  }

  it('wartości własne macierzy wzorcowych (także powtórzone); A × v = λ × v; wektory prostopadłe', () => {
    for (const m of fx.spatial.matrices) {
      const e = symmetricEigen(m.matrix);
      expectAllClose(e.values, m.eigenvalues, 1e-12, 1e-12);
      const dim = m.matrix.length;
      e.vectors.forEach((v, k) => {
        for (let i = 0; i < dim; i++) {
          const av = dot(m.matrix[i], v);
          expect(Math.abs(av - e.values[k] * v[i])).toBeLessThan(1e-12);
        }
        expect(dot(v, v)).toBeCloseTo(1, 12);
        for (let j = 0; j < k; j++) expect(Math.abs(dot(v, e.vectors[j]))).toBeLessThan(1e-12);
        // konwencja znaku: największa co do wielkości współrzędna jest dodatnia (z dokładnością do remisu)
        const biggest = Math.max(...v.map(Math.abs));
        expect(v.some((x) => x > 0 && Math.abs(x - biggest) < 1e-12)).toBe(true);
        // dla pojedynczych wartości własnych kierunek jest jednoznaczny — zgodny z numpy.linalg.eigh
        const unique = e.values.filter((w) => Math.abs(w - e.values[k]) < 1e-9).length === 1;
        if (unique) expect(Math.abs(dot(v, m.eigenvectors[k]))).toBeCloseTo(1, 12);
      });
    }
    expect(() => symmetricEigen([[1, 2], [3, 1]])).toThrow();
    expect(symmetricEigen([[0, 0], [0, 0]]).values).toEqual([0, 0]);
  });

  it('woksele: zliczenia jak floor + numpy.unique, przy różnych rozmiarach i przesunięciach', () => {
    const pts = fx.spatial.cloud3d.points;
    for (const v of fx.spatial.voxels) {
      const grid = voxelCounts(pts, v.size, v.offset);
      expect(grid.cells.map((c) => ({ index: c.index, count: c.count }))).toEqual(v.cells);
      expect(sum(grid.cells.map((c) => c.count))).toBe(pts.length);
      for (const cell of grid.cells) {
        cell.center.forEach((ctr, d) => expectClose(ctr, cell.min[d] + grid.size[d] / 2, 1e-12));
      }
    }
    // punkt na ściance należy do komórki wyżej; ujemne numery
    const g = voxelCounts([[2, 0, -0.5]], 2);
    expect(g.cells[0].index).toEqual([1, 0, -1]);
    expect(() => voxelCounts([[1, 2, 3]], 0)).toThrow();
    expect(() => voxelCounts([[1, 2, 3], [1, 2]], 1)).toThrow();
  });

  it('płaska tablica → punkty', () => {
    const pts = pointsFromFlat([1, 2, 3, 4, 5, 6], 3);
    expect(pts.map((p) => Array.from(p))).toEqual([[1, 2, 3], [4, 5, 6]]);
    expect(() => pointsFromFlat([1, 2, 3, 4], 3)).toThrow();
  });
});

// ───────────────────────────── gęstość jądrowa ─────────────────────────────

describe('describe2 — gęstość jądrowa', () => {
  it('2D i 3D: wzór wprost (numpy) dla szerokości wspólnej i osobnych dla osi', () => {
    for (const k of fx.spatial.kde_nd) {
      const pts = fx.spatial[k.points].points;
      expectAllClose(kdeNd(pts, k.h, k.at), k.density, 1e-11, 1e-18);
    }
  });

  it('2D: to samo co scipy.stats.gaussian_kde z jądrem kołowym', () => {
    const k = fx.spatial.kde_scipy_check;
    expectAllClose(kdeNd(k.points, k.h, k.at), k.density_scipy, 1e-11, 1e-18);
  });

  it('szerokość „z założenia dzwonu" w 3D jak mnożnik silverman ze scipy', () => {
    expectAllClose(normalReferenceBandwidth(fx.spatial.cloud3d.points), fx.spatial.normal_reference_3d, 1e-12);
  });

  it('pole pod krzywą 1D i objętość pod powierzchnią 2D ≈ 1; kdeNd w 1D = kde1d', () => {
    const xs = fx.one_d.two_humps.values;
    const h = silvermanBandwidth(xs);
    const step = 0.05;
    const grid = Array.from({ length: Math.ceil((max2(xs) - min2(xs) + 20) / step) }, (_, i) => min2(xs) - 10 + i * step);
    expect(sum(kde1d(xs, h, grid)) * step).toBeCloseTo(1, 4);
    const asPoints = xs.map((x) => [x]);
    expectAllClose(kdeNd(asPoints, h, grid.slice(0, 50).map((x) => [x])), kde1d(xs, h, grid.slice(0, 50)), 1e-12, 1e-18);

    const pts = fx.spatial.cloud2d.points;
    const cells: number[][] = [];
    const s2 = 0.25;
    for (let x = -6; x < 16; x += s2) for (let y = -12; y < 8; y += s2) cells.push([x, y]);
    expect(sum(kdeNd(pts, 1, cells)) * s2 * s2).toBeCloseTo(1, 3);
    expect(gaussianKernel(0)).toBeCloseTo(1 / Math.sqrt(2 * Math.PI), 15);
  });

  it('błędne szerokości i puste dane', () => {
    expect(() => kde1d([1], 0, [0])).toThrow();
    expect(kde1d([], 1, [0])[0]).toBeNaN();
    expect(silvermanBandwidth([3])).toBeNaN();
    expect(silvermanBandwidth([3, 3, 3])).toBeNaN();
    // IQR = 0, ale odchylenie > 0 → bierzemy odchylenie
    expect(silvermanBandwidth([1, 1, 1, 1, 1, 1, 1, 9])).toBeGreaterThan(0);
  });
});

function min2(xs: number[]): number {
  return Math.min(...xs);
}
function max2(xs: number[]): number {
  return Math.max(...xs);
}

// ───────────────────────────── przekształcenia ─────────────────────────────

describe('describe2 — przekształcenia z odwracaniem', () => {
  const t = fx.transforms;
  it('rangi względem zbioru odniesienia: w przód (interpolacja) i wstecz', () => {
    const r = rankTransform(t.reference);
    expectAllClose(t.queries.map(r.forward), t.forward, 1e-14);
    expectAllClose(t.rank_queries.map(r.inverse), t.inverse, 1e-14);
    // dla wartości zbioru: w przód = ranks, a w przód i wstecz wraca do wartości
    expectAllClose(applyTransform(t.reference, r), ranks(t.reference));
    expectAllClose(invertTransform(applyTransform(t.reference, r), r), t.reference);
    expect(r.inverse(0.5)).toBeNaN();
    expect(() => rankTransform([])).toThrow();
  });

  it('logarytm i pierwiastek: tam i z powrotem; średnia po logarytmie = średnia geometryczna', () => {
    const xs = fx.one_d.long_tail.values;
    for (const tr of [logTransform(), logTransform(Math.E), logTransform(2, 1), sqrtTransform(), sqrtTransform(0.5)]) {
      expectAllClose(invertTransform(applyTransform(xs, tr), tr), xs, 1e-12);
    }
    expect(logTransform().forward(1000)).toBe(3);
    expect(logTransform().forward(0)).toBe(-Infinity);
    expect(logTransform().forward(-1)).toBeNaN();
    expect(sqrtTransform().inverse(-1)).toBeNaN();
    const ln = logTransform(Math.E);
    expectClose(ln.inverse(mean(applyTransform(xs, ln))), geometricMean(xs), 1e-12);
    expect(() => logTransform(1)).toThrow();
  });
});

// ───────────────────────────── przypadki brzegowe i własności ─────────────────────────────

describe('describe2 — przypadki brzegowe', () => {
  it('pusta tablica', () => {
    expect(range([])).toBeNaN();
    expect(iqr([])).toBeNaN();
    expect(mad([])).toBeNaN();
    expect(trimmedMean([], 0.1)).toBeNaN();
    expect(winsorize([], 0.1).length).toBe(0);
    expect(winsorizedMean([], 0.1)).toBeNaN();
    expect(skewness([])).toBeNaN();
    expect(kurtosis([])).toBeNaN();
    expect(geometricMean([])).toBeNaN();
    expect(boxplotStats([]).median).toBeNaN();
    expect(ecdf([]).values.length).toBe(0);
    expect(ecdfAtSorted([], 1)).toBeNaN();
    expect(quantileFromEcdf([], 0.5)).toBeNaN();
    expect(centroid([]).length).toBe(0);
    expect(freedmanDiaconisWidth([])).toBeNaN();
    expect(() => histogramBinsByRule([], 'fd')).toThrow();
  });

  it('jedna wartość', () => {
    expect(range([7])).toBe(0);
    expect(iqr([7])).toBe(0);
    expect(mad([7])).toBe(0);
    expect(trimmedMean([7], 0.4)).toBe(7);
    expect(skewness([7])).toBeNaN();
    expect(kurtosis([7])).toBeNaN();
    expect(Array.from(zScores([7]))).toEqual([NaN]);
    const b = boxplotStats([7]);
    expect([b.q1, b.median, b.q3, b.whiskerLow, b.whiskerHigh, b.outliers.length]).toEqual([7, 7, 7, 7, 7, 0]);
    expect(histogramBinsByRule([7], 'sturges')).toEqual({ min: 6.5, max: 7.5, bins: 1 });
  });

  it('wartości stałe: skośność i kurtoza NaN, MAD = 0 daje nieskończone odporne wyniki z', () => {
    expect(skewness([0.1, 0.1, 0.1])).toBeNaN();
    expect(kurtosis([2, 2, 2, 2, 2])).toBeNaN();
    const r = robustZScores([5, 5, 5, 5, 9]);
    expect(r[0]).toBeNaN(); // 0 / 0
    expect(r[4]).toBe(Infinity);
    expect(skewness([1, 2], { adjusted: true })).toBeNaN();
    expect(kurtosis([1, 2, 3], { adjusted: true })).toBeNaN();
  });

  it('złe udziały odcięcia zgłaszają błąd; udział 0 = zwykła średnia', () => {
    expect(() => trimmedMean([1, 2, 3], 0.5)).toThrow();
    expect(() => winsorize([1, 2, 3], -0.1)).toThrow();
    expect(trimmedMean([1, 2, 30], 0)).toBe(11);
    expect(Array.from(winsorize([1, 2, 30], 0))).toEqual([1, 2, 30]);
  });

  it('standaryzacja: wyniki z mają średnią 0 i odchylenie 1; tam i z powrotem', () => {
    const xs = fx.one_d.frame_times.values;
    const z = zScores(xs);
    expect(Math.abs(mean(z))).toBeLessThan(1e-14);
    expect(sd(z)).toBeCloseTo(1, 12);
    expect(unstandardize(standardize(21.3, 16.7, 2.4), 16.7, 2.4)).toBeCloseTo(21.3, 12);
    expect(Math.abs(sum(deviations(xs)))).toBeLessThan(1e-11);
    expect(deviations([]).length).toBe(0);
  });

  it('MAD przeżywa wartość odstającą, odchylenie nie (lekcja 1.4)', () => {
    const calm = [16.1, 16.4, 15.9, 16.8, 17.0, 16.2, 15.7, 16.5];
    const spoiled = [...calm, 400];
    expect(madNormal(spoiled) / madNormal(calm)).toBeLessThan(1.5);
    expect(sd(spoiled) / sd(calm)).toBeGreaterThan(50);
    expect(MAD_TO_SD).toBeCloseTo(1 / 0.6744897501960817, 14);
  });

  it('wykres pudełkowy: wąs nie wchodzi do pudełka (konwencja matplotlib)', () => {
    // kwartyl 3 = 27,25 (interpolacja), a największa wartość w płotach to 3 — wąs kończy się na brzegu pudełka
    const b = boxplotStats([1, 2, 3, 100]);
    expect(b.q3).toBe(27.25);
    expect(b.whiskerHigh).toBe(27.25);
    expect(Array.from(b.outliers)).toEqual([100]);
  });
});

describe('describe2 — własności (dane losowe)', () => {
  const rng = new Rng(20261111);
  const xs = Array.from({ length: 501 }, () => Math.round(rng.normal(20, 5) * 4) / 4); // dużo remisów

  it('schodki rosną od 1/n do 1; kwantyl ze schodków odwraca schodki', () => {
    const e = ecdf(xs);
    for (let i = 1; i < e.values.length; i++) {
      expect(e.values[i]).toBeGreaterThan(e.values[i - 1]);
      expect(e.probabilities[i]).toBeGreaterThan(e.probabilities[i - 1]);
    }
    expect(e.probabilities[e.probabilities.length - 1]).toBe(1);
    const sorted = sortedCopy(xs);
    for (let k = 1; k <= 99; k++) {
      const p = k / 100;
      const q = quantileFromEcdf(xs, p);
      expect(ecdfAtSorted(sorted, q)).toBeGreaterThanOrEqual(p); // w q schodki sięgają co najmniej p
      expect(ecdfAtSorted(sorted, q - 1e-9)).toBeLessThan(p); // tuż przed q — jeszcze nie
    }
  });

  it('winsoryzacja: wynik w granicach, liczebność bez zmian; średnie odporne między medianą a średnią przy ogonie', () => {
    const tail = fx.one_d.long_tail.values;
    const w = winsorize(tail, 0.1);
    expect(w.length).toBe(tail.length);
    const s = sortedCopy(tail);
    const cut = Math.floor(0.1 * tail.length);
    for (const v of w) {
      expect(v).toBeGreaterThanOrEqual(s[cut]);
      expect(v).toBeLessThanOrEqual(s[tail.length - 1 - cut]);
    }
    for (const robust of [trimmedMean(tail, 0.1), winsorizedMean(tail, 0.1)]) {
      expect(robust).toBeGreaterThan(median(tail));
      expect(robust).toBeLessThan(mean(tail));
    }
  });

  it('histogram z reguły obejmuje wszystkie dane', () => {
    for (const rule of ['sturges', 'fd'] as const) {
      const h = histogram(xs, histogramBinsByRule(xs, rule));
      expect(h.below + h.above).toBe(0);
      expect(sum(h.counts)).toBe(xs.length);
    }
  });

  it('macierz kowariancji: rozkład własny odtwarza macierz (A = V × Λ × Vᵀ)', () => {
    const pts = Array.from({ length: 300 }, () => {
      const a = rng.normal();
      const b = rng.normal();
      return [a, 0.8 * a + 0.3 * b, -0.5 * a + rng.normal()];
    });
    const cov = covarianceMatrix(pts);
    const { values, vectors } = symmetricEigen(cov);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        let rebuilt = 0;
        for (let k = 0; k < 3; k++) rebuilt += vectors[k][i] * values[k] * vectors[k][j];
        expect(Math.abs(rebuilt - cov[i][j])).toBeLessThan(1e-12);
      }
    }
    expect(values[0]).toBeGreaterThanOrEqual(values[1]);
    expect(values[1]).toBeGreaterThanOrEqual(values[2]);
  });
});

describe('describe2 — wydajność', () => {
  it('rangi, Kendall, woksele, gęstość 3D w rozsądnym czasie', () => {
    const rng = new Rng(9);
    const n = 2000;
    const x = Float64Array.from({ length: n }, () => rng.normal());
    const y = Float64Array.from(x, (v) => v + rng.normal());
    const time = (f: () => void): number => {
      const t0 = performance.now();
      f();
      return performance.now() - t0;
    };
    const tRanks = time(() => ranks(x));
    const tKendall = time(() => kendallTauB(x, y));
    const pts = Array.from({ length: 100000 }, () => [rng.normal(0, 10), rng.normal(0, 10), rng.normal(0, 3)]);
    const tVoxels = time(() => voxelCounts(pts, 2));
    const cloud = pts.slice(0, 2000);
    const grid: number[][] = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) for (let k = 0; k < 20; k++) grid.push([i - 10, j - 10, k - 10]);
    const tKde = time(() => kdeNd(cloud, 2, grid));
    console.log(
      `[wydajność describe] rangi n=2000: ${tRanks.toFixed(1)} ms; Kendall n=2000: ${tKendall.toFixed(1)} ms; ` +
        `woksele 100 000 punktów: ${tVoxels.toFixed(1)} ms; KDE 3D 2000 punktów × 8000 węzłów: ${tKde.toFixed(0)} ms`,
    );
    expect(tKendall).toBeLessThan(2000);
    expect(tVoxels).toBeLessThan(3000);
  });
});
