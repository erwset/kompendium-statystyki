/**
 * Hasła słownika wprowadzane przez lekcję 3.5 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (tempo, czas obserwacji, wariancja, silnia, rozkład dwumianowy,
 * co najmniej raz, niezależność, dopasowanie rozkładu) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład poissona',
    pl: 'rozkład Poissona',
    en: 'Poisson distribution',
    definition: 'Rozkład liczby zdarzeń w oknie czasu lub przestrzeni, gdy zdarzenia padają niezależnie i ze stałym tempem; jedyny parametr to średnia (tempo × długość okna), a wariancja jest jej równa.',
    lessons: ['3.5'],
    symbol: { tex: 'X \\sim \\mathrm{Pois}(\\lambda)', words: 'X ma rozkład Poissona ze średnią lambda' },
  },
  {
    id: 'wskaźnik rozproszenia',
    pl: 'wskaźnik rozproszenia',
    en: 'index of dispersion',
    definition: 'Wariancja liczby zdarzeń w oknie podzielona przez średnią; dla rozkładu Poissona wychodzi około 1.',
    lessons: ['3.5'],
    symbol: { tex: 'D = s^2 / \\bar{x}', words: 'wariancja z danych podzielona przez średnią z danych' },
  },
  {
    id: 'nadmierna zmienność',
    pl: 'nadmierna zmienność',
    en: 'overdispersion',
    definition: 'Zliczenia rozrzucone bardziej, niż pozwala rozkład Poissona: wskaźnik rozproszenia wyraźnie powyżej 1, na przykład przy zdarzeniach w seriach albo przy tempie zmiennym w czasie.',
    lessons: ['3.5'],
  },
];

export default entries;
