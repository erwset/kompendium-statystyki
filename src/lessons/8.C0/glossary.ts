import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'dane sparowane',
    pl: 'dane sparowane',
    en: 'paired data',
    definition: 'Pomiary tych samych jednostek w dwóch warunkach (przed i po, dwa buildy), w których każdy pomiar ma swoją parę.',
    lessons: ['8.C0'],
  },
  {
    id: 'różnica w parze',
    pl: 'różnica w parze',
    en: 'within-pair difference',
    definition: 'Pomiar „po” minus pomiar „przed” dla tej samej jednostki.',
    lessons: ['8.C0'],
  },
  {
    id: 'zmienność między jednostkami',
    pl: 'zmienność między jednostkami',
    en: 'between-unit variability',
    definition: 'Rozrzut wynikający z tego, że jednostki (gracze, strefy) stale różnią się między sobą; w różnicy w parze się znosi.',
    lessons: ['8.C0'],
  },
];

export default entries;
