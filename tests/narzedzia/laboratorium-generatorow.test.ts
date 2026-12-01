import { describe, expect, it } from 'vitest';
import { GENERATOR_CATALOG, createGenerator, randomnessBattery } from '../../src/stats/generators';
import { getEntry } from '../../src/lessons/registry';
import { TOOLS } from '../../src/tools/registry';
import { fmtInt } from '../../src/engine/format';
import {
  BATTERY_COUNTS,
  BATTERY_SIZE,
  CUBE_POINTS,
  LAB_LESSONS,
  MAX_STEP,
  STREAM_LEN,
  batteryOn,
  changedBits,
  clampStep,
  cubeTriples,
  distinctPoints,
  fmtBigInt,
  fmtChance,
  fractionFormula,
  overallWords,
  groupedBits,
  groupedHex,
  isGeneratorId,
  parseSeed,
  planesInfo,
  runBattery,
  streamFloats,
  summarizeBattery,
  traceGenerator,
  verdictWords,
} from '../../src/tools/laboratorium-generatorow/model';

describe('laboratorium generatorów — pomocniki', () => {
  it('ziarno z pola tekstowego', () => {
    expect(parseSeed('42')).toBe(42);
    expect(parseSeed(' 999 999 ')).toBe(999_999);
    expect(parseSeed('1000000')).toBeNull();
    expect(parseSeed('-3')).toBeNull();
    expect(parseSeed('1,5')).toBeNull();
    expect(parseSeed('')).toBeNull();
  });
  it('krok przycięty do 0 … MAX_STEP', () => {
    expect(clampStep(-4)).toBe(0);
    expect(clampStep(3.4)).toBe(3);
    expect(clampStep(1e9)).toBe(MAX_STEP);
    expect(clampStep(NaN)).toBe(0);
  });
  it('zapisy liczb', () => {
    expect(fmtBigInt(2n ** 64n - 1n)).toBe('18 446 744 073 709 551 615');
    expect(fmtBigInt(1234)).toBe('1 234');
    expect(fmtBigInt(12345)).toBe('12 345');
    expect(fmtBigInt(123456789)).toBe(fmtInt(123456789));
    expect(groupedHex(0xabcdef, 32)).toBe('0x00ab cdef');
    expect(groupedHex(65539, 31)).toBe('0x0001 0003');
    expect(groupedBits(5, 10)).toBe('00 00000101');
  });
  it('identyfikatory generatorów', () => {
    expect(isGeneratorId('randu')).toBe(true);
    expect(isGeneratorId('nic')).toBe(false);
    expect(isGeneratorId(undefined)).toBe(false);
  });
  it('wartość p słownie', () => {
    expect(fmtChance(0.5)).toBe('0,500');
    expect(fmtChance(2e-5)).toBe('ok. 10^−5');
    expect(fmtChance(0)).toBe('< 10^−10');
    expect(fmtChance(NaN)).toBe('—');
  });
});

describe('stan krok po kroku', () => {
  it('RANDU: stan = 65 539 × poprzedni modulo 2^31, ułamek = stan / 2^31', () => {
    const t = traceGenerator('randu', 1, 3);
    // ziarno 1: 65 539, 393 225, 1 769 499 (przeliczone w Pythonie)
    expect(t.outputs.slice(0, 3).map((o) => o.raw)).toEqual(['65 539', '393 225', '1 769 499']);
    expect(t.words[0].value).toBe(1769499n);
    expect(t.prevWords![0].value).toBe(393225n);
    expect(t.last!.u).toBeCloseTo(1769499 / 2 ** 31, 12);
    expect(t.outputs.length).toBe(STREAM_LEN);
    expect(fractionFormula(t.last!)).toContain('/ 4 294 967 296 =');
  });
  it('xorshift32 z ziarnem 1: 270 369, 67 634 689 (wzorzec z Pythona)', () => {
    const t = traceGenerator('xorshift32', 1, 2);
    expect(t.outputs[0].u32).toBe(270369);
    expect(t.outputs[1].u32).toBe(67634689);
    expect(t.words[0].ones).toBe(t.words[0].bits.split('').filter((b) => b === '1').length);
  });
  it('krok 0 pokazuje samo ziarno, bez wyjścia', () => {
    const t = traceGenerator('pcg32', 5, 0);
    expect(t.last).toBeNull();
    expect(t.prevWords).toBeNull();
    expect(t.step).toBe(0);
  });
  it('dla każdego generatora nextOutput i next robią ten sam jeden krok; strumień zgadza się z next()', () => {
    for (const g of GENERATOR_CATALOG) {
      const t = traceGenerator(g.id, 7, 5);
      const gen = createGenerator(g.id, 7);
      const ref = Array.from({ length: STREAM_LEN }, () => gen.next() >>> 0);
      expect(t.outputs.map((o) => o.u32), g.id).toEqual(ref);
      const after = createGenerator(g.id, 7);
      for (let i = 0; i < 5; i++) after.nextOutput();
      expect(t.words.map((w) => w.value), g.id).toEqual(after.stateWords().map((w) => BigInt.asUintN(w.width, w.value)));
      expect(changedBits(t.words[0], t.words[0])).toBe(0);
      const s = streamFloats(g.id, 7, 4);
      expect(Array.from(s)).toEqual(ref.slice(0, 4).map((v) => v / 2 ** 32));
    }
  });
});

describe('sześcian i płaszczyzny', () => {
  it('trójki zachodzące z kolejnych ułamków', () => {
    const ts = cubeTriples('pcg32', 3, 10);
    const u = streamFloats('pcg32', 3, 12);
    expect(ts.length).toBe(10);
    expect(ts[4]).toEqual([u[4], u[5], u[6]]);
    expect(cubeTriples('randu', 1).length).toBe(CUBE_POINTS);
  });
  it('mały zegar ma tylko 16 różnych punktów', () => {
    expect(distinctPoints(cubeTriples('clock16', 1, 200))).toBe(16);
  });
  it('RANDU: h = (9, −6, 1), 15 płaszczyzn, rysowalne', () => {
    const p = planesInfo('randu', 1)!;
    expect(p.h).toEqual([9, -6, 1]);
    expect(p.bound).toBe(16);
    expect(p.hit).toBeLessThanOrEqual(15);
    expect(p.sameResidue).toBe(true);
    expect(p.drawable).toBe(true);
    expect(p.formula).toContain('reszta z dzielenia przez 2 147 483 648 = 0');
  });
  it('generatory bez LCG nie mają testu płaszczyzn', () => {
    expect(planesInfo('pcg32', 1)).toBeNull();
    expect(planesInfo('xorshift32', 1)).toBeNull();
  });
  it('glibc (przyrost ≠ 0) nie jest rysowany', () => {
    const p = planesInfo('glibc', 1);
    expect(p).not.toBeNull();
    expect(p!.drawable).toBe(false);
  });
});

describe('bateria testów', () => {
  it('liczy dokładnie to samo co randomnessBattery', () => {
    for (const id of ['pcg32', 'randu'] as const) {
      const mine = runBattery(id, 11, 20_000);
      const ref = randomnessBattery(createGenerator(id, 11), { count: 20_000 });
      mine.forEach((r, i) => {
        expect(r.statistic, `${id} ${r.key}`).toBe(ref[i].statistic);
        expect(r.pValue, `${id} ${r.key}`).toBe(ref[i].pValue);
      });
    }
  });
  it('RANDU oblewa trójki, PCG32 przechodzi wszystko (ziarno 1, 100 000 liczb)', () => {
    const randu = runBattery('randu', 1, 100_000);
    expect(randu.find((r) => r.key === 'trojki')!.verdict).toBe('porażka');
    expect(randu.find((r) => r.key === 'trojki')!.statistic).toBeCloseTo(PY_RANDU_SERIAL, 6);
    expect(summarizeBattery(randu).overall).toBe('porażka');
    const pcg = runBattery('pcg32', 1, 100_000);
    expect(pcg.every((r) => r.verdict === 'zgodnie')).toBe(true);
    expect(summarizeBattery(pcg)).toMatchObject({ fails: 0, suspects: 0, ok: 6, overall: 'zgodnie' });
  });
  it('za mało danych na trójki: poniżej 12 288 liczb (średnio < 1 trójka na kratkę)', () => {
    const few = batteryOn(createGenerator('pcg32', 1), 6000);
    expect(few.find((r) => r.key === 'trojki')!.verdict).toBe('za mało danych');
    expect(summarizeBattery(few).tooFew).toBeGreaterThan(0);
  });
  it('wzory słowne mają podstawione liczby z wyniku', () => {
    const rows = runBattery('xorshift32', 2, 20_000);
    const uni = rows[0];
    expect(uni.formula).toContain('20 000 / 100 = 200');
    expect(uni.formula).toContain(uni.statText);
    expect(rows[5].formula).toContain('512³ / (4 × 16 777 216) = 2');
    for (const r of rows) {
      expect(r.formula.length).toBeGreaterThan(20);
      expect(verdictWords(r.verdict, r.pValue).length).toBeGreaterThan(10);
    }
  });
  it('wartości p: niezależne przeliczenie w Pythonie (scipy) dla pcg32, ziarno 1, 20 000 liczb', () => {
    // chi-kwadrat 100 przedziałów — scipy.stats.chisquare na tych samych liczbach (skrypt w raporcie)
    const rows = runBattery('pcg32', 1, 20_000);
    expect(rows[0].statistic).toBeCloseTo(PY_PCG_UNI_STAT, 6);
    expect(rows[0].pValue).toBeCloseTo(PY_PCG_UNI_P, 6);
  });
  it('liczby wyników baterii rosną', () => {
    expect([...BATTERY_COUNTS].sort((a, b) => a - b)).toEqual([...BATTERY_COUNTS]);
  });
});

describe('narzędzie', () => {
  it('jest w spisie narzędzi', () => {
    expect(TOOLS.some((t) => t.id === 'laboratorium-generatorow')).toBe(true);
  });
  it('odnośniki prowadzą do istniejących lekcji części 4', () => {
    for (const l of LAB_LESSONS) expect(getEntry(l.id), l.id).toBeTruthy();
    for (const g of GENERATOR_CATALOG) expect(getEntry(g.lesson), g.lesson).toBeTruthy();
  });
});

// Wartości z Pythona (numpy/scipy) — uzupełnione po przeliczeniu.
const PY_PCG_UNI_STAT = 98.68;
const PY_PCG_UNI_P = 0.4901680475447413;
// RANDU, ziarno 1, 100 000 liczb: test trójek 16³ — scipy: statystyka 16 481,45, p = 0.
const PY_RANDU_SERIAL = 16481.452704527044;

describe('laboratorium generatorów — poprawki po recenzji', () => {
  it('środek kwadratu: wartość p, której nie da się policzyć, ma osobny opis bez „szansy —”', () => {
    const rows = runBattery('middle-square', 1, 20_000);
    const nan = rows.filter((r) => !Number.isFinite(r.pValue));
    expect(nan.length).toBeGreaterThan(0);
    for (const r of nan) {
      const w = verdictWords(r.verdict, r.pValue);
      expect(w).toContain('nie da się policzyć');
      expect(w).not.toContain('szansa —');
      expect(w).not.toContain('NaN');
    }
  });

  it('liczba testów z wyniku, nie na sztywno', () => {
    const rows = runBattery('pcg32', 1, 20_000);
    expect(rows.length).toBe(BATTERY_SIZE);
    const s = summarizeBattery(rows);
    expect(s.total).toBe(rows.length);
    const fake = { total: 5, fails: 1, suspects: 0, ok: 4, tooFew: 0, overall: 'porażka' as const };
    expect(overallWords(fake)).toContain('1 z 5 testów');
    const sus = { total: 4, fails: 0, suspects: 2, ok: 2, tooFew: 0, overall: 'podejrzane' as const };
    expect(overallWords(sus)).toContain('2 z 4 testów');
    expect(overallWords(sus)).toContain('Przy 4 testach');
  });
});
