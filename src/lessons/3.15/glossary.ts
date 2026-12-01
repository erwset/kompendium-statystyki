/**
 * Hasła słownika wprowadzane przez lekcję 3.15 (scalane w src/content/glossary.ts): rozkład beta.
 * Pozostałe hasła tej lekcji mają definicje z wcześniejszych lekcji; tu dopisujemy tylko lekcję do ich list
 * (definicje identyczne co do znaku): aktualizacja przekonania (2.7), gęstość prawdopodobieństwa (2.11),
 * rozkład dwumianowy (3.2), rozkład jednostajny (3.8).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['3.15'];

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład beta',
    pl: 'rozkład beta',
    en: 'beta distribution',
    definition: 'Rozkład wielkości z przedziału od 0 do 1, najczęściej niepewności co do odsetka; przy płaskim starcie jego dwa parametry to liczba sukcesów powiększona o 1 i liczba porażek powiększona o 1.',
    lessons: L,
    symbol: { tex: 'p \\sim \\mathrm{Beta}(a, b)', words: 'odsetek p ma rozkład beta z parametrami a i b' },
  },
  {
    id: 'aktualizacja przekonania',
    pl: 'aktualizacja przekonania',
    en: 'belief update',
    definition: 'Przeliczenie szansy po nowej informacji: wynik poprzedniego rachunku staje się punktem wyjścia (częstością bazową) następnego.',
    lessons: L,
  },
  {
    id: 'gęstość prawdopodobieństwa',
    pl: 'gęstość prawdopodobieństwa',
    en: 'probability density',
    definition: 'Wysokość krzywej mówiąca, ile szansy przypada na jednostkę osi w danym miejscu (np. część klatek na 1 ms); szansę daje dopiero pole pod nią nad przedziałem.',
    lessons: L,
  },
  {
    id: 'rozkład dwumianowy',
    pl: 'rozkład dwumianowy',
    en: 'binomial distribution',
    definition: 'Rozkład liczby sukcesów w n niezależnych powtórzeniach o tej samej szansie p — na przykład liczby awarii w dziennej próbie sesji.',
    lessons: L,
  },
  {
    id: 'rozkład jednostajny',
    pl: 'rozkład jednostajny',
    en: 'uniform distribution',
    definition: 'Rozkład, w którym każda wartość z przedziału jest równie możliwa, więc szansa odcinka jest proporcjonalna do jego długości.',
    lessons: L,
  },
];

export default entries;
