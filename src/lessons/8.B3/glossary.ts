import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test t Welcha',
    pl: 'test t Welcha',
    en: "Welch's t-test",
    definition: 'Test t dla dwóch niezależnych grup: różnica średnich dzielona przez pierwiastek z sumy „wariancja / liczebność” obu grup; nie zakłada równych rozrzutów.',
    lessons: ['8.B3'],
  },
  {
    id: 'stopnie swobody Welcha',
    pl: 'stopnie swobody Welcha',
    en: 'Welch–Satterthwaite degrees of freedom',
    definition: 'Liczba stopni swobody rozkładu t w teście Welcha, liczona z wariancji i liczebności obu grup; leży między liczebnością mniejszej grupy minus 1 a sumą liczebności minus 2.',
    lessons: ['8.B3'],
  },
];

export default entries;
