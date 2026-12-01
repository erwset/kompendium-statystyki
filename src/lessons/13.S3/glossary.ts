/** Lekcja 13.S3 — studium nie wprowadza haseł; dopisuje się do list lekcji haseł, których używa (definicje jak u właścicieli). */
import type { GlossaryEntry } from '../../engine/types';

const L = ['13.S3'];
const entries: GlossaryEntry[] = [
  { id: 'tabela przejść', pl: 'tabela przejść', en: 'transition matrix', definition: 'Tabela szans przejścia ze stanu w wierszu do stanu w kolumnie (np. ze strefy do strefy), w której każdy wiersz sumuje się do 1.', lessons: L },
  { id: 'krzywa Kaplana–Meiera', pl: 'krzywa Kaplana–Meiera', en: 'Kaplan–Meier estimator', definition: 'Krzywa przetrwania liczona z danych z urwanymi obserwacjami jako iloczyn szans przetrwania kolejnych chwil z odejściem.', lessons: L },
  { id: 'pseudoreplikacja', pl: 'pseudoreplikacja', en: 'pseudoreplication', definition: 'Liczenie wielu pomiarów tej samej jednostki (próbek jednej sesji, sesji jednego gracza) jak niezależnych powtórzeń, co daje za małe błędy i fałszywe alarmy.', lessons: L },
  { id: 'dominacja sesji', pl: 'dominacja sesji', en: 'session dominance', definition: 'Jaka część wartości komórki mapy pochodzi od jednej, największej sesji.', lessons: L },
  { id: 'mapa różnic', pl: 'mapa różnic', en: 'difference map', definition: 'Mapa, w której każda komórka ma udział czasu „po” minus udział „przed” w punktach procentowych; cała mapa sumuje się do zera.', lessons: L },
  { id: 'czas przebywania', pl: 'czas przebywania', en: 'dwell time', definition: 'Długość wizyty; gdy wizytę przerwał koniec sesji, znamy tylko jego dolną granicę.', lessons: L },
  { id: 'diagram przepływów', pl: 'diagram przepływów', en: 'flow diagram', definition: 'Rysunek, na którym strzałki między strefami mają grubość proporcjonalną do liczby przejść.', lessons: L },
  { id: 'procedura holma', pl: 'procedura Holma', en: 'Holm procedure', definition: 'Bonferroni wykonywany po kolei od najmniejszej wartości p, z progiem łagodniejącym po każdym odkryciu i zatrzymaniem na pierwszym teście, który nie przechodzi.', lessons: L },
  { id: 'cenzurowanie', pl: 'cenzurowanie', en: 'censoring', definition: 'Jednostka jest w danych, ale wiemy o niej tylko „co najmniej tyle”, bo obserwacja urwała się wcześniej.', lessons: L },
  { id: 'test permutacyjny', pl: 'test permutacyjny', en: 'permutation test', definition: 'Sprawdzenie, czy różnica między grupami jest większa, niż daje sam przypadek: etykiety grup tasuje się wiele razy na ślepo i patrzy, jak często tasowanie daje różnicę co najmniej tak dużą jak prawdziwa.', lessons: L },
];
export default entries;
