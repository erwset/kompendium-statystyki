/**
 * Hasła słownika z lekcji 14.9 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.9'];

const entries: GlossaryEntry[] = [
  { id: 'wykres lejkowy', pl: 'wykres lejkowy', en: 'funnel plot', definition: 'Wykres wyników grup względem ich wielkości z granicami, w których powinny leżeć grupy różniące się tylko losowo; zwęża się w stronę dużych grup (to nie lejek konwersji).', lessons: L },
  {
    id: 'ściąganie do średniej', pl: 'ściąganie do średniej', en: 'shrinkage', definition: 'Przesunięcie wyniku grupy w stronę średniej wszystkich, tym mocniejsze, im mniej danych ma grupa.', lessons: L,
    symbol: { tex: 'B_j \\hat p_j + (1 - B_j)\\bar p', words: 'waga × wynik grupy + (1 − waga) × średnia wszystkich' },
  },
  { id: 'empiryczny Bayes', pl: 'empiryczny Bayes', en: 'empirical Bayes', definition: 'Przekonanie wstępne odczytane z wyników wszystkich grup, a potem użyte do poprawienia wyniku każdej z nich.', lessons: L },
];

export default entries;
