/**
 * Hasła słownika z lekcji 4.19. Rozkład chi-kwadrat (3.16), stopnie swobody (1.5), korelacja (1.10),
 * paradoks urodzin (2.15), rozkład geometryczny (3.3) i niskie bity (4.6) są w słownikach tamtych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test generatora', pl: 'test generatora', en: 'randomness test',
    definition: 'Sprawdzian jednej regularności generatora: liczy z wyników jedną miarę i porównuje ją z tym, jak ta miara wypada u generatora doskonałego.',
    lessons: ['4.19'],
  },
  {
    id: 'statystyka chi-kwadrat', pl: 'statystyka chi-kwadrat', en: 'chi-squared statistic',
    definition: 'Suma po koszykach „(obserwowane − oczekiwane)² / oczekiwane”; im większa, tym bardziej liczebności odbiegają od oczekiwanych.',
    lessons: ['4.19'],
    symbol: { tex: '\\chi^2 = \\sum_i \\frac{(O_i - E_i)^2}{E_i}', words: 'suma po koszykach: kwadrat różnicy obserwowanej i oczekiwanej liczebności podzielony przez oczekiwaną' },
  },
  {
    id: 'test serii', pl: 'test serii', en: 'runs test',
    definition: 'Test liczący zmiany między „mało” i „dużo” (albo 0 i 1) w kolejnych wynikach; wykrywa ciągi skaczące na przemian albo trzymające się jednej strony.',
    lessons: ['4.19'],
  },
  {
    id: 'test odstępów', pl: 'test odstępów', en: 'gap test',
    definition: 'Test porównujący długości przerw między trafieniami w wybrany przedział z długościami oczekiwanymi u generatora doskonałego.',
    lessons: ['4.19'],
  },
  {
    id: 'korelacja kolejnych wyników', pl: 'korelacja kolejnych wyników', en: 'serial correlation',
    definition: 'Korelacja między każdą liczbą z generatora a liczbą następną; u generatora doskonałego bliska 0.',
    lessons: ['4.19'],
  },
  {
    id: 'test par i trójek', pl: 'test par i trójek', en: 'serial test',
    definition: 'Statystyka chi-kwadrat dla kratek kwadratu albo sześcianu, do których wpadają pary albo trójki kolejnych liczb; wykrywa płaszczyzny.',
    lessons: ['4.19'],
  },
  {
    id: 'test odstępów urodzinowych', pl: 'test odstępów urodzinowych', en: 'birthday spacings test',
    definition: 'Test liczący, ile odstępów między posortowanymi „urodzinami” wylosowanymi z dużego zakresu się powtarza, i porównujący to z liczbą oczekiwaną.',
    lessons: ['4.19'],
  },
  {
    id: 'bateria testów', pl: 'bateria testów', en: 'test battery',
    definition: 'Zestaw wielu testów uruchamianych na jednym generatorze, np. TestU01, PractRand albo Dieharder.',
    lessons: ['4.19'],
  },
];

export default entries;
