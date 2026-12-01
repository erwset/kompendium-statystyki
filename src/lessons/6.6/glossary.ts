/**
 * Hasła słownika z lekcji 6.6. „Czas obserwacji” wprowadziła już lekcja 1.12 — tu tylko używany.
 * „Rozkład t” należy do lekcji 3.16 (jeszcze niezbudowanej) — lekcja pisze o nim bez odnośnika.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'przedział naiwny',
    pl: 'przedział naiwny',
    en: 'Wald interval',
    definition: 'Przedział „oszacowanie ± 1,96 × błąd standardowy policzony z oszacowania”; zawodzi przy małych próbach i rzadkich zdarzeniach, bo wtedy obejmuje prawdę rzadziej, niż obiecuje.',
    lessons: ['6.6'],
    symbol: { tex: '\\hat{p} \\pm z \\sqrt{\\hat{p}(1-\\hat{p})/n}', words: 'odsetek w próbie plus minus mnożnik razy błąd standardowy liczony z tego odsetka' },
  },
  {
    id: 'przedział wilsona',
    pl: 'przedział Wilsona',
    en: 'Wilson score interval',
    definition: 'Przedział dla odsetka zbudowany z pytania, które prawdziwe odsetki dobrze tłumaczą wynik; nie wychodzi poza 0–100% i przy rzadkich zdarzeniach obejmuje prawdę dużo częściej niż przedział naiwny.',
    lessons: ['6.6'],
  },
  {
    id: 'błąd standardowy różnicy',
    pl: 'błąd standardowy różnicy',
    en: 'standard error of the difference',
    definition: 'Typowa odległość różnicy dwóch oszacowań od prawdziwej różnicy; dla niezależnych grup to pierwiastek z sumy kwadratów ich błędów standardowych.',
    lessons: ['6.6'],
    symbol: { tex: '\\sqrt{SE_1^2 + SE_2^2}', words: 'pierwiastek z sumy kwadratów błędów standardowych obu grup' },
  },
  {
    id: 'przedział dokładny dla tempa',
    pl: 'przedział dokładny dla tempa',
    en: 'exact Poisson interval',
    definition: 'Przedział dla liczby zdarzeń na jednostkę czasu wyznaczony z rozkładu Poissona, a nie z dzwonu; przy małej liczbie zdarzeń jest niesymetryczny.',
    lessons: ['6.6'],
  },
];

export default entries;
