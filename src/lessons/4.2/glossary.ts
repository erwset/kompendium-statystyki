/**
 * Hasła słownika z lekcji 4.2 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'metoda środka kwadratu',
    pl: 'metoda środka kwadratu',
    en: 'middle-square method',
    definition: 'Najstarszy przepis na liczby pseudolosowe: podnieś stan do kwadratu, zapisz go podwójną liczbą cyfr i weź środkowe cyfry jako nowy stan.',
    lessons: ['4.2'],
  },
  {
    id: 'dobieg',
    pl: 'dobieg',
    en: 'tail',
    definition: 'Stany odwiedzone tylko raz, zanim ciąg wpadnie w pętlę.',
    lessons: ['4.2'],
  },
  {
    id: 'pętla',
    pl: 'pętla',
    en: 'cycle',
    definition: 'Kawałek ciągu, który powtarza się bez końca; jego długość to okres generatora.',
    lessons: ['4.2'],
  },
  {
    id: 'graf przejść',
    pl: 'graf przejść',
    en: 'functional graph',
    definition: 'Rysunek, na którym każdy stan ma strzałkę do stanu następnego; widać na nim, do której pętli spływa każde ziarno.',
    lessons: ['4.2'],
  },
];

export default entries;
