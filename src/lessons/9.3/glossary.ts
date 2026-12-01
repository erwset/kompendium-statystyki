/**
 * Hasła słownika z lekcji 9.3: błąd standardowy nachylenia, pas ufności prostej, niepewność nachylenia.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.3'];

const entries: GlossaryEntry[] = [
  {
    id: 'błąd standardowy nachylenia', pl: 'błąd standardowy nachylenia', en: 'standard error of the slope', lessons: L,
    definition: 'Typowa odległość nachylenia z próby od prawdziwego: odchylenie reszt / √(suma kwadratów odchyleń x), mniejsza przy mniejszym szumie, większej liczbie sesji i bardziej rozrzuconych x.',
    symbol: { tex: '\\mathrm{SE}(b_1) = \\frac{s}{\\sqrt{\\sum (x_i-\\bar x)^2}}', words: 'błąd standardowy nachylenia = odchylenie reszt / √(suma kwadratów odchyleń x)' },
  },
  {
    id: 'pas ufności prostej', pl: 'pas ufności prostej', en: 'confidence band', lessons: L,
    definition: 'Zakres, w którym przy każdym x leży (z podaną ufnością) prawdziwy średni wynik; najwęższy w środku chmury punktów.',
  },
  {
    id: 'niepewność nachylenia', pl: 'niepewność nachylenia', en: 'slope uncertainty', lessons: L,
    definition: 'O ile nachylenie z próby może różnić się od prawdziwego; widać ją jako wiązkę prostych z bootstrapu albo jako przedział nachylenia.',
  },
];

export default entries;
