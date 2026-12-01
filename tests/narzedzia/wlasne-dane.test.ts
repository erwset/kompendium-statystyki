import { describe, expect, it } from 'vitest';
import { TOOLS } from '../../src/tools/registry';
import {
  MAX_ROWS,
  STAT_NAMES,
  binValues,
  bootstrapStat,
  columnInfo,
  decimalsFor,
  describeValues,
  detectDelimiter,
  effectiveResamples,
  exampleCsv,
  groupValues,
  makeFormatter,
  meanFormula,
  medianFormula,
  numericColumn,
  pValueFormula,
  pairedAnalysis,
  pairedValues,
  parseCell,
  parseCsv,
  percentileFormula,
  pSentence,
  resamplesWords,
  sdFormula,
  twoGroupTest,
  ciSentence,
} from '../../src/tools/wlasne-dane/model';

const num = (s: string): number | null => {
  const c = parseCell(s);
  return c.kind === 'number' ? c.value : null;
};

describe('parseCell', () => {
  it('przecinek i kropka dziesiętna', () => {
    expect(num('1,5')).toBe(1.5);
    expect(num('1.5')).toBe(1.5);
    expect(num(' -2,25 ')).toBe(-2.25);
    expect(num('−3')).toBe(-3);
    expect(num('1e-3')).toBe(0.001);
    expect(num('.5')).toBe(0.5);
  });
  it('separatory tysięcy', () => {
    expect(num('1 234,5')).toBe(1234.5);
    expect(num('1 234,5')).toBe(1234.5);
    expect(num('1.234,5')).toBe(1234.5);
    expect(num('1,234.5')).toBe(1234.5);
    expect(num('1.234.567')).toBe(1234567);
    expect(num('1,234,567')).toBe(1234567);
  });
  it('braki i teksty', () => {
    for (const s of ['', '  ', 'NA', 'NaN', 'null', 'brak', '-']) expect(parseCell(s).kind).toBe('empty');
    for (const s of ['abc', '12 ms', '30%', '2026-11-30', '1,2,3', '1.2.3', '1.5,3']) expect(parseCell(s).kind).toBe('text');
  });
});

describe('detectDelimiter i parseCsv', () => {
  it('średnik z przecinkiem dziesiętnym', () => {
    const t = parseCsv('czas;grupa\n1,5;A\n2,25;B\n');
    expect(t.delimiter).toBe(';');
    expect(t.headers).toEqual(['czas', 'grupa']);
    expect(t.rows).toEqual([['1,5', 'A'], ['2,25', 'B']]);
    expect(numericColumn(t, 0).values).toEqual([1.5, 2.25]);
  });
  it('przecinek z kropką dziesiętną i cudzysłowy', () => {
    const t = parseCsv('nazwa,wartość\n"Hala, sektor 1",1.5\n"Powiedział ""hej""",2\n"wiele\nlinii",3');
    expect(t.delimiter).toBe(',');
    expect(t.rows.map((r) => r[0])).toEqual(['Hala, sektor 1', 'Powiedział "hej"', 'wiele\nlinii']);
    expect(numericColumn(t, 1).values).toEqual([1.5, 2, 3]);
  });
  it('przecinek: liczba z przecinkiem dziesiętnym w cudzysłowie', () => {
    const t = parseCsv('a,b\n"1,5",2\n"3,25",4');
    expect(numericColumn(t, 0).values).toEqual([1.5, 3.25]);
  });
  it('tabulator, CRLF, BOM, puste linie', () => {
    const t = parseCsv('﻿x\ty\r\n1\t2\r\n\r\n3\t4\r\n');
    expect(t.delimiter).toBe('\t');
    expect(t.headers).toEqual(['x', 'y']);
    expect(t.rows).toEqual([['1', '2'], ['3', '4']]);
    expect(t.blankLines).toBe(1);
  });
  it('jedna kolumna z przecinkiem dziesiętnym nie jest dzielona', () => {
    expect(detectDelimiter('czas\n1,5\n2,25\n3')).toBeNull();
    const t = parseCsv('czas\n1,5\n2,25\n3');
    expect(t.headers).toEqual(['czas']);
    expect(numericColumn(t, 0).values).toEqual([1.5, 2.25, 3]);
  });
  it('nagłówek z samych liczb → nazwy automatyczne', () => {
    const t = parseCsv('1;2\n3;4');
    expect(t.headerFromData).toBe(true);
    expect(t.headers).toEqual(['kolumna 1', 'kolumna 2']);
    expect(t.rows.length).toBe(2);
  });
  it('puste i powtórzone nazwy kolumn, krótkie i długie wiersze', () => {
    const t = parseCsv('a;;a\n1;2\n1;2;3;4');
    expect(t.headers).toEqual(['a', 'kolumna 2', 'a (2)']);
    expect(t.rows).toEqual([['1', '2', ''], ['1', '2', '3']]);
    expect(t.ragged).toBe(2);
  });
  it('braki i nieliczbowe wartości są zliczane', () => {
    const t = parseCsv('v\n1\n\nNA\nabc\n2,5\nxyz\nabc');
    const c = numericColumn(t, 0);
    expect(c.values).toEqual([1, 2.5]);
    expect(c.empty).toBe(1);
    expect(c.text).toBe(3);
    expect(c.textExamples).toEqual(['abc', 'xyz']);
    expect(t.blankLines).toBe(1);
  });
  it('limit wierszy', () => {
    const body = Array.from({ length: 30 }, (_, i) => String(i)).join('\n');
    const t = parseCsv(`v\n${body}`, { maxRows: 10 });
    expect(t.rows.length).toBe(10);
    expect(t.truncated).toBe(true);
    const ok = parseCsv(`v\n${body}`, { maxRows: 30 });
    expect(ok.truncated).toBe(false);
    expect(MAX_ROWS).toBe(50_000);
  });
  it('niezamknięty cudzysłów jest zgłaszany', () => {
    expect(parseCsv('a;b\n"x;1').unclosedQuote).toBe(true);
  });
  it('columnInfo, groupValues, pairedValues', () => {
    const t = parseCsv('g;x;y\nA;1;2\nB;3;\nA;5;7\n;9;9\nB;abc;1');
    const info = columnInfo(t);
    expect(info.map((c) => c.numeric)).toEqual([false, true, true]);
    expect(info[0].distinct).toBe(2);
    const g = groupValues(t, 1, 0);
    expect(g.groups).toEqual([{ label: 'A', values: [1, 5] }, { label: 'B', values: [3] }]);
    expect(g.noLabel).toBe(1);
    expect(g.noValue).toBe(1);
    const p = pairedValues(t, 1, 2);
    expect(p.before).toEqual([1, 5, 9]);
    expect(p.diffs).toEqual([1, 2, 0]);
    expect(p.incomplete).toBe(2);
  });
  it('przykład ze Stacji parsuje się', () => {
    const t = parseCsv(exampleCsv(1));
    expect(t.delimiter).toBe(';');
    expect(t.headers.length).toBe(4);
    expect(numericColumn(t, 2).values.length).toBe(40);
    expect(numericColumn(t, 3).empty).toBe(4);
    expect(exampleCsv(1)).toBe(exampleCsv(1));
  });
});

// Wartości wzorcowe: numpy (percentile linear, std ddof=1) dla [2, 4, 4, 5, 7, 9, 10, 15].
const XS = [4, 2, 9, 4, 7, 5, 15, 10];

describe('opis i wzory słowne', () => {
  const d = describeValues(XS);
  const f = makeFormatter(XS);
  it('liczby zgodne z numpy', () => {
    expect(d.n).toBe(8);
    expect(d.mean).toBeCloseTo(7, 12);
    expect(d.median).toBeCloseTo(6, 12);
    expect(d.sd).toBeCloseTo(4.20883424647321, 12);
    expect(d.p25).toBeCloseTo(4, 12);
    expect(d.p75).toBeCloseTo(9.25, 12);
    expect(d.p5).toBeCloseTo(2.7, 12);
    expect(d.p95).toBeCloseTo(13.25, 12);
    expect(d.iqr).toBeCloseTo(5.25, 12);
  });
  it('wzory z podstawionymi liczbami', () => {
    expect(meanFormula(d, f)).toBe('średnia = suma / liczba = 56 / 8 = 7');
    expect(medianFormula(d, f)).toBe('mediana = (wartość nr 4 + wartość nr 5) / 2 = (5 + 7) / 2 = 6');
    expect(sdFormula(d, f)).toBe('odchylenie = pierwiastek z (suma kwadratów odchyleń od średniej / (liczba − 1)) = pierwiastek z (124 / 7) = pierwiastek z 17,7143 = 4,21');
    expect(percentileFormula(d, 95, f)).toBe('p95 = wartość na pozycji 1 + 0,95 × (8 − 1) = 7,65 w szeregu rosnącym: 10 + 0,65 × (15 − 10) = 13,25');
    expect(medianFormula(describeValues([3, 1, 2]), f)).toBe('mediana = wartość środkowa po posortowaniu = wartość nr 2 z 3 = 2');
  });
  it('miejsca po przecinku według skali', () => {
    expect(decimalsFor([1, 2, 3])).toBe(2);
    expect(decimalsFor([0.01, 0.02, 0.05])).toBe(4);
    expect(decimalsFor([1000, 3000, 5000])).toBe(0);
  });
});

describe('analizy', () => {
  it('bootstrap: powtarzalny z ziarnem, przedział obejmuje oszacowanie', () => {
    const a = bootstrapStat(XS, 'mean', { seed: 7, resamples: 2000 });
    const b = bootstrapStat(XS, 'mean', { seed: 7, resamples: 2000 });
    expect(a.lower).toBe(b.lower);
    expect(a.estimate).toBeCloseTo(7, 12);
    expect(a.lower).toBeLessThan(7);
    expect(a.upper).toBeGreaterThan(7);
    // błąd standardowy bootstrapu ≈ odchylenie(ddof=0) / pierwiastek z n = 3,937 / 2,828 = 1,392
    expect(a.standardError).toBeGreaterThan(1.25);
    expect(a.standardError).toBeLessThan(1.55);
    // przedział t (scipy.stats.t.interval): [3,4813; 10,5187]
    expect(a.tInterval!.lower).toBeCloseTo(3.481327, 5);
    expect(a.tInterval!.upper).toBeCloseTo(10.518673, 5);
    const m = bootstrapStat(XS, 'median', { seed: 7, resamples: 1000 });
    expect(m.estimate).toBe(6);
    expect(m.tInterval).toBeUndefined();
    expect(bootstrapStat(XS, 'mean', { seed: 8, resamples: 2000 }).lower).not.toBe(a.lower);
  });

  it('test permutacyjny dwóch grup: wyraźna różnica daje małe p, brak różnicy — duże', () => {
    const A = { label: 'A', values: [10, 11, 12, 13, 14, 15, 16, 17] };
    const B = { label: 'B', values: [20, 21, 22, 23, 24, 25, 26, 27] };
    const t = twoGroupTest(A, B, 'mean', { seed: 1, resamples: 2000 });
    expect(t.observed).toBe(10);
    // dokładnie: tylko 2 z 12 870 podziałów są tak skrajne → p ≈ 0,00016; z 2000 tasowań prawie na pewno 0 skrajnych
    expect(t.extreme).toBe(0);
    expect(t.pValue).toBeCloseTo(1 / 2001, 12);
    expect(t.ci.lower).toBeGreaterThan(5);
    expect(t.ci.upper).toBeLessThan(15);
    const same = twoGroupTest(A, { label: 'C', values: [10, 17, 11, 16, 12, 15, 13, 14] }, 'median', { seed: 1, resamples: 2000 });
    expect(same.observed).toBe(0);
    expect(same.pValue).toBe(1);
  });

  it('pary: odwracanie znaków i bootstrap różnic', () => {
    const p = { before: [10, 12, 9, 14, 11, 13], after: [12, 15, 10, 17, 13, 16], diffs: [2, 3, 1, 3, 2, 3], incomplete: 0 };
    const s = pairedAnalysis(p, 'mean', 'sign-flip', { seed: 3, resamples: 4000 });
    expect(s.observed).toBeCloseTo(14 / 6, 12);
    // wszystkie różnice dodatnie: dokładnie 2 z 64 układów znaków są tak skrajne → p = 1/32 = 0,03125
    expect(s.test!.pValue).toBeGreaterThan(0.022);
    expect(s.test!.pValue).toBeLessThan(0.041);
    const b = pairedAnalysis(p, 'median', 'bootstrap', { seed: 3, resamples: 2000 });
    expect(b.observed).toBe(2.5);
    expect(b.boot!.lower).toBeGreaterThanOrEqual(1);
    expect(b.boot!.upper).toBeLessThanOrEqual(3);
  });

  it('wzór wartości p i zdania wniosku', () => {
    expect(pValueFormula(12, 999, 'tasowań')).toBe('wartość p = (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1) = (12 + 1) / (999 + 1) = 13 / 1 000 = 0,013');
    const small = pSentence(0.013, 'grupy nie różniły się', '+2', 12, 999, 'tasowań');
    expect(small).toContain('istotny statystycznie');
    expect(small).toContain('nie jest szansa');
    const big = pSentence(0.4, 'grupy nie różniły się', '+2', 399, 999, 'tasowań');
    expect(big).toContain('brak dowodu');
    const ci = ciSentence('średniej', 1, 2, 0.95, (x) => String(x));
    expect(ci).toContain('95%');
    expect(ci).not.toMatch(/pewn/);
  });

  it('budżet powtórzeń i koszyki', () => {
    expect(effectiveResamples(10000, 100, 'mean')).toBe(10000);
    expect(effectiveResamples(10000, 50000, 'mean')).toBe(400);
    expect(effectiveResamples(10000, 50000, 'median')).toBe(200);
    const bins = binValues([0, 1, 2, 3], 4, [10]);
    expect(bins.lo).toBe(0);
    expect(bins.hi).toBe(10);
    expect(bins.counts.reduce((a, c) => a + c, 0)).toBe(4);
  });
});

describe('spis narzędzi', () => {
  it('narzędzie jest w TOOLS', () => {
    expect(TOOLS.some((t) => t.id === 'wlasne-dane')).toBe(true);
  });
});

describe('własne dane — poprawki po recenzji', () => {
  it('jedna kolumna z przecinkiem dziesiętnym BEZ nagłówka zostaje jedną kolumną liczb', () => {
    expect(detectDelimiter('1,5\n2,5\n3,5')).toBeNull();
    const t = parseCsv('1,5\n2,5\n3,5');
    expect(t.headers.length).toBe(1);
    expect(t.headerFromData).toBe(true);
    expect(numericColumn(t, 0).values).toEqual([1.5, 2.5, 3.5]);
    // prawdziwe dwie kolumny z przecinkiem dalej się dzielą
    expect(detectDelimiter('a,b\n1,5\n2,5')).toBe(',');
    expect(detectDelimiter('1,x\n2,y')).toBe(',');
    expect(detectDelimiter('1,2,3\n4,5,6')).toBe(',');
  });

  it('dopełniacz liczby mnogiej do „różnicy średnich / median”', () => {
    expect(STAT_NAMES.mean.genPl).toBe('średnich');
    expect(STAT_NAMES.median.genPl).toBe('median');
  });

  it('uwaga o przyciętych powtórzeniach mówi uczciwie o skutkach', () => {
    expect(resamplesWords(2000, 2000)).toBeNull();
    const w = resamplesWords(2000, 200)!;
    expect(w).toContain('1 / 201');
    expect(w).toContain('innym ziarnie');
    expect(w).not.toContain('stabilny');
  });
});
