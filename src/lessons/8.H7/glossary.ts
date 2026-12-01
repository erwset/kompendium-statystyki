import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'T² Hotellinga',
    pl: 'T² Hotellinga',
    en: "Hotelling's T²",
    definition: 'Test, czy środki dwóch chmur punktów się różnią, z odległością liczoną w rozrzutach i pochyleniu chmur (wielowymiarowy odpowiednik testu t).',
    lessons: ['8.H7'],
    symbol: { tex: 'T^2 = \\dfrac{n_1 n_2}{n_1 + n_2}\\, \\mathbf{d}^\\top S^{-1} \\mathbf{d}', words: 'liczba przed × liczba po / liczba razem × kwadrat odległości Mahalanobisa' },
  },
  {
    id: 'odległość energetyczna',
    pl: 'odległość energetyczna',
    en: 'energy distance',
    definition: 'O ile punkty z dwóch chmur są średnio dalej od siebie niż punkty wewnątrz każdej chmury; zero tylko przy identycznych chmurach, więc wykrywa każdą różnicę.',
    lessons: ['8.H7'],
  },
];

export default entries;
