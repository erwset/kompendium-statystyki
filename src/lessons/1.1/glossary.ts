/**
 * Hasła słownika z lekcji 1.1 (scalane w src/content/glossary.ts): odchylenie od średniej, średnia bieżąca,
 * wartość odstająca. „Średnia bieżąca” ma już hasło w lekcji 2.14 — tu ta sama definicja co do znaku
 * (przy scalaniu wygrywa pierwsza, a 1.1 stoi w spisie wcześniej). Reguły wykrywania wartości odstających: lekcja 1.6.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.1'];

const entries: GlossaryEntry[] = [
  {
    id: 'odchylenie od średniej',
    pl: 'odchylenie od średniej',
    en: 'deviation from the mean',
    definition: 'O ile wartość jest większa (plus) albo mniejsza (minus) od średniej; odchylenia wszystkich wartości sumują się do zera.',
    lessons: L,
    symbol: { tex: 'x_i - \\bar{x}', words: 'wartość numer i minus średnia' },
  },
  {
    id: 'średnia bieżąca',
    pl: 'średnia bieżąca',
    en: 'running mean',
    definition: 'Średnia ze wszystkich pomiarów zebranych do danej chwili, poprawiana po każdym kolejnym pomiarze bez liczenia sumy od nowa.',
    lessons: L,
    symbol: { tex: '\\bar{X}_n = \\frac{X_1 + \\dots + X_n}{n}', words: 'średnia z pierwszych n pomiarów' },
  },
  {
    id: 'wartość odstająca',
    pl: 'wartość odstająca',
    en: 'outlier',
    definition: 'Wartość leżąca daleko od pozostałych, np. jedna sesja trwająca dwie godziny wśród sesji kilkunastominutowych (reguły wykrywania: lekcja 1.6).',
    lessons: L,
  },
];

export default entries;
