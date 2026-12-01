/**
 * Hasła słownika z lekcji 2.5 (scalane w src/content/glossary.ts). Tylko terminy, które ta lekcja wprowadza.
 * „Średnia ważona” wprowadza lekcja 1.13 — tu jej nie definiujemy.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'prawdopodobieństwo całkowite',
    pl: 'prawdopodobieństwo całkowite',
    en: 'law of total probability',
    definition: 'Ogólna szansa zdarzenia to suma „udział grupy × szansa zdarzenia w tej grupie” po wszystkich grupach, które razem obejmują każdy przypadek dokładnie raz.',
    lessons: ['2.5'],
    symbol: { tex: 'P(A) = \\sum_i P(A \\mid B_i)\\,P(B_i)', words: 'szansa A = suma po grupach i: szansa A w grupie i razy udział grupy i' },
  },
  {
    id: 'podział na grupy',
    pl: 'podział na grupy',
    en: 'partition',
    definition: 'Grupy, do których każdy przypadek należy dokładnie raz: nikt nie zostaje poza grupami i nikt nie jest w dwóch naraz, więc udziały grup sumują się do 1.',
    lessons: ['2.5'],
  },
  {
    id: 'efekt składu',
    pl: 'efekt składu',
    en: 'composition effect',
    definition: 'Część zmiany ogólnej liczby (np. średniego czasu klatki albo odsetka awarii), która wynika tylko ze zmiany udziałów grup, a nie ze zmiany wartości wewnątrz grup.',
    lessons: ['2.5'],
  },
];

export default entries;
