import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test Grubbsa',
    pl: 'test Grubbsa',
    en: 'Grubbs test',
    definition: 'Test, czy najbardziej skrajna wartość zbioru leży dalej od średniej (liczone w odchyleniach), niż zwykle leży największa z tylu samo wartości wylosowanych z rozkładu normalnego; zakłada kształt dzwonu i najwyżej jedną podejrzaną.',
    lessons: ['8.J1'],
    symbol: { tex: 'G = \\max_i |x_i - \\bar{x}| / s', words: 'G = największa odległość od średniej / odchylenie (dzielnik: liczba wartości − 1)' },
  },
];

export default entries;
