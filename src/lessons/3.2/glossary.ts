/**
 * Hasła słownika wprowadzane przez lekcję 3.2 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (rozkład zero-jedynkowy, sukces, parametr, liczba kombinacji,
 * wariancja sumy, wartość oczekiwana, skośność, dopasowanie rozkładu) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład dwumianowy',
    pl: 'rozkład dwumianowy',
    en: 'binomial distribution',
    definition: 'Rozkład liczby sukcesów w n niezależnych powtórzeniach o tej samej szansie p — na przykład liczby awarii w dziennej próbie sesji.',
    lessons: ['3.2'],
    symbol: { tex: 'X \\sim \\mathrm{Bin}(n, p)', words: 'X ma rozkład dwumianowy z parametrami n i p' },
  },
];

export default entries;
