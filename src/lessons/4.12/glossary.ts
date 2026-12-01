/**
 * Hasła słownika z lekcji 4.12 (scalane w src/content/glossary.ts). Generator, stan, ziarno (4.1), modulo (4.3),
 * XOR i zapis szesnastkowy (4.7), lawina (4.8) i kolizja (2.15) są w słownikach tamtych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'skrót',
    pl: 'skrót (funkcja skrótu)',
    en: 'hash',
    definition: 'Liczba wyliczona z identyfikatora przepisem bez stanu: ten sam identyfikator daje zawsze ten sam skrót, a podobne identyfikatory — zupełnie różne skróty.',
    lessons: ['4.12'],
    symbol: { tex: 'h(k, s)', words: 'skrót klucza k z solą s' },
  },
  {
    id: 'sól',
    pl: 'sól',
    en: 'salt',
    definition: 'Stała dokładana do klucza przed liczeniem skrótu; inna sól daje inne, niezależne przypisanie.',
    lessons: ['4.12'],
  },
  {
    id: 'generator licznikowy',
    pl: 'generator licznikowy',
    en: 'counter-based generator',
    definition: 'Generator, który liczbę numer n liczy wprost jako skrót klucza i n, bez przechodzenia przez poprzednie liczby.',
    lessons: ['4.12'],
  },
];

export default entries;
