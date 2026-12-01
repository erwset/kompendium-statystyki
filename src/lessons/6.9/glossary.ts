/**
 * Hasła słownika z lekcji 6.9: dwa warianty bootstrapu dla danych zależnych.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'bootstrap grupowy',
    pl: 'bootstrap grupowy',
    en: 'cluster bootstrap',
    definition: 'Bootstrap, w którym losuje się ze zwracaniem całe grupy (sesje, użytkowników) razem ze wszystkimi ich wierszami.',
    lessons: ['6.9'],
  },
  {
    id: 'bootstrap blokowy',
    pl: 'bootstrap blokowy',
    en: 'block bootstrap',
    definition: 'Bootstrap dla szeregu w czasie: losuje się kawałki kolejnych pomiarów i skleja je w nowy szereg, żeby zachować podobieństwo sąsiednich pomiarów.',
    lessons: ['6.9'],
  },
];

export default entries;
