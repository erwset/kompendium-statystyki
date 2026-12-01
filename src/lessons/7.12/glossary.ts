/**
 * Lekcja 7.12 — hasła słownika: margines równoważności, test „nie gorzej niż”, test równoważności.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'margines równoważności',
    pl: 'margines równoważności',
    en: 'equivalence margin',
    definition: 'Największa zmiana uznana za nieważną w praktyce, ustalona przed badaniem z wymagania produktu; granica, której przedział nie może przekroczyć.',
    lessons: ['7.12'],
    symbol: { tex: '\\delta', words: 'delta, margines równoważności' },
  },
  {
    id: 'test „nie gorzej niż”',
    pl: 'test „nie gorzej niż”',
    en: 'non-inferiority test',
    definition: 'Test, który wykazuje, że pogorszenie jest mniejsze od marginesu: górny koniec 90% przedziału leży poniżej marginesu.',
    lessons: ['7.12'],
  },
  {
    id: 'test równoważności',
    pl: 'test równoważności',
    en: 'equivalence test',
    definition: 'Dwa testy jednostronne naraz, które wykazują, że zmiana jest mniejsza od marginesu w obie strony: cały 90% przedział leży wewnątrz pasa ± margines.',
    lessons: ['7.12'],
  },
];

export default entries;
