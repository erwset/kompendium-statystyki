import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'mapa udziałów',
    pl: 'mapa udziałów',
    en: 'normalized density map',
    definition: 'Dla każdej strefy albo komórki: jaka część czasu grupy przypada właśnie na nią, dzięki czemu mapy różnych grup dają się porównać.',
    lessons: ['8.H6'],
  },
  {
    id: 'przesunięty ruch',
    pl: 'przesunięty ruch',
    en: 'total variation distance',
    definition: 'Połowa sumy różnic udziałów dwóch map, czyli jaki procent czasu trzeba by przestawić między komórkami, żeby jedna mapa stała się drugą.',
    lessons: ['8.H6'],
    symbol: { tex: 'TV = \\tfrac{1}{2} \\sum_k \\lvert p_k - q_k \\rvert', words: 'p_k, q_k — udziały komórki k w dwóch mapach' },
  },
  {
    id: 'poprawka maksimum',
    pl: 'poprawka maksimum',
    en: 'max-statistic correction',
    definition: 'Każdą komórkę porównujemy z największą różnicą na całej mapie z każdego tasowania, co chroni całą mapę naraz przed fałszywymi alarmami.',
    lessons: ['8.H6'],
  },
  {
    id: 'poprawka skupiskowa',
    pl: 'poprawka skupiskowa',
    en: 'cluster-based correction',
    definition: 'Sąsiednie komórki ze zmianą ponad progiem łączymy w skupiska i porównujemy ich masę z największą masą skupiska z każdego tasowania.',
    lessons: ['8.H6'],
  },
  {
    id: 'masa skupiska',
    pl: 'masa skupiska',
    en: 'cluster mass',
    definition: 'Suma zmian (bez znaku) we wszystkich komórkach jednego skupiska.',
    lessons: ['8.H6'],
  },
];

export default entries;
