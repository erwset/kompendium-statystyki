import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test spearmana',
    pl: 'test Spearmana',
    en: 'Spearman rank correlation test',
    definition: 'Test, czy korelacja rang jest większa, niż dałaby losowa kolejność.',
    lessons: ['8.F2'],
  },
  {
    id: 'test kendalla',
    pl: 'test Kendalla',
    en: 'Kendall tau test',
    definition: 'Test, czy par idących w tę samą stronę jest więcej, niż dałaby losowa kolejność.',
    lessons: ['8.F2'],
  },
  {
    id: 's kendalla',
    pl: 'S Kendalla',
    en: "Kendall's S",
    definition: 'Liczba par zgodnych minus liczba par niezgodnych.',
    lessons: ['8.F2'],
    symbol: { tex: 'S = C - D', words: 'C — pary zgodne, D — pary niezgodne' },
  },
];

export default entries;
