/**
 * Hasła słownika wprowadzane przez lekcję 3.3 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (sukces, percentyl, mediana, długi ogon, złudzenie gracza) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład geometryczny',
    pl: 'rozkład geometryczny',
    en: 'geometric distribution',
    definition: 'Rozkład liczby powtórzeń do pierwszego sukcesu włącznie, gdy każde powtórzenie ma tę samą szansę sukcesu p — na przykład liczba sesji do pierwszego błędu.',
    lessons: ['3.3'],
    symbol: { tex: 'N \\sim \\mathrm{Geom}(p)', words: 'N ma rozkład geometryczny z szansą sukcesu p' },
  },
  {
    id: 'rozkład ujemny dwumianowy',
    pl: 'rozkład ujemny dwumianowy',
    en: 'negative binomial distribution',
    definition: 'Rozkład liczby powtórzeń do k-tego sukcesu (suma k czekań geometrycznych); w lekcji 3.5 ten sam rozkład posłuży też za model zliczeń bardziej rozrzuconych niż rozkład Poissona.',
    lessons: ['3.3'],
    symbol: { tex: 'N_k \\sim \\mathrm{NegBin}(k, p)', words: 'N_k ma rozkład ujemny dwumianowy: k sukcesów, szansa sukcesu p' },
  },
];

export default entries;
