/**
 * Testy rozkładów (src/stats/dist.ts) względem scipy.stats i mpmath z tests/fixtures/dist.json
 * (generator: tests/fixtures/generate_dist.py), plus brzegi, własności i losowanie.
 * Wzorzec: gdy punkt ma pola mp_* (mpmath, 50 cyfr), porównujemy z nimi — scipy przy parametrach rzędu milionów
 * liczy różnice wielkich ln Γ i gubi cyfry (np. poisson(1e6).sf myli się o 7e-6 względnie).
 */
import { describe, expect, it } from 'vitest';
import * as D from '../../src/stats/dist';
import { Rng } from '../../src/stats/rng';
import fx from '../fixtures/dist.json';

type Num = number | string | null | undefined;
const num = (v: Num): number => (typeof v === 'string' ? Number(v) : (v as number));

function close(a: number, e: number, rel: number, abs = 0): boolean {
  if (Number.isNaN(e)) return Number.isNaN(a);
  if (!Number.isFinite(e)) return a === e;
  return Math.abs(a - e) <= rel * Math.abs(e) + abs;
}

interface Row { got: number; exp: number; rel: number; abs?: number; info: string }
function checkAll(rows: Row[]): void {
  const bad = rows.filter((r) => !close(r.got, r.exp, r.rel, r.abs ?? 0)).map((r) => `${r.info}: got ${r.got}, exp ${r.exp}`);
  expect(bad).toEqual([]);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data: any = fx;

/**
 * Znane odstępstwa scipy, których NIE porównujemy (opisane w SPISIE FUNKCJI dist.ts):
 *  • geom(p = 1).ppf / isf: scipy zwraca 0 (poza nośnikiem {1}); my 1.
 *  • średnia t przy df ≤ 1 i wariancja F przy d2 ≤ 2: scipy podaje Infinity, my NaN (moment nie istnieje / nieokreślony).
 */
function momentSkipped(dist: string, params: Record<string, number>, which: 'mean' | 'variance'): boolean {
  if (dist === 'studentT' && which === 'mean' && params.df <= 1) return true;
  if (dist === 'fisherF' && which === 'variance' && params.d2 <= 2) return true;
  return false;
}

describe('rozkłady jednowymiarowe względem scipy / mpmath', () => {
  for (const entry of data.distributions) {
    const tag = `${entry.dist} ${JSON.stringify(entry.params)}`;
    const big = Object.values(entry.params as Record<string, number>).some((v) => Math.abs(v) >= 1e4);
    it(tag, () => {
      const d = D.makeDistribution(entry.dist, entry.params);
      const rows: Row[] = [];
      for (const which of ['mean', 'variance'] as const) {
        if (!momentSkipped(entry.dist, entry.params, which)) {
          rows.push({ got: d[which], exp: num(entry[which]), rel: 1e-13, abs: 1e-300, info: which });
        }
      }
      for (const pt of entry.points) {
        const x = pt.x ?? pt.k;
        const dens = num(pt.mp_density ?? pt.pdf ?? pt.pmf);
        const logDens = num(pt.mp_logdensity ?? pt.logpdf ?? pt.logpmf);
        const cdf = num(pt.mp_cdf ?? pt.cdf);
        const sf = num(pt.mp_sf ?? pt.sf);
        // z mpmath: ciasno; tylko ze scipy przy wielkich parametrach: luźniej (to scipy gubi cyfry)
        const tol = pt.mp_density !== undefined ? 1e-11 : big ? 1e-8 : 1e-11;
        if (dens > 1e-300 || dens === 0) rows.push({ got: d.density(x), exp: dens, rel: tol, info: `density x=${x}` });
        rows.push({ got: d.logDensity(x), exp: logDens, rel: tol, abs: 1e-14, info: `logDensity x=${x}` });
        const tailTol = pt.mp_cdf !== undefined ? 1e-11 : big ? 1e-8 : 1e-11;
        if (cdf > 1e-300 || cdf === 0) rows.push({ got: d.cdf(x), exp: cdf, rel: tailTol, info: `cdf x=${x}` });
        if (sf > 1e-300 || sf === 0) rows.push({ got: d.sf(x), exp: sf, rel: tailTol, info: `sf x=${x}` });
      }
      if (!(entry.dist === 'geometric' && entry.params.p === 1)) {
        for (const q of entry.quantiles) {
          const lower = d.quantile(q.p);
          const upper = d.quantileUpper(q.p);
          // scipy liczy isf(q) często jako ppf(1 − q) i w dalekim ogonie gubi cyfry (np. F(5, 20).isf(1e-10) myli się
          // o 9e-9 względnie). Gdy wynik różni się od scipy, wymagamy, żeby NASZA dystrybuanta w nim dawała dokładnie p
          // (a ta jest sprawdzona wyżej względem mpmath) — kwantyl ciągły jest wtedy poprawny.
          const roundTrip = (x: number, prob: number, tail: (v: number) => number): boolean =>
            d.kind === 'continuous' && close(tail(x), prob, 1e-11);
          if (!close(lower, num(q.ppf), 1e-10, 1e-300) && !roundTrip(lower, q.p, (v) => d.cdf(v))) {
            rows.push({ got: lower, exp: num(q.ppf), rel: 1e-10, info: `quantile p=${q.p}` });
          }
          if (!close(upper, num(q.isf), 1e-10, 1e-300) && !roundTrip(upper, q.p, (v) => d.sf(v))) {
            rows.push({ got: upper, exp: num(q.isf), rel: 1e-10, info: `quantileUpper q=${q.p}` });
          }
        }
      }
      checkAll(rows);
    });
  }
});

describe('skróty (te same liczby co obiekty rozkładów)', () => {
  it('normalny, t, chi-kwadrat, F, dwumianowy, Poissona', () => {
    expect(close(D.normalQuantile(0.975), 1.959963984540054, 1e-15)).toBe(true);
    expect(close(D.normalQuantile(0.975, 10, 2), 10 + 2 * 1.959963984540054, 1e-15)).toBe(true);
    expect(close(D.normalQuantileUpper(1e-20), 9.262340089798408, 1e-14)).toBe(true);
    expect(close(D.normalSf(10), 7.61985302416047e-24, 1e-13)).toBe(true);
    expect(D.normalQuantile(0)).toBe(-Infinity);
    expect(D.normalQuantile(1)).toBe(Infinity);
    expect(D.normalQuantile(1.2)).toBeNaN();
    for (const df of [1, 3.5, 29]) {
      const t = D.studentTDist(df);
      for (const x of [-4, -0.3, 0, 1.7, 12]) {
        expect(D.tCdf(x, df)).toBe(t.cdf(x));
        expect(D.tSf(x, df)).toBe(t.sf(x));
        expect(D.tPdf(x, df)).toBe(t.pdf(x));
      }
      expect(D.tQuantile(0.975, df)).toBe(t.quantile(0.975));
      expect(D.tQuantileUpper(0.025, df)).toBe(t.quantileUpper(0.025));
      const c = D.chiSquaredDist(df);
      expect(D.chi2Cdf(2.2, df)).toBe(c.cdf(2.2));
      expect(D.chi2Sf(2.2, df)).toBe(c.sf(2.2));
      expect(D.chi2Pdf(2.2, df)).toBe(c.pdf(2.2));
      expect(D.chi2Quantile(0.95, df)).toBe(c.quantile(0.95));
      expect(D.chi2QuantileUpper(0.05, df)).toBe(c.quantileUpper(0.05));
      const f = D.fisherFDist(df, 7);
      expect(D.fCdf(1.3, df, 7)).toBe(f.cdf(1.3));
      expect(D.fSf(1.3, df, 7)).toBe(f.sf(1.3));
      expect(D.fPdf(1.3, df, 7)).toBe(f.pdf(1.3));
      expect(D.fQuantile(0.95, df, 7)).toBe(f.quantile(0.95));
      expect(D.fQuantileUpper(0.05, df, 7)).toBe(f.quantileUpper(0.05));
    }
    // znane wartości krytyczne
    expect(close(D.tQuantile(0.975, 10), 2.2281388519862744, 1e-13)).toBe(true);
    expect(close(D.chi2Quantile(0.95, 1), 3.841458820694124, 1e-13)).toBe(true);
    expect(close(D.fQuantileUpper(0.05, 3, 20), 3.098391212140781, 1e-12)).toBe(true);
    const b = D.binomialDist(30, 0.2);
    const pois = D.poissonDist(4.5);
    for (const k of [-1, 0, 3, 6, 30, 31, 2.5]) {
      expect(D.binomialCdf(k, 30, 0.2)).toBe(b.cdf(k));
      expect(D.binomialSf(k, 30, 0.2)).toBe(b.sf(k));
      expect(D.binomialPmf(k, 30, 0.2)).toBe(b.pmf(k));
      expect(D.poissonCdf(k, 4.5)).toBe(pois.cdf(k));
      expect(D.poissonSf(k, 4.5)).toBe(pois.sf(k));
      expect(D.poissonPmf(k, 4.5)).toBe(pois.pmf(k));
    }
    expect(D.tCdf(1, -1)).toBeNaN();
    expect(D.chi2Cdf(1, 0)).toBeNaN();
    expect(D.binomialCdf(1, 2.5, 0.3)).toBeNaN();
    expect(D.poissonCdf(1, -1)).toBeNaN();
  });
});

describe('własności wszystkich rozkładów z katalogu (parametry domyślne)', () => {
  const ids = D.DISTRIBUTION_CATALOG.filter((e) => e.parameters.length > 0).map((e) => e.id);
  for (const id of ids) {
    it(id, () => {
      const d = D.makeDistribution(id);
      // cdf + sf = 1, cdf rośnie, kwantyl odwraca dystrybuantę
      let previous = 0;
      for (let i = 1; i < 50; i++) {
        const p = i / 50;
        const x = d.quantile(p);
        expect(close(d.cdf(x) + d.sf(x), 1, 1e-13)).toBe(true);
        expect(d.cdf(x)).toBeGreaterThanOrEqual(previous);
        previous = d.cdf(x);
        if (d.kind === 'continuous') {
          expect(close(d.cdf(x), p, 1e-11)).toBe(true);
          expect(close(d.quantileUpper(1 - p), x, 1e-9, 1e-12)).toBe(true);
        } else {
          expect(d.cdf(x)).toBeGreaterThanOrEqual(p - 1e-14);
          expect(d.cdf(x - 1)).toBeLessThan(p);
        }
      }
      expect(d.cdf(-Infinity)).toBe(0);
      expect(d.cdf(Infinity)).toBe(1);
      expect(d.sf(Infinity)).toBe(0);
      expect(d.density(NaN)).toBeNaN();
      expect(d.sd).toBe(Math.sqrt(d.variance));
      expect(d.quantile(0)).toBe(d.support[0]);
      expect(d.quantile(1)).toBe(d.support[1]);
      expect(d.quantile(1.5)).toBeNaN();
      // dyskretne: suma szans = 1 (na przedziale niemal całej masy)
      if (d.kind === 'discrete') {
        const lo = d.quantile(1e-12);
        const hi = d.quantile(1 - 1e-12);
        let total = 0;
        for (let k = lo; k <= hi; k++) total += d.pmf(k);
        expect(close(total, 1, 1e-9)).toBe(true);
        expect(d.pmf(lo + 0.5)).toBe(0);
      }
      // losowanie: średnia w granicach 5 błędów standardowych, mediana z próby blisko mediany rozkładu
      const rng = new Rng(2024, 7);
      const n = 20000;
      const values = d.sampleMany(rng, n);
      let sum = 0;
      for (const v of values) sum += v;
      if (Number.isFinite(d.variance)) expect(Math.abs(sum / n - d.mean)).toBeLessThanOrEqual(5 * Math.sqrt(d.variance / n) + 1e-12);
      const median = d.quantile(0.5);
      let below = 0;
      for (const v of values) if (v < median) below++;
      expect(below / n).toBeLessThanOrEqual(0.5 + 0.02);
      // sampleMany = n kolejnych wywołań sample, ten sam stan → ten sam wynik
      const r1 = new Rng(99);
      const r2 = new Rng(99);
      const many = d.sampleMany(r1, 50);
      for (let i = 0; i < 50; i++) expect(many[i]).toBe(d.sample(r2));
    });
  }
});

describe('brzegi parametrów i błędy', () => {
  it('przypadki zdegenerowane', () => {
    const b0 = D.binomialDist(10, 0);
    expect(b0.pmf(0)).toBe(1);
    expect(b0.sample(new Rng(1))).toBe(0);
    const b1 = D.binomialDist(10, 1);
    expect(b1.pmf(10)).toBe(1);
    expect(b1.sample(new Rng(1))).toBe(10);
    expect(D.bernoulliDist(0).cdf(0)).toBe(1);
    expect(D.poissonDist(0).pmf(0)).toBe(1);
    expect(D.geometricDist(1).pmf(1)).toBe(1);
    expect(D.discreteUniformDist(3, 3).sample(new Rng(5))).toBe(3);
    const h = D.hypergeometricDist(50, 50, 10);
    expect(h.pmf(10)).toBe(1);
    expect(D.uniformDist(2, 4).quantile(0.25)).toBe(2.5);
    expect(D.exponentialDist(2).mean).toBe(0.5);
    expect(D.erlangDist(3, 2).variance).toBe(0.75);
    expect(D.paretoDist(1, 1).mean).toBe(Infinity);
    expect(D.studentTDist(2).variance).toBe(Infinity);
  });
  it('fabryki rzucają wyjątek przy złych parametrach', () => {
    expect(() => D.normalDist(0, 0)).toThrow();
    expect(() => D.normalDist(0, -1)).toThrow();
    expect(() => D.binomialDist(-1, 0.5)).toThrow();
    expect(() => D.binomialDist(5, 1.5)).toThrow();
    expect(() => D.poissonDist(-2)).toThrow();
    expect(() => D.betaDist(0, 1)).toThrow();
    expect(() => D.hypergeometricDist(10, 11, 2)).toThrow();
    expect(() => D.uniformDist(3, 1)).toThrow();
    expect(() => D.mixtureDist([])).toThrow();
    expect(() => D.mixtureDist([D.normalDist(), D.poissonDist(1)])).toThrow();
    expect(() => D.multivariateNormalDist([0, 0], [[1, 2], [2, 1]])).toThrow();
    expect(() => D.makeDistribution('normal', { foo: 1 })).not.toThrow();
  });
});

describe('mieszanka', () => {
  it('ciągła względem scipy (suma ważona dwóch normalnych)', () => {
    const c = data.mixture.continuous;
    const m = D.mixtureDist(c.components.map((s: { mean: number; sd: number }) => D.normalDist(s.mean, s.sd)), c.weights);
    const rows: Row[] = [
      { got: m.mean, exp: c.mean, rel: 1e-14, info: 'mean' },
      { got: m.variance, exp: c.variance, rel: 1e-14, info: 'variance' },
    ];
    for (const pt of c.points) {
      rows.push({ got: m.density(pt.x), exp: pt.pdf, rel: 1e-13, info: `pdf ${pt.x}` });
      rows.push({ got: Math.exp(m.logDensity(pt.x)), exp: pt.pdf, rel: 1e-12, info: `logpdf ${pt.x}` });
      rows.push({ got: m.cdf(pt.x), exp: pt.cdf, rel: 1e-13, info: `cdf ${pt.x}` });
      rows.push({ got: m.sf(pt.x), exp: pt.sf, rel: 1e-13, info: `sf ${pt.x}` });
      const r = m.responsibilities(pt.x);
      pt.responsibilities.forEach((e: Num, i: number) => rows.push({ got: r[i], exp: num(e), rel: 1e-12, abs: 1e-300, info: `resp ${pt.x}/${i}` }));
      expect(m.assignComponent(pt.x)).toBe(r[0] >= r[1] ? 0 : 1);
    }
    for (const q of c.quantiles) {
      rows.push({ got: m.quantile(q.p), exp: q.ppf, rel: 1e-11, info: `ppf ${q.p}` });
      rows.push({ got: m.quantileUpper(q.p), exp: q.isf, rel: 1e-11, info: `isf ${q.p}` });
    }
    checkAll(rows);
  });
  it('dyskretna względem scipy (dwa rozkłady Poissona)', () => {
    const c = data.mixture.discrete;
    const m = D.mixtureDist(c.components.map((s: { mean: number }) => D.poissonDist(s.mean)), c.weights);
    expect(m.kind).toBe('discrete');
    const rows: Row[] = [
      { got: m.mean, exp: c.mean, rel: 1e-14, info: 'mean' },
      { got: m.variance, exp: c.variance, rel: 1e-14, info: 'variance' },
    ];
    for (const pt of c.points) {
      rows.push({ got: m.density(pt.k), exp: pt.pmf, rel: 1e-13, info: `pmf ${pt.k}` });
      rows.push({ got: m.cdf(pt.k), exp: pt.cdf, rel: 1e-13, info: `cdf ${pt.k}` });
      rows.push({ got: m.sf(pt.k), exp: pt.sf, rel: 1e-12, info: `sf ${pt.k}` });
    }
    for (const q of c.quantiles) rows.push({ got: m.quantile(q.p), exp: q.ppf, rel: 0, info: `ppf ${q.p}` });
    checkAll(rows);
  });
  it('losowanie: udział składników = wagi, wagi nie muszą sumować się do 1', () => {
    const m = D.mixtureDist([D.normalDist(12, 2), D.normalDist(25, 4)], [3, 2]);
    expect(m.weights).toEqual([0.6, 0.4]);
    const rng = new Rng(11);
    let first = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) if (m.sampleWithComponent(rng).component === 0) first++;
    expect(Math.abs(first / n - 0.6)).toBeLessThan(5 * Math.sqrt(0.24 / n));
  });
});

describe('wielomianowy', () => {
  it('pmf względem scipy', () => {
    const rows: Row[] = [];
    for (const c of data.multinomial) {
      const m = D.multinomialDist(c.n, c.p);
      rows.push({ got: m.pmf(c.counts), exp: num(c.pmf), rel: 1e-12, info: `pmf ${c.counts}` });
      rows.push({ got: m.logPmf(c.counts), exp: num(c.logpmf), rel: 1e-12, abs: 1e-13, info: `logpmf ${c.counts}` });
    }
    checkAll(rows);
  });
  it('losowanie: liczebności sumują się do n, średnie = n × szansa, kategoria o szansie 0 zawsze pusta', () => {
    const m = D.multinomialDist(200, [0.25, 0.2, 0.15, 0, 0.25, 0.15]);
    const rng = new Rng(3);
    const draws = m.sampleMany(rng, 4000);
    const sums = new Array(6).fill(0);
    for (const counts of draws) {
      expect(counts.reduce((s, x) => s + x, 0)).toBe(200);
      expect(counts[3]).toBe(0);
      counts.forEach((x, i) => (sums[i] += x));
    }
    sums.forEach((s, i) => {
      const sd = Math.sqrt(m.covariance[i][i] / 4000);
      expect(Math.abs(s / 4000 - m.mean[i])).toBeLessThanOrEqual(5 * sd + 1e-12);
    });
  });
});

describe('normalny wielowymiarowy', () => {
  it('gęstość, Mahalanobis, Cholesky, osie elipsoidy względem numpy / scipy', () => {
    for (const c of data.mvn) {
      const mvn = D.multivariateNormalDist(c.mean, c.cov);
      const rows: Row[] = [];
      c.cholesky.forEach((row: Num[], i: number) => row.forEach((v, j) => rows.push({ got: mvn.cholesky[i][j], exp: num(v), rel: 1e-14, abs: 1e-15, info: `L${i}${j}` })));
      for (const pt of c.points) {
        rows.push({ got: mvn.pdf(pt.x), exp: num(pt.pdf), rel: 1e-13, info: `pdf ${pt.x}` });
        rows.push({ got: mvn.logPdf(pt.x), exp: num(pt.logpdf), rel: 1e-13, info: `logpdf ${pt.x}` });
        rows.push({ got: mvn.mahalanobisSquared(pt.x), exp: pt.mahalanobis2, rel: 1e-13, abs: 1e-15, info: `m2 ${pt.x}` });
      }
      const e = mvn.ellipsoid(0.95);
      rows.push({ got: e.radius, exp: c.radius95, rel: 1e-13, info: 'radius95' });
      rows.push({ got: mvn.ellipsoid(0.5).radius, exp: c.radius50, rel: 1e-13, info: 'radius50' });
      e.axes.forEach((axis, i) => {
        rows.push({ got: axis.variance, exp: num(c.eigenvalues[i]), rel: 1e-12, info: `eig ${i}` });
        // kierunek osi z dokładnością do znaku
        const dot = axis.direction.reduce((s, v, j) => s + v * num(c.eigenvectors[i][j]), 0);
        rows.push({ got: Math.abs(dot), exp: 1, rel: 1e-12, info: `dir ${i}` });
        rows.push({ got: axis.halfLength, exp: c.radius95 * Math.sqrt(num(c.eigenvalues[i])), rel: 1e-12, info: `half ${i}` });
      });
      checkAll(rows);
      expect(close(mvn.fractionWithin(c.radius95), 0.95, 1e-13)).toBe(true);
      if (mvn.dimension === 2) {
        for (const p of mvn.ellipsePoints(0.95, 16)) expect(close(Math.sqrt(mvn.mahalanobisSquared(p)), c.radius95, 1e-12)).toBe(true);
      } else {
        expect(() => mvn.ellipsePoints(0.95)).toThrow();
      }
      expect(mvn.marginal(0).sd).toBe(Math.sqrt(c.cov[0][0]));
    }
  });
  it('losowanie 3D: średnia i kowariancja z próby zgodne z zadanymi', () => {
    const cov = [[2, 0.3, -0.4], [0.3, 1, 0.2], [-0.4, 0.2, 0.5]];
    const mvn = D.multivariateNormalDist([0, 1, -1], cov);
    const pts = mvn.sampleMany(new Rng(8), 40000);
    const mean = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(mean[i] - mvn.mean[i])).toBeLessThan(5 * Math.sqrt(cov[i][i] / pts.length));
      for (let j = 0; j < 3; j++) {
        const c = pts.reduce((s, p) => s + (p[i] - mean[i]) * (p[j] - mean[j]), 0) / (pts.length - 1);
        expect(Math.abs(c - cov[i][j])).toBeLessThan(0.05);
      }
    }
    // ułamek punktów wewnątrz elipsoidy 95%
    const r2 = mvn.ellipsoid(0.95).radius ** 2;
    const inside = pts.filter((p) => mvn.mahalanobisSquared(p) <= r2).length / pts.length;
    expect(Math.abs(inside - 0.95)).toBeLessThan(0.006);
  });
  it('Cholesky: L × Lᵀ odtwarza macierz', () => {
    const m = [[4, 1.2, 0.5], [1.2, 1, 0.1], [0.5, 0.1, 2]];
    const L = D.choleskyDecomposition(m);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += L[i][k] * L[j][k];
      expect(close(s, m[i][j], 1e-14, 1e-15)).toBe(true);
    }
  });
});

describe('losowanie krok po kroku i szybkie generatory', () => {
  const moments = (values: ArrayLike<number>): { mean: number; variance: number } => {
    let s = 0;
    for (let i = 0; i < values.length; i++) s += values[i];
    const mean = s / values.length;
    let ss = 0;
    for (let i = 0; i < values.length; i++) ss += (values[i] - mean) ** 2;
    return { mean, variance: ss / (values.length - 1) };
  };
  const n = 40000;
  it('openUniform w (0, 1); odwracanie dystrybuanty daje rozkład', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const u = D.openUniform(rng);
      expect(u > 0 && u < 1).toBe(true);
    }
    const e = D.exponentialDist(0.5);
    const v = Array.from({ length: n }, () => D.sampleByInversion(e, rng));
    const m = moments(v);
    expect(Math.abs(m.mean - 2)).toBeLessThan(5 * 2 / Math.sqrt(n));
  });
  it('Box–Muller: pierwsza liczba = Rng.normal(), para nieskorelowana o wariancji 1', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    expect(D.boxMullerPair(a)[0]).toBe(b.normal());
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = D.boxMullerPair(a);
      xs.push(x);
      ys.push(y);
    }
    const mx = moments(xs);
    const my = moments(ys);
    expect(Math.abs(mx.variance - 1)).toBeLessThan(0.03);
    expect(Math.abs(my.variance - 1)).toBeLessThan(0.03);
    const cov = xs.reduce((s, x, i) => s + (x - mx.mean) * (ys[i] - my.mean), 0) / n;
    expect(Math.abs(cov)).toBeLessThan(0.03);
  });
  it('metoda odrzucania: wynik pod krzywą, średnia liczba prób = pole prostokąta / pole pod krzywą', () => {
    const beta = D.betaDist(2, 5);
    const top = beta.pdf(0.2); // tryb = (a − 1)/(a + b − 2) = 0,2
    const rng = new Rng(9);
    let attempts = 0;
    const values: number[] = [];
    for (let i = 0; i < 20000; i++) {
      const r = D.sampleByRejection(rng, (x) => beta.pdf(x), 0, 1, top);
      attempts += r.attempts;
      values.push(r.value);
    }
    expect(Math.abs(attempts / 20000 - top)).toBeLessThan(0.05);
    expect(Math.abs(moments(values).mean - beta.mean)).toBeLessThan(5 * beta.sd / Math.sqrt(20000));
    const t = D.rejectionTrial(rng, (x) => beta.pdf(x), 0, 1, top);
    expect(t.accepted).toBe(t.y < beta.pdf(t.x));
    expect(() => D.sampleByRejection(rng, () => 0, 0, 1, 1, 10)).toThrow();
  });
  it('sampleIndex i metoda aliasów dają szanse proporcjonalne do wag', () => {
    const w = [5, 0, 1, 3, 1];
    const total = 10;
    const table = D.buildAliasTable(w);
    const rng = new Rng(12);
    const a = new Array(5).fill(0);
    const b = new Array(5).fill(0);
    for (let i = 0; i < n; i++) {
      a[D.sampleIndex(rng, w)]++;
      b[D.sampleAlias(table, rng)]++;
    }
    w.forEach((wi, i) => {
      const p = wi / total;
      const sd = Math.sqrt((p * (1 - p)) / n) + 1e-12;
      expect(Math.abs(a[i] / n - p)).toBeLessThan(5 * sd);
      expect(Math.abs(b[i] / n - p)).toBeLessThan(5 * sd);
    });
    expect(a[1]).toBe(0);
    expect(b[1]).toBe(0);
    expect(() => D.sampleIndex(rng, [0, 0])).toThrow();
  });
  it('gamma, beta, dwumianowy, Poissona, Dirichlet: momenty (także duże parametry)', () => {
    const rng = new Rng(77);
    const cases: [string, () => number, number, number][] = [
      ['gamma 0.3', () => D.sampleStandardGamma(rng, 0.3), 0.3, 0.3],
      ['gamma 7', () => D.sampleStandardGamma(rng, 7), 7, 7],
      ['beta', () => D.sampleBeta(rng, 2, 3), 0.4, 0.04],
      ['beta small', () => D.sampleBeta(rng, 0.2, 0.3), 0.4, (0.2 * 0.3) / (0.25 * 1.5)],
      ['binom small', () => D.sampleBinomial(rng, 20, 0.3), 6, 4.2],
      ['binom big', () => D.sampleBinomial(rng, 1e6, 0.3), 3e5, 2.1e5],
      ['binom p>1/2', () => D.sampleBinomial(rng, 1000, 0.9), 900, 90],
      ['poisson small', () => D.samplePoisson(rng, 3.5), 3.5, 3.5],
      ['poisson big', () => D.samplePoisson(rng, 1e5), 1e5, 1e5],
    ];
    for (const [label, f, mean, variance] of cases) {
      const v = Array.from({ length: n }, f);
      const m = moments(v);
      expect(Math.abs(m.mean - mean), label).toBeLessThan(5 * Math.sqrt(variance / n));
      expect(Math.abs(m.variance / variance - 1), label).toBeLessThan(0.06);
      if (label.startsWith('binom') || label.startsWith('poisson')) expect(v.every(Number.isInteger), label).toBe(true);
    }
    const dir = D.sampleDirichlet(rng, [1, 2, 3]);
    expect(close(dir.reduce((s, x) => s + x, 0), 1, 1e-14)).toBe(true);
  });
});

describe('mapa pokrewieństw', () => {
  it('węzły = katalog, krawędzie wskazują istniejące rozkłady i mają opis', () => {
    const ids = new Set(D.DISTRIBUTION_NODES.map((n) => n.id));
    expect(ids.size).toBe(D.DISTRIBUTION_CATALOG.length);
    for (const r of D.DISTRIBUTION_RELATIONS) {
      expect(ids.has(r.from), r.from).toBe(true);
      expect(ids.has(r.to), r.to).toBe(true);
      expect(r.description.length).toBeGreaterThan(10);
    }
  });
  it('przykłady liczbowe przejść granicznych: dystrybuanty bliskie zgodnie z deklaracją', () => {
    const bad: string[] = [];
    for (const r of D.DISTRIBUTION_RELATIONS) {
      if (!r.compare) continue;
      const from = D.makeDistribution(r.from, r.compare.fromParams);
      const to = D.makeDistribution(r.to, r.compare.toParams);
      const offset = r.compare.offset ?? 0;
      const scale = r.compare.scale ?? 1;
      let worst = 0;
      for (let i = 1; i < 100; i++) {
        const x = from.quantile(i / 100);
        worst = Math.max(worst, Math.abs(from.cdf(x) - to.cdf(offset + scale * x)));
      }
      if (worst > r.compare.maxCdfDifference) bad.push(`${r.from}→${r.to}: ${worst}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('wydajność (informacyjnie)', () => {
  it('pomiar czasów', () => {
    const rng = new Rng(1);
    const time = (label: string, count: number, f: () => unknown): void => {
      const start = performance.now();
      for (let i = 0; i < count; i++) f();
      console.log(`${label.padEnd(40)} ${(((performance.now() - start) / count) * 1e6).toFixed(0).padStart(7)} ns`);
    };
    const normal = D.normalDist(16.7, 2.4);
    const gamma = D.gammaDist(3, 2);
    const t = D.studentTDist(12);
    time('normalDist.sample', 1e6, () => normal.sample(rng));
    time('normalDist.sampleMany (na wartość)', 100, () => normal.sampleMany(rng, 1e4));
    time('gammaDist(3).sample', 2e5, () => gamma.sample(rng));
    time('sampleBinomial(1000, 0.3)', 2e5, () => D.sampleBinomial(rng, 1000, 0.3));
    time('samplePoisson(4)', 2e5, () => D.samplePoisson(rng, 4));
    time('sampleByInversion(normal)', 1e5, () => D.sampleByInversion(normal, rng));
    time('normalQuantile', 2e5, () => D.normalQuantile(rng.float()));
    time('tCdf(x, 12)', 2e5, () => D.tCdf(rng.normal(), 12));
    time('tQuantile(p, 12)', 2e4, () => t.quantile(rng.float()));
    time('chi2Quantile(p, 5)', 2e4, () => D.chi2Quantile(rng.float(), 5));
    time('binomialCdf(k, 1000, 0.3)', 1e5, () => D.binomialCdf(300, 1000, 0.3));
  });
});
