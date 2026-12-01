/**
 * Hasła słownika wprowadzane przez lekcję 5.5 (scalane w src/content/glossary.ts).
 * „Jednostka losowania” pada tu po raz pierwszy; jej głównym tematem jest 5.6. Skrót i sól należą do 4.12,
 * rozkład dwumianowy do 3.2.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'próbkowanie procentowe',
    pl: 'próbkowanie procentowe',
    en: 'Bernoulli sampling',
    definition: 'Każdy rekord osobno trafia do próby z tą samą szansą, więc liczba rekordów w próbie wychodzi losowa.',
    lessons: ['5.5'],
  },
  {
    id: 'próbkowanie przez skrót',
    pl: 'próbkowanie przez skrót',
    en: 'hash-based sampling',
    definition: 'Decyzja „w próbie czy nie” liczona ze skrótu identyfikatora zamiast z losowania, więc zawsze ta sama dla tego samego identyfikatora.',
    lessons: ['5.5'],
  },
  {
    id: 'próbkowanie spójne',
    pl: 'próbkowanie spójne',
    en: 'consistent sampling',
    definition: 'Różne systemy i ponowne przeliczenia wybierają te same jednostki, bo decyzja zależy tylko od identyfikatora i soli.',
    lessons: ['5.5'],
  },
  {
    id: 'jednostka losowania',
    pl: 'jednostka losowania',
    en: 'sampling unit',
    definition: 'To, co losujemy w całości — na przykład sesja, użytkownik albo zdarzenie.',
    lessons: ['5.5'],
  },
];

export default entries;
