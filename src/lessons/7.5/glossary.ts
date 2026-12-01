/**
 * Hasła słownika z lekcji 7.5 — wszystkie nowe.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'wielkość efektu',
    pl: 'wielkość efektu',
    en: 'effect size',
    definition: 'Liczba mówiąca, jak duża jest zmiana (np. różnica średnich w milisekundach), niezależnie od tego, ile zebrano danych.',
    lessons: ['7.5'],
  },
  {
    id: 'd cohena',
    pl: 'd Cohena',
    en: "Cohen's d",
    definition: 'Różnica średnich dwóch grup podzielona przez odchylenie standardowe pojedynczych sesji: o ile odchyleń przesunęła się chmura wyników.',
    lessons: ['7.5'],
  },
  {
    id: 'szansa przewagi',
    pl: 'szansa przewagi',
    en: 'probability of superiority',
    definition: 'Szansa, że losowa obserwacja z jednej grupy wypadnie lepiej (np. będzie mniejsza) od losowej obserwacji z drugiej grupy.',
    lessons: ['7.5'],
  },
  {
    id: 'różnica ryzyk',
    pl: 'różnica ryzyk',
    en: 'risk difference',
    definition: 'Różnica dwóch odsetków (np. odsetek awarii po minus odsetek przed), podawana w punktach procentowych.',
    lessons: ['7.5'],
  },
  {
    id: 'ryzyko względne',
    pl: 'ryzyko względne',
    en: 'relative risk',
    definition: 'Iloraz dwóch odsetków (np. odsetek awarii po podzielony przez odsetek przed); 0,8 znaczy „o 20% mniej”.',
    lessons: ['7.5'],
  },
  {
    id: 'kurs',
    pl: 'kurs',
    en: 'odds',
    definition: 'Liczba przypadków, w których coś się zdarza, podzielona przez liczbę przypadków, w których się nie zdarza (np. 15 awarii na 85 sesji bez awarii).',
    lessons: ['7.5'],
  },
  {
    id: 'iloraz szans',
    pl: 'iloraz szans',
    en: 'odds ratio',
    definition: 'Mimo nazwy iloraz dwóch kursów (np. kurs awarii po podzielony przez kurs przed); przy rzadkich zdarzeniach bliski ryzyku względnemu, przy częstych od niego odstaje.',
    lessons: ['7.5'],
  },
  {
    id: 'próg ważności',
    pl: 'próg ważności',
    en: 'smallest effect size of interest',
    definition: 'Najmniejsza zmiana, która ma znaczenie dla produktu, ustalona przed badaniem w jednostkach metryki.',
    lessons: ['7.5'],
  },
];
export default entries;
