/** Hasła słownika z lekcji 9.12 (scalane w src/content/glossary.ts). „Wygładzanie” i „szerokość wygładzania” należą do 1.15–1.16. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'lokalna regresja',
    pl: 'lokalna regresja',
    en: 'local regression, LOESS',
    definition: 'Krzywa złożona z wartości wielu małych, ważonych prostych, z których każda opisuje tylko najbliższe otoczenie punktu.',
    lessons: ['9.12'],
  },
  {
    id: 'krzywa sklejana',
    pl: 'krzywa sklejana',
    en: 'spline',
    definition: 'Krzywa z kawałków wielomianów trzeciego stopnia, połączonych gładko w wybranych punktach.',
    lessons: ['9.12'],
  },
  {
    id: 'węzeł',
    pl: 'węzeł',
    en: 'knot',
    definition: 'Punkt na osi x, w którym kończy się jeden kawałek krzywej sklejanej i zaczyna następny.',
    lessons: ['9.12'],
  },
];

export default entries;
