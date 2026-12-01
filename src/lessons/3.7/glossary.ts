/**
 * Hasła słownika wprowadzane przez lekcję 3.7 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (rozkład dwumianowy, korelacja, kowariancja, wariancja, silnia,
 * liczba kombinacji) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład kategoryczny',
    pl: 'rozkład kategoryczny',
    en: 'categorical distribution',
    definition: 'Rozkład jednego losowania z kilku kategorii o ustalonych szansach, np. strefy startu jednego awatara; rozkład zero-jedynkowy to jego przypadek z dwiema kategoriami.',
    lessons: ['3.7'],
  },
  {
    id: 'rozkład wielomianowy',
    pl: 'rozkład wielomianowy',
    en: 'multinomial distribution',
    definition: 'Rozkład liczb trafień w każdej kategorii po n niezależnych losowaniach o stałych szansach; każda liczba osobno jest dwumianowa, a razem sumują się do n, więc są ujemnie powiązane.',
    lessons: ['3.7'],
    symbol: { tex: '(X_1,\\dots,X_k) \\sim \\mathrm{Mult}(n;\\, p_1,\\dots,p_k)', words: 'liczby w k kategoriach po n losowaniach z szansami p₁…p_k' },
  },
];

export default entries;
