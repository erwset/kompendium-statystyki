/**
 * Hasła słownika z lekcji 14.5: uzupełnianie braków, wielokrotne uzupełnianie, reguły Rubina,
 * waga odwrotności szansy obserwacji i analiza wrażliwości na braki. Żadne nie ma hasła w innej lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.5'];

const entries: GlossaryEntry[] = [
  { id: 'uzupełnianie braków', pl: 'uzupełnianie braków', en: 'imputation', definition: 'Wstawianie wartości w puste miejsca tabeli, żeby można było liczyć jak z kompletnych danych.', lessons: L },
  { id: 'wielokrotne uzupełnianie', pl: 'wielokrotne uzupełnianie', en: 'multiple imputation', definition: 'Kilka wersji danych z różnymi, losowo wstawionymi wartościami; różnice między wersjami mierzą niewiedzę o brakach.', lessons: L },
  {
    id: 'reguły Rubina', pl: 'reguły Rubina', en: "Rubin's rules",
    definition: 'Sposób łączenia wyników z wersji danych: wynik to średnia wyników, a niepewność to rozrzut w wersji plus rozrzut między wersjami.', lessons: L,
    symbol: { tex: 'T = \\bar U + \\left(1 + \\frac{1}{m}\\right) B', words: 'niepewność = średni rozrzut w wersji + (1 + 1 / liczba wersji) × rozrzut między wersjami' },
  },
  {
    id: 'waga odwrotności szansy obserwacji', pl: 'waga odwrotności szansy obserwacji', en: 'inverse probability weighting',
    definition: 'Każda widoczna wartość waży 1 podzielone przez szansę, że była widoczna, więc reprezentuje także podobne sesje, których nie widać.', lessons: L,
    symbol: { tex: 'w_i = \\frac{1}{P(R_i = 1)}', words: 'waga = 1 / szansa, że wartość jest widoczna' },
  },
  { id: 'analiza wrażliwości na braki', pl: 'analiza wrażliwości na braki', en: 'delta-adjusted sensitivity analysis', definition: 'Powtórzenie wyniku przy założeniu, że brakujące wartości są gorsze o ustaloną liczbę, żeby zobaczyć, jak bardzo wniosek zależy od tego założenia.', lessons: L },
];

export default entries;
