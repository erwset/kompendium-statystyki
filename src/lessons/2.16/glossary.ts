/**
 * Hasła słownika z lekcji 2.16 (scalane w src/content/glossary.ts). Lekcja wprowadza: błądzenie losowe,
 * łańcuch Markowa, własność Markowa, tabelę przejść i rozkład stacjonarny. „Stacjonarność" szeregu czasowego
 * to osobne hasło lekcji 10.4 — tu tylko odnośnik w definicji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'błądzenie losowe',
    pl: 'błądzenie losowe',
    en: 'random walk',
    definition: 'Ruch złożony z kolejnych losowych kroków, w którym nowe położenie = poprzednie położenie + losowy krok, na przykład awatar przechodzący losowo wybranymi drzwiami do sąsiedniej strefy albo szereg czasowy, w którym dzisiejsza wartość to wczorajsza plus losowa zmiana (lekcja 10.4).',
    lessons: ['2.16'],
  },
  {
    id: 'łańcuch Markowa',
    pl: 'łańcuch Markowa',
    en: 'Markov chain',
    definition: 'Model, w którym szansa następnego stanu zależy tylko od obecnego stanu, a nie od drogi, którą do niego doszliśmy (to założenie to własność Markowa).',
    lessons: ['2.16'],
  },
  {
    id: 'własność Markowa',
    pl: 'własność Markowa',
    en: 'Markov property',
    definition: 'Założenie, że przyszłość zależy tylko od obecnego stanu, a historia przed nim nic nie dodaje — na przykład że wybór drzwi zależy od strefy, a nie od tego, skąd awatar do niej przyszedł.',
    lessons: ['2.16'],
  },
  {
    id: 'tabela przejść',
    pl: 'tabela przejść',
    en: 'transition matrix',
    definition: 'Tabela szans przejścia ze stanu w wierszu do stanu w kolumnie (np. ze strefy do strefy), w której każdy wiersz sumuje się do 1.',
    lessons: ['2.16'],
    symbol: { tex: 'P_{ij}', words: 'szansa przejścia ze stanu i do stanu j' },
  },
  {
    id: 'rozkład stacjonarny',
    pl: 'rozkład stacjonarny',
    en: 'stationary distribution',
    definition: 'Rozkład położenia, który po kolejnym kroku łańcucha się nie zmienia — długofalowy udział stanów, który nie zależy od startu, o ile z każdego stanu da się dojść do każdego (nie mylić ze stacjonarnością szeregu czasowego z lekcji 10.4).',
    lessons: ['2.16'],
    symbol: { tex: '\\pi = \\pi P', words: 'rozkład stacjonarny: jeden krok go nie zmienia' },
  },
];

export default entries;
