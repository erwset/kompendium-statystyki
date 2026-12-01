import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test F dla dwóch wariancji',
    pl: 'test F dla dwóch wariancji',
    en: 'F-test for equality of variances',
    definition: 'Test równości rozrzutów dwóch grup: iloraz wariancji porównany z rozkładem F; poprawny tylko dla danych z rozkładu normalnego.',
    symbol: { tex: 'F = \\dfrac{s_B^2}{s_A^2}', words: 'F = wariancja grupy B / wariancja grupy A' },
    lessons: ['8.B14'],
  },
  {
    id: 'test Levene’a',
    pl: 'test Levene’a',
    en: "Levene's test",
    definition: 'Test równości rozrzutów: zamienia każdą wartość na odległość od średniej swojej grupy i sprawdza, czy średnie odległości się różnią.',
    symbol: { tex: 'Z_{ij} = \\left| Y_{ij} - \\bar{Y}_j \\right|', words: 'odległość sesji = wartość bezwzględna z (wartość sesji − średnia grupy)' },
    lessons: ['8.B14'],
  },
  {
    id: 'test Browna–Forsythe’a',
    pl: 'test Browna–Forsythe’a',
    en: 'Brown–Forsythe test',
    definition: 'Wersja testu Levene’a z odległościami od mediany grupy; odporna na skośność i długie ogony.',
    symbol: { tex: 'Z_{ij} = \\left| Y_{ij} - \\tilde{Y}_j \\right|', words: 'odległość sesji = wartość bezwzględna z (wartość sesji − mediana grupy)' },
    lessons: ['8.B14'],
  },
];

export default entries;
