/**
 * Hasła słownika z lekcji 4.15. Losowanie bez zwracania (3.4), algorytm Fishera–Yatesa (4.14),
 * strumień generatora (4.11) i waga (1.13) są w słownikach tamtych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'strumień danych',
    pl: 'strumień danych',
    en: 'data stream',
    definition: 'Dane przychodzące po kolei, których długości nie znamy z góry i których nie przechowujemy w całości (to co innego niż strumień generatora).',
    lessons: ['4.15'],
  },
  {
    id: 'próbkowanie zbiornikowe',
    pl: 'próbkowanie zbiornikowe',
    en: 'reservoir sampling',
    definition: 'Wybór k elementów ze strumienia danych o nieznanej długości n tak, że na końcu każdy element ma tę samą szansę k / n.',
    lessons: ['4.15'],
    symbol: { tex: 'P(\\text{wejście } i) = \\min(1, k/i)', words: 'element numer i wchodzi do zbiornika z szansą k / i' },
  },
  {
    id: 'zbiornik',
    pl: 'zbiornik',
    en: 'reservoir',
    definition: 'Pamięć na k elementów w próbkowaniu zbiornikowym, która w każdej chwili jest uczciwą próbą wszystkiego, co już przyszło.',
    lessons: ['4.15'],
  },
];

export default entries;
