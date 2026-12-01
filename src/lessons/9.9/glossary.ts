/** Hasła słownika z lekcji 9.9 (scalane w src/content/glossary.ts). „Iloraz temp” należy do lekcji 8.B13, więc tu go nie ma. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.9'];

const entries: GlossaryEntry[] = [
  {
    id: 'regresja poissona', pl: 'regresja Poissona', en: 'Poisson regression', lessons: L,
    definition: 'Model dla liczby zdarzeń, w którym logarytm oczekiwanej liczby jest sumą przesunięcia i współczynników razy kolumny.',
    symbol: { tex: '\\log \\mu_i = \\log t_i + b_0 + b_1 x_i', words: 'logarytm oczekiwanego zliczenia = logarytm czasu obserwacji + przesunięcie + współczynnik × kolumna' },
  },
  {
    id: 'składnik czasu obserwacji', pl: 'składnik czasu obserwacji', en: 'offset', lessons: L,
    definition: 'Logarytm czasu obserwacji dodany do modelu z mnożnikiem 1 na sztywno, dzięki któremu współczynniki mówią o tempie, a nie o całej liczbie zdarzeń.',
  },
  {
    id: 'uogólniony model liniowy', pl: 'uogólniony model liniowy', en: 'generalized linear model', lessons: L,
    definition: 'Rodzina modeli o tej samej części liniowej, różniących się funkcją łączącą i rozkładem wyniku, do której należą regresja liniowa, logistyczna i Poissona.',
    symbol: { tex: 'g(\\mu_i) = b_0 + b_1 x_{1i} + \\dots', words: 'funkcja łącząca g średniej wyniku = przesunięcie + współczynniki × kolumny' },
  },
  {
    id: 'funkcja łącząca', pl: 'funkcja łącząca', en: 'link function', lessons: L,
    definition: 'Przekształcenie średniej wyniku, które zamienia ją w prostą sumę współczynników: brak zmian, logarytm kursu albo logarytm.',
  },
];

export default entries;
