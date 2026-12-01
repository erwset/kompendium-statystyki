/**
 * Hasła słownika z lekcji 14.15 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.15'];

const entries: GlossaryEntry[] = [
  { id: 'drzewo decyzyjne', pl: 'drzewo decyzyjne', en: 'decision tree', definition: 'Model, który dzieli graczy kolejnymi pytaniami tak/nie i w każdym liściu podaje odsetek odchodzących.', lessons: L },
  {
    id: 'nieczystość giniego', pl: 'nieczystość Giniego', en: 'Gini impurity', definition: 'Jeden minus suma kwadratów udziałów klas w grupie; zero dla grupy jednolitej, 0,5 dla grupy pół na pół.', lessons: L,
    symbol: { tex: 'G = 1 - \\sum_k p_k^2', words: '1 − suma po klasach (udział klasy razy on sam)' },
  },
  { id: 'liść', pl: 'liść', en: 'leaf', definition: 'Końcowy węzeł drzewa, w którym już nie dzielimy grupy i podajemy odpowiedź.', lessons: L },
  { id: 'las losowy', pl: 'las losowy', en: 'random forest', definition: 'Średnia z wielu drzew uczonych na próbach bootstrapowych graczy i na losowych podzbiorach cech.', lessons: L },
  { id: 'ważność cechy', pl: 'ważność cechy', en: 'feature importance', definition: 'Jaką część całkowitego spadku nieczystości dały podziały na danej cesze; opis drzewa, a nie wpływ cechy na świat.', lessons: L },
  { id: 'ważność permutacyjna', pl: 'ważność permutacyjna', en: 'permutation importance', definition: 'O ile pogarsza się model na danych testowych, gdy przetasujemy wartości jednej cechy.', lessons: L },
];

export default entries;
