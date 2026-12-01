/**
 * Hasła słownika wprowadzane przez lekcję 4.16. Rozkłady jednostajny (3.8), wykładniczy (3.10), normalny (3.9),
 * dystrybuanta (3.8), gęstość prawdopodobieństwa (2.11), logarytm naturalny (3.12) i skala logarytmiczna (0.5) mają
 * hasła w słownikach tamtych lekcji. „Metoda odrzucania” (4.13): ta sama definicja, dopisujemy tylko lekcję.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'odwracanie dystrybuanty',
    pl: 'odwracanie dystrybuanty',
    en: 'inverse transform sampling',
    definition: 'Zamiana liczby u z przedziału od 0 do 1 na wartość, poniżej której leży część u rozkładu; odpowiada rzutowi z osi pionowej wykresu dystrybuanty na oś poziomą.',
    lessons: ['4.16'],
    symbol: { tex: 'X = F^{-1}(U)', words: 'wartość to odwrotność dystrybuanty F w punkcie U' },
  },
  {
    id: 'metoda aliasów',
    pl: 'metoda aliasów',
    en: 'alias method',
    definition: 'Losowanie kategorii z wagami dwiema liczbami: jedna wybiera kolumnę, druga decyduje, czy wynikiem jest ta kolumna, czy jej alias, więc czas nie zależy od liczby kategorii.',
    lessons: ['4.16'],
  },
  {
    id: 'box–muller',
    pl: 'Box–Muller',
    en: 'Box–Muller transform',
    definition: 'Przepis zamieniający dwie liczby jednostajne na dwie niezależne liczby o rozkładzie normalnym przez promień i kąt punktu na płaszczyźnie.',
    lessons: ['4.16'],
  },
  {
    id: 'metoda odrzucania',
    pl: 'metoda odrzucania',
    en: 'rejection method',
    definition: 'Losowanie, w którym wyniki spoza dozwolonego obszaru odrzucamy i losujemy jeszcze raz, aż wynik trafi do obszaru; to, co zostaje, ma właściwe szanse.',
    lessons: ['4.16'],
  },
];

export default entries;
