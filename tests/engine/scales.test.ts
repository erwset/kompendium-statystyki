import { describe, expect, it } from 'vitest';
import { fmtInt, fmtNum } from '../../src/engine/format';
import { axisTicks, binCounts, linearScale, logAxisTicks, logMinorTicks, logScale, niceTicks } from '../../src/engine/scales';

describe('linearScale', () => {
  it('przelicza proporcjonalnie i z powrotem', () => {
    const s = linearScale([0, 1], [-8, 8]);
    expect(s(0)).toBe(-8);
    expect(s(1)).toBe(8);
    expect(s(0.5)).toBe(0);
    expect(s(0.25)).toBe(-4);
    expect(s.invert(4)).toBe(0.75);
    for (const v of [0, 0.1, 0.33, 0.9, 1]) expect(s.invert(s(v))).toBeCloseTo(v, 12);
  });

  it('nie przycina wartości spoza dziedziny', () => {
    const s = linearScale([10, 20], [0, 100]);
    expect(s(25)).toBe(150);
    expect(s(5)).toBe(-50);
  });

  it('obsługuje odwróconą dziedzinę i odwrócony zakres', () => {
    expect(linearScale([20, 10], [0, 100])(12.5)).toBe(75);
    expect(linearScale([0, 10], [100, 0])(2.5)).toBe(75);
  });

  it('dziedzina o zerowej szerokości daje środek zakresu zamiast NaN', () => {
    const s = linearScale([5, 5], [0, 10]);
    expect(s(5)).toBe(5);
    expect(s(123)).toBe(5);
    expect(Number.isFinite(s.invert(3))).toBe(true);
    expect(linearScale([0, 1], [4, 4]).invert(4)).toBe(0.5);
  });
});

describe('logScale', () => {
  it('równe proporcje dają równe odstępy', () => {
    const s = logScale([10, 10000], [0, 3]);
    expect(s(10)).toBeCloseTo(0, 12);
    expect(s(100)).toBeCloseTo(1, 12);
    expect(s(1000)).toBeCloseTo(2, 12);
    expect(s(10000)).toBeCloseTo(3, 12);
    expect(s.invert(1.5)).toBeCloseTo(10 ** 2.5, 9);
    for (const v of [10, 37, 512, 9999]) expect(s.invert(s(v))).toBeCloseTo(v, 8);
  });

  it('wartości niedodatnie trafiają na początek zakresu, nie w NaN', () => {
    const s = logScale([1, 1000], [-8, 8]);
    expect(s(0)).toBe(-8);
    expect(s(-5)).toBe(-8);
  });

  it('odrzuca niedodatnią dziedzinę', () => {
    expect(() => logScale([0, 100], [0, 1])).toThrow(RangeError);
    expect(() => logScale([-1, 100], [0, 1])).toThrow(RangeError);
    expect(() => logScale([1, NaN], [0, 1])).toThrow(RangeError);
  });
});

describe('niceTicks', () => {
  it('daje okrągłe wartości w zakresie', () => {
    expect(niceTicks(0, 1, 5)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(0, 10, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(niceTicks(0, 1, 2)).toEqual([0, 0.5, 1]);
    expect(niceTicks(0, 1, 10)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
  });

  it('nie wychodzi poza zakres, gdy końce nie są okrągłe', () => {
    expect(niceTicks(13, 47, 4)).toEqual([20, 30, 40]);
    expect(niceTicks(-3.7, 4.2, 4)).toEqual([-2, 0, 2, 4]);
    const ticks = niceTicks(0.137, 0.862, 6);
    expect(ticks[0]).toBeGreaterThanOrEqual(0.137);
    expect(ticks[ticks.length - 1]).toBeLessThanOrEqual(0.862);
  });

  it('nie zostawia śmieci zmiennoprzecinkowych', () => {
    for (const t of niceTicks(0, 1, 10)) expect(String(t).length).toBeLessThanOrEqual(3);
    for (const t of niceTicks(-0.3, 0.3, 6)) expect(String(Math.abs(t)).length).toBeLessThanOrEqual(4);
    expect(niceTicks(-1, 1, 4).some((t) => Object.is(t, -0))).toBe(false);
  });

  it('radzi sobie z ujemnymi, małymi i dużymi zakresami', () => {
    expect(niceTicks(-10, -5, 5)).toEqual([-10, -9, -8, -7, -6, -5]);
    expect(niceTicks(0, 0.001, 2)).toEqual([0, 0.0005, 0.001]);
    expect(niceTicks(0, 1e6, 4)).toEqual([0, 200000, 400000, 600000, 800000, 1000000]);
  });

  it('przypadki brzegowe', () => {
    expect(niceTicks(5, 5, 4)).toEqual([5]);
    expect(niceTicks(10, 0, 2)).toEqual([0, 5, 10]); // zamienione końce
    expect(niceTicks(NaN, 1, 4)).toEqual([]);
    expect(niceTicks(0, Infinity, 4)).toEqual([]);
    expect(niceTicks(0, 1, 0).length).toBeGreaterThan(0);
    expect(niceTicks(0, 1, NaN).length).toBeGreaterThan(0);
  });

  it('liczba kresek jest zbliżona do żądanej', () => {
    for (const [min, max] of [[0, 1], [0, 37], [-250, 990], [0.02, 0.07]]) {
      for (const n of [3, 5, 8]) {
        const count = niceTicks(min, max, n).length;
        expect(count, `${min}…${max}, około ${n}`).toBeGreaterThanOrEqual(2);
        expect(count, `${min}…${max}, około ${n}`).toBeLessThanOrEqual(2 * n + 2);
      }
    }
  });
});

describe('axisTicks', () => {
  it('kreski liniowe: położenie 0…1 i podpis z funkcji formatującej', () => {
    expect(axisTicks([0, 1], 5, (v) => fmtNum(v))).toEqual([
      { t: 0, label: '0' },
      { t: 0.2, label: '0,2' },
      { t: 0.4, label: '0,4' },
      { t: 0.6, label: '0,6' },
      { t: 0.8, label: '0,8' },
      { t: 1, label: '1' },
    ]);
  });

  it('położenie liczone względem dziedziny, nie pierwszej kreski', () => {
    const ticks = axisTicks([13, 47], 4, fmtInt);
    expect(ticks.map((t) => t.label)).toEqual(['20', '30', '40']);
    expect(ticks[0].t).toBeCloseTo(7 / 34, 12);
    expect(ticks[2].t).toBeCloseTo(27 / 34, 12);
  });

  it('odwrócona dziedzina odwraca położenia', () => {
    const ticks = axisTicks([10, 0], 2, fmtInt);
    expect(ticks).toEqual([
      { t: 1, label: '0' },
      { t: 0.5, label: '5' },
      { t: 0, label: '10' },
    ]);
  });

  it('skala logarytmiczna: potęgi dziesiątki w równych odstępach', () => {
    const ticks = axisTicks([10, 10000], 4, fmtInt, 'log');
    expect(ticks.map((t) => t.label)).toEqual(['10', '100', '1 000', '10 000']);
    expect(ticks.map((t) => t.t)).toEqual([0, expect.closeTo(1 / 3, 9), expect.closeTo(2 / 3, 9), 1]);
  });

  it('skala logarytmiczna na wąskim zakresie dokłada 2 i 5', () => {
    expect(axisTicks([1, 50], 5, fmtInt, 'log').map((t) => t.label)).toEqual(['1', '2', '5', '10', '20', '50']);
  });

  it('skala logarytmiczna na szerokim zakresie przerzedza dekady', () => {
    const ticks = axisTicks([1, 1e8], 4, (v) => String(v), 'log');
    expect(ticks.length).toBeLessThanOrEqual(5);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
  });

  it('wszystkie położenia mieszczą się w 0…1', () => {
    const cases: Array<[[number, number], 'linear' | 'log']> = [
      [[0, 1], 'linear'],
      [[-3.7, 4.2], 'linear'],
      [[0.137, 0.862], 'linear'],
      [[1, 1000], 'log'],
      [[3, 7000], 'log'],
      [[0.01, 0.5], 'log'],
      [[1000, 1], 'log'],
    ];
    for (const [domain, scale] of cases) {
      const ticks = axisTicks(domain, 5, (v) => String(v), scale);
      expect(ticks.length, `${domain} ${scale}`).toBeGreaterThan(0);
      for (const tick of ticks) {
        expect(tick.t).toBeGreaterThanOrEqual(0);
        expect(tick.t).toBeLessThanOrEqual(1);
      }
    }
  });

  it('zła dziedzina daje pustą listę zamiast błędu', () => {
    expect(axisTicks([5, 5], 4, String)).toEqual([]);
    expect(axisTicks([NaN, 1], 4, String)).toEqual([]);
    expect(axisTicks([0, 100], 4, String, 'log')).toEqual([]);
    expect(axisTicks([-1, 100], 4, String, 'log')).toEqual([]);
  });
});

describe('binCounts', () => {
  it('liczy wartości w równych przedziałach', () => {
    expect(binCounts([0.05, 0.15, 0.15, 0.95], { min: 0, max: 1, bins: 10 })).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 0, 1]);
  });

  it('granica należy do przedziału po prawej, a maksimum do ostatniego', () => {
    expect(binCounts([0, 1, 2, 3, 4], { min: 0, max: 4, bins: 4 })).toEqual([1, 1, 1, 2]);
    expect(binCounts([0.3], { min: 0, max: 1, bins: 10 })).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
    expect(binCounts([0.7], { min: 0, max: 1, bins: 10 })).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
  });

  it('pomija wartości spoza zakresu i nie-liczby', () => {
    expect(binCounts([-0.1, 0.5, 1.1, NaN, Infinity], { min: 0, max: 1, bins: 2 })).toEqual([0, 1]);
  });

  it('count ogranicza do pierwszych wartości (histogram narastający)', () => {
    const values = [1, 1, 3, 3, 3, 5];
    const opts = { min: 0, max: 6, bins: 3 };
    expect(binCounts(values, { ...opts, count: 0 })).toEqual([0, 0, 0]);
    expect(binCounts(values, { ...opts, count: 3 })).toEqual([2, 1, 0]);
    expect(binCounts(values, { ...opts, count: 6 })).toEqual([2, 3, 1]);
    expect(binCounts(values, { ...opts, count: 99 })).toEqual([2, 3, 1]);
    expect(binCounts(values, { ...opts, count: -4 })).toEqual([0, 0, 0]);
    expect(binCounts(values, { ...opts, count: 2.9 })).toEqual([2, 0, 0]);
    expect(binCounts(values, opts)).toEqual([2, 3, 1]);
  });

  it('przyjmuje tablice typowane i nie zmienia danych', () => {
    const values = new Float64Array([-1.5, -0.5, 0.5, 1.5, 1.5]);
    expect(binCounts(values, { min: -2, max: 2, bins: 4 })).toEqual([1, 1, 1, 2]);
    expect(Array.from(values)).toEqual([-1.5, -0.5, 0.5, 1.5, 1.5]);
  });

  it('suma słupków to liczba wartości w zakresie', () => {
    const values = Array.from({ length: 1000 }, (_, i) => Math.sin(i) * 3);
    const counts = binCounts(values, { min: -3, max: 3, bins: 17 });
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(counts).toHaveLength(17);
  });

  it('zły opis przedziałów daje same zera', () => {
    expect(binCounts([1, 2, 3], { min: 0, max: 0, bins: 3 })).toEqual([0, 0, 0]);
    expect(binCounts([1, 2, 3], { min: 5, max: 1, bins: 2 })).toEqual([0, 0]);
    expect(binCounts([1, 2, 3], { min: 0, max: 5, bins: 0 })).toEqual([]);
    expect(binCounts([], { min: 0, max: 1, bins: 2 })).toEqual([0, 0]);
  });
});

describe('logMinorTicks i logAxisTicks — kreski pośrednie osi logarytmicznej', () => {
  const at = (v: number, d: [number, number]): number => (Math.log10(v) - Math.log10(d[0])) / (Math.log10(d[1]) - Math.log10(d[0]));

  it('2, 3, 5 × potęga dziesiątki, ściśle wewnątrz dziedziny, bez podpisu, rosnąco', () => {
    const d: [number, number] = [1, 100];
    const ticks = logMinorTicks(d);
    expect(ticks.map((t) => t.label)).toEqual(Array(6).fill(undefined));
    [2, 3, 5, 20, 30, 50].forEach((v, i) => expect(ticks[i].t).toBeCloseTo(at(v, d), 12));
  });

  it('dziedzina nie na potęgach dziesiątki, odwrócona i własne mnożniki', () => {
    expect(logMinorTicks([3, 40]).length).toBe(3); // 5, 20, 30
    const rev = logMinorTicks([100, 1]);
    expect(rev[0].t).toBeCloseTo(1 - at(50, [1, 100]), 12);
    expect(logMinorTicks([1, 10], { multipliers: [2, 4, 6, 8] }).length).toBe(4);
    expect(logMinorTicks([0, 10])).toEqual([]);
    expect(logMinorTicks([5, 5])).toEqual([]);
  });

  it('logAxisTicks: podpisane jak axisTicks + pośrednie bez dublowania', () => {
    const d: [number, number] = [1, 1000];
    const all = logAxisTicks(d, 4, (v) => fmtInt(v));
    const major = axisTicks(d, 4, (v) => fmtInt(v), 'log');
    expect(all.slice(0, major.length)).toEqual(major);
    expect(all.filter((t) => t.label === undefined).length).toBe(9);
    // przy małej liczbie dekad 2 i 5 są już podpisane — zostaje tylko 3
    const few = logAxisTicks([1, 10], 6, (v) => fmtNum(v, 0));
    expect(few.filter((t) => t.label !== undefined).map((t) => t.label)).toEqual(['1', '2', '5', '10']);
    expect(few.filter((t) => t.label === undefined).length).toBe(1);
  });

  it('logAxisTicks: potęgi dziesiątki pominięte w podpisach mają kreskę bez podpisu (także na końcu osi)', () => {
    const d: [number, number] = [1, 1e6];
    const all = logAxisTicks(d, 4, (v) => fmtInt(v));
    expect(all.filter((t) => t.label !== undefined).map((t) => t.label)).toEqual([1, 100, 1e4, 1e6].map((v) => fmtInt(v)));
    const minorAt = (v: number): boolean => all.some((t) => t.label === undefined && Math.abs(t.t - at(v, d)) < 1e-9);
    for (const v of [10, 1000, 100000]) expect(minorAt(v), String(v)).toBe(true);
    // każda kreska tylko raz
    const ts = all.map((t) => t.t.toFixed(9));
    expect(new Set(ts).size).toBe(ts.length);
    // [1, 1e5]: podpisy 1, 100, 10 000 — koniec osi 100 000 dostaje kreskę bez podpisu
    const e5: [number, number] = [1, 1e5];
    const t5 = logAxisTicks(e5, 4, (v) => fmtInt(v));
    expect(t5.some((t) => t.label === undefined && Math.abs(t.t - 1) < 1e-9)).toBe(true);
  });
});
