/**
 * Lekcja 1.14 — hasła słownika wprowadzane w tej lekcji.
 * „efekt składu” ma też lekcja 2.5 — definicja przepisana co do znaku (przy scaleniu wygrywa pierwsza w spisie).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.14'];

const entries: GlossaryEntry[] = [
  {
    id: 'paradoks Simpsona',
    pl: 'paradoks Simpsona',
    en: 'Simpson’s paradox',
    definition: 'Sytuacja, w której zależność widoczna w każdej grupie osobno odwraca się albo znika po złożeniu grup razem, bo grupy mają różne udziały.',
    lessons: L,
  },
  {
    id: 'efekt składu',
    pl: 'efekt składu',
    en: 'composition effect',
    definition: 'Część zmiany ogólnej liczby (np. średniego czasu klatki albo odsetka awarii), która wynika tylko ze zmiany udziałów grup, a nie ze zmiany wartości wewnątrz grup.',
    lessons: L,
  },
  {
    id: 'warstwa',
    pl: 'warstwa',
    en: 'stratum',
    definition: 'Grupa przypadków, w której porównanie robimy osobno, np. sesje na jednej klasie sprzętu.',
    lessons: L,
  },
];

export default entries;
