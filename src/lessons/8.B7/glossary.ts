import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test mediany Mooda',
    pl: 'test mediany Mooda',
    en: 'Mood’s median test',
    definition: 'Test dla dwóch (lub więcej) grup, który sprawdza, czy w każdej grupie podobna część wartości leży powyżej wspólnej mediany; patrzy tylko na „powyżej / nie powyżej”, ale w świecie bez efektu zakłada ten sam rozkład obu grup.',
    lessons: ['8.B7'],
  },
  {
    id: 'wspólna mediana',
    pl: 'wspólna mediana',
    en: 'grand median',
    definition: 'Mediana wszystkich wartości obu grup razem, czyli punkt, względem którego liczymy, ile wartości z każdej grupy leży powyżej.',
    lessons: ['8.B7'],
  },
];

export default entries;
