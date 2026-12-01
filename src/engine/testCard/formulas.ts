/**
 * SZABLON KARTY TESTU — składniki wzorów słownych z wyniku testu (TestResult.steps) i z liczb autora.
 *
 *   term(label, value, digits, tag?)       składnik z liczbą sformatowaną po polsku (dokładnie `digits` miejsc)
 *   stepOf(r, key)                         wartość nazwanego kroku rachunku (TestResult.steps); wyjątek, gdy brak
 *   resultTerm(r, key, label?, digits?)     składnik z kroku rachunku (nazwa domyślna z TestResult)
 *   formulasFromSteps(r, digits?)          kroki rachunku jako wzory „nazwa = wzór słowny = liczba” (gdy autor nie pisze własnych)
 *   formula(result, expr, note?)           złożenie LiveFormula
 */
import type { TestResult } from '../../stats/htest';
import { fmtFixed } from '../format';
import type { FormulaTerm, FormulaToken, LiveFormula, RichText } from '../types';

export function term(label: string, value: number, digits: number, tag?: string): FormulaTerm {
  const t: FormulaTerm = { label, value, text: fmtFixed(value, digits) };
  if (tag !== undefined) t.tag = tag;
  return t;
}

export function stepOf(r: TestResult, key: string): number {
  if (key === 'statistic') return r.statistic;
  if (key === 'pValue') return r.pValue;
  if (key === 'df') return r.df ?? NaN;
  if (key === 'estimate') return r.estimate ?? NaN;
  const s = r.steps.find((x) => x.key === key);
  if (!s || typeof s.value !== 'number') throw new Error(`Karta testu: wynik „${r.name}” nie ma liczbowego kroku „${key}”.`);
  return s.value;
}

export function resultTerm(r: TestResult, key: string, label?: string, digits = 2, tag?: string): FormulaTerm {
  const s = r.steps.find((x) => x.key === key);
  return term(label ?? s?.label ?? key, stepOf(r, key), digits, tag);
}

export function formula(result: FormulaTerm, expr: FormulaToken[], note?: RichText): LiveFormula {
  return note === undefined ? { result, expr } : { result, expr, note };
}

/** Liczba miejsc po przecinku dobrana do wielkości liczby (do wzorów generowanych automatycznie). */
export function autoDigits(v: number): number {
  const a = Math.abs(v);
  if (a >= 100) return 1;
  if (a >= 1) return 2;
  return 3;
}

/**
 * Każdy liczbowy krok rachunku testu jako osobny wzór: „nazwa = wzór słowny = liczba”.
 * To treść kroku „Algorytm krok po kroku”, gdy karta nie ma własnych kroków etapu 'miara'.
 */
export function formulasFromSteps(r: TestResult, digits?: number): LiveFormula[] {
  const out: LiveFormula[] = [];
  for (const s of r.steps) {
    if (typeof s.value !== 'number' || !Number.isFinite(s.value)) continue;
    const d = digits ?? autoDigits(s.value);
    const res = term(s.label, s.value, d);
    out.push({ result: res, expr: [term(s.formula ?? s.label, s.value, d)] });
  }
  return out;
}
