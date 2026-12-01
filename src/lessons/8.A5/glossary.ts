import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test dwumianowy',
    pl: 'test dwumianowy',
    en: 'binomial test',
    definition: 'Test odsetka: porównuje liczbę „tak” w niezależnych próbach z rozkładem dwumianowym o szansie równej wartości odniesienia i liczy wartość p wprost z jego słupków.',
    lessons: ['8.A5'],
    symbol: { tex: 'X \\sim \\mathrm{Bin}(n, p_0)', words: 'liczba „tak” w n próbach ma przy braku zmiany rozkład dwumianowy z szansą równą wartości odniesienia' },
  },
  {
    id: 'test dokładny',
    pl: 'test dokładny',
    en: 'exact test',
    definition: 'Test, którego wartość p jest liczona z pełnej listy możliwych wyników w świecie bez efektu, bez przybliżania dzwonem (na przykład dwumianowy, Fishera albo permutacyjny z wyliczeniem wszystkich podziałów).',
    lessons: ['8.A5'],
  },
];

export default entries;
