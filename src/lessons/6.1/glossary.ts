import type { GlossaryEntry } from '../../engine/types';

/** Hasła wprowadzane przez lekcję 6.1. */
const entries: GlossaryEntry[] = [
  {
    id: 'rozkład z prób',
    pl: 'rozkład z prób',
    en: 'sampling distribution',
    definition:
      'Jak rozkładają się wyniki tej samej miary (np. średniej) policzonej z bardzo wielu prób tej samej wielkości; to on mówi, jak bardzo można ufać jednej liczbie z próby.',
    lessons: ['6.1'],
    symbol: { tex: '\\bar{x}_1, \\bar{x}_2, \\ldots, \\bar{x}_R', words: 'średnie z kolejnych prób: ich histogram to rozkład z prób' },
  },
];

export default entries;
