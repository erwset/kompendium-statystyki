/**
 * Hasła słownika z lekcji 2.2 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 * „Zdarzenie” było dotąd w glossary 2.4 — 2.2 stoi wcześniej w spisie, więc to jej plik wygrywa przy scalaniu;
 * definicja i symbol są przepisane z 2.4 co do znaku, żeby hasło zostało jedno i takie samo.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'wynik',
    pl: 'wynik',
    en: 'outcome',
    definition: 'Jeden możliwy przebieg doświadczenia, na przykład „A startuje w punkcie Hol-1, B w punkcie Taras”.',
    lessons: ['2.2'],
  },
  {
    id: 'przestrzeń wyników',
    pl: 'przestrzeń wyników',
    en: 'sample space',
    definition: 'Lista wszystkich możliwych wyników doświadczenia naraz, na przykład wszystkie pary punktów startowych dwóch awatarów.',
    lessons: ['2.2'],
    symbol: { tex: '\\Omega', words: 'przestrzeń wyników (omega)' },
  },
  {
    id: 'zdarzenie',
    pl: 'zdarzenie',
    en: 'event',
    definition: 'Coś, co w jednym przypadku zachodzi albo nie — na przykład „w sesji była awaria”; szansa zdarzenia to część przypadków, w których zaszło.',
    lessons: ['2.2'],
    symbol: { tex: 'A', words: 'zdarzenie A' },
  },
  {
    id: 'wyniki jednakowo prawdopodobne',
    pl: 'wyniki jednakowo prawdopodobne',
    en: 'equally likely outcomes',
    definition: 'Wyniki, z których każdy ma tę samą szansę; tylko wtedy wolno liczyć szansę jako liczbę pasujących wyników podzieloną przez liczbę wszystkich.',
    lessons: ['2.2'],
  },
  {
    id: 'zdarzenie niemożliwe',
    pl: 'zdarzenie niemożliwe',
    en: 'impossible event',
    definition: 'Zdarzenie, do którego nie należy żaden wynik, więc jego szansa wynosi 0 — na przykład start w strefie bez punktu startowego.',
    lessons: ['2.2'],
  },
  {
    id: 'zdarzenie pewne',
    pl: 'zdarzenie pewne',
    en: 'certain event',
    definition: 'Zdarzenie, do którego należą wszystkie wyniki, więc jego szansa wynosi 1 — na przykład „awatar startuje w którymś punkcie”.',
    lessons: ['2.2'],
  },
  {
    id: 'para uporządkowana',
    pl: 'para uporządkowana',
    en: 'ordered pair',
    definition: 'Para, w której liczy się, co stoi pierwsze: (Hol-1, Taras) to inny wynik niż (Taras, Hol-1).',
    lessons: ['2.2'],
  },
];

export default entries;
