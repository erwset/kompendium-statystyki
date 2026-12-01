/** Lekcja 1.12 — hasła słownika wprowadzane w tej lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.12'];

const entries: GlossaryEntry[] = [
  {
    id: 'tabela krzyżowa',
    pl: 'tabela krzyżowa',
    en: 'contingency table, cross-tabulation',
    definition: 'Tabela liczb wierszy danych dla każdej pary kategorii dwóch kolumn, np. ile sesji ma słaby sprzęt i przycięcie.',
    lessons: L,
    symbol: { tex: 'n_{ij}', words: 'liczba wierszy w komórce: wiersz i, kolumna j' },
  },
  {
    id: 'liczby brzegowe',
    pl: 'liczby brzegowe',
    en: 'marginal totals',
    definition: 'Sumy wierszy i kolumn tabeli krzyżowej, zapisane na jej brzegach; to możliwe mianowniki odsetków.',
    lessons: L,
    symbol: { tex: 'n_{i\\cdot},\\; n_{\\cdot j}', words: 'suma wiersza i, suma kolumny j (kropka = „po wszystkich”)' },
  },
  {
    id: 'odsetek z wiersza',
    pl: 'odsetek z wiersza',
    en: 'row percentage',
    definition: 'Komórka tabeli podzielona przez sumę swojego wiersza: jak często coś zdarza się wśród wierszy danej grupy.',
    lessons: L,
    symbol: { tex: 'n_{ij} / n_{i\\cdot}', words: 'komórka / suma jej wiersza' },
  },
  {
    id: 'odsetek z kolumny',
    pl: 'odsetek z kolumny',
    en: 'column percentage',
    definition: 'Komórka tabeli podzielona przez sumę swojej kolumny: jaką część np. wszystkich przycięć daje dana grupa.',
    lessons: L,
    symbol: { tex: 'n_{ij} / n_{\\cdot j}', words: 'komórka / suma jej kolumny' },
  },
  {
    id: 'mozaika',
    pl: 'mozaika (wykres mozaikowy)',
    en: 'mosaic plot',
    definition: 'Tabela narysowana jako prostokąty: szerokość kolumny to udział grupy, wysokość części to odsetek z wiersza, a pole prostokąta to udział komórki w całości.',
    lessons: L,
  },
  {
    id: 'stosunek',
    pl: 'stosunek',
    en: 'ratio',
    definition: 'Iloraz dwóch liczb; mówi, ile razy jedna jest większa od drugiej.',
    lessons: L,
  },
  {
    id: 'punkt procentowy',
    pl: 'punkt procentowy',
    en: 'percentage point',
    definition: 'Jednostka różnicy dwóch odsetków (odsetek A − odsetek B), w odróżnieniu od zmiany względnej, którą podaje się w procentach.',
    lessons: L,
  },
  {
    id: 'tempo',
    pl: 'tempo',
    en: 'rate',
    definition: 'Liczba zdarzeń na jednostkę czasu obserwacji, np. przycięcia na godzinę gry.',
    lessons: L,
    symbol: { tex: '\\lambda = k / T', words: 'tempo: k zdarzeń w czasie obserwacji T' },
  },
  {
    id: 'czas obserwacji',
    pl: 'czas obserwacji',
    en: 'exposure',
    definition: 'Ile czasu (albo okazji) mieli obserwowani, żeby zdarzenie mogło wystąpić, np. łączne godziny gry; mianownik tempa.',
    lessons: L,
  },
];

export default entries;
