/**
 * Hasła słownika wprowadzane przez lekcję 3.12 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (rozkład normalny, reguła 68–95–99,7, skala logarytmiczna, długi ogon,
 * średnia geometryczna, wynik z, mediana, wykres kwantyl–kwantyl, rozkład prawoskośny) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład logarytmiczno-normalny',
    pl: 'rozkład logarytmiczno-normalny',
    en: 'log-normal distribution',
    definition: 'Rozkład dodatniej wielkości, której logarytm ma rozkład normalny; powstaje, gdy wynik jest iloczynem wielu niezależnych mnożników.',
    lessons: ['3.12'],
    symbol: { tex: 'X \\sim \\mathrm{LogN}(\\mu, \\sigma^2)', words: 'ln X ma rozkład normalny ze średnią μ (ln mediany) i odchyleniem σ' },
  },
  {
    id: 'logarytm naturalny',
    pl: 'logarytm naturalny',
    en: 'natural logarithm',
    definition: 'Potęga, do której trzeba podnieść liczbę e ≈ 2,718, żeby otrzymać daną liczbę; zamienia mnożenie w dodawanie.',
    lessons: ['3.12'],
    symbol: { tex: '\\ln x', words: 'logarytm naturalny z x' },
  },
  {
    id: 'odchylenie w skali logarytmicznej',
    pl: 'odchylenie w skali logarytmicznej',
    en: 'log-scale standard deviation',
    definition: 'Odchylenie standardowe logarytmów danych (σ); mówi, ile razy (e^σ) typowa wartość różni się od mediany.',
    lessons: ['3.12'],
    symbol: { tex: '\\sigma', words: 'sigma: odchylenie logarytmów' },
  },
];

export default entries;
