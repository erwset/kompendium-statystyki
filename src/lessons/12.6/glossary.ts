/**
 * Hasła słownika z lekcji 12.6. Wprowadza: wizyta, czas przebywania, diagram przepływów, tabela przejść drugiego rzędu.
 * Narażeni, krzywa Kaplana–Meiera i mediana przetrwania należą do 8.I1 (definicje słowo w słowo ze specyfikacji 8.I1),
 * dopisane tu, bo 8.I1 jeszcze nie ma pliku słownika.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'wizyta', pl: 'wizyta', en: 'visit', definition: 'Nieprzerwany pobyt gracza w jednej strefie: od pierwszej próbki w niej do pierwszej próbki poza nią.', lessons: ['12.6'] },
  { id: 'czas przebywania', pl: 'czas przebywania', en: 'dwell time', definition: 'Długość wizyty; gdy wizytę przerwał koniec sesji, znamy tylko jego dolną granicę.', lessons: ['12.6'] },
  { id: 'diagram przepływów', pl: 'diagram przepływów', en: 'flow diagram', definition: 'Rysunek, na którym strzałki między strefami mają grubość proporcjonalną do liczby przejść.', lessons: ['12.6'] },
  { id: 'tabela przejść drugiego rzędu', pl: 'tabela przejść drugiego rzędu', en: 'second-order transition table', definition: 'Szanse następnej strefy osobno dla każdej pary „skąd przyszedł, gdzie jest”; pokazuje, czy ruch ma pamięć.', lessons: ['12.6'] },
  { id: 'narażeni', pl: 'narażeni', en: 'risk set', definition: 'W danej chwili gracze, o których wiemy, że jeszcze trwają (ich obserwacja sięga tej chwili).', lessons: ['8.I1', '12.6'] },
  { id: 'krzywa Kaplana–Meiera', pl: 'krzywa Kaplana–Meiera', en: 'Kaplan–Meier estimator', definition: 'Krzywa przetrwania liczona z danych z urwanymi obserwacjami jako iloczyn szans przetrwania kolejnych chwil z odejściem.', lessons: ['8.I1', '12.6'] },
  { id: 'mediana przetrwania', pl: 'mediana przetrwania', en: 'median survival time', definition: 'Pierwsza chwila, w której krzywa spada do połowy lub niżej.', lessons: ['8.I1', '12.6'] },
];
export default entries;
