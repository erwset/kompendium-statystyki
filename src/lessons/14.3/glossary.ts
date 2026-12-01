/**
 * Hasła słownika z lekcji 14.3 (scalane w src/content/glossary.ts): skorygowany indeks Randa, stabilność skupisk,
 * segment wyznaczony po wyniku. Terminy z innych lekcji (k-średnich, sylwetka, bootstrap…) mają tam własne hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.3'];

const entries: GlossaryEntry[] = [
  {
    id: 'skorygowany indeks randa', pl: 'skorygowany indeks Randa', en: 'adjusted Rand index, ARI',
    definition: 'Liczba mówiąca, jak bardzo dwa podziały graczy na grupy się zgadzają: 1 — identycznie, około 0 — jak przy losowym podziale.', lessons: L,
    symbol: { tex: '\\mathrm{ARI} = \\frac{RI - E[RI]}{\\max RI - E[RI]}', words: 'skorygowany indeks = (indeks Randa − indeks oczekiwany przy losowym podziale) / (największy możliwy − oczekiwany)' },
  },
  {
    id: 'stabilność skupisk', pl: 'stabilność skupisk', en: 'cluster stability',
    definition: 'Czy podział graczy na skupiska wraca, gdy policzymy go na przelosowanych graczach.', lessons: L,
  },
  {
    id: 'segment wyznaczony po wyniku', pl: 'segment wyznaczony po wyniku', en: 'outcome-defined segment',
    definition: 'Grupa zdefiniowana przez tę samą miarę, którą potem ma wyjaśniać, więc jej „efekt” wychodzi z definicji.', lessons: L,
  },
];

export default entries;
