import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'statystyka Durbina–Watsona',
    pl: 'statystyka Durbina–Watsona',
    en: 'Durbin–Watson statistic',
    definition: 'Liczba od 0 do 4 mówiąca, jak bardzo reszty sąsiednich punktów w czasie są do siebie podobne: około 2 oznacza brak podobieństwa, blisko 0 bardzo duże, blisko 4 naprzemienność.',
    lessons: ['8.G3'],
    symbol: { tex: 'd = \\dfrac{\\sum (e_t - e_{t-1})^2}{\\sum e_t^2}', words: 'DW = suma kwadratów zmian reszt z minuty na minutę / suma kwadratów reszt' },
  },
];

export default entries;
