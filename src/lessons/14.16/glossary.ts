/**
 * Hasła słownika z lekcji 14.16 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.16'];

const entries: GlossaryEntry[] = [
  { id: 'przeciek danych', pl: 'przeciek danych', en: 'data leakage', definition: 'Informacja w danych uczących albo testowych, której model nie będzie miał w chwili decyzji, przez co wynik na teście wychodzi lepszy niż po wdrożeniu.', lessons: L },
  { id: 'cecha z przyszłości', pl: 'cecha z przyszłości', en: 'look-ahead feature', definition: 'Cecha policzona z danych po chwili decyzji albo wynikająca z samego przewidywanego wyniku.', lessons: L },
  { id: 'podział po graczach', pl: 'podział po graczach', en: 'grouped split', definition: 'Podział danych, w którym wszystkie wiersze jednego gracza trafiają w całości do danych uczących albo do testowych.', lessons: L },
  { id: 'podział po czasie', pl: 'podział po czasie', en: 'temporal split', definition: 'Podział danych, w którym model uczy się na wcześniejszym okresie, a ocenia się go na późniejszym.', lessons: L },
  { id: 'dane walidacyjne', pl: 'dane walidacyjne', en: 'validation data', definition: 'Część danych do wybierania wariantów i ustawień modelu, oddzielna od danych testowych.', lessons: L },
];

export default entries;
