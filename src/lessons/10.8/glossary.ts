/** Hasła słownika z lekcji 10.8. „Okno” (zakres średniej kroczącej) należy do 1.16. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'okno porównania',
    pl: 'okno porównania',
    en: 'comparison window',
    definition: 'Zakres czasu, z którego liczymy wartość „przed” albo „po” zmianie; to coś innego niż okno średniej kroczącej.',
    lessons: ['10.8'],
  },
  {
    id: 'niepełny dzień',
    pl: 'niepełny dzień',
    en: 'partial day',
    definition: 'Dzień, z którego w danych jest tylko część godzin, bo zbieranie danych zaczęło się albo skończyło w jego trakcie.',
    lessons: ['10.8'],
  },
  {
    id: 'pełny tydzień',
    pl: 'pełny tydzień',
    en: 'full week',
    definition: 'Okno porównania złożone z całych tygodni, w którym każdy dzień tygodnia występuje tyle samo razy.',
    lessons: ['10.8'],
  },
  {
    id: 'dane spóźnione',
    pl: 'dane spóźnione',
    en: 'late-arriving data',
    definition: 'Zdarzenia, które trafiają do bazy godziny lub dni po tym, jak się wydarzyły.',
    lessons: ['10.8'],
  },
  {
    id: 'kompletność danych',
    pl: 'kompletność danych',
    en: 'data completeness',
    definition: 'Jaka część zdarzeń z danego okresu jest już w bazie w chwili odczytu.',
    lessons: ['10.8'],
  },
];

export default entries;
