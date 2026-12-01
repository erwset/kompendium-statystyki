/**
 * Hasła słownika z lekcji 14.18 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.18'];

const entries: GlossaryEntry[] = [
  { id: 'eksperyment a/b', pl: 'eksperyment A/B', en: 'A/B test', definition: 'Porównanie dwóch wersji, do których gracze są przydzielani losowo w tym samym czasie, z planem ustalonym przed startem.', lessons: L },
  { id: 'karta testu', pl: 'karta testu', en: 'test plan', definition: 'Zapis zrobiony przed startem testu: jednostka losowania, przydział, metryka główna i zabezpieczające z tolerancjami, efekt minimalny, liczebność, okno i data analizy.', lessons: L },
];

export default entries;
