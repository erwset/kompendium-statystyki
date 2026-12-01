/**
 * Hasło słownika z lekcji 6.2: „błąd standardowy” — właściciel treści. Hasło jest już w liście bazowej
 * (zapowiedź z lekcji 2.1); lekcja tylko dopisuje się do `lessons`, definicja przepisana co do znaku.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'błąd standardowy',
    pl: 'błąd standardowy',
    en: 'standard error',
    definition: 'Typowa odległość wyniku z próby (np. częstości) od środka jego rozkładu z prób, a dla przepisu nieobciążonego, jak średnia z próby losowej, zarazem od prawdziwej wartości; żeby zmniejszyć ją dwa razy, trzeba cztery razy więcej obserwacji.',
    lessons: ['6.2'],
  },
];

export default entries;
