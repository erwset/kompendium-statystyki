/**
 * Hasła słownika z lekcji 14.19 (scalane w src/content/glossary.ts). Trzy hasła mają już definicje w 11.4, 11.15 i 14.18:
 * przepisane co do znaku, żeby lekcja trafiła na ich listy.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.19'];

const entries: GlossaryEntry[] = [
  { id: 'dzień ekspozycji', pl: 'dzień ekspozycji', en: 'exposure day', definition: 'Liczba dni, które minęły od pierwszego zetknięcia gracza ze zmianą.', lessons: L },
  { id: 'efekt trwały', pl: 'efekt trwały', en: 'long-term effect', definition: 'Część efektu zmiany, która zostaje, gdy ciekawość nowością (albo trudność oswajania się) minie.', lessons: L },
  { id: 'półokres nowości', pl: 'półokres nowości', en: 'novelty half-life', definition: 'Liczba dni, po których dodatek nowości do efektu spada o połowę.', lessons: L },
  { id: 'efekt nowości', pl: 'efekt nowości', en: 'novelty effect', definition: 'Przejściowa reakcja graczy na coś nowego, która słabnie z dniami.', lessons: L },
  { id: 'efekt oswajania się', pl: 'efekt oswajania się', en: 'primacy effect', definition: 'Początkowy spadek efektu zmiany, bo gracze muszą się do niej przyzwyczaić; słabnie z dniami jak efekt nowości, tylko z przeciwnym znakiem.', lessons: L },
  { id: 'grupa wstrzymana', pl: 'grupa wstrzymana', en: 'holdout group', definition: 'Losowo wybrana część użytkowników, która w tym samym czasie zostaje bez zmiany i służy za porównanie dla tych, którzy ją dostali.', lessons: L },
  { id: 'eksperyment a/b', pl: 'eksperyment A/B', en: 'A/B test', definition: 'Porównanie dwóch wersji, do których gracze są przydzielani losowo w tym samym czasie, z planem ustalonym przed startem.', lessons: L },
];

export default entries;
