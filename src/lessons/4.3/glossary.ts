/**
 * Hasła słownika z lekcji 4.3 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'modulo',
    pl: 'modulo (reszta z dzielenia)',
    en: 'modulo, remainder',
    definition: 'Reszta, która zostaje po odjęciu od liczby tylu pełnych „obiegów” dzielnika, ile się mieści.',
    lessons: ['4.3'],
    symbol: { tex: 'a \\bmod m', words: 'reszta z dzielenia a przez m' },
  },
  {
    id: 'arytmetyka zegarowa',
    pl: 'arytmetyka zegarowa',
    en: 'modular arithmetic',
    definition: 'Liczenie, w którym po największej wartości wraca się do zera jak wskazówka zegara; liczby różniące się o pełne obiegi wskazują to samo miejsce.',
    lessons: ['4.3'],
    symbol: { tex: 'a \\equiv b \\pmod{m}', words: 'a i b wskazują to samo miejsce na zegarze m' },
  },
  {
    id: 'największy wspólny dzielnik',
    pl: 'największy wspólny dzielnik (NWD)',
    en: 'greatest common divisor (gcd)',
    definition: 'Największa liczba, przez którą dzielą się bez reszty obie podane liczby.',
    lessons: ['4.3'],
    symbol: { tex: '\\gcd(a, m)', words: 'największy wspólny dzielnik a i m' },
  },
  {
    id: 'przepełnienie',
    pl: 'przepełnienie',
    en: 'overflow',
    definition: 'Sytuacja, gdy wynik nie mieści się w zakresie liczby i zawija się na zegarze (albo kończy się błędem, zależnie od języka).',
    lessons: ['4.3'],
  },
];

export default entries;
