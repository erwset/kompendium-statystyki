import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test Q Cochrana',
    pl: 'test Q Cochrana',
    en: "Cochran's Q test",
    definition: 'Test dla danych tak/nie u tych samych jednostek w więcej niż dwóch warunkach: sprawdza, czy odsetek „tak” jest w każdym warunku taki sam, a liczą się tylko jednostki, które w różnych warunkach odpowiadały różnie.',
    lessons: ['8.D7'],
    symbol: { tex: 'Q = \\dfrac{(k-1)\\left(k\\sum_j C_j^2 - N^2\\right)}{kN - \\sum_i R_i^2}', words: 'liczba buildów minus 1, razy (liczba buildów razy suma kwadratów sum kolumn minus wszystkie przycięcia do kwadratu), podzielone przez (liczba buildów razy wszystkie przycięcia minus suma kwadratów sum wierszy)' },
  },
];

export default entries;
