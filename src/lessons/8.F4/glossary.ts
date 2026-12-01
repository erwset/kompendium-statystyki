import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'korelacja punktowo-dwuseryjna',
    pl: 'korelacja punktowo-dwuseryjna',
    en: 'point-biserial correlation',
    definition: 'Zwykła korelacja liczby z kolumną tak/nie zapisaną jako 0 i 1; jej test to dokładnie test t dla dwóch grup.',
    symbol: { tex: 'r_{pb}', words: 'r z indeksem pb — korelacja punktowo-dwuseryjna' },
    lessons: ['8.F4'],
  },
];

export default entries;
