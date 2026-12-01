/**
 * Hasła słownika z lekcji 6.7: statystyka pozycyjna i przedział z pozycji (oba nowe — nie ma ich w innych słownikach).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'statystyka pozycyjna',
    pl: 'statystyka pozycyjna',
    en: 'order statistic',
    definition: 'Pomiar o danym numerze w szeregu posortowanym od najmniejszego, np. dziesiąty najmniejszy czas klatki w próbie.',
    lessons: ['6.7'],
    symbol: { tex: 'x_{(k)}', words: 'k-ty najmniejszy pomiar' },
  },
  {
    id: 'przedział z pozycji',
    pl: 'przedział z pozycji',
    en: 'distribution-free quantile interval',
    definition: 'Przedział ufności dla mediany lub percentyla, którego granicami są pomiary o numerach wyliczonych z rozkładu dwumianowego; nie wymaga żadnego założenia o kształcie danych.',
    lessons: ['6.7'],
    symbol: { tex: '[\\,x_{(l)},\\; x_{(u)}\\,]', words: 'od pomiaru nr l do pomiaru nr u' },
  },
];

export default entries;
