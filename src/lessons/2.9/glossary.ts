/**
 * Hasła słownika z lekcji 2.9 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 * Lekcja wprowadza trzy hasła; „średnia”, „dominanta” i „częstość” są w słowniku z wcześniejszych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['2.9'];

const entries: GlossaryEntry[] = [
  {
    id: 'zmienna losowa',
    pl: 'zmienna losowa',
    en: 'random variable',
    definition: 'Liczba, którą los przypisuje każdemu przypadkowi, na przykład liczba błędów w sesji; jej wartość poznajemy dopiero po sesji.',
    lessons: L,
    symbol: { tex: 'X', words: 'zmienna losowa, np. liczba błędów w sesji' },
  },
  {
    id: 'rozkład prawdopodobieństwa',
    pl: 'rozkład prawdopodobieństwa',
    en: 'probability distribution',
    definition: 'Tabela (albo wykres) mówiąca, z jaką szansą zmienna losowa przyjmuje każdą wartość; szanse sumują się do 1.',
    lessons: L,
    symbol: { tex: 'P(X = x)', words: 'szansa, że zmienna X wyniesie x' },
  },
  {
    id: 'wartość oczekiwana',
    pl: 'wartość oczekiwana',
    en: 'expected value',
    definition: 'Średnia wartość zmiennej losowej na dłuższą metę: suma „wartość × szansa” po wszystkich wartościach, czyli punkt równowagi belki, na której stoją masy-szanse.',
    lessons: L,
    symbol: { tex: 'E[X] = \\sum_x x \\cdot P(X = x)', words: 'wartość oczekiwana X = suma po wszystkich x: x razy szansa x' },
  },
];

export default entries;
