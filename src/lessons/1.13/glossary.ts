/** Lekcja 1.13 — hasła słownika wprowadzane w tej lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.13'];

const entries: GlossaryEntry[] = [
  {
    id: 'średnia ważona',
    pl: 'średnia ważona',
    en: 'weighted mean',
    definition: 'Średnia, w której każda wartość liczy się tyle razy, ile wynosi jej waga: suma (waga × wartość) / suma wag.',
    lessons: L,
    symbol: { tex: '\\bar{x}_w = \\frac{\\sum w_i x_i}{\\sum w_i}', words: 'suma wag razy wartości przez sumę wag' },
  },
  {
    id: 'waga',
    pl: 'waga',
    en: 'weight',
    definition: 'Liczba mówiąca, jak mocno wartość wpływa na średnią, np. liczba próbek sesji.',
    lessons: L,
    symbol: { tex: 'w_i', words: 'waga wartości numer i' },
  },
  {
    id: 'średnia ze średnich',
    pl: 'średnia ze średnich',
    en: 'mean of means',
    definition: 'Zwykła średnia wyliczona z gotowych średnich grup, z równymi wagami dla grup bez względu na ich wielkość.',
    lessons: L,
  },
];

export default entries;
