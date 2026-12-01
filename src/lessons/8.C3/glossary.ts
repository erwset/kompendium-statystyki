import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test znaków dla par',
    pl: 'test znaków dla par',
    en: 'paired sign test',
    definition: 'Test znaków policzony na kierunkach zmian „po − przed” tych samych jednostek: pomija jednostki bez zmiany i porównuje liczbę zmian w jedną stronę z rozkładem dwumianowym o szansie pół.',
    lessons: ['8.C3'],
    symbol: { tex: 'S \\sim \\mathrm{Bin}(m, \\tfrac{1}{2})', words: 'liczba zmian w jedną stronę ma przy braku efektu rozkład dwumianowy z m próbami (zmienionymi jednostkami) i szansą pół' },
  },
];

export default entries;
