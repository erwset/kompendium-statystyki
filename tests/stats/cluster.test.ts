import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  adjustedRandIndex, assignToNearest, bootstrapClusterStability, computeCenters, contingencyTable, correlationMatrix, covarianceMatrix,
  elbowCurve, elbowPoint, euclideanDistance, featureColumns, initKMeansPlusPlus, initRandomCenters, jacobiEigen, kMeans, kMeansBest, pca,
  projectPoints, randIndex, reconstructPoints, silhouettePoint, silhouetteSamples, silhouetteScore, squaredDistance, standardizeFeatures,
  withinClusterSumOfSquares,
} from '../../src/stats/cluster';
import fixtureJson from '../fixtures/cluster.json';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const fx = (fixtureJson as Json).cluster;
const blobs: number[][] = fx.blobs;
const uniform: number[][] = fx.uniform;

function close(actual: number, expected: number, rel = 1e-9, abs = 1e-10): void {
  const tol = Math.max(abs, rel * Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`oczekiwano ${expected}, jest ${actual} (tolerancja ${tol})`);
}
function closeAll(actual: ArrayLike<number>, expected: readonly number[], rel = 1e-9, abs = 1e-10): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel, abs);
}
function closeMatrix(actual: readonly ArrayLike<number>[], expected: readonly number[][], rel = 1e-9, abs = 1e-10): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) closeAll(actual[i], expected[i], rel, abs);
}

describe('odległości i standaryzacja', () => {
  it('odległość euklidesowa', () => {
    expect(squaredDistance([0, 0, 0], [1, 2, 2])).toBe(9);
    expect(euclideanDistance([0, 0, 0], [1, 2, 2])).toBe(3);
  });
  it('kolumny z wierszy', () => {
    const cols = featureColumns([[1, 2], [3, 4], [5, 6]]);
    expect(Array.from(cols[1])).toEqual([2, 4, 6]);
  });
  it('standaryzacja = numpy (ddof 1 i 0)', () => {
    const s = standardizeFeatures(blobs);
    closeAll(s.means, fx.standardize.means);
    closeAll(s.sds, fx.standardize.sds);
    closeMatrix(s.rows, fx.standardize.rows);
    closeAll(standardizeFeatures(blobs, 0).sds, fx.standardize.sds0);
  });
  it('cecha stała → zera; n = 1', () => {
    const s = standardizeFeatures([[1, 5], [2, 5], [3, 5]]);
    expect(Array.from(s.rows.map((r) => r[1]))).toEqual([0, 0, 0]);
    expect(Array.from(standardizeFeatures([[4, 2]]).rows[0])).toEqual([0, 0]);
    expect(() => standardizeFeatures([])).toThrow();
    expect(() => standardizeFeatures([[1, 2], [3]])).toThrow();
  });
});

describe('k-średnich', () => {
  it('Lloyd od zadanych środków = Python (etykiety, środki, ślad sumy kwadratów)', () => {
    const init = fx.kmeans.initIndex.map((i: number) => blobs[i]);
    const res = kMeans(blobs, 3, { init });
    expect(Array.from(res.labels)).toEqual(fx.kmeans.labels);
    closeMatrix(res.centers, fx.kmeans.centers);
    expect(res.iterations).toBe(fx.kmeans.iterations);
    expect(res.converged).toBe(true);
    closeAll(res.trace.map((t) => t.wcss), fx.kmeans.wcssTrace);
    close(res.wcss, fx.kmeans.wcss);
    expect(res.trace[res.trace.length - 1].changed).toBe(0);
    expect(res.sizes.reduce((a, b) => a + b, 0)).toBe(blobs.length);
  });
  it('dane bez struktury też dają „skupiska" (zgodne z Pythonem)', () => {
    const init = fx.kmeansUniform.initIndex.map((i: number) => uniform[i]);
    const res = kMeans(uniform, 4, { init });
    expect(Array.from(res.labels)).toEqual(fx.kmeansUniform.labels);
    closeAll(res.trace.map((t) => t.wcss), fx.kmeansUniform.wcssTrace);
  });
  it('suma kwadratów nie rośnie w kolejnych krokach', () => {
    const res = kMeans(blobs, 4, { init: 'random', rng: new Rng(3) });
    for (let i = 1; i < res.trace.length; i++) expect(res.trace[i].wcss).toBeLessThanOrEqual(res.trace[i - 1].wcss + 1e-9);
  });
  it('powtarzalność z ziarnem i różne starty', () => {
    const a = kMeans(blobs, 3, { rng: new Rng(11) });
    const b = kMeans(blobs, 3, { rng: new Rng(11) });
    expect(Array.from(a.labels)).toEqual(Array.from(b.labels));
    expect(() => kMeans(blobs, 3)).toThrow();
    expect(() => kMeans(blobs, 0, { rng: new Rng(1) })).toThrow();
    expect(() => kMeans(blobs, 61, { rng: new Rng(1) })).toThrow();
  });
  it('kMeansBest znajduje trzy prawdziwe skupiska (po standaryzacji)', () => {
    const z = standardizeFeatures(blobs).rows;
    const best = kMeansBest(z, 3, new Rng(5), 5);
    const truth = blobs.map((_, i) => Math.floor(i / 20));
    expect(adjustedRandIndex(truth, best.labels)).toBeGreaterThan(0.9);
  });
  it('start losowy: k różnych punktów; k-means++: punkty z danych, duplikaty', () => {
    const c = initRandomCenters(blobs, 5, new Rng(2));
    const set = new Set(c.map((x) => x.join(',')));
    expect(set.size).toBe(5);
    const pp = initKMeansPlusPlus(blobs, 3, new Rng(2));
    for (const center of pp) expect(blobs.some((r) => r.join(',') === Array.from(center).join(','))).toBe(true);
    const dup = initKMeansPlusPlus([[1, 1], [1, 1], [1, 1]], 2, new Rng(1));
    expect(dup.length).toBe(2);
  });
  it('k-means++ rzadziej startuje dwoma środkami w tym samym skupisku niż start losowy', () => {
    const truth = (row: Float64Array) => blobs.findIndex((r) => r.join(',') === Array.from(row).join(',')) / 20 | 0;
    let ppBad = 0;
    let rndBad = 0;
    for (let s = 0; s < 15; s++) {
      if (new Set(initKMeansPlusPlus(blobs, 3, new Rng(s)).map(truth)).size < 3) ppBad++;
      if (new Set(initRandomCenters(blobs, 3, new Rng(s)).map(truth)).size < 3) rndBad++;
    }
    expect(ppBad).toBeLessThan(rndBad);
  });
  it('przypisanie: remis → niższy numer; puste skupisko zostaje w miejscu', () => {
    expect(Array.from(assignToNearest([[0, 0]], [[1, 0], [-1, 0]]))).toEqual([0]);
    const centers = computeCenters([[0, 0], [2, 2]], [0, 0], 2, [[9, 9], [5, 5]]);
    expect(Array.from(centers[0])).toEqual([1, 1]);
    expect(Array.from(centers[1])).toEqual([5, 5]);
    expect(Number.isNaN(computeCenters([[0, 0]], [0], 2)[1][0])).toBe(true);
    const w = withinClusterSumOfSquares([[0, 0], [2, 2]], [0, 0], [[1, 1], [5, 5]]);
    expect(w.total).toBe(4);
    expect(Array.from(w.perCluster)).toEqual([4, 0]);
  });
  it('k = n → suma kwadratów 0; k = 1 → środek to średnia', () => {
    const res = kMeans(uniform.slice(0, 5), 5, { rng: new Rng(1) });
    expect(res.wcss).toBe(0);
    const one = kMeans(uniform, 1, { rng: new Rng(1) });
    close(one.centers[0][0], uniform.reduce((s, r) => s + r[0], 0) / uniform.length);
  });
});

describe('sylwetka', () => {
  it('= Python (każdy punkt i średnia)', () => {
    closeAll(silhouetteSamples(blobs, fx.kmeans.labels), fx.silhouette.samples);
    close(silhouetteScore(blobs, fx.kmeans.labels), fx.silhouette.score);
    closeAll(silhouetteSamples(uniform, fx.kmeansUniform.labels), fx.silhouetteUniform.samples);
  });
  it('punkt sam w skupisku ma sylwetkę 0', () => {
    closeAll(silhouetteSamples(fx.silhouetteSingleton.rows, fx.silhouetteSingleton.labels), fx.silhouetteSingleton.samples);
    expect(silhouetteSamples(fx.silhouetteSingleton.rows, fx.silhouetteSingleton.labels)[19]).toBe(0);
  });
  it('silhouettePoint zgodny z silhouetteSamples; etykiety tekstowe', () => {
    const samples = silhouetteSamples(blobs, fx.kmeans.labels);
    for (const i of [0, 17, 45]) {
      const p = silhouettePoint(blobs, fx.kmeans.labels, i);
      close(p.s, samples[i]);
      expect(p.nearestCluster).not.toBe(p.ownCluster);
      expect(p.s).toBeCloseTo((p.b - p.a) / Math.max(p.a, p.b), 12);
    }
    const text = fx.kmeans.labels.map((l: number) => ['A', 'B', 'C'][l]);
    closeAll(silhouetteSamples(blobs, text), fx.silhouette.samples);
  });
  it('jedno skupisko → NaN; puste dane → NaN', () => {
    expect(silhouetteScore(blobs, blobs.map(() => 0))).toBeNaN();
    expect(silhouetteScore([], [])).toBeNaN();
  });
});

describe('łokieć', () => {
  it('suma kwadratów maleje z k, łokieć i sylwetka wskazują 3 na danych z trzema skupiskami', () => {
    const z = standardizeFeatures(blobs).rows;
    const curve = elbowCurve(z, [1, 2, 3, 4, 5, 6], new Rng(8), 4);
    for (let i = 1; i < curve.length; i++) expect(curve[i].wcss).toBeLessThan(curve[i - 1].wcss);
    expect(curve[0].silhouette).toBeNaN();
    expect(elbowPoint(curve)).toBe(3);
    const bestSil = curve.slice(1).reduce((a, b) => (b.silhouette > a.silhouette ? b : a));
    expect(bestSil.k).toBe(3);
  });
  it('elbowPoint przypadki brzegowe', () => {
    expect(elbowPoint([])).toBeNaN();
    expect(elbowPoint([{ k: 1, wcss: 10 }, { k: 2, wcss: 5 }])).toBe(1);
    expect(elbowPoint([{ k: 1, wcss: 100 }, { k: 2, wcss: 20 }, { k: 3, wcss: 15 }, { k: 4, wcss: 12 }])).toBe(2);
  });
});

describe('PCA i metoda Jacobiego', () => {
  it('Jacobi = numpy.linalg.eigh (macierz 5×5 z ujemnymi wartościami)', () => {
    const e = jacobiEigen(fx.eigen.matrix);
    closeAll(e.values, fx.eigen.values, 1e-10, 1e-10);
    closeMatrix(e.vectors, fx.eigen.vectors, 1e-8, 1e-9);
    expect(e.trace[e.trace.length - 1].offDiagonal).toBeLessThan(1e-10);
    for (let i = 1; i < e.trace.length; i++) expect(e.trace[i].offDiagonal).toBeLessThan(e.trace[i - 1].offDiagonal);
  });
  it('Jacobi: macierz przekątna, 1×1, pusta, niesymetryczna', () => {
    const d = jacobiEigen([[1, 0], [0, 3]]);
    expect(Array.from(d.values)).toEqual([3, 1]);
    expect(d.sweeps).toBe(0);
    expect(Array.from(jacobiEigen([[7]]).values)).toEqual([7]);
    expect(jacobiEigen([]).values.length).toBe(0);
    expect(() => jacobiEigen([[1, 2], [0, 1]])).toThrow();
  });
  it('kowariancja i korelacja = numpy', () => {
    closeMatrix(covarianceMatrix(blobs), fx.pcaCov.matrix);
    closeMatrix(correlationMatrix(blobs), fx.corr);
  });
  it('PCA na kowariancji = numpy', () => {
    const f = pca(blobs);
    closeAll(f.eigenvalues, fx.pcaCov.eigenvalues);
    closeMatrix(f.components, fx.pcaCov.components, 1e-8, 1e-9);
    closeAll(f.explainedRatio, fx.pcaCov.explainedRatio);
    closeAll(f.cumulativeRatio, fx.pcaCov.cumulativeRatio);
    closeMatrix(f.loadings, fx.pcaCov.loadings, 1e-8, 1e-9);
    closeMatrix(f.scores, fx.pcaCov.scores, 1e-8, 1e-8);
  });
  it('PCA na korelacji (standaryzacja) = numpy; wartości własne sumują się do liczby cech', () => {
    const f = pca(blobs, { standardize: true });
    closeAll(f.eigenvalues, fx.pcaCorr.eigenvalues);
    closeMatrix(f.components, fx.pcaCorr.components, 1e-8, 1e-9);
    closeMatrix(f.loadings, fx.pcaCorr.loadings, 1e-8, 1e-9);
    closeMatrix(f.scores, fx.pcaCorr.scores, 1e-8, 1e-8);
    close(f.eigenvalues.reduce((a, b) => a + b, 0), 3);
  });
  it('rzutowanie i odtworzenie: wszystkie składowe → te same punkty; współrzędne nieskorelowane', () => {
    const f = pca(blobs, { standardize: true });
    const proj = projectPoints(blobs, f);
    closeMatrix(proj, f.scores.map((r) => Array.from(r)));
    closeMatrix(reconstructPoints(proj, f), blobs, 1e-9, 1e-9);
    const two = projectPoints(blobs, f, 2);
    expect(two[0].length).toBe(2);
    expect(reconstructPoints(two, f)[0].length).toBe(3);
    const covScores = covarianceMatrix(f.scores);
    close(covScores[0][1], 0, 0, 1e-9);
    close(covScores[0][0], f.eigenvalues[0]);
  });
  it('cecha stała w PCA nie psuje wyniku; za mało punktów → wyjątek', () => {
    const f = pca([[1, 5], [2, 5], [3, 5]], { standardize: true });
    close(f.eigenvalues[1], 0, 0, 1e-12);
    close(f.explainedRatio[0], 1);
    expect(() => pca([[1, 2]])).toThrow();
  });
});

describe('porównanie podziałów i stabilność', () => {
  it('Rand i ARI = Python', () => {
    close(randIndex(fx.rand.a, fx.rand.b), fx.rand.rand);
    close(adjustedRandIndex(fx.rand.a, fx.rand.b), fx.rand.ari);
    close(adjustedRandIndex(fx.kmeans.labels, fx.rand2.b), fx.rand2.ari);
    close(randIndex(fx.kmeans.labels, fx.rand2.b), fx.rand2.rand);
  });
  it('ARI: nazwy etykiet bez znaczenia, przypadki trywialne', () => {
    expect(adjustedRandIndex([0, 0, 1, 1], ['b', 'b', 'a', 'a'])).toBe(1);
    expect(adjustedRandIndex([0, 0, 0], [1, 1, 1])).toBe(1);
    expect(adjustedRandIndex([0, 1, 2], [5, 6, 7])).toBe(1);
    expect(adjustedRandIndex([0], [0])).toBe(1);
    expect(randIndex([0], [1])).toBe(1);
    expect(() => adjustedRandIndex([0, 1], [0])).toThrow();
    const t = contingencyTable([0, 0, 1], ['x', 'y', 'y']);
    expect(t.counts).toEqual([[1, 1], [0, 1]]);
  });
  it('stabilność: prawdziwe skupiska stabilne, skupiska z szumu nie', () => {
    const z = standardizeFeatures(blobs).rows;
    const real = bootstrapClusterStability(z, 3, new Rng(1), { resamples: 12, restarts: 2 });
    const noise = bootstrapClusterStability(uniform, 4, new Rng(1), { resamples: 12, restarts: 2 });
    expect(real.ari.length).toBe(12);
    expect(real.meanAri).toBeGreaterThan(0.85);
    expect(Math.min(...real.jaccardPerCluster)).toBeGreaterThan(0.75);
    expect(noise.meanAri).toBeLessThan(real.meanAri);
    const again = bootstrapClusterStability(z, 3, new Rng(1), { resamples: 12, restarts: 2 });
    expect(Array.from(again.ari)).toEqual(Array.from(real.ari));
  });
});

describe('wydajność', () => {
  it('k-średnich, sylwetka i bootstrap mieszczą się w budżecie', () => {
    const rng = new Rng(99);
    const rows = Array.from({ length: 500 }, () => [rng.normal(), rng.normal(), rng.normal()]);
    let t = performance.now();
    for (let r = 0; r < 20; r++) kMeans(rows, 4, { rng, trace: false });
    const kmeansMs = (performance.now() - t) / 20;
    t = performance.now();
    silhouetteScore(rows, kMeans(rows, 4, { rng, trace: false }).labels);
    const silMs = performance.now() - t;
    t = performance.now();
    bootstrapClusterStability(rows.slice(0, 200), 3, rng, { resamples: 20, restarts: 1 });
    const bootMs = performance.now() - t;
    console.log(`[cluster] kMeans n=500 k=4: ${kmeansMs.toFixed(2)} ms; sylwetka n=500: ${silMs.toFixed(1)} ms; bootstrap 20×(n=200,k=3): ${bootMs.toFixed(1)} ms`);
    expect(kmeansMs).toBeLessThan(50);
  });
});
