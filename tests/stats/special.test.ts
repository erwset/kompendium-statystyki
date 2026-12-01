/**
 * Testy funkcji specjalnych (src/stats/special.ts) względem scipy.special i mpmath (50 cyfr)
 * z tests/fixtures/dist.json (generator: tests/fixtures/generate_dist.py).
 * Wzorzec: gdy fixture ma pole `mp` (mpmath), porównujemy z nim — scipy sam gubi cyfry np. w ln Γ blisko 1.
 */
import { describe, expect, it } from 'vitest';
import * as S from '../../src/stats/special';
import fx from '../fixtures/dist.json';

const num = (v: number | string | null | undefined): number => (typeof v === 'string' ? Number(v) : (v as number));

/** Czy a ≈ e: |a − e| ≤ rel·|e| + abs; nieskończoności i NaN muszą się zgadzać dokładnie. */
function close(a: number, e: number, rel: number, abs = 0): boolean {
  if (Number.isNaN(e)) return Number.isNaN(a);
  if (!Number.isFinite(e)) return a === e;
  return Math.abs(a - e) <= rel * Math.abs(e) + abs;
}

/** Zbiera wszystkie niezgodności i pokazuje je naraz (łatwiej diagnozować niż pierwszy błąd). */
function checkAll(rows: { got: number; exp: number; rel: number; abs?: number; info: string }[]): void {
  const bad = rows.filter((r) => !close(r.got, r.exp, r.rel, r.abs ?? 0)).map((r) => `${r.info}: got ${r.got}, exp ${r.exp}`);
  expect(bad).toEqual([]);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sp: any = (fx as any).special;

describe('funkcja gamma, silnia, współczynnik dwumianowy, beta', () => {
  it('logGamma zgodne z mpmath (względnie 1e-13, bezwzględnie 1e-15 przy zerach ln Γ)', () => {
    checkAll(sp.gammaln.map((c: { x: number; value: number | string; mp: number | string | null }) => ({
      got: S.logGamma(c.x), exp: num(c.mp ?? c.value), rel: 1e-13, abs: 1e-15, info: `x=${c.x}`,
    })));
  });
  it('gammaFunction zgodne ze scipy', () => {
    checkAll(sp.gamma.map((c: { x: number; value: number | string }) => ({ got: S.gammaFunction(c.x), exp: num(c.value), rel: 1e-13, info: `x=${c.x}` })));
    expect(S.gammaFunction(5)).toBe(24);
    expect(S.gammaFunction(0)).toBeNaN();
    expect(S.gammaFunction(-2)).toBeNaN();
    expect(S.gammaFunction(172)).toBe(Infinity);
  });
  it('logFactorial i logChoose', () => {
    checkAll(sp.logfactorial.map((c: { n: number; value: number | string }) => ({ got: S.logFactorial(c.n), exp: num(c.value), rel: 1e-14, info: `n=${c.n}` })));
    checkAll(sp.logchoose.map((c: { n: number; k: number; value: number | string }) => ({
      got: S.logChoose(c.n, c.k), exp: num(c.value), rel: 1e-13, abs: 1e-15, info: `n=${c.n} k=${c.k}`,
    })));
    expect(S.logFactorial(0)).toBe(0);
    expect(S.logFactorial(-1)).toBeNaN();
    expect(S.logFactorial(2.5)).toBeNaN();
    expect(S.logChoose(5, 6)).toBe(-Infinity);
    expect(S.logChoose(5, -1)).toBe(-Infinity);
    expect(Math.exp(S.logChoose(52, 5))).toBeCloseTo(2598960, 6);
  });
  it('logBeta zgodne z mpmath, także dla parametrów rzędu milionów', () => {
    checkAll(sp.betaln.map((c: { a: number; b: number; value: number | string; mp: number | string | null }) => ({
      got: S.logBeta(c.a, c.b), exp: num(c.mp ?? c.value), rel: 1e-12, abs: 1e-14, info: `a=${c.a} b=${c.b}`,
    })));
    expect(S.logBeta(0, 1)).toBeNaN();
  });
  it('stirlingCorrection i binomialDeviance — własności', () => {
    // porównanie z wzorem wprost tylko dla umiarkowanych x (dalej sam wzór wprost traci cyfry)
    for (const x of [0.5, 1, 3, 9.99, 10, 50]) {
      const direct = S.logGamma(x) - ((x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI));
      expect(close(S.stirlingCorrection(x), direct, 1e-9, 1e-13)).toBe(true);
    }
    expect(close(S.stirlingCorrection(1e6), 1 / 12e6, 1e-9)).toBe(true);
    // dev(x, m) = x ln(x/m) + m − x ≥ 0, = 0 dla x = m, ciągłe przez próg szeregu
    expect(S.binomialDeviance(5, 5)).toBe(0);
    expect(S.binomialDeviance(0, 3)).toBe(3);
    for (const [x, m] of [[3, 7], [1e6, 1e6 + 10], [100, 89], [100, 91]]) {
      const direct = x * Math.log(x / m) + m - x;
      expect(S.binomialDeviance(x, m)).toBeGreaterThanOrEqual(0);
      expect(close(S.binomialDeviance(x, m), direct, 1e-7, 1e-9)).toBe(true); // wzór wprost gubi ok. 1e-10 przy x = 1e6
    }
  });
});

describe('niepełna funkcja gamma', () => {
  it('gammaP i gammaQ zgodne ze scipy (względnie 1e-12, ogony > 1e-300)', () => {
    const rows = [];
    for (const c of sp.gammainc) {
      const p = num(c.p);
      const q = num(c.q);
      if (p > 1e-300 || p === 0) rows.push({ got: S.gammaP(c.a, c.x), exp: p, rel: 1e-12, info: `P a=${c.a} x=${c.x}` });
      if (q > 1e-300 || q === 0) rows.push({ got: S.gammaQ(c.a, c.x), exp: q, rel: 1e-12, info: `Q a=${c.a} x=${c.x}` });
    }
    checkAll(rows);
  });
  it('odwrotności gammaPInverse / gammaQInverse', () => {
    const rows = [];
    for (const c of sp.gammaincinv) {
      rows.push({ got: S.gammaPInverse(c.a, c.p), exp: num(c.x_p), rel: 1e-12, abs: 1e-300, info: `Pinv a=${c.a} p=${c.p}` });
      rows.push({ got: S.gammaQInverse(c.a, c.p), exp: num(c.x_q), rel: 1e-12, abs: 1e-300, info: `Qinv a=${c.a} q=${c.p}` });
    }
    checkAll(rows);
  });
  it('brzegi i własności: P + Q = 1, P rośnie, odwrotność odwraca', () => {
    expect(S.gammaP(2, 0)).toBe(0);
    expect(S.gammaQ(2, 0)).toBe(1);
    expect(S.gammaP(2, Infinity)).toBe(1);
    expect(S.gammaP(0, 1)).toBeNaN();
    expect(S.gammaP(1, -1)).toBeNaN();
    expect(S.gammaPInverse(3, 0)).toBe(0);
    expect(S.gammaPInverse(3, 1)).toBe(Infinity);
    expect(S.gammaPInverse(3, 1.5)).toBeNaN();
    for (const a of [0.3, 1, 4.5, 60, 2000]) {
      let previous = 0;
      for (let i = 1; i <= 40; i++) {
        const x = (a + 5 * Math.sqrt(a) + 5) * (i / 40);
        const p = S.gammaP(a, x);
        expect(p).toBeGreaterThanOrEqual(previous);
        expect(close(p + S.gammaQ(a, x), 1, 1e-14)).toBe(true);
        if (p > 1e-12 && p < 1 - 1e-12) expect(close(S.gammaPInverse(a, p), x, 1e-10)).toBe(true);
        previous = p;
      }
    }
    expect(close(S.gammaP(1, 2), 1 - Math.exp(-2), 1e-15)).toBe(true); // P(1, x) = 1 − e^(−x)
  });
});

describe('niepełna funkcja beta', () => {
  it('betaIncomplete / betaIncompleteComplement zgodne ze scipy (1e-12; 1e-10 dla parametru ≥ 1e5)', () => {
    const rows = [];
    for (const c of sp.betainc) {
      const tol = Math.max(c.a, c.b) >= 1e5 ? 1e-10 : 1e-12;
      const lower = num(c.lower);
      const upper = num(c.upper);
      // scipy bywa niespójne samo ze sobą (np. betaincc(½, ½, 2,5e-12) = 0,99999900000840 zamiast 0,999999 —
      // dokładnie I_x(½, ½) = (2/π)·arcsin(pierwiastek z x) = 1e-6); takie wiersze sprawdzamy tylko po stronie mniejszej
      if (Math.abs(lower + upper - 1) > 1e-13) {
        if (lower < upper) rows.push({ got: S.betaIncomplete(c.a, c.b, c.x), exp: lower, rel: 1e-12, info: `I* a=${c.a} b=${c.b} x=${c.x}` });
        else rows.push({ got: S.betaIncompleteComplement(c.a, c.b, c.x), exp: upper, rel: 1e-12, info: `1-I* a=${c.a} b=${c.b} x=${c.x}` });
        continue;
      }
      if (lower > 1e-300) rows.push({ got: S.betaIncomplete(c.a, c.b, c.x), exp: lower, rel: tol, info: `I a=${c.a} b=${c.b} x=${c.x}` });
      if (upper > 1e-300) rows.push({ got: S.betaIncompleteComplement(c.a, c.b, c.x), exp: upper, rel: tol, info: `1-I a=${c.a} b=${c.b} x=${c.x}` });
    }
    checkAll(rows);
  });
  it('odwrotności (wynik poniżej najmniejszej liczby znormalizowanej: scipy obcina do 2,2e-308, my dajemy ≤ 1e-300)', () => {
    const rows = [];
    for (const c of sp.betaincinv) {
      for (const [got, expRaw, tag] of [
        [S.betaIncompleteInverse(c.a, c.b, c.p), c.x_p, 'Iinv'],
        [S.betaIncompleteComplementInverse(c.a, c.b, c.p), c.x_q, 'Icinv'],
      ] as [number, number | string, string][]) {
        const exp = num(expRaw);
        if (exp <= 2.3e-308) expect(got, `${tag} a=${c.a} b=${c.b} p=${c.p}`).toBeLessThanOrEqual(1e-300);
        else rows.push({ got, exp, rel: 1e-10, info: `${tag} a=${c.a} b=${c.b} p=${c.p}` });
      }
    }
    checkAll(rows);
  });
  it('brzegi i własności: symetria, zgodność z rozkładem jednostajnym, maleńkie x', () => {
    expect(S.betaIncomplete(2, 3, 0)).toBe(0);
    expect(S.betaIncomplete(2, 3, 1)).toBe(1);
    expect(S.betaIncomplete(2, 3, 1.1)).toBeNaN();
    expect(S.betaIncomplete(0, 3, 0.5)).toBeNaN();
    expect(close(S.betaIncomplete(1, 1, 0.37), 0.37, 1e-15)).toBe(true);
    // I_x(½, ½) = (2/π)·arcsin(pierwiastek z x) — także dla x tak małego, że 1 − x = 1 w arytmetyce
    for (const x of [1e-30, 1e-18, 1e-6, 0.3]) {
      expect(close(S.betaIncomplete(0.5, 0.5, x), (2 / Math.PI) * Math.asin(Math.sqrt(x)), 1e-13)).toBe(true);
    }
    for (const [a, b, x] of [[2.5, 7, 0.2], [30, 40, 0.45], [0.2, 0.3, 0.9]]) {
      expect(close(S.betaIncomplete(a, b, x), S.betaIncompleteComplement(b, a, 1 - x), 1e-12)).toBe(true);
      const both = S.betaIncompleteXY(a, b, x);
      expect(close(both.lower + both.upper, 1, 1e-14)).toBe(true);
      const p = S.betaIncomplete(a, b, x);
      const inv = S.betaIncompleteInverseXY(a, b, p, 1 - p);
      expect(close(inv.x, x, 1e-10)).toBe(true);
      expect(close(inv.y, 1 - x, 1e-10)).toBe(true);
    }
    expect(S.betaIncompleteInverse(2, 2, 0)).toBe(0);
    expect(S.betaIncompleteInverse(2, 2, 1)).toBe(1);
  });
});

describe('funkcja błędu', () => {
  it('erf, erfc zgodne ze scipy (erfc dokładne w ogonie)', () => {
    const rows = [];
    for (const c of sp.erf) {
      rows.push({ got: S.erf(c.x), exp: num(c.erf), rel: 1e-14, abs: 1e-310, info: `erf x=${c.x}` });
      rows.push({ got: S.erfc(c.x), exp: num(c.erfc), rel: 1e-13, info: `erfc x=${c.x}` });
    }
    checkAll(rows);
  });
  it('erfInverse, erfcInverse zgodne ze scipy', () => {
    checkAll(sp.erfinv.map((c: { y: number; value: number | string }) => ({ got: S.erfInverse(c.y), exp: num(c.value), rel: 1e-14, info: `y=${c.y}` })));
    checkAll(sp.erfcinv.map((c: { q: number; value: number | string }) => ({ got: S.erfcInverse(c.q), exp: num(c.value), rel: 1e-13, info: `q=${c.q}` })));
  });
  it('brzegi i własności', () => {
    expect(S.erf(0)).toBe(0);
    expect(S.erf(Infinity)).toBe(1);
    expect(S.erf(-Infinity)).toBe(-1);
    expect(S.erfc(-Infinity)).toBe(2);
    expect(S.erfc(30)).toBe(0);
    expect(S.erf(NaN)).toBeNaN();
    expect(S.erfInverse(1)).toBe(Infinity);
    expect(S.erfInverse(-1)).toBe(-Infinity);
    expect(S.erfInverse(1.5)).toBeNaN();
    expect(S.erfcInverse(0)).toBe(Infinity);
    expect(S.erfcInverse(2)).toBe(-Infinity);
    expect(S.erfcInverse(-0.1)).toBeNaN();
    for (const x of [-3, -1.2, -0.01, 0.4, 1.7, 2.6, 5]) {
      expect(close(S.erf(x), -S.erf(-x), 1e-15)).toBe(true); // nieparzystość
      expect(close(S.erf(x) + S.erfc(x), 1, 2e-16)).toBe(true);
      expect(close(S.erfInverse(S.erf(x)), x, x > 4 ? 1e-6 : 1e-12)).toBe(true);
    }
  });
});

describe('wydajność (informacyjnie)', () => {
  it('pomiar czasów', () => {
    const time = (label: string, n: number, f: (i: number) => number): void => {
      let sink = 0;
      const start = performance.now();
      for (let i = 0; i < n; i++) sink += f(i);
      const perCall = ((performance.now() - start) / n) * 1e6;
      console.log(`${label.padEnd(36)} ${perCall.toFixed(0).padStart(6)} ns/wywołanie`, Number.isNaN(sink) ? '' : '');
    };
    time('logGamma', 200000, (i) => S.logGamma(0.5 + (i % 1000) * 0.37));
    time('erfc', 200000, (i) => S.erfc(-3 + (i % 1000) * 0.008));
    time('gammaP(a ~ 5, x)', 100000, (i) => S.gammaP(5, (i % 1000) * 0.015));
    time('betaIncomplete(a ~ 10, b ~ 20)', 100000, (i) => S.betaIncomplete(10, 20, (i % 999 + 1) / 1000));
    time('erfcInverse', 100000, (i) => S.erfcInverse((i % 999 + 1) / 500));
    time('betaIncompleteInverse', 20000, (i) => S.betaIncompleteInverse(5, 12, (i % 999 + 1) / 1000));
  });
});
