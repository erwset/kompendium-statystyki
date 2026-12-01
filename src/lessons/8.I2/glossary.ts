import type { GlossaryEntry } from '../../engine/types';

// Hasła wprowadzane przez 8.I2.
const entries: GlossaryEntry[] = [
  {
    id: 'test log-rank',
    pl: 'test log-rank',
    en: 'log-rank test',
    definition: 'Test porównujący dwie krzywe przetrwania: w każdej chwili z odejściem zestawia odejścia w grupie z tymi, które należałyby się jej przy braku różnicy, i sumuje nadwyżkę.',
    lessons: ['8.I2'],
  },
  {
    id: 'proporcjonalne ryzyka',
    pl: 'proporcjonalne ryzyka',
    en: 'proportional hazards',
    definition: 'Założenie, że ryzyko odejścia w jednej grupie jest przez cały czas tą samą wielokrotnością ryzyka w drugiej, więc krzywe przetrwania się nie krzyżują.',
    lessons: ['8.I2'],
  },
];

export default entries;
