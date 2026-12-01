/**
 * Hasła słownika wprowadzane przez lekcję 3.8 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (gęstość prawdopodobieństwa, dystrybuanta empiryczna, odchylenie standardowe,
 * wariancja, percentyl, mediana, parametr, dopasowanie rozkładu) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład jednostajny',
    pl: 'rozkład jednostajny',
    en: 'uniform distribution',
    definition: 'Rozkład, w którym każda wartość z przedziału jest równie możliwa, więc szansa odcinka jest proporcjonalna do jego długości.',
    lessons: ['3.8'],
    symbol: { tex: 'U \\sim \\mathcal{U}(a, b)', words: 'U ma rozkład jednostajny od a do b' },
  },
  {
    id: 'dystrybuanta',
    pl: 'dystrybuanta',
    en: 'cumulative distribution function, CDF',
    definition: 'Dla każdej wartości x: jaka część rozkładu leży poniżej x.',
    lessons: ['3.8'],
    symbol: { tex: 'F(x) = P(X \\le x)', words: 'szansa, że X nie przekroczy x' },
  },
];

export default entries;
