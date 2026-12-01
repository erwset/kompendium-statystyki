/**
 * Hasła słownika z lekcji 4.14. Silnia (2.8), kolizja (2.15) i test permutacyjny (7.1) są w słownikach tamtych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'tasowanie',
    pl: 'tasowanie',
    en: 'shuffle',
    definition: 'Losowe ułożenie elementów listy, w którym każde możliwe ułożenie ma tę samą szansę.',
    lessons: ['4.14'],
  },
  {
    id: 'algorytm fishera–yatesa',
    pl: 'algorytm Fishera–Yatesa',
    en: 'Fisher–Yates shuffle',
    definition: 'Tasowanie, w którym na kolejne miejsca od końca listy losujemy jeden z elementów jeszcze nieustawionych.',
    lessons: ['4.14'],
  },
  {
    id: 'macierz częstości',
    pl: 'macierz częstości',
    en: 'position frequency matrix',
    definition: 'Tabela pokazująca, jak często każdy element trafia na każde miejsce; przy dobrym tasowaniu wszystkie komórki są równe.',
    lessons: ['4.14'],
    symbol: { tex: 'P_{ij}', words: 'szansa, że element i stanie na miejscu j' },
  },
];

export default entries;
