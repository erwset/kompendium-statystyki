/**
 * Hasła słownika z lekcji 4.4 (scalane w src/content/glossary.ts). Terminy z lekcji 4.1–4.3 (okres, pętla,
 * stan generatora, ziarno…) są w ich słownikach — tu ich nie powtarzamy.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'liczba pierwsza',
    pl: 'liczba pierwsza',
    en: 'prime number',
    definition: 'Liczba większa od 1, która dzieli się bez reszty tylko przez 1 i przez samą siebie, np. 2, 3, 5, 7.',
    lessons: ['4.4'],
  },
  {
    id: 'generator liniowy kongruencyjny',
    pl: 'generator liniowy kongruencyjny',
    en: 'linear congruential generator',
    definition: 'Generator, którego przepis to „pomnóż stan, dodaj stałą, weź resztę z dzielenia przez zakres”.',
    lessons: ['4.4'],
    symbol: { tex: 'x_{n+1} = (a \\cdot x_n + c) \\bmod m', words: 'następny stan to a razy bieżący plus c, modulo m' },
  },
  {
    id: 'mnożnik',
    pl: 'mnożnik',
    en: 'multiplier',
    definition: 'Liczba, przez którą generator liniowy kongruencyjny mnoży stan.',
    lessons: ['4.4'],
    symbol: { tex: 'a', words: 'mnożnik' },
  },
  {
    id: 'przyrost',
    pl: 'przyrost',
    en: 'increment',
    definition: 'Stała, którą generator liniowy kongruencyjny dodaje po mnożeniu.',
    lessons: ['4.4'],
    symbol: { tex: 'c', words: 'przyrost' },
  },
  {
    id: 'zakres generatora',
    pl: 'zakres generatora',
    en: 'modulus',
    definition: 'Liczba możliwych stanów, przez którą generator liniowy kongruencyjny bierze resztę z dzielenia.',
    lessons: ['4.4'],
    symbol: { tex: 'm', words: 'zakres' },
  },
  {
    id: 'pełny okres',
    pl: 'pełny okres',
    en: 'full period',
    definition: 'Okres równy liczbie wszystkich możliwych stanów: każdy stan pada dokładnie raz na obieg.',
    lessons: ['4.4'],
  },
];

export default entries;
