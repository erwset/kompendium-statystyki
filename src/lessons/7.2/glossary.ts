/**
 * Lekcja 7.2 — hasła słownika (scalane w src/content/glossary.ts; pierwsza definicja wygrywa).
 * „wartość p” żyje tylko na liście bazowej (tests/glossary.test.ts zabrania kopii w lekcjach).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład wartości p',
    pl: 'rozkład wartości p',
    en: 'p-value distribution',
    definition: 'Jak rozkładają się wartości p z wielu powtórzeń badania: płasko od 0 do 1, gdy efektu nie ma, z tłokiem przy zerze, gdy efekt jest.',
    lessons: ['7.2'],
  },
  {
    id: 'poziom istotności',
    pl: 'poziom istotności',
    en: 'significance level',
    definition: 'Próg dla wartości p ustalony przed spojrzeniem w dane (zwykle 0,05); gdy efektu nie ma, tyle wynosi odsetek fałszywych alarmów testu.',
    lessons: ['7.2'],
    symbol: { tex: '\\alpha', words: 'alfa — poziom istotności' },
  },
];

export default entries;
