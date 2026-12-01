/**
 * Lekcja 7.14 — hasła słownika: test parametryczny i nieparametryczny (para pojęć do wyboru testu).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test parametryczny',
    pl: 'test parametryczny',
    en: 'parametric test',
    definition: 'Test, który liczy z założonego kształtu rozkładu (np. dzwonu średnich) i zwykle pyta o średnią.',
    lessons: ['7.14'],
  },
  {
    id: 'test nieparametryczny',
    pl: 'test nieparametryczny',
    en: 'nonparametric test',
    definition: 'Test bez założenia o kształcie rozkładu, zwykle liczony na rangach i pytający o kolejność wartości („czy jedne są zwykle większe”).',
    lessons: ['7.14'],
  },
];
export default entries;
