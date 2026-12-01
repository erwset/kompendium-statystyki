/**
 * Hasła słownika z lekcji 2.14 (scalane w src/content/glossary.ts): średnia bieżąca i wykładnik ogona.
 * „Ciężki ogon” wprowadza lekcja 1.7, rozkład Pareto — 3.13; tu ich nie definiujemy.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['2.14'];

const entries: GlossaryEntry[] = [
  {
    id: 'średnia bieżąca',
    pl: 'średnia bieżąca',
    en: 'running mean',
    definition: 'Średnia ze wszystkich pomiarów zebranych do danej chwili, poprawiana po każdym kolejnym pomiarze bez liczenia sumy od nowa.',
    lessons: L,
    symbol: { tex: '\\bar{X}_n = \\frac{X_1 + \\dots + X_n}{n}', words: 'średnia z pierwszych n pomiarów' },
  },
  {
    id: 'wykładnik ogona',
    pl: 'wykładnik ogona',
    en: 'tail index',
    definition: 'Liczba opisująca, jak wolno maleje szansa bardzo dużych wartości; im mniejsza, tym cięższy ogon, a przy 1 lub mniej średnia nie istnieje.',
    lessons: L,
    symbol: { tex: '\\alpha', words: 'alfa — wykładnik ogona' },
  },
];

export default entries;
