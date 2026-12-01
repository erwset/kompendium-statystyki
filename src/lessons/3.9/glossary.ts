/**
 * Hasła słownika wprowadzane przez lekcję 3.9 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (rozkład jednostajny, odchylenie standardowe, gęstość prawdopodobieństwa,
 * parametr, wynik z, mediana, percentyl, wykres kwantyl–kwantyl, długi ogon, mieszanka) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład normalny',
    pl: 'rozkład normalny',
    en: 'normal (Gaussian) distribution',
    definition: 'Symetryczny „dzwon” opisany średnią i odchyleniem, który powstaje, gdy wynik jest sumą wielu drobnych, niezależnych wpływów.',
    lessons: ['3.9'],
    symbol: { tex: 'X \\sim N(\\mu, \\sigma^2)', words: 'X ma rozkład normalny o średniej μ i odchyleniu σ' },
  },
  {
    id: 'reguła 68–95–99,7',
    pl: 'reguła 68–95–99,7',
    en: 'empirical rule',
    definition: 'W rozkładzie normalnym w odległości 1, 2 i 3 odchyleń od średniej leży odpowiednio około 68%, 95% i 99,7% wartości.',
    lessons: ['3.9'],
  },
];

export default entries;
