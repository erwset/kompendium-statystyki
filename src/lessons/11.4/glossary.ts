import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'zagrożenie porównania przed/po', pl: 'zagrożenie porównania przed/po', en: 'threat to validity',
    definition: 'Zjawisko inne niż badana zmiana, które przesuwa wynik porównania przed/po albo zmienia jego wielkość.',
    lessons: ['11.4'],
  },
  {
    id: 'zdarzenie współbieżne', pl: 'zdarzenie współbieżne', en: 'concurrent event',
    definition: 'Inna zmiana w tym samym czasie co badana (aktualizacja sterowników, święto, kampania), której skutek miesza się ze skutkiem badanej zmiany.',
    lessons: ['11.4'],
  },
  {
    id: 'efekt nowości', pl: 'efekt nowości', en: 'novelty effect',
    definition: 'Przejściowa reakcja graczy na coś nowego, która słabnie z dniami.',
    lessons: ['11.4'],
  },
  {
    id: 'efekt uczenia się', pl: 'efekt uczenia się', en: 'learning effect',
    definition: 'Stopniowa zmiana zachowania graczy z doświadczeniem, niezależna od badanej zmiany.',
    lessons: ['11.4'],
  },
  {
    id: 'niepełne przyjęcie', pl: 'niepełne przyjęcie', en: 'incomplete adoption',
    definition: 'Zmiana objęła tylko część sesji w okresie „po”, więc widoczny efekt jest rozmyty w stronę zera.',
    lessons: ['11.4'],
  },
];
export default entries;
