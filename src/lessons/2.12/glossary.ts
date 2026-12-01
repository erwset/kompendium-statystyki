/**
 * Hasła słownika z lekcji 2.12 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'prawdopodobieństwo geometryczne',
    pl: 'prawdopodobieństwo geometryczne',
    en: 'geometric probability',
    definition: 'Szansa trafienia losowego punktu w obszar, liczona jako stosunek objętości (albo pól, długości): objętość obszaru / objętość całości.',
    lessons: ['2.12'],
    symbol: { tex: 'P(X \\in A) = \\frac{|A|}{|\\Omega|}', words: 'szansa, że punkt X leży w A = objętość A / objętość całości' },
  },
  {
    id: 'metoda monte carlo',
    pl: 'metoda Monte Carlo',
    en: 'Monte Carlo method',
    definition: 'Szacowanie liczby (np. objętości) przez losowanie wielu punktów i liczenie, jaka ich część spełnia warunek.',
    lessons: ['2.12'],
  },
  {
    id: 'punkt jednostajnie losowy',
    pl: 'punkt jednostajnie losowy',
    en: 'uniformly random point',
    definition: 'Punkt losowany tak, że każdy fragment przestrzeni o tej samej objętości ma tę samą szansę go dostać.',
    lessons: ['2.12'],
  },
];

export default entries;
