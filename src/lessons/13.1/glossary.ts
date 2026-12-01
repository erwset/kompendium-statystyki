import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'pytanie decyzyjne', pl: 'pytanie decyzyjne', en: 'decision question',
    definition: 'Pytanie postawione tak, że każda możliwa odpowiedź prowadzi do innego działania — na przykład wydać build wszystkim albo wstrzymać go dla słabego sprzętu.',
    lessons: ['13.1'],
  },
  {
    id: 'metryka zastępcza', pl: 'metryka zastępcza', en: 'proxy metric',
    definition: 'Mierzalna liczba używana zamiast tego, o co naprawdę chodzi (na przykład przycięcia zamiast odczuwanej płynności), dobra tylko wtedy, gdy rusza się razem z celem.',
    lessons: ['13.1'],
  },
  {
    id: 'definicja metryki', pl: 'definicja metryki', en: 'metric definition',
    definition: 'Zapis, co liczymy, na jakiej jednostce, z jakim mianownikiem, w jakim oknie i z jakimi filtrami — tak dokładny, że dwie osoby policzą z niego tę samą liczbę.',
    lessons: ['13.1'],
  },
];
export default entries;
