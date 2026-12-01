import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test Shapiro–Wilka',
    pl: 'test Shapiro–Wilka',
    en: 'Shapiro–Wilk test',
    definition: 'Test normalności sprawdzający, jak blisko prostej leżą punkty wykresu kwantyl–kwantyl względem rozkładu normalnego; miara W = 1 oznacza idealną prostą.',
    lessons: ['8.E4'],
    symbol: {
      tex: 'W = \\dfrac{\\left(\\sum_i a_i\\, x_{(i)}\\right)^2}{\\sum_i (x_i - \\bar{x})^2}',
      words: 'kwadrat sumy ważonej (wagi największe dla wartości skrajnych) podzielony przez sumę kwadratów odchyleń od średniej',
    },
  },
  {
    id: 'test Lillieforsa',
    pl: 'test Lillieforsa',
    en: 'Lilliefors test',
    definition: 'Test Kołmogorowa–Smirnowa dla normalności, gdy średnią i odchylenie liczymy z tych samych danych; ma ostrzejsze granice niż zwykły test Kołmogorowa–Smirnowa.',
    lessons: ['8.E4'],
  },
];

export default entries;
