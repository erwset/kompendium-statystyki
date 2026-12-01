/** Hasła słownika wprowadzane przez lekcję 5.10. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'nadpróbkowanie',
    pl: 'nadpróbkowanie',
    en: 'oversampling',
    definition: 'Celowe branie do próby rzadkich przypadków z większą szansą (często wszystkich), z późniejszą korektą wagami.',
    lessons: ['5.10'],
  },
  {
    id: 'reguła trzech',
    pl: 'reguła trzech',
    en: 'rule of three',
    definition: 'Gdy w n próbach zdarzenie nie wystąpiło ani razu, jego szansa jest najpewniej mniejsza niż 3 / n.',
    lessons: ['5.10'],
  },
];

export default entries;
