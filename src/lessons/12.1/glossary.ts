/** Hasła słownika wprowadzane przez lekcję 12.1. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'pseudoreplikacja',
    pl: 'pseudoreplikacja',
    en: 'pseudoreplication',
    definition: 'Liczenie wielu pomiarów tej samej jednostki (próbek jednej sesji, sesji jednego gracza) jak niezależnych powtórzeń, co daje za małe błędy i fałszywe alarmy.',
    lessons: ['12.1'],
  },
  {
    id: 'dane zagnieżdżone',
    pl: 'dane zagnieżdżone',
    en: 'nested data',
    definition: 'Dane, w których pomiary należą do grup, a grupy do większych grup (próbka → sesja → gracz).',
    lessons: ['12.1'],
  },
];

export default entries;
