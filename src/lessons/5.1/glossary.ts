/**
 * Hasła słownika z lekcji 5.1 (scalane w src/content/glossary.ts). „Próba” (2.1) i „jednostka analizy” (0.3)
 * już są — tu ich nie powtarzamy.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'populacja',
    pl: 'populacja',
    en: 'population',
    definition: 'Wszystkie jednostki, o których chcemy coś powiedzieć, na przykład wszystkie wczorajsze sesje Stacji.',
    lessons: ['5.1'],
    symbol: { tex: 'U', words: 'populacja; jej liczebność to N' },
  },
  {
    id: 'operat',
    pl: 'operat',
    en: 'sampling frame',
    definition: 'Lista jednostek, z której naprawdę liczymy lub losujemy, na przykład tabela sesji w bazie; może nie pokrywać się z populacją.',
    lessons: ['5.1'],
    symbol: { tex: 'F', words: 'operat (lista, z której losujemy)' },
  },
  {
    id: 'niedopokrycie',
    pl: 'niedopokrycie',
    en: 'undercoverage',
    definition: 'Części populacji nie ma w operacie, na przykład sesji starego klienta, który nie wysyła telemetrii.',
    lessons: ['5.1'],
  },
  {
    id: 'nadpokrycie',
    pl: 'nadpokrycie',
    en: 'overcoverage',
    definition: 'W operacie są elementy spoza populacji, na przykład wiersze botów testowych w tabeli sesji graczy.',
    lessons: ['5.1'],
  },
  {
    id: 'spis pełny',
    pl: 'spis pełny',
    en: 'census',
    definition: 'Przegląd wszystkich elementów operatu zamiast losowania z niego; usuwa rozrzut losowania, ale opisuje operat, nie populację.',
    lessons: ['5.1'],
  },
];

export default entries;
