import type { GlossaryEntry } from '../../engine/types';

const L = ['8.A4'];

const entries: GlossaryEntry[] = [
  {
    id: 'test Wilcoxona rangowanych znaków',
    pl: 'test Wilcoxona rangowanych znaków',
    en: 'Wilcoxon signed-rank test',
    definition: 'Test położenia jednej próby względem wartości odniesienia: odległości od niej zamienia na rangi, dopisuje znaki i porównuje sumę rang jednego znaku z rozkładem wszystkich układów znaków; zakłada symetrię odchyleń.',
    lessons: L,
  },
  {
    id: 'ranga ze znakiem',
    pl: 'ranga ze znakiem',
    en: 'signed rank',
    definition: 'Miejsce odległości od wartości odniesienia w szeregu, z kierunkiem „+” albo „−”.',
    lessons: L,
  },
  {
    id: 'pseudomediana',
    pl: 'pseudomediana',
    en: 'pseudomedian',
    definition: 'Mediana średnich ze wszystkich par wartości; środek, o który pyta test Wilcoxona, a przy danych symetrycznych równa medianie.',
    lessons: L,
  },
];

export default entries;
