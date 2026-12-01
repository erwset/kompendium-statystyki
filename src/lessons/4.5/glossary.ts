/**
 * Hasła słownika z lekcji 4.5: struktura kratowa i RANDU. Terminy LCG (mnożnik, zakres generatora…)
 * są w słowniku lekcji 4.4.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'struktura kratowa',
    pl: 'struktura kratowa',
    en: 'lattice structure',
    definition: 'Wada generatora liniowego kongruencyjnego: punkty zbudowane z kolejnych liczb leżą na niewielu równoległych płaszczyznach, zamiast wypełniać przestrzeń.',
    lessons: ['4.5'],
  },
  {
    id: 'randu',
    pl: 'RANDU',
    en: 'RANDU',
    definition: 'Historyczny generator IBM „65 539 × stan modulo 2^31”, słynny z tego, że jego trójki kolejnych liczb leżą na 15 płaszczyznach.',
    lessons: ['4.5'],
  },
];

export default entries;
