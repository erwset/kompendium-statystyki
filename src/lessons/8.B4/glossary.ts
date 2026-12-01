import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test t Studenta',
    pl: 'test t Studenta',
    en: "Student's t-test",
    definition: 'Test t dla dwóch niezależnych grup, który szacuje jeden wspólny rozrzut z obu grup (wariancję łączną); zakłada równe rozrzuty, a przy nierównych grupach i różnych rozrzutach myli się.',
    lessons: ['8.B4'],
  },
  {
    id: 'wariancja łączna',
    pl: 'wariancja łączna',
    en: 'pooled variance',
    definition: 'Średnia wariancji grup ważona ich liczbą stopni swobody (liczba sesji minus 1); szacunek wspólnego rozrzutu, gdy wolno założyć, że jest jeden.',
    symbol: { tex: 's_p^2 = \\dfrac{(n_1-1)s_1^2 + (n_2-1)s_2^2}{n_1+n_2-2}', words: 'wariancja łączna = suma (liczba sesji − 1) × wariancja grupy / (suma liczebności − 2)' },
    lessons: ['8.B4'],
  },
];

export default entries;
