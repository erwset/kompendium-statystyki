/** Hasła słownika z lekcji 9.7 (scalane w src/content/glossary.ts); żadne nie istnieje w innej lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.7'];

const entries: GlossaryEntry[] = [
  { id: 'regresja do średniej', pl: 'regresja do średniej', en: 'regression to the mean', lessons: L,
    definition: 'Jednostki wybrane za skrajny pomiar w następnym pomiarze wypadają średnio bliżej środka bez żadnej zmiany, bo skrajny wynik był częściowo przypadkiem.' },
  { id: 'rzetelność pomiaru', pl: 'rzetelność pomiaru', en: 'reliability', lessons: L,
    definition: 'Jaka część wariancji pomiarów (rozrzutu liczonego w kwadratach) to prawdziwe różnice między jednostkami (od 0 do 1); przy dwóch pomiarach równa ich korelacji.',
    symbol: { tex: '\\rho = \\frac{\\sigma_{\\text{poziom}}^2}{\\sigma_{\\text{poziom}}^2 + \\sigma_{\\text{szum}}^2}', words: 'rozrzut prawdziwych poziomów² / (rozrzut prawdziwych poziomów² + rozrzut szumu²)' } },
];

export default entries;
