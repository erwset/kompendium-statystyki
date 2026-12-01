import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'odwracanie znaków',
    pl: 'odwracanie znaków',
    en: 'sign-flipping',
    definition: 'Świat bez efektu dla danych sparowanych: każdą różnicę „po − przed” niezależnie zostawiamy albo odwracamy jej znak, z szansą ½.',
    lessons: ['8.C4'],
  },
  {
    id: 'test permutacyjny dla par',
    pl: 'test permutacyjny dla par',
    en: 'paired permutation test, sign-flip test',
    definition: 'Test permutacyjny, w którym zamiast tasowania etykiet między jednostkami odwracamy znaki różnic w parach; działa dla dowolnej miary policzonej z różnic, wybranej przed obejrzeniem danych.',
    lessons: ['8.C4'],
  },
];

export default entries;
