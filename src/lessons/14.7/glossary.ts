/**
 * Hasła słownika z lekcji 14.7 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.7'];

const entries: GlossaryEntry[] = [
  { id: 'tabela kohort', pl: 'tabela kohort', en: 'cohort table', definition: 'Tabela, w której wiersz to dzień pierwszej sesji graczy, kolumna to dzień od startu, a w komórce stoi odsetek (albo przychód) aktywnych graczy tej grupy.', lessons: L },
  { id: 'efekt kohorty', pl: 'efekt kohorty', en: 'cohort effect', definition: 'Grupa graczy z jednego dnia startu jest gorsza albo lepsza w każdym swoim dniu, więc w tabeli kohort widać to wzdłuż całego wiersza.', lessons: L },
  { id: 'efekt kalendarza', pl: 'efekt kalendarza', en: 'calendar effect', definition: 'Zdarzenie jednego dnia (awaria, święto, nowy build) zmienia aktywność wszystkich grup graczy naraz, więc w tabeli kohort widać to wzdłuż przekątnej.', lessons: L },
  {
    id: 'przekątna tabeli kohort', pl: 'przekątna tabeli kohort', en: 'cohort diagonal', definition: 'Komórki tabeli kohort przypadające na ten sam dzień kalendarza, czyli takie, w których dzień startu + dzień od startu daje tę samą liczbę.', lessons: L,
    symbol: { tex: 't = c + d', words: 'dzień kalendarza = dzień startu + dzień od startu' },
  },
];

export default entries;
