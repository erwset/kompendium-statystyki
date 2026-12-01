import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'iloraz temp',
    pl: 'iloraz temp',
    en: 'rate ratio',
    definition: 'Tempo zdarzeń w jednej grupie podzielone przez tempo w drugiej; mówi, ile razy częściej coś się zdarza na jednostkę czasu obserwacji.',
    lessons: ['8.B13'],
    symbol: { tex: '\\mathrm{IRR} = \\dfrac{k_2 / T_2}{k_1 / T_1}', words: 'tempo po (liczba zdarzeń k₂ podzielona przez czas obserwacji T₂) podzielone przez tempo przed (k₁ przez T₁)' },
  },
  {
    id: 'test ilorazu temp poissona',
    pl: 'test ilorazu temp Poissona',
    en: 'Poisson rate ratio test',
    definition: 'Test, czy dwa tempa zdarzeń są równe przy różnym czasie obserwacji: przy ustalonej łącznej liczbie zdarzeń sprawdza, czy ich podział między okresy pasuje do podziału czasu (rozkład dwumianowy).',
    lessons: ['8.B13'],
  },
];

export default entries;
