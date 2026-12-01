import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'powtarzane pomiary',
    pl: 'powtarzane pomiary',
    en: 'repeated measures',
    definition: 'Te same jednostki (testerzy, strefy) zmierzone w więcej niż dwóch warunkach, na przykład na trzech buildach.',
    lessons: ['8.D6'],
  },
  {
    id: 'analiza wariancji z powtarzanymi pomiarami',
    pl: 'analiza wariancji z powtarzanymi pomiarami',
    en: 'repeated-measures ANOVA',
    definition: 'Analiza wariancji, która wycina rozrzut między jednostkami i porównuje różnice warunków z niezgodnością reakcji jednostek na te warunki.',
    lessons: ['8.D6'],
    symbol: { tex: 'F = \\frac{SS_C / (k-1)}{SS_E / ((k-1)(n-1))}', words: 'SS_C — suma kwadratów warunków, SS_E — reszta, k — liczba warunków, n — liczba jednostek' },
  },
  {
    id: 'test Friedmana',
    pl: 'test Friedmana',
    en: 'Friedman test',
    definition: 'Test dla powtarzanych pomiarów na rangach liczonych osobno w każdej jednostce, odporny na pojedyncze skrajne pomiary.',
    lessons: ['8.D6'],
    symbol: { tex: 'Q = \\frac{12}{nk(k+1)} \\sum_j R_j^2 - 3n(k+1)', words: 'R_j — suma rang warunku j, n — liczba jednostek, k — liczba warunków' },
  },
  {
    id: 'sferyczność',
    pl: 'sferyczność',
    en: 'sphericity',
    definition: 'Założenie, że różnice między każdą parą warunków mają podobny rozrzut; przy jego złamaniu analiza wariancji z powtarzanymi pomiarami alarmuje za często.',
    lessons: ['8.D6'],
  },
];

export default entries;
