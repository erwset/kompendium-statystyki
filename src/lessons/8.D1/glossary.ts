import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'analiza wariancji',
    pl: 'analiza wariancji',
    en: 'analysis of variance, ANOVA',
    definition: 'Test, czy średnie kilku grup są równe: rozcina rozrzut wszystkich wartości na część między grupami i część wewnątrz grup i porównuje je ilorazem F.',
    lessons: ['8.D1'],
  },
  {
    id: 'suma kwadratów',
    pl: 'suma kwadratów',
    en: 'sum of squares',
    definition: 'Suma kwadratów odległości wartości od wybranego środka (średniej ogólnej albo średniej grupy).',
    lessons: ['8.D1'],
  },
  {
    id: 'średni kwadrat',
    pl: 'średni kwadrat',
    en: 'mean square',
    definition: 'Suma kwadratów podzielona przez jej liczbę stopni swobody.',
    lessons: ['8.D1'],
  },
  {
    id: 'statystyka F',
    pl: 'statystyka F',
    en: 'F statistic',
    definition: 'Iloraz średniego kwadratu między grupami i średniego kwadratu wewnątrz grup; bez efektu wynosi średnio około 1.',
    lessons: ['8.D1'],
  },
  {
    id: 'eta kwadrat',
    pl: 'eta kwadrat',
    en: 'eta squared',
    definition: 'Jaka część całkowitej sumy kwadratów przypada na różnice między grupami.',
    lessons: ['8.D1'],
  },
];

export default entries;
