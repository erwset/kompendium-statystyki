/**
 * Hasła słownika z lekcji 4.1 (scalane w src/content/glossary.ts). „Ziarno” jest w liście bazowej — tu go nie powtarzamy.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'generator liczb pseudolosowych',
    pl: 'generator liczb pseudolosowych',
    en: 'pseudorandom number generator',
    definition: 'Maszyna, która z jednej liczby startowej wylicza przepisem ciąg liczb wyglądających na losowe.',
    lessons: ['4.1'],
  },
  {
    id: 'stan generatora',
    pl: 'stan generatora',
    en: 'state',
    definition: 'Liczba (albo kilka liczb), którą generator pamięta między losowaniami.',
    lessons: ['4.1'],
    symbol: { tex: 'x_n', words: 'stan numer n' },
  },
  {
    id: 'przepis przejścia',
    pl: 'przepis przejścia',
    en: 'transition function',
    definition: 'Rachunek zamieniający bieżący stan generatora w następny.',
    lessons: ['4.1'],
    symbol: { tex: 'x_{n+1} = f(x_n)', words: 'następny stan to przepis f zastosowany do bieżącego' },
  },
  {
    id: 'wyjście generatora',
    pl: 'wyjście generatora',
    en: 'output function',
    definition: 'Rachunek zamieniający stan generatora w liczbę oddawaną użytkownikowi.',
    lessons: ['4.1'],
    symbol: { tex: 'u_n = g(x_n)', words: 'liczba numer n to wyjście g ze stanu numer n' },
  },
  {
    id: 'okres',
    pl: 'okres',
    en: 'period',
    definition: 'Długość kawałka ciągu, który generator powtarza bez końca.',
    lessons: ['4.1'],
  },
];

export default entries;
