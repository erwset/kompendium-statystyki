import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'efekt przyczynowy', pl: 'efekt przyczynowy', en: 'causal effect',
    definition: 'Różnica między tym, co się stało ze zmianą, a tym, co w tych samych dniach i dla tych samych sesji stałoby się bez niej.',
    lessons: ['11.2'], symbol: { tex: '\\tau = Y(1) - Y(0)', words: 'wynik ze zmianą minus wynik bez zmiany tej samej jednostki' },
  },
  {
    id: 'świat bez zmiany', pl: 'świat bez zmiany (kontrfakt)', en: 'counterfactual',
    definition: 'Przebieg metryki, jaki byłby, gdyby zmiany nie wprowadzono; w danych nigdy go nie widać, więc trzeba go czymś zastąpić.',
    lessons: ['11.2'], symbol: { tex: 'Y(0)', words: 'wynik bez zmiany' },
  },
  {
    id: 'podstawowy problem wnioskowania przyczynowego', pl: 'podstawowy problem wnioskowania przyczynowego', en: 'fundamental problem of causal inference',
    definition: 'Dla tej samej jednostki w tym samym czasie obserwujemy tylko jeden z dwóch wyników: ze zmianą albo bez niej.',
    lessons: ['11.2'],
  },
  {
    id: 'grupa porównawcza', pl: 'grupa porównawcza', en: 'comparison group',
    definition: 'Jednostki nieobjęte zmianą, które pokazują, co w tym samym czasie działo się „i tak”.',
    lessons: ['11.2'],
  },
];
export default entries;
