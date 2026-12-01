/**
 * Hasła słownika z lekcji 14.8 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.8'];

const entries: GlossaryEntry[] = [
  {
    id: 'wartość gracza w czasie', pl: 'wartość gracza w czasie', en: 'lifetime value',
    definition: 'Oczekiwany przychód od jednego gracza w ustalonym horyzoncie (np. 90 dni): suma po dniach szansy gry razy przychód aktywnego gracza.', lessons: L,
    symbol: { tex: '\\mathrm{LTV}_H = \\sum_{t=0}^{H-1} S(t)\\, m', words: 'LTV horyzontu H = suma po dniach (retencja dnia × przychód aktywnego)' },
  },
  {
    id: 'krzywa retencji', pl: 'krzywa retencji', en: 'retention curve',
    definition: 'Odsetek graczy aktywnych w kolejnych dniach od startu jako funkcja dnia, tu model dopasowany do danych.', lessons: L,
  },
  {
    id: 'ekstrapolacja', pl: 'ekstrapolacja', en: 'extrapolation',
    definition: 'Przewidywanie poza zakresem danych, z których dopasowano model; niepewność rośnie z odległością od danych.', lessons: L,
  },
];

export default entries;
