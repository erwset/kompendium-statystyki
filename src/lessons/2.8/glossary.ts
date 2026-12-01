/**
 * Hasła słownika wprowadzane przez lekcję 2.8 (scalane w src/content/glossary.ts).
 * „Test permutacyjny” i hasła z 2.2 są tylko używane — ich definicje są w tamtych lekcjach.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'silnia',
    pl: 'silnia',
    en: 'factorial',
    definition: 'Iloczyn wszystkich liczb od 1 do n, na przykład 3 × 2 × 1 = 6; tyle jest ustawień n rzeczy w kolejce.',
    lessons: ['2.8'],
    symbol: { tex: 'n!', words: 'n silnia' },
  },
  {
    id: 'liczba kombinacji',
    pl: 'liczba kombinacji („n po k”)',
    en: 'binomial coefficient',
    definition: 'Na ile sposobów można wybrać k rzeczy z n, gdy kolejność wyboru nie ma znaczenia: wybory po kolei podzielone przez liczbę ustawień k rzeczy.',
    lessons: ['2.8'],
    symbol: { tex: '\\binom{n}{k}', words: 'n po k' },
  },
  {
    id: 'trójkąt pascala',
    pl: 'trójkąt Pascala',
    en: "Pascal's triangle",
    definition: 'Tabela liczb, w której każda liczba jest sumą dwóch liczb nad nią; jej rząd n podaje „n po k” dla każdego k od 0 do n.',
    lessons: ['2.8'],
  },
];

export default entries;
