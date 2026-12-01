import { describe, expect, it } from 'vitest';
import {
  fmtCountCase,
  fmtDeg,
  fmtList,
  fmtPctPair,
  fmtRuns,
  gridRuns,
  verbFor,
  fmtCount,
  fmtFixed,
  fmtFraction,
  fmtInt,
  fmtNum,
  fmtP,
  fmtPct,
  fmtSigned,
  parseNumber,
  plural,
  stripUnit,
} from '../../src/engine/format';

/** Wąska spacja nierozdzielająca — separator tysięcy. */
const S = ' ';
/** Znak minus. */
const M = '−';

describe('fmtNum', () => {
  it('stawia przecinek dziesiętny i separator tysięcy', () => {
    expect(fmtNum(1234.5)).toBe(`1${S}234,5`);
    expect(fmtNum(1234567.891)).toBe(`1${S}234${S}567,89`);
    expect(fmtNum(999)).toBe('999');
    expect(fmtNum(1000)).toBe(`1${S}000`);
    expect(fmtNum(100000)).toBe(`100${S}000`);
  });

  it('nie zostawia zbędnych zer', () => {
    expect(fmtNum(0.3)).toBe('0,3');
    expect(fmtNum(2)).toBe('2');
    expect(fmtNum(2.5)).toBe('2,5');
    expect(fmtNum(41.2)).toBe('41,2');
    expect(fmtNum(0.1 + 0.2)).toBe('0,3');
  });

  it('zero i minus zero to po prostu 0', () => {
    expect(fmtNum(0)).toBe('0');
    expect(fmtNum(-0)).toBe('0');
    expect(fmtNum(-0.001)).toBe('0'); // po zaokrągleniu nie zostaje nic ujemnego
    expect(fmtNum(0.004)).toBe('0');
  });

  it('liczby ujemne mają prawdziwy znak minus', () => {
    expect(fmtNum(-1.8)).toBe(`${M}1,8`);
    expect(fmtNum(-1234.5)).toBe(`${M}1${S}234,5`);
    expect(fmtNum(-1.8)).not.toContain('-');
  });

  it('zaokrągla połówki w górę mimo zapisu dwójkowego', () => {
    expect(fmtNum(0.005)).toBe('0,01');
    expect(fmtNum(1.005)).toBe('1,01');
    expect(fmtNum(2.675)).toBe('2,68');
    expect(fmtNum(-0.005)).toBe(`${M}0,01`);
    expect(fmtNum(0.125, 2)).toBe('0,13');
    expect(fmtNum(0.0049)).toBe('0');
  });

  it('respektuje maksymalną liczbę miejsc', () => {
    expect(fmtNum(Math.PI, 4)).toBe('3,1416');
    expect(fmtNum(Math.PI, 0)).toBe('3');
    expect(fmtNum(0.366032, 3)).toBe('0,366');
    expect(fmtNum(0.000012, 6)).toBe('0,000012');
    expect(fmtNum(1e-7, 2)).toBe('0');
  });

  it('przeniesienie przy zaokrągleniu przechodzi przez tysiące', () => {
    expect(fmtNum(999.999)).toBe(`1${S}000`);
    expect(fmtNum(9999.995)).toBe(`10${S}000`);
  });

  it('nie-liczby pokazuje jako kreskę lub nieskończoność', () => {
    expect(fmtNum(NaN)).toBe('—');
    expect(fmtNum(Infinity)).toBe('∞');
    expect(fmtNum(-Infinity)).toBe(`${M}∞`);
  });

  it('bardzo duże liczby nie wywracają formatowania', () => {
    expect(fmtNum(1e15)).toBe(`1${S}000${S}000${S}000${S}000${S}000`);
    expect(fmtNum(1e21)).toBe('1e+21');
  });
});

describe('fmtFixed', () => {
  it('daje dokładnie tyle miejsc po przecinku', () => {
    expect(fmtFixed(0.3, 2)).toBe('0,30');
    expect(fmtFixed(2, 1)).toBe('2,0');
    expect(fmtFixed(1234.5, 2)).toBe(`1${S}234,50`);
    expect(fmtFixed(0.005, 2)).toBe('0,01');
    expect(fmtFixed(7, 0)).toBe('7');
  });

  it('zero bez znaku, także po zaokrągleniu', () => {
    expect(fmtFixed(-0, 2)).toBe('0,00');
    expect(fmtFixed(-0.001, 2)).toBe('0,00');
    expect(fmtFixed(-0.006, 2)).toBe(`${M}0,01`);
  });
});

describe('fmtInt', () => {
  it('zaokrągla do całości i grupuje tysiące', () => {
    expect(fmtInt(0)).toBe('0');
    expect(fmtInt(118)).toBe('118');
    expect(fmtInt(1980)).toBe(`1${S}980`);
    expect(fmtInt(10000)).toBe(`10${S}000`);
    expect(fmtInt(2.5)).toBe('3');
    expect(fmtInt(-2.5)).toBe(`${M}3`);
    expect(fmtInt(-0.4)).toBe('0');
    expect(fmtInt(-1200)).toBe(`${M}1${S}200`);
  });
});

describe('fmtPct', () => {
  it('zamienia ułamek na procent', () => {
    expect(fmtPct(0.161)).toBe('16%');
    expect(fmtPct(0.161, 1)).toBe('16,1%');
    expect(fmtPct(19 / 118)).toBe('16%');
    expect(fmtPct(0.3)).toBe('30%');
    expect(fmtPct(1)).toBe('100%');
    expect(fmtPct(0)).toBe('0%');
  });

  it('przy podanej liczbie miejsc trzyma ją także dla okrągłych wartości', () => {
    expect(fmtPct(0.16, 1)).toBe('16,0%');
    expect(fmtPct(0.005, 1)).toBe('0,5%');
    expect(fmtPct(0.00049, 1)).toBe('0,0%');
  });

  it('radzi sobie z wartościami ujemnymi, dużymi i nie-liczbami', () => {
    expect(fmtPct(-0.25)).toBe(`${M}25%`);
    expect(fmtPct(12.5)).toBe(`1${S}250%`);
    expect(fmtPct(0.29 * 1)).toBe('29%'); // 0,29 × 100 = 28,999999999999996 w zapisie dwójkowym
    expect(fmtPct(NaN)).toBe('—');
  });
});

describe('fmtSigned', () => {
  it('dopisuje plus do dodatnich i minus do ujemnych', () => {
    expect(fmtSigned(1.8)).toBe('+1,8');
    expect(fmtSigned(-1.8)).toBe(`${M}1,8`);
    expect(fmtSigned(1234.5)).toBe(`+1${S}234,5`);
  });

  it('zero nie ma znaku', () => {
    expect(fmtSigned(0)).toBe('0');
    expect(fmtSigned(-0)).toBe('0');
    expect(fmtSigned(0.001)).toBe('0');
    expect(fmtSigned(-0.001)).toBe('0');
    expect(fmtSigned(0.001, 2)).toBe('0,00');
  });

  it('z podaną liczbą miejsc trzyma ją dokładnie', () => {
    expect(fmtSigned(2, 1)).toBe('+2,0');
    expect(fmtSigned(-1.84, 1)).toBe(`${M}1,8`);
    expect(fmtSigned(0.05, 1)).toBe('+0,1');
  });
});

describe('fmtP', () => {
  it('pokazuje trzy miejsca po przecinku', () => {
    expect(fmtP(0.013)).toBe('0,013');
    expect(fmtP(13 / 1000)).toBe('0,013');
    expect(fmtP(0.5)).toBe('0,500');
    expect(fmtP(1)).toBe('1,000');
    expect(fmtP(0.0496)).toBe('0,050');
    expect(fmtP(0.001)).toBe('0,001');
  });

  it('poniżej jednej tysięcznej nie udaje dokładności', () => {
    expect(fmtP(0.0009999)).toBe('< 0,001');
    expect(fmtP(1 / 10001)).toBe('< 0,001');
    expect(fmtP(0)).toBe('< 0,001');
  });

  it('nie-liczba to kreska', () => {
    expect(fmtP(NaN)).toBe('—');
  });
});

describe('fmtFraction', () => {
  it('zapisuje dzielenie ze spacjami wokół kreski', () => {
    expect(fmtFraction(19, 118)).toBe('19 / 118');
    expect(fmtFraction(13, 1000)).toBe(`13 / 1${S}000`);
    expect(fmtFraction(0, 20)).toBe('0 / 20');
    expect(fmtFraction(2.5, 10)).toBe('2,5 / 10');
  });
});

describe('plural i fmtCount', () => {
  const forms = ['przycięcie', 'przycięcia', 'przycięć'] as const;

  it('wybiera formę według polskich reguł', () => {
    expect(plural(1, ...forms)).toBe('przycięcie');
    for (const n of [2, 3, 4, 22, 23, 24, 102, 1004]) expect(plural(n, ...forms), String(n)).toBe('przycięcia');
    for (const n of [0, 5, 10, 11, 12, 13, 14, 15, 21, 25, 100, 111, 112, 114, 1000]) expect(plural(n, ...forms), String(n)).toBe('przycięć');
  });

  it('liczby ujemne odmienia jak dodatnie, a niecałkowite formą trzecią', () => {
    expect(plural(-1, ...forms)).toBe('przycięcie');
    expect(plural(-3, ...forms)).toBe('przycięcia');
    expect(plural(2.5, ...forms)).toBe('przycięć');
  });

  it('fmtCount łączy liczbę z separatorem tysięcy i odmieniony rzeczownik', () => {
    expect(fmtCount(1, 'świat', 'światy', 'światów')).toBe('1 świat');
    expect(fmtCount(19, 'świat', 'światy', 'światów')).toBe('19 światów');
    expect(fmtCount(10000, 'wejście', 'wejścia', 'wejść')).toBe(`10${S}000 wejść`);
    expect(fmtCount(302, 'wejście', 'wejścia', 'wejść')).toBe('302 wejścia');
    // forma rzeczownika idzie za liczbą pokazaną, nie za surową (błąd zmiennoprzecinkowy, liczba niecałkowita)
    expect(fmtCount(2.0000001, 'wejście', 'wejścia', 'wejść')).toBe('2 wejścia');
    expect(fmtCount(0.9999999, 'wejście', 'wejścia', 'wejść')).toBe('1 wejście');
    expect(fmtCount(1.4, 'wejście', 'wejścia', 'wejść')).toBe('1 wejście');
    expect(fmtCount(4.6, 'wejście', 'wejścia', 'wejść')).toBe('5 wejść');
  });
});

describe('parseNumber', () => {
  it('czyta przecinek i kropkę jako znak dziesiętny', () => {
    expect(parseNumber('0,3')).toBe(0.3);
    expect(parseNumber('0.3')).toBe(0.3);
    expect(parseNumber('7')).toBe(7);
    expect(parseNumber(',5')).toBe(0.5);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('5,')).toBe(5);
    expect(parseNumber('0')).toBe(0);
    expect(parseNumber('007')).toBe(7);
  });

  it('czyta procenty, także ze spacją', () => {
    expect(parseNumber('30%')).toBeCloseTo(0.3, 12);
    expect(parseNumber('30 %')).toBeCloseTo(0.3, 12);
    expect(parseNumber('16,1%')).toBeCloseTo(0.161, 12);
    expect(parseNumber('100%')).toBe(1);
    expect(parseNumber('0%')).toBe(0);
    expect(parseNumber('-5%')).toBeCloseTo(-0.05, 12);
  });

  it('czyta dzielenie', () => {
    expect(parseNumber('18/60')).toBeCloseTo(0.3, 12);
    expect(parseNumber('13/1000')).toBe(0.013);
    expect(parseNumber(' 13 / 1000 ')).toBe(0.013);
    expect(parseNumber('19 / 118')).toBeCloseTo(19 / 118, 12);
    expect(parseNumber('1,5/3')).toBe(0.5);
    expect(parseNumber('0/5')).toBe(0);
    expect(parseNumber('-1/4')).toBe(-0.25);
    expect(parseNumber('1/-4')).toBe(-0.25);
    expect(parseNumber('1/2%')).toBeCloseTo(0.005, 12);
  });

  it('czyta liczby z separatorem tysięcy', () => {
    expect(parseNumber('1 234,5')).toBe(1234.5);
    expect(parseNumber(`1${S}234,5`)).toBe(1234.5);
    expect(parseNumber('1 234,5')).toBe(1234.5);
    expect(parseNumber('10 000')).toBe(10000);
    expect(parseNumber('1 234 567')).toBe(1234567);
    expect(parseNumber('1.234,5')).toBe(1234.5);
    expect(parseNumber('1,234.5')).toBe(1234.5);
    expect(parseNumber('1.234.567,8')).toBe(1234567.8);
    expect(parseNumber('13 / 1 000')).toBe(0.013);
  });

  it('czyta różne zapisy minusa i plus', () => {
    expect(parseNumber('−2')).toBe(-2);
    expect(parseNumber('-2')).toBe(-2);
    expect(parseNumber('–2')).toBe(-2);
    expect(parseNumber('− 1,8')).toBe(-1.8);
    expect(parseNumber('+5')).toBe(5);
    expect(parseNumber('-0')).toBe(0);
    expect(Object.is(parseNumber('-0'), -0)).toBe(false);
    expect(Object.is(parseNumber('−0,0'), -0)).toBe(false);
  });

  it('czyta zapis wykładniczy i bardzo małe liczby', () => {
    expect(parseNumber('1e-3')).toBe(0.001);
    expect(parseNumber('2,5E2')).toBe(250);
    expect(parseNumber('0,000001')).toBe(0.000001);
  });

  it('odwraca własne formatowanie', () => {
    for (const x of [0, 0.3, -1.8, 1234.5, 1e6, 0.013, -98765.43]) {
      expect(parseNumber(fmtNum(x, 6))).toBeCloseTo(x, 9);
    }
    expect(parseNumber(fmtPct(0.161, 1))).toBeCloseTo(0.161, 12);
    expect(parseNumber(fmtFraction(13, 1000))).toBe(0.013);
  });

  it('odrzuca to, czego nie da się odczytać jako jednej liczby', () => {
    for (const bad of [
      '',
      '   ',
      'abc',
      '1,2,3',
      '1.2.3',
      '1/0',
      '1/',
      '/2',
      '1/2/3',
      '%',
      '30%%',
      '%30',
      '30%/2',
      '12 34',
      '1 2',
      '1 2345',
      '1,8 ms',
      'około 5',
      '--2',
      '1e',
      'NaN',
      'Infinity',
      '0x10',
      '1.2345,6',
      '12,34.5',
    ]) {
      expect(parseNumber(bad), `„${bad}”`).toBeNull();
    }
  });

  it('nie wywraca się na danych innego typu', () => {
    expect(parseNumber(undefined as unknown as string)).toBeNull();
    expect(parseNumber(5 as unknown as string)).toBeNull();
  });
});

describe('plural — ułamki', () => {
  it('piąty argument: forma dla liczby niecałkowitej (dopełniacz l. poj.)', () => {
    expect(plural(1.5, 'wejście', 'wejścia', 'wejść', 'wejścia')).toBe('wejścia');
    expect(plural(0.5, 'świat', 'światy', 'światów', 'świata')).toBe('świata');
    expect(plural(-2.5, 'raz', 'razy', 'razy', 'raza')).toBe('raza');
    expect(plural(2, 'raz', 'razy', 'razy', 'raza')).toBe('razy'); // całkowite bez zmian
  });

  it('bez piątego argumentu — jak dotąd forma „wielu”', () => {
    expect(plural(1.5, 'wejście', 'wejścia', 'wejść')).toBe('wejść');
  });
});

describe('stripUnit', () => {
  it('zdejmuje jednostkę z końca, bez względu na wielkość liter', () => {
    expect(stripUnit('1,8 ms', 'ms')).toBe('1,8 ');
    expect(stripUnit('16 RAZY', 'razy')).toBe('16 ');
    expect(stripUnit('30%', '%')).toBe('30');
    expect(stripUnit('30%', undefined)).toBe('30%');
    expect(stripUnit('1,8 s', 'ms')).toBe('1,8 s');
  });
});

describe('dodane po części 0: odmiana w przypadkach zależnych i czasownik', () => {
  it('fmtCountCase: 1 — l. poj., inne całkowite — l. mn., ułamek — forma ułamkowa', () => {
    expect(fmtCountCase(1, 'sesji', 'sesjach')).toBe('1 sesji');
    expect(fmtCountCase(2, 'sesji', 'sesjach')).toBe('2 sesjach');
    expect(fmtCountCase(12, 'sesji', 'sesjach')).toBe('12 sesjach');
    expect(fmtCountCase(1200, 'sesji', 'sesjach')).toBe(`1${S}200 sesjach`);
    expect(fmtCountCase(1.5, 'świecie', 'światach', 'świata', 1)).toBe('1,5 świata');
    expect(fmtCountCase(1.04, 'świecie', 'światach', 'świata', 1)).toBe('1 świecie');
    expect(fmtCountCase(-1, 'sesji', 'sesjach')).toBe(`${M}1 sesji`);
  });

  it('verbFor: zgoda z liczbą podmiotu', () => {
    expect(verbFor(1, 'trwała', 'trwały', 'trwało')).toBe('trwała');
    expect(verbFor(3, 'trwała', 'trwały', 'trwało')).toBe('trwały');
    expect(verbFor(5, 'trwała', 'trwały', 'trwało')).toBe('trwało');
    expect(verbFor(13, 'trwała', 'trwały', 'trwało')).toBe('trwało');
    expect(verbFor(22, 'trwała', 'trwały', 'trwało')).toBe('trwały');
    expect(verbFor(2.5, 'trwała', 'trwały', 'trwało')).toBe('trwało');
    // liczba policzona z ułamków odmienia się jak całkowita (tak jak fmtCount)
    expect(verbFor(0.1 * 30, 'trwała', 'trwały', 'trwało')).toBe('trwały');
  });

  it('fmtList', () => {
    expect(fmtList([])).toBe('');
    expect(fmtList(['a'])).toBe('a');
    expect(fmtList(['a', 'b'])).toBe('a i b');
    expect(fmtList(['a', 'b', 'c'], 'albo')).toBe('a, b albo c');
  });
});

describe('dodane po części 0: kąt, para odsetków, odcinki siatki', () => {
  it('fmtDeg: 359,96° z jednym miejscem to „0°”, różnice zostają, wrap sprowadza do 0…360', () => {
    expect(fmtDeg(12.34)).toBe('12,3°');
    expect(fmtDeg(359.96)).toBe('0°');
    expect(fmtDeg(359.6, 0)).toBe('0°');
    expect(fmtDeg(359.4, 0)).toBe('359°');
    expect(fmtDeg(-10, 0)).toBe(`${M}10°`);
    expect(fmtDeg(-10, 0, { wrap: true })).toBe('350°');
    expect(fmtDeg(370, 0, { wrap: true })).toBe('10°');
    expect(fmtDeg(720, 1, { wrap: true })).toBe('0°');
    // dokładnie 360 bez wrap to pełny obrót, nie kierunek 0
    expect(fmtDeg(360)).toBe('360°');
    expect(fmtDeg(360, 0, { wrap: true })).toBe('0°');
  });

  it('fmtPctPair: suma zawsze 100%', () => {
    expect(fmtPctPair(0.6666)).toEqual(['67%', '33%']);
    expect(fmtPctPair(0.125)).toEqual(['13%', '87%']);
    expect(fmtPctPair(0.12345, 1)).toEqual(['12,3%', '87,7%']);
    expect(fmtPctPair(0.0005, 1)).toEqual(['0,1%', '99,9%']);
    expect(fmtPctPair(1.2)).toEqual(['100%', '0%']);
    for (let k = 0; k <= 1000; k++) {
      const [a, b] = fmtPctPair(k / 997, 1);
      expect(Math.round((parseNumber(a)! + parseNumber(b)!) * 1000)).toBe(1000);
    }
  });

  it('gridRuns i fmtRuns: „od 2 do 4,5 ms i 6 ms”', () => {
    const grid = [1, 2, 3, 4.5, 5, 6];
    expect(gridRuns([6, 2, 3, 4.5], grid)).toEqual([[2, 4.5], [6, 6]]);
    expect(gridRuns([7], grid)).toEqual([]);
    expect(fmtRuns(gridRuns([2, 3, 4.5, 6], grid), { unit: 'ms' })).toBe('od 2 do 4,5 ms i 6 ms');
    expect(fmtRuns([[1, 1], [3, 5], [9, 9]])).toBe('1, od 3 do 5 i 9');
    expect(fmtRuns([[0.1, 0.3]], { fmt: (v) => fmtPct(v) })).toBe('od 10% do 30%');
    expect(fmtRuns([])).toBe('');
  });
});
