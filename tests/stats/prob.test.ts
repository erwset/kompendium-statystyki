import { describe, expect, it } from 'vitest';
import {
  bayes,
  binomialAtLeast,
  binomialAtMost,
  binomialBetween,
  binomialExactly,
  choose,
  conditional,
  frequencyStandardError,
  naturalFrequencies,
  normalCdf,
  normalPdf,
  probAtLeastOnce,
  probNone,
  table2x2,
} from '../../src/stats/prob';
import fixtureJson from '../fixtures/prob.json';

/** Wartości wzorcowe ze scipy i z arytmetyki na ułamkach — tests/fixtures/generate_fixtures.py. */
interface ProbFixture {
  binomial: Array<{ k: number; n: number; p: number; exactly: number; at_most: number; at_least: number }>;
  binomial_between: Array<{ from: number; to: number; n: number; p: number; value: number }>;
  choose: Array<{ n: number; k: number; value: number }>;
  choose_large: Array<{ n: number; k: number; value: number }>;
  at_least_once: Array<{ p: number; n: number; none: number; at_least_once: number }>;
  normal: Array<{ x: number; mean: number; sd: number; cdf: number; pdf: number }>;
  standard_error: Array<{ p: number; n: number; value: number }>;
  bayes: Array<Record<string, number | null>>;
  natural_frequencies: Array<Record<string, number | null>>;
  tables: Array<Record<string, number | null>>;
}
const fixture = fixtureJson as unknown as ProbFixture;

/** Zgodność względna; `abs` chroni porównania liczb bliskich najmniejszej reprezentowalnej. */
function expectClose(actual: number, expected: number, rel = 1e-12, abs = 1e-300, what = ''): void {
  const tolerance = rel * Math.abs(expected) + abs;
  if (!(Math.abs(actual - expected) <= tolerance)) {
    expect.fail(`${what} oczekiwano ${expected}, dostałem ${actual} (tolerancja ${tolerance})`);
  }
}

/** Porównanie pola wyniku z wzorcem; null we wzorcu znaczy „nie istnieje" → NaN. */
function expectField(actual: number, expected: number | null, what: string): void {
  if (expected === null) expect(actual, what).toBeNaN();
  else expectClose(actual, expected, 1e-12, 1e-15, what);
}

describe('prob — rozkład dwumianowy (scipy.stats.binom)', () => {
  it('dokładnie k, co najwyżej k, co najmniej k', () => {
    expect(fixture.binomial.length).toBeGreaterThan(80);
    for (const c of fixture.binomial) {
      const what = `k=${c.k}, n=${c.n}, p=${c.p}:`;
      expectClose(binomialExactly(c.k, c.n, c.p), c.exactly, 1e-9, 1e-300, `${what} dokładnie`);
      expectClose(binomialAtMost(c.k, c.n, c.p), c.at_most, 1e-9, 1e-300, `${what} co najwyżej`);
      expectClose(binomialAtLeast(c.k, c.n, c.p), c.at_least, 1e-9, 1e-300, `${what} co najmniej`);
    }
  });

  it('maleńkie ogony liczone bez utraty cyfr (nie jako „1 minus reszta")', () => {
    const tiny = fixture.binomial.filter((c) => c.at_least > 0 && c.at_least < 1e-20);
    expect(tiny.length).toBeGreaterThan(3);
    for (const c of tiny) expectClose(binomialAtLeast(c.k, c.n, c.p), c.at_least, 1e-9);
  });

  it('przedział od…do', () => {
    for (const c of fixture.binomial_between) {
      expectClose(binomialBetween(c.from, c.to, c.n, c.p), c.value, 1e-9, 1e-300, `od ${c.from} do ${c.to}, n=${c.n}:`);
    }
  });

  it('szanse wszystkich wyników sumują się do 1; „co najwyżej" + „co najmniej następny" = 1', () => {
    let total = 0;
    for (let k = 0; k <= 60; k++) total += binomialExactly(k, 60, 0.3);
    expect(total).toBeCloseTo(1, 12);
    expect(binomialAtMost(17, 60, 0.3) + binomialAtLeast(18, 60, 0.3)).toBeCloseTo(1, 12);
    expect(binomialAtMost(60, 60, 0.3)).toBeCloseTo(1, 12);
    expect(binomialAtLeast(0, 60, 0.3)).toBeCloseTo(1, 12);
  });

  it('przypadki brzegowe: p = 0, p = 1, k poza zakresem, k niecałkowite', () => {
    expect(binomialExactly(0, 10, 0)).toBe(1);
    expect(binomialExactly(1, 10, 0)).toBe(0);
    expect(binomialExactly(10, 10, 1)).toBe(1);
    expect(binomialAtLeast(1, 10, 0)).toBe(0);
    expect(binomialAtMost(9, 10, 1)).toBe(0);
    expect(binomialExactly(-1, 10, 0.3)).toBe(0);
    expect(binomialExactly(11, 10, 0.3)).toBe(0);
    expect(binomialExactly(2.5, 10, 0.3)).toBe(0);
    expect(binomialAtMost(2.5, 10, 0.3)).toBe(binomialAtMost(2, 10, 0.3));
    expect(binomialAtLeast(2.5, 10, 0.3)).toBe(binomialAtLeast(3, 10, 0.3));
    expect(binomialAtMost(-1, 10, 0.3)).toBe(0);
    expect(() => binomialExactly(1, 10, 1.5)).toThrow();
    expect(() => binomialExactly(1, -1, 0.5)).toThrow();
  });

  it('zadanie 2 z lekcji 2.1: 6 na 10 mniej zaskakuje niż 600 na 1000 (przy szansie 30%)', () => {
    const small = binomialAtLeast(6, 10, 0.3);
    const large = binomialAtLeast(600, 1000, 0.3);
    expect(small).toBeGreaterThan(0.04);
    expect(small).toBeLessThan(0.05);
    expect(large).toBeLessThan(1e-80);
    expect(large).toBeGreaterThan(0);
  });
});

describe('prob — liczba sposobów wyboru', () => {
  it('zgadza się ze scipy.special.comb (dokładnie)', () => {
    for (const c of fixture.choose) expect(choose(c.n, c.k), `choose(${c.n}, ${c.k})`).toBe(c.value);
  });

  it('duże wartości — z dokładnością liczby zmiennoprzecinkowej', () => {
    for (const c of fixture.choose_large) expectClose(choose(c.n, c.k), c.value, 1e-12);
  });

  it('6 i 6 sesji → 924 podziały; poza zakresem 0', () => {
    expect(choose(12, 6)).toBe(924);
    expect(choose(8, 4)).toBe(70);
    expect(choose(5, 6)).toBe(0);
    expect(choose(5, -1)).toBe(0);
    expect(() => choose(2.5, 1)).toThrow();
  });
});

describe('prob — „ani razu" i „co najmniej raz"', () => {
  it('zgadza się ze scipy', () => {
    for (const c of fixture.at_least_once) {
      expectClose(probNone(c.p, c.n), c.none, 1e-12, 1e-300, `ani razu p=${c.p}, n=${c.n}:`);
      expectClose(probAtLeastOnce(c.p, c.n), c.at_least_once, 1e-12, 1e-300, `co najmniej raz p=${c.p}, n=${c.n}:`);
    }
  });

  it('liczba kontrolna (zadanie 5 lekcji 2.1): 0,99^100 ≈ 0,366 → ok. 7 światów z 20', () => {
    const none = probNone(0.01, 100);
    expect(none).toBeCloseTo(0.99 ** 100, 14);
    expect(none).toBeCloseTo(0.366, 3);
    expect(Math.round(20 * none)).toBe(7);
    expect(probAtLeastOnce(0.01, 100)).toBeCloseTo(1 - 0.366, 3);
    // to samo co „dokładnie 0 razy" w rozkładzie dwumianowym
    expect(binomialExactly(0, 100, 0.01)).toBeCloseTo(none, 14);
  });

  it('bardzo małe szanse nie giną w zaokrągleniach', () => {
    // 1 − (1 − 1e-12)^3 liczone naiwnie traci prawie wszystkie cyfry
    expectClose(probAtLeastOnce(1e-12, 3), 3e-12, 1e-11);
  });
});

describe('prob — rozkład normalny (scipy.stats.norm)', () => {
  it('dystrybuanta w środku i w obu ogonach', () => {
    for (const c of fixture.normal) {
      expectClose(normalCdf(c.x, c.mean, c.sd), c.cdf, 1e-12, 1e-300, `cdf(${c.x}; ${c.mean}, ${c.sd}):`);
    }
  });

  it('gęstość', () => {
    for (const c of fixture.normal) {
      expectClose(normalPdf(c.x, c.mean, c.sd), c.pdf, 1e-12, 1e-300, `pdf(${c.x}; ${c.mean}, ${c.sd}):`);
    }
  });

  it('reguła 68–95–99,7, symetria i krańce', () => {
    expect(normalCdf(1) - normalCdf(-1)).toBeCloseTo(0.6827, 4);
    expect(normalCdf(2) - normalCdf(-2)).toBeCloseTo(0.9545, 4);
    expect(normalCdf(3) - normalCdf(-3)).toBeCloseTo(0.9973, 4);
    expect(normalCdf(0)).toBe(0.5);
    for (const z of [0.3, 1.7, 2.999, 3.001, 4.2, 7]) expect(normalCdf(z) + normalCdf(-z)).toBeCloseTo(1, 14);
    expect(normalCdf(Infinity)).toBe(1);
    expect(normalCdf(-Infinity)).toBe(0);
    expect(normalCdf(NaN)).toBeNaN();
  });

  it('rośnie bez skoków na styku szeregu i ułamka łańcuchowego (|z| = 3)', () => {
    let previous = normalCdf(-3.01);
    for (let z = -3.0099; z <= -2.99; z += 0.0001) {
      const now = normalCdf(z);
      expect(now).toBeGreaterThan(previous);
      previous = now;
    }
  });
});

describe('prob — błąd standardowy częstości (lejek z lekcji 2.1)', () => {
  it('zgadza się ze wzorcem', () => {
    for (const c of fixture.standard_error) expectClose(frequencyStandardError(c.p, c.n), c.value, 1e-13, 1e-300);
  });

  it('cztery razy więcej wejść → lejek dwa razy węższy', () => {
    expect(frequencyStandardError(0.3, 400) / frequencyStandardError(0.3, 100)).toBeCloseTo(0.5, 12);
    expect(frequencyStandardError(0.3, 0)).toBeNaN();
  });

  it('zadanie 3 z lekcji 2.1: szansa zmieszczenia się w pasie 0,25–0,35 — normalne przybliżenie bliskie dokładnemu', () => {
    const p = 0.3;
    for (const n of [200, 400, 1000]) {
      const se = frequencyStandardError(p, n);
      const approx = normalCdf(0.35, p, se) - normalCdf(0.25, p, se);
      const exact = binomialBetween(0.25 * n, 0.35 * n, n, p);
      expect(Math.abs(approx - exact)).toBeLessThan(0.03);
    }
    // im więcej wejść, tym pewniej świat mieści się w pasie
    expect(binomialBetween(100, 140, 400, p)).toBeGreaterThan(binomialBetween(50, 70, 200, p));
  });
});

describe('prob — wzór Bayesa (arytmetyka dokładna na ułamkach)', () => {
  it('bayes: wszystkie pola', () => {
    for (const c of fixture.bayes) {
      const got = bayes({ prior: c.prior as number, sensitivity: c.sensitivity as number, falseAlarmRate: c.falseAlarmRate as number });
      const what = `prior=${c.prior}, czułość=${c.sensitivity}, fałszywe=${c.falseAlarmRate}:`;
      for (const key of ['pTrueAlarm', 'pFalseAlarm', 'pAlarm', 'posterior', 'pMissed', 'pTrueQuiet', 'pNoAlarm', 'posteriorNoAlarm'] as const) {
        expectField(got[key], c[key], `${what} ${key}`);
      }
    }
  });

  it('naturalFrequencies: całe klocki', () => {
    for (const c of fixture.natural_frequencies) {
      const got = naturalFrequencies({
        n: c.n as number,
        prior: c.prior as number,
        sensitivity: c.sensitivity as number,
        falseAlarmRate: c.falseAlarmRate as number,
      });
      const what = `n=${c.n}, prior=${c.prior}, czułość=${c.sensitivity}, fałszywe=${c.falseAlarmRate}:`;
      for (const key of ['sick', 'healthy', 'truePositives', 'falseNegatives', 'falsePositives', 'trueNegatives', 'alarms', 'quiet'] as const) {
        expect(got[key], `${what} ${key}`).toBe(c[key]);
      }
      expectField(got.posterior, c.posterior, `${what} posterior`);
      expectField(got.posteriorNoAlarm, c.posteriorNoAlarm, `${what} posteriorNoAlarm`);
      // klocki zawsze się bilansują
      expect(got.sick + got.healthy).toBe(got.n);
      expect(got.alarms + got.quiet).toBe(got.n);
    }
  });

  it('liczby kontrolne lekcji 2.7: 2000 klocków, 1%, 95%, 5% → 20, 1980, 19, 99; 19/118 ≈ 0,161', () => {
    const blocks = naturalFrequencies({ n: 2000, prior: 0.01, sensitivity: 0.95, falseAlarmRate: 0.05 });
    expect(blocks.sick).toBe(20);
    expect(blocks.healthy).toBe(1980);
    expect(blocks.truePositives).toBe(19);
    expect(blocks.falsePositives).toBe(99);
    expect(blocks.alarms).toBe(118);
    expect(blocks.posterior).toBe(19 / 118);
    expect(blocks.posterior).toBeCloseTo(0.161, 3);
    expect(Math.round(blocks.posterior * 100)).toBe(16);
    // wersja na szansach daje to samo (tu klocki dzielą się bez reszty)
    const exact = bayes({ prior: 0.01, sensitivity: 0.95, falseAlarmRate: 0.05 });
    expect(exact.posterior).toBeCloseTo(19 / 118, 12);
    expect(exact.pAlarm).toBeCloseTo(118 / 2000, 12);
  });

  it('krok 7 lekcji 2.7: częstość problemu 1% → 16%, 10% → 68%, 50% → 95%', () => {
    const at = (prior: number): number => Math.round(bayes({ prior, sensitivity: 0.95, falseAlarmRate: 0.05 }).posterior * 100);
    expect(at(0.01)).toBe(16);
    expect(at(0.1)).toBe(68);
    expect(at(0.5)).toBe(95);
    const blocks = (prior: number): number =>
      Math.round(naturalFrequencies({ n: 2000, prior, sensitivity: 0.95, falseAlarmRate: 0.05 }).posterior * 100);
    expect(blocks(0.01)).toBe(16);
    expect(blocks(0.1)).toBe(68);
    expect(blocks(0.5)).toBe(95);
  });

  it('krok 8 lekcji 2.7: drugi niezależny alarm — wynik pierwszego staje się punktem wyjścia', () => {
    const first = bayes({ prior: 0.01, sensitivity: 0.95, falseAlarmRate: 0.05 });
    const second = bayes({ prior: first.posterior, sensitivity: 0.95, falseAlarmRate: 0.05 });
    // dokładnie: 0,01·0,95² / (0,01·0,95² + 0,99·0,05²)
    const direct = (0.01 * 0.95 ** 2) / (0.01 * 0.95 ** 2 + 0.99 * 0.05 ** 2);
    expect(second.posterior).toBeCloseTo(direct, 12);
    expect(second.posterior).toBeGreaterThan(0.78);
    expect(second.posterior).toBeLessThan(0.79);
  });

  it('zadanie 1 lekcji 2.7 (2%, 90%, 3%) i brak alarmu', () => {
    const r = bayes({ prior: 0.02, sensitivity: 0.9, falseAlarmRate: 0.03 });
    expect(r.posterior).toBeCloseTo(0.018 / (0.018 + 0.0294), 12);
    expect(r.posteriorNoAlarm).toBeLessThan(0.0022);
    expect(r.pAlarm + r.pNoAlarm).toBeCloseTo(1, 12);
    expect(bayes({ prior: 0, sensitivity: 0.9, falseAlarmRate: 0 }).posterior).toBeNaN();
    expect(() => bayes({ prior: 1.2, sensitivity: 0.9, falseAlarmRate: 0.03 })).toThrow();
  });

  it('zaokrąglanie do całych klocków: połówki w górę mimo błędów zaokrągleń', () => {
    // 50 × 0,01 = 0,5 → 1 klocek; 200 × 0,025 = 5; 5 × 0,5 = 2,5 → 3
    expect(naturalFrequencies({ n: 50, prior: 0.01, sensitivity: 0.95, falseAlarmRate: 0.05 }).sick).toBe(1);
    const r = naturalFrequencies({ n: 200, prior: 0.025, sensitivity: 0.5, falseAlarmRate: 0.05 });
    expect(r.sick).toBe(5);
    expect(r.truePositives).toBe(3);
  });
});

describe('prob — tabela 2×2 (lekcja 2.4)', () => {
  it('wszystkie szanse zgodne z ułamkami', () => {
    const keys = [
      'total', 'countA', 'countB', 'pA', 'pB', 'pNotA', 'pNotB', 'pAandB', 'pAorB',
      'pAgivenB', 'pBgivenA', 'pAgivenNotB', 'pBgivenNotA', 'pAandBIfIndependent',
    ] as const;
    for (const c of fixture.tables) {
      const got = table2x2({ both: c.both as number, onlyA: c.onlyA as number, onlyB: c.onlyB as number, neither: c.neither as number });
      for (const key of keys) expectField(got[key], c[key], `tabela ${c.both}/${c.onlyA}/${c.onlyB}/${c.neither}: ${key}`);
    }
  });

  it('pytanie lekcji 2.4: 70% awarii na mocnym sprzęcie, a mimo to słaby jest bardziej awaryjny', () => {
    // A = awaria, B = słaby sprzęt; 1000 sesji, 100 słabych (27 awarii), 900 mocnych (63 awarie)
    const t = table2x2({ both: 27, onlyA: 63, onlyB: 73, neither: 837 });
    expect(t.pA).toBeCloseTo(0.09, 12);
    expect(1 - t.pBgivenA).toBeCloseTo(0.7, 12); // 70% awarii jest na mocnym sprzęcie (63 / 90)
    expect(t.pAgivenB).toBeCloseTo(0.27, 12); // wśród słabych: 27 / 100
    expect(t.pAgivenNotB).toBeCloseTo(0.07, 12); // wśród mocnych: 63 / 900
    expect(t.pAgivenB).toBeGreaterThan(3 * t.pAgivenNotB);
    // dwa kierunki warunku to dwie różne liczby: 27 / 100 kontra 27 / 90
    expect(t.pBgivenA).toBeCloseTo(0.3, 12);
    expect(Math.abs(t.pAgivenB - t.pBgivenA)).toBeGreaterThan(0.02);
    // „lub": suma minus część wspólna
    expect(t.pAorB).toBeCloseTo(t.pA + t.pB - t.pAandB, 12);
  });

  it('niezależność: równy udział awarii w obu grupach ⇔ szansa (A i B) = szansa A × szansa B', () => {
    const independent = table2x2({ both: 25, onlyA: 75, onlyB: 225, neither: 675 });
    expect(independent.pAgivenB).toBeCloseTo(independent.pAgivenNotB, 12);
    expect(independent.pAandB).toBeCloseTo(independent.pAandBIfIndependent, 12);
    const dependent = table2x2({ both: 30, onlyA: 70, onlyB: 70, neither: 830 });
    expect(Math.abs(dependent.pAandB - dependent.pAandBIfIndependent)).toBeGreaterThan(0.01);
  });

  it('pusty świat daje NaN; conditional = oba / warunek', () => {
    expect(table2x2({ both: 0, onlyA: 3, onlyB: 0, neither: 7 }).pAgivenB).toBeNaN();
    expect(conditional(19, 118)).toBe(19 / 118);
    expect(conditional(1, 0)).toBeNaN();
    expect(() => table2x2({ both: -1, onlyA: 3, onlyB: 0, neither: 7 })).toThrow();
  });
});
