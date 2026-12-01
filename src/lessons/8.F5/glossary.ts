import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'macierz odległości',
    pl: 'macierz odległości',
    en: 'distance matrix',
    definition: 'Tabela, w której dla każdej pary jednostek stoi, jak bardzo są od siebie oddalone (w metrach, w milisekundach…).',
    lessons: ['8.F5'],
  },
  {
    id: 'test Mantela',
    pl: 'test Mantela',
    en: 'Mantel test',
    definition: 'Test, czy odległości w jednej macierzy idą w parze z odległościami w drugiej, sprawdzany tasowaniem jednostek, a nie par.',
    lessons: ['8.F5'],
  },
];

export default entries;
