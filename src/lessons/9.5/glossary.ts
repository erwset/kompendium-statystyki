/** Hasła słownika z lekcji 9.5 (scalane w src/content/glossary.ts); żadne nie istnieje w innej lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.5'];

const entries: GlossaryEntry[] = [
  { id: 'dźwignia', pl: 'dźwignia', en: 'leverage', definition: 'Miara tego, jak daleko punkt leży od środka chmury w osi x: punkt z dużą dźwignią może przechylić prostą.', lessons: L,
    symbol: { tex: 'h_i = \\frac1n + \\frac{(x_i-\\bar x)^2}{\\sum (x_j-\\bar x)^2}', words: 'dźwignia = 1 / liczba punktów + (x − średnia x)² / suma kwadratów odchyleń x' } },
  { id: 'punkt wpływowy', pl: 'punkt wpływowy', en: 'influential point', definition: 'Punkt, którego usunięcie wyraźnie zmienia wynik, na przykład nachylenie albo wniosek.', lessons: L },
  { id: 'odległość cooka', pl: 'odległość Cooka', en: 'Cook’s distance', definition: 'Jedna liczba mierząca wpływ punktu na prostą, łącząca jego resztę i dźwignię.', lessons: L,
    symbol: { tex: 'D_i = \\frac{e_i^2}{p\\,s^2}\\cdot\\frac{h_i}{(1-h_i)^2}', words: 'reszta do kwadratu, razy funkcja dźwigni, podzielone przez liczbę współczynników i odchylenie reszt do kwadratu' } },
  { id: 'niestały rozrzut reszt', pl: 'niestały rozrzut reszt', en: 'heteroscedasticity', definition: 'Reszty są szersze w jednych miejscach osi x niż w innych, co na wykresie reszt daje kształt lejka.', lessons: L },
  { id: 'błędy odporne', pl: 'błędy odporne', en: 'robust standard errors', definition: 'Błędy standardowe liczone bez założenia, że reszty mają wszędzie ten sam rozrzut.', lessons: L },
  { id: 'współliniowość', pl: 'współliniowość', en: 'collinearity', definition: 'Dwie lub więcej kolumn modelu niosą prawie tę samą informację, więc ich współczynniki są bardzo niepewne.', lessons: L },
  { id: 'czynnik inflacji wariancji', pl: 'czynnik inflacji wariancji (VIF)', en: 'variance inflation factor', definition: 'Liczba mówiąca, ile razy współliniowość powiększa wariancję współczynnika.', lessons: L,
    symbol: { tex: '\\mathrm{VIF}_j = \\frac{1}{1-R_j^2}', words: 'czynnik inflacji = 1 / (1 − R² tej kolumny opisanej pozostałymi)' } },
];

export default entries;
