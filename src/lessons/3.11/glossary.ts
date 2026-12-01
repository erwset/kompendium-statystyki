/**
 * Hasła słownika wprowadzane przez lekcję 3.11 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (tempo, proces Poissona, rozkład Poissona, rozkład wykładniczy,
 * wariancja sumy, rozkład ujemny dwumianowy) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład erlanga',
    pl: 'rozkład Erlanga',
    en: 'Erlang distribution',
    definition: 'Rozkład czasu do k-tego zdarzenia, gdy zdarzenia przychodzą niezależnie ze stałym tempem; średnia to k / tempo, a odchylenie to (pierwiastek z k) / tempo.',
    lessons: ['3.11'],
    symbol: { tex: 'T \\sim \\mathrm{Erlang}(k, \\lambda)', words: 'czas T do k-tego zdarzenia przy tempie lambda' },
  },
  {
    id: 'rozkład gamma',
    pl: 'rozkład gamma',
    en: 'gamma distribution',
    definition: 'Uogólnienie rozkładu Erlanga, w którym liczba etapów (kształt) może być niecałkowita; średnia to kształt × skala, a odchylenie to (pierwiastek z kształtu) × skala.',
    lessons: ['3.11'],
    symbol: { tex: 'T \\sim \\mathrm{Gamma}(k, \\theta)', words: 'czas T ma rozkład gamma z kształtem k i skalą theta' },
  },
  {
    id: 'parametr kształtu',
    pl: 'parametr kształtu',
    en: 'shape parameter',
    definition: 'Liczba, która zmienia sam wygląd krzywej rozkładu (szczyt w zerze, garb, prawie dzwon); w rozkładzie gamma odpowiada liczbie etapów, w rozkładzie Pareto to wykładnik ogona.',
    lessons: ['3.11'],
    symbol: { tex: 'k', words: 'kształt' },
  },
  {
    id: 'parametr skali',
    pl: 'parametr skali',
    en: 'scale parameter',
    definition: 'Liczba, która tylko rozciąga krzywą wzdłuż osi, nie zmieniając jej wyglądu; w rozkładzie gamma to średni czas jednego etapu, czyli 1 / tempo, w innych rozkładach np. minimum (Pareto) albo mediana (Weibull).',
    lessons: ['3.11'],
    symbol: { tex: '\\theta', words: 'skala (theta)' },
  },
];

export default entries;
