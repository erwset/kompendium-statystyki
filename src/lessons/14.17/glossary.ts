/**
 * Hasła słownika z lekcji 14.17 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.17'];

const entries: GlossaryEntry[] = [
  { id: 'przekroczenie progu', pl: 'przekroczenie progu', en: 'threshold exceedance', definition: 'Wartość większa od ustalonego progu; w analizie ogona liczymy tylko takie wartości i ich nadwyżki ponad próg.', lessons: L },
  { id: 'rozkład uogólniony Pareto', pl: 'rozkład uogólniony Pareto', en: 'generalized Pareto distribution', definition: 'Rozkład nadwyżek ponad wysoki próg, opisany kształtem (jak ciężki jest ogon) i skalą.', lessons: L, symbol: { tex: '\\xi, \\sigma', words: 'kształt ξ i skala σ' } },
  { id: 'poziom zwrotu', pl: 'poziom zwrotu', en: 'return level', definition: 'Wartość przekraczana średnio raz na N obserwacji, na przykład raz na 10 000 klatek.', lessons: L },
  { id: 'maksimum z bloku', pl: 'maksimum z bloku', en: 'block maximum', definition: 'Największa wartość w każdym kawałku danych, na przykład w każdych 1 000 klatek; maksima z bloków opisuje rozkład wartości skrajnych.', lessons: L },
];

export default entries;
