import { describe, expect, it } from 'vitest';
import { getEntry } from '../../src/lessons/registry';
import { TOOLS } from '../../src/tools/registry';
import { fmtInt } from '../../src/engine/format';
import {
  DEFAULT_SEED,
  MAX_WORK,
  MODES,
  SPECS,
  calculate,
  defaultRaw,
  fieldVisible,
  fmtSig,
  mdeMeans,
  minNBothBounds,
  parsePercent,
  parseSeed,
  points,
  readInputs,
  simPlan,
  simulate,
  type Mode,
  type Values,
} from '../../src/tools/kalkulator-liczebnosci/model';

/** Wartości wzorcowe policzone niezależnie w Pythonie (scipy.stats.norm.ppf, nct, optimize.brentq). */
const PY = {
  mean: 704.2607919319671, // (1,959964 × 1,354 / 0,1)²
  mean99: 106.15834561633942, // (2,575829 × 2 / 0,5)²
  prop: 19752.43552471533, // 1,96² × 0,1515 × 0,8485 / 0,005²
  prop90: 751.5398483598369, // 1,645² × 0,25 / 0,03²
  pct95: 7298.771759318838, // 1,96² × 0,95 × 0,05 / 0,005²
  pct99: 9507.610581217961, // 1,96² × 0,99 × 0,01 / 0,002²
  minUpper95: 71.91738214828459, // ln(0,025) / ln(0,95)
  minLower10: 35.01197228470401, // ln(0,025) / ln(0,9)
  rare: 997.0788083226121, // ln(0,05) / ln(0,997)
  rare99: 1532.7529905469282, // ln(0,01) / ln(0,997)
  twoMeans: 1569.7759468698173, // 2 × (1,96 + 0,8416)² × 4² / 0,4²
  twoMeans01: 267.82896904647356, // α = 0,01, moc 90%, odchylenie 3, różnica 1
  mde: 0.4133521101993295, // (1,96 + 0,8416) × 4 × √(2 / 1470)
  twoProps: 4723.846491946398, // 15% kontra 13%
  mdePropB: 0.1829937728351064, // brentq: moc(2000, 15%, pB) = 0,8
  tTest: 1571, // scipy.stats.nct: najmniejsze n z mocą ≥ 0,8 dla d = 0,1
};

function values(mode: Mode, raw: Record<string, string>): Values {
  const r = readInputs(mode, { ...defaultRaw(mode), ...raw });
  if (!r.ok) throw new Error(r.error);
  return r.v;
}

describe('kalkulator liczebności — spis i odnośniki', () => {
  it('narzędzie jest w spisie TOOLS', () => {
    expect(TOOLS.some((t) => t.id === 'kalkulator-liczebnosci')).toBe(true);
  });
  it('każdy tryb odsyła do istniejących lekcji', () => {
    for (const m of MODES) {
      expect(SPECS[m].lessons.length).toBeGreaterThan(1);
      for (const l of SPECS[m].lessons) expect(getEntry(l.id), l.id).toBeTruthy();
    }
  });
  it('wartości startowe każdego trybu dają poprawny rachunek', () => {
    for (const m of MODES) {
      const r = readInputs(m, defaultRaw(m));
      expect(r.ok, m).toBe(true);
      if (r.ok) {
        const c = calculate(m, r.v);
        expect(Number.isInteger(c.n) && c.n > 0, m).toBe(true);
        expect(c.substituted).toContain(',');
        expect(c.promise).not.toMatch(/pewn/i);
      }
    }
  });
});

describe('odczyt pól', () => {
  it('procenty: „15”, „15%”, „15,5”, ułamek „30/10000”', () => {
    expect(parsePercent('15')).toBe(15);
    expect(parsePercent('15%')).toBe(15);
    expect(parsePercent('15,5')).toBe(15.5);
    expect(parsePercent('30/10000')).toBeCloseTo(0.003, 12);
    expect(parsePercent('abc')).toBeNull();
    expect(values('rzadkie', { p: '30/10000' }).p).toBeCloseTo(0.003, 12);
    expect(values('rzadkie', { p: '0,3' }).p).toBeCloseTo(0.003, 12);
  });
  it('odrzuca złe wpisy z komunikatem', () => {
    expect(readInputs('srednia', { ...defaultRaw('srednia'), sd: '-1' }).ok).toBe(false);
    expect(readInputs('odsetek', { ...defaultRaw('odsetek'), p: '120' }).ok).toBe(false);
    const r = readInputs('percentyl', { ...defaultRaw('percentyl'), q: '99', margin: '2' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.key).toBe('margin');
    const r95 = readInputs('percentyl', { ...defaultRaw('percentyl'), q: '95', margin: '6' });
    expect(r95.ok).toBe(false);
    if (!r95.ok) expect(r95.error).toContain('najwyżej 5 punktów');
    const r98 = readInputs('percentyl', { ...defaultRaw('percentyl'), q: '98', margin: '3' });
    if (!r98.ok) expect(r98.error).toContain('najwyżej 2 punkty');
    const r995 = readInputs('percentyl', { ...defaultRaw('percentyl'), q: '99,5', margin: '1' });
    if (!r995.ok) expect(r995.error).toContain('najwyżej 0,5 punktu');
    expect(readInputs('roznica', { ...defaultRaw('roznica'), kind: '1', pA: '15', pB: '15' }).ok).toBe(false);
    expect(readInputs('roznica', { ...defaultRaw('roznica'), goal: '1', n: '1,5' }).ok).toBe(false);
  });
  it('ziarno: tylko cyfry', () => {
    expect(parseSeed(' 42 ')).toBe(42);
    expect(parseSeed('4.2')).toBeNull();
    expect(parseSeed('-1')).toBeNull();
  });
  it('pola zależne od wyboru', () => {
    const f = SPECS.roznica.fields;
    const pB = f.find((x) => x.key === 'pB')!;
    const n = f.find((x) => x.key === 'n')!;
    expect(fieldVisible(pB, { kind: '1', goal: '0' })).toBe(true);
    expect(fieldVisible(pB, { kind: '0', goal: '0' })).toBe(false);
    expect(fieldVisible(n, { kind: '0', goal: '1' })).toBe(true);
    expect(fieldVisible(n, { kind: '0', goal: '0' })).toBe(false);
  });
});

describe('rachunki zgodne ze scipy', () => {
  it('średnia', () => {
    const c = calculate('srednia', values('srednia', { sd: '1,354', margin: '0,1', level: '0.95' }));
    expect(c.exact).toBeCloseTo(PY.mean, 6);
    expect(c.n).toBe(Math.ceil(PY.mean));
    expect(c.substituted).toContain('(1,96 × 1,354 / 0,1)²');
    expect(c.substituted).toContain('705');
    const c99 = calculate('srednia', values('srednia', { sd: '2', margin: '0,5', level: '0.99' }));
    expect(c99.exact).toBeCloseTo(PY.mean99, 6);
    expect(c99.n).toBe(107);
  });
  it('odsetek', () => {
    const c = calculate('odsetek', values('odsetek', { p: '15,15', margin: '0,5' }));
    expect(c.exact).toBeCloseTo(PY.prop, 4);
    expect(c.n).toBe(19_753);
    expect(c.substituted).toContain(fmtInt(19_753));
    expect(c.promise).toContain('0,5 punktu procentowego');
    const c90 = calculate('odsetek', values('odsetek', { p: '50', margin: '3', level: '0.9' }));
    expect(c90.exact).toBeCloseTo(PY.prop90, 6);
  });
  it('percentyl i najmniejsza liczebność, żeby przedział miał obie granice', () => {
    const c = calculate('percentyl', values('percentyl', { q: '95', margin: '0,5' }));
    expect(c.exact).toBeCloseTo(PY.pct95, 5);
    expect(c.n).toBe(7299);
    const c99 = calculate('percentyl', values('percentyl', { q: '99', margin: '0,2' }));
    expect(c99.exact).toBeCloseTo(PY.pct99, 5);
    expect(minNBothBounds(0.95, 0.95).raw).toBeCloseTo(PY.minUpper95, 10);
    expect(minNBothBounds(0.95, 0.95).n).toBe(72);
    expect(c.notes.join(' ')).toContain('72 sesji');
    // pod medianą wiąże granica dolna: ln(0,025) / ln(1 − 0,1)
    expect(minNBothBounds(0.1, 0.95).raw).toBeCloseTo(PY.minLower10, 10);
    expect(minNBothBounds(0.1, 0.95).n).toBe(36);
    expect(minNBothBounds(0.05, 0.95).n).toBe(minNBothBounds(0.95, 0.95).n);
    const c10 = calculate('percentyl', values('percentyl', { q: '10', margin: '2' }));
    expect(c10.notes.join(' ')).toContain('ln(0,025) / ln(0,9) = 35,01 → 36 sesji');
  });
  it('rzadkie zdarzenie i reguła trzech', () => {
    const c = calculate('rzadkie', values('rzadkie', { p: '0,3', see: '0.95' }));
    expect(c.exact).toBeCloseTo(PY.rare, 6);
    expect(c.n).toBe(998);
    expect(c.notes.join(' ')).toContain(`3 / 0,003 = ${fmtInt(1000)}`);
    expect(c.simTarget).toBeGreaterThanOrEqual(0.95);
    const c99 = calculate('rzadkie', values('rzadkie', { p: '0,3', see: '0.99' }));
    expect(c99.exact).toBeCloseTo(PY.rare99, 6);
  });
  it('rzadkie: przedział ufności jako zdanie o metodzie, podstawienia zgodne z wynikiem', () => {
    const c = calculate('rzadkie', values('rzadkie', { p: '0,3', see: '0.95' }));
    const back = c.notes.find((n) => n.startsWith('W drugą stronę'))!;
    expect(back).toContain('2,996 / 998');
    expect(back).toMatch(/w około 95(,0)?% powtórzeń nie zaniża/);
    const c90 = calculate('rzadkie', values('rzadkie', { p: '0,3', see: '0.9' }));
    // licznik −ln(0,1) = 2,3026; 2,303 / 0,003 = 767,5 (a nie „2,3 / 0,003”)
    expect(c90.notes.join(' ')).toContain('2,303 / 0,003 = 767,5');
    expect(c90.notes.join(' ')).toContain(`2,303 / ${fmtInt(c90.n)}`);
  });
  it('żaden tekst wyniku nie mówi o „pewności” jednej próby', () => {
    for (const m of MODES) {
      const r = readInputs(m, defaultRaw(m));
      if (!r.ok) continue;
      const c = calculate(m, r.v);
      expect([c.headline, c.wordFormula, c.substituted, c.promise, ...c.notes].join(' '), m).not.toMatch(/pewn/i);
    }
    const rare = calculate('rzadkie', values('rzadkie', { p: '0,3', see: '0.9' }));
    expect([rare.headline, rare.promise, ...rare.notes].join(' ')).not.toMatch(/pewn/i);
  });
  it('różnica dwóch średnich: liczebność, test t i najmniejszy wykrywalny efekt', () => {
    const c = calculate('roznica', values('roznica', { kind: '0', goal: '0', sd: '4', diff: '0,4' }));
    expect(c.exact).toBeCloseTo(PY.twoMeans, 5);
    expect(c.n).toBe(1570);
    expect(c.notes.join(' ')).toContain(fmtInt(1571));
    expect(c.notes.join(' ')).toContain('15,7');
    expect(c.simTarget).toBeGreaterThanOrEqual(0.8);
    const c01 = calculate('roznica', values('roznica', { kind: '0', goal: '0', sd: '3', diff: '1', alpha: '0.01', power: '0.9' }));
    expect(c01.exact).toBeCloseTo(PY.twoMeans01, 5);
    expect(mdeMeans(4, 1470, 0.05, 0.8)).toBeCloseTo(PY.mde, 10);
    const m = calculate('roznica', values('roznica', { kind: '0', goal: '1', sd: '4', n: '1470' }));
    expect(m.exact).toBeCloseTo(PY.mde, 10);
    expect(m.simTarget).toBeCloseTo(0.8, 5); // + znikomy drugi ogon testu dwustronnego
  });
  it('różnica dwóch odsetków: liczebność i najmniejszy wykrywalny efekt', () => {
    const c = calculate('roznica', values('roznica', { kind: '1', goal: '0', pA: '15', pB: '13' }));
    expect(c.exact).toBeCloseTo(PY.twoProps, 4);
    expect(c.n).toBe(4724);
    const m = calculate('roznica', values('roznica', { kind: '1', goal: '1', pA: '15', n: '2000' }));
    expect(m.exact + 0.15).toBeCloseTo(PY.mdePropB, 8);
    expect(m.simTarget).toBeCloseTo(0.8, 6);
  });
  it('test t zgodny z wzorcem scipy', () => {
    const c = calculate('roznica', values('roznica', { kind: '0', goal: '0', sd: '1', diff: '0,1' }));
    expect(c.notes.join(' ')).toContain(fmtInt(PY.tTest));
  });
});

describe('formatowanie', () => {
  it('cyfry znaczące i punkty procentowe', () => {
    expect(fmtSig(-0.0030045)).toBe('−0,003005');
    expect(points(0.005)).toBe('0,5 punktu procentowego');
    expect(points(0.02)).toBe('2 punkty procentowe');
    expect(points(0.05)).toBe('5 punktów procentowych');
    expect(points(0.01)).toBe('1 punkt procentowy');
  });
});

describe('symulacja sprawdzająca', () => {
  it('jest powtarzalna przy tym samym ziarnie i zmienia się przy innym', () => {
    const c = calculate('odsetek', values('odsetek', {}));
    const a = simulate(c, DEFAULT_SEED, 1000);
    const b = simulate(c, DEFAULT_SEED, 1000);
    const d = simulate(c, DEFAULT_SEED + 1, 1000);
    expect(a.share).toBe(b.share);
    expect(a.share).not.toBe(d.share);
  });
  it('osiąga pokrycie albo moc bliskie rachunkowi we wszystkich trybach', () => {
    const cases: Array<[Mode, Record<string, string>]> = [
      ['srednia', {}],
      ['odsetek', {}],
      ['percentyl', {}],
      ['rzadkie', {}],
      ['roznica', { kind: '0', goal: '0', sd: '4', diff: '0,8' }],
      ['roznica', { kind: '0', goal: '1', sd: '4', n: '400' }],
      ['roznica', { kind: '1', goal: '0' }],
      ['roznica', { kind: '1', goal: '1', n: '2000' }],
    ];
    for (const [m, raw] of cases) {
      const c = calculate(m, values(m, raw));
      const plan = simPlan(c, 1000);
      expect(plan.blocked, m).toBe(false);
      const s = simulate(c, DEFAULT_SEED, plan.trials);
      expect(Math.abs(s.share - c.simTarget), `${m} ${JSON.stringify(raw)}`).toBeLessThan(4 * s.se + 0.01);
      expect(s.text).toContain('powtórzeń');
      expect(s.verdictText.length).toBeGreaterThan(10);
    }
  });
  it('ogranicza pracę symulacji na telefonie', () => {
    const big = calculate('srednia', values('srednia', { sd: '10', margin: '0,01' }));
    const plan = simPlan(big, 5000);
    expect(plan.blocked).toBe(true);
    const mid = calculate('srednia', values('srednia', { sd: '1', margin: '0,005' }));
    const p2 = simPlan(mid, 5000);
    expect(p2.reduced).toBe(true);
    expect(p2.trials * mid.n).toBeLessThanOrEqual(MAX_WORK);
  });
});
