/** Lekcja 3.17 — hasła słownika. „mieszanka” z definicją identyczną jak w 1.7 (scalanie dopisuje lekcję). */
import type { GlossaryEntry } from '../../engine/types';

const L = ['3.17'];

const entries: GlossaryEntry[] = [
  {
    id: 'mieszanka',
    pl: 'mieszanka',
    en: 'mixture',
    definition: 'Zbiór złożony z kilku grup o różnych rozkładach; jego kształt to suma kształtów grup ważonych ich udziałami.',
    lessons: L,
  },
  {
    id: 'składnik mieszanki',
    pl: 'składnik mieszanki',
    en: 'mixture component',
    definition: 'Jedna z grup, z których składa się mieszanka, razem z własnym rozkładem.',
    lessons: L,
  },
  {
    id: 'waga składnika',
    pl: 'waga składnika',
    en: 'mixture weight',
    definition: 'Udział danej grupy w całości mieszanki; wagi wszystkich składników sumują się do 1.',
    lessons: L,
  },
  {
    id: 'zmienność wewnątrz grup',
    pl: 'zmienność wewnątrz grup',
    en: 'within-group variance',
    definition: 'Średnia (z wagami grup) wariancja liczona osobno w każdej grupie; razem ze zmiennością między grupami daje wariancję całości.',
    lessons: L,
  },
  {
    id: 'zmienność między grupami',
    pl: 'zmienność między grupami',
    en: 'between-group variance',
    definition: 'Rozrzut średnich grup wokół średniej całości, liczony z wagami grup; razem ze zmiennością wewnątrz grup daje wariancję całości.',
    lessons: L,
  },
];

export default entries;
