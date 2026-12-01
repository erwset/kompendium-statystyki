/**
 * Hasła słownika z lekcji 6.11: metoda momentów i moment (oba nowe — nie ma ich w innych słownikach).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'metoda momentów',
    pl: 'metoda momentów',
    en: 'method of moments',
    definition: 'Dopasowanie rozkładu przez dobranie parametrów tak, żeby jego średnia i wariancja były równe średniej i wariancji danych.',
    lessons: ['6.11'],
    symbol: { tex: '\\mathrm{E}[X] = \\bar{x},\\; \\mathrm{Var}[X] = s^2', words: 'średnia rozkładu równa średniej z danych, wariancja rozkładu równa wariancji z danych' },
  },
  {
    id: 'moment',
    pl: 'moment',
    en: 'moment',
    definition: 'Liczba opisująca rozkład: pierwszy moment to średnia, drugi (liczony od średniej) to wariancja.',
    lessons: ['6.11'],
  },
];

export default entries;
