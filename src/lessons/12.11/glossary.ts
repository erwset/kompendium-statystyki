/** Hasła słownika z lekcji 12.11. Wprowadza: duplikat, klucz deduplikacji, ruch testowy, czas klienta, czas serwera, brak danych, mieszanie wersji klienta. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['12.11'];
const entries: GlossaryEntry[] = [
  { id: 'duplikat', pl: 'duplikat', en: 'duplicate record', definition: 'Wiersz, który powtarza to samo prawdziwe zdarzenie, na przykład po ponowionej wysyłce z urządzenia gracza.', lessons: L },
  { id: 'klucz deduplikacji', pl: 'klucz deduplikacji', en: 'deduplication key', definition: 'Kolumna, która ma jedną wartość dla jednego prawdziwego zdarzenia; po niej usuwamy kopie, zostawiając pierwszą.', lessons: L },
  { id: 'ruch testowy', pl: 'ruch testowy', en: 'bot and tester traffic', definition: 'Sesje botów, skryptów obciążeniowych i testerów, czyli ruch, który nie pochodzi od graczy, z których chcemy uogólniać.', lessons: L },
  { id: 'czas klienta', pl: 'czas klienta', en: 'client timestamp', definition: 'Chwila zapisana przez urządzenie gracza; bywa przesunięta, gdy urządzenie ma złą strefę czasową albo źle ustawiony zegar.', lessons: L },
  { id: 'czas serwera', pl: 'czas serwera', en: 'server timestamp', definition: 'Chwila odebrania zapisu przez serwer: jeden zegar dla wszystkich graczy, ale spóźniony o czas przesyłu.', lessons: L },
  { id: 'brak danych', pl: 'brak danych', en: 'missing value', definition: 'Puste miejsce w kolumnie; groźne, gdy częstość braków zależy od grupy albo od samej brakującej wartości.', lessons: L },
  { id: 'mieszanie wersji klienta', pl: 'mieszanie wersji klienta', en: 'client version mixing', definition: 'W okresie „po” wdrożeniu część sesji wciąż działa na starej wersji, więc podział po dacie rozcieńcza efekt.', lessons: L },
];
export default entries;
