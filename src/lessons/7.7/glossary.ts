/**
 * Lekcja 7.7 — hasła słownika: analiza mocy, najmniejszy wykrywalny efekt, moc po fakcie.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'analiza mocy',
    pl: 'analiza mocy',
    en: 'power analysis',
    definition: 'Policzenie przed badaniem, ile danych trzeba zebrać, żeby wykryć efekt danej wielkości z zadaną mocą.',
    lessons: ['7.7'],
  },
  {
    id: 'najmniejszy wykrywalny efekt',
    pl: 'najmniejszy wykrywalny efekt',
    en: 'minimum detectable effect',
    definition: 'Najmniejsza zmiana, którą badanie o danej liczbie obserwacji wykryje z zadaną mocą, zwykle 80%.',
    lessons: ['7.7'],
    symbol: { tex: '\\mathrm{MDE}', words: 'najmniejszy wykrywalny efekt' },
  },
  {
    id: 'moc po fakcie',
    pl: 'moc po fakcie',
    en: 'post-hoc power',
    definition: 'Moc policzona z efektu, który wyszedł w danych; to tylko inny zapis wartości p.',
    lessons: ['7.7'],
  },
];

export default entries;
