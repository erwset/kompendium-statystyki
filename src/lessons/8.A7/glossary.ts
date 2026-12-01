import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test tempa poissona',
    pl: 'test tempa Poissona',
    en: 'Poisson rate test',
    definition: 'Test liczby zdarzeń w znanym czasie obserwacji: porównuje ją z rozkładem Poissona o średniej równej tempu normy razy czas obserwacji; zakłada zdarzenia niezależne o stałym tempie.',
    lessons: ['8.A7'],
    symbol: { tex: 'X \\sim \\mathrm{Poisson}(\\lambda_0 T)', words: 'liczba zdarzeń w czasie T przy tempie normy λ₀ („lambda zero”) ma rozkład Poissona o średniej λ₀ razy T' },
  },
  {
    id: 'test dokładny',
    pl: 'test dokładny',
    en: 'exact test',
    definition: 'Test, którego wartość p jest liczona z pełnej listy możliwych wyników w świecie bez efektu, bez przybliżania dzwonem (na przykład dwumianowy, Fishera albo permutacyjny z wyliczeniem wszystkich podziałów).',
    lessons: ['8.A7'],
  },
];

export default entries;
