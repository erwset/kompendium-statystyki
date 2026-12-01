import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test Kruskala–Wallisa',
    pl: 'test Kruskala–Wallisa',
    en: 'Kruskal–Wallis test',
    definition: 'Analiza wariancji policzona na rangach wszystkich wartości: sprawdza, czy wartości którejś grupy są zwykle większe lub mniejsze niż reszty, i nie daje się pojedynczym skrajnym wartościom.',
    lessons: ['8.D3'],
    symbol: { tex: 'H = \\frac{12}{N(N+1)} \\sum_j \\frac{R_j^2}{n_j} - 3(N+1)', words: 'H bez remisów: Rⱼ — suma rang grupy j, nⱼ — jej liczebność, N — liczba wszystkich wartości' },
  },
  {
    id: 'epsilon kwadrat',
    pl: 'epsilon kwadrat',
    en: 'epsilon squared',
    definition: 'Wielkość efektu dla testu Kruskala–Wallisa: udział rozrzutu rang przypadający na różnice między grupami, czyli H podzielone przez (liczba wartości − 1).',
    lessons: ['8.D3'],
    symbol: { tex: '\\varepsilon^2 = \\frac{H}{N - 1}', words: 'ε² — epsilon kwadrat, N — liczba wszystkich wartości' },
  },
];

export default entries;
