/**
 * Hasła słownika wprowadzane przez lekcję 3.14 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (rozkład wykładniczy, brak pamięci, rozkład geometryczny, rozkład gamma,
 * parametr kształtu, parametr skali, logarytm naturalny, mediana, mieszanka, prawdopodobieństwo warunkowe) mają już swoje hasła.
 * „Cenzurowanie” nazywa dopiero lekcja 5.12 — tu zjawisko jest opisane słowami.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład weibulla',
    pl: 'rozkład Weibulla',
    en: 'Weibull distribution',
    definition: 'Rozkład czasu do zdarzenia (odejścia, awarii), w którym ryzyko może z czasem maleć, stać albo rosnąć, zależnie od parametru kształtu.',
    lessons: ['3.14'],
    symbol: { tex: 'T \\sim \\mathrm{Weibull}(k, \\lambda)', words: 'czas T ma rozkład Weibulla z kształtem k i skalą lambda' },
  },
  {
    id: 'ryzyko chwilowe',
    pl: 'ryzyko chwilowe',
    en: 'hazard rate',
    definition: 'Szansa, że zdarzenie nastąpi w najbliższej chwili (np. dniu) u tych, którym jeszcze się nie przydarzyło.',
    lessons: ['3.14'],
    symbol: { tex: 'h(t)', words: 'ryzyko chwilowe w chwili t' },
  },
  {
    id: 'krzywa przetrwania',
    pl: 'krzywa przetrwania',
    en: 'survival curve',
    definition: 'Dla każdego czasu t odsetek tych, którzy jeszcze „trwają”, czyli nie odeszli i nie zepsuli się.',
    lessons: ['3.14'],
    symbol: { tex: 'S(t) = P(T > t)', words: 'szansa, że czas do zdarzenia T jest dłuższy niż t' },
  },
];

export default entries;
