/**
 * Zawijanie długich wzorów (formulaChunks) i przejścia podpisów bez przenikania (labelFadeProgress).
 */
import { describe, expect, it } from 'vitest';
import { formulaAriaText, formulaChunks, formulaRepeatsResult } from '../../src/engine/formula';
import { LABEL_FADE_OUT_PART, labelFadeProgress } from '../../src/engine/timeline';
import type { FormulaTerm, FormulaToken } from '../../src/engine/types';

const t = (label: string, value = 1): FormulaTerm => ({ label, value, text: String(value) });

/** Kawałki jako napisy: składnik → jego nazwa, reszta bez zmian; „|” = miejsce, gdzie wolno złamać linię. */
function show(expr: FormulaToken[]): string {
  return formulaChunks(expr)
    .map((c) => (c.breakBefore ? '⏎ ' : '') + c.tokens.map((i) => (typeof expr[i] === 'string' ? expr[i] : (expr[i] as FormulaTerm).label)).join(' '))
    .join(' | ');
}

describe('formulaChunks — gdzie wolno łamać długi wzór', () => {
  it('krótki wzór: łamanie tylko przed znakiem działania', () => {
    expect(show([t('a'), '/', t('b')])).toBe('a | / b');
    expect(show(['1', '−', t('szansa')])).toBe('1 | − szansa');
  });

  it('Bayes (2.7, krok 9): licznik nad mianownikiem, nawiasy przyklejone do składników, krótki nawias w całości', () => {
    const p = t('częstość problemu');
    const s = t('czułość');
    const f = t('odsetek fałszywych alarmów');
    const expr: FormulaToken[] = ['(', p, '×', s, ')', '/', '(', p, '×', s, '+', '(', '1', '−', p, ')', '×', f, ')'];
    expect(show(expr)).toBe(
      '( częstość problemu | × czułość ) | ⏎ / ( częstość problemu | × czułość | + ( 1 − częstość problemu ) | × odsetek fałszywych alarmów )',
    );
    const chunks = formulaChunks(expr);
    // każdy token dokładnie raz, w kolejności
    expect(chunks.flatMap((c) => c.tokens)).toEqual(expr.map((_, i) => i));
    // głębokość na początku kawałka — do wcięcia linii zaczynających się w nawiasie
    expect(chunks.map((c) => c.depth)).toEqual([0, 1, 0, 1, 1, 1]);
  });

  it('nawias zamykający nigdy nie zaczyna kawałka, otwierający nigdy go nie kończy', () => {
    const exprs: FormulaToken[][] = [
      ['(', t('skrajne'), '+', '1', ')', '/', '(', t('tasowania'), '+', '1', ')'],
      ['(', t('lewy'), '+', t('prawy'), '+', '1', ')', '/', '(', t('tasowania'), '+', '1', ')'],
      ['pierwiastek z (', t('szansa'), '×', '(', '1', '−', t('szansa'), ')', '/', t('n'), ')'],
      [t('a'), '−', '(', t('b'), ')'],
      ['(', '1', '−', t('p'), ')', 'do potęgi', t('n')],
      [t('wartość p'), '×', '100%'],
    ];
    for (const expr of exprs) {
      for (const c of formulaChunks(expr)) {
        const first = expr[c.tokens[0]];
        const last = expr[c.tokens[c.tokens.length - 1]];
        expect(typeof first === 'string' && first.startsWith(')'), show(expr)).toBe(false);
        expect(typeof last === 'string' && last.trim().endsWith('('), show(expr)).toBe(false);
      }
    }
  });

  it('wartość p (7.1): każdy nawias z jednym składnikiem to jeden kawałek', () => {
    expect(show(['(', t('skrajne'), '+', '1', ')', '/', '(', t('tasowania'), '+', '1', ')'])).toBe('( skrajne + 1 ) | ⏎ / ( tasowania + 1 )');
    expect(show(['(', t('lewy'), '+', t('prawy'), '+', '1', ')', '/', '(', t('tasowania'), '+', '1', ')'])).toBe(
      '( lewy | + prawy | + 1 ) | ⏎ / ( tasowania + 1 )',
    );
  });

  it('„/” bez nawiasów obok nie wymusza nowej linii; wewnątrz nawiasu też nie', () => {
    expect(formulaChunks([t('a'), '/', t('b')]).some((c) => c.breakBefore)).toBe(false);
    expect(show(['pierwiastek z (', t('szansa'), '×', '(', '1', '−', t('szansa'), ')', '/', t('n'), ')'])).toBe(
      'pierwiastek z ( szansa | × ( 1 − szansa ) | / n )',
    );
    expect(show([t('pole mocnego'), '/', '(', t('pole słabego'), '+', t('pole mocnego'), ')'])).toBe(
      'pole mocnego | ⏎ / ( pole słabego | + pole mocnego )',
    );
  });
});

describe('labelFadeProgress — podpisy bez przenikania', () => {
  it('gasnący podpis znika, zanim pojawi się nowy', () => {
    for (let k = 0; k <= 100; k++) {
      const u = k / 100;
      const out = 1 - labelFadeProgress(1, 0, u); // krycie starego
      const inn = labelFadeProgress(0, 1, u); // krycie nowego
      expect(Math.min(out, inn), `t = ${u}`).toBeLessThan(1e-9);
    }
    expect(labelFadeProgress(1, 0, LABEL_FADE_OUT_PART)).toBe(1);
    expect(labelFadeProgress(0, 1, LABEL_FADE_OUT_PART)).toBe(0);
  });

  it('na końcach przejścia: 0 i 1; zwykła zmiana krycia idzie przez całe przejście', () => {
    for (const [a, b] of [[1, 0], [0, 1], [0.5, 1], [1, 1]] as const) {
      expect(labelFadeProgress(a, b, 0)).toBe(0);
      expect(labelFadeProgress(a, b, 1)).toBe(1);
    }
    expect(labelFadeProgress(0.5, 1, 0.5)).toBeCloseTo(0.5);
  });
});

describe('wzór z jednym składnikiem — bez powtórzonego „= wynik”', () => {
  const x3: FormulaTerm = { label: 'czas klatki sesji numer 3', value: 20.6, text: '20,6' };
  const res: FormulaTerm = { label: 'x₃', value: 20.6, text: '20,6' };

  it('jeden składnik o tym samym napisie co wynik: „= 20,6” stoi raz', () => {
    expect(formulaRepeatsResult({ result: res, expr: [x3] })).toBe(true);
    expect(formulaAriaText({ result: res, expr: [x3] })).toBe('x₃ = czas klatki sesji numer 3 = 20,6');
  });

  it('inny napis, więcej składników albo działanie — wynik zostaje', () => {
    expect(formulaRepeatsResult({ result: { ...res, text: '21' }, expr: [x3] })).toBe(false);
    expect(formulaRepeatsResult({ result: res, expr: ['(', x3, ')'] })).toBe(false);
    expect(formulaRepeatsResult({ result: res, expr: [x3, '×', { label: 'jeden', value: 1, text: '1' }] })).toBe(false);
    expect(formulaAriaText({ result: { label: 'iloraz', value: 0.3, text: '0,30' }, expr: [t('a', 3), '/', t('b', 10)] })).toBe('iloraz = a / b = 3 / 10 = 0,30');
  });

  it('liczba ujemna dostaje nawias tylko po działaniu, więc jedyny składnik „−2” nadal powtarza wynik „−2”', () => {
    const neg: FormulaTerm = { label: 'różnica', value: -2, text: '−2' };
    expect(formulaRepeatsResult({ result: { label: 'd', value: -2, text: '−2' }, expr: [neg] })).toBe(true);
  });
});
