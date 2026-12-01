import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'suma skumulowana',
    pl: 'suma skumulowana',
    en: 'cumulative sum (CUSUM)',
    definition: 'Narastająca suma odchyleń od średniej: rośnie, gdy kolejne wartości są powyżej średniej, i spada, gdy są poniżej.',
    lessons: ['8.G6'],
    symbol: { tex: 'S_t = \\sum_{i \\le t} (x_i - \\bar{x})', words: 'suma skumulowana po dniu t: suma odchyleń od średniej od pierwszego dnia do dnia t' },
  },
  {
    id: 'punkt zmiany',
    pl: 'punkt zmiany',
    en: 'change point',
    definition: 'Chwila, w której poziom szeregu przeskoczył na inny i tam został.',
    lessons: ['8.G6'],
  },
  {
    id: 'test cusum',
    pl: 'test CUSUM',
    en: 'CUSUM test',
    definition: 'Test, czy najwyższy wierzchołek sumy skumulowanej jest wyższy, niż daje losowa kolejność tych samych wartości.',
    lessons: ['8.G6'],
  },
  {
    id: 'test pettitta',
    pl: 'test Pettitta',
    en: 'Pettitt test',
    definition: 'Test punktu zmiany na parach: dla każdego możliwego podziału szeregu porównuje wszystkie pary „przed–po” i bierze podział z największą przewagą.',
    lessons: ['8.G6'],
    symbol: { tex: 'K = \\max_t |U_t|', words: 'K — największa po podziałach różnica par „przed większe” i „przed mniejsze”' },
  },
];

export default entries;
