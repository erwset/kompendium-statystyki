/**
 * Hasła słownika wprowadzane przez lekcję 3.10 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (tempo, proces Poissona, rozkład Poissona, rozkład geometryczny,
 * odchylenie standardowe, mediana, skala logarytmiczna, złudzenie gracza) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład wykładniczy',
    pl: 'rozkład wykładniczy',
    en: 'exponential distribution',
    definition: 'Rozkład czasu do następnego zdarzenia, gdy zdarzenia przychodzą niezależnie ze stałym tempem; średnia to 1 / tempo, odchylenie równa się średniej, a szansa czekania dłużej niż t to e do potęgi (−t / średnia).',
    lessons: ['3.10'],
    symbol: { tex: 'T \\sim \\mathrm{Exp}(\\lambda)', words: 'czas T ma rozkład wykładniczy z tempem lambda' },
  },
  {
    id: 'brak pamięci',
    pl: 'brak pamięci',
    en: 'memorylessness',
    definition: 'Własność czekania, w którym dotychczasowe czekanie nie zmienia szansy na zdarzenie w najbliższej chwili ani średniego dalszego czekania; z rozkładów ciągłych ma ją tylko rozkład wykładniczy.',
    lessons: ['3.10'],
    symbol: { tex: 'P(T > s + t \\mid T > s) = P(T > t)', words: 'szansa czekania jeszcze t, gdy już czekaliśmy s, równa się szansie czekania t od początku' },
  },
];

export default entries;
