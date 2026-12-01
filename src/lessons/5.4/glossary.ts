/**
 * Hasła słownika wprowadzane przez lekcję 5.4 (scalane w src/content/glossary.ts).
 * „Okres” ma już hasło z lekcji 4.1 w innym znaczeniu (okres generatora) — tu nie linkujemy go i nie definiujemy.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'próbkowanie systematyczne',
    pl: 'próbkowanie systematyczne',
    en: 'systematic sampling',
    definition: 'Wybór co k-tego elementu listy, zaczynając od losowo wybranego miejsca — np. co 30. klatka od klatki wylosowanej z 1…30.',
    lessons: ['5.4'],
  },
  {
    id: 'krok losowania',
    pl: 'krok losowania',
    en: 'sampling interval',
    definition: 'Co który element bierzemy do próby przy próbkowaniu systematycznym, np. co 30. klatkę; zwykle liczba elementów / liczebność próby.',
    lessons: ['5.4'],
    symbol: { tex: 'k = N / n', words: 'krok = liczba elementów / liczebność próby' },
  },
  {
    id: 'losowy start',
    pl: 'losowy start',
    en: 'random start',
    definition: 'Wylosowany numer pierwszego wybranego elementu przy próbkowaniu systematycznym, od 1 do kroku; on jeden wyznacza całą próbę.',
    lessons: ['5.4'],
  },
];

export default entries;
