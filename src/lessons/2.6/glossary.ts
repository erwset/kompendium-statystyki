/**
 * Hasła słownika z lekcji 2.6 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 * Zdarzenie przeciwne, reguła dodawania, część wspólna, kwadrat jednostkowy i niezależność są już w słowniku.
 */
import { fmtNum } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { APPROX_LIMIT } from './model';

const entries: GlossaryEntry[] = [
  {
    id: 'co najmniej raz',
    pl: 'co najmniej raz',
    en: 'at least once',
    definition: 'Szansa, że zdarzenie zajdzie w serii powtórzeń przynajmniej jeden raz; liczona jako 1 minus szansa, że nie zajdzie ani razu.',
    lessons: ['2.6'],
    symbol: { tex: '1 - (1 - p)^n', words: '1 minus (1 − szansa w jednym powtórzeniu) do potęgi liczba powtórzeń' },
  },
  {
    id: 'przybliżenie rzadkiego zdarzenia',
    pl: 'przybliżenie rzadkiego zdarzenia',
    en: 'rare event approximation',
    definition: `Gdy liczba powtórzeń razy szansa jest mała (do około ${fmtNum(APPROX_LIMIT)}), szansa „co najmniej raz” jest bliska temu iloczynowi; dla większych wartości iloczyn zawyża.`,
    lessons: ['2.6'],
    symbol: { tex: '1 - (1 - p)^n \\approx np', words: 'co najmniej raz w przybliżeniu równa się liczba powtórzeń razy szansa' },
  },
];

export default entries;
