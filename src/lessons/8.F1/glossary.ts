import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test korelacji pearsona',
    pl: 'test korelacji Pearsona',
    en: 'Pearson correlation test',
    definition: 'Test, czy korelacja z próby jest większa, niż dałby sam przypadek, gdyby pary były dobrane losowo.',
    lessons: ['8.F1'],
  },
  {
    id: 'przekształcenie fishera',
    pl: 'przekształcenie Fishera',
    en: 'Fisher z-transformation',
    definition: 'Przeliczenie korelacji na skalę, w której jej rozkład z prób jest w przybliżeniu dzwonem o znanym rozrzucie, więc łatwo policzyć jej przedział ufności.',
    lessons: ['8.F1'],
    symbol: { tex: 'z = \\operatorname{atanh} r', words: 'z — korelacja po przekształceniu Fishera' },
  },
];

export default entries;
