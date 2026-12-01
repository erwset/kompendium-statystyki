import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'odległość do najbliższego sąsiada',
    pl: 'odległość do najbliższego sąsiada',
    en: 'nearest-neighbour distance',
    definition: 'Dla każdego zdarzenia odległość do najbliższego innego zdarzenia.',
    lessons: ['8.H2'],
  },
  {
    id: 'indeks clarka–evansa',
    pl: 'indeks Clarka–Evansa',
    en: 'Clark–Evans index',
    definition: 'Średnia odległość do najbliższego sąsiada podzielona przez średnią, jaką dałby czysty przypadek: poniżej 1 skupienie, powyżej 1 odstępy.',
    lessons: ['8.H2'],
    symbol: { tex: 'R', words: 'R — średnia zaobserwowana / oczekiwana' },
  },
  {
    id: 'test najbliższego sąsiada',
    pl: 'test najbliższego sąsiada',
    en: 'nearest-neighbour test',
    definition: 'Sprawdza, czy indeks Clarka–Evansa odbiega od 1 bardziej, niż zdarza się przy czystym przypadku.',
    lessons: ['8.H2'],
  },
];

export default entries;
