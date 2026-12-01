/**
 * Hasła słownika wprowadzane przez lekcję 3.4 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (rozkład dwumianowy, liczba kombinacji, dopasowanie rozkładu)
 * mają już swoje hasła. Poprawka dla populacji skończonej należy do lekcji 5.3.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'losowanie bez zwracania',
    pl: 'losowanie bez zwracania',
    en: 'sampling without replacement',
    definition: 'Losowanie, w którym każdy element puli może trafić do próby najwyżej raz — wylosowany nie wraca do puli.',
    lessons: ['3.4'],
  },
  {
    id: 'losowanie ze zwracaniem',
    pl: 'losowanie ze zwracaniem',
    en: 'sampling with replacement',
    definition: 'Losowanie, w którym wylosowany element wraca do puli i może trafić do próby drugi raz.',
    lessons: ['3.4'],
  },
  {
    id: 'rozkład hipergeometryczny',
    pl: 'rozkład hipergeometryczny',
    en: 'hypergeometric distribution',
    definition: 'Rozkład liczby wyróżnionych elementów w próbie wylosowanej bez zwracania ze skończonej puli — na przykład liczby sesji z awarią wśród różnych sesji wybranych do przeglądu z jednego dnia.',
    lessons: ['3.4'],
    symbol: { tex: 'X \\sim \\mathrm{Hypergeom}(N, K, n)', words: 'X ma rozkład hipergeometryczny: pula N, w tym K wyróżnionych, próba n' },
  },
];

export default entries;
