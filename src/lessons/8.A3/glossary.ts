import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test znaków',
    pl: 'test znaków',
    en: 'sign test',
    definition: 'Test mediany: liczy, ile wartości leży powyżej wartości odniesienia, i porównuje tę liczbę z rozkładem dwumianowym o szansie pół; nie zależy od kształtu rozkładu ani od wielkości odchyleń.',
    lessons: ['8.A3'],
    symbol: { tex: 'S \\sim \\mathrm{Bin}(n, \\tfrac{1}{2})', words: 'liczba sesji powyżej wartości odniesienia ma przy braku zmiany rozkład dwumianowy z szansą pół' },
  },
];

export default entries;
