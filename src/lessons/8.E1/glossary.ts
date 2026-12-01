import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test chi-kwadrat zgodności',
    pl: 'test chi-kwadrat zgodności',
    en: 'chi-squared goodness-of-fit test',
    definition: 'Test, czy liczebności w kategoriach pasują do udziałów zakładanych z góry: statystykę chi-kwadrat zgodności porównuje z rozkładem chi-kwadrat o (kategorie − 1 − parametry policzone z danych) stopniach swobody.',
    lessons: ['8.E1'],
  },
  {
    id: 'w cohena',
    pl: 'w Cohena',
    en: "Cohen's w",
    definition: 'Wielkość niezgodności liczebności z zakładanymi udziałami, niezależna od liczby danych: pierwiastek z chi-kwadrat podzielonego przez liczbę obserwacji.',
    lessons: ['8.E1'],
    symbol: { tex: 'w', words: 'w Cohena' },
  },
];

export default entries;
