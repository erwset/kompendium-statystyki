import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'eksperyment naturalny', pl: 'eksperyment naturalny', en: 'natural experiment',
    definition: 'Sytuacja, w której o tym, kto dostał zmianę, zdecydowało coś niezależnego od jednostek (błąd, awaria, kolejność), choć nikt nie planował eksperymentu.',
    lessons: ['11.16'],
  },
  {
    id: 'zmienna instrumentalna', pl: 'zmienna instrumentalna', en: 'instrumental variable',
    definition: 'Zmienna działająca jak los: zmienia szansę posiadania badanej cechy i wpływa na wynik tylko przez nią, więc pozwala policzyć efekt mimo ukrytej zmiennej zakłócającej.',
    lessons: ['11.16'],
    symbol: { tex: '\\hat\\beta_{IV} = \\frac{\\bar y_{Z=1} - \\bar y_{Z=0}}{\\bar x_{Z=1} - \\bar x_{Z=0}}', words: 'różnica średnich wyniku między grupami wyznaczonymi przez instrument, podzielona przez różnicę średnich cechy' },
  },
];
export default entries;
