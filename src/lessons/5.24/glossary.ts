/**
 * Hasła słownika wprowadzane przez lekcję 5.24. Metoda Monte Carlo (2.12), punkt jednostajnie losowy (2.12), warstwa i przydziały (5.7),
 * waga i szansa wylosowania (5.9), nadpróbkowanie (5.10) oraz obciążenie (5.2) należą do wcześniejszych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'zmniejszanie rozrzutu',
    pl: 'zmniejszanie rozrzutu',
    en: 'variance reduction',
    definition: 'Sposób losowania, który przy tej samej liczbie losowań daje mniejszy błąd oszacowania.',
    lessons: ['5.24'],
  },
  {
    id: 'pary przeciwstawne',
    pl: 'pary przeciwstawne',
    en: 'antithetic variates',
    definition: 'Każdą wylosowaną liczbę u używamy też jako 1 − u, żeby błędy w parze się znosiły.',
    lessons: ['5.24'],
  },
  {
    id: 'losowanie ważone',
    pl: 'losowanie ważone',
    en: 'importance sampling',
    definition: 'Losujemy gęściej tam, gdzie leży odpowiedź, a każdy wynik mnożymy przez wagę odwracającą to zagęszczenie.',
    lessons: ['5.24'],
  },
];
export default entries;
