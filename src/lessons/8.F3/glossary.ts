import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'miara związku',
    pl: 'miara związku',
    en: 'measure of association',
    definition: 'Liczba, która mówi, jak mocno jedna kolumna idzie w parze z drugą (korelacja, rangi, eta kwadrat i inne).',
    lessons: ['8.F3'],
  },
  {
    id: 'test permutacyjny zależności',
    pl: 'test permutacyjny zależności',
    en: 'permutation test of association',
    definition: 'Test, który liczy wybraną miarę związku, a potem tasuje jedną kolumnę, żeby zobaczyć, ile daje sam przypadek.',
    lessons: ['8.F3'],
  },
];

export default entries;
