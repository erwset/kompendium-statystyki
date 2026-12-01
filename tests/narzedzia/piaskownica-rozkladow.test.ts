import { describe, expect, it } from 'vitest';
import { DISTRIBUTION_CATALOG, makeDistribution, type DistributionId } from '../../src/stats/dist';
import { Rng } from '../../src/stats/rng';
import { getEntry } from '../../src/lessons/registry';
import { TOOLS } from '../../src/tools/registry';
import { THIN_NBSP } from '../../src/engine/format';
import {
  SANDBOX_IDS,
  SKIPPED_ENTRIES,
  buildDistribution,
  catalogEntry,
  compareMean,
  defaultParams,
  drawSample,
  fmtSmart,
  formulaText,
  normalizeParams,
  paramHint,
  parseSeed,
  plotData,
  plotWindow,
  sampleFormulas,
  sampleSummary,
  theoryMoments,
  twoSidedTail,
} from '../../src/tools/piaskownica-rozkladow/model';

/** Wartości wzorcowe: scipy.stats …(…).stats('mv') — policzone niezależnie w Pythonie. */
const SCIPY: Array<[DistributionId, Record<string, number>, number, number]> = [
  ['bernoulli', { p: 0.3 }, 0.3, 0.21],
  ['binomial', { n: 20, p: 0.3 }, 6, 4.2],
  ['geometric', { p: 0.2 }, 5, 20],
  ['negativeBinomial', { r: 3, p: 0.4 }, 4.5, 11.25],
  ['hypergeometric', { total: 200, marked: 30, draws: 20 }, 3, 2.306532663316583],
  ['poisson', { mean: 4 }, 4, 4],
  ['discreteUniform', { min: 1, max: 6 }, 3.5, 2.9166666666666665],
  ['uniform', { min: -2, max: 3 }, 0.5, 2.083333333333333],
  ['normal', { mean: 16.7, sd: 2.4 }, 16.7, 5.76],
  ['exponential', { rate: 0.5 }, 2, 4],
  ['gamma', { shape: 3, scale: 2 }, 6, 12],
  ['erlang', { k: 3, rate: 0.5 }, 6, 12],
  ['logNormal', { mu: 2.6, sigma: 0.9 }, 20.18621609598742, 508.5016898072484],
  ['pareto', { shape: 3.5, scale: 2 }, 2.8, 1.4933333333333334],
  ['weibull', { shape: 1.5, scale: 10 }, 9.027452929509336, 37.5690284813932],
  ['beta', { a: 2, b: 8 }, 0.2, 0.014545454545454545],
  ['studentT', { df: 5 }, 0, 1.6666666666666667],
  ['chiSquared', { df: 4 }, 4, 8],
  ['fisherF', { d1: 5, d2: 20 }, 1.1111111111111112, 0.7098765432098766],
];

describe('spis rozkładów', () => {
  it('narzędzie jest w spisie TOOLS', () => {
    expect(TOOLS.some((t) => t.id === 'piaskownica-rozkladow')).toBe(true);
  });
  it('zawiera wszystkie rozkłady części 3 z suwakami, resztę tylko jako odnośnik', () => {
    expect(SANDBOX_IDS.length).toBe(19);
    expect(SANDBOX_IDS.length + SKIPPED_ENTRIES.length).toBe(DISTRIBUTION_CATALOG.length);
    expect(SKIPPED_ENTRIES.map((e) => e.id).sort()).toEqual(['mixture', 'multinomial', 'multivariateNormal']);
  });
  it('każdy rozkład wskazuje istniejącą lekcję części 3', () => {
    for (const e of DISTRIBUTION_CATALOG) {
      expect(e.lesson.startsWith('3.')).toBe(true);
      expect(getEntry(e.lesson), e.lesson).toBeTruthy();
    }
    for (const id of ['2.9', '2.10', '1.4', '2.14', '3.19']) expect(getEntry(id), id).toBeTruthy();
  });
  it('każdy suwak ma opis słowny', () => {
    for (const id of SANDBOX_IDS) {
      for (const p of catalogEntry(id).parameters) expect(paramHint(id, p.key).length, `${id}.${p.key}`).toBeGreaterThan(10);
    }
  });
  it('domyślne parametry dają poprawny rozkład', () => {
    for (const id of SANDBOX_IDS) expect(buildDistribution(id, defaultParams(id)).ok, id).toBe(true);
  });
});

describe('normalizeParams', () => {
  it('przycina do zakresu i kroku suwaka', () => {
    expect(normalizeParams('poisson', { mean: 99 })).toEqual({ mean: 50 });
    expect(normalizeParams('poisson', { mean: 4.1234 })).toEqual({ mean: 4.1 });
    expect(normalizeParams('binomial', { n: 20.6, p: 0.333 })).toEqual({ n: 21, p: 0.33 });
    expect(normalizeParams('normal', { mean: NaN, sd: 2 })).toEqual({ mean: 16.7, sd: 2 });
  });
  it('jednostajny: koniec zawsze za początkiem; ruszony suwak wygrywa', () => {
    expect(normalizeParams('uniform', { min: 5, max: 1 }, 'min')).toEqual({ min: 5, max: 5.1 });
    expect(normalizeParams('uniform', { min: 5, max: 1 }, 'max')).toEqual({ min: 0.9, max: 1 });
    expect(normalizeParams('discreteUniform', { min: 7, max: 3 }, 'min')).toEqual({ min: 7, max: 7 });
    expect(normalizeParams('discreteUniform', { min: 7, max: 3 }, 'max')).toEqual({ min: 3, max: 3 });
    expect(normalizeParams('uniform', { min: 10, max: -10 }, 'min').max).toBeGreaterThan(10);
  });
  it('hipergeometryczny: oznaczonych i losowanych nie więcej niż puli', () => {
    expect(normalizeParams('hypergeometric', { total: 10, marked: 30, draws: 20 }, 'total')).toEqual({ total: 10, marked: 10, draws: 10 });
    expect(normalizeParams('hypergeometric', { total: 10, marked: 30, draws: 5 }, 'marked')).toEqual({ total: 30, marked: 30, draws: 5 });
  });
  it('po normalizacji każdy rozkład da się zbudować także na krańcach suwaków', () => {
    for (const id of SANDBOX_IDS) {
      const specs = catalogEntry(id).parameters;
      for (const edge of ['min', 'max'] as const) {
        for (const s of specs) {
          const raw = { ...defaultParams(id), [s.key]: s[edge] };
          const res = buildDistribution(id, normalizeParams(id, raw, s.key));
          expect(res.ok, `${id}.${s.key}=${s[edge]}`).toBe(true);
        }
      }
    }
  });
});

describe('momenty teoretyczne i wzory słowne', () => {
  it.each(SCIPY)('%s zgadza się ze scipy', (id, params, mean, variance) => {
    const t = theoryMoments(id, params);
    expect(t.mean.value).toBeCloseTo(mean, 9);
    expect(t.variance.value / variance).toBeCloseTo(1, 9);
    expect(t.sd.value).toBeCloseTo(Math.sqrt(variance), 9);
    // to samo, co liczy src/stats/dist.ts
    const d = makeDistribution(id, params);
    expect(t.mean.value).toBeCloseTo(d.mean, 9);
    expect(t.variance.value / d.variance).toBeCloseTo(1, 9);
  });
  it('wzory na krańcach suwaków zgadzają się z dist.ts (także nieskończoność i brak)', () => {
    const rng = new Rng(7);
    for (const id of SANDBOX_IDS) {
      for (let i = 0; i < 25; i++) {
        const raw: Record<string, number> = {};
        for (const s of catalogEntry(id).parameters) raw[s.key] = s.min + rng.float() * (s.max - s.min);
        const p = normalizeParams(id, raw);
        const d = makeDistribution(id, p);
        const t = theoryMoments(id, p);
        const same = (a: number, b: number): void => {
          if (Number.isFinite(b)) expect(Math.abs(a - b), `${id} ${JSON.stringify(p)}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)));
          else expect(a, `${id} ${JSON.stringify(p)}`).toEqual(b);
        };
        same(t.mean.value, d.mean);
        same(t.variance.value, d.variance);
      }
    }
  });
  it('wzór słowny ma podstawione liczby z przecinkiem dziesiętnym', () => {
    const t = theoryMoments('binomial', { n: 20, p: 0.3 });
    expect(formulaText(t.mean)).toBe('wartość oczekiwana = liczba prób × szansa sukcesu = 20 × 0,3 = 6');
    expect(formulaText(t.variance)).toBe(
      'wariancja = liczba prób × szansa sukcesu × (1 − szansa sukcesu) = 20 × 0,3 × (1 − 0,3) = 20 × 0,3 × 0,7 = 4,2',
    );
    expect(formulaText(t.sd)).toBe('odchylenie standardowe = pierwiastek z wariancji = pierwiastek z 4,2 = 2,05');
  });
  it('powtórzone kawałki znikają', () => {
    expect(formulaText(theoryMoments('poisson', { mean: 4 }).mean)).toBe('wartość oczekiwana = średnia liczba zdarzeń (parametr) = 4');
  });
  it('ujemne liczby w nawiasie', () => {
    expect(formulaText(theoryMoments('uniform', { min: 2, max: -1 + 4 }).mean)).toContain('(2 + 3) / 2');
    expect(formulaText(theoryMoments('uniform', { min: -2, max: 3 }).variance)).toContain('(3 − (−2))² / 12');
  });
  it('brak i nieskończoność są opisane słowami', () => {
    const p = theoryMoments('pareto', { shape: 0.8, scale: 1 });
    expect(p.mean.missing).toMatch(/^nieskończona: kształt 0,8 ≤ 1/);
    expect(p.mean.missing).not.toMatch(/nie istnieje/);
    expect(p.sd.missing).toMatch(/nieskończone/);
    expect(formulaText(p.mean)).toMatch(/^wartość oczekiwana: nieskończona/);
    const t = theoryMoments('studentT', { df: 1.5 });
    expect(t.mean.value).toBe(0);
    expect(t.variance.value).toBe(Infinity);
    expect(Number.isNaN(theoryMoments('studentT', { df: 1 }).mean.value)).toBe(true);
  });
});

describe('próba', () => {
  it('ziarno daje powtarzalną próbę, inne ziarno — inną', () => {
    const d = makeDistribution('poisson', { mean: 4 });
    const a = drawSample(d, 100, 42);
    const b = drawSample(d, 100, 42);
    const c = drawSample(d, 100, 43);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });
  it('średnia i odchylenie z próby (wzorzec: numpy, ddof = 1)', () => {
    const s = sampleSummary([1, 2, 3, 4, 10]);
    expect(s.mean).toBe(4);
    expect(s.ss).toBe(50);
    expect(s.sd).toBeCloseTo(3.5355339059327378, 12);
    const f = sampleFormulas(s);
    expect(f.mean).toBe('średnia z próby = suma wartości / liczba wartości = 20 / 5 = 4');
    expect(f.sd).toBe(
      'odchylenie z próby = pierwiastek z (suma kwadratów odchyleń od średniej / (liczba wartości − 1)) = pierwiastek z (50 / 4) = pierwiastek z 12,5 = 3,54',
    );
  });
  it('przy n = 10 000 średnia z próby leży blisko teorii (dla rozkładów ze skończoną wariancją)', () => {
    for (const id of SANDBOX_IDS) {
      const p = defaultParams(id);
      const d = makeDistribution(id, p);
      const t = theoryMoments(id, p);
      if (!Number.isFinite(t.sd.value)) continue;
      const s = sampleSummary(drawSample(d, 10000, 42));
      const c = compareMean(s, t.mean.value, t.sd.value);
      expect(Math.abs(c.z), id).toBeLessThan(4.5);
      expect(c.seText).toContain(`pierwiastek z 10${THIN_NBSP}000`);
    }
  });
  it('porównanie opisuje brak teoretycznej średniej / odchylenia', () => {
    const s = sampleSummary([1, 2, 3]);
    expect(compareMean(s, Infinity, Infinity).verdict).toMatch(/nie istnieje/);
    expect(compareMean(s, 2, Infinity).verdict).toMatch(/nieskończone/);
    expect(compareMean(s, 2, 0).z).toBe(0);
    const c = compareMean(sampleSummary([2, 4]), 2, 2);
    // błąd standardowy = 2 / pierwiastek z 2 = 1,41; różnica 1 → 0,7 błędu
    expect(c.z).toBeCloseTo(1 / Math.SQRT2, 12);
    expect(c.verdict).toContain('0,7 błędu standardowego');
  });
  it('werdykt: liczby rzadkości liczone z dzwonu, różnica zawsze z jedną cyfrą po przecinku', () => {
    // scipy: 2 * norm.sf(2) = 0,0455 (raz na 22), 2 * norm.sf(3) = 0,0027 (raz na 370)
    expect(twoSidedTail(2)).toBeCloseTo(0.04550026389635842, 8);
    expect(twoSidedTail(3)).toBeCloseTo(0.0026997960632601965, 8);
    const s = sampleSummary([2, 4]); // średnia 3, błąd standardowy = sd / pierwiastek z 2
    const mid = compareMean(s, 3 - 2.5 / Math.SQRT2, 1); // z = 2,5
    expect(mid.verdict).toContain('2,5 błędu standardowego');
    expect(mid.verdict).toContain('raz na 22 próby');
    expect(mid.verdict).toContain('raz na 370');
    expect(compareMean(s, 3 - 1 / Math.SQRT2, 1).verdict).toContain('o 1,0 błędu standardowego');
    expect(compareMean(s, 3, 1).verdict).toContain('o 0,0 błędu standardowego');
    expect(compareMean(s, 3, 1).verdict).toContain('w 95 próbach na 100');
  });
  it('parseSeed przyjmuje tylko cyfry', () => {
    expect(parseSeed(' 123 ')).toBe(123);
    expect(parseSeed('0')).toBe(0);
    expect(parseSeed('-1')).toBeNull();
    expect(parseSeed('1.5')).toBeNull();
    expect(parseSeed('abc')).toBeNull();
    expect(parseSeed('')).toBeNull();
  });
});

describe('wykres', () => {
  it('każda wartość próby trafia do słupka albo do licznika „poza oknem”', () => {
    for (const id of SANDBOX_IDS) {
      const d = makeDistribution(id, defaultParams(id));
      const xs = drawSample(d, 500, 3);
      const pd = plotData(d, xs);
      const inside = pd.bins.reduce((a, b) => a + b.count, 0);
      expect(inside + pd.outsideLow + pd.outsideHigh, id).toBe(500);
      // pole histogramu = odsetek próby w oknie
      const area = pd.bins.reduce((a, b) => a + b.observed * (b.x1 - b.x0), 0);
      expect(area, id).toBeCloseTo(inside / 500, 9);
      expect(pd.yTop, id).toBeGreaterThan(0);
      expect(pd.bins.length, id).toBeLessThanOrEqual(120);
    }
  });
  it('okno obejmuje prawie całą masę rozkładu', () => {
    for (const id of SANDBOX_IDS) {
      const d = makeDistribution(id, defaultParams(id));
      const { lo, hi } = plotWindow(d);
      expect(hi, id).toBeGreaterThan(lo);
      const mass = d.kind === 'discrete' ? d.cdf(hi) - d.cdf(lo - 1) : d.cdf(hi) - d.cdf(lo);
      expect(mass, id).toBeGreaterThan(id === 'pareto' ? 0.95 : 0.99);
    }
  });
  it('dyskretny: słupki szansy teoretycznej sumują się do masy w oknie', () => {
    const d = makeDistribution('binomial', { n: 20, p: 0.3 });
    const pd = plotData(d, drawSample(d, 100, 1));
    expect(pd.groupWidth).toBe(1);
    expect(pd.curve.length).toBe(pd.bins.length);
    const sum = pd.bins.reduce((a, b) => a + b.theory, 0);
    expect(sum).toBeCloseTo(d.cdf(pd.hi) - d.cdf(pd.lo - 1), 12);
  });
  it('szeroki dyskretny łączy sąsiednie wartości', () => {
    const d = makeDistribution('negativeBinomial', { r: 0.5, p: 0.01 });
    const pd = plotData(d, drawSample(d, 300, 1));
    expect(pd.groupWidth).toBeGreaterThan(1);
    expect(pd.bins.length).toBeLessThanOrEqual(120);
  });
  it('nieograniczona gęstość przy zerze jest ucięta, a dzwon normalny — nie', () => {
    const g = makeDistribution('gamma', { shape: 0.3, scale: 2 });
    expect(plotData(g, drawSample(g, 300, 1)).clipped).toBe(true);
    const n = makeDistribution('normal', { mean: 16.7, sd: 2.4 });
    const pn = plotData(n, drawSample(n, 300, 1));
    expect(pn.clipped).toBe(false);
    expect(pn.yTop).toBeGreaterThanOrEqual(n.density(16.7));
  });
});

describe('fmtSmart', () => {
  it('przecinek dziesiętny, spacja tysięcy, sensowna liczba cyfr', () => {
    expect(fmtSmart(16.7)).toBe('16,7');
    expect(fmtSmart(0.0123456)).toBe('0,0123');
    expect(fmtSmart(1234.56)).toBe(`1${THIN_NBSP}234,6`);
    expect(fmtSmart(25000.4)).toBe(`25${THIN_NBSP}000`);
    expect(fmtSmart(Infinity)).toBe('∞');
    expect(fmtSmart(0)).toBe('0');
  });
});
