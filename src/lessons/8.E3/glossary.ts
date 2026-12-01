import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test Andersona–Darlinga',
    pl: 'test Andersona–Darlinga',
    en: 'Anderson–Darling test',
    definition:
      'Test, czy dane pochodzą z rozkładu ustalonego z góry: sumuje kwadraty odstępów schodków od krzywej po całej osi z wagą rosnącą w ogonach, więc niezgodność w ogonach waży w nim dużo więcej niż w teście Kołmogorowa–Smirnowa.',
    lessons: ['8.E3'],
    symbol: { tex: 'A^2 = n \\int \\dfrac{(F_n(x) - F(x))^2}{F(x)\\,(1 - F(x))}\\, dF(x)', words: 'liczba danych × pole pod (odstęp schodków od krzywej)² podzielonym przez poziom × (1 − poziom); F to krzywa specyfikacji, Fₙ — schodki danych' },
  },
];

export default entries;
