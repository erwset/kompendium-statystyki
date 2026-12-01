import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'nieciągłość w czasie', pl: 'nieciągłość w czasie', en: 'regression discontinuity in time',
    definition: 'Porównanie tuż przed i tuż po progu w czasie: w oknie wokół progu dopasowujemy prostą po każdej stronie i odczytujemy skok między nimi w dniu progu.',
    lessons: ['11.10'], symbol: { tex: '\\hat\\tau(h) = \\lim_{t \\downarrow t_0} \\hat m(t) - \\lim_{t \\uparrow t_0} \\hat m(t)', words: 'skok między prostymi w progu, w oknie h' },
  },
  {
    id: 'zjawisko przejściowe', pl: 'zjawisko przejściowe', en: 'transient effect',
    definition: 'Krótkotrwała zmiana tuż po progu (przebudowa pamięci podręcznej, rozgrzewanie serwerów), która mija sama.',
    lessons: ['11.10'],
  },
];
export default entries;
