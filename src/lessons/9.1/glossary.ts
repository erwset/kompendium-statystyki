/** Hasła słownika z lekcji 9.1 (scalane w src/content/glossary.ts); żadne nie istnieje w innej lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.1'];

const entries: GlossaryEntry[] = [
  { id: 'regresja liniowa', pl: 'regresja liniowa', en: 'linear regression', definition: 'Dopasowanie prostej, która przewiduje jedną kolumnę danych z drugiej, wybranej metodą najmniejszych kwadratów.', lessons: L },
  { id: 'prosta regresji', pl: 'prosta regresji', en: 'regression line', definition: 'Prosta o najmniejszej możliwej sumie kwadratów odstępów; zawsze przechodzi przez środek chmury (średnia x, średnia y).', lessons: L,
    symbol: { tex: '\\hat{y} = b_0 + b_1 x', words: 'przewidywanie = przesunięcie + nachylenie × x' } },
  { id: 'nachylenie', pl: 'nachylenie', en: 'slope', definition: 'O ile zmienia się przewidywanie prostej, gdy x rośnie o jedną jednostkę (np. o 100 obiektów w kadrze).', lessons: L,
    symbol: { tex: 'b_1', words: 'nachylenie = suma iloczynów odchyleń x i y / suma kwadratów odchyleń x' } },
  { id: 'przesunięcie', pl: 'przesunięcie', en: 'intercept', definition: 'Przewidywanie prostej przy x równym zero, czyli wysokość, na której prosta przecina pionową oś w zerze.', lessons: L,
    symbol: { tex: 'b_0', words: 'przesunięcie = średnia y − nachylenie × średnia x' } },
  { id: 'przewidywanie', pl: 'przewidywanie', en: 'prediction', definition: 'Wartość odczytana z prostej dla danego x: przesunięcie + nachylenie × x.', lessons: L,
    symbol: { tex: '\\hat{y}', words: 'y z daszkiem: wartość wyliczona z prostej, nie zmierzona' } },
  { id: 'suma kwadratów odstępów', pl: 'suma kwadratów odstępów', en: 'sum of squared errors', definition: 'Suma kwadratów pionowych odległości punktów od prostej; im mniejsza, tym lepiej prosta pasuje do danych.', lessons: L },
  { id: 'metoda najmniejszych kwadratów', pl: 'metoda najmniejszych kwadratów', en: 'least squares', definition: 'Wybór tej prostej, dla której suma kwadratów odstępów jest najmniejsza.', lessons: L },
  { id: 'miska błędu', pl: 'miska błędu', en: 'error surface', definition: 'Wykres sumy kwadratów odstępów dla wszystkich ustawień przesunięcia i nachylenia; najlepsza prosta leży na jego dnie.', lessons: L },
  { id: 'zmienna objaśniająca', pl: 'zmienna objaśniająca', en: 'predictor', definition: 'Kolumna, z której przewidujemy (na osi x), np. liczba obiektów w kadrze.', lessons: L },
  { id: 'zmienna objaśniana', pl: 'zmienna objaśniana', en: 'outcome', definition: 'Kolumna, którą przewidujemy (na osi y), np. czas klatki.', lessons: L },
];

export default entries;
