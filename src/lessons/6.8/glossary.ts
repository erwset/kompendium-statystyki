/**
 * Hasła słownika z lekcji 6.8. „Bootstrap” istniało już w src/lessons/7.1/glossary.ts — 6.8 jest teraz
 * właścicielem treści, a definicja jest przepisana co do znaku (przy scaleniu wygrywa pierwsza; inna treść
 * zrobiłaby z kopii w 7.1 martwą, sprzeczną definicję). Pozostałe trzy hasła wprowadza ta lekcja.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { LEVEL } from './model';

const TAIL = (100 - LEVEL) / 2;

const entries: GlossaryEntry[] = [
  {
    id: 'bootstrap',
    pl: 'bootstrap',
    en: 'bootstrap',
    definition: 'Losowanie ze zwracaniem z własnych danych, wiele razy, żeby zobaczyć, jak bardzo wynik (np. różnica średnich) zmieniałby się między powtórzeniami badania.',
    lessons: ['6.8'],
  },
  {
    id: 'próba bootstrapowa',
    pl: 'próba bootstrapowa',
    en: 'bootstrap resample',
    definition: 'Próba tej samej wielkości co dane, wylosowana z nich ze zwracaniem: część obserwacji się powtarza, części brak.',
    lessons: ['6.8'],
    symbol: { tex: 'x^*', words: 'x z gwiazdką — próba bootstrapowa' },
  },
  {
    id: 'rozkład bootstrapowy',
    pl: 'rozkład bootstrapowy',
    en: 'bootstrap distribution',
    definition: 'Wyniki miary (np. mediany) policzone na tysiącach prób bootstrapowych; jego szerokość szacuje błąd standardowy tej miary.',
    lessons: ['6.8'],
    symbol: { tex: '\\hat{\\theta}^*_1, \\ldots, \\hat{\\theta}^*_B', words: 'miara z kolejnych prób bootstrapowych, B wyników' },
  },
  {
    id: 'przedział percentylowy',
    pl: 'przedział percentylowy',
    en: 'percentile interval',
    definition: `Przedział od ${fmtNum(TAIL, 1)}. do ${fmtNum(100 - TAIL, 1)}. percentyla rozkładu bootstrapowego (dla poziomu ${fmtInt(LEVEL)}%): środkowe ${fmtInt(LEVEL)}% wyników z losowań.`,
    lessons: ['6.8'],
  },
];

export default entries;
