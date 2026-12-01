/**
 * Hasła słownika z lekcji 2.11 (scalane w src/content/glossary.ts).
 * „Zmienna ciągła” ma już lekcja 0.2 — tu ta sama definicja co do znaku, lekcja tylko dopisuje się do hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['2.11'];

const entries: GlossaryEntry[] = [
  {
    id: 'gęstość prawdopodobieństwa',
    pl: 'gęstość prawdopodobieństwa',
    en: 'probability density',
    definition: 'Wysokość krzywej mówiąca, ile szansy przypada na jednostkę osi w danym miejscu (np. część klatek na 1 ms); szansę daje dopiero pole pod nią nad przedziałem.',
    lessons: L,
    symbol: { tex: 'f(x)', words: 'gęstość w punkcie x' },
  },
  { id: 'zmienna ciągła', pl: 'zmienna ciągła', en: 'continuous', definition: 'Liczba, która może przyjąć dowolną wartość z przedziału, np. czas klatki w milisekundach.', lessons: L },
];

export default entries;
