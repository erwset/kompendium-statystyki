/**
 * Hasła słownika z lekcji 4.13. Modulo (4.3), bit (4.7), niskie bity (4.6), generator (4.1)
 * i rozkład jednostajny (3.8) są w słownikach tamtych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'obciążenie modulo',
    pl: 'obciążenie modulo',
    en: 'modulo bias',
    definition: 'Nierówne szanse wartości przy losowaniu liczby z zakresu przez resztę z dzielenia, gdy liczba możliwości źródła nie dzieli się równo przez zakres.',
    lessons: ['4.13'],
    symbol: { tex: '\\frac{q + 1}{q}', words: 'iloraz obciążenia: (pełne obiegi + 1) / pełne obiegi' },
  },
  {
    id: 'metoda odrzucania',
    pl: 'metoda odrzucania',
    en: 'rejection method',
    definition: 'Losowanie, w którym wyniki spoza dozwolonego obszaru odrzucamy i losujemy jeszcze raz, aż wynik trafi do obszaru; to, co zostaje, ma właściwe szanse.',
    lessons: ['4.13'],
  },
];

export default entries;
