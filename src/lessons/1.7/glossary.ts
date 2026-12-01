/**
 * Hasła słownika z lekcji 1.7 (scalane w src/content/glossary.ts): skośność, rozkład prawoskośny, ciężkość ogona,
 * kurtoza, rozkład dwugarbny, mieszanka. Żadne z nich nie ma jeszcze hasła w innej lekcji ani na liście bazowej.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.7'];

const entries: GlossaryEntry[] = [
  {
    id: 'skośność',
    pl: 'skośność',
    en: 'skewness',
    definition: 'Miara niesymetrii rozkładu: średnia z sześcianów wyników z; dodatnia, gdy długi ogon ciągnie w prawo, ujemna — gdy w lewo.',
    lessons: L,
    symbol: { tex: 'g_1 = \\frac{1}{n}\\sum z_i^3', words: 'skośność: średni sześcian wyniku z' },
  },
  {
    id: 'rozkład prawoskośny',
    pl: 'rozkład prawoskośny',
    en: 'right-skewed distribution',
    definition: 'Rozkład, w którym większość wartości leży po lewej, a długi ogon ciągnie w prawo; średnia stoi wtedy na prawo od mediany.',
    lessons: L,
  },
  {
    id: 'ciężkość ogona',
    pl: 'ciężkość ogona',
    en: 'tail heaviness',
    definition: 'To, jak daleko i jak często pojawiają się wartości skrajne w porównaniu z dzwonem; w kompendium mierzona jako (p99 − mediana) / IQR.',
    lessons: L,
  },
  {
    id: 'kurtoza',
    pl: 'kurtoza',
    en: 'kurtosis',
    definition: 'Klasyczna liczba opisująca ciężkość ogonów: średnia czwarta potęga wyniku z; przy długich ogonach bardzo niestabilna.',
    lessons: L,
    symbol: { tex: 'g_2 = \\frac{1}{n}\\sum z_i^4 - 3', words: 'kurtoza nadwyżkowa: średnia czwarta potęga wyniku z minus 3' },
  },
  {
    id: 'rozkład dwugarbny',
    pl: 'rozkład dwugarbny',
    en: 'bimodal distribution',
    definition: 'Rozkład, którego histogram ma dwa wyraźne szczyty; zwykle znak, że w danych są dwie grupy.',
    lessons: L,
  },
  {
    id: 'mieszanka',
    pl: 'mieszanka',
    en: 'mixture',
    definition: 'Zbiór złożony z kilku grup o różnych rozkładach; jego kształt to suma kształtów grup ważonych ich udziałami.',
    lessons: L,
    symbol: { tex: 'f(x) = w_1 f_1(x) + w_2 f_2(x)', words: 'udział grupy × kształt grupy, zsumowane' },
  },
];

export default entries;
