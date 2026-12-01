/**
 * Hasła słownika z lekcji 4.6 (scalane w src/content/glossary.ts). Terminy z lekcji 4.1–4.4 (okres, ziarno,
 * modulo, generator liniowy kongruencyjny…) są w ich słownikach.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'niskie bity',
    pl: 'niskie bity',
    en: 'low-order bits',
    definition: 'Końcówka liczby, czyli jej reszty z dzielenia przez 2, 4, 8, …; w generatorze liniowym kongruencyjnym o zakresie będącym potęgą dwójki mają bardzo krótkie okresy.',
    lessons: ['4.6'],
    symbol: { tex: 'x \\bmod 2^k', words: 'reszta z dzielenia przez 2 do potęgi k' },
  },
  {
    id: 'wysokie bity',
    pl: 'wysokie bity',
    en: 'high-order bits',
    definition: 'Początek liczby, czyli część całkowita z dzielenia przez dużą potęgę dwójki; w generatorze liniowym kongruencyjnym zmieniają się najbardziej losowo.',
    lessons: ['4.6'],
    symbol: { tex: '\\lfloor x / 2^k \\rfloor', words: 'część całkowita z dzielenia przez 2 do potęgi k' },
  },
];

export default entries;
