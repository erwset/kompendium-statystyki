/**
 * Hasła słownika z lekcji 2.15 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 * Obciążenie doboru, reguła łańcuchowa, drzewo prawdopodobieństwa, co najmniej raz i niezależność są już w słowniku.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'kolizja',
    pl: 'kolizja',
    en: 'collision',
    definition: 'Dwa różne przypadki, które dostały tę samą wartość identyfikatora, ziarna albo skrótu.',
    lessons: ['2.15'],
  },
  {
    id: 'paradoks urodzin',
    pl: 'paradoks urodzin',
    en: 'birthday paradox',
    definition: 'Kolizja staje się prawdopodobna znacznie wcześniej, niż sugeruje intuicja, bo liczba par rośnie jak kwadrat liczby przypadków.',
    lessons: ['2.15'],
    symbol: { tex: '1 - e^{-n^2/(2N)}', words: 'przybliżona szansa kolizji: n przypadków, N możliwych wartości' },
  },
  {
    id: "zagadka Monty'ego Halla",
    pl: "zagadka Monty'ego Halla",
    en: 'Monty Hall problem',
    definition: 'Gdy ten, kto odsłania informację, wie, gdzie jest nagroda, odsłona zmienia szanse pozostałych możliwości.',
    lessons: ['2.15'],
  },
  {
    id: 'paradoks inspekcji',
    pl: 'paradoks inspekcji',
    en: 'inspection paradox',
    definition: 'Przypadek wybrany przez losową chwilę jest zwykle dłuższy niż typowy, bo długie przypadki zajmują więcej czasu.',
    lessons: ['2.15'],
    symbol: { tex: '\\frac{E[X^2]}{E[X]}', words: 'średnia długość przypadku złapanego w losowej chwili: średnia kwadratów / średnia' },
  },
  {
    id: 'paradoks Berksona',
    pl: 'paradoks Berksona',
    en: "Berkson's paradox",
    definition: 'Wybór przypadków według „jedno albo drugie” tworzy pozorną ujemną zależność między dwiema cechami.',
    lessons: ['2.15'],
    symbol: { tex: 'P(A \\mid A \\cup B)', words: 'szansa A wśród przypadków wybranych filtrem „A lub B”' },
  },
];

export default entries;
