import { describe, expect, it } from 'vitest';
import { mean, median, percentile } from '../../src/stats/describe';
import {
  countExtreme,
  countPartitions,
  difference,
  exactPermutationTest,
  groupStatistic,
  pValueAfter,
  pValueDoubled,
  pValueFromCount,
  permutationDiffs,
  permutationTest,
  runExperiments,
  shuffledLabels,
  tieTolerance,
  type Alternative,
  type ExperimentSeries,
  type Statistic,
  drawSplit,
} from '../../src/stats/permutation';
import { Rng } from '../../src/stats/rng';
import fixtureJson from '../fixtures/permutation.json';

/**
 * Wartości wzorcowe — tests/fixtures/generate_fixtures.py:
 *   scipy    : scipy.stats.permutation_test(permutation_type='independent', n_resamples=inf) — tryb dokładny,
 *   rational : wyliczenie wszystkich podziałów na ułamkach zwykłych (bez błędów zaokrągleń).
 */
interface ScipyExact {
  observed: number;
  less: number;
  greater: number;
  'two-sided': number;
  partitions: number;
  null_min: number;
  null_max: number;
  null_mean: number;
  null_sd: number;
  null_sorted?: number[];
}
interface RationalExact {
  observed: number;
  partitions: number;
  less: number;
  greater: number;
  two_sided: number;
  two_sided_equals_doubled: boolean;
  doubled_p: number;
}
type StatName = 'mean' | 'median' | 'p95';
interface PermutationFixture {
  exact: Record<
    string,
    {
      before: number[];
      after: number[];
      statistics: Record<StatName, { scipy: ScipyExact; rational: RationalExact; scipy_agrees_with_rational: boolean }>;
    }
  >;
  tie_failure: { before: number[]; after: number[]; scipy: ScipyExact; rational: RationalExact };
  grouped: {
    before: number[];
    after: number[];
    units_before: number[];
    units_after: number[];
    statistics: Record<StatName, RationalExact>;
    scipy_samples_shuffled_less_p: number;
  };
  monte_carlo: {
    before: number[];
    after: number[];
    resamples: number;
    statistics: Record<StatName, { observed: number; less: number; greater: number; 'two-sided': number }>;
  };
}
const fixture = fixtureJson as unknown as PermutationFixture;

const STATS: StatName[] = ['mean', 'median', 'p95'];
const ALTERNATIVES: Alternative[] = ['less', 'greater', 'two-sided'];

function expectClose(actual: number, expected: number, tolerance: number, what = ''): void {
  if (!(Math.abs(actual - expected) <= tolerance)) {
    expect.fail(`${what} oczekiwano ${expected}, dostałem ${actual} (tolerancja ${tolerance})`);
  }
}

/** Różnica miar dla podziału opisanego etykietami (0 = „przed", 1 = „po") — niezależne przeliczenie. */
function diffFromLabels(pooled: number[], labels: Uint8Array, stat: (xs: number[]) => number): number {
  const a = pooled.filter((_, i) => labels[i] === 0);
  const b = pooled.filter((_, i) => labels[i] === 1);
  return stat(b) - stat(a);
}

const plainStat: Record<StatName, (xs: number[]) => number> = {
  mean,
  median,
  p95: (xs) => percentile(xs, 95),
};

describe('test permutacyjny DOKŁADNY — zgodność ze scipy.stats.permutation_test (tryb dokładny)', () => {
  for (const [name, set] of Object.entries(fixture.exact)) {
    for (const stat of STATS) {
      const { scipy, rational, scipy_agrees_with_rational } = set.statistics[stat];

      it(`${name}, ${stat}: wartości p jednostronne identyczne ze scipy`, () => {
        expect(scipy_agrees_with_rational).toBe(true); // wzorzec scipy sam jest zgodny z arytmetyką dokładną
        for (const alternative of ['less', 'greater'] as const) {
          const r = exactPermutationTest(set.before, set.after, { statistic: stat, alternative });
          expect(r.exact).toBe(true);
          expect(r.resamples).toBe(scipy.partitions);
          expectClose(r.observed, scipy.observed, 1e-12, 'różnica zaobserwowana:');
          expect(r.extreme, `${alternative}: liczba skrajnych`).toBe(rational[alternative]);
          // p = skrajne / wszystkie — bez „+1" w trybie dokładnym, tak jak scipy
          expectClose(r.pValue, scipy[alternative], 1e-12, `${alternative}: p`);
          expect(r.pValue).toBe(rational[alternative] / rational.partitions);
        }
      });

      it(`${name}, ${stat}: rozkład różnic ze wszystkich podziałów jak w scipy`, () => {
        const r = exactPermutationTest(set.before, set.after, { statistic: stat });
        expect(r.diffs.length).toBe(scipy.partitions);
        expect(countPartitions(set.before, set.after)).toBe(scipy.partitions);
        expect(r.diffs[0]).toBe(r.observed); // pierwszy podział to ten zaobserwowany
        const sorted = Float64Array.from(r.diffs).sort();
        expectClose(sorted[0], scipy.null_min, 1e-9);
        expectClose(sorted[sorted.length - 1], scipy.null_max, 1e-9);
        expectClose(mean(r.diffs), scipy.null_mean, 1e-9);
        let squares = 0;
        const m = mean(r.diffs);
        for (const d of r.diffs) squares += (d - m) ** 2;
        expectClose(Math.sqrt(squares / r.diffs.length), scipy.null_sd, 1e-9);
        if (scipy.null_sorted) {
          expect(scipy.null_sorted.length).toBe(sorted.length);
          scipy.null_sorted.forEach((v, i) => expectClose(sorted[i], v, 1e-9, `pozycja ${i}:`));
        }
      });

      it(`${name}, ${stat}: dwustronne — konwencja scipy (pValueDoubled) i definicja z planu`, () => {
        const r = exactPermutationTest(set.before, set.after, { statistic: stat, alternative: 'two-sided' });
        // (1) konwencja scipy: 2 × mniejsza z jednostronnych — zawsze identyczna ze scipy
        const doubled = pValueDoubled(r.diffs, r.observed, { exact: true, tolerance: r.tolerance });
        expectClose(doubled, scipy['two-sided'], 1e-12, 'pValueDoubled:');
        // (2) definicja z planu: |różnica| ≥ |zaobserwowana| — zgodna z wyliczeniem na ułamkach
        expect(r.extreme).toBe(rational.two_sided);
        expect(r.pValue).toBe(rational.two_sided / rational.partitions);
        // (3) tam, gdzie obie definicje dają to samo, wynik domyślny = scipy
        if (rational.two_sided_equals_doubled) expectClose(r.pValue, scipy['two-sided'], 1e-12, 'dwustronne:');
      });
    }
  }

  it('równe grupy → obie definicje dwustronności zawsze się zgadzają (rozkład symetryczny wokół zera)', () => {
    for (const [name, set] of Object.entries(fixture.exact)) {
      if (set.before.length !== set.after.length) continue;
      for (const stat of STATS) {
        expect(set.statistics[stat].rational.two_sided_equals_doubled, `${name}, ${stat}`).toBe(true);
      }
    }
  });

  it('nierówne grupy i długi ogon → definicje dwustronności się ROZCHODZĄ (i wiemy dlaczego)', () => {
    // 5 wartości „przed" (w tym jedna ogromna: 55,0) i 8 „po". Rozkład różnic z tasowań NIE jest symetryczny:
    // gdy ogromna wartość trafia do małej grupy, podbija jej średnią dużo mocniej niż średnią dużej grupy.
    //   • scipy: 2 × mniejsza z jednostronnych — podwaja ogon po stronie wyniku, drugiego ogona nie ogląda;
    //   • plan lekcji 7.1: liczy podziały z |różnicą| ≥ |zaobserwowanej| — ogląda oba ogony takimi, jakie są.
    // Żadna nie jest „błędna"; to dwie różne odpowiedzi na pytanie „co znaczy równie skrajne po drugiej stronie".
    const set = fixture.exact.long_tail_5v8;
    const { scipy, rational } = set.statistics.mean;
    expect(rational.two_sided_equals_doubled).toBe(false);
    const r = exactPermutationTest(set.before, set.after, { statistic: 'mean' });
    expect(r.pValue).toBe(rational.two_sided / rational.partitions);
    expect(Math.abs(r.pValue - scipy['two-sided'])).toBeGreaterThan(0.01);
    // a konwencję scipy nadal potrafimy odtworzyć co do joty
    expectClose(pValueDoubled(r.diffs, r.observed, { exact: true }), scipy['two-sided'], 1e-12);
    // jednostronne nie zależą od tej konwencji
    const less = exactPermutationTest(set.before, set.after, { statistic: 'mean', alternative: 'less' });
    expectClose(less.pValue, scipy.less, 1e-12);
  });

  it('remisy różniące się o błąd zaokrągleń liczą się jako remisy — także tam, gdzie reguła scipy zawodzi', () => {
    // Średnie obu grup są RÓWNE (różnica 0), a wartości mają po jednym miejscu po przecinku, więc wiele
    // podziałów daje matematycznie tę samą różnicę 0 — w liczbach zmiennoprzecinkowych wychodzi ±0,0000000000000036.
    // Tolerancja scipy = 100·eps·|zaobserwowana| = 0, więc scipy gubi część remisów (485 zamiast 491 z 924).
    // Nasza tolerancja liczy się także względem wielkości samych miar, więc remisy zostają.
    const { before, after, scipy, rational } = fixture.tie_failure;
    expect(rational.partitions).toBe(924);
    expect(Math.round(scipy.less * 924)).toBeLessThan(rational.less); // wzorzec: scipy rzeczywiście gubi remisy
    for (const alternative of ALTERNATIVES) {
      const r = exactPermutationTest(before, after, { alternative });
      const expected = alternative === 'two-sided' ? rational.two_sided : rational[alternative];
      expect(r.extreme, alternative).toBe(expected);
    }
    // goła reguła scipy na naszych różnicach też gubi remisy — dlatego jej nie używamy
    const r = exactPermutationTest(before, after, { alternative: 'less' });
    expect(tieTolerance(r.observed)).toBeLessThan(1e-15);
    expect(countExtreme(r.diffs, r.observed, 'less')).toBeLessThan(rational.less);
  });

  it('za dużo podziałów → czytelny błąd; liczba podziałów = „n po k"', () => {
    const many = Array.from({ length: 20 }, (_, i) => i);
    expect(countPartitions(many, many)).toBe(137846528820);
    expect(() => exactPermutationTest(many, many)).toThrow(/za dużo/);
    expect(countPartitions([1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6])).toBe(924);
    expect(() => exactPermutationTest([1, 2, 3], [4, 5, 6], { maxPartitions: 19 })).toThrow();
    expect(exactPermutationTest([1, 2, 3], [4, 5, 6], { maxPartitions: 20 }).resamples).toBe(20);
  });
});

describe('test permutacyjny — tasowanie całych jednostek (sesji)', () => {
  const g = fixture.grouped;
  const units = { before: g.units_before, after: g.units_after };

  it('test dokładny po sesjach zgodny z wyliczeniem na ułamkach (3 miary × 3 pytania)', () => {
    for (const stat of STATS) {
      const rational = g.statistics[stat];
      expect(countPartitions(g.before, g.after, units)).toBe(rational.partitions); // 8 sesji, 4 i 4 → 70
      for (const alternative of ALTERNATIVES) {
        const r = exactPermutationTest(g.before, g.after, { statistic: stat, alternative, units });
        const expected = alternative === 'two-sided' ? rational.two_sided : rational[alternative];
        expect(r.resamples).toBe(rational.partitions);
        expectClose(r.observed, rational.observed, 1e-12);
        expect(r.extreme, `${stat}, ${alternative}`).toBe(expected);
      }
    }
  });

  it('fałszywa liczebność: tasowanie próbek daje p bliskie zera, tasowanie sesji — nie', () => {
    const bySamples = permutationTest(g.before, g.after, { rng: new Rng(3), resamples: 20_000, alternative: 'less' });
    const bySessions = exactPermutationTest(g.before, g.after, { alternative: 'less', units });
    expect(bySamples.pValue).toBeLessThan(0.001);
    expect(bySessions.pValue).toBeGreaterThan(0.05);
    // scipy na tych samych próbkach (tasowanych pojedynczo) też daje p bliskie zera
    expect(g.scipy_samples_shuffled_less_p).toBeLessThan(0.001);
  });

  it('wersja losowa po sesjach zgodna z dokładną w granicach błędu Monte Carlo', () => {
    for (const stat of STATS) {
      const exact = exactPermutationTest(g.before, g.after, { statistic: stat, alternative: 'less', units });
      const resamples = 20_000;
      const random = permutationTest(g.before, g.after, { rng: new Rng(17, 2), resamples, statistic: stat, alternative: 'less', units });
      const p = exact.pValue;
      const mcError = Math.sqrt((p * (1 - p)) / resamples);
      expectClose(random.pValue, p, 5 * mcError + 1 / resamples, `${stat}:`);
    }
  });

  it('próbki jednej sesji zawsze idą razem, a liczba sesji w grupach się nie zmienia', () => {
    const rng = new Rng(5);
    const allUnits = [...g.units_before, ...g.units_after];
    const sessionsBefore = new Set(g.units_before).size;
    let moved = 0;
    for (let t = 0; t < 200; t++) {
      const labels = shuffledLabels(g.before.length, g.after.length, rng, units);
      const labelOfUnit = new Map<number, number>();
      labels.forEach((label, i) => {
        const known = labelOfUnit.get(allUnits[i]);
        if (known === undefined) labelOfUnit.set(allUnits[i], label);
        else expect(label).toBe(known);
      });
      const inBefore = [...labelOfUnit.values()].filter((label) => label === 0).length;
      expect(inBefore).toBe(sessionsBefore);
      if (labels.some((label, i) => label !== (i < g.before.length ? 0 : 1))) moved++;
    }
    expect(moved).toBeGreaterThan(150); // tasowanie naprawdę coś zmienia (podział wyjściowy trafia się 1 raz na 70)
  });

  it('jednostka w obu grupach albo zła długość `units` → błąd', () => {
    expect(() => permutationTest([1, 2], [3, 4], { rng: new Rng(1), units: { before: [1, 2], after: [2, 3] } })).toThrow(/jednostka 2/);
    expect(() => permutationTest([1, 2], [3, 4], { rng: new Rng(1), units: { before: [1], after: [2, 3] } })).toThrow();
    expect(() => permutationTest([], [3, 4], { rng: new Rng(1) })).toThrow();
  });

  it('każda wartość jako osobna jednostka = zwykłe tasowanie wartości', () => {
    const a = fixture.exact.frame_6v6.before;
    const b = fixture.exact.frame_6v6.after;
    const ids = { before: a.map((_, i) => i), after: b.map((_, i) => 100 + i) };
    const plain = permutationDiffs(a, b, { rng: new Rng(9), resamples: 500 });
    const viaUnits = permutationDiffs(a, b, { rng: new Rng(9), resamples: 500, units: ids });
    expect(Array.from(viaUnits)).toEqual(Array.from(plain));
  });
});

describe('test permutacyjny LOSOWY', () => {
  it('zgodny z testem dokładnym w granicach błędu Monte Carlo (małe grupy, 3 miary, 3 pytania)', () => {
    const resamples = 20_000;
    let stream = 0;
    for (const name of ['ties_int_6v6', 'long_tail_5v8', 'skew_4v9', 'frame_6v6']) {
      const set = fixture.exact[name];
      for (const stat of STATS) {
        for (const alternative of ALTERNATIVES) {
          const exact = exactPermutationTest(set.before, set.after, { statistic: stat, alternative });
          const random = permutationTest(set.before, set.after, { rng: new Rng(2026, stream++), resamples, statistic: stat, alternative });
          expect(random.exact).toBe(false);
          expect(random.observed).toBeCloseTo(exact.observed, 12);
          const p = exact.pValue;
          const mcError = Math.sqrt((p * (1 - p)) / resamples);
          // 5 odchyleń błędu Monte Carlo + 1/resamples na poprawkę „+1"
          expectClose(random.pValue, p, 5 * mcError + 1 / resamples, `${name}, ${stat}, ${alternative}:`);
        }
      }
    }
  });

  it('zgodny z losową wersją scipy na 40 i 40 sesjach (jednostronne zawsze; dwustronne — grupy równe)', () => {
    const mc = fixture.monte_carlo;
    const resamples = 20_000;
    let stream = 100;
    for (const stat of STATS) {
      const ref = mc.statistics[stat];
      for (const alternative of ALTERNATIVES) {
        const r = permutationTest(mc.before, mc.after, { rng: new Rng(7, stream++), resamples, statistic: stat, alternative });
        expectClose(r.observed, ref.observed, 1e-12, `${stat}: różnica`);
        const p = ref[alternative];
        // błąd Monte Carlo obu stron: naszej (20 000 tasowań) i scipy (99 999 tasowań)
        const mcError = Math.sqrt(p * (1 - p) * (1 / resamples + 1 / mc.resamples));
        expectClose(r.pValue, p, 5 * mcError + 1 / resamples, `${stat}, ${alternative}:`);
      }
    }
  });

  it('wartość p = (skrajne + 1) / (tasowania + 1); liczba kontrolna z lekcji 7.1: 12 z 999 → 13/1000', () => {
    expect(pValueFromCount(12, 999)).toBe(13 / 1000);
    expect(pValueFromCount(12, 999)).toBe(0.013);
    expect(pValueFromCount(0, 9999)).toBe(1 / 10000); // nigdy zero
    const set = fixture.exact.ties_int_6v6;
    const r = permutationTest(set.before, set.after, { rng: new Rng(4), resamples: 999 });
    expect(r.resamples).toBe(999);
    expect(r.diffs.length).toBe(999);
    expect(r.pValue).toBe((r.extreme + 1) / 1000);
    expect(r.extreme).toBe(countExtreme(r.diffs, r.observed, 'two-sided', 999, r.tolerance));
  });

  it('trzy pytania: „mniejsze", „większe", „inaczej" — liczone z tych samych tasowań', () => {
    const set = fixture.monte_carlo;
    const observed = difference(set.before, set.after);
    expect(observed).toBeLessThan(0); // po jest mniej
    const diffs = permutationDiffs(set.before, set.after, { rng: new Rng(12), resamples: 5000 });
    const less = countExtreme(diffs, observed, 'less');
    const greater = countExtreme(diffs, observed, 'greater');
    const twoSided = countExtreme(diffs, observed, 'two-sided');
    // niezależne przeliczenie wprost z definicji
    expect(less).toBe(diffs.filter((d) => d <= observed).length);
    expect(greater).toBe(diffs.filter((d) => d >= observed).length);
    expect(twoSided).toBe(diffs.filter((d) => Math.abs(d) >= Math.abs(observed)).length);
    expect(less).toBeLessThan(greater);
    expect(twoSided).toBeGreaterThanOrEqual(less);
    expect(less + greater).toBeGreaterThanOrEqual(diffs.length); // każde tasowanie jest po którejś stronie
  });

  it('histogram narastająco: wartość p z pierwszych k tasowań (10, 1000, 10 000)', () => {
    const set = fixture.monte_carlo;
    const r = permutationTest(set.before, set.after, { rng: new Rng(21), resamples: 10_000 });
    for (const k of [10, 1000, 10_000]) {
      const part = pValueAfter(r, k);
      const manual = Array.from(r.diffs.subarray(0, k)).filter((d) => Math.abs(d) >= Math.abs(r.observed) - r.tolerance).length;
      expect(part.resamples).toBe(k);
      expect(part.extreme).toBe(manual);
      expect(part.pValue).toBe((manual + 1) / (k + 1));
    }
    expect(pValueAfter(r, 10_000).pValue).toBe(r.pValue);
    expect(pValueAfter(r, 99_999).resamples).toBe(10_000); // nie więcej, niż jest
    // pierwsze k tasowań dłuższego testu = cały krótszy test z tym samym ziarnem
    const short = permutationTest(set.before, set.after, { rng: new Rng(21), resamples: 1000 });
    expect(Array.from(r.diffs.subarray(0, 1000))).toEqual(Array.from(short.diffs));
    expect(pValueAfter(r, 1000).pValue).toBe(short.pValue);
  });

  it('to samo ziarno → te same tasowania; inne ziarno → inne; dane wejściowe nietknięte', () => {
    const set = fixture.monte_carlo;
    const before = [...set.before];
    const after = [...set.after];
    for (const stat of STATS) {
      const a = permutationDiffs(before, after, { rng: new Rng(77), resamples: 300, statistic: stat });
      const b = permutationDiffs(before, after, { rng: new Rng(77), resamples: 300, statistic: stat });
      const c = permutationDiffs(before, after, { rng: new Rng(78), resamples: 300, statistic: stat });
      expect(Array.from(a)).toEqual(Array.from(b));
      expect(Array.from(a)).not.toEqual(Array.from(c));
    }
    expect(before).toEqual(set.before);
    expect(after).toEqual(set.after);
  });

  it('szybka ścieżka dla średniej daje to samo co ścieżka ogólna z funkcją „średnia"', () => {
    const set = fixture.monte_carlo;
    const fast = permutationDiffs(set.before, set.after, { rng: new Rng(31), resamples: 2000, statistic: 'mean' });
    const general = permutationDiffs(set.before, set.after, { rng: new Rng(31), resamples: 2000, statistic: (xs) => mean(xs) });
    for (let i = 0; i < fast.length; i++) expectClose(fast[i], general[i], 1e-12, `tasowanie ${i}:`);
    // to samo dla jednostek o różnej liczbie próbek
    const g = fixture.grouped;
    const units = { before: g.units_before, after: g.units_after };
    const fastUnits = permutationDiffs(g.before, g.after, { rng: new Rng(32), resamples: 500, units });
    const generalUnits = permutationDiffs(g.before, g.after, { rng: new Rng(32), resamples: 500, units, statistic: (xs) => mean(xs) });
    for (let i = 0; i < fastUnits.length; i++) expectClose(fastUnits[i], generalUnits[i], 1e-12);
  });

  it('miary wbudowane = te same miary podane jako funkcja', () => {
    const set = fixture.monte_carlo;
    const custom: Record<StatName, Statistic> = {
      mean: (xs) => mean(xs),
      median: (xs) => median(xs),
      p95: (xs) => percentile(xs, 95),
    };
    for (const stat of STATS) {
      const builtIn = permutationDiffs(set.before, set.after, { rng: new Rng(41), resamples: 300, statistic: stat });
      const viaFunction = permutationDiffs(set.before, set.after, { rng: new Rng(41), resamples: 300, statistic: custom[stat] });
      for (let i = 0; i < builtIn.length; i++) expectClose(builtIn[i], viaFunction[i], 1e-12, `${stat}, tasowanie ${i}:`);
      expect(groupStatistic(set.before, stat)).toBeCloseTo(plainStat[stat](set.before), 12);
    }
    expect(difference(set.before, set.after, 'median')).toBeCloseTo(median(set.after) - median(set.before), 12);
  });

  it('shuffledLabels odtwarza kolejne tasowania testu (krok „jedno tasowanie ręcznie")', () => {
    const set = fixture.monte_carlo;
    const pooled = [...set.before, ...set.after];
    for (const stat of STATS) {
      const diffs = permutationDiffs(set.before, set.after, { rng: new Rng(55, 3), resamples: 25, statistic: stat });
      const rng = new Rng(55, 3);
      for (let i = 0; i < 25; i++) {
        const labels = shuffledLabels(set.before.length, set.after.length, rng);
        expect(labels.filter((label) => label === 0).length).toBe(set.before.length); // liczebności grup zostają
        expectClose(diffFromLabels(pooled, labels, plainStat[stat]), diffs[i], 1e-12, `${stat}, tasowanie ${i}:`);
      }
    }
    // to samo przy tasowaniu sesji
    const g = fixture.grouped;
    const units = { before: g.units_before, after: g.units_after };
    const diffs = permutationDiffs(g.before, g.after, { rng: new Rng(56), resamples: 25, units });
    const rng = new Rng(56);
    for (let i = 0; i < 25; i++) {
      const labels = shuffledLabels(g.before.length, g.after.length, rng, units);
      expectClose(diffFromLabels([...g.before, ...g.after], labels, mean), diffs[i], 1e-12);
    }
  });

  it('każdy podział jest równie prawdopodobny (2 i 2 wartości → 6 podziałów)', () => {
    const rng = new Rng(8);
    const counts = new Map<string, number>();
    const n = 60_000;
    for (let i = 0; i < n; i++) {
      const key = shuffledLabels(2, 2, rng).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    // oczekiwane 10 000 na podział; odchylenie ≈ 91; próg 5 odchyleń
    for (const c of counts.values()) expect(Math.abs(c - n / 6)).toBeLessThan(460);
  });

  it('średnia różnic z tasowań jest bliska zera, a ich rozrzut maleje z liczebnością grup', () => {
    const rng = new Rng(64);
    const make = (n: number): number[] => Array.from({ length: n }, () => rng.normal(17, 2.5));
    const spread = (n: number): number => {
      const diffs = permutationDiffs(make(n), make(n), { rng, resamples: 4000 });
      expect(Math.abs(mean(diffs))).toBeLessThan(0.1);
      let squares = 0;
      for (const d of diffs) squares += d * d;
      return Math.sqrt(squares / diffs.length);
    };
    // zadanie 3 lekcji 7.1: cztery razy więcej sesji → histogram tasowań mniej więcej dwa razy węższy
    const ratio = spread(40) / spread(160);
    expect(ratio).toBeGreaterThan(1.6);
    expect(ratio).toBeLessThan(2.5);
  });
});

describe('seria eksperymentów („100 eksperymentów")', () => {
  const generator = (effect: number, n = 20) => (_index: number, rng: Rng) => ({
    before: Float64Array.from({ length: n }, () => rng.normal(17, 2.5)),
    after: Float64Array.from({ length: n }, () => rng.normal(17 + effect, 2.5)),
  });

  function drain(gen: Generator<ExperimentSeries, ExperimentSeries, void>): { yields: ExperimentSeries[]; final: ExperimentSeries } {
    const yields: ExperimentSeries[] = [];
    let step = gen.next();
    while (!step.done) {
      yields.push(step.value);
      step = gen.next();
    }
    return { yields, final: step.value };
  }

  it('oddaje wyniki porcjami; stany pośrednie są osobnymi obiektami', () => {
    const { yields, final } = drain(runExperiments({ experiments: 23, generate: generator(0), rng: new Rng(1), resamples: 200, chunkSize: 5 }));
    expect(yields.map((s) => s.done)).toEqual([5, 10, 15, 20, 23]);
    for (const s of yields) {
      expect(s.total).toBe(23);
      expect(s.pValues.length).toBe(s.done);
      expect(s.observed.length).toBe(s.done);
      expect(s.significant).toBe(s.pValues.filter((p) => p < s.alpha).length);
    }
    expect(final.done).toBe(23);
    expect(Array.from(final.pValues)).toEqual(Array.from(yields[4].pValues));
    // wcześniejszy stan nie zmienia się, gdy seria idzie dalej (stan lekcji nie może być modyfikowany w miejscu)
    expect(yields[0].pValues.length).toBe(5);
    expect(yields[0].pValues).not.toBe(yields[1].pValues);
    expect(Array.from(yields[1].pValues.subarray(0, 5))).toEqual(Array.from(yields[0].pValues));
  });

  it('to samo ziarno → ta sama seria, niezależnie od wielkości porcji', () => {
    const a = drain(runExperiments({ experiments: 12, generate: generator(0), rng: new Rng(9), resamples: 200, chunkSize: 5 })).final;
    const b = drain(runExperiments({ experiments: 12, generate: generator(0), rng: new Rng(9), resamples: 200, chunkSize: 1 })).final;
    const c = drain(runExperiments({ experiments: 12, generate: generator(0), rng: new Rng(10), resamples: 200 })).final;
    expect(Array.from(a.pValues)).toEqual(Array.from(b.pValues));
    expect(Array.from(a.pValues)).not.toEqual(Array.from(c.pValues));
  });

  it('zerowy efekt → ok. 5% eksperymentów daje p < 0,05 (fałszywe alarmy)', () => {
    const { final } = drain(runExperiments({ experiments: 600, generate: generator(0), rng: new Rng(2026), resamples: 400, chunkSize: 100 }));
    const share = final.significant / final.done;
    // 600 eksperymentów: odchylenie odsetka ≈ sqrt(0,05·0,95/600) ≈ 0,009
    expect(share).toBeGreaterThan(0.02);
    expect(share).toBeLessThan(0.085);
    // wartości p przy zerowym efekcie są rozłożone równomiernie: średnia bliska 0,5
    expect(Math.abs(mean(final.pValues) - 0.5)).toBeLessThan(0.05);
  });

  it('prawdziwy efekt → test wykrywa go często (moc), tym częściej, im efekt większy', () => {
    const power = (effect: number): number => {
      const { final } = drain(runExperiments({ experiments: 150, generate: generator(effect, 40), rng: new Rng(5), resamples: 400 }));
      return final.significant / final.done;
    };
    const small = power(-1);
    const large = power(-2.5);
    expect(large).toBeGreaterThan(0.95);
    expect(small).toBeGreaterThan(0.2);
    expect(small).toBeLessThan(large);
  });

  it('zero eksperymentów → pusta seria', () => {
    const { yields, final } = drain(runExperiments({ experiments: 0, generate: generator(0), rng: new Rng(1) }));
    expect(yields.length).toBe(0);
    expect(final.done).toBe(0);
    expect(final.pValues.length).toBe(0);
  });
});

describe('wydajność (progi luźne — pomiar dokładny w raporcie)', () => {
  const rng = new Rng(123);
  const before = Float64Array.from({ length: 40 }, () => rng.normal(18.5, 2.5));
  const after = Float64Array.from({ length: 40 }, () => rng.normal(17.3, 2.5));

  /** Najlepszy z kilku przebiegów — odporne na chwilowe obciążenie maszyny. */
  function bestOf(runs: number, work: () => void): number {
    let best = Infinity;
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      work();
      best = Math.min(best, performance.now() - t0);
    }
    return best;
  }

  it('10 000 tasowań 80 wartości dla średniej (cel < 50 ms)', () => {
    const ms = bestOf(5, () => {
      permutationTest(before, after, { rng: new Rng(1), resamples: 10_000 });
    });
    console.log(`[wydajność] 10 000 tasowań × 80 wartości, średnia: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(150);
  });

  it('10 000 tasowań 80 wartości dla mediany i 95. percentyla', () => {
    for (const statistic of ['median', 'p95'] as const) {
      const ms = bestOf(3, () => {
        permutationTest(before, after, { rng: new Rng(1), resamples: 10_000, statistic });
      });
      console.log(`[wydajność] 10 000 tasowań × 80 wartości, ${statistic}: ${ms.toFixed(1)} ms`);
      expect(ms).toBeLessThan(1500);
    }
  });

  it('100 eksperymentów × 1000 tasowań × 80 wartości (cel < 1,5 s)', () => {
    const ms = bestOf(3, () => {
      const series = runExperiments({
        experiments: 100,
        resamples: 1000,
        rng: new Rng(2),
        generate: (_i, r) => ({
          before: Float64Array.from({ length: 40 }, () => r.normal(17, 2.5)),
          after: Float64Array.from({ length: 40 }, () => r.normal(17, 2.5)),
        }),
      });
      let step = series.next();
      while (!step.done) step = series.next();
      expect(step.value.done).toBe(100);
    });
    console.log(`[wydajność] 100 eksperymentów × 1000 tasowań × 80 wartości: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(3000);
  });
});

describe('drawSplit — jedno tasowanie bez budowania układu', () => {
  it('daje te same podziały co shuffledLabels (bez jednostek), wywoływane kolejno na jednym generatorze', () => {
    const nBefore = 7;
    const nAfter = 5;
    const a = new Rng(42, 3);
    const b = new Rng(42, 3);
    const order = new Int32Array(nBefore + nAfter);
    for (let k = 0; k < 200; k++) {
      drawSplit(order, nBefore, a);
      const labels = new Uint8Array(nBefore + nAfter).fill(1);
      for (let i = 0; i < nBefore; i++) labels[order[i]] = 0;
      expect(Array.from(labels), `tasowanie ${k}`).toEqual(Array.from(shuffledLabels(nBefore, nAfter, b)));
    }
    expect(a.next()).toBe(b.next()); // to samo zużycie generatora
  });
});
